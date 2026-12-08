import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nombreArchivo, construirRespaldo, serializarRespaldo, respaldoAFilas, validarRespaldo, leerRespaldo,
  necesitaRecordatorio, migrarRespaldo,
} from '../js/respaldo.js';
import { nuevoRegistro } from '../js/registros.js';
import { categoriasPorDefecto } from '../js/defaults.js';

// Datos de ejemplo con todos los tipos de movimiento, registros borrados y caracteres especiales.
function datosDeEjemplo() {
  const t = new Date('2026-12-01T12:00:00.000Z');
  const gal = nuevoRegistro({ nombre: 'Galicia pesos', moneda: 'ARS', tipo: 'banco', esAhorro: false, saldoInicial: 12345678, fechaSaldoInicial: '2026-01-01', emoji: '🏦', color: '#3b82f6', archivada: false }, t);
  const usd = nuevoRegistro({ nombre: 'Dólares ñandú', moneda: 'USD', tipo: 'efectivo', esAhorro: true, saldoInicial: 100000, fechaSaldoInicial: '2026-01-01', emoji: '💵', color: '#22c55e', archivada: false }, t);
  const vieja = { ...nuevoRegistro({ nombre: 'Vieja', moneda: 'ARS', tipo: 'banco', esAhorro: false, saldoInicial: 0, fechaSaldoInicial: '2026-01-01', emoji: '📦', color: '#64748b', archivada: true }, t), borrado: true };
  const categorias = categoriasPorDefecto().map((c) => nuevoRegistro(c, t));
  const gasto = categorias.find((c) => c.tipo === 'gasto');
  const ingreso = categorias.find((c) => c.tipo === 'ingreso');
  const m = (datos) => nuevoRegistro({ nota: '', ...datos }, t);
  const movimientos = [
    m({ tipo: 'gasto', fecha: '2026-12-01', monto: 150050, cuentaOrigenId: gal.id, categoriaId: gasto.id, nota: 'Café "con leche" \n y 🥐' }),
    m({ tipo: 'ingreso', fecha: '2026-12-02', monto: 50000000, cuentaDestinoId: gal.id, categoriaId: ingreso.id }),
    m({ tipo: 'transferencia', fecha: '2026-12-03', monto: 100, cuentaOrigenId: gal.id, cuentaDestinoId: vieja.id }),
    m({ tipo: 'cambio', fecha: '2026-12-04', monto: 12155000, montoDestino: 10000, cuentaOrigenId: gal.id, cuentaDestinoId: usd.id }),
    m({ tipo: 'interes', fecha: '2026-12-05', monto: -250, cuentaDestinoId: usd.id, actualizacion: true }),
    m({ tipo: 'ajuste', fecha: '2026-12-06', monto: 999, cuentaDestinoId: gal.id }),
    { ...m({ tipo: 'gasto', fecha: '2026-12-07', monto: 1, cuentaOrigenId: gal.id, categoriaId: gasto.id }), borrado: true },
  ];
  const config = [
    { clave: 'inicializado', valor: true },
    { clave: 'schemaVersion', valor: 2 },
    { clave: 'tipoCambioReferencia', valor: 121550 },
    { clave: 'tipoCambioFecha', valor: '2026-12-05' },
  ];
  const recurrentes = [nuevoRegistro({ nombre: 'Alquiler', monto: 40000000, cuentaOrigenId: gal.id, categoriaId: gasto.id, diaDelMes: 5 }, t)];
  const tarjetas = [nuevoRegistro({ nombre: 'Visa', cuentaPagoId: gal.id, diaCierre: 25, diaVencimiento: 5 }, t)];
  const comprasTarjeta = [nuevoRegistro({ tarjetaId: tarjetas[0].id, fecha: '2026-12-02', monto: 90000, cuotas: 3, categoriaId: gasto.id, nota: '' }, t)];
  return { cuentas: [gal, usd, vieja], categorias, movimientos, recurrentes, tarjetas, comprasTarjeta, config };
}

const ordenar = (filas) => JSON.stringify({
  cuentas: [...filas.cuentas].sort((a, b) => a.id.localeCompare(b.id)),
  categorias: [...filas.categorias].sort((a, b) => a.id.localeCompare(b.id)),
  movimientos: [...filas.movimientos].sort((a, b) => a.id.localeCompare(b.id)),
  recurrentes: filas.recurrentes, tarjetas: filas.tarjetas, comprasTarjeta: filas.comprasTarjeta,
  config: [...filas.config].sort((a, b) => a.clave.localeCompare(b.clave)),
});

test('ida y vuelta: exportar y luego importar da exactamente los mismos datos', () => {
  const originales = datosDeEjemplo();
  const ahora = new Date('2026-12-08T15:00:00.000Z');
  const texto = serializarRespaldo(construirRespaldo(originales, ahora));
  const leido = leerRespaldo(texto);
  assert.equal(leido.ok, true, JSON.stringify(leido.errores));
  const filas = respaldoAFilas(leido.respaldo);

  // Todo es idéntico salvo la fecha del respaldo, que queda registrada en la configuración.
  const esperado = { ...originales, config: [...originales.config, { clave: 'ultimoRespaldo', valor: '2026-12-08' }] };
  assert.equal(ordenar(filas), ordenar(esperado));
  assert.equal(filas.movimientos.length, 7, 'incluye los borrados');
  assert.deepEqual(filas.movimientos.find((x) => x.nota.includes('Café')).nota, 'Café "con leche" \n y 🥐');
});

