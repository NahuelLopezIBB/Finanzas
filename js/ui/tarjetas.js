// Pantalla Tarjetas (#tarjetas): tarjetas de crédito, compras en cuotas, resúmenes y pago del resumen.

import { h } from './dom.js';
import { abrirHoja, confirmar, mostrarAviso } from './hoja.js';
import { campo, campoMonto, cajaErrores, fila } from './componentes.js';
import { grillaCategorias } from './formComun.js';
import { refrescarVista } from './navegacion.js';
import * as db from '../db.js';
import { pagarResumen, deshacerPago } from '../tarjetas.js';
import { formatearMonto, formatearFecha, hoy, nombreMes, diasEntre } from '../formato.js';
import { cuentasActivas, estadoDeTarjeta, validarTarjeta, validarCompra, validarFechasDeResumen, cuotasDeCompra, usoReciente, ordenarPorUso } from '../modelo.js';

const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es');

async function cargarContexto() {
  const [cuentas, categorias, movimientos, tarjetas, compras] = await Promise.all([
    db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos'), db.listar('tarjetas'), db.listar('comprasTarjeta'),
  ]);
  return { cuentas, categorias, movimientos, tarjetas, compras };
}

const monedaDe = (ctx, tarjeta) => ctx.cuentas.find((c) => c.id === tarjeta.cuentaPagoId)?.moneda ?? 'ARS';

/** Texto del vencimiento con urgencia: "vence en 3 días", "vence hoy", "vencido hace 2 días". */
export function textoVencimiento(fecha, hoyISO = hoy()) {
  const d = diasEntre(hoyISO, fecha);
  if (d > 1) return `vence en ${d} días (${formatearFecha(fecha)})`;
  if (d === 1) return `vence mañana (${formatearFecha(fecha)})`;
  if (d === 0) return 'vence hoy';
  return `vencido hace ${-d} ${d === -1 ? 'día' : 'días'} (${formatearFecha(fecha)})`;
}

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------

export async function renderTarjetas() {
  const ctx = await cargarContexto();
  const activas = ctx.tarjetas.filter((t) => !t.archivada).sort(porNombre);
  const archivadas = ctx.tarjetas.filter((t) => t.archivada).sort(porNombre);
  return h('div', {},
    h('a', { class: 'btn chico secundario', href: '#inicio' }, '← Inicio'),
    activas.length === 0 && h('p', { class: 'vacio' }, 'Todavía no cargaste ninguna tarjeta de crédito.'),
    activas.map((t) => tarjetaCompleta(ctx, t)),
    archivadas.length > 0 && h('details', { class: 'archivadas' },
      h('summary', {}, `Archivadas (${archivadas.length})`),
      h('div', { class: 'lista' }, archivadas.map((t) => fila({ emoji: '💳', titulo: t.nombre, alTocar: () => formularioTarjeta(ctx, t) })))),
    h('button', { class: 'btn bloque', type: 'button', onclick: () => formularioTarjeta(ctx, null) }, '+ Nueva tarjeta'));
}

function tarjetaCompleta(ctx, tarjeta) {
  const moneda = monedaDe(ctx, tarjeta);
  const estado = estadoDeTarjeta(tarjeta, ctx.compras, ctx.movimientos);
  const p = estado.proximo;
  const cuentaPago = ctx.cuentas.find((c) => c.id === tarjeta.cuentaPagoId);
  return h('section', { class: 'tarjeta' },
    h('h2', {}, `💳 ${tarjeta.nombre}`),
    h('p', { class: 'ayuda' }, `Se paga desde ${cuentaPago?.nombre ?? '—'} · cierra el ${tarjeta.diaCierre}, vence el ${tarjeta.diaVencimiento}`),
    p
      ? h('div', {},
        h('div', { class: 'ayuda' }, `Resumen de ${nombreMes(p.mes)} · cierra el ${formatearFecha(p.cierre)}${tarjeta.fechas?.[p.mes] ? ' (fechas propias)' : ''}`),
        h('div', { class: 'total' }, formatearMonto(p.total, moneda)),
        h('div', { class: `variacion ${diasEntre(hoy(), p.vencimiento) <= 3 ? 'mala' : ''}` }, textoVencimiento(p.vencimiento)),
        estado.deuda > p.total && h('div', { class: 'ayuda' }, `Deuda total con cuotas futuras: ${formatearMonto(estado.deuda, moneda)}`))
      : h('p', { class: 'vacio' }, 'No tenés resúmenes pendientes.'),
    h('div', { class: 'botones-cuenta' },
      h('button', { class: 'btn chico', type: 'button', onclick: () => formularioCompra(ctx, tarjeta, null) }, '+ Compra'),
      p && h('button', { class: 'btn chico secundario', type: 'button', onclick: () => formularioPago(ctx, tarjeta, p) }, 'Pagar resumen'),
      p && h('button', { class: 'btn chico secundario', type: 'button', onclick: () => formularioFechas(ctx, tarjeta, p) }, 'Cambiar fechas'),
      h('button', { class: 'btn chico secundario', type: 'button', onclick: () => detalle(ctx, tarjeta) }, 'Ver detalle'),
      h('button', { class: 'btn chico secundario', type: 'button', onclick: () => formularioTarjeta(ctx, tarjeta) }, 'Editar')));
}

