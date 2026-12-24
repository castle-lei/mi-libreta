// ─────────────────────────────────────────────────────────────────────────────
//  Pruebas del backend de Google Apps Script (apps-script/Code.gs)
//
//  Ejecuta Code.gs dentro de Node con una hoja de cálculo simulada en memoria
//  (SpreadsheetApp, Utilities, LockService, ContentService...) y comprueba todo
//  el contrato de la API: cuentas, claves, tareas, temporizadores, arrastre de
//  un día a otro, historial y persistencia en las hojas.
//
//  Uso:  npm run test:backend
// ─────────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(here, '..', 'apps-script', 'Code.gs'), 'utf8');

/* ═══════════════════════════ Hoja de cálculo simulada ═══════════════════════════ */

class FakeRange {
  constructor(sheet, row, col, numRows, numCols) {
    this.sheet = sheet;
    this.row = row;
    this.col = col;
    this.numRows = numRows;
    this.numCols = numCols;
    this.format = 'General';
  }

  setNumberFormat(fmt) {
    this.format = fmt;
    return this;
  }

  setFontWeight() {
    return this;
  }

  setValues(values) {
    assert.equal(values.length, this.numRows, 'setValues: número de filas');
    for (let r = 0; r < this.numRows; r++) {
      const row = values[r];
      assert.equal(row.length, this.numCols, 'setValues: número de columnas');
      const target = this.sheet.ensureRow(this.row - 1 + r);
      for (let c = 0; c < this.numCols; c++) {
        const v = row[c];
        let s = v === null || v === undefined ? '' : String(v);
        // Simula lo que hace Google Sheets: sin formato de texto, una fecha
        // «2026-12-24» se convierte en fecha y deja de leerse como texto.
        if (this.format !== '@' && /^\d{4}-\d{2}-\d{2}$/.test(s)) s = 'FECHA_CONVERTIDA:' + s;
        target[this.col - 1 + c] = s;
      }
    }
    return this;
  }

  clearContent() {
    for (let r = 0; r < this.numRows; r++) {
      const target = this.sheet.ensureRow(this.row - 1 + r);
      for (let c = 0; c < this.numCols; c++) target[this.col - 1 + c] = '';
    }
    return this;
  }

  getDisplayValues() {
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const source = this.sheet.rows[this.row - 1 + r] || [];
      const row = [];
      for (let c = 0; c < this.numCols; c++) {
        const v = source[this.col - 1 + c];
        row.push(v === null || v === undefined ? '' : String(v));
      }
      out.push(row);
    }
    return out;
  }
}

class FakeSheet {
  constructor(name) {
    this.name = name;
    this.rows = [];
  }

  ensureRow(index) {
    while (this.rows.length <= index) this.rows.push([]);
    return this.rows[index];
  }

  getName() {
    return this.name;
  }

  getLastRow() {
    let last = 0;
    for (let i = 0; i < this.rows.length; i++) {
      if ((this.rows[i] || []).some((v) => v !== '' && v !== null && v !== undefined)) last = i + 1;
    }
    return last;
  }

  getLastColumn() {
    let max = 0;
    for (const row of this.rows) {
      for (let c = (row || []).length - 1; c >= 0; c--) {
        if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
          if (c + 1 > max) max = c + 1;
          break;
        }
      }
    }
    return max;
  }

  getRange(row, col, numRows = 1, numCols = 1) {
    return new FakeRange(this, row, col, numRows, numCols);
  }
}

class FakeSpreadsheet {
  constructor(timeZone) {
    this.timeZone = timeZone;
    this.sheets = new Map();
  }

  getSheetByName(name) {
    return this.sheets.get(name) || null;
  }

  insertSheet(name) {
    const sheet = new FakeSheet(name);
    this.sheets.set(name, sheet);
    return sheet;
  }

  getSpreadsheetTimeZone() {
    return this.timeZone;
  }
}

/* ═══════════════════════════ Reloj y servicios simulados ═══════════════════════════ */

const RealDate = Date;
let NOW = RealDate.UTC(2026, 11, 24, 10, 0, 0); // 24 dic 2026, 11:00 en Madrid (UTC+1)

class FakeDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(NOW);
    else super(...args);
  }
  static now() {
    return NOW;
  }
}

const dtfCache = new Map();
function localParts(date, tz) {
  let dtf = dtfCache.get(tz);
  if (!dtf) {
    dtf = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    dtfCache.set(tz, dtf);
  }
  const parts = {};
  for (const p of dtf.formatToParts(new RealDate(+date))) parts[p.type] = p.value;
  return parts;
}

/** Solo entiende los formatos que usa Code.gs: yyyy, MM, dd, HH, mm, ss. */
function formatDate(date, tz, format) {
  const p = localParts(date, tz);
  return String(format)
    .replace(/yyyy/g, p.year)
    .replace(/MM/g, p.month)
    .replace(/dd/g, p.day)
    .replace(/HH/g, p.hour)
    .replace(/mm/g, p.minute)
    .replace(/ss/g, p.second);
}

const state = {
  ss: new FakeSpreadsheet('Europe/Madrid'),
  lockFree: true,
  props: {},
};

const sandbox = {
  Date: FakeDate,
  console,
  SpreadsheetApp: {
    getActiveSpreadsheet: () => state.ss,
    openById: () => state.ss,
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => (k in state.props ? state.props[k] : null),
    }),
  },
  Session: {
    getScriptTimeZone: () => 'Europe/Madrid',
  },
  LockService: {
    getScriptLock: () => ({
      tryLock: () => state.lockFree,
      releaseLock: () => {},
    }),
  },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (text) => ({
      text,
      mimeType: 'text/plain',
      setMimeType(m) {
        this.mimeType = m;
        return this;
      },
    }),
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf-8' },
    // Apps Script devuelve bytes con signo (-128..127).
    computeDigest: (_alg, value) =>
      Array.from(crypto.createHash('sha256').update(String(value), 'utf8').digest()).map((b) =>
        b > 127 ? b - 256 : b,
      ),
    formatDate,
    getUuid: () => crypto.randomUUID(),
  },
};

vm.createContext(sandbox);
new vm.Script(code, { filename: 'apps-script/Code.gs' }).runInContext(sandbox);

function post(action, payload = {}) {
  const res = sandbox.doPost({ postData: { contents: JSON.stringify({ action, ...payload }) } });
  assert.equal(res.mimeType, 'application/json');
  return JSON.parse(res.text);
}

