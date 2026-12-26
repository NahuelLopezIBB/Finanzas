// Pestaña Ajustes: cuentas, categorías y tipo de cambio de referencia.

import { h } from './dom.js';
import { abrirHoja, cerrarHoja, confirmar, mostrarAviso } from './hoja.js';
import {
  campo, campoMonto, segmentado, paletaColores, selectorEmoji, interruptor, cajaErrores, fila,
} from './componentes.js';
import { ETIQUETA_MONEDA, ETIQUETA_TIPO_CUENTA, EMOJI_TIPO_CUENTA } from './etiquetas.js';
import { refrescarVista } from './navegacion.js';
import { seccionRespaldo } from './respaldoUI.js';
import { seccionRecurrentes } from './recurrentesUI.js';
import { seccionSeguridad } from './bloqueo.js';
import { tarjetaInflacion } from './patrimonio.js';
import { ETIQUETA_PLAZO, abrirSepararPlazos, unirPlazos } from './plazos.js';
import * as db from '../db.js';
import { PALETA_COLORES } from '../defaults.js';
import { formatearMonto, formatearFecha, formatearTipoCambio, hoy, parsearMonto, montoAInput, mesDe } from '../formato.js';
import {
  TIPOS_CUENTA, saldoCuenta, validarCuenta, validarCategoria, movimientosDeCuenta,
  movimientosDeCategoria, categoriasParaReasignar, partesDeCuenta, nombreDePlazo, cuentaComoLibre,
} from '../modelo.js';

export async function renderAjustes() {
  const [cuentas, categorias, movimientos, recurrentes, ipc, tipoCambio, tipoCambioFecha, ultimoRespaldo] = await Promise.all([
    db.listar('cuentas'),
    db.listar('categorias'),
    db.listar('movimientos'),
    db.listar('recurrentes'),
    db.leerConfig('ipc', {}),
    db.leerConfig('tipoCambioReferencia'),
    db.leerConfig('tipoCambioFecha'),
    db.leerConfig('ultimoRespaldo'),
  ]);
  const ctx = { cuentas, categorias, movimientos, recurrentes };
  const abiertas = leerAbiertas();
  return h('div', {},
    plegable('cuentas', seccionCuentas(ctx), abiertas),
    plegable('presupuesto', seccionPresupuestos(ctx), abiertas),
    plegable('categorias', seccionCategorias(ctx), abiertas),
    plegable('recurrentes', seccionRecurrentes(ctx), abiertas),
    plegable('tipoCambio', seccionTipoCambio(tipoCambio, tipoCambioFecha), abiertas),
    plegable('inflacion', tarjetaInflacion(null, ipc ?? {}, mesDe(hoy())), abiertas),
    plegable('seguridad', seccionSeguridad(), abiertas),
    plegable('respaldo', seccionRespaldo(ultimoRespaldo), abiertas));
}

// ---------------------------------------------------------------------------
// Secciones plegables (se recuerda cuáles quedaron abiertas)
// ---------------------------------------------------------------------------

const CLAVE_ABIERTAS = 'finanzas.ajustes.abiertas';
const ABIERTAS_POR_DEFECTO = ['cuentas'];

function leerAbiertas() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_ABIERTAS));
    return Array.isArray(guardado) ? guardado : [...ABIERTAS_POR_DEFECTO];
  } catch { return [...ABIERTAS_POR_DEFECTO]; }
}

function guardarAbierta(id, abierta) {
  try {
    const lista = leerAbiertas().filter((x) => x !== id);
    if (abierta) lista.push(id);
    localStorage.setItem(CLAVE_ABIERTAS, JSON.stringify(lista));
  } catch { /* sin almacenamiento: no se recuerda */ }
}

/** Convierte una tarjeta (con un h2 de título) en una sección que se despliega y se oculta. */
function plegable(id, seccion, abiertas) {
  const titulo = seccion.querySelector(':scope > h2');
  const resumen = h('summary', { class: 'plegable-titulo' }, titulo?.textContent ?? id);
  titulo?.remove();
  const detalle = h('details', { class: 'tarjeta plegable', open: abiertas.includes(id) },
    resumen, h('div', { class: 'plegable-cuerpo' }, [...seccion.childNodes]));
  detalle.addEventListener('toggle', () => guardarAbierta(id, detalle.open));
  return detalle;
}

