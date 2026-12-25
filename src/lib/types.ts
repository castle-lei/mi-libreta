export type Role = 'parent' | 'child';
export type ParentLabel = 'Papá' | 'Mamá';
export type ChildLabel = 'Hijo' | 'Hija';
export type Label = ParentLabel | ChildLabel;
export type TimerState = 'idle' | 'running' | 'paused';

export interface Account {
  id: string;
  role: Role;
  label: Label;
  name: string;
  gmail: string;
  parentId: string | null;
  hasPin: boolean;
  createdAt: number;
}

export interface Task {
  id: string;
  childId: string;
  parentId: string;
  title: string;
  /** Minutos de la tarea por día. `null` = tarea sin temporizador. */
  baseMinutes: number | null;
  createdAt: number;
  /** Día (YYYY-MM-DD) para el que se creó la tarea. */
  startDay: string;
  /** Día al que pertenece ahora mismo (cambia al arrastrarse). */
  currentDay: string;
  /** Días que lleva pendiente (1 = solo hoy; 2 = hoy y ayer...). */
  daysPending: number;
  /** Segundos ya completados (tareas con temporizador). */
  doneSeconds: number;
  timerState: TimerState;
  timerStartedAt: number | null;
  completed: boolean;
  completedAt: number | null;
  completedDay: string | null;
  /** Tarea sin reloj: el hijo avisó de que ya la hizo y falta que el padre/madre lo confirme. */
  pendingConfirm: boolean;
  /** Momento en que el hijo avisó de que ya la hizo. */
  requestedAt: number | null;
  updatedAt: number;
}

export interface ChildSummary {
  id: string;
  name: string;
  label: ChildLabel;
  gmail: string;
  pendingCount: number;
  pendingConfirmCount: number;
  doneTodayCount: number;
  /** Marca de tiempo en la que termina el temporizador en curso, si lo hay. */
  runningEndsAt: number | null;
}

export interface ParentInfo {
  name: string;
  label: ParentLabel;
}

export interface SyncChildData {
  account: Account;
  parent: ParentInfo | null;
  tasks: Task[];
}

export interface PendingConfirmation {
  taskId: string;
  childId: string;
  childName: string;
  title: string;
  requestedAt: number | null;
}

export interface SyncParentData {
  account: Account;
  children: ChildSummary[];
  childId: string | null;
  tasks: Task[];
  history: Task[];
  /** Avisos de hijos que dicen haber hecho una tarea sin reloj. */
  pendingConfirmations: PendingConfirmation[];
}

export interface LoginData {
  account: Account;
}

export interface ApiOk {
  ok: true;
  now: number;
}

export type ApiResponse<T> = (T & { ok: true; now: number }) | { ok: false; error: string; message: string; now: number };

/** Segundos objetivo de una tarea con temporizador (crece cada día pendiente). */
export function targetSeconds(task: Task): number {
  if (task.baseMinutes == null) return 0;
  return task.baseMinutes * 60 * task.daysPending;
}

/** Segundos restantes en un instante dado (tiempo real, sin cortes). */
export function remainingSeconds(task: Task, now: number): number {
  const target = targetSeconds(task);
  let done = task.doneSeconds;
  if (task.timerState === 'running' && task.timerStartedAt != null) {
    done += Math.max(0, (now - task.timerStartedAt) / 1000);
  }
  return Math.max(0, target - done);
}

/** Momento en el que terminará el temporizador si sigue corriendo. */
export function runningEndsAt(task: Task): number | null {
  if (task.timerState !== 'running' || task.timerStartedAt == null) return null;
  return task.timerStartedAt + Math.max(0, targetSeconds(task) - task.doneSeconds) * 1000;
}

/** True si la tarea viene arrastrada de días anteriores. */
export function isCarried(task: Task): boolean {
  return task.currentDay > task.startDay;
}
