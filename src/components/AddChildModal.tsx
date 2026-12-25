import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CHILD_LABELS, inkForLabel } from '../lib/labels';
import type { Account, ChildLabel } from '../lib/types';
import { CloseIcon } from './Icons';

interface Props {
  onClose: () => void;
  onAdd: (name: string, label: ChildLabel, gmail: string) => Promise<Account>;
}

export function AddChildModal({ onClose, onAdd }: Props) {
  const [name, setName] = useState('');
  const [label, setLabel] = useState<ChildLabel>('Hija');
  const [gmail, setGmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Escribe su nombre.');
      nameRef.current?.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(gmail.trim())) {
      setError('Escribe un Gmail válido (ejemplo: nombre@gmail.com).');
      return;
    }
    setSaving(true);
    try {
      await onAdd(name.trim(), label, gmail.trim());
      // El padre/madre cierra el modal desde onAdd
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo añadir. Inténtalo de nuevo.');
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="sticky modal-note" role="dialog" aria-modal="true" aria-labelledby="add-child-title">
        <span className="sticky-tape" aria-hidden="true" />
        <button type="button" className="modal-close" onClick={onClose} aria-label="Cerrar" disabled={saving}>
          <CloseIcon />
        </button>
        <h2 className="sticky-title" id="add-child-title">
          Añadir hijo o hija
        </h2>
        <p className="sticky-text">
          Entrará con este Gmail. En cuanto lo haga verá sus tareas y quién se las puso. Tú verás su progreso al
          instante.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <label className="sticky-label" htmlFor="child-name">
            Nombre
          </label>
          <input
            id="child-name"
            ref={nameRef}
            className="sticky-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej.: Lucía"
            maxLength={30}
            autoComplete="off"
            disabled={saving}
          />

          <span className="sticky-label" id="child-label-title">
            ¿Hijo o hija?
          </span>
          <div className="chips" role="group" aria-labelledby="child-label-title">
            {CHILD_LABELS.map((l) => (
              <button
                key={l}
                type="button"
                className={`chip-btn ${label === l ? 'is-active' : ''}`}
                style={label === l ? { color: inkForLabel(l) } : undefined}
                aria-pressed={label === l}
                disabled={saving}
                onClick={() => setLabel(l as ChildLabel)}
              >
                {l}
              </button>
            ))}
          </div>

          <label className="sticky-label" htmlFor="child-gmail">
            Su Gmail
          </label>
          <input
            id="child-gmail"
            className="sticky-input"
            type="email"
            inputMode="email"
            value={gmail}
            onChange={(e) => setGmail(e.target.value)}
            placeholder="nombre@gmail.com"
            autoComplete="off"
            disabled={saving}
          />

          {error && (
            <p className="sticky-error" role="alert">
              {error}
            </p>
          )}

          <div className="sticky-actions">
            <button type="submit" className="sticky-btn" disabled={saving}>
              {saving ? 'Añadiendo…' : 'Añadir'}
            </button>
            <button type="button" className="sticky-link" onClick={onClose} disabled={saving}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
