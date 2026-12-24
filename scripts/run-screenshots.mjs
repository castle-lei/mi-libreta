// Capturas de pantalla en modo demo: construye dist-demo, levanta la vista
// previa y ejecuta scripts/screenshots.mjs. Uso: npm run screenshots
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const PORT = 4173;
const URL = `http://localhost:${PORT}/`;

const build = spawnSync(process.execPath, [viteBin, 'build', '--mode', 'demo', '--outDir', 'dist-demo'], {
  cwd: root,
  stdio: 'inherit',
});
if (build.status !== 0) process.exit(build.status ?? 1);

const preview = spawn(process.execPath, [viteBin, 'preview', '--outDir', 'dist-demo', '--port', String(PORT), '--strictPort'], {
  cwd: root,
  stdio: 'ignore',
});

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(URL);
      if (res.ok) return true;
    } catch {
      // todavía no está listo
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

let code = 1;
try {
  if (!(await waitForServer())) {
    console.error('La vista previa no respondió a tiempo.');
  } else {
    const test = spawnSync(process.execPath, ['scripts/screenshots.mjs', URL], { cwd: root, stdio: 'inherit' });
    code = test.status ?? 1;
  }
} finally {
  preview.kill();
  try {
    fs.rmSync(path.join(root, 'dist-demo'), { recursive: true, force: true });
  } catch {
    // sin permisos: se ignora
  }
}

process.exit(code);
