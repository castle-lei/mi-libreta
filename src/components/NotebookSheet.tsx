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
      <span className="ribbon" aria-hidden="true" />
      <svg className="page-doodle" viewBox="0 0 48 34" aria-hidden="true">
        <path
          d="M14 3 C15.6 8.4 17.2 10.2 23 11.6 C17.2 13.1 15.6 15 14 20.4 C12.4 15 10.8 13.1 5 11.6 C10.8 10.2 12.4 8.4 14 3 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d="M35 12 C35.8 15 36.8 16 40 16.8 C36.8 17.7 35.8 18.8 35 22 C34.2 18.8 33.2 17.7 30 16.8 C33.2 16 34.2 15 35 12 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d="M8 27 C13 32 23 32 29 27"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeDasharray="1 5"
        />
      </svg>
      <span className="paper-fold" aria-hidden="true" />
      {children}
    </section>
  );
}
