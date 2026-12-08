import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  deltasDeMovimiento, efectoEnCuenta, saldoCuenta, saldosPorCuenta, cuentasActivas,
  totalesPorMoneda, tipoCambioImplicito, convertir, validarMovimiento, diferenciaDeSaldo,
  opcionesDeActualizacion, movimientoDeActualizacion, fechasDeActualizacion,
  rendimientoImplicito, rendimientoUltimasActualizaciones, ultimaCuentaUsada,
  ordenarCategoriasPorUso,
} from '../js/modelo.js';

const cuentas = [
  { id: 'gal', nombre: 'Galicia pesos', moneda: 'ARS', tipo: 'banco', saldoInicial: 100000, fechaSaldoInicial: '2026-01-01' },
  { id: 'efe', nombre: 'Efectivo', moneda: 'ARS', tipo: 'efectivo', saldoInicial: 0 },
  { id: 'usd', nombre: 'Dólares', moneda: 'USD', tipo: 'efectivo', saldoInicial: 50000 },
  { id: 'old', nombre: 'Vieja', moneda: 'ARS', tipo: 'banco', saldoInicial: 999, archivada: true },
];
const categorias = [
  { id: 'comida', nombre: 'Comida', tipo: 'gasto', orden: 1 },
  { id: 'super', nombre: 'Súper', tipo: 'gasto', orden: 2 },
  { id: 'bondi', nombre: 'Transporte', tipo: 'gasto', orden: 3 },
  { id: 'sueldo', nombre: 'Sueldo', tipo: 'ingreso', orden: 1 },
];
const ctx = { cuentas, categorias };

// ---------------------------------------------------------------------------

test('efecto de cada tipo de movimiento en los saldos', () => {
  assert.deepEqual(deltasDeMovimiento({ tipo: 'gasto', cuentaOrigenId: 'gal', monto: 500 }), [['gal', -500]]);
  assert.deepEqual(deltasDeMovimiento({ tipo: 'ingreso', cuentaDestinoId: 'gal', monto: 500 }), [['gal', 500]]);
  assert.deepEqual(
    deltasDeMovimiento({ tipo: 'transferencia', cuentaOrigenId: 'gal', cuentaDestinoId: 'efe', monto: 300 }),
    [['gal', -300], ['efe', 300]],
  );
  assert.deepEqual(
    deltasDeMovimiento({ tipo: 'cambio', cuentaOrigenId: 'gal', cuentaDestinoId: 'usd', monto: 121550, montoDestino: 100 }),
    [['gal', -121550], ['usd', 100]],
  );
  assert.deepEqual(deltasDeMovimiento({ tipo: 'interes', cuentaDestinoId: 'usd', monto: -25 }), [['usd', -25]]);
  assert.deepEqual(deltasDeMovimiento({ tipo: 'ajuste', cuentaDestinoId: 'usd', monto: 25 }), [['usd', 25]]);
  assert.deepEqual(deltasDeMovimiento({ tipo: 'gasto', cuentaOrigenId: 'gal', monto: 500, borrado: true }), []);
});

test('saldoCuenta suma el saldo inicial y los movimientos, ignorando los borrados', () => {
  const movs = [
    { tipo: 'gasto', cuentaOrigenId: 'gal', monto: 1500, fecha: '2026-02-01' },
    { tipo: 'ingreso', cuentaDestinoId: 'gal', monto: 10000, fecha: '2026-02-02' },
    { tipo: 'gasto', cuentaOrigenId: 'gal', monto: 7777, fecha: '2026-02-03', borrado: true },
    { tipo: 'transferencia', cuentaOrigenId: 'gal', cuentaDestinoId: 'efe', monto: 2000, fecha: '2026-02-04' },
    { tipo: 'gasto', cuentaOrigenId: 'efe', monto: 300, fecha: '2026-02-05' },
  ];
  assert.equal(saldoCuenta(cuentas[0], movs), 100000 - 1500 + 10000 - 2000);
  assert.equal(saldoCuenta(cuentas[1], movs), 2000 - 300);
  assert.equal(saldoCuenta(cuentas[2], movs), 50000, 'sin movimientos: saldo inicial');
});

test('saldoCuenta con "hasta" calcula el saldo al final de ese día', () => {
  const movs = [
    { tipo: 'gasto', cuentaOrigenId: 'gal', monto: 1000, fecha: '2026-02-01' },
    { tipo: 'gasto', cuentaOrigenId: 'gal', monto: 2000, fecha: '2026-02-10' },
  ];
  assert.equal(saldoCuenta(cuentas[0], movs, { hasta: '2026-02-01' }), 99000);
  assert.equal(saldoCuenta(cuentas[0], movs, { hasta: '2026-02-09' }), 99000);
  assert.equal(saldoCuenta(cuentas[0], movs, { hasta: '2026-02-10' }), 97000);
  assert.equal(saldoCuenta(cuentas[0], movs, { hasta: '2025-12-31' }), 100000);
});

