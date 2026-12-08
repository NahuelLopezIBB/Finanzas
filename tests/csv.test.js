import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centavosACSV, campoCSV, movimientosACSV } from '../js/csv.js';

test('centavosACSV usa coma decimal y respeta el signo', () => {
  assert.equal(centavosACSV(123456), '1234,56');
  assert.equal(centavosACSV(-5), '-0,05');
  assert.equal(centavosACSV(0), '0,00');
  assert.equal(centavosACSV(100), '1,00');
});

test('campoCSV escapa comillas, separadores y fórmulas', () => {
  assert.equal(campoCSV('hola'), 'hola');
  assert.equal(campoCSV('a;b'), '"a;b"');
  assert.equal(campoCSV('dijo "hola"'), '"dijo ""hola"""');
  assert.equal(campoCSV('=SUMA(A1)'), "'=SUMA(A1)");
  assert.equal(campoCSV('linea1\nlinea2'), '"linea1\nlinea2"');
  assert.equal(campoCSV(null), '');
});

const cuentas = [{ id: 'a', nombre: 'Galicia', moneda: 'ARS' }, { id: 'u', nombre: 'Cocos', moneda: 'USD' }];
const categorias = [{ id: 'k', nombre: 'Súper' }];
const base = { borrado: false, creadoEn: '2026-01-01T00:00:00Z' };

test('movimientosACSV: BOM, encabezado, signos, cambio y exclusión de borrados', () => {
  const movs = [
    { ...base, tipo: 'cambio', fecha: '2026-12-03', cuentaOrigenId: 'a', cuentaDestinoId: 'u', monto: 120000000, montoDestino: 100000 },
    { ...base, tipo: 'gasto', fecha: '2026-12-01', cuentaOrigenId: 'a', monto: 150050, categoriaId: 'k', nota: 'pan; leche' },
    { ...base, tipo: 'ingreso', fecha: '2026-12-02', cuentaDestinoId: 'a', monto: 500000, categoriaId: 'k', nota: '' },
    { ...base, tipo: 'interes', fecha: '2026-12-04', cuentaDestinoId: 'u', monto: -250, automatico: true },
    { ...base, tipo: 'gasto', fecha: '2026-12-05', cuentaOrigenId: 'a', monto: 1, categoriaId: 'k', borrado: true },
  ];
  const csv = movimientosACSV(movs, cuentas, categorias);
  assert.ok(csv.startsWith('﻿Fecha;Tipo;'));
  const lineas = csv.trim().split('\r\n');
  assert.equal(lineas.length, 5);
  assert.equal(lineas[1], '2026-12-01;Gasto;Súper;Galicia;-1500,50;ARS;;;;"pan; leche";');
  assert.equal(lineas[2], '2026-12-02;Ingreso;Súper;Galicia;5000,00;ARS;;;;;');
  assert.equal(lineas[3], '2026-12-03;Cambio;;Galicia;-1200000,00;ARS;Cocos;1000,00;USD;;');
  assert.equal(lineas[4], '2026-12-04;Interés;;Cocos;-2,50;USD;;;;;Sí');
});
