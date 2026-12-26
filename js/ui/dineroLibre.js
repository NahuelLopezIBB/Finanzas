// "Libre este mes": la línea chica debajo del total de cada moneda y la hoja con el detalle de la cuenta.

import { h, reemplazar } from './dom.js';
import { abrirHoja } from './hoja.js';
import { interruptor } from './componentes.js';
import { refrescarVista } from './navegacion.js';
import * as db from '../db.js';
import { formatearFecha, formatearMonto, hoy, mesDe, nombreMes } from '../formato.js';
import { cuentasActivas, cuentaComoLibre, dineroLibre, saldosPorCuenta } from '../modelo.js';

export function lineaDineroLibre(moneda, { libre }) {
  return h('button', { class: 'dinero-libre', type: 'button', onclick: () => abrirDetalle(moneda) },
    'Libre este mes: ',
    h('strong', { class: `monto ${libre < 0 ? 'neg' : ''}` }, formatearMonto(libre, moneda)),
    h('span', { 'aria-hidden': 'true' }, ' ›'));
}

async function cargarContexto() {
  const [cuentas, movimientos, recurrentes, tarjetas, compras] = await Promise.all([
    db.listar('cuentas'), db.listar('movimientos'), db.listar('recurrentes'), db.listar('tarjetas'), db.listar('comprasTarjeta'),
  ]);
  return { cuentas, movimientos, recurrentes, tarjetas, compras };
}

const linea = (texto, monto, moneda, clase = '') => h('div', { class: `linea-patrimonio ${clase}` },
  h('span', {}, texto), h('span', { class: `monto ${monto < 0 ? 'neg' : ''}` }, formatearMonto(monto, moneda)));

async function abrirDetalle(moneda) {
  let ctx = await cargarContexto();
  abrirHoja(`Dinero libre de ${nombreMes(mesDe(hoy()))}`, () => {
    const cuerpo = h('div', {});

    async function elegir(cuenta, contar) {
      await db.actualizar('cuentas', cuenta.id, { contarComoLibre: contar });
      ctx = await cargarContexto();
      dibujar();
      refrescarVista();
    }

    function dibujar() {
      const saldos = saldosPorCuenta(ctx.cuentas, ctx.movimientos);
      const activas = cuentasActivas(ctx.cuentas).filter((c) => c.moneda === moneda).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      const comunes = activas.filter((c) => !c.esAhorro);
      const ahorro = activas.filter((c) => c.esAhorro);
      const { compromisos, libre } = dineroLibre(ctx, hoy())[moneda];
      reemplazar(cuerpo,
        h('h3', { class: 'subtitulo' }, 'Tenés'),
        comunes.map((c) => linea(`${c.emoji} ${c.nombre}`, saldos[c.id], moneda)),
        ahorro.length > 0 && h('p', { class: 'ayuda' }, 'Ahorro: tildá lo que quieras contar como libre.'),
        ahorro.map((c) => h('div', { class: 'linea-patrimonio con-casilla' },
          interruptor({ texto: `${c.emoji} ${c.nombre}`, valor: cuentaComoLibre(c), alCambiar: (v) => elegir(c, v) }).el,
          h('span', { class: `monto ${cuentaComoLibre(c) ? '' : 'no-cuenta'}` }, formatearMonto(saldos[c.id], moneda)))),
        h('h3', { class: 'subtitulo' }, 'Te falta pagar este mes'),
        compromisos.length === 0
          ? h('p', { class: 'ayuda' }, 'Nada pendiente.')
          : compromisos.map((x) => linea(`${x.tipo === 'tarjeta' ? '💳' : '🔁'} ${x.nombre} · ${formatearFecha(x.fecha)}`, -x.monto, moneda)),
        linea('Libre', libre, moneda, 'total-libre'),
        h('p', { class: 'ayuda' }, 'Se restan los gastos recurrentes del mes sin cargar y los resúmenes de tarjeta que vencen este mes o están vencidos. Lo que ya pagaste no se resta de nuevo.'));
    }
    dibujar();
    return cuerpo;
  });
}