/** Abre la edición de una compra desde otras pantallas (por ejemplo la lista de Movimientos). */
export async function editarCompraTarjeta(compraId) {
  const ctx = await cargarContexto();
  const compra = ctx.compras.find((c) => c.id === compraId);
  const tarjeta = compra && ctx.tarjetas.find((t) => t.id === compra.tarjetaId);
  if (tarjeta) formularioCompra(ctx, tarjeta, compra);
}

// ---------------------------------------------------------------------------
// Detalle de resúmenes
// ---------------------------------------------------------------------------

function detalle(ctx, tarjeta) {
  const moneda = monedaDe(ctx, tarjeta);
  const { resumenes } = estadoDeTarjeta(tarjeta, ctx.compras, ctx.movimientos);
  const impagos = resumenes.filter((r) => !r.pagado);
  const pagados = resumenes.filter((r) => r.pagado).slice(-2);
  // Desde acá los formularios se abren sin cerrar antes esta hoja: abrirHoja reemplaza el contenido. Cerrar y
  // reabrir en el mismo toque hace que el cierre (que es asíncrono) cierre también la hoja nueva.
  abrirHoja(`Detalle de ${tarjeta.nombre}`, () => {
    const bloque = (r) => h('section', { class: 'tarjeta' },
      h('h2', {}, `${nombreMes(r.mes)}${r.pagado ? ' · pagado ✓' : ''}`),
      h('div', { class: 'ayuda' }, `Cierra el ${formatearFecha(r.cierre)} · vence el ${formatearFecha(r.vencimiento)}`),
      h('div', { class: 'lista' }, r.items.map(({ compra, cuota }) => {
        const categoria = ctx.categorias.find((c) => c.id === compra.categoriaId);
        return fila({
          emoji: categoria?.emoji ?? '❔', color: categoria?.color,
          titulo: compra.nota || categoria?.nombre || 'Compra',
          detalle: `${formatearFecha(compra.fecha)}${cuota.de > 1 ? ` · cuota ${cuota.numero}/${cuota.de}` : ''}`,
          derecha: h('span', { class: 'monto' }, formatearMonto(cuota.monto, moneda)),
          alTocar: () => formularioCompra(ctx, tarjeta, compra),
        });
      })),
      h('p', { class: 'total' }, formatearMonto(r.total, moneda)),
      h('button', { class: 'btn chico secundario', type: 'button', onclick: () => formularioFechas(ctx, tarjeta, r) }, 'Cambiar fechas'));
    return h('div', {},
      resumenes.length === 0 && h('p', { class: 'vacio' }, 'Todavía no hay compras.'),
      [...pagados, ...impagos].map(bloque));
  });
}

// ---------------------------------------------------------------------------
// Formularios
// ---------------------------------------------------------------------------