// ---------------------------------------------------------------------------
// Cuentas
// ---------------------------------------------------------------------------

function seccionCuentas(ctx) {
  const activas = ctx.cuentas.filter((c) => !c.archivada).sort(porNombre);
  const archivadas = ctx.cuentas.filter((c) => c.archivada).sort(porNombre);
  const filaCuenta = (c) => fila({
    emoji: c.emoji, color: c.color, titulo: c.nombre,
    etiqueta: c.esAhorro ? 'Ahorro' : null,
    detalle: `${ETIQUETA_MONEDA[c.moneda]} · ${ETIQUETA_TIPO_CUENTA[c.tipo]}`,
    derecha: h('span', { class: 'monto' }, formatearMonto(saldoCuenta(c, ctx.movimientos), c.moneda)),
    alTocar: () => formularioCuenta(ctx, c),
  });
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Cuentas'),
    activas.length ? h('div', { class: 'lista' }, activas.map(filaCuenta)) : h('p', { class: 'vacio' }, 'Todavía no cargaste ninguna cuenta.'),
    archivadas.length > 0 && h('details', { class: 'archivadas' },
      h('summary', {}, `Archivadas (${archivadas.length})`),
      h('div', { class: 'lista' }, archivadas.map(filaCuenta))),
    h('button', { class: 'btn bloque', type: 'button', onclick: () => formularioCuenta(ctx, null) }, '+ Nueva cuenta'));
}

