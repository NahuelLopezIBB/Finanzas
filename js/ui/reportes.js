// Pantalla Reportes (#reportes): gasto por categoría de un mes, comparado con el anterior, y evolución de los últimos meses.

import { h } from './dom.js';
import { segmentado } from './componentes.js';
import * as db from '../db.js';
import { formatearMonto, hoy, mesDe, nombreMes, sumarMeses } from '../formato.js';
import { reporteMensual, serieMensual, movimientosParaAnalisis } from '../modelo.js';

// Se recuerdan mientras la app está abierta.
const estado = { mes: null, moneda: 'ARS' };

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const etiquetaMesCorto = (mes) => MESES_CORTOS[Number(mes.slice(5)) - 1];

function textoVariacion(v, { subeEsMalo = true } = {}) {
  if (v === null) return null;
  if (v === 0) return h('span', { class: 'variacion' }, 'igual que el mes anterior');
  const sube = v > 0;
  const malo = sube === subeEsMalo;
  return h('span', { class: `variacion ${malo ? 'mala' : 'buena'}` }, `${sube ? '▲' : '▼'} ${Math.abs(v)} % vs. mes anterior`);
}

export async function renderReportes() {
  const [cuentas, categorias, movimientosReales, tarjetas, compras] = await Promise.all([
    db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos'), db.listar('tarjetas'), db.listar('comprasTarjeta'),
  ]);
  // El gasto de tarjeta cuenta cuando se compra (cada cuota en su mes), no cuando se paga el resumen.
  const movimientos = movimientosParaAnalisis(movimientosReales, compras, tarjetas);
  const mesActual = mesDe(hoy());
  estado.mes ??= mesActual;
  const cuerpo = h('div', { estilo: { 'margin-top': '12px' } });

  function dibujar() {
    const { mes, moneda } = estado;
    const r = reporteMensual(movimientos, cuentas, categorias, mes, moneda);
    const serie = serieMensual(movimientos, cuentas, mes, moneda, 6);
    const maximo = Math.max(1, ...serie.map((s) => Math.max(s.gastos, s.ingresos)));

    cuerpo.replaceChildren(
      h('section', { class: 'tarjeta' },
        h('div', { class: 'resumen-reporte' },
          h('div', {}, h('span', { class: 'ayuda' }, 'Gastos'), h('div', { class: 'monto neg grande' }, formatearMonto(r.gastos, moneda)), textoVariacion(r.variacionGastos)),
          h('div', {}, h('span', { class: 'ayuda' }, 'Ingresos'), h('div', { class: 'monto pos grande' }, formatearMonto(r.ingresos, moneda))),
          h('div', {}, h('span', { class: 'ayuda' }, 'Balance'), h('div', { class: `monto grande ${r.balance < 0 ? 'neg' : 'pos'}` }, formatearMonto(r.balance, moneda))))),

      h('section', { class: 'tarjeta' },
        h('h2', {}, 'Gasto por categoría'),
        r.porCategoria.length === 0
          ? h('p', { class: 'vacio' }, 'No hay gastos en este mes.')
          : r.porCategoria.map((c) => h('div', { class: 'presupuesto' },
            h('div', { class: 'presupuesto-cabecera' },
              h('span', {}, `${c.categoria?.emoji ?? '❔'} ${c.categoria?.nombre ?? 'Sin categoría'}`),
              h('span', { class: 'monto' }, `${formatearMonto(c.monto, moneda)} · ${c.porcentaje} %`)),
            h('div', { class: 'barra' }, h('div', { class: 'barra-relleno', estilo: { width: `${c.porcentaje}%`, background: c.categoria?.color ?? 'var(--primario)' } })),
            h('div', { class: 'ayuda' }, textoVariacion(c.variacion) ?? (c.anterior === 0 ? 'Sin gastos el mes anterior' : ''))))),

      h('section', { class: 'tarjeta' },
        h('h2', {}, 'Últimos 6 meses'),
        h('div', { class: 'columnas' }, serie.map((s) => h('div', { class: `columna-mes${s.mes === mes ? ' actual' : ''}` },
          h('div', { class: 'par-barras' },
            h('div', { class: 'col gasto', title: `Gastos ${formatearMonto(s.gastos, moneda)}`, estilo: { height: `${(s.gastos * 100) / maximo}%` } }),
            h('div', { class: 'col ingreso', title: `Ingresos ${formatearMonto(s.ingresos, moneda)}`, estilo: { height: `${(s.ingresos * 100) / maximo}%` } })),
          h('span', { class: 'ayuda' }, etiquetaMesCorto(s.mes))))),
        h('div', { class: 'leyenda' }, h('span', { class: 'punto gasto' }), 'Gastos', h('span', { class: 'punto ingreso' }), 'Ingresos'),
        h('table', { class: 'tabla-serie' }, h('tbody', {}, serie.slice().reverse().map((s) => h('tr', {},
          h('td', {}, nombreMes(s.mes)), h('td', { class: 'monto neg' }, formatearMonto(s.gastos, moneda)), h('td', { class: 'monto pos' }, formatearMonto(s.ingresos, moneda))))))));
  }

  const etiquetaMes = h('strong', {});
  const anterior = h('button', { class: 'btn chico secundario', type: 'button', 'aria-label': 'Mes anterior', onclick: () => cambiarMes(-1) }, '‹');
  const siguiente = h('button', { class: 'btn chico secundario', type: 'button', 'aria-label': 'Mes siguiente', onclick: () => cambiarMes(1) }, '›');
  function cambiarMes(n) {
    estado.mes = sumarMeses(estado.mes, n);
    actualizarNavegacion();
    dibujar();
  }
  function actualizarNavegacion() {
    etiquetaMes.textContent = nombreMes(estado.mes);
    siguiente.disabled = estado.mes >= mesActual;
  }
  const moneda = segmentado({
    opciones: [{ valor: 'ARS', etiqueta: 'Pesos ($)' }, { valor: 'USD', etiqueta: 'Dólares (US$)' }],
    valor: estado.moneda,
    alCambiar: (m) => { estado.moneda = m; dibujar(); },
  });

  actualizarNavegacion();
  dibujar();
  return h('div', {},
    h('a', { class: 'btn chico secundario', href: '#movimientos' }, '← Movimientos'),
    h('div', { class: 'selector-mes' }, anterior, etiquetaMes, siguiente),
    moneda.el,
    cuerpo);
}
