// Lógica pura del dominio: saldos, cambios de moneda, validaciones, intereses.
// Sin DOM y sin acceso a la base: recibe arrays de registros y devuelve resultados.
//
// Convenciones de los movimientos (ver CLAUDE.md sección 3):
//  - gasto:         sale `monto` de cuentaOrigenId.
//  - ingreso:       entra `monto` a cuentaDestinoId.
//  - transferencia: sale `monto` de cuentaOrigenId y entra a cuentaDestinoId (misma moneda).
//  - cambio:        sale `monto` de cuentaOrigenId y entra `montoDestino` a cuentaDestinoId.
//  - interes:       `monto` (puede ser negativo) se suma a cuentaDestinoId.
//  - ajuste:        igual que interes, pero no cuenta como rendimiento.
//  - actualizacion: marca opcional (true) en los movimientos creados desde "Actualizar saldo".
//                   Permite saber en qué fechas se actualizó el saldo de una cuenta (y por lo
//                   tanto calcular el rendimiento implícito entre dos actualizaciones).
// Los saldos nunca se guardan: siempre se calculan acá.

import { diasEntre, esFechaISO, sumarDias, sumarMeses } from './formato.js';

export const MONEDAS = ['ARS', 'USD'];
export const TIPOS_MOVIMIENTO = ['gasto', 'ingreso', 'transferencia', 'cambio', 'interes', 'ajuste'];

// ---------------------------------------------------------------------------
// Saldos
// ---------------------------------------------------------------------------

/** Cambios que produce un movimiento sobre los saldos: [[cuentaId, delta], ...]. */
export function deltasDeMovimiento(mov) {
  if (mov.borrado) return [];
  switch (mov.tipo) {
    case 'gasto':
      return [[mov.cuentaOrigenId, -mov.monto]];
    case 'ingreso':
      return [[mov.cuentaDestinoId, mov.monto]];
    case 'transferencia':
      return [[mov.cuentaOrigenId, -mov.monto], [mov.cuentaDestinoId, mov.monto]];
    case 'cambio':
      return [[mov.cuentaOrigenId, -mov.monto], [mov.cuentaDestinoId, mov.montoDestino]];
    case 'interes':
    case 'ajuste':
      return [[mov.cuentaDestinoId, mov.monto]];
    default:
      return [];
  }
}

/** Cuánto cambia el saldo de una cuenta por un movimiento. */
export function efectoEnCuenta(mov, cuentaId) {
  let total = 0;
  for (const [id, delta] of deltasDeMovimiento(mov)) {
    if (id === cuentaId) total += delta;
  }
  return total;
}

/**
 * Saldo de una cuenta = saldoInicial + efecto de todos sus movimientos (no borrados).
 * Con { hasta: 'AAAA-MM-DD' } se calcula el saldo al final de ese día.
 */
export function saldoCuenta(cuenta, movimientos, { hasta } = {}) {
  let saldo = cuenta.saldoInicial ?? 0;
  for (const mov of movimientos) {
    if (hasta && mov.fecha > hasta) continue;
    saldo += efectoEnCuenta(mov, cuenta.id);
  }
  return saldo;
}

/** Saldos de todas las cuentas en una sola pasada: { [cuentaId]: centavos }. */
export function saldosPorCuenta(cuentas, movimientos) {
  const saldos = {};
  for (const c of cuentas) saldos[c.id] = c.saldoInicial ?? 0;
  for (const mov of movimientos) {
    for (const [id, delta] of deltasDeMovimiento(mov)) {
      if (id in saldos) saldos[id] += delta;
    }
  }
  return saldos;
}

/** Cuentas que se muestran y se ofrecen en los selectores. */
export function cuentasActivas(cuentas) {
  return cuentas.filter((c) => !c.borrado && !c.archivada);
}

/** Total por moneda de las cuentas activas: { ARS: centavos, USD: centavos }. */
export function totalesPorMoneda(cuentas, saldos) {
  const totales = { ARS: 0, USD: 0 };
  for (const c of cuentasActivas(cuentas)) {
    totales[c.moneda] += saldos[c.id] ?? 0;
  }
  return totales;
}

// ---------------------------------------------------------------------------
// Cambio entre pesos y dólares
// ---------------------------------------------------------------------------
// El tipo de cambio se maneja como entero en centavos de peso por dólar
// (121550 = $ 1.215,50 por US$ 1).

/**
 * Tipo de cambio implícito de una operación, en centavos de peso por dólar.
 * `monedaOrigen` es la moneda de la cuenta de la que sale la plata.
 * Devuelve null si algún monto no es positivo.
 */
export function tipoCambioImplicito(montoOrigen, montoDestino, monedaOrigen) {
  if (!(montoOrigen > 0) || !(montoDestino > 0)) return null;
  const centavosArs = monedaOrigen === 'ARS' ? montoOrigen : montoDestino;
  const centavosUsd = monedaOrigen === 'ARS' ? montoDestino : montoOrigen;
  return Math.round((centavosArs * 100) / centavosUsd);
}

/**
 * Convierte un monto de una moneda a la otra con un tipo de cambio.
 * `deMoneda` es la moneda del monto que se pasa: ARS → USD divide, USD → ARS multiplica.
 */
export function convertir(monto, deMoneda, tipoCambio) {
  if (!(tipoCambio > 0)) return null;
  return deMoneda === 'ARS'
    ? Math.round((monto * 100) / tipoCambio)
    : Math.round((monto * tipoCambio) / 100);
}

// ---------------------------------------------------------------------------
// Validaciones
// ---------------------------------------------------------------------------

/**
 * Valida un movimiento antes de guardarlo. Devuelve una lista de errores en español
 * (vacía si está todo bien). `cuentas` y `categorias` son los registros existentes.
 */
export function validarMovimiento(mov, { cuentas, categorias }) {
  const errores = [];
  if (!TIPOS_MOVIMIENTO.includes(mov.tipo)) {
    return ['El tipo de movimiento no es válido.'];
  }
  if (!esFechaISO(mov.fecha)) errores.push('La fecha no es válida.');
  if (mov.nota != null && typeof mov.nota !== 'string') errores.push('La nota tiene que ser texto.');

  const buscarCuenta = (id) => cuentas.find((c) => c.id === id && !c.borrado);
  const origen = mov.cuentaOrigenId ? buscarCuenta(mov.cuentaOrigenId) : null;
  const destino = mov.cuentaDestinoId ? buscarCuenta(mov.cuentaDestinoId) : null;

  const requiereOrigen = ['gasto', 'transferencia', 'cambio'].includes(mov.tipo);
  const requiereDestino = ['ingreso', 'transferencia', 'cambio', 'interes', 'ajuste'].includes(mov.tipo);
  if (requiereOrigen && !origen) errores.push('Elegí la cuenta de origen.');
  if (requiereDestino && !destino) {
    errores.push(mov.tipo === 'ingreso' ? 'Elegí la cuenta donde entra la plata.' : 'Elegí la cuenta de destino.');
  }

  const montoEntero = Number.isSafeInteger(mov.monto);
  if (['interes', 'ajuste'].includes(mov.tipo)) {
    // Pueden ser negativos. El cero solo vale para registrar una actualización sin diferencia.
    if (!montoEntero) errores.push('Ingresá un monto válido.');
    else if (mov.monto === 0 && !mov.actualizacion) errores.push('El monto no puede ser cero.');
  } else if (!montoEntero || mov.monto <= 0) {
    errores.push('Ingresá un monto mayor a cero.');
  }

  if (mov.tipo === 'gasto' || mov.tipo === 'ingreso') {
    const categoria = categorias.find((c) => c.id === mov.categoriaId && !c.borrado);
    if (!categoria) errores.push('Elegí una categoría.');
    else if (categoria.tipo !== mov.tipo) {
      errores.push(mov.tipo === 'gasto' ? 'La categoría tiene que ser de gasto.' : 'La categoría tiene que ser de ingreso.');
    }
  }

  if (mov.tipo === 'transferencia' && origen && destino) {
    if (origen.id === destino.id) errores.push('La cuenta de origen y la de destino no pueden ser la misma.');
    else if (origen.moneda !== destino.moneda) {
      errores.push('Solo se puede transferir entre cuentas de la misma moneda. Para pasar de pesos a dólares usá Cambio.');
    }
  }

  if (mov.tipo === 'cambio') {
    if (origen && destino && origen.moneda === destino.moneda) {
      errores.push('Un cambio necesita una cuenta en pesos y otra en dólares.');
    }
    if (!Number.isSafeInteger(mov.montoDestino) || mov.montoDestino <= 0) {
      errores.push('Ingresá el monto que entra en la cuenta de destino.');
    }
  }

  return errores;
}

// ---------------------------------------------------------------------------
// Actualizar saldo (cuentas de inversión)
// ---------------------------------------------------------------------------

