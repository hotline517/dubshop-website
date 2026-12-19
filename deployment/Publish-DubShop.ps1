$ErrorActionPreference = 'Stop'
$script = Get-Content "$PSScriptRoot\release.sh" -Raw
$script.Replace("`r","") | ssh.exe -T -o StrictHostKeyChecking=yes root@67.223.117.245 'tr -d ''\015'' | bash -s' | Tee-Object "$env:TEMP\ds-publish.txt"
if ($LASTEXITCODE -ne 0) { throw 'Release failed. Check the last stage.' }
