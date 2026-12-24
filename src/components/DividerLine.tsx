/** Raya roja dibujada a mano que separa las tareas pendientes de las hechas. */
export function DividerLine({ label }: { label: string }) {
  return (
    <div className="divider">
      <span className="divider-label">{label}</span>
      <svg className="divider-svg" viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden="true">
        <path d="M2 7.2 C 58 3.2, 118 10.2, 188 6.2 C 250 2.6, 300 9.4, 362 6.8 C 430 4, 480 10, 540 7.4 C 566 6.2, 584 7.6, 598 5.2" />
      </svg>
    </div>
  );
}
