// Arranca un servidor Django temporal con una base de datos PostgreSQL
// temporal (se crea y se borra sola) y un puerto libre, para las pruebas de
// navegador y las capturas.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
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

const pgConfig = {
  host: process.env.MI_LIBRETA_DB_HOST || '127.0.0.1',
  port: process.env.MI_LIBRETA_DB_PORT || '5433',
  user: process.env.MI_LIBRETA_DB_USER || 'mi_libreta',
  password: process.env.MI_LIBRETA_DB_PASSWORD || 'mi_libreta',
};

function pgAdmin(python, sql) {
  const script = [
    'import os, psycopg',
    "with psycopg.connect(dbname='postgres', user=os.environ['LIBRETA_PG_USER'], password=os.environ['LIBRETA_PG_PASSWORD'], host=os.environ['LIBRETA_PG_HOST'], port=os.environ['LIBRETA_PG_PORT'], connect_timeout=5) as conn:",
    '    conn.autocommit = True',
    "    conn.execute(os.environ['LIBRETA_PG_SQL'])",
  ].join('\n');
  return spawnSync(python, ['-c', script], {
    cwd: root,
    env: {
      ...process.env,
      LIBRETA_PG_HOST: pgConfig.host,
      LIBRETA_PG_PORT: pgConfig.port,
      LIBRETA_PG_USER: pgConfig.user,
      LIBRETA_PG_PASSWORD: pgConfig.password,
      LIBRETA_PG_SQL: sql,
    },
    encoding: 'utf-8',
  });
}

function createDatabase(python, name) {
  const res = pgAdmin(python, `CREATE DATABASE "${name}"`);
  if (res.status !== 0) {
    console.error('\nNo se pudo conectar a PostgreSQL para crear la base de datos de prueba.');
    console.error(`Comprueba que PostgreSQL esté en marcha en ${pgConfig.host}:${pgConfig.port} y que el usuario "${pgConfig.user}" pueda crear bases de datos.`);
    if (res.stderr) console.error(res.stderr.trim());
    process.exit(1);
  }
}

export async function startDjangoServer() {
  const python = findPython();
  if (!python) process.exit(1);

  const dbName = `mi_libreta_test_${crypto.randomBytes(4).toString('hex')}`;
  createDatabase(python, dbName);

  const env = {
    ...process.env,
    MI_LIBRETA_DB_HOST: pgConfig.host,
    MI_LIBRETA_DB_PORT: pgConfig.port,
    MI_LIBRETA_DB_USER: pgConfig.user,
    MI_LIBRETA_DB_PASSWORD: pgConfig.password,
    MI_LIBRETA_DB_NAME: dbName,
  };

  const migrate = spawnSync(python, ['backend/manage.py', 'migrate', '--noinput'], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  if (migrate.status !== 0) {
    pgAdmin(python, `DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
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
    pgAdmin(python, `DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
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
      pgAdmin(python, `DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    },
  };
}
