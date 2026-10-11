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

## `investigacion-junio-2026/` — archivado el 2026-08-21

Los ocho informes que vivían SUELTOS EN LA RAÍZ del repo, más cuatro de
`reports/`. Unas 4.700 líneas de investigación bibliográfica de junio de 2026.

Comparten las tres señales de los otros archivados:

- **Un único commit** cada uno, casi todos del 21 de junio — la misma tanda que
  los cinco documentos de `docs/`.
- **Cero referencias** desde el código, la documentación o el README.
- **El mismo error de fondo**: `grep -c Z8` devuelve **0** en los tres
  principales, mientras `Z5` aparece 9, 11 y 26 veces. Razonan en un sistema de
  cinco zonas; el real tiene ocho desde el 2026-05-28.

Lo que los sustituye: [`../NUCLEO-PERIODIZACION.md`](../NUCLEO-PERIODIZACION.md)
para el modelo, y `docs/metodologias/` para la doctrina por escuela — que sí se
mantiene y sí se siembra en el RAG.

Se conservan porque la investigación bibliográfica de detrás puede valer; lo que
no vale son sus conclusiones sobre cómo funciona el sistema.

## `reports/` — sacado del control de versiones

Contenía 16 informes `eval-d4.3-*`: la salida de las ejecuciones de la batería del
wizard D4.3, el motor retirado en `ce08a82`. Son ARTEFACTOS de ejecución, no
documentación: se regeneran corriendo la batería. Ahora está en `.gitignore`.

## Archivados el 2026-08-21 — auditoría del dominio de biblioteca

Dos documentos cuyo **hecho fundacional** ya no es cierto. No es que envejecieran
en los bordes: lo que sostiene el resto del texto es falso, así que leerlos por
encima desinforma más de lo que informa.

| Documento | Por qué se retira |
|---|---|
| `biblioteca-bloques-no-excel-revision.md` | Es un formulario de decisión ya consumido, y la decisión se tomó **al revés** de lo que recomienda: `20260620140000_delete_non_excel_blocks.sql` borró los bloques 307-358 en vez de conservarlos. Su tabla de 58 filas describe filas de la base que ya no existen |
| `convencion-nomenclatura-entrenos.md` | Su §1 afirma que el bloque no tiene columna de nombre. La tiene (`workout_blocks.name`), y `lib/library/display-name.ts` la prefiere. Además inventaría bloques borrados y su plan del §7 nunca se ejecutó |

El censo vivo del dominio, generado desde el código y re-ejecutable, está en
[`../biblioteca/INVENTARIO.md`](../biblioteca/INVENTARIO.md). El porqué de las
decisiones, en [`../biblioteca/README.md`](../biblioteca/README.md).

## `CHANGELOG.md` — archivado el 2026-08-21

Un único commit en toda su vida (`e714965`) y congelado en el 2026-05-27: nunca
registró nada de lo que vino después. El historial real está en `git log`, donde
los mensajes de commit explican el porqué de cada cambio.

## Archivados el 2026-10-11 — limpieza de la documentación (lote 4a)

Un censo de los 283 `.md` versionados contrastó cada referencia de cada documento
con el árbol real (`git ls-files` y un índice de los símbolos del código). Lo que
aquí entra es **informe o spec de un trabajo ya hecho o ya superado**: auditorías
fechadas, veredictos de baterías, A/B de modelos, specs SDD implementadas.
Conservan su subruta de `docs/` (p. ej. `docs/specs/x/y.md` →
`docs/_archivo/specs/x/y.md`), así que una ruta vieja se encuentra con solo
anteponer `_archivo/`.

**No se archivó nada que cite por ruta el código vivo** (`app/`, `lib/`,
`components/`): esos comentarios dicen «el porqué de esto está en tal doc», y
mover el doc los dejaría apuntando al vacío. Siguen en su sitio —aunque el censo
los diera por históricos— hasta que alguien actualice esos comentarios en el
mismo paso. Tampoco se movieron los tres mapas de `docs/ui-review/` (06-08), que
regeneran en esa carpeta `scripts/mapa-parser-catalogo.ts`,
`scripts/mapa-prosa-esqueleto.ts` y `scripts/detector-drift-semantica.ts`.