function formularioCuenta(ctx, cuenta) {
  const nueva = !cuenta;
  // Si está separada en corto y largo plazo, lo que comparten las dos partes se cambia en ambas.
  const partes = nueva ? [] : partesDeCuenta(cuenta, ctx.cuentas);
  const separada = partes.length > 0;
  const nombreActual = separada ? cuenta.grupoNombre : cuenta?.nombre ?? '';
  const tieneMovs = !nueva && (separada ? partes : [cuenta]).some((c) => movimientosDeCuenta(ctx.movimientos, c.id).length > 0);
  abrirHoja(nueva ? 'Nueva cuenta' : separada ? `Editar cuenta · ${ETIQUETA_PLAZO[cuenta.plazo].toLowerCase()}` : 'Editar cuenta', (cerrar) => {
    let emojiTocado = !nueva;
    let ahorroTocado = !nueva;

    const nombre = h('input', {
      type: 'text', maxlength: 40, autocomplete: 'off', placeholder: 'Ej: Galicia pesos',
      value: nombreActual, 'aria-label': 'Nombre',
    });
    const moneda = segmentado({
      opciones: [{ valor: 'ARS', etiqueta: 'Pesos ($)' }, { valor: 'USD', etiqueta: 'Dólares (US$)' }],
      valor: cuenta?.moneda ?? 'ARS',
      deshabilitado: tieneMovs,
      alCambiar: (m) => saldo.ponerMoneda(m),
    });
    const tipo = segmentado({
      opciones: TIPOS_CUENTA.map((t) => ({ valor: t, etiqueta: ETIQUETA_TIPO_CUENTA[t] })),
      valor: cuenta?.tipo ?? 'banco',
      alCambiar: (t) => {
        if (!emojiTocado) {
          emoji.poner(EMOJI_TIPO_CUENTA[t]);
          emojiTocado = false; // fue un cambio automático, no una elección de la persona
        }
        if (!ahorroTocado) { ahorro.poner(t === 'inversion'); mostrarLibre(); }
      },
    });
    const saldo = campoMonto({ centavos: cuenta?.saldoInicial ?? 0, moneda: moneda.valor() });
    const fecha = h('input', { type: 'date', value: cuenta?.fechaSaldoInicial ?? hoy(), 'aria-label': 'Fecha del saldo inicial' });
    const ahorro = interruptor({
      texto: 'Mostrar en la pestaña Ahorro', valor: cuenta?.esAhorro ?? false,
      alCambiar: () => { ahorroTocado = true; mostrarLibre(); },
    });
    const libre = interruptor({
      texto: separada ? `Contar el ${ETIQUETA_PLAZO[cuenta.plazo].toLowerCase()} como dinero libre del mes` : 'Contar como dinero libre del mes',
      valor: Boolean(cuenta?.esAhorro) && cuentaComoLibre(cuenta),
    });
    // Las cuentas comunes siempre cuentan como dinero libre: la opción solo aparece en las de ahorro.
    function mostrarLibre() { libre.el.hidden = !ahorro.valor(); }
    mostrarLibre();
    const emoji = selectorEmoji({
      valor: cuenta?.emoji ?? EMOJI_TIPO_CUENTA.banco,
      alCambiar: () => { emojiTocado = true; },
    });
    emojiTocado = !nueva; // el alCambiar inicial no cuenta como "tocado"
    const color = paletaColores({ valor: cuenta?.color ?? PALETA_COLORES[ctx.cuentas.length % PALETA_COLORES.length] });
    const tasaActual = (cuenta?.tasas ?? []).reduce((a, t) => (!a || t.desde >= a.desde ? t : a), null);
    const tna = h('input', {
      type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'Ej: 32,5', 'aria-label': 'Tasa nominal anual (%)',
      value: tasaActual ? montoAInput(tasaActual.tna) : '',
    });
    const tnaDesde = h('input', { type: 'date', value: tasaActual?.desde ?? hoy(), 'aria-label': 'Tasa vigente desde' });
    const errores = cajaErrores();

    async function guardar() {
      let tasas = cuenta?.tasas ?? [];
      const textoTna = tna.value.trim();
      if (!textoTna) tasas = [];
      else {
        const valor = parsearMonto(textoTna);
        if (valor === null) return errores.mostrar(['La tasa de interés no es válida.']);
        if (!tasaActual || tasaActual.tna !== valor || tasaActual.desde !== tnaDesde.value) {
          tasas = [...tasas.filter((t) => t.desde !== tnaDesde.value), { desde: tnaDesde.value, tna: valor }]
            .sort((x, y) => x.desde.localeCompare(y.desde));
        }
      }
      const datos = {
        tasas,
        nombre: separada && nombre.value.trim() ? nombreDePlazo(nombre.value, cuenta.plazo) : nombre.value.trim(),
        moneda: moneda.valor(),
        tipo: tipo.valor(),
        esAhorro: ahorro.valor(),
        contarComoLibre: ahorro.valor() && libre.valor(),
        saldoInicial: saldo.vacio() ? 0 : saldo.valor({ permitirNegativo: true }),
        fechaSaldoInicial: fecha.value,
        emoji: emoji.valor(),
        color: color.valor(),
      };
      const lista = validarCuenta(datos, { cuentas: ctx.cuentas, movimientos: ctx.movimientos, idActual: cuenta?.id ?? null });
      if (datos.saldoInicial === null && !lista.length) lista.push('El saldo inicial no es válido.');
      if (lista.length) return errores.mostrar(lista);
      if (nueva) await db.crear('cuentas', { ...datos, archivada: false });
      else if (!separada) await db.actualizar('cuentas', cuenta.id, datos);
      else {
        const grupoNombre = nombre.value.trim();
        const otra = partes.find((c) => c.id !== cuenta.id);
        const { moneda: m, tipo: t, esAhorro, emoji: e, color: c } = datos;
        const datosOtra = { nombre: nombreDePlazo(grupoNombre, otra.plazo), grupoNombre, moneda: m, tipo: t, esAhorro, emoji: e, color: c };
        const erroresOtra = validarCuenta({ ...otra, ...datosOtra }, { cuentas: ctx.cuentas, movimientos: ctx.movimientos, idActual: otra.id });
        if (erroresOtra.length) return errores.mostrar(erroresOtra);
        await db.guardarLote([
          { store: 'cuentas', accion: 'actualizar', id: cuenta.id, datos: { ...datos, grupoNombre } },
          { store: 'cuentas', accion: 'actualizar', id: otra.id, datos: datosOtra },
        ]);
      }
      cerrar();
      mostrarAviso('Cuenta guardada');
      refrescarVista();
    }

    async function alternarArchivo() {
      if (!cuenta.archivada) {
        const saldoActual = (separada ? partes : [cuenta]).reduce((suma, c) => suma + saldoCuenta(c, ctx.movimientos), 0);
        const ok = await confirmar({
          titulo: `¿Archivar "${nombreActual}"${separada ? ' (corto y largo plazo)' : ''}?`,
          mensaje: `Deja de aparecer en los selectores y de sumarse en los totales${saldoActual !== 0 ? ` (tiene ${formatearMonto(saldoActual, cuenta.moneda)})` : ''}. El historial se conserva y podés desarchivarla cuando quieras.`,
          textoOk: 'Archivar',
        });
        if (!ok) return;
      }
      await db.guardarLote((separada ? partes : [cuenta]).map((c) => ({
        store: 'cuentas', accion: 'actualizar', id: c.id, datos: { archivada: !cuenta.archivada },
      })));
      cerrar();
      mostrarAviso(cuenta.archivada ? 'Cuenta desarchivada' : 'Cuenta archivada');
      refrescarVista();
    }

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      campo('Nombre', nombre),
      campo('Moneda', moneda.el, tieneMovs ? 'No se puede cambiar: la cuenta ya tiene movimientos.' : null),
      campo('Tipo', tipo.el),
      campo('Saldo inicial', saldo.el, 'El saldo que tenía la cuenta cuando empezaste a usarla en la app.'),
      campo('Fecha del saldo inicial', fecha),
      ahorro.el,
      libre.el,
      h('details', { class: 'archivadas', open: !!tasaActual },
        h('summary', {}, 'Interés diario automático'),
        campo('Tasa nominal anual (TNA, %)', tna, 'Dejalo vacío si la cuenta no rinde. Cuando cambie la tasa, poné la nueva y la fecha desde la que rige: el historial se conserva.'),
        campo('Vigente desde', tnaDesde)),
      campo('Emoji', emoji.el),
      campo('Color', color.el),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn', type: 'submit' }, 'Guardar'),
        !nueva && h('button', { class: 'btn secundario', type: 'button', onclick: alternarArchivo },
          cuenta.archivada ? 'Desarchivar' : 'Archivar'),
        !nueva && cuenta.esAhorro && !cuenta.archivada && !cuenta.plazo && h('button', { class: 'btn secundario', type: 'button', onclick: () => abrirSepararPlazos(cuenta.id) }, 'Separar corto y largo plazo'),
        separada && !cuenta.archivada && h('button', { class: 'btn secundario', type: 'button', onclick: () => unirPlazos(cuenta) }, 'Unir corto y largo plazo')),
    );
  });
}

