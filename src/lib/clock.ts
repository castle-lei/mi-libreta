// Reloj sincronizado con el servidor: evita que las cuentas atrás bailen si el
// reloj del móvil o del ordenador no está bien puesto.

let offset = 0;

export function setServerNow(serverNow: number): void {
  offset = serverNow - Date.now();
}

export function serverNow(): number {
  return Date.now() + offset;
}
