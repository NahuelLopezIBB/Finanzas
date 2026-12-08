// Abre la app en Chrome headless con tamaño de teléfono, ejecuta pasos opcionales y saca capturas.
//
// Uso: node tests/navegador/captura.mjs <url> <carpeta-salida> [archivo-de-pasos.mjs]
// El archivo de pasos exporta por defecto `async (pagina) => {...}` con:
//   pagina.eval(js)            ejecuta JS en la página y devuelve el resultado
//   pagina.esperar(ms)
//   pagina.captura(nombre)     guarda <carpeta-salida>/<nombre>.png
//   pagina.cdp(metodo, params) llamada directa al protocolo de Chrome (por ejemplo Network.emulateNetworkConditions)
//   pagina.errores             lista de excepciones/console.error vistos
// Sin archivo de pasos, saca una sola captura "inicio.png".

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [url, salida, archivoPasos] = process.argv.slice(2);
if (!url || !salida) {
  console.error('Uso: node captura.mjs <url> <carpeta-salida> [pasos.mjs]');
  process.exit(2);
}
mkdirSync(salida, { recursive: true });
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const perfil = mkdtempSync(join(tmpdir(), 'finanzas-chrome-'));
const puerto = 9300 + Math.floor(Math.random() * 500);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const proceso = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${perfil}`,
  `--remote-debugging-port=${puerto}`, 'about:blank',
], { stdio: 'ignore' });

let codigo = 0;
try {
  let destino;
  for (let i = 0; i < 100 && !destino; i++) {
    try { destino = (await (await fetch(`http://127.0.0.1:${puerto}/json`)).json()).find((t) => t.type === 'page'); }
    catch { await esperar(100); }
  }
  if (!destino) throw new Error('Chrome no arrancó.');
  const ws = new WebSocket(destino.webSocketDebuggerUrl);
  await new Promise((resolver, rechazar) => { ws.onopen = resolver; ws.onerror = rechazar; });
  let id = 0;
  const pendientes = new Map();
  const errores = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pendientes.has(msg.id)) { pendientes.get(msg.id)(msg); pendientes.delete(msg.id); }
    else if (msg.method === 'Runtime.exceptionThrown') errores.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errores.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const llamar = (method, params = {}) => new Promise((r) => { const mi = ++id; pendientes.set(mi, r); ws.send(JSON.stringify({ id: mi, method, params })); });

  await llamar('Runtime.enable');
  await llamar('Page.enable');
  await llamar('Emulation.setDeviceMetricsOverride', { width: 400, height: 800, deviceScaleFactor: 2, mobile: true });
  await llamar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: process.env.OSCURO ? 'dark' : 'light' }] });
  await llamar('Page.navigate', { url });
  await esperar(1500);

  const pagina = {
    errores,
    esperar,
    cdp: async (metodo, params) => (await llamar(metodo, params)).result,
    async eval(js) {
      const r = await llamar('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'error al evaluar');
      return r.result?.result?.value;
    },
    async captura(nombre) {
      const r = await llamar('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(salida, `${nombre}.png`), Buffer.from(r.result.data, 'base64'));
    },
  };
  if (archivoPasos) await (await import(pathToFileURL(resolve(archivoPasos)).href)).default(pagina);
  else await pagina.captura('inicio');
  if (errores.length) { console.error('Errores en la página:\n' + errores.join('\n')); codigo = 1; }
  ws.close();
} catch (error) {
  console.error(error.stack ?? error.message);
  codigo = 1;
} finally {
  proceso.kill();
  await esperar(300);
  try { rmSync(perfil, { recursive: true, force: true }); } catch { /* Windows tarda en soltar archivos */ }
  process.exit(codigo);
}
