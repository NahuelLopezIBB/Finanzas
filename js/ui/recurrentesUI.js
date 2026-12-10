// Gastos e ingresos recurrentes: lista y formulario en Ajustes, y recordatorio en Inicio.

import { h } from './dom.js';
import { abrirHoja, confirmar, mostrarAviso } from './hoja.js';
import { campo, campoMonto, segmentado, cajaErrores, fila, interruptor } from './componentes.js';
import { grillaCategorias } from './formComun.js';
import { abrirFormularioMovimiento } from './formMovimiento.js';
import { refrescarVista } from './navegacion.js';
import * as db from '../db.js';
import { cargarRecurrente, deshacerCarga, omitirRecurrente } from '../recurrentes.js';
import { formatearMonto, hoy, formatearFecha } from '../formato.js';
import { cuentasActivas, recurrentesPendientes, validarRecurrente, movimientoDeRecurrente, usoReciente, ordenarPorUso } from '../modelo.js';

const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es');

function datosDeContexto(ctx, r) {
  const cuenta = ctx.cuentas.find((c) => c.id === r.cuentaId);
  const categoria = ctx.categorias.find((c) => c.id === r.categoriaId);
  return { cuenta, categoria, moneda: cuenta?.moneda ?? 'ARS' };
}

// ---------------------------------------------------------------------------
// Ajustes
// ---------------------------------------------------------------------------

export function seccionRecurrentes(ctx) {
  const activos = ctx.recurrentes.filter((r) => !r.archivada).sort(porNombre);
  const archivados = ctx.recurrentes.filter((r) => r.archivada).sort(porNombre);
  const filaRec = (r) => {
    const { categoria, moneda } = datosDeContexto(ctx, r);
    return fila({
      emoji: categoria?.emoji ?? '🔁', color: categoria?.color, titulo: r.nombre,
      detalle: `${r.diaDelMes ? `Avisa desde el ${r.diaDelMes} de cada mes` : 'Plantilla (sin recordatorio)'}${r.montoVariable ? ' · monto variable' : ''}`,
      derecha: h('span', { class: `monto ${r.tipo === 'gasto' ? 'neg' : 'pos'}` }, formatearMonto(r.monto, moneda)),
      alTocar: () => formularioRecurrente(ctx, r),
    });
  };
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Gastos recurrentes y plantillas'),
    h('p', { class: 'ayuda' }, 'Alquiler, suscripciones, expensas… Con un día del mes, la app te recuerda cargarlos en Inicio. Sin día, queda como plantilla de carga rápida.'),
    activos.length ? h('div', { class: 'lista' }, activos.map(filaRec)) : h('p', { class: 'vacio' }, 'Todavía no cargaste ninguno.'),
    archivados.length > 0 && h('details', { class: 'archivadas' },
      h('summary', {}, `Archivados (${archivados.length})`),
      h('div', { class: 'lista' }, archivados.map(filaRec))),
    h('button', { class: 'btn bloque', type: 'button', onclick: () => formularioRecurrente(ctx, null) }, '+ Nuevo recurrente'));
}