| Documento | Último commit | Qué decidía o medía |
|---|---|---|
| [`SESSIONS_KPIS.md`](SESSIONS_KPIS.md) | 2026-05-27 | Cómo medir los KPIs de las sesiones compuestas (G1–G6): tiempo hasta guardar, reutilización… Nunca se instrumentó. |
| [`biblioteca-entrenamientos-propuesta.md`](biblioteca-entrenamientos-propuesta.md) | 2026-08-21 | Visión de producto de junio para rediseñar la biblioteca. Se construyó (mapa y hoja); su diagnóstico describe la app de junio. |
| [`biblioteca-ux-rediseno.md`](biblioteca-ux-rediseno.md) | 2026-08-21 | Modelo de 3 ejes de la UX de la biblioteca (matriz de cobertura, pantalla de familia con escalera). Construido; el «qué se elimina» no ocurrió. |
| [`simplificacion-builder-propuesta.md`](simplificacion-builder-propuesta.md) | 2026-08-29 | Propuesta de junio para simplificar el constructor de sesiones. Su §9 «convenciones verificadas» tiene tres hechos ya falsos. |
| [`specs/auditoria-interfaz-entrenador.md`](specs/auditoria-interfaz-entrenador.md) | 2026-07-13 | Auditoría de bugs P0–P2 de la interfaz del coach (13-jul) por lectura de código; superada por las revisiones de agosto. |
| [`specs/autoria-directa-entrenador/arreglo-descansos-sin-zona.md`](specs/autoria-directa-entrenador/arreglo-descansos-sin-zona.md) | 2026-08-05 | Cierre del P0-1 de la revisión del catálogo: el descanso sin zona soldaba las repeticiones en una pieza. 88 de 101 peldaños curados. |
| [`specs/autoria-directa-entrenador/auditoria-ui-copiloto-progresiones.md`](specs/autoria-directa-entrenador/auditoria-ui-copiloto-progresiones.md) | 2026-08-04 | Diagnóstico en vivo (4-ago) de la UI del copiloto de biblioteca y de las progresiones; el copiloto flotante que audita ya no existe. |
| [`specs/autoria-directa-entrenador/cierre-columna-z3-activar.md`](specs/autoria-directa-entrenador/cierre-columna-z3-activar.md) | 2026-08-04 | Cierre de la columna carrera Z3 · activar y recuperar (bloques 1–9) usando la foto del coach como molde. Lo sembró `scripts/seed-columna-z3-activar.ts`. |
| [`specs/autoria-directa-entrenador/cierre-columna-z3-mantenimiento.md`](specs/autoria-directa-entrenador/cierre-columna-z3-mantenimiento.md) | 2026-08-04 | La misma receta para carrera Z3 · mantenimiento (bloques 11–17 y 19). Lo sembró `scripts/seed-columna-z3-mantenimiento.ts`. |
| [`specs/autoria-directa-entrenador/informe-peldanos-unicos.md`](specs/autoria-directa-entrenador/informe-peldanos-unicos.md) | 2026-08-24 | Foto del 1-ago de los peldaños únicos y parciales del catálogo (411 bloques en 45 columnas). Cifras superadas por los cierres posteriores. |
| [`specs/autoria-directa-entrenador/lote-piloto-carrera-z3.md`](specs/autoria-directa-entrenador/lote-piloto-carrera-z3.md) | 2026-08-01 | Lote piloto del agente peldañista para carrera Z3, para revisión del coach; cero escrituras. |
| [`specs/autoria-directa-entrenador/lote-tanda2-carrera-z8.md`](specs/autoria-directa-entrenador/lote-tanda2-carrera-z8.md) | 2026-08-01 | Tanda 2 del peldañista (carrera Z8 · mantenimiento); la v1 se descartó por escalera invertida. |
| [`specs/autoria-directa-entrenador/mapa-procesos-entrenador.md`](specs/autoria-directa-entrenador/mapa-procesos-entrenador.md) | 2026-08-24 | Guion de la Review 2.0: el mapa de cómo trabaja el entrenador real. La sesión ya se celebró. |
| [`specs/autoria-directa-entrenador/reimportacion-carrera.md`](specs/autoria-directa-entrenador/reimportacion-carrera.md) | 2026-08-03 | Ejecución en BD (3-ago) de las tres decisiones del coach para reimportar carrera desde su Excel. |
| [`specs/autoria-directa-entrenador/semantica-catalogo-completo.md`](specs/autoria-directa-entrenador/semantica-catalogo-completo.md) | 2026-08-06 | Siembra de la semántica de progresiones en las 322 celdas del catálogo (5-ago, `origen='agente'`). |
| [`specs/calentamientos-coach/rodaje-z1-progresivos.md`](specs/calentamientos-coach/rodaje-z1-progresivos.md) | 2026-08-24 | La forma de sesión «rodaje Z1 con progresivos», confirmada por el coach y sembrada como familia nueva. |
| [`specs/copiloto-foto/spec.md`](specs/copiloto-foto/spec.md) | 2026-06-30 | Propuesta de junio del copiloto que da forma a la foto (macro + meso) por voz o chat. Implementado. |
| [`specs/copiloto-individualizacion/foundation.md`](specs/copiloto-individualizacion/foundation.md) | 2026-06-30 | Brief fundacional (evidencia, benchmarking y auditoría) del copiloto de individualización, 30-jun. |
| [`specs/copiloto-individualizacion/objetivos-v2-freetext.md`](specs/copiloto-individualizacion/objetivos-v2-freetext.md) | 2026-07-01 | Rediseño de los objetivos por periodo a texto libre por disciplina, en lugar del catálogo cerrado de 7. |
| [`specs/copiloto-individualizacion/revision-mockup.md`](specs/copiloto-individualizacion/revision-mockup.md) | 2026-06-30 | Revisión experta (UX, entrenador, producto) del mockup del copiloto de individualización. |
| [`specs/copiloto-individualizacion/v2-fields.md`](specs/copiloto-individualizacion/v2-fields.md) | 2026-07-02 | Campos reservados para una V2 del copiloto de individualización; nunca se crearon. |
| [`specs/copiloto-individualizacion/veracidad-datos.md`](specs/copiloto-individualizacion/veracidad-datos.md) | 2026-07-01 | Auditoría pre-implementación de cada número del motor de individualización contra su fuente (verificado · heurística · inventado). |
| [`specs/copiloto-planificacion/01-proposal.md`](specs/copiloto-planificacion/01-proposal.md) | 2026-06-24 | Spec SDD del panel de chat del copiloto en `/periodization/[id]` — propuesta. Implementado (`lib/ai/planning-conversation.ts`). |
| [`specs/copiloto-planificacion/02-spec.md`](specs/copiloto-planificacion/02-spec.md) | 2026-06-24 | La misma spec — contratos y esquemas. |
| [`specs/copiloto-planificacion/03-design.md`](specs/copiloto-planificacion/03-design.md) | 2026-06-24 | La misma spec — diseño técnico. |
| [`specs/copiloto-planificacion/04-tasks.md`](specs/copiloto-planificacion/04-tasks.md) | 2026-06-24 | La misma spec — desglose de tareas. |
| [`specs/deporte-multideporte/research/current-model.md`](specs/deporte-multideporte/research/current-model.md) | 2026-06-24 | Foto de junio del modelo de deporte y disciplina en el código; base de la spec multideporte. |
| [`specs/eje2-contenido/ab-mini-vs-gpt5.md`](specs/eje2-contenido/ab-mini-vs-gpt5.md) | 2026-07-31 | A/B gpt-5-mini contra gpt-5.6-sol en los generadores de catálogo (columna + escalera). |
| [`specs/eje2-contenido/ab-modelos-5.6.md`](specs/eje2-contenido/ab-modelos-5.6.md) | 2026-07-31 | A/B gpt-5 contra GPT-5.6 en el generador de natación Z4. Lo vuelca `scripts/eval/swim-model-ab.ts`. |
| [`specs/eje2-contenido/ab-swim-effort.md`](specs/eje2-contenido/ab-swim-effort.md) | 2026-08-09 | A/B del esfuerzo de razonamiento (low contra medium) del generador de natación. Lo vuelca `scripts/eval/swim-effort-ab.ts`. |
| [`specs/eje2-contenido/ab-variation-mini-vs-nano.md`](specs/eje2-contenido/ab-variation-mini-vs-nano.md) | 2026-08-10 | A/B gpt-5-mini contra gpt-5-nano para `workout_variation`. Lo vuelca `scripts/eval/dump-generations.ts`. |
| [`specs/eje2-contenido/lote-z4-natacion.md`](specs/eje2-contenido/lote-z4-natacion.md) | 2026-07-15 | Lote de 8 sesiones de umbral Z4 de natación para revisión del coach. Sus datos siguen en `docs/specs/eje2-contenido/lote-z4-natacion.json`. |
| [`specs/eje2-contenido/veredicto-lote-z4.md`](specs/eje2-contenido/veredicto-lote-z4.md) | 2026-07-14 | Veredicto del juez sobre ese lote: no usable tal cual (1 P0 + 2 P1), pero el diseño era separable. |
| [`specs/importacion-historico-coach/analisis-y-adaptacion.md`](specs/importacion-historico-coach/analisis-y-adaptacion.md) | 2026-07-22 | Mapeo campo a campo del histórico TrainingPeaks/FIT del coach a nuestro modelo, y plan de importación por fases. |
| [`specs/importacion-historico-coach/etiquetado-40-objetivos.md`](specs/importacion-historico-coach/etiquetado-40-objetivos.md) | 2026-08-14 | Criterio y lista reconstruible de los 40 entrenos del histórico que había que etiquetar con objetivo. |
| [`specs/importacion-historico-coach/mapa-sistema-vs-doctrina.md`](specs/importacion-historico-coach/mapa-sistema-vs-doctrina.md) | 2026-07-22 | Diagnóstico del sistema entero contra los 14 principios de la metodología destilada del coach. |
| [`specs/library-ui-redesign/archive-report.md`](specs/library-ui-redesign/archive-report.md) | 2026-08-18 | Informe de cierre del rediseño «two-pane» de la biblioteca; dos de sus «Completed» se revirtieron. |
| [`specs/library-ui-redesign/design.md`](specs/library-ui-redesign/design.md) | 2026-08-18 | Diseño de esa navegación con barra lateral, que ya no es la de la app. |
| [`specs/motor-distancia-ironman/backlog.md`](specs/motor-distancia-ironman/backlog.md) | 2026-08-29 | Backlog del baseline macro v1 del motor de distancia, medido con la batería `macro-quality` que cayó el 21-ago. |
| [`specs/motor-distancia-ironman/rubrica-macro.md`](specs/motor-distancia-ironman/rubrica-macro.md) | 2026-08-29 | Rúbrica de calidad MACRO (v1) con la que puntuaba esa batería. |
| [`specs/motor-mejora-continua/iteracion-01-veredicto.md`](specs/motor-mejora-continua/iteracion-01-veredicto.md) | 2026-07-13 | Bucle de mejora continua del motor macro/meso/micro (demolido el 20-21 ago): veredicto del juez, it01, rúbrica v1, 12 planes. |
| [`specs/motor-mejora-continua/iteracion-02-veredicto.md`](specs/motor-mejora-continua/iteracion-02-veredicto.md) | 2026-07-13 | Ídem, it02 (rúbrica v1). |
| [`specs/motor-mejora-continua/iteracion-03-veredicto.md`](specs/motor-mejora-continua/iteracion-03-veredicto.md) | 2026-07-13 | Ídem, it03 (rúbrica v1). |
| [`specs/motor-mejora-continua/iteracion-04-veredicto.md`](specs/motor-mejora-continua/iteracion-04-veredicto.md) | 2026-07-13 | Ídem, it04: fixes en `build-default-macro`, avisos del plan y `foto-fill-core`. |
| [`specs/motor-mejora-continua/iteracion-05-veredicto.md`](specs/motor-mejora-continua/iteracion-05-veredicto.md) | 2026-07-13 | Ídem, it05: fixes en `resolve-catalog-workout` y `createCatalogAssignments`. |
| [`specs/motor-mejora-continua/iteracion-06-veredicto.md`](specs/motor-mejora-continua/iteracion-06-veredicto.md) | 2026-07-13 | Ídem, it06: tres fixes, incluido `fetch-foto-core`. |
| [`specs/motor-mejora-continua/iteracion-07-veredicto.md`](specs/motor-mejora-continua/iteracion-07-veredicto.md) | 2026-07-13 | Ídem, it07: fix único en `createCatalogAssignments`. |
| [`specs/motor-mejora-continua/iteracion-11-veredicto.md`](specs/motor-mejora-continua/iteracion-11-veredicto.md) | 2026-07-13 | Ídem, it11: primera medición agregada por SQL sobre los 12 planes. |
| [`specs/motor-mejora-continua/iteracion-12-veredicto.md`](specs/motor-mejora-continua/iteracion-12-veredicto.md) | 2026-07-13 | Ídem, it12: corrige el P0 y el P1 de it11. |
| [`specs/motor-mejora-continua/iteracion-13-veredicto.md`](specs/motor-mejora-continua/iteracion-13-veredicto.md) | 2026-07-13 | Ídem, it13: revisión adversarial del refactor de `assignDays`. |
| [`specs/motor-mejora-continua/iteracion-14-veredicto.md`](specs/motor-mejora-continua/iteracion-14-veredicto.md) | 2026-07-13 | Ídem, it14: re-puntúa it13 con la rúbrica v2 de dos ejes (91,3/100). |
| [`specs/motor-mejora-continua/iteracion-15-veredicto.md`](specs/motor-mejora-continua/iteracion-15-veredicto.md) | 2026-07-14 | Ídem, it15: tras atacar el P1 de D3 y el realismo de la sesión larga. |
| [`specs/motor-mejora-continua/iteracion-16-veredicto.md`](specs/motor-mejora-continua/iteracion-16-veredicto.md) | 2026-07-14 | Ídem, it16: 94,4/100 y 0 P0/P1, la primera iteración limpia. |
| [`specs/motor-mejora-continua/iteracion-17-veredicto.md`](specs/motor-mejora-continua/iteracion-17-veredicto.md) | 2026-07-14 | Ídem, it17: añade el escenario `oly-modo-calidad` (modos de bloque). |
| [`specs/motor-mejora-continua/juez.md`](specs/motor-mejora-continua/juez.md) | 2026-07-13 | Briefing versionado (v2) del agente juez de ese bucle. |
| [`specs/motor-mejora-continua/rubrica.md`](specs/motor-mejora-continua/rubrica.md) | 2026-07-14 | Rúbrica v2 del bucle: la estructura de la periodización se puntúa separada del contenido de los entrenos. |
| [`specs/planificador-familias-metodologia/01-proposal.md`](specs/planificador-familias-metodologia/01-proposal.md) | 2026-06-24 | Spec SDD del planificador consciente de familias, peldaños y metodología — propuesta. Implementado en lo esencial (`lib/planning/workout-selector.ts`, `lib/orchestrator/peldano-selection.ts`). |
| [`specs/planificador-familias-metodologia/02-spec.md`](specs/planificador-familias-metodologia/02-spec.md) | 2026-06-24 | La misma spec — contratos y criterios de aceptación. |
| [`specs/planificador-familias-metodologia/03-design.md`](specs/planificador-familias-metodologia/03-design.md) | 2026-06-24 | La misma spec — diseño técnico. |
| [`specs/planificador-familias-metodologia/04-tasks.md`](specs/planificador-familias-metodologia/04-tasks.md) | 2026-06-24 | La misma spec — desglose de tareas. |
| [`specs/review-diseno-entrenador.md`](specs/review-diseno-entrenador.md) | 2026-07-18 | Revisión de calidad visual de la interfaz del coach (18-jul: ¿producto premium o dashboard genérico?). Solo proponía. |
| [`specs/trainingpeaks-export/verificacion-en-vivo.md`](specs/trainingpeaks-export/verificacion-en-vivo.md) | 2026-08-10 | Guion de 20 minutos para que el coach verificase en su cuenta de TrainingPeaks tres puntos del pegado; el checklist quedó sin marcar. |
| [`ui-review/01-dashboard-atletas.md`](ui-review/01-dashboard-atletas.md) | 2026-08-09 | Revisión de UI en vivo (9-ago): dashboard y atletas. Sus P0/P1 se cerraron (ver `docs/ui-review/README.md`). |
| [`ui-review/02-biblioteca.md`](ui-review/02-biblioteca.md) | 2026-08-21 | Ídem: biblioteca, catálogo y copiloto de biblioteca. |
| [`ui-review/03-periodizacion.md`](ui-review/03-periodizacion.md) | 2026-08-09 | Ídem: periodización (lista, nueva, calendario, foto, mesociclo). |
| [`ui-review/04-chat-agentes-metodologias.md`](ui-review/04-chat-agentes-metodologias.md) | 2026-08-09 | Ídem: chat, agentes, metodologías y base de conocimiento. |
| [`ui-review/05-transversal.md`](ui-review/05-transversal.md) | 2026-08-09 | Ídem: navegación, layout, `/usage`, `/settings` y estados globales. |

