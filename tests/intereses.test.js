import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interesesAutomaticos, tnaVigente, validarCuenta } from '../js/modelo.js';

const cuenta = (extra = {}) => ({
  id: 'c1', nombre: 'MP', moneda: 'ARS', tipo: 'billetera', saldoInicial: 100000000, // $ 1.000.000,00
  fechaSaldoInicial: '2026-01-01', tasas: [{ desde: '2026-01-01', tna: 3650 }], ...extra, // 36,50 % → 0,1 % diario
});

test('tnaVigente elige la última tasa que ya rige', () => {
  const t = [{ desde: '2026-01-01', tna: 3000 }, { desde: '2026-02-01', tna: 3500 }];
  assert.equal(tnaVigente(t, '2025-12-31'), null);
  assert.equal(tnaVigente(t, '2026-01-31'), 3000);
  assert.equal(tnaVigente(t, '2026-02-01'), 3500);
});

test('rinde saldo × TNA / 365 por día, capitalizando', () => {
  const r = interesesAutomaticos(cuenta(), [], '2026-01-03');
  assert.deepEqual(r.movimientos.map((m) => m.fecha), ['2026-01-01', '2026-01-02', '2026-01-03']);
  assert.equal(r.movimientos[0].monto, 100000); // 0,1 % de 1.000.000 = 1.000,00
  assert.equal(r.movimientos[1].monto, 100100); // sobre 1.001.000
  assert.ok(r.movimientos.every((m) => m.automatico && m.tipo === 'interes' && m.cuentaDestinoId === 'c1'));
  assert.equal(r.hasta, '2026-01-03');
});

test('continúa desde interesAutoHasta y no repite días', () => {
  const r = interesesAutomaticos(cuenta({ interesAutoHasta: '2026-01-02' }), [], '2026-01-03');
  assert.deepEqual(r.movimientos.map((m) => m.fecha), ['2026-01-03']);
  assert.equal(interesesAutomaticos(cuenta({ interesAutoHasta: '2026-01-03' }), [], '2026-01-03').hasta, null);
});

test('usa el saldo del día anterior, incluyendo movimientos intermedios', () => {
  const ingreso = { tipo: 'ingreso', fecha: '2026-01-02', cuentaDestinoId: 'c1', monto: 100000000, borrado: false };
  const r = interesesAutomaticos(cuenta(), [ingreso], '2026-01-03');
  assert.equal(r.movimientos[1].monto, 100100); // el ingreso del 2 recién rinde el 3
  assert.equal(r.movimientos[2].monto, Math.round((100000000 + 100000 + 100100 + 100000000) * 0.001));
});

test('respeta cambios de tasa y no rinde con saldo cero o negativo', () => {
  const c = cuenta({ tasas: [{ desde: '2026-01-01', tna: 3650 }, { desde: '2026-01-03', tna: 7300 }] });
  const r = interesesAutomaticos(c, [], '2026-01-03');
  assert.equal(r.movimientos[2].monto, Math.round(100200100 * 0.002));
  assert.equal(interesesAutomaticos(cuenta({ saldoInicial: 0 }), [], '2026-01-05').movimientos.length, 0);
});

test('sin tasas o con tasa futura no genera nada pero avanza solo si corresponde', () => {
  assert.deepEqual(interesesAutomaticos(cuenta({ tasas: [] }), [], '2026-02-01'), { movimientos: [], hasta: null });
  assert.equal(interesesAutomaticos(cuenta({ tasas: [{ desde: '2026-03-01', tna: 3000 }] }), [], '2026-02-01').hasta, null);
});

test('validarCuenta valida las tasas', () => {
  const base = { nombre: 'X', moneda: 'ARS', tipo: 'banco', saldoInicial: 0, fechaSaldoInicial: '2026-01-01', emoji: '🏦', color: '#112233' };
  const ctx = { cuentas: [] };
  assert.deepEqual(validarCuenta({ ...base, tasas: [{ desde: '2026-01-01', tna: 3000 }] }, ctx), []);
  assert.equal(validarCuenta({ ...base, tasas: [{ desde: 'x', tna: 3000 }] }, ctx).length, 1);
  assert.equal(validarCuenta({ ...base, tasas: [{ desde: '2026-01-01', tna: -1 }] }, ctx).length, 1);
});
