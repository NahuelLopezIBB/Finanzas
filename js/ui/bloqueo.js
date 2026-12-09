// Pantalla de bloqueo con PIN (y huella) y la sección "Seguridad" de Ajustes. La lógica está en bloqueo.js.

import { h } from './dom.js';
import { abrirHoja, confirmar, mostrarAviso } from './hoja.js';
import { campo, cajaErrores } from './componentes.js';
import { refrescarVista } from './navegacion.js';
import * as db from '../db.js';
import {
  leerBloqueo, guardarBloqueo, borrarBloqueo, activarBloqueo, probarPin, reiniciarFallos, crearRegistroPin, validarPinNuevo,
  opcionesRegistroHuella, opcionesPedirHuella, aBase64Url, PIN_MIN, PIN_MAX, SEGUNDOS_PARA_REBLOQUEAR,
} from '../bloqueo.js';

const soportaHuella = async () => {
  try { return Boolean(await globalThis.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.()); } catch { return false; }
};

// ---------------------------------------------------------------------------
// Pantalla de bloqueo
// ---------------------------------------------------------------------------

let pantallaActiva = null;

/** Muestra la pantalla de bloqueo (si hay PIN) y devuelve una promesa que se cumple al desbloquear. */
export function mostrarBloqueo() {
  const estado = leerBloqueo();
  if (!estado) return Promise.resolve();
  if (pantallaActiva) return pantallaActiva;
  pantallaActiva = new Promise((resolver) => construirPantalla(estado, resolver)).finally(() => { pantallaActiva = null; });
  return pantallaActiva;
}

function construirPantalla(estado, alDesbloquear) {
  let ingreso = '';
  let ocupado = false;
  let temporizador = null;

  const mensaje = h('p', { class: 'bloqueo-mensaje', role: 'status' }, 'Ingresá tu PIN');
  const puntos = h('div', { class: 'bloqueo-puntos', 'aria-hidden': 'true' },
    Array.from({ length: estado.pin.largo }, () => h('span', {})));
  const dibujarPuntos = () => [...puntos.children].forEach((p, i) => p.classList.toggle('lleno', i < ingreso.length));

  const botonesNumero = [];
  const tecla = (texto, alTocar, { etiqueta = null, clase = '' } = {}) => {
    const b = h('button', { class: `tecla ${clase}`, type: 'button', 'aria-label': etiqueta, onclick: alTocar }, texto);
    botonesNumero.push(b);
    return b;
  };
  const dialogo = h('dialog', { class: 'bloqueo', 'aria-label': 'App bloqueada' });
  dialogo.addEventListener('cancel', (e) => e.preventDefault()); // "atrás" o Esc no la cierran

  function desbloquear() {
    clearInterval(temporizador);
    dialogo.close();
    dialogo.remove();
    alDesbloquear();
  }
  function bloquearTeclado(bloqueado) {
    ocupado = bloqueado;
    for (const b of botonesNumero) b.disabled = bloqueado;
  }
  function empezarEspera(segundos) {
    clearInterval(temporizador);
    let restan = segundos;
    bloquearTeclado(true);
    const pintar = () => { mensaje.textContent = `Demasiados intentos. Esperá ${restan} s para reintentar.`; };
    pintar();
    temporizador = setInterval(() => {
      restan -= 1;
      if (restan <= 0) { clearInterval(temporizador); bloquearTeclado(false); mensaje.textContent = 'Ingresá tu PIN'; return; }
      pintar();
    }, 1000);
  }

  async function verificar() {
    bloquearTeclado(true);
    const { ok, espera } = await probarPin(ingreso);
    ingreso = '';
    dibujarPuntos();
    if (ok) return desbloquear();
    puntos.classList.add('error');
    setTimeout(() => puntos.classList.remove('error'), 400);
    if (espera > 0) return empezarEspera(espera);
    mensaje.textContent = 'PIN incorrecto';
    bloquearTeclado(false);
  }
  function digito(d) {
    if (ocupado || ingreso.length >= estado.pin.largo) return;
    ingreso += d;
    mensaje.textContent = 'Ingresá tu PIN';
    dibujarPuntos();
    if (ingreso.length === estado.pin.largo) verificar();
  }
  function borrar() {
    if (ocupado) return;
    ingreso = ingreso.slice(0, -1);
    dibujarPuntos();
  }

  async function conHuella() {
    if (ocupado || !estado.huella) return;
    try {
      await navigator.credentials.get(opcionesPedirHuella(estado.huella));
      reiniciarFallos();
      desbloquear();
    } catch (error) {
      if (error?.name !== 'NotAllowedError') console.warn('Huella', error);
      mensaje.textContent = 'No se pudo usar la huella. Ingresá el PIN.';
    }
  }
  async function olvide() {
    const ok = await confirmar({
      titulo: '¿Olvidaste el PIN?',
      mensaje: 'Para entrar sin el PIN hay que borrar todos los datos de la app en este teléfono. Si tenés un respaldo, lo podés importar después.',
      textoOk: 'Borrar todo y entrar', peligro: true,
    });
    if (!ok) return;
    await db.borrarBaseCompleta();
    borrarBloqueo();
    location.reload();
  }

  const teclado = h('div', { class: 'teclado' },
    ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => tecla(d, () => digito(d))),
    estado.huella ? tecla('🖐️', conHuella, { etiqueta: 'Usar huella digital' }) : h('span', {}),
    tecla('0', () => digito('0')),
    tecla('⌫', borrar, { etiqueta: 'Borrar', clase: 'secundaria' }));

  dialogo.append(
    h('div', { class: 'bloqueo-contenido' },
      h('div', { class: 'bloqueo-icono', 'aria-hidden': 'true' }, '🔒'),
      h('h1', {}, 'Finanzas'),
      mensaje, puntos, teclado,
      h('button', { class: 'bloqueo-olvide', type: 'button', onclick: olvide }, 'Olvidé mi PIN')));
  // Teclado físico (útil en la computadora).
  dialogo.addEventListener('keydown', (e) => {
    if (/^\d$/.test(e.key)) digito(e.key);
    else if (e.key === 'Backspace') borrar();
  });
  document.body.append(dialogo);
  dialogo.showModal();

  if (estado.esperaHasta > Date.now()) empezarEspera(Math.ceil((estado.esperaHasta - Date.now()) / 1000));
  else if (estado.huella) setTimeout(conHuella, 300);
}