test('saldosPorCuenta coincide con saldoCuenta para cada cuenta', () => {
  const movs = [
    { tipo: 'cambio', cuentaOrigenId: 'gal', cuentaDestinoId: 'usd', monto: 60000, montoDestino: 50, fecha: '2026-03-01' },
    { tipo: 'interes', cuentaDestinoId: 'usd', monto: 7, fecha: '2026-03-02' },
    { tipo: 'ingreso', cuentaDestinoId: 'efe', monto: 123, fecha: '2026-03-03' },
    { tipo: 'gasto', cuentaOrigenId: 'cuenta-inexistente', monto: 5, fecha: '2026-03-04' },
  ];
  const saldos = saldosPorCuenta(cuentas, movs);
  for (const c of cuentas) assert.equal(saldos[c.id], saldoCuenta(c, movs), c.id);
  assert.equal(saldos.gal, 40000);
  assert.equal(saldos.usd, 50057);
});

test('totalesPorMoneda solo suma cuentas activas', () => {
  const saldos = saldosPorCuenta(cuentas, []);
  assert.deepEqual(totalesPorMoneda(cuentas, saldos), { ARS: 100000, USD: 50000 });
  assert.deepEqual(cuentasActivas(cuentas).map((c) => c.id), ['gal', 'efe', 'usd']);
});

// ---------------------------------------------------------------------------

test('tipo de cambio implícito', () => {
  // Compré US$ 100,00 con $ 121.550,00 → 1 US$ = $ 1.215,50
  assert.equal(tipoCambioImplicito(12155000, 10000, 'ARS'), 121550);
  // Vendí US$ 100,00 y recibí $ 121.550,00: mismo tipo de cambio visto desde el dólar
  assert.equal(tipoCambioImplicito(10000, 12155000, 'USD'), 121550);
  assert.equal(tipoCambioImplicito(0, 100, 'ARS'), null);
  assert.equal(tipoCambioImplicito(100, -1, 'USD'), null);
});

test('convertir entre pesos y dólares', () => {
  assert.equal(convertir(12155000, 'ARS', 121550), 10000); // $ 121.550 a 1.215,50 = US$ 100
  assert.equal(convertir(10000, 'USD', 121550), 12155000); // US$ 100 = $ 121.550
  assert.equal(convertir(100000, 'ARS', 121550), 82); // $ 1.000 → US$ 0,82 (redondeado)
  assert.equal(convertir(100, 'USD', 0), null);
});

// ---------------------------------------------------------------------------

const hoyISO = '2026-12-08';
const base = (extra) => ({ fecha: hoyISO, nota: '', ...extra });

test('validarMovimiento: movimientos válidos', () => {
  const validos = [
    base({ tipo: 'gasto', cuentaOrigenId: 'gal', monto: 100, categoriaId: 'comida' }),
    base({ tipo: 'ingreso', cuentaDestinoId: 'gal', monto: 100, categoriaId: 'sueldo' }),
    base({ tipo: 'transferencia', cuentaOrigenId: 'gal', cuentaDestinoId: 'efe', monto: 100 }),
    base({ tipo: 'cambio', cuentaOrigenId: 'gal', cuentaDestinoId: 'usd', monto: 121550, montoDestino: 100 }),
    base({ tipo: 'interes', cuentaDestinoId: 'gal', monto: -50 }),
    base({ tipo: 'ajuste', cuentaDestinoId: 'gal', monto: 50 }),
    base({ tipo: 'interes', cuentaDestinoId: 'gal', monto: 0, actualizacion: true }),
  ];
  for (const m of validos) assert.deepEqual(validarMovimiento(m, ctx), [], m.tipo);
});

test('validarMovimiento: errores', () => {
  const hay = (mov, fragmento) => {
    const errores = validarMovimiento(mov, ctx);
    assert.ok(errores.some((e) => e.includes(fragmento)), `${JSON.stringify(errores)} debería incluir "${fragmento}"`);
  };
  hay({ tipo: 'volar' }, 'tipo');
  hay(base({ tipo: 'gasto', cuentaOrigenId: 'gal', monto: 0, categoriaId: 'comida' }), 'mayor a cero');
  hay(base({ tipo: 'gasto', cuentaOrigenId: 'gal', monto: 10.5, categoriaId: 'comida' }), 'mayor a cero');
  hay(base({ tipo: 'gasto', cuentaOrigenId: 'gal', monto: -5, categoriaId: 'comida' }), 'mayor a cero');
  hay(base({ tipo: 'gasto', monto: 5, categoriaId: 'comida' }), 'cuenta de origen');
  hay(base({ tipo: 'gasto', cuentaOrigenId: 'gal', monto: 5 }), 'categoría');
  hay(base({ tipo: 'gasto', cuentaOrigenId: 'gal', monto: 5, categoriaId: 'sueldo' }), 'de gasto');
  hay(base({ tipo: 'ingreso', cuentaDestinoId: 'gal', monto: 5, categoriaId: 'comida' }), 'de ingreso');
  hay(base({ tipo: 'gasto', cuentaOrigenId: 'gal', monto: 5, categoriaId: 'comida', fecha: '2026-02-30' }), 'fecha');
  hay(base({ tipo: 'transferencia', cuentaOrigenId: 'gal', cuentaDestinoId: 'gal', monto: 5 }), 'la misma');
  hay(base({ tipo: 'transferencia', cuentaOrigenId: 'gal', cuentaDestinoId: 'usd', monto: 5 }), 'misma moneda');
  hay(base({ tipo: 'cambio', cuentaOrigenId: 'gal', cuentaDestinoId: 'efe', monto: 5, montoDestino: 5 }), 'pesos y otra en dólares');
  hay(base({ tipo: 'cambio', cuentaOrigenId: 'gal', cuentaDestinoId: 'usd', monto: 5 }), 'monto que entra');
  hay(base({ tipo: 'interes', cuentaDestinoId: 'gal', monto: 0 }), 'cero');
  hay(base({ tipo: 'ajuste', cuentaDestinoId: 'fantasma', monto: 3 }), 'cuenta de destino');
});