/** Diferencia entre el saldo real que informa el banco/broker y el registrado en la app. */
export function diferenciaDeSaldo(saldoRegistrado, saldoReal) {
  return saldoReal - saldoRegistrado;
}

/**
 * Qué se le ofrece a la persona según la diferencia:
 *  - positiva → se sugiere registrarla como interés (se puede cambiar a ajuste).
 *  - negativa → se pregunta: pérdida / rendimiento negativo (interes), ajuste, o gasto no cargado.
 *  - cero     → no hay nada que registrar (igual se puede dejar constancia de la actualización).
 */
export function opcionesDeActualizacion(diferencia) {
  if (diferencia > 0) return { sugerida: 'interes', opciones: ['interes', 'ajuste'], preguntar: false };
  if (diferencia < 0) return { sugerida: null, opciones: ['interes', 'ajuste', 'gasto'], preguntar: true };
  return { sugerida: null, opciones: [], preguntar: false };
}

/**
 * Arma los datos del movimiento (sin id ni fechas de auditoría) que resuelve una actualización.
 * `como`: 'interes' | 'ajuste' | 'gasto' (el gasto solo para diferencias negativas y requiere categoría).
 * Siempre queda marcado con actualizacion: true.
 */
export function movimientoDeActualizacion({ cuentaId, diferencia, como, fecha, nota = '', categoriaId = null }) {
  if (!Number.isSafeInteger(diferencia)) throw new Error('La diferencia tiene que ser un entero en centavos.');
  if (diferencia === 0) {
    return { tipo: 'interes', fecha, cuentaDestinoId: cuentaId, monto: 0, nota, actualizacion: true };
  }
  if (como === 'gasto') {
    if (diferencia > 0) throw new Error('Una diferencia positiva no puede ser un gasto.');
    return { tipo: 'gasto', fecha, cuentaOrigenId: cuentaId, monto: -diferencia, categoriaId, nota, actualizacion: true };
  }
  if (como !== 'interes' && como !== 'ajuste') throw new Error(`Tipo de resolución inválido: ${como}`);
  return { tipo: como, fecha, cuentaDestinoId: cuentaId, monto: diferencia, nota, actualizacion: true };
}

/** Fechas (únicas, ordenadas) en las que se actualizó el saldo de una cuenta. */
export function fechasDeActualizacion(cuentaId, movimientos) {
  const fechas = new Set();
  for (const m of movimientos) {
    if (m.borrado || !m.actualizacion) continue;
    if (m.cuentaOrigenId === cuentaId || m.cuentaDestinoId === cuentaId) fechas.add(m.fecha);
  }
  return [...fechas].sort();
}

/**
 * Rendimiento de una cuenta entre dos fechas, como tasa anual aproximada (TNA equivalente).
 *
 * Método de Dietz modificado: el rendimiento (suma de los movimientos `interes` del período
 * (desde, hasta]) se divide por el capital promedio, que es el saldo al final de `desde` más
 * los aportes y retiros del período ponderados por los días que estuvieron en la cuenta.
 * Los ajustes, gastos, ingresos y transferencias cuentan como aportes/retiros, no como rendimiento.
 *
 * Devuelve null si no se puede calcular (período sin días o capital promedio no positivo).
 */
export function rendimientoImplicito(cuenta, movimientos, { desde, hasta }) {
  const dias = diasEntre(desde, hasta);
  if (!(dias > 0)) return null;

  let rendimiento = 0;
  let aportesPonderados = 0;
  for (const mov of movimientos) {
    if (mov.borrado || mov.fecha <= desde || mov.fecha > hasta) continue;
    const efecto = efectoEnCuenta(mov, cuenta.id);
    if (efecto === 0) continue;
    if (mov.tipo === 'interes') {
      rendimiento += efecto;
    } else {
      const diasEnCuenta = dias - diasEntre(desde, mov.fecha);
      aportesPonderados += (efecto * diasEnCuenta) / dias;
    }
  }

  const base = saldoCuenta(cuenta, movimientos, { hasta: desde }) + aportesPonderados;
  if (!(base > 0)) return null;

  const tasaPeriodo = rendimiento / base;
  return {
    desde,
    hasta,
    dias,
    rendimiento,
    capitalPromedio: Math.round(base),
    tasaPeriodo,
    tna: (tasaPeriodo * 365) / dias,
    tea: Math.pow(1 + tasaPeriodo, 365 / dias) - 1,
  };
}

/** Rendimiento implícito entre las dos últimas actualizaciones de saldo de la cuenta (o null). */
export function rendimientoUltimasActualizaciones(cuenta, movimientos) {
  const fechas = fechasDeActualizacion(cuenta.id, movimientos);
  if (fechas.length < 2) return null;
  return rendimientoImplicito(cuenta, movimientos, {
    desde: fechas[fechas.length - 2],
    hasta: fechas[fechas.length - 1],
  });
}

// ---------------------------------------------------------------------------
// Ayudas para la carga rápida
// ---------------------------------------------------------------------------

/**
 * Cuenta que se preselecciona: la última usada para ese tipo de movimiento
 * (origen para gasto/transferencia/cambio, destino para ingreso; se puede forzar con `lado`).
 * Devuelve null si no hay ninguna utilizable (el que llama usa la primera activa).
 */
export function ultimaCuentaUsada(tipo, movimientos, cuentas, lado = tipo === 'ingreso' ? 'destino' : 'origen') {
  const clave = lado === 'destino' ? 'cuentaDestinoId' : 'cuentaOrigenId';
  const activas = new Set(cuentasActivas(cuentas).map((c) => c.id));
  let mejor = null;
  for (const m of movimientos) {
    if (m.borrado || m.tipo !== tipo || !activas.has(m[clave])) continue;
    if (!mejor || (m.creadoEn ?? '') > (mejor.creadoEn ?? '')) mejor = m;
  }
  return mejor ? mejor[clave] : null;
}

/**
 * Categorías activas del tipo pedido, ordenadas para la grilla de carga rápida:
 * primero las más usadas en los últimos `dias` días, luego las usadas hace menos tiempo,
 * y por último las nunca usadas en el orden definido por la persona (`orden`).
 */
export function ordenarCategoriasPorUso(categorias, movimientos, tipo, { hoy, dias = 90 } = {}) {
  const uso = new Map();
  for (const m of movimientos) {
    if (m.borrado || m.tipo !== tipo || !m.categoriaId) continue;
    const u = uso.get(m.categoriaId) ?? { recientes: 0, ultima: '' };
    if (!hoy || diasEntre(m.fecha, hoy) <= dias) u.recientes += 1;
    if (m.fecha > u.ultima) u.ultima = m.fecha;
    uso.set(m.categoriaId, u);
  }
  const vacio = { recientes: 0, ultima: '' };
  return categorias
    .filter((c) => c.tipo === tipo && !c.borrado && !c.archivada)
    .sort((a, b) => {
      const ua = uso.get(a.id) ?? vacio;
      const ub = uso.get(b.id) ?? vacio;
      return (
        ub.recientes - ua.recientes ||
        (ub.ultima > ua.ultima ? 1 : ub.ultima < ua.ultima ? -1 : 0) ||
        (a.orden ?? 0) - (b.orden ?? 0) ||
        a.nombre.localeCompare(b.nombre, 'es')
      );
    });
}

// ---------------------------------------------------------------------------
// Cuentas y categorías: validación y utilidades
// ---------------------------------------------------------------------------

export const TIPOS_CUENTA = ['banco', 'billetera', 'efectivo', 'inversion'];
export const TIPOS_CATEGORIA = ['gasto', 'ingreso'];

const COLOR_HEX = /^#[0-9a-f]{6}$/i;

/** Primer emoji (o carácter) de lo que pegó la persona. Devuelve '' si no hay nada. */
export function normalizarEmoji(texto) {
  const limpio = String(texto ?? '').trim();
  if (!limpio) return '';
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    const [primero] = new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(limpio);
    return primero.segment;
  }
  return Array.from(limpio)[0];
}

function mismoNombre(a, b) {
  return a.trim().localeCompare(b.trim(), 'es', { sensitivity: 'base' }) === 0;
}

/** Movimientos (no borrados) que usan una cuenta como origen o destino. */
export function movimientosDeCuenta(movimientos, cuentaId) {
  return movimientos.filter((m) => !m.borrado && (m.cuentaOrigenId === cuentaId || m.cuentaDestinoId === cuentaId));
}

/** Movimientos (no borrados) que usan una categoría. */
export function movimientosDeCategoria(movimientos, categoriaId) {
  return movimientos.filter((m) => !m.borrado && m.categoriaId === categoriaId);
}