/** Al abrir la app: si hay PIN, no sigue hasta que se desbloquee. */
export async function esperarDesbloqueoInicial() {
  await mostrarBloqueo();
}

/** Vuelve a pedir el PIN si la app estuvo un rato en segundo plano. */
export function vigilarReBloqueo() {
  let ocultoDesde = null;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { ocultoDesde = Date.now(); return; }
    const estuvoAfuera = ocultoDesde !== null && Date.now() - ocultoDesde > SEGUNDOS_PARA_REBLOQUEAR * 1000;
    ocultoDesde = null;
    if (estuvoAfuera) mostrarBloqueo();
  });
}

// ---------------------------------------------------------------------------
// Ajustes → Seguridad
// ---------------------------------------------------------------------------

const campoPin = (etiqueta, autofocus = false) => {
  const input = h('input', {
    type: 'password', inputmode: 'numeric', maxlength: PIN_MAX, autocomplete: 'off', 'aria-label': etiqueta, autofocus,
    placeholder: `${PIN_MIN} a ${PIN_MAX} números`,
  });
  return { input, el: campo(etiqueta, input) };
};

export function seccionSeguridad() {
  const estado = leerBloqueo();
  const huellaEl = h('div', {});
  const seccion = h('section', { class: 'tarjeta' },
    h('h2', {}, 'Seguridad'),
    estado
      ? [
        h('p', {}, '🔒 Bloqueo activado: se pide el PIN al abrir la app y cuando volvés después de más de 1 minuto.'),
        huellaEl,
        h('button', { class: 'btn secundario bloque', type: 'button', onclick: () => formularioCambiarPin() }, 'Cambiar PIN'),
        h('button', { class: 'btn secundario bloque', type: 'button', onclick: () => formularioDesactivar() }, 'Desactivar bloqueo')]
      : [
        h('p', { class: 'ayuda' }, 'Protegé la app con un PIN (y con tu huella, si el teléfono la tiene) para que nadie la mire con tu teléfono desbloqueado.'),
        h('button', { class: 'btn bloque', type: 'button', onclick: () => formularioActivar() }, 'Activar bloqueo con PIN')],
    h('p', { class: 'ayuda' }, 'Es un candado de la app: no cifra los datos ni reemplaza el bloqueo de pantalla del teléfono. El PIN no sale de este teléfono ni se incluye en los respaldos. Si lo olvidás, la única salida es borrar los datos de la app (por eso conviene tener un respaldo).'));

  if (estado) {
    soportaHuella().then((ok) => {
      if (!ok) return;
      huellaEl.replaceChildren(estado.huella
        ? h('button', { class: 'btn secundario bloque', type: 'button', onclick: quitarHuella }, '🖐️ Quitar huella digital')
        : h('button', { class: 'btn bloque', type: 'button', onclick: registrarHuella }, '🖐️ Usar huella digital'));
    });
  }
  return seccion;
}

