import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEMA_VERSION, COLECCIONES, nuevoRegistro, modificarRegistro, borrarRegistro, restaurarRegistro, visibles,
} from '../js/registros.js';
import {
  PALETA_COLORES, EMOJIS_SUGERIDOS, CATEGORIAS_POR_DEFECTO, categoriasPorDefecto,
} from '../js/defaults.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test('nuevoRegistro agrega id UUID, fechas ISO y borrado = false', () => {
  const ahora = new Date('2026-12-08T15:30:00.000Z');
  const r = nuevoRegistro({ nombre: 'Efectivo' }, ahora);
  assert.match(r.id, UUID);
  assert.equal(r.creadoEn, '2026-12-08T15:30:00.000Z');
  assert.equal(r.modificadoEn, r.creadoEn);
  assert.equal(r.borrado, false);
  assert.equal(r.nombre, 'Efectivo');
  assert.notEqual(nuevoRegistro({}).id, nuevoRegistro({}).id);
});

test('modificarRegistro actualiza modificadoEn y no toca id ni creadoEn', () => {
  const r = nuevoRegistro({ nombre: 'A', monto: 1 }, new Date('2026-01-01T00:00:00.000Z'));
  const m = modificarRegistro(r, { nombre: 'B', id: 'otro', creadoEn: 'x' }, new Date('2026-02-01T00:00:00.000Z'));
  assert.equal(m.nombre, 'B');
  assert.equal(m.monto, 1);
  assert.equal(m.id, r.id);
  assert.equal(m.creadoEn, r.creadoEn);
  assert.equal(m.modificadoEn, '2026-02-01T00:00:00.000Z');
  assert.equal(r.nombre, 'A', 'no muta el original');
});

test('borrado lógico y restauración', () => {
  const r = nuevoRegistro({ nombre: 'A' });
  const b = borrarRegistro(r, new Date('2030-01-01T00:00:00.000Z'));
  assert.equal(b.borrado, true);
  assert.equal(b.nombre, 'A');
  assert.equal(b.modificadoEn, '2030-01-01T00:00:00.000Z');
  assert.equal(restaurarRegistro(b).borrado, false);
  assert.deepEqual(visibles([r, b]), [r]);
});

test('constantes del esquema', () => {
  assert.equal(SCHEMA_VERSION, 2);
  assert.deepEqual(COLECCIONES, ['cuentas', 'categorias', 'movimientos', 'recurrentes', 'tarjetas', 'comprasTarjeta']);
});

test('categorías por defecto: cantidades, campos y orden', () => {
  const cats = categoriasPorDefecto();
  const gastos = cats.filter((c) => c.tipo === 'gasto');
  const ingresos = cats.filter((c) => c.tipo === 'ingreso');
  assert.ok(gastos.length >= 15 && gastos.length <= 17, `gastos: ${gastos.length}`);
  assert.ok(ingresos.length >= 4 && ingresos.length <= 5, `ingresos: ${ingresos.length}`);
  for (const c of cats) {
    assert.ok(c.nombre && c.emoji && /^#[0-9a-f]{6}$/i.test(c.color), c.nombre);
    assert.equal(c.archivada, false);
  }
  assert.deepEqual(gastos.map((c) => c.orden), gastos.map((_, i) => i + 1));
  assert.deepEqual(ingresos.map((c) => c.orden), ingresos.map((_, i) => i + 1));
  assert.equal(new Set(cats.map((c) => `${c.tipo}/${c.nombre}`)).size, cats.length, 'sin nombres repetidos');
  assert.equal(CATEGORIAS_POR_DEFECTO.length, cats.length);
});

test('paleta de colores y emojis sugeridos', () => {
  assert.equal(PALETA_COLORES.length, 12);
  assert.equal(new Set(PALETA_COLORES).size, 12);
  assert.equal(EMOJIS_SUGERIDOS.length, 40);
  assert.equal(new Set(EMOJIS_SUGERIDOS).size, 40);
});