test('validarMovimiento: no acepta cuentas o categorías borradas', () => {
  const conBorradas = {
    cuentas: [...cuentas, { id: 'x', moneda: 'ARS', borrado: true }],
    categorias: [...categorias, { id: 'cx', tipo: 'gasto', borrado: true }],
  };
  assert.ok(validarMovimiento(base({ tipo: 'gasto', cuentaOrigenId: 'x', monto: 5, categoriaId: 'comida' }), conBorradas).length > 0);
  assert.ok(validarMovimiento(base({ tipo: 'gasto', cuentaOrigenId: 'gal', monto: 5, categoriaId: 'cx' }), conBorradas).length > 0);
});

// ---------------------------------------------------------------------------

test('actualizar saldo: diferencia y opciones', () => {
  assert.equal(diferenciaDeSaldo(1000000, 1012345), 12345);
  assert.equal(diferenciaDeSaldo(1000000, 990000), -10000);

  const positiva = opcionesDeActualizacion(500);
  assert.equal(positiva.sugerida, 'interes');
  assert.deepEqual(positiva.opciones, ['interes', 'ajuste']);
  assert.equal(positiva.preguntar, false);

  const negativa = opcionesDeActualizacion(-500);
  assert.equal(negativa.sugerida, null);
  assert.deepEqual(negativa.opciones, ['interes', 'ajuste', 'gasto']);
  assert.equal(negativa.preguntar, true);

  assert.deepEqual(opcionesDeActualizacion(0).opciones, []);
});

test('actualizar saldo: movimiento resultante', () => {
  const f = '2026-12-08';
  assert.deepEqual(
    movimientoDeActualizacion({ cuentaId: 'gal', diferencia: 500, como: 'interes', fecha: f }),
    { tipo: 'interes', fecha: f, cuentaDestinoId: 'gal', monto: 500, nota: '', actualizacion: true },
  );
  assert.equal(movimientoDeActualizacion({ cuentaId: 'gal', diferencia: 500, como: 'ajuste', fecha: f }).tipo, 'ajuste');
  const perdida = movimientoDeActualizacion({ cuentaId: 'gal', diferencia: -500, como: 'interes', fecha: f });
  assert.equal(perdida.monto, -500);
  const gasto = movimientoDeActualizacion({ cuentaId: 'gal', diferencia: -500, como: 'gasto', fecha: f, categoriaId: 'comida', nota: 'cena' });
  assert.deepEqual(gasto, {
    tipo: 'gasto', fecha: f, cuentaOrigenId: 'gal', monto: 500, categoriaId: 'comida', nota: 'cena', actualizacion: true,
  });
  const sinDiferencia = movimientoDeActualizacion({ cuentaId: 'gal', diferencia: 0, como: 'interes', fecha: f });
  assert.equal(sinDiferencia.monto, 0);
  assert.equal(sinDiferencia.actualizacion, true);
  assert.deepEqual(validarMovimiento(sinDiferencia, ctx), []);
  assert.deepEqual(validarMovimiento(gasto, ctx), []);

  assert.throws(() => movimientoDeActualizacion({ cuentaId: 'gal', diferencia: 500, como: 'gasto', fecha: f }));
  assert.throws(() => movimientoDeActualizacion({ cuentaId: 'gal', diferencia: 500, como: 'otra', fecha: f }));
  assert.throws(() => movimientoDeActualizacion({ cuentaId: 'gal', diferencia: 1.5, como: 'interes', fecha: f }));
});

test('actualizar saldo: la actualización lleva el saldo registrado al saldo real', () => {
  const cuenta = { id: 'bal', moneda: 'ARS', saldoInicial: 5000000 };
  const movs = [{ tipo: 'gasto', cuentaOrigenId: 'bal', monto: 100000, fecha: '2026-12-01' }];
  const saldoReal = 4950000 + 8123;
  const dif = diferenciaDeSaldo(saldoCuenta(cuenta, movs), saldoReal);
  const mov = movimientoDeActualizacion({ cuentaId: 'bal', diferencia: dif, como: 'interes', fecha: '2026-12-08' });
  assert.equal(saldoCuenta(cuenta, [...movs, mov]), saldoReal);
});

