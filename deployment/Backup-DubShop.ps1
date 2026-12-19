$ErrorActionPreference = 'Stop'
$remote = @'
set -euo pipefail
umask 077
cd /tmp
d=$(mktemp -d /root/dubshop-backup-XXXXXXXX)
echo "$d"
df -h /
nginx -T 2>/dev/null | awk '/^[[:space:]]*(root|server_name)[[:space:]]/{print} /proxy_pass/{print ($2 ~ /127[.]0[.]0[.]1|localhost/ ? "local proxy" : "other proxy")}'
app=$(pm2 describe silverwind-backend | awk '/exec cwd/{print $5}')
echo "Backend path: $app"
sudo -u postgres psql -XAt -v ON_ERROR_STOP=1 -d silverwind_db -c 'SHOW server_version; SELECT count(*) FROM agents; SELECT count(*) FROM catalog_items; SELECT count(*) FROM dealer_applications;'
sudo -u postgres pg_dump -Fc silverwind_db > "$d/db.dump"
pg_restore -f /dev/null "$d/db.dump"
echo DB_ARCHIVE_VERIFIED
paths=(etc/nginx var/www)
if [[ "$app" = /* && "$app" != / && "$app" != /root && "$app" != /var/www/* && -d "$app" ]]; then paths+=("${app#/}"); fi
cd /
need=$(du -smc "${paths[@]}" | tail -1 | cut -f1)
avail=$(df -Pm /root | awk 'NR==2{print $4}')
(( avail > need + 2048 )) || { echo LOW_SPACE; exit 1; }
tar czf "$d/site.tar.gz" "${paths[@]}"
tar tzf "$d/site.tar.gz" >/dev/null
cd "$d"
sha256sum db.dump site.tar.gz > SHA256SUMS
sha256sum -c SHA256SUMS
echo BACKUP_COMPLETE
curl -fsS --max-time 15 https://silverwind.website/assets/js/api-config.js | grep -Eo 'https://[a-zA-Z0-9.-]+' | sort -u || echo CHECK_API_CONFIG
'@
$remote = $remote.Replace("`r","")
$log = Join-Path $env:TEMP 'dubshop-backup.txt'
$remote | ssh.exe -T -o StrictHostKeyChecking=yes root@67.223.117.245 'tr -d ''\015'' | bash -s' | Tee-Object -FilePath $log
if ($LASTEXITCODE -ne 0) { throw 'Backup or verification failed. Check terminal output.' }