/* ═══════════════════════════ Pequeño ejecutor de pruebas ═══════════════════════════ */

let passed = 0;
const failures = [];

function section(title) {
  console.log('\n' + title);
}

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ✓ ' + name);
  } catch (err) {
    failures.push({ name, err });
    console.log('  ✗ ' + name);
    console.log('      ' + String((err && err.message) || err).split('\n').join('\n      '));
  }
}

const T0 = RealDate.UTC(2026, 11, 24, 10, 0, 0); // 24 dic 2026, 11:00 Madrid
const DAY1 = '2026-12-24';
const DAY2 = '2026-12-25';
const DAY3 = '2026-12-26';
const DAY4 = '2026-12-27';
const DAY5 = '2026-12-28';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

function at(ms) {
  NOW = ms;
}

function ok(action, payload) {
  const res = post(action, payload);
  assert.equal(res.ok, true, `${action} debería funcionar: ${res.error || ''} ${res.message || ''}`);
  return res;
}

function fails(action, payload, code) {
  const res = post(action, payload);
  assert.equal(res.ok, false, `${action} debería fallar con ${code}`);
  assert.equal(res.error, code, `código de error esperado ${code}, recibido ${res.error} (${res.message})`);
  return res;
}

function sheetRows(name) {
  return state.ss.getSheetByName(name).rows;
}

const ids = {};
let ENG;
let BED;
let TOM;
let DOG;
let ORD;
let EST;
let ORD_MIN;

/* ═══════════════════════════ 1. Salud y peticiones raras ═══════════════════════════ */

section('1. Salud y peticiones raras');

test('doGet responde que el servicio está vivo', () => {
  const res = JSON.parse(sandbox.doGet().text);
  assert.equal(res.ok, true);
  assert.equal(res.service, 'mi-libreta');
  assert.equal(res.now, T0);
});

test('POST con JSON inválido → BAD_REQUEST', () => {
  const res = JSON.parse(sandbox.doPost({ postData: { contents: '{esto no es json' } }).text);
  assert.equal(res.ok, false);
  assert.equal(res.error, 'BAD_REQUEST');
});

test('POST sin cuerpo → BAD_REQUEST (no rompe)', () => {
  const res = JSON.parse(sandbox.doPost({}).text);
  assert.equal(res.error, 'BAD_REQUEST');
});

test('acción desconocida → UNKNOWN_ACTION', () => {
  fails('volar', {}, 'UNKNOWN_ACTION');
});

test('bloqueo ocupado → BUSY', () => {
  state.lockFree = false;
  try {
    fails('sync', { userId: 'x' }, 'BUSY');
  } finally {
    state.lockFree = true;
  }
});

/* ═══════════════════════════ 2. Cuentas y claves ═══════════════════════════ */

section('2. Cuentas y claves');

test('registerParent: etiqueta no válida → INVALID', () => {
  fails('registerParent', { label: 'Tío', name: 'Ana', gmail: 'ana@gmail.com' }, 'INVALID');
});

test('registerParent: clave que no tiene 4 números → INVALID', () => {
  fails('registerParent', { label: 'Mamá', name: 'Ana', gmail: 'ana@gmail.com', pin: '12' }, 'INVALID');
  fails('registerParent', { label: 'Mamá', name: 'Ana', gmail: 'ana@gmail.com', pin: 'abcd' }, 'INVALID');
});

test('registerParent: Gmail no válido → INVALID', () => {
  fails('registerParent', { label: 'Mamá', name: 'Ana', gmail: 'ana-arroba-gmail.com' }, 'INVALID');
});

test('registerParent: nombre vacío → INVALID', () => {
  fails('registerParent', { label: 'Mamá', name: '   ', gmail: 'ana@gmail.com' }, 'INVALID');
});

test('registerParent: Mamá Ana con clave 2468 → cuenta creada sin exponer el hash', () => {
  const res = ok('registerParent', { label: 'Mamá', name: '  Ana  ', gmail: 'Ana@Gmail.com', pin: '2468' });
  ids.ana = res.account.id;
  assert.equal(res.account.role, 'parent');
  assert.equal(res.account.label, 'Mamá');
  assert.equal(res.account.name, 'Ana');
  assert.equal(res.account.gmail, 'ana@gmail.com');
  assert.equal(res.account.parentId, null);
  assert.equal(res.account.hasPin, true);
  assert.equal(res.account.createdAt, T0);
  assert.equal(JSON.stringify(res).includes('pinHash'), false);
  assert.equal(JSON.stringify(res).includes('2468'), false);
});

test('registerParent: Gmail repetido (aunque cambien mayúsculas) → GMAIL_USED', () => {
  fails('registerParent', { label: 'Mamá', name: 'Otra', gmail: 'ANA@GMAIL.COM' }, 'GMAIL_USED');
});

test('registerParent: Papá Luis sin clave', () => {
  const res = ok('registerParent', { label: 'Papá', name: 'Luis', gmail: 'luis@gmail.com' });
  ids.luis = res.account.id;
  assert.equal(res.account.hasPin, false);
});

test('login: Gmail con formato raro → INVALID; Gmail desconocido → NOT_FOUND', () => {
  fails('login', { gmail: 'nada' }, 'INVALID');
  const res = fails('login', { gmail: 'nadie@gmail.com' }, 'NOT_FOUND');
  assert.match(res.message, /hijo o hija/);
});

test('login: Ana sin clave → PIN_REQUIRED; clave incorrecta → WRONG_PIN', () => {
  fails('login', { gmail: 'ana@gmail.com' }, 'PIN_REQUIRED');
  fails('login', { gmail: 'ana@gmail.com', pin: '0000' }, 'WRONG_PIN');
});

test('login: Ana con su clave (y con mayúsculas en el Gmail) → entra', () => {
  const res = ok('login', { gmail: 'ANA@gmail.com', pin: ' 2468 ' });
  assert.equal(res.account.id, ids.ana);
  assert.equal(res.account.hasPin, true);
});

test('login: Luis entra sin clave', () => {
  const res = ok('login', { gmail: 'luis@gmail.com' });
  assert.equal(res.account.id, ids.luis);
});

