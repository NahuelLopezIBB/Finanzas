// Interfaz del respaldo: exportar, compartir, importar y recordatorio.

import { h } from './dom.js';
import { abrirHoja, cerrarHoja, mostrarAviso } from './hoja.js';
import { refrescarVista } from './navegacion.js';
import * as db from '../db.js';
import {
  construirRespaldo, serializarRespaldo, nombreArchivo, descargarArchivo, leerRespaldo, respaldoAFilas,
  necesitaRecordatorio,
} from '../respaldo.js';
import { hoy, formatearFecha, diasEntre } from '../formato.js';
import { movimientosACSV, nombreArchivoCSV } from '../csv.js';

async function prepararArchivo() {
  const respaldo = construirRespaldo(await db.exportarTodo());
  return { nombre: nombreArchivo(hoy()), texto: serializarRespaldo(respaldo), fecha: respaldo.datos.config.ultimoRespaldo };
}

/** Baja el archivo finanzas-AAAA-MM-DD.json y anota la fecha del respaldo. */
export async function exportarRespaldo() {
  try {
    const { nombre, texto } = await prepararArchivo();
    descargarArchivo(nombre, texto);
    await db.guardarConfig('ultimoRespaldo', hoy());
    mostrarAviso(`Respaldo guardado: ${nombre}`);
    refrescarVista();
  } catch (error) {
    console.error(error);
    mostrarAviso('No se pudo crear el respaldo');
  }
}

/** Baja todos los movimientos como CSV (para planillas). No cuenta como respaldo: no se puede importar. */
async function exportarCSV() {
  try {
    const [cuentas, categorias, movimientos] = await Promise.all([db.listar('cuentas'), db.listar('categorias'), db.listar('movimientos')]);
    const nombre = nombreArchivoCSV(hoy());
    descargarArchivo(nombre, movimientosACSV(movimientos, cuentas, categorias), 'text/csv;charset=utf-8');
    mostrarAviso(`Archivo guardado: ${nombre}`);
  } catch (error) {
    console.error(error);
    mostrarAviso('No se pudo crear el archivo CSV');
  }
}

/** Abre el menú "Compartir" del teléfono (por ejemplo para mandarlo a Drive o por WhatsApp). */
async function compartirRespaldo() {
  try {
    const { nombre, texto } = await prepararArchivo();
    const archivo = new File([texto], nombre, { type: 'application/json' });
    await navigator.share({ files: [archivo], title: nombre });
    await db.guardarConfig('ultimoRespaldo', hoy());
    refrescarVista();
  } catch (error) {
    if (error?.name !== 'AbortError') { console.error(error); mostrarAviso('No se pudo compartir el respaldo'); }
  }
}

const puedeCompartir = () => {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] });
  } catch { return false; }
};

/** Elige un archivo, lo valida y pide confirmación antes de reemplazar todo. */
function elegirArchivoParaImportar() {
  const entrada = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  entrada.addEventListener('change', async () => {
    const archivo = entrada.files?.[0];
    entrada.remove();
    if (!archivo) return;
    const resultado = leerRespaldo(await archivo.text());
    if (!resultado.ok) return mostrarErroresDeImportacion(resultado.errores);
    confirmarImportacion(resultado);
  });
  document.body.append(entrada);
  entrada.click();
}

function mostrarErroresDeImportacion(errores) {
  abrirHoja('No se puede importar', () => h('div', {},
    h('p', {}, 'El archivo tiene problemas y no se cargó nada. Tus datos actuales no cambiaron.'),
    h('ul', { class: 'lista-errores' }, errores.map((e) => h('li', {}, e))),
    h('button', { class: 'btn bloque', type: 'button', onclick: cerrarHoja }, 'Entendido')));
}

