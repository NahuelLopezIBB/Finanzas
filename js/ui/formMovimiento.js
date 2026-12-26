// Formularios de carga y edición de movimientos.
// Carga rápida (gasto / ingreso): el monto abre enfocado, la cuenta es la última usada y las
// categorías se muestran como grilla ordenada por uso.

import { h } from './dom.js';
import { abrirHoja, mostrarAviso } from './hoja.js';
import { refrescarVista } from './navegacion.js';
import { campo, campoMonto, segmentado, cajaErrores } from './componentes.js';
import {
  grillaCategorias, persistir, confirmarBorrado, campoComunes, botonesFinales,
} from './formComun.js';
import { formularioInteresAjuste } from './formSaldo.js';
import * as db from '../db.js';
import { formatearMonto, formatearTipoCambio, montoAInput, parsearMonto as parsearMontoTC, hoy } from '../formato.js';
import {
  cuentasActivas, validarMovimiento, ultimaCuentaUsada, ordenarCategoriasPorUso,
  tipoCambioImplicito, convertir, validarCompra, resumenDeFecha, fechaDeCierre, usoReciente, ordenarPorUso,
} from '../modelo.js';

const TITULOS = { gasto: 'Nuevo gasto', ingreso: 'Nuevo ingreso' };
const TITULOS_EDICION = { gasto: 'Editar gasto', ingreso: 'Editar ingreso' };

/**
 * Abre el formulario de un tipo de movimiento. Con { movimiento } edita uno existente.
 * Si todavía no hay cuentas, manda a Ajustes.
 */
export async function abrirFormularioMovimiento(tipo, { movimiento = null, plantilla = null, alCrear = null } = {}) {
  const [cuentas, categorias, movimientos, tarjetas, compras, ultimoMedio] = await Promise.all([
    db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos'), db.listar('tarjetas'), db.listar('comprasTarjeta'), db.leerConfig('ultimoMedioGasto'),
  ]);
  // Las cuentas y tarjetas se ofrecen ordenadas por las últimas 50 interacciones.
  const ctx = { cuentas, categorias, movimientos, tarjetas: tarjetas.filter((t) => !t.archivada), ultimoMedio, uso: usoReciente(movimientos, compras) };
  if (cuentasActivas(cuentas).length === 0) {
    mostrarAviso('Primero creá una cuenta en Ajustes');
    location.hash = '#ajustes';
    return;
  }
  if (tipo === 'gasto' || tipo === 'ingreso') return formularioGastoIngreso(tipo, ctx, movimiento, { plantilla, alCrear });
  if (tipo === 'transferencia') return formularioTransferencia(ctx, movimiento, plantilla);
  if (tipo === 'cambio') return formularioCambio(ctx, movimiento);
  if (tipo === 'interes' || tipo === 'ajuste') return formularioInteresAjuste(ctx, movimiento);
  mostrarAviso('Este tipo de movimiento todavía no se puede cargar.');
}

/**
 * Selector de cuenta: botones si hay pocas opciones, lista desplegable si hay muchas. Las opciones van ordenadas
 * por uso reciente (`uso`, de usoReciente). `tarjetas` (solo para gastos nuevos) se ofrecen mezcladas con las
 * cuentas, con valor 'tarjeta:<id>'.
 */
function selectorCuenta(cuentas, valor, alCambiar, tarjetas = [], uso = new Map()) {
  const opciones = ordenarPorUso([
    ...cuentas.map((c) => ({ id: c.id, nombre: c.nombre, boton: `${c.emoji} ${c.nombre}`, texto: `${c.emoji} ${c.nombre} (${c.moneda})` })),
    ...tarjetas.map((t) => ({ id: `tarjeta:${t.id}`, nombre: t.nombre, boton: `💳 ${t.nombre}`, texto: `💳 ${t.nombre}` })),
  ], uso);
  if (opciones.length <= 4) {
    const seg = segmentado({ opciones: opciones.map((o) => ({ valor: o.id, etiqueta: o.boton })), valor, alCambiar });
    return { el: seg.el, valor: seg.valor };
  }
  const select = h('select', { 'aria-label': 'Cuenta o tarjeta', onchange: () => alCambiar(select.value) },
    opciones.map((o) => h('option', { value: o.id }, o.texto)));
  select.value = valor;
  return { el: select, valor: () => select.value };
}


