// Corre una página de prueba en Chrome headless y muestra el contenido de #resultado.
// Sin dependencias: usa el protocolo de depuración de Chrome y el WebSocket nativo de Node.
//
// Uso (con el servidor andando, por ejemplo `python -m http.server 8001`):
//   node tests/navegador/correr.mjs http://localhost:8001/tests/navegador/db.html
// Variables opcionales: CHROME (ruta al ejecutable), PERFIL (carpeta temporal del perfil).
// Sale con código 1 si el resultado no empieza con "TODO OK".

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2];
if (!url) {
  console.error('Falta la URL de la página de prueba.');
  process.exit(2);
}
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const perfil = process.env.PERFIL ?? mkdtempSync(join(tmpdir(), 'finanzas-chrome-'));
const puerto = 9300 + Math.floor(Math.random() * 500);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const proceso = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-first-run',
  `--user-data-dir=${perfil}`, `--remote-debugging-port=${puerto}`, 'about:blank',
], { stdio: 'ignore' });

let codigo = 1;
try {
  // Esperar a que Chrome publique la lista de pestañas.
  let destino;
  for (let i = 0; i < 100 && !destino; i++) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${puerto}/json`)).json();
      destino = lista.find((t) => t.type === 'page');
    } catch { await esperar(100); }
  }
  if (!destino) throw new Error('Chrome no arrancó.');

  const ws = new WebSocket(destino.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pendientes = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pendientes.has(msg.id)) { pendientes.get(msg.id)(msg); pendientes.delete(msg.id); }
    else if (msg.method === 'Runtime.exceptionThrown') console.error('Excepción en la página:', msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') console.error('console.error:', msg.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const llamar = (method, params = {}) => new Promise((resolve) => {
    const mi = ++id;
    pendientes.set(mi, resolve);
    ws.send(JSON.stringify({ id: mi, method, params }));
  });

  await llamar('Runtime.enable');
  await llamar('Page.navigate', { url });

  let texto = '';
  for (let i = 0; i < 150; i++) { // hasta ~30 s
    await esperar(200);
    const r = await llamar('Runtime.evaluate', {
      expression: "document.getElementById('resultado')?.textContent ?? ''",
      returnByValue: true,
    });
    texto = r.result?.result?.value ?? '';
    if (texto && !texto.startsWith('corriendo')) break;
  }
  console.log(texto || '(sin resultado: la página no completó la prueba)');
  codigo = texto.startsWith('TODO OK') ? 0 : 1;
  ws.close();
} catch (error) {
  console.error(error.message);
} finally {
  proceso.kill();
  await esperar(300);
  if (!process.env.PERFIL) { try { rmSync(perfil, { recursive: true, force: true }); } catch { /* Windows puede tardar en soltar archivos */ } }
  process.exit(codigo);
}
