import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usoReciente, ordenarPorUso } from '../js/modelo.js';

const g = (cuenta, fecha, extra = {}) => ({ tipo: 'gasto', cuentaOrigenId: cuenta, fecha, creadoEn: `${fecha}T10:00:00Z`, borrado: false, monto: 1, ...extra });
const cuentas = [{ id: 'a', nombre: 'Alfa' }, { id: 'b', nombre: 'Beta' }, { id: 'c', nombre: 'Cocos' }];

test('ordena por cantidad de interacciones y, a igualdad, por la más reciente', () => {
  const movs = [g('b', '2026-12-01'), g('b', '2026-12-02'), g('a', '2026-12-03'), g('c', '2026-12-04'), g('c', '2026-12-05'), g('a', '2026-12-06')];
  const orden = ordenarPorUso(cuentas, usoReciente(movs)).map((c) => c.id);
  assert.deepEqual(orden, ['a', 'c', 'b'], 'a y c empatan en 2 y a se usó más recién (6/12); b queda última');
});

test('solo cuentan las últimas 50 interacciones', () => {
  const viejos = Array.from({ length: 30 }, (_, i) => g('a', `2026-01-${String(i + 1).padStart(2, '0')}`));
  const nuevos = Array.from({ length: 50 }, (_, i) => g('b', `2026-03-${String((i % 28) + 1).padStart(2, '0')}`, { creadoEn: `2026-03-01T${String(i).padStart(2, '0')}:00:00Z` }));
  // 'b' tiene 50 interacciones más nuevas que las 30 de 'a': 'a' queda afuera de la ventana
  const uso = usoReciente([...viejos, ...nuevos]);
  assert.equal(uso.get('b').cantidad, 50);
  assert.equal(uso.has('a'), false);
  assert.deepEqual(ordenarPorUso(cuentas, uso).map((c) => c.id), ['b', 'a', 'c'], 'sin uso: por nombre');
  assert.equal(usoReciente([...viejos, ...nuevos], [], 80).get('a').cantidad, 30);
});

test('transferencias y cambios cuentan para las dos cuentas; ingresos, intereses y ajustes para el destino', () => {
  const movs = [
    { tipo: 'transferencia', cuentaOrigenId: 'a', cuentaDestinoId: 'b', fecha: '2026-12-01', borrado: false },
    { tipo: 'cambio', cuentaOrigenId: 'a', cuentaDestinoId: 'c', fecha: '2026-12-02', borrado: false },
    { tipo: 'ingreso', cuentaDestinoId: 'c', fecha: '2026-12-03', borrado: false },
    { tipo: 'ajuste', cuentaDestinoId: 'c', fecha: '2026-12-04', borrado: false },
  ];
  const uso = usoReciente(movs);
  assert.deepEqual([uso.get('a').cantidad, uso.get('b').cantidad, uso.get('c').cantidad], [2, 1, 3]);
});

test('no cuentan: borrados, intereses automáticos, pagos de resumen ni el espejo de compras en la lista', () => {
  const movs = [
    g('a', '2026-12-01', { borrado: true }),
    { tipo: 'interes', cuentaDestinoId: 'a', fecha: '2026-12-02', automatico: true, borrado: false },
    g('a', '2026-12-03', { tarjetaId: 't', resumen: '2026-12' }),
    { tipo: 'compraTarjeta', cuentaOrigenId: 'a', fecha: '2026-12-04', borrado: false },
  ];
  assert.equal(usoReciente(movs).size, 0);
});

test('las tarjetas se ordenan junto con las cuentas', () => {
  const compras = [1, 2, 3].map((i) => ({ tarjetaId: 'v', fecha: `2026-12-0${i}`, borrado: false }));
  const items = [{ id: 'a', nombre: 'Alfa' }, { id: 'tarjeta:v', nombre: 'Visa' }];
  const uso = usoReciente([g('a', '2026-12-04')], compras);
  assert.deepEqual(ordenarPorUso(items, uso).map((x) => x.id), ['tarjeta:v', 'a']);
});

test('ordenarPorUso no modifica la lista original', () => {
  const lista = [...cuentas];
  ordenarPorUso(lista, new Map([['c', { cantidad: 5, ultimo: 0 }]]));
  assert.deepEqual(lista.map((c) => c.id), ['a', 'b', 'c']);
});
