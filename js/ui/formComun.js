// Piezas compartidas por los formularios de movimientos y de saldo.

import { h } from './dom.js';
import { confirmar, mostrarAviso } from './hoja.js';
import { refrescarVista } from './navegacion.js';
import * as db from '../db.js';
import { hoy } from '../formato.js';

/** Grilla de categorías (una sola elegible). */
export function grillaCategorias(categorias, valor) {
  let actual = valor;
  const botones = categorias.map((c) =>
    h('button', {
      type: 'button',
      role: 'radio',
      class: 'cat',
      estilo: { '--color': c.color },
      'aria-checked': String(c.id === actual),
      onclick: () => {
        actual = c.id;
        categorias.forEach((x, i) => botones[i].setAttribute('aria-checked', String(x.id === actual)));
      },
    }, h('span', { class: 'emoji' }, c.emoji), h('span', { class: 'nombre' }, c.nombre)));
  return { el: h('div', { class: 'grilla-categorias', role: 'radiogroup', 'aria-label': 'Categoría' }, botones), valor: () => actual };
}

/** Crea o actualiza el movimiento, cierra la hoja y avisa (al crear, con "Deshacer"). */
export async function persistir({ datos, movimiento, cerrar, textoCreado, alCrear = null }) {
  if (movimiento) {
    await db.actualizar('movimientos', movimiento.id, datos);
    cerrar();
    mostrarAviso('Cambios guardados');
  } else {
    const creado = await db.crear('movimientos', datos);
    await alCrear?.(creado);
    cerrar();
    mostrarAviso(textoCreado, {
      accion: {
        texto: 'Deshacer',
        alHacer: async () => {
          await db.borrar('movimientos', creado.id);
          mostrarAviso('Movimiento deshecho');
          refrescarVista();
        },
      },
    });
  }
  refrescarVista();
}

/** Pide confirmación y hace el borrado lógico (con "Deshacer"). */
export async function confirmarBorrado(movimiento, cerrar) {
  const ok = await confirmar({
    titulo: '¿Borrar este movimiento?',
    mensaje: 'Deja de contar en los saldos. Después podés deshacerlo desde el aviso.',
    textoOk: 'Borrar', peligro: true,
  });
  if (!ok) return;
  await db.borrar('movimientos', movimiento.id);
  cerrar();
  mostrarAviso('Movimiento borrado', {
    accion: {
      texto: 'Deshacer',
      alHacer: async () => { await db.restaurar('movimientos', movimiento.id); refrescarVista(); },
    },
  });
  refrescarVista();
}

export function campoComunes(movimiento) {
  return {
    nota: h('input', {
      type: 'text', autocomplete: 'off', maxlength: 120, placeholder: 'Motivo (opcional)',
      value: movimiento?.nota ?? '', 'aria-label': 'Motivo', enterkeyhint: 'done',
    }),
    fecha: h('input', { type: 'date', value: movimiento?.fecha ?? hoy(), 'aria-label': 'Fecha' }),
  };
}

export function botonesFinales(editando, textoGuardar, borrar) {
  return h('div', { class: 'acciones columna' },
    h('button', { class: 'btn', type: 'submit' }, editando ? 'Guardar cambios' : textoGuardar),
    editando && h('button', { class: 'btn peligro', type: 'button', onclick: borrar }, 'Borrar'));
}
