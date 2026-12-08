// Formateo y parseo de montos y fechas. Lógica pura: no toca el DOM.
//
// Convenciones:
//  - Los montos son enteros en centavos (nunca floats).
//  - Las fechas de los movimientos son strings 'AAAA-MM-DD' (día local, sin hora).
//  - Formato Argentina (es-AR): coma decimal y punto de miles.

const SIMBOLOS = { ARS: '$', USD: 'US$' };

const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_LARGOS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

// ---------------------------------------------------------------------------
// Montos
// ---------------------------------------------------------------------------

/**
 * Convierte lo que escribió la persona en centavos enteros.
 * Acepta coma o punto como decimal y punto o coma como separador de miles:
 *   "1.234,56" → 123456   "1234,5" → 123450   "1234.56" → 123456
 *   "1.234" → 123400 (un solo punto seguido de exactamente 3 dígitos es de miles)
 *   "12.5" → 1250
 * Devuelve null si el texto no es un monto válido (o tiene más de 2 decimales).
 * Los negativos solo se aceptan con { permitirNegativo: true }.
 */
export function parsearMonto(texto, { permitirNegativo = false } = {}) {
  if (typeof texto === 'number') texto = String(texto);
  if (typeof texto !== 'string') return null;

  let s = texto.replace(/\s+/g, '').replace(/u\$s|us\$|\$/gi, '');

  let negativo = false;
  if (s.startsWith('-') || s.startsWith('−')) {
    negativo = true;
    s = s.slice(1);
  }
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;

  const hayComa = s.includes(',');
  const hayPunto = s.includes('.');
  let enteroTxt;
  let decimalTxt = '';

  if (hayComa && hayPunto) {
    // El separador que aparece último es el decimal; el otro es de miles.
    const sepDecimal = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const sepMiles = sepDecimal === ',' ? '.' : ',';
    const partes = s.split(sepDecimal);
    if (partes.length !== 2) return null;
    const [parteEntera, parteDecimal] = partes;
    if (parteDecimal.includes(sepMiles)) return null;
    const gruposValidos = sepMiles === '.' ? /^\d{1,3}(\.\d{3})+$/ : /^\d{1,3}(,\d{3})+$/;
    if (!gruposValidos.test(parteEntera)) return null;
    enteroTxt = parteEntera.split(sepMiles).join('');
    decimalTxt = parteDecimal;
  } else if (hayComa) {
    const partes = s.split(',');
    if (partes.length !== 2) return null;
    [enteroTxt, decimalTxt] = partes;
  } else if (hayPunto) {
    const partes = s.split('.');
    if (partes.length > 2) {
      // Varios puntos: solo pueden ser separadores de miles.
      if (!/^\d{1,3}(\.\d{3})+$/.test(s)) return null;
      enteroTxt = partes.join('');
    } else if (partes[1].length === 3 && /^[1-9]\d{0,2}$/.test(partes[0])) {
      // "1.234": miles, no decimales.
      enteroTxt = partes.join('');
    } else {
      [enteroTxt, decimalTxt] = partes;
    }
  } else {
    enteroTxt = s;
  }

  if (!/^\d*$/.test(enteroTxt) || !/^\d*$/.test(decimalTxt)) return null;
  if (decimalTxt.length > 2) return null;
  if (enteroTxt.length > 12) return null;

  const centavos = Number(enteroTxt || '0') * 100 + Number(decimalTxt.padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(centavos)) return null;
  if (centavos === 0) return 0; // evita devolver -0
  if (negativo && !permitirNegativo) return null;
  return negativo ? -centavos : centavos;
}

