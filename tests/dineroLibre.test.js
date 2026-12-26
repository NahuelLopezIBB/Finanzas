import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dineroLibre, compromisosDelMes, cuentaComoLibre, movimientosDePago, resumenesDeTarjeta } from '../js/modelo.js';

const HOY = '2026-12-10';
const cuenta = (id, extra = {}) => ({ id, nombre: id, moneda: 'ARS', esAhorro: false, saldoInicial: 100000, archivada: false, borrado: false, ...extra });
const recurrente = (extra = {}) => ({ id: 'r', nombre: 'Alquiler', tipo: 'gasto', monto: 30000, cuentaId: 'banco', diaDelMes: 20, ultimoCargado: null, archivada: false, borrado: false, ...extra });
const visa = { id: 't', nombre: 'Visa', cuentaPagoId: 'banco', diaCierre: 5, diaVencimiento: 15, archivada: false, borrado: false };
const compra = (fecha, monto, cuotas = 1) => ({ id: fecha, tarjetaId: 't', fecha, monto, cuotas, categoriaId: 'k', borrado: false });
const ctx = (extra = {}) => ({ cuentas: [cuenta('banco')], movimientos: [], recurrentes: [], tarjetas: [], compras: [], ...extra });
const libre = (extra) => dineroLibre(ctx(extra), HOY).ARS.libre;

test('las cuentas de ahorro solo cuentan si se eligió; cada plazo por separado', () => {
  const con = (corto, largo) => libre({ cuentas: [
    cuenta('banco'),
    cuenta('c', { esAhorro: true, plazo: 'corto', saldoInicial: 5000, contarComoLibre: corto }),
    cuenta('l', { esAhorro: true, plazo: 'largo', saldoInicial: 700, contarComoLibre: largo }),
  ] });
  assert.equal(con(undefined, undefined), 100000);
  assert.equal(con(true, false), 105000);
  assert.equal(con(false, true), 100700);
  assert.equal(con(true, true), 105700);
  assert.equal(cuentaComoLibre(cuenta('x', { contarComoLibre: false })), true, 'la marca solo vale para las de ahorro');
});

test('no cuentan las cuentas archivadas y las monedas van por separado', () => {
  const r = dineroLibre(ctx({
    cuentas: [cuenta('banco'), cuenta('vieja', { archivada: true }), cuenta('usd', { moneda: 'USD', saldoInicial: 500 })],
    recurrentes: [recurrente({ cuentaId: 'usd', monto: 100 })],
  }), HOY);
  assert.equal(r.ARS.libre, 100000);
  assert.equal(r.USD.libre, 400);
});

test('recurrentes: resta los del mes sin cargar, aunque no haya llegado el día', () => {
  assert.equal(libre({ recurrentes: [recurrente()] }), 70000);
  assert.equal(libre({ recurrentes: [recurrente({ ultimoCargado: '2026-11' })] }), 70000);
  assert.equal(libre({ recurrentes: [recurrente({ ultimoCargado: '2026-12' })] }), 100000, 'ya cargado u omitido');
  assert.equal(libre({ recurrentes: [recurrente({ diaDelMes: null })] }), 100000, 'plantilla sin día');
  assert.equal(libre({ recurrentes: [recurrente({ tipo: 'ingreso' })] }), 100000, 'los ingresos esperados no suman');
  assert.equal(libre({ recurrentes: [recurrente({ archivada: true })] }), 100000);
});

test('cargar un recurrente no cambia el dinero libre (pasa de compromiso a gasto)', () => {
  const pago = { id: 'm', tipo: 'gasto', fecha: HOY, cuentaOrigenId: 'banco', monto: 30000 };
  assert.equal(libre({ recurrentes: [recurrente({ ultimoCargado: '2026-12' })], movimientos: [pago] }), libre({ recurrentes: [recurrente()] }));
});

test('tarjetas: resta lo que vence este mes y lo vencido, no lo que vence después', () => {
  const con = (...compras) => libre({ tarjetas: [visa], compras });
  assert.equal(con(compra('2026-12-01', 10000)), 90000, 'vence el 15/12');
  assert.equal(con(compra('2026-12-06', 10000)), 100000, 'vence el 15/1');
  assert.equal(con(compra('2026-11-01', 10000)), 90000, 'vencido en noviembre');
  assert.equal(con(compra('2026-12-01', 30000, 3)), 90000, 'solo la cuota del mes');
});

test('pagar el resumen no cambia el dinero libre', () => {
  const base = { tarjetas: [visa], compras: [compra('2026-12-01', 10000)] };
  const [resumen] = resumenesDeTarjeta(visa, base.compras, []);
  const movimientos = movimientosDePago(visa, resumen, { cuentaId: 'banco', fecha: HOY });
  assert.equal(libre({ ...base, movimientos }), libre(base));
});

test('puede dar negativo, y los compromisos salen ordenados por fecha', () => {
  const c = ctx({ recurrentes: [recurrente({ monto: 200000 })], tarjetas: [visa], compras: [compra('2026-12-01', 10000)] });
  assert.equal(dineroLibre(c, HOY).ARS.libre, -110000);
  assert.deepEqual(compromisosDelMes(c, HOY).map((x) => [x.tipo, x.fecha]), [['tarjeta', '2026-12-15'], ['recurrente', '2026-12-20']]);
});
