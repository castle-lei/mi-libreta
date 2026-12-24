// Ejecuta las pruebas del backend Django con el Python del entorno virtual
// (.venv) si existe, o con el Python del sistema.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const candidates = [
  process.env.PYTHON,
  path.join(root, '.venv', 'Scripts', 'python.exe'),
  path.join(root, '.venv', 'bin', 'python'),
  'python',
  'python3',
].filter(Boolean);

const python = candidates.find((c) => c === 'python' || c === 'python3' || fs.existsSync(c));
if (!python) {
  console.error('No encuentro Python. Instálalo y ejecuta: pip install -r backend/requirements.txt');
  process.exit(1);
}

const result = spawnSync(python, ['backend/manage.py', 'test', 'libreta', ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
