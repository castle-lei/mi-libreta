import type { ReactNode } from 'react';

/** Hoja de libreta: papel crema, renglones negros, línea azul de margen y agujeros. */
export function NotebookSheet({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`notebook ${className}`}>
      <div className="holes" aria-hidden="true">
        <span className="hole" />
        <span className="hole" />
        <span className="hole" />
      </div>
      <span className="paper-fold" aria-hidden="true" />
      {children}
    </section>
  );
}
