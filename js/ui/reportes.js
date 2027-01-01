// Pantalla Reportes (#reportes): gasto por categoría de un mes, comparado con el anterior, y evolución de los últimos meses.

import { h } from './dom.js';
import { segmentado, fila } from './componentes.js';
import { abrirHoja } from './hoja.js';
import { abrirFormularioMovimiento } from './formMovimiento.js';
import { editarCompraTarjeta } from './tarjetas.js';
import * as db from '../db.js';
import { etiquetaDia, formatearFecha, formatearMonto, hoy, mesDe, nombreMes, sumarMeses } from '../formato.js';
import { reporteMensual, serieMensual, movimientosParaAnalisis, gastosDeCategoria, agruparPorDia } from '../modelo.js';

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

/** Con qué se pagó un gasto: "💳 Visa · cuota 2 de 6 (compra del 10/12/2026)" o "🏦 Galicia". */
function medioDePago(mov, { cuentas, tarjetas }) {
  if (mov.compraId) {
    const tarjeta = tarjetas.find((t) => t.id === mov.tarjetaId);
    const { numero, de } = mov.cuota;
    const cuota = de > 1 ? ` · cuota ${numero} de ${de}${numero > 1 ? ` (compra del ${formatearFecha(mov.fechaCompra)})` : ''}` : '';
    return `💳 ${tarjeta?.nombre ?? 'Tarjeta'}${cuota}`;
  }
  const cuenta = cuentas.find((c) => c.id === mov.cuentaOrigenId);
  return cuenta ? `${cuenta.emoji ?? ''} ${cuenta.nombre}`.trim() : '—';
}

/** Hoja con los gastos del mes de una categoría (`c` es un elemento de porCategoria), agrupados por día. */
function abrirDetalleCategoria(c, gastos, ctx, { mes, moneda }) {
  const nombre = c.categoria?.nombre ?? 'Sin categoría';
  const emoji = c.categoria?.emoji ?? '❔';
  const hoyISO = hoy();
  // Al tocar un gasto, su formulario reemplaza el contenido de esta hoja (no hay que cerrarla antes).
  abrirHoja(`${emoji} ${nombre}`, () => h('div', {},
    h('p', { class: 'ayuda' }, `${nombreMes(mes)} · ${gastos.length} ${gastos.length === 1 ? 'gasto' : 'gastos'}`),
    h('p', { class: 'total' }, formatearMonto(c.monto, moneda)),
    agruparPorDia(gastos).map((grupo) => h('section', { class: 'tarjeta' },
      h('h2', {}, etiquetaDia(grupo.fecha, hoyISO)),
      h('div', { class: 'lista' }, grupo.movimientos.map((m) => fila({
        emoji, color: c.categoria?.color,
        titulo: m.nota || nombre,
        detalle: medioDePago(m, ctx),
        derecha: h('span', { class: 'monto neg' }, `-${formatearMonto(m.monto, moneda)}`),
        alTocar: () => (m.compraId ? editarCompraTarjeta(m.compraId) : abrirFormularioMovimiento(m.tipo, { movimiento: m })),
      })))))));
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
          : r.porCategoria.map((c) => h('button', {
            class: 'presupuesto categoria-reporte', type: 'button',
            onclick: () => abrirDetalleCategoria(c, gastosDeCategoria(movimientos, cuentas, c.categoriaId, mes, moneda), { cuentas, tarjetas }, { mes, moneda }),
          },
            h('span', { class: 'presupuesto-cabecera' },
              h('span', {}, `${c.categoria?.emoji ?? '❔'} ${c.categoria?.nombre ?? 'Sin categoría'}`),
              h('span', { class: 'monto' }, `${formatearMonto(c.monto, moneda)} · ${c.porcentaje} % ›`)),
            h('span', { class: 'barra' }, h('span', { class: 'barra-relleno', estilo: { width: `${c.porcentaje}%`, background: c.categoria?.color ?? 'var(--primario)' } })),
            h('span', { class: 'ayuda' }, textoVariacion(c.variacion) ?? (c.anterior === 0 ? 'Sin gastos el mes anterior' : ''))))),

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
