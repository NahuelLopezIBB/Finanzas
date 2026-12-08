// Genera los intereses diarios automáticos de las cuentas que tienen una tasa configurada.
// Se llama al abrir la app. El cálculo en sí vive en modelo.js (interesesAutomaticos).

import * as db from './db.js';
import { hoy, sumarDias } from './formato.js';
import { interesesAutomaticos } from './modelo.js';

/** Crea los movimientos de interés de los días que faltan (hasta ayer). Devuelve cuántos creó. */
export async function generarInteresesAutomaticos(hasta = sumarDias(hoy(), -1)) {
  const [cuentas, movimientos] = await Promise.all([db.listar('cuentas'), db.listar('movimientos')]);
  const operaciones = [];
  let creados = 0;
  for (const cuenta of cuentas) {
    if (cuenta.archivada || !cuenta.tasas?.length) continue;
    const resultado = interesesAutomaticos(cuenta, movimientos, hasta);
    if (!resultado.hasta) continue;
    for (const datos of resultado.movimientos) operaciones.push({ store: 'movimientos', accion: 'crear', datos });
    operaciones.push({ store: 'cuentas', accion: 'actualizar', id: cuenta.id, datos: { interesAutoHasta: resultado.hasta } });
    creados += resultado.movimientos.length;
  }
  if (operaciones.length) await db.guardarLote(operaciones);
  return creados;
}
