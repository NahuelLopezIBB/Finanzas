// "Actualizar saldo" (cargo el saldo real que veo en el banco o broker y la app calcula la diferencia),
// "Registrar interés" y edición de movimientos de interés / ajuste.

import { h } from './dom.js';
import { abrirHoja, mostrarAviso } from './hoja.js';
import { campo, campoMonto, segmentado, interruptor, cajaErrores } from './componentes.js';
import { grillaCategorias, persistir, confirmarBorrado, campoComunes, botonesFinales } from './formComun.js';
import * as db from '../db.js';
import { formatearMonto, formatearPorcentaje, hoy } from '../formato.js';
import {
  saldoCuenta, diferenciaDeSaldo, opcionesDeActualizacion, movimientoDeActualizacion,
  rendimientoUltimasActualizaciones, validarMovimiento, ordenarCategoriasPorUso,
} from '../modelo.js';

const ETIQUETAS_RESOLUCION = {
  positiva: { interes: 'Rendimiento (interés)', ajuste: 'Ajuste (no es rendimiento)' },
  negativa: { interes: 'Pérdida o rendimiento negativo', ajuste: 'Ajuste', gasto: 'Gasto que no cargué' },
};

async function cargarContexto(cuentaId) {
  const [cuentas, categorias, movimientos] = await Promise.all([
    db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos'),
  ]);
  const cuenta = cuentas.find((c) => c.id === cuentaId);
  return { cuentas, categorias, movimientos, cuenta };
}

/** Texto del rendimiento implícito de una cuenta, o null si todavía no se puede calcular. */
export function textoRendimiento(r) {
  if (!r) return null;
  return `Rendimiento implícito: ${formatearPorcentaje(r.tna)} TNA (${r.dias} días)`;
}

// ---------------------------------------------------------------------------
// Actualizar saldo
// ---------------------------------------------------------------------------

export async function abrirActualizarSaldo(cuentaId) {
  const ctx = await cargarContexto(cuentaId);
  const { cuenta, movimientos, categorias } = ctx;
  if (!cuenta) return;
  const gastosOrdenados = ordenarCategoriasPorUso(categorias, movimientos, 'gasto', { hoy: hoy() });

  abrirHoja(`Actualizar saldo`, (cerrar) => {
    const registrado = h('p', { class: 'total chico' });
    const saldoReal = campoMonto({ moneda: cuenta.moneda, autofocus: true });
    saldoReal.input.classList.add('grande');
    const fecha = h('input', { type: 'date', value: hoy(), 'aria-label': 'Fecha' });
    const diferenciaEl = h('p', { class: 'diferencia' });
    const opcionesEl = h('div', {});
    const nota = h('input', {
      type: 'text', autocomplete: 'off', maxlength: 120, placeholder: 'Nota (opcional)', 'aria-label': 'Nota',
    });
    const errores = cajaErrores();
    const grilla = grillaCategorias(gastosOrdenados, null);
    let como = null; // 'interes' | 'ajuste' | 'gasto'
    let signoMostrado = null;

    const saldoRegistrado = () => saldoCuenta(cuenta, movimientos, { hasta: fecha.value || hoy() });

    function actualizar() {
      const reg = saldoRegistrado();
      registrado.textContent = formatearMonto(reg, cuenta.moneda);
      if (saldoReal.vacio()) {
        diferenciaEl.textContent = '';
        opcionesEl.replaceChildren();
        signoMostrado = null;
        return;
      }
      const real = saldoReal.valor();
      if (real === null) {
        diferenciaEl.textContent = 'No entiendo ese monto.';
        opcionesEl.replaceChildren();
        signoMostrado = null;
        return;
      }
      const dif = diferenciaDeSaldo(reg, real);
      const signo = Math.sign(dif);
      const conSigno = `${dif > 0 ? '+' : ''}${formatearMonto(dif, cuenta.moneda)}`;
      diferenciaEl.textContent = dif === 0 ? 'Coincide con lo que tenés registrado.' : `Diferencia: ${conSigno}`;
      diferenciaEl.className = `diferencia ${dif > 0 ? 'pos' : dif < 0 ? 'neg' : ''}`;

      if (signo === signoMostrado) return; // las opciones solo cambian cuando cambia el signo
      signoMostrado = signo;
      const op = opcionesDeActualizacion(dif);
      if (!op.opciones.includes(como)) como = op.sugerida;
      if (op.opciones.length === 0) { opcionesEl.replaceChildren(); return; }
      const etiquetas = dif > 0 ? ETIQUETAS_RESOLUCION.positiva : ETIQUETAS_RESOLUCION.negativa;
      const seg = segmentado({
        opciones: op.opciones.map((v) => ({ valor: v, etiqueta: etiquetas[v] })),
        valor: como,
        alCambiar: (v) => { como = v; mostrarGrilla(); },
      });
      const pregunta = dif < 0 ? 'El saldo real es menor al registrado. ¿Qué pasó?' : '¿Cómo lo registramos?';
      opcionesEl.replaceChildren(campo(pregunta, seg.el), grillaWrap);
      mostrarGrilla();
    }

    const grillaWrap = h('div', { hidden: true }, campo('Categoría del gasto', grilla.el));
    function mostrarGrilla() { grillaWrap.hidden = como !== 'gasto'; }

    async function guardar() {
      if (saldoReal.vacio() || saldoReal.valor() === null) return errores.mostrar(['Ingresá el saldo real de la cuenta.']);
      const dif = diferenciaDeSaldo(saldoRegistrado(), saldoReal.valor());
      if (dif !== 0 && !como) return errores.mostrar(['Elegí qué fue la diferencia.']);
      const datos = movimientoDeActualizacion({
        cuentaId: cuenta.id, diferencia: dif, como, fecha: fecha.value, nota: nota.value.trim(),
        categoriaId: grilla.valor(),
      });
      const lista = validarMovimiento(datos, ctx);
      if (lista.length) return errores.mostrar(lista);

      const r = rendimientoUltimasActualizaciones(cuenta, [...movimientos, { ...datos, id: 'nuevo' }]);
      const texto = r ? `Saldo actualizado · ${formatearPorcentaje(r.tna)} TNA` : 'Saldo actualizado';
      await persistir({ datos, movimiento: null, cerrar, textoCreado: texto });
    }

    fecha.addEventListener('input', actualizar);
    saldoReal.input.addEventListener('input', actualizar);
    actualizar();

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      h('p', { class: 'ayuda' }, `${cuenta.emoji} ${cuenta.nombre}. Cargá el saldo que ves hoy en tu banco o broker; la app calcula la diferencia.`),
      campo('Saldo registrado en la app', registrado),
      campo('Saldo real', saldoReal.el),
      diferenciaEl,
      opcionesEl,
      campo('Fecha', fecha),
      campo('Nota', nota),
      h('div', { class: 'acciones columna' }, h('button', { class: 'btn', type: 'submit' }, 'Guardar actualización')));
  });
}