test('fechasDeActualizacion: únicas, ordenadas, solo de esa cuenta y sin borradas', () => {
  const movs = [
    { tipo: 'interes', cuentaDestinoId: 'a', monto: 1, fecha: '2026-11-30', actualizacion: true },
    { tipo: 'interes', cuentaDestinoId: 'a', monto: 1, fecha: '2026-11-01', actualizacion: true },
    { tipo: 'ajuste', cuentaDestinoId: 'a', monto: 1, fecha: '2026-11-01', actualizacion: true },
    { tipo: 'interes', cuentaDestinoId: 'a', monto: 1, fecha: '2026-11-15' }, // no es actualización
    { tipo: 'interes', cuentaDestinoId: 'b', monto: 1, fecha: '2026-11-20', actualizacion: true },
    { tipo: 'interes', cuentaDestinoId: 'a', monto: 1, fecha: '2026-11-25', actualizacion: true, borrado: true },
    { tipo: 'gasto', cuentaOrigenId: 'a', monto: 1, fecha: '2026-11-10', actualizacion: true },
  ];
  assert.deepEqual(fechasDeActualizacion('a', movs), ['2026-11-01', '2026-11-10', '2026-11-30']);
});

// ---------------------------------------------------------------------------

test('rendimiento implícito: caso simple sin aportes', () => {
  // $ 100.000,00 durante 30 días con $ 1.000,00 de interés → 1 % en 30 días.
  const cuenta = { id: 'inv', moneda: 'ARS', saldoInicial: 10000000 };
  const movs = [{ tipo: 'interes', cuentaDestinoId: 'inv', monto: 100000, fecha: '2026-12-01' }];
  const r = rendimientoImplicito(cuenta, movs, { desde: '2026-11-01', hasta: '2026-12-01' });
  assert.equal(r.dias, 30);
  assert.equal(r.rendimiento, 100000);
  assert.equal(r.capitalPromedio, 10000000);
  assert.ok(Math.abs(r.tasaPeriodo - 0.01) < 1e-12);
  assert.ok(Math.abs(r.tna - (0.01 * 365) / 30) < 1e-12);
  assert.ok(Math.abs(r.tea - (Math.pow(1.01, 365 / 30) - 1)) < 1e-12);
});

test('rendimiento implícito: los aportes se ponderan por los días que estuvieron', () => {
  // Aporte de $ 50.000 a mitad de período (día 15 de 30): capital promedio = 100.000 + 50.000 × 0,5.
  const cuenta = { id: 'inv', moneda: 'ARS', saldoInicial: 10000000 };
  const movs = [
    { tipo: 'ingreso', cuentaDestinoId: 'inv', monto: 5000000, fecha: '2026-11-16', categoriaId: 'sueldo' },
    { tipo: 'interes', cuentaDestinoId: 'inv', monto: 125000, fecha: '2026-12-01' },
  ];
  const r = rendimientoImplicito(cuenta, movs, { desde: '2026-11-01', hasta: '2026-12-01' });
  assert.equal(r.capitalPromedio, 12500000);
  assert.ok(Math.abs(r.tasaPeriodo - 0.01) < 1e-12);
});

test('rendimiento implícito: movimientos fuera del período y retiros', () => {
  const cuenta = { id: 'inv', moneda: 'ARS', saldoInicial: 0 };
  const movs = [
    { tipo: 'ingreso', cuentaDestinoId: 'inv', monto: 20000000, fecha: '2026-10-01', categoriaId: 'sueldo' }, // antes: ya está en el saldo inicial del período
    { tipo: 'gasto', cuentaOrigenId: 'inv', monto: 10000000, fecha: '2026-11-11', categoriaId: 'comida' }, // retiro a los 10 días de 20
    { tipo: 'interes', cuentaDestinoId: 'inv', monto: 150000, fecha: '2026-11-21' },
    { tipo: 'interes', cuentaDestinoId: 'inv', monto: 999999, fecha: '2026-12-15' }, // después: se ignora
  ];
  const r = rendimientoImplicito(cuenta, movs, { desde: '2026-11-01', hasta: '2026-11-21' });
  assert.equal(r.dias, 20);
  // capital = 200.000 − 100.000 × (20 − 10) / 20 = 150.000
  assert.equal(r.capitalPromedio, 15000000);
  assert.ok(Math.abs(r.tasaPeriodo - 0.01) < 1e-12);
  assert.equal(r.rendimiento, 150000);
});

test('rendimiento implícito: pérdidas dan tasa negativa y casos no calculables dan null', () => {
  const cuenta = { id: 'inv', moneda: 'ARS', saldoInicial: 10000000 };
  const perdida = [{ tipo: 'interes', cuentaDestinoId: 'inv', monto: -50000, fecha: '2026-11-11' }];
  assert.ok(rendimientoImplicito(cuenta, perdida, { desde: '2026-11-01', hasta: '2026-11-11' }).tna < 0);
  assert.equal(rendimientoImplicito(cuenta, [], { desde: '2026-11-01', hasta: '2026-11-01' }), null, 'cero días');
  assert.equal(rendimientoImplicito(cuenta, [], { desde: '2026-11-05', hasta: '2026-11-01' }), null, 'período invertido');
  assert.equal(rendimientoImplicito({ id: 'v', saldoInicial: 0 }, [], { desde: '2026-11-01', hasta: '2026-11-11' }), null, 'sin capital');
});

