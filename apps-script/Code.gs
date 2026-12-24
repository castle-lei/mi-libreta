/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  Mi Libreta · Backend en Google Apps Script
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *  Guarda las cuentas y las tareas en TU hoja de cálculo de Google (las hojas
 *  «Cuentas» y «Tareas» se crean solas la primera vez).
 *
 *  CÓMO INSTALARLO (resumen; los pasos completos están en el README):
 *   1. Crea una hoja de cálculo en blanco en https://sheets.new
 *   2. Menú Extensiones → Apps Script.
 *   3. Borra el contenido de Código.gs, pega este archivo entero y guarda.
 *   4. Implementar → Nueva implementación → Tipo: Aplicación web
 *        · Ejecutar como: Yo
 *        · Quién puede acceder: Cualquier persona
 *   5. Copia la URL que termina en /exec y pégala en src/config.ts
 *      (APPS_SCRIPT_URL). Si el script es independiente (no vinculado a la
 *      hoja), crea la propiedad SPREADSHEET_ID en Configuración del proyecto
 *      con el ID de la hoja.
 *
 *  Cada cambio que hagas en el código se publica con:
 *      Implementar → Gestionar implementaciones → ✏️ → Nueva versión.
 *
 *  AVISO: el acceso es «quien tenga la URL», sin contraseña real. La clave de
 *  4 números del padre/madre solo evita que un hijo entre en su perfil; no es
 *  seguridad de nivel bancario. No pongas aquí datos sensibles.
 * ═══════════════════════════════════════════════════════════════════════════
 */

var SHEET_ACCOUNTS = 'Cuentas';
var SHEET_TASKS = 'Tareas';

var ACCOUNT_COLS = ['id', 'role', 'label', 'name', 'gmail', 'pinHash', 'parentId', 'createdAt'];
var TASK_COLS = [
  'id', 'childId', 'parentId', 'title', 'baseMinutes', 'createdAt',
  'startDay', 'currentDay', 'daysPending', 'doneSeconds', 'timerState', 'timerStartedAt',
  'completed', 'completedAt', 'completedDay', 'updatedAt',
];

var GMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/* ═══════════════════════════════════════════════════════════════════════════
   Puntos de entrada HTTP
   ═══════════════════════════════════════════════════════════════════════════ */

/** GET: sirve para comprobar que la implementación está publicada y viva. */
function doGet() {
  return json_({
    ok: true,
    service: 'mi-libreta',
    message: 'El servidor de Mi Libreta está funcionando. Ábrelo desde la app.',
    now: Date.now(),
  });
}

/** POST: todas las acciones de la app (login, sync, createTask, ...). */
function doPost(e) {
  var now = Date.now();
  var action = '';
  var payload = {};

  try {
    payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    action = String(payload.action || '');
  } catch (err) {
    return json_({ ok: false, error: 'BAD_REQUEST', message: 'La petición no es válida.', now: now });
  }
  if (!action) {
    return json_({ ok: false, error: 'BAD_REQUEST', message: 'La petición no es válida (falta la acción).', now: now });
  }

  var lock = LockService.getScriptLock();
  var locked = false;

  try {
    // Una sola ejecución a la vez: evita que dos móviles se pisen al escribir.
    locked = lock.tryLock(25000);
    if (!locked) {
      return json_({
        ok: false,
        error: 'BUSY',
        message: 'El servidor está ocupado. Inténtalo otra vez en unos segundos.',
        now: now,
      });
    }

    var ctx = loadStore_();
    var data;
    try {
      data = route_(action, payload, ctx, now);
    } catch (err) {
      if (err && err.apiError) {
        return json_({ ok: false, error: err.code, message: err.message, now: now });
      }
      throw err;
    }

    if (ctx.accountsDirty || ctx.tasksDirty) saveStore_(ctx);

    var out = { ok: true };
    for (var k in data) {
      if (Object.prototype.hasOwnProperty.call(data, k)) out[k] = data[k];
    }
    out.now = now;
    return json_(out);
  } catch (err) {
    return json_({
      ok: false,
      error: 'ERROR',
      message: 'Algo ha fallado en el servidor: ' + (err && err.message ? err.message : String(err)),
      now: now,
    });
  } finally {
    if (locked) {
      try {
        lock.releaseLock();
      } catch (ignored) {
        /* nada */
      }
    }
  }
}

