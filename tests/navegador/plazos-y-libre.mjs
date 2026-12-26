// Separar una cuenta de ahorro en corto y largo plazo, dinero libre del mes (línea, detalle y casillas),
// editar y unir. Uso: igual que recorrido.mjs.
import assert from 'node:assert/strict';

export default async (p) => {
  const js = (c) => p.eval(c);
  const clic = async (texto, ambito) => {
    assert.ok(await js(`(()=>{const b=[...document.querySelectorAll('${ambito} button, ${ambito} label')].find(x=>x.textContent.includes('${texto}')); if(!b) return false; b.click(); return true;})()`), `no encontré "${texto}"`);
    await p.esperar(500);
  };
  const ir = async (h) => { await js(`location.hash='${h}'`); await p.esperar(700); };
  const libre = () => js(`document.querySelector('#vista .dinero-libre strong').textContent`);
  const texto = (sel) => js(`document.querySelector('${sel}').textContent`);
  const total = () => js(`document.querySelector('#vista .total').textContent`);
  const enviar = async () => { await js(`document.querySelector('#hoja form').requestSubmit()`); await p.esperar(600); };

  await js(`(async()=>{
    const db=await import('./js/db.js'); const {hoy}=await import('./js/formato.js');
    const base={moneda:'ARS',archivada:false,fechaSaldoInicial:'2026-01-01'};
    const banco=await db.crear('cuentas',{...base,nombre:'Banco',tipo:'banco',esAhorro:false,saldoInicial:50000000,emoji:'🏦',color:'#1e88e5'});
    await db.crear('cuentas',{...base,nombre:'Balanz',tipo:'inversion',esAhorro:true,saldoInicial:100000000,emoji:'📈',color:'#8e24aa'});
    const cat=(await db.listar('categorias')).find(c=>c.tipo==='gasto');
    await db.crear('recurrentes',{nombre:'Alquiler',tipo:'gasto',monto:20000000,cuentaId:banco.id,categoriaId:cat.id,diaDelMes:31,nota:'',archivada:false,ultimoCargado:null});
    const dia=Number(hoy().slice(8)); // el resumen de este mes cierra y vence hoy (fechas propias)
    const t=await db.crear('tarjetas',{nombre:'Visa',cuentaPagoId:banco.id,diaCierre:dia,diaVencimiento:31,archivada:false,fechas:{[hoy().slice(0,7)]:{cierre:hoy(),vencimiento:hoy()}}});
    await db.crear('comprasTarjeta',{tarjetaId:t.id,fecha:hoy(),monto:9000000,cuotas:3,categoriaId:cat.id,nota:''});
  })()`);
  await ir('#ahorro'); await ir('#inicio');
  assert.equal(await total(), '$ 1.500.000,00');
  assert.equal(await libre(), '$ 270.000,00', '500.000 − 200.000 − 30.000; el ahorro no cuenta');

  await ir('#ahorro');
  await clic('Separar corto y largo plazo', '#vista');
  await js(`(()=>{const i=document.querySelector('#hoja .input-monto input'); i.value='700.000'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await p.captura('separar');
  await enviar();
  await p.captura('ahorro-separado');
  await ir('#inicio');
  assert.equal(await total(), '$ 1.500.000,00', 'separar no cambia el total');
  assert.equal(await libre(), '$ 570.000,00', 'suma el corto plazo');
  await p.captura('inicio');

  await clic('Libre este mes', '#vista');
  await p.captura('detalle-libre');
  await clic('largo plazo', '#hoja');
  assert.match(await texto('#hoja .total-libre'), /1\.270\.000,00/);
  assert.equal(await libre(), '$ 1.270.000,00', 'con los dos plazos');
  await js('history.back()'); await p.esperar(500);

  await clic('Pasar entre plazos', '#vista');
  assert.match(await js(`(()=>{const s=document.querySelectorAll('#hoja select'); return [...s].map(x=>x.selectedOptions[0].textContent).join('|')})()`), /corto plazo.*\|.*largo plazo/);
  await js('history.back()'); await p.esperar(500);

  await ir('#ajustes');
  await clic('Balanz · largo plazo', '#vista');
  await js(`document.querySelector('#hoja input[aria-label="Nombre"]').value='Broker'`);
  await p.captura('editar-parte');
  await enviar();
  const vista = await texto('#vista');
  assert.ok(vista.includes('Broker · corto plazo') && vista.includes('Broker · largo plazo'), 'renombra las dos partes');
  await clic('Broker · corto plazo', '#vista');
  await clic('Unir corto y largo plazo', '#hoja');
  await js(`document.querySelector('.dialogo .btn:not(.secundario)').click()`); await p.esperar(700);
  await ir('#inicio');
  assert.equal(await total(), '$ 1.500.000,00', 'unir no cambia el total');
  assert.ok(!(await texto('#vista .lista')).includes('largo plazo'));
  console.log('TODO OK');
};