/** Categorías a las que se pueden reasignar los movimientos de `categoria`: mismo tipo, activas, otra distinta. */
export function categoriasParaReasignar(categorias, categoria) {
  return categorias
    .filter((c) => c.id !== categoria.id && c.tipo === categoria.tipo && !c.borrado && !c.archivada)
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
}

/**
 * Valida los datos de una cuenta antes de guardarla. `idActual` es el id de la cuenta que se
 * está editando (null si es nueva). Devuelve la lista de errores en español.
 */
export function validarCuenta(datos, { cuentas, movimientos = [], idActual = null }) {
  const errores = [];
  const nombre = (datos.nombre ?? '').trim();
  if (!nombre) errores.push('Poné un nombre para la cuenta.');
  else if (nombre.length > 40) errores.push('El nombre es demasiado largo (máximo 40 letras).');
  else if (cuentas.some((c) => !c.borrado && c.id !== idActual && mismoNombre(c.nombre, nombre))) {
    errores.push('Ya tenés una cuenta con ese nombre.');
  }
  if (!MONEDAS.includes(datos.moneda)) errores.push('Elegí la moneda de la cuenta.');
  if (!TIPOS_CUENTA.includes(datos.tipo)) errores.push('Elegí el tipo de cuenta.');
  if (!Number.isSafeInteger(datos.saldoInicial)) errores.push('El saldo inicial no es válido.');
  if (!esFechaISO(datos.fechaSaldoInicial)) errores.push('La fecha del saldo inicial no es válida.');
  if (!datos.emoji) errores.push('Elegí un emoji.');
  if (!COLOR_HEX.test(datos.color ?? '')) errores.push('Elegí un color.');
  if (datos.tasas != null) {
    const ok = Array.isArray(datos.tasas) && datos.tasas.every((t) => t && esFechaISO(t.desde)
      && Number.isSafeInteger(t.tna) && t.tna >= 0 && t.tna <= 100000);
    if (!ok) errores.push('La tasa de interés no es válida (tiene que estar entre 0 y 1000 %).');
  }

  const existente = idActual ? cuentas.find((c) => c.id === idActual) : null;
  if (existente && existente.moneda !== datos.moneda && movimientosDeCuenta(movimientos, idActual).length > 0) {
    errores.push('No se puede cambiar la moneda de una cuenta que ya tiene movimientos.');
  }
  return errores;
}

/** Valida los datos de una categoría. El tipo (gasto/ingreso) no se puede cambiar una vez creada. */
export function validarCategoria(datos, { categorias, idActual = null }) {
  const errores = [];
  const nombre = (datos.nombre ?? '').trim();
  if (!TIPOS_CATEGORIA.includes(datos.tipo)) errores.push('Elegí si es de gasto o de ingreso.');
  if (!nombre) errores.push('Poné un nombre para la categoría.');
  else if (nombre.length > 30) errores.push('El nombre es demasiado largo (máximo 30 letras).');
  else if (categorias.some((c) => !c.borrado && c.id !== idActual && c.tipo === datos.tipo && mismoNombre(c.nombre, nombre))) {
    errores.push('Ya tenés una categoría con ese nombre.');
  }
  if (!datos.emoji) errores.push('Elegí un emoji.');
  if (!COLOR_HEX.test(datos.color ?? '')) errores.push('Elegí un color.');
  const existente = idActual ? categorias.find((c) => c.id === idActual) : null;
  if (existente && existente.tipo !== datos.tipo) errores.push('No se puede cambiar el tipo de una categoría.');
  if (datos.presupuesto != null) {
    if (datos.tipo !== 'gasto') errores.push('Solo las categorías de gasto tienen presupuesto.');
    else if (!Number.isSafeInteger(datos.presupuesto) || datos.presupuesto <= 0) errores.push('El presupuesto tiene que ser mayor a cero.');
  }
  return errores;
}

// ---------------------------------------------------------------------------
// Listados
// ---------------------------------------------------------------------------

/** Movimientos no borrados, del más reciente al más viejo (por fecha y, a igual fecha, por creación). */
export function ordenarRecientesPrimero(movimientos) {
  return movimientos
    .filter((m) => !m.borrado)
    .sort((a, b) => (b.fecha > a.fecha ? 1 : b.fecha < a.fecha ? -1 : (b.creadoEn ?? '') > (a.creadoEn ?? '') ? 1 : (b.creadoEn ?? '') < (a.creadoEn ?? '') ? -1 : 0));
}

/** Minúsculas y sin tildes, para buscar texto sin que importen mayúsculas ni acentos. */
export function normalizarTexto(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Filtra movimientos (no borrados) y los devuelve del más reciente al más viejo.
 * Filtros opcionales: cuentaId (origen o destino), categoriaId, tipo, mes ('AAAA-MM') y
 * texto (se busca en la nota, sin distinguir mayúsculas ni tildes).
 */
export function filtrarMovimientos(movimientos, { cuentaId, categoriaId, tipo, mes, texto } = {}) {
  const buscado = texto ? normalizarTexto(texto.trim()) : '';
  return ordenarRecientesPrimero(movimientos).filter((m) => {
    if (cuentaId && m.cuentaOrigenId !== cuentaId && m.cuentaDestinoId !== cuentaId) return false;
    if (categoriaId && m.categoriaId !== categoriaId) return false;
    if (tipo && m.tipo !== tipo) return false;
    if (mes && m.fecha.slice(0, 7) !== mes) return false;
    if (buscado && !normalizarTexto(m.nota).includes(buscado)) return false;
    return true;
  });
}

/** Agrupa movimientos ya ordenados por día: [{ fecha, movimientos }] respetando el orden. */
export function agruparPorDia(movimientos) {
  const grupos = [];
  for (const m of movimientos) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.fecha === m.fecha) ultimo.movimientos.push(m);
    else grupos.push({ fecha: m.fecha, movimientos: [m] });
  }
  return grupos;
}

/** Meses ('AAAA-MM') en los que hay movimientos, del más reciente al más viejo. */
export function mesesConMovimientos(movimientos) {
  return [...new Set(movimientos.filter((m) => !m.borrado).map((m) => m.fecha.slice(0, 7)))].sort().reverse();
}

/** Gastos e ingresos por moneda (en centavos) de una lista de movimientos: { ARS: { gastos, ingresos }, USD: {...} }. */
export function resumenDeMovimientos(movimientos, cuentas) {
  const resumen = { ARS: { gastos: 0, ingresos: 0 }, USD: { gastos: 0, ingresos: 0 } };
  for (const m of movimientos) {
    if (m.borrado || (m.tipo !== 'gasto' && m.tipo !== 'ingreso')) continue;
    const cuenta = cuentas.find((c) => c.id === (m.tipo === 'gasto' ? m.cuentaOrigenId : m.cuentaDestinoId));
    if (!cuenta) continue;
    resumen[cuenta.moneda][m.tipo === 'gasto' ? 'gastos' : 'ingresos'] += m.monto;
  }
  return resumen;
}

// ---------------------------------------------------------------------------
// Ahorro
// ---------------------------------------------------------------------------

/** Cuentas que se muestran en la pestaña Ahorro (activas con esAhorro). */
export function cuentasDeAhorro(cuentas) {
  return cuentasActivas(cuentas).filter((c) => c.esAhorro);
}

/**
 * Total ahorrado expresado en cada moneda con el tipo de cambio de referencia (centavos de peso por dólar).
 * `totales` es { ARS, USD } en centavos. Devuelve { ars, usd } o null si no hay tipo de cambio.
 * Es solo informativo: no genera movimientos.
 */
export function totalAhorroConvertido(totales, tipoCambio) {
  if (!(tipoCambio > 0)) return null;
  return {
    ars: totales.ARS + convertir(totales.USD, 'USD', tipoCambio),
    usd: totales.USD + convertir(totales.ARS, 'ARS', tipoCambio),
  };
}

/**
 * Intereses (movimientos `interes`, incluidas las pérdidas) por cuenta y por mes.
 * Devuelve [{ cuenta, porMes: [{ mes, monto }] (más reciente primero), total }] en el orden de `cuentas`.
 */
export function interesesPorCuenta(movimientos, cuentas) {
  return cuentas.map((cuenta) => {
    const meses = new Map();
    let total = 0;
    for (const m of movimientos) {
      if (m.borrado || m.tipo !== 'interes' || m.cuentaDestinoId !== cuenta.id || m.monto === 0) continue;
      const mes = m.fecha.slice(0, 7);
      meses.set(mes, (meses.get(mes) ?? 0) + m.monto);
      total += m.monto;
    }
    const porMes = [...meses].map(([mes, monto]) => ({ mes, monto })).sort((a, b) => (a.mes < b.mes ? 1 : -1));
    return { cuenta, porMes, total };
  });
}

