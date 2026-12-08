// Formularios de carga y edición de movimientos.
// Carga rápida (gasto / ingreso): el monto abre enfocado, la cuenta es la última usada y las
// categorías se muestran como grilla ordenada por uso.

import { h } from './dom.js';
import { abrirHoja, confirmar, mostrarAviso } from './hoja.js';
import { campo, campoMonto, segmentado, cajaErrores } from './componentes.js';
import { refrescarVista } from './navegacion.js';
import * as db from '../db.js';
import { formatearMonto, formatearTipoCambio, montoAInput, parsearMonto as parsearMontoTC, hoy } from '../formato.js';
import {
  cuentasActivas, validarMovimiento, ultimaCuentaUsada, ordenarCategoriasPorUso,
  tipoCambioImplicito, convertir,
} from '../modelo.js';

const TITULOS = { gasto: 'Nuevo gasto', ingreso: 'Nuevo ingreso' };
const TITULOS_EDICION = { gasto: 'Editar gasto', ingreso: 'Editar ingreso' };

/**
 * Abre el formulario de un tipo de movimiento. Con { movimiento } edita uno existente.
 * Si todavía no hay cuentas, manda a Ajustes.
 */
export async function abrirFormularioMovimiento(tipo, { movimiento = null } = {}) {
  const [cuentas, categorias, movimientos] = await Promise.all([
    db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos'),
  ]);
  const ctx = { cuentas, categorias, movimientos };
  if (cuentasActivas(cuentas).length === 0) {
    mostrarAviso('Primero creá una cuenta en Ajustes');
    location.hash = '#ajustes';
    return;
  }
  if (tipo === 'gasto' || tipo === 'ingreso') return formularioGastoIngreso(tipo, ctx, movimiento);
  if (tipo === 'transferencia') return formularioTransferencia(ctx, movimiento);
  if (tipo === 'cambio') return formularioCambio(ctx, movimiento);
  mostrarAviso('Este tipo de movimiento todavía no se puede cargar.');
}

