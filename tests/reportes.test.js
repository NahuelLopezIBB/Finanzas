import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reporteMensual, serieMensual, gastosDeCategoria, movimientosParaAnalisis } from '../js/modelo.js';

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

test('detalle de una categoría: suma lo mismo que el reporte e incluye las cuotas de tarjeta del mes', () => {
  const tarjetas = [{ id: 't', nombre: 'Visa', cuentaPagoId: 'a', diaCierre: 20, diaVencimiento: 5 }];
  const compras = [{ id: 'k', tarjetaId: 't', fecha: '2026-11-15', monto: 30000, cuotas: 3, categoriaId: 's', nota: 'Zapas', borrado: false }];
  const pago = g('s', 10000, '2026-12-05', 'a', { tarjetaId: 't', resumen: '2026-11', nota: 'Resumen' });
  const lista = movimientosParaAnalisis([...movs, pago, g(undefined, 70, '2026-12-09')], compras, tarjetas);
  const r = reporteMensual(lista, cuentas, cats, '2026-12', 'ARS');
  for (const c of r.porCategoria) {
    const suma = gastosDeCategoria(lista, cuentas, c.categoriaId, '2026-12', 'ARS').reduce((t, m) => t + m.monto, 0);
    assert.equal(suma, c.monto);
  }
  const detalle = gastosDeCategoria(lista, cuentas, 's', '2026-12', 'ARS');
  assert.deepEqual(detalle.map((m) => [m.fecha, m.monto]), [['2026-12-15', 10000], ['2026-12-01', 60000]]);
  assert.deepEqual([detalle[0].compraId, detalle[0].tarjetaId, detalle[0].fechaCompra, detalle[0].cuota], ['k', 't', '2026-11-15', { numero: 2, de: 3 }]);
  assert.deepEqual(gastosDeCategoria(lista, cuentas, 's', '2026-12', 'USD').map((m) => m.monto), [9999]);
  assert.equal(gastosDeCategoria(lista, cuentas, null, '2026-12', 'ARS').length, 1);
});
