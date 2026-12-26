// Service worker: guarda los archivos de la app para que funcione sin conexión (offline-first).
// La lista de archivos y la versión las mantiene `node tools/version.mjs`: no editar a mano.

const VERSION = 'ab1858f1a0f5';
const CACHE = `finanzas-${VERSION}`;
const ARCHIVOS = [
  './',
  'css/styles.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'index.html',
  'js/app.js',
  'js/bloqueo.js',
  'js/csv.js',
  'js/db.js',
  'js/defaults.js',
  'js/formato.js',
  'js/intereses.js',
  'js/modelo.js',
  'js/recurrentes.js',
  'js/registros.js',
  'js/respaldo.js',
  'js/tarjetas.js',
  'js/ui/ahorro.js',
  'js/ui/ajustes.js',
  'js/ui/bloqueo.js',
  'js/ui/componentes.js',
  'js/ui/dineroLibre.js',
  'js/ui/dom.js',
  'js/ui/etiquetas.js',
  'js/ui/filaMovimiento.js',
  'js/ui/formComun.js',
  'js/ui/formMovimiento.js',
  'js/ui/formSaldo.js',
  'js/ui/grafico.js',
  'js/ui/hoja.js',
  'js/ui/inicio.js',
  'js/ui/movimientos.js',
  'js/ui/navegacion.js',
  'js/ui/patrimonio.js',
  'js/ui/plazos.js',
  'js/ui/recurrentesUI.js',
  'js/ui/reportes.js',
  'js/ui/respaldoUI.js',
  'js/ui/tarjetas.js',
  'manifest.webmanifest',
];

self.addEventListener('install', (evento) => {
  // No se llama a skipWaiting(): la versión nueva se activa cuando se cierra la app, así una
  // pantalla abierta nunca mezcla archivos de dos versiones.
  evento.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ARCHIVOS)));
});

// La página avisa "hay una versión nueva" y, cuando la persona toca "Actualizar", pide activarla.
self.addEventListener('message', (evento) => {
  if (evento.data === 'activar') self.skipWaiting();
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    for (const nombre of await caches.keys()) {
      if (nombre.startsWith('finanzas-') && nombre !== CACHE) await caches.delete(nombre);
    }
  })());
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET') return;
  if (new URL(pedido.url).origin !== self.location.origin) return;

  evento.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Primero la caché; el hash (#gasto) no cuenta y la query (?x) tampoco.
    const guardado = await cache.match(pedido, { ignoreSearch: true });
    if (guardado) return guardado;
    try {
      return await fetch(pedido);
    } catch {
      // Sin conexión y fuera de la caché: para una navegación, la app; para el resto, un error claro.
      if (pedido.mode === 'navigate') {
        const app = await cache.match('./index.html');
        if (app) return app;
      }
      return new Response('Sin conexión', { status: 503, statusText: 'Sin conexión' });
    }
  })());
});