/** `plantilla` precarga los campos de un movimiento nuevo (monto, cuenta, categoría, fecha, nota); `alCrear` corre al guardarlo. */
function formularioGastoIngreso(tipo, ctx, movimiento, { plantilla = null, alCrear = null } = {}) {
  const editando = Boolean(movimiento);
  const base = movimiento ?? plantilla;
  const activas = cuentasActivas(ctx.cuentas);
  const claveCuenta = tipo === 'gasto' ? 'cuentaOrigenId' : 'cuentaDestinoId';

  // Si la cuenta del movimiento que se edita está archivada, igual se ofrece.
  const cuentasOfrecidas = [...activas];
  const actualDelMov = editando && ctx.cuentas.find((c) => c.id === movimiento[claveCuenta]);
  if (actualDelMov && !cuentasOfrecidas.includes(actualDelMov)) cuentasOfrecidas.push(actualDelMov);

  // Los gastos nuevos también se pueden cargar con una tarjeta de crédito (queda como compra en cuotas).
  const tarjetasOfrecidas = tipo === 'gasto' && !editando ? ctx.tarjetas : [];
  const medioValido = (v) => (v?.startsWith('tarjeta:')
    ? tarjetasOfrecidas.some((t) => `tarjeta:${t.id}` === v)
    : activas.some((c) => c.id === v));
  const cuentaInicial = base?.[claveCuenta]
    ?? (!base && medioValido(ctx.ultimoMedio) ? ctx.ultimoMedio : null)
    ?? ultimaCuentaUsada(tipo, ctx.movimientos, ctx.cuentas)
    ?? [...activas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))[0].id;

  const ordenadas = ordenarCategoriasPorUso(ctx.categorias, ctx.movimientos, tipo, { hoy: hoy() });
  const categoriaDelMov = editando && ctx.categorias.find((c) => c.id === movimiento.categoriaId);
  if (categoriaDelMov && !ordenadas.includes(categoriaDelMov)) ordenadas.push(categoriaDelMov);

  const tarjetaDe = (id) => (id?.startsWith('tarjeta:') ? ctx.tarjetas.find((t) => `tarjeta:${t.id}` === id) : null);
  const monedaDe = (id) => {
    const tarjeta = tarjetaDe(id);
    return ctx.cuentas.find((c) => c.id === (tarjeta ? tarjeta.cuentaPagoId : id))?.moneda ?? 'ARS';
  };

  abrirHoja(editando ? TITULOS_EDICION[tipo] : TITULOS[tipo], (cerrar) => {
    const cuenta = selectorCuenta(cuentasOfrecidas, cuentaInicial, (id) => { monto.ponerMoneda(monedaDe(id)); mostrarCuotas(); }, tarjetasOfrecidas, ctx.uso);
    const monto = campoMonto({ centavos: base?.monto ?? null, moneda: monedaDe(cuentaInicial), autofocus: !editando });
    const cuotas = h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, autocomplete: 'off', value: '1', 'aria-label': 'Cantidad de cuotas' });
    const chipsCuotas = h('div', { class: 'chips' }, [1, 3, 6, 12].map((n) => h('button', {
      class: 'btn chico secundario', type: 'button', onclick: () => { cuotas.value = String(n); },
    }, n === 1 ? '1 pago' : `${n} cuotas`)));
    const filaCuotas = h('div', { hidden: true }, campo('Cuotas', cuotas), chipsCuotas);
    function mostrarCuotas() { filaCuotas.hidden = !tarjetaDe(cuenta.valor()); }
    monto.input.classList.add('grande');
    const categorias = grillaCategorias(ordenadas, base?.categoriaId ?? null);
    const nota = h('input', {
      type: 'text', autocomplete: 'off', maxlength: 120, placeholder: 'Motivo (opcional)',
      value: base?.nota ?? '', 'aria-label': 'Motivo', enterkeyhint: 'done',
    });
    const fecha = h('input', { type: 'date', value: base?.fecha ?? hoy(), 'aria-label': 'Fecha' });
    const errores = cajaErrores();

    async function guardarConTarjeta(tarjeta) {
      const datos = {
        tarjetaId: tarjeta.id, fecha: fecha.value, monto: monto.valor(),
        cuotas: /^\d{1,2}$/.test(cuotas.value.trim()) ? Number(cuotas.value) : NaN,
        categoriaId: categorias.valor(), nota: nota.value.trim(),
      };
      const lista = validarCompra(datos, ctx);
      if (lista.length) return errores.mostrar(lista);
      const creada = await db.crear('comprasTarjeta', datos);
      await db.guardarConfig('ultimoMedioGasto', cuenta.valor());
      await alCrear?.(creada);
      cerrar();
      const enResumen = resumenDeFecha(tarjeta, datos.fecha);
      mostrarAviso(`Compra con ${tarjeta.nombre} de ${formatearMonto(datos.monto, monedaDe(cuenta.valor()))}${datos.cuotas > 1 ? ` en ${datos.cuotas} cuotas` : ''} guardada (resumen que cierra el ${fechaDeCierre(tarjeta, enResumen).split('-').reverse().join('/')})`, {
        accion: { texto: 'Deshacer', alHacer: async () => { await db.borrar('comprasTarjeta', creada.id); mostrarAviso('Compra deshecha'); refrescarVista(); } },
      });
      refrescarVista();
    }

    async function guardar() {
      const tarjeta = tarjetaDe(cuenta.valor());
      if (tarjeta) return guardarConTarjeta(tarjeta);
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

      if (tipo === 'gasto' && !editando && tarjetasOfrecidas.length) await db.guardarConfig('ultimoMedioGasto', datos[claveCuenta]);
      await persistir({
        datos, movimiento, cerrar, alCrear,
        textoCreado: `${tipo === 'gasto' ? 'Gasto' : 'Ingreso'} de ${formatearMonto(datos.monto, monedaDe(cuenta.valor()))} guardado`,
      });
    }

    const borrar = () => confirmarBorrado(movimiento, cerrar);
    mostrarCuotas();

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      campo('Monto', monto.el),
      (cuentasOfrecidas.length > 1 || tarjetasOfrecidas.length > 0) && campo(tipo === 'gasto' ? 'Pagado con' : 'Entra en', cuenta.el),
      filaCuotas,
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



