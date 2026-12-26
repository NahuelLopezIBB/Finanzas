// Separar una cuenta de ahorro en corto y largo plazo, volver a unirla y pasar plata de una parte a la otra.

import { h } from './dom.js';
import { abrirHoja, cerrarHoja, confirmar, mostrarAviso } from './hoja.js';
import { campo, campoMonto, cajaErrores, fila, interruptor } from './componentes.js';
import { abrirFormularioMovimiento } from './formMovimiento.js';
import { refrescarVista } from './navegacion.js';
import * as db from '../db.js';
import { formatearMonto, hoy } from '../formato.js';
import { saldoCuenta, partesDeCuenta, agruparPorPlazo, validarSeparacion, operacionesSeparar, operacionesUnir } from '../modelo.js';

export const ETIQUETA_PLAZO = { corto: 'Corto plazo', largo: 'Largo plazo' };

/**
 * Lista de cuentas en la que las dos partes de una cuenta separada aparecen juntas, bajo su nombre y su total.
 * `bloque(cuenta, titulo)` dibuja una cuenta (o una parte, con el plazo como título).
 */
export function listaConPlazos(cuentas, saldos, bloque) {
  return h('div', { class: 'lista' }, agruparPorPlazo(cuentas).map(({ cuenta, partes }) => {
    if (!partes.length) return bloque(cuenta, cuenta.nombre);
    const [corto, largo] = partes;
    return h('div', { class: 'grupo-plazos' },
      fila({
        emoji: corto.emoji, color: corto.color, titulo: corto.grupoNombre,
        derecha: h('span', { class: 'monto' }, formatearMonto(saldos[corto.id] + saldos[largo.id], corto.moneda)),
      }),
      h('div', { class: 'partes' }, partes.map((p) => bloque(p, ETIQUETA_PLAZO[p.plazo]))),
      h('div', { class: 'botones-cuenta' },
        h('button', { class: 'btn chico secundario', type: 'button', onclick: () => pasarEntrePlazos(corto, largo) }, '🔁 Pasar entre plazos')));
  }));
}

function pasarEntrePlazos(corto, largo) {
  return abrirFormularioMovimiento('transferencia', { plantilla: { cuentaOrigenId: corto.id, cuentaDestinoId: largo.id } });
}

export async function abrirSepararPlazos(cuentaId) {
  const [cuentas, movimientos] = await Promise.all([db.listar('cuentas'), db.listar('movimientos')]);
  const cuenta = cuentas.find((c) => c.id === cuentaId);
  if (!cuenta) return;
  const saldo = saldoCuenta(cuenta, movimientos);

  abrirHoja(`Separar ${cuenta.nombre}`, (cerrar) => {
    const montoLargo = campoMonto({ moneda: cuenta.moneda, autofocus: true });
    montoLargo.input.classList.add('grande');
    const queda = h('p', { class: 'ayuda' });
    const libreCorto = interruptor({ texto: 'Contar el corto plazo como dinero libre', valor: true });
    const libreLargo = interruptor({ texto: 'Contar el largo plazo como dinero libre', valor: false });
    const errores = cajaErrores();
    const valor = () => (montoLargo.vacio() ? 0 : montoLargo.valor());

    function actualizar() {
      queda.textContent = valor() === null ? 'No entiendo ese monto.' : `Quedan ${formatearMonto(saldo - valor(), cuenta.moneda)} en corto plazo.`;
    }
    montoLargo.input.addEventListener('input', actualizar);
    actualizar();

    async function guardar() {
      const lista = validarSeparacion(cuenta, cuentas, { montoLargo: valor(), saldo });
      if (lista.length) return errores.mostrar(lista);
      await db.guardarLote(operacionesSeparar(cuenta, cuentas, {
        montoLargo: valor(), fecha: hoy(), nuevoId: crypto.randomUUID(),
        libreCorto: libreCorto.valor(), libreLargo: libreLargo.valor(),
      }));
      cerrar();
      mostrarAviso(`${cuenta.nombre} quedó separada en corto y largo plazo`);
      refrescarVista();
    }

    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el,
      h('p', { class: 'ayuda' }, `Hoy tiene ${formatearMonto(saldo, cuenta.moneda)}. Cada parte va a tener su propio saldo y rendimiento. El historial queda en corto plazo.`),
      campo('¿Cuánto es de largo plazo?', montoLargo.el),
      queda,
      libreCorto.el,
      libreLargo.el,
      h('div', { class: 'acciones columna' }, h('button', { class: 'btn', type: 'submit' }, 'Separar')));
  });
}

export async function unirPlazos(cuenta) {
  const [cuentas, movimientos] = await Promise.all([db.listar('cuentas'), db.listar('movimientos')]);
  const partes = partesDeCuenta(cuenta, cuentas);
  if (!partes.length) return;
  const saldoLargo = saldoCuenta(partes[1], movimientos);
  const ok = await confirmar({
    titulo: `¿Unir "${cuenta.grupoNombre}"?`,
    mensaje: `Los ${formatearMonto(saldoLargo, cuenta.moneda)} de largo plazo pasan a la cuenta única. La parte de largo plazo queda archivada con su historial.`,
    textoOk: 'Unir',
  });
  if (!ok) return;
  await db.guardarLote(operacionesUnir(partes, { saldoLargo, fecha: hoy() }));
  cerrarHoja();
  mostrarAviso(`${cuenta.grupoNombre} volvió a ser una sola cuenta`);
  refrescarVista();
}