/** 123456 → "1.234,56" (sin símbolo de moneda). */
export function formatearNumero(centavos) {
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const entero = Math.trunc(abs / 100);
  const decimales = String(abs % 100).padStart(2, '0');
  const conMiles = String(entero).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negativo ? '-' : ''}${conMiles},${decimales}`;
}

/** 1234567 → "$ 12.345,67"   (USD) 123400 → "US$ 1.234,00"   Negativo: "-$ 12,00". */
export function formatearMonto(centavos, moneda = 'ARS') {
  const simbolo = SIMBOLOS[moneda] ?? moneda;
  const texto = formatearNumero(Math.abs(centavos));
  return `${centavos < 0 ? '-' : ''}${simbolo} ${texto}`;
}

/** Valor para precargar un campo de monto al editar: 123456 → "1234,56", 123400 → "1234". */
export function montoAInput(centavos) {
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const entero = Math.trunc(abs / 100);
  const dec = abs % 100;
  const texto = dec === 0 ? String(entero) : `${entero},${String(dec).padStart(2, '0')}`;
  return negativo ? `-${texto}` : texto;
}

/** Tipo de cambio en centavos de peso por dólar: 121550 → "1 US$ = $ 1.215,50". */
export function formatearTipoCambio(centavosPorDolar) {
  return `1 US$ = ${formatearMonto(centavosPorDolar, 'ARS')}`;
}

/** Porcentaje a partir de una fracción: 0.3456 → "34,56 %". */
export function formatearPorcentaje(fraccion, decimales = 2) {
  const texto = (fraccion * 100).toFixed(decimales).replace('.', ',');
  const [entero, dec] = texto.split(',');
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${conMiles}${dec ? ',' + dec : ''} %`;
}

// ---------------------------------------------------------------------------
// Fechas ('AAAA-MM-DD', día local)
// ---------------------------------------------------------------------------

function dosDigitos(n) {
  return String(n).padStart(2, '0');
}

/** Date → 'AAAA-MM-DD' usando el día local (no UTC). */
export function aFechaISO(date) {
  return `${date.getFullYear()}-${dosDigitos(date.getMonth() + 1)}-${dosDigitos(date.getDate())}`;
}

/** Fecha de hoy ('AAAA-MM-DD'). Se puede pasar un Date para los tests. */
export function hoy(ahora = new Date()) {
  return aFechaISO(ahora);
}

/** Devuelve true si el string es una fecha de calendario válida 'AAAA-MM-DD'. */
export function esFechaISO(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [a, m, d] = texto.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

function aUTC(fechaISO) {
  const [a, m, d] = fechaISO.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

/** Cantidad de días de `desde` a `hasta` (negativa si `hasta` es anterior). */
export function diasEntre(desde, hasta) {
  return Math.round((aUTC(hasta) - aUTC(desde)) / 86400000);
}

/** Suma (o resta, con n negativo) días a una fecha. */
export function sumarDias(fechaISO, n) {
  const f = new Date(aUTC(fechaISO) + n * 86400000);
  return `${f.getUTCFullYear()}-${dosDigitos(f.getUTCMonth() + 1)}-${dosDigitos(f.getUTCDate())}`;
}

/** '2026-12-08' → '2026-12'. */
export function mesDe(fechaISO) {
  return fechaISO.slice(0, 7);
}

/** Mes 'AAAA-MM' desplazado n meses (negativo = hacia atrás): ('2026-01', -1) → '2025-12'. */
export function sumarMeses(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** '2026-12' → 'diciembre 2026'. */
export function nombreMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  return `${MESES_LARGOS[m - 1]} ${a}`;
}

/** '2026-12-08' → '8 dic 2026'. */
export function formatearFecha(fechaISO) {
  const [a, m, d] = fechaISO.split('-').map(Number);
  return `${d} ${MESES_CORTOS[m - 1]} ${a}`;
}

/**
 * Título de un grupo diario en la lista de movimientos:
 * "Hoy", "Ayer", o "mar 8 dic" (con el año si no es el actual).
 */
export function etiquetaDia(fechaISO, hoyISO = hoy()) {
  if (fechaISO === hoyISO) return 'Hoy';
  if (fechaISO === sumarDias(hoyISO, -1)) return 'Ayer';
  const [a, m, d] = fechaISO.split('-').map(Number);
  const diaSemana = DIAS_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  const base = `${diaSemana} ${d} ${MESES_CORTOS[m - 1]}`;
  return a === Number(hoyISO.slice(0, 4)) ? base : `${base} ${a}`;
}