test('rendimiento entre las dos últimas actualizaciones de saldo', () => {
  const cuenta = { id: 'bal', moneda: 'ARS', saldoInicial: 10000000 };
  const actualizar = (fecha, dif) => movimientoDeActualizacion({ cuentaId: 'bal', diferencia: dif, como: 'interes', fecha });
  const movs = [actualizar('2026-10-01', 0), actualizar('2026-11-01', 80000), actualizar('2026-12-01', 100000)];
  const r = rendimientoUltimasActualizaciones(cuenta, movs);
  assert.equal(r.desde, '2026-11-01');
  assert.equal(r.hasta, '2026-12-01');
  // base = saldo al 1/11 = 100.800,00 → 1.000 / 100.800 en 30 días
  assert.ok(Math.abs(r.tasaPeriodo - 100000 / 10080000) < 1e-12);
  assert.equal(rendimientoUltimasActualizaciones(cuenta, movs.slice(0, 1)), null, 'con una sola actualización no hay período');
});

// ---------------------------------------------------------------------------

test('ultimaCuentaUsada', () => {
  const movs = [
    { tipo: 'gasto', cuentaOrigenId: 'gal', creadoEn: '2026-12-01T10:00:00Z' },
    { tipo: 'gasto', cuentaOrigenId: 'efe', creadoEn: '2026-12-05T10:00:00Z' },
    { tipo: 'gasto', cuentaOrigenId: 'gal', creadoEn: '2026-12-07T10:00:00Z', borrado: true },
    { tipo: 'ingreso', cuentaDestinoId: 'gal', creadoEn: '2026-12-03T10:00:00Z' },
    { tipo: 'gasto', cuentaOrigenId: 'old', creadoEn: '2026-12-08T10:00:00Z' }, // archivada
  ];
  assert.equal(ultimaCuentaUsada('gasto', movs, cuentas), 'efe');
  assert.equal(ultimaCuentaUsada('ingreso', movs, cuentas), 'gal');
  assert.equal(ultimaCuentaUsada('transferencia', movs, cuentas), null);
});

test('ordenarCategoriasPorUso: frecuentes primero, luego recientes, luego el orden fijo', () => {
  const movs = [
    { tipo: 'gasto', categoriaId: 'super', fecha: '2026-12-01' },
    { tipo: 'gasto', categoriaId: 'super', fecha: '2026-12-02' },
    { tipo: 'gasto', categoriaId: 'bondi', fecha: '2026-12-05' },
    { tipo: 'gasto', categoriaId: 'comida', fecha: '2026-01-01' }, // fuera de los últimos 90 días
    { tipo: 'gasto', categoriaId: 'bondi', fecha: '2026-12-06', borrado: true },
  ];
  const ids = (cs) => cs.map((c) => c.id);
  assert.deepEqual(ids(ordenarCategoriasPorUso(categorias, movs, 'gasto', { hoy: '2026-12-08' })), ['super', 'bondi', 'comida']);
  assert.deepEqual(ids(ordenarCategoriasPorUso(categorias, [], 'gasto', { hoy: '2026-12-08' })), ['comida', 'super', 'bondi']);
  assert.deepEqual(ids(ordenarCategoriasPorUso(categorias, movs, 'ingreso', { hoy: '2026-12-08' })), ['sueldo']);
});

test('ordenarCategoriasPorUso: omite archivadas y borradas', () => {
  const cats = [
    { id: 'a', nombre: 'A', tipo: 'gasto', orden: 1, archivada: true },
    { id: 'b', nombre: 'B', tipo: 'gasto', orden: 2, borrado: true },
    { id: 'c', nombre: 'C', tipo: 'gasto', orden: 3 },
  ];
  assert.deepEqual(ordenarCategoriasPorUso(cats, [], 'gasto').map((c) => c.id), ['c']);
});

// ---------------------------------------------------------------------------
// Cuentas y categorías
// ---------------------------------------------------------------------------

import {
  normalizarEmoji, movimientosDeCuenta, movimientosDeCategoria, categoriasParaReasignar,
  validarCuenta, validarCategoria,
} from '../js/modelo.js';

test('normalizarEmoji se queda con el primer emoji', () => {
  assert.equal(normalizarEmoji('🍔'), '🍔');
  assert.equal(normalizarEmoji('  🍔 hamburguesa'), '🍔');
  assert.equal(normalizarEmoji('👨‍👩‍👧 familia'), '👨‍👩‍👧', 'emoji compuesto');
  assert.equal(normalizarEmoji('🛠️'), '🛠️', 'con selector de variación');
  assert.equal(normalizarEmoji('🇦🇷'), '🇦🇷', 'bandera');
  assert.equal(normalizarEmoji(''), '');
  assert.equal(normalizarEmoji(null), '');
});

const cuentaOk = {
  nombre: 'Brubank', moneda: 'ARS', tipo: 'billetera', saldoInicial: 0,
  fechaSaldoInicial: '2026-12-08', emoji: '🏦', color: '#3b82f6', esAhorro: false,
};

