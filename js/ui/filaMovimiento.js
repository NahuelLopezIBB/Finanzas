// Cómo se muestra un movimiento en las listas (Inicio y Movimientos).

import { h } from './dom.js';
import { fila } from './componentes.js';
import { formatearMonto, formatearTipoCambio, etiquetaDia, hoy } from '../formato.js';
import { tipoCambioImplicito } from '../modelo.js';

const ICONOS = { transferencia: '🔁', cambio: '💱', interes: '📈', ajuste: '🛠️' };

/** Datos de presentación de un movimiento (sin DOM): emoji, color, título, detalle, texto de monto y signo. */
export function describirMovimiento(mov, { cuentas, categorias, tarjetas }) {
  const cuenta = (id) => cuentas.find((c) => c.id === id);
  const origen = cuenta(mov.cuentaOrigenId);
  const destino = cuenta(mov.cuentaDestinoId);
  const nota = mov.nota ? ` · ${mov.nota}` : '';

  switch (mov.tipo) {
    case 'gasto':
    case 'ingreso': {
      const categoria = categorias.find((c) => c.id === mov.categoriaId);
      const lugar = mov.tipo === 'gasto' ? origen : destino;
      return {
        emoji: categoria?.emoji ?? '❔',
        color: categoria?.color,
        titulo: categoria?.nombre ?? 'Sin categoría',
        detalle: `${lugar?.nombre ?? '—'}${nota}`,
        monto: formatearMonto(mov.monto, lugar?.moneda),
        signo: mov.tipo === 'gasto' ? 'neg' : 'pos',
      };
    }
    case 'transferencia':
      return {
        emoji: ICONOS.transferencia,
        titulo: 'Transferencia',
        detalle: `${origen?.nombre ?? '—'} → ${destino?.nombre ?? '—'}${nota}`,
        monto: formatearMonto(mov.monto, origen?.moneda),
        signo: '',
      };
    case 'cambio': {
      const tc = origen && tipoCambioImplicito(mov.monto, mov.montoDestino, origen.moneda);
      return {
        emoji: ICONOS.cambio,
        titulo: 'Cambio US$/$',
        detalle: `${origen?.nombre ?? '—'} → ${destino?.nombre ?? '—'}${tc ? ` · ${formatearTipoCambio(tc)}` : ''}${nota}`,
        monto: `${formatearMonto(mov.monto, origen?.moneda)} → ${formatearMonto(mov.montoDestino, destino?.moneda)}`,
        signo: '',
      };
    }
    case 'compraTarjeta': {
      const categoria = categorias.find((c) => c.id === mov.categoriaId);
      const tarjeta = (tarjetas ?? []).find((t) => t.id === mov.tarjetaId);
      const moneda = cuenta(tarjeta?.cuentaPagoId)?.moneda;
      const cuotas = mov.cuotas > 1 ? ` · ${mov.cuotas} cuotas de ${formatearMonto(Math.round(mov.monto / mov.cuotas), moneda)}` : '';
      return {
        emoji: categoria?.emoji ?? '❔', color: categoria?.color,
        titulo: categoria?.nombre ?? 'Sin categoría',
        detalle: `💳 ${tarjeta?.nombre ?? 'Tarjeta'}${cuotas}${nota}`,
        monto: formatearMonto(mov.monto, moneda), signo: 'neg',
      };
    }
    case 'interes':
    case 'ajuste':
      return {
        emoji: ICONOS[mov.tipo],
        titulo: mov.tipo === 'interes' ? (mov.automatico ? 'Interés diario' : 'Interés') : 'Ajuste',
        detalle: `${destino?.nombre ?? '—'}${mov.actualizacion ? ' · actualización de saldo' : ''}${nota}`,
        monto: formatearMonto(mov.monto, destino?.moneda),
        signo: mov.monto < 0 ? 'neg' : mov.monto > 0 ? 'pos' : '',
      };
    default:
      return { emoji: '❔', titulo: mov.tipo, detalle: '', monto: '', signo: '' };
  }
}

/** Fila tocable de un movimiento. Con `mostrarFecha` agrega el día al detalle ("Hoy · Galicia · nota"). */
export function filaMovimiento(mov, ctx, { mostrarFecha = false, alTocar }) {
  const d = describirMovimiento(mov, ctx);
  return fila({
    emoji: d.emoji,
    color: d.color,
    titulo: d.titulo,
    detalle: mostrarFecha ? `${etiquetaDia(mov.fecha, hoy())} · ${d.detalle}` : d.detalle,
    derecha: h('span', { class: `monto ${d.signo}` }, d.signo === 'neg' && !d.monto.startsWith('-') ? `-${d.monto}` : d.monto),
    alTocar,
  });
}
