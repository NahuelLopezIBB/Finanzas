# PROGRESO

Seguimiento del proyecto. Especificación completa en [CLAUDE.md](CLAUDE.md).

## Cómo probar

- Servir la carpeta: `python -m http.server 8000` y abrir http://localhost:8000
- Tests: `node --test` (en esta máquina Node está en `C:\Program Files\nodejs`, fuera del PATH).
- Pruebas en navegador real (IndexedDB, interfaz): con el servidor andando, `node tests/navegador/correr.mjs http://localhost:8001/tests/navegador/db.html`. Usa Chrome headless y no necesita dependencias.
- Recorrido completo por la interfaz (criterio de "terminado"): `node tests/navegador/captura.mjs "http://localhost:8001/index.html?sinsw" <carpeta-de-capturas> tests/navegador/recorrido.mjs` (imprime `TODO OK`).
- **Después de cambiar cualquier archivo de la app** hay que correr `node tools/version.mjs`: actualiza la lista de archivos y la versión del service worker para que el teléfono baje la versión nueva. Un test (`tests/pwa.test.js`) falla si se olvidó.
- Para desarrollar sin que el service worker guarde archivos viejos, abrir la app con `?sinsw` en la URL (por ejemplo http://localhost:8001/index.html?sinsw).
- Para instalarla en Android hay que servirla por HTTPS (por ejemplo GitHub Pages) o abrirla desde `localhost`; Chrome ofrece "Instalar app" o "Agregar a la pantalla principal".

## Etapas de la Fase 1

- [x] **0. Base**: git, esqueleto HTML/CSS, navegación por pestañas.
- [x] **1. Lógica pura con tests** (`formato.js`, `modelo.js`): 38 tests pasando.
- [x] **2. Datos** (`db.js`, `registros.js`, `defaults.js`): migraciones, borrado lógico, lotes atómicos y 21 categorías por defecto.
- [x] **3. Ajustes**: cuentas, categorías y tipo de cambio de referencia.
- [x] **4. Inicio y carga rápida**: gasto e ingreso con deshacer, saldos por moneda, últimos 5 movimientos, atajos `#gasto` y `#ingreso`.
- [x] **5. Transferencias y cambio US$/$**: validación de monedas, tipo de cambio implícito y cálculo del otro lado.
- [x] **6. Intereses y "Actualizar saldo"**: diferencia en vivo, opciones según el signo, TNA implícita en la tarjeta de cada cuenta.
- [x] **7. Movimientos**: lista por día, filtros (cuenta, categoría, tipo, mes), búsqueda en notas, resumen de gastos e ingresos, editar y borrar.
- [x] **8. Ahorro**: total convertido con el tipo de cambio de referencia, gráfico SVG de evolución, intereses por mes y por cuenta.
- [x] **9. Respaldo**: exportar, compartir, importar con validación y confirmación, recordatorio a los 7 días; ida y vuelta probada en node y en IndexedDB real.
- [x] **10. PWA**: manifest con íconos 192/512/maskable y atajos, service worker offline-first, almacenamiento persistente.

## Después de la Fase 1 (pedido por el usuario)

La sección 4.9 "Otros" de CLAUDE.md (tarjetas de crédito, recurrentes, presupuesto, reportes, patrimonio/inflación, CSV) se implementa **después** de terminar las etapas anteriores. Decisión del usuario del 2026-12-08.

## Decisiones

- Borrar una categoría sin movimientos = borrado lógico (`borrado = true`). Con movimientos: reasignar o archivar.
- Para servir la app se usa `python -m http.server 8000` (en esta máquina `python`, no `python3`).
- **Montos:** `parsearMonto` acepta coma o punto como decimal. Un solo punto seguido de exactamente 3 dígitos (`1.234`) se interpreta como separador de miles; más de 2 decimales es inválido.
- **Fechas:** los movimientos guardan `fecha` como texto `AAAA-MM-DD` (día local, sin hora).
- **Saldos:** cuentan todos los movimientos no borrados, sin importar si su fecha es anterior a `fechaSaldoInicial`.
- **Interés y ajuste:** usan `cuentaDestinoId` y un `monto` con signo (puede ser negativo).
- **Tipo de cambio:** se maneja como entero en centavos de peso por dólar (`121550` = `$ 1.215,50`).
- **Campo extra `actualizacion: true`** en los movimientos creados desde "Actualizar saldo". Sirve para saber en qué fechas se actualizó cada cuenta y calcular el rendimiento implícito. Si la diferencia es 0 se guarda igual un `interes` de monto 0 con esa marca (es el único caso en que el monto 0 es válido).
- **Rendimiento implícito (TNA):** método de Dietz modificado. Rendimiento del período dividido por el capital promedio (saldo al inicio más aportes y retiros ponderados por días). TNA = tasa del período × 365 / días. También se calcula la TEA.
- **Categorías en la grilla:** orden por cantidad de usos en los últimos 90 días, luego por uso más reciente y por último por `orden`.
- **Datos:** stores `cuentas`, `categorias`, `movimientos` (con índice por `fecha`) y `config` (pares clave/valor). El número de versión de IndexedDB es el `schemaVersion`; también queda guardado en `config`. Las migraciones están en `db.js` y `SCHEMA_VERSION` en `registros.js`.
- **Operaciones múltiples** (reasignar categorías, deshacer, etc.) usan `guardarLote`: una sola transacción, todo o nada.
- **Categorías por defecto** (se crean una vez, marca `inicializado` en `config`):
  - Gastos (16): Supermercado 🛒, Comida afuera 🍔, Transporte 🚌, Auto y nafta ⛽, Alquiler y expensas 🏠, Servicios 💡, Internet y celular 📱, Salud 💊, Educación 📚, Ropa 👕, Salidas y ocio 🎉, Suscripciones 📺, Regalos 🎁, Mascotas 🐶, Impuestos y tasas 🧾, Otros gastos 🧩.
  - Ingresos (5): Sueldo 💰, Changas y extras 💼, Reintegros ↩️, Regalos recibidos 🎁, Otros ingresos ➕.
- **Puerto 8000:** había otro `http.server` ocupándolo (no era mío), así que mis pruebas usan el 8001.
- **Ajustes (etapa 3):** cuentas (crear, editar, archivar; la moneda no se puede cambiar si hay movimientos; al elegir tipo "Inversión" en una cuenta nueva se tilda "Ahorro" y se cambia el emoji, mientras la persona no los haya tocado), categorías (nombre, emoji, color; el tipo gasto/ingreso queda fijo; borrar con movimientos ofrece reasignar o archivar) y tipo de cambio de referencia (con fecha de actualización).
- **Saldo inicial negativo:** se acepta si se escribe con "-", pero el teclado decimal de Android no trae ese signo; para un descubierto conviene cargar el saldo en 0 y usar "Actualizar saldo".
- **Interfaz sin `innerHTML`:** todo se arma con `h()` (`js/ui/dom.js`), así las notas y nombres nunca se interpretan como HTML. Hojas y confirmaciones usan `<dialog>`; el botón "atrás" de Android cierra la hoja.
- **Herramientas de prueba:** `tests/navegador/captura.mjs <url> <carpeta> [pasos.mjs]` abre la app con tamaño de teléfono, ejecuta pasos y saca capturas PNG (con `OSCURO=1` usa modo oscuro).
- **Carga rápida (etapa 4):** el formulario de gasto/ingreso también sirve para editar y borrar (se abre tocando un movimiento). "Deshacer" y "Borrar" son borrados lógicos; deshacer un borrado lo restaura. La cuenta preseleccionada es la última usada para ese tipo (según `creadoEn`). Con hasta 4 cuentas se eligen con botones; con más, con una lista desplegable. Si hay una sola cuenta, no se muestra el selector.
- **Atajos del manifest:** la URL `#gasto` o `#ingreso` abre el formulario sobre Inicio y reemplaza el hash por `#inicio` (así "atrás" no lo reabre).
- **Cambio (etapa 5):** al escribir el monto que entra, el tipo de cambio pasa a ser el implícito (para las comisiones). Si se tipea el tipo de cambio, se calcula el otro monto a partir del último lado que se escribió. Por defecto se propone comprar dólares (de una cuenta en pesos a una en dólares), salvo que el último cambio haya sido al revés.
- **Transferencia:** el destino solo ofrece cuentas de la misma moneda que el origen; el origen por defecto es la última usada o una cuenta que tenga pareja en su moneda.
- **Actualizar saldo (etapa 6):** cada cuenta de Inicio tiene el botón "Actualizar saldo" (y "Registrar interés" salvo en efectivo). El saldo registrado se calcula hasta la fecha elegida. Con diferencia positiva se propone interés (o ajuste); con negativa no se preselecciona nada y se pregunta (pérdida, ajuste o gasto con categoría). Con diferencia cero se guarda una constancia (`interes` de monto 0 con `actualizacion: true`) para tener la fecha del período. Después de guardar, el aviso muestra la TNA implícita si hay dos actualizaciones.
- **Editar interés/ajuste:** se puede cambiar tipo, monto (con casilla "es negativo", porque el teclado decimal no trae el signo menos), fecha y nota; la cuenta queda fija.
- **Movimientos (etapa 7):** los filtros se recuerdan mientras la app está abierta. Se muestran de a 100 con "Mostrar más". Con algún filtro activo aparece el resumen de gastos e ingresos de lo que se ve (por moneda). La búsqueda ignora mayúsculas y tildes y mira solo la nota.
- **Ahorro (etapa 8):** la evolución es una línea escalonada (el saldo se mantiene hasta el siguiente movimiento) y mezcla pesos y dólares con el tipo de cambio de referencia *actual* (no el histórico); sin ese tipo de cambio solo se grafica si todas las cuentas son de la misma moneda. Los movimientos con fecha futura no entran en el gráfico.
- **Respaldo (etapa 9):** el archivo `finanzas-AAAA-MM-DD.json` trae `app`, `schemaVersion`, `exportadoEn` y todos los registros, incluidos los borrados. Al importar se valida todo (tipos, centavos enteros, fechas, ids únicos, referencias a cuentas y categorías) antes de tocar nada; si algo falla no se cambia ningún dato. Importar reemplaza todo en una sola transacción. El recordatorio aparece si pasaron más de 7 días (o si nunca se hizo y ya hay datos) y se puede ocultar hasta la próxima vez que se abre la app. Si el navegador lo permite, hay además "Compartir respaldo…" (para mandarlo a Drive, WhatsApp, etc.).
- **PWA (etapa 10):** `service-worker.js` guarda todos los archivos de la app (lista y versión generadas por `tools/version.mjs` a partir de un hash del contenido) y responde primero desde la caché. No usa `skipWaiting`: una versión nueva se activa al cerrar la app del todo, así una pantalla abierta nunca mezcla archivos de dos versiones. Los íconos se generan con `tools/generar-iconos.py` (Pillow, solo herramienta de desarrollo). Verificado en Chrome: sin errores de instalabilidad, recarga y atajos sin conexión, y guardado de un gasto sin red.
- **Tests:** `node --test` corre 79 tests (formato, modelo, registros y categorías por defecto, respaldo con ida y vuelta, PWA). También verifican que todos los `import` existan, que no haya `innerHTML` y que solo `db.js` toque IndexedDB.

## Estado de los criterios de "terminado" (CLAUDE.md sección 6)

- [x] `node --test` pasa sin errores (79 tests).
- [x] Funciona sin conexión después de la primera carga (verificado con Chrome sin red).
- [x] Instalable: manifest válido, íconos de 192 y 512 px, service worker registrado (`Page.getInstallabilityErrors` vacío).
- [x] Recorrido completo sin errores (`tests/navegador/recorrido.mjs`).
- [x] Texto de la interfaz en español rioplatense.
- [x] PROGRESO.md actualizado.
- [ ] **Falta probar en un teléfono Android real** (instalar, teclado numérico, botón "atrás", compartir respaldo). Solo se probó en Chrome de escritorio con tamaño de teléfono.

## Lo que sigue

Sección 4.9 "Otros" de CLAUDE.md (pedido por el usuario para después de la Fase 1): tarjetas de crédito, recurrentes, presupuesto, reportes, patrimonio/inflación y exportación a CSV. Todavía no se empezó.

## Sección 4.9 — etapas

- [x] Estética nueva (azul marino / azul eléctrico, inspirada en Balanz).
- [x] Interés diario automático por cuenta: la cuenta guarda `tasas` (TNA en centésimas de %, con fecha de vigencia) e `interesAutoHasta`. Al abrir la app se generan los `interes` de los días faltantes (hasta ayer), con capitalización diaria sobre el saldo del día anterior (saldo × TNA / 365), marcados `automatico: true`. No se muestran en "Últimos movimientos" de Inicio. Lógica en `modelo.js` (`interesesAutomaticos`), tests en `tests/intereses.test.js`.
- [x] Presupuesto mensual por categoría: campo `presupuesto` (centavos de pesos) en la categoría de gasto; solo cuentan gastos de cuentas en pesos (una categoría no tiene moneda). Tarjeta en Inicio con barra (verde < 80 %, ámbar 80–99 %, rojo ≥ 100 %). Lógica: `estadoPresupuestos` en modelo.js.
- [x] Reportes mensuales: pantalla `#reportes` (botón en Movimientos), por mes y por moneda: gastos, ingresos, balance, gasto por categoría con variación contra el mes anterior y gráfico de 6 meses. Lógica: `reporteMensual` y `serieMensual` en modelo.js.
- [x] Exportación a CSV: botón en Ajustes → Respaldo (`js/csv.js`). Separador ;, decimal con coma, UTF-8 con BOM, Monto con signo, notas neutralizadas contra fórmulas. No es un respaldo (no se importa).
- [x] Gastos recurrentes / plantillas: colecciones nuevas en el esquema v2 (`recurrentes`, `tarjetas`, `comprasTarjeta`, con migración y respaldo compatible con v1). Un recurrente con día del mes aparece en Inicio desde ese día ("Cargar", "Otro monto", "Omitir este mes", con Deshacer); sin día es una plantilla de carga rápida. No se acumulan meses atrasados: solo se recuerda el mes en curso. El recordatorio aparece desde `diaDelMes` y queda hasta que se cargue u omita (sirve para cobros sin día fijo). "Cargar" fecha el movimiento HOY (cuando se paga). "Otro monto" abre el formulario precargado y después pregunta si el monto nuevo pasa a ser el habitual. `montoVariable`: el botón es "Cargar…" (siempre pide el monto, precargado con el último) y el monto de referencia se actualiza solo.
- [x] Tarjetas de crédito: objeto aparte (`tarjetas`, `comprasTarjeta`), asociado a la cuenta desde la que se paga (fija la moneda). Pantalla `#tarjetas` (acceso desde Inicio). Las compras en cuotas NO tocan los saldos; cada cuota cae en un resumen (compra hasta el día de cierre inclusive → resumen de ese mes). Pagar un resumen crea un gasto por categoría en la cuenta elegida (marcados con `tarjetaId` y `resumen`), más un gasto opcional de cargos (intereses/impuestos); así reportes y presupuestos cuentan el gasto al pagar. Un resumen está pagado si existe algún gasto no borrado con su `resumen`; deshacer el pago lo reabre. Si la tarjeta cambia cierre y vencimiento cada mes, cada resumen puede tener fechas propias (`tarjeta.fechas['AAAA-MM'] = { cierre, vencimiento }`, botón "Cambiar fechas"); los días de la tarjeta son los habituales para los meses sin fechas propias, y las compras se reasignan según el cierre real. Limitación: una compra con fecha dentro de un resumen ya pagado no genera gasto nuevo (se avisa al editarla).
- [x] Gasto con tarjeta desde el formulario de gasto: "Pagado con" ofrece las cuentas y las tarjetas; elegir una tarjeta muestra las cuotas y crea una compra de tarjeta (no un movimiento). Se recuerda el último medio usado (`ultimoMedioGasto` en config). Solo en gastos nuevos: editar un gasto mantiene su cuenta.
- [x] Patrimonio e inflación (carga manual del IPC): pantalla `#patrimonio` (acceso desde Ahorro): patrimonio neto (cuentas activas − deuda de tarjetas con cuotas futuras, dólares al tipo de cambio de referencia), evolución de 12 meses y vista ajustada por inflación con el IPC mensual cargado a mano (clave `ipc` en config, centésimas de %). Los meses sin dato cuentan como 0 % y se avisan. Los dólares históricos se valúan al tipo de cambio de referencia actual y la deuda de tarjetas solo se resta en el patrimonio actual.
- Decisión: el IPC se carga solo a mano. No se consulta internet (la app no hace llamadas de red).
- [x] Aviso de versión nueva: el service worker acepta el mensaje 'activar' (skipWaiting solo a pedido); la app muestra "Hay una versión nueva · Actualizar" cuando hay un worker esperando, busca versiones nuevas al volver a la app y recarga al activarla. Probado instalando, publicando y actualizando en una copia.
- [x] Compras con tarjeta en Movimientos (fila "Compra con tarjeta", editable al tocarla, filtro por tipo, "Con tarjeta" en el resumen del filtro) y en presupuestos/reportes: el gasto de tarjeta cuenta cuando se compra (cuota 1 en el mes de la compra, las siguientes en los meses siguientes, mismo día) y se excluyen los gastos generados al pagar un resumen (`esPagoDeResumen`) para no duplicar; los cargos de intereses/impuestos sí cuentan (`cargo: true`). Función `movimientosParaAnalisis` en modelo.js.
- [x] Bloqueo con PIN y huella digital (`js/bloqueo.js` lógica pura + tests, `js/ui/bloqueo.js` pantalla y Ajustes → Seguridad). PIN de 4 a 6 números; se guarda solo un hash PBKDF2-SHA256 con sal en localStorage (NO viaja en los respaldos). Se pide al abrir la app (no se dibuja nada hasta desbloquear) y al volver tras más de 1 minuto en segundo plano. 5 errores seguidos → espera de 30 s que se duplica hasta 15 min, y persiste al recargar. Huella: WebAuthn con el autenticador de la plataforma (`userVerification: required`), verificación local sin servidor. "Olvidé mi PIN" borra toda la base (`db.borrarBaseCompleta`) y el bloqueo. Es un candado de la app: los datos de IndexedDB no se cifran. Probado con un autenticador virtual de Chrome; falta probar la huella real en el teléfono.
- [x] Presupuesto e inflación más visibles: Ajustes tiene la sección "Presupuesto mensual" (lista de categorías de gasto; tocar una fija su tope) y la tarjeta "Inflación mensual (IPC)" (los mismos campos que en Patrimonio). Inicio muestra "Fijar un presupuesto mensual" mientras no haya ninguno.
- [x] Ajustes con secciones plegables (`<details>`): solo "Cuentas" abierta por defecto; el estado abierto/cerrado se recuerda en localStorage (`finanzas.ajustes.abiertas`).
- [x] Cuentas ordenadas por uso: en los selectores (gasto/ingreso, transferir, cambio, recurrentes, tarjetas) y en el filtro de Movimientos, las cuentas (y tarjetas) se ordenan por cantidad de interacciones entre las últimas 50 (`usoReciente`/`ordenarPorUso` en modelo.js; desempate por más reciente y luego nombre). Cuentan movimientos y compras con tarjeta, incluidos los automáticos. La preselección sigue siendo la última usada. Inicio/Ahorro/Ajustes siguen en orden alfabético. Tests en `tests/uso.test.js`.
- [x] Arreglo: en "Ver detalle" de una tarjeta, "Cambiar fechas" y tocar una compra cerraban la hoja en vez de abrir el formulario (cerrar y reabrir la hoja en el mismo toque). Para pasar de una hoja a otra se llama directo a `abrirHoja`, sin `cerrarHoja` antes. Prueba: `tests/navegador/detalle-tarjeta.mjs`.
- [x] Corto y largo plazo en cuentas de ahorro (pedido del 2026-12-26): "Separar corto y largo plazo" (en Ahorro y al editar la cuenta) divide la cuenta en dos partes con saldo, movimientos y rendimiento propios. Cada parte es una cuenta completa vinculada por `grupoId`, `grupoNombre` y `plazo` (campos opcionales: no cambia el `schemaVersion`). La original queda como corto plazo con todo el historial, y lo de largo plazo pasa con una transferencia. Inicio y Ahorro las muestran juntas bajo el nombre y el total. Nombre, moneda, tipo, emoji, color, "Ahorro" y archivar se aplican a las dos; saldo inicial, tasa y dinero libre son de cada una. "Unir" devuelve todo a la original y archiva la otra; si se vuelve a separar, se reutiliza. Código en `js/ui/plazos.js`, tests en `tests/plazos.test.js`.
- [x] Dinero libre del mes (pedido del 2026-12-26): línea chica debajo del total de cada moneda en Inicio; al tocarla se ve el detalle y se tilda qué ahorro cuenta. Libre = cuentas comunes activas + ahorro con `contarComoLibre` − compromisos sin pagar del mes. Compromisos: gastos recurrentes con día del mes sin cargar ni omitir (aunque no haya llegado el día) y resúmenes de tarjeta impagos que vencen este mes o están vencidos (decisión del usuario: no se resta lo que vence después). Lo ya pagado no se resta porque ya salió del saldo. Pesos y dólares van por separado; los ingresos recurrentes esperados no suman; puede dar negativo. Lógica: `compromisosDelMes` y `dineroLibre` en modelo.js, tests en `tests/dineroLibre.test.js`. Prueba en navegador de los dos cambios: `tests/navegador/plazos-y-libre.mjs`.
- **A futuro (pedido del usuario):** si se agregan créditos (deudas en cuotas), los pagos mensuales también tienen que restar del dinero libre: sumar la cuota impaga del mes en `compromisosDelMes`.
- [x] Gráfico de ahorro por plazo (pedido del 2026-12-26): si hay alguna cuenta separada, "Evolución" muestra áreas apiladas: largo plazo de base, corto plazo encima y, arriba, las cuentas de ahorro sin separar (si hay). El borde superior es el total y el eje arranca en cero. Antes de la separación todo figura como corto plazo, porque la cuenta original conserva el historial. Sin cuentas separadas, o si alguna capa fue negativa, se usa la línea de siempre. `serieAhorroPorPlazo` en modelo.js y `graficoApilado` en `js/ui/grafico.js`.
