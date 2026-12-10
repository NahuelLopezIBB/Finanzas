// Pestaña Movimientos: lista cronológica agrupada por día, con filtros y búsqueda en la nota.

import { h, reemplazar } from './dom.js';
import { filaMovimiento } from './filaMovimiento.js';
import { abrirFormularioMovimiento } from './formMovimiento.js';
import { editarCompraTarjeta } from './tarjetas.js';
import { ETIQUETA_TIPO_MOVIMIENTO } from './etiquetas.js';
import * as db from '../db.js';
import { etiquetaDia, formatearMonto, nombreMes, hoy } from '../formato.js';
import {
  filtrarMovimientos, agruparPorDia, mesesConMovimientos, resumenDeMovimientos, compraComoMovimiento, usoReciente, ordenarPorUso,
} from '../modelo.js';

const POR_PAGINA = 100;

// Los filtros se recuerdan mientras la app está abierta (al volver a la pestaña siguen como estaban).
const filtros = { texto: '', cuentaId: '', categoriaId: '', tipo: '', mes: '' };

export async function renderMovimientos() {
  const [cuentas, categorias, movimientosReales, tarjetas, compras] = await Promise.all([
    db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos'), db.listar('tarjetas'), db.listar('comprasTarjeta'),
  ]);
  // Las compras con tarjeta se listan junto con los movimientos (tocar una abre su edición).
  const movimientos = [
    ...movimientosReales,
    ...compras.map((c) => compraComoMovimiento(c, tarjetas.find((t) => t.id === c.tarjetaId))),
  ];
  const ctx = { cuentas, categorias, movimientos, tarjetas };
  let limite = POR_PAGINA;

  const lista = h('div', {});
  const resumen = h('p', { class: 'resumen-filtro' });
  const contador = h('p', { class: 'ayuda' });

  const opcion = (valor, texto) => h('option', { value: valor }, texto);
  const selector = (clave, etiqueta, opciones) => {
    const select = h('select', { 'aria-label': etiqueta, onchange: () => { filtros[clave] = select.value; limite = POR_PAGINA; dibujar(); } },
      opcion('', etiqueta), opciones.map(([v, t]) => opcion(v, t)));
    select.value = filtros[clave];
    return select;
  };

  const busqueda = h('input', {
    type: 'search', placeholder: 'Buscar en las notas', 'aria-label': 'Buscar en las notas', autocomplete: 'off',
    value: filtros.texto,
    oninput: () => { filtros.texto = busqueda.value; limite = POR_PAGINA; dibujar(); },
  });
  const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es');
  const selects = [
    selector('cuentaId', 'Todas las cuentas', ordenarPorUso(cuentas.filter((c) => !c.borrado), usoReciente(movimientosReales, compras)).map((c) => [c.id, `${c.emoji} ${c.nombre}`])),
    selector('categoriaId', 'Todas las categorías', categorias.filter((c) => !c.borrado).sort(porNombre).map((c) => [c.id, `${c.emoji} ${c.nombre}`])),
    selector('tipo', 'Todos los tipos', Object.entries(ETIQUETA_TIPO_MOVIMIENTO)),
    selector('mes', 'Todos los meses', mesesConMovimientos(movimientos).map((m) => [m, nombreMes(m)])),
  ];
  const limpiar = h('button', {
    class: 'btn chico secundario', type: 'button',
    onclick: () => {
      Object.assign(filtros, { texto: '', cuentaId: '', categoriaId: '', tipo: '', mes: '' });
      busqueda.value = '';
      selects.forEach((s) => { s.value = ''; });
      limite = POR_PAGINA;
      dibujar();
    },
  }, 'Limpiar filtros');

  function dibujar() {
    const filtrados = filtrarMovimientos(movimientos, filtros);
    const hayFiltro = Object.values(filtros).some(Boolean);
    limpiar.hidden = !hayFiltro;
    contador.textContent = hayFiltro
      ? `${filtrados.length} ${filtrados.length === 1 ? 'movimiento' : 'movimientos'}`
      : '';

    // Resumen de gastos e ingresos de lo que se está viendo.
    const r = resumenDeMovimientos(filtrados, cuentas);
    const partes = [];
    for (const moneda of ['ARS', 'USD']) {
      if (r[moneda].gastos) partes.push(`Gastos ${formatearMonto(r[moneda].gastos, moneda)}`);
      if (r[moneda].ingresos) partes.push(`Ingresos ${formatearMonto(r[moneda].ingresos, moneda)}`);
    }
    const conTarjeta = { ARS: 0, USD: 0 };
    for (const m of filtrados) {
      if (m.tipo !== 'compraTarjeta') continue;
      const moneda = cuentas.find((c) => c.id === tarjetas.find((t) => t.id === m.tarjetaId)?.cuentaPagoId)?.moneda ?? 'ARS';
      conTarjeta[moneda] += m.monto;
    }
    for (const moneda of ['ARS', 'USD']) if (conTarjeta[moneda]) partes.push(`Con tarjeta ${formatearMonto(conTarjeta[moneda], moneda)}`);
    resumen.textContent = hayFiltro ? partes.join(' · ') : '';

    if (filtrados.length === 0) {
      lista.replaceChildren(h('p', { class: 'vacio' }, hayFiltro ? 'No hay movimientos con esos filtros.' : 'Todavía no hay movimientos.'));
      return;
    }
    const visibles = filtrados.slice(0, limite);
    const hoyISO = hoy();
    reemplazar(lista,
      ...agruparPorDia(visibles).map((grupo) => h('section', { class: 'tarjeta' },
        h('h2', {}, etiquetaDia(grupo.fecha, hoyISO)),
        h('div', { class: 'lista' }, grupo.movimientos.map((m) => filaMovimiento(m, ctx, {
          alTocar: () => (m.tipo === 'compraTarjeta' ? editarCompraTarjeta(m.id) : abrirFormularioMovimiento(m.tipo, { movimiento: m })),
        }))))),
      filtrados.length > limite && h('button', {
        class: 'btn secundario bloque', type: 'button',
        onclick: () => { limite += POR_PAGINA; dibujar(); },
      }, `Mostrar más (${filtrados.length - limite} restantes)`),
    );
  }

  dibujar();
  return h('div', {},
    h('a', { class: 'btn chico secundario', href: '#reportes' }, '📊 Reportes mensuales'),
    h('div', { class: 'filtros' }, busqueda, h('div', { class: 'filtros-selects' }, selects)),
    h('div', { class: 'fila-resumen' }, contador, limpiar),
    resumen,
    lista);
}