/**
 * Evolución del total ahorrado: [{ fecha, total }] con un punto por cada día en que cambió algún saldo
 * y uno final en `hasta`. Se expresa en `moneda` ('ARS' o 'USD'); si hay cuentas de la otra moneda se
 * convierten con `tipoCambio` (si falta, devuelve null). El saldo inicial cuenta desde el primer movimiento
 * o desde su fecha, lo que sea anterior (igual que saldoCuenta).
 */
export function serieAhorro(cuentasAhorro, movimientos, { moneda, tipoCambio, hasta }) {
  if (cuentasAhorro.length === 0) return [];
  const hayOtraMoneda = cuentasAhorro.some((c) => c.moneda !== moneda);
  if (hayOtraMoneda && !(tipoCambio > 0)) return null;

  const porId = new Map(cuentasAhorro.map((c) => [c.id, c]));
  const eventos = []; // { fecha, moneda, delta }
  const primeraFecha = new Map();
  for (const m of movimientos) {
    for (const [id, delta] of deltasDeMovimiento(m)) {
      const c = porId.get(id);
      if (!c) continue;
      eventos.push({ fecha: m.fecha, moneda: c.moneda, delta });
      if (!primeraFecha.has(id) || m.fecha < primeraFecha.get(id)) primeraFecha.set(id, m.fecha);
    }
  }
  for (const c of cuentasAhorro) {
    if (!c.saldoInicial) continue;
    const fecha = [c.fechaSaldoInicial, primeraFecha.get(c.id)].filter(Boolean).sort()[0];
    eventos.push({ fecha, moneda: c.moneda, delta: c.saldoInicial });
  }
  eventos.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));

  const saldo = { ARS: 0, USD: 0 };
  const total = () => {
    if (moneda === 'ARS') return saldo.ARS + (saldo.USD ? convertir(saldo.USD, 'USD', tipoCambio) : 0);
    return saldo.USD + (saldo.ARS ? convertir(saldo.ARS, 'ARS', tipoCambio) : 0);
  };
  const puntos = [];
  for (let i = 0; i < eventos.length; i++) {
    saldo[eventos[i].moneda] += eventos[i].delta;
    if (i === eventos.length - 1 || eventos[i + 1].fecha !== eventos[i].fecha) {
      if (eventos[i].fecha <= hasta) puntos.push({ fecha: eventos[i].fecha, total: total() });
    }
  }
  // Movimientos futuros no cuentan: el último punto es el saldo a `hasta`.
  if (puntos.length === 0 || puntos[puntos.length - 1].fecha < hasta) {
    const ultimo = puntos.length ? puntos[puntos.length - 1].total : 0;
    puntos.push({ fecha: hasta, total: ultimo });
  }
  return puntos;
}

// ---------------------------------------------------------------------------
// Interés diario automático (cuentas remuneradas tipo Mercado Pago o Banco Nación)
// ---------------------------------------------------------------------------
// La cuenta guarda `tasas`: [{ desde: 'AAAA-MM-DD', tna: entero en centésimas de % }] (3550 = 35,50 %)
// e `interesAutoHasta`: último día para el que ya se generó interés. Cada día rinde
// saldo del día anterior × TNA / 365 (capitalización diaria). Los movimientos generados llevan
// automatico: true.

/** TNA (en centésimas de %) vigente en una fecha, o null si todavía no regía ninguna. */
export function tnaVigente(tasas, fecha) {
  let vigente = null;
  for (const t of tasas ?? []) {
    if (t.desde <= fecha && (vigente === null || t.desde >= vigente.desde)) vigente = t;
  }
  return vigente ? vigente.tna : null;
}

/**
 * Intereses diarios pendientes de una cuenta hasta el día `hasta` (inclusive).
 * Devuelve { movimientos: [datos de movimiento tipo interes], hasta } donde `hasta` es el último
 * día procesado (null si no había nada para procesar). No genera movimientos de monto cero.
 */
export function interesesAutomaticos(cuenta, movimientos, hasta, { maxDias = 3700 } = {}) {
  const tasas = cuenta.tasas ?? [];
  if (tasas.length === 0) return { movimientos: [], hasta: null };
  const primera = tasas.reduce((min, t) => (t.desde < min ? t.desde : min), tasas[0].desde);
  const inicio = cuenta.interesAutoHasta
    ? sumarDias(cuenta.interesAutoHasta, 1)
    : (primera > cuenta.fechaSaldoInicial ? primera : cuenta.fechaSaldoInicial);
  if (inicio > hasta) return { movimientos: [], hasta: null };

  const netoPorDia = new Map();
  let saldo = cuenta.saldoInicial ?? 0;
  for (const mov of movimientos) {
    const efecto = efectoEnCuenta(mov, cuenta.id);
    if (!efecto) continue;
    if (mov.fecha < inicio) saldo += efecto;
    else netoPorDia.set(mov.fecha, (netoPorDia.get(mov.fecha) ?? 0) + efecto);
  }

  const generados = [];
  let dia = inicio;
  let ultimo = null;
  for (let i = 0; i < maxDias && dia <= hasta; i++) {
    const tna = tnaVigente(tasas, dia);
    if (tna && saldo > 0) {
      const interes = Math.round(saldo * (tna / 3650000));
      if (interes !== 0) {
        generados.push({ tipo: 'interes', fecha: dia, cuentaDestinoId: cuenta.id, monto: interes, nota: '', automatico: true });
        saldo += interes;
      }
    }
    saldo += netoPorDia.get(dia) ?? 0;
    ultimo = dia;
    dia = sumarDias(dia, 1);
  }
  return { movimientos: generados, hasta: ultimo };
}

// ---------------------------------------------------------------------------
// Presupuesto mensual por categoría
// ---------------------------------------------------------------------------
// La categoría de gasto guarda `presupuesto` (centavos de pesos por mes, o null). Solo cuentan
// los gastos hechos desde cuentas en pesos: una categoría no tiene moneda propia.

/**
 * Estado del presupuesto de cada categoría de gasto que tiene uno, para el mes 'AAAA-MM'.
 * Devuelve [{ categoria, presupuesto, gastado, restante, porcentaje, estado }] con el más
 * avanzado primero. estado: 'ok' (< 80 %), 'cerca' (80–99 %), 'pasado' (≥ 100 %).
 */
export function estadoPresupuestos(categorias, movimientos, cuentas, mes) {
  const gastado = new Map();
  for (const m of movimientos) {
    if (m.borrado || m.tipo !== 'gasto' || !m.fecha.startsWith(mes)) continue;
    const cuenta = cuentas.find((c) => c.id === m.cuentaOrigenId);
    if (cuenta?.moneda !== 'ARS') continue;
    gastado.set(m.categoriaId, (gastado.get(m.categoriaId) ?? 0) + m.monto);
  }
  return categorias
    .filter((c) => !c.borrado && !c.archivada && c.tipo === 'gasto' && c.presupuesto > 0)
    .map((categoria) => {
      const g = gastado.get(categoria.id) ?? 0;
      const porcentaje = Math.floor((g * 100) / categoria.presupuesto);
      return {
        categoria, presupuesto: categoria.presupuesto, gastado: g, restante: categoria.presupuesto - g, porcentaje,
        estado: porcentaje >= 100 ? 'pasado' : porcentaje >= 80 ? 'cerca' : 'ok',
      };
    })
    .sort((a, b) => b.porcentaje - a.porcentaje || a.categoria.nombre.localeCompare(b.categoria.nombre, 'es'));
}

// ---------------------------------------------------------------------------
// Reportes mensuales
// ---------------------------------------------------------------------------

function totalesDelMes(movimientos, cuentas, mes, moneda) {
  const r = { gastos: 0, ingresos: 0, porCategoria: new Map() };
  for (const m of movimientos) {
    if (m.borrado || (m.tipo !== 'gasto' && m.tipo !== 'ingreso') || !m.fecha.startsWith(mes)) continue;
    const cuenta = cuentas.find((c) => c.id === (m.tipo === 'gasto' ? m.cuentaOrigenId : m.cuentaDestinoId));
    if (cuenta?.moneda !== moneda) continue;
    if (m.tipo === 'ingreso') { r.ingresos += m.monto; continue; }
    r.gastos += m.monto;
    r.porCategoria.set(m.categoriaId ?? null, (r.porCategoria.get(m.categoriaId ?? null) ?? 0) + m.monto);
  }
  return r;
}

/**
 * Reporte de un mes ('AAAA-MM') en una moneda: totales y gasto por categoría, comparado con el mes
 * anterior. Las transferencias, cambios, intereses y ajustes no cuentan (no son gasto ni ingreso).
 * porCategoria: [{ categoriaId, categoria (o null si se borró), monto, porcentaje, anterior, variacion }] de mayor a menor;
 * variacion es la diferencia con el mes anterior en % (null si el mes anterior no tuvo gasto en la categoría).
 */
