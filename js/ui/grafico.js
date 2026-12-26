// Gráficos (SVG hechos a mano, sin librerías) para la evolución del ahorro: la línea del total y,
// si hay cuentas separadas en corto y largo plazo, las áreas apiladas.
// El saldo es una función escalonada: se mantiene hasta el próximo movimiento.

import { h, s } from './dom.js';
import { formatearFecha, formatearMonto, diasEntre } from '../formato.js';

const ANCHO = 360;
const ALTO = 190;
const M = { izq: 10, der: 10, arriba: 18, abajo: 28 };

/** puntos: [{ fecha: 'AAAA-MM-DD', total: centavos }] ordenados por fecha. */
export function graficoEvolucion(puntos, moneda) {
  const primero = puntos[0];
  const ultimo = puntos[puntos.length - 1];
  const totales = puntos.map((p) => p.total);
  const alto = Math.max(...totales);
  const bajo = Math.min(...totales);

  // Eje Y con un poco de aire; si todo es positivo, no baja de cero.
  const relleno = (alto - bajo) * 0.15 || Math.abs(alto) * 0.1 || 100;
  let yMin = bajo - relleno;
  if (bajo >= 0 && yMin < 0) yMin = 0;
  const yMax = alto + relleno;

  const dias = Math.max(1, diasEntre(primero.fecha, ultimo.fecha));
  const x = (fecha) => M.izq + ((diasEntre(primero.fecha, fecha) / dias) * (ANCHO - M.izq - M.der));
  const y = (valor) => M.arriba + (1 - (valor - yMin) / (yMax - yMin)) * (ALTO - M.arriba - M.abajo);
  const base = ALTO - M.abajo;

  // Línea escalonada: horizontal hasta la fecha del próximo punto y recién ahí sube o baja.
  let linea = `M ${x(primero.fecha).toFixed(1)} ${y(primero.total).toFixed(1)}`;
  for (let i = 1; i < puntos.length; i++) {
    linea += ` H ${x(puntos[i].fecha).toFixed(1)} V ${y(puntos[i].total).toFixed(1)}`;
  }
  const area = `${linea} V ${base} H ${x(primero.fecha).toFixed(1)} Z`;

  return s('svg', {
    class: 'grafico', viewBox: `0 0 ${ANCHO} ${ALTO}`, role: 'img',
    'aria-label': `Evolución del ahorro entre ${formatearFecha(primero.fecha)} y ${formatearFecha(ultimo.fecha)}: de ${formatearMonto(primero.total, moneda)} a ${formatearMonto(ultimo.total, moneda)}`,
  },
  s('line', { class: 'g-eje', x1: M.izq, x2: ANCHO - M.der, y1: base, y2: base }),
  s('path', { class: 'g-area', d: area }),
  s('path', { class: 'g-linea', d: linea }),
  puntos.length <= 40 && puntos.map((p) => s('circle', { class: 'g-punto', cx: x(p.fecha).toFixed(1), cy: y(p.total).toFixed(1), r: 2.5 })),
  s('text', { class: 'g-texto', x: M.izq, y: 11 }, formatearMonto(alto, moneda)),
  s('text', { class: 'g-texto', x: M.izq, y: ALTO - 4 }, formatearFecha(primero.fecha)),
  s('text', { class: 'g-texto', x: ANCHO - M.der, y: ALTO - 4, 'text-anchor': 'end' }, formatearFecha(ultimo.fecha)),
  s('text', { class: 'g-texto g-fuerte', x: ANCHO - M.der, y: 11, 'text-anchor': 'end' }, `Hoy: ${formatearMonto(ultimo.total, moneda)}`));
}

const ETIQUETA_CAPA = { largo: 'Largo plazo', corto: 'Corto plazo', resto: 'Sin separar' };

/**
 * Áreas apiladas, de abajo hacia arriba en el orden de `capas`; el borde de arriba es el total.
 * Recibe lo que devuelve serieAhorroPorPlazo. El eje arranca en cero para que las alturas sean comparables.
 */
export function graficoApilado({ capas, puntos }, moneda) {
  const primero = puntos[0];
  const ultimo = puntos[puntos.length - 1];
  const maximo = Math.max(...puntos.map((p) => p.total));
  const dias = Math.max(1, diasEntre(primero.fecha, ultimo.fecha));
  const x = (fecha) => (M.izq + (diasEntre(primero.fecha, fecha) / dias) * (ANCHO - M.izq - M.der)).toFixed(1);
  const base = ALTO - M.abajo;
  const y = (valor) => (base - (valor / (maximo || 1)) * (base - M.arriba)).toFixed(1);

  // Altura acumulada hasta la capa i (inclusive) en un punto; con i = -1 es la base.
  const hasta = (p, i) => p.valores.slice(0, i + 1).reduce((a, b) => a + b, 0);
  const escalones = (i) => puntos.slice(1).map((p) => ` H ${x(p.fecha)} V ${y(hasta(p, i))}`).join('');
  const contorno = (i) => `M ${x(primero.fecha)} ${y(hasta(primero, i))}${escalones(i)}`;
  function area(i) {
    let d = `${contorno(i)} V ${y(hasta(ultimo, i - 1))}`; // ida por arriba y vuelta por el borde de abajo
    for (let k = puntos.length - 1; k > 0; k--) d += ` H ${x(puntos[k].fecha)} V ${y(hasta(puntos[k - 1], i - 1))}`;
    return `${d} H ${x(primero.fecha)} Z`;
  }

  const hoyPorCapa = capas.map((c, i) => `${ETIQUETA_CAPA[c]}: ${formatearMonto(ultimo.valores[i], moneda)}`);
  return h('div', {},
    s('svg', {
      class: 'grafico', viewBox: `0 0 ${ANCHO} ${ALTO}`, role: 'img',
      'aria-label': `Evolución del ahorro por plazo entre ${formatearFecha(primero.fecha)} y ${formatearFecha(ultimo.fecha)}. Hoy: ${formatearMonto(ultimo.total, moneda)}. ${hoyPorCapa.join('. ')}`,
    },
    capas.map((c, i) => s('path', { class: `g-capa capa-${c}`, d: area(i) })),
    capas.slice(0, -1).map((_, i) => s('path', { class: 'g-separador', d: contorno(i) })),
    s('line', { class: 'g-eje', x1: M.izq, x2: ANCHO - M.der, y1: base, y2: base }),
    s('text', { class: 'g-texto', x: M.izq, y: 11 }, formatearMonto(maximo, moneda)),
    s('text', { class: 'g-texto', x: M.izq, y: ALTO - 4 }, formatearFecha(primero.fecha)),
    s('text', { class: 'g-texto', x: ANCHO - M.der, y: ALTO - 4, 'text-anchor': 'end' }, formatearFecha(ultimo.fecha)),
    s('text', { class: 'g-texto g-fuerte', x: ANCHO - M.der, y: 11, 'text-anchor': 'end' }, `Hoy: ${formatearMonto(ultimo.total, moneda)}`)),
    // La leyenda va en el mismo orden en que se ven las capas: la de arriba, primero.
    h('ul', { class: 'leyenda-capas' }, capas.map((c, i) => h('li', {},
      h('span', { class: `muestra capa-${c}`, 'aria-hidden': 'true' }),
      h('span', {}, ETIQUETA_CAPA[c]),
      h('span', { class: 'monto' }, formatearMonto(ultimo.valores[i], moneda)))).reverse()));
}
