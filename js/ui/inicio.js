// Pestaña Inicio: botones de carga rápida, saldos por moneda y últimos movimientos.

import { h } from './dom.js';
import { fila } from './componentes.js';
import { filaMovimiento } from './filaMovimiento.js';
import { abrirFormularioMovimiento } from './formMovimiento.js';
import { ETIQUETA_MONEDA } from './etiquetas.js';
import * as db from '../db.js';
import { formatearMonto } from '../formato.js';
import { cuentasActivas, saldosPorCuenta, totalesPorMoneda, ordenarRecientesPrimero } from '../modelo.js';

export async function renderInicio() {
  const [cuentas, categorias, movimientos] = await Promise.all([
    db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos'),
  ]);
  const ctx = { cuentas, categorias, movimientos };
  const activas = cuentasActivas(cuentas);
  const saldos = saldosPorCuenta(cuentas, movimientos);
  const totales = totalesPorMoneda(cuentas, saldos);

  return h('div', {},
    botonesRapidos(),
    activas.length === 0 ? sinCuentas() : ['ARS', 'USD'].map((m) => tarjetaMoneda(m, activas, saldos, totales)),
    ultimosMovimientos(ctx));
}

function botonesRapidos() {
  const boton = (clase, emoji, texto, accion) =>
    h('button', { class: `btn-accion ${clase}`, type: 'button', onclick: accion },
      h('span', { class: 'emoji', 'aria-hidden': 'true' }, emoji), texto);
  return h('div', { class: 'acciones-rapidas' },
    boton('gasto', '−', 'Gasto', () => abrirFormularioMovimiento('gasto')),
    boton('ingreso', '+', 'Ingreso', () => abrirFormularioMovimiento('ingreso')),
    boton('', '🔁', 'Transferir', () => abrirFormularioMovimiento('transferencia')),
    boton('', '💱', 'Cambio US$/$', () => abrirFormularioMovimiento('cambio')));
}

function sinCuentas() {
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Empecemos'),
    h('p', {}, 'Creá tu primera cuenta (por ejemplo "Efectivo" o el banco que uses) para empezar a cargar movimientos.'),
    h('a', { class: 'btn bloque', href: '#ajustes' }, 'Crear una cuenta'));
}

function tarjetaMoneda(moneda, activas, saldos, totales) {
  const deMoneda = activas.filter((c) => c.moneda === moneda).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (deMoneda.length === 0) return null;
  return h('section', { class: 'tarjeta' },
    h('h2', {}, `Total en ${ETIQUETA_MONEDA[moneda].toLowerCase()}`),
    h('p', { class: 'total' }, formatearMonto(totales[moneda], moneda)),
    h('div', { class: 'lista' }, deMoneda.map((c) => fila({
      emoji: c.emoji, color: c.color, titulo: c.nombre,
      derecha: h('span', { class: 'monto' }, formatearMonto(saldos[c.id], moneda)),
    }))));
}

function ultimosMovimientos(ctx) {
  const ultimos = ordenarRecientesPrimero(ctx.movimientos).slice(0, 5);
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Últimos movimientos'),
    ultimos.length === 0
      ? h('p', { class: 'vacio' }, 'Todavía no hay movimientos.')
      : h('div', { class: 'lista' }, ultimos.map((m) => filaMovimiento(m, ctx, {
        mostrarFecha: true,
        alTocar: () => abrirFormularioMovimiento(m.tipo, { movimiento: m }),
      }))),
    ultimos.length > 0 && h('a', { class: 'btn secundario bloque', href: '#movimientos' }, 'Ver todos'));
}