/** Selector de cuenta: botones si hay pocas cuentas, lista desplegable si hay muchas. */
function selectorCuenta(cuentas, valor, alCambiar) {
  const ordenadas = [...cuentas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (ordenadas.length <= 4) {
    const seg = segmentado({
      opciones: ordenadas.map((c) => ({ valor: c.id, etiqueta: `${c.emoji} ${c.nombre}` })),
      valor,
      alCambiar,
    });
    return { el: seg.el, valor: seg.valor };
  }
  const select = h('select', { 'aria-label': 'Cuenta', onchange: () => alCambiar(select.value) },
    ordenadas.map((c) => h('option', { value: c.id }, `${c.emoji} ${c.nombre} (${c.moneda})`)));
  select.value = valor;
  return { el: select, valor: () => select.value };
}

/** Grilla de categorías (una sola elegible). */
function grillaCategorias(categorias, valor) {
  let actual = valor;
  const botones = categorias.map((c) =>
    h('button', {
      type: 'button',
      role: 'radio',
      class: 'cat',
      estilo: { '--color': c.color },
      'aria-checked': String(c.id === actual),
      onclick: () => {
        actual = c.id;
        categorias.forEach((x, i) => botones[i].setAttribute('aria-checked', String(x.id === actual)));
      },
    }, h('span', { class: 'emoji' }, c.emoji), h('span', { class: 'nombre' }, c.nombre)));
  return { el: h('div', { class: 'grilla-categorias', role: 'radiogroup', 'aria-label': 'Categoría' }, botones), valor: () => actual };
}

function formularioGastoIngreso(tipo, ctx, movimiento) {
  const editando = Boolean(movimiento);
  const activas = cuentasActivas(ctx.cuentas);
  const claveCuenta = tipo === 'gasto' ? 'cuentaOrigenId' : 'cuentaDestinoId';

  // Si la cuenta del movimiento que se edita está archivada, igual se ofrece.
  const cuentasOfrecidas = [...activas];
  const actualDelMov = editando && ctx.cuentas.find((c) => c.id === movimiento[claveCuenta]);
  if (actualDelMov && !cuentasOfrecidas.includes(actualDelMov)) cuentasOfrecidas.push(actualDelMov);

  const cuentaInicial = movimiento?.[claveCuenta]
    ?? ultimaCuentaUsada(tipo, ctx.movimientos, ctx.cuentas)
    ?? [...activas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))[0].id;

  const ordenadas = ordenarCategoriasPorUso(ctx.categorias, ctx.movimientos, tipo, { hoy: hoy() });
  const categoriaDelMov = editando && ctx.categorias.find((c) => c.id === movimiento.categoriaId);
  if (categoriaDelMov && !ordenadas.includes(categoriaDelMov)) ordenadas.push(categoriaDelMov);

  const monedaDe = (id) => ctx.cuentas.find((c) => c.id === id)?.moneda ?? 'ARS';

  abrirHoja(editando ? TITULOS_EDICION[tipo] : TITULOS[tipo], (cerrar) => {
    const cuenta = selectorCuenta(cuentasOfrecidas, cuentaInicial, (id) => monto.ponerMoneda(monedaDe(id)));
    const monto = campoMonto({ centavos: movimiento?.monto ?? null, moneda: monedaDe(cuentaInicial), autofocus: !editando });
    monto.input.classList.add('grande');
    const categorias = grillaCategorias(ordenadas, movimiento?.categoriaId ?? null);
    const nota = h('input', {
      type: 'text', autocomplete: 'off', maxlength: 120, placeholder: 'Motivo (opcional)',
      value: movimiento?.nota ?? '', 'aria-label': 'Motivo', enterkeyhint: 'done',
    });
    const fecha = h('input', { type: 'date', value: movimiento?.fecha ?? hoy(), 'aria-label': 'Fecha' });
    const errores = cajaErrores();

    async function guardar() {
      const datos = {
        tipo,
        fecha: fecha.value,
        [claveCuenta]: cuenta.valor(),
        monto: monto.valor(),
        categoriaId: categorias.valor(),
        nota: nota.value.trim(),
      };
      const lista = validarMovimiento(datos, ctx);
      if (lista.length) return errores.mostrar(lista);

      await persistir({
        datos, movimiento, cerrar,
        textoCreado: `${tipo === 'gasto' ? 'Gasto' : 'Ingreso'} de ${formatearMonto(datos.monto, monedaDe(cuenta.valor()))} guardado`,
      });
    }

    const borrar = () => confirmarBorrado(movimiento, cerrar);

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      campo('Monto', monto.el),
      cuentasOfrecidas.length > 1 && campo(tipo === 'gasto' ? 'Pagado desde' : 'Entra en', cuenta.el),
      campo('Categoría', categorias.el),
      campo('Motivo', nota),
      campo('Fecha', fecha),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn', type: 'submit' }, editando ? 'Guardar cambios' : `Guardar ${tipo}`),
        editando && h('button', { class: 'btn peligro', type: 'button', onclick: borrar }, 'Borrar')),
    );
  });
}

// ---------------------------------------------------------------------------
// Guardado y borrado compartidos
// ---------------------------------------------------------------------------

/** Crea o actualiza el movimiento, cierra la hoja y avisa (al crear, con "Deshacer"). */
async function persistir({ datos, movimiento, cerrar, textoCreado }) {
  if (movimiento) {
    await db.actualizar('movimientos', movimiento.id, datos);
    cerrar();
    mostrarAviso('Cambios guardados');
  } else {
    const creado = await db.crear('movimientos', datos);
    cerrar();
    mostrarAviso(textoCreado, {
      accion: {
        texto: 'Deshacer',
        alHacer: async () => {
          await db.borrar('movimientos', creado.id);
          mostrarAviso('Movimiento deshecho');
          refrescarVista();
        },
      },
    });
  }
  refrescarVista();
}

