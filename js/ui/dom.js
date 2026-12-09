// Ayudas mínimas para armar el DOM sin innerHTML (así lo que escribe la persona nunca se interpreta como HTML).

// Propiedades que hay que asignar como propiedad del elemento (no como atributo).
const PROPIEDADES = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'readOnly', 'textContent']);

/**
 * h('button', { class: 'btn', onclick: fn }, 'Texto', otroNodo)
 *  - 'class' → className; 'estilo' → objeto de propiedades CSS (acepta variables --x);
 *  - 'onclick', 'oninput'… → addEventListener; el resto → atributo (false/null se ignoran).
 *  - Los hijos pueden ser strings, nodos, arrays (se aplanan) o null/false (se ignoran).
 */
export function h(etiqueta, props = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  const propiedades = [];
  for (const [clave, valor] of Object.entries(props ?? {})) {
    if (valor == null || valor === false) continue;
    if (clave === 'class') el.className = valor;
    else if (clave === 'estilo') for (const [k, v] of Object.entries(valor)) el.style.setProperty(k, v);
    else if (clave.startsWith('on')) el.addEventListener(clave.slice(2).toLowerCase(), valor);
    else if (PROPIEDADES.has(clave)) propiedades.push([clave, valor]);
    else el.setAttribute(clave, valor === true ? '' : valor);
  }
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo == null || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : String(hijo));
  }
  // Se asignan al final para que, por ejemplo, el value de un <select> encuentre sus <option>.
  for (const [clave, valor] of propiedades) el[clave] = valor;
  return el;
}

/** Igual que h() pero para elementos SVG (hace falta el espacio de nombres). */
export function s(etiqueta, props = {}, ...hijos) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', etiqueta);
  for (const [clave, valor] of Object.entries(props ?? {})) {
    if (valor == null || valor === false) continue;
    el.setAttribute(clave === 'class' ? 'class' : clave, valor);
  }
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo == null || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : String(hijo));
  }
  return el;
}

/**
 * Como element.replaceChildren(...) pero ignora null/undefined/false (replaceChildren los escribiría como
 * el texto "null" o "false") y aplana arrays. Usar siempre que un hijo pueda ser `cond && h(...)`.
 */
export function reemplazar(el, ...hijos) {
  el.replaceChildren(...hijos.flat(Infinity).filter((x) => x != null && x !== false));
}
