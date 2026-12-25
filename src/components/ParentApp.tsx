import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { callApi } from '../lib/api';
import { serverNow } from '../lib/clock';
import { firstName, inkForLabel } from '../lib/labels';
import { playChime, playTick, primeAudio } from '../lib/sound';
import { dayOf, formatMinutesLabel, formatShortDate, formatShortWeekday } from '../lib/time';
import type { Account, ChildLabel, ChildSummary, SyncParentData, Task } from '../lib/types';
import { isCarried } from '../lib/types';
import { useNow } from '../lib/useNow';
import { useSync } from '../lib/useSync';
import { AddChildModal } from './AddChildModal';
import { DeskDecor } from './DeskDecor';
import { DividerLine } from './DividerLine';
import { PlusIcon } from './Icons';
import { NotebookSheet } from './NotebookSheet';
import { SketchProgress } from './SketchProgress';
import { StickyTaskForm } from './StickyTaskForm';
import { ParentTaskRow } from './TaskRows';
import { TopBar } from './TopBar';

type ParentData = SyncParentData & { today: string };

export function ParentApp({ account, onLogout }: { account: Account; onLogout: () => void }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAddChild, setShowAddChild] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const now = useNow(500);

  const payload = useMemo(
    () => ({ userId: account.id, ...(selectedId ? { childId: selectedId } : {}) }),
    [account.id, selectedId],
  );
  const { data, error, loading, refresh } = useSync<ParentData & { now: number }>(payload);

  useEffect(() => {
    if (!actionError) return;
    const id = window.setTimeout(() => setActionError(null), 4500);
    return () => window.clearTimeout(id);
  }, [actionError]);

  const children: ChildSummary[] = data?.children ?? [];
  const shownId = data?.childId ?? null;
  const child = children.find((c) => c.id === shownId) ?? null;
  const today = data?.today ?? dayOf(serverNow());
  const tasks = data?.tasks ?? [];
  const history = data?.history ?? [];
  const pendingConfirmations = data?.pendingConfirmations ?? [];

  /* ── Aviso con campanita cuando un hijo dice que ya hizo una tarea sin reloj ── */
  const seenRequests = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    const confirmations = data.pendingConfirmations ?? [];
    const keys = confirmations.map((c) => `${c.taskId}:${c.requestedAt ?? 0}`);
    if (seenRequests.current === null) {
      seenRequests.current = new Set(keys);
      return;
    }
    const seen = seenRequests.current;
    const fresh = keys.filter((k) => !seen.has(k));
    for (const k of keys) seen.add(k);
    if (fresh.length > 0) {
      primeAudio();
      playChime();
    }
  }, [data]);

  const pending = tasks
    .filter((t) => !t.completed)
    .sort((a, b) => {
      const sa = a.currentDay > today ? 1 : 0;
      const sb = b.currentDay > today ? 1 : 0;
      return sa - sb || Number(isCarried(b)) - Number(isCarried(a)) || a.createdAt - b.createdAt;
    });
  const done = tasks.filter((t) => t.completed).sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
  const pendingToday = pending.filter((t) => t.currentDay <= today).length;
  const totalToday = pendingToday + done.length;

  const switching = selectedId != null && data != null && shownId !== selectedId;

  /* ── Acciones ── */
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

  const handleToggle = (task: Task) => {
    primeAudio();
    void runAction(task.id, async () => {
      await callApi(task.completed ? 'uncomplete' : 'complete', { userId: account.id, taskId: task.id });
      if (!task.completed) playTick();
    });
  };

  const handleDelete = (task: Task) => {
    if (!window.confirm(`¿Borrar la tarea «${task.title}»?`)) return;
    if (editing?.id === task.id) setEditing(null);
    void runAction(task.id, () => callApi('deleteTask', { parentId: account.id, taskId: task.id }));
  };

  const handleCreate = async (title: string, minutes: number | null, day: 'today' | 'tomorrow') => {
    if (!shownId) throw new Error('Añade primero a tu hijo o hija.');
    await callApi('createTask', { parentId: account.id, childId: shownId, title, minutes, day });
    await refresh();
  };

  const handleUpdate = async (taskId: string, title: string, minutes: number | null) => {
    await callApi('updateTask', { parentId: account.id, taskId, title, minutes });
    await refresh();
  };

  const confirmTaskById = (taskId: string) => {
    primeAudio();
    void runAction(taskId, async () => {
      await callApi('confirmTask', { parentId: account.id, taskId });
      playTick();
    });
  };

  const rejectTaskById = (taskId: string) => {
    void runAction(taskId, () => callApi('rejectTask', { parentId: account.id, taskId }));
  };

  const handleAddChild = async (name: string, label: ChildLabel, gmail: string): Promise<Account> => {
    const res = await callApi<{ child: Account }>('addChild', { parentId: account.id, name, label, gmail });
    setEditing(null);
    setHistoryOpen(false);
    setShowAddChild(false);
    setSelectedId(res.child.id);
    await refresh();
    return res.child;
  };

  const selectChild = (id: string) => {
    if (id === shownId) return;
    setEditing(null);
    setHistoryOpen(false);
    setSelectedId(id);
  };

  const openAddChild = () => setShowAddChild(true);

  const formattedToday = formatShortWeekday(today);

  return (
    <div className="desk">
      <DeskDecor />
      <TopBar account={account} syncError={error} onLogout={onLogout} />

      {pendingConfirmations.length > 0 && (
        <div className="confirm-notices" aria-live="polite">
          {pendingConfirmations.map((c) => (
            <div className="confirm-notice" key={c.taskId} role="status">
              <div className="confirm-notice-head">
                <span className="confirm-notice-bell" aria-hidden="true">
                  🔔
                </span>
                <button
                  type="button"
                  className="confirm-notice-text"
                  onClick={() => selectChild(c.childId)}
                  title={`Ver la hoja de ${firstName(c.childName)}`}
                >
                  <strong>{firstName(c.childName)}</strong> dice que ya hizo{' '}
                  <span className="confirm-notice-task">«{c.title}»</span>
                </button>
              </div>
              <div className="confirm-notice-actions">
                <button type="button" className="confirm-btn" disabled={busyId === c.taskId} onClick={() => confirmTaskById(c.taskId)}>
                  ✓ Confirmar
                </button>
                <button type="button" className="reject-btn" disabled={busyId === c.taskId} onClick={() => rejectTaskById(c.taskId)}>
                  No la hizo
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <main className="desk-stage parent-stage">
        <div className="sheet-column parent-column">
          <div className="tabs-row" role="tablist" aria-label="Hijos e hijas">
            {children.map((c) => {
              const active = shownId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`sheet-tab ${active ? 'is-active' : ''}`}
                  style={{ '--tab-ink': inkForLabel(c.label) } as CSSProperties}
                  title={`${c.pendingCount} ${c.pendingCount === 1 ? 'pendiente' : 'pendientes'} · ${c.doneTodayCount} ${c.doneTodayCount === 1 ? 'hecha' : 'hechas'} hoy`}
                  onClick={() => selectChild(c.id)}
                >
                  <span className="tab-name">{firstName(c.name)}</span>
                  <span className={`tab-pill ${c.pendingCount === 0 ? 'is-zero' : ''}`}>
                    {c.pendingCount === 0 ? '✓' : c.pendingCount}
                  </span>
                  {c.runningEndsAt != null && (
                    <span className="tab-running" title="Tiene un temporizador en marcha">
                      ⏱
                    </span>
                  )}
                  {c.pendingConfirmCount > 0 && (
                    <span
                      className="tab-running tab-confirm"
                      title={`Dice que ya hizo ${c.pendingConfirmCount === 1 ? 'una tarea' : `${c.pendingConfirmCount} tareas`}; falta tu confirmación`}
                    >
                      🔔
                    </span>
                  )}
                </button>
              );
            })}
            <button type="button" className="sheet-tab sheet-tab-add" onClick={openAddChild}>
              <PlusIcon />
              <span>Añadir hijo/a</span>
            </button>
          </div>

          <NotebookSheet className={`parent-sheet ${switching ? 'is-switching' : ''}`}>
            <div className="sheet-head">
              <div className="sheet-line sheet-title-row">
                <h1 className="sheet-title">{child ? `Tareas de ${firstName(child.name)}` : 'Mi Libreta'}</h1>
                <span className="sheet-date">{formattedToday}</span>
              </div>
              <div className="sheet-line sheet-sub-row">
                {child ? (
                  <span className="sheet-hello">
                    Hola, {firstName(account.name)} · {child.label.toLowerCase()} {firstName(child.name)}
                  </span>
                ) : (
                  <span className="sheet-hello">Las tareas de casa, apuntadas a mano.</span>
                )}
                {child && (
                  <span className="sheet-count">
                    {done.length} de {totalToday} {totalToday === 1 ? 'hecha' : 'hechas'} hoy
                  </span>
                )}
              </div>
            </div>

            {!data && loading && <div className="empty-row">Abriendo la libreta…</div>}

            {!data && !loading && (
              <>
                <div className="empty-row">No he podido abrir la libreta.</div>
                <div className="empty-row empty-row-soft">{error ?? 'Revisa la conexión e inténtalo otra vez.'}</div>
                <div className="empty-row">
                  <button type="button" className="btn-ink" onClick={() => void refresh()}>
                    Reintentar
                  </button>
                </div>
              </>
            )}

            {data && children.length === 0 && (
              <>
                <div className="empty-row">Aún no has añadido a ningún hijo o hija.</div>
                <div className="empty-row empty-row-soft">
                  Pulsa «Añadir hijo/a» y escribe su nombre y su Gmail.
                </div>
                <div className="empty-row">
                  <button type="button" className="btn-ink" onClick={openAddChild}>
                    + Añadir hijo/a
                  </button>
                </div>
              </>
            )}

            {data && child && (
              <>
                <SketchProgress done={done.length} total={totalToday} />

                {pending.map((t) => (
                  <ParentTaskRow
                    key={t.id}
                    task={t}
                    now={now}
                    busy={busyId === t.id}
                    scheduled={t.currentDay > today}
                    onToggle={handleToggle}
                    onEdit={setEditing}
                    onDelete={handleDelete}
                    onConfirm={(task) => confirmTaskById(task.id)}
                    onReject={(task) => rejectTaskById(task.id)}
                  />
                ))}

                {pending.length === 0 && (
                  <>
                    <div className="empty-row">No hay tareas pendientes para {firstName(child.name)}.</div>
                    <div className="empty-row empty-row-soft">Apunta una nueva en la nota amarilla →</div>
                  </>
                )}

                <DividerLine label="hechas" />

                {done.map((t) => (
                  <ParentTaskRow
                    key={t.id}
                    task={t}
                    now={now}
                    busy={busyId === t.id}
                    scheduled={false}
                    onToggle={handleToggle}
                    onEdit={setEditing}
                    onDelete={handleDelete}
                    onConfirm={(task) => confirmTaskById(task.id)}
                    onReject={(task) => rejectTaskById(task.id)}
                  />
                ))}

                {done.length === 0 && <div className="empty-row empty-row-soft">Todavía no hay tareas hechas hoy.</div>}

                {history.length > 0 && (
                  <>
                    <div className="history-toggle-row">
                      <button
                        type="button"
                        className="link-ink"
                        aria-expanded={historyOpen}
                        onClick={() => setHistoryOpen((v) => !v)}
                      >
                        {historyOpen ? 'Ocultar días anteriores' : `Ver días anteriores (${history.length})`}{' '}
                        {historyOpen ? '▴' : '▾'}
                      </button>
                    </div>
                    {historyOpen &&
                      history.map((t) => (
                        <div className="task-row is-history" key={t.id}>
                          <div className="task-line">
                            <span className="history-mark" aria-hidden="true">
                              ✓
                            </span>
                            <span className="task-title is-done" title={t.title}>
                              {t.title}
                            </span>
                            <span className="chip chip-soft">
                              {formatShortDate(t.completedDay ?? t.currentDay)}
                            </span>
                            {t.baseMinutes != null && (
                              <span className="chip chip-soft">{formatMinutesLabel(t.baseMinutes * t.daysPending)}</span>
                            )}
                          </div>
                        </div>
                      ))}
                  </>
                )}
              </>
            )}
          </NotebookSheet>

          <p className="under-sheet-note">
            Lo que no se haga hoy pasa mañana solo: las tareas normales se arrastran, y a las que tienen reloj se
            les suma el tiempo que falte. Cuando tu hijo/a marque una tarea sin reloj, te avisará aquí con una 🔔
            para que la confirmes.
          </p>
        </div>

        <div className="parent-aside">
          <StickyTaskForm
            child={child}
            editing={editing}
            onCreate={handleCreate}
            onUpdate={handleUpdate}
            onCancelEdit={() => setEditing(null)}
            onAddChild={openAddChild}
          />
        </div>
      </main>

      {showAddChild && <AddChildModal onClose={() => setShowAddChild(false)} onAdd={handleAddChild} />}

      {actionError && (
        <div className="toast" role="alert">
          {actionError}
        </div>
      )}
    </div>
  );
}
