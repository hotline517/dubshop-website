$ErrorActionPreference = 'Stop'
$remote = @'
set -eu
cd /root/silverwind-website/dealer-backend
node - <<'NODE'
require('dotenv').config({quiet:true})
const url = process.env.DATABASE_URL
if (!url) {console.log('No local dotenv database target');process.exit(0)}
const u = new URL(url)
console.log('Configured local silverwind_db:', ['localhost','127.0.0.1','[::1]'].includes(u.hostname) && u.pathname === '/silverwind_db' && (!u.port || u.port === '5432'))
NODE
cd /tmp
sudo -u postgres psql -XAt -v ON_ERROR_STOP=1 -d silverwind_db <<'SQL'
SELECT 'Server ' || current_setting('server_version');
SELECT 'Local connections ' || count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND (client_addr IS NULL OR client_addr IN ('127.0.0.1','::1'));
SELECT 'Catalog ' || count(*) FROM catalog_items;
SELECT 'Agents ' || count(*) FROM agents;
SELECT 'Applications ' || count(*) FROM dealer_applications;
SELECT 'Extensions ' || string_agg(extname,',') FROM pg_extension;
SQL
dnf -q --cacheonly module list postgresql 2>/dev/null || true
systemctl is-active firewalld fail2ban || true
sshd -T | grep -E '^(permitrootlogin|passwordauthentication|pubkeyauthentication) '
curl --max-time 10 -sS -o /dev/null -w 'API health %{http_code}\n' https://silverwind.website/api/health
echo CHECK_COMPLETE
'@
$remote.Replace("`r","") | ssh.exe -T -o StrictHostKeyChecking=yes root@67.223.117.245 'tr -d ''\015'' | bash -s' | Tee-Object -FilePath "$env:TEMP\dubshop-check.txt"
if ($LASTEXITCODE -ne 0) { throw 'Check failed' }
