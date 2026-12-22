// Desde "Ver detalle" de una tarjeta: "Cambiar fechas" y tocar una compra tienen que abrir su
// formulario (y dejarlo abierto), "atrás" lo cierra y las fechas nuevas se guardan.
//
// Uso (con el servidor andando): node tests/navegador/captura.mjs http://localhost:8001/index.html <carpeta> tests/navegador/detalle-tarjeta.mjs
import assert from 'node:assert/strict';

export default async (p) => {
  const js = (c) => p.eval(c);
  const clic = async (texto, ambito) => {
    assert.ok(await js(`(()=>{const b=[...document.querySelectorAll('${ambito} button')].filter(x=>x.textContent.includes('${texto}')).at(-1); if(!b) return false; b.click(); return true;})()`), `no encontré "${texto}"`);
    await p.esperar(500);
  };
  const titulo = () => js(`document.querySelector('#hoja').open ? document.querySelector('#hoja h2').textContent : null`);

  await js(`(async()=>{
    const db=await import('./js/db.js');
    const cuenta=await db.crear('cuentas',{nombre:'Banco',moneda:'ARS',tipo:'banco',esAhorro:false,saldoInicial:0,fechaSaldoInicial:'2026-01-01',emoji:'🏦',color:'#1e88e5',archivada:false});
    const t=await db.crear('tarjetas',{nombre:'Visa',cuentaPagoId:cuenta.id,diaCierre:20,diaVencimiento:5,archivada:false});
    const cat=(await db.listar('categorias')).find(c=>c.tipo==='gasto');
    await db.crear('comprasTarjeta',{tarjetaId:t.id,fecha:'2026-12-10',monto:30000,cuotas:2,categoriaId:cat.id,nota:'Prueba'});
    location.hash='#tarjetas';
  })()`);
  await p.esperar(800);
  const historial = await js('history.length');

  // La última "Cambiar fechas" del detalle es la del resumen de enero.
  await clic('Ver detalle', '#vista');
  await clic('Cambiar fechas', '#hoja');
  assert.match(await titulo() ?? 'hoja cerrada', /^Fechas de enero/i);
  await p.captura('cambiar-fechas');
  await js('history.back()'); await p.esperar(500);
  assert.equal(await titulo(), null, '"atrás" cierra la hoja');
  assert.equal(await js('location.hash'), '#tarjetas', '"atrás" no sale de Tarjetas');

  await clic('Ver detalle', '#vista');
  await clic('Prueba', '#hoja');
  assert.equal(await titulo(), 'Editar compra');
  await clic('✕', '#hoja');
  assert.equal(await js('location.hash'), '#tarjetas');

  await clic('Ver detalle', '#vista');
  await clic('Cambiar fechas', '#hoja');
  await js(`document.querySelector('#hoja input[aria-label="Fecha de cierre"]').value='2027-01-22'`);
  await clic('Guardar fechas', '#hoja');
  assert.equal(await titulo(), null);
  assert.equal(await js(`import('./js/db.js').then(d=>d.listar('tarjetas')).then(t=>t[0].fechas['2027-01'].cierre)`), '2027-01-22');
  assert.equal(await js('history.length'), historial + 1, 'no se acumulan entradas de historial');
  console.log('TODO OK');
};