test('addChild: Ana añade a Lucía (Hija) con Gmail en mayúsculas → se guarda en minúsculas', () => {
  const res = ok('addChild', { parentId: ids.ana, name: 'Lucía', label: 'Hija', gmail: 'Lucia@Gmail.com' });
  ids.lucia = res.child.id;
  assert.equal(res.child.role, 'child');
  assert.equal(res.child.label, 'Hija');
  assert.equal(res.child.gmail, 'lucia@gmail.com');
  assert.equal(res.child.parentId, ids.ana);
  assert.equal(res.child.hasPin, false);
});

test('addChild: Ana añade a Mateo (Hijo)', () => {
  const res = ok('addChild', { parentId: ids.ana, name: 'Mateo', label: 'Hijo', gmail: 'mateo@gmail.com' });
  ids.mateo = res.child.id;
  assert.equal(res.child.label, 'Hijo');
  assert.equal(res.child.parentId, ids.ana);
});

test('addChild: un hijo no puede añadir hijos → FORBIDDEN', () => {
  fails('addChild', { parentId: ids.lucia, name: 'X', label: 'Hijo', gmail: 'x@gmail.com' }, 'FORBIDDEN');
});

test('addChild: Gmail repetido → GMAIL_USED; etiqueta o nombre mal → INVALID', () => {
  fails('addChild', { parentId: ids.ana, name: 'Otra', label: 'Hija', gmail: 'lucia@gmail.com' }, 'GMAIL_USED');
  fails('addChild', { parentId: ids.ana, name: 'Otra', label: 'Hija', gmail: 'ana@gmail.com' }, 'GMAIL_USED');
  fails('addChild', { parentId: ids.ana, name: 'Otra', label: 'Sobrina', gmail: 'otra@gmail.com' }, 'INVALID');
  fails('addChild', { parentId: ids.ana, name: '  ', label: 'Hija', gmail: 'otra@gmail.com' }, 'INVALID');
});

test('las hojas «Cuentas» y «Tareas» se crean con su cabecera', () => {
  const cuentas = sheetRows('Cuentas');
  const tareas = sheetRows('Tareas');
  assert.deepEqual(cuentas[0], ['id', 'role', 'label', 'name', 'gmail', 'pinHash', 'parentId', 'createdAt']);
  assert.deepEqual(tareas[0], [
    'id', 'childId', 'parentId', 'title', 'baseMinutes', 'createdAt', 'startDay', 'currentDay', 'daysPending',
    'doneSeconds', 'timerState', 'timerStartedAt', 'completed', 'completedAt', 'completedDay', 'updatedAt',
  ]);
  assert.equal(cuentas.length, 5); // cabecera + 4 cuentas
});

test('la clave NO se guarda en claro en la hoja (solo un hash SHA-256)', () => {
  const flat = JSON.stringify(sheetRows('Cuentas'));
  assert.equal(flat.includes('2468'), false);
  const anaRow = sheetRows('Cuentas').find((r) => r[0] === ids.ana);
  assert.match(anaRow[5], /^[0-9a-f]{64}$/);
  const expected = crypto.createHash('sha256').update('mi-libreta|ana@gmail.com|2468', 'utf8').digest('hex');
  assert.equal(anaRow[5], expected);
});

/* ═══════════════════════════ 3. Crear tareas y sincronizar ═══════════════════════════ */

section('3. Crear tareas y sincronizar');

test('createTask: un hijo no puede crear tareas → FORBIDDEN', () => {
  fails('createTask', { parentId: ids.lucia, childId: ids.lucia, title: 'X', minutes: null, day: 'today' }, 'FORBIDDEN');
});

test('createTask: Luis no puede crear tareas para la hija de Ana → NOT_FOUND', () => {
  fails('createTask', { parentId: ids.luis, childId: ids.lucia, title: 'X', minutes: null, day: 'today' }, 'NOT_FOUND');
});

test('createTask: título vacío o duración fuera de rango → INVALID', () => {
  const base = { parentId: ids.ana, childId: ids.lucia, day: 'today' };
  fails('createTask', { ...base, title: '   ', minutes: null }, 'INVALID');
  fails('createTask', { ...base, title: 'X', minutes: 0 }, 'INVALID');
  fails('createTask', { ...base, title: 'X', minutes: 721 }, 'INVALID');
  fails('createTask', { ...base, title: 'X', minutes: 12.5 }, 'INVALID');
  fails('createTask', { ...base, title: 'X', minutes: 'abc' }, 'INVALID');
  fails('createTask', { ...base, title: 'x'.repeat(91), minutes: null }, 'INVALID');
});

test('createTask: Lucía · «Hacer la cama» (sin reloj, hoy)', () => {
  const res = ok('createTask', { parentId: ids.ana, childId: ids.lucia, title: '  Hacer   la cama ', minutes: null, day: 'today' });
  BED = res.task;
  assert.equal(BED.title, 'Hacer la cama');
  assert.equal(BED.baseMinutes, null);
  assert.equal(BED.childId, ids.lucia);
  assert.equal(BED.parentId, ids.ana);
  assert.equal(BED.startDay, DAY1);
  assert.equal(BED.currentDay, DAY1);
  assert.equal(BED.daysPending, 1);
  assert.equal(BED.doneSeconds, 0);
  assert.equal(BED.timerState, 'idle');
  assert.equal(BED.timerStartedAt, null);
  assert.equal(BED.completed, false);
  assert.equal(BED.completedAt, null);
  assert.equal(BED.completedDay, null);
});

test('createTask: Lucía · «1 hora de inglés» (60 min, hoy)', () => {
  const res = ok('createTask', { parentId: ids.ana, childId: ids.lucia, title: '1 hora de inglés', minutes: 60, day: 'today' });
  ENG = res.task;
  assert.equal(ENG.baseMinutes, 60);
  assert.equal(ENG.timerState, 'idle');
});

test('createTask: Lucía · «Leer» (30 min, mañana) → empieza mañana', () => {
  const res = ok('createTask', { parentId: ids.ana, childId: ids.lucia, title: 'Leer', minutes: 30, day: 'tomorrow' });
  TOM = res.task;
  assert.equal(TOM.startDay, DAY2);
  assert.equal(TOM.currentDay, DAY2);
  assert.equal(TOM.daysPending, 1);
});

test('createTask: Mateo · «Sacar al perro» (sin reloj, hoy)', () => {
  const res = ok('createTask', { parentId: ids.ana, childId: ids.mateo, title: 'Sacar al perro', minutes: null, day: 'today' });
  DOG = res.task;
});

