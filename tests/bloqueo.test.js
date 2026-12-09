import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validarPinNuevo, crearRegistroPin, verificarPin, segundosDeEspera, activarBloqueo, probarPin, leerBloqueo,
  reiniciarFallos, borrarBloqueo, aBase64Url, deBase64Url, opcionesPedirHuella, opcionesRegistroHuella, CLAVE_ALMACEN,
} from '../js/bloqueo.js';

const memoria = () => { const d = new Map(); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k), d }; };
const RAPIDO = { iteraciones: 1000 };

test('validarPinNuevo: 4 a 6 números y repetición', () => {
  assert.deepEqual(validarPinNuevo('1234'), []);
  assert.deepEqual(validarPinNuevo('123456'), []);
  assert.equal(validarPinNuevo('123').length, 1);
  assert.equal(validarPinNuevo('1234567').length, 1);
  assert.equal(validarPinNuevo('12a4').length, 1);
  assert.equal(validarPinNuevo('', '').length, 1);
  assert.deepEqual(validarPinNuevo('1234', '1235'), ['Los dos PIN no coinciden.']);
});

test('el registro no contiene el PIN y solo lo verifica el PIN correcto', async () => {
  const r = await crearRegistroPin('4821', RAPIDO);
  assert.ok(!JSON.stringify(r).includes('4821'));
  assert.equal(r.largo, 4);
  assert.equal(await verificarPin(r, '4821'), true);
  assert.equal(await verificarPin(r, '4822'), false);
  assert.equal(await verificarPin(r, ''), false);
  assert.equal(await verificarPin(null, '4821'), false);
  const otro = await crearRegistroPin('4821', RAPIDO);
  assert.notEqual(otro.hash, r.hash, 'la sal hace distinto el hash');
});

test('espera creciente después de 5 errores', () => {
  assert.deepEqual([0, 4, 5, 6, 7, 20].map(segundosDeEspera), [0, 0, 30, 60, 120, 900]);
});

test('probarPin: cuenta errores, bloquea y se reinicia al acertar', async () => {
  const almacen = memoria();
  assert.equal((await activarBloqueo('1234', '1234', almacen)).ok, true);
  assert.ok(almacen.d.has(CLAVE_ALMACEN));
  // activarBloqueo usa iteraciones reales; para el resto reemplazamos por un registro rápido
  const estado = leerBloqueo(almacen);
  almacen.setItem(CLAVE_ALMACEN, JSON.stringify({ ...estado, pin: await crearRegistroPin('1234', RAPIDO) }));
  let t = 1_000_000;
  for (let i = 1; i <= 4; i++) assert.deepEqual(await probarPin('0000', { almacen, ahora: t }), { ok: false, espera: 0 });
  assert.deepEqual(await probarPin('0000', { almacen, ahora: t }), { ok: false, espera: 30 });
  // durante la espera, ni el PIN correcto entra
  const durante = await probarPin('1234', { almacen, ahora: t + 10_000 });
  assert.equal(durante.ok, false); assert.equal(durante.espera, 20);
  // pasada la espera, el correcto entra y borra los errores
  assert.deepEqual(await probarPin('1234', { almacen, ahora: t + 31_000 }), { ok: true, espera: 0 });
  assert.equal(leerBloqueo(almacen).fallos, 0);
});

test('sin bloqueo configurado, probarPin deja pasar; los errores persisten entre lecturas', async () => {
  const almacen = memoria();
  assert.equal((await probarPin('1', { almacen })).ok, true);
  const mal = await activarBloqueo('12', '12', almacen);
  assert.equal(mal.ok, false);
  assert.equal(leerBloqueo(almacen), null);
});

test('reiniciarFallos y borrarBloqueo', async () => {
  const almacen = memoria();
  await activarBloqueo('1234', '1234', almacen);
  almacen.setItem(CLAVE_ALMACEN, JSON.stringify({ ...leerBloqueo(almacen), fallos: 7, esperaHasta: 5 }));
  reiniciarFallos(almacen);
  assert.deepEqual([leerBloqueo(almacen).fallos, leerBloqueo(almacen).esperaHasta], [0, 0]);
  borrarBloqueo(almacen);
  assert.equal(leerBloqueo(almacen), null);
});

test('huella: base64url de ida y vuelta y forma de las opciones WebAuthn', () => {
  const bytes = Uint8Array.from([251, 255, 0, 1, 2, 250, 62, 63]);
  const id = aBase64Url(bytes);
  assert.ok(!/[+/=]/.test(id));
  assert.deepEqual([...deBase64Url(id)], [...bytes]);
  const reg = opcionesRegistroHuella().publicKey;
  assert.equal(reg.authenticatorSelection.authenticatorAttachment, 'platform');
  assert.equal(reg.authenticatorSelection.userVerification, 'required');
  const pedir = opcionesPedirHuella(id).publicKey;
  assert.deepEqual([...pedir.allowCredentials[0].id], [...bytes]);
  assert.equal(pedir.userVerification, 'required');
});
