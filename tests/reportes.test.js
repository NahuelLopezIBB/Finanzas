import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reporteMensual, serieMensual } from '../js/modelo.js';

const cuentas = [{ id: 'a', moneda: 'ARS' }, { id: 'u', moneda: 'USD' }];
const cats = [{ id: 's', nombre: 'Super' }, { id: 'o', nombre: 'Ocio' }];
const g = (categoriaId, monto, fecha, cuentaOrigenId = 'a', extra = {}) => ({ tipo: 'gasto', categoriaId, monto, fecha, cuentaOrigenId, borrado: false, ...extra });
const i = (monto, fecha, cuentaDestinoId = 'a') => ({ tipo: 'ingreso', monto, fecha, cuentaDestinoId, categoriaId: 'x', borrado: false });

const movs = [
  g('s', 60000, '2026-12-01'), g('o', 40000, '2026-12-05'), g('s', 9999, '2026-12-06', 'u'), g('s', 1, '2026-12-07', 'a', { borrado: true }),
  g('s', 30000, '2026-11-10'), i(500000, '2026-12-02'),
  { tipo: 'transferencia', monto: 777, fecha: '2026-12-03', cuentaOrigenId: 'a', cuentaDestinoId: 'a', borrado: false },
];

test('reporte: totales, porcentajes y variación contra el mes anterior', () => {
  const r = reporteMensual(movs, cuentas, cats, '2026-12', 'ARS');
  assert.deepEqual([r.gastos, r.ingresos, r.balance, r.gastosAnterior, r.variacionGastos], [100000, 500000, 400000, 30000, 233]);
  assert.deepEqual(r.porCategoria.map((c) => [c.categoria.id, c.monto, c.porcentaje, c.variacion]), [['s', 60000, 60, 100], ['o', 40000, 40, null]]);
});

test('reporte en dólares y mes vacío', () => {
  assert.equal(reporteMensual(movs, cuentas, cats, '2026-12', 'USD').gastos, 9999);
  const vacio = reporteMensual(movs, cuentas, cats, '2026-01', 'ARS');
  assert.deepEqual([vacio.gastos, vacio.variacionGastos, vacio.porCategoria.length], [0, null, 0]);
});

test('categoría borrada se agrupa como null y la serie cubre 6 meses cruzando el año', () => {
  const r = reporteMensual([g('zzz', 5, '2026-12-01')], cuentas, cats, '2026-12', 'ARS');
  assert.equal(r.porCategoria[0].categoria, null);
  const s = serieMensual(movs, cuentas, '2026-12', 'ARS', 6);
  assert.deepEqual(s.map((x) => x.mes), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual([s[4].gastos, s[5].gastos, s[5].ingresos], [30000, 100000, 500000]);
});
