import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fechaDeCierre, resumenDeFecha, fechaDeVencimiento, cuotasDeCompra, resumenesDeTarjeta, estadoDeTarjeta,
  movimientosDePago, validarTarjeta, validarCompra,
} from '../js/modelo.js';

const visa = { id: 't', nombre: 'Visa', cuentaPagoId: 'a', diaCierre: 25, diaVencimiento: 5 };
const compra = (extra = {}) => ({ id: 'c1', tarjetaId: 't', fecha: '2026-12-10', monto: 100000, cuotas: 1, categoriaId: 'k', nota: '', borrado: false, ...extra });

test('cierre: hasta el día de cierre inclusive entra en el resumen del mes; después, en el siguiente', () => {
  assert.equal(resumenDeFecha(visa, '2026-12-25'), '2026-12');
  assert.equal(resumenDeFecha(visa, '2026-12-26'), '2027-01');
  assert.equal(resumenDeFecha(visa, '2026-12-01'), '2026-12');
  assert.equal(fechaDeCierre({ ...visa, diaCierre: 31 }, '2026-11'), '2026-11-30');
});

test('vencimiento: el mes siguiente si vence antes del cierre; el mismo mes si vence después', () => {
  assert.equal(fechaDeVencimiento(visa, '2026-12'), '2027-01-05');
  assert.equal(fechaDeVencimiento({ ...visa, diaCierre: 10, diaVencimiento: 20 }, '2026-12'), '2026-12-20');
  assert.equal(fechaDeVencimiento({ ...visa, diaCierre: 10, diaVencimiento: 10 }, '2026-12'), '2027-01-10');
});

test('cuotas: reparte los centavos sobrantes en las primeras y cruza el año', () => {
  const c = cuotasDeCompra(compra({ monto: 100000, cuotas: 3, fecha: '2026-12-30' }), visa);
  assert.deepEqual(c.map((x) => x.monto), [33334, 33333, 33333]);
  assert.equal(c.reduce((s, x) => s + x.monto, 0), 100000);
  assert.deepEqual(c.map((x) => x.resumen), ['2027-01', '2027-02', '2027-03']);
  assert.deepEqual([c[0].numero, c[0].de], [1, 3]);
});

test('resúmenes: totales por mes, por categoría, ignora borradas y otras tarjetas', () => {
  const compras = [
    compra({ cuotas: 2 }),                                        // dic: 50000, ene: 50000
    compra({ id: 'c2', monto: 20000, categoriaId: 'z' }),         // dic
    compra({ id: 'c3', monto: 9999, borrado: true }),
    compra({ id: 'c4', monto: 7777, tarjetaId: 'otra' }),
  ];
  const r = resumenesDeTarjeta(visa, compras, []);
  assert.deepEqual(r.map((x) => [x.mes, x.total, x.pagado]), [['2026-12', 70000, false], ['2027-01', 50000, false]]);
  assert.deepEqual(r[0].porCategoria, [{ categoriaId: 'k', monto: 50000 }, { categoriaId: 'z', monto: 20000 }]);
  assert.deepEqual([r[0].cierre, r[0].vencimiento], ['2026-12-25', '2027-01-05']);
});

test('pagar un resumen lo marca como pagado y el próximo pasa al siguiente; deuda total', () => {
  const compras = [compra({ cuotas: 2 })];
  const pagos = movimientosDePago(visa, resumenesDeTarjeta(visa, compras, [])[0], { cuentaId: 'a', fecha: '2026-12-30' });
  assert.deepEqual(pagos.map((p) => [p.tipo, p.monto, p.categoriaId, p.resumen, p.cuentaOrigenId]), [['gasto', 50000, 'k', '2026-12', 'a']]);
  const e = estadoDeTarjeta(visa, compras, pagos.map((p) => ({ ...p, borrado: false })));
  assert.equal(e.proximo.mes, '2027-01');
  assert.equal(e.deuda, 50000);
  const borrado = estadoDeTarjeta(visa, compras, pagos.map((p) => ({ ...p, borrado: true })));
  assert.equal(borrado.proximo.mes, '2026-12');
});

test('cargos extra del resumen se agregan como un gasto más', () => {
  const r = resumenesDeTarjeta(visa, [compra()], [])[0];
  const pagos = movimientosDePago(visa, r, { cuentaId: 'a', fecha: '2026-12-30', extra: { monto: 1500, categoriaId: 'imp' } });
  assert.equal(pagos.length, 2);
  assert.deepEqual([pagos[1].monto, pagos[1].categoriaId, pagos[1].resumen], [1500, 'imp', '2026-12']);
});

test('validaciones de tarjeta y compra', () => {
  const ctx = { cuentas: [{ id: 'a', borrado: false }], tarjetas: [visa] };
  assert.deepEqual(validarTarjeta({ ...visa, nombre: 'Master' }, ctx), []);
  assert.equal(validarTarjeta({ ...visa, id: 'x' }, ctx).length, 1, 'nombre repetido');
  assert.deepEqual(validarTarjeta(visa, { ...ctx, idActual: 't' }), []);
  assert.equal(validarTarjeta({ ...visa, nombre: 'N', diaCierre: 0 }, ctx).length, 1);
  assert.equal(validarTarjeta({ ...visa, nombre: 'N', cuentaPagoId: 'zz', diaVencimiento: 32 }, ctx).length, 2);
  const cats = [{ id: 'k', tipo: 'gasto', borrado: false }];
  assert.deepEqual(validarCompra(compra(), { categorias: cats }), []);
  assert.equal(validarCompra(compra({ cuotas: 0 }), { categorias: cats }).length, 1);
  assert.equal(validarCompra(compra({ cuotas: 61 }), { categorias: cats }).length, 1);
  assert.equal(validarCompra(compra({ monto: 0 }), { categorias: cats }).length, 1);
  assert.equal(validarCompra(compra({ categoriaId: 'zz' }), { categorias: cats }).length, 1);
});
