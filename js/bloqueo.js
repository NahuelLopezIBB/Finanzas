// Bloqueo de la app con PIN (y opcionalmente huella digital). Sin DOM: se prueba con node --test.
//
// Qué protege y qué no: es un candado de conveniencia para que nadie curiosee la app con tu teléfono
// desbloqueado. Los datos de IndexedDB NO se cifran, así que no reemplaza el bloqueo de pantalla del teléfono.
//
// El PIN nunca se guarda: se guarda un hash PBKDF2-SHA256 con sal aleatoria. El registro vive en
// localStorage (solo este teléfono, y NO viaja en los respaldos).

export const CLAVE_ALMACEN = 'finanzas.bloqueo';
export const PIN_MIN = 4;
export const PIN_MAX = 6;
export const ITERACIONES = 150000;
export const SEGUNDOS_PARA_REBLOQUEAR = 60;
const INTENTOS_LIBRES = 5;

const aBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const deBase64 = (texto) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));

/** Errores (en español) de un PIN nuevo; lista vacía si está bien. */
export function validarPinNuevo(pin, repetido = pin) {
  const errores = [];
  if (!new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`).test(pin ?? '')) errores.push(`El PIN tiene que tener entre ${PIN_MIN} y ${PIN_MAX} números.`);
  else if (pin !== repetido) errores.push('Los dos PIN no coinciden.');
  return errores;
}

async function derivar(pin, sal, iteraciones) {
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones }, clave, 256));
}

/** Registro del PIN para guardar: { sal, iter, hash, largo } (el PIN no se puede recuperar de acá). */
export async function crearRegistroPin(pin, { iteraciones = ITERACIONES } = {}) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  return { sal: aBase64(sal), iter: iteraciones, hash: aBase64(await derivar(pin, sal, iteraciones)), largo: pin.length };
}

/** ¿El PIN coincide con el registro? */
export async function verificarPin(registro, pin) {
  if (!registro || !/^\d+$/.test(pin ?? '')) return false;
  const calculado = await derivar(pin, deBase64(registro.sal), registro.iter);
  const guardado = deBase64(registro.hash);
  let distinto = calculado.length ^ guardado.length;
  for (let i = 0; i < calculado.length; i++) distinto |= calculado[i] ^ (guardado[i] ?? 0);
  return distinto === 0;
}

/** Segundos de espera obligatoria después de `fallos` PIN incorrectos seguidos (0 hasta 4; 30 s, 1 min, 2 min… hasta 15 min). */
export function segundosDeEspera(fallos) {
  if (fallos < INTENTOS_LIBRES) return 0;
  return Math.min(900, 30 * 2 ** (fallos - INTENTOS_LIBRES));
}

// ---------------------------------------------------------------------------
// Estado guardado: { pin: registro, huella: idBase64 | null, fallos: n, esperaHasta: epoch ms }
// ---------------------------------------------------------------------------

function almacenPorDefecto() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function leerBloqueo(almacen = almacenPorDefecto()) {
  try {
    const estado = JSON.parse(almacen?.getItem(CLAVE_ALMACEN) ?? 'null');
    return estado?.pin ? { huella: null, fallos: 0, esperaHasta: 0, ...estado } : null;
  } catch { return null; }
}

export function guardarBloqueo(estado, almacen = almacenPorDefecto()) {
  if (!almacen) throw new Error('No se puede guardar el bloqueo en este navegador.');
  almacen.setItem(CLAVE_ALMACEN, JSON.stringify(estado));
}

export function borrarBloqueo(almacen = almacenPorDefecto()) {
  try { almacen?.removeItem(CLAVE_ALMACEN); } catch { /* sin almacenamiento */ }
}

/** Activa el bloqueo con un PIN (valida antes). */
export async function activarBloqueo(pin, repetido, almacen = almacenPorDefecto()) {
  const errores = validarPinNuevo(pin, repetido);
  if (errores.length) return { ok: false, errores };
  guardarBloqueo({ pin: await crearRegistroPin(pin), huella: null, fallos: 0, esperaHasta: 0 }, almacen);
  return { ok: true, errores: [] };
}

/**
 * Prueba un PIN contra el bloqueo guardado y lleva la cuenta de errores (los errores se guardan: recargar la
 * app no los reinicia). Devuelve { ok, espera }: `espera` son los segundos que hay que aguardar antes de reintentar.
 */
export async function probarPin(pin, { almacen = almacenPorDefecto(), ahora = Date.now() } = {}) {
  const estado = leerBloqueo(almacen);
  if (!estado) return { ok: true, espera: 0 };
  if (estado.esperaHasta > ahora) return { ok: false, espera: Math.ceil((estado.esperaHasta - ahora) / 1000) };
  if (await verificarPin(estado.pin, pin)) {
    if (estado.fallos) guardarBloqueo({ ...estado, fallos: 0, esperaHasta: 0 }, almacen);
    return { ok: true, espera: 0 };
  }
  const fallos = estado.fallos + 1;
  const espera = segundosDeEspera(fallos);
  guardarBloqueo({ ...estado, fallos, esperaHasta: espera ? ahora + espera * 1000 : 0 }, almacen);
  return { ok: false, espera };
}

/** Registra que se desbloqueó con la huella (reinicia los errores). */
export function reiniciarFallos(almacen = almacenPorDefecto()) {
  const estado = leerBloqueo(almacen);
  if (estado && (estado.fallos || estado.esperaHasta)) guardarBloqueo({ ...estado, fallos: 0, esperaHasta: 0 }, almacen);
}

// ---------------------------------------------------------------------------
// Huella digital (WebAuthn con el autenticador de la plataforma, sin servidor)
// ---------------------------------------------------------------------------

export const aBase64Url = (bytes) => aBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
export const deBase64Url = (texto) => deBase64(texto.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (texto.length % 4)) % 4));

/** Opciones para registrar la huella (navigator.credentials.create). */
export function opcionesRegistroHuella() {
  return {
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Finanzas personales' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'finanzas', displayName: 'Finanzas' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      attestation: 'none',
      timeout: 60000,
    },
  };
}

/** Opciones para pedir la huella (navigator.credentials.get) con la credencial registrada. */
export function opcionesPedirHuella(idBase64Url) {
  return {
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: deBase64Url(idBase64Url) }],
      userVerification: 'required',
      timeout: 60000,
    },
  };
}
