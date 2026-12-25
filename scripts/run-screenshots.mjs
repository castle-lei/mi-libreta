// Capturas de pantalla contra un servidor Django temporal con datos de ejemplo:
// construye la web (dist/), arranca Django con Waitress en un puerto libre y
// ejecuta scripts/screenshots.mjs. Uso: npm run screenshots
import { spawnSync } from 'node:child_process';
import { buildApp, root, startDjangoServer } from './django-test-server.mjs';

console.log('· Construyendo la web…');
buildApp();

console.log('· Arrancando un servidor Django temporal…');
const server = await startDjangoServer();

let code = 1;
try {
  const test = spawnSync(process.execPath, ['scripts/screenshots.mjs', server.url], {
    cwd: root,
    stdio: 'inherit',
  });
  code = test.status ?? 1;
} finally {
  await server.stop();
}

process.exit(code);
