// ─────────────────────────────────────────────────────────────────────────────
//  Backend de MODO DEMO (sin servidor conectado).
//  Implementa las mismas acciones que el backend Django (backend/libreta/services.py),
//  pero guardando todo en localStorage. Sirve para probar la app y para la vista previa del diseño.
// ─────────────────────────────────────────────────────────────────────────────

import { ApiError } from './remoteBackend';
import { addDays, dayOf, diffDays } from './time';
import { targetSeconds } from './types';
import type { Account, ChildLabel, ChildSummary, Task } from './types';

const STORE_KEY = 'mi-libreta-demo-v1';

export const DEMO_INFO = {
  parent: { gmail: 'ana@demo.com', name: 'Ana', label: 'Mamá' },
  child1: { gmail: 'lucia@demo.com', name: 'Lucía', label: 'Hija' },
  child2: { gmail: 'mateo@demo.com', name: 'Mateo', label: 'Hijo' },
};

interface StoredAccount {
  id: string;
  role: 'parent' | 'child';
  label: Account['label'];
  name: string;
  gmail: string;
  parentId: string | null;
  pin: string | null;
  createdAt: number;
}

interface Store {
  accounts: StoredAccount[];
  tasks: Task[];
}

type Payload = Record<string, unknown>;

const GMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function load(): Store {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Store;
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.tasks)) return parsed;
    }
  } catch {
    // datos corruptos o almacenamiento bloqueado
  }
  return { accounts: [], tasks: [] };
}

function save(store: Store): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // sin almacenamiento disponible: la demo vivirá solo en memoria de esta llamada
  }
}

function publicAccount(a: StoredAccount): Account {
  return {
    id: a.id,
    role: a.role,
    label: a.label,
    name: a.name,
    gmail: a.gmail,
    parentId: a.parentId,
    hasPin: Boolean(a.pin),
    createdAt: a.createdAt,
  };
}

function normGmail(v: unknown): string {
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
}

function requireGmail(v: unknown): string {
  const g = normGmail(v);
  if (!GMAIL_RE.test(g)) throw new ApiError('INVALID', 'Escribe un Gmail válido (ejemplo: nombre@gmail.com).');
  return g;
}

function requireText(v: unknown, max: number, emptyMsg: string): string {
  const s = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (!s) throw new ApiError('INVALID', emptyMsg);
  if (s.length > max) throw new ApiError('INVALID', `Como máximo ${max} caracteres.`);
  return s;
}

