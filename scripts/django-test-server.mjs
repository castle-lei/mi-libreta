// Arranca un servidor Django temporal (base de datos SQLite en una carpeta
// temporal y un puerto libre) para las pruebas de navegador y las capturas.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function findPython() {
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
  }
  return python;
}

export function buildApp() {
  const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
  const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const check = spawnSync(process.execPath, [tsc, '--noEmit'], { cwd: root, stdio: 'inherit' });
  if (check.error) {
    console.error(check.error.message);
    process.exit(1);
  }
  if (check.status !== 0) process.exit(check.status ?? 1);

  const build = spawnSync(process.execPath, [vite, 'build'], { cwd: root, stdio: 'inherit' });
  if (build.error) {
    console.error(build.error.message);
    process.exit(1);
  }
  if (build.status !== 0) process.exit(build.status ?? 1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

export async function startDjangoServer() {
  const python = findPython();
  if (!python) process.exit(1);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mi-libreta-'));
  const db = path.join(tmpDir, 'db.sqlite3');
  const env = { ...process.env, MI_LIBRETA_DB: db };

  const migrate = spawnSync(python, ['backend/manage.py', 'migrate', '--noinput'], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  if (migrate.status !== 0) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.exit(migrate.status ?? 1);
  }

  const port = await freePort();
  const listen = `127.0.0.1:${port}`;
  const code = `from waitress import serve; from milibreta.wsgi import application; serve(application, listen=${JSON.stringify(listen)})`;
  const server = spawn(python, ['-c', code], {
    cwd: path.join(root, 'backend'),
    env,
    stdio: 'ignore',
  });

  const url = `http://127.0.0.1:${port}/`;
  let ready = false;
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(`${url}api`);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      // todavía no está listo
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  if (!ready) {
    server.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw new Error('El servidor Django de prueba no respondió a tiempo.');
  }

  return {
    url,
    async stop() {
      try {
        server.kill();
      } catch {
        // ya estaba parado
      }
      await new Promise((r) => setTimeout(r, 400));
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // sin permisos: queda en la carpeta temporal
      }
    },
  };
}
