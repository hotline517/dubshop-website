$ErrorActionPreference = 'Stop'
$bundle = Join-Path $env:TEMP 'ds-bundle.tar.gz'
scp.exe -o StrictHostKeyChecking=yes $bundle root@67.223.117.245:/root/dubshop-backup-HiRtWthj/release.tar.gz
$LASTEXITCODE | Set-Content "$env:TEMP\ds-upload.exit"
if ($LASTEXITCODE -ne 0) { throw 'Upload failed' }
Write-Host 'Upload complete'
