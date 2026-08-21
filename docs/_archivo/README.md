# Archivo

Documentos RETIRADOS de la documentación viva. **No los uses como referencia.**
Se conservan porque cuentan de dónde viene el sistema, no cómo funciona hoy.

La referencia viva del núcleo de periodización es
[`../NUCLEO-PERIODIZACION.md`](../NUCLEO-PERIODIZACION.md): el vocabulario, los
32 invariantes y la cascada de decisiones.

## Archivados el 2026-08-21 — auditoría del núcleo de periodización

Los cinco tienen **un único commit en toda su vida**, el del alta el 21 de junio
de 2026. No son documentación que envejeció: son el volcado de una investigación
de un día que nunca se mantuvo, mientras el motor se reescribía entero.

| Documento | Se sostenía |
|---|---|
| `MINIMAL_PERIODIZATION_SCHEMA.md` | ~20 % |
| `README-coaching-engine-schema.md` | ~10 % |
| `coaching-engine-parameter-schema.yaml` | ~10 % |
| `periodization-codification-guide.md` | ~5 % |
| `periodization-comparison-table.md` | ~15 % (la bibliografía sí vale) |

### Las cinco contradicciones que los inutilizan

1. **Zonas Z1–Z5 contra Z1–Z8.** Razonan en cinco zonas; el sistema tiene ocho
   desde el 2026-05-28 (`20260528000000_athlete_thresholds_and_zones.sql`).
2. **`loading_pattern` con dos semánticas incompatibles.** Lo declaran como
   `enum(polarized|threshold|pyramidal|block|linear)` en `training_methodologies`.
   Esa columna NO existe ahí: `loading_pattern` vive en `mesocycles` /
   `template_blocks` y vale `4+1|3+1|2+1|1+1|custom`. Un agente que lea el
   documento recibe `"3+1"` y lo interpreta como «piramidal».
3. **Friel con tres cifras incompatibles entre ellos.** El motor usa
   `{base .60, build .25, peak .08, race .07}` (`propose-structure.ts`).
4. **Cinco vocabularios de fase.** Las 4 legacy y las 6 canónicas conviven hoy en
   la misma columna con `fromMetaPhase()` de traductor, cosa que ninguno menciona.
5. **Matveyev: mandan rechazarlo** y ofrecer Pyramidal. `linear_matveyev` está
   activo con ratios y directivas de fase completos.

`PLANIFICACION-referencia-entrenador.md` se archiva aparte por un motivo peor: se
ingestaba en el RAG como doctrina y el copiloto citaba sus cifras falsas. Sus 24
fragmentos se borraron de la base de conocimiento el 2026-08-20.

## Specs archivadas el 2026-08-21

### `specs/D4.3/` — el orquestador macro/meso/micro

La primera generación del motor de planificación (10-jun-2026). **No se archivó
antes a propósito**: durante la auditoría se descubrió que su `AiPhaseWizard`
seguía montado y vivo en la pantalla del plan, así que esta carpeta era la única
documentación de código que se ejecutaba. Archivar por fecha, sin comprobar
alcanzabilidad, habría dejado ciego un motor en producción.

El wizard se retiró en `ce08a82` (UI, endpoint y action) y sus RPC perdieron el
permiso de ejecución en `20260820203000`. Verificado el 2026-08-21: de
`AiPhaseWizard`, `ai-proposal-actions` y `/api/ai/orchestrate` no queda ni una
referencia viva en código — solo comentarios que cuentan la historia.

Por qué se retiró: aceptar un macro **borraba todos los mesociclos** y arrastraba
por CASCADE la Foto, los objetivos de bloque y la intención por disciplina. Y
resembraba los %zona sin filtrar por `distance_band`, así que un Ironman recibía
Z5=3 % y Z6=2 % cuando la doctrina dice cero en ambas.

Lo que lo sustituye: `nueva/page.tsx` → `createPeriodization` → `/objetivos` →
`fillFotoGridCore` → `assignCatalogWorkouts`. Sin LLM salvo el refinado opcional.

### `specs/cierre-evals-seed/`

Cerrada y sin referencias. Lo que pedía (deprecar `lib/ai/system-prompt.ts`) ya
ocurrió: ese fichero ya no existe.