/**
 * Ejecuta esta función UNA VEZ desde el editor (botón ▶) si quieres crear las
 * hojas «Cuentas» y «Tareas» a mano antes de usar la app. No borra nada.
 */
function configurar() {
  var ctx = loadStore_();
  ctx.timeZone = getTimeZone_(ctx.ss);
  return 'Hojas listas: ' + SHEET_ACCOUNTS + ' y ' + SHEET_TASKS + ' (zona horaria: ' + ctx.timeZone + ')';
}

/* ═══════════════════════════════════════════════════════════════════════════
   Utilidades generales
   ═══════════════════════════════════════════════════════════════════════════ */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function apiError_(code, message) {
  var err = new Error(message);
  err.apiError = true;
  err.code = code;
  return err;
}

function isBlank_(v) {
  return v === null || v === undefined || v === '';
}

function num_(v) {
  var n = Number(v);
  return isFinite(n) ? n : 0;
}

function numOrNull_(v) {
  if (isBlank_(v)) return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

function str_(v) {
  return isBlank_(v) ? '' : String(v);
}

function round3_(n) {
  return Math.round(n * 1000) / 1000;
}

function uid_(prefix) {
  var uuid = Utilities.getUuid().replace(/-/g, '');
  return prefix + '_' + uuid.slice(0, 14);
}

function normalizeGmail_(v) {
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
}

function requireGmail_(v) {
  var g = normalizeGmail_(v);
  if (!GMAIL_RE.test(g)) throw apiError_('INVALID', 'Escribe un Gmail válido (ejemplo: nombre@gmail.com).');
  return g;
}

function requireText_(v, max, emptyMsg) {
  var s = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (!s) throw apiError_('INVALID', emptyMsg);
  if (s.length > max) throw apiError_('INVALID', 'Como máximo ' + max + ' caracteres.');
  return s;
}

function parseMinutes_(v) {
  if (v === null || v === undefined || v === '') return null;
  var n = Number(v);
  if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 720) {
    throw apiError_('INVALID', 'La duración debe ser de 1 a 720 minutos (12 horas como máximo).');
  }
  return n;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Fechas (siempre en la zona horaria de la hoja de cálculo)
   ═══════════════════════════════════════════════════════════════════════════ */

function getTimeZone_(ss) {
  var tz = '';
  try {
    tz = ss.getSpreadsheetTimeZone();
  } catch (err) {
    tz = '';
  }
  if (!tz) {
    try {
      tz = Session.getScriptTimeZone();
    } catch (err2) {
      tz = '';
    }
  }
  return tz || 'Europe/Madrid';
}

/** Día local (YYYY-MM-DD) de una marca de tiempo. */
function dayOf_(ms, tz) {
  return Utilities.formatDate(new Date(ms), tz, 'yyyy-MM-dd');
}

function dayToUTC_(day) {
  var p = String(day).split('-');
  return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

/** Días completos de `from` a `to` (puede ser negativo). */
function diffDays_(from, to) {
  return Math.round((dayToUTC_(to) - dayToUTC_(from)) / 86400000);
}

function addDays_(day, n) {
  return Utilities.formatDate(new Date(dayToUTC_(day) + n * 86400000), 'UTC', 'yyyy-MM-dd');
}

/* ═══════════════════════════════════════════════════════════════════════════
   Almacenamiento en la hoja de cálculo
   ═══════════════════════════════════════════════════════════════════════════ */

function getSpreadsheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  throw new Error(
    'No encuentro la hoja de cálculo. Vincula el script a una hoja (Extensiones → Apps Script) ' +
      'o crea la propiedad SPREADSHEET_ID con el ID de tu hoja.',
  );
}

function ensureSheet_(ss, name, cols) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);

  var lastCol = sheet.getLastColumn();
  var header = [];
  if (sheet.getLastRow() >= 1 && lastCol >= cols.length) {
    header = sheet.getRange(1, 1, 1, cols.length).getDisplayValues()[0];
  }
  var ok = header.length === cols.length;
  for (var i = 0; ok && i < cols.length; i++) {
    if (header[i] !== cols[i]) ok = false;
  }
  if (!ok) {
    sheet.getRange(1, 1, 1, cols.length).setValues([cols]);
    sheet.getRange(1, 1, 1, cols.length).setFontWeight('bold');
  }
  return sheet;
}