function confirmarImportacion({ respaldo, resumen }) {
  const fecha = resumen.exportadoEn ? formatearFecha(resumen.exportadoEn.slice(0, 10)) : 'fecha desconocida';
  abrirHoja('Importar respaldo', (cerrar) => h('div', {},
    h('p', {}, `El archivo es del ${fecha} y trae ${resumen.cuentas} cuentas, ${resumen.categorias} categorías y ${resumen.movimientos} movimientos.`),
    h('p', { class: 'errores' }, 'Importarlo reemplaza TODOS los datos que tenés ahora en esta app. Esto no se puede deshacer.'),
    h('div', { class: 'acciones columna' },
      h('button', {
        class: 'btn peligro', type: 'button',
        onclick: async () => {
          try {
            await db.reemplazarTodo(respaldoAFilas(respaldo));
            cerrar();
            mostrarAviso('Respaldo importado');
            refrescarVista();
          } catch (error) {
            console.error(error);
            mostrarAviso('No se pudo importar. Tus datos no cambiaron.');
          }
        },
      }, 'Reemplazar mis datos'),
      h('button', { class: 'btn secundario', type: 'button', onclick: cerrar }, 'Cancelar'))));
}

/** Tarjeta de Ajustes con las tres acciones y la fecha del último respaldo. */
export function seccionRespaldo(ultimoRespaldo) {
  const estado = ultimoRespaldo
    ? `Último respaldo: ${formatearFecha(ultimoRespaldo)} (${textoHace(diasEntre(ultimoRespaldo, hoy()))}).`
    : 'Todavía no hiciste ningún respaldo.';
  const proteccion = h('p', { class: 'ayuda' });
  navigator.storage?.persisted?.().then((protegido) => {
    proteccion.textContent = protegido
      ? 'El navegador protegió tus datos para que no se borren solos al faltar espacio.'
      : 'El navegador todavía no protegió tus datos contra borrado automático: por eso conviene hacer respaldos.';
  }).catch(() => {});
  return h('section', { class: 'tarjeta' },
    h('h2', {}, 'Respaldo'),
    h('p', { class: 'ayuda' }, 'Tus datos están solo en este teléfono. Si borrás los datos del navegador o desinstalás la app, se pierden. Guardá un respaldo cada tanto.'),
    h('p', {}, estado),
    proteccion,
    h('button', { class: 'btn bloque', type: 'button', onclick: exportarRespaldo }, 'Exportar respaldo'),
    puedeCompartir() && h('button', { class: 'btn secundario bloque', type: 'button', onclick: compartirRespaldo }, 'Compartir respaldo…'),
    h('button', { class: 'btn secundario bloque', type: 'button', onclick: elegirArchivoParaImportar }, 'Importar respaldo'),
    h('button', { class: 'btn secundario bloque', type: 'button', onclick: exportarCSV }, 'Exportar movimientos a CSV'),
    h('p', { class: 'ayuda' }, 'El CSV sirve para abrirlo en Excel o Google Sheets; no es un respaldo y no se puede importar de vuelta.'));
}

function textoHace(dias) {
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  return `hace ${dias} días`;
}

let recordatorioOculto = false;

/** Aviso discreto para Inicio si pasaron más de 7 días desde el último respaldo (o null). */
export function avisoDeRespaldo({ ultimoRespaldo, hayDatos }) {
  if (recordatorioOculto || !necesitaRecordatorio({ ultimoRespaldo, hoy: hoy(), hayDatos })) return null;
  const aviso = h('div', { class: 'recordatorio' },
    h('span', {}, ultimoRespaldo
      ? `Hace ${diasEntre(ultimoRespaldo, hoy())} días que no hacés un respaldo.`
      : 'Todavía no hiciste ningún respaldo.'),
    h('button', { type: 'button', onclick: exportarRespaldo }, 'Hacer respaldo'),
    h('button', { type: 'button', 'aria-label': 'Ocultar', onclick: () => { recordatorioOculto = true; aviso.remove(); } }, '✕'));
  return aviso;
}
