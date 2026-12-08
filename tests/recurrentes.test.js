import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diasDelMes, fechaDeRecurrente, recurrentesPendientes, movimientoDeRecurrente, validarRecurrente } from '../js/modelo.js';

const rec = (extra = {}) => ({ id: 'r', nombre: 'Alquiler', tipo: 'gasto', monto: 40000000, cuentaId: 'a', categoriaId: 'k', nota: '', diaDelMes: 5, archivada: false, borrado: false, ultimoCargado: null, ...extra });

test('diasDelMes y fecha de vencimiento (el 31 cae el último día en meses cortos)', () => {
  assert.equal(diasDelMes('2026-02'), 28);
  assert.equal(diasDelMes('2028-02'), 29);
  assert.equal(diasDelMes('2026-12'), 31);
  assert.equal(fechaDeRecurrente(rec({ diaDelMes: 31 }), '2026-11'), '2026-11-30');
  assert.equal(fechaDeRecurrente(rec({ diaDelMes: 5 }), '2026-11'), '2026-11-05');
});

test('pendientes: solo los vencidos del mes, sin cargar y activos', () => {
  const lista = [
    rec({ id: '1', nombre: 'B', diaDelMes: 10 }),
    rec({ id: '2', nombre: 'A', diaDelMes: 3 }),
    rec({ id: '3', diaDelMes: 20 }),                       // todavía no vence
    rec({ id: '4', ultimoCargado: '2026-12' }),            // ya atendido este mes
    rec({ id: '5', ultimoCargado: '2026-11' }),            // atendido el mes pasado: pendiente
    rec({ id: '6', archivada: true }), rec({ id: '7', borrado: true }),
    rec({ id: '8', diaDelMes: null }),                     // plantilla: sin recordatorio
  ];
  const p = recurrentesPendientes(lista, '2026-12-10');
  assert.deepEqual(p.map((x) => x.recurrente.id), ['2', '5', '1']);
  assert.deepEqual(p.map((x) => x.fecha), ['2026-12-03', '2026-12-05', '2026-12-10']);
});

test('movimientoDeRecurrente usa la cuenta de origen o destino según el tipo', () => {
  assert.deepEqual(movimientoDeRecurrente(rec(), '2026-12-05'),
    { tipo: 'gasto', fecha: '2026-12-05', monto: 40000000, categoriaId: 'k', nota: '', cuentaOrigenId: 'a' });
  assert.equal(movimientoDeRecurrente(rec({ tipo: 'ingreso' }), '2026-12-05').cuentaDestinoId, 'a');
});

test('validarRecurrente', () => {
  const ctx = { cuentas: [{ id: 'a', borrado: false }], categorias: [{ id: 'k', tipo: 'gasto', borrado: false }] };
  assert.deepEqual(validarRecurrente(rec(), ctx), []);
  assert.deepEqual(validarRecurrente(rec({ diaDelMes: null }), ctx), []);
  assert.equal(validarRecurrente(rec({ diaDelMes: 32 }), ctx).length, 1);
  assert.equal(validarRecurrente(rec({ diaDelMes: NaN }), ctx).length, 1);
  assert.equal(validarRecurrente(rec({ monto: 0 }), ctx).length, 1);
  assert.equal(validarRecurrente(rec({ tipo: 'ingreso' }), ctx).length, 1, 'categoría de otro tipo');
  assert.equal(validarRecurrente(rec({ nombre: ' ', cuentaId: 'zz' }), ctx).length, 2);
});