export function reporteMensual(movimientos, cuentas, categorias, mes, moneda) {
  const actual = totalesDelMes(movimientos, cuentas, mes, moneda);
  const previo = totalesDelMes(movimientos, cuentas, sumarMeses(mes, -1), moneda);
  const variacion = (a, b) => (b > 0 ? Math.round(((a - b) * 100) / b) : null);
  const porCategoria = [...actual.porCategoria.entries()]
    .map(([id, monto]) => {
      const anterior = previo.porCategoria.get(id) ?? 0;
      return {
        categoriaId: id,
        categoria: categorias.find((c) => c.id === id) ?? null,
        monto,
        porcentaje: actual.gastos > 0 ? Math.round((monto * 100) / actual.gastos) : 0,
        anterior,
        variacion: variacion(monto, anterior),
      };
    })
    .sort((a, b) => b.monto - a.monto);
  return {
    mes, moneda,
    gastos: actual.gastos, ingresos: actual.ingresos, balance: actual.ingresos - actual.gastos,
    gastosAnterior: previo.gastos, ingresosAnterior: previo.ingresos,
    variacionGastos: variacion(actual.gastos, previo.gastos),
    porCategoria,
  };
}

/**
 * Gastos que forman el total de una categoría en `reporteMensual` (mismos `movimientos`, mes y moneda), del
 * más reciente al más viejo. `categoriaId` es el de `porCategoria` (null = gastos sin categoría).
 */
export function gastosDeCategoria(movimientos, cuentas, categoriaId, mes, moneda) {
  return ordenarRecientesPrimero(movimientos.filter((m) => !m.borrado && m.tipo === 'gasto' && m.fecha.startsWith(mes)
    && (m.categoriaId ?? null) === categoriaId
    && cuentas.find((c) => c.id === m.cuentaOrigenId)?.moneda === moneda));
}

/** Gastos e ingresos de los últimos `cantidad` meses terminando en `hasta` ('AAAA-MM'), del más viejo al más nuevo. */
export function serieMensual(movimientos, cuentas, hasta, moneda, cantidad = 6) {
  const serie = [];
  for (let i = cantidad - 1; i >= 0; i--) {
    const mes = sumarMeses(hasta, -i);
    const t = totalesDelMes(movimientos, cuentas, mes, moneda);
    serie.push({ mes, gastos: t.gastos, ingresos: t.ingresos });
  }
  return serie;
}

// ---------------------------------------------------------------------------
// Gastos e ingresos recurrentes (y plantillas)
// ---------------------------------------------------------------------------
// recurrente: { nombre, tipo: 'gasto' | 'ingreso', monto, cuentaId, categoriaId, nota,
//               diaDelMes (1–31, o null = plantilla sin recordatorio), archivada, ultimoCargado: 'AAAA-MM' | null }
// `ultimoCargado` es el último mes para el que se cargó u omitió. Si un mes se deja pasar sin
// atender, no se acumula: el recordatorio es siempre solo el del mes en curso.

/** Cantidad de días de un mes 'AAAA-MM'. */
export function diasDelMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
}

/** Fecha de vencimiento de un recurrente en un mes ('AAAA-MM'); el día 31 en un mes corto cae el último día. */
export function fechaDeRecurrente(recurrente, mes) {
  const dia = Math.min(recurrente.diaDelMes, diasDelMes(mes));
  return `${mes}-${String(dia).padStart(2, '0')}`;
}

/** Recurrentes que ya vencieron este mes y todavía no se cargaron ni omitieron: [{ recurrente, fecha }] por fecha. */
export function recurrentesPendientes(recurrentes, hoyISO) {
  const mes = hoyISO.slice(0, 7);
  return recurrentes
    .filter((r) => !r.borrado && !r.archivada && r.diaDelMes != null && (r.ultimoCargado ?? '') < mes)
    .map((recurrente) => ({ recurrente, fecha: fechaDeRecurrente(recurrente, mes) }))
    .filter((p) => p.fecha <= hoyISO)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.recurrente.nombre.localeCompare(b.recurrente.nombre, 'es'));
}

/** Datos del movimiento que genera un recurrente en una fecha. */
export function movimientoDeRecurrente(r, fecha) {
  return {
    tipo: r.tipo, fecha, monto: r.monto, categoriaId: r.categoriaId, nota: r.nota ?? '',
    [r.tipo === 'gasto' ? 'cuentaOrigenId' : 'cuentaDestinoId']: r.cuentaId,
  };
}

/** Valida los datos de un recurrente. */
export function validarRecurrente(datos, { cuentas, categorias }) {
  const errores = [];
  const nombre = (datos.nombre ?? '').trim();
  if (!nombre) errores.push('Poné un nombre (por ejemplo "Alquiler").');
  else if (nombre.length > 40) errores.push('El nombre es demasiado largo (máximo 40 letras).');
  if (datos.tipo !== 'gasto' && datos.tipo !== 'ingreso') errores.push('Elegí si es un gasto o un ingreso.');
  if (!Number.isSafeInteger(datos.monto) || datos.monto <= 0) errores.push('Ingresá un monto mayor a cero.');
  if (!cuentas.some((c) => c.id === datos.cuentaId && !c.borrado)) errores.push('Elegí una cuenta.');
  const categoria = categorias.find((c) => c.id === datos.categoriaId && !c.borrado);
  if (!categoria) errores.push('Elegí una categoría.');
  else if (categoria.tipo !== datos.tipo) errores.push('La categoría no corresponde al tipo elegido.');
  if (datos.diaDelMes != null && (!Number.isInteger(datos.diaDelMes) || datos.diaDelMes < 1 || datos.diaDelMes > 31)) {
    errores.push('El día del mes tiene que estar entre 1 y 31.');
  }
  return errores;
}

// ---------------------------------------------------------------------------
// Tarjetas de crédito
// ---------------------------------------------------------------------------
// tarjeta: { nombre, cuentaPagoId (cuenta desde la que se debita; fija la moneda), diaCierre, diaVencimiento, archivada }
// compra (comprasTarjeta): { tarjetaId, fecha, monto (total), cuotas, categoriaId, nota }
// Las compras NO tocan los saldos. Cada cuota cae en un resumen, identificado por el mes de su cierre
// ('AAAA-MM'). Al pagar un resumen se crean gastos (uno por categoría) en la cuenta de pago, marcados con
// tarjetaId y resumen: así los reportes y presupuestos cuentan el gasto cuando se paga.

const conDia = (mes, dia) => `${mes}-${String(Math.min(dia, diasDelMes(mes))).padStart(2, '0')}`;

// Si una tarjeta cambia sus fechas mes a mes, cada resumen puede tener las suyas:
// tarjeta.fechas = { 'AAAA-MM' (mes del cierre): { cierre: 'AAAA-MM-DD', vencimiento: 'AAAA-MM-DD' } }.
// Los días diaCierre y diaVencimiento son los valores habituales para los meses sin fechas propias.

/** Fecha de cierre del resumen del mes 'AAAA-MM': la propia si se cargó, si no el día habitual (el 31 cae el último día en meses cortos). */
export function fechaDeCierre(tarjeta, mes) {
  return tarjeta.fechas?.[mes]?.cierre ?? conDia(mes, tarjeta.diaCierre);
}

/** Resumen ('AAAA-MM' del cierre) en el que cae una compra hecha en `fecha`: hasta el día de cierre inclusive entra en el del mes. */
export function resumenDeFecha(tarjeta, fecha) {
  const mes = fecha.slice(0, 7);
  return fecha <= fechaDeCierre(tarjeta, mes) ? mes : sumarMeses(mes, 1);
}

/** Vencimiento del resumen que cierra en `mesCierre`: el mismo mes si el día de vencimiento es posterior al de cierre, si no el siguiente. */
export function fechaDeVencimiento(tarjeta, mesCierre) {
  const propia = tarjeta.fechas?.[mesCierre]?.vencimiento;
  if (propia) return propia;
  return conDia(tarjeta.diaVencimiento > tarjeta.diaCierre ? mesCierre : sumarMeses(mesCierre, 1), tarjeta.diaVencimiento);
}

/** Cuotas de una compra: [{ numero, de, monto, resumen }]. Los centavos sobrantes van a las primeras cuotas. */
export function cuotasDeCompra(compra, tarjeta) {
  const n = compra.cuotas;
  const base = Math.floor(compra.monto / n);
  const resto = compra.monto - base * n;
  const primero = resumenDeFecha(tarjeta, compra.fecha);
  return Array.from({ length: n }, (_, i) => ({
    numero: i + 1, de: n, monto: base + (i < resto ? 1 : 0), resumen: sumarMeses(primero, i),
  }));
}

