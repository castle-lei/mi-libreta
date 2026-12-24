// Campanita de fin de temporizador, generada con Web Audio (sin archivos de sonido).

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

/** Conviene llamarla tras el primer clic para que el navegador permita sonido. */
export function primeAudio(): void {
  const c = getCtx();
  if (!c) return;
  if (c.state === 'suspended') void c.resume().catch(() => undefined);
}

function bell(c: AudioContext, freq: number, startAt: number, duration: number, volume: number): void {
  const osc = c.createOscillator();
  const osc2 = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sine';
  osc2.type = 'triangle';
  osc.frequency.value = freq;
  osc2.frequency.value = freq * 2.01;
  const g2 = c.createGain();
  g2.gain.value = 0.18;
  osc2.connect(g2);
  g2.connect(gain);
  osc.connect(gain);
  gain.connect(c.destination);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  osc.start(startAt);
  osc2.start(startAt);
  osc.stop(startAt + duration + 0.05);
  osc2.stop(startAt + duration + 0.05);
}

/** Ding-dong-ding de campanita. */
export function playChime(): void {
  const c = getCtx();
  if (!c) return;
  try {
    if (c.state === 'suspended') void c.resume();
    const t = c.currentTime + 0.05;
    bell(c, 1318.5, t, 0.55, 0.22);
    bell(c, 987.8, t + 0.22, 0.6, 0.2);
    bell(c, 1318.5, t + 0.5, 1.1, 0.18);
  } catch {
    // si el navegador bloquea el audio, no pasa nada
  }
}

/** Sonidito corto de "tarea hecha". */
export function playTick(): void {
  const c = getCtx();
  if (!c) return;
  try {
    if (c.state === 'suspended') void c.resume();
    const t = c.currentTime + 0.02;
    bell(c, 1567.98, t, 0.14, 0.1);
    bell(c, 2093, t + 0.08, 0.22, 0.09);
  } catch {
    // ignorar
  }
}
