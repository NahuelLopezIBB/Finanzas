# PROGRESO

Seguimiento del proyecto. Especificación completa en [CLAUDE.md](CLAUDE.md).

## Cómo probar

- Servir la carpeta: `python -m http.server 8000` y abrir http://localhost:8000
- Tests: `node --test` (en esta máquina Node está en `C:\Program Files\nodejs`, fuera del PATH).

## Etapas de la Fase 1

- [x] **0. Base**: git, esqueleto HTML/CSS, navegación por pestañas.
- [x] **1. Lógica pura con tests** (`formato.js`, `modelo.js`): 38 tests pasando.
- [ ] 2. Datos (`db.js`, migraciones, categorías por defecto).
- [ ] 3. Ajustes: cuentas y categorías.
- [ ] 4. Inicio y carga rápida (gasto / ingreso, deshacer).
- [ ] 5. Transferencias y cambio US$/$.
- [ ] 6. Intereses y "Actualizar saldo".
- [ ] 7. Movimientos (lista, filtros, editar, borrar).
- [ ] 8. Ahorro (gráfico SVG, tipo de cambio de referencia).
- [ ] 9. Respaldo (exportar / importar, recordatorio).
- [ ] 10. PWA (manifest, íconos, service worker, atajos).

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
