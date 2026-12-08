import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finDeMes, patrimonioActual, patrimonioPorMes, ajustarPorInflacion } from '../js/modelo.js';

const cuenta = (id, moneda, saldoInicial, fecha = '2026-01-01') => ({ id, moneda, saldoInicial, fechaSaldoInicial: fecha, archivada: false, borrado: false });
const cuentas = [cuenta('a', 'ARS', 100000000), cuenta('u', 'USD', 100000)]; // $ 1.000.000 y US$ 1.000
const TC = 120000; // $ 1.200 por dólar

test('finDeMes', () => {
  assert.equal(finDeMes('2026-02'), '2026-02-28');
  assert.equal(finDeMes('2026-12'), '2026-12-31');
});

test('patrimonio actual: neto por moneda, deuda de tarjetas y totales convertidos', () => {
  const p = patrimonioActual(cuentas, [], TC, { ARS: 20000000, USD: 0 });
  assert.deepEqual(p.neto, { ARS: 80000000, USD: 100000 });
  assert.equal(p.totalARS, 80000000 + 120000000);
  assert.equal(p.totalUSD, 100000 + Math.round((80000000 * 100) / TC));
  const sinTC = patrimonioActual(cuentas, [], null);
  assert.equal(sinTC.totalARS, null);
  assert.equal(patrimonioActual([cuenta('a', 'ARS', 5)], [], null).totalARS, 5, 'sin dólares no hace falta el tipo de cambio');
});

test('las cuentas archivadas no cuentan', () => {
  const p = patrimonioActual([...cuentas, { ...cuenta('x', 'ARS', 999), archivada: true }], [], TC);
  assert.equal(p.bruto.ARS, 100000000);
});

test('serie mensual: respeta fechas de saldo inicial, movimientos y el mes en curso hasta hoy', () => {
  const movs = [{ tipo: 'ingreso', fecha: '2026-11-15', monto: 5000000, cuentaDestinoId: 'a', borrado: false }];
  const cs = [cuenta('a', 'ARS', 100000000, '2026-10-01')];
  const s = patrimonioPorMes(cs, movs, { tipoCambio: TC, hoyISO: '2026-12-08', meses: 4 });
  assert.deepEqual(s.map((x) => x.mes), ['2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(s.map((x) => x.ars), [0, 100000000, 105000000, 105000000]);
  assert.equal(s[3].fecha, '2026-12-08');
  assert.equal(patrimonioPorMes(cuentas, [], { tipoCambio: null, hoyISO: '2026-12-08' }), null);
});

test('inflación: lleva cada punto a pesos del mes actual y avisa los meses sin dato', () => {
  const serie = [{ mes: '2026-10', ars: 100000 }, { mes: '2026-11', ars: 100000 }, { mes: '2026-12', ars: 100000 }];
  const ipc = { '2026-11': 1000, '2026-12': 500 }; // 10 % y 5 %
  const r = ajustarPorInflacion(serie, ipc, '2026-12');
  assert.deepEqual(r.puntos.map((p) => p.real), [Math.round(100000 * 1.1 * 1.05), Math.round(100000 * 1.05), 100000]);
  assert.deepEqual(r.faltantes, []);
  assert.equal(r.variacionReal, Math.round(((100000 - 115500) * 100) / 115500));
  const incompleto = ajustarPorInflacion(serie, { '2026-12': 500 }, '2026-12');
  assert.deepEqual(incompleto.faltantes, ['2026-11']);
});