### Specs y planes que el censo daba por desfasados (misma tanda)

Para cada uno se comprobó qué se construyó. Los que siguen siendo útiles se
quedaron en su sitio con una línea `> Revisado 2026-10-11` bajo el título; estos
nueve no: su trabajo se hizo de otra forma o se abandonó.

| Documento | Último commit | Qué decidía · por qué se archiva |
|---|---|---|
| [`specs/deporte-multideporte/01-proposal.md`](specs/deporte-multideporte/01-proposal.md) | 2026-06-24 | Deporte como dimensión de primera clase (spec SDD, propuesta). **Abandonado**: `sport_disciplines`, `sport_distances`, `sport_phase_distributions`, `methodology_sport_variants` e `is_multisport` tienen 0 apariciones en migraciones y código; de todo ello solo se construyó el ámbito por deporte del RAG (`20260625100000_knowledge_sport_scope.sql`). El multideporte llegó por otra vía (`lib/ai/bike`, `lib/ai/run`) |
| [`specs/deporte-multideporte/02-spec.md`](specs/deporte-multideporte/02-spec.md) | 2026-06-24 | La misma spec — contratos. **Abandonado**, ídem |
| [`specs/deporte-multideporte/03-design.md`](specs/deporte-multideporte/03-design.md) | 2026-06-24 | La misma spec — diseño (sus migraciones `20260630100000_sports_multisport_model.sql` y siguientes nunca existieron). **Abandonado**, ídem |
| [`specs/deporte-multideporte/04-tasks.md`](specs/deporte-multideporte/04-tasks.md) | 2026-06-24 | La misma spec — tareas, 0/15 marcadas. **Abandonado**, ídem |
| [`specs/deporte-multideporte/research/multisport-modeling.md`](specs/deporte-multideporte/research/multisport-modeling.md) | 2026-06-24 | Cómo modelar el multideporte en tablas (la base de esa spec). **Abandonado** con ella. Su hermano `sport-methodologies.md` (literatura) sigue vivo en `docs/specs/deporte-multideporte/research/` |
| [`specs/copiloto-biblioteca/plan.md`](specs/copiloto-biblioteca/plan.md) | 2026-08-24 | Plan por fases del copiloto de biblioteca en vista dividida. **Implementado, y no como aquí se dibujó**: vive en `app/(app)/library/copilot-*-actions.ts`; `lib/ai/library-toolkit/` y las tools `create_block` / `set_scaling_rule` / `lock_level` nunca existieron. Ya llevaba aviso de histórico desde el 2026-08-24 |
| [`specs/unificacion-agentes/plan.md`](specs/unificacion-agentes/plan.md) | 2026-08-29 | Propuesta (13-jul) de unificar los agentes de chat y los wizards de un turno en un runtime único. **Abandonado: su premisa cayó** — el paradigma «wizard» era el asistente de fases y los pipelines `lib/orchestrator/{macro,meso,micro}-pipeline.ts`, retirados en `ce08a82` y `b4aa91a` (20-21 ago); 18 de sus referencias apuntan a ese código |
| [`specs/autoria-directa-entrenador/sembrar-columna-desde-n10.md`](specs/autoria-directa-entrenador/sembrar-columna-desde-n10.md) | 2026-08-24 | Sembrar una columna del catálogo desde la foto N10 (9 peldaños de IA, 81 de aritmética). **Abandonado su plan de obra**: la siembra de columna se resolvió por la rejilla (`65e35b1`, `4cd5bb9`, `4a953ef`); `plantPhoto`, `generateWitnessLadder`, `ladder-invariants.ts` y `find-sibling-mould.ts` nunca existieron. Él mismo lo declaraba superado en su §7. Sus invariantes de escalera siguen valiendo como doctrina |
| [`specs/calentamientos-coach/plan.md`](specs/calentamientos-coach/plan.md) | 2026-08-24 | Propuesta automática de calentamiento por tipo de sesión. **Fase 1 implementada; Fase 2 (`warmup_associations`) abandonada**: ganó la vía del motor (`warmup-ramp.ts`, `warmup-picker.ts`, `warmup-doctrine.ts`), como ya decía su aviso del 2026-08-24. Conserva los rituales de calentamiento medidos en el histórico del entrenador |