/**
 * Resúmenes de una tarjeta, del más viejo al más nuevo:
 * [{ mes, cierre, vencimiento, total, items: [{ compra, cuota }], porCategoria: [{ categoriaId, monto }], pagado }].
 * Un resumen está pagado si hay algún gasto no borrado con ese tarjetaId y resumen.
 */
export function resumenesDeTarjeta(tarjeta, compras, movimientos) {
  const porMes = new Map();
  for (const compra of compras) {
    if (compra.borrado || compra.tarjetaId !== tarjeta.id) continue;
    for (const cuota of cuotasDeCompra(compra, tarjeta)) {
      if (!porMes.has(cuota.resumen)) porMes.set(cuota.resumen, []);
      porMes.get(cuota.resumen).push({ compra, cuota });
    }
  }
  return [...porMes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mes, items]) => {
      const categorias = new Map();
      for (const { compra, cuota } of items) categorias.set(compra.categoriaId, (categorias.get(compra.categoriaId) ?? 0) + cuota.monto);
      return {
        mes,
        cierre: fechaDeCierre(tarjeta, mes),
        vencimiento: fechaDeVencimiento(tarjeta, mes),
        total: items.reduce((suma, { cuota }) => suma + cuota.monto, 0),
        items: items.sort((a, b) => b.compra.fecha.localeCompare(a.compra.fecha)),
        porCategoria: [...categorias.entries()].map(([categoriaId, monto]) => ({ categoriaId, monto })),
        pagado: movimientos.some((x) => !x.borrado && x.tarjetaId === tarjeta.id && x.resumen === mes),
      };
    });
}

/** Resumen de la tarjeta: sus resúmenes, el próximo a pagar (el impago más viejo) y la deuda total (cuotas futuras incluidas). */
export function estadoDeTarjeta(tarjeta, compras, movimientos) {
  const resumenes = resumenesDeTarjeta(tarjeta, compras, movimientos);
  const impagos = resumenes.filter((r) => !r.pagado);
  return { resumenes, proximo: impagos[0] ?? null, deuda: impagos.reduce((suma, r) => suma + r.total, 0) };
}

/**
 * Gastos que genera pagar un resumen desde una cuenta: uno por categoría y, si hay, uno más por los
 * cargos extra (intereses, impuestos) = { monto, categoriaId }.
 */
export function movimientosDePago(tarjeta, resumen, { cuentaId, fecha, extra = null }) {
  const base = { tipo: 'gasto', fecha, cuentaOrigenId: cuentaId, nota: `Resumen ${tarjeta.nombre} ${resumen.mes}`, tarjetaId: tarjeta.id, resumen: resumen.mes };
  const lista = resumen.porCategoria.map((c) => ({ ...base, monto: c.monto, categoriaId: c.categoriaId }));
  if (extra && extra.monto > 0) lista.push({ ...base, monto: extra.monto, categoriaId: extra.categoriaId, nota: `${base.nota} (cargos)`, cargo: true });
  return lista;
}

const diaValido = (d) => Number.isInteger(d) && d >= 1 && d <= 31;

/** Valida las fechas propias de un resumen: el cierre tiene que caer en el mes del resumen y el vencimiento no puede ser anterior. */
export function validarFechasDeResumen(mes, { cierre, vencimiento }) {
  const errores = [];
  if (!esFechaISO(cierre)) errores.push('La fecha de cierre no es válida.');
  else if (cierre.slice(0, 7) !== mes) errores.push('El cierre tiene que caer dentro del mes del resumen.');
  if (!esFechaISO(vencimiento)) errores.push('La fecha de vencimiento no es válida.');
  else if (esFechaISO(cierre) && vencimiento < cierre) errores.push('El vencimiento no puede ser anterior al cierre.');
  return errores;
}

/** Valida los datos de una tarjeta. */
export function validarTarjeta(datos, { cuentas, tarjetas = [], idActual = null }) {
  const errores = [];
  const nombre = (datos.nombre ?? '').trim();
  if (!nombre) errores.push('Poné un nombre para la tarjeta (por ejemplo "Visa Galicia").');
  else if (nombre.length > 40) errores.push('El nombre es demasiado largo (máximo 40 letras).');
  else if (tarjetas.some((t) => !t.borrado && t.id !== idActual && mismoNombre(t.nombre, nombre))) errores.push('Ya tenés una tarjeta con ese nombre.');
  if (!cuentas.some((c) => c.id === datos.cuentaPagoId && !c.borrado)) errores.push('Elegí la cuenta desde la que se paga.');
  if (!diaValido(datos.diaCierre)) errores.push('El día de cierre tiene que estar entre 1 y 31.');
  if (!diaValido(datos.diaVencimiento)) errores.push('El día de vencimiento tiene que estar entre 1 y 31.');
  return errores;
}

/** Valida una compra con tarjeta. */
export function validarCompra(datos, { categorias }) {
  const errores = [];
  if (!Number.isSafeInteger(datos.monto) || datos.monto <= 0) errores.push('Ingresá un monto mayor a cero.');
  if (!Number.isInteger(datos.cuotas) || datos.cuotas < 1 || datos.cuotas > 60) errores.push('Las cuotas tienen que ser entre 1 y 60.');
  else if (Number.isSafeInteger(datos.monto) && datos.monto > 0 && datos.monto < datos.cuotas) errores.push('El monto es demasiado chico para esa cantidad de cuotas.');
  if (!esFechaISO(datos.fecha)) errores.push('La fecha no es válida.');
  const categoria = categorias.find((c) => c.id === datos.categoriaId && !c.borrado);
  if (!categoria) errores.push('Elegí una categoría.');
  else if (categoria.tipo !== 'gasto') errores.push('La categoría tiene que ser de gasto.');
  return errores;
}

// ---------------------------------------------------------------------------
// Patrimonio e inflación
// ---------------------------------------------------------------------------
// ipc: { 'AAAA-MM': centésimas de % } (350 = 3,50 % de inflación en ese mes), cargado a mano.

/** Fin de un mes 'AAAA-MM' como fecha ISO. */
export function finDeMes(mes) {
  return `${mes}-${String(diasDelMes(mes)).padStart(2, '0')}`;
}

/**
 * Patrimonio actual: saldos de las cuentas activas por moneda, menos la deuda de tarjetas
 * (`deuda`: { ARS, USD }, cuotas futuras incluidas). Los totales convertidos usan el tipo de cambio de
 * referencia y son null si falta y hay saldo en la otra moneda.
 */
export function patrimonioActual(cuentas, movimientos, tipoCambio, deuda = { ARS: 0, USD: 0 }) {
  const activas = cuentasActivas(cuentas);
  const bruto = { ARS: 0, USD: 0 };
  for (const c of activas) bruto[c.moneda] += saldoCuenta(c, movimientos);
  const neto = { ARS: bruto.ARS - (deuda.ARS ?? 0), USD: bruto.USD - (deuda.USD ?? 0) };
  const aARS = neto.USD === 0 ? 0 : convertir(neto.USD, 'USD', tipoCambio);
  const aUSD = neto.ARS === 0 ? 0 : convertir(neto.ARS, 'ARS', tipoCambio);
  return {
    bruto, deuda: { ARS: deuda.ARS ?? 0, USD: deuda.USD ?? 0 }, neto,
    totalARS: aARS === null ? null : neto.ARS + aARS,
    totalUSD: aUSD === null ? null : neto.USD + aUSD,
  };
}

/**
 * Patrimonio en pesos al final de cada uno de los últimos `meses` meses (el último, el mes en curso, se
 * calcula a hoy). Los dólares se valúan al tipo de cambio de referencia actual. Una cuenta cuenta desde
 * su fecha de saldo inicial. Devuelve [{ mes, fecha, ars }] o null si hay dólares y falta el tipo de cambio.
 */
export function patrimonioPorMes(cuentas, movimientos, { tipoCambio, hoyISO, meses = 12 }) {
  const activas = cuentasActivas(cuentas);
  if (activas.some((c) => c.moneda === 'USD') && !(tipoCambio > 0)) return null;
  const mesActual = hoyISO.slice(0, 7);
  const serie = [];
  for (let i = meses - 1; i >= 0; i--) {
    const mes = sumarMeses(mesActual, -i);
    const fecha = mes === mesActual ? hoyISO : finDeMes(mes);
    let ars = 0;
    for (const c of activas) {
      if (c.fechaSaldoInicial > fecha) continue;
      const saldo = saldoCuenta(c, movimientos, { hasta: fecha });
      ars += c.moneda === 'ARS' ? saldo : convertir(saldo, 'USD', tipoCambio);
    }
    serie.push({ mes, fecha, ars });
  }
  return serie;
}

/**
 * Agrega a cada punto `real`: su valor expresado en pesos del mes en curso, aplicando la inflación de los
 * meses posteriores. Los meses sin dato cuentan como 0 % y se devuelven en `faltantes`.
 * Devuelve { puntos: [{ ...punto, real }], faltantes: ['AAAA-MM', ...], variacionReal } donde
 * variacionReal es la variación real (en %, entero) entre el primer y el último punto, o null.
 */
