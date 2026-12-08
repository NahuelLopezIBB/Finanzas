// Hoja inferior modal (formularios), diálogos de confirmación y avisos breves.

import { h } from './dom.js';

const hoja = document.getElementById('hoja');
const contenedorAvisos = document.getElementById('avisos');
let alCerrarActual = null;

/**
 * Abre la hoja con `titulo` y el contenido que devuelve `construir(cerrar)`.
 * Si ya está abierta, reemplaza el contenido (así no se apilan hojas).
 * El botón "atrás" de Android la cierra.
 */
export function abrirHoja(titulo, construir, { alCerrar } = {}) {
  const cerrar = () => cerrarHoja();
  alCerrarActual = alCerrar ?? null;
  hoja.replaceChildren(
    h('div', { class: 'hoja-cabecera' },
      h('h2', {}, titulo),
      h('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Cerrar', onclick: cerrar }, '✕')),
    h('div', { class: 'hoja-contenido' }, construir(cerrar)),
  );
  if (!hoja.open) {
    hoja.showModal();
    history.pushState({ hoja: true }, '');
  }
  hoja.scrollTop = 0;
}

export function cerrarHoja() {
  if (hoja.open) hoja.close();
}

hoja.addEventListener('close', () => {
  // Si se cerró por la interfaz (no con "atrás"), sacamos la entrada de historial que agregamos.
  if (history.state?.hoja) history.back();
  const callback = alCerrarActual;
  alCerrarActual = null;
  callback?.();
});

// Tocar el fondo oscuro (fuera del contenido) cierra la hoja.
hoja.addEventListener('click', (evento) => {
  if (evento.target === hoja) cerrarHoja();
});

// El botón "atrás" cierra la hoja.
window.addEventListener('popstate', () => {
  if (hoja.open) hoja.close();
});

/**
 * Pide confirmación. Devuelve una promesa con true (aceptó) o false (canceló).
 * No usa window.confirm porque algunos contextos lo bloquean.
 */
export function confirmar({ titulo, mensaje, textoOk = 'Aceptar', textoCancelar = 'Cancelar', peligro = false }) {
  return new Promise((resolve) => {
    let aceptado = false;
    const dialogo = h('dialog', { class: 'dialogo' },
      h('h2', {}, titulo),
      h('p', {}, mensaje),
      h('div', { class: 'acciones' },
        h('button', { class: 'btn secundario', type: 'button', onclick: () => dialogo.close() }, textoCancelar),
        h('button', {
          class: `btn${peligro ? ' peligro' : ''}`,
          type: 'button',
          onclick: () => { aceptado = true; dialogo.close(); },
        }, textoOk)),
    );
    dialogo.addEventListener('close', () => {
      dialogo.remove();
      resolve(aceptado);
    });
    document.body.append(dialogo);
    dialogo.showModal();
  });
}

/**
 * Aviso breve abajo de la pantalla, con una acción opcional (por ejemplo "Deshacer").
 * Devuelve una función para descartarlo antes de tiempo.
 */
export function mostrarAviso(texto, { accion = null, ms = 6000 } = {}) {
  let temporizador;
  const aviso = h('div', { class: 'aviso', role: 'status' },
    h('span', {}, texto),
    accion && h('button', {
      type: 'button',
      onclick: () => { descartar(); accion.alHacer(); },
    }, accion.texto));
  function descartar() {
    clearTimeout(temporizador);
    aviso.remove();
  }
  contenedorAvisos.append(aviso);
  temporizador = setTimeout(descartar, ms);
  return descartar;
}