test('validarCuenta: cuenta válida', () => {
  assert.deepEqual(validarCuenta(cuentaOk, { cuentas }), []);
  assert.deepEqual(validarCuenta({ ...cuentaOk, saldoInicial: -5000 }, { cuentas }), [], 'se permite saldo negativo');
});

test('validarCuenta: errores', () => {
  const hay = (datos, fragmento, extra = {}) => {
    const errores = validarCuenta({ ...cuentaOk, ...datos }, { cuentas, ...extra });
    assert.ok(errores.some((e) => e.includes(fragmento)), `${JSON.stringify(errores)} debería incluir "${fragmento}"`);
  };
  hay({ nombre: '   ' }, 'nombre');
  hay({ nombre: 'x'.repeat(41) }, 'largo');
  hay({ nombre: 'galicia PESOS' }, 'Ya tenés', {});
  hay({ moneda: 'EUR' }, 'moneda');
  hay({ tipo: 'caja' }, 'tipo');
  hay({ saldoInicial: 1.5 }, 'saldo inicial');
  hay({ saldoInicial: null }, 'saldo inicial');
  hay({ fechaSaldoInicial: '2026-02-31' }, 'fecha');
  hay({ emoji: '' }, 'emoji');
  hay({ color: 'rojo' }, 'color');
});

test('validarCuenta: editar la misma cuenta no choca con su propio nombre', () => {
  assert.deepEqual(validarCuenta({ ...cuentaOk, nombre: 'Galicia pesos' }, { cuentas, idActual: 'gal' }), []);
  const conBorrada = [...cuentas, { id: 'z', nombre: 'Brubank', moneda: 'ARS', borrado: true }];
  assert.deepEqual(validarCuenta(cuentaOk, { cuentas: conBorrada }), [], 'una cuenta borrada no bloquea el nombre');
});

test('validarCuenta: no se cambia la moneda si hay movimientos', () => {
  const movs = [{ tipo: 'gasto', cuentaOrigenId: 'gal', monto: 5, fecha: '2026-01-01' }];
  const datos = { ...cuentaOk, nombre: 'Galicia pesos', moneda: 'USD' };
  assert.ok(validarCuenta(datos, { cuentas, movimientos: movs, idActual: 'gal' }).some((e) => e.includes('moneda')));
  assert.deepEqual(validarCuenta(datos, { cuentas, movimientos: [], idActual: 'gal' }), [], 'sin movimientos se puede');
  const borrados = [{ ...movs[0], borrado: true }];
  assert.deepEqual(validarCuenta(datos, { cuentas, movimientos: borrados, idActual: 'gal' }), [], 'los borrados no cuentan');
});

test('validarCategoria', () => {
  const ok = { nombre: 'Café', tipo: 'gasto', emoji: '☕', color: '#a855f7' };
  assert.deepEqual(validarCategoria(ok, { categorias }), []);
  const hay = (datos, fragmento, extra = {}) => {
    const errores = validarCategoria({ ...ok, ...datos }, { categorias, ...extra });
    assert.ok(errores.some((e) => e.includes(fragmento)), `${JSON.stringify(errores)} debería incluir "${fragmento}"`);
  };
  hay({ nombre: '' }, 'nombre');
  hay({ nombre: 'x'.repeat(31) }, 'largo');
  hay({ nombre: 'comida' }, 'Ya tenés');
  hay({ tipo: 'otro' }, 'gasto o de ingreso');
  hay({ emoji: '' }, 'emoji');
  hay({ color: '#12' }, 'color');
  hay({ tipo: 'ingreso', nombre: 'Sueldo' }, 'Ya tenés');
  hay({ tipo: 'ingreso', nombre: 'Comida' , }, 'tipo', { idActual: 'comida' });
  // El mismo nombre en otro tipo está permitido.
  assert.deepEqual(validarCategoria({ ...ok, tipo: 'ingreso', nombre: 'Comida' }, { categorias }), []);
  // Editar sin cambiar el nombre.
  assert.deepEqual(validarCategoria({ ...ok, nombre: 'Comida' }, { categorias, idActual: 'comida' }), []);
});

test('movimientos por cuenta / categoría y categorías para reasignar', () => {
  const movs = [
    { id: '1', tipo: 'gasto', cuentaOrigenId: 'gal', categoriaId: 'comida' },
    { id: '2', tipo: 'transferencia', cuentaOrigenId: 'efe', cuentaDestinoId: 'gal' },
    { id: '3', tipo: 'gasto', cuentaOrigenId: 'gal', categoriaId: 'comida', borrado: true },
    { id: '4', tipo: 'ingreso', cuentaDestinoId: 'efe', categoriaId: 'sueldo' },
  ];
  assert.deepEqual(movimientosDeCuenta(movs, 'gal').map((m) => m.id), ['1', '2']);
  assert.deepEqual(movimientosDeCategoria(movs, 'comida').map((m) => m.id), ['1']);
  const cats = [...categorias, { id: 'arch', nombre: 'Vieja', tipo: 'gasto', archivada: true }];
  assert.deepEqual(categoriasParaReasignar(cats, categorias[0]).map((c) => c.id), ['super', 'bondi']);
});