test('sync de Lucía: ve solo sus 2 tareas de hoy (la de mañana no), con «de Mamá · Ana»', () => {
  const res = ok('sync', { userId: ids.lucia });
  assert.equal(res.today, DAY1);
  assert.deepEqual(res.parent, { name: 'Ana', label: 'Mamá' });
  assert.equal(res.account.id, ids.lucia);
  assert.equal(res.tasks.length, 2);
  assert.deepEqual(res.tasks.map((t) => t.title).sort(), ['1 hora de inglés', 'Hacer la cama']);
  assert.equal(res.tasks.some((t) => t.id === TOM.id), false);
});

test('sync de Mateo: ve su tarea y el mismo «de Mamá · Ana»', () => {
  const res = ok('sync', { userId: ids.mateo });
  assert.deepEqual(res.parent, { name: 'Ana', label: 'Mamá' });
  assert.deepEqual(res.tasks.map((t) => t.title), ['Sacar al perro']);
});

test('sync de Ana (sin childId): primera hija = Lucía, con sus 3 tareas (incluida la de mañana)', () => {
  const res = ok('sync', { userId: ids.ana });
  assert.equal(res.today, DAY1);
  assert.equal(res.childId, ids.lucia);
  assert.deepEqual(res.children.map((c) => c.name), ['Lucía', 'Mateo']);
  assert.equal(res.children[0].pendingCount, 2);
  assert.equal(res.children[0].doneTodayCount, 0);
  assert.equal(res.children[0].runningEndsAt, null);
  assert.equal(res.children[1].pendingCount, 1);
  assert.equal(res.tasks.length, 3);
  assert.deepEqual(res.history, []);
});

test('sync de Ana con childId de Mateo: devuelve las tareas de Mateo', () => {
  const res = ok('sync', { userId: ids.ana, childId: ids.mateo });
  assert.equal(res.childId, ids.mateo);
  assert.deepEqual(res.tasks.map((t) => t.title), ['Sacar al perro']);
});

test('sync de Ana con un childId ajeno: vuelve a la primera hija', () => {
  const res = ok('sync', { userId: ids.ana, childId: ids.luis });
  assert.equal(res.childId, ids.lucia);
});

test('sync de Luis: aún no tiene hijos → lista vacía, sin errores', () => {
  const res = ok('sync', { userId: ids.luis });
  assert.deepEqual(res.children, []);
  assert.equal(res.childId, null);
  assert.deepEqual(res.tasks, []);
  assert.deepEqual(res.history, []);
});

test('sync con una cuenta que no existe → NOT_FOUND', () => {
  fails('sync', { userId: 'p_fantasma' }, 'NOT_FOUND');
});

/* ═══════════════════════════ 4. Temporizador ═══════════════════════════ */

section('4. Temporizador (iniciar, pausar, cuenta atrás)');

const target = (t) => (t.baseMinutes == null ? 0 : t.baseMinutes * 60 * t.daysPending);
const remaining = (t, now) => {
  let done = t.doneSeconds;
  if (t.timerState === 'running' && t.timerStartedAt != null) done += Math.max(0, (now - t.timerStartedAt) / 1000);
  return Math.max(0, target(t) - done);
};

test('timer: tarea sin reloj → INVALID; otro niño → FORBIDDEN; padre → FORBIDDEN', () => {
  fails('timer', { userId: ids.lucia, taskId: BED.id, op: 'start' }, 'INVALID');
  fails('timer', { userId: ids.mateo, taskId: ENG.id, op: 'start' }, 'FORBIDDEN');
  fails('timer', { userId: ids.ana, taskId: ENG.id, op: 'start' }, 'FORBIDDEN');
  fails('timer', { userId: ids.lucia, taskId: 't_no_existe', op: 'start' }, 'NOT_FOUND');
});

test('timer: Lucía inicia «1 hora de inglés» → running en el instante actual', () => {
  at(T0);
  const res = ok('timer', { userId: ids.lucia, taskId: ENG.id, op: 'start' });
  ENG = res.task;
  assert.equal(ENG.timerState, 'running');
  assert.equal(ENG.timerStartedAt, T0);
  assert.equal(ENG.doneSeconds, 0);
  assert.equal(remaining(ENG, T0), 3600);
});

test('timer: iniciar dos veces no reinicia la cuenta atrás', () => {
  at(T0 + 2 * MIN);
  const res = ok('timer', { userId: ids.lucia, taskId: ENG.id, op: 'start' });
  assert.equal(res.task.timerStartedAt, T0);
});

test('10 minutos después: sigue corriendo y quedan 50 min (sin tocar el reloj del servidor)', () => {
  at(T0 + 10 * MIN);
  const res = ok('sync', { userId: ids.lucia });
  const t = res.tasks.find((x) => x.id === ENG.id);
  assert.equal(t.timerState, 'running');
  assert.equal(t.timerStartedAt, T0);
  assert.equal(t.doneSeconds, 0);
  assert.equal(remaining(t, NOW), 3000);
});

test('pausar a los 10 min: doneSeconds = 600, en pausa y sin hora de inicio', () => {
  const res = ok('timer', { userId: ids.lucia, taskId: ENG.id, op: 'pause' });
  ENG = res.task;
  assert.equal(ENG.timerState, 'paused');
  assert.equal(ENG.timerStartedAt, null);
  assert.equal(ENG.doneSeconds, 600);
  assert.equal(remaining(ENG, NOW), 3000);
});

test('reanudar y pausar a los 30 min más: doneSeconds = 2400 (40 min hechos de 60)', () => {
  at(T0 + 11 * MIN);
  const start = ok('timer', { userId: ids.lucia, taskId: ENG.id, op: 'start' });
  assert.equal(start.task.timerState, 'running');
  assert.equal(start.task.timerStartedAt, T0 + 11 * MIN);

  at(T0 + 41 * MIN);
  const pause = ok('timer', { userId: ids.lucia, taskId: ENG.id, op: 'pause' });
  ENG = pause.task;
  assert.equal(ENG.timerState, 'paused');
  assert.equal(ENG.doneSeconds, 2400);
  assert.equal(ENG.daysPending, 1);
  assert.equal(target(ENG), 3600);
  assert.equal(remaining(ENG, NOW), 1200); // quedan 20 min para hoy
});

