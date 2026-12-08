// Carga y omisión de recurrentes (usa db.js; la lógica de fechas está en modelo.js).

import * as db from './db.js';
import { movimientoDeRecurrente } from './modelo.js';

/** Crea el movimiento del recurrente para `fecha` y marca el mes como cargado. Devuelve el movimiento creado. */
export async function cargarRecurrente(recurrente, fecha) {
  const [movimiento] = await db.guardarLote([
    { store: 'movimientos', accion: 'crear', datos: movimientoDeRecurrente(recurrente, fecha) },
    { store: 'recurrentes', accion: 'actualizar', id: recurrente.id, datos: { ultimoCargado: fecha.slice(0, 7) } },
  ]);
  return movimiento;
}

/** Deshace una carga: borra (lógicamente) el movimiento y deja el recurrente como estaba. */
export function deshacerCarga(recurrente, movimiento) {
  return db.guardarLote([
    { store: 'movimientos', accion: 'borrar', id: movimiento.id },
    { store: 'recurrentes', accion: 'actualizar', id: recurrente.id, datos: { ultimoCargado: recurrente.ultimoCargado ?? null } },
  ]);
}

/** Marca el mes como atendido sin cargar nada. */
export function omitirRecurrente(recurrente, mes) {
  return db.actualizar('recurrentes', recurrente.id, { ultimoCargado: mes });
}