import { ordenarRecientesPrimero } from '../js/modelo.js';

test('ordenarRecientesPrimero: por fecha, luego por creación, sin borrados', () => {
  const movs = [
    { id: 'a', fecha: '2026-12-01', creadoEn: '2026-12-01T10:00:00Z' },
    { id: 'b', fecha: '2026-12-05', creadoEn: '2026-12-05T09:00:00Z' },
    { id: 'c', fecha: '2026-12-05', creadoEn: '2026-12-05T11:00:00Z' },
    { id: 'd', fecha: '2026-12-07', creadoEn: '2026-12-07T08:00:00Z', borrado: true },
    { id: 'e', fecha: '2026-11-30', creadoEn: '2026-12-08T08:00:00Z' }, // cargado después pero de una fecha vieja
  ];
  assert.deepEqual(ordenarRecientesPrimero(movs).map((m) => m.id), ['c', 'b', 'a', 'e']);
  assert.equal(movs.length, 5, 'no modifica el array original');
});

import {
  normalizarTexto, filtrarMovimientos, agruparPorDia, mesesConMovimientos, resumenDeMovimientos,
} from '../js/modelo.js';

const lista = [
  { id: '1', tipo: 'gasto', cuentaOrigenId: 'gal', categoriaId: 'comida', monto: 1000, fecha: '2026-12-08', creadoEn: '2026-12-08T10:00:00Z', nota: 'Almuerzo con María' },
  { id: '2', tipo: 'gasto', cuentaOrigenId: 'efe', categoriaId: 'super', monto: 3000, fecha: '2026-12-08', creadoEn: '2026-12-08T12:00:00Z', nota: '' },
  { id: '3', tipo: 'ingreso', cuentaDestinoId: 'gal', categoriaId: 'sueldo', monto: 50000, fecha: '2026-12-01', creadoEn: '2026-12-01T09:00:00Z', nota: 'Sueldo diciembre' },
  { id: '4', tipo: 'transferencia', cuentaOrigenId: 'gal', cuentaDestinoId: 'efe', monto: 2000, fecha: '2026-11-20', creadoEn: '2026-11-20T09:00:00Z' },
  { id: '5', tipo: 'gasto', cuentaOrigenId: 'usd', categoriaId: 'comida', monto: 500, fecha: '2026-11-15', creadoEn: '2026-11-15T09:00:00Z', nota: 'cena en NY' },
  { id: '6', tipo: 'gasto', cuentaOrigenId: 'gal', categoriaId: 'comida', monto: 9999, fecha: '2026-12-08', creadoEn: '2026-12-08T13:00:00Z', borrado: true },
];
const ids = (ms) => ms.map((m) => m.id);

test('normalizarTexto ignora mayúsculas y tildes', () => {
  assert.equal(normalizarTexto('María PÉREZ'), 'maria perez');
  assert.equal(normalizarTexto(null), '');
});

test('filtrarMovimientos: sin filtros devuelve todo ordenado y sin borrados', () => {
  assert.deepEqual(ids(filtrarMovimientos(lista)), ['2', '1', '3', '4', '5']);
});

test('filtrarMovimientos: por cuenta, categoría, tipo, mes y texto', () => {
  assert.deepEqual(ids(filtrarMovimientos(lista, { cuentaId: 'gal' })), ['1', '3', '4'], 'origen o destino');
  assert.deepEqual(ids(filtrarMovimientos(lista, { cuentaId: 'efe' })), ['2', '4']);
  assert.deepEqual(ids(filtrarMovimientos(lista, { categoriaId: 'comida' })), ['1', '5']);
  assert.deepEqual(ids(filtrarMovimientos(lista, { tipo: 'gasto' })), ['2', '1', '5']);
  assert.deepEqual(ids(filtrarMovimientos(lista, { mes: '2026-11' })), ['4', '5']);
  assert.deepEqual(ids(filtrarMovimientos(lista, { texto: 'maria' })), ['1'], 'sin tildes');
  assert.deepEqual(ids(filtrarMovimientos(lista, { texto: '  SUELDO ' })), ['3']);
  assert.deepEqual(ids(filtrarMovimientos(lista, { tipo: 'gasto', mes: '2026-12', cuentaId: 'gal' })), ['1'], 'combinados');
  assert.deepEqual(ids(filtrarMovimientos(lista, { texto: 'zzz' })), []);
});

test('agruparPorDia respeta el orden', () => {
  const grupos = agruparPorDia(filtrarMovimientos(lista));
  assert.deepEqual(grupos.map((g) => [g.fecha, ids(g.movimientos)]), [
    ['2026-12-08', ['2', '1']], ['2026-12-01', ['3']], ['2026-11-20', ['4']], ['2026-11-15', ['5']],
  ]);
  assert.deepEqual(agruparPorDia([]), []);
});

test('mesesConMovimientos', () => {
  assert.deepEqual(mesesConMovimientos(lista), ['2026-12', '2026-11']);
});