test('pausar una tarea que no está corriendo no cambia nada', () => {
  const res = ok('timer', { userId: ids.lucia, taskId: ENG.id, op: 'pause' });
  assert.equal(res.task.doneSeconds, 2400);
  assert.equal(res.task.timerState, 'paused');
});

/* ═══════════════════════════ 5. Paso al día siguiente y arrastre ═══════════════════════════ */

section('5. Paso al día siguiente y arrastre');

test('al día siguiente (25 dic): inglés pasa a 2 h objetivo y quedan 1 h 20 min (2 h − 40 min)', () => {
  at(T0 + 24 * HOUR); // 25 dic, 11:00 en Madrid
  const res = ok('sync', { userId: ids.lucia });
  assert.equal(res.today, DAY2);

  const eng = res.tasks.find((t) => t.id === ENG.id);
  assert.equal(eng.daysPending, 2);
  assert.equal(eng.currentDay, DAY2);
  assert.equal(eng.startDay, DAY1);
  assert.equal(eng.timerState, 'paused');
  assert.equal(eng.doneSeconds, 2400);
  assert.equal(target(eng), 7200); // 2 h
  assert.equal(remaining(eng, NOW), 4800); // 1 h 20 min
  ENG = eng;

  // La tarea normal también se arrastra (2 días pendientes) pero sin reloj.
  const bed = res.tasks.find((t) => t.id === BED.id);
  assert.equal(bed.daysPending, 2);
  assert.equal(bed.currentDay, DAY2);
  assert.equal(bed.baseMinutes, null);

  // La tarea programada para hoy aparece por primera vez y no está «arrastrada».
  const tom = res.tasks.find((t) => t.id === TOM.id);
  assert.equal(tom.startDay, DAY2);
  assert.equal(tom.currentDay, DAY2);
  assert.equal(tom.daysPending, 1);
});

test('si no se hubiera hecho nada, el objetivo sería 2 h (el arrastre suma, no reinicia)', () => {
  // Comprobación con la fórmula general: objetivo = base × días pendientes.
  const theoretical = { baseMinutes: 60, daysPending: 2 };
  assert.equal(theoretical.baseMinutes * 60 * theoretical.daysPending, 7200);
});

test('sync de Ana el día 25: Lucía tiene 3 pendientes (inglés, cama y leer); Mateo 1 (perro, 2 días)', () => {
  const res = ok('sync', { userId: ids.ana });
  assert.equal(res.today, DAY2);
  const lucia = res.children.find((c) => c.id === ids.lucia);
  const mateo = res.children.find((c) => c.id === ids.mateo);
  assert.equal(lucia.pendingCount, 3);
  assert.equal(lucia.doneTodayCount, 0);
  assert.equal(lucia.runningEndsAt, null);
  assert.equal(mateo.pendingCount, 1);
  assert.equal(mateo.runningEndsAt, null);
  const mateoView = ok('sync', { userId: ids.mateo });
  const dog = mateoView.tasks.find((t) => t.id === DOG.id);
  assert.equal(dog.daysPending, 2);
  assert.equal(dog.currentDay, DAY2);
});

test('mientras el hijo estudia, la madre ve el temporizador en marcha y cuándo termina', () => {
  at(T0 + 24 * HOUR);
  const start = ok('timer', { userId: ids.lucia, taskId: ENG.id, op: 'start' });
  assert.equal(start.task.timerState, 'running');
  assert.equal(start.task.timerStartedAt, NOW);
  const expectedEnd = NOW + 4800 * 1000; // 1 h 20 min restantes

  at(NOW + 2 * MIN);
  const res = ok('sync', { userId: ids.ana });
  const lucia = res.children.find((c) => c.id === ids.lucia);
  assert.equal(lucia.runningEndsAt, expectedEnd);
  assert.equal(lucia.pendingCount, 3);
  const eng = res.tasks.find((t) => t.id === ENG.id);
  assert.equal(eng.timerState, 'running');
  assert.equal(eng.timerStartedAt, T0 + 24 * HOUR);
  assert.equal(remaining(eng, NOW), 4680);
});

test('la madre pausa... digo, la hija pausa a los 2 min: doneSeconds = 2520 y se guarda en la hoja', () => {
  const res = ok('timer', { userId: ids.lucia, taskId: ENG.id, op: 'pause' });
  ENG = res.task;
  assert.equal(ENG.timerState, 'paused');
  assert.equal(ENG.doneSeconds, 2520);
  assert.equal(remaining(ENG, NOW), 4680);
  const row = sheetRows('Tareas').find((r) => r[0] === ENG.id);
  assert.equal(row[9], '2520'); // doneSeconds
  assert.equal(row[10], 'paused'); // timerState
  assert.equal(row[11], ''); // timerStartedAt
});

/* ═══════════════════════════ 6. El temporizador llega a cero ═══════════════════════════ */

section('6. El temporizador llega a cero');

test('Mateo empieza «Ordenar» (20 min) y a los 21 min la tarea se marca sola como hecha', () => {
  const created = ok('createTask', { parentId: ids.ana, childId: ids.mateo, title: 'Ordenar', minutes: 20, day: 'today' });
  ORD = created.task;
  const S = NOW;
  const start = ok('timer', { userId: ids.mateo, taskId: ORD.id, op: 'start' });
  assert.equal(start.task.timerState, 'running');

  at(S + 5 * MIN);
  const mid = ok('sync', { userId: ids.mateo });
  const running = mid.tasks.find((t) => t.id === ORD.id);
  assert.equal(running.timerState, 'running');
  assert.equal(running.completed, false);
  assert.equal(remaining(running, NOW), 900);

  // La madre lo ve en marcha.
  const parentMid = ok('sync', { userId: ids.ana, childId: ids.mateo });
  const mateoMid = parentMid.children.find((c) => c.id === ids.mateo);
  assert.equal(mateoMid.runningEndsAt, S + 20 * MIN);
  assert.equal(mateoMid.pendingCount, 2);

  // Pasan 16 minutos más (21 en total): nadie pulsa nada, el servidor lo cierra.
  at(S + 21 * MIN);
  const res = ok('sync', { userId: ids.mateo });
  const ord = res.tasks.find((t) => t.id === ORD.id);
  assert.equal(ord.completed, true);
  assert.equal(ord.completedAt, S + 20 * MIN); // terminó justo a los 20 min, no a los 21
  assert.equal(ord.completedDay, DAY2);
  assert.equal(ord.doneSeconds, 1200);
  assert.equal(ord.timerState, 'paused');
  assert.equal(ord.timerStartedAt, null);
  ORD = ord;
});

