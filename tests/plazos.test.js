import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  partesDeCuenta, agruparPorPlazo, validarSeparacion, operacionesSeparar, operacionesUnir, saldosPorCuenta,
  rendimientoUltimasActualizaciones,
} from '../js/modelo.js';
import { nuevoRegistro, modificarRegistro } from '../js/registros.js';

const balanz = nuevoRegistro({
  id: 'b', nombre: 'Balanz', moneda: 'ARS', tipo: 'inversion', esAhorro: true, saldoInicial: 100000,
  fechaSaldoInicial: '2026-01-01', emoji: '📈', color: '#1e88e5', archivada: false, tasas: [],
});
const banco = nuevoRegistro({ ...balanz, id: 'g', nombre: 'Galicia', tipo: 'banco', esAhorro: false });

/** Aplica operaciones como db.guardarLote, en memoria. */
function aplicar(base, operaciones) {
  const nueva = { cuentas: [...base.cuentas], movimientos: [...base.movimientos] };
  for (const op of operaciones) {
    if (op.accion === 'crear') nueva[op.store].push(nuevoRegistro(op.datos));
    else nueva[op.store] = nueva[op.store].map((r) => (r.id === op.id ? modificarRegistro(r, op.datos) : r));
  }
  return nueva;
}
const inicial = { cuentas: [balanz, banco], movimientos: [] };
const separar = (base, montoLargo, extra = {}) => aplicar(base, operacionesSeparar(base.cuentas.find((c) => c.id === 'b'), base.cuentas, { montoLargo, fecha: '2026-12-26', nuevoId: 'l', ...extra }));

test('separar: la original queda como corto plazo y el total no cambia', () => {
  const s = separar(inicial, 70000, { libreCorto: true });
  assert.deepEqual(saldosPorCuenta(s.cuentas, s.movimientos), { b: 30000, g: 100000, l: 70000 });
  const [corto, largo] = partesDeCuenta(s.cuentas[0], s.cuentas);
  assert.deepEqual([corto.id, corto.nombre, corto.contarComoLibre], ['b', 'Balanz · corto plazo', true]);
  assert.deepEqual([largo.id, largo.nombre, largo.contarComoLibre], ['l', 'Balanz · largo plazo', false]);
  assert.deepEqual([largo.moneda, largo.tipo, largo.esAhorro], ['ARS', 'inversion', true]);
});

test('separar con monto cero no crea transferencia', () => {
  assert.equal(separar(inicial, 0).movimientos.length, 0);
});

test('separar: la transferencia no cuenta como rendimiento de ninguna parte', () => {
  const act = (fecha, monto) => nuevoRegistro({ tipo: 'interes', fecha, cuentaDestinoId: 'b', monto, actualizacion: true });
  const s = separar({ ...inicial, movimientos: [act('2026-12-01', 0), act('2026-12-31', 1000)] }, 50000);
  assert.equal(rendimientoUltimasActualizaciones(s.cuentas[0], s.movimientos).rendimiento, 1000);
});

test('agruparPorPlazo junta las dos partes en un solo grupo', () => {
  const s = separar(inicial, 70000);
  const grupos = agruparPorPlazo([s.cuentas[1], s.cuentas[2], s.cuentas[0]]);
  assert.deepEqual(grupos.map((g) => [g.cuenta.id, g.partes.map((p) => p.id)]), [['g', []], ['b', ['b', 'l']]]);
});

test('unir devuelve todo a la cuenta original y archiva la otra; volver a separar la reutiliza', () => {
  const s = separar(inicial, 70000);
  const u = aplicar(s, operacionesUnir(partesDeCuenta(s.cuentas[0], s.cuentas), { saldoLargo: 70000, fecha: '2026-12-27' }));
  assert.deepEqual(saldosPorCuenta(u.cuentas, u.movimientos), { b: 100000, g: 100000, l: 0 });
  const original = u.cuentas.find((c) => c.id === 'b');
  assert.deepEqual([original.nombre, original.plazo], ['Balanz', null]);
  assert.equal(u.cuentas.find((c) => c.id === 'l').archivada, true);
  assert.deepEqual(validarSeparacion(original, u.cuentas, { montoLargo: 1, saldo: 100000 }), []);

  const otra = separar(u, 20000, { nuevoId: 'no-se-usa' });
  assert.equal(otra.cuentas.length, 3);
  assert.deepEqual(saldosPorCuenta(otra.cuentas, otra.movimientos), { b: 80000, g: 100000, l: 20000 });
  assert.equal(partesDeCuenta(otra.cuentas[0], otra.cuentas).length, 2);
});

test('unir con saldo negativo en largo plazo lo compensa desde la original', () => {
  const s = separar(inicial, 0);
  const ops = operacionesUnir(partesDeCuenta(s.cuentas[0], s.cuentas), { saldoLargo: -500, fecha: '2026-12-27' });
  assert.deepEqual([ops[2].datos.cuentaOrigenId, ops[2].datos.monto], ['b', 500]);
});

test('validarSeparacion', () => {
  const v = (cuenta, montoLargo, cuentas = inicial.cuentas) => validarSeparacion(cuenta, cuentas, { montoLargo, saldo: 100000 }).length;
  assert.equal(v(balanz, 100000), 0);
  assert.equal(v(balanz, 100001), 1);
  assert.equal(v(balanz, null), 1);
  assert.equal(v(balanz, -1), 1);
  assert.equal(v(banco, 10), 1);
  assert.equal(v({ ...balanz, plazo: 'corto' }, 10), 1);
  assert.equal(v({ ...balanz, nombre: 'x'.repeat(35) }, 10), 1);
  assert.equal(v(balanz, 10, [balanz, { ...banco, nombre: 'balanz · LARGO plazo' }]), 1);
});
