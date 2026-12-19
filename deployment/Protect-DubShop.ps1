$ErrorActionPreference = 'Stop'
$remote = @'
set -euo pipefail
(
exec 2>&1
systemctl is-active dubshop postgresql-16 nginx
cd /tmp
sudo -u postgres /usr/pgsql-16/bin/psql -p 5416 -XAt -d silverwind_db -c 'select count(*) from catalog_items;' -c 'select count(*) from application_documents;'
install -m 644 /root/dubshop-backup-HiRtWthj/pg16.repo /etc/yum.repos.d/dubshop-pg16.repo
echo 'includepkgs=postgresql16*' >> /etc/yum.repos.d/dubshop-pg16.repo
install -d -m 700 /var/backups/dubshop
cat > /usr/local/sbin/dubshop-backup <<'BACKUP'
#!/bin/bash
set -euo pipefail
umask 077
cd /tmp
dir=/var/backups/dubshop
file=$dir/$(date -u +%F).dump
sudo -u postgres /usr/pgsql-16/bin/pg_dump -p 5416 -Fc silverwind_db > "$file.partial"
/usr/pgsql-16/bin/pg_restore -f /dev/null "$file.partial"
mv "$file.partial" "$file"
find "$dir" -maxdepth 1 -name '????-??-??.dump' -type f -mtime +6 -delete
BACKUP
chmod 700 /usr/local/sbin/dubshop-backup
cat > /etc/systemd/system/dubshop-backup.service <<'UNIT'
[Unit]
Description=Verified local backup of DubShop PostgreSQL
After=postgresql-16.service
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/dubshop-backup
UNIT
cat > /etc/systemd/system/dubshop-backup.timer <<'UNIT'
[Unit]
Description=Daily DubShop database backup
[Timer]
OnCalendar=*-*-* 03:00:00 Asia/Manila
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl start dubshop-backup.service
systemctl enable --now dubshop-backup.timer
systemctl list-timers dubshop-backup.timer --no-pager
du -h /var/backups/dubshop/*.dump
df -h /
free -h
sshd -t
cfg=/etc/ssh/sshd_config.d/01-dubshop-limits.conf
test ! -e "$cfg"
cat > "$cfg" <<'SSH'
LoginGraceTime 90
MaxAuthTries 5
MaxStartups 10:30:40
SSH
if sshd -t && systemctl reload sshd; then
  sshd -T | grep -E '^(maxauthtries|maxstartups|logingracetime|passwordauthentication|permitrootlogin) '
else
  mv "$cfg" /root/dubshop-backup-HiRtWthj/failed-ssh-limits
  exit 1
fi
curl -fsS https://silverwind.website/api/health
echo PROTECTION_COMPLETE
) </dev/null
'@
$remote.Replace("`r","") | ssh.exe -T -o StrictHostKeyChecking=yes root@67.223.117.245 'tr -d ''\015'' | bash -s' | Tee-Object "$env:TEMP\ds-protect.txt"
if ($LASTEXITCODE -ne 0) { throw 'Check protection log' }