test('el padre ve el progreso: Mateo 1 hecha hoy, 0 pendientes de hoy... (el perro sigue pendiente)', () => {
  const res = ok('sync', { userId: ids.ana, childId: ids.mateo });
  const mateo = res.children.find((c) => c.id === ids.mateo);
  assert.equal(mateo.doneTodayCount, 1);
  assert.equal(mateo.pendingCount, 1); // «Sacar al perro»
  assert.equal(mateo.runningEndsAt, null);
  const ord = res.tasks.find((t) => t.id === ORD.id);
  assert.equal(ord.completed, true);
  assert.equal(res.history.length, 0); // lo hecho hoy no es historial
});

test('empezar una tarea ya hecha → INVALID', () => {
  fails('timer', { userId: ids.mateo, taskId: ORD.id, op: 'start' }, 'INVALID');
});

/* ═══════════════════════════ 7. Medianoche con el reloj en marcha ═══════════════════════════ */

section('7. Medianoche con el reloj en marcha');

test('un temporizador que cruza la medianoche se pausa, guarda lo avanzado y arrastra el resto', () => {
  // 25 dic, 10:00 en Madrid: creamos «Estudiar» (20 min) para Mateo.
  at(RealDate.UTC(2026, 11, 25, 9, 0, 0));
  EST = ok('createTask', { parentId: ids.ana, childId: ids.mateo, title: 'Estudiar', minutes: 20, day: 'today' }).task;

  // 23:50 en Madrid: empieza.
  at(RealDate.UTC(2026, 11, 25, 22, 50, 0));
  const start = ok('timer', { userId: ids.mateo, taskId: EST.id, op: 'start' });
  assert.equal(start.task.timerState, 'running');

  // 00:05 del 26 en Madrid (23:05 UTC): ha pasado la medianoche.
  at(RealDate.UTC(2026, 11, 25, 23, 5, 0));
  const res = ok('sync', { userId: ids.mateo });
  assert.equal(res.today, DAY3);
  const est = res.tasks.find((t) => t.id === EST.id);
  assert.equal(est.currentDay, DAY3);
  assert.equal(est.daysPending, 2);
  assert.equal(est.timerState, 'paused');
  assert.equal(est.timerStartedAt, null);
  assert.equal(est.doneSeconds, 900); // 15 min avanzados antes de medianoche
  assert.equal(target(est), 2400); // 20 min × 2 días
  assert.equal(remaining(est, NOW), 1500); // quedan 25 min
  EST = est;

  // La tarea de ayer hecha (Ordenar) ya no sale en la hoja de Mateo...
  assert.equal(res.tasks.some((t) => t.id === ORD.id), false);
  // ...y «Sacar al perro» lleva 3 días pendientes.
  const dog = res.tasks.find((t) => t.id === DOG.id);
  assert.equal(dog.daysPending, 3);
  assert.equal(dog.currentDay, DAY3);
});

test('el historial del padre muestra lo hecho en días anteriores (Ordenar, de ayer)', () => {
  const res = ok('sync', { userId: ids.ana, childId: ids.mateo });
  assert.equal(res.today, DAY3);
  assert.equal(res.history.length, 1);
  assert.equal(res.history[0].id, ORD.id);
  assert.equal(res.history[0].completedDay, DAY2);
  assert.equal(res.children.find((c) => c.id === ids.mateo).doneTodayCount, 0);
  assert.equal(res.children.find((c) => c.id === ids.mateo).pendingCount, 2); // perro + estudiar
});

test('Lucía el día 26: inglés 3 días → 3 h objetivo, 42 min hechos, quedan 2 h 18 min', () => {
  at(RealDate.UTC(2026, 11, 26, 10, 0, 0)); // 26 dic, 11:00 Madrid
  const res = ok('sync', { userId: ids.lucia });
  assert.equal(res.today, DAY3);
  const eng = res.tasks.find((t) => t.id === ENG.id);
  assert.equal(eng.daysPending, 3);
  assert.equal(eng.currentDay, DAY3);
  assert.equal(eng.doneSeconds, 2520);
  assert.equal(eng.timerState, 'paused');
  assert.equal(target(eng), 10800); // 3 h
  assert.equal(remaining(eng, NOW), 8280); // 2 h 18 min
  ENG = eng;
  assert.equal(res.tasks.find((t) => t.id === BED.id).daysPending, 3);
  assert.equal(res.tasks.find((t) => t.id === TOM.id).daysPending, 2); // «Leer» era para el 25
});

/* ═══════════════════════════ 8. Marcar, deshacer, editar y borrar ═══════════════════════════ */

section('8. Marcar, deshacer, editar y borrar');

test('Marcar y deshacer una tarea sin reloj (Lucía marca «Hacer la cama»)', () => {
  const done = ok('complete', { userId: ids.lucia, taskId: BED.id }).task;
  assert.equal(done.completed, true);
  assert.equal(done.completedAt, NOW);
  assert.equal(done.completedDay, DAY3);
  assert.equal(done.doneSeconds, 0);
  assert.equal(done.timerState, 'idle');

  const childView = ok('sync', { userId: ids.lucia });
  assert.equal(childView.tasks.some((t) => t.id === BED.id && t.completed), true);

  const undone = ok('uncomplete', { userId: ids.lucia, taskId: BED.id }).task;
  assert.equal(undone.completed, false);
  assert.equal(undone.completedAt, null);
  assert.equal(undone.completedDay, null);
  assert.equal(undone.doneSeconds, 0);
  BED = undone;
});

test('marcar una tarea con reloj a mano la da por terminada (objetivo completo)', () => {
  const done = ok('complete', { userId: ids.lucia, taskId: ENG.id }).task;
  assert.equal(done.completed, true);
  assert.equal(done.doneSeconds, 10800);
  assert.equal(done.timerState, 'paused');
  assert.equal(done.timerStartedAt, null);

  // Deshacer una tarea con reloj la deja a cero, lista para empezar de nuevo.
  const undone = ok('uncomplete', { userId: ids.lucia, taskId: ENG.id }).task;
  assert.equal(undone.completed, false);
  assert.equal(undone.doneSeconds, 0);
  assert.equal(undone.timerState, 'idle');
  assert.equal(undone.timerStartedAt, null);
  assert.equal(undone.daysPending, 3);
  ENG = undone;
});

