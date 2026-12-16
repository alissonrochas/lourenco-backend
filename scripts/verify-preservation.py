"""Read-only verification of archived development source after cloning."""
from pathlib import Path
import hashlib,json,subprocess,sys
root=Path(__file__).resolve().parents[1]
manifest=json.loads((root/'PRESERVATION_MANIFEST.json').read_text())
fail=[]
for item in manifest['sources']:
 p=root/item['path']
 if not p.is_file()or hashlib.sha256(p.read_bytes()).hexdigest()!=item['sha256']:fail.append(item['path'])
required=['package.json','package-lock.json','.env.example','README_WINDOWS.md']
if(root/'adonisrc.ts').exists():
 required+=['start/routes.ts','bin/server.ts','database/seeders/admin_seeder.ts']
 if not list((root/'database/migrations').glob('*.ts')):fail.append('database/migrations')
else:required+=['src/main.tsx','src/App.tsx','src/lib/api.ts']
fail += [p for p in required if not(root/p).is_file()]
print('Preserved source files:',len(manifest['sources']))
print('Integrity:', 'OK' if not fail else 'FAILED')
for p in fail:print(p)
sys.exit(bool(fail))
