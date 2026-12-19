import os, json, hashlib, tarfile, io, re
from pathlib import Path

tmp = Path(os.environ["TEMP"])
report = (tmp/"ds-release.txt").read_text(encoding="utf-8-sig")
assert "END_FILES" in report and "DONE" in report
existing = set(re.findall(r"^([a-f0-9]{64})  ", report, re.M))
site = Path("public-assets")
backend = Path("source-code/dealer-backend")
manifest = json.loads((tmp/"dub-public.json").read_text())
assert len(manifest) >= 2700
with tarfile.open(tmp/"ds-bundle.tar.gz", "w:gz", compresslevel=1) as out:
    for name, digest in manifest.items():
        if digest not in existing or name.endswith((".html",".css",".js")):
            out.add(site/name, "site/"+name)
    for name in ("src","scripts","migrations","package.json","package-lock.json"):
        out.add(backend/name, "backend/"+name)
    data=json.dumps(manifest).encode()
    info=tarfile.TarInfo("manifest.json")
    info.size=len(data)
    out.addfile(info,io.BytesIO(data))
print((tmp/"ds-bundle.tar.gz").stat().st_size)