### Los que NO se archivaron aunque el censo los diera por históricos

Los cita por ruta un comentario de código vivo. Para archivarlos hay que
actualizar esos comentarios en el mismo paso. Entre paréntesis, quién los cita.

- `docs/IMPLEMENTATION_PLAN.md` (`app/(app)/dev/layout.tsx`)
- `docs/specs/alta-conversacional-periodizacion/spec.md` (`conversational-actions.ts`, `conversational-periodization.tsx`, `new-periodization-launcher.tsx`, `lib/periodization/conversational-draft.ts`)
- `docs/specs/app-atleta/mapa-y-divergencias.md` (`assignment-detail-sheet.tsx`, `lib/periodization/utils.test.ts`)
- `docs/specs/autoria-directa-entrenador/auditoria-plantillas-ui.md` (la familia `clone-periodization*`, 5 ficheros)
- `docs/specs/autoria-directa-entrenador/cierre-columna-nado-z6-mantenimiento.md` (`lib/library/columna-nado-z6-mantenimiento.ts`)
- `docs/specs/autoria-directa-entrenador/diagnostico.md` (20 ficheros de `app/`, `components/periodization/`, `lib/periodization/`, `lib/search/`)
- `docs/specs/autoria-directa-entrenador/diff-excel-vs-bd.md` (`lib/periodization/doctrina-z1.ts`)
- `docs/specs/autoria-directa-entrenador/review-2-backlog.md` (`components/periodization/mesocycle-bar.test.tsx`)
- `docs/specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md` (`edit-assignment-actions.ts`, `app/api/mcp/route.ts`, `lib/mcp/contract.ts`, `lib/periodization/mesocycle-structure.ts`)
- `docs/specs/autoria-directa-entrenador/revision-catalogo-2026-08-05.md` (`lib/workouts/hardness.test.ts`)
- `docs/specs/autoria-directa-entrenador/semantica-progresiones-piloto.md` (`lib/periodization/clone-level-adaptation.ts`, `progression-semantics.ts`)
- `docs/specs/autoria-directa-entrenador/zona-de-celda-en-la-medida.md` (`lib/workouts/hardness.ts` y su test)
- `docs/specs/copiloto-individualizacion/parametros-y-variables.md` (`lib/planning/ctl-objetivo.ts`)
- `docs/specs/copiloto-individualizacion/pre-implementacion-gate.md` (`lib/ai/swim/expert-review.ts`, `expert-review-rubric.ts`)
- `docs/specs/gaps-ui-objetivos.md` (8 ficheros, entre ellos `validation-queue.ts` y `periodization/[id]/page.tsx`)
- `docs/specs/gym-fuerza/spec.md` (`lib/periodization/strength-volume.ts`)
- `docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md` (8 ficheros, entre ellos `discipline-intent.ts` y `foto-fill-core.ts`)
- `docs/specs/intencion-mesociclo/fase2-materializar-compose.md` (`compose-mesocycle.ts`, `materialize-composed-mesocycle.ts`)
- `docs/specs/intencion-mesociclo/plan.md` (`objetivos/page.tsx`, `periodization/[id]/page.tsx`, `block-objective-editor.tsx`)
- `docs/specs/nucleo-rediseno/diff-baterias.md` (`foto-fill-idempotencia.test.ts`, `mesocycle-progression.test.ts`)
- `docs/specs/nucleo-rediseno/veredicto-juez.md` (`lib/periodization/doctrina-dia-de-carrera.ts`)
- `docs/specs/planificacion-3-capas/arquitectura.md` (6 ficheros de la cola de validación)
- `docs/specs/prueba-realismo-planificador.md` (`lib/periodization/discipline-volume.ts`)
- `docs/specs/review-interactiva-entrenador.md` (`periodization/[id]/page.tsx`, `test-athletes-toggle.tsx`, `planning-chat-empty-state.tsx`, `roster-queries.test.ts`)

Y `docs/ui-review/` conserva su `README.md` (los comentarios de
`components/library/block-ladder-view.tsx` y `copy-to-trainingpeaks.tsx` citan la
carpeta como criterio) y los mapas 06-08 que regeneran sus scripts.
