# Spec PFM — Planificador consciente de Familias, Peldaños y Metodología

## Problema

El planificador actual tiene tres déficits estructurales detectados en auditoría (junio 2026):

### B — Planificador ciego a familias/peldaños [CRÍTICO]

`generate-week-v2/route.ts` y `propose_microcycle_plan` (tools.ts) seleccionan workouts del catálogo ignorando completamente `family_id` y el nivel del atleta dentro de una familia. La query del catálogo (`route.ts:293-307`) no selecciona `family_id` ni `variation_index`. La interfaz `CatalogWorkout` (workout-matcher.ts:13-20) no incluye estos campos. El resultado: un atleta puede recibir P1 y P8 de la misma familia en la misma semana, y nunca avanza de peldaño de forma controlada, aunque el sistema de familias/escaleras (migración `20260621120000_familia_propagacion_niveles_f1.sql`) ya está materializado en DB.

Adicionalmente, no existe ninguna tabla de estado de progresión por atleta/familia: no hay `athlete_family_progress`, ni `athlete_level_history`, ni equivalente. El peldaño actual del atleta en cada familia no está persistido. Hay que diseñar el mínimo modelo de datos que lo soporte.

### C — ZONE_FALLBACK ignora metodología [MEDIO]

En `lib/ai/workout-matcher.ts:40-51` hay un `TODO(Bug 4)` documentado: el fallback de zona elige dentro del grupo fisiológico correcto (Z1↔Z2, Z3↔Z4) pero NO comprueba si la zona de fallback está permitida por la metodología activa. `polarized_80_20` prohíbe Z3 y Z5, pero el fallback puede asignarlas si no hay workouts en la zona exacta. La causa: `findCatalogMatches()` no recibe el set de zonas permitidas, aunque esa información ya existe en `fetchMicrocycleZoneTargets` (disponible en `route.ts:228-229`).

### D/E — Dos caminos divergentes [MEDIO]

Existen dos pipelines de planificación independientes que producen resultados distintos para el mismo microciclo:

1. `app/api/ai/generate-week-v2/route.ts` — flujo UI/determinista. Usa `zone_targets` reales de DB (`fetchMicrocycleZoneTargets`), `findCatalogMatches()` con scoring por nivel/zona/duración, genera workouts nuevos con `generateObject` si no hay match en catálogo.

2. `lib/ai/tools.ts::propose_microcycle_plan` — flujo chat/copiloto. También conectado a `fetchMicrocycleZoneTargets` (tras fix reciente, línea 1244), pero con fallback heurístico a `intensityDistributionForPhase` (3 buckets Z1-3/Z4-5/Z6+) si no hay targets en DB. Usa RPC `filter_workouts` en lugar de query directa. Su contrato de salida es distinto (`microPlanSchema` vs `NewWorkoutSchema`). No usa `findCatalogMatches()`.

El coach puede obtener planes distintos según entre por el botón "Generar semana" o por el chat, lo cual rompe la confianza en el sistema.

## Solución propuesta

Extraer un **motor de selección compartido** (`lib/planning/workout-selector.ts`) que resuelva los tres problemas:

1. **Conciencia de familias/peldaños**: dado un atleta, consulta su peldaño actual por familia/zona (nueva tabla `athlete_family_progress`), y filtra el catálogo para proponer el peldaño correcto (mismo o siguiente escalón).

2. **Filtrado de zonas por metodología**: `findCatalogMatches()` recibe el set de zonas permitidas por la metodología activa. El fallback de zona solo navega a zonas dentro del set permitido.

3. **Motor único**: tanto `generate-week-v2` como `propose_microcycle_plan` delegan la selección de workouts a este motor compartido. Los dos caminos divergentes se unifican en la capa de selección; solo difieren en la presentación del resultado (UI vs chat).

## Alternativas consideradas

### No unificar los dos caminos, solo arreglar el fallback de zona

Descartada. El problema D/E es estructural: mientras existan dos lógicas paralelas, cualquier mejora aplicada en un camino no se propaga al otro. El coste de refactor es menor que el coste de mantener dos motores en divergencia permanente.

### Usar `variation_index` como proxy del peldaño actual

Descartada. `variation_index` es un campo del bloque que indica su posición dentro de la familia, pero no registra dónde está el atleta en la escalera. Se necesita estado externo por atleta.

### Inferir el peldaño actual del atleta a partir de asignaciones recientes

Considerada como fallback válido (sin estado explícito). Se propone como segunda opción: si `athlete_family_progress` no tiene registro para una familia, inferir el último peldaño asignado de esa familia en `workout_assignments` (buscando `workout_blocks.family_id` en asignaciones de los últimos 30 días). Documentado en el design como `resolveCurrentPeldano()`.

### Migrar el chat a usar directamente el endpoint generate-week-v2

Descartada. Los contratos de salida son distintos por diseño: el chat devuelve propuestas narrativas con rationale; el UI devuelve assignments persistibles. El motor compartido es la capa correcta de unificación; los handlers de presentación permanecen separados.

## Decisión

Motor compartido `lib/planning/workout-selector.ts` con contrato documentado en `02-spec.md`. La nueva tabla `athlete_family_progress` persiste el estado de progresión. Ambos pipelines consumen el motor. El Bug 4 del fallback de zona se cierra pasando `allowedZones: Set<string>` a `findCatalogMatches()`.

## Out of scope — qué NO entra en PFM

| Feature | Track |
|---|---|
| UI para que el coach vea/edite el peldaño actual del atleta por familia | PFM-UI |
| Avance automático de peldaño cuando el atleta completa N sesiones exitosas | PFM-auto-advance |
| Lógica de detraining (retroceso de peldaño por inactividad) | PFM-detraining |
| Quality gate sobre la distribución de familias en el plan | D4.6 |
| Generación de nuevos workouts cuando no hay candidatos en catálogo | D4.3 ya lo cubre |
| Multi-disciplina en el mismo slot de día | indefinido |
| Soporte para metodologías sin `methodology_zone_templates` configurados | PFM-v2 |