// ---------------------------------------------------------------------------
// Presupuesto mensual
// ---------------------------------------------------------------------------

function seccionPresupuestos(ctx) {
  const gastos = ctx.categorias.filter((c) => c.tipo === 'gasto' && !c.archivada).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  const conPresupuesto = gastos.filter((c) => c.presupuesto > 0).length;
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Presupuesto mensual'),
    h('p', { class: 'ayuda' }, 'Poné un tope por mes para las categorías que quieras controlar. Después, en Inicio, ves una barra por categoría con cuánto llevás gastado y cuánto te queda. Tocá una categoría para fijar su tope.'),
    h('div', { class: 'lista' }, gastos.map((c) => fila({
      emoji: c.emoji, color: c.color, titulo: c.nombre,
      detalle: c.presupuesto > 0 ? 'Presupuesto por mes' : 'Sin presupuesto',
      derecha: c.presupuesto > 0 ? h('span', { class: 'monto' }, formatearMonto(c.presupuesto, 'ARS')) : null,
      alTocar: () => formularioPresupuesto(c),
    }))),
    conPresupuesto > 0 && h('p', { class: 'ayuda' }, `${conPresupuesto} ${conPresupuesto === 1 ? 'categoría con presupuesto' : 'categorías con presupuesto'}. Cuentan los gastos en pesos (las compras con tarjeta, en el mes de la compra).`));
}

function formularioPresupuesto(categoria) {
  abrirHoja(`Presupuesto: ${categoria.nombre}`, (cerrar) => {
    const monto = campoMonto({ centavos: categoria.presupuesto ?? null, moneda: 'ARS', autofocus: true });
    monto.input.classList.add('grande');
    const errores = cajaErrores();
    async function guardar(valor) {
      if (valor !== null && (!Number.isSafeInteger(valor) || valor <= 0)) return errores.mostrar(['Ingresá un monto mayor a cero.']);
      await db.actualizar('categorias', categoria.id, { presupuesto: valor });
      cerrar();
      mostrarAviso(valor === null ? 'Presupuesto quitado' : 'Presupuesto guardado');
      refrescarVista();
    }
    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(monto.vacio() ? null : monto.valor()); } },
      errores.el,
      campo('Tope por mes (pesos)', monto.el, 'Cuánto querés gastar como máximo en esta categoría cada mes.'),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn', type: 'submit' }, 'Guardar'),
        categoria.presupuesto > 0 && h('button', { class: 'btn secundario', type: 'button', onclick: () => guardar(null) }, 'Quitar presupuesto')));
  });
}

