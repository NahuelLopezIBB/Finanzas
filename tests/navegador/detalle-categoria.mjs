// En Reportes, tocar una categoría muestra sus gastos del mes con el medio de pago, y tocar un gasto lo abre para editar.
//
// Uso (con el servidor andando): node tests/navegador/captura.mjs "http://localhost:8001/index.html?sinsw" <carpeta> tests/navegador/detalle-categoria.mjs
import assert from 'node:assert/strict';

export default async (p) => {
  const js = (c) => p.eval(c);
  const clic = async (texto, ambito) => {
    assert.ok(await js(`(()=>{const b=[...document.querySelectorAll('${ambito} button')].find(x=>x.textContent.includes('${texto}')); if(!b) return false; b.click(); return true;})()`), `no encontré "${texto}"`);
    await p.esperar(500);
  };
  const titulo = () => js(`document.querySelector('#hoja').open ? document.querySelector('#hoja h2').textContent : null`);

  await js(`(async()=>{
    const db=await import('./js/db.js');
    const {hoy,sumarMeses,mesDe}=await import('./js/formato.js');
    const mes=mesDe(hoy());
    const banco=await db.crear('cuentas',{nombre:'Galicia',moneda:'ARS',tipo:'banco',esAhorro:false,saldoInicial:90000000,fechaSaldoInicial:'2026-01-01',emoji:'🏦',color:'#1e88e5',archivada:false});
    const efectivo=await db.crear('cuentas',{nombre:'Efectivo',moneda:'ARS',tipo:'efectivo',esAhorro:false,saldoInicial:9000000,fechaSaldoInicial:'2026-01-01',emoji:'💵',color:'#43a047',archivada:false});
    const t=await db.crear('tarjetas',{nombre:'Visa',cuentaPagoId:banco.id,diaCierre:20,diaVencimiento:5,archivada:false});
    const cats=await db.listar('categorias');
    const id=(n)=>cats.find(c=>c.nombre===n).id;
    const gasto=(cuenta,cat,monto,dia,nota)=>db.crear('movimientos',{tipo:'gasto',fecha:mes+'-'+dia,cuentaOrigenId:cuenta.id,cuentaDestinoId:null,monto,montoDestino:null,categoriaId:id(cat),nota});
    await gasto(banco,'Ropa',2500000,'01','Remera');
    await gasto(efectivo,'Ropa',800000,'01','');
    await gasto(banco,'Supermercado',4200000,'01','Coto');
    await db.crear('comprasTarjeta',{tarjetaId:t.id,fecha:sumarMeses(mes,-1)+'-10',monto:12000000,cuotas:6,categoriaId:id('Ropa'),nota:'Zapatillas'});
    location.hash='#reportes';
  })()`);
  await p.esperar(800);
  await p.captura('reportes');

  await clic('Ropa', '#vista');
  assert.match(await titulo(), /Ropa/);
  const texto = await js(`document.querySelector('#hoja').textContent`);
  for (const esperado of ['3 gastos', '53.000,00', 'Galicia', 'Efectivo', 'Visa · cuota 2 de 6 (compra del ']) assert.ok(texto.includes(esperado), `falta "${esperado}" en: ${texto}`);
  assert.ok(!texto.includes('Coto'), 'no muestra gastos de otra categoría');
  await p.captura('detalle-categoria');

  await clic('Zapatillas', '#hoja');
  assert.equal(await titulo(), 'Editar compra');
  await js('history.back()'); await p.esperar(500);
  assert.equal(await titulo(), null);
  assert.equal(await js('location.hash'), '#reportes');

  await clic('Ropa', '#vista');
  await clic('Remera', '#hoja');
  assert.match(await titulo(), /^Editar gasto/i);
  assert.deepEqual(p.errores, []);
  console.log('TODO OK');
};
