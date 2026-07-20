# G7 — Capa de intención por mesociclo

## Problema (dogfooding, 2026-07-20)
Al crear un plan (fases + fechas), el entrenador saltaba DIRECTO a la "Foto" (matriz
de reparto de volumen por zona/disciplina/semana), que salía desnuda y sin propósito.
Faltaba el puente: una capa donde el coach establezca los OBJETIVOS de cada
mesociclo, que ALIMENTE la Foto. Detectado por el propio usuario creando un plan real.

## Decisiones de producto (usuario)
- **Dónde vive**: un PASO al entrar al plan, ANTES de la Foto (no en el alta, no como
  panel dentro de la Foto).
- **Cómo se rellena**: el COPILOTO conduce, bloque por bloque (Fase 2). En Fase 1, a mano.
- **Riqueza del objetivo**: los 4 modos (base/calidad/descarga/afinamiento) + una frase
  libre. NO ampliar el motor con objetivos más ricos (sería cambio de motor).

## Arquitectura (la mitad ya existía)
El "objetivo estructurado" YA es `coach_block_mode` (`lib/periodization/block-modes.ts`):
el motor lo traduce a % de zona + multiplicador de horas, **sin acoplar volumen↔
intensidad**. Faltaba solo la CARA:
- Un **paso/ruta** donde fijarlo antes de la Foto.
- Guardar la **frase legible** del coach (hoy se perdía) → columna nueva
  `mesocycles.coach_block_objective`.
- El **cableado del copiloto** (Fase 2).

**Enganche a la Foto (NO se reescribe el reparto)**: persistir el modo →
`recomputeZoneTargetsForDials` recompone el % respetando manual/objetivos/inversa →
`fillFotoGridCore("overwrite")` re-reparte. `computeZoneDistribution` intacto.

## Fases

### Fase 1 — Paso de UI + persistir modo+objetivo por meso ✅ HECHO (verificado, sin desplegar)
- Migración `supabase/migrations/20260720130000_mesocycle_block_objective.sql`
  (`coach_block_objective text`, check len≤500) — **PENDIENTE DE APLICAR** (deploy-gated).
- Ruta `app/(app)/periodization/[id]/objetivos/page.tsx` (Server) — lista de bloques,
  guard sin-metodología (avisa, no bloquea), "Continuar a la Foto" / "Saltar".
- `components/periodization/block-objective-editor.tsx` — editor por bloque (reutiliza
  `MesocycleModeEditor` + Textarea de objetivo).
- `saveMesocycleBlockMode` extendida con `objectiveText?` (persiste 3 campos + recompute
  + fillFotoGridCore).
- Redirect al crear plan → `…/[id]/objetivos` (`new-periodization-dialog.tsx`,
  `conversational-periodization.tsx`) + entrada permanente desde `page.tsx`.
- Verificado: tsc + 2927 tests + eslint verdes.
- **Deuda menor**: falta un test colocado de la action extendida; falta validación
  visual (requiere migración aplicada + app corriendo).

### Fase 2 — Copiloto conductor (PENDIENTE)
`compose_mesocycle` gana `mesocycle_id` + `baseZoneTargets` reales; card
`ComposeMesocycleProposalCard` + `case "compose_mesocycle"` en `chat-message.tsx`;
`PlanningChatContext` expone la lista de bloques + bloque actual; el planning-agent
conduce bloque a bloque. Aceptar → `saveMesocycleBlockMode` extendida (de Fase 1).

### Fase 3 — Énfasis por disciplina (PENDIENTE)
Reutilizar `period_objectives` (rango = semanas del bloque) o el hook
`FotoFillOptions.disciplineZoneBias` (`foto-fill.ts:100`, hoy no threaded).

## Riesgos vigentes
- RSC boundary (helpers puros fuera de módulos `"use client"`).
- @base-ui Select no acepta `value=""` → sentinela `__none__`.
- "Sin método default": sin metodología el recompute falla honesto; el paso persiste
  la intención igual pero avisa.
- Coste O(N) recomputes al aceptar bloque a bloque (optimizable con "materializar todo"
  al Continuar).