/** Pide confirmación y hace el borrado lógico (con "Deshacer"). */
async function confirmarBorrado(movimiento, cerrar) {
  const ok = await confirmar({
    titulo: '¿Borrar este movimiento?',
    mensaje: 'Deja de contar en los saldos. Después podés deshacerlo desde el aviso.',
    textoOk: 'Borrar', peligro: true,
  });
  if (!ok) return;
  await db.borrar('movimientos', movimiento.id);
  cerrar();
  mostrarAviso('Movimiento borrado', {
    accion: {
      texto: 'Deshacer',
      alHacer: async () => { await db.restaurar('movimientos', movimiento.id); refrescarVista(); },
    },
  });
  refrescarVista();
}

/** Lista desplegable de cuentas que se puede reemplazar (para filtrar por moneda). */
function selectorCuentas(etiquetaAria) {
  const select = h('select', { 'aria-label': etiquetaAria });
  return {
    el: select,
    valor: () => select.value,
    /** Reemplaza las opciones; conserva `preferida` si sigue disponible. */
    poner(cuentas, preferida) {
      const ordenadas = [...cuentas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      select.replaceChildren(...ordenadas.map((c) => h('option', { value: c.id }, `${c.emoji} ${c.nombre} (${c.moneda})`)));
      if (ordenadas.some((c) => c.id === preferida)) select.value = preferida;
    },
  };
}

function campoComunes(movimiento) {
  return {
    nota: h('input', {
      type: 'text', autocomplete: 'off', maxlength: 120, placeholder: 'Motivo (opcional)',
      value: movimiento?.nota ?? '', 'aria-label': 'Motivo', enterkeyhint: 'done',
    }),
    fecha: h('input', { type: 'date', value: movimiento?.fecha ?? hoy(), 'aria-label': 'Fecha' }),
  };
}

function botonesFinales(editando, textoGuardar, borrar) {
  return h('div', { class: 'acciones columna' },
    h('button', { class: 'btn', type: 'submit' }, editando ? 'Guardar cambios' : textoGuardar),
    editando && h('button', { class: 'btn peligro', type: 'button', onclick: borrar }, 'Borrar'));
}

// ---------------------------------------------------------------------------
// Transferencia entre cuentas propias (misma moneda)
// ---------------------------------------------------------------------------

function formularioTransferencia(ctx, movimiento) {
  const editando = Boolean(movimiento);
  const disponibles = cuentasConActual(ctx, movimiento, ['cuentaOrigenId', 'cuentaDestinoId']);
  const monedaDe = (id) => ctx.cuentas.find((c) => c.id === id)?.moneda ?? 'ARS';

  abrirHoja(editando ? 'Editar transferencia' : 'Transferir entre mis cuentas', (cerrar) => {
    const origen = selectorCuentas('Cuenta de origen');
    const destino = selectorCuentas('Cuenta de destino');
    const monto = campoMonto({ centavos: movimiento?.monto ?? null, autofocus: !editando });
    monto.input.classList.add('grande');
    const { nota, fecha } = campoComunes(movimiento);
    const errores = cajaErrores();
    const aviso = h('p', { class: 'ayuda' });

    function actualizarDestinos(preferido) {
      const moneda = monedaDe(origen.valor());
      const posibles = disponibles.filter((c) => c.moneda === moneda && c.id !== origen.valor());
      destino.poner(posibles, preferido);
      monto.ponerMoneda(moneda);
      aviso.textContent = posibles.length === 0
        ? `Necesitás otra cuenta en ${moneda === 'ARS' ? 'pesos' : 'dólares'} para transferir. Para pasar de pesos a dólares usá Cambio.`
        : '';
    }
    // Por defecto: la última usada o, si no hay, una cuenta que tenga otra de la misma moneda a donde transferir.
    const conPareja = [...disponibles]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      .find((c) => disponibles.some((o) => o.id !== c.id && o.moneda === c.moneda));
    origen.poner(disponibles, movimiento?.cuentaOrigenId
      ?? ultimaCuentaUsada('transferencia', ctx.movimientos, ctx.cuentas)
      ?? conPareja?.id);
    origen.el.addEventListener('change', () => actualizarDestinos(null));
    actualizarDestinos(movimiento?.cuentaDestinoId
      ?? ultimaCuentaUsada('transferencia', ctx.movimientos, ctx.cuentas, 'destino'));

    async function guardar() {
      const datos = {
        tipo: 'transferencia',
        fecha: fecha.value,
        cuentaOrigenId: origen.valor(),
        cuentaDestinoId: destino.valor(),
        monto: monto.valor(),
        nota: nota.value.trim(),
      };
      const lista = validarMovimiento(datos, ctx);
      if (lista.length) return errores.mostrar(lista);
      await persistir({
        datos, movimiento, cerrar,
        textoCreado: `Transferencia de ${formatearMonto(datos.monto, monedaDe(datos.cuentaOrigenId))} guardada`,
      });
    }

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      campo('Monto', monto.el),
      campo('Desde', origen.el),
      campo('Hacia', destino.el, null),
      aviso,
      campo('Motivo', nota),
      campo('Fecha', fecha),
      botonesFinales(editando, 'Guardar transferencia', () => confirmarBorrado(movimiento, cerrar)));
  });
}

