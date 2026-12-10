// Pantalla Patrimonio (#patrimonio): patrimonio neto, evolución en 12 meses y vista ajustada por inflación.
// Cuando no hay datos de inflación se pueden cargar a mano mes a mes (IPC del INDEC).

import { h, s } from './dom.js';
import { campo } from './componentes.js';
import { refrescarVista } from './navegacion.js';
import { mostrarAviso } from './hoja.js';
import * as db from '../db.js';
import {
  formatearMonto, formatearPorcentaje, formatearTipoCambio, formatearFecha, hoy, nombreMes, parsearMonto, montoAInput, sumarMeses,
} from '../formato.js';
import { patrimonioActual, patrimonioPorMes, ajustarPorInflacion, estadoDeTarjeta, cuentasActivas } from '../modelo.js';

const MESES = 12;

export async function renderPatrimonio() {
  const [cuentas, movimientos, tarjetas, compras, tipoCambio, tipoCambioFecha, ipcGuardado] = await Promise.all([
    db.listar('cuentas'), db.listar('movimientos'), db.listar('tarjetas'), db.listar('comprasTarjeta'),
    db.leerConfig('tipoCambioReferencia'), db.leerConfig('tipoCambioFecha'), db.leerConfig('ipc', {}),
  ]);
  const ipc = ipcGuardado ?? {};
  const hoyISO = hoy();
  const mesActual = hoyISO.slice(0, 7);

  const deuda = { ARS: 0, USD: 0 };
  for (const t of tarjetas.filter((x) => !x.archivada)) {
    const moneda = cuentas.find((c) => c.id === t.cuentaPagoId)?.moneda ?? 'ARS';
    deuda[moneda] += estadoDeTarjeta(t, compras, movimientos).deuda;
  }
  const p = patrimonioActual(cuentas, movimientos, tipoCambio, deuda);
  const hayUSD = cuentasActivas(cuentas).some((c) => c.moneda === 'USD') || deuda.USD > 0;

  const completa = patrimonioPorMes(cuentas, movimientos, { tipoCambio, hoyISO, meses: MESES });
  // Se empieza en el primer mes con patrimonio: antes no hay nada que comparar.
  const inicio = completa ? completa.findIndex((x) => x.ars !== 0) : -1;
  const serie = completa && (inicio === -1 ? completa.slice(-1) : completa.slice(inicio));
  const ajuste = serie && ajustarPorInflacion(serie, ipc, mesActual);

  return h('div', {},
    h('a', { class: 'btn chico secundario', href: '#ahorro' }, '← Ahorro'),
    h('div', { estilo: { 'margin-top': '12px' } }),
    tarjetaTotal(p, hayUSD, tipoCambio, tipoCambioFecha),
    serie ? tarjetaEvolucion(ajuste) : h('section', { class: 'tarjeta' }, h('p', { class: 'vacio' }, 'Para ver la evolución con dólares, cargá el tipo de cambio de referencia en Ajustes.')),
    tarjetaInflacion(serie, ipc, mesActual));
}

function tarjetaTotal(p, hayUSD, tipoCambio, tipoCambioFecha) {
  const linea = (texto, valor, clase = '') => h('div', { class: 'linea-patrimonio' }, h('span', {}, texto), h('span', { class: `monto ${clase}` }, valor));
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Patrimonio neto'),
    p.totalARS !== null
      ? h('div', { class: 'total' }, formatearMonto(p.totalARS, 'ARS'))
      : h('p', { class: 'vacio' }, 'Cargá el tipo de cambio de referencia en Ajustes para ver el total.'),
    hayUSD && p.totalUSD !== null && h('div', { class: 'ayuda' }, `Equivale a ${formatearMonto(p.totalUSD, 'USD')}`),
    h('div', { class: 'lista-patrimonio' },
      linea('Pesos', formatearMonto(p.bruto.ARS, 'ARS')),
      hayUSD && linea('Dólares', formatearMonto(p.bruto.USD, 'USD')),
      p.deuda.ARS > 0 && linea('Deuda de tarjetas (pesos)', `-${formatearMonto(p.deuda.ARS, 'ARS')}`, 'neg'),
      p.deuda.USD > 0 && linea('Deuda de tarjetas (dólares)', `-${formatearMonto(p.deuda.USD, 'USD')}`, 'neg')),
    hayUSD && tipoCambio && h('p', { class: 'ayuda' }, `Dólares valuados a ${formatearTipoCambio(tipoCambio)} (referencia del ${formatearFecha(tipoCambioFecha)}). La deuda incluye las cuotas futuras.`));
}

function tarjetaEvolucion({ puntos, faltantes, variacionReal }) {
  const hayDatos = puntos.some((x) => x.ars !== 0);
  return h('section', { class: 'tarjeta' },
    h('h2', {}, `Evolución (${MESES} meses)`),
    !hayDatos ? h('p', { class: 'vacio' }, 'Todavía no hay datos suficientes.') : [
      graficoDosLineas(puntos),
      h('div', { class: 'leyenda' }, h('span', { class: 'punto ingreso' }), 'En pesos de cada mes', h('span', { class: 'punto gasto' }), 'En pesos de hoy (ajustado por inflación)'),
      variacionReal !== null && h('p', {},
        `En términos reales, tu patrimonio ${variacionReal >= 0 ? 'creció' : 'cayó'} `,
        h('strong', { class: variacionReal >= 0 ? 'monto pos' : 'monto neg' }, `${Math.abs(variacionReal)} %`),
        ` desde ${nombreMes(puntos[0].mes)}.`),
      faltantes.length > 0 && h('p', { class: 'ayuda' }, `Faltan datos de inflación de ${faltantes.length} ${faltantes.length === 1 ? 'mes' : 'meses'}: se tomaron como 0 %. Cargalos abajo para que el ajuste sea correcto.`)]);
}

