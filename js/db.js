// Única capa de acceso a IndexedDB. Ningún otro archivo toca IndexedDB directamente.
//
// Stores:
//  - cuentas, categorias, movimientos, recurrentes, tarjetas, comprasTarjeta: registros completos (ver registros.js), clave `id`.
//  - config: pares { clave, valor } (tipo de cambio de referencia, último respaldo, etc.).
//
// El borrado es siempre lógico (borrado = true). `listar` oculta los borrados por defecto.

import {
  SCHEMA_VERSION, COLECCIONES, nuevoRegistro, modificarRegistro, borrarRegistro, restaurarRegistro,
} from './registros.js';
import { categoriasPorDefecto } from './defaults.js';

const NOMBRE_DB = 'finanzas';
const TODOS_LOS_STORES = [...COLECCIONES, 'config'];

/**
 * Migraciones explícitas. MIGRACIONES[n] lleva la base de la versión n a la n + 1.
 * Para cambiar el esquema: subir SCHEMA_VERSION en registros.js y agregar acá la migración nueva.
 */
const MIGRACIONES = [
  // 0 → 1: esquema inicial
  (db) => {
    db.createObjectStore('cuentas', { keyPath: 'id' });
    db.createObjectStore('categorias', { keyPath: 'id' });
    const movimientos = db.createObjectStore('movimientos', { keyPath: 'id' });
    movimientos.createIndex('fecha', 'fecha');
    db.createObjectStore('config', { keyPath: 'clave' });
  },
  // 1 → 2: gastos recurrentes, tarjetas de crédito y sus compras (sección 4.9)
  (db) => {
    db.createObjectStore('recurrentes', { keyPath: 'id' });
    db.createObjectStore('tarjetas', { keyPath: 'id' });
    db.createObjectStore('comprasTarjeta', { keyPath: 'id' });
  },
];

if (MIGRACIONES.length !== SCHEMA_VERSION) {
  throw new Error('db.js: la cantidad de migraciones no coincide con SCHEMA_VERSION.');
}

// ---------------------------------------------------------------------------
// Conexión y transacciones
// ---------------------------------------------------------------------------

let conexion = null;

export function abrirDB() {
  conexion ??= new Promise((resolve, reject) => {
    const pedido = indexedDB.open(NOMBRE_DB, SCHEMA_VERSION);
    pedido.onupgradeneeded = (evento) => {
      const db = pedido.result;
      for (let v = evento.oldVersion; v < SCHEMA_VERSION; v++) MIGRACIONES[v](db, pedido.transaction);
      pedido.transaction.objectStore('config').put({ clave: 'schemaVersion', valor: SCHEMA_VERSION });
    };
    pedido.onsuccess = () => {
      const db = pedido.result;
      db.onversionchange = () => {
        db.close();
        conexion = null;
      };
      resolve(db);
    };
    pedido.onerror = () => {
      conexion = null;
      reject(pedido.error);
    };
    pedido.onblocked = () => {
      conexion = null;
      reject(new Error('La base está abierta en otra pestaña con una versión anterior. Cerrala y probá de nuevo.'));
    };
  });
  return conexion;
}

/** Convierte un IDBRequest en una promesa. */
function pedir(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Corre `fn(tx)` dentro de una transacción y resuelve cuando se confirma. Si `fn` falla, se revierte todo. */
async function ejecutar(stores, modo, fn) {
  const db = await abrirDB();
  const tx = db.transaction(stores, modo);
  const fin = new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada.'));
  });
  let resultado;
  try {
    resultado = await fn(tx);
  } catch (error) {
    try { tx.abort(); } catch { /* ya terminó */ }
    await fin.catch(() => {});
    throw error;
  }
  await fin;
  return resultado;
}

// ---------------------------------------------------------------------------
// Registros
// ---------------------------------------------------------------------------

function validarStore(store) {
  if (!COLECCIONES.includes(store)) throw new Error(`Colección desconocida: ${store}`);
}

/** Todos los registros de una colección (sin los borrados, salvo que se pida). */
export async function listar(store, { incluirBorrados = false } = {}) {
  validarStore(store);
  const todos = await ejecutar([store], 'readonly', (tx) => pedir(tx.objectStore(store).getAll()));
  return incluirBorrados ? todos : todos.filter((r) => !r.borrado);
}

/** Un registro por id (aunque esté borrado) o undefined. */
export async function obtener(store, id) {
  validarStore(store);
  return ejecutar([store], 'readonly', (tx) => pedir(tx.objectStore(store).get(id)));
}

/**
 * Aplica varias operaciones en una sola transacción: o se guardan todas o ninguna.
 * Operaciones: { store, accion: 'crear', datos } | { store, accion: 'actualizar', id, datos }
 *            | { store, accion: 'borrar' | 'restaurar', id } | { store: 'config', accion: 'poner', datos: { clave, valor } }
 * Devuelve los registros resultantes, en el mismo orden.
 */
