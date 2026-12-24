import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

interface CheckboxProps {
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  label: string;
}

/** Casilla dibujada a mano (cuadradito torcido con tick animado). */
export function Checkbox({ checked, onToggle, disabled, label }: CheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className={`checkbox ${checked ? 'is-checked' : ''}`}
      onClick={onToggle}
      disabled={disabled}
    >
      <svg viewBox="0 0 34 34" aria-hidden="true">
        <path
          className="checkbox-box"
          d="M5.6 6.3 C 11 4.7, 20 5.5, 27.5 5.2 C 28.6 11, 28.1 19.5, 27.2 27.7 C 21 28.6, 12 27.9, 5.5 27.3 C 4.5 21, 4.9 12.4, 5.6 6.3 Z"
        />
        <path
          className="checkbox-tick"
          d="M8.2 17.8 C 11 20.2, 13.2 22.8, 15 24.8 C 18.3 19.5, 22.3 13.2, 29 7"
        />
      </svg>
    </button>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M7.6 4.9c0-1 1.1-1.6 1.9-1.1l10 6.2c.8.5.8 1.6 0 2.1l-10 6.2c-.8.5-1.9-.1-1.9-1.1V4.9Z" />
    </svg>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <rect x="5.5" y="4" width="4.6" height="16" rx="1.6" />
      <rect x="13.9" y="4" width="4.6" height="16" rx="1.6" />
    </svg>
  );
}

export function PencilIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M4 20l1-4.5L16.8 3.7a1.8 1.8 0 0 1 2.6 0l.9.9a1.8 1.8 0 0 1 0 2.6L8.5 19 4 20Z" />
      <path d="M14.8 5.8l3.4 3.4" />
    </svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M4.5 7h15" />
      <path d="M9.2 7V4.6c0-.6.5-1.1 1.1-1.1h3.4c.6 0 1.1.5 1.1 1.1V7" />
      <path d="M6.4 7l.9 12.2c.1.9.8 1.6 1.7 1.6h6c.9 0 1.6-.7 1.7-1.6L17.6 7" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function LogoutIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M10 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H10" />
      <path d="M14.5 8l4 4-4 4M18.5 12H9.5" />
    </svg>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}