/** Lista desplegable de cuentas que se puede reemplazar (para filtrar por moneda). */
function selectorCuentas(etiquetaAria, uso = new Map()) {
  const select = h('select', { 'aria-label': etiquetaAria });
  return {
    el: select,
    valor: () => select.value,
    /** Reemplaza las opciones; conserva `preferida` si sigue disponible. */
    poner(cuentas, preferida) {
      const ordenadas = ordenarPorUso(cuentas, uso);
      select.replaceChildren(...ordenadas.map((c) => h('option', { value: c.id }, `${c.emoji} ${c.nombre} (${c.moneda})`)));
      if (ordenadas.some((c) => c.id === preferida)) select.value = preferida;
    },
  };
}



// ---------------------------------------------------------------------------
// Transferencia entre cuentas propias (misma moneda)
// ---------------------------------------------------------------------------

function formularioTransferencia(ctx, movimiento, plantilla = null) {
  const editando = Boolean(movimiento);
  const disponibles = cuentasConActual(ctx, movimiento, ['cuentaOrigenId', 'cuentaDestinoId']);
  const monedaDe = (id) => ctx.cuentas.find((c) => c.id === id)?.moneda ?? 'ARS';

  abrirHoja(editando ? 'Editar transferencia' : 'Transferir entre mis cuentas', (cerrar) => {
    const origen = selectorCuentas('Cuenta de origen', ctx.uso);
    const destino = selectorCuentas('Cuenta de destino', ctx.uso);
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
      ?? plantilla?.cuentaOrigenId
      ?? ultimaCuentaUsada('transferencia', ctx.movimientos, ctx.cuentas)
      ?? conPareja?.id);
    origen.el.addEventListener('change', () => actualizarDestinos(null));
    actualizarDestinos(movimiento?.cuentaDestinoId
      ?? plantilla?.cuentaDestinoId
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
    const origen = selectorCuentas('Cuenta de origen', ctx.uso);
    const destino = selectorCuentas('Cuenta de destino', ctx.uso);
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
