"""Build the same release assets locally and in GitHub Actions."""
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
project = 'codex-prompt-lens'
version = json.loads((root/'package.json').read_text('utf-8'))['version']
if not re.fullmatch(r'\d+\.\d+\.\d+', version):
    raise ValueError('Invalid version')
out = Path(sys.argv[1]).resolve()
if out.is_relative_to(root) or (out.exists() and any(out.iterdir())):
    raise ValueError('Choose an empty output directory outside the project')
out.mkdir(parents=True, exist_ok=True)
subprocess.run(['node','scripts/build.mjs','--check'], cwd=root, check=True)
paths = []
allowed = {'.md','.cjs','.mjs','.js','.css','.html','.json','.svg','.cmd','.py','.yml','.yaml','.png'}
special = {'LICENSE','.gitattributes','.gitignore'}
for path in sorted(root.rglob('*')):
    rel = path.relative_to(root)
    if set(rel.parts) & {'.git','node_modules','__pycache__','coverage','test-results','playwright-report'}:
        continue
    if path.is_symlink():
        raise ValueError(rel)
    if not path.is_file() or path.suffix == '.log':
        continue
    if ((path.suffix not in allowed and path.name not in special) or
        set(rel.parts) & {'.codex','.agents','custom-api.json','auth.json','panel.json','install.json'}):
        raise ValueError(rel)
    if path.suffix != '.png':
        data = path.read_text('utf8')
        if re.search(r'sk-[A-Za-z0-9_-]{24,}|gh[pousr]_[a-zA-Z0-9]{24,}|github_pat_[a-zA-Z0-9_]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----',data):
            raise ValueError(rel)
    paths.append(path)

def package(name, base, prefix):
    with ZipFile(out/name,'w') as z:
        for file in paths:
            if not file.is_relative_to(base):
                continue
            info = ZipInfo(prefix + file.relative_to(base).as_posix())
            info.compress_type = ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, file.read_bytes())
    with ZipFile(out/name) as z:
        if not z.namelist() or z.testzip() is not None:
            raise ValueError(name)

package(project+'-v'+version+'.zip',root,project+'/')
package('prompt-lens.skill',root/'skills'/'prompt-lens','prompt-lens/')
shutil.copyfile(root/'panel'/'index.html',out/'Prompt-Lens.html')
shutil.copyfile(root/'LICENSE',out/'LICENSE.txt')
subprocess.run(['node','scripts/pack-update.mjs',str(out)], cwd=root, check=True)
checks = ''.join(hashlib.sha256(file.read_bytes()).hexdigest()+'  '+file.name+'\n'
                 for file in sorted(out.iterdir()))
(out/'SHA256SUMS.txt').write_text(checks,encoding='ascii',newline='\n')
print(checks)