function readRows_(sheet, cols) {
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var values = sheet.getRange(2, 1, last - 1, cols.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    if (isBlank_(row[0])) continue;
    var obj = {};
    for (var j = 0; j < cols.length; j++) obj[cols[j]] = row[j];
    out.push(obj);
  }
  return out;
}

function writeRows_(sheet, cols, rows) {
  var last = sheet.getLastRow();
  if (last > 1) sheet.getRange(2, 1, last - 1, cols.length).clearContent();
  if (!rows.length) return;
  var range = sheet.getRange(2, 1, rows.length, cols.length);
  // Texto plano: así «2026-12-24» o los Gmails no se convierten en fechas/números.
  range.setNumberFormat('@');
  range.setValues(rows);
}

function loadStore_() {
  var ss = getSpreadsheet_();
  var shAccounts = ensureSheet_(ss, SHEET_ACCOUNTS, ACCOUNT_COLS);
  var shTasks = ensureSheet_(ss, SHEET_TASKS, TASK_COLS);

  var accounts = readRows_(shAccounts, ACCOUNT_COLS).map(function (r) {
    return {
      id: str_(r.id),
      role: str_(r.role) === 'child' ? 'child' : 'parent',
      label: str_(r.label),
      name: str_(r.name),
      gmail: str_(r.gmail).toLowerCase(),
      pinHash: isBlank_(r.pinHash) ? null : str_(r.pinHash),
      parentId: isBlank_(r.parentId) ? null : str_(r.parentId),
      createdAt: num_(r.createdAt),
    };
  });

  var tasks = readRows_(shTasks, TASK_COLS).map(function (r) {
    var state = str_(r.timerState);
    return {
      id: str_(r.id),
      childId: str_(r.childId),
      parentId: str_(r.parentId),
      title: str_(r.title),
      baseMinutes: numOrNull_(r.baseMinutes),
      createdAt: num_(r.createdAt),
      startDay: str_(r.startDay),
      currentDay: str_(r.currentDay),
      daysPending: Math.max(1, num_(r.daysPending) || 1),
      doneSeconds: num_(r.doneSeconds),
      timerState: state === 'running' || state === 'paused' ? state : 'idle',
      timerStartedAt: numOrNull_(r.timerStartedAt),
      completed: num_(r.completed) === 1 || str_(r.completed).toUpperCase() === 'TRUE',
      completedAt: numOrNull_(r.completedAt),
      completedDay: isBlank_(r.completedDay) ? null : str_(r.completedDay),
      updatedAt: num_(r.updatedAt),
    };
  });

  return {
    ss: ss,
    shAccounts: shAccounts,
    shTasks: shTasks,
    timeZone: getTimeZone_(ss),
    accounts: accounts,
    tasks: tasks,
    accountsDirty: false,
    tasksDirty: false,
  };
}

