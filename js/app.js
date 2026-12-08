// Arranque de la app y navegación entre pestañas.

import { inicializarSiHaceFalta } from './db.js';
import { generarInteresesAutomaticos } from './intereses.js';
import { h } from './ui/dom.js';
import { alRefrescar } from './ui/navegacion.js';
import { renderAjustes } from './ui/ajustes.js';
import { renderInicio } from './ui/inicio.js';
import { renderMovimientos } from './ui/movimientos.js';
import { renderAhorro } from './ui/ahorro.js';
import { renderReportes } from './ui/reportes.js';
import { renderTarjetas } from './ui/tarjetas.js';
import { renderPatrimonio } from './ui/patrimonio.js';
import { abrirFormularioMovimiento } from './ui/formMovimiento.js';

const PESTAÑAS = {
  inicio: { titulo: 'Inicio', render: renderInicio },
  movimientos: { titulo: 'Movimientos', render: renderMovimientos },
  ahorro: { titulo: 'Ahorro', render: renderAhorro },
  ajustes: { titulo: 'Ajustes', render: renderAjustes },
  reportes: { titulo: 'Reportes', render: renderReportes, pestaña: 'movimientos' }, // pantallas secundarias
  tarjetas: { titulo: 'Tarjetas', render: renderTarjetas, pestaña: 'inicio' },
  patrimonio: { titulo: 'Patrimonio', render: renderPatrimonio, pestaña: 'ahorro' },
};

// Atajos del manifest (mantener apretado el ícono): abren directo el formulario.
const ATAJOS = { gasto: 'gasto', ingreso: 'ingreso' };

const vista = document.getElementById('vista');
const titulo = document.getElementById('titulo-vista');
let numeroDeDibujo = 0;

function pestañaActual() {
  const nombre = location.hash.replace('#', '');
  if (nombre in ATAJOS) return 'inicio';
  return nombre in PESTAÑAS ? nombre : 'inicio';
}

/** Si la URL es un atajo (#gasto, #ingreso), vuelve a #inicio y abre el formulario. */
function atenderAtajo() {
  const atajo = ATAJOS[location.hash.replace('#', '')];
  if (!atajo) return;
  history.replaceState(null, '', '#inicio');
  abrirFormularioMovimiento(atajo);
}

async function mostrar() {
  const nombre = pestañaActual();
  const pestaña = PESTAÑAS[nombre];
  titulo.textContent = pestaña.titulo;
  document.title = `${pestaña.titulo} · Finanzas`;
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === (pestaña.pestaña ?? nombre)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  // Se dibuja aparte y se intercambia al final; si mientras tanto cambió la pestaña, se descarta.
  const mio = ++numeroDeDibujo;
  try {
    const contenido = await pestaña.render();
    if (mio === numeroDeDibujo) vista.replaceChildren(contenido);
    atenderAtajo();
  } catch (error) {
    console.error(error);
    if (mio === numeroDeDibujo) vista.replaceChildren(h('p', { class: 'vacio' }, 'No se pudo mostrar esta pantalla. Probá recargar la app.'));
  }
}

/** Pide al navegador que no borre los datos de la app si hace falta espacio. */
async function protegerAlmacenamiento() {
  try {
    await navigator.storage?.persist?.();
  } catch (error) {
    console.warn('No se pudo pedir almacenamiento persistente', error);
  }
}

/** Guarda la app para usarla sin conexión. Con ?sinsw en la URL no se registra (para desarrollar). */
function registrarServiceWorker() {
  if (!('serviceWorker' in navigator) || location.search.includes('sinsw')) return;
  navigator.serviceWorker.register('service-worker.js').catch((error) => console.warn('Service worker', error));
}

async function arrancar() {
  try {
    await inicializarSiHaceFalta(); // crea las categorías por defecto la primera vez
    await generarInteresesAutomaticos().catch((error) => console.error('Intereses automáticos', error));
  } catch (error) {
    console.error(error);
    vista.replaceChildren(h('p', { class: 'vacio' }, 'No se pudo abrir la base de datos del teléfono. Probá cerrar y volver a abrir la app.'));
    return;
  }
  window.addEventListener('hashchange', mostrar);
  alRefrescar(mostrar);
  mostrar();
  protegerAlmacenamiento();
  registrarServiceWorker();
}

arrancar();
