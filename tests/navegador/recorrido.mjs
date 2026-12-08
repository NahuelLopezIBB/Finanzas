// Recorrido de "terminado" (CLAUDE.md sección 6), manejando la interfaz como una persona:
// crear cuentas en ARS y USD, cargar gastos e ingresos, transferir, cambiar dólares, registrar un
// interés, actualizar el saldo de una cuenta de inversión, ver Ahorro, y exportar e importar.
//
// Uso (con el servidor andando): node tests/navegador/captura.mjs http://localhost:8001/index.html <carpeta> tests/navegador/recorrido.mjs
import assert from 'node:assert/strict';

export default async (p) => {
  const js = (c) => p.eval(c);
  const esperarUI = (ms = 350) => p.esperar(ms);
  const clic = async (texto, ambito = 'body') => {
    const ok = await js(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(ambito + ' button, ' + ambito + ' a')})].find(x=>x.textContent.trim().includes(${JSON.stringify(texto)})); if(!b) return false; b.click(); return true;})()`);
    assert.ok(ok, `no encontré el botón "${texto}"`);
    await esperarUI();
  };
  const escribir = (selector, valor, indice = 0) => js(`(()=>{const i=document.querySelectorAll(${JSON.stringify(selector)})[${indice}]; i.value=${JSON.stringify(valor)}; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const enviar = async () => { await js(`document.querySelector('#hoja form').requestSubmit()`); await esperarUI(500); };
  const elegir = (selector, valorVisible) => js(`(()=>{const s=document.querySelector(${JSON.stringify(selector)}); const o=[...s.options].find(o=>o.textContent.includes(${JSON.stringify(valorVisible)})); s.value=o.value; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const saldos = async () => JSON.parse(await js(`JSON.stringify(Object.fromEntries([...document.querySelectorAll('#vista .bloque-cuenta')].map(b=>[b.querySelector('.titulo').textContent, b.querySelector('.monto').textContent])))`));

  async function crearCuenta({ nombre, moneda, tipo, saldo, ahorro }) {
    await clic('+ Nueva cuenta');
    await escribir('#hoja input[type=text]', nombre);
    if (moneda === 'USD') await clic('Dólares (US$)', '#hoja');
    await clic(tipo, '#hoja .segmentado');
    await escribir('#hoja .input-monto input', saldo);
    if (ahorro !== undefined) await js(`(()=>{const c=document.querySelector('#hoja .interruptor input'); if (c.checked !== ${ahorro}) c.click();})()`);
    await enviar();
  }

  // 1) Cuentas
  await js(`location.hash='#ajustes'`); await esperarUI(800);
  await crearCuenta({ nombre: 'Efectivo', moneda: 'ARS', tipo: 'Efectivo', saldo: '10.000' });
  await crearCuenta({ nombre: 'Galicia', moneda: 'ARS', tipo: 'Banco', saldo: '50.000' });
  await crearCuenta({ nombre: 'Dólares', moneda: 'USD', tipo: 'Efectivo', saldo: '100', ahorro: true });
  await crearCuenta({ nombre: 'Balanz', moneda: 'ARS', tipo: 'Inversión', saldo: '200.000' });
  assert.equal(await js(`document.querySelectorAll('#vista .tarjeta')[0].querySelectorAll('.fila').length`), 4, 'cuatro cuentas creadas');

  // 2) Gasto e ingreso (el selector de cuentas aparece porque hay varias)
  await js(`location.hash='#inicio'`); await esperarUI(800);
  await clic('Gasto');
  await escribir('#hoja .input-monto input', '1500,00');
  await clic('Efectivo', '#hoja .segmentado');
  await clic('Supermercado', '#hoja .grilla-categorias');
  await enviar();
  await clic('Ingreso');
  await escribir('#hoja .input-monto input', '100.000');
  await clic('Galicia', '#hoja .segmentado');
  await clic('Sueldo', '#hoja .grilla-categorias');
  await enviar();

  // 3) Transferencia Galicia → Efectivo
  await clic('Transferir');
  await elegir('#hoja select[aria-label="Cuenta de origen"]', 'Galicia');
  await elegir('#hoja select[aria-label="Cuenta de destino"]', 'Efectivo');
  await escribir('#hoja .input-monto input', '20000');
  await enviar();

  // 4) Cambio: $ 121.550 de Galicia → US$ 100 (1 US$ = $ 1.215,50)
  await clic('Cambio US$/$');
  await elegir('#hoja select[aria-label="Cuenta de origen"]', 'Galicia');
  await elegir('#hoja select[aria-label="Cuenta de destino"]', 'Dólares');
  await escribir('#hoja .input-monto input', '121550', 0);
  await escribir('#hoja .input-monto input', '100', 1);
  assert.equal(await js(`document.querySelector('.leyenda-cambio').textContent`), '1 US$ = $ 1.215,50');
  await enviar();

  // 5) Interés y actualización de saldo en la cuenta de inversión
  const botonDe = (cuenta, texto) => js(`(()=>{const b=[...document.querySelectorAll('#vista .bloque-cuenta')].find(x=>x.querySelector('.titulo').textContent==='${cuenta}'); [...b.querySelectorAll('button')].find(x=>x.textContent.includes('${texto}')).click();})()`);
  await botonDe('Balanz', 'Registrar interés'); await esperarUI();
  await escribir('#hoja .input-monto input', '500');
  await enviar();
  await botonDe('Balanz', 'Actualizar saldo'); await esperarUI();
  await escribir('#hoja .input-monto input', '201.000'); // registrado 200.500 → +500
  assert.match(await js(`document.querySelector('#hoja .diferencia').textContent`), /^Diferencia: \+\$ 500,00$/);
  assert.equal(await js(`document.querySelector('#hoja .segmentado button[aria-checked=true]').textContent`), 'Rendimiento (interés)');
  await enviar();

  // Saldos finales en Inicio
  await esperarUI(600);
  const s = await saldos();
  assert.equal(s.Efectivo, '$ 28.500,00');
  assert.equal(s.Galicia, '$ 8.450,00');
  assert.equal(s['Dólares'], 'US$ 200,00');
  assert.equal(s.Balanz, '$ 201.000,00');
  assert.equal(await js(`[...document.querySelectorAll('#vista .total')].map(t=>t.textContent).join(' | ')`), '$ 237.950,00 | US$ 200,00');
  assert.equal(await js(`document.querySelectorAll('#vista .tarjeta')[document.querySelectorAll('#vista .tarjeta').length-1].querySelectorAll('.fila').length`), 5, 'últimos 5 movimientos');

  // 6) Pestaña Ahorro
  await js(`location.hash='#ahorro'`); await esperarUI(800);
  const ahorro = await js(`document.querySelector('#vista').textContent`);
  assert.ok(ahorro.includes('Dólares') && ahorro.includes('US$ 200,00'), 'Ahorro muestra la cuenta en dólares');
  assert.ok(!ahorro.includes('Galicia'), 'Ahorro solo muestra cuentas de ahorro');

  // 7) Exportar e importar (ida y vuelta con la base real)
  const ida = await js(`(async()=>{
    const db=await import('./js/db.js'); const r=await import('./js/respaldo.js');
    const antes=await db.exportarTodo();
    const texto=r.serializarRespaldo(r.construirRespaldo(antes));
    await db.reemplazarTodo({cuentas:[],categorias:[],movimientos:[],config:[]});
    const v=r.leerRespaldo(texto); if(!v.ok) return 'inválido: '+v.errores.join();
    await db.reemplazarTodo(r.respaldoAFilas(v.respaldo));
    const despues=await db.exportarTodo();
    const n=(d)=>JSON.stringify([d.cuentas,d.categorias,d.movimientos].map(l=>[...l].sort((a,b)=>a.id.localeCompare(b.id))));
    return n(antes)===n(despues) ? 'ok' : 'distinto';
  })()`);
  assert.equal(ida, 'ok', 'el respaldo vuelve igual');
  await js(`location.hash='#inicio'; location.reload()`); await esperarUI(1200);
  assert.equal((await saldos()).Galicia, '$ 8.450,00', 'tras importar, los saldos siguen iguales');
  await p.captura('recorrido-final');
  console.log('TODO OK');
};