function formularioTarjeta(ctx, tarjeta) {
  const nueva = !tarjeta;
  const cuentas = ordenarPorUso(cuentasActivas(ctx.cuentas).filter((c) => c.tipo !== 'efectivo'), usoReciente(ctx.movimientos, ctx.compras));
  if (cuentas.length === 0) { mostrarAviso('Primero creá la cuenta bancaria desde la que pagás la tarjeta'); return; }
  abrirHoja(nueva ? 'Nueva tarjeta' : 'Editar tarjeta', (cerrar) => {
    const nombre = h('input', { type: 'text', maxlength: 40, autocomplete: 'off', placeholder: 'Ej: Visa Galicia', value: tarjeta?.nombre ?? '', 'aria-label': 'Nombre' });
    const cuenta = h('select', { 'aria-label': 'Cuenta de pago' }, cuentas.map((c) => h('option', { value: c.id }, `${c.emoji} ${c.nombre} (${c.moneda})`)));
    cuenta.value = cuentas.some((c) => c.id === tarjeta?.cuentaPagoId) ? tarjeta.cuentaPagoId : cuentas[0].id;
    const dia = (valor, etiqueta) => h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, autocomplete: 'off', value: valor ?? '', 'aria-label': etiqueta, placeholder: '1 a 31' });
    const cierre = dia(tarjeta?.diaCierre, 'Día de cierre');
    const vencimiento = dia(tarjeta?.diaVencimiento, 'Día de vencimiento');
    const errores = cajaErrores();
    const aDia = (t) => (/^\d{1,2}$/.test(t.trim()) ? Number(t) : NaN);

    async function guardar() {
      const datos = { nombre: nombre.value.trim(), cuentaPagoId: cuenta.value, diaCierre: aDia(cierre.value), diaVencimiento: aDia(vencimiento.value) };
      const lista = validarTarjeta(datos, { cuentas: ctx.cuentas, tarjetas: ctx.tarjetas, idActual: tarjeta?.id ?? null });
      if (lista.length) return errores.mostrar(lista);
      if (nueva) await db.crear('tarjetas', { ...datos, archivada: false });
      else await db.actualizar('tarjetas', tarjeta.id, datos);
      cerrar(); mostrarAviso('Tarjeta guardada'); refrescarVista();
    }
    async function alternarArchivo() {
      await db.actualizar('tarjetas', tarjeta.id, { archivada: !tarjeta.archivada });
      cerrar(); mostrarAviso(tarjeta.archivada ? 'Tarjeta reactivada' : 'Tarjeta archivada'); refrescarVista();
    }
    async function borrar() {
      const ok = await confirmar({ titulo: `¿Borrar "${tarjeta.nombre}"?`, mensaje: 'Se borran también sus compras en cuotas. Los pagos de resúmenes que ya hiciste quedan como gastos.', textoOk: 'Borrar', peligro: true });
      if (!ok) return;
      await db.guardarLote([
        ...ctx.compras.filter((c) => c.tarjetaId === tarjeta.id).map((c) => ({ store: 'comprasTarjeta', accion: 'borrar', id: c.id })),
        { store: 'tarjetas', accion: 'borrar', id: tarjeta.id },
      ]);
      cerrar(); mostrarAviso('Tarjeta borrada'); refrescarVista();
    }
    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      campo('Nombre', nombre),
      campo('Se paga desde', cuenta, 'La tarjeta usa la moneda de esta cuenta.'),
      campo('Día de cierre habitual', cierre),
      campo('Día de vencimiento habitual', vencimiento, 'Si cambian mes a mes, después ajustás cada resumen con "Cambiar fechas".'),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn', type: 'submit' }, 'Guardar'),
        !nueva && h('button', { class: 'btn secundario', type: 'button', onclick: alternarArchivo }, tarjeta.archivada ? 'Reactivar' : 'Archivar'),
        !nueva && h('button', { class: 'btn peligro', type: 'button', onclick: borrar }, 'Borrar')));
  });
}

/** Fechas propias de un resumen (para tarjetas que cambian el cierre y el vencimiento mes a mes). */
function formularioFechas(ctx, tarjeta, resumen) {
  abrirHoja(`Fechas de ${nombreMes(resumen.mes)}`, (cerrar) => {
    const cierre = h('input', { type: 'date', value: resumen.cierre, 'aria-label': 'Fecha de cierre' });
    const vencimiento = h('input', { type: 'date', value: resumen.vencimiento, 'aria-label': 'Fecha de vencimiento' });
    const errores = cajaErrores();
    async function guardar() {
      const lista = validarFechasDeResumen(resumen.mes, { cierre: cierre.value, vencimiento: vencimiento.value });
      if (lista.length) return errores.mostrar(lista);
      await db.actualizar('tarjetas', tarjeta.id, { fechas: { ...tarjeta.fechas, [resumen.mes]: { cierre: cierre.value, vencimiento: vencimiento.value } } });
      cerrar(); mostrarAviso('Fechas guardadas'); refrescarVista();
    }
    async function restablecer() {
      const { [resumen.mes]: _quitada, ...resto } = tarjeta.fechas ?? {};
      await db.actualizar('tarjetas', tarjeta.id, { fechas: resto });
      cerrar(); mostrarAviso('Se usan las fechas habituales'); refrescarVista();
    }
    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      h('p', { class: 'ayuda' }, `Resumen que cierra en ${nombreMes(resumen.mes)}. Las compras se reparten entre resúmenes según estas fechas: hasta el día de cierre inclusive entran en este resumen.`),
      campo('Cierre', cierre),
      campo('Vencimiento', vencimiento),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn', type: 'submit' }, 'Guardar fechas'),
        tarjeta.fechas?.[resumen.mes] && h('button', { class: 'btn secundario', type: 'button', onclick: restablecer }, 'Volver a las fechas habituales')));
  });
}