/** Cuentas activas más las que ya usa el movimiento que se edita (aunque estén archivadas). */
function cuentasConActual(ctx, movimiento, claves) {
  const lista = [...cuentasActivas(ctx.cuentas)];
  for (const clave of claves) {
    const c = movimiento && ctx.cuentas.find((x) => x.id === movimiento[clave]);
    if (c && !lista.includes(c)) lista.push(c);
  }
  return lista;
}

// ---------------------------------------------------------------------------
// Cambio entre pesos y dólares
// ---------------------------------------------------------------------------

function formularioCambio(ctx, movimiento) {
  const editando = Boolean(movimiento);
  const disponibles = cuentasConActual(ctx, movimiento, ['cuentaOrigenId', 'cuentaDestinoId']);
  const monedaDe = (id) => ctx.cuentas.find((c) => c.id === id)?.moneda ?? 'ARS';

  if (!editando && !(disponibles.some((c) => c.moneda === 'ARS') && disponibles.some((c) => c.moneda === 'USD'))) {
    mostrarAviso('Para hacer un cambio necesitás una cuenta en pesos y otra en dólares');
    location.hash = '#ajustes';
    return;
  }

  abrirHoja(editando ? 'Editar cambio' : 'Cambio de dólares y pesos', (cerrar) => {
    const origen = selectorCuentas('Cuenta de origen');
    const destino = selectorCuentas('Cuenta de destino');
    const sale = campoMonto({ centavos: movimiento?.monto ?? null, autofocus: !editando });
    const entra = campoMonto({ centavos: movimiento?.montoDestino ?? null });
    sale.input.classList.add('grande');
    entra.input.classList.add('grande');
    const tc = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'Pesos por dólar', 'aria-label': 'Tipo de cambio' });
    const leyenda = h('p', { class: 'ayuda leyenda-cambio' });
    const { nota, fecha } = campoComunes(movimiento);
    const errores = cajaErrores();

    // Qué se escribió último: si se tipeó el tipo de cambio, los montos se recalculan a partir de él.
    let ultimoLado = 'sale';
    let modoTC = false;

    const monedaOrigen = () => monedaDe(origen.valor());
    const monedaDestino = () => monedaDe(destino.valor());

    function mostrarImplicito() {
      const m = sale.valor();
      const e = entra.valor();
      const implicito = m > 0 && e > 0 ? tipoCambioImplicito(m, e, monedaOrigen()) : null;
      leyenda.textContent = implicito ? formatearTipoCambio(implicito) : 'El tipo de cambio se calcula con los dos montos.';
      if (!modoTC) tc.value = implicito ? montoAInput(implicito) : '';
    }

    function alEscribirSale() {
      ultimoLado = 'sale';
      const cambio = modoTC ? parsearTC() : null;
      if (cambio && sale.valor() > 0) entra.input.value = montoAInput(convertir(sale.valor(), monedaOrigen(), cambio));
      mostrarImplicito();
    }
    function alEscribirEntra() {
      ultimoLado = 'entra';
      modoTC = false; // al editar el monto que entra (por ejemplo por comisiones), el tipo de cambio pasa a ser el implícito
      mostrarImplicito();
    }
    function alEscribirTC() {
      modoTC = true;
      const cambio = parsearTC();
      if (!cambio) return;
      if (ultimoLado === 'entra' && entra.valor() > 0) {
        sale.input.value = montoAInput(convertir(entra.valor(), monedaDestino(), cambio));
      } else if (sale.valor() > 0) {
        entra.input.value = montoAInput(convertir(sale.valor(), monedaOrigen(), cambio));
      }
      mostrarImplicito();
    }
    const parsearTC = () => {
      const v = parsearMontoTC(tc.value);
      return v > 0 ? v : null;
    };

    function actualizarDestinos(preferido) {
      const otra = monedaOrigen() === 'ARS' ? 'USD' : 'ARS';
      destino.poner(disponibles.filter((c) => c.moneda === otra), preferido);
      sale.ponerMoneda(monedaOrigen());
      entra.ponerMoneda(monedaDestino());
      mostrarImplicito();
    }

    // Por defecto: comprar dólares (de una cuenta en pesos a una en dólares), salvo que la última vez fuera al revés.
    const ultimoOrigen = ultimaCuentaUsada('cambio', ctx.movimientos, ctx.cuentas);
    const origenInicial = movimiento?.cuentaOrigenId
      ?? ultimoOrigen
      ?? disponibles.find((c) => c.moneda === 'ARS')?.id;
    origen.poner(disponibles, origenInicial);
    origen.el.addEventListener('change', () => actualizarDestinos(null));
    actualizarDestinos(movimiento?.cuentaDestinoId ?? ultimaCuentaUsada('cambio', ctx.movimientos, ctx.cuentas, 'destino'));
    sale.input.addEventListener('input', alEscribirSale);
    entra.input.addEventListener('input', alEscribirEntra);
    tc.addEventListener('input', alEscribirTC);
    mostrarImplicito();

    async function guardar() {
      const datos = {
        tipo: 'cambio',
        fecha: fecha.value,
        cuentaOrigenId: origen.valor(),
        cuentaDestinoId: destino.valor(),
        monto: sale.valor(),
        montoDestino: entra.valor(),
        nota: nota.value.trim(),
      };
      const lista = validarMovimiento(datos, ctx);
      if (lista.length) return errores.mostrar(lista);
      await persistir({
        datos, movimiento, cerrar,
        textoCreado: `Cambio de ${formatearMonto(datos.monto, monedaOrigen())} a ${formatearMonto(datos.montoDestino, monedaDestino())} guardado`,
      });
    }

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      campo('Sale de', origen.el),
      campo('Monto que sale', sale.el),
      campo('Entra en', destino.el),
      campo('Monto que entra', entra.el, 'Podés corregirlo si la casa de cambio o el banco cobró comisión.'),
      leyenda,
      campo('Tipo de cambio (opcional)', tc, 'Si cargás el tipo de cambio, se calcula el otro monto.'),
      campo('Motivo', nota),
      campo('Fecha', fecha),
      botonesFinales(editando, 'Guardar cambio', () => confirmarBorrado(movimiento, cerrar)));
  });
}
