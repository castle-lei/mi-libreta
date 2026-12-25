// Ejecuta la prueba de navegador de principio a fin contra un servidor Django
// temporal (base de datos vacía en una carpeta temporal y puerto libre):
//   1. construye la web (dist/)
//   2. arranca Django con Waitress
//   3. lanza scripts/e2e-server.mjs
//   4. apaga el servidor y borra la base de datos temporal
//
// Uso:  npm run test:e2e
import { spawnSync } from 'node:child_process';
import { buildApp, root, startDjangoServer } from './django-test-server.mjs';

console.log('· Construyendo la web…');
buildApp();

console.log('· Arrancando un servidor Django temporal…');
const server = await startDjangoServer();

let code = 1;
try {
  const test = spawnSync(process.execPath, ['scripts/e2e-server.mjs', server.url], {
    cwd: root,
    stdio: 'inherit',
  });
  code = test.status ?? 1;
} finally {
  await server.stop();
}

process.exit(code);