function saveStore_(ctx) {
  if (ctx.accountsDirty) {
    writeRows_(
      ctx.shAccounts,
      ACCOUNT_COLS,
      ctx.accounts.map(function (a) {
        return [
          a.id, a.role, a.label, a.name, a.gmail, a.pinHash || '', a.parentId || '', String(a.createdAt),
        ];
      }),
    );
    ctx.accountsDirty = false;
  }
  if (ctx.tasksDirty) {
    writeRows_(
      ctx.shTasks,
      TASK_COLS,
      ctx.tasks.map(function (t) {
        return [
          t.id,
          t.childId,
          t.parentId,
          t.title,
          t.baseMinutes === null ? '' : String(t.baseMinutes),
          String(t.createdAt),
          t.startDay,
          t.currentDay,
          String(t.daysPending),
          String(t.doneSeconds),
          t.timerState,
          t.timerStartedAt === null ? '' : String(t.timerStartedAt),
          t.completed ? '1' : '0',
          t.completedAt === null ? '' : String(t.completedAt),
          t.completedDay || '',
          String(t.updatedAt),
        ];
      }),
    );
    ctx.tasksDirty = false;
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   Cuentas, claves y tareas
   ═══════════════════════════════════════════════════════════════════════════ */

function hashPin_(gmail, pin) {
  var raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    'mi-libreta|' + gmail + '|' + pin,
    Utilities.Charset.UTF_8,
  );
  var hex = '';
  for (var i = 0; i < raw.length; i++) {
    var b = raw[i] < 0 ? raw[i] + 256 : raw[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

/** Lo que se envía al navegador: nunca incluye el hash de la clave. */
function publicAccount_(a) {
  return {
    id: a.id,
    role: a.role,
    label: a.label,
    name: a.name,
    gmail: a.gmail,
    parentId: a.parentId,
    hasPin: Boolean(a.pinHash),
    createdAt: a.createdAt,
  };
}

function cloneTask_(t) {
  return {
    id: t.id,
    childId: t.childId,
    parentId: t.parentId,
    title: t.title,
    baseMinutes: t.baseMinutes,
    createdAt: t.createdAt,
    startDay: t.startDay,
    currentDay: t.currentDay,
    daysPending: t.daysPending,
    doneSeconds: t.doneSeconds,
    timerState: t.timerState,
    timerStartedAt: t.timerStartedAt,
    completed: t.completed,
    completedAt: t.completedAt,
    completedDay: t.completedDay,
    updatedAt: t.updatedAt,
  };
}

function getAccount_(ctx, id, msg) {
  var acc = null;
  for (var i = 0; i < ctx.accounts.length; i++) {
    if (ctx.accounts[i].id === id) {
      acc = ctx.accounts[i];
      break;
    }
  }
  if (!acc) throw apiError_('NOT_FOUND', msg || 'Tu cuenta ya no existe. Vuelve a entrar.');
  return acc;
}

function findTask_(ctx, taskId) {
  for (var i = 0; i < ctx.tasks.length; i++) {
    if (ctx.tasks[i].id === taskId) return ctx.tasks[i];
  }
  return null;
}

function gmailExists_(ctx, gmail) {
  for (var i = 0; i < ctx.accounts.length; i++) {
    if (ctx.accounts[i].gmail === gmail) return true;
  }
  return false;
}

/** Segundos objetivo: minutos base × días pendientes (crece cada día que pasa). */
function targetSeconds_(task) {
  if (task.baseMinutes === null || task.baseMinutes === undefined) return 0;
  return task.baseMinutes * 60 * task.daysPending;
}

function completeTask_(task, at, tz) {
  task.doneSeconds = targetSeconds_(task);
  task.timerState = task.baseMinutes !== null ? 'paused' : 'idle';
  task.timerStartedAt = null;
  task.completed = true;
  task.completedAt = at;
  task.completedDay = dayOf_(at, tz);
  task.updatedAt = at;
}

/**
 * Puesta al día: completa los temporizadores que ya llegaron a cero y arrastra
 * al día de hoy las tareas pendientes de días anteriores (sumando días al
 * objetivo). Devuelve true si ha cambiado algo.
 */
function processTasks_(tasks, now, tz) {
  var changed = false;
  var today = dayOf_(now, tz);

  for (var i = 0; i < tasks.length; i++) {
    var t = tasks[i];
    if (t.completed) continue;

    // 1) ¿El temporizador en marcha ya debería haber terminado?
    if (t.baseMinutes !== null && t.timerState === 'running' && t.timerStartedAt !== null) {
      var target = targetSeconds_(t);
      var endAt = t.timerStartedAt + Math.max(0, target - t.doneSeconds) * 1000;
      if (now >= endAt) {
        completeTask_(t, endAt, tz);
        changed = true;
        continue;
      }
    }

    // 2) ¿Se quedó pendiente de un día anterior? Se arrastra a hoy.
    if (t.currentDay < today) {
      var diff = diffDays_(t.currentDay, today);
      if (diff > 0) {
        if (t.baseMinutes !== null && t.timerState === 'running' && t.timerStartedAt !== null) {
          // El reloj no corre de madrugada: se guarda lo avanzado y se pausa.
          var elapsed = Math.max(0, (now - t.timerStartedAt) / 1000);
          t.doneSeconds = round3_(t.doneSeconds + elapsed);
          t.timerState = 'paused';
          t.timerStartedAt = null;
        }
        t.daysPending += diff;
        t.currentDay = today;
        t.updatedAt = now;
        changed = true;
      }
    }
  }
  return changed;
}

function summarize_(child, tasks, today) {
  var pendingCount = 0;
  var doneTodayCount = 0;
  var runningEndsAt = null;

  for (var i = 0; i < tasks.length; i++) {
    var t = tasks[i];
    if (t.childId !== child.id) continue;
    if (t.completed) {
      if (t.completedDay === today) doneTodayCount += 1;
      continue;
    }
    if (t.currentDay > today) continue; // programada para otro día
    pendingCount += 1;
    if (t.baseMinutes !== null && t.timerState === 'running' && t.timerStartedAt !== null) {
      var end = t.timerStartedAt + Math.max(0, targetSeconds_(t) - t.doneSeconds) * 1000;
      if (runningEndsAt === null || end < runningEndsAt) runningEndsAt = end;
    }
  }

  return {
    id: child.id,
    name: child.name,
    label: child.label,
    gmail: child.gmail,
    pendingCount: pendingCount,
    doneTodayCount: doneTodayCount,
    runningEndsAt: runningEndsAt,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   Acciones (mismo contrato que el backend de demostración)
   ═══════════════════════════════════════════════════════════════════════════ */

function route_(action, p, ctx, now) {
  var i;
  var acc;
  var task;
  var today;
  var tz = ctx.timeZone;

  switch (action) {
    /* ── Entrar ── */
    case 'login': {
      var gmail = normalizeGmail_(p.gmail);
      if (!GMAIL_RE.test(gmail)) throw apiError_('INVALID', 'Escribe tu Gmail para entrar.');

      var found = null;
      for (i = 0; i < ctx.accounts.length; i++) {
        if (ctx.accounts[i].gmail === gmail) {
          found = ctx.accounts[i];
          break;
        }
      }
      if (!found) {
        throw apiError_(
          'NOT_FOUND',
          'No encuentro ese Gmail. Si eres hijo o hija, pide a tu padre o madre que añada tu Gmail primero.',
        );
      }

      if (found.role === 'parent' && found.pinHash) {
        var pin = typeof p.pin === 'string' ? p.pin.trim() : '';
        if (!pin) throw apiError_('PIN_REQUIRED', 'Esta cuenta tiene clave. Escríbela para entrar.');
        if (hashPin_(found.gmail, pin) !== found.pinHash) {
          throw apiError_('WRONG_PIN', 'La clave no es correcta. Inténtalo otra vez.');
        }
      }
      return { account: publicAccount_(found) };
    }

    /* ── Crear cuenta de padre/madre ── */
    case 'registerParent': {
      if (p.label !== 'Papá' && p.label !== 'Mamá') throw apiError_('INVALID', 'Elige si eres Papá o Mamá.');
      var label = p.label;
      var name = requireText_(p.name, 30, 'Escribe tu nombre.');
      var gmailP = requireGmail_(p.gmail);

      var pinHash = null;
      if (typeof p.pin === 'string' && p.pin.trim() !== '') {
        var candidate = p.pin.trim();
        if (!/^\d{4}$/.test(candidate)) {
          throw apiError_('INVALID', 'La clave debe tener exactamente 4 números (o déjala vacía).');
        }
        pinHash = hashPin_(gmailP, candidate);
      }

      if (gmailExists_(ctx, gmailP)) {
        throw apiError_('GMAIL_USED', 'Ese Gmail ya tiene una cuenta. Prueba a entrar con él.');
      }

      var parent = {
        id: uid_('p'),
        role: 'parent',
        label: label,
        name: name,
        gmail: gmailP,
        pinHash: pinHash,
        parentId: null,
        createdAt: now,
      };
      ctx.accounts.push(parent);
      ctx.accountsDirty = true;
      return { account: publicAccount_(parent) };
    }

    /* ── Añadir hijo/a ── */
    case 'addChild': {
      var parentAcc = getAccount_(ctx, p.parentId);
      if (parentAcc.role !== 'parent') {
        throw apiError_('FORBIDDEN', 'Solo el padre o la madre puede añadir hijos o hijas.');
      }
      if (p.label !== 'Hijo' && p.label !== 'Hija') throw apiError_('INVALID', 'Elige si es Hijo o Hija.');
      var childLabel = p.label;
      var childName = requireText_(p.name, 30, 'Escribe el nombre de tu hijo o hija.');
      var gmailC = requireGmail_(p.gmail);
      if (gmailExists_(ctx, gmailC)) {
        throw apiError_('GMAIL_USED', 'Ese Gmail ya está registrado. Usa otro o entra con él.');
      }

      var child = {
        id: uid_('c'),
        role: 'child',
        label: childLabel,
        name: childName,
        gmail: gmailC,
        pinHash: null,
        parentId: parentAcc.id,
        createdAt: now,
      };
      ctx.accounts.push(child);
      ctx.accountsDirty = true;
      return { child: publicAccount_(child) };
    }

    /* ── Sincronizar (lo que se pregunta cada pocos segundos) ── */
    case 'sync': {
      acc = getAccount_(ctx, p.userId);
      today = dayOf_(now, tz);

      if (processTasks_(ctx.tasks, now, tz)) ctx.tasksDirty = true;

      if (acc.role === 'child') {
        var parentOf = null;
        for (i = 0; i < ctx.accounts.length; i++) {
          if (ctx.accounts[i].id === acc.parentId) {
            parentOf = ctx.accounts[i];
            break;
          }
        }
        var mine = [];
        for (i = 0; i < ctx.tasks.length; i++) {
          var ct = ctx.tasks[i];
          if (ct.childId !== acc.id) continue;
          if (ct.completed ? ct.completedDay === today : ct.currentDay <= today) mine.push(cloneTask_(ct));
        }
        return {
          today: today,
          account: publicAccount_(acc),
          parent: parentOf ? { name: parentOf.name, label: parentOf.label } : null,
          tasks: mine,
        };
      }

      var kids = [];
      for (i = 0; i < ctx.accounts.length; i++) {
        var k = ctx.accounts[i];
        if (k.role === 'child' && k.parentId === acc.id) kids.push(k);
      }
      kids.sort(function (a, b) {
        return a.createdAt - b.createdAt;
      });

      var requested = typeof p.childId === 'string' ? p.childId : null;
      var selected = null;
      for (i = 0; i < kids.length; i++) {
        if (kids[i].id === requested) {
          selected = kids[i];
          break;
        }
      }
      if (!selected && kids.length > 0) selected = kids[0];

      var summaries = kids.map(function (kk) {
        return summarize_(kk, ctx.tasks, today);
      });

      var visible = [];
      if (selected) {
        for (i = 0; i < ctx.tasks.length; i++) {
          var pt = ctx.tasks[i];
          if (pt.childId !== selected.id) continue;
          if (pt.completed ? pt.completedDay === today : true) visible.push(cloneTask_(pt));
        }
      }

      var past = [];
      if (selected) {
        for (i = 0; i < ctx.tasks.length; i++) {
          var ht = ctx.tasks[i];
          if (ht.childId !== selected.id) continue;
          if (ht.completed && ht.completedDay && ht.completedDay < today) past.push(ht);
        }
        past.sort(function (a, b) {
          return (b.completedAt || 0) - (a.completedAt || 0);
        });
        past = past.slice(0, 30);
      }

      return {
        today: today,
        account: publicAccount_(acc),
        children: summaries,
        childId: selected ? selected.id : null,
        tasks: visible,
        history: past.map(cloneTask_),
      };
    }

    /* ── Crear tarea ── */
    case 'createTask': {
      var parentC = getAccount_(ctx, p.parentId);
      if (parentC.role !== 'parent') {
        throw apiError_('FORBIDDEN', 'Solo el padre o la madre puede crear tareas.');
      }
      var childC = null;
      for (i = 0; i < ctx.accounts.length; i++) {
        var ca = ctx.accounts[i];
        if (ca.id === p.childId && ca.role === 'child' && ca.parentId === parentC.id) {
          childC = ca;
          break;
        }
      }
      if (!childC) throw apiError_('NOT_FOUND', 'Ese hijo o hija no existe.');

      var title = requireText_(p.title, 90, 'Escribe el nombre de la tarea.');
      var minutes = parseMinutes_(p.minutes);
      today = dayOf_(now, tz);
      var startDay = p.day === 'tomorrow' ? addDays_(today, 1) : today;

      task = {
        id: uid_('t'),
        childId: childC.id,
        parentId: parentC.id,
        title: title,
        baseMinutes: minutes,
        createdAt: now,
        startDay: startDay,
        currentDay: startDay,
        daysPending: 1,
        doneSeconds: 0,
        timerState: 'idle',
        timerStartedAt: null,
        completed: false,
        completedAt: null,
        completedDay: null,
        updatedAt: now,
      };
      ctx.tasks.push(task);
      ctx.tasksDirty = true;
      return { task: cloneTask_(task) };
    }

    /* ── Editar tarea ── */
    case 'updateTask': {
      var parentU = getAccount_(ctx, p.parentId);
      if (parentU.role !== 'parent') {
        throw apiError_('FORBIDDEN', 'Solo el padre o la madre puede editar tareas.');
      }
      task = findTask_(ctx, p.taskId);
      if (!task || task.parentId !== parentU.id) {
        throw apiError_('NOT_FOUND', 'La tarea no existe o ya se borró.');
      }

      var newTitle = requireText_(p.title, 90, 'Escribe el nombre de la tarea.');
      var newMinutes = parseMinutes_(p.minutes);
      task.title = newTitle;
      task.baseMinutes = newMinutes;
      if (newMinutes === null) {
        task.timerState = 'idle';
        task.timerStartedAt = null;
        task.doneSeconds = 0;
      } else if (task.completed) {
        task.doneSeconds = targetSeconds_(task);
      } else {
        task.doneSeconds = Math.min(task.doneSeconds, targetSeconds_(task));
      }
      task.updatedAt = now;
      ctx.tasksDirty = true;
      return { task: cloneTask_(task) };
    }

    /* ── Borrar tarea ── */
    case 'deleteTask': {
      var parentD = getAccount_(ctx, p.parentId);
      if (parentD.role !== 'parent') {
        throw apiError_('FORBIDDEN', 'Solo el padre o la madre puede borrar tareas.');
      }
      var idx = -1;
      for (i = 0; i < ctx.tasks.length; i++) {
        if (ctx.tasks[i].id === p.taskId && ctx.tasks[i].parentId === parentD.id) {
          idx = i;
          break;
        }
      }
      if (idx < 0) throw apiError_('NOT_FOUND', 'La tarea no existe o ya se borró.');
      ctx.tasks.splice(idx, 1);
      ctx.tasksDirty = true;
      return {};
    }

    /* ── Temporizador: iniciar / pausar ── */
    case 'timer': {
      acc = getAccount_(ctx, p.userId);
      task = findTask_(ctx, p.taskId);
      if (!task) throw apiError_('NOT_FOUND', 'La tarea no existe o ya se borró.');
      if (acc.role !== 'child' || acc.id !== task.childId) {
        throw apiError_('FORBIDDEN', 'Solo el hijo o la hija puede usar el temporizador de su tarea.');
      }
      if (task.completed) throw apiError_('INVALID', 'Esta tarea ya está hecha.');
      if (task.baseMinutes === null) throw apiError_('INVALID', 'Esta tarea no tiene temporizador.');

      var op = p.op === 'pause' ? 'pause' : 'start';
      if (op === 'start') {
        if (task.timerState !== 'running') {
          var remaining = targetSeconds_(task) - task.doneSeconds;
          if (remaining <= 0) {
            completeTask_(task, now, tz);
          } else {
            task.timerState = 'running';
            task.timerStartedAt = now;
            task.updatedAt = now;
          }
        }
      } else if (task.timerState === 'running' && task.timerStartedAt !== null) {
        var elapsed = Math.max(0, (now - task.timerStartedAt) / 1000);
        var remainingBefore = targetSeconds_(task) - task.doneSeconds;
        if (elapsed >= remainingBefore) {
          completeTask_(task, task.timerStartedAt + remainingBefore * 1000, tz);
        } else {
          task.doneSeconds = round3_(task.doneSeconds + elapsed);
          task.timerState = 'paused';
          task.timerStartedAt = null;
          task.updatedAt = now;
        }
      }
      ctx.tasksDirty = true;
      return { task: cloneTask_(task) };
    }

    /* ── Marcar como hecha / deshacer ── */
    case 'complete':
    case 'uncomplete': {
      acc = getAccount_(ctx, p.userId);
      task = findTask_(ctx, p.taskId);
      if (!task) throw apiError_('NOT_FOUND', 'La tarea no existe o ya se borró.');
      var allowed =
        (acc.role === 'child' && acc.id === task.childId) || (acc.role === 'parent' && acc.id === task.parentId);
      if (!allowed) throw apiError_('FORBIDDEN', 'No puedes cambiar esta tarea.');

      today = dayOf_(now, tz);
      if (action === 'complete') {
        if (!task.completed) {
          completeTask_(task, now, tz);
          task.updatedAt = now;
          ctx.tasksDirty = true;
        }
      } else if (task.completed) {
        if (task.completedDay !== today) {
          throw apiError_('INVALID', 'Solo se pueden deshacer las tareas hechas hoy.');
        }
        task.completed = false;
        task.completedAt = null;
        task.completedDay = null;
        if (task.baseMinutes !== null) {
          task.doneSeconds = 0;
          task.timerState = 'idle';
          task.timerStartedAt = null;
        }
        task.updatedAt = now;
        ctx.tasksDirty = true;
      }
      return { task: cloneTask_(task) };
    }

    /* ── Datos de ejemplo: solo existen en el modo demostración local ── */
    case 'seedDemo':
      throw apiError_(
        'FORBIDDEN',
        'Los datos de ejemplo solo están disponibles en el modo demostración (sin Google conectado).',
      );

    default:
      throw apiError_('UNKNOWN_ACTION', 'Acción desconocida: ' + action);
  }
}
