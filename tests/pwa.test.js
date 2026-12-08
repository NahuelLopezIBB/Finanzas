import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listarArchivosApp, generarServiceWorker } from '../tools/version.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const leer = (ruta) => readFileSync(join(RAIZ, ruta), 'utf8').replace(/\r\n/g, '\n');
const manifest = JSON.parse(leer('manifest.webmanifest'));

/** Ancho y alto de un PNG leyendo su cabecera. */
function dimensionesPNG(ruta) {
  const b = readFileSync(join(RAIZ, ruta));
  assert.equal(b.toString('latin1', 1, 4), 'PNG', `${ruta} no es un PNG`);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test('manifest: datos básicos para instalar la app', () => {
  assert.ok(manifest.name && manifest.short_name);
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.start_url);
  assert.ok(manifest.scope);
  assert.equal(manifest.lang, 'es-AR');
  assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i);
});

test('manifest: íconos de 192 y 512 px que existen y tienen ese tamaño', () => {
  for (const tamano of [192, 512]) {
    const icono = manifest.icons.find((i) => i.sizes === `${tamano}x${tamano}` && i.purpose === 'any');
    assert.ok(icono, `falta el ícono de ${tamano}`);
    assert.deepEqual(dimensionesPNG(icono.src), [tamano, tamano]);
  }
  const maskable = manifest.icons.find((i) => i.purpose === 'maskable');
  assert.ok(maskable, 'falta un ícono maskable');
  assert.deepEqual(dimensionesPNG(maskable.src), [512, 512]);
});

test('manifest: atajos "Nuevo gasto" e "Ingreso" que abren el formulario', () => {
  const porUrl = Object.fromEntries(manifest.shortcuts.map((s) => [s.url, s.name]));
  assert.equal(porUrl['./index.html#gasto'], 'Nuevo gasto');
  assert.equal(porUrl['./index.html#ingreso'], 'Ingreso');
  const app = leer('js/app.js');
  assert.match(app, /ATAJOS = \{ gasto: 'gasto', ingreso: 'ingreso' \}/, 'app.js tiene que atender #gasto y #ingreso');
});

test('index.html enlaza el manifest y registra el service worker desde app.js', () => {
  const html = leer('index.html');
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<meta name="theme-color"/);
  assert.match(html, /<html lang="es-AR">/);
  assert.match(leer('js/app.js'), /serviceWorker\.register\('service-worker\.js'\)/);
  assert.match(leer('js/app.js'), /storage\?\.persist\?\.\(\)/, 'pide almacenamiento persistente');
});

test('service-worker.js está al día (si falla: node tools/version.mjs)', () => {
  const actual = leer('service-worker.js');
  assert.equal(actual, generarServiceWorker(actual));
});

test('service worker: precachea todos los archivos de la app', () => {
  const sw = leer('service-worker.js');
  const archivos = listarArchivosApp();
  for (const requerido of ['index.html', 'manifest.webmanifest', 'css/styles.css', 'js/app.js', 'js/db.js', 'icons/icon-192.png', 'icons/icon-512.png']) {
    assert.ok(archivos.includes(requerido), `${requerido} debería estar en la lista`);
  }
  for (const a of archivos) assert.ok(sw.includes(`'${a}'`), `${a} falta en el service worker`);
  assert.ok(!archivos.some((a) => a.startsWith('tests/') || a.startsWith('tools/')), 'las pruebas y herramientas no se precachean');
});

function listarJS(carpeta) {
  return readdirSync(carpeta).flatMap((n) => {
    const ruta = join(carpeta, n);
    return statSync(ruta).isDirectory() ? listarJS(ruta) : ruta.endsWith('.js') ? [ruta] : [];
  });
}

test('todos los import de js/ apuntan a archivos que existen', () => {
  for (const archivo of listarJS(join(RAIZ, 'js'))) {
    const texto = readFileSync(archivo, 'utf8');
    for (const [, destino] of texto.matchAll(/from\s+'(\.[^']+)'/g)) {
      assert.ok(existsSync(resolve(dirname(archivo), destino)), `${archivo} importa ${destino}, que no existe`);
    }
  }
});

test('ningún archivo de js/ usa innerHTML ni librerías externas', () => {
  for (const archivo of listarJS(join(RAIZ, 'js'))) {
    const texto = readFileSync(archivo, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML/.test(texto), `${archivo} arma HTML como texto`);
    assert.ok(!/https?:\/\//.test(texto.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '')), `${archivo} referencia una URL externa`);
  }
});

test('solo db.js accede a IndexedDB', () => {
  for (const archivo of listarJS(join(RAIZ, 'js'))) {
    if (archivo.endsWith('db.js')) continue;
    assert.ok(!/indexedDB|IDBKeyRange|IDBDatabase/.test(readFileSync(archivo, 'utf8')), `${archivo} toca IndexedDB`);
  }
});