export function ajustarPorInflacion(serie, ipc, mesActual) {
  const faltantes = new Set();
  const puntos = serie.map((p) => {
    let factor = 1;
    for (let mes = sumarMeses(p.mes, 1); mes <= mesActual; mes = sumarMeses(mes, 1)) {
      if (ipc?.[mes] == null) faltantes.add(mes);
      else factor *= 1 + ipc[mes] / 10000;
    }
    return { ...p, real: Math.round(p.ars * factor) };
  });
  const primero = puntos[0];
  const ultimo = puntos[puntos.length - 1];
  const variacionReal = primero && primero.real > 0 ? Math.round(((ultimo.real - primero.real) * 100) / primero.real) : null;
  return { puntos, faltantes: [...faltantes].sort(), variacionReal };
}

// ---------------------------------------------------------------------------
// Compras con tarjeta en presupuestos, reportes y listas
// ---------------------------------------------------------------------------

/** ¿Es un gasto generado al pagar un resumen? (los cargos de intereses e impuestos NO: esos son gasto real). */
export function esPagoDeResumen(mov) {
  return mov.tipo === 'gasto' && Boolean(mov.tarjetaId && mov.resumen) && !mov.cargo && !/\(cargos\)$/.test(mov.nota ?? '');
}

/**
 * Movimientos tal como los ven los presupuestos y los reportes: el gasto de tarjeta se cuenta cuando se
 * compra, no cuando se paga el resumen. Se quitan los gastos generados al pagar un resumen y se agrega una
 * cuota por mes: la primera en el mes de la compra, las siguientes en los meses siguientes (con el mismo día).
 * Las cuotas llevan `compraId`, `tarjetaId`, `fechaCompra` y `cuota` ({ numero, de }) para poder mostrar de dónde salen.
 */
export function movimientosParaAnalisis(movimientos, compras, tarjetas) {
  const lista = movimientos.filter((m) => !esPagoDeResumen(m));
  for (const compra of compras) {
    if (compra.borrado) continue;
    const tarjeta = tarjetas.find((t) => t.id === compra.tarjetaId);
    if (!tarjeta) continue;
    const dia = Number(compra.fecha.slice(8, 10));
    cuotasDeCompra(compra, tarjeta).forEach((cuota, i) => {
      lista.push({
        id: `${compra.id}#${cuota.numero}`, tipo: 'gasto', fecha: conDia(sumarMeses(compra.fecha.slice(0, 7), i), dia),
        monto: cuota.monto, categoriaId: compra.categoriaId, cuentaOrigenId: tarjeta.cuentaPagoId, nota: compra.nota ?? '', borrado: false,
        creadoEn: compra.creadoEn, tarjetaId: tarjeta.id, compraId: compra.id, fechaCompra: compra.fecha, cuota: { numero: cuota.numero, de: cuota.de },
      });
    });
  }
  return lista;
}

/** Una compra con tarjeta como fila de la lista de Movimientos (tipo 'compraTarjeta'; no afecta saldos). */
export function compraComoMovimiento(compra, tarjeta) {
  return {
    id: compra.id, tipo: 'compraTarjeta', fecha: compra.fecha, monto: compra.monto, cuotas: compra.cuotas,
    categoriaId: compra.categoriaId, nota: compra.nota ?? '', tarjetaId: compra.tarjetaId, cuentaOrigenId: tarjeta?.cuentaPagoId,
    creadoEn: compra.creadoEn, borrado: false,
  };
}

// ---------------------------------------------------------------------------
// Orden de cuentas y tarjetas por uso
// ---------------------------------------------------------------------------

/** Cantidad de interacciones recientes que se consideran para ordenar los menús. */
export const INTERACCIONES_PARA_ORDENAR = 50;

/**
 * Uso reciente de cada cuenta y tarjeta, a partir de las últimas `limite` interacciones (las más nuevas por
 * fecha y, a igual fecha, por creación). Una interacción es un movimiento cargado a mano o una compra con
 * tarjeta; las transferencias y los cambios cuentan para las dos cuentas. No cuentan los intereses
 * automáticos ni los gastos generados al pagar un resumen.
 * Devuelve Map(clave → { cantidad, ultimo }): la clave es el id de la cuenta o 'tarjeta:<id>'; `ultimo` es la
 * posición de su interacción más reciente (0 = la última de todas).
 */
export function usoReciente(movimientos, compras = [], limite = INTERACCIONES_PARA_ORDENAR) {
  const eventos = [];
  for (const m of movimientos) {
    if (m.borrado || m.automatico || m.tipo === 'compraTarjeta' || esPagoDeResumen(m)) continue;
    let claves;
    if (m.tipo === 'gasto') claves = [m.cuentaOrigenId];
    else if (m.tipo === 'ingreso' || m.tipo === 'interes' || m.tipo === 'ajuste') claves = [m.cuentaDestinoId];
    else if (m.tipo === 'transferencia' || m.tipo === 'cambio') claves = [m.cuentaOrigenId, m.cuentaDestinoId];
    else continue;
    eventos.push({ fecha: m.fecha, creadoEn: m.creadoEn ?? '', claves: claves.filter(Boolean) });
  }
  for (const c of compras) {
    if (!c.borrado) eventos.push({ fecha: c.fecha, creadoEn: c.creadoEn ?? '', claves: [`tarjeta:${c.tarjetaId}`] });
  }
  eventos.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn));
  const uso = new Map();
  eventos.slice(0, limite).forEach((e, i) => {
    for (const clave of e.claves) {
      const u = uso.get(clave) ?? { cantidad: 0, ultimo: i };
      u.cantidad += 1;
      uso.set(clave, u);
    }
  });
  return uso;
}

/** Copia de la lista ordenada por uso: más interacciones primero; a igualdad, la usada más recientemente; después, por nombre. */
export function ordenarPorUso(lista, uso, clave = (x) => x.id) {
  const cantidad = (x) => uso.get(clave(x))?.cantidad ?? 0;
  const ultimo = (x) => uso.get(clave(x))?.ultimo ?? Infinity;
  return [...lista].sort((a, b) => cantidad(b) - cantidad(a) || ultimo(a) - ultimo(b) || a.nombre.localeCompare(b.nombre, 'es'));
}

// ---------------------------------------------------------------------------
// Corto y largo plazo (cuentas de ahorro separadas en dos partes)
// ---------------------------------------------------------------------------
// Cada parte es una cuenta completa (saldo, movimientos, tasas y rendimiento propios), vinculada a la otra con:
//   grupoId:     id de la cuenta original, que al separarse pasa a ser la parte de corto plazo
//   grupoNombre: nombre sin el plazo ("Balanz"); `nombre` guarda el completo ("Balanz · corto plazo")
//   plazo:       'corto' | 'largo' (null si la cuenta no está separada)
// Comparten nombre, moneda, tipo, emoji, color, esAhorro y archivada.

export const PLAZOS = ['corto', 'largo'];

/** Nombre completo de una parte: "Balanz · largo plazo". */
export function nombreDePlazo(grupoNombre, plazo) {
  return `${grupoNombre.trim()} · ${plazo} plazo`;
}

/** Las dos partes [corto, largo] de una cuenta separada, o [] si no está separada. */
export function partesDeCuenta(cuenta, cuentas) {
  if (!cuenta?.plazo) return [];
  const partes = PLAZOS.map((p) => cuentas.find((c) => !c.borrado && c.grupoId === cuenta.grupoId && c.plazo === p));
  return partes.every(Boolean) ? partes : [];
}

/** Agrupa una lista de cuentas para mostrarla, sin cambiar el orden: [{ cuenta, partes }] (partes vacío si no está separada). */
export function agruparPorPlazo(cuentas) {
  const vistas = new Set();
  const grupos = [];
  for (const cuenta of cuentas) {
    if (vistas.has(cuenta.id)) continue;
    const partes = partesDeCuenta(cuenta, cuentas);
    for (const c of partes.length ? partes : [cuenta]) vistas.add(c.id);
    grupos.push({ cuenta: partes[0] ?? cuenta, partes });
  }
  return grupos;
}

