$ErrorActionPreference = 'Stop'
$css = Get-Content "$PSScriptRoot\..\public-assets\assets\css\responsive.css" -Raw
$remote = @'
set -eu
cd /opt/dubshop.w2LvbOGh/site
test -f ../manifest.json
python3 - <<'PY'
from pathlib import Path
import hashlib, json, tempfile, shutil, os
root = Path.cwd()
before = json.loads(Path('../manifest.json').read_text())
pages = [Path(n) for n in before if n.endswith('.html')]
assert len(pages) == 8
css = Path('assets/css/responsive.css')
updates = {css: b"""__CSS__"""}
for page in pages:
    data = page.read_bytes()
    assert hashlib.sha256(data).hexdigest() == before[str(page)], page
    prefix = b'../' if len(page.parts)>1 else b''
    link = b'<link rel="stylesheet" href="'+prefix+b'assets/css/responsive.css?v=20261219">'
    assert data.count(b'</head>') == 1
    updates[page] = data.replace(b'</head>',link+b'\n</head>')
backup = Path(tempfile.mkdtemp(prefix='dubshop-responsive-',dir='/root'))
print('Backup',backup)
def write(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        out.write(data)
    os.chmod(out.name,0o644)
    os.replace(out.name,path)
for f in updates:
    if f.exists():
        (backup/f).parent.mkdir(exist_ok=True,parents=True)
        shutil.copy2(f,backup/f)
try:
    import subprocess
    for f,data in updates.items():
        write(f,data)
    for f,data in updates.items():
        live = subprocess.check_output(['curl','-fsS','--max-time','15','--resolve','silverwind.website:443:127.0.0.1','https://silverwind.website/'+str(f)])
        assert live == data, f
        print('Verified',f)
except Exception:
    for f in updates:
        if (backup/f).exists(): write(f,(backup/f).read_bytes())
    raise
print('RESPONSIVE_COMPLETE')
PY
'@
$remote.Replace('__CSS__',$css).Replace("`r","") | ssh.exe -T -o StrictHostKeyChecking=yes root@67.223.117.245 'tr -d ''\015'' | bash -s' | Tee-Object "$env:TEMP\ds-responsive.txt"
if ($LASTEXITCODE -ne 0) { throw 'Responsive update failed' }
