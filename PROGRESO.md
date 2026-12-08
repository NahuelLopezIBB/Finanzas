# PROGRESO

Seguimiento del proyecto. Especificación completa en [CLAUDE.md](CLAUDE.md).

## Cómo probar

- Servir la carpeta: `python -m http.server 8000` y abrir http://localhost:8000
- Tests: `node --test` (en esta máquina Node está en `C:\Program Files\nodejs`, fuera del PATH).

## Etapas de la Fase 1

- [x] **0. Base**: git, esqueleto HTML/CSS, navegación por pestañas.
- [ ] 1. Lógica pura con tests (`formato.js`, `modelo.js`).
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