test('la madre también puede marcar y desmarcar las tareas de su hija', () => {
  const done = ok('complete', { userId: ids.ana, taskId: BED.id }).task;
  assert.equal(done.completed, true);
  assert.equal(done.completedDay, DAY3);
  const undone = ok('uncomplete', { userId: ids.ana, taskId: BED.id }).task;
  assert.equal(undone.completed, false);
  BED = undone;
});

test('nadie puede tocar tareas ajenas: ni Mateo las de Lucía, ni Luis las de Ana', () => {
  fails('complete', { userId: ids.mateo, taskId: BED.id }, 'FORBIDDEN');
  fails('uncomplete', { userId: ids.luis, taskId: BED.id }, 'FORBIDDEN');
  fails('updateTask', { parentId: ids.luis, taskId: BED.id, title: 'Mía', minutes: null }, 'NOT_FOUND');
  fails('updateTask', { parentId: ids.lucia, taskId: BED.id, title: 'Mía', minutes: null }, 'FORBIDDEN');
  fails('deleteTask', { parentId: ids.luis, taskId: BED.id }, 'NOT_FOUND');
  fails('deleteTask', { parentId: ids.lucia, taskId: BED.id }, 'FORBIDDEN');
  fails('deleteTask', { parentId: ids.ana, taskId: 't_no_existe' }, 'NOT_FOUND');
  fails('updateTask', { parentId: ids.ana, taskId: 't_no_existe', title: 'X', minutes: null }, 'NOT_FOUND');
});

test('editar una tarea hecha de ayer: cambiar minutos recalcula el tiempo hecho', () => {
  const res = ok('updateTask', { parentId: ids.ana, taskId: ORD.id, title: 'Ordenar el cuarto', minutes: 30 });
  ORD_MIN = res.task;
  assert.equal(ORD_MIN.title, 'Ordenar el cuarto');
  assert.equal(ORD_MIN.baseMinutes, 30);
  assert.equal(ORD_MIN.completed, true);
  assert.equal(ORD_MIN.daysPending, 1);
  assert.equal(ORD_MIN.doneSeconds, 1800); // 30 min × 1 día
  assert.equal(ORD_MIN.updatedAt, NOW);
});

test('editar una tarea para quitarle el reloj la deja sin temporizador', () => {
  const res = ok('updateTask', { parentId: ids.ana, taskId: ORD.id, title: 'Ordenar el cuarto', minutes: null });
  assert.equal(res.task.baseMinutes, null);
  assert.equal(res.task.doneSeconds, 0);
  assert.equal(res.task.timerState, 'idle');
  assert.equal(res.task.timerStartedAt, null);
  assert.equal(res.task.completed, true); // sigue hecha
});

test('editar una tarea pendiente con reloj: los minutos hechos nunca superan el nuevo objetivo', () => {
  at(NOW);
  const res = ok('updateTask', { parentId: ids.ana, taskId: ENG.id, title: 'Inglés (repaso)', minutes: 10 });
  // Objetivo nuevo = 10 min × 3 días = 1800 s; lo hecho era 0 → sigue 0.
  assert.equal(res.task.baseMinutes, 10);
  assert.equal(res.task.daysPending, 3);
  assert.equal(res.task.doneSeconds, 0);
  assert.equal(res.task.timerState, 'idle');
  assert.equal(target(res.task), 1800);
  ENG = res.task;

  // Ahora hacemos 5 min y bajamos el objetivo a 5 min × 3 días = 900 s.
  ok('timer', { userId: ids.lucia, taskId: ENG.id, op: 'start' });
  at(NOW + 5 * MIN);
  ok('timer', { userId: ids.lucia, taskId: ENG.id, op: 'pause' });
  const cut = ok('updateTask', { parentId: ids.ana, taskId: ENG.id, title: 'Inglés (repaso)', minutes: 2 });
  // Objetivo nuevo = 2 min × 3 días = 360 s; lo hecho (300 s) cabe → 300.
  assert.equal(cut.task.doneSeconds, 300);
  const cut2 = ok('updateTask', { parentId: ids.ana, taskId: ENG.id, title: 'Inglés (repaso)', minutes: 1 });
  // Objetivo nuevo = 1 min × 3 días = 180 s; lo hecho (300 s) se recorta a 180.
  assert.equal(cut2.task.doneSeconds, 180);
  ENG = cut2.task;
});

test('editar: título vacío o minutos inválidos → INVALID', () => {
  fails('updateTask', { parentId: ids.ana, taskId: ENG.id, title: ' ', minutes: 10 }, 'INVALID');
  fails('updateTask', { parentId: ids.ana, taskId: ENG.id, title: 'X', minutes: 0 }, 'INVALID');
  fails('updateTask', { parentId: ids.ana, taskId: ENG.id, title: 'X', minutes: 999 }, 'INVALID');
});

test('deshacer una tarea hecha ayer → INVALID (solo se deshacen las de hoy)', () => {
  // «Leer» (programada para el 25) se hace el 26.
  const done = ok('complete', { userId: ids.lucia, taskId: TOM.id }).task;
  assert.equal(done.completedDay, DAY3);

  // Al día siguiente ya no se puede deshacer.
  at(RealDate.UTC(2026, 11, 27, 10, 0, 0)); // 27 dic, 11:00 Madrid → DAY4
  const res = fails('uncomplete', { userId: ids.lucia, taskId: TOM.id }, 'INVALID');
  assert.match(res.message, /hechas hoy/);
});

test('lo hecho ayer desaparece de la hoja del hijo y pasa al historial del padre', () => {
  const childView = ok('sync', { userId: ids.lucia });
  assert.equal(childView.today, DAY4);
  assert.equal(childView.tasks.some((t) => t.id === TOM.id), false);

  const parentView = ok('sync', { userId: ids.ana });
  assert.equal(parentView.history.length, 1); // solo «Leer»: es lo único de Lucía hecho antes de hoy
  const tom = parentView.history[0];
  assert.equal(tom.id, TOM.id);
  assert.equal(tom.completedDay, DAY3);

  // Las de Mateo hechas el 25 («Ordenar») están en el historial de Mateo, no en el de Lucía.
  const mateoView = ok('sync', { userId: ids.ana, childId: ids.mateo });
  assert.equal(mateoView.history.length, 1);
  assert.equal(mateoView.history[0].id, ORD.id);
  assert.equal(mateoView.history[0].completedDay, DAY2);
  assert.equal(mateoView.history[0].title, 'Ordenar el cuarto');
});

