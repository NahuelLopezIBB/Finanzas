// Pestaña Inicio: botones de carga rápida, saldos por moneda y últimos movimientos.

import { h } from './dom.js';
import { fila } from './componentes.js';
import { filaMovimiento } from './filaMovimiento.js';
import { abrirFormularioMovimiento } from './formMovimiento.js';
import { abrirActualizarSaldo, abrirRegistrarInteres, textoRendimiento } from './formSaldo.js';
import { ETIQUETA_MONEDA } from './etiquetas.js';
import { avisoDeRespaldo } from './respaldoUI.js';
import * as db from '../db.js';
import { formatearMonto } from '../formato.js';
import {
  cuentasActivas, saldosPorCuenta, totalesPorMoneda, ordenarRecientesPrimero, rendimientoUltimasActualizaciones,
} from '../modelo.js';

export async function renderInicio() {
  const [cuentas, categorias, movimientos, ultimoRespaldo] = await Promise.all([
    db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos'), db.leerConfig('ultimoRespaldo'),
  ]);
  const ctx = { cuentas, categorias, movimientos };
  const activas = cuentasActivas(cuentas);
  const saldos = saldosPorCuenta(cuentas, movimientos);
  const totales = totalesPorMoneda(cuentas, saldos);

  return h('div', {},
    avisoDeRespaldo({ ultimoRespaldo, hayDatos: cuentas.length > 0 || movimientos.length > 0 }),
    botonesRapidos(),
    activas.length === 0 ? sinCuentas() : ['ARS', 'USD'].map((m) => tarjetaMoneda(m, activas, saldos, totales, movimientos)),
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

function tarjetaMoneda(moneda, activas, saldos, totales, movimientos) {
  const deMoneda = activas.filter((c) => c.moneda === moneda).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (deMoneda.length === 0) return null;
  return h('section', { class: 'tarjeta' },
    h('h2', {}, `Total en ${ETIQUETA_MONEDA[moneda].toLowerCase()}`),
    h('p', { class: 'total' }, formatearMonto(totales[moneda], moneda)),
    h('div', { class: 'lista' }, deMoneda.map((c) => bloqueCuenta(c, saldos[c.id], movimientos))));
}

/** Una cuenta con su saldo, el rendimiento implícito (si hay) y el botón "Actualizar saldo" a un toque. */
function bloqueCuenta(cuenta, saldo, movimientos) {
  const rendimiento = textoRendimiento(rendimientoUltimasActualizaciones(cuenta, movimientos));
  return h('div', { class: 'bloque-cuenta' },
    fila({
      emoji: cuenta.emoji, color: cuenta.color, titulo: cuenta.nombre,
      detalle: rendimiento,
      derecha: h('span', { class: 'monto' }, formatearMonto(saldo, cuenta.moneda)),
    }),
    h('div', { class: 'botones-cuenta' },
      h('button', { class: 'btn chico secundario', type: 'button', onclick: () => abrirActualizarSaldo(cuenta.id) }, 'Actualizar saldo'),
      cuenta.tipo !== 'efectivo' && h('button', { class: 'btn chico secundario', type: 'button', onclick: () => abrirRegistrarInteres(cuenta.id) }, 'Registrar interés')));
}

function ultimosMovimientos(ctx) {
  const ultimos = ordenarRecientesPrimero(ctx.movimientos.filter((m) => !m.automatico)).slice(0, 5);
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
