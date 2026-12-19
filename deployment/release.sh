#!/bin/bash
set -Eeuo pipefail
(
exec 2>&1
exec 9>/run/dubshop-release.lock
flock -n 9
backup=/root/dubshop-backup-HiRtWthj
cd "$backup"
sha256sum -c SHA256SUMS
echo "4abd60f3ac745ed9063ef3d27d3eaa508099221c772a28a49885b32ff2c0c108  release.tar.gz" | sha256sum -c -
conf=/etc/nginx/conf.d/silverwind.conf
grep -q 'proxy_pass http://localhost:4100;' "$conf"
test ! -f /etc/systemd/system/dubshop.service
base=$(mktemp -d /opt/dubshop.XXXXXXXX)
chmod 755 "$base"
echo "Staging $base"
cd "$base"
tar xzf "$backup/release.tar.gz" --no-same-owner
python3 - <<'PY'
import pathlib,hashlib,json,shutil
P=pathlib.Path
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
old=P('/var/www/html/silverwind')
files=json.loads(P('manifest.json').read_text())
needed={v for k,v in files.items() if not (P('site')/k).exists()}
found={}
for p in old.rglob('*'):
    if p.is_symlink() or not p.is_file() or any(x.startswith('.') or x in ('node_modules','dealer-backend') for x in p.relative_to(old).parts): continue
    h=sha(p)
    if h in needed: found[h]=p
for k,v in files.items():
    p=P('site')/k
    if not p.exists():
        p.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(found[v],p)
    if sha(p)!=v: raise ValueError(k)
print('Verified site files:',len(files))
PY
chmod -R a+rX site
cd backend
sed -i '/https:\/\/silverwind-website.onrender.com/d; /http:\/\/localhost:4100/d' src/server.js
npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=1
echo "Preparing PostgreSQL 16"
if ! test -x /usr/pgsql-16/bin/pg_dump; then
cat > "$backup/pg16.repo" <<'REPO'
[dubshop-pg16]
name=PostgreSQL 16 EL9
baseurl=https://download.postgresql.org/pub/repos/yum/16/redhat/rhel-9-x86_64/
gpgcheck=1
gpgkey=https://download.postgresql.org/pub/repos/yum/keys/PGDG-RPM-GPG-KEY-RHEL
module_hotfixes=1
enabled=1
REPO
dnf -y --setopt=reposdir=/etc/yum.repos.d,"$backup" --setopt=install_weak_deps=False install postgresql16-server postgresql16-contrib
fi
pg=/usr/pgsql-16/bin
data=/var/lib/pgsql/16/data
if ! test -f "$data/PG_VERSION"; then
  /usr/pgsql-16/bin/postgresql-16-setup initdb
  echo "port=5416" >> "$data/postgresql.conf"
  echo "listen_addresses='127.0.0.1'" >> "$data/postgresql.conf"
  echo "shared_buffers='64MB'" >> "$data/postgresql.conf"
  echo "max_connections=40" >> "$data/postgresql.conf"
  sed -i '1i host all all 127.0.0.1/32 scram-sha-256' "$data/pg_hba.conf"
fi
grep -qx 'port=5416' "$data/postgresql.conf"
systemctl start postgresql-16
db() { sudo -u postgres "$pg/psql" -XAt -v ON_ERROR_STOP=1 -p 5416 "$@"; }
db -c 'show server_version'
role=ds_$(openssl rand -hex 5)
pass=$(openssl rand -hex 32)
dbname=silverwind_db
test "$(db -c "select count(*) from pg_database where datname='silverwind_db'")" = 0
echo "CREATE ROLE $role LOGIN PASSWORD '$pass';" | db
db -c "CREATE DATABASE $dbname OWNER $role"
id dubshop-web >/dev/null 2>&1 || useradd --system --no-create-home --shell /sbin/nologin dubshop-web
install -m 640 -g dubshop-web /dev/null .env
cat > .env <<ENV
DATABASE_URL=postgres://$role:$pass@127.0.0.1:5416/$dbname
DATABASE_SSL=false
JWT_SECRET=$(openssl rand -hex 48)
PORT=4101
BIND_HOST=127.0.0.1
NODE_ENV=production
SITE_ROOT=$base/site
ENV
old=/root/silverwind-website/dealer-backend
cp -p "$conf" "$base/original.conf"
chmod 600 "$base/original.conf"
sed -e "s@root /var/www/html/silverwind;@root $base/site;@" -e 's@proxy_pass http://localhost:4100;@proxy_pass http://127.0.0.1:4101;@' -e '/location \/api\/ {/a\        client_max_body_size 30m;' "$conf" > "$base/next.conf"
grep -Fq "root $base/site;" "$base/next.conf"
cat > "$base/dubshop.service" <<UNIT
[Unit]
Description=DubShop API
After=network.target postgresql-16.service
Requires=postgresql-16.service
[Service]
User=dubshop-web
WorkingDirectory=$base/backend
ExecStart=$(command -v node) src/server.js
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
UMask=0077
[Install]
WantedBy=multi-user.target
UNIT
rollback() {
  trap - ERR
  set +e
  echo "Rolling back to previous API"
  cp "$base/original.conf" "$conf"
  pm2 restart silverwind-backend
  nginx -t && systemctl reload nginx
  systemctl disable --now dubshop.service
  echo "Rollback health:"
  sleep 3
  curl -fsS https://silverwind.website/api/health
  exit 1
}
echo "Starting cutover"
trap rollback ERR
pm2 stop silverwind-backend
sudo -u postgres "$pg/pg_dump" -p 5432 -Fc --no-comments "$dbname" > "$backup/cutover.dump"
sudo -u postgres "$pg/pg_restore" --no-owner --no-acl --role="$role" -p 5416 -d "$dbname" -e < "$backup/cutover.dump"
mkdir -p storage
if test -d "$old/storage"; then cp -a "$old/storage/." storage/; fi
chown -R dubshop-web:dubshop-web storage
sudo -u dubshop-web node scripts/migrate.js
sudo -u dubshop-web node scripts/seed-catalog.js --apply
for t in agents dealer_applications application_documents; do
  before=$(sudo -u postgres psql -XAt -p 5432 -d "$dbname" -c "select count(*) from $t")
  after=$(db -d "$dbname" -c "select count(*) from $t")
  test "$before" = "$after"
  echo "$t preserved: $after"
done
test "$(db -d "$dbname" -c 'select count(*) from catalog_items')" = 1200
install -m 644 "$base/dubshop.service" /etc/systemd/system/dubshop.service
systemctl daemon-reload
systemctl enable --now postgresql-16 dubshop
sleep 4
curl -fsS http://127.0.0.1:4101/api/catalog/tire | node -e "let s='';process.stdin.on('data',x=>s+=x).on('end',()=>{if(JSON.parse(s).length!==329)process.exit(1)})"
cp "$base/next.conf" "$conf"
nginx -t
systemctl reload nginx
sleep 2
for path in / /admin.html /api/health /api/catalog/mag /api/catalog/fourxfour; do
  curl -fsS --max-time 20 --resolve silverwind.website:443:127.0.0.1 -o /dev/null -w "$path %{http_code}\n" "https://silverwind.website$path"
done
trap - ERR
echo CUTOVER_OK
pm2 delete silverwind-backend
pm2 save --force
echo RELEASE_COMPLETE
) </dev/null
