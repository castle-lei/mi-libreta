import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { formatMinutesLabel } from '../lib/time';
import type { ChildSummary, Task } from '../lib/types';

const QUICK_MINUTES: { label: string; value: string }[] = [
  { label: 'Sin reloj', value: '' },
  { label: '15 min', value: '15' },
  { label: '30 min', value: '30' },
  { label: '45 min', value: '45' },
  { label: '1 h', value: '60' },
  { label: '2 h', value: '120' },
];

interface Props {
  child: ChildSummary | null;
  editing: Task | null;
  onCreate: (title: string, minutes: number | null, day: 'today' | 'tomorrow') => Promise<void>;
  onUpdate: (taskId: string, title: string, minutes: number | null) => Promise<void>;
  onCancelEdit: () => void;
  onAddChild: () => void;
}

export function StickyTaskForm({ child, editing, onCreate, onUpdate, onCancelEdit, onAddChild }: Props) {
  const [title, setTitle] = useState('');
  const [minutesText, setMinutesText] = useState('');
  const [day, setDay] = useState<'today' | 'tomorrow'>('today');
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const flashTimer = useRef(0);

  useEffect(() => {
    if (editing) {
      setTitle(editing.title);
      setMinutesText(editing.baseMinutes != null ? String(editing.baseMinutes) : '');
      setError(null);
    }
  }, [editing]);

  // Al editar en pantallas estrechas, la nota está encima de la hoja: subimos
  // hasta ella y ponemos el cursor en el título para no perder al usuario.
  useEffect(() => {
    if (!editing) return;
    if (!window.matchMedia('(max-width: 1120px)').matches) return;
    const id = window.setTimeout(() => {
      asideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      titleRef.current?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(id);
  }, [editing]);

  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  const showFlash = (msg: string) => {
    setFlash(msg);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 2000);
  };

  if (!child) {
    return (
      <aside className="sticky sticky-form" aria-label="Añadir hijo o hija">
        <span className="sticky-tape" aria-hidden="true" />
        <h2 className="sticky-title">Primer paso</h2>
        <p className="sticky-text">
          Añade a tu hijo o hija con su nombre y su Gmail. Cuando entre con ese Gmail verá sus tareas al
          instante, y tú verás lo que va haciendo.
        </p>
        <button type="button" className="sticky-btn" onClick={onAddChild}>
          + Añadir hijo/a
        </button>
      </aside>
    );
  }

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    setError(null);
    const cleanTitle = title.trim().replace(/\s+/g, ' ');
    if (!cleanTitle) {
      setError('Escribe qué hay que hacer.');
      titleRef.current?.focus();
      return;
    }
    let minutes: number | null = null;
    if (minutesText.trim() !== '') {
      const n = Number(minutesText);
      if (!Number.isInteger(n) || n < 1 || n > 720) {
        setError('El tiempo debe ser un número entero de minutos (de 1 a 720).');
        return;
      }
      minutes = n;
    }
    setSaving(true);
    try {
      if (editing) {
        await onUpdate(editing.id, cleanTitle, minutes);
        showFlash('Cambios guardados ✓');
        onCancelEdit();
      } else {
        await onCreate(cleanTitle, minutes, day);
        setTitle('');
        setMinutesText('');
        setDay('today');
        showFlash('¡Apuntada! ✓');
        titleRef.current?.focus();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const customMinutes = Number(minutesText);
  const minutesValid = minutesText !== '' && Number.isInteger(customMinutes) && customMinutes >= 1 && customMinutes <= 720;

  return (
    <aside ref={asideRef} className="sticky sticky-form" aria-label={editing ? 'Editar tarea' : 'Nueva tarea'}>
      <span className="sticky-tape" aria-hidden="true" />
      <h2 className="sticky-title">{editing ? 'Editar tarea' : 'Nueva tarea'}</h2>
      <p className="sticky-to">
        Para <strong>{child.name}</strong> <span className="sticky-to-label">({child.label})</span>
      </p>

      <form onSubmit={handleSubmit} noValidate>
        <label className="sticky-label" htmlFor="task-title">
          ¿Qué hay que hacer?
        </label>
        <input
          id="task-title"
          ref={titleRef}
          className="sticky-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ej.: 1 hora de inglés"
          maxLength={90}
          autoComplete="off"
          disabled={saving}
        />

        <span className="sticky-label" id="dur-label">
          ¿Cuánto tiempo?
        </span>
        <div className="chips" role="group" aria-labelledby="dur-label">
          {QUICK_MINUTES.map((q) => (
            <button
              key={q.label}
              type="button"
              className={`chip-btn ${minutesText === q.value ? 'is-active' : ''}`}
              aria-pressed={minutesText === q.value}
              disabled={saving}
              onClick={() => setMinutesText(q.value)}
            >
              {q.label}
            </button>
          ))}
        </div>
        <label className="sticky-custom" htmlFor="task-minutes">
          <span>Otro:</span>
          <input
            id="task-minutes"
            className="sticky-input sticky-input-min"
            type="number"
            inputMode="numeric"
            min={1}
            max={720}
            step={1}
            placeholder="min"
            value={minutesText}
            onChange={(e) => setMinutesText(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
            disabled={saving}
          />
          <span>min</span>
        </label>
        {minutesValid && (
          <p className="sticky-hint">
            ⏱ {formatMinutesLabel(customMinutes)}: tu hijo/a pulsa «Iniciar» y al llegar a 0 la tarea se marca
            hecha sola. Si no la termina, el tiempo que falte se suma al día siguiente.
          </p>
        )}

        {!editing && (
          <>
            <span className="sticky-label">¿Para cuándo?</span>
            <div className="chips" role="group" aria-label="Día de la tarea">
              <button
                type="button"
                className={`chip-btn ${day === 'today' ? 'is-active' : ''}`}
                aria-pressed={day === 'today'}
                disabled={saving}
                onClick={() => setDay('today')}
              >
                Hoy
              </button>
              <button
                type="button"
                className={`chip-btn ${day === 'tomorrow' ? 'is-active' : ''}`}
                aria-pressed={day === 'tomorrow'}
                disabled={saving}
                onClick={() => setDay('tomorrow')}
              >
                Mañana
              </button>
            </div>
          </>
        )}

        {error && (
          <p className="sticky-error" role="alert">
            {error}
          </p>
        )}
        {flash && (
          <p className="sticky-flash" role="status">
            {flash}
          </p>
        )}

        <div className="sticky-actions">
          <button type="submit" className="sticky-btn" disabled={saving}>
            {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Apuntar tarea'}
          </button>
          {editing && (
            <button type="button" className="sticky-link" onClick={onCancelEdit} disabled={saving}>
              Cancelar
            </button>
          )}
        </div>
      </form>
    </aside>
  );
}
