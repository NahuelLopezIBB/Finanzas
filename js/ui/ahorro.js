// Pestaña Ahorro: cuentas de ahorro, total convertido con el tipo de cambio de referencia,
// evolución (gráfico) e intereses ganados por mes.

import { h, reemplazar } from './dom.js';
import { fila, segmentado } from './componentes.js';
import { graficoEvolucion, graficoApilado } from './grafico.js';
import { textoRendimiento, abrirActualizarSaldo } from './formSaldo.js';
import { listaConPlazos, abrirSepararPlazos } from './plazos.js';
import * as db from '../db.js';
import { formatearMonto, formatearTipoCambio, formatearFecha, nombreMes, hoy } from '../formato.js';
import {
  cuentasDeAhorro, saldosPorCuenta, totalAhorroConvertido, interesesPorCuenta, serieAhorro, serieAhorroPorPlazo,
  rendimientoUltimasActualizaciones,
} from '../modelo.js';

let monedaGrafico = null; // se recuerda mientras la app está abierta

export async function renderAhorro() {
  const [cuentas, movimientos, tipoCambio, tipoCambioFecha] = await Promise.all([
    db.listar('cuentas'), db.listar('movimientos'),
    db.leerConfig('tipoCambioReferencia'), db.leerConfig('tipoCambioFecha'),
  ]);
  const ahorro = cuentasDeAhorro(cuentas).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (ahorro.length === 0) {
    return h('section', { class: 'tarjeta' },
      h('h2', {}, 'Ahorro'),
      h('p', {}, 'Todavía no hay cuentas de ahorro. Editá una cuenta en Ajustes y tildá "Mostrar en la pestaña Ahorro".'),
      h('a', { class: 'btn bloque', href: '#ajustes' }, 'Ir a Ajustes'),
      h('a', { class: 'btn secundario bloque', href: '#patrimonio' }, '🏦 Patrimonio total e inflación'));
  }

  const saldos = saldosPorCuenta(ahorro, movimientos);
  const totales = { ARS: 0, USD: 0 };
  for (const c of ahorro) totales[c.moneda] += saldos[c.id];

  return h('div', {},
    h('a', { class: 'btn secundario bloque', href: '#patrimonio', estilo: { 'margin-bottom': '12px' } }, '🏦 Patrimonio total e inflación'),
    tarjetaTotales(totales, tipoCambio, tipoCambioFecha),
    tarjetaCuentas(ahorro, saldos, movimientos),
    tarjetaEvolucion(ahorro, movimientos, totales, tipoCambio),
    tarjetaIntereses(ahorro, movimientos));
}

function tarjetaTotales(totales, tipoCambio, tipoCambioFecha) {
  const convertido = totalAhorroConvertido(totales, tipoCambio);
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Total ahorrado'),
    totales.ARS !== 0 && h('p', { class: 'total' }, formatearMonto(totales.ARS, 'ARS')),
    totales.USD !== 0 && h('p', { class: 'total' }, formatearMonto(totales.USD, 'USD')),
    totales.ARS === 0 && totales.USD === 0 && h('p', { class: 'total' }, formatearMonto(0, 'ARS')),
    convertido
      ? h('div', {},
        h('p', { class: 'equivalente' }, `En total, equivale a ${formatearMonto(convertido.usd, 'USD')} o ${formatearMonto(convertido.ars, 'ARS')}`),
        h('p', { class: 'ayuda' }, `Tipo de cambio de referencia: ${formatearTipoCambio(tipoCambio)} · actualizado el ${formatearFecha(tipoCambioFecha)}. `,
          h('a', { href: '#ajustes' }, 'Cambiarlo')))
      : h('p', { class: 'ayuda' }, 'Cargá un tipo de cambio de referencia en ',
        h('a', { href: '#ajustes' }, 'Ajustes'), ' para ver el total en una sola moneda.'));
}