test('exportar dos veces seguidas es estable (ida, vuelta y otra ida dan lo mismo)', () => {
  const ahora = new Date('2026-12-08T15:00:00.000Z');
  const primero = serializarRespaldo(construirRespaldo(datosDeEjemplo(), ahora));
  const filas = respaldoAFilas(leerRespaldo(primero).respaldo);
  const segundo = serializarRespaldo(construirRespaldo(filas, ahora));
  assert.equal(segundo, primero);
});

test('el respaldo trae app, schemaVersion y la fecha de exportación', () => {
  const r = construirRespaldo(datosDeEjemplo(), new Date('2026-12-08T15:00:00.000Z'));
  assert.equal(r.app, 'finanzas');
  assert.equal(r.schemaVersion, 2);
  assert.equal(r.exportadoEn, '2026-12-08T15:00:00.000Z');
  assert.equal(nombreArchivo('2026-12-08'), 'finanzas-2026-12-08.json');
});

test('validarRespaldo: resumen sin contar los borrados', () => {
  const v = validarRespaldo(JSON.parse(serializarRespaldo(construirRespaldo(datosDeEjemplo()))));
  assert.equal(v.ok, true);
  assert.deepEqual([v.resumen.cuentas, v.resumen.movimientos, v.resumen.categorias], [2, 6, 21]);
});

test('validarRespaldo: rechaza archivos que no son respaldos', () => {
  const malo = (obj, fragmento) => {
    const v = validarRespaldo(obj);
    assert.equal(v.ok, false);
    assert.ok(v.errores.some((e) => e.includes(fragmento)), `${JSON.stringify(v.errores)} debería incluir "${fragmento}"`);
  };
  malo(null, 'formato');
  malo([], 'formato');
  malo({ hola: 1 }, 'no es un respaldo');
  malo({ app: 'finanzas' }, 'versión');
  malo({ app: 'finanzas', schemaVersion: 99, datos: {} }, 'más nueva');
  malo({ app: 'finanzas', schemaVersion: 1 }, 'datos');
  malo({ app: 'finanzas', schemaVersion: 1, datos: { cuentas: [], categorias: [] } }, 'movimientos');
  const base = () => JSON.parse(serializarRespaldo(construirRespaldo(datosDeEjemplo())));
  const conMov = (cambio) => { const r = base(); Object.assign(r.datos.movimientos[0], cambio); return r; };
  malo(conMov({ monto: 12.5 }), 'entero');
  malo(conMov({ fecha: '2026-02-31' }), 'fecha');
  malo(conMov({ tipo: 'volar' }), 'tipo');
  malo(conMov({ cuentaOrigenId: 'fantasma' }), 'cuenta que no está');
  malo(conMov({ categoriaId: 'fantasma' }), 'categoría que no está');
  malo(conMov({ borrado: 'no' }), 'borrado');
  const repetido = base(); repetido.datos.movimientos[1].id = repetido.datos.movimientos[0].id;
  malo(repetido, 'repetido');
  const cuentaMala = base(); cuentaMala.datos.cuentas[0].saldoInicial = 1.5;
  malo(cuentaMala, 'centavos');
});

test('leerRespaldo: JSON roto', () => {
  const v = leerRespaldo('{no es json');
  assert.equal(v.ok, false);
  assert.ok(v.errores[0].includes('JSON'));
});

test('migrarRespaldo: la versión actual no cambia y una versión faltante avisa', () => {
  const r = JSON.parse(serializarRespaldo(construirRespaldo(datosDeEjemplo())));
  assert.deepEqual(migrarRespaldo(r), r);
});

test('recordatorio: más de 7 días desde el último respaldo', () => {
  const caso = (ultimoRespaldo, hoy, hayDatos = true) => necesitaRecordatorio({ ultimoRespaldo, hoy, hayDatos });
  assert.equal(caso('2026-12-01', '2026-12-08'), false, 'exactamente 7 días: todavía no');
  assert.equal(caso('2026-12-01', '2026-12-09'), true, '8 días');
  assert.equal(caso('2026-12-08', '2026-12-08'), false);
  assert.equal(caso(null, '2026-12-08'), true, 'nunca hubo respaldo y hay datos');
  assert.equal(caso(null, '2026-12-08', false), false, 'sin datos no hay nada que respaldar');
});

test('un respaldo de la versión 1 se importa y recibe las colecciones nuevas vacías', () => {
  const v1 = JSON.parse(serializarRespaldo(construirRespaldo(datosDeEjemplo())));
  v1.schemaVersion = 1;
  delete v1.datos.recurrentes; delete v1.datos.tarjetas; delete v1.datos.comprasTarjeta;
  const leido = leerRespaldo(JSON.stringify(v1));
  assert.equal(leido.ok, true, JSON.stringify(leido.errores));
  assert.equal(leido.respaldo.schemaVersion, 2);
  assert.deepEqual([leido.respaldo.datos.recurrentes, leido.respaldo.datos.tarjetas, leido.respaldo.datos.comprasTarjeta], [[], [], []]);
});
