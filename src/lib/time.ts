const pad = (n: number) => String(n).padStart(2, '0');

/** Día local (YYYY-MM-DD) de una marca de tiempo. */
export function dayOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toUTC(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Días completos de `from` a `to` (puede ser negativo). */
export function diffDays(from: string, to: string): number {
  return Math.round((toUTC(to) - toUTC(from)) / 86400000);
}

export function addDays(day: string, n: number): string {
  return fromUTC(toUTC(day) + n * 86400000);
}

const LONG_DATE = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const SHORT_DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const SHORT_WEEKDAY = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const HM = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

function utcNoon(day: string): Date {
  return new Date(toUTC(day) + 12 * 3600000);
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "miércoles, 24 de diciembre" */
export function formatLongDate(day: string): string {
  return LONG_DATE.format(utcNoon(day));
}

/** "24 dic" */
export function formatShortDate(day: string): string {
  return SHORT_DATE.format(utcNoon(day)).replace('.', '');
}

/** "mié, 24 dic" */
export function formatShortWeekday(day: string): string {
  return SHORT_WEEKDAY.format(utcNoon(day)).replace('.', '');
}

/** "18:40" */
export function formatClockHM(ms: number): string {
  return HM.format(new Date(ms));
}

/** Cuenta atrás: "1:20:00" si hay horas, "12:34" si no. */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds - 1e-6));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

/** Texto humano corto: "1 h 20 min", "45 min", "30 s". */
export function formatHuman(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  if (m > 0) return `${m} min`;
  return `${s} s`;
}

/** "60" → "1 h", "90" → "1 h 30 min", "25" → "25 min". */
export function formatMinutesLabel(minutes: number): string {
  return formatHuman(minutes * 60);
}

/** "de ayer", "de hace 2 días", "de hace 5 días"... */
export function carriedLabel(daysPending: number): string {
  const extra = daysPending - 1;
  if (extra <= 0) return '';
  if (extra === 1) return 'de ayer';
  return `de hace ${extra} días`;
}
