// Respaldo: exportar e importar todos los datos como un solo JSON.
// Lógica pura (sin DOM) salvo `descargarArchivo`, que usa el navegador para bajar el archivo.
//
// Formato del archivo:
//   { app: 'finanzas', schemaVersion, exportadoEn, datos: { cuentas: [], categorias: [], movimientos: [], config: {} } }
// Incluye también los registros borrados (borrado lógico) para poder fusionar datos en el futuro.

import { SCHEMA_VERSION, COLECCIONES_OPCIONALES } from './registros.js';
import { MONEDAS, TIPOS_MOVIMIENTO, TIPOS_CUENTA, TIPOS_CATEGORIA } from './modelo.js';
import { esFechaISO, diasEntre } from './formato.js';

export const MARCA_APP = 'finanzas';
export const DIAS_ENTRE_RESPALDOS = 7;

/**
 * Migraciones de datos importados: MIGRACIONES_DATOS[n] convierte los `datos` de la versión n a la n + 1.
 * 1 → 2: aparecen recurrentes, tarjetas y comprasTarjeta (vacías).
 */
const MIGRACIONES_DATOS = {
  1: (datos) => ({ ...datos, recurrentes: [], tarjetas: [], comprasTarjeta: [] }),
};

/** 'finanzas-AAAA-MM-DD.json' */
export function nombreArchivo(fechaISO) {
  return `finanzas-${fechaISO}.json`;
}

/**
 * Arma el objeto de respaldo a partir de lo que devuelve db.exportarTodo()
 * ({ cuentas, categorias, movimientos, config: [{ clave, valor }] }).
 * Deja registrado en la configuración la fecha de este respaldo.
 */
export function construirRespaldo(filas, ahora = new Date()) {
  const config = {};
  for (const { clave, valor } of filas.config ?? []) config[clave] = valor;
  config.ultimoRespaldo = ahora.toISOString().slice(0, 10);
  config.schemaVersion = SCHEMA_VERSION;
  return {
    app: MARCA_APP,
    schemaVersion: SCHEMA_VERSION,
    exportadoEn: ahora.toISOString(),
    datos: {
      cuentas: filas.cuentas ?? [],
      categorias: filas.categorias ?? [],
      movimientos: filas.movimientos ?? [],
      ...Object.fromEntries(COLECCIONES_OPCIONALES.map((c) => [c, filas[c] ?? []])),
      config,
    },
  };
}

/** Texto JSON del respaldo, listo para guardar en un archivo. */
export function serializarRespaldo(respaldo) {
  return JSON.stringify(respaldo, null, 2);
}

/** Convierte un respaldo ya validado en las filas que espera db.reemplazarTodo(). */
export function respaldoAFilas(respaldo) {
  const { cuentas, categorias, movimientos, config } = respaldo.datos;
  return {
    cuentas,
    categorias,
    movimientos,
    ...Object.fromEntries(COLECCIONES_OPCIONALES.map((c) => [c, respaldo.datos[c] ?? []])),
    config: Object.entries(config ?? {}).map(([clave, valor]) => ({ clave, valor })),
  };
}

/** Lleva un respaldo de una versión anterior al esquema actual. */
export function migrarRespaldo(respaldo) {
  let datos = respaldo.datos;
  for (let v = respaldo.schemaVersion; v < SCHEMA_VERSION; v++) {
    if (!MIGRACIONES_DATOS[v]) throw new Error(`No hay migración de la versión ${v} del respaldo.`);
    datos = MIGRACIONES_DATOS[v](datos);
  }
  return { ...respaldo, schemaVersion: SCHEMA_VERSION, datos };
}

const esTexto = (v) => typeof v === 'string' && v.length > 0;

/**
 * Valida un respaldo ya parseado. Devuelve { ok, errores, resumen, respaldo }:
 * `respaldo` es el contenido migrado a la versión actual (solo si ok) y `resumen` cuenta lo que trae.
 */
