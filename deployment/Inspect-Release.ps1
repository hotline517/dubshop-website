$remote = @'
set -e
cd /var/www/html/silverwind
find . -type f ! -path '*/.*' ! -path './dealer-backend/*' ! -path '*/node_modules/*' -print0 | xargs -0 sha256sum
echo END_FILES
nginx -T 2>/dev/null | grep -E '^# configuration file|^[[:space:]]*(location |root |proxy_pass http://(127|localhost)|listen |server_name |client_max_body_size)'
cd /root/silverwind-website/dealer-backend
node - <<'NODE'
require('dotenv').config({quiet:true})
const u=new URL(process.env.DATABASE_URL)
console.log('port',process.env.PORT,'role',u.username,'ssl',process.env.DATABASE_SSL)
NODE
ls -d storage* data* 2>/dev/null || true
cd /tmp
sudo -u postgres psql -XAt -d silverwind_db -c 'select datname from pg_database' -c 'select rolname,rolsuper from pg_roles where rolcanlogin' -c 'show listen_addresses'
rpm -qa | grep -E 'postgres|podman|docker|pgdg'
getenforce
df -h /
echo DONE
'@
$remote.Replace("`r","") | ssh.exe -T -o StrictHostKeyChecking=yes root@67.223.117.245 'tr -d ''\015'' | bash -s' | Set-Content "$env:TEMP\ds-release.txt" -Encoding UTF8
Write-Host "Inspection exit $LASTEXITCODE"