function formularioRecurrente(ctx, recurrente) {
  const nuevo = !recurrente;
  const cuentas = ordenarPorUso(cuentasActivas(ctx.cuentas), usoReciente(ctx.movimientos));
  if (nuevo && cuentas.length === 0) { mostrarAviso('Primero creá una cuenta'); return; }
  abrirHoja(nuevo ? 'Nuevo recurrente' : 'Editar recurrente', (cerrar) => {
    let tipo = recurrente?.tipo ?? 'gasto';
    const nombre = h('input', { type: 'text', maxlength: 40, autocomplete: 'off', placeholder: 'Ej: Alquiler', value: recurrente?.nombre ?? '', 'aria-label': 'Nombre' });
    const cuenta = h('select', { 'aria-label': 'Cuenta' }, cuentas.map((c) => h('option', { value: c.id }, `${c.emoji} ${c.nombre} (${c.moneda})`)));
    cuenta.value = recurrente?.cuentaId && cuentas.some((c) => c.id === recurrente.cuentaId) ? recurrente.cuentaId : cuentas[0].id;
    const monedaDe = () => ctx.cuentas.find((c) => c.id === cuenta.value)?.moneda ?? 'ARS';
    const monto = campoMonto({ centavos: recurrente?.monto ?? null, moneda: monedaDe() });
    cuenta.addEventListener('change', () => monto.ponerMoneda(monedaDe()));
    const dia = h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, autocomplete: 'off', placeholder: 'Ej: 5 (vacío = sin recordatorio)', value: recurrente?.diaDelMes ?? '', 'aria-label': 'Día del mes' });
    const nota = h('input', { type: 'text', maxlength: 120, autocomplete: 'off', placeholder: 'Motivo (opcional)', value: recurrente?.nota ?? '', 'aria-label': 'Motivo' });

    const contenedorCategorias = h('div', {});
    let categorias;
    const dibujarCategorias = (valor) => {
      const lista = ctx.categorias.filter((c) => c.tipo === tipo && !c.archivada).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
      categorias = grillaCategorias(lista, lista.some((c) => c.id === valor) ? valor : null);
      contenedorCategorias.replaceChildren(categorias.el);
    };
    dibujarCategorias(recurrente?.categoriaId);
    const selTipo = segmentado({
      opciones: [{ valor: 'gasto', etiqueta: 'Gasto' }, { valor: 'ingreso', etiqueta: 'Ingreso' }],
      valor: tipo,
      alCambiar: (t) => { tipo = t; dibujarCategorias(null); },
    });
    const variable = interruptor({ texto: 'Monto variable (cambia todos los meses: luz, gas, expensas…)', valor: recurrente?.montoVariable ?? false });
    const errores = cajaErrores();

    async function guardar() {
      const textoDia = dia.value.trim();
      const datos = {
        nombre: nombre.value.trim(), tipo, monto: monto.valor(), cuentaId: cuenta.value,
        categoriaId: categorias.valor(), nota: nota.value.trim(), montoVariable: variable.valor(),
        diaDelMes: textoDia === '' ? null : (/^\d{1,2}$/.test(textoDia) ? Number(textoDia) : NaN),
      };
      const lista = validarRecurrente(datos, ctx);
      if (lista.length) return errores.mostrar(lista);
      if (nuevo) await db.crear('recurrentes', { ...datos, archivada: false, ultimoCargado: null });
      else await db.actualizar('recurrentes', recurrente.id, datos);
      cerrar();
      mostrarAviso('Recurrente guardado');
      refrescarVista();
    }
    async function alternarArchivo() {
      await db.actualizar('recurrentes', recurrente.id, { archivada: !recurrente.archivada });
      cerrar();
      mostrarAviso(recurrente.archivada ? 'Recurrente reactivado' : 'Recurrente archivado');
      refrescarVista();
    }
    async function borrar() {
      const ok = await confirmar({ titulo: `¿Borrar "${recurrente.nombre}"?`, mensaje: 'Los movimientos que ya cargaste no se tocan.', textoOk: 'Borrar', peligro: true });
      if (!ok) return;
      await db.borrar('recurrentes', recurrente.id);
      cerrar();
      mostrarAviso('Recurrente borrado');
      refrescarVista();
    }

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      campo('Nombre', nombre),
      campo('Tipo', selTipo.el),
      campo('Monto', monto.el, 'Es el monto habitual (o el último, si es variable).'),
      variable.el,
      campo('Cuenta', cuenta),
      campo('Categoría', contenedorCategorias),
      campo('Día desde el que avisar', dia, 'La app te avisa desde ese día hasta que lo cargues, así sirve aunque te lo cobren cualquier día del mes. Si el mes no tiene ese día (por ejemplo 31), avisa el último día.'),
      campo('Motivo', nota),
      h('div', { class: 'acciones columna' },
        h('button', { class: 'btn', type: 'submit' }, 'Guardar'),
        !nuevo && h('button', { class: 'btn secundario', type: 'button', onclick: alternarArchivo }, recurrente.archivada ? 'Reactivar' : 'Archivar'),
        !nuevo && h('button', { class: 'btn peligro', type: 'button', onclick: borrar }, 'Borrar')));
  });
}