// ---------------------------------------------------------------------------
// Categorías
// ---------------------------------------------------------------------------

function seccionCategorias(ctx) {
  const grupo = (tipo, titulo) => {
    const todas = ctx.categorias.filter((c) => c.tipo === tipo).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
    const activas = todas.filter((c) => !c.archivada);
    const archivadas = todas.filter((c) => c.archivada);
    const filaCat = (c) => fila({ emoji: c.emoji, color: c.color, titulo: c.nombre, alTocar: () => formularioCategoria(ctx, c, tipo) });
    return [
      h('h3', { class: 'subtitulo' }, titulo),
      h('div', { class: 'lista' }, activas.map(filaCat)),
      archivadas.length > 0 && h('details', { class: 'archivadas' },
        h('summary', {}, `Archivadas (${archivadas.length})`),
        h('div', { class: 'lista' }, archivadas.map(filaCat))),
      h('button', { class: 'btn secundario bloque', type: 'button', onclick: () => formularioCategoria(ctx, null, tipo) },
        `+ Nueva categoría de ${tipo}`),
    ];
  };
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Categorías'),
    grupo('gasto', 'Gastos'),
    grupo('ingreso', 'Ingresos'));
}

function formularioCategoria(ctx, categoria, tipoNuevo) {
  const nueva = !categoria;
  const tipoCat = categoria?.tipo ?? tipoNuevo;
  abrirHoja(nueva ? `Nueva categoría de ${tipoCat}` : 'Editar categoría', (cerrar) => {
    const nombre = h('input', {
      type: 'text', maxlength: 30, autocomplete: 'off', placeholder: 'Ej: Kiosco', value: categoria?.nombre ?? '', 'aria-label': 'Nombre',
    });
    const emoji = selectorEmoji({ valor: categoria?.emoji ?? '' });
    const color = paletaColores({ valor: categoria?.color ?? PALETA_COLORES[ctx.categorias.length % PALETA_COLORES.length] });
    const presupuesto = campoMonto({ centavos: categoria?.presupuesto ?? null, moneda: 'ARS' });
    const errores = cajaErrores();

    async function guardar() {
      const datos = { nombre: nombre.value.trim(), tipo: tipoCat, emoji: emoji.valor(), color: color.valor() };
      if (tipoCat === 'gasto') {
        const p = presupuesto.vacio() ? null : presupuesto.valor();
        if (p === null && !presupuesto.vacio()) return errores.mostrar(['El presupuesto no es válido.']);
        datos.presupuesto = p;
      }
      const lista = validarCategoria(datos, { categorias: ctx.categorias, idActual: categoria?.id ?? null });
      if (lista.length) return errores.mostrar(lista);
      if (nueva) {
        const orden = Math.max(0, ...ctx.categorias.filter((c) => c.tipo === tipoCat).map((c) => c.orden ?? 0)) + 1;
        await db.crear('categorias', { ...datos, orden, archivada: false });
      } else {
        await db.actualizar('categorias', categoria.id, datos);
      }
      cerrar();
      mostrarAviso('Categoría guardada');
      refrescarVista();
    }

    async function archivar() {
      await db.actualizar('categorias', categoria.id, { archivada: !categoria.archivada });
      cerrar();
      mostrarAviso(categoria.archivada ? 'Categoría desarchivada' : 'Categoría archivada');
      refrescarVista();
    }

    async function borrar() {
      const usos = movimientosDeCategoria(ctx.movimientos, categoria.id);
      if (usos.length === 0) {
        const ok = await confirmar({ titulo: `¿Borrar "${categoria.nombre}"?`, mensaje: 'No tiene movimientos.', textoOk: 'Borrar', peligro: true });
        if (!ok) return;
        await db.borrar('categorias', categoria.id);
        cerrar();
        mostrarAviso('Categoría borrada');
        refrescarVista();
        return;
      }
      resolverCategoriaConMovimientos(ctx, categoria, usos);
    }

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      campo('Nombre', nombre),
      campo('Emoji', emoji.el),
      campo('Color', color.el),
      tipoCat === 'gasto' && campo('Presupuesto mensual (pesos)', presupuesto.el, 'Opcional. Se compara con lo que gastes en el mes en pesos. Las compras con tarjeta cuentan en el mes de la compra (cada cuota, en su mes).'),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn', type: 'submit' }, 'Guardar'),
        !nueva && h('button', { class: 'btn secundario', type: 'button', onclick: archivar }, categoria.archivada ? 'Desarchivar' : 'Archivar'),
        !nueva && h('button', { class: 'btn peligro', type: 'button', onclick: borrar }, 'Borrar')),
    );
  });
}

