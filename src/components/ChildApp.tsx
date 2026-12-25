import { useEffect, useRef, useState } from 'react';
import { callApi } from '../lib/api';
import { serverNow } from '../lib/clock';
import { firstName, inkForLabel } from '../lib/labels';
import { playChime, playTick, primeAudio } from '../lib/sound';
import { dayOf, formatShortWeekday } from '../lib/time';
import type { Account, SyncChildData, Task } from '../lib/types';
import { isCarried, remainingSeconds } from '../lib/types';
import { useNow } from '../lib/useNow';
import { useSync } from '../lib/useSync';
import { DeskDecor } from './DeskDecor';
import { DividerLine } from './DividerLine';
import { NotebookSheet } from './NotebookSheet';
import { SketchProgress } from './SketchProgress';
import { ChildTaskRow } from './TaskRows';
import { TopBar } from './TopBar';

type ChildData = SyncChildData & { today: string };

export function ChildApp({ account, onLogout }: { account: Account; onLogout: () => void }) {
  const { data, error, loading, refresh } = useSync<ChildData & { now: number }>({ userId: account.id });
  const now = useNow(500);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  /* ── Tareas con reloj que se acaban de colocar solas (brillo breve) ── */
  const [freshDone, setFreshDone] = useState<Record<string, boolean>>({});
  const freshTimers = useRef<Map<string, number>>(new Map());
  const markFresh = (id: string) => {
    setFreshDone((prev) => ({ ...prev, [id]: true }));
    const old = freshTimers.current.get(id);
    if (old) window.clearTimeout(old);
    const timer = window.setTimeout(() => {
      freshTimers.current.delete(id);
      setFreshDone((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, 4500);
    freshTimers.current.set(id, timer);
  };
  useEffect(
    () => () => {
      for (const timer of freshTimers.current.values()) window.clearTimeout(timer);
      freshTimers.current.clear();
    },
    [],
  );

  /* ── Campanita cuando un temporizador llega a 0 ── */
  const wasRunning = useRef<Map<string, boolean>>(new Map());
  const chimed = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!data) return;
    for (const t of data.tasks) {
      if (t.baseMinutes == null) continue;
      const runningBefore = wasRunning.current.get(t.id) === true;
      if (t.completed) {
        const justFinished = t.completedAt != null && serverNow() - t.completedAt < 15000;
        if ((runningBefore || justFinished) && !chimed.current.has(t.id)) {
          chimed.current.add(t.id);
          playChime();
          markFresh(t.id);
        }
        wasRunning.current.delete(t.id);
      } else {
        wasRunning.current.set(t.id, t.timerState === 'running');
      }
    }
  }, [data]);

  /* ── Si la cuenta atrás local llega a 0, avisar al servidor para que la complete ── */
  const completing = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!data) return;
    for (const t of data.tasks) {
      if (t.completed || t.baseMinutes == null || t.timerState !== 'running') continue;
      if (remainingSeconds(t, now) > 0) continue;
      if (completing.current.has(t.id)) continue;
      completing.current.add(t.id);
      void (async () => {
        try {
          await callApi('complete', { userId: account.id, taskId: t.id });
        } catch {
          // El servidor también lo resolverá por su cuenta en la próxima sincronización.
        } finally {
          completing.current.delete(t.id);
          await refresh();
        }
      })();
    }
  }, [data, now, account.id, refresh]);

  /* ── El aviso de error desaparece solo ── */
  useEffect(() => {
    if (!actionError) return;
    const id = window.setTimeout(() => setActionError(null), 4500);
    return () => window.clearTimeout(id);
  }, [actionError]);

  const runAction = async (taskId: string, fn: () => Promise<unknown>) => {
    setBusyId(taskId);
    setActionError(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'No se pudo completar la acción.');
    } finally {
      setBusyId(null);
    }
  };

  const onToggle = (task: Task) => {
    primeAudio();
    const wasRequest = task.pendingConfirm;
    void runAction(task.id, async () => {
      await callApi(task.completed || wasRequest ? 'uncomplete' : 'complete', { userId: account.id, taskId: task.id });
      if (!task.completed && !wasRequest) playTick();
    });
  };

  const onTimer = (task: Task, op: 'start' | 'pause') => {
    primeAudio();
    void runAction(task.id, () => callApi('timer', { userId: account.id, taskId: task.id, op }));
  };

  const tasks = data?.tasks ?? [];
  const parentInfo = data?.parent ?? null;
  const today = data?.today ?? dayOf(serverNow());
  const name = firstName(account.name);

  const pending = tasks
    .filter((t) => !t.completed)
    .sort((a, b) => Number(isCarried(b)) - Number(isCarried(a)) || a.createdAt - b.createdAt);
  const done = tasks.filter((t) => t.completed).sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
  const pendingActionable = pending.filter((t) => !t.pendingConfirm);
  const pendingWaiting = pending.filter((t) => t.pendingConfirm);
  const parentWord = parentInfo ? parentInfo.label : 'tu padre o madre';

  return (
    <div className="desk">
      <DeskDecor />
      <TopBar account={account} syncError={error} onLogout={onLogout} />

      <main className="desk-stage child-stage">
        <div className="sheet-column child-column">
          <NotebookSheet className="child-sheet">
            <div className="sheet-head">
              <div className="sheet-line sheet-title-row">
                <h1 className="sheet-title">Tareas de {name}</h1>
                <span className="sheet-date">{formatShortWeekday(today)}</span>
              </div>
              <div className="sheet-line sheet-sub-row">
                {parentInfo ? (
                  <span className="sheet-by" style={{ color: inkForLabel(parentInfo.label) }}>
                    Puestas por {parentInfo.label} · {firstName(parentInfo.name)}
                  </span>
                ) : (
                  <span className="sheet-hello">¡Hola, {name}!</span>
                )}
                {data && (
                  <span className="sheet-count">
                    {pending.length === 0
                      ? 'todo hecho 🎉'
                      : pendingActionable.length === 0
                        ? `${pendingWaiting.length} esperando confirmación`
                        : `${pending.length} ${pending.length === 1 ? 'pendiente' : 'pendientes'}`}
                  </span>
                )}
              </div>
            </div>

            {!data && loading && <div className="empty-row">Abriendo tu libreta…</div>}

            {!data && !loading && (
              <>
                <div className="empty-row">No he podido abrir tu libreta.</div>
                <div className="empty-row empty-row-soft">{error ?? 'Revisa la conexión e inténtalo otra vez.'}</div>
                <div className="empty-row">
                  <button type="button" className="btn-ink" onClick={() => void refresh()}>
                    Reintentar
                  </button>
                </div>
              </>
            )}

            {data && (
              <>
                <SketchProgress done={done.length} total={tasks.length} />

                {pending.map((t) => (
                  <ChildTaskRow
                    key={t.id}
                    task={t}
                    now={now}
                    parent={parentInfo}
                    busy={busyId === t.id}
                    onToggle={onToggle}
                    onTimer={onTimer}
                  />
                ))}

                {pending.length === 0 && (
                  <>
                    <div className="empty-row">¡No hay tareas pendientes!</div>
                    <div className="empty-row empty-row-soft">Disfruta del día 🌈</div>
                  </>
                )}

                <DividerLine label="hechas" />

                {done.map((t) => (
                  <ChildTaskRow
                    key={t.id}
                    task={t}
                    now={now}
                    parent={parentInfo}
                    busy={busyId === t.id}
                    fresh={freshDone[t.id] === true}
                    onToggle={onToggle}
                    onTimer={onTimer}
                  />
                ))}

                {done.length === 0 && <div className="empty-row empty-row-soft">Aquí caerán las que termines ✔</div>}
                {done.length > 0 && <div className="empty-row cheer-row">¡Buen trabajo, {name}! ⭐</div>}
              </>
            )}
          </NotebookSheet>

          <p className="under-sheet-note">
            Toca la casilla para decir que ya la hiciste. En las tareas sin reloj, {parentWord} tendrá que confirmarlo.
            Las que tienen reloj se marcan solas al llegar a cero.
          </p>
        </div>
      </main>

      {actionError && (
        <div className="toast" role="alert">
          {actionError}
        </div>
      )}
    </div>
  );
}