/** Dos líneas (nominal y real) sobre una misma escala. */
function graficoDosLineas(puntos) {
  const ANCHO = 360; const ALTO = 190; const M = { izq: 10, der: 10, arriba: 18, abajo: 28 };
  const valores = puntos.flatMap((x) => [x.ars, x.real]);
  const max = Math.max(...valores); const min = Math.min(...valores);
  const relleno = (max - min) * 0.12 || Math.abs(max) * 0.1 || 100;
  const yMin = min >= 0 && min - relleno < 0 ? 0 : min - relleno; const yMax = max + relleno;
  const x = (i) => M.izq + (puntos.length === 1 ? 0 : (i / (puntos.length - 1)) * (ANCHO - M.izq - M.der));
  const y = (v) => M.arriba + (1 - (v - yMin) / (yMax - yMin)) * (ALTO - M.arriba - M.abajo);
  const camino = (clave) => puntos.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(pt[clave]).toFixed(1)}`).join(' ');
  const ultimo = puntos[puntos.length - 1];
  return s('svg', { class: 'grafico', viewBox: `0 0 ${ANCHO} ${ALTO}`, role: 'img',
    'aria-label': `Patrimonio de ${nombreMes(puntos[0].mes)} a ${nombreMes(ultimo.mes)}: de ${formatearMonto(puntos[0].ars, 'ARS')} a ${formatearMonto(ultimo.ars, 'ARS')}` },
  s('line', { class: 'g-eje', x1: M.izq, x2: ANCHO - M.der, y1: ALTO - M.abajo, y2: ALTO - M.abajo }),
  s('path', { class: 'g-linea', d: camino('ars'), style: 'stroke: var(--ingreso)' }),
  s('path', { class: 'g-linea', d: camino('real'), style: 'stroke: var(--gasto); stroke-dasharray: 5 3' }),
  puntos.map((pt, i) => s('circle', { class: 'g-punto', cx: x(i).toFixed(1), cy: y(pt.ars).toFixed(1), r: 2.5, style: 'fill: var(--ingreso)' })),
  s('text', { class: 'g-texto', x: M.izq, y: 11 }, formatearMonto(max, 'ARS')),
  s('text', { class: 'g-texto', x: M.izq, y: ALTO - 4 }, nombreMes(puntos[0].mes)),
  s('text', { class: 'g-texto', x: ANCHO - M.der, y: ALTO - 4, 'text-anchor': 'end' }, nombreMes(ultimo.mes)));
}

/** Tarjeta para cargar la inflación mensual a mano. `serie` (opcional) fija desde qué mes se muestra; sin ella, los últimos 12 meses. */
export function tarjetaInflacion(serie, ipc, mesActual) {
  const primero = serie?.[0]?.mes ?? sumarMeses(mesActual, -(MESES - 1));
  const meses = [];
  for (let m = sumarMeses(primero, 1); m <= mesActual; m = sumarMeses(m, 1)) meses.push(m);
  const guardar = async (mes, texto) => {
    const nuevo = { ...ipc };
    if (texto.trim() === '') delete nuevo[mes];
    else {
      const v = parsearMonto(texto, { permitirNegativo: true });
      if (v === null) { mostrarAviso('Ese porcentaje no es válido'); return refrescarVista(); }
      nuevo[mes] = v;
    }
    await db.guardarConfig('ipc', nuevo);
    refrescarVista();
  };
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Inflación mensual (IPC)'),
    h('p', { class: 'ayuda' }, 'Cargá a mano el dato mensual que publica el INDEC (por ejemplo 3,5). Solo se usa para ajustar el patrimonio; podés dejar meses vacíos.'),
    h('div', { class: 'grilla-ipc' }, meses.map((mes) => {
      const input = h('input', {
        type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '—', 'aria-label': `Inflación de ${nombreMes(mes)} (%)`,
        value: ipc[mes] != null ? montoAInput(ipc[mes]) : '', onchange: () => guardar(mes, input.value),
      });
      return h('label', { class: 'campo-ipc' }, h('span', {}, nombreMes(mes)), input, h('span', { class: 'ayuda' }, '%'));
    })),
    h('p', { class: 'ayuda' }, `Mes en curso incluido (${nombreMes(mesActual)}). Inflación acumulada cargada: ${acumulada(meses, ipc)}.`));
}

function acumulada(meses, ipc) {
  const cargados = meses.filter((m) => ipc[m] != null);
  if (cargados.length === 0) return 'ninguna';
  const factor = cargados.reduce((f, m) => f * (1 + ipc[m] / 10000), 1);
  return `${formatearPorcentaje(factor - 1, 1)} en ${cargados.length} ${cargados.length === 1 ? 'mes' : 'meses'}`;
}
