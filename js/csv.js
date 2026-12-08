// Exportación de movimientos a CSV para abrir en Excel / Google Sheets (sin DOM).
//
// Formato pensado para planillas en español: separador ";", decimal con coma y UTF-8 con BOM
// (así Excel respeta los acentos). "Monto" va con signo según cómo cambia la cuenta principal:
// gasto, transferencia y cambio restan de la cuenta de origen; ingreso suma a la de destino;
// interés y ajuste llevan su propio signo.

const SEPARADOR = ';';
const BOM = '﻿';
const NOMBRES_TIPO = { gasto: 'Gasto', ingreso: 'Ingreso', transferencia: 'Transferencia', cambio: 'Cambio', interes: 'Interés', ajuste: 'Ajuste' };

export const ENCABEZADOS = ['Fecha', 'Tipo', 'Categoría', 'Cuenta', 'Monto', 'Moneda', 'Cuenta destino', 'Monto destino', 'Moneda destino', 'Nota', 'Automático'];

/** 123456 → '1234,56'; -5 → '-0,05'. Sin separador de miles para que la planilla lo lea como número. */
export function centavosACSV(centavos) {
  const signo = centavos < 0 ? '-' : '';
  const abs = Math.abs(centavos);
  return `${signo}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

/**
 * Escapa un campo de texto: lo encierra en comillas si hace falta y neutraliza las fórmulas
 * (=, +, -, @) para que una nota no se ejecute al abrirla en una planilla.
 */
export function campoCSV(valor) {
  let texto = String(valor ?? '');
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[";\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

/** Texto CSV con todos los movimientos no borrados, del más viejo al más nuevo. */
export function movimientosACSV(movimientos, cuentas, categorias) {
  const cuenta = (id) => cuentas.find((c) => c.id === id);
  const categoria = (id) => categorias.find((c) => c.id === id);
  const filas = movimientos
    .filter((m) => !m.borrado)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.creadoEn ?? '').localeCompare(b.creadoEn ?? ''))
    .map((m) => {
      const origen = cuenta(m.cuentaOrigenId);
      const destino = cuenta(m.cuentaDestinoId);
      const sale = ['gasto', 'transferencia', 'cambio'].includes(m.tipo);
      const principal = sale ? origen : destino;
      const monto = sale ? -m.monto : m.monto;
      const hayDestino = m.tipo === 'transferencia' || m.tipo === 'cambio';
      return [
        m.fecha,
        NOMBRES_TIPO[m.tipo] ?? m.tipo,
        categoria(m.categoriaId)?.nombre ?? '',
        principal?.nombre ?? '',
        centavosACSV(monto),
        principal?.moneda ?? '',
        hayDestino ? destino?.nombre ?? '' : '',
        hayDestino ? centavosACSV(m.tipo === 'cambio' ? m.montoDestino : m.monto) : '',
        hayDestino ? destino?.moneda ?? '' : '',
        m.nota ?? '',
        m.automatico ? 'Sí' : '',
      ];
    });
  const campos = (fila) => fila.map((v, i) => (i === 4 || i === 7 ? v : campoCSV(v))).join(SEPARADOR);
  return BOM + [ENCABEZADOS, ...filas].map(campos).join('\r\n') + '\r\n';
}

export function nombreArchivoCSV(fechaISO) {
  return `movimientos-${fechaISO}.csv`;
}
