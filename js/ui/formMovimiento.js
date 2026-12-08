// Formularios de carga y edición de movimientos.
// Carga rápida (gasto / ingreso): el monto abre enfocado, la cuenta es la última usada y las
// categorías se muestran como grilla ordenada por uso.

import { h } from './dom.js';
import { abrirHoja, confirmar, mostrarAviso } from './hoja.js';
import { campo, campoMonto, segmentado, cajaErrores } from './componentes.js';
import { refrescarVista } from './navegacion.js';
import * as db from '../db.js';
import { formatearMonto, hoy } from '../formato.js';
import {
  cuentasActivas, validarMovimiento, ultimaCuentaUsada, ordenarCategoriasPorUso,
} from '../modelo.js';

const TITULOS = { gasto: 'Nuevo gasto', ingreso: 'Nuevo ingreso' };
const TITULOS_EDICION = { gasto: 'Editar gasto', ingreso: 'Editar ingreso' };

/**
 * Abre el formulario de un tipo de movimiento. Con { movimiento } edita uno existente.
 * Si todavía no hay cuentas, manda a Ajustes.
 */
export async function abrirFormularioMovimiento(tipo, { movimiento = null } = {}) {
  const [cuentas, categorias, movimientos] = await Promise.all([
    db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos'),
  ]);
  const ctx = { cuentas, categorias, movimientos };
  if (cuentasActivas(cuentas).length === 0) {
    mostrarAviso('Primero creá una cuenta en Ajustes');
    location.hash = '#ajustes';
    return;
  }
  if (tipo === 'gasto' || tipo === 'ingreso') return formularioGastoIngreso(tipo, ctx, movimiento);
  mostrarAviso('Este tipo de movimiento todavía no se puede cargar.');
}

/** Selector de cuenta: botones si hay pocas cuentas, lista desplegable si hay muchas. */
function selectorCuenta(cuentas, valor, alCambiar) {
  const ordenadas = [...cuentas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (ordenadas.length <= 4) {
    const seg = segmentado({
      opciones: ordenadas.map((c) => ({ valor: c.id, etiqueta: `${c.emoji} ${c.nombre}` })),
      valor,
      alCambiar,
    });
    return { el: seg.el, valor: seg.valor };
  }
  const select = h('select', { 'aria-label': 'Cuenta', onchange: () => alCambiar(select.value) },
    ordenadas.map((c) => h('option', { value: c.id }, `${c.emoji} ${c.nombre} (${c.moneda})`)));
  select.value = valor;
  return { el: select, valor: () => select.value };
}

/** Grilla de categorías (una sola elegible). */
function grillaCategorias(categorias, valor) {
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

function formularioGastoIngreso(tipo, ctx, movimiento) {
  const editando = Boolean(movimiento);
  const activas = cuentasActivas(ctx.cuentas);
  const claveCuenta = tipo === 'gasto' ? 'cuentaOrigenId' : 'cuentaDestinoId';

  // Si la cuenta del movimiento que se edita está archivada, igual se ofrece.
  const cuentasOfrecidas = [...activas];
  const actualDelMov = editando && ctx.cuentas.find((c) => c.id === movimiento[claveCuenta]);
  if (actualDelMov && !cuentasOfrecidas.includes(actualDelMov)) cuentasOfrecidas.push(actualDelMov);

  const cuentaInicial = movimiento?.[claveCuenta]
    ?? ultimaCuentaUsada(tipo, ctx.movimientos, ctx.cuentas)
    ?? [...activas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))[0].id;

  const ordenadas = ordenarCategoriasPorUso(ctx.categorias, ctx.movimientos, tipo, { hoy: hoy() });
  const categoriaDelMov = editando && ctx.categorias.find((c) => c.id === movimiento.categoriaId);
  if (categoriaDelMov && !ordenadas.includes(categoriaDelMov)) ordenadas.push(categoriaDelMov);

  const monedaDe = (id) => ctx.cuentas.find((c) => c.id === id)?.moneda ?? 'ARS';

  abrirHoja(editando ? TITULOS_EDICION[tipo] : TITULOS[tipo], (cerrar) => {
    const cuenta = selectorCuenta(cuentasOfrecidas, cuentaInicial, (id) => monto.ponerMoneda(monedaDe(id)));
    const monto = campoMonto({ centavos: movimiento?.monto ?? null, moneda: monedaDe(cuentaInicial), autofocus: !editando });
    monto.input.classList.add('grande');
    const categorias = grillaCategorias(ordenadas, movimiento?.categoriaId ?? null);
    const nota = h('input', {
      type: 'text', autocomplete: 'off', maxlength: 120, placeholder: 'Motivo (opcional)',
      value: movimiento?.nota ?? '', 'aria-label': 'Motivo', enterkeyhint: 'done',
    });
    const fecha = h('input', { type: 'date', value: movimiento?.fecha ?? hoy(), 'aria-label': 'Fecha' });
    const errores = cajaErrores();

    async function guardar() {
      const datos = {
        tipo,
        fecha: fecha.value,
        [claveCuenta]: cuenta.valor(),
        monto: monto.valor(),
        categoriaId: categorias.valor(),
        nota: nota.value.trim(),
      };
      const lista = validarMovimiento(datos, ctx);
      if (lista.length) return errores.mostrar(lista);

      if (editando) {
        await db.actualizar('movimientos', movimiento.id, datos);
        cerrar();
        mostrarAviso('Cambios guardados');
      } else {
        const creado = await db.crear('movimientos', datos);
        cerrar();
        const texto = `${tipo === 'gasto' ? 'Gasto' : 'Ingreso'} de ${formatearMonto(datos.monto, monedaDe(cuenta.valor()))} guardado`;
        mostrarAviso(texto, {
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

    async function borrar() {
      const ok = await confirmar({
        titulo: '¿Borrar este movimiento?',
        mensaje: 'Deja de contar en los saldos. Podés deshacerlo ahora mismo desde el aviso.',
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

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      campo('Monto', monto.el),
      cuentasOfrecidas.length > 1 && campo(tipo === 'gasto' ? 'Pagado desde' : 'Entra en', cuenta.el),
      campo('Categoría', categorias.el),
      campo('Motivo', nota),
      campo('Fecha', fecha),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn', type: 'submit' }, editando ? 'Guardar cambios' : `Guardar ${tipo}`),
        editando && h('button', { class: 'btn peligro', type: 'button', onclick: borrar }, 'Borrar')),
    );
  });
}