export function validarRespaldo(objeto) {
  const errores = [];
  const falla = (mensaje) => { if (errores.length < 15) errores.push(mensaje); };

  if (!objeto || typeof objeto !== 'object' || Array.isArray(objeto)) {
    return { ok: false, errores: ['El archivo no tiene el formato de un respaldo de Finanzas.'] };
  }
  if (objeto.app !== MARCA_APP) {
    return { ok: false, errores: ['El archivo no es un respaldo de esta app.'] };
  }
  if (!Number.isInteger(objeto.schemaVersion) || objeto.schemaVersion < 1) {
    return { ok: false, errores: ['El respaldo no indica una versión válida.'] };
  }
  if (objeto.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, errores: ['El respaldo fue creado con una versión más nueva de la app. Actualizá la app e intentá de nuevo.'] };
  }
  const d = objeto.datos;
  if (!d || typeof d !== 'object') return { ok: false, errores: ['Al respaldo le faltan los datos.'] };
  for (const clave of ['cuentas', 'categorias', 'movimientos']) {
    if (!Array.isArray(d[clave])) return { ok: false, errores: [`Al respaldo le falta la lista de ${clave}.`] };
  }
  if (d.config != null && (typeof d.config !== 'object' || Array.isArray(d.config))) {
    return { ok: false, errores: ['La configuración del respaldo no es válida.'] };
  }

  const comunes = (nombre, r, i, ids) => {
    const donde = `${nombre} #${i + 1}`;
    if (!r || typeof r !== 'object') { falla(`${donde}: no es un registro válido.`); return false; }
    if (!esTexto(r.id)) { falla(`${donde}: no tiene id.`); return false; }
    if (ids.has(r.id)) falla(`${donde}: el id está repetido.`);
    ids.add(r.id);
    if (!esTexto(r.creadoEn) || !esTexto(r.modificadoEn)) falla(`${donde}: faltan las fechas de creación o modificación.`);
    if (typeof r.borrado !== 'boolean') falla(`${donde}: falta la marca de borrado.`);
    return true;
  };

  const idsCuentas = new Set();
  d.cuentas.forEach((c, i) => {
    if (!comunes('Cuenta', c, i, idsCuentas)) return;
    if (!esTexto(c.nombre)) falla(`Cuenta #${i + 1}: falta el nombre.`);
    if (!MONEDAS.includes(c.moneda)) falla(`Cuenta "${c.nombre}": moneda inválida.`);
    if (!TIPOS_CUENTA.includes(c.tipo)) falla(`Cuenta "${c.nombre}": tipo inválido.`);
    if (!Number.isSafeInteger(c.saldoInicial)) falla(`Cuenta "${c.nombre}": el saldo inicial tiene que ser un entero en centavos.`);
  });

  for (const clave of COLECCIONES_OPCIONALES) {
    if (d[clave] == null) continue;
    if (!Array.isArray(d[clave])) return { ok: false, errores: [`La lista de ${clave} del respaldo no es válida.`] };
    const ids = new Set();
    d[clave].forEach((r, i) => comunes(clave, r, i, ids));
  }

  const idsCategorias = new Set();
  d.categorias.forEach((c, i) => {
    if (!comunes('Categoría', c, i, idsCategorias)) return;
    if (!esTexto(c.nombre)) falla(`Categoría #${i + 1}: falta el nombre.`);
    if (!TIPOS_CATEGORIA.includes(c.tipo)) falla(`Categoría "${c.nombre}": tipo inválido.`);
  });

  const idsMovimientos = new Set();
  d.movimientos.forEach((m, i) => {
    if (!comunes('Movimiento', m, i, idsMovimientos)) return;
    const donde = `Movimiento #${i + 1}`;
    if (!TIPOS_MOVIMIENTO.includes(m.tipo)) falla(`${donde}: tipo inválido.`);
    if (!esFechaISO(m.fecha)) falla(`${donde}: fecha inválida.`);
    if (!Number.isSafeInteger(m.monto)) falla(`${donde}: el monto tiene que ser un entero en centavos.`);
    if (m.tipo === 'cambio' && !Number.isSafeInteger(m.montoDestino)) falla(`${donde}: falta el monto de destino del cambio.`);
    for (const clave of ['cuentaOrigenId', 'cuentaDestinoId']) {
      if (m[clave] != null && !idsCuentas.has(m[clave])) falla(`${donde}: usa una cuenta que no está en el respaldo.`);
    }
    if (m.categoriaId != null && !idsCategorias.has(m.categoriaId)) falla(`${donde}: usa una categoría que no está en el respaldo.`);
  });

  if (errores.length) return { ok: false, errores };
  const respaldo = migrarRespaldo(objeto);
  const vivos = (lista) => lista.filter((r) => !r.borrado).length;
  return {
    ok: true,
    errores: [],
    respaldo,
    resumen: {
      cuentas: vivos(d.cuentas),
      categorias: vivos(d.categorias),
      movimientos: vivos(d.movimientos),
      exportadoEn: objeto.exportadoEn ?? null,
    },
  };
}

/** Lee el texto de un archivo y lo valida (no lanza: devuelve errores en español). */
export function leerRespaldo(texto) {
  let objeto;
  try {
    objeto = JSON.parse(texto);
  } catch {
    return { ok: false, errores: ['El archivo no es un JSON válido.'] };
  }
  return validarRespaldo(objeto);
}

/**
 * ¿Hay que mostrar el recordatorio de respaldo? Si pasaron más de `dias` desde el último, o si nunca
 * se hizo uno y ya hay datos para respaldar.
 */
export function necesitaRecordatorio({ ultimoRespaldo, hoy, hayDatos, dias = DIAS_ENTRE_RESPALDOS }) {
  if (!hayDatos) return false;
  if (!ultimoRespaldo) return true;
  return diasEntre(ultimoRespaldo, hoy) > dias;
}

/** Baja un archivo de texto con el navegador. */
export function descargarArchivo(nombre, texto, tipo = 'application/json') {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
