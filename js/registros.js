// Helpers puros para crear y modificar registros (sin DOM ni IndexedDB).
//
// Todos los registros tienen: id (UUID), creadoEn, modificadoEn (ISO 8601) y borrado (booleano).
// El borrado es siempre lógico: nunca se elimina un registro físicamente.
// Esto facilita fusionar datos de dos dispositivos en el futuro (CLAUDE.md, sección 8).

/** Versión del esquema de datos. Tiene que coincidir con la cantidad de migraciones de db.js. */
export const SCHEMA_VERSION = 2;

/** Colecciones con registros completos (la configuración vive aparte, como clave/valor). */
export const COLECCIONES = ['cuentas', 'categorias', 'movimientos', 'recurrentes', 'tarjetas', 'comprasTarjeta'];

/** Colecciones agregadas después de la versión 1 (pueden faltar en respaldos viejos). */
export const COLECCIONES_OPCIONALES = ['recurrentes', 'tarjetas', 'comprasTarjeta'];

/** Registro nuevo: agrega id, fechas de auditoría y borrado = false. */
export function nuevoRegistro(datos, ahora = new Date()) {
  const iso = ahora.toISOString();
  return {
    ...datos,
    id: datos.id ?? crypto.randomUUID(),
    creadoEn: iso,
    modificadoEn: iso,
    borrado: false,
  };
}

/** Copia del registro con los cambios aplicados y modificadoEn actualizado. No cambia id ni creadoEn. */
export function modificarRegistro(registro, cambios, ahora = new Date()) {
  const { id: _id, creadoEn: _creadoEn, ...permitidos } = cambios;
  return {
    ...registro,
    ...permitidos,
    id: registro.id,
    creadoEn: registro.creadoEn,
    modificadoEn: ahora.toISOString(),
  };
}

/** Borrado lógico. */
export function borrarRegistro(registro, ahora = new Date()) {
  return modificarRegistro(registro, { borrado: true }, ahora);
}

/** Deshace un borrado lógico. */
export function restaurarRegistro(registro, ahora = new Date()) {
  return modificarRegistro(registro, { borrado: false }, ahora);
}

/** Registros no borrados. */
export function visibles(registros) {
  return registros.filter((r) => !r.borrado);
}