function tarjetaCuentas(ahorro, saldos, movimientos) {
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Cuentas de ahorro'),
    listaConPlazos(ahorro, saldos, (c, titulo) => h('div', { class: 'bloque-cuenta' },
      fila({
        emoji: c.emoji, color: c.color, titulo,
        detalle: textoRendimiento(rendimientoUltimasActualizaciones(c, movimientos)),
        derecha: h('span', { class: 'monto' }, formatearMonto(saldos[c.id], c.moneda)),
      }),
      h('div', { class: 'botones-cuenta' },
        h('button', { class: 'btn chico secundario', type: 'button', onclick: () => abrirActualizarSaldo(c.id) }, 'Actualizar saldo'),
        !c.plazo && h('button', { class: 'btn chico secundario', type: 'button', onclick: () => abrirSepararPlazos(c.id) }, 'Separar corto y largo plazo')))));
}

function tarjetaEvolucion(ahorro, movimientos, totales, tipoCambio) {
  const contenedor = h('div', {});
  const monedasUsadas = ['ARS', 'USD'].filter((m) => ahorro.some((c) => c.moneda === m));
  monedaGrafico ??= monedasUsadas.length === 1 ? monedasUsadas[0] : 'USD';
  const mezcla = monedasUsadas.length > 1;

  function dibujar() {
    const opciones = { moneda: monedaGrafico, tipoCambio, hasta: hoy() };
    const serie = serieAhorro(ahorro, movimientos, opciones);
    const porPlazo = serieAhorroPorPlazo(ahorro, movimientos, opciones);
    if (serie === null) {
      contenedor.replaceChildren(h('p', { class: 'ayuda' }, 'Para ver la evolución de cuentas en pesos y en dólares juntas, cargá el tipo de cambio de referencia en Ajustes.'));
    } else {
      reemplazar(contenedor,
        porPlazo ? graficoApilado(porPlazo, monedaGrafico) : graficoEvolucion(serie, monedaGrafico),
        mezcla && h('p', { class: 'ayuda' }, `Todo expresado en ${monedaGrafico === 'USD' ? 'dólares' : 'pesos'} con el tipo de cambio de referencia actual.`));
    }
  }
  const selector = mezcla ? segmentado({
    opciones: [{ valor: 'USD', etiqueta: 'En dólares' }, { valor: 'ARS', etiqueta: 'En pesos' }],
    valor: monedaGrafico,
    alCambiar: (m) => { monedaGrafico = m; dibujar(); },
  }).el : null;
  dibujar();
  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Evolución'), selector, contenedor);
}

function tarjetaIntereses(ahorro, movimientos) {
  const porCuenta = interesesPorCuenta(movimientos, ahorro).filter((x) => x.porMes.length > 0);
  if (porCuenta.length === 0) {
    return h('section', { class: 'tarjeta' },
      h('h2', {}, 'Intereses y rendimientos'),
      h('p', { class: 'vacio' }, 'Todavía no registraste intereses. Usá "Actualizar saldo" o "Registrar interés" en Inicio.'));
  }
  const totalMoneda = { ARS: 0, USD: 0 };
  for (const x of porCuenta) totalMoneda[x.cuenta.moneda] += x.total;
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Intereses y rendimientos'),
    ['ARS', 'USD'].filter((m) => porCuenta.some((x) => x.cuenta.moneda === m)).map((m) =>
      h('p', { class: 'equivalente' }, `Total ganado en ${m === 'ARS' ? 'pesos' : 'dólares'}: `, h('strong', {}, formatearMonto(totalMoneda[m], m)))),
    porCuenta.map(({ cuenta, porMes, total }) => h('div', { class: 'intereses-cuenta' },
      h('h3', { class: 'subtitulo' }, `${cuenta.emoji} ${cuenta.nombre} · total ${formatearMonto(total, cuenta.moneda)}`),
      h('ul', { class: 'meses' }, porMes.slice(0, 12).map((m) => h('li', {},
        h('span', {}, nombreMes(m.mes)),
        h('span', { class: `monto ${m.monto < 0 ? 'neg' : 'pos'}` }, formatearMonto(m.monto, cuenta.moneda)))),
      porMes.length > 12 && h('li', { class: 'ayuda' }, `y ${porMes.length - 12} meses anteriores`)))));
}
