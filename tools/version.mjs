// Mantiene al día la lista de archivos y la versión de caché de service-worker.js.
//
//   node tools/version.mjs          reescribe service-worker.js si hace falta
//   node tools/version.mjs --check  solo verifica (sale con código 1 si está desactualizado)
//
// La versión es un hash del contenido de los archivos de la app: si cambia cualquiera, cambia la
// versión, el navegador detecta un service worker nuevo y actualiza la caché. Un test
// (tests/pwa.test.js) falla si se olvidó correr esto.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Qué se guarda para usar sin conexión (la raíz y el resto se detectan solos).
const CARPETAS = ['css', 'js', 'icons', 'vendor'];
const SUELTOS = ['index.html', 'manifest.webmanifest'];

function listar(carpeta, salida = []) {
  let nombres;
  try { nombres = readdirSync(carpeta); } catch { return salida; }
  for (const nombre of nombres.sort()) {
    const ruta = join(carpeta, nombre);
    if (statSync(ruta).isDirectory()) listar(ruta, salida);
    else salida.push(relative(RAIZ, ruta).replaceAll(sep, '/'));
  }
  return salida;
}

/** Archivos de la app que se precachean (rutas relativas con /), ordenados. */
export function listarArchivosApp(raiz = RAIZ) {
  const lista = [...SUELTOS];
  for (const c of CARPETAS) lista.push(...listar(join(raiz, c)));
  return lista.sort();
}

/** Hash estable del contenido (se ignoran las diferencias de fin de línea entre Windows y Linux). */
export function calcularVersion(archivos = listarArchivosApp(), raiz = RAIZ) {
  const hash = createHash('sha256');
  for (const archivo of archivos) {
    hash.update(archivo + '\0');
    const bytes = readFileSync(join(raiz, archivo));
    const texto = /\.(png|jpg|ico|woff2?)$/.test(archivo) ? bytes : Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'));
    hash.update(texto);
  }
  return hash.digest('hex').slice(0, 12);
}

/** Texto que debería tener service-worker.js con la lista y la versión actuales. */
export function generarServiceWorker(plantilla, archivos = listarArchivosApp(), version = calcularVersion(archivos)) {
  const lista = ['./', ...archivos].map((a) => `  '${a === './' ? './' : a}',`).join('\n');
  return plantilla
    .replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`)
    .replace(/const ARCHIVOS = \[[\s\S]*?\];/, `const ARCHIVOS = [\n${lista}\n];`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ruta = join(RAIZ, 'service-worker.js');
  const actual = readFileSync(ruta, 'utf8');
  const esperado = generarServiceWorker(actual.replace(/\r\n/g, '\n'));
  const igual = esperado === actual.replace(/\r\n/g, '\n');
  if (process.argv.includes('--check')) {
    console.log(igual ? 'service-worker.js está al día.' : 'service-worker.js está desactualizado: corré `node tools/version.mjs`.');
    process.exit(igual ? 0 : 1);
  }
  if (!igual) writeFileSync(ruta, esperado);
  console.log(igual ? 'service-worker.js ya estaba al día.' : 'service-worker.js actualizado.');
}