/** Valida cuánto pasa a largo plazo al separar una cuenta que hoy tiene `saldo`. */
export function validarSeparacion(cuenta, cuentas, { montoLargo, saldo }) {
  const errores = [];
  if (!cuenta.esAhorro) errores.push('Solo se pueden separar las cuentas de ahorro.');
  if (cuenta.plazo) errores.push('Esta cuenta ya está separada.');
  if (!Number.isSafeInteger(montoLargo) || montoLargo < 0) errores.push('Ingresá un monto válido.');
  else if (montoLargo > Math.max(saldo, 0)) errores.push('No podés pasar a largo plazo más de lo que tiene la cuenta.');
  if (nombreDePlazo(cuenta.nombre, 'largo').length > 40) errores.push('El nombre de la cuenta es demasiado largo para separarla: acortalo primero.');
  const propias = cuentas.filter((c) => c.id === cuenta.id || c.grupoId === cuenta.id).map((c) => c.id);
  if (PLAZOS.some((p) => cuentas.some((c) => !c.borrado && !propias.includes(c.id) && mismoNombre(c.nombre, nombreDePlazo(cuenta.nombre, p))))) {
    errores.push('Ya tenés una cuenta con el nombre que llevaría una de las partes.');
  }
  return errores;
}

const transferenciaEntrePlazos = (origen, destino, monto, fecha, nota) => ({
  store: 'movimientos', accion: 'crear',
  datos: { tipo: 'transferencia', fecha, cuentaOrigenId: origen, cuentaDestinoId: destino, monto, nota },
});

/**
 * Operaciones (para db.guardarLote) que separan una cuenta. La original queda como corto plazo, con todo su
 * historial, y `montoLargo` pasa a la otra parte con una transferencia. Si la cuenta ya se había separado y
 * unido antes, se reutiliza la parte de largo plazo archivada. `nuevoId` es el id de la parte nueva.
 */
export function operacionesSeparar(cuenta, cuentas, { montoLargo, fecha, nuevoId, libreCorto = false, libreLargo = false }) {
  const grupo = { grupoId: cuenta.id, grupoNombre: cuenta.nombre };
  const datosLargo = {
    ...grupo, plazo: 'largo', nombre: nombreDePlazo(cuenta.nombre, 'largo'), contarComoLibre: libreLargo,
    moneda: cuenta.moneda, tipo: cuenta.tipo, esAhorro: cuenta.esAhorro, emoji: cuenta.emoji, color: cuenta.color, archivada: false,
  };
  const previa = cuentas.find((c) => !c.borrado && c.grupoId === cuenta.id && c.plazo === 'largo');
  const largoId = previa?.id ?? nuevoId;
  const operaciones = [
    { store: 'cuentas', accion: 'actualizar', id: cuenta.id, datos: { ...grupo, plazo: 'corto', nombre: nombreDePlazo(cuenta.nombre, 'corto'), contarComoLibre: libreCorto } },
    previa
      ? { store: 'cuentas', accion: 'actualizar', id: previa.id, datos: datosLargo }
      : { store: 'cuentas', accion: 'crear', datos: { ...datosLargo, id: nuevoId, saldoInicial: 0, fechaSaldoInicial: fecha, tasas: [] } },
  ];
  if (montoLargo > 0) operaciones.push(transferenciaEntrePlazos(cuenta.id, largoId, montoLargo, fecha, 'Separación en corto y largo plazo'));
  return operaciones;
}

/** Operaciones que vuelven a unir las partes: todo pasa a la cuenta original y la de largo plazo queda archivada con su historial. */
export function operacionesUnir([corto, largo], { saldoLargo, fecha }) {
  const operaciones = [
    { store: 'cuentas', accion: 'actualizar', id: corto.id, datos: { nombre: corto.grupoNombre, plazo: null, grupoId: null, grupoNombre: null } },
    { store: 'cuentas', accion: 'actualizar', id: largo.id, datos: { archivada: true, tasas: [] } },
  ];
  if (saldoLargo !== 0) {
    const [origen, destino] = saldoLargo > 0 ? [largo.id, corto.id] : [corto.id, largo.id];
    operaciones.push(transferenciaEntrePlazos(origen, destino, Math.abs(saldoLargo), fecha, 'Unión de corto y largo plazo'));
  }
  return operaciones;
}

/**
 * Evolución del ahorro por plazo, para el gráfico apilado: { capas, puntos: [{ fecha, valores, total }] }.
 * `capas` va de abajo hacia arriba: 'largo', 'corto' y, si hay cuentas de ahorro sin separar, 'resto'
 * (`valores` sigue ese orden). El dinero cuenta como corto o largo desde que se separó la cuenta: antes,
 * todo figura en la original, que es la de corto plazo.
 * Devuelve null si no hay ninguna cuenta separada, si falta el tipo de cambio para combinar monedas o si
 * alguna capa fue negativa (no se puede apilar): en esos casos se usa la línea del total.
 */
export function serieAhorroPorPlazo(cuentasAhorro, movimientos, opciones) {
  const capaDe = (c) => (partesDeCuenta(c, cuentasAhorro).length ? c.plazo : 'resto');
  if (!cuentasAhorro.some((c) => capaDe(c) !== 'resto')) return null;
  const capas = ['largo', 'corto', 'resto'].filter((capa) => cuentasAhorro.some((c) => capaDe(c) === capa));
  const series = capas.map((capa) => serieAhorro(cuentasAhorro.filter((c) => capaDe(c) === capa), movimientos, opciones));
  if (series.includes(null) || series.some((serie) => serie.some((p) => p.total < 0))) return null;

  const fechas = [...new Set(series.flat().map((p) => p.fecha))].sort();
  const indices = series.map(() => -1);
  const puntos = fechas.map((fecha) => {
    const valores = series.map((serie, i) => {
      while (serie[indices[i] + 1]?.fecha <= fecha) indices[i]++;
      return serie[indices[i]]?.total ?? 0;
    });
    return { fecha, valores, total: valores.reduce((a, b) => a + b, 0) };
  });
  return { capas, puntos };
}

// ---------------------------------------------------------------------------
// Dinero libre del mes
// ---------------------------------------------------------------------------
// Libre = saldo de las cuentas que cuentan − compromisos del mes que todavía no se pagaron.
// Lo ya pagado no se resta: ya salió del saldo. Los compromisos se restan aunque la cuenta desde la que se
// pagan no cuente como libre. Cada moneda va por separado, sin convertir.
//
// A FUTURO: si se agregan créditos (deudas en cuotas), la cuota que vence en el mes y no está pagada tiene
// que restar también. Alcanza con sumarla en `compromisosDelMes` con tipo 'credito'.

/** ¿El saldo de esta cuenta cuenta como dinero libre? Las comunes siempre; las de ahorro, solo si se eligió. */
export function cuentaComoLibre(cuenta) {
  return cuenta.esAhorro ? cuenta.contarComoLibre === true : true;
}

/**
 * Pagos que faltan hacer este mes: [{ tipo: 'recurrente' | 'tarjeta', nombre, fecha, monto, moneda }] por fecha.
 *  - Gastos recurrentes con día del mes que no se cargaron ni omitieron (aunque el día no haya llegado).
 *  - Resúmenes de tarjeta impagos que vencen este mes o que ya están vencidos.
 */
export function compromisosDelMes({ cuentas, movimientos, recurrentes, tarjetas, compras }, hoyISO) {
  const mes = hoyISO.slice(0, 7);
  const limite = finDeMes(mes);
  const monedaDe = (id) => cuentas.find((c) => c.id === id)?.moneda ?? 'ARS';
  const lista = [];
  for (const r of recurrentes) {
    if (r.borrado || r.archivada || r.tipo !== 'gasto' || r.diaDelMes == null || (r.ultimoCargado ?? '') >= mes) continue;
    lista.push({ tipo: 'recurrente', nombre: r.nombre, fecha: fechaDeRecurrente(r, mes), monto: r.monto, moneda: monedaDe(r.cuentaId) });
  }
  for (const t of tarjetas) {
    if (t.borrado || t.archivada) continue;
    for (const r of resumenesDeTarjeta(t, compras, movimientos)) {
      if (r.pagado || r.vencimiento > limite) continue;
      lista.push({ tipo: 'tarjeta', nombre: t.nombre, fecha: r.vencimiento, monto: r.total, moneda: monedaDe(t.cuentaPagoId) });
    }
  }
  return lista.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre, 'es'));
}

/** Dinero libre por moneda: { ARS: { disponible, comprometido, compromisos, libre }, USD: {…} }. Puede dar negativo. */
export function dineroLibre(ctx, hoyISO) {
  const saldos = saldosPorCuenta(ctx.cuentas, ctx.movimientos);
  const todos = compromisosDelMes(ctx, hoyISO);
  return Object.fromEntries(MONEDAS.map((moneda) => {
    const disponible = cuentasActivas(ctx.cuentas)
      .filter((c) => c.moneda === moneda && cuentaComoLibre(c))
      .reduce((suma, c) => suma + saldos[c.id], 0);
    const compromisos = todos.filter((x) => x.moneda === moneda);
    const comprometido = compromisos.reduce((suma, x) => suma + x.monto, 0);
    return [moneda, { disponible, comprometido, compromisos, libre: disponible - comprometido }];
  }));
}