test('borrar una tarea la elimina de la hoja y de las vistas', () => {
  const before = ok('sync', { userId: ids.lucia }).tasks.length;
  ok('deleteTask', { parentId: ids.ana, taskId: TOM.id });
  const after = ok('sync', { userId: ids.lucia });
  assert.equal(after.tasks.length, before);
  assert.equal(after.tasks.some((t) => t.id === TOM.id), false);
  fails('deleteTask', { parentId: ids.ana, taskId: TOM.id }, 'NOT_FOUND');
  // La fila ya no está en la hoja.
  assert.equal(sheetRows('Tareas').some((r) => r[0] === TOM.id), false);
});

test('«Marcar como hecha» dos veces no cambia la hora de fin', () => {
  at(RealDate.UTC(2026, 11, 27, 10, 0, 0));
  const first = ok('complete', { userId: ids.lucia, taskId: BED.id }).task;
  at(NOW + 5 * MIN);
  const second = ok('complete', { userId: ids.lucia, taskId: BED.id }).task;
  assert.equal(second.completedAt, first.completedAt);
  assert.equal(second.completedDay, DAY4);
  BED = second;
});

/* ═══════════════════════════ 9. Historial, persistencia y cierre ═══════════════════════════ */

section('9. Historial, persistencia y cierre');

test('el historial guarda como máximo las 30 tareas hechas más recientes', () => {
  at(RealDate.UTC(2026, 11, 27, 11, 0, 0)); // 27 dic, 12:00 Madrid → DAY4
  const created = [];
  for (let i = 0; i < 32; i++) {
    const t = ok('createTask', {
      parentId: ids.ana, childId: ids.lucia, title: `Extra ${i + 1}`, minutes: null, day: 'today',
    }).task;
    created.push(t);
    at(NOW + 1000);
    ok('complete', { userId: ids.lucia, taskId: t.id });
    at(NOW + 1000);
  }

  at(RealDate.UTC(2026, 11, 28, 10, 0, 0)); // 28 dic, 11:00 Madrid → DAY5
  const res = ok('sync', { userId: ids.ana });
  assert.equal(res.today, DAY5);
  assert.equal(res.history.length, 30);
  // La más reciente es la última creada; la más antigua del top 30 es «Extra 3».
  assert.equal(res.history[0].title, 'Extra 32');
  assert.equal(res.history[29].title, 'Extra 3');
  for (let i = 1; i < res.history.length; i++) {
    assert.ok(res.history[i - 1].completedAt >= res.history[i].completedAt, 'orden descendente');
  }
  // Las de días anteriores siguen en la hoja (no se borran), solo se limita la vista.
  const extraRows = sheetRows('Tareas').filter((r) => String(r[3]).startsWith('Extra '));
  assert.equal(extraRows.length, 32);
});

test('persistencia: todo se guarda en las hojas y sobrevive a una ejecución nueva', () => {
  // «Reiniciamos» el script (nuevo contexto de VM) con la misma hoja en memoria.
  const fresh = vm.createContext({
    ...sandbox,
    SpreadsheetApp: { getActiveSpreadsheet: () => state.ss, openById: () => state.ss },
  });
  new vm.Script(code, { filename: 'apps-script/Code.gs' }).runInContext(fresh);
  const res = JSON.parse(
    fresh.doPost({ postData: { contents: JSON.stringify({ action: 'sync', userId: ids.ana }) } }).text,
  );
  assert.equal(res.ok, true);
  assert.equal(res.childId, ids.lucia);
  assert.equal(res.children.length, 2);
  assert.equal(res.history.length, 30);
  const lucia = res.children.find((c) => c.id === ids.lucia);
  assert.equal(lucia.pendingCount, 1); // solo inglés: la cama se hizo el día 27
  assert.equal(lucia.doneTodayCount, 0); // lo de ayer ya es historial
  assert.equal(res.tasks.length, 1);

  // Y las cuentas siguen ahí (con la clave de Ana funcionando).
  const login = JSON.parse(
    fresh.doPost({ postData: { contents: JSON.stringify({ action: 'login', gmail: 'ana@gmail.com', pin: '2468' }) } }).text,
  );
  assert.equal(login.ok, true);
  assert.equal(login.account.id, ids.ana);
});

test('los datos de la hoja son coherentes: todas las tareas tienen dueño, título y días ≥ 1', () => {
  const rows = sheetRows('Tareas').slice(1).filter((r) => r[0]);
  assert.equal(rows.length, 37); // 38 creadas − 1 borrada
  for (const r of rows) {
    assert.ok(String(r[1]).startsWith('c_'), 'childId con prefijo c_');
    assert.ok(String(r[2]).startsWith('p_'), 'parentId con prefijo p_');
    assert.ok(String(r[3]).length > 0, 'título no vacío');
    assert.ok(Number(r[8]) >= 1, 'daysPending ≥ 1');
    assert.ok(['idle', 'running', 'paused'].includes(r[10]), 'timerState válido');
    assert.ok(['0', '1'].includes(r[12]), 'completed es 0 o 1');
    assert.ok(!String(r[6]).includes('FECHA'), 'fechas guardadas como texto, no convertidas');
    assert.ok(!String(r[7]).includes('FECHA'), 'fechas guardadas como texto, no convertidas');
  }
});

test('seedDemo no está disponible con Google conectado → FORBIDDEN', () => {
  fails('seedDemo', {}, 'FORBIDDEN');
});

test('las tareas de un hijo nunca aparecen en la hoja de otro', () => {
  const mateo = ok('sync', { userId: ids.mateo });
  assert.equal(mateo.tasks.some((t) => t.childId !== ids.mateo), false);
  const lucia = ok('sync', { userId: ids.lucia });
  assert.equal(lucia.tasks.some((t) => t.childId !== ids.lucia), false);
});

/* ═══════════════════════════ Resultado ═══════════════════════════ */

console.log('\n' + '─'.repeat(60));
if (failures.length === 0) {
  console.log(`✅ ${passed} pruebas superadas. El backend de Apps Script funciona.`);
  process.exit(0);
} else {
  console.log(`❌ ${failures.length} prueba(s) fallida(s) de ${passed + failures.length}:`);
  for (const f of failures) console.log('   · ' + f.name);
  process.exit(1);
}
