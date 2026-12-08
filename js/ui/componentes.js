// Componentes de formulario reutilizables (montos, emojis, colores, opciones).

import { h } from './dom.js';
import { PALETA_COLORES, EMOJIS_SUGERIDOS } from '../defaults.js';
import { parsearMonto, montoAInput } from '../formato.js';
import { normalizarEmoji } from '../modelo.js';

export const SIMBOLO_MONEDA = { ARS: '$', USD: 'US$' };

/** Campo con etiqueta. `control` es el elemento del formulario (o un grupo). */
export function campo(etiqueta, control, ayuda = null) {
  return h('div', { class: 'campo' },
    h('span', { class: 'etiqueta' }, etiqueta),
    control,
    ayuda && h('p', { class: 'ayuda' }, ayuda));
}

/** Campo de monto con teclado decimal. Acepta coma o punto. */
export function campoMonto({ centavos = null, moneda = 'ARS', placeholder = '0,00', autofocus = false } = {}) {
  const input = h('input', {
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    enterkeyhint: 'done',
    placeholder,
    'aria-label': 'Monto',
    value: centavos == null ? '' : montoAInput(centavos),
  });
  const simbolo = h('span', { class: 'simbolo' }, SIMBOLO_MONEDA[moneda]);
  const el = h('div', { class: 'input-monto' }, simbolo, input);
  if (autofocus) setTimeout(() => input.focus(), 50);
  return {
    el,
    input,
    /** Centavos, o null si está vacío o no es un monto válido. */
    valor: (opciones) => parsearMonto(input.value, opciones),
    vacio: () => input.value.trim() === '',
    ponerMoneda: (m) => { simbolo.textContent = SIMBOLO_MONEDA[m]; },
  };
}

/** Grupo de opciones tipo botones (una sola elegible). Devuelve { el, valor(), poner(v) }. */
export function segmentado({ opciones, valor, alCambiar = () => {}, deshabilitado = false }) {
  let actual = valor;
  const botones = opciones.map((o) =>
    h('button', {
      type: 'button',
      role: 'radio',
      disabled: deshabilitado,
      'aria-checked': String(o.valor === actual),
      onclick: () => poner(o.valor, true),
    }, o.etiqueta));
  const el = h('div', { class: 'segmentado', role: 'radiogroup' }, botones);
  function poner(nuevo, avisar = false) {
    actual = nuevo;
    opciones.forEach((o, i) => botones[i].setAttribute('aria-checked', String(o.valor === actual)));
    if (avisar) alCambiar(actual);
  }
  return { el, valor: () => actual, poner };
}

/** Paleta de colores. Devuelve { el, valor(), poner(c) }. */
export function paletaColores({ valor, colores = PALETA_COLORES }) {
  let actual = valor;
  const botones = colores.map((color) =>
    h('button', {
      type: 'button',
      role: 'radio',
      'aria-label': `Color ${color}`,
      'aria-checked': String(color === actual),
      estilo: { background: color },
      onclick: () => poner(color),
    }));
  function poner(nuevo) {
    actual = nuevo;
    colores.forEach((c, i) => botones[i].setAttribute('aria-checked', String(c === actual)));
  }
  return { el: h('div', { class: 'paleta', role: 'radiogroup' }, botones), valor: () => actual, poner };
}

/**
 * Selector de emoji: un campo donde se puede pegar cualquier emoji más una grilla de ~40 sugeridos.
 * Devuelve { el, valor(), poner(e) }; `valor()` es siempre un único emoji (o '').
 */
export function selectorEmoji({ valor = '', alCambiar = () => {} } = {}) {
  let actual = normalizarEmoji(valor);
  const entrada = h('input', {
    type: 'text',
    autocomplete: 'off',
    'aria-label': 'Emoji',
    placeholder: '🙂',
    value: actual,
    oninput: () => poner(entrada.value, { desdeEntrada: true }),
  });
  const botones = EMOJIS_SUGERIDOS.map((e) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', onclick: () => poner(e) }, e));

  function poner(texto, { desdeEntrada = false } = {}) {
    actual = normalizarEmoji(texto);
    if (!desdeEntrada) entrada.value = actual; // al tipear no pisamos lo que escribe la persona
    EMOJIS_SUGERIDOS.forEach((e, i) => botones[i].setAttribute('aria-checked', String(e === actual)));
    alCambiar(actual);
  }
  poner(actual);
  const el = h('div', {},
    h('div', { class: 'emoji-entrada' }, entrada, h('span', {}, 'Elegí uno de la grilla o pegá cualquier emoji')),
    h('div', { class: 'grilla-emoji', role: 'radiogroup' }, botones));
  return { el, valor: () => actual, poner: (e) => poner(e) };
}

/** Casilla con texto (por ejemplo "Mostrar en Ahorro"). Devuelve { el, valor(), poner(b) }. */
export function interruptor({ texto, valor = false, alCambiar = () => {} }) {
  const input = h('input', { type: 'checkbox', checked: valor, onchange: () => alCambiar(input.checked) });
  return {
    el: h('label', { class: 'interruptor' }, input, h('span', {}, texto)),
    valor: () => input.checked,
    poner: (v) => { input.checked = v; },
  };
}

/** Caja de errores que se puede actualizar. Devuelve { el, mostrar(lista) }. */
export function cajaErrores() {
  const el = h('div', { class: 'errores', role: 'alert', hidden: true });
  return {
    el,
    mostrar(errores) {
      el.replaceChildren(...errores.map((e) => h('p', {}, e)));
      el.hidden = errores.length === 0;
      if (errores.length) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
  };
}

/** Fila tocable con emoji de color, título, detalle y contenido a la derecha. */
export function fila({ emoji, color, titulo, detalle = null, etiqueta = null, derecha = null, alTocar }) {
  return h(alTocar ? 'button' : 'div', { class: 'fila', type: alTocar ? 'button' : null, onclick: alTocar },
    h('span', { class: 'chip-emoji', estilo: { '--color': color ? `${color}33` : 'var(--superficie-2)' } }, emoji),
    h('span', { class: 'texto' },
      h('span', { class: 'titulo' }, titulo, etiqueta && h('span', { class: 'etiqueta-chica' }, etiqueta)),
      detalle && h('span', { class: 'detalle' }, detalle)),
    derecha && h('span', { class: 'derecha' }, derecha));
}