function formularioCompra(ctx, tarjeta, compra) {
  const nueva = !compra;
  const moneda = monedaDe(ctx, tarjeta);
  const categoriasGasto = ctx.categorias.filter((c) => c.tipo === 'gasto' && !c.archivada).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  abrirHoja(nueva ? `Compra con ${tarjeta.nombre}` : 'Editar compra', (cerrar) => {
    const monto = campoMonto({ centavos: compra?.monto ?? null, moneda, autofocus: nueva });
    monto.input.classList.add('grande');
    const cuotas = h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, autocomplete: 'off', value: String(compra?.cuotas ?? 1), 'aria-label': 'Cantidad de cuotas' });
    const ayudaCuotas = h('p', { class: 'ayuda' });
    const actualizarAyuda = () => {
      const n = Number(cuotas.value);
      const m = monto.vacio() ? null : monto.valor();
      ayudaCuotas.textContent = Number.isInteger(n) && n > 1 && m ? `${n} cuotas de ${formatearMonto(Math.round(m / n), moneda)}` : '';
    };
    cuotas.addEventListener('input', actualizarAyuda);
    monto.input.addEventListener('input', actualizarAyuda);
    const chips = h('div', { class: 'chips' }, [1, 3, 6, 12].map((n) => h('button', {
      class: 'btn chico secundario', type: 'button', onclick: () => { cuotas.value = String(n); actualizarAyuda(); },
    }, n === 1 ? '1 pago' : `${n} cuotas`)));
    const categorias = grillaCategorias(categoriasGasto, compra?.categoriaId ?? null);
    const nota = h('input', { type: 'text', autocomplete: 'off', maxlength: 120, placeholder: 'Motivo (opcional)', value: compra?.nota ?? '', 'aria-label': 'Motivo' });
    const fecha = h('input', { type: 'date', value: compra?.fecha ?? hoy(), 'aria-label': 'Fecha' });
    const errores = cajaErrores();
    actualizarAyuda();

    async function guardar() {
      const datos = {
        tarjetaId: tarjeta.id, fecha: fecha.value, monto: monto.valor(),
        cuotas: /^\d{1,2}$/.test(cuotas.value.trim()) ? Number(cuotas.value) : NaN,
        categoriaId: categorias.valor(), nota: nota.value.trim(),
      };
      const lista = validarCompra(datos, ctx);
      if (lista.length) return errores.mostrar(lista);
      if (nueva) {
        const creada = await db.crear('comprasTarjeta', datos);
        cerrar();
        mostrarAviso(`Compra de ${formatearMonto(datos.monto, moneda)} guardada`, {
          accion: { texto: 'Deshacer', alHacer: async () => { await db.borrar('comprasTarjeta', creada.id); mostrarAviso('Compra deshecha'); refrescarVista(); } },
        });
      } else {
        await db.actualizar('comprasTarjeta', compra.id, datos);
        cerrar(); mostrarAviso('Cambios guardados');
      }
      refrescarVista();
    }
    async function borrar() {
      const ok = await confirmar({ titulo: '¿Borrar esta compra?', mensaje: 'Se quitan también sus cuotas de los resúmenes.', textoOk: 'Borrar', peligro: true });
      if (!ok) return;
      await db.borrar('comprasTarjeta', compra.id);
      cerrar();
      mostrarAviso('Compra borrada', { accion: { texto: 'Deshacer', alHacer: async () => { await db.restaurar('comprasTarjeta', compra.id); refrescarVista(); } } });
      refrescarVista();
    }
    const resumenPagado = compra && cuotasDeCompra(compra, tarjeta).length > 0
      && estadoDeTarjeta(tarjeta, ctx.compras, ctx.movimientos).resumenes.some((r) => r.pagado && r.items.some((i) => i.compra.id === compra.id));

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      resumenPagado && h('p', { class: 'ayuda' }, 'Ojo: alguna cuota de esta compra ya está en un resumen pagado. Si cambiás el monto, los gastos ya generados no se modifican.'),
      campo('Monto total', monto.el),
      campo('Cuotas', cuotas),
      chips,
      ayudaCuotas,
      campo('Categoría', categorias.el),
      campo('Motivo', nota),
      campo('Fecha de la compra', fecha),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn', type: 'submit' }, nueva ? 'Guardar compra' : 'Guardar cambios'),
        !nueva && h('button', { class: 'btn peligro', type: 'button', onclick: borrar }, 'Borrar')));
  });
}

