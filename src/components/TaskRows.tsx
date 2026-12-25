import type { ReactNode } from 'react';
import { CalendarIcon, Checkbox, PauseIcon, PencilIcon, PlayIcon, TrashIcon } from './Icons';
import { inkForLabel } from '../lib/labels';
import { carriedLabel, formatClockHM, formatCountdown, formatHuman, formatMinutesLabel, formatShortDate } from '../lib/time';
import { isCarried, remainingSeconds, targetSeconds } from '../lib/types';
import type { ParentInfo, Task } from '../lib/types';

/* ───────────────────────────── Hoja del hijo/hija ───────────────────────────── */

interface ChildRowProps {
  task: Task;
  now: number;
  parent: ParentInfo | null;
  busy: boolean;
  /** Recién colocada sola al terminar el temporizador (para el brillo). */
  fresh?: boolean;
  onToggle: (task: Task) => void;
  onTimer: (task: Task, op: 'start' | 'pause') => void;
}

export function ChildTaskRow({ task, now, parent, busy, fresh, onToggle, onTimer }: ChildRowProps) {
  const timed = task.baseMinutes != null;
  const carried = isCarried(task);

  if (task.completed) {
    return (
      <div className={`task-row is-completed ${fresh ? 'is-just-done' : ''}`}>
        <div className="task-line">
          <Checkbox checked onToggle={() => onToggle(task)} disabled={busy} label={`Deshacer ${task.title}`} />
          <span className="task-title is-done" title={task.title}>
            {task.title}
          </span>
          {timed && (
            <span className="chip chip-auto" title="Se colocó sola al terminar el temporizador.">
              ⏱ sola
            </span>
          )}
          {task.completedAt != null && <span className="chip chip-done">✓ {formatClockHM(task.completedAt)}</span>}
        </div>
      </div>
    );
  }

  if (task.pendingConfirm) {
    return (
      <div className="task-row is-pending-confirm">
        <div className="task-line">
          <Checkbox
            checked
            onToggle={() => onToggle(task)}
            disabled={busy}
            label={`Retirar el aviso de ${task.title}`}
          />
          <span className="task-title" title={task.title}>
            {task.title}
          </span>
          <span
            className="chip chip-confirm"
            title={`${parent ? parent.label : 'Tu padre o madre'} tiene que confirmar que ya la hiciste.`}
          >
            🔔 {parent ? `Esperando a ${parent.label}` : 'Esperando confirmación'}
          </span>
        </div>
      </div>
    );
  }

  const extra = timed && task.baseMinutes != null ? task.baseMinutes * 60 * (task.daysPending - 1) : 0;
  const remaining = timed ? remainingSeconds(task, now) : 0;
  const running = task.timerState === 'running';
  const canFinishNow = timed && !running && remaining <= 0;
  const pausedWithProgress = timed && task.timerState === 'paused' && task.doneSeconds > 0;
  const btnLabel = running ? 'Pausar' : canFinishNow ? 'Terminar' : pausedWithProgress ? 'Seguir' : 'Iniciar';

  return (
    <div className={`task-row ${timed ? 'is-timed' : ''}`}>
      <div className="task-line">
        {timed ? (
          <span
            className="timer-mark"
            title="Esta tarea solo cuenta cuando termina el temporizador"
            aria-label="Solo cuenta cuando termina el temporizador"
          >
            ⏱
          </span>
        ) : (
          <Checkbox
            checked={false}
            onToggle={() => onToggle(task)}
            disabled={busy}
            label={`Marcar ${task.title} como hecha`}
          />
        )}
        <span className="task-title" title={task.title}>
          {task.title}
        </span>
        {carried && (
          <span
            className="chip chip-carry"
            title={
              timed
                ? 'Se ha sumado el tiempo que faltó de días anteriores.'
                : 'Te quedó pendiente de días anteriores.'
            }
          >
            ⏳ {timed ? `+${formatHuman(extra)}` : carriedLabel(task.daysPending)}
          </span>
        )}
        {parent && (
          <span
            className="task-tag"
            style={{ color: inkForLabel(parent.label) }}
            title={`Puesta por ${parent.label} (${parent.name})`}
          >
            de {parent.label}
          </span>
        )}
      </div>

      {timed && (
        <div className="timer-line">
          <button
            type="button"
            className={`timer-btn ${running ? 'is-running' : ''}`}
            disabled={busy}
            onClick={() => (canFinishNow ? onToggle(task) : onTimer(task, running ? 'pause' : 'start'))}
          >
            {running ? <PauseIcon /> : <PlayIcon />}
            <span>{btnLabel}</span>
          </button>
          <span className={`countdown ${running ? 'is-running' : ''}`} aria-label="Tiempo restante">
            {formatCountdown(remaining)}
          </span>
          {running ? (
            <span className="timer-note">¡en marcha!</span>
          ) : (
            <span className="timer-note">solo cuenta al llegar a 0</span>
          )}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────────── Hoja del padre/madre ───────────────────────────── */

interface ParentRowProps {
  task: Task;
  now: number;
  busy: boolean;
  scheduled: boolean;
  onToggle: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onConfirm: (task: Task) => void;
  onReject: (task: Task) => void;
}

function RowActions({
  task,
  busy,
  onEdit,
  onDelete,
}: {
  task: Task;
  busy: boolean;
  onEdit: (t: Task) => void;
  onDelete: (t: Task) => void;
}) {
  return (
    <span className="row-actions">
      <button type="button" className="icon-btn" disabled={busy} onClick={() => onEdit(task)} title="Editar tarea" aria-label={`Editar ${task.title}`}>
        <PencilIcon />
      </button>
      <button type="button" className="icon-btn icon-danger" disabled={busy} onClick={() => onDelete(task)} title="Borrar tarea" aria-label={`Borrar ${task.title}`}>
        <TrashIcon />
      </button>
    </span>
  );
}

export function ParentTaskRow({ task, now, busy, scheduled, onToggle, onEdit, onDelete, onConfirm, onReject }: ParentRowProps) {
  const timed = task.baseMinutes != null;
  const carried = isCarried(task);

  let mark: ReactNode;
  if (scheduled) {
    mark = (
      <span className="calendar-mark" title={`Programada para el ${formatShortDate(task.currentDay)}`}>
        <CalendarIcon />
      </span>
    );
  } else if (task.pendingConfirm) {
    mark = (
      <span className="confirm-mark" title="Esperando tu confirmación" aria-hidden="true">
        🔔
      </span>
    );
  } else if (timed && !task.completed) {
    // Con reloj no se marca a mano: solo cuenta al terminar el temporizador.
    mark = (
      <span
        className="timer-mark"
        title="Esta tarea solo cuenta cuando termina el temporizador"
        aria-label="Solo cuenta cuando termina el temporizador"
      >
        ⏱
      </span>
    );
  } else {
    mark = (
      <Checkbox
        checked={task.completed}
        onToggle={() => onToggle(task)}
        disabled={busy}
        label={task.completed ? `Deshacer ${task.title}` : `Marcar ${task.title} como hecha`}
      />
    );
  }

  const carryChip = carried && !task.completed && (
    <span
      className="chip chip-carry"
      title={
        timed && task.baseMinutes != null
          ? `Se acumulan ${formatHuman(task.baseMinutes * 60 * (task.daysPending - 1))} de días anteriores.`
          : 'Quedó pendiente de días anteriores.'
      }
    >
      ⏳ {timed && task.baseMinutes != null ? `+${formatHuman(task.baseMinutes * 60 * (task.daysPending - 1))}` : carriedLabel(task.daysPending)}
    </span>
  );

  if (task.completed) {
    return (
      <div className="task-row is-completed">
        <div className="task-line">
          {mark}
          <span className="task-title is-done" title={task.title}>
            {task.title}
          </span>
          {task.completedAt != null && <span className="chip chip-done">✓ {formatClockHM(task.completedAt)}</span>}
          {timed && (
            <span className="chip chip-auto" title="Se colocó sola al terminar el temporizador.">
              ⏱ sola
            </span>
          )}
          {task.baseMinutes != null && <span className="chip chip-soft">{formatMinutesLabel(task.baseMinutes * task.daysPending)}</span>}
          <RowActions task={task} busy={busy} onEdit={onEdit} onDelete={onDelete} />
        </div>
      </div>
    );
  }

  const remaining = timed ? remainingSeconds(task, now) : 0;
  const running = task.timerState === 'running';
  const stateText = task.pendingConfirm
    ? 'Esperando tu confirmación'
    : running
      ? 'En curso'
      : task.timerState === 'paused' && task.doneSeconds > 0
        ? 'En pausa'
        : 'Sin empezar';

  return (
    <div className={`task-row ${timed ? 'is-timed' : ''} ${task.pendingConfirm ? 'is-pending-confirm' : ''}`}>
      <div className="task-line">
        {mark}
        <span className="task-title" title={task.title}>
          {task.title}
        </span>
        {task.pendingConfirm && (
          <span className="chip chip-confirm" title="Tu hijo/a dice que ya la hizo; confírmalo o recházalo.">
            🔔 dice que ya está hecha
          </span>
        )}
        {scheduled && <span className="chip chip-soft">🗓 {formatShortDate(task.currentDay)}</span>}
        {carryChip}
        <RowActions task={task} busy={busy} onEdit={onEdit} onDelete={onDelete} />
      </div>

      {task.pendingConfirm && (
        <div className="confirm-line">
          <span className="confirm-note">¿Ya la hizo?</span>
          <button type="button" className="confirm-btn" disabled={busy} onClick={() => onConfirm(task)}>
            ✓ Confirmar
          </button>
          <button type="button" className="reject-btn" disabled={busy} onClick={() => onReject(task)}>
            No la hizo
          </button>
        </div>
      )}

      {timed && (
        <div className="timer-line parent-timer-line">
          <span className={`p-status ${running ? 'is-running' : ''}`}>
            {running ? <PlayIcon /> : <PauseIcon />}
            {stateText}
          </span>
          <span className="p-quedan">quedan</span>
          <span className={`countdown ${running ? 'is-running' : ''}`}>{formatCountdown(remaining)}</span>
          <span className="p-meta" title="Tiempo total que debe completar hoy (incluye lo acumulado)">
            de {formatHuman(targetSeconds(task))}
          </span>
        </div>
      )}
    </div>
  );
}