function formularioActivar() {
  abrirHoja('Activar bloqueo', (cerrar) => {
    const pin = campoPin('PIN', true);
    const repetido = campoPin('Repetir PIN');
    const errores = cajaErrores();
    async function guardar() {
      const r = await activarBloqueo(pin.input.value, repetido.input.value);
      if (!r.ok) return errores.mostrar(r.errores);
      cerrar(); mostrarAviso('Bloqueo activado'); refrescarVista();
    }
    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el, pin.el, repetido.el,
      h('p', { class: 'ayuda' }, 'Anotalo en un lugar seguro: si lo olvidás, hay que borrar los datos de la app.'),
      h('div', { class: 'acciones columna' }, h('button', { class: 'btn', type: 'submit' }, 'Activar')));
  });
}

function formularioCambiarPin() {
  abrirHoja('Cambiar PIN', (cerrar) => {
    const actual = campoPin('PIN actual', true);
    const nuevo = campoPin('PIN nuevo');
    const repetido = campoPin('Repetir PIN nuevo');
    const errores = cajaErrores();
    async function guardar() {
      const lista = validarPinNuevo(nuevo.input.value, repetido.input.value);
      if (lista.length) return errores.mostrar(lista);
      const r = await probarPin(actual.input.value);
      if (!r.ok) return errores.mostrar([r.espera ? `Demasiados intentos. Esperá ${r.espera} s.` : 'El PIN actual no es correcto.']);
      guardarBloqueo({ ...leerBloqueo(), pin: await crearRegistroPin(nuevo.input.value), fallos: 0, esperaHasta: 0 });
      cerrar(); mostrarAviso('PIN cambiado'); refrescarVista();
    }
    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el, actual.el, nuevo.el, repetido.el,
      h('div', { class: 'acciones columna' }, h('button', { class: 'btn', type: 'submit' }, 'Cambiar PIN')));
  });
}

function formularioDesactivar() {
  abrirHoja('Desactivar bloqueo', (cerrar) => {
    const actual = campoPin('PIN actual', true);
    const errores = cajaErrores();
    async function guardar() {
      const r = await probarPin(actual.input.value);
      if (!r.ok) return errores.mostrar([r.espera ? `Demasiados intentos. Esperá ${r.espera} s.` : 'El PIN no es correcto.']);
      borrarBloqueo(); cerrar(); mostrarAviso('Bloqueo desactivado'); refrescarVista();
    }
    return h('form', { onsubmit: (e) => { e.preventDefault(); guardar(); } },
      errores.el, actual.el,
      h('div', { class: 'acciones columna' }, h('button', { class: 'btn peligro', type: 'submit' }, 'Desactivar')));
  });
}

async function registrarHuella() {
  try {
    const credencial = await navigator.credentials.create(opcionesRegistroHuella());
    guardarBloqueo({ ...leerBloqueo(), huella: aBase64Url(credencial.rawId) });
    mostrarAviso('Huella digital activada');
    refrescarVista();
  } catch (error) {
    if (error?.name !== 'NotAllowedError') console.warn('Huella', error);
    mostrarAviso('No se pudo activar la huella. Revisá que tengas una cargada en el teléfono.');
  }
}

function quitarHuella() {
  guardarBloqueo({ ...leerBloqueo(), huella: null });
  mostrarAviso('Huella digital desactivada');
  refrescarVista();
}
