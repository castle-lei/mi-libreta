// Ejecuta la prueba de navegador en modo demo de principio a fin:
//   1. construye la web en modo demo (dist-demo/)
//   2. levanta `vite preview` en el puerto 4173
//   3. lanza scripts/e2e-demo.mjs
//   4. apaga el servidor
//
// Uso:  npm run test:e2e
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const PORT = 4173;
const URL = `http://localhost:${PORT}/`;

function run(args, opts = {}) {
  return spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', ...opts });
}

console.log('· Construyendo la web en modo demo…');
const build = run([viteBin, 'build', '--mode', 'demo', '--outDir', 'dist-demo']);
if (build.status !== 0) process.exit(build.status ?? 1);

console.log('· Levantando la vista previa…');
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
    const test = run(['scripts/e2e-demo.mjs', URL]);
    code = test.status ?? 1;
  }
} finally {
  preview.kill();
}

// Limpia la carpeta temporal de la build demo.
try {
  fs.rmSync(path.join(root, 'dist-demo'), { recursive: true, force: true });
} catch {
  // sin permisos: se queda y se ignora en git
}

process.exit(code);
