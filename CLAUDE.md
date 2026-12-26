# Finanzas personales — app web instalable (PWA)

Este archivo es la especificación del proyecto y las reglas de trabajo. Leelo completo al empezar cada sesión.

## 1. Objetivo

Una app web instalable en Android (PWA) para registrar mis movimientos de dinero **con el menor esfuerzo posible**. Todos los datos quedan guardados de forma local en el teléfono. Es de uso personal: un solo usuario y sin servidor.

**Principio rector:** registrar un gasto común tiene que llevar menos de 10 segundos y como mucho 3 o 4 toques (abrir → "Gasto" → monto → categoría → guardar). Ante cualquier duda de diseño, elegí la opción que requiera menos esfuerzo para cargar datos.

## 2. Stack y restricciones técnicas

- **HTML + CSS + JavaScript puro** con módulos ES (`<script type="module">`). **Sin frameworks y sin paso de build.**
- **Sin dependencias en tiempo de ejecución.** Si una librería es imprescindible, preguntame antes. Si la apruebo, va copiada (vendorizada) en `vendor/` y no se carga desde un CDN.
- **Almacenamiento: IndexedDB**, accedido solo a través de un módulo propio (`js/db.js`). Ningún otro archivo toca IndexedDB directamente. Así más adelante se puede agregar sincronización con la nube sin reescribir la app.
- **PWA:** `manifest.webmanifest` con íconos, `service-worker.js` con caché offline-first de los archivos de la app y llamada a `navigator.storage.persist()` para pedir almacenamiento persistente.
- **Tests:** la lógica pura (cálculo de saldos, cambios de moneda, intereses, formato de montos, validaciones, importar/exportar) va en módulos sin dependencias del DOM y se prueba con `node --test`. No se necesita ninguna dependencia de npm para esto.
- **Formato Argentina:** locale `es-AR`, coma decimal y punto de miles (por ejemplo `$ 12.345,67` y `US$ 1.234,00`). Los campos de monto usan `inputmode="decimal"` y aceptan tanto coma como punto.
- **Los montos se guardan como enteros en centavos.** Nunca como floats.
- **Mobile-first**, con modo oscuro según la preferencia del sistema y botones grandes para usar con el pulgar.

### Estructura sugerida

```
/
├── index.html
├── manifest.webmanifest
├── service-worker.js
├── icons/
├── css/styles.css
├── js/
│   ├── app.js          (arranque y navegación entre pestañas)
│   ├── db.js           (única capa de acceso a IndexedDB)
│   ├── modelo.js       (lógica pura: saldos, cambios, intereses; sin DOM)
│   ├── formato.js      (formateo y parseo de montos y fechas; sin DOM)
│   ├── respaldo.js     (exportar/importar JSON; sin DOM salvo la descarga)
│   └── ui/             (una vista por pantalla)
├── tests/              (node --test)
├── PROGRESO.md         (lo mantenés vos: qué está hecho, qué falta, decisiones)
└── CLAUDE.md
```

## 3. Modelo de datos

Todos los registros tienen: `id` (UUID con `crypto.randomUUID()`), `creadoEn` y `modificadoEn` (ISO 8601), y `borrado` (booleano, para hacer **borrado lógico**: nunca se elimina un registro físicamente). Además, la base guarda un `schemaVersion` y migraciones explícitas. Todo esto es para facilitar la sincronización futura (ver sección 8).

### Cuenta

- `nombre` (por ejemplo "Galicia pesos", "Mercado Pago", "Efectivo", "Balanz")
- `moneda`: `ARS` | `USD`
- `tipo`: `banco` | `billetera` | `efectivo` | `inversion`
- `esAhorro`: booleano. Indica si la cuenta se muestra en la pestaña Ahorro.
- `saldoInicial` (en centavos) y `fechaSaldoInicial`
- `emoji` y `color`
- `archivada`: booleano. Una cuenta archivada no aparece en los selectores pero conserva su historial.

### Categoría

- `nombre`, `emoji`, `color` y `tipo`: `gasto` | `ingreso`
- `orden`, para el orden en la grilla de selección
- `archivada`: booleano

### Movimiento

- `tipo`, que puede ser:
  - `gasto`: sale plata de una cuenta mía (pago, compra o transferencia a un tercero). Requiere categoría.
  - `ingreso`: entra plata a una cuenta mía. Requiere categoría de ingreso.
  - `transferencia`: entre dos cuentas mías **de la misma moneda**. No es gasto ni ingreso.
  - `cambio`: compra o venta de dólares entre una cuenta en ARS y una en USD (ver 4.4).
  - `interes`: rendimiento generado por una cuenta (ver 4.5).
  - `ajuste`: corrección de saldo que no es interés (por ejemplo un gasto que me olvidé de cargar).
