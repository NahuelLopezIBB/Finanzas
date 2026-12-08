// Arranque de la app y navegación entre pestañas.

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

window.addEventListener('hashchange', mostrar);
mostrar();