// ---------------------------------------------------------------------------
// Inicio
// ---------------------------------------------------------------------------

/** Tarjeta con los recurrentes que vencieron este mes y esperan carga, más las plantillas de carga rápida. */
export function tarjetaRecurrentes(ctx) {
  const pendientes = recurrentesPendientes(ctx.recurrentes, hoy());
  const plantillas = ctx.recurrentes.filter((r) => !r.archivada && r.diaDelMes == null).sort(porNombre);
  if (pendientes.length === 0 && plantillas.length === 0) return null;

  // El movimiento se fecha hoy (cuando se paga de verdad), no en el día desde el que empieza el aviso.
  const cargar = async (r) => {
    const creado = await cargarRecurrente(r, hoy());
    mostrarAviso(`${r.nombre} cargado`, {
      accion: { texto: 'Deshacer', alHacer: async () => { await deshacerCarga(r, creado); mostrarAviso('Carga deshecha'); refrescarVista(); } },
    });
    refrescarVista();
  };
  // Abre el formulario con los datos del recurrente para elegir el monto (y la fecha) de este mes.
  const conOtroMonto = (r) => abrirFormularioMovimiento(r.tipo, {
    plantilla: movimientoDeRecurrente(r, hoy()),
    alCrear: async (creado) => {
      await db.actualizar('recurrentes', r.id, { ultimoCargado: hoy().slice(0, 7) });
      if (creado.monto === r.monto) return;
      if (r.montoVariable) { await db.actualizar('recurrentes', r.id, { monto: creado.monto }); return; }
      // Se pregunta una vez que se cerró el formulario.
      const moneda = datosDeContexto(ctx, r).moneda;
      setTimeout(async () => {
        const ok = await confirmar({
          titulo: '¿Usar este monto como el habitual?',
          mensaje: `${r.nombre}: de ${formatearMonto(r.monto, moneda)} a ${formatearMonto(creado.monto, moneda)}. Así el próximo mes ya viene con el monto nuevo.`,
          textoOk: 'Sí, actualizar', textoCancelar: 'No, solo este mes',
        });
        if (ok) { await db.actualizar('recurrentes', r.id, { monto: creado.monto }); refrescarVista(); }
      }, 400);
    },
  });

  return h('section', { class: 'tarjeta' },
    pendientes.length > 0 && [
      h('h2', {}, 'Para cargar este mes'),
      pendientes.map(({ recurrente: r, fecha }) => {
        const { categoria, moneda } = datosDeContexto(ctx, r);
        return h('div', { class: 'pendiente' },
          fila({
            emoji: categoria?.emoji ?? '🔁', color: categoria?.color, titulo: r.nombre,
            detalle: r.montoVariable ? `Monto variable · último: ${formatearMonto(r.monto, moneda)}` : `Pendiente desde el ${formatearFecha(fecha)}`,
            derecha: h('span', { class: `monto ${r.tipo === 'gasto' ? 'neg' : 'pos'}` }, formatearMonto(r.monto, moneda)),
          }),
          h('div', { class: 'botones-cuenta' },
            r.montoVariable
              ? h('button', { class: 'btn chico', type: 'button', onclick: () => conOtroMonto(r) }, 'Cargar…')
              : [h('button', { class: 'btn chico', type: 'button', onclick: () => cargar(r) }, 'Cargar'),
                h('button', { class: 'btn chico secundario', type: 'button', onclick: () => conOtroMonto(r) }, 'Otro monto')],
            h('button', { class: 'btn chico secundario', type: 'button', onclick: async () => { await omitirRecurrente(r, fecha.slice(0, 7)); refrescarVista(); } }, 'Omitir este mes')));
      })],
    plantillas.length > 0 && [
      h('h2', {}, 'Plantillas'),
      h('div', { class: 'chips' }, plantillas.map((r) => h('button', {
        class: 'btn chico secundario', type: 'button', onclick: () => abrirFormularioMovimiento(r.tipo, { plantilla: movimientoDeRecurrente(r, hoy()) }),
      }, `${datosDeContexto(ctx, r).categoria?.emoji ?? '🔁'} ${r.nombre}`)))]);
}
