// Pestaña Inicio: botones de carga rápida, saldos por moneda y últimos movimientos.

import { h } from './dom.js';
import { fila } from './componentes.js';
import { filaMovimiento } from './filaMovimiento.js';
import { abrirFormularioMovimiento } from './formMovimiento.js';
import { abrirActualizarSaldo, abrirRegistrarInteres, textoRendimiento } from './formSaldo.js';
import { listaConPlazos } from './plazos.js';
import { lineaDineroLibre } from './dineroLibre.js';
import { ETIQUETA_MONEDA } from './etiquetas.js';
import { avisoDeRespaldo } from './respaldoUI.js';
import { tarjetaRecurrentes } from './recurrentesUI.js';
import { tarjetaTarjetasInicio } from './tarjetas.js';
import * as db from '../db.js';
import { formatearMonto, hoy, mesDe, nombreMes } from '../formato.js';
import {
  cuentasActivas, saldosPorCuenta, totalesPorMoneda, ordenarRecientesPrimero, rendimientoUltimasActualizaciones,
  estadoPresupuestos, movimientosParaAnalisis, dineroLibre,
} from '../modelo.js';

export async function renderInicio() {
  const [cuentas, categorias, movimientos, recurrentes, tarjetas, compras, ultimoRespaldo] = await Promise.all([
    db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos'), db.listar('recurrentes'), db.listar('tarjetas'), db.listar('comprasTarjeta'), db.leerConfig('ultimoRespaldo'),
  ]);
  const ctx = { cuentas, categorias, movimientos, recurrentes, tarjetas, compras };
  const activas = cuentasActivas(cuentas);
  const saldos = saldosPorCuenta(cuentas, movimientos);
  const totales = totalesPorMoneda(cuentas, saldos);
  const libre = dineroLibre(ctx, hoy());

  return h('div', {},
    avisoDeRespaldo({ ultimoRespaldo, hayDatos: cuentas.length > 0 || movimientos.length > 0 }),
    botonesRapidos(),
    tarjetaRecurrentes(ctx),
    activas.length === 0 ? sinCuentas() : ['ARS', 'USD'].map((m) => tarjetaMoneda(m, activas, saldos, totales, libre, movimientos)),
    tarjetaPresupuestos(ctx),
    tarjetaTarjetasInicio(ctx),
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

function tarjetaMoneda(moneda, activas, saldos, totales, libre, movimientos) {
  const deMoneda = activas.filter((c) => c.moneda === moneda).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (deMoneda.length === 0) return null;
  return h('section', { class: 'tarjeta' },
    h('h2', {}, `Total en ${ETIQUETA_MONEDA[moneda].toLowerCase()}`),
    h('p', { class: 'total' }, formatearMonto(totales[moneda], moneda)),
    lineaDineroLibre(moneda, libre[moneda]),
    listaConPlazos(deMoneda, saldos, (c, titulo) => bloqueCuenta(c, titulo, saldos[c.id], movimientos)));
}

/** Una cuenta con su saldo, el rendimiento implícito (si hay) y el botón "Actualizar saldo" a un toque. */
function bloqueCuenta(cuenta, titulo, saldo, movimientos) {
  const rendimiento = textoRendimiento(rendimientoUltimasActualizaciones(cuenta, movimientos));
  return h('div', { class: 'bloque-cuenta' },
    fila({
      emoji: cuenta.emoji, color: cuenta.color, titulo,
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

function tarjetaPresupuestos(ctx) {
  const mes = mesDe(hoy());
  const estados = estadoPresupuestos(ctx.categorias, movimientosParaAnalisis(ctx.movimientos, ctx.compras, ctx.tarjetas), ctx.cuentas, mes);
  if (estados.length === 0) {
    const hayGastos = ctx.categorias.some((c) => c.tipo === 'gasto' && !c.archivada);
    return hayGastos && !ctx.categorias.some((c) => c.presupuesto > 0)
      ? h('a', { class: 'btn secundario bloque', href: '#ajustes' }, '🎯 Fijar un presupuesto mensual')
      : null;
  }
  return h('section', { class: 'tarjeta' },
    h('h2', {}, `Presupuesto de ${nombreMes(mes)}`),
    estados.map((e) => h('div', { class: `presupuesto ${e.estado}` },
      h('div', { class: 'presupuesto-cabecera' },
        h('span', {}, `${e.categoria.emoji} ${e.categoria.nombre}`),
        h('span', { class: 'monto' }, `${formatearMonto(e.gastado, 'ARS')} de ${formatearMonto(e.presupuesto, 'ARS')}`)),
      h('div', { class: 'barra', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.min(e.porcentaje, 100) },
        h('div', { class: 'barra-relleno', estilo: { width: `${Math.min(e.porcentaje, 100)}%` } })),
      h('div', { class: 'ayuda' }, e.restante >= 0
        ? `Te quedan ${formatearMonto(e.restante, 'ARS')} (${e.porcentaje} % usado)`
        : `Te pasaste por ${formatearMonto(-e.restante, 'ARS')}`))));
}
