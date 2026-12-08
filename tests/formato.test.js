import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsearMonto, formatearNumero, formatearMonto, montoAInput, formatearTipoCambio,
  formatearPorcentaje, aFechaISO, hoy, esFechaISO, diasEntre, sumarDias, mesDe,
  nombreMes, formatearFecha, etiquetaDia,
} from '../js/formato.js';

test('parsearMonto: enteros y decimales con coma', () => {
  assert.equal(parsearMonto('1234'), 123400);
  assert.equal(parsearMonto('1234,5'), 123450);
  assert.equal(parsearMonto('1234,56'), 123456);
  assert.equal(parsearMonto('0,05'), 5);
  assert.equal(parsearMonto(',5'), 50);
  assert.equal(parsearMonto('12,'), 1200);
});

test('parsearMonto: acepta punto como decimal', () => {
  assert.equal(parsearMonto('1234.56'), 123456);
  assert.equal(parsearMonto('12.5'), 1250);
  assert.equal(parsearMonto('0.5'), 50);
  assert.equal(parsearMonto('.5'), 50);
});

test('parsearMonto: separadores de miles', () => {
  assert.equal(parsearMonto('1.234,56'), 123456);
  assert.equal(parsearMonto('12.345.678,9'), 1234567890);
  assert.equal(parsearMonto('1,234.56'), 123456);
  assert.equal(parsearMonto('1.234'), 123400, 'un punto + 3 dígitos es de miles');
  assert.equal(parsearMonto('1.234.567'), 123456700);
});

test('parsearMonto: ignora símbolos y espacios', () => {
  assert.equal(parsearMonto('$ 1.234,56'), 123456);
  assert.equal(parsearMonto('US$ 10'), 1000);
  assert.equal(parsearMonto('  50  '), 5000);
});

test('parsearMonto: rechaza entradas inválidas', () => {
  for (const malo of ['', '   ', 'abc', '1,2,3', '1.2.3', '12,345', '1.23.456,78', '1,234,56', '--5', '1e5', null, undefined, {}, ',', '.']) {
    assert.equal(parsearMonto(malo), null, `debería rechazar ${JSON.stringify(malo)}`);
  }
  assert.equal(parsearMonto('9'.repeat(13)), null, 'demasiado grande');
});

test('parsearMonto: negativos solo si se permiten', () => {
  assert.equal(parsearMonto('-5'), null);
  assert.equal(parsearMonto('-5,25', { permitirNegativo: true }), -525);
  assert.equal(parsearMonto('-0', { permitirNegativo: false }), 0);
  assert.equal(Object.is(parsearMonto('-0', { permitirNegativo: true }), -0), false, 'no devuelve -0');
});

test('parsearMonto: acepta números', () => {
  assert.equal(parsearMonto(12.5), 1250);
});

test('formatearNumero y formatearMonto', () => {
  assert.equal(formatearNumero(0), '0,00');
  assert.equal(formatearNumero(5), '0,05');
  assert.equal(formatearNumero(1234567), '12.345,67');
  assert.equal(formatearNumero(100000000), '1.000.000,00');
  assert.equal(formatearMonto(1234567, 'ARS'), '$ 12.345,67');
  assert.equal(formatearMonto(123400, 'USD'), 'US$ 1.234,00');
  assert.equal(formatearMonto(1234567), '$ 12.345,67', 'ARS por defecto');
  assert.equal(formatearMonto(-1200, 'ARS'), '-$ 12,00');
  assert.equal(formatearMonto(-123400, 'USD'), '-US$ 1.234,00');
  assert.equal(formatearNumero(-5), '-0,05');
});

test('formatear y parsear son inversos', () => {
  for (const c of [0, 1, 99, 100, 101, 99999, 100000, 123456789, 999999999999]) {
    assert.equal(parsearMonto(formatearNumero(c)), c, `ida y vuelta de ${c}`);
    assert.equal(parsearMonto(montoAInput(c)), c, `montoAInput de ${c}`);
  }
  assert.equal(parsearMonto(formatearNumero(-12345), { permitirNegativo: true }), -12345);
});

test('montoAInput', () => {
  assert.equal(montoAInput(123456), '1234,56');
  assert.equal(montoAInput(123400), '1234');
  assert.equal(montoAInput(5), '0,05');
  assert.equal(montoAInput(-250), '-2,50');
});

test('formatearTipoCambio y formatearPorcentaje', () => {
  assert.equal(formatearTipoCambio(121550), '1 US$ = $ 1.215,50');
  assert.equal(formatearPorcentaje(0.3456), '34,56 %');
  assert.equal(formatearPorcentaje(-0.05, 1), '-5,0 %');
  assert.equal(formatearPorcentaje(12.5, 0), '1.250 %');
});

test('fechas: hoy y aFechaISO usan el día local', () => {
  assert.equal(aFechaISO(new Date(2026, 11, 8, 23, 59)), '2026-12-08');
  assert.equal(hoy(new Date(2026, 0, 5, 0, 1)), '2026-01-05');
});

test('esFechaISO', () => {
  assert.equal(esFechaISO('2026-12-08'), true);
  assert.equal(esFechaISO('2024-02-29'), true);
  assert.equal(esFechaISO('2026-02-29'), false);
  assert.equal(esFechaISO('2026-13-01'), false);
  assert.equal(esFechaISO('2026-1-1'), false);
  assert.equal(esFechaISO(''), false);
  assert.equal(esFechaISO(null), false);
});

test('diasEntre y sumarDias', () => {
  assert.equal(diasEntre('2026-12-01', '2026-12-08'), 7);
  assert.equal(diasEntre('2026-12-08', '2026-12-01'), -7);
  assert.equal(diasEntre('2025-12-31', '2026-01-01'), 1);
  assert.equal(diasEntre('2024-02-28', '2024-03-01'), 2);
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(sumarDias('2026-03-01', -1), '2026-02-28');
  assert.equal(sumarDias('2026-12-08', 0), '2026-12-08');
});

test('mesDe, nombreMes y formatearFecha', () => {
  assert.equal(mesDe('2026-12-08'), '2026-12');
  assert.equal(nombreMes('2026-12'), 'diciembre 2026');
  assert.equal(nombreMes('2026-03'), 'marzo 2026');
  assert.equal(formatearFecha('2026-12-08'), '8 dic 2026');
});

test('etiquetaDia', () => {
  const h = '2026-12-08'; // martes
  assert.equal(etiquetaDia('2026-12-08', h), 'Hoy');
  assert.equal(etiquetaDia('2026-12-07', h), 'Ayer');
  assert.equal(etiquetaDia('2026-12-05', h), 'sáb 5 dic');
  assert.equal(etiquetaDia('2025-12-05', h), 'vie 5 dic 2025');
});

import { sumarMeses } from '../js/formato.js';
test('sumarMeses cruza años en ambos sentidos', () => {
  assert.equal(sumarMeses('2026-01', -1), '2025-12');
  assert.equal(sumarMeses('2026-12', 1), '2027-01');
  assert.equal(sumarMeses('2026-05', -17), '2024-12');
  assert.equal(sumarMeses('2026-05', 0), '2026-05');
});
