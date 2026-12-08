// Valores por defecto y paletas. Datos puros, sin DOM.

/** Paleta de 12 colores para cuentas y categorías (se ven bien en modo claro y oscuro). */
export const PALETA_COLORES = [
  '#ef4444', // rojo
  '#f97316', // naranja
  '#f59e0b', // ámbar
  '#eab308', // amarillo
  '#84cc16', // lima
  '#22c55e', // verde
  '#14b8a6', // turquesa
  '#06b6d4', // celeste
  '#3b82f6', // azul
  '#6366f1', // índigo
  '#a855f7', // violeta
  '#ec4899', // rosa
];

/** ~40 emojis útiles para elegir en la grilla (también se puede pegar cualquier otro). */
export const EMOJIS_SUGERIDOS = [
  '🛒', '🍔', '🍕', '☕', '🍷', '🚌', '🚗', '⛽', '🚕', '✈️',
  '🏠', '💡', '🔥', '💧', '📱', '🌐', '💊', '🏥', '📚', '🎓',
  '👕', '👟', '🎉', '🎬', '🎮', '📺', '🎁', '🐶', '🐱', '🧾',
  '🛠️', '🧹', '💈', '🏋️', '💰', '💼', '🏦', '📈', '💵', '🧩',
];

/**
 * Categorías que se crean la primera vez que se abre la app (pensadas para una persona en Argentina).
 * El orden de la lista define `orden` dentro de cada tipo.
 */
export const CATEGORIAS_POR_DEFECTO = [
  // Gastos
  { tipo: 'gasto', nombre: 'Supermercado', emoji: '🛒', color: '#22c55e' },
  { tipo: 'gasto', nombre: 'Comida afuera', emoji: '🍔', color: '#f97316' },
  { tipo: 'gasto', nombre: 'Transporte', emoji: '🚌', color: '#3b82f6' },
  { tipo: 'gasto', nombre: 'Auto y nafta', emoji: '⛽', color: '#6366f1' },
  { tipo: 'gasto', nombre: 'Alquiler y expensas', emoji: '🏠', color: '#a855f7' },
  { tipo: 'gasto', nombre: 'Servicios', emoji: '💡', color: '#eab308' },
  { tipo: 'gasto', nombre: 'Internet y celular', emoji: '📱', color: '#06b6d4' },
  { tipo: 'gasto', nombre: 'Salud', emoji: '💊', color: '#ef4444' },
  { tipo: 'gasto', nombre: 'Educación', emoji: '📚', color: '#14b8a6' },
  { tipo: 'gasto', nombre: 'Ropa', emoji: '👕', color: '#ec4899' },
  { tipo: 'gasto', nombre: 'Salidas y ocio', emoji: '🎉', color: '#f59e0b' },
  { tipo: 'gasto', nombre: 'Suscripciones', emoji: '📺', color: '#8b5cf6' },
  { tipo: 'gasto', nombre: 'Regalos', emoji: '🎁', color: '#f43f5e' },
  { tipo: 'gasto', nombre: 'Mascotas', emoji: '🐶', color: '#84cc16' },
  { tipo: 'gasto', nombre: 'Impuestos y tasas', emoji: '🧾', color: '#64748b' },
  { tipo: 'gasto', nombre: 'Otros gastos', emoji: '🧩', color: '#94a3b8' },
  // Ingresos
  { tipo: 'ingreso', nombre: 'Sueldo', emoji: '💰', color: '#22c55e' },
  { tipo: 'ingreso', nombre: 'Changas y extras', emoji: '💼', color: '#14b8a6' },
  { tipo: 'ingreso', nombre: 'Reintegros', emoji: '↩️', color: '#3b82f6' },
  { tipo: 'ingreso', nombre: 'Regalos recibidos', emoji: '🎁', color: '#ec4899' },
  { tipo: 'ingreso', nombre: 'Otros ingresos', emoji: '➕', color: '#94a3b8' },
];

/** Categorías por defecto con `orden` (1, 2, 3… dentro de cada tipo) y `archivada: false`. */
export function categoriasPorDefecto() {
  const contador = { gasto: 0, ingreso: 0 };
  return CATEGORIAS_POR_DEFECTO.map((c) => ({ ...c, orden: ++contador[c.tipo], archivada: false }));
}
