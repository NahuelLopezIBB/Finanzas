// Permite que cualquier vista pida que se vuelva a dibujar la pantalla actual (después de guardar algo).

const EVENTO = 'finanzas:refrescar';

export function refrescarVista() {
  window.dispatchEvent(new Event(EVENTO));
}

export function alRefrescar(fn) {
  window.addEventListener(EVENTO, fn);
}
