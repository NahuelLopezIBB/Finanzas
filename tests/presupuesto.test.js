import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoPresupuestos, validarCategoria } from '../js/modelo.js';

const cuentas = [{ id: 'a', moneda: 'ARS' }, { id: 'u', moneda: 'USD' }];
const cats = [
  { id: 's', nombre: 'Super', tipo: 'gasto', presupuesto: 100000, archivada: false, borrado: false },
  { id: 'o', nombre: 'Ocio', tipo: 'gasto', presupuesto: 50000, archivada: false, borrado: false },
  { id: 'x', nombre: 'Sin', tipo: 'gasto', presupuesto: null, archivada: false, borrado: false },
];
const g = (categoriaId, monto, fecha, cuentaOrigenId = 'a', extra = {}) => ({ tipo: 'gasto', categoriaId, monto, fecha, cuentaOrigenId, borrado: false, ...extra });

test('suma solo gastos del mes, en pesos y no borrados', () => {
  const movs = [g('s', 30000, '2026-12-01'), g('s', 20000, '2026-12-31'), g('s', 99999, '2026-11-30'),
    g('s', 5000, '2026-12-02', 'u'), g('s', 7000, '2026-12-03', 'a', { borrado: true })];
  const [e] = estadoPresupuestos(cats, movs, cuentas, '2026-12');
  assert.deepEqual([e.categoria.id, e.gastado, e.restante, e.porcentaje, e.estado], ['s', 50000, 50000, 50, 'ok']);
});

test('estados, orden por avance y exclusión de categorías sin presupuesto', () => {
  const movs = [g('s', 85000, '2026-12-01'), g('o', 60000, '2026-12-01')];
  const r = estadoPresupuestos(cats, movs, cuentas, '2026-12');
  assert.deepEqual(r.map((e) => [e.categoria.id, e.estado]), [['o', 'pasado'], ['s', 'cerca']]);
  assert.equal(r[0].restante, -10000);
});

test('validarCategoria valida el presupuesto', () => {
  const base = { nombre: 'Z', tipo: 'gasto', emoji: '🍔', color: '#112233' };
  assert.deepEqual(validarCategoria({ ...base, presupuesto: 100 }, { categorias: [] }), []);
  assert.deepEqual(validarCategoria({ ...base, presupuesto: null }, { categorias: [] }), []);
  assert.equal(validarCategoria({ ...base, presupuesto: 0 }, { categorias: [] }).length, 1);
  assert.equal(validarCategoria({ ...base, tipo: 'ingreso', presupuesto: 5 }, { categorias: [] }).length, 1);
});
