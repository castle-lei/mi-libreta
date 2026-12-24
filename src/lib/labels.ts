import type { Label } from './types';

/** Color de "tinta" para cada etiqueta de la familia. */
export function inkForLabel(label: Label): string {
  switch (label) {
    case 'Mamá':
      return '#c2255c';
    case 'Papá':
      return '#1c5fbf';
    case 'Hija':
      return '#8e3db8';
    case 'Hijo':
      return '#2b7a3d';
  }
}

/** Color de fondo suave a juego con la tinta. */
export function softForLabel(label: Label): string {
  switch (label) {
    case 'Mamá':
      return 'rgba(194, 37, 92, 0.13)';
    case 'Papá':
      return 'rgba(28, 95, 191, 0.13)';
    case 'Hija':
      return 'rgba(142, 61, 184, 0.13)';
    case 'Hijo':
      return 'rgba(43, 122, 61, 0.13)';
  }
}

export const PARENT_LABELS: Label[] = ['Papá', 'Mamá'];
export const CHILD_LABELS: Label[] = ['Hijo', 'Hija'];

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