/** Una categoría con movimientos no se borra sin más: se reasignan los movimientos o se archiva. */
function resolverCategoriaConMovimientos(ctx, categoria, usos) {
  const destinos = categoriasParaReasignar(ctx.categorias, categoria);
  abrirHoja(`"${categoria.nombre}" tiene movimientos`, (cerrar) => {
    const destino = h('select', { 'aria-label': 'Categoría de destino' },
      destinos.map((c) => h('option', { value: c.id }, `${c.emoji} ${c.nombre}`)));
    async function reasignar() {
      const operaciones = [
        ...usos.map((m) => ({ store: 'movimientos', accion: 'actualizar', id: m.id, datos: { categoriaId: destino.value } })),
        { store: 'categorias', accion: 'borrar', id: categoria.id },
      ];
      await db.guardarLote(operaciones);
      cerrar();
      mostrarAviso(`${usos.length} movimientos reasignados y categoría borrada`);
      refrescarVista();
    }
    async function archivar() {
      await db.actualizar('categorias', categoria.id, { archivada: true });
      cerrar();
      mostrarAviso('Categoría archivada');
      refrescarVista();
    }
    return h('div', {},
      h('p', {}, `Tiene ${usos.length} ${usos.length === 1 ? 'movimiento' : 'movimientos'}. ¿Qué querés hacer con ${usos.length === 1 ? 'ese' : 'esos'}?`),
      destinos.length > 0 && h('div', {},
        campo('Pasarlos a otra categoría', destino),
        h('button', { class: 'btn bloque', type: 'button', onclick: reasignar }, 'Reasignar y borrar la categoría')),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn secundario', type: 'button', onclick: archivar }, 'Solo archivarla (los movimientos quedan como están)'),
        h('button', { class: 'btn secundario', type: 'button', onclick: () => cerrarHoja() }, 'Cancelar')));
  });
}

// ---------------------------------------------------------------------------
// Tipo de cambio de referencia
// ---------------------------------------------------------------------------

function seccionTipoCambio(tipoCambio, fecha) {
  const monto = campoMonto({ centavos: tipoCambio, moneda: 'ARS', placeholder: 'Pesos por dólar' });
  const errores = cajaErrores();
  async function guardar() {
    const centavos = monto.valor();
    if (!centavos || centavos <= 0) return errores.mostrar(['Ingresá cuántos pesos vale un dólar.']);
    await db.guardarLote([
      { store: 'config', accion: 'poner', datos: { clave: 'tipoCambioReferencia', valor: centavos } },
      { store: 'config', accion: 'poner', datos: { clave: 'tipoCambioFecha', valor: hoy() } },
    ]);
    mostrarAviso('Tipo de cambio actualizado');
    refrescarVista();
  }
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Tipo de cambio de referencia'),
    h('p', { class: 'ayuda' }, tipoCambio
      ? `${formatearTipoCambio(tipoCambio)} · actualizado el ${formatearFecha(fecha)}`
      : 'Todavía no cargaste uno. Se usa solo para mostrar tu ahorro total en una moneda; no genera movimientos.'),
    errores.el,
    h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      campo('Pesos por dólar', monto.el),
      h('button', { class: 'btn bloque', type: 'submit' }, 'Guardar')));
}

function porNombre(a, b) {
  return a.nombre.localeCompare(b.nombre, 'es');
}