// ---------------------------------------------------------------------------
// Registrar interés (por ejemplo el interés diario que informa el banco)
// ---------------------------------------------------------------------------

export async function abrirRegistrarInteres(cuentaId) {
  const ctx = await cargarContexto(cuentaId);
  const { cuenta } = ctx;
  if (!cuenta) return;
  abrirHoja('Registrar interés', (cerrar) => {
    const monto = campoMonto({ moneda: cuenta.moneda, autofocus: true });
    monto.input.classList.add('grande');
    const { nota, fecha } = campoComunes(null);
    const errores = cajaErrores();

    async function guardar() {
      const datos = {
        tipo: 'interes', fecha: fecha.value, cuentaDestinoId: cuenta.id,
        monto: monto.valor(), nota: nota.value.trim(),
      };
      const lista = validarMovimiento(datos, ctx);
      if (lista.length) return errores.mostrar(lista);
      await persistir({
        datos, movimiento: null, cerrar,
        textoCreado: `Interés de ${formatearMonto(datos.monto, cuenta.moneda)} registrado`,
      });
    }

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      h('p', { class: 'ayuda' }, `${cuenta.emoji} ${cuenta.nombre}`),
      campo('Interés ganado', monto.el),
      campo('Nota', nota),
      campo('Fecha', fecha),
      h('div', { class: 'acciones columna' }, h('button', { class: 'btn', type: 'submit' }, 'Guardar interés')));
  });
}

// ---------------------------------------------------------------------------
// Editar un interés o ajuste existente
// ---------------------------------------------------------------------------

export function formularioInteresAjuste(ctx, movimiento) {
  if (!movimiento) return;
  const cuenta = ctx.cuentas.find((c) => c.id === movimiento.cuentaDestinoId);
  const moneda = cuenta?.moneda ?? 'ARS';
  abrirHoja(movimiento.tipo === 'interes' ? 'Editar interés' : 'Editar ajuste', (cerrar) => {
    const tipo = segmentado({
      opciones: [{ valor: 'interes', etiqueta: 'Interés' }, { valor: 'ajuste', etiqueta: 'Ajuste' }],
      valor: movimiento.tipo,
    });
    const monto = campoMonto({ centavos: Math.abs(movimiento.monto), moneda });
    const negativo = interruptor({ texto: 'Es negativo (pérdida o resta)', valor: movimiento.monto < 0 });
    const { nota, fecha } = campoComunes(movimiento);
    const errores = cajaErrores();

    async function guardar() {
      const valor = monto.valor();
      const datos = {
        tipo: tipo.valor(),
        fecha: fecha.value,
        cuentaDestinoId: movimiento.cuentaDestinoId,
        monto: valor === null ? null : (negativo.valor() ? -valor : valor),
        nota: nota.value.trim(),
      };
      const lista = validarMovimiento({ ...datos, actualizacion: movimiento.actualizacion }, ctx);
      if (lista.length) return errores.mostrar(lista);
      await persistir({ datos, movimiento, cerrar });
    }

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      h('p', { class: 'ayuda' }, `${cuenta?.emoji ?? ''} ${cuenta?.nombre ?? ''}${movimiento.actualizacion ? ' · actualización de saldo' : ''}`),
      campo('Tipo', tipo.el),
      campo('Monto', monto.el),
      negativo.el,
      campo('Nota', nota),
      campo('Fecha', fecha),
      botonesFinales(true, '', () => confirmarBorrado(movimiento, cerrar)));
  });
}