export function guardarLote(operaciones) {
  for (const op of operaciones) {
    if (op.store !== 'config') validarStore(op.store);
  }
  const stores = [...new Set(operaciones.map((op) => op.store))];
  return ejecutar(stores, 'readwrite', async (tx) => {
    const resultados = [];
    for (const op of operaciones) {
      const almacen = tx.objectStore(op.store);
      let registro;
      if (op.accion === 'poner') {
        registro = op.datos;
      } else if (op.accion === 'crear') {
        registro = nuevoRegistro(op.datos);
        await pedir(almacen.add(registro));
        resultados.push(registro);
        continue;
      } else {
        const actual = await pedir(almacen.get(op.id));
        if (!actual) throw new Error(`No existe el registro ${op.store}/${op.id}.`);
        if (op.accion === 'actualizar') registro = modificarRegistro(actual, op.datos);
        else if (op.accion === 'borrar') registro = borrarRegistro(actual);
        else if (op.accion === 'restaurar') registro = restaurarRegistro(actual);
        else throw new Error(`Acción desconocida: ${op.accion}`);
      }
      await pedir(almacen.put(registro));
      resultados.push(registro);
    }
    return resultados;
  });
}

export async function crear(store, datos) {
  return (await guardarLote([{ store, accion: 'crear', datos }]))[0];
}

export async function actualizar(store, id, datos) {
  return (await guardarLote([{ store, accion: 'actualizar', id, datos }]))[0];
}

/** Borrado lógico. */
export async function borrar(store, id) {
  return (await guardarLote([{ store, accion: 'borrar', id }]))[0];
}

/** Deshace un borrado lógico. */
export async function restaurar(store, id) {
  return (await guardarLote([{ store, accion: 'restaurar', id }]))[0];
}

// ---------------------------------------------------------------------------
// Configuración (clave / valor)
// ---------------------------------------------------------------------------

export async function leerConfig(clave, porDefecto = null) {
  const fila = await ejecutar(['config'], 'readonly', (tx) => pedir(tx.objectStore('config').get(clave)));
  return fila ? fila.valor : porDefecto;
}

export async function guardarConfig(clave, valor) {
  await ejecutar(['config'], 'readwrite', (tx) => pedir(tx.objectStore('config').put({ clave, valor })));
}

// ---------------------------------------------------------------------------
// Primer arranque
// ---------------------------------------------------------------------------

/** Crea las categorías por defecto la primera vez. Devuelve true si las creó. */
export function inicializarSiHaceFalta() {
  return ejecutar(['categorias', 'config'], 'readwrite', async (tx) => {
    const marca = await pedir(tx.objectStore('config').get('inicializado'));
    if (marca?.valor) return false;
    for (const datos of categoriasPorDefecto()) {
      await pedir(tx.objectStore('categorias').add(nuevoRegistro(datos)));
    }
    await pedir(tx.objectStore('config').put({ clave: 'inicializado', valor: true }));
    return true;
  });
}

// ---------------------------------------------------------------------------
// Respaldo: volcado completo y reemplazo total
// ---------------------------------------------------------------------------

/** Todo el contenido (incluidos los registros borrados): { cuentas, categorias, movimientos, config: [{clave, valor}] }. */
export async function exportarTodo() {
  return ejecutar(TODOS_LOS_STORES, 'readonly', async (tx) => {
    const datos = {};
    for (const store of TODOS_LOS_STORES) datos[store] = await pedir(tx.objectStore(store).getAll());
    return datos;
  });
}

/**
 * Reemplaza TODO el contenido por el de `datos` (mismo formato que exportarTodo), en una sola
 * transacción: si algo falla, queda la base anterior intacta.
 */
export async function reemplazarTodo(datos) {
  await ejecutar(TODOS_LOS_STORES, 'readwrite', async (tx) => {
    for (const store of TODOS_LOS_STORES) {
      const almacen = tx.objectStore(store);
      await pedir(almacen.clear());
      for (const fila of datos[store] ?? []) await pedir(almacen.put(fila));
    }
    const config = tx.objectStore('config');
    await pedir(config.put({ clave: 'schemaVersion', valor: SCHEMA_VERSION }));
    await pedir(config.put({ clave: 'inicializado', valor: true }));
  });
}

/**
 * Borra TODA la base del teléfono (para "Olvidé mi PIN"). Hay que recargar la app después: al abrirla de
 * nuevo se crea una base vacía con las categorías por defecto.
 */
export async function borrarBaseCompleta() {
  const abierta = await abrirDB().catch(() => null);
  abierta?.close();
  conexion = null;
  await new Promise((resolve, reject) => {
    const pedido = indexedDB.deleteDatabase(NOMBRE_DB);
    pedido.onsuccess = () => resolve();
    pedido.onerror = () => reject(pedido.error);
    pedido.onblocked = () => resolve();
  });
}