function parseMinutes(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 720) {
    throw new ApiError('INVALID', 'La duración debe ser de 1 a 720 minutos (12 horas como máximo).');
  }
  return n;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function uid(prefix: string): string {
  const rnd = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

function cloneTask(t: Task): Task {
  return { ...t };
}

function getAccount(store: Store, id: unknown, msg = 'Tu cuenta ya no existe. Vuelve a entrar.'): StoredAccount {
  const acc = store.accounts.find((a) => a.id === id);
  if (!acc) throw new ApiError('NOT_FOUND', msg);
  return acc;
}

function completeTask(task: Task, at: number): void {
  task.doneSeconds = targetSeconds(task);
  task.timerState = task.baseMinutes != null ? 'paused' : 'idle';
  task.timerStartedAt = null;
  task.completed = true;
  task.completedAt = at;
  task.completedDay = dayOf(at);
  task.updatedAt = at;
}

/**
 * Puesta al día: completa temporizadores que ya llegaron a cero y arrastra al
 * día de hoy las tareas pendientes de días anteriores (sumando días al objetivo).
 */
function processTasks(tasks: Task[], now: number): boolean {
  let changed = false;
  const today = dayOf(now);
  for (const t of tasks) {
    if (t.completed) continue;

    if (t.baseMinutes != null && t.timerState === 'running' && t.timerStartedAt != null) {
      const target = targetSeconds(t);
      const endAt = t.timerStartedAt + Math.max(0, target - t.doneSeconds) * 1000;
      if (now >= endAt) {
        completeTask(t, endAt);
        changed = true;
        continue;
      }
    }

    if (t.currentDay < today) {
      const diff = diffDays(t.currentDay, today);
      if (diff > 0) {
        if (t.baseMinutes != null && t.timerState === 'running' && t.timerStartedAt != null) {
          const elapsed = Math.max(0, (now - t.timerStartedAt) / 1000);
          t.doneSeconds = round3(t.doneSeconds + elapsed);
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

function summarize(child: StoredAccount, tasks: Task[], now: number, today: string): ChildSummary {
  let pendingCount = 0;
  let doneTodayCount = 0;
  let runningEndsAt: number | null = null;
  for (const t of tasks) {
    if (t.childId !== child.id) continue;
    if (t.completed) {
      if (t.completedDay === today) doneTodayCount += 1;
      continue;
    }
    if (t.currentDay > today) continue; // programada para otro día
    pendingCount += 1;
    if (t.baseMinutes != null && t.timerState === 'running' && t.timerStartedAt != null) {
      const end = t.timerStartedAt + Math.max(0, targetSeconds(t) - t.doneSeconds) * 1000;
      if (runningEndsAt == null || end < runningEndsAt) runningEndsAt = end;
    }
  }
  void now;
  return { id: child.id, name: child.name, label: child.label as ChildLabel, gmail: child.gmail, pendingCount, doneTodayCount, runningEndsAt };
}

function route(action: string, p: Payload, store: Store, now: number): Record<string, unknown> {
  switch (action) {
    case 'login': {
      const gmail = normGmail(p.gmail);
      if (!GMAIL_RE.test(gmail)) throw new ApiError('INVALID', 'Escribe tu Gmail para entrar.');
      const expected = p.role === 'parent' || p.role === 'child' ? p.role : null;
      const acc = store.accounts.find((a) => a.gmail === gmail);
      if (!acc) {
        throw new ApiError(
          'NOT_FOUND',
          expected === 'child'
            ? 'No encuentro ese Gmail. Pide a tu padre o madre que añada tu Gmail primero.'
            : 'No encuentro ese Gmail. Si aún no tienes cuenta, créala con «Crear cuenta».',
        );
      }
      if (expected && acc.role !== expected) {
        throw new ApiError(
          'WRONG_ROLE',
          expected === 'child'
            ? 'Ese Gmail es de padre o madre. Entra desde la pestaña «Padre / Madre».'
            : 'Ese Gmail es de hijo o hija. Entra desde la pestaña «Hijo / Hija».',
        );
      }
      if (acc.role === 'parent' && acc.pin) {
        const pin = typeof p.pin === 'string' ? p.pin.trim() : '';
        if (!pin) throw new ApiError('PIN_REQUIRED', 'Esta cuenta tiene clave. Escríbela para entrar.');
        if (pin !== acc.pin) throw new ApiError('WRONG_PIN', 'La clave no es correcta. Inténtalo otra vez.');
      }
      return { account: publicAccount(acc) };
    }

    case 'registerParent': {
      if (p.label !== 'Papá' && p.label !== 'Mamá') throw new ApiError('INVALID', 'Elige si eres Papá o Mamá.');
      const label = p.label;
      const name = requireText(p.name, 30, 'Escribe tu nombre.');
      const gmail = requireGmail(p.gmail);
      let pin: string | null = null;
      if (typeof p.pin === 'string' && p.pin.trim() !== '') {
        const candidate = p.pin.trim();
        if (!/^\d{4}$/.test(candidate)) throw new ApiError('INVALID', 'La clave debe tener exactamente 4 números (o déjala vacía).');
        pin = candidate;
      }
      if (store.accounts.some((a) => a.gmail === gmail)) {
        throw new ApiError('GMAIL_USED', 'Ese Gmail ya tiene una cuenta. Prueba a entrar con él.');
      }
      const acc: StoredAccount = { id: uid('p'), role: 'parent', label, name, gmail, parentId: null, pin, createdAt: now };
      store.accounts.push(acc);
      save(store);
      return { account: publicAccount(acc) };
    }

    case 'addChild': {
      const parent = getAccount(store, p.parentId);
      if (parent.role !== 'parent') throw new ApiError('FORBIDDEN', 'Solo el padre o la madre puede añadir hijos o hijas.');
      if (p.label !== 'Hijo' && p.label !== 'Hija') throw new ApiError('INVALID', 'Elige si es Hijo o Hija.');
      const label = p.label;
      const name = requireText(p.name, 30, 'Escribe el nombre de tu hijo o hija.');
      const gmail = requireGmail(p.gmail);
      if (store.accounts.some((a) => a.gmail === gmail)) {
        throw new ApiError('GMAIL_USED', 'Ese Gmail ya está registrado. Usa otro o entra con él.');
      }
      const child: StoredAccount = { id: uid('c'), role: 'child', label, name, gmail, parentId: parent.id, pin: null, createdAt: now };
      store.accounts.push(child);
      save(store);
      return { child: publicAccount(child) };
    }

    case 'sync': {
      const acc = getAccount(store, p.userId);
      const today = dayOf(now);
      if (processTasks(store.tasks, now)) save(store);

      if (acc.role === 'child') {
        const parent = acc.parentId ? store.accounts.find((a) => a.id === acc.parentId) : undefined;
        const tasks = store.tasks.filter(
          (t) => t.childId === acc.id && (t.completed ? t.completedDay === today : t.currentDay <= today),
        );
        return {
          today,
          account: publicAccount(acc),
          parent: parent ? { name: parent.name, label: parent.label } : null,
          tasks: tasks.map(cloneTask),
        };
      }

      const kids = store.accounts
        .filter((a) => a.role === 'child' && a.parentId === acc.id)
        .sort((a, b) => a.createdAt - b.createdAt);
      const requested = typeof p.childId === 'string' ? p.childId : null;
      const selected = kids.find((k) => k.id === requested) ?? kids[0] ?? null;
      const children = kids.map((k) => summarize(k, store.tasks, now, today));
      const tasks = selected
        ? store.tasks.filter(
            (t) => t.childId === selected.id && (t.completed ? t.completedDay === today : true),
          )
        : [];
      const history = selected
        ? store.tasks
            .filter((t) => t.childId === selected.id && t.completed && t.completedDay != null && t.completedDay < today)
            .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
            .slice(0, 30)
        : [];
      return {
        today,
        account: publicAccount(acc),
        children,
        childId: selected ? selected.id : null,
        tasks: tasks.map(cloneTask),
        history: history.map(cloneTask),
      };
    }

    case 'createTask': {
      const parent = getAccount(store, p.parentId);
      if (parent.role !== 'parent') throw new ApiError('FORBIDDEN', 'Solo el padre o la madre puede crear tareas.');
      const child = store.accounts.find(
        (a) => a.id === p.childId && a.role === 'child' && a.parentId === parent.id,
      );
      if (!child) throw new ApiError('NOT_FOUND', 'Ese hijo o hija no existe.');
      const title = requireText(p.title, 90, 'Escribe el nombre de la tarea.');
      const minutes = parseMinutes(p.minutes);
      const today = dayOf(now);
      const startDay = p.day === 'tomorrow' ? addDays(today, 1) : today;
      const task: Task = {
        id: uid('t'),
        childId: child.id,
        parentId: parent.id,
        title,
        baseMinutes: minutes,
        createdAt: now,
        startDay,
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
      store.tasks.push(task);
      save(store);
      return { task: cloneTask(task) };
    }

    case 'updateTask': {
      const parent = getAccount(store, p.parentId);
      if (parent.role !== 'parent') throw new ApiError('FORBIDDEN', 'Solo el padre o la madre puede editar tareas.');
      const task = store.tasks.find((t) => t.id === p.taskId && t.parentId === parent.id);
      if (!task) throw new ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.');
      const title = requireText(p.title, 90, 'Escribe el nombre de la tarea.');
      const minutes = parseMinutes(p.minutes);
      task.title = title;
      task.baseMinutes = minutes;
      if (minutes === null) {
        task.timerState = 'idle';
        task.timerStartedAt = null;
        task.doneSeconds = 0;
      } else if (task.completed) {
        task.doneSeconds = targetSeconds(task);
      } else {
        task.doneSeconds = Math.min(task.doneSeconds, targetSeconds(task));
      }
      task.updatedAt = now;
      save(store);
      return { task: cloneTask(task) };
    }

    case 'deleteTask': {
      const parent = getAccount(store, p.parentId);
      if (parent.role !== 'parent') throw new ApiError('FORBIDDEN', 'Solo el padre o la madre puede borrar tareas.');
      const idx = store.tasks.findIndex((t) => t.id === p.taskId && t.parentId === parent.id);
      if (idx < 0) throw new ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.');
      store.tasks.splice(idx, 1);
      save(store);
      return {};
    }

    case 'timer': {
      const acc = getAccount(store, p.userId);
      const task = store.tasks.find((t) => t.id === p.taskId);
      if (!task) throw new ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.');
      if (acc.role !== 'child' || acc.id !== task.childId) {
        throw new ApiError('FORBIDDEN', 'Solo el hijo o la hija puede usar el temporizador de su tarea.');
      }
      if (task.completed) throw new ApiError('INVALID', 'Esta tarea ya está hecha.');
      if (task.baseMinutes == null) throw new ApiError('INVALID', 'Esta tarea no tiene temporizador.');
      const op = p.op === 'pause' ? 'pause' : 'start';
      if (op === 'start') {
        if (task.timerState !== 'running') {
          const remaining = targetSeconds(task) - task.doneSeconds;
          if (remaining <= 0) {
            completeTask(task, now);
          } else {
            task.timerState = 'running';
            task.timerStartedAt = now;
            task.updatedAt = now;
          }
        }
      } else if (task.timerState === 'running' && task.timerStartedAt != null) {
        const elapsed = Math.max(0, (now - task.timerStartedAt) / 1000);
        const remainingBefore = targetSeconds(task) - task.doneSeconds;
        if (elapsed >= remainingBefore) {
          completeTask(task, task.timerStartedAt + remainingBefore * 1000);
        } else {
          task.doneSeconds = round3(task.doneSeconds + elapsed);
          task.timerState = 'paused';
          task.timerStartedAt = null;
          task.updatedAt = now;
        }
      }
      save(store);
      return { task: cloneTask(task) };
    }

    case 'complete':
    case 'uncomplete': {
      const acc = getAccount(store, p.userId);
      const task = store.tasks.find((t) => t.id === p.taskId);
      if (!task) throw new ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.');
      const allowed =
        (acc.role === 'child' && acc.id === task.childId) || (acc.role === 'parent' && acc.id === task.parentId);
      if (!allowed) throw new ApiError('FORBIDDEN', 'No puedes cambiar esta tarea.');
      const today = dayOf(now);
      if (action === 'complete') {
        if (!task.completed) {
          completeTask(task, now);
          task.updatedAt = now;
          save(store);
        }
      } else if (task.completed) {
        if (task.completedDay !== today) throw new ApiError('INVALID', 'Solo se pueden deshacer las tareas hechas hoy.');
        task.completed = false;
        task.completedAt = null;
        task.completedDay = null;
        if (task.baseMinutes != null) {
          task.doneSeconds = 0;
          task.timerState = 'idle';
          task.timerStartedAt = null;
        }
        task.updatedAt = now;
        save(store);
      }
      return { task: cloneTask(task) };
    }

    case 'seedDemo': {
      seedDemo(now);
      return {};
    }

    default:
      throw new ApiError('UNKNOWN_ACTION', `Acción desconocida: ${action}`);
  }
}

function seedDemo(now: number): void {
  const today = dayOf(now);
  const yesterday = addDays(today, -1);
  const parentId = 'demo_mama';
  const luciaId = 'demo_lucia';
  const mateoId = 'demo_mateo';

  const accounts: StoredAccount[] = [
    { id: parentId, role: 'parent', label: 'Mamá', name: 'Ana', gmail: DEMO_INFO.parent.gmail, parentId: null, pin: null, createdAt: now - 5000 },
    { id: luciaId, role: 'child', label: 'Hija', name: 'Lucía', gmail: DEMO_INFO.child1.gmail, parentId, pin: null, createdAt: now - 4000 },
    { id: mateoId, role: 'child', label: 'Hijo', name: 'Mateo', gmail: DEMO_INFO.child2.gmail, parentId, pin: null, createdAt: now - 3000 },
  ];

  const base: Omit<Task, 'id' | 'childId' | 'title' | 'baseMinutes'> = {
    parentId,
    createdAt: now - 2000,
    startDay: today,
    currentDay: today,
    daysPending: 1,
    doneSeconds: 0,
    timerState: 'idle',
    timerStartedAt: null,
    completed: false,
    completedAt: null,
    completedDay: null,
    updatedAt: now - 2000,
  };

  const tasks: Task[] = [
    // ── Lucía ──
    {
      ...base,
      id: 'demo_t1',
      childId: luciaId,
      title: '1 hora de inglés',
      baseMinutes: 60,
      startDay: yesterday,
      currentDay: today,
      daysPending: 2,
      doneSeconds: 2400,
      timerState: 'paused',
      createdAt: now - 86400000,
    },
    { ...base, id: 'demo_t2', childId: luciaId, title: 'Hacer la cama', baseMinutes: null },
    { ...base, id: 'demo_t3', childId: luciaId, title: 'Ordenar la habitación', baseMinutes: 20 },
    {
      ...base,
      id: 'demo_t4',
      childId: luciaId,
      title: 'Leer 20 minutos',
      baseMinutes: 20,
      doneSeconds: 1200,
      timerState: 'paused',
      completed: true,
      completedAt: now - 3600000,
      completedDay: today,
      updatedAt: now - 3600000,
    },
    {
      ...base,
      id: 'demo_t4b',
      childId: luciaId,
      title: 'Poner la lavadora contigo',
      baseMinutes: null,
      completed: true,
      completedAt: now - 7200000,
      completedDay: today,
      updatedAt: now - 7200000,
    },
    // ── Mateo ──
    { ...base, id: 'demo_t5', childId: mateoId, title: 'Estudiar matemáticas', baseMinutes: 30 },
    { ...base, id: 'demo_t6', childId: mateoId, title: 'Sacar al perro', baseMinutes: null },
    { ...base, id: 'demo_t7', childId: mateoId, title: 'Recoger los juguetes', baseMinutes: null },
    {
      ...base,
      id: 'demo_t8',
      childId: mateoId,
      title: 'Leer un cuento',
      baseMinutes: 15,
      doneSeconds: 900,
      timerState: 'paused',
      completed: true,
      completedAt: now - 5400000,
      completedDay: today,
      updatedAt: now - 5400000,
    },
    // Tarea de ayer que se quedó sin hacer (para ver el arrastre en el historial)
    {
      ...base,
      id: 'demo_t9',
      childId: mateoId,
      title: 'Ordenar la mochila',
      baseMinutes: null,
      startDay: yesterday,
      currentDay: today,
      daysPending: 2,
      createdAt: now - 86400000,
    },
  ];

  save({ accounts, tasks });
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function mockCall(action: string, payload: Payload): Promise<Record<string, unknown>> {
  await wait(60);
  const now = Date.now();
  try {
    const store = load();
    const data = route(action, payload, store, now);
    return { ok: true, ...data, now };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, error: err.code, message: err.message, now };
    return { ok: false, error: 'ERROR', message: 'Algo ha fallado. Inténtalo de nuevo.', now };
  }
}
