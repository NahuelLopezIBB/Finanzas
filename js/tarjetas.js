// Pago de resúmenes de tarjeta (usa db.js; los cálculos están en modelo.js).

import * as db from './db.js';
import { movimientosDePago } from './modelo.js';

/** Crea, en una sola transacción, los gastos que corresponden a pagar el resumen. Devuelve los movimientos creados. */
export function pagarResumen(tarjeta, resumen, opciones) {
  const datos = movimientosDePago(tarjeta, resumen, opciones);
  return db.guardarLote(datos.map((d) => ({ store: 'movimientos', accion: 'crear', datos: d })));
}

/** Deshace un pago: borra (lógicamente) los gastos creados, con lo que el resumen vuelve a estar impago. */
export function deshacerPago(creados) {
  return db.guardarLote(creados.map((m) => ({ store: 'movimientos', accion: 'borrar', id: m.id })));
}
