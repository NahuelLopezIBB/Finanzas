// Arranque de la app y navegación entre pestañas.

import { inicializarSiHaceFalta } from './db.js';

const PESTAÑAS = {
  inicio: { titulo: 'Inicio' },
  movimientos: { titulo: 'Movimientos' },
  ahorro: { titulo: 'Ahorro' },
  ajustes: { titulo: 'Ajustes' },
};

const vista = document.getElementById('vista');
const titulo = document.getElementById('titulo-vista');

function pestañaActual() {
  const nombre = location.hash.replace('#', '');
  return nombre in PESTAÑAS ? nombre : 'inicio';
}

function mostrar() {
  const nombre = pestañaActual();
  titulo.textContent = PESTAÑAS[nombre].titulo;
  document.title = `${PESTAÑAS[nombre].titulo} · Finanzas`;
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === nombre) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  // Las vistas reales se enchufan en las próximas etapas.
  vista.innerHTML = `<p class="vacio">${PESTAÑAS[nombre].titulo}: próximamente.</p>`;
}

async function arrancar() {
  try {
    await inicializarSiHaceFalta(); // crea las categorías por defecto la primera vez
  } catch (error) {
    console.error(error);
    vista.innerHTML = '<p class="vacio">No se pudo abrir la base de datos del teléfono. Probá cerrar y volver a abrir la app.</p>';
    return;
  }
  window.addEventListener('hashchange', mostrar);
  mostrar();
}

arrancar();
