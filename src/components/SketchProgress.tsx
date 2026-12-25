import type { CSSProperties } from 'react';

const SKETCH_LOGO = `${import.meta.env.BASE_URL}logo.png`;

interface SketchProgressProps {
  /** Tareas ya hechas (hoy). */
  done: number;
  /** Total de tareas de hoy (hechas + pendientes). */
  total: number;
}

/**
 * El dibujo de la libreta: empieza entero y la goma lo va borrando de abajo
 * hacia arriba a medida que se completan las tareas. Si no hay tareas, el
 * dibujo se queda entero; cuando están todas hechas, queda borrado del todo.
 */
export function SketchProgress({ done, total }: SketchProgressProps) {
  const safeTotal = Math.max(0, total);
  const safeDone = Math.min(Math.max(0, done), safeTotal);
  const erased = safeTotal === 0 ? 0 : safeDone / safeTotal;
  const keep = 100 - erased * 100;
  const remaining = safeTotal - safeDone;
  const allDone = safeTotal > 0 && remaining === 0;
  const noTasks = safeTotal === 0;

  let title = 'Se borra con cada tarea';
  let sub = `Van ${safeDone} de ${safeTotal} ${safeTotal === 1 ? 'hecha' : 'hechas'}. Queda${remaining === 1 ? '' : 'n'} ${remaining} por borrar.`;
  if (noTasks) {
    title = 'Dibujo entero';
    sub = 'Aún no hay tareas. En cuanto las apunten, la goma lo irá borrando con cada una.';
  } else if (allDone) {
    title = '¡Dibujo borrado!';
    sub = 'Todo hecho: la goma se lo ha llevado entero. 🎉';
  }

  const erasedPercent = Math.round(erased * 100);
  const style = { '--keep': `${keep}%` } as CSSProperties;

  return (
    <section
      className={`sketch-card ${noTasks ? 'is-empty' : ''} ${allDone ? 'is-all-done' : ''}`}
      style={style}
      data-done={safeDone}
      data-total={safeTotal}
      data-keep={Math.round(keep)}
      aria-label="Dibujo que se borra con las tareas"
    >
      <div className="sketch-copy">
        <span className="sketch-kicker">El dibujo de la libreta</span>
        <p className="sketch-title">{title}</p>
        <p className="sketch-sub">{sub}</p>
        {!noTasks && (
          <div
            className="sketch-meter"
            role="progressbar"
            aria-label="Tareas hechas"
            aria-valuemin={0}
            aria-valuemax={safeTotal}
            aria-valuenow={safeDone}
            aria-valuetext={`${safeDone} de ${safeTotal} tareas hechas`}
          >
            <span className="sketch-meter-fill" style={{ width: `${erased * 100}%` }} />
          </div>
        )}
      </div>

      <div
        className="sketch-art"
        role="img"
        aria-label={`Dibujo de una libreta con sombrero de paja, borrado al ${erasedPercent}%`}
      >
        <img className="sketch-ghost" src={SKETCH_LOGO} alt="" draggable={false} />
        <div className="sketch-visible">
          <img className="sketch-drawing" src={SKETCH_LOGO} alt="" draggable={false} />
        </div>
        <svg className="sketch-eraser" viewBox="0 0 64 46" aria-hidden="true">
          <g transform="rotate(-10 32 23)">
            <rect x="7" y="11" width="42" height="24" rx="6" fill="#ef8f9b" />
            <rect x="7" y="11" width="42" height="8" rx="5" fill="#f9bcc4" opacity=".85" />
            <rect x="27" y="11" width="17" height="24" fill="#4f7fbe" />
            <rect x="27" y="11" width="17" height="5" fill="#93b4e0" opacity=".75" />
            <line x1="31" y1="14" x2="31" y2="32" stroke="#eef3fa" strokeWidth="1.4" strokeOpacity=".6" />
            <line x1="40" y1="14" x2="40" y2="32" stroke="#eef3fa" strokeWidth="1.4" strokeOpacity=".6" />
          </g>
          <circle cx="55" cy="38" r="2.5" fill="#ef8f9b" />
          <circle cx="60" cy="33" r="1.6" fill="#f3a6b0" />
          <circle cx="50" cy="42" r="1.3" fill="#ef8f9b" />
        </svg>
      </div>
    </section>
  );
}