function formularioPago(ctx, tarjeta, resumen) {
  const moneda = monedaDe(ctx, tarjeta);
  const cuentas = ordenarPorUso(cuentasActivas(ctx.cuentas).filter((c) => c.moneda === moneda), usoReciente(ctx.movimientos, ctx.compras));
  const gastos = ctx.categorias.filter((c) => c.tipo === 'gasto' && !c.archivada);
  const porDefecto = gastos.find((c) => /impuestos/i.test(c.nombre)) ?? gastos[0];
  abrirHoja(`Pagar ${tarjeta.nombre}`, (cerrar) => {
    const cuenta = h('select', { 'aria-label': 'Cuenta' }, cuentas.map((c) => h('option', { value: c.id }, `${c.emoji} ${c.nombre}`)));
    cuenta.value = cuentas.some((c) => c.id === tarjeta.cuentaPagoId) ? tarjeta.cuentaPagoId : cuentas[0]?.id;
    const fecha = h('input', { type: 'date', value: hoy(), 'aria-label': 'Fecha del pago' });
    const extra = campoMonto({ centavos: null, moneda, placeholder: '0,00' });
    const categoriaExtra = h('select', { 'aria-label': 'Categoría de los cargos' }, gastos.map((c) => h('option', { value: c.id }, `${c.emoji} ${c.nombre}`)));
    categoriaExtra.value = porDefecto?.id;
    const errores = cajaErrores();
    const abierto = resumen.cierre > hoy();

    async function pagar() {
      const cargos = extra.vacio() ? 0 : extra.valor();
      if (cargos === null) return errores.mostrar(['El monto de los cargos no es válido.']);
      if (!cuenta.value) return errores.mostrar(['No tenés una cuenta en esa moneda para pagar.']);
      const creados = await pagarResumen(tarjeta, resumen, {
        cuentaId: cuenta.value, fecha: fecha.value,
        extra: cargos > 0 ? { monto: cargos, categoriaId: categoriaExtra.value } : null,
      });
      cerrar();
      mostrarAviso(`Resumen pagado: ${formatearMonto(resumen.total + cargos, moneda)}`, {
        accion: { texto: 'Deshacer', alHacer: async () => { await deshacerPago(creados); mostrarAviso('Pago deshecho'); refrescarVista(); } },
      });
      refrescarVista();
    }

    return h('form', { onsubmit: (e) => { e.preventDefault(); pagar(); } },
      errores.el,
      h('p', {}, `Resumen de ${nombreMes(resumen.mes)}: `, h('strong', {}, formatearMonto(resumen.total, moneda))),
      abierto && h('p', { class: 'ayuda' }, `Todavía no cerró (cierra el ${formatearFecha(resumen.cierre)}): si pagás ahora, las compras posteriores caen en el resumen siguiente.`),
      h('p', { class: 'ayuda' }, 'Se registra un gasto por categoría en la cuenta elegida, así los reportes y presupuestos quedan bien.'),
      campo('Pagar desde', cuenta),
      campo('Fecha del pago', fecha),
      campo('Intereses o impuestos del resumen (opcional)', extra.el, 'Lo que el banco cobró de más respecto de tus compras.'),
      campo('Categoría de esos cargos', categoriaExtra),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn', type: 'submit' }, 'Registrar pago')));
  });
}

// ---------------------------------------------------------------------------
// Inicio
// ---------------------------------------------------------------------------

/** Tarjeta de Inicio: próximo resumen de cada tarjeta, o un acceso si todavía no hay ninguna. */
export function tarjetaTarjetasInicio(ctx) {
  const activas = ctx.tarjetas.filter((t) => !t.archivada).sort(porNombre);
  if (activas.length === 0) return h('a', { class: 'btn secundario bloque', href: '#tarjetas' }, '💳 Tarjetas de crédito');
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Tarjetas de crédito'),
    h('div', { class: 'lista' }, activas.map((t) => {
      const { proximo } = estadoDeTarjeta(t, ctx.compras, ctx.movimientos);
      const moneda = monedaDe(ctx, t);
      return fila({
        emoji: '💳', titulo: t.nombre,
        detalle: proximo ? `${nombreMes(proximo.mes)} · ${textoVencimiento(proximo.vencimiento)}` : 'Sin resúmenes pendientes',
        derecha: proximo && h('span', { class: 'monto neg' }, formatearMonto(proximo.total, moneda)),
        alTocar: () => { location.hash = '#tarjetas'; },
      });
    })));
}