test('resumenDeMovimientos suma gastos e ingresos por moneda', () => {
  const r = resumenDeMovimientos(lista, cuentas);
  assert.deepEqual(r.ARS, { gastos: 4000, ingresos: 50000 });
  assert.deepEqual(r.USD, { gastos: 500, ingresos: 0 });
});

import { cuentasDeAhorro, totalAhorroConvertido, interesesPorCuenta, serieAhorro } from '../js/modelo.js';

test('cuentasDeAhorro: activas con esAhorro', () => {
  const cs = [
    { id: 'a', esAhorro: true }, { id: 'b', esAhorro: false }, { id: 'c', esAhorro: true, archivada: true }, { id: 'd', esAhorro: true, borrado: true },
  ];
  assert.deepEqual(cuentasDeAhorro(cs).map((c) => c.id), ['a']);
});

test('totalAhorroConvertido con el tipo de cambio de referencia', () => {
  // $ 100.000,00 y US$ 50,00 a $ 1.000,00 por dólar
  const t = totalAhorroConvertido({ ARS: 10000000, USD: 5000 }, 100000);
  assert.deepEqual(t, { ars: 10000000 + 5000000, usd: 5000 + 10000 });
  assert.equal(totalAhorroConvertido({ ARS: 1, USD: 1 }, null), null);
  assert.equal(totalAhorroConvertido({ ARS: 1, USD: 1 }, 0), null);
});

test('interesesPorCuenta: por mes y total, con pérdidas y sin ceros ni borrados', () => {
  const cs = [{ id: 'bal' }, { id: 'otra' }];
  const movs = [
    { tipo: 'interes', cuentaDestinoId: 'bal', monto: 1000, fecha: '2026-11-10' },
    { tipo: 'interes', cuentaDestinoId: 'bal', monto: 500, fecha: '2026-11-25' },
    { tipo: 'interes', cuentaDestinoId: 'bal', monto: -200, fecha: '2026-12-01' },
    { tipo: 'interes', cuentaDestinoId: 'bal', monto: 0, fecha: '2026-12-02', actualizacion: true },
    { tipo: 'interes', cuentaDestinoId: 'bal', monto: 999, fecha: '2026-12-03', borrado: true },
    { tipo: 'ajuste', cuentaDestinoId: 'bal', monto: 7777, fecha: '2026-12-04' },
    { tipo: 'interes', cuentaDestinoId: 'otra', monto: 5, fecha: '2026-12-05' },
  ];
  const [bal, otra] = interesesPorCuenta(movs, cs);
  assert.deepEqual(bal.porMes, [{ mes: '2026-12', monto: -200 }, { mes: '2026-11', monto: 1500 }]);
  assert.equal(bal.total, 1300);
  assert.equal(otra.total, 5);
});

test('serieAhorro: evolución del total con un punto por día con cambios', () => {
  const cs = [
    { id: 'a', moneda: 'ARS', saldoInicial: 100000, fechaSaldoInicial: '2026-10-01' },
    { id: 'u', moneda: 'USD', saldoInicial: 0, fechaSaldoInicial: '2026-10-01' },
  ];
  const movs = [
    { tipo: 'cambio', cuentaOrigenId: 'a', cuentaDestinoId: 'u', monto: 50000, montoDestino: 50, fecha: '2026-11-01' },
    { tipo: 'interes', cuentaDestinoId: 'a', monto: 1000, fecha: '2026-11-15' },
    { tipo: 'gasto', cuentaOrigenId: 'fuera', monto: 123, fecha: '2026-11-16' }, // otra cuenta: no cuenta
    { tipo: 'ingreso', cuentaDestinoId: 'a', monto: 999999, fecha: '2027-01-01' }, // futuro: no cuenta
  ];
  // En ARS con 1 US$ = $ 1.000,00 (100000 centavos): 50 centavos de USD (US$ 0,50) = 500 centavos de peso
  const enArs = serieAhorro(cs, movs, { moneda: 'ARS', tipoCambio: 100000, hasta: '2026-12-08' });
  assert.deepEqual(enArs, [
    { fecha: '2026-10-01', total: 100000 },
    { fecha: '2026-11-01', total: 50000 + 50000 }, // 50.000 ARS + US$ 0,50 → 50.000 ARS
    { fecha: '2026-11-15', total: 51000 + 50000 },
    { fecha: '2026-12-08', total: 51000 + 50000 },
  ]);
  const enUsd = serieAhorro(cs, movs, { moneda: 'USD', tipoCambio: 100000, hasta: '2026-12-08' });
  assert.equal(enUsd[0].total, 100); // $ 1.000,00 / $ 1.000,00 por dólar = US$ 1,00 = 100 centavos
  assert.equal(serieAhorro(cs, movs, { moneda: 'ARS', hasta: '2026-12-08' }), null, 'sin tipo de cambio no se puede combinar');
  assert.deepEqual(serieAhorro([cs[0]], [], { moneda: 'ARS', hasta: '2026-12-08' }), [
    { fecha: '2026-10-01', total: 100000 }, { fecha: '2026-12-08', total: 100000 },
  ], 'una sola moneda no necesita tipo de cambio');
  assert.deepEqual(serieAhorro([], movs, { moneda: 'ARS', hasta: '2026-12-08' }), []);
});