- `fecha` (por defecto hoy, editable)
- `cuentaOrigenId` y/o `cuentaDestinoId`, según el tipo
- `monto` (centavos, en la moneda de la cuenta de origen o, si es un ingreso, de la cuenta de destino)
- `montoDestino` (centavos; solo para `cambio`)
- `categoriaId` (solo para gasto e ingreso)
- `nota` (texto libre, opcional): el "motivo" del gasto

**Los saldos nunca se guardan: siempre se calculan** a partir de `saldoInicial` más los movimientos. Esa función vive en `modelo.js` y tiene tests.

## 4. Funcionalidades — Fase 1 (MVP)

### 4.1 Pantalla Inicio

- Saldo de cada cuenta activa, agrupado por moneda, con el total en ARS y el total en USD por separado.
- Cuatro botones grandes: **Gasto**, **Ingreso**, **Transferir** y **Cambio US$/$**.
- Los últimos 5 movimientos.

### 4.2 Carga rápida

- El formulario de gasto abre con el teclado numérico ya enfocado en el monto.
- La cuenta preseleccionada es la última usada para ese tipo de movimiento.
- Las categorías se muestran como una grilla de emojis con color, ordenadas por uso reciente o frecuente.
- El motivo (nota) es opcional y puede quedar vacío.
- Se guarda con un solo botón. Después del guardado aparece un aviso breve con la opción "Deshacer".
- **Atajos del manifest** (`shortcuts`): al mantener apretado el ícono de la app aparecen "Nuevo gasto" e "Ingreso", que abren directamente el formulario correspondiente.

### 4.3 Transferencias entre mis cuentas

- Se eligen cuenta origen, cuenta destino y monto. Solo se permiten cuentas de la misma moneda; para monedas distintas se usa Cambio.

### 4.4 Cambio entre dólar y peso

- Se eligen la cuenta origen, el monto que sale, la cuenta destino y el monto que entra. Las dos cuentas tienen que ser de monedas distintas.
- El tipo de cambio implícito se muestra calculado (por ejemplo "1 US$ = $ 1.215,50").
- Alternativa: cargar el monto de un lado y el tipo de cambio, y que la app calcule el otro lado. Ambos montos siguen siendo editables, porque las comisiones hacen que no siempre coincidan exactamente.

### 4.5 Intereses y rendimientos

Hay dos mecanismos y los dos son necesarios:

1. **Registrar interés:** un movimiento de tipo `interes` con cuenta y monto. Sirve para el interés diario que informa el banco.
2. **Actualizar saldo (el mecanismo principal para cuentas tipo Balanz):** cargo el **saldo real** que veo en la app del banco o broker y la app calcula la diferencia con el saldo que tiene registrado.
   - Si la diferencia es positiva, propone registrarla como `interes` y deja la opción de cambiarla a `ajuste`.
   - Si es negativa, pregunta si fue una pérdida o rendimiento negativo (`interes` negativo) o un gasto que no cargué (`ajuste`, o bien crear el gasto en ese momento).
   - Esto resuelve el problema de las tasas variables: no hace falta conocer la tasa, porque el rendimiento surge de comparar saldos.
   - Para cada cuenta de inversión, la app muestra el **rendimiento implícito** entre dos actualizaciones como tasa anual aproximada (TNA equivalente), calculada a partir del rendimiento y de los días transcurridos. Este cálculo va en `modelo.js` y tiene tests.
   - El botón "Actualizar saldo" tiene que estar a un toque desde la tarjeta de cada cuenta.

### 4.6 Pestaña Ahorro

- Muestra solo las cuentas con `esAhorro = true`, con su saldo actual por moneda.
- **Tipo de cambio de referencia:** un valor manual que defino en Ajustes, con su fecha de actualización visible. Se usa para mostrar el total ahorrado expresado en USD y en ARS. Solo es informativo y no genera movimientos.
- Intereses y rendimientos ganados por mes y en total, por cuenta.
- Un gráfico simple (SVG hecho a mano, sin librerías) con la evolución del total ahorrado.

### 4.7 Movimientos

- Lista cronológica agrupada por día, con filtros por cuenta, categoría, tipo y mes, y una búsqueda por texto en la nota.
- Tocar un movimiento permite editarlo o borrarlo (con borrado lógico).

### 4.8 Ajustes

- **Cuentas:** crear, editar y archivar.
- **Categorías:** crear, editar (nombre, emoji y color) y borrar.
  - Si una categoría tiene movimientos, en lugar de borrarla se pregunta si se quiere reasignar esos movimientos a otra categoría o archivarla.
  - El selector de emoji puede ser un campo de texto donde pego un emoji, más una grilla con ~40 emojis útiles.
  - El color se elige de una paleta de unos 12 colores.
- **Categorías por defecto:** al iniciar la app por primera vez, creá un conjunto razonable para una persona en Argentina, de unas 15 categorías de gasto y 4 o 5 de ingreso, cada una con emoji y color. Elegilas vos y anotá cuáles elegiste en PROGRESO.md.
- Tipo de cambio de referencia.
- **Respaldo** (sección 5).
### 4.9 Otros
- Tarjetas de crédito: compras en cuotas, fecha de cierre y vencimiento, y pago del resumen desde una cuenta.
- Gastos recurrentes o plantillas (alquiler, suscripciones, expensas) con un recordatorio para cargarlos.
- Presupuesto mensual por categoría, con una barra de progreso.
- Reportes mensuales: gasto por categoría y comparación con meses anteriores.
- Patrimonio total y vista ajustada por inflación.
- Exportación a CSV.
- 
## 5. Respaldo (obligatorio en la Fase 1)

Los datos del navegador se pueden perder si se borran los datos del sitio, así que:

- **Exportar:** descarga un archivo `finanzas-AAAA-MM-DD.json` con todos los datos y el `schemaVersion`.
- **Importar:** carga un JSON exportado, con validación y una confirmación que avise que reemplaza los datos actuales.
- **Recordatorio:** si pasaron más de 7 días desde el último respaldo, se muestra un aviso discreto en Inicio.
- Los tests verifican que exportar y luego importar da exactamente los mismos datos (ida y vuelta).

## 6. Criterios de "terminado" para la Fase 1

- `node --test` pasa sin errores.
- La app funciona offline después de la primera carga.
- Es instalable en Chrome para Android: el manifest es válido, tiene íconos de 192 y 512 px y el service worker está registrado.
- Pude hacer este recorrido sin errores: crear cuentas en ARS y USD, cargar gastos e ingresos, transferir entre cuentas, cambiar dólares, registrar un interés, actualizar el saldo de una cuenta de inversión, ver la pestaña Ahorro, y exportar e importar.
- Todo el texto de la interfaz está en español rioplatense.
- PROGRESO.md está actualizado.

## 7. Reglas de trabajo para el agente

1. **Antes de escribir código**, proponé un plan por etapas para la Fase 1 y esperá mi OK.
2. Trabajá en **etapas chicas** que dejen la app funcionando. Hacé un commit de git al final de cada una, con un mensaje claro en español.
3. Escribí los tests de `modelo.js` y `formato.js` **junto con** el código, no al final.
4. No agregues dependencias, frameworks ni pasos de build sin preguntarme.
5. Si algo de esta especificación es ambiguo o contradictorio, preguntá en lugar de suponer. Si es un detalle menor, decidí vos y anotalo en PROGRESO.md.
6. No implementes nada de la Fase 2 sin que te lo pida, pero no tomes decisiones que la dificulten.
7. Para probar localmente, serví la carpeta con `python3 -m http.server 8000`. Los service workers funcionan en `localhost`.

## 8. Pensando en la nube (Fase 2; NO implementar todavía)

Más adelante quiero sincronizar o respaldar en Google Drive, con los datos **encriptados en el teléfono antes de subirlos**. Para que eso sea fácil, el diseño de la Fase 1 ya tiene que cumplir estas condiciones:

- Todos los datos son exportables como un solo JSON (sección 5).
- Los IDs son UUID, los registros tienen `modificadoEn` y el borrado es lógico. Con eso, fusionar datos de dos dispositivos se puede hacer comparando registro por registro.
- Todo el acceso a datos pasa por `db.js`.
- Plan previsto para el cifrado: Web Crypto API, con AES-GCM y una clave derivada de una contraseña mediante PBKDF2. La contraseña nunca se guarda ni se sube.

## 9. Ideas para fases futuras (NO implementar sin pedido)


- Bloqueo de la app con PIN.

- Créditos (deudas en cuotas). Si se implementan, sus pagos mensuales tienen que restarse del "dinero libre del mes", igual que los recurrentes y las tarjetas (`compromisosDelMes` en `modelo.js`).

- Respaldo cifrado y sincronización con Google Drive (sección 8).
