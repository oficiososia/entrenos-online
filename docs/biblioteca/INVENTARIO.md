<!-- GENERADO — NO EDITAR A MANO.
     Lo produce scripts/eval/inventario-biblioteca.ts.
     Para regenerarlo:  npm run inventario:biblioteca
     Cualquier edición manual se pierde en la siguiente pasada. -->

# Inventario del dominio de biblioteca

> **Documento generado.** Lo escribe `scripts/eval/inventario-biblioteca.ts` leyendo el código, no una persona recordando. Última pasada: **2026-10-16**.
>
> El «qué es» de cada export sale de **su propio docblock**. Si el export no tiene docblock, aquí pone *sin documentar* — no se inventa una descripción.
>
> El «por qué» —las decisiones de doctrina y su procedencia— vive en [`README.md`](./README.md), que sí está escrito a mano y es corto a propósito.

> [!IMPORTANT]
> **Un «sin llamante» CADUCA.** Todo lo que dice este documento es cierto **el 2026-10-16** y puede dejar de serlo mañana, porque basta con que alguien enchufe la pieza.
>
> No es hipotético: `lib/ai/cell-matrix-generator.ts` figuraba sin llamante y se enchufó el 2026-08-19 — hoy lo importa `app/(app)/library/cell-matrix-write-actions.ts`. Si hubiera pasado al revés (borrarlo por «no lo usa nadie»), habríamos tirado el generador de la rejilla.
>
> **Y este censo NO VE LOS IMPORTS DINÁMICOS.** Una pieza cargada con `await import(...)` sale aquí como «sin llamante» aunque sea código vivo. Pasó el 2026-08-24 con `requestAiProgressionProposal`: figuraba sin enchufar y lo llaman dos sitios de `new-piece-actions.ts`. **Un borrado guiado SOLO por esta tabla es peligroso** — comprueba cada pieza a mano, incluidos los `import()` diferidos.
>
> **Antes de actuar sobre cualquier fila de aquí, vuelve a correrlo:** `npm run inventario:biblioteca`. Tarda segundos y no toca nada. Si la fecha de arriba no es la de hoy, esta lista es una foto vieja, no un diagnóstico.

## Las cifras

| | |
|---|---:|
| Módulos (sin contar ficheros de test) | **228** |
| Exports públicos | **1549** |
| Con docblock propio | 925 (60 %) |
| Sin ningún llamante (bruto) | 480 |
| **· de esos, código que nadie ejecuta** (ni dentro de su fichero) | **14** |
| · de esos, solo exportados de más (se usan dentro) | 71 |
| · de esos, tipos e interfaces que nadie importa | 395 |
| **Solo los llaman tests o `scripts/`** | **187** |
| Módulos que no alcanza ninguna ruta de Next | 12 |

Por carpeta:

| Carpeta | Qué guarda | Módulos | Exports | Nadie lo ejecuta | Solo tests/scripts |
|---|---|---:|---:|---:|---:|
| `lib/library` | Catálogo y piezas | 73 | 700 | 6 | 98 |
| `lib/workouts` | Modelo de entreno compartido | 46 | 427 | 3 | 67 |
| `lib/strength` | Catálogo de gimnasio | 3 | 56 | 0 | 4 |
| `components/library` | Pantallas | 62 | 149 | 0 | 13 |
| `app/(app)/library` | Rutas y server actions | 44 | 217 | 5 | 5 |

> **El censo excluye `.claude/worktrees/`**, que guarda una copia completa del repo. Sin excluirla los llamantes se cuentan por duplicado y los huérfanos desaparecen.

---

## Cero llamantes

«Sin llamante» **no** quiere decir «basura». `tocaZonaDeActivacion` estuvo meses sin que ninguna pantalla la llamara, era doctrina correcta del entrenador, y hoy está en producción. Borrarla habría sido tirar su método.

Por eso van separados en clases. El censo lo cuenta la máquina; la clase la pone una persona en [`docs/biblioteca/veredictos.json`](./veredictos.json). **Lo que nadie ha clasificado sale como *sin clasificar*** — no se rellena con una suposición.

Esta sección solo trata los **14 exports que nadie ejecuta**: código de verdad (no tipos) que tampoco se usa dentro de su propio fichero. Los otros dos grupos de huérfanos —tipos sin importar y exports de más— están más abajo, aparte, porque son ruido conocido y taparían lo importante.

### 1. Sin llamante, y es doctrina del entrenador — trabajo pendiente, no basura (4)

| Export | Módulo | Qué es (su docblock) | Por qué está clasificado así |
|---|---|---|---|
| `ETIQUETA_HUECO` | `lib/library/hueco-sin-rellenar.ts`:59 | Lo que se le enseña al entrenador en lugar del falso entreno. | El texto que se le enseña al entrenador en lugar del falso entreno. Todo el módulo está sin enchufar: `esHuecoSinRellenar` detecta las 14 filas Z4 que la siembra dejó con pinta de entreno, y ninguna pantalla lo llama todavía — la celda sigue contando esos huecos como cobertura *(2026-08-21)* |
| `EXPLICACION_HUECO` | `lib/library/hueco-sin-rellenar.ts`:66 | La explicación. De dónde salió la cifra es cosa del sistema, no suya: lo único que cambia lo que él hace es que aquí falta un entreno y lo puede escribir. | La otra mitad del mismo aviso al entrenador. Mismo estado que ETIQUETA_HUECO *(2026-08-21)* |
| `ACTIVACION_REPS_POR_NIVEL` | `lib/library/warmup-doctrine.ts`:576 | Guía de series de ACTIVACIÓN por nivel — la parte del crecimiento que se concentra arriba. Consenso de expertos (mismo informe): para N1-N3, si hay activación, pocas repeticiones y pausas MÁS largas (los menos entrenados recuperan peor el… | Consenso de expertos sobre series de activación por nivel (N1-N3 pocas repeticiones y pausas más largas). Es la mitad por nivel de la misma regla que FRECUENCIA_ACTIVACION_POR_ZONA: las dos entran o no entran juntas *(2026-08-21)* |
| `FRECUENCIA_ACTIVACION_POR_ZONA` | `lib/library/warmup-doctrine.ts`:86 | Con qué frecuencia sus calentamientos llevan activación, según la zona del principal (medido sobre su histórico real, 2026-08-12). | Medido sobre su histórico real el 2026-08-12: con qué frecuencia sus calentamientos llevan activación según la zona del principal. Nadie lo lee todavía — el motor decide la activación por otro camino. Es doctrina medida esperando enchufe, no código sobrante *(2026-08-21)* |

### 2. Sin llamante y candidato a borrar (0)

*Ninguno.*

### 3. Sin llamante, sin clasificar todavía (8)

Nadie los ha mirado uno a uno. **No dan permiso para borrar**: hasta que alguien decida, son desconocidos, no basura.

| Export | Módulo | Qué es (su docblock) | ¿Tiene test? |
|---|---|---|---|
| `deshacerSemillaDelPlan` | `app/(app)/library/generar-diez-niveles-actions.ts`:86 | Deshace `guardarSemillaDelPlan`: el peldaño vuelve a como estaba (y lo sustituido, de su archivo). | no |
| `guardarSemillaDelPlan` | `app/(app)/library/generar-diez-niveles-actions.ts`:74 | Guarda el peldaño que él escribe en el plan, en su nivel (§6 (1)-(2)); en un nivel lleno sustituye a uno de máquina. | no |
| `deshacerRehacerMaquina` | `app/(app)/library/rehacer-maquina-actions.ts`:56 | Deshace `rehacerPeldanosDeMaquina`: cada peldaño vuelve a su texto y su copia sale del archivo. | no |
| `previsualizarRehacerMaquina` | `app/(app)/library/rehacer-maquina-actions.ts`:31 | Qué se rehace en esa celda, qué está en uso y qué espera. No escribe nada. | no |
| `rehacerPeldanosDeMaquina` | `app/(app)/library/rehacer-maquina-actions.ts`:45 | Rehace en su sitio los de máquina pedidos (o todos los que se pueden), archivando lo que había. | no |
| `suBajada` | `lib/library/derivar/oraculo.ts`:289 | Lo que él usó para bajar ESE peldaño de ese nivel al de abajo (criterio (1)). | no |
| `tramosDeCasilla` | `lib/workouts/cell-matrix.ts`:359 | Los trozos de una casilla, uno por repetición: `4x50 + 4x25` son [50,50,50,50,25,25,25,25]. Es lo que mide `shapeContinuity`, y expandirlo aquí —en vez de reimplementar la suma de cuadrados— es lo que mantiene UNA sola fórmula de continuid… | no |
| `SUFIJO_OBJETIVO_CONFIRMADO` | `lib/workouts/import-trainingpeaks.ts`:92 | *sin documentar* | no |

### 4. Sin llamante a propósito — puntos de entrada declarados (2)

| Export | Módulo | Qué es (su docblock) | Por qué está clasificado así |
|---|---|---|---|
| `quitarVeto` | `lib/library/vetos-de-forma.ts`:113 | Quita un veto. Para que rechazar se pueda deshacer. | Superficie declarada, no resto. Es la mitad de DESHACER del veto, y está documentada en los dos sitios que mandan: la cabecera del módulo («suyo, para que se pueda deshacer y auditar», sobre la columna created_by) y la propia migración 20260824145441_formas_vetadas.sql, que escribe el `delete ... where block_id = :bloque and shape_signature = :firma` como el camino previsto. Su hermana `vetarForma` SÍ está enchufada (rechazarForma, cell-matrix-write-actions.ts:962); lo que falta es el botón de deshacer en pantalla, no la función *(2026-08-24)* |
| `structureStatusSchema` | `lib/workouts/structure.ts`:42 | *sin documentar* | NO es sobra: es la mitad zod de un contrato de columna que la cabecera del módulo documenta a mano (`workouts.structure_status text 'parsed'\|'partial'\|'manual'\|'unparsed'`) y promete como parte de la superficie («helpers puros mínimos: validación, vacío, constantes de estado»). No se compone con los otros siete porque NO PUEDE: `workoutStructureSchema` es `.strict()` sobre {version, steps, pool_length_m} y `structure_status` es una columna HERMANA, no un campo del JSON. Sus dos gemelos están vivos: `STRUCTURE_STATUSES` tiene test (structure.test.ts:201) y el tipo `StructureStatus` lo importan 6+ ficheros de app. Y hay cuatro lectores en producción haciendo `as StructureStatus` sin validar (blocks/[blockId]/page.tsx:643 y :924, swim-tools.ts:544 y :550) — justo el hueco que este schema tapa *(2026-08-24)* |

### El ruido conocido (aquí abajo para que no tape lo de arriba)

**Exportados de más (71).** Nadie los importa, pero sí se usan dentro de su propio fichero: quitarles el `export` no cambia nada de lo que hace la app. Limpieza cosmética, no hallazgo.

`AVISO_SIN_DESCANSO_ENTERO` <sub>components/library/copiar-casilla.tsx</sub> · `BRICK_HARDNESS_BUMP` <sub>lib/workouts/brick-split.ts</sub> · `CAMBIO_DEL_2026_08_19` <sub>lib/library/warmup-variants.ts</sub> · `CAMBIO_MINIMO_RELATIVO` <sub>lib/workouts/escalado-nivel.ts</sub> · `COBERTURA_MINIMA_BAJAR_DOSIS` <sub>lib/workouts/escalado-nivel.ts</sub> · `COLUMNAS` <sub>lib/library/derivar-nivel.ts</sub> · `COPY_MARKER_PREFIX` <sub>lib/library/piece-provenance.ts</sub> · `ConfidenceMark` <sub>components/library/progression-semantics-view.tsx</sub> · `DEFAULT_DISC` <sub>lib/library/queries.ts</sub> · `DEFAULT_TIPO` <sub>lib/library/queries.ts</sub> · `DirectionIcon` <sub>components/library/progression-semantics-view.tsx</sub> · `ESQUEMA_CATALOGO` <sub>lib/library/bd-catalogo-pglite.ts</sub> · `ETIQUETA_DE_VARIANTE` <sub>lib/library/warmup-variants.ts</sub> · `FamilyScalingRuleSheet` <sub>components/library/family-scaling-rule-trigger.tsx</sub> · `GRID_DOCTRINE` <sub>lib/workouts/grid-autofill.ts</sub> · `GYM_FOTOS_POR_CONFIRMAR` <sub>lib/strength/gym-screen.ts</sub> · `GYM_QUIEN_ELIGE` <sub>lib/strength/gym-screen.ts</sub> · `GYM_SIN_FOTO_A_PROPOSITO` <sub>lib/strength/gym-screen.ts</sub> · `HORQUILLA_ENTRE_BLOQUES_S` <sub>lib/workouts/repertorio-de-descanso.ts</sub> · `LAST_LOW_RUNG` <sub>lib/library/nado-z6-ladder-law.ts</sub> · `MAX_REPS` <sub>lib/library/nado-z6-ladder-law.ts</sub> · `MIN_PELDANOS_PARA_FORMAS` <sub>lib/library/anclas-de-celda.ts</sub> · `MOTIVO_DESCARTE_LABEL` <sub>components/library/warmup-series-list.tsx</sub> · `NADO_Z6_MAX_BOUT_M` <sub>lib/library/nado-z6-ladder-law.ts</sub> · `NIVELES` <sub>lib/workouts/tp-import-plan.ts</sub> · `NO_SCALING_RULE_MESSAGE` <sub>lib/library/propagate-family.ts</sub> · `OBJECTIVE_CODES` <sub>lib/library/queries.ts</sub> · `OBJECTIVE_LABELS` <sub>lib/library/types.ts</sub> · `PAPELES_CALENTAMIENTO` <sub>lib/library/warmup-checks.ts</sub> · `PARA_QUE` <sub>lib/library/warmup-variants.ts</sub> · `PELDANOS` <sub>lib/workouts/tp-import-plan.ts</sub> · `SIBLING_VOLUME_TOLERANCE_RATIO` <sub>lib/library/hanging-alternatives.ts</sub> · `STRENGTH_EQUIPMENT` <sub>lib/strength/catalog.ts</sub> · `TABLA_VETOS` <sub>lib/library/vetos-de-forma.ts</sub> · `TOPE_PELDANOS_DE_ZONA` <sub>lib/library/peldanos-de-la-zona.ts</sub> · `VALID_ZONE_CODES` <sub>lib/library/queries.ts</sub> · `ZONA_AJENA_MINIMA_DE_TRABAJO` <sub>lib/workouts/hardness.ts</sub> · `ZONA_SALTO_FINO` <sub>lib/workouts/escalado-nivel.ts</sub> · `assignmentToZwoInput` <sub>lib/workouts/zwo-assignment.ts</sub> · `candidatosDeMinutos` <sub>lib/workouts/rescale-notation.ts</sub> · `cellHref` <sub>components/library/catalog-map.tsx</sub> · `dosis` <sub>components/library/cell-matrix-panel.tsx</sub> · `elegirDosis` <sub>lib/library/derivar-nivel.ts</sub> · `esPieza` <sub>lib/library/queries.ts</sub> · `escanearNumeros` <sub>lib/workouts/sesion-leida.ts</sub> · `escribirNumero` <sub>lib/workouts/sesion-leida.ts</sub> · `getTransitionSessionsRaw` <sub>lib/library/transitions-queries.ts</sub> · `getUserSessionsRaw` <sub>lib/library/queries.ts</sub> · `leerCoordenadaDelTitulo` <sub>lib/workouts/import-trainingpeaks.ts</sub> · `muestraDelNivel` <sub>lib/library/catalog-map.ts</sub> · `newSeriesKey` <sub>components/library/piece-series-editor.tsx</sub> · `nombrePapel` <sub>lib/library/warmup-checks.ts</sub> · `pasoEn` <sub>lib/workouts/sesion-leida.ts</sub> · `pesosDeNivel` <sub>lib/library/derivar/diez-niveles.ts</sub> · `progressionSchema` <sub>lib/workouts/structure.ts</sub> · `resumenDeLoConstante` <sub>components/library/block-ladder-view.tsx</sub> · `stepSchema` <sub>lib/workouts/structure.ts</sub> · `stepTypeSchema` <sub>lib/workouts/structure.ts</sub> · `structureToPlainText` <sub>components/library/block-ladder-view.tsx</sub> · `swimEquipmentSchema` <sub>lib/workouts/structure.ts</sub> · `swimModeSchema` <sub>lib/workouts/structure.ts</sub> · `swimStrokeSchema` <sub>lib/workouts/structure.ts</sub> · `targetSchema` <sub>lib/workouts/structure.ts</sub> · `timePieces` <sub>lib/workouts/segmentar-sesion.ts</sub> · `veredictoDe` <sub>components/library/warmup-checks-list.tsx</sub> · `volumeTargetsFromAnchors` <sub>lib/workouts/cell-matrix.ts</sub> · `vozDeCelda` <sub>lib/library/matriz-celda.ts</sub> · `zonaPicoDeTextos` <sub>lib/workouts/escalado-nivel.ts</sub> · `zonaQueJuzga` <sub>lib/library/reparto-calentamientos.ts</sub> · `zonasDelPeldano` <sub>components/library/block-ladder-view.tsx</sub> · `zonesIn` <sub>lib/workouts/segmentar-sesion.ts</sub>

**Tipos e interfaces que nadie importa (395).** En su mayoría son la forma del argumento o del resultado de una server action: TypeScript los comprueba por estructura, así que no hace falta importarlos por su nombre para que sirvan. No son código muerto.

---

## Construido y sin enchufar

Esto es exactamente *«códigos que dejamos hechos pero no se conectan»*: código escrito, probado, y que ninguna pantalla ni acción de la app llega a usar.

### Módulos enteros que la app nunca importa (8)

Ningún fichero de `app/`, `components/` ni `lib/` los importa: solo los tocan sus tests o algún script de `scripts/`. Son ficheros completos, no exports sueltos.

| Módulo | Qué es (cabecera del fichero) | Exports | Quién lo importa |
|---|---|---:|---|
| `lib/library/bd-catalogo-pglite.ts` | EL CATÁLOGO EN UN POSTGRES DE VERDAD, EN MEMORIA (PGlite) — SOLO PARA TESTS de las escrituras de la rejilla derivada (generar para los diez, rehacer los de máquina, el archivo de sustituidos). | 10 | 2 tests |
| `lib/library/columna-nado-z6-mantenimiento.ts` | Sin consumidor en producción a 2026-10-11: se conserva porque es el registro verificable de los 70 peldaños sembrados el 2026-08-10 en los bloques 135–141 (su script de siembra está archivado) y su test les pasa la ley dura en cada `npm test`; si alguien los toca en la base, aquí está contra qué comparar. | 2 | 1 test |
| `lib/library/entreno-completo.ts` | «EL BLOQUE ES EL ENTRENAMIENTO COMPLETO» — los tres estados del montaje. | 5 | 1 test |
| `lib/library/fetch-my-blocks.ts` | Fetcher para los bloques propios del coach autenticado (workout_blocks con `owner_user_id = auth.uid()`). El catálogo canónico (filas con owner_user_id NULL) se mantiene fuera de este resultado. | 3 | 1 test |
| `lib/library/hueco-sin-rellenar.ts` | LOS HUECOS QUE LA SIEMBRA DEJÓ CON PINTA DE ENTRENO. | 3 | 1 test |
| `lib/library/nado-z6-ladder-law.ts` | Sin consumidor en producción a 2026-10-11: se conserva porque es doctrina medida (doctrina-escalera.md §2.1-§2.2 y la firma del molde N8–N10) que hoy solo aplica el test de `columna-nado-z6-mantenimiento.ts`; espera enchufe en quien genere o valide escaleras de nado Z6. | 7 | 1 test |
| `lib/workouts/descanso-derivado.ts` | Sin consumidor en producción a 2026-10-11: se conserva porque es método medido (7 de 7 filas con residuo 0) que espera su enchufe natural, la IMPORTACIÓN de TrainingPeaks — ver el final de esta cabecera —; `measureHardness` ya admite su resultado por `descansoAbiertoS` y lo ejercita `hardness-rampa-y-bajada.test.ts`. | 6 | 2 tests |
| `lib/workouts/parser-catalogo-235-fixture.ts` | Fixture REAL: las 235 descripciones que viven hoy en `workouts` con `structure_status='partial'` (catálogo en vivo, Supabase nlxoxzvtykvjuzbwkubs, capturadas 2026-08-10 durante la ampliación de gramática del parser). NO son casos sintéticos — son el texto exacto del entrenador, con el `zone_amount` que ya tiene guardado como referencia (medido en `measure_unit`, escopado a la zona de SU celda del… | 2 | 1 test |

### Exports sueltos sin enchufar (37)

Viven en módulos que la app **sí** usa, pero a estos en concreto no llega nadie — ni siquiera el resto de su propio fichero.

| Export | Módulo | Qué es (su docblock) | Quién lo llama |
|---|---|---|---|
| `acceptProgressionRules` | `app/(app)/library/blocks/[blockId]/actions.ts`:155 | Accept the progression_rules currently on the row (or replace them with edited rules) and populate the workout_variations cache. | 1 test |
| `rejectProgressionRules` | `app/(app)/library/blocks/[blockId]/actions.ts`:230 | Clear progression_rules + delete cached variations for this block. Returns to the "no rules" terminal state. | 1 test |
| `isScaffoldCoordComplete` | `lib/library/catalog-scaffold.ts`:173 | ¿La coordenada parcial está completa y es válida? Conveniencia booleana. | 1 test |
| `levelFactor` | `lib/library/default-scaling-rule.ts`:411 | Devuelve el factor de escalado NL/N(ancla) para una zona y metodología dadas. Utilidad para tests y para el motor de propagación cuando quiere aplicar el factor directamente sobre la estructura (en lugar de a través de by_level). | 1 test |
| `derivarNivel` | `lib/library/derivar-nivel.ts`:662 | EL NIVEL: sus peldaños en SU orden (los de máquina también, con su procedencia) y las derivadas de cada uno (§3, layout A). | 1 test |
| `celdaFija` | `lib/library/derivar/oraculo-fixture.ts`:837 | Una celda del fixture por su coordenada. | 4 tests |
| `anclasDeContinuidad` | `lib/library/matriz-celda.ts`:817 | LAS ANCLAS DEL EJE DE FILAS: la continuidad de cada peldaño suyo que se deja medir en la zona, en el orden en que los tiene la celda. | 1 test |
| `ordenDe` | `lib/library/progresiones-de-celda.ts`:336 | El orden (1-indexado) de un entreno en la cadena, o `null` si no está. | 1 test |
| `getWarmupOrCooldownTemplatesRaw` | `lib/library/queries.ts`:320 | *sin documentar* | 1 test |
| `hasVersionLineage` | `lib/library/version-lineage.ts`:252 | True cuando la pieza tiene algún linaje que merezca una sección propia: algo que NO escribió el entrenador, o alguna variación derivada de otra. | 1 test |
| `BIKE_RUN_WARMUP_SCALING` | `lib/library/warmup-cooldown-resolver.ts`:67 | *sin documentar* | 2 tests |
| `objetivoDeCalentamiento` | `lib/library/warmup-cooldown-resolver.ts`:221 | Cantidad de calentamiento que busca este peldaño, en proporción al volumen de SU principal. Clamp en dos capas: proporción primero (red de seguridad si `targetRatio` se recalibra fuera de `[minRatio, maxRatio]`), absoluto después (siempre… | 1 test |
| `SWIM_WARMUP_SCALING` | `lib/library/warmup-cooldown-resolver.ts`:67 | *sin documentar* | 2 tests |
| `resumenDeLasVariantes` | `lib/library/warmup-variants-por-agente.ts`:750 | Las tres piezas construidas, en texto plano, con la pregunta abierta a la vista. Sirve igual para un volcado y para el prompt del que planifica. | 1 test |
| `briefParaElPlanificador` | `lib/library/warmup-variants.ts`:668 | Las tres, en texto, listas para meterse en el prompt del que planifica. | 1 test |
| `strengthExerciseByCode` | `lib/strength/catalog.ts`:621 | Ejercicio por `code`, o `undefined` si no existe. | 2 tests |
| `formatStrengthItem` | `lib/strength/session-plan.ts`:441 | Una linea en el formato del entrenador — la dosis va en el texto, como en su historico (`4 x 5 (10) ~80% 1RM. R:2m30`). | 1 test |
| `strengthPhaseLabel` | `lib/strength/session-plan.ts`:202 | Etiqueta legible de una fase de fuerza (para titulos de sesion). | 1 test |
| `segundosDelEntrenoDirecto` | `lib/workouts/assignment-duration.ts`:121 | Segundos del ENTRENO DIRECTO de una asignación (`workout_id`), con la duración del plan mandando. `0` si no hay ninguna medida en tiempo. | 2 tests |
| `TRANSITION_COST` | `lib/workouts/brick-split.ts`:179 | *sin documentar* | 1 test |
| `continuityTargetsFromAnchors` | `lib/workouts/cell-matrix.ts`:1396 | EL EJE DE FILAS DE UNA CELDA REAL: sus peldaños son las ANCLAS y la rejilla por defecto solo rellena los huecos que dejan. | 2 tests |
| `repartoDeTramos` | `lib/workouts/cell-matrix.ts`:712 | EL REPARTO DE UNOS TRAMOS: uniforme si todos miden lo mismo. | 1 test |
| `STEP_RATIO_BY_LEVEL_CALENDARIO_COACH` | `lib/workouts/cell-matrix.ts`:2725 | *sin documentar* | 1 test |
| `STEP_RATIO_BY_LEVEL_CATALOGO_COACH` | `lib/workouts/cell-matrix.ts`:2766 | SU CATÁLOGO, medido en ESTE eje y POR NIVEL — la única tabla de las tres que de verdad tiene un valor distinto por nivel. | 1 test |
| `buildComposition` | `lib/workouts/composition.ts`:317 | Construye una composición con la FORMA de la plantilla, el volumen pedido y la continuidad pedida. | 1 test |
| `compositionTemplate` | `lib/workouts/composition.ts`:255 | Extrae la plantilla adimensional de una composición. | 1 test |
| `formatComposition` | `lib/workouts/composition.ts`:475 | Notación del entrenador para una composición: partes unidas por ` · `. | 1 test |
| `suggestVariation` | `lib/workouts/grid-autofill.ts`:810 | Sugiere en qué variación cae un entreno recién pegado, comparando su forma con la de las columnas que ya existen en la celda. Si su forma coincide con la de una columna, es esa columna; si no, es una columna NUEVA. | 1 test |
| `ladderMechanicResultsEqual` | `lib/workouts/hardness-metrics.ts`:230 | Misma idea que `workoutHardnessPatchesEqual`, para el resultado de `computeLadderMechanic`. | 1 test + 2 scripts |
| `workoutHardnessPatchesEqual` | `lib/workouts/hardness-metrics.ts`:210 | ¿Son estos dos patches "el mismo cálculo"? Compara las 8 columnas de métrica — NO `metrics_computed_at`, que es un timestamp de CUÁNDO se calculó, no de QUÉ se calculó — con una tolerancia de punto flotante que evita falsos positivos de "d… | 1 test + 2 scripts |
| `hardnessToRung` | `lib/workouts/hardness.ts`:1413 | Dureza en la escala 1-10 que usa el coach (el índice del peldaño). Útil para situar un entreno de referencia: "esto es un peldaño ~7". | 1 test |
| `locateRung` | `lib/workouts/ladder-grammar.ts`:327 | PASO 2. Sitúa un entreno en su escalera: mide su dureza y su volumen entre niveles con los ejes que ya existen, y dice en qué escalón cae. | 1 test |
| `classifySession` | `lib/workouts/segmentar-sesion.ts`:566 | *sin documentar* | 1 test |
| `mainZoneOf` | `lib/workouts/segmentar-sesion.ts`:670 | *sin documentar* | 1 test |
| `mergeRuns` | `lib/workouts/segmentar-sesion.ts`:653 | Une islas contiguas del mismo rol en UN segmento, cortando del texto original. | 1 test |
| `structureToDescription` | `lib/workouts/structure-to-description.ts`:104 | Converts a proposed workout structure + meta into a compact Spanish description. Format example: "3x10' Z4 con 5' Z1 recovery — Natación, Z4, 45', Objetivo: umbral" | 1 test |
| `traduceSigla` | `lib/workouts/vocabulario-natacion.ts`:219 | `AL` → aletas. `null` = no está traducida, y entonces NO se adivina. | 1 test |

<sub>Los otros 150 exports que solo tocan tests o scripts **no** son un hallazgo: o están en los módulos de arriba, o son ayudantes que su propio fichero usa y que se exportan para que el test los alcance. Patrón normal.</sub>

---

## Módulos que ninguna ruta de Next alcanza (12)

Comprobación distinta de la de arriba, y más dura: un módulo puede tener llamantes de app y aun así no ejecutarse nunca, si a quien lo llama tampoco lo alcanza nadie. Se calcula recorriendo el grafo de imports desde cada `page.tsx` / `layout.tsx` / `route.ts` del repo.

8 ya salen arriba. Los **4** que añade esta comprobación, y solo esta:

| Módulo | Qué es (cabecera del fichero) | Exports | Llamantes de app |
|---|---|---:|---:|
| `app/(app)/library/rehacer-maquina-actions.ts` | *sin documentar* | 3 | 0 |
| `lib/library/derivar/maquina.ts` | LOS PELDAÑOS DE MÁQUINA DE UNA CELDA — la marca y qué se puede hacer con cada uno (P7 de `docs/specs/rejilla-derivada/propuesta.md`, §5). Puro, sin BD. | 7 | 1 |
| `lib/library/derivar/oraculo-fixture.ts` | FIXTURE DEL ORÁCULO — sus peldaños de nueve celdas, tal como están en la base. | 6 | 1 |
| `lib/library/rehacer-maquina.ts` | REHACER LOS PELDAÑOS DE MÁQUINA de una celda desde su peldaño de arriba (P7 de `docs/specs/rejilla-derivada/propuesta.md`, §5). | 7 | 1 |

---

## Módulos sin docblock de cabecera (99 de 228)

Nadie puede saber para qué son sin leerlos enteros. Aquí no se rellena la descripción: se marca el hueco.

`app/(app)/library/adapt-levels-actions.ts` · `app/(app)/library/admin/migrate-families/page.tsx` · `app/(app)/library/admin/regenerate/actions.ts` · `app/(app)/library/admin/regenerate/page.tsx` · `app/(app)/library/alternative-actions.ts` · `app/(app)/library/blocks/[blockId]/actions.ts` · `app/(app)/library/catalog-ai-actions.ts` · `app/(app)/library/catalog-cell-actions.ts` · `app/(app)/library/celda/[disc]/[zone]/[obj]/page.tsx` · `app/(app)/library/cell-edit-impact-actions.ts` · `app/(app)/library/cell-matrix-actions.ts` · `app/(app)/library/cell-matrix-write-actions.ts` · `app/(app)/library/copilot-about-actions.ts` · `app/(app)/library/copilot-cell-actions.ts` · `app/(app)/library/copilot-grid-actions.ts` · `app/(app)/library/copilot-suggestions-actions.ts` · `app/(app)/library/copilot-thread-actions.ts` · `app/(app)/library/escribir-entreno-actions.ts` · `app/(app)/library/expert-review-action.ts` · `app/(app)/library/families/[familyId]/actions.ts` · `app/(app)/library/family-migration-actions.ts` · `app/(app)/library/generar-diez-niveles-actions.ts` · `app/(app)/library/gym-catalog-actions.ts` · `app/(app)/library/import-tp-actions.ts` · `app/(app)/library/layout.tsx` · `app/(app)/library/loading.tsx` · `app/(app)/library/new-piece-actions.ts` · `app/(app)/library/new/page.tsx` · `app/(app)/library/page.tsx` · `app/(app)/library/piece-actions.ts` · `app/(app)/library/progresiones-actions.ts` · `app/(app)/library/rehacer-maquina-actions.ts` · `app/(app)/library/reparto-actions.ts` · `app/(app)/library/reparto/page.tsx` · `app/(app)/library/swim-catalog-actions.ts` · `app/(app)/library/warmup-agent-actions.ts` · `app/(app)/library/warmup-panel-actions.ts` · `app/(app)/library/warmup-proposal-actions.ts` · `app/(app)/library/warmup-save-actions.ts` · `app/(app)/library/warmup-session-time-actions.ts` · `app/(app)/library/warmup-titles-actions.ts` · `components/library/adapt-to-levels-dialog.tsx` · `components/library/block-warmup-cooldown-picker.tsx` · `components/library/bulk-regenerate-client.tsx` · `components/library/catalog-sheet.tsx` · `components/library/cell-levels-screen.tsx` · `components/library/cell-matrix-panel.tsx` · `components/library/colgar-en-bloques-dialog.tsx` · `components/library/column-fill-dialog.tsx` · `components/library/como-queda-la-sesion-dialog.tsx` · `components/library/componer-calentamiento.tsx` · `components/library/copiar-casilla.tsx` · `components/library/copy-to-trainingpeaks.tsx` · `components/library/crecer-rejilla-dialog.tsx` · `components/library/escribir-entreno-context.tsx` · `components/library/escribir-entreno-panel.tsx` · `components/library/expert-review-button.tsx` · `components/library/family-migration-client.tsx` · `components/library/family-scaling-rule-pane.tsx` · `components/library/family-scaling-rule-trigger.tsx` · `components/library/generar-calentamiento-sheet.tsx` · `components/library/gym-catalog-view.tsx` · `components/library/gym-coverage-grid.tsx` · `components/library/gym-exercise-sheet.tsx` · `components/library/gym-session-preview.tsx` · `components/library/import-tp-celda.tsx` · `components/library/import-tp-grid.tsx` · `components/library/ladder-copy-actions.tsx` · `components/library/ladder-curve.tsx` · `components/library/ladder-preview.tsx` · `components/library/library-chat-empty-state.tsx` · `components/library/library-copilot-panel.tsx` · `components/library/library-new-cta.tsx` · `components/library/library-sessions-grid.tsx` · `components/library/library-topbar.tsx` · `components/library/library-transitions-grid.tsx` · `components/library/library-workspace.tsx` · `components/library/new-piece-form.tsx` · `components/library/notation-input.tsx` · `components/library/piece-series-editor.tsx` · `components/library/progresion-barra.tsx` · `components/library/progresion-blanco-dialog.tsx` · `components/library/progresion-selector.tsx` · `components/library/progression-editor.tsx` · `components/library/progression-semantics-view.tsx` · `components/library/reparto-panel.tsx` · `components/library/titulos-semanticos-dialog.tsx` · `components/library/tres-variantes-dialog.tsx` · `components/library/use-ladder-mode.ts` · `components/library/use-progresiones-de-celda.ts` · `components/library/vista-previa-envio.tsx` · `components/library/warmup-agent-panel.tsx` · `components/library/warmup-checks-list.tsx` · `components/library/warmup-shelves-panel.tsx` · `components/library/workout-filters.tsx` · `lib/library/display-name.ts` · `lib/library/piece-queries.ts` · `lib/library/queries.ts` · `lib/library/transitions-queries.ts`

---

## Detalle, módulo a módulo

Las tres últimas columnas cuentan **ficheros distintos** que importan ese export, no veces. Junto al nombre: **⚠️** = no lo llama nadie y tampoco se usa dentro de su fichero; **·** = no lo importa nadie, pero es un tipo o se usa aquí dentro.

### `lib/library` — Catálogo y piezas

#### `lib/library/anclas-de-celda.ts`

LAS ANCLAS DE UNA CELDA: lo que sus propios peldaños dicen sobre cómo se escribe ahí.

<sub>1107 líneas · 24 exports · llamantes: 4 de app, 1 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `notacionDeTiempo` | función | Segundos en SU notación: `30"`, `1'`, `1'45`. | 0 | 1 | 0 |
| `PeldanoSuyo` | interfaz | Un peldaño suyo tal como llega de la celda. | 1 | 1 | 0 |
| `FormaLeida` | interfaz | Una forma LEÍDA: la casilla reducida a lo que se puede comparar. Vale igual para un peldaño suyo que para una casilla recién generada — y ésa es la gracia: la vara con la que se mide lo generado es la misma con la que se leyó lo suyo. | 1 | 1 | 1 |
| `leerForma` | función | LEE una forma. `null` cuando el texto no parsea o no es medible en la zona — y eso NO se sirve como «no tiene piezas»: quien llama lo cuenta aparte (`ilegibles`). | 1 | 1 | 1 |
| `ParametroConProcedencia` · | interfaz | Un valor CON de dónde sale. La misma forma que `ValorConProcedencia` de `lib/library/matriz-celda.ts`, redeclarada aquí porque aquel módulo importa éste y compartir el tipo cerraría el ciclo. La idea es la de allí y no se relitiga: **un pa… | 0 | 0 | 0 |
| `DesempateDeSalida` | tipo | Cuál de dos salidas empatadas se queda con la pieza. | 0 | 1 | 0 |
| `DESEMPATE_DE_SALIDA` | const | ⚠ **ESTO NO ES DOCTRINA SUYA. ES UNA ELECCIÓN DE LA APP PENDIENTE DE SU VISTO BUENO.** | 0 | 1 | 0 |
| `SalidaDePieza` · | interfaz | Qué salida lleva una pieza en ESTA celda, y con cuánta autoridad. | 0 | 0 | 0 |
| `RecuperacionSuya` · | interfaz | Un valor de `R=` que él escribe entre bloques, con cuántas veces. | 0 | 0 | 0 |
| `AnclasDeCelda` | interfaz | *sin documentar* | 1 | 1 | 1 |
| `anclasVacias` | función | Anclas vacías: la celda no tiene peldaños suyos legibles. Se dice, no se finge. | 0 | 1 | 0 |
| `anclasDeCelda` | función | LAS ANCLAS DE ESTA CELDA, sacadas de sus peldaños. | 2 | 1 | 1 |
| `MIN_PELDANOS_PARA_REPARTO` | const | CUÁNTOS PELDAÑOS HACEN FALTA para medirle el reparto a una celda. | 1 | 1 | 0 |
| `RepartoDeSeries` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `repartoDeSeries` | función | EL REPARTO DE SERIES ENGANCHADAS de una celda — o el de su zona si la celda no tiene peldaños suficientes. | 1 | 1 | 1 |
| `seriesPedidasPorCasilla` | función | CUÁNTAS CASILLAS DE ESTA TANDA LLEVAN 1, 2 Y 3 SERIES, repartidas con su proporción. | 0 | 1 | 1 |
| `frasesDelReparto` | función | La orden de reparto, escrita como la leería él. Vacía si no hay reparto. | 1 | 1 | 0 |
| `salidaSuyaDePieza` | función | La salida que él escribe para esa pieza en esta celda. `null` = no la escribe. | 0 | 1 | 0 |
| `MIN_PELDANOS_PARA_FORMAS` · | const | CUÁNTOS PELDAÑOS HACEN FALTA para decir que él NO escribe compuestas aquí. | 0 | 0 | 0 |
| `RepartoDeFormas` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `repartoDeFormas` | función | ¿ESCRIBE ÉL SERIES DE DOS TAMAÑOS EN ESTA CELDA? | 1 | 1 | 0 |
| `VeredictoDeFamilia` | interfaz | En qué se aparta una casilla de lo que él escribe en ESTA celda. | 1 | 0 | 0 |
| `veredictoDeFamilia` | función | Contrasta una forma ya leída contra las anclas de su celda. | 1 | 1 | 1 |
| `anclasParaElPrompt` | función | LAS ANCLAS, EN EL IDIOMA DEL PROMPT. | 1 | 1 | 0 |

#### `lib/library/bd-catalogo-pglite.ts`

EL CATÁLOGO EN UN POSTGRES DE VERDAD, EN MEMORIA (PGlite) — SOLO PARA TESTS de las escrituras de la rejilla derivada (generar para los diez, rehacer los de máquina, el archivo de sustituidos).

<sub>181 líneas · 10 exports · llamantes: 0 de app, 2 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `COACH` | const | *sin documentar* | 0 | 2 | 0 |
| `OTRO_COACH` | const | *sin documentar* | 0 | 1 | 0 |
| `ATLETA` | const | *sin documentar* | 0 | 1 | 0 |
| `MIGRACION_SUSTITUIDOS` | const | *sin documentar* | 0 | 1 | 0 |
| `ENSAYO_SUSTITUIDOS` | const | *sin documentar* | 0 | 1 | 0 |
| `ESQUEMA_CATALOGO` · | const | *sin documentar* | 0 | 0 | 0 |
| `catalogoEnMemoria` | función | Un catálogo vacío con su esquema; `conMigracion` aplica el archivo de sustituidos. | 0 | 2 | 0 |
| `OpcionesDeSiembra` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `sembrarCelda` | función | Siembra una celda del fixture (sus bloques y sus peldaños, con su id real). | 0 | 2 | 0 |
| `fotoDeLaCelda` | función | Las filas de `workouts` de una celda sembrada, por (nivel, vi), para comparar antes/después. | 0 | 1 | 0 |

#### `lib/library/block-hardness-sync.ts`

Sincroniza `workout_blocks.progression_mechanic` / `hardness_span` (D4.3, migración 20260802121122_workout_hardness_metrics.sql) tras escribir los peldaños (`workouts`) de un block.

<sub>109 líneas · 1 export · llamantes: 4 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `syncBlockLadderMechanic` | función | Relee los peldaños de `blockId`, recalcula la mecánica dominante de la escalera y actualiza `workout_blocks.progression_mechanic`/`hardness_span`. Nunca lanza — los errores se registran y se tragan (ver cabecera). | 4 | 2 | 0 |

#### `lib/library/block-resolver.ts`

Resolución de workout_blocks para un nivel y semana concretos.

<sub>766 líneas · 9 exports · llamantes: 11 de app, 4 de test, 0 de script · importado dinámicamente</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LevelRule` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `ScalingDimension` · | tipo | Dimensión sobre la que actúa la regla. | 0 | 0 | 0 |
| `ScalingMode` · | tipo | Cómo hay que leer `base`/`increment`: - `"absolute"` — son el valor final (series, segundos, metros). Por defecto. - `"relative"` — son factores (N10 = 1.00) que multiplican la MEDIDA DE LA SEMILLA. La estructura entra en el cálculo: dos s… | 0 | 0 | 0 |
| `RestProgression` | interfaz | Progresión de DENSIDAD (no de volumen): el descanso se acorta semana a semana mientras el trabajo total se mantiene. Es la mecánica del trabajo neuromuscular (Z7/Z8): "R' 5' → 3' → desaparece", con el trabajo fijo. | 1 | 0 | 0 |
| `ProgressionRules` | interfaz | *sin documentar* | 11 | 3 | 0 |
| `BlockToResolve` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `ResolvedBlock` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `resolveWithRule` | función | Resuelve la estructura concreta para un nivel y semana usando la regla pasada como argumento. | 1 | 1 | 0 |
| `resolveBlockFor` | función | *sin documentar* | 2 | 1 | 0 |

#### `lib/library/casilla-a-estructura.ts`

UNA CASILLA DE LA REJILLA → una `WorkoutStructure` de verdad. PURO.

<sub>767 líneas · 10 exports · llamantes: 3 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CasillaDeRejilla` | interfaz | Una casilla de la rejilla, con la forma exacta con la que la pinta el panel. | 1 | 1 | 0 |
| `MetricaDeZona` | tipo | La métrica de una zona, sin el `undefined` que ya modela el opcional. | 3 | 0 | 0 |
| `RasgosDeDescanso` | interfaz | LOS DOS RASGOS DE LA FILA que deciden con qué MARCA se escribe su descanso. Subconjunto estructural de `RasgosDeFila`, igual que `CasillaDeRejilla` lo es de `MatrixCell`: llegan de la misma fila que pinta la casilla. | 1 | 0 | 0 |
| `MarcaDeDescanso` · | tipo | Las cinco marcas. Cada una afirma una cosa distinta; ver el docblock. | 0 | 0 | 0 |
| `DescansoDeLaCasilla` · | interfaz | EL DESCANSO QUE SE LLEVA LA COPIA, con de dónde sale. | 0 | 0 | 0 |
| `EntradaDeCasilla` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `EstructuraDeCasilla` · | tipo | El resultado, con el fallo NOMBRADO. Un `null` mudo no vale: si una casilla no se puede convertir, la pantalla tiene que poder decir por qué sin que nadie abra el depurador — es la misma regla que ya rige `PeldanoEnLaMatriz.motivo`. | 0 | 0 | 0 |
| `casillaAEstructura` | función | La casilla como `WorkoutStructure`: | 1 | 2 | 0 |
| `avisoDeCasillaSinDescanso` | función | EL AVISO, en su notación y con el número concreto de ESA casilla: | 1 | 1 | 0 |
| `metricaDeLaEstructura` | función | El primer `target.metric` que aparece en el árbol de una estructura, o `undefined` si no hay ninguno (o si el jsonb no es una estructura válida). | 1 | 1 | 0 |

#### `lib/library/catalog-cell-core.ts`

Núcleo PURO de escritura del catálogo (sin "use server", sin auth, sin revalidate de Next). Recibe un cliente Supabase (server con cookies o service-role) y el userId. Lo usan las server actions (app/(app)/library/catalog-cell-actions.ts) y el harness de integración (scripts/eval/catalog-actions-integration.ts), para medir/blindar EXACTO la ruta de escritura sin duplicar lógica.

<sub>1490 líneas · 27 exports · llamantes: 7 de app, 5 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CoreResult` | tipo | *sin documentar* | 1 | 0 | 0 |
| `OpcionesEscritura` · | interfaz | Opciones comunes de los caminos de escritura del catálogo. | 0 | 0 | 0 |
| `CellCoord` | interfaz | *sin documentar* | 2 | 0 | 1 |
| `PeldanoInput` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `readableSupabaseError` | función | *sin documentar* | 3 | 0 | 0 |
| `resolveCellIds` | función | *sin documentar* | 1 | 0 | 1 |
| `PerdidaCelda` · | interfaz | Una celda de un lote que se ha omitido porque escribirla habría destruido. | 0 | 0 | 0 |
| `etiquetarCeldasOmitidas` | función | "Z6 · MANT · N4, Z8 · ACT · N2" — para nombrar las celdas omitidas. | 1 | 0 | 0 |
| `VariationLineage` · | interfaz | Linaje de una variación insertada: enlaza la nueva fila con el entreno de origen (`parent_workout_id`) cuando deriva de otro. | 0 | 0 | 0 |
| `upsertCellCore` | función | *sin documentar* | 1 | 1 | 1 |
| `upsertCellWithStructureCore` | función | Guarda una PIEZA reutilizable (bloque o variación) cuya estructura ya viene ensamblada por el copiloto (con stroke/mode/equipment), SIN re-parsear el texto (que perdería esos metadatos). | 1 | 1 | 0 |
| `ApplyVariationMode` | tipo | Modos de aplicación de una variación propuesta sobre un entreno de origen. | 1 | 0 | 0 |
| `applySwimVariationCore` | función | APLICA una variación generada por el copiloto sobre el entreno REFERENCIADO (`targetWorkoutId`), preservando la estructura DADA tal cual (sin re-parsear). | 1 | 2 | 0 |
| `BatchCell` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `upsertCellsBatchCore` | función | D4.3: cada celda escrita SÍ lleva sus métricas de dureza propias (vía `writeBaseVariation`, compartido con el resto del fichero) — lo que este batch NO hace, a propósito, es llamar a `syncBlockLadderMechanic` por cada celda: un fill-down/p… | 1 | 0 | 1 |
| `clearCellCore` | función | *sin documentar* | 1 | 0 | 1 |
| `clearCellsBatchCore` | función | *sin documentar* | 1 | 0 | 1 |
| `markBlockLevelLocked` | función | Marca un block-nivel derivado (N1–N9) como `level_locked = true`. Se llama cuando el coach edita directamente un nivel derivado, convirtiendo la celda en un override manual (spec §2.1, §4.4). | 1 | 1 | 0 |
| `markPeldanoLocked` | función | Marca un peldaño concreto (workouts.id) como `peldano_locked = true`. Se llama cuando el coach edita directamente un peldaño de un nivel derivado (spec §2.1, §4.4). | 1 | 1 | 0 |
| `unlockBlockLevel` | función | Desbloquea un block-nivel derivado (`level_locked = false`) para que vuelva a seguir al N10 en la próxima propagación (spec §6, override toggle). | 1 | 0 | 0 |
| `unlockPeldano` | función | Desbloquea un peldaño concreto (`peldano_locked = false`) para que vuelva a ser derivado del canónico en la próxima propagación (spec §6). | 1 | 0 | 0 |
| `setLadderCore` | función | *sin documentar* | 2 | 1 | 1 |
| `FotoDePeldano` · | interfaz | Lo que había en un peldaño ANTES de escribirlo. Viaja al cliente dentro del «Deshacer» y vuelve aquí si lo pulsa (`deshacerPeldanoCore`). Solo lleva las columnas que la escritura toca: las de dureza se RECALCULAN de la estructura al restau… | 0 | 0 | 0 |
| `FotoDeCabecera` · | interfaz | La cabecera del bloque antes de escribir (solo cambia al tocar el peldaño 1). | 0 | 0 | 0 |
| `PeldanoEscrito` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `escribirPeldanoCore` | función | Escribe `text` en EL peldaño que se le dice —o en uno nuevo al final de la espina— y en ningún otro sitio. | 3 | 1 | 0 |
| `deshacerPeldanoCore` | función | DESHACER `escribirPeldanoCore`: deja el peldaño (y la cabecera, si se tocó) como estaban. Si el peldaño no existía se borra; si el bloque lo creó la escritura y se ha quedado sin peldaños, se borra también — un nivel vacío que nadie pidió… | 4 | 1 | 0 |

#### `lib/library/catalog-map.ts`

Catalog MAP — la hoja del catálogo COLAPSADA por nivel.

<sub>443 líneas · 10 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CatalogMapCell` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `CellMuestra` · | interfaz | El arco de la matriz de UN nivel, en la notación del entrenador. | 0 | 0 | 0 |
| `CellProvenance` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `CatalogMapCoverage` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `catalogMapKey` | función | *sin documentar* | 2 | 1 | 0 |
| `muestraDelNivel` · | función | La muestra de un nivel: su matriz del primero al último peldaño. | 0 | 0 | 0 |
| `buildCatalogMap` | función | Agrupa las filas de la hoja (una por zona × objetivo × nivel) en las 40 celdas del mapa. Devuelve SIEMPRE las 40, llenas o vacías: el scaffold fijo es lo que hace visibles los huecos, igual que en la hoja vieja. | 3 | 1 | 0 |
| `catalogMapCoverage` | función | Los dos contadores que el coach necesita a la vez: cuántas COORDENADAS tienen algo (la lectura nueva: 23/40) y cuántos PELDAÑOS de nivel están llenos (el 162/400 de siempre, que sigue siendo la deuda real del catálogo). | 1 | 1 | 0 |
| `missingLevelRanges` | función | Los tramos de niveles que faltan, en lenguaje del coach: `[[1,3],[7,7]]` → "faltan N1–N3 y N7". Vacío cuando la escalera está completa (o la celda no tiene nada, donde el hueco es la celda entera y se dice de otra forma). | 1 | 1 | 0 |
| `formatMissingLevels` | función | `[[1,3],[7,7]]` → "N1–N3 · N7". "" si no falta nada. | 1 | 1 | 0 |

#### `lib/library/catalog-scaffold.ts`

Catalog scaffold — single source of truth for the "Hoja del catálogo" grid.

<sub>176 líneas · 12 exports · llamantes: 21 de app, 4 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SCAFFOLD_ZONE_CODES` | const | *sin documentar* | 14 | 0 | 0 |
| `ObjectiveParent` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ScaffoldObjective` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `SCAFFOLD_OBJECTIVES` | const | The 5 canonical objectives, in display order: the four "Desarrollo" sub-codes first (grouped under one Desarrollo band), then "Mantenimiento". | 20 | 4 | 0 |
| `SCAFFOLD_LEVELS` | const | *sin documentar* | 14 | 0 | 0 |
| `ScaffoldColumn` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `buildScaffoldColumns` | función | Full ordered list of columns: every zone × every objective. 8 zones × 5 objectives = 40 columns. | 1 | 0 | 0 |
| `cellKey` | función | Cell lookup key shared by query rows and the grid. | 1 | 0 | 0 |
| `OBJECTIVES_PER_ZONE` | const | *sin documentar* | 1 | 0 | 0 |
| `ScaffoldCoord` · | interfaz | Coordenada mínima de una pieza de catálogo (sin disciplina, que es fija). | 0 | 0 | 0 |
| `validateScaffoldCoord` | función | Valida que una coordenada parcial (la que arma un selector) sea completa y apunte a ejes existentes del scaffold. PURA — la usan tanto el selector de la tarjeta de dictado como sus tests. Devuelve la primera coordenada que falta o es invál… | 1 | 1 | 0 |
| `isScaffoldCoordComplete` | función | ¿La coordenada parcial está completa y es válida? Conveniencia booleana. | 0 | 1 | 0 |

#### `lib/library/catalog-volume.ts`

El volumen que enseña una celda del catálogo, en una línea.

<sub>200 líneas · 6 exports · llamantes: 7 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CellMeasure` · | tipo | Las dos varas con las que se mide un peldaño. | 0 | 0 | 0 |
| `CellVolumeSource` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `unidadDelBloque` | función | LA UNIDAD REAL DEL BLOQUE, leída de sus peldaños. `null` cuando no hay ni un peldaño con unidad medida — y ese `null` es una respuesta, no un fallo: es la diferencia entre «mide 800 m» y «no se sabe qué mide». | 1 | 1 | 0 |
| `cellVolumeLabel` | función | La etiqueta de volumen de UN bloque, en su propia unidad. Cadena VACÍA cuando no se deja medir — quien pinta decide si eso es una línea que desaparece o un «sin medir» explícito. | 1 | 1 | 0 |
| `cellVolumeRange` | función | El arco de la escalera: `1.500 m → 3.000 m`. Si los dos extremos son el mismo nivel (o miden igual) devuelve un solo valor — una flecha entre dos números idénticos es ruido que finge progresión. | 1 | 1 | 0 |
| `mainAmountForScaling` | función | El volumen del PRINCIPAL de una celda, como NÚMERO crudo (no etiqueta) y en la unidad que pide la disciplina — el `mainAmount` que `lib/library/warmup-cooldown-resolver.ts` necesita para escalar el calentamiento/vuelta a la calma asociados… | 4 | 1 | 0 |

#### `lib/library/cluster-blocks-into-families.ts`

F5 — Agrupación retroactiva de workout_blocks en familias candidatas.

<sub>332 líneas · 6 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BlockForClustering` | interfaz | Un bloque existente reducido a lo que necesita el clustering. | 1 | 1 | 0 |
| `FamilyMember` · | interfaz | Un miembro de una familia candidata. | 0 | 0 | 0 |
| `FamilyStatus` | tipo | Estado de cada candidato a familia. | 1 | 0 | 0 |
| `CandidateFamily` | interfaz | Una familia candidata propuesta por el algoritmo. | 1 | 0 | 0 |
| `ClusteringResult` | interfaz | Resultado completo del clustering. | 2 | 0 | 0 |
| `clusterBlocksIntoFamilies` | función | Agrupa los bloques existentes en familias candidatas. | 1 | 1 | 0 |

#### `lib/library/columna-nado-z6-mantenimiento.ts`

Sin consumidor en producción a 2026-10-11: se conserva porque es el registro verificable de los 70 peldaños sembrados el 2026-08-10 en los bloques 135–141 (su script de siembra está archivado) y su test les pasa la ley dura en cada `npm test`; si alguien los toca en la base, aquí está contra qué comparar.

<sub>199 líneas · 2 exports · llamantes: 0 de app, 1 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `NadoZ6Level` · | interfaz | Peldaños de un nivel, en orden de `variation_index` 1..10. | 0 | 0 | 0 |
| `NADO_Z6_MANTENIMIENTO_LEVELS` | const | *sin documentar* | 0 | 1 | 0 |

#### `lib/library/composicion-calentamiento.ts`

COMPONER UN CALENTAMIENTO DE VARIAS PARTES — las cuentas, en puro.

<sub>282 líneas · 11 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ParteDeCalentamiento` | interfaz | UNA PARTE del calentamiento: su texto, su medida y su papel. Es exactamente una fila de `session_segments` vista desde el panel — ni un campo más. | 1 | 1 | 0 |
| `EstadoDeLaMedida` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `MedidaDeLaComposicion` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `estadoDeLaMedida` | función | ¿El total que se está enseñando es el total? | 2 | 1 | 0 |
| `frasesDelTotal` | función | La frase del total, con el hueco DICHO en vez de callado. | 1 | 1 | 0 |
| `PartesQueTocan` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `partesQueTocan` | función | Cuántas partes le tocan a un calentamiento de este tamaño. | 1 | 1 | 0 |
| `fraseDePartesQueTocan` | función | La frase, en su idioma. `null` cuando no hay ley que aplicar. | 1 | 1 | 0 |
| `ResumenDelReloj` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `llevaRepeticionesAnidadas` | función | Repeticiones dentro de repeticiones, LEÍDAS DE SU TEXTO — no parseadas. | 0 | 1 | 0 |
| `resumenDelReloj` | función | Qué va a ver el reloj. **Se dice mientras compone, no en un diálogo el día de exportar**: para entonces la decisión ya está tomada. | 1 | 1 | 0 |

#### `lib/library/count-blocks-without-family.ts`

Cuenta cuántos `workout_blocks` del coach (owner_user_id IS NOT NULL, así que excluye el seed compartido — mismo filtro que ya aplica `proposeFamilyMigration` en family-migration-actions.ts) siguen sin `family_id`: el trabajo pendiente real de `/library/admin/migrate-families` (FamilyMigrationClient). Solo lectura — no escribe nada.

<sub>106 líneas · 3 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SupabaseLike` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `BlocksWithoutFamilyCount` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `fetchBlocksWithoutFamilyCount` | const | *sin documentar* | 1 | 1 | 0 |

#### `lib/library/crecer-rejilla.ts`

CRECER LA REJILLA: una columna nueva, o una fila entera a lo largo del eje.

<sub>375 líneas · 10 exports · llamantes: 2 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `dosisDeColumnaNueva` | función | LA DOSIS QUE TENDRÍA UNA COLUMNA MÁS, a partir de la rejilla que ya está en pantalla — o por qué no la hay. | 2 | 2 | 0 |
| `MAX_DOSIS_A_MANO` | const | CUÁNTAS DOSIS PUEDE PEDIR DE GOLPE. Cuatro, y no es un número elegido aquí: es lo que ya admite `dosisExtra` en `construirMatrizCelda` (`lib/library/matriz-celda.ts`), expuesto en la server action como `dosis_extra`. El motor lo aceptaba d… | 1 | 0 | 0 |
| `DosisAManoRechazada` · | interfaz | Una dosis pedida a mano que NO se puede usar, con por qué. | 0 | 0 | 0 |
| `DosisAMano` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `dosisAMano` | función | QUÉ DOSIS DE LAS QUE HA ESCRITO SE PUEDEN PEDIR, y cuáles no. | 1 | 0 | 0 |
| `CasillaParaEscribir` | interfaz | Una casilla que se puede escribir: dónde va, qué forma tiene y cómo se lee. | 1 | 0 | 0 |
| `CasillaQueNoEntra` | interfaz | Una casilla que NO se puede escribir, con por qué. Se enseña, no se esconde. | 1 | 0 | 0 |
| `Crecimiento` · | interfaz | QUÉ SE VA A ESCRIBIR Y QUÉ NO. Las dos listas viajan juntas a propósito: una columna de la que se dice «9 casillas» sin decir que otras 2 se han caído es un dato parcial servido como si fuera el dato. | 0 | 0 | 0 |
| `casillasDeColumna` | función | Las casillas de UNA COLUMNA — la dosis nueva, fila por fila. | 1 | 1 | 0 |
| `casillasDeFila` | función | Las casillas de UNA FILA a lo largo de todo el eje de volumen — su idea de progresión: la misma forma a dosis crecientes. | 2 | 2 | 0 |

#### `lib/library/default-scaling-rule.ts`

Regla de escalado determinista por (zona × metodología × fase).

<sub>422 líneas · 5 exports · llamantes: 1 de app, 3 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ZoneCode` · | tipo | Códigos de zona soportados (Z1–Z8). Mapeado desde `zones.code` en la DB. | 0 | 0 | 0 |
| `MethodologyCode` · | tipo | Códigos de metodología de entrenamiento conocidos. Null/undefined = sin metodología → usar tablas medias. | 0 | 0 | 0 |
| `PhaseCode` · | tipo | Fases de periodización conocidas (real + legacy). Null/undefined → usar factores medios de fase. | 0 | 0 | 0 |
| `defaultScalingRule` | función | Produce la regla de escalado determinista por defecto para una familia. | 1 | 3 | 0 |
| `levelFactor` | función | Devuelve el factor de escalado NL/N(ancla) para una zona y metodología dadas. Utilidad para tests y para el motor de propagación cuando quiere aplicar el factor directamente sobre la estructura (en lugar de a través de by_level). | 0 | 1 | 0 |

#### `lib/library/derivar-nivel.ts`

DERIVAR UN NIVEL — de cada peldaño suyo, sus versiones más fáciles y más difíciles, sacadas de SU estructura y con SUS números.

<sub>681 líneas · 12 exports · llamantes: 4 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Columna` | tipo | Las cuatro columnas que no son «tuyo». | 0 | 1 | 0 |
| `COLUMNAS` · | const | *sin documentar* | 0 | 0 | 0 |
| `Derivada` | interfaz | Una derivada (contrato del §6). | 1 | 0 | 0 |
| `FilaDerivada` | interfaz | Una fila de la rejilla: un peldaño suyo (o de máquina) y sus derivadas. | 0 | 1 | 0 |
| `OpcionesDeDerivacion` | interfaz | Los parámetros de doctrina. Todos tienen valor por defecto; ninguno está enterrado. | 1 | 0 | 0 |
| `ContextoDeCelda` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `contextoDeCelda` | función | Lee la celda una vez: sus peldaños, su tabla de salidas, su oráculo. | 2 | 2 | 0 |
| `elegirDosis` · | función | LA DOSIS NUEVA (§2.2): el valor más cercano a `dosis × escalón`, más allá del original, de (i) esa pieza en su columna, (ii) su vocabulario de la celda, (iii) el grano. `soloColumna` es la regla de `bajarTodas`: la pieza que está en el top… | 0 | 0 | 0 |
| `dondeLoEscribe` | función | El peldaño suyo con ese texto, el más cercano al nivel de destino («N9·#1»). | 1 | 0 | 0 |
| `PeldanoADerivar` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `derivarPeldano` | función | Las derivadas de UN peldaño (guardado o no), por columna, ordenadas: la primera es la de la casilla. Columnas vacías = ninguna derivada sobrevive a los rechazos (la casilla queda en blanco). | 1 | 1 | 0 |
| `derivarNivel` | función | EL NIVEL: sus peldaños en SU orden (los de máquina también, con su procedencia) y las derivadas de cada uno (§3, layout A). | 0 | 1 | 0 |

#### `lib/library/derivar/celda-queries.ts`

LEER UNA CELDA DE LA BASE para derivarla: sus diez niveles (con el volumen de zona y el candado) y todos sus peldaños con `variation_index`, suyos y de máquina. Recibe el cliente de Supabase (el de la sesión o el de servicio).

<sub>153 líneas · 6 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CoordenadaDeCelda` | interfaz | La coordenada de una celda: disciplina × zona × objetivo (su «bloque»). | 2 | 0 | 0 |
| `NivelDeBase` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PeldanoDeBase` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `CeldaDeBase` | interfaz | La celda tal como está en la base, lista para derivar y para escribir. | 1 | 0 | 0 |
| `LecturaDeCelda` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `leerCeldaDerivable` | función | *sin documentar* | 2 | 1 | 0 |

#### `lib/library/derivar/celda.ts`

LA CELDA QUE SE DERIVA — los datos de una coordenada disciplina × zona × objetivo (su «bloque») tal como los necesitan el oráculo, la derivación de un nivel y la generación para los diez niveles. Puro, sin BD.

<sub>69 líneas · 6 exports · llamantes: 6 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PeldanoDeCelda` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `NivelDeCelda` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `CeldaDerivable` | interfaz | *sin documentar* | 6 | 1 | 0 |
| `peldanosDelNivel` | función | Sus peldaños de un nivel, en SU orden. | 1 | 0 | 0 |
| `peldanoEn` | función | El peldaño (nivel, variation_index), si existe. | 1 | 2 | 0 |
| `escalon` | función | EL ESCALÓN entre dos niveles: volumen de zona del destino / el del origen (`zone_volume_*`, propuesta §2.2). Se usa la unidad que tengan LOS DOS niveles (metros si ambos la tienen; si no, segundos). `null` si no hay dato. | 1 | 0 | 0 |

#### `lib/library/derivar/diez-niveles.ts`

EL PLAN DE «GENERAR PARA LOS DIEZ» — puro, sin base.

<sub>326 líneas · 8 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AccionDeNivel` | tipo | *sin documentar* | 1 | 0 | 0 |
| `Ocupante` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `NivelPlaneado` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `SemillaDiezNiveles` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `Ocupacion` | tipo | Qué hay en el sitio (nivel, `variation_index` de la semilla). | 2 | 1 | 0 |
| `OpcionesDeCadena` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `pesosDeNivel` · | función | LO QUE PESA CADA NIVEL de la celda, en la unidad de la semilla, como un índice relativo (el nivel 10 no tiene por qué valer 1). Paso a paso entre niveles vecinos: la razón de las medianas de SUS peldaños de los dos niveles si ambos tienen;… | 0 | 0 | 0 |
| `planearDiezNiveles` | función | El plan de los diez niveles. `ocupacion` dice qué hay en cada sitio; el contexto trae la celda (sus peldaños, su tabla de salidas, su oráculo). | 2 | 1 | 0 |

#### `lib/library/derivar/maquina.ts`

LOS PELDAÑOS DE MÁQUINA DE UNA CELDA — la marca y qué se puede hacer con cada uno (P7 de `docs/specs/rejilla-derivada/propuesta.md`, §5). Puro, sin BD.

<sub>178 líneas · 7 exports · llamantes: 1 de app, 1 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CasoDeMaquina` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `EstadoDeMaquina` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `estadoDeMaquina` | función | La marca y el caso de un peldaño de la celda. | 0 | 1 | 0 |
| `EstadoAlRehacer` · | tipo | Qué pasa con un peldaño de máquina al rehacer. | 0 | 0 | 0 |
| `PeldanoARehacer` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PlanDeRehacer` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `planearRehacer` | función | *sin documentar* | 1 | 0 | 0 |

#### `lib/library/derivar/oraculo-fixture.ts`

FIXTURE DEL ORÁCULO — sus peldaños de nueve celdas, tal como están en la base.

<sub>842 líneas · 6 exports · llamantes: 1 de app, 7 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PeldanoFijo` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `NivelFijo` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `CeldaFija` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `CELDAS_ORACULO` | const | *sin documentar* | 0 | 5 | 0 |
| `celdaDeFixture` | función | La celda del fixture en la forma que leen el oráculo y la derivación. | 0 | 2 | 0 |
| `celdaFija` | función | Una celda del fixture por su coordenada. | 0 | 4 | 0 |

#### `lib/library/derivar/oraculo.ts`

EL ORÁCULO — qué operador usó él para bajar cada peldaño suyo un nivel.

<sub>292 líneas · 7 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Explicacion` | tipo | *sin documentar* | 1 | 0 | 0 |
| `explicarTransicion` | función | ¿Con qué operador pasa `desde` a `hacia`? Funciona en los dos sentidos: al bajar (N(k+1) → N(k)) sale `bajarDosis`, `quitarRep`…; al subir, su inverso. | 0 | 1 | 0 |
| `TransicionSuya` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `MedidaDeCelda` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `medirCelda` | función | Sus pares N(k+1) → N(k) del mismo `variation_index`, explicados. | 1 | 1 | 0 |
| `frecuenciasDeCelda` | función | Las mecánicas que él usa en esta celda, de la más usada a la menos (criterio (2) de «cuál va en la casilla»). Las que no usa nunca van al final, en el orden de su doctrina: (b) antes que (a) (`escalado-nivel.ts`), y la diagonal, la salida… | 1 | 1 | 0 |
| `suBajada` ⚠️ | función | Lo que él usó para bajar ESE peldaño de ese nivel al de abajo (criterio (1)). | 0 | 0 | 0 |

#### `lib/library/derivar/tabla-de-salidas.ts`

SU TABLA DE SALIDAS — la salida que él escribe para cada pieza en cada nivel.

<sub>103 líneas · 2 exports · llamantes: 2 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TablaDeSalidas` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `tablaDeSalidas` | función | La tabla de una celda, de SUS peldaños (`esDelEntrenador`). | 2 | 0 | 0 |

#### `lib/library/display-name.ts`

*Sin docblock de cabecera.*

<sub>29 líneas · 1 export · llamantes: 2 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `extractDisplayName` | función | Extracts a display name for a block. | 2 | 0 | 0 |

#### `lib/library/entreno-completo.ts`

«EL BLOQUE ES EL ENTRENAMIENTO COMPLETO» — los tres estados del montaje.

<sub>105 líneas · 5 exports · llamantes: 0 de app, 1 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EstadoDeMontaje` | tipo | Los tres estados del montaje de un bloque. Exhaustivos y excluyentes. | 0 | 1 | 0 |
| `MontajeDelBloque` · | interfaz | Lo justo del bloque para saber en cuál de los tres está. | 0 | 0 | 0 |
| `estadoDeMontaje` | función | En qué estado está el montaje de este bloque. | 0 | 1 | 0 |
| `admitePieza` | función | ¿Se le puede proponer una pieza a este bloque? | 0 | 1 | 0 |
| `TEXTO_DEL_MONTAJE` | const | Cómo se le cuenta cada estado al entrenador, en su idioma y tuteándole. | 0 | 1 | 0 |

#### `lib/library/estantes-de-calentamiento.ts`

LOS DOS ESTANTES — el arreglo de fondo del catálogo de calentamientos.

<sub>451 líneas · 18 exports · llamantes: 6 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SerieDePieza` | interfaz | Una serie de la pieza, en orden. Es lo que la ficha enseña. | 0 | 1 | 0 |
| `TipoDePiezaDelEstante` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `PiezaDelEstante` | interfaz | *sin documentar* | 5 | 2 | 0 |
| `NombreDePieza` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `nombreDeLaPieza` | función | ¿Este nombre dice algo, o es el contenido otra vez? | 5 | 1 | 0 |
| `MedidaDePieza` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `medidaDePieza` | función | Qué mide la pieza. Mira las TRES fuentes, no dos: metros de las series, segundos de las series y la duración estimada de la sesión. | 2 | 1 | 0 |
| `Estante` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `estanteDe` | función | Un entero tiene varias series encadenadas; una suelta, una (o ninguna). | 0 | 1 | 0 |
| `Estantes` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `repartirEnEstantes` | función | Parte el catálogo en dos y marca los solapes. **No borra ninguna pieza y no fusiona ninguna**: las dos listas juntas suman exactamente lo que entró. | 1 | 1 | 0 |
| `LecturaDelEstante` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `lecturasDelEstante` | función | Los cuatro números de la cabecera, calculados de lo que hay DELANTE — no copiados de un informe. Si mañana cambia el catálogo, cambian solos. | 1 | 1 | 0 |
| `FiltroDeBusqueda` | interfaz | NO SE BUSCA POR NOMBRE, PORQUE NO HAY NOMBRES. | 1 | 0 | 0 |
| `llevaTecnica` | función | ¿Trabaja técnica? | 1 | 1 | 0 |
| `llevaActivacion` | función | ¿Lleva activación? La señal declarada es `swim_role='preset'`. | 1 | 1 | 0 |
| `etiquetaDeRol` | función | La etiqueta del rol en su idioma. `null` cuando el rol no consta. | 1 | 1 | 0 |
| `pasaElFiltro` | función | ¿Pasa el filtro? Cada eje se apaga solo cuando no se pide, y **el eje de tamaño se apaga entero si no hay banda**: juzgar «se queda corta» sin banda sería inventar el criterio. | 1 | 1 | 0 |

#### `lib/library/fetch-empty-blocks.ts`

Fetcher para los bloques canónicos del catálogo cuya `structure` está vacía y por tanto deben pasar por el flujo de regeneración con IA.

<sub>109 líneas · 3 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EmptyBlockRow` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `SupabaseLike` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `fetchEmptyBlocks` | const | *sin documentar* | 1 | 1 | 0 |

#### `lib/library/fetch-my-blocks.ts`

Fetcher para los bloques propios del coach autenticado (workout_blocks con `owner_user_id = auth.uid()`). El catálogo canónico (filas con owner_user_id NULL) se mantiene fuera de este resultado.

<sub>188 líneas · 3 exports · llamantes: 0 de app, 1 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MyBlockRow` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `SupabaseLike` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `fetchMyBlocks` | const | `React.cache` deduplica por request para que dos llamadas con el mismo userId compartan la misma promesa (página + header counter). | 0 | 1 | 0 |

#### `lib/library/find-similar-blocks.ts`

RAG retrieval para el AI Progression Proposer.

<sub>356 líneas · 4 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SimilarBlock` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `FindSimilarBlocksInput` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `SupabaseLike` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `findSimilarBlocks` | función | Devuelve hasta `limit` blocks del catálogo con `progression_rules` definidas que más se parezcan al objetivo (misma discipline + same-zone bonus + shared-tag bonus). | 2 | 1 | 0 |

#### `lib/library/generar-diez-niveles.ts`

«GENERAR PARA LOS DIEZ» — un peldaño suyo, llevado a los diez niveles con su notación (P8 de `docs/specs/rejilla-derivada/propuesta.md`, §6).

<sub>391 líneas · 13 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ORIGEN_DE_LAS_DERIVADAS` | const | El origen de lo que escribe la cadena: máquina (ver la cabecera). | 0 | 1 | 0 |
| `OpcionesDiezNiveles` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `NivelGenerado` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `DeshacerDiezNiveles` · | interfaz | Lo que viaja al cliente para «Deshacer» (y se valida al volver: `deshacerDiezNivelesSchema`). | 0 | 0 | 0 |
| `DiezNiveles` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `ResultadoDiezNiveles` | tipo | *sin documentar* | 1 | 0 | 0 |
| `generarParaDiezNiveles` | función | Lleva el peldaño `workoutId` a los diez niveles. En `vista_previa` solo planea; en `escribir` guarda y devuelve lo necesario para deshacer (`deshacerDiezNiveles`). Un fallo a medias deshace lo ya escrito. | 1 | 1 | 0 |
| `deshacerDiezNiveles` | función | Deshace lo que escribió `generarParaDiezNiveles`: desliga la familia y devuelve cada peldaño, en orden inverso. | 1 | 1 | 0 |
| `deshacerDiezNivelesSchema` | const | El «Deshacer» de los diez niveles tal como vuelve del cliente: se valida antes de tocar nada. | 1 | 1 | 0 |
| `NivelLleno` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ResultadoSemilla` | tipo | *sin documentar* | 1 | 0 | 0 |
| `deshacerSemillaSchema` | const | *sin documentar* | 1 | 0 | 0 |
| `escribirSemillaDelPlan` | función | (1)-(2) del §6: el peldaño que él escribe en el plan se lee con `leerEntreno` y se guarda en su nivel por la única puerta (`destino: "nuevo"`). Con el nivel LLENO (su regla del 15-oct: «creados por el entrenador solo hay 10, el resto son v… | 1 | 1 | 0 |

#### `lib/library/guardar-aunque-pierda.ts`

GUARDAR NO DESTRUYE — la mitad de cliente: enseñar el número y preguntar.

<sub>48 líneas · 1 export · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `guardarAunquePierda` | función | Intenta guardar. Si la acción se para por pérdida, enseña CUÁNTO se perdería y reintenta confirmando solo si el entrenador acepta. | 3 | 1 | 0 |

#### `lib/library/hanging-alternatives.ts`

ALTERNATIVAS COLGADAS — el modelo puro de "abrir el número".

<sub>282 líneas · 13 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SpineOrHangingRow` · | interfaz | Lo mínimo que hace falta saber de un workout para partirlo espina/colgada. | 0 | 0 | 0 |
| `SpineSplit` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `SiblingCellVolume` | interfaz | Celda hermana candidata (misma familia, otro nivel). | 1 | 0 | 0 |
| `MeasuredVolume` · | interfaz | Volumen medido de una colgada, en su unidad dominante. | 0 | 0 | 0 |
| `SiblingLevelMatch` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `splitSpineAndHanging` | función | Parte los workouts de un bloque en espina y colgadas. | 2 | 1 | 0 |
| `groupHangingByParent` | función | Colgadas agrupadas por su peldaño semilla (`parent_workout_id`). Genérico mínimo a propósito: `CatalogColgada` (la forma de la hoja) no lleva `variation_index` — ya nació siendo colgada. | 1 | 1 | 0 |
| `SIBLING_VOLUME_TOLERANCE_RATIO` · | const | Tolerancia relativa con la que un volumen "cuadra" con la celda de otro nivel (±5%). El mismo criterio de redondeo que `DEFAULT_VOLUME_TOLERANCE_RATIO` en lib/ai/rung-generator.ts — duplicado aquí a propósito: este módulo lo importan compo… | 0 | 0 | 0 |
| `findSiblingLevelByVolume` | función | ¿El volumen medido de una colgada cuadra (±tolerancia) con la celda hermana de OTRO nivel de la misma familia? Devuelve el nivel que mejor cuadra (menor desvío relativo) o null si ninguno entra en tolerancia. | 2 | 1 | 0 |
| `PromotionStep` · | interfaz | Un UPDATE a ejecutar sobre `workouts`, en orden. | 0 | 0 | 0 |
| `PromotionPlan` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `planPromotion` | función | Planifica la promoción de una colgada al índice `targetIndex` de la espina. | 1 | 1 | 0 |
| `isHangingModelUnavailableError` | función | True si el error de PostgREST/Postgres significa que el modelo de colgadas AÚN no está desplegado y el INSERT/UPDATE debe degradar a "propuesta sin guardar" (el patrón de `isMissingColumnError` en lib/ai/usage-recorder.ts, ampliado a los S… | 1 | 1 | 0 |

#### `lib/library/hueco-sin-rellenar.ts`

LOS HUECOS QUE LA SIEMBRA DEJÓ CON PINTA DE ENTRENO.

<sub>67 líneas · 3 exports · llamantes: 0 de app, 1 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `esHuecoSinRellenar` | función | ¿Este texto es un hueco de la siembra, no un entreno? | 0 | 1 | 0 |
| `ETIQUETA_HUECO` ⚠️ | const | Lo que se le enseña al entrenador en lugar del falso entreno. | 0 | 0 | 0 |
| `EXPLICACION_HUECO` ⚠️ | const | La explicación. De dónde salió la cifra es cosa del sistema, no suya: lo único que cambia lo que él hace es que aquí falta un entreno y lo puede escribir. | 0 | 0 | 0 |

#### `lib/library/insertar-peldanos.ts`

INSERTAR PELDAÑOS NUEVOS EN UNA CELDA. La escritura de «crecer la rejilla».

<sub>163 líneas · 2 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ResultadoInsercion` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `insertarPeldanos` | función | Escribe `textos` como peldaños nuevos de `blockId`, en orden. | 2 | 1 | 0 |

#### `lib/library/ladder-bars.ts`

ladder-bars.ts — Las FILAS DE PELDAÑO del Boceto B, y la única pregunta que de verdad importa en ellas: **¿esta barrita mide lo que parece medir?**

<sub>297 líneas · 7 exports · llamantes: 2 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LadderBarRung` | interfaz | Lo mínimo que este módulo necesita de un peldaño. Deliberadamente estructural (no importa `CatalogPeldano`) para poder probarlo sin arrastrar la query. | 0 | 2 | 0 |
| `LadderBarMeasure` · | tipo | Qué magnitud acaba pintando la barrita de esta celda. | 0 | 0 | 0 |
| `LadderBarPolicy` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ladderBarPolicy` | función | Decide qué mide la barrita de una celda y con qué aspecto. Sin semántica (140 celdas del catálogo) devuelve la dureza sólida de siempre, sin avisos. | 0 | 1 | 0 |
| `LadderBarRow` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `LadderBars` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `buildLadderBars` | función | Construye las filas del Boceto B para una celda. | 1 | 2 | 0 |

#### `lib/library/ladder-health.ts`

SALUD de la escalera de una celda del catálogo, y GEOMETRÍA de su curva de dureza. Lógica pura, sin React y sin I/O — se prueba sola.

<sub>417 líneas · 13 exports · llamantes: 3 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LadderHealthThresholds` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `LADDER_HEALTH_THRESHOLDS` | const | Valores por defecto. Son parámetros de doctrina, no constantes de código: se pasan por argumento a todas las funciones para poder recalibrarlos con datos sin tocar la lógica. | 0 | 1 | 0 |
| `LadderHealth` | tipo | Los cuatro estados de salud de una escalera, en orden de mejor a peor. | 1 | 0 | 0 |
| `LadderHealthReason` · | tipo | Por QUÉ la celda tiene ese estado. Más fino que el color a propósito: una escalera plana, una que retrocede y una que no se puede medir se pintan igual de rojas pero NO son el mismo problema, y el coach necesita esa distinción en el texto. | 0 | 0 | 0 |
| `LadderHealthVerdict` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `LadderHealthInput` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `formatSpan` | función | Recorrido formateado para caber en una celda de ~60px: sin el cero de la izquierda y con dos decimales (`.38`, `−.05`, `0`). | 1 | 1 | 0 |
| `classifyLadderHealth` | función | El veredicto de una celda. El orden de las reglas importa: «no se puede medir» va ANTES que cualquier comparación numérica, y «retrocede» antes que «plana» para no esconder una escalera que baja dentro del saco de las que no se mueven. | 1 | 1 | 0 |
| `LadderRungMetrics` | interfaz | Un peldaño con sus métricas persistidas (`workouts`, migración 20260802121122). Todo nullable: una estructura no medible deja las nueve columnas en NULL a propósito (información honesta, no un cero falso). | 1 | 2 | 0 |
| `densityIsReliable` | función | ¿La DENSIDAD entró de verdad en la dureza de este peldaño? | 0 | 1 | 0 |
| `LadderCurvePoint` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `LadderCurve` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `buildLadderCurve` | función | Convierte los peldaños de una celda en la curva normalizada que pinta el SVG. Nunca lanza: una celda vacía devuelve la curva vacía. | 1 | 1 | 0 |

#### `lib/library/ladder-summary.ts`

Resumen legible de la escalera de una celda del catálogo.

<sub>219 líneas · 7 exports · llamantes: 4 de app, 3 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LadderStepText` | interfaz | Un peldaño tal y como lo sirve la rejilla (ver CatalogSheetRow.peldanos). | 0 | 1 | 0 |
| `LadderSummary` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `summarizeLadder` | función | Resume una escalera. Ignora peldaños con texto vacío (celdas a medio rellenar) para que no falseen ni el prefijo ni el conteo. | 2 | 3 | 0 |
| `ladderArcLine` | función | Línea de una sola fila para el modo COMPACTO: el arco de la escalera (primera → última cola). En una celda estrecha es lo que más informa: de dónde parte y a dónde llega. | 1 | 1 | 0 |
| `LadderRungSplit` | interfaz | Un peldaño repartido en tres trozos para pintarlo como el coach lo lee: **negrita lo que cambia, gris lo que no**. | 1 | 0 | 0 |
| `splitLadderRungs` | función | Reparte cada peldaño contra su VECINO en la escalera: el anterior, o el siguiente cuando es el primero (el peldaño 1 también tiene algo que enseñar). | 1 | 1 | 0 |
| `ladderTooltip` | función | Texto completo para el `title` del hover: un peldaño por línea. | 1 | 1 | 0 |

#### `lib/library/lectura-de-entreno.ts`

LA LECTURA DE UN ENTRENO ESCRITO, DICTADO O PEGADO — al instante y sin IA.

<sub>190 líneas · 6 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CLAVE_PEGADO_PARA_IMPORTAR` | const | Clave de `sessionStorage` con la que el panel le pasa al importador por lotes (`components/library/import-tp-grid.tsx`) un pegado con VARIOS entrenos. | 2 | 0 | 0 |
| `Entendida` · | tipo | Qué tal se ha entendido una parte. Tres estados, los mismos del lector. | 0 | 0 | 0 |
| `ParteLeida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `LecturaDeEntreno` | tipo | *sin documentar* | 1 | 0 | 0 |
| `leerEntreno` | función | Lee lo que hay en la caja. `disciplina` es la de la celda cuando se sabe: decide si un `200` desnudo son metros o segundos. | 2 | 1 | 0 |
| `piezasParaColgar` | función | Las partes que van a ser PIEZAS, agrupadas como se cuelgan del bloque: el calentamiento (preparación + activación, en su orden) y la vuelta a la calma. Cada bloque tiene UN hueco de cada (`default_warmup_session_id` / `default_cooldown_ses… | 1 | 1 | 0 |

#### `lib/library/matriz-celda.ts`

LA MATRIZ DE UNA CELDA, VISTA DESDE EL CATÁLOGO — el puente que faltaba.

<sub>2828 líneas · 34 exports · llamantes: 6 de app, 4 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PeldanoDeCelda` | interfaz | Un peldaño del catálogo, tal como sale de `workouts`. | 1 | 4 | 1 |
| `procedenciaDeCelda` | reexport de @/lib/library/procedencia-de-celda | *sin documentar* | 0 | 1 | 0 |
| `vozDeCelda` · | reexport de @/lib/library/procedencia-de-celda | *sin documentar* | 0 | 0 | 0 |
| `ProcedenciaDeCelda` · | reexport de @/lib/library/procedencia-de-celda | *sin documentar* | 0 | 0 | 0 |
| `ValorConProcedencia` | interfaz | Un número de doctrina CON de dónde sale. La procedencia no es cosmética: es lo que la pantalla enseña para que él pueda contradecirla. | 2 | 0 | 0 |
| `ParametrosDeMatriz` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ContencionDeLaCelda` · | interfaz | ¿CABE CADA PELDAÑO SUYO EN LA REJILLA? La pregunta del eje de filas, contada. | 0 | 0 | 0 |
| `MedidaDeSemilla` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `CoordenadaCasilla` | interfaz | Dónde cae una casilla en la rejilla: 1-indexado, como se lee en pantalla. | 2 | 0 | 0 |
| `PeldanoMedido` · | interfaz | Un peldaño suyo YA MEDIDO: lo justo que hace falta para buscarle casilla. | 0 | 0 | 0 |
| `MotivoSinCasilla` · | tipo | POR QUÉ un peldaño suyo se queda sin casilla. Es un código y no solo un texto porque una pantalla o un test que quiera separar los casos no debería tener que buscar una subcadena en castellano. | 0 | 0 | 0 |
| `PeldanoEnLaMatriz` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `HuecoUbicado` | interfaz | Una casilla en blanco, con su coordenada y su motivo ya redactado. | 1 | 0 | 0 |
| `MatrizCeldaOk` | interfaz | *sin documentar* | 3 | 2 | 0 |
| `EmpateDeSalida` | interfaz | Una pieza cuya salida empataba y la partió la app. Ver `empatesDeSalida`. | 1 | 0 | 0 |
| `MatrizCeldaNoMedible` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `MatrizCelda` | tipo | *sin documentar* | 2 | 0 | 0 |
| `EntradaMatrizCelda` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `COLUMNAS_POR_DEFECTO` | const | Columnas por defecto ADEMÁS de la base. Tres columnas (base + 2) es lo que usan los informes de eval y lo que cabe legible en un panel; no es doctrina. | 1 | 1 | 0 |
| `estructuraDePeldano` | función | La estructura de un peldaño. **Manda la GUARDADA**, y solo se reparsea el texto si no hay ninguna válida… o si la guardada no deja medir la zona. | 0 | 1 | 0 |
| `zonasAjenas` | función | LAS ZONAS QUE EL ENTRENO DECLARA Y QUE NO SON LA DE LA CELDA, ordenadas. | 0 | 1 | 0 |
| `VocabularioDeCelda` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `vocabularioDeCelda` | función | QUÉ PIEZAS ESCRIBE ÉL EN ESTA CELDA. Es la calibración de `minPiece` y `maxPiece`, medida en vez de elegida. | 0 | 1 | 0 |
| `unidadDeCelda` | función | LA UNIDAD DE UNA CELDA a partir de su semilla: `"m"`, `"s"` o `null` si no se deja medir. Puro y sin base de datos. | 1 | 1 | 0 |
| `celdaEnPuerto` | función | ¿Es una celda de PUERTO? Doctrina §2.1, bici Z4: «60' en puerto / 2' en llano — el contexto manda», y de eso depende cuál de los dos topes continuos aplica. | 0 | 1 | 0 |
| `anclasDeContinuidad` | función | LAS ANCLAS DEL EJE DE FILAS: la continuidad de cada peldaño suyo que se deja medir en la zona, en el orden en que los tiene la celda. | 0 | 1 | 0 |
| `bloquesDeEntreno` | función | EN CUANTOS BLOQUES QUEDA PARTIDO EL TRABAJO. 1 = de una tirada. | 0 | 1 | 0 |
| `recuperacionEntreBloques` | función | LA RECUPERACIÓN ENTRE BLOQUES de un entreno, en la unidad de la celda. Pura. | 0 | 1 | 0 |
| `medirPeldanos` | función | SUS PELDAÑOS MEDIDOS: volumen y continuidad de cada uno, con la MISMA llamada. | 1 | 1 | 0 |
| `granoDePieza` | función | EL GRANO: el máximo común divisor de las piezas que él escribe en esta celda. Una regla, sin ramas, sin constante por defecto. | 0 | 1 | 0 |
| `construirMatrizCelda` | función | Construye la matriz de una celda a partir de un entreno SUYO. Puro: ni base de datos, ni LLM, ni reloj — y sin ninguna constante de doctrina propia: los cuatro parámetros de la rejilla salen medidos de sus peldaños. | 1 | 4 | 1 |
| `ubicarSemilla` | función | *sin documentar* | 0 | 1 | 0 |
| `ubicarPeldanos` | función | CADA PELDAÑO SUYO EN SU CASILLA — o el motivo exacto de que no la tenga. | 1 | 1 | 0 |
| `casillasFueraDelVocabulario` | función | Las casillas con ALGUNA pieza que él no escribe en esta celda. Con el vocabulario vacío devuelve vacío: sin nada medido no se puede acusar a ninguna casilla de salirse de un vocabulario que no existe. | 0 | 1 | 0 |

#### `lib/library/nado-z6-ladder-law.ts`

Sin consumidor en producción a 2026-10-11: se conserva porque es doctrina medida (doctrina-escalera.md §2.1-§2.2 y la firma del molde N8–N10) que hoy solo aplica el test de `columna-nado-z6-mantenimiento.ts`; espera enchufe en quien genere o valide escaleras de nado Z6.

<sub>176 líneas · 7 exports · llamantes: 0 de app, 1 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `NADO_Z6_MAX_BOUT_M` · | const | Tope de tramo continuo en nado Z6 (doctrina §2.1). | 0 | 0 | 0 |
| `MAX_REPS` · | const | Tope de repeticiones de la ley dura (doctrina §2.2). | 0 | 0 | 0 |
| `LAST_LOW_RUNG` · | const | Último peldaño en el que mandan los 25s/50s antes del escalón. | 0 | 0 | 0 |
| `MeasuredRung` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `LadderInput` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `measureLadder` | función | Mide los diez peldaños de un nivel. Lanza en cuanto un texto no parsea limpio o no es medible en metros: una escalera a medio medir no se propone. | 0 | 1 | 0 |
| `checkLadderLaw` | función | Comprueba la ley sobre un nivel ya medido. Devuelve la lista de infracciones (vacía = escalera legal), para que quien llame decida si aborta o solo avisa. | 0 | 1 | 0 |

#### `lib/library/nombre-de-celda.ts`

¿EL NOMBRE GUARDADO DICE ALGO, O ES LA COORDENADA OTRA VEZ?

<sub>262 líneas · 7 exports · llamantes: 5 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `esNombreAutogenerado` | función | `Z4 · desarrollo_habilidad · N3` — la coordenada disfrazada de nombre. | 1 | 1 | 0 |
| `esNotacionCruda` | función | *sin documentar* | 0 | 1 | 0 |
| `nombreParaMostrar` | función | El nombre que se enseña, y si es de verdad suyo. | 5 | 1 | 0 |
| `rasgoDeLaSeriePrincipal` | función | EL RASGO DE LA SERIE PRINCIPAL, en su vocabulario: `continuo`, `series de 400`, `series de 5'`, `escalera 100-200-50`, `rampa`. | 0 | 1 | 0 |
| `rasgoDeLaEscalera` | función | EL RASGO DE UNA ESCALERA ENTERA — o nada. | 1 | 1 | 0 |
| `CoordenadaDelBloque` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `tituloDeCoordenada` | función | El título compuesto: `Carrera series de 400 en Z3 para activar y recuperar`. | 1 | 1 | 0 |

#### `lib/library/peldanos-de-la-zona.ts`

SUS PELDAÑOS DE UNA ZONA ENTERA — el respaldo cuando una celda no da muestras.

<sub>106 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TOPE_PELDANOS_DE_ZONA` · | const | Cuántos peldaños como mucho se traen. No hace falta la zona entera para medir un reparto de tres categorías: con 200 la resolución es del 0,5%, muy por debajo de la cola del 14% que hay que conservar. El tope existe para que una zona muy p… | 0 | 0 | 0 |
| `PeldanosDeLaZona` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `leerPeldanosDeLaZona` | función | Los peldaños que él escribe en una (disciplina, zona), de cualquier objetivo y cualquier nivel, EXCLUYENDO el bloque de la celda que se está mirando — incluirlo sería contar dos veces lo que ya se ha medido y contarlo como si fuera respald… | 1 | 0 | 0 |

#### `lib/library/peldanos-de-una-pieza.ts`

CÓMO SE SIRVE UNA PIEZA EN CADA PELDAÑO — y por qué la respuesta cabe en una o dos filas, no en diez.

<sub>327 líneas · 8 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PeldanoDeFamilia` | interfaz | Un peldaño de una familia, tal y como lo necesita el cálculo. | 0 | 1 | 0 |
| `SerieDeLaPieza` | interfaz | Una serie de la pieza. Misma forma que `session_segments`, en su orden. | 0 | 1 | 0 |
| `SerieServidaEnTramo` · | interfaz | Una serie tal y como se SIRVE en este tramo. | 0 | 0 | 0 |
| `TramoDePeldanos` | interfaz | Un TRAMO de peldaños que se sirven EXACTAMENTE IGUAL. | 1 | 0 | 0 |
| `tramosDeUnaPieza` | función | Los tramos en los que una pieza se sirve igual a lo largo de los peldaños de una familia. | 1 | 1 | 0 |
| `EncajeEnLaBanda` · | tipo | Dónde cae una pieza respecto de la banda de doctrina de su disciplina. | 0 | 0 | 0 |
| `encajeEnLaBanda` | función | ¿Cabría esta pieza, si algún bloque la usara? | 1 | 1 | 0 |
| `etiquetaDeTramo` | función | Cómo se nombra un tramo en pantalla, con SU palabra: `N7`, `N1–N6`. | 1 | 1 | 0 |

#### `lib/library/piece-detection.ts`

Pure helpers for classifying library pieces (warmup / main_block / cooldown) and for inferring auto-tags from their structure + kind.

<sub>256 líneas · 5 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PieceKind` | tipo | *sin documentar* | 1 | 0 | 0 |
| `IntervalBlock` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `WorkoutStructure` | interfaz | *sin documentar* | 2 | 1 | 0 |
| `TagCode` · | tipo | All valid tag codes used across the system. | 0 | 0 | 0 |
| `inferPieceTags` | función | Given a piece kind and its workout structure, returns a deduplicated array of tag codes that should be auto-applied to the piece. | 2 | 1 | 0 |

#### `lib/library/piece-provenance.ts`

DE DÓNDE VIENE UNA PIEZA — leído de `workout_sessions.notes`.

<sub>163 líneas · 4 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PieceProvenanceKind` · | tipo | - `historico` — SUYO ENTERO: el calentamiento tal cual lo escribió, sacado de su histórico de TrainingPeaks. - `compuesto` — NO lo escribió él: series REALES suyas combinadas por una migración. La distinción que el entrenador pidió que se… | 0 | 0 | 0 |
| `COPY_MARKER_PREFIX` · | const | Marcador que planta `duplicatePiece` (app/(app)/library/piece-actions.ts). Formato: `copia-de-&lt;8 hex del id original>-&lt;yyyymmdd>`. | 0 | 0 | 0 |
| `PieceProvenance` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `readPieceProvenance` | función | Lee la procedencia de una pieza a partir de su `notes`. | 2 | 1 | 0 |

#### `lib/library/piece-queries.ts`

*Sin docblock de cabecera.*

<sub>509 líneas · 12 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PieceKindCode` · | tipo | Valores del CHECK `workout_sessions_piece_kind_check`. | 0 | 0 | 0 |
| `SegmentKindCode` · | tipo | Valores del CHECK `session_segments_segment_kind_check`. | 0 | 0 | 0 |
| `PIECE_KIND_LABELS` | const | *sin documentar* | 1 | 0 | 0 |
| `SEGMENT_KIND_LABELS` | const | *sin documentar* | 1 | 0 | 0 |
| `asPieceKind` | función | *sin documentar* | 0 | 1 | 0 |
| `asSegmentKind` | función | *sin documentar* | 0 | 1 | 0 |
| `PieceSeries` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PieceDetail` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `fetchPieceDetail` | función | Carga una pieza con TODAS sus series, en orden. Devuelve `null` cuando no existe o RLS no la deja ver (la page llama a `notFound()`). | 1 | 1 | 0 |
| `BloqueQueUsaLaPieza` · | interfaz | Un bloque que usa la pieza, con lo que hace falta para calcular su ajuste. | 0 | 0 | 0 |
| `FamiliaQueUsaLaPieza` · | interfaz | Los peldaños de UNA familia que usan esta pieza. | 0 | 0 | 0 |
| `fetchFamiliasQueUsanLaPieza` | función | DE QUÉ FAMILIAS CUELGA UNA PIEZA, con sus peldaños — para poder enseñar en la ficha cómo se sirve en cada nivel. | 1 | 0 | 0 |

#### `lib/library/piece-series-order.ts`

EL ORDEN DE LAS SERIES DE UNA PIEZA — doctrina MEDIDA, no elegida.

<sub>131 líneas · 9 exports · llamantes: 13 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SWIM_ROLES` | const | Valores admitidos por `session_segments.swim_role` (CHECK en BD). | 5 | 1 | 0 |
| `SwimRole` | tipo | *sin documentar* | 6 | 1 | 0 |
| `isSwimRole` | función | *sin documentar* | 4 | 1 | 0 |
| `SWIM_ROLE_LABELS` | const | Etiquetas en el idioma del entrenador. `warmup` es "preparación" y `preset` es "activación" — así se sembraron los 190 segmentos y así lo dice él. | 6 | 1 | 0 |
| `ACTIVATION_ROLE` | const | El rol que marca activación. Constante nombrada: `preset` no se lee solo. | 4 | 0 | 0 |
| `SeriesOrderInput` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `SeriesOrderWarningCode` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SeriesOrderWarning` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `checkSeriesOrder` | función | Comprueba el orden contra su doctrina medida. Devuelve avisos; NUNCA es un veto. Lista vacía = el orden es el suyo. | 5 | 1 | 0 |

#### `lib/library/procedencia-de-celda.ts`

DE QUIÉN ES EL MATERIAL DE UNA CELDA, y cómo se le habla en consecuencia.

<sub>117 líneas · 4 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ProcedenciaDeCelda` | interfaz | Cuántos de los peldaños que alimentan una rejilla los escribió él. | 1 | 0 | 0 |
| `procedenciaDeCelda` | función | El censo de procedencia de una lista de peldaños. Puro. | 2 | 0 | 0 |
| `vozDeCelda` | función | SEGUNDA PERSONA SOLO CUANDO TODO EL MATERIAL ES SUYO. | 2 | 0 | 0 |
| `tituloDeLosPeldanos` | función | EL TITULAR DE LA SECCIÓN DE PELDAÑOS, según de quién sea el material. | 1 | 1 | 0 |

#### `lib/library/progresiones-de-celda.ts`

UNA PROGRESIÓN SUYA: varias celdas puestas en el orden en que las pinchó.

<sub>360 líneas · 15 exports · llamantes: 6 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PasoDeProgresion` | interfaz | Un peldaño encadenado, ya resuelto para pintarlo. | 3 | 1 | 0 |
| `MarcaDeReloj` · | interfaz | Una marca de tiempo suya, tal como la escribe. | 0 | 0 | 0 |
| `marcasDeReloj` | función | Las marcas de reloj de un entreno suyo, en el orden en que las escribe. | 0 | 1 | 0 |
| `relojVisible` | función | LO QUE SE ESCRIBE EN EL CHIP: su reloj, tal como lo escribe él. | 0 | 1 | 0 |
| `SaltoDeVolumen` | interfaz | Cómo se mueve el VOLUMEN de un paso al siguiente. | 1 | 0 | 0 |
| `SaltoDeReloj` | interfaz | Hacia dónde va el RELOJ de un paso al siguiente. | 1 | 0 | 0 |
| `saltoDeVolumen` | función | `750 → 900` es `+150 m`; `900 → 1.800` es `×2`. Sus dos maneras de decirlo, y la segunda solo cuando el múltiplo es limpio: un `×1,9` no lo dice nadie. | 0 | 1 | 0 |
| `saltoDeReloj` | función | APRIETA o DEVUELVE, y solo cuando se puede decir. | 0 | 1 | 0 |
| `LecturaDeProgresion` · | interfaz | Los dos carriles de una cadena: N pasos → N−1 transiciones en cada uno. | 0 | 0 | 0 |
| `leerProgresion` | función | *sin documentar* | 2 | 1 | 0 |
| `EslabonEnConstruccion` | interfaz | Un eslabón mientras él lo está pinchando. Es lo que la rejilla sabe de una casilla suya: el entreno, dónde cayó y qué pone. | 4 | 1 | 0 |
| `alternarEslabon` | función | VOLVER A PINCHAR LA MISMA CASILLA LA QUITA, y renumera. Es el gesto de deshacer que él espera de un modo en el que se pincha: si añadir es un clic, quitar tiene que ser el mismo clic. | 1 | 1 | 0 |
| `moverEslabon` | función | Mover un chip de sitio: reordenar sin volver a empezar. | 1 | 1 | 0 |
| `ordenDe` | función | El orden (1-indexado) de un entreno en la cadena, o `null` si no está. | 0 | 1 | 0 |
| `nombrePorDefecto` | función | UN NOMBRE POR DEFECTO QUE NO MIENTE. | 1 | 1 | 0 |

#### `lib/library/propagate-family.ts`

Motor de propagación de familia (F2).

<sub>1186 líneas · 15 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PropagateFamilyOptions` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PropagateFamilyErrorCode` · | tipo | Códigos de error accionables. Permiten que la UI distinga un fallo genérico (reintentar) de una condición que el coach puede resolver. | 0 | 0 | 0 |
| `MeasuredZoneTier` · | tipo | Tiers de zona con tabla de escalado MEDIDA (no heurística) en `defaultScalingRule`. | 0 | 0 | 0 |
| `DefaultRuleProposal` | interfaz | Propuesta de escalado DEFAULT (determinista), calculada en modo DRY-RUN: esta función NUNCA la persiste ni la usa para escribir — solo la calcula y la adjunta al resultado para que un caller la muestre al coach como punto de partida editab… | 1 | 0 | 0 |
| `DefaultRuleProposalBlockedReason` | tipo | Motivo por el que una familia NO recibe propuesta default. Cada código es un GATE deliberado (ver `DefaultRuleProposal`), no un fallo técnico: el caller lo traduce a lenguaje de coach en vez de pintarlo como error. | 1 | 0 | 0 |
| `DefaultRuleProposalOutcome` · | tipo | Resultado del dry-run: propuesta revisable, o el gate exacto que la impide. | 0 | 0 | 0 |
| `DefaultRuleProposalParams` · | interfaz | Entrada de `evaluateDefaultRuleProposal` (lo que el caller debe haber leído ya). | 0 | 0 | 0 |
| `NotacionDesfasada` · | interfaz | Peldaño derivado que se queda con una notación que ya NO describe su estructura — y que la propagación deja tal cual porque el texto es del entrenador y no se reescribe (ver "LA NOTACIÓN ES SUYA" en el paso 5e). | 0 | 0 | 0 |
| `PropagateFamilyResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `NO_SCALING_RULE_MESSAGE` · | const | Mensaje único para el caso "familia sin regla de escalado calibrada". Se expone para que la UI pueda mostrarlo tal cual (y para los tests). | 0 | 0 | 0 |
| `evaluateDefaultRuleProposal` | función | Calcula (DRY-RUN, sin escribir nada) la propuesta de escalado default para una familia sin `scaling_rule`, gateada por fiabilidad — ver `DefaultRuleProposal`. | 1 | 0 | 0 |
| `PendingPeldanoDeletion` · | interfaz | Un peldaño derivado que `propagateFamily` BORRARÍA (paso 5d) si corriera ahora. | 0 | 0 | 0 |
| `PropagationDeletionPreview` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `previewPropagationDeletions` | función | DRY-RUN de solo lectura (CERO escrituras): calcula EXACTAMENTE qué peldaños borraría `propagateFamily` en su paso 5d si se ejecutara ahora mismo con este ancla — para que un caller (el diálogo "Adaptar a todos los niveles") pueda ENSEÑAR l… | 1 | 1 | 0 |
| `propagateFamily` | función | Propaga la familia identificada por `familyId`, derivando los niveles ≠ ancla desde la semilla (`opts.anchorLevel`, default 10). | 2 | 1 | 0 |

#### `lib/library/queries.ts`

*Sin docblock de cabecera.*

<sub>1427 líneas · 39 exports · llamantes: 14 de app, 9 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DisciplineCode` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `ZoneCode` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `LibraryCatalog` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `SessionCardData` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `SessionsByDiscipline` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `TemplateCardData` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `TemplatesByDiscipline` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `SidebarTipo` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `SidebarDisc` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `LadderDisc` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `LibraryNav` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `BlockAxisFilters` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `ObjectiveCode` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `StructureStatus` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `SessionSegmentSummary` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `VALID_ZONE_CODES` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `OBJECTIVE_CODES` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `DEFAULT_TIPO` · | const | *sin documentar* | 0 | 0 | 0 |
| `DEFAULT_DISC` · | const | *sin documentar* | 0 | 0 | 0 |
| `createStaticClient` | función | *sin documentar* | 1 | 0 | 0 |
| `parseLibraryNav` | función | *sin documentar* | 1 | 0 | 0 |
| `fetchLibraryCatalog` | const | Fetches the catalogue rows needed to render the filters. Tiny tables. Memoizado con React.cache para deduplicar por request. | 1 | 0 | 0 |
| `SHARED_MULTIDISC_CODES` | const | Disciplinas que COMPARTEN las piezas multidisciplina (discipline_id IS NULL). Decisión (docs/specs/entrenos-complejos/arco-calentamientos.md): el nado (`natacion`) NO comparte — su calentamiento es propio y varía por IA. Bici (`ciclismo`)… | 0 | 1 | 0 |
| `shouldIncludeMultidisciplinePieces` | función | ¿Deben incluirse las piezas MULTIDISCIPLINA (discipline_id IS NULL) para este filtro de disciplinas? Sin filtro (biblioteca completa) → sí, para que sean visibles. Con filtro → solo si alguna de las pedidas comparte (bici/carrera). | 0 | 1 | 0 |
| `leerTodasLasPaginas` | función | Recorre una consulta entera con `.range()`. | 5 | 0 | 0 |
| `getWarmupOrCooldownTemplatesRaw` | función | *sin documentar* | 0 | 1 | 0 |
| `CatalogoDeCalentamientos` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `getPiezasDeCalentamiento` | función | Las piezas de calentamiento (o de vuelta a la calma) con SUS SERIES. | 1 | 1 | 0 |
| `RawSegmentJoinRow` | interfaz | Fila cruda del nested select session_segments -> workouts -> workout_blocks -> zones (ver el comentario dentro de `getUserSessionsRaw` sobre por qué está acotado a estos campos y no al resto del bloque). | 1 | 0 | 0 |
| `mapSegmentSummary` | función | Adapta la fila cruda al contrato `SessionSegmentSummary` (definido en lib/periodization/queries.ts, reusado vía lib/library/types.ts) que consume `SessionBlocksSummary` sin modificarlo. Los campos del bloque que ese componente no pinta (ob… | 1 | 0 | 0 |
| `esPieza` · | función | ¿Esta fila de `workout_sessions` es una PIEZA (calentamiento / vuelta a la calma) y no una sesión? | 0 | 0 | 0 |
| `getUserSessionsRaw` · | función | Lista las sesiones compuestas (`kind='session'`) del usuario actual. Excluye las sesiones que el dialog crea como "calentamiento/suave personalizado" (heurística: sesión con 1 único segmento warmup\|cooldown) — esas aparecen en sus respecti… | 0 | 0 | 0 |
| `getUserSessions` | función | *sin documentar* | 1 | 0 | 0 |
| `CatalogPeldano` | interfaz | Un peldaño de una celda, con las métricas de dureza YA medidas y persistidas (migración 20260802121122). Todas nullable: una estructura no medible deja las columnas en NULL a propósito — información honesta, no un cero falso. Las consume l… | 1 | 0 | 0 |
| `CatalogColgada` | interfaz | Alternativa COLGADA de una celda (migración 20260804193000): un workout con `variation_index NULL` que cuelga de su peldaño semilla (`parent_workout_id`). No es un peldaño — la espina sigue siendo de 10 — y por eso NO viaja en `peldanos`:… | 1 | 0 | 0 |
| `CatalogSheetRow` | interfaz | One row of data per workout_block for the catalog sheet view. Columns of the sheet are pivoted from (zone × parent_code × obj_code). | 4 | 6 | 0 |
| `CatalogSheetResult` · | interfaz | Resultado de `getCatalogSheet`/`getCatalogSheetRaw`. Regla 2 (audit/errores-tragados-como-vacio, engram proyecto entrenos-online): la hoja del catálogo DECORA una pantalla que ya existe (`/library?type=block`) — un fallo de lectura no debe… | 0 | 0 | 0 |
| `getCatalogSheetRaw` | función | *sin documentar* | 0 | 2 | 0 |
| `getCatalogSheet` | función | Returns all blocks for a discipline, shaped for the catalog sheet (hoja). Cached with `library:blocks:{userId}` — busted by any block mutation. Always requires cookieList for RLS-safe cookie injection. | 4 | 0 | 0 |

#### `lib/library/rehacer-maquina.ts`

REHACER LOS PELDAÑOS DE MÁQUINA de una celda desde su peldaño de arriba (P7 de `docs/specs/rejilla-derivada/propuesta.md`, §5).

<sub>139 líneas · 7 exports · llamantes: 1 de app, 1 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ResultadoPlanRehacer` | tipo | *sin documentar* | 1 | 0 | 0 |
| `previsualizarRehacer` | función | La vista previa: qué se rehace, qué está en uso y qué espera. No escribe nada. | 1 | 1 | 0 |
| `RehacerHecho` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ResultadoRehacer` | tipo | *sin documentar* | 1 | 0 | 0 |
| `rehacerMaquina` | función | Rehace en su sitio los peldaños de máquina pedidos (`workoutIds`; sin ellos, todos los que la vista previa daría por «rehacer»). Vuelve a calcular el plan en el momento de escribir: lo que se escribe es lo de ahora, no lo de la vista previ… | 1 | 1 | 0 |
| `deshacerRehacerSchema` | const | El «Deshacer» de rehacer, tal como vuelve del cliente. | 1 | 0 | 0 |
| `deshacerRehacer` | función | *sin documentar* | 1 | 1 | 0 |

#### `lib/library/reparto-calentamientos.ts`

EL REPARTO — a qué bloque le toca cada pieza del catálogo.

<sub>565 líneas · 14 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TipoDePieza` | tipo | Las dos piezas que cuelgan de un bloque. Alias del tipo de la doctrina. | 2 | 0 | 0 |
| `DisciplinaReparto` | tipo | Disciplinas con doctrina de calentamiento medida. Alias del tipo de la doctrina. | 2 | 0 | 0 |
| `BloqueDelReparto` | interfaz | Un bloque al que le falta pieza (o le sobra la genérica). | 1 | 1 | 0 |
| `SerieDelReparto` · | interfaz | Una serie de una pieza, con lo justo para poder ajustarla al peldaño. | 0 | 0 | 0 |
| `PiezaDelReparto` | interfaz | Una pieza del catálogo, ya agregada desde sus series. | 1 | 1 | 0 |
| `MotivoDelReparto` · | tipo | Por qué esta pieza y no otra. Se pinta tal cual: son frases, no códigos. | 0 | 0 | 0 |
| `SinPropuesta` · | tipo | Por qué este bloque se queda sin propuesta. | 0 | 0 | 0 |
| `CandidataDelReparto` · | interfaz | Una candidata, lista para pintar en el desplegable de la fila. | 0 | 0 | 0 |
| `FilaDelReparto` | interfaz | Una fila del reparto: un bloque y la pieza que se le propone. | 2 | 0 | 0 |
| `EntradaDelReparto` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `configDelBloque` | función | Config que le toca a un bloque concreto — la que se le pasa al AJUSTE. | 0 | 1 | 0 |
| `zonaQueJuzga` · | función | Qué zona se le pasa al valorador — y por qué en la vuelta a la calma es NINGUNA. | 0 | 0 | 0 |
| `proponerReparto` | función | Propone qué pieza le toca a cada bloque. PURA — no escribe nada. | 1 | 1 | 0 |
| `resumenDelReparto` | función | Cuántos bloques cambiarían de verdad si se aceptara la propuesta entera. | 1 | 1 | 0 |

#### `lib/library/reparto-queries.ts`

LAS LECTURAS DEL REPARTO — de la base de datos a la entrada del motor puro.

<sub>302 líneas · 3 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `RepartoCargado` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `CargarRepartoParams` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `cargarReparto` | función | Lee bloques y piezas, y devuelve la propuesta de reparto ya hecha. | 2 | 1 | 0 |

#### `lib/library/resolve-or-create-family.ts`

Helper server-only: resuelve (o crea) la workout_families para una coordenada (discipline × zone × objective × owner) y vincula el bloque N10 como canonical_block_id.

<sub>117 líneas · 3 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ResolveFamilyParams` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ResolveFamilyResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `resolveOrCreateFamily` | función | Upsert de la fila `workout_families` para la coordenada dada. | 1 | 1 | 0 |

#### `lib/library/ritmo-de-celda.ts`

EL RITMO DE LA ZONA PARA EL NIVEL DE UNA CELDA, en segundos por 100 m.

<sub>100 líneas · 2 exports · llamantes: 3 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ClienteDeLectura` | tipo | El cliente de servidor de la casa, ya resuelto. Se pide el tipo y no una interfaz propia: una estructural más laxa se desincronizaría del cliente de verdad en silencio, que es justo lo que este fichero existe para evitar. | 2 | 0 | 0 |
| `ritmoDeZonaParaCelda` | función | Ritmo de la zona (s/100 m) para el nivel de la celda, o `null` con el motivo en el log. Solo natación: el piso de descanso es de natación, y sin piso el ritmo no comprueba nada. Y `z4_pace_seconds` NO está en la misma unidad en las tres di… | 1 | 0 | 0 |

#### `lib/library/structured-coverage-note.ts`

Nota corta y honesta de "esto NO cruzará estructurado por NUESTRA vía actual", derivada de la MISMA predicción `.zwo` que ya usa el export (`lib/workouts/zwo.ts` vía `workoutStructureToZwo`/`assignmentZwo`) — no una segunda heurística. La diferencia es DÓNDE se muestra: hoy el coach solo lo descubre al exportar (`assignment-detail-sheet.tsx`); esta función deja la misma información lista para pin…

<sub>58 líneas · 1 export · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `structuredCoverageNote` | función | *sin documentar* | 2 | 1 | 0 |

#### `lib/library/sustituir-peldano.ts`

SUSTITUIR UN PELDAÑO DE MÁQUINA EN SU SITIO, guardando antes lo que había.

<sub>231 líneas · 11 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `FALTA_MIGRACION_SUSTITUIDOS` | const | *sin documentar* | 0 | 1 | 0 |
| `comprobarArchivo` | función | ¿Está la tabla del archivo? Antes de escribir NADA. | 1 | 0 | 0 |
| `peldanosEnUso` | función | Los peldaños de `ids` que alguna sesión puesta referencia («en uso»). | 2 | 0 | 0 |
| `CeldaDeLaSustitucion` · | interfaz | La coordenada de la celda (disciplina × zona × objetivo). | 0 | 0 | 0 |
| `Sustituible` · | interfaz | Lo que se sustituye: el peldaño de máquina que ocupa el sitio. | 0 | 0 | 0 |
| `Sustitucion` | interfaz | Una sustitución hecha: lo escrito (con su foto para deshacer) y la fila del archivo. | 2 | 0 | 0 |
| `ResultadoSustitucion` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `sustituirEnSuSitio` | función | Sustituye UN peldaño de máquina en su sitio. Comprueba de nuevo, en el momento de escribir, que sigue siendo de máquina y que no está en uso (lo que enseñó la vista previa puede haber cambiado). Si escribir falla después de archivar, borra… | 2 | 1 | 0 |
| `deshacerSustituciones` | función | Deshace sustituciones en orden inverso: el texto de antes vuelve y su fila del archivo se borra. | 2 | 1 | 0 |
| `peldanoEscritoSchema` | const | Un `PeldanoEscrito` tal como sale de `escribirPeldanoCore` (mismo esquema que «Escribir un entreno»). | 1 | 0 | 0 |
| `sustitucionSchema` | const | *sin documentar* | 2 | 0 | 0 |

#### `lib/library/tiempo-de-la-sesion.ts`

EN CUÁNTO TIEMPO SE LE QUEDA LA SESIÓN — calentamiento + principal + vuelta.

<sub>549 líneas · 14 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `formatSessionDuration` | reexport de @/lib/sessions/duration | El formateador del total. NO se escribe uno nuevo: `lib/sessions/duration.ts` ya tiene el que pinta la pantalla («49 min», «1 h 5 min», «—» si no hay). Se reexporta para que quien pinte el tiempo lo importe de un solo sitio. | 1 | 0 | 0 |
| `DisciplinaDelTiempo` · | tipo | Qué disciplina, y por tanto en qué unidad va el ritmo. | 0 | 0 | 0 |
| `METROS_DE_LA_UNIDAD` | const | Metros que cubre UNA unidad de ritmo de cada disciplina: natación → 100 m (el ritmo va en segundos por 100 m) carrera → 1.000 m (segundos por km) ciclismo → `null`: el umbral de bici son VATIOS (W/kg). De unos vatios y unos metros no sale… | 0 | 1 | 0 |
| `BandaDeZona` | interfaz | Banda de una zona tal y como vive en `zone_definitions`: fracción de la VELOCIDAD umbral (no del tiempo), que es lo que espera `computePaceZone`. | 1 | 0 | 0 |
| `RitmoDelNivel` | interfaz | El ritmo del NIVEL, con su procedencia dicha. | 0 | 1 | 0 |
| `ritmoDelNivelDesdeUmbral` | función | Construye el ritmo del nivel a partir del umbral YA RESUELTO (este módulo no lee la BD) y de las bandas de `zone_definitions`. | 1 | 1 | 0 |
| `MotivoSinTiempo` · | tipo | Por qué no se puede dar el total. Cada motivo se pinta tal cual (vía `porQueNoHayTotal`): son razones para enseñar, no códigos internos. | 0 | 0 | 0 |
| `TiempoDeUnaParte` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `tiempoDeLaEstructura` | función | El tiempo de UNA estructura (un calentamiento, un principal, una vuelta). | 0 | 1 | 0 |
| `ClaveDeParte` | tipo | Las tres partes de una sesión, en el orden en que se hacen. | 2 | 0 | 0 |
| `CLAVES_DE_PARTE` | const | Las tres, en orden. Fuente única del orden de lectura. | 1 | 0 | 0 |
| `ParteDeLaSesion` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `TiempoDeLaSesion` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `tiempoDeLaSesion` | función | El tiempo de la SESIÓN entera: calentamiento + principal + vuelta a la calma. | 1 | 1 | 0 |

#### `lib/library/titulo-de-calentamiento.ts`

EL TÍTULO DE UN CALENTAMIENTO — un NOMBRE, no una descripción.

<sub>443 líneas · 5 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SerieParaTitular` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `PiezaParaTitular` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `TituloSemantico` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `tituloSemanticoDeCalentamiento` | función | Compone un NOMBRE a partir de lo que la pieza hace. | 1 | 1 | 0 |
| `trabajaTecnica` | función | ¿Esta pieza trabaja técnica? | 1 | 1 | 0 |

#### `lib/library/tope-espina.ts`

EL TOPE DE LA ESPINA — cuántos peldaños caben en un nivel. Módulo hoja.

<sub>48 líneas · 3 exports · llamantes: 8 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TOPE_ESPINA` | const | CUÁNTOS PELDAÑOS CABEN EN UNA CELDA. **Diez, y lo impone la base de datos.** | 5 | 2 | 0 |
| `PROCEDENCIA_TOPE_ESPINA` | const | De dónde sale el tope, para que la pantalla lo pueda enseñar y él contradecirlo. | 6 | 1 | 0 |
| `plazasLibres` | función | Sitios libres en la espina de una celda. Nunca negativo. | 4 | 1 | 0 |

#### `lib/library/transitions-queries.ts`

*Sin docblock de cabecera.*

<sub>214 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TransitionsResult` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `getTransitionSessionsRaw` · | función | *sin documentar* | 0 | 0 | 0 |
| `getTransitionSessions` | función | *sin documentar* | 1 | 0 | 0 |

#### `lib/library/types.ts`

Tipos y constantes puros de la biblioteca de entrenamientos.

<sub>237 líneas · 21 exports · llamantes: 21 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `StructureStatus` | reexport (barril) | *sin documentar* | 1 | 0 | 0 |
| `SessionSegmentSummary` | reexport (barril) | *sin documentar* | 1 | 0 | 0 |
| `DisciplineCode` | tipo | NOTA: este `DisciplineCode` es LOCAL a la biblioteca (grupos de calentamiento/cooldown/sesión, `TemplatesByDiscipline`/`SessionsByDiscipline` más abajo). NO es el mismo tipo que `lib/workouts/parser.ts` o `lib/workouts/trainingpeaks-format… | 2 | 0 | 0 |
| `ZoneCode` | tipo | *sin documentar* | 5 | 0 | 0 |
| `TemplateCardData` | interfaz | Card minimalista para una plantilla / segmento de warmup-cooldown. | 1 | 0 | 0 |
| `SessionCardData` | interfaz | Card para una sesión compuesta del usuario. | 2 | 0 | 0 |
| `TemplatesByDiscipline` | interfaz | Plantillas / sesiones agrupadas por disciplina, mismo shape que workouts. | 1 | 0 | 0 |
| `SessionsByDiscipline` | interfaz | *sin documentar* | 2 | 1 | 0 |
| `TransitionCardData` | interfaz | Card para una TRANSICIÓN (brick): sesión con ≥1 segmento `segment_kind='transition'` (docs/specs/biblioteca-transiciones/design.md). Sin agrupación por disciplina — una transición combina dos, el filtro mono-disciplina de Natación/Bici/Car… | 2 | 1 | 0 |
| `LibraryCatalog` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `SidebarTipo` | tipo | *sin documentar* | 2 | 0 | 0 |
| `SidebarDisc` | tipo | Disciplinas de la barra lateral de Biblioteca. "gimnasio" se sumó 2026-08-11 (decisión del entrenador: "gimnasio es disciplina de verdad, le falta la superficie") — pero NO tiene escalera de niveles (zona × objetivo × 10 peldaños) como las… | 2 | 0 | 0 |
| `LadderDisc` | tipo | `SidebarDisc` MENOS "gimnasio" — las disciplinas con escalera de niveles. Úsalo en cualquier componente/función que hable de zona, objetivo, nivel o notación de pasos (CatalogMap, CatalogSheet, CellLevelsScreen, la ruta `/library/celda/...… | 8 | 0 | 0 |
| `LADDER_DISCS` | const | *sin documentar* | 2 | 0 | 0 |
| `VALID_ZONE_CODES` | const | *sin documentar* | 4 | 0 | 0 |
| `OBJECTIVE_CODES` | const | *sin documentar* | 1 | 0 | 0 |
| `ObjectiveCode` | tipo | *sin documentar* | 1 | 0 | 0 |
| `OBJECTIVE_LABELS` · | const | *sin documentar* | 0 | 0 | 0 |
| `objectiveLabel` | función | Nombre legible de un objetivo, para cualquier sitio que reciba el CÓDIGO. | 3 | 0 | 0 |
| `BlockAxisFilters` | interfaz | Filters specific to the block browsing path (type=block). | 1 | 0 | 0 |
| `LibraryNav` | interfaz | *sin documentar* | 1 | 0 | 0 |

#### `lib/library/variation-cache.ts`

Cache de variaciones de workout_blocks.

<sub>144 líneas · 2 exports · llamantes: 3 de app, 0 de test, 0 de script · importado dinámicamente</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GenerateVariationsResult` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `generateAllVariations` | función | Genera las variaciones de un block para todos los niveles (1..10) y todas las semanas del mesociclo definido en `progression_rules.weeks`. | 2 | 0 | 0 |

#### `lib/library/version-lineage.ts`

PROCEDENCIA y linaje de las variaciones de una pieza (`workout_block`).

<sub>257 líneas · 14 exports · llamantes: 20 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WORKOUT_SOURCES` | const | Los siete orígenes posibles de una fila de `workouts`. Espeja el CHECK `workouts_source_check` (migración 20260813162447_workouts_source_vocabulario.sql). Si añades un valor aquí, añádelo también allí — y al revés. | 0 | 1 | 0 |
| `WorkoutSource` | tipo | *sin documentar* | 5 | 0 | 0 |
| `SourceFamily` | tipo | Familias con las que se agrupa la procedencia de un vistazo. | 1 | 0 | 0 |
| `SOURCE_FAMILY` | const | *sin documentar* | 1 | 1 | 0 |
| `esDelEntrenador` | función | ¿ES DEL ENTRENADOR? — LA ÚNICA definición de «suyo» de toda la app. | 14 | 2 | 0 |
| `esDeMaquina` | función | ¿Es de máquina? Exactamente lo que NO es del entrenador (`esDelEntrenador`): generado, compuesto, aprobado sin escribirlo, o sin origen. Es la marca «máquina» del selector de peldaños, lo que la progresión automática NO recorre y lo que un… | 3 | 1 | 0 |
| `LineageBadgeVariant` · | tipo | Variante visual del Badge del repo (components/ui/badge.tsx). | 0 | 0 | 0 |
| `LineageBadge` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `LineageInput` | interfaz | Datos mínimos de un workout para calcular su linaje. | 0 | 1 | 0 |
| `ResolvedLineage` | interfaz | Linaje resuelto de una variación, listo para pintar. | 1 | 0 | 0 |
| `asWorkoutSource` | función | Normaliza un valor crudo de `source` a un origen del vocabulario, traduciendo los valores heredados. NULL/desconocido → `unknown`, que es un origen de pleno derecho: «no lo sé» se pinta, no se esconde. | 3 | 1 | 0 |
| `badgeForSource` | función | Mapea un `source` a su badge de origen. Siempre devuelve uno. | 0 | 1 | 0 |
| `resolveLineages` | función | Calcula el linaje de cada variación a partir de la lista completa de workouts de la pieza. Resuelve el `variation_index` del padre vía lookup por `parent_workout_id`. | 1 | 1 | 0 |
| `hasVersionLineage` | función | True cuando la pieza tiene algún linaje que merezca una sección propia: algo que NO escribió el entrenador, o alguna variación derivada de otra. | 0 | 1 | 0 |

#### `lib/library/vetos-de-forma.ts`

LAS FORMAS QUE ÉL HA RECHAZADO — el veto que sobrevive a cerrar la pantalla.

<sub>125 líneas · 7 exports · llamantes: 2 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TABLA_VETOS` · | const | El nombre de la tabla, una vez y en un sitio. | 0 | 0 | 0 |
| `VetoDeForma` | interfaz | Una forma vetada, tal como se guarda. | 1 | 0 | 0 |
| `VetosDeLaCelda` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `vetosDeLaCelda` | función | Las formas que él ha rechazado en esta coordenada. | 1 | 0 | 0 |
| `ResultadoDeVeto` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `vetarForma` | función | VETA una forma en toda la coordenada. Idempotente: vetar dos veces la misma forma es vetarla una vez (lo garantiza el UNIQUE, no una lectura previa). | 1 | 0 | 0 |
| `quitarVeto` ⚠️ | función | Quita un veto. Para que rechazar se pueda deshacer. | 0 | 0 | 0 |

#### `lib/library/warmup-checks.ts`

LA DOCTRINA DEL CALENTAMIENTO, **EJECUTADA** SOBRE LO QUE DEVUELVE EL MODELO.

<sub>676 líneas · 21 exports · llamantes: 12 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PAPELES_CALENTAMIENTO` · | const | Los cuatro papeles medidos sobre sus calentamientos de natación: entrada (34%) · técnica (28%) · aproximación (24%) · activación (13%). | 0 | 0 | 0 |
| `PapelCalentamiento` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `nombrePapel` · | función | Cómo se llama cada papel en el idioma de esa disciplina. | 0 | 0 | 0 |
| `DisciplinaCalentamiento` | tipo | Alias de la unión que vive en `warmup-doctrine.ts`. NO se reescribe aquí: eran cuatro copias del mismo conjunto de tres cadenas y una copia es una copia. | 3 | 0 | 0 |
| `BandaResueltaDelPeldano` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `bandaDelPeldano` | función | LA BANDA DE ESTE PELDAÑO. Una función, un camino, los dos usos. | 5 | 1 | 0 |
| `ZONA_MINIMA_DE_UNA_SERIE_DE_ACTIVACION` | const | Zona MÍNIMA que tiene que tocar una serie DENTRO del calentamiento para que cuente como activación, la marque el modelo o no. | 0 | 1 | 0 |
| `ZONA_MAXIMA_DE_RODAJE` | const | Techo de zona de lo que NO es activación (rodaje: Z1-Z2). | 1 | 0 | 0 |
| `ZONA_MINIMA_PARA_CONTAR_ACTIVACION_EN_EL_CATALOGO` | const | Zona MÍNIMA que tiene que tocar el TEXTO de una pieza del catálogo para que se le cuente una activación cuando no la declara de ninguna otra forma (`contarActivaciones`, tercera señal — `warmup-picker.ts`). | 1 | 1 | 0 |
| `SerieCalentamiento` | interfaz | Una serie de la pieza propuesta, ya normalizada. | 3 | 1 | 0 |
| `EntradaComprobaciones` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `EstadoComprobacion` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ComprobacionId` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `Comprobacion` | interfaz | *sin documentar* | 6 | 0 | 0 |
| `ResultadoComprobaciones` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `esSerieDeActivacion` | función | ¿Esta serie es activación (por rol declarado o porque sube a Z3+)? | 2 | 1 | 0 |
| `seriesDesdeSegmentosNatacion` | función | Deriva las series desde los segmentos que emite el generador de natación (`SwimSegmentMeta`: `role` + `text`, sin zona estructurada). | 1 | 1 | 0 |
| `papelDeSegmentoNatacion` | función | Papel de un segmento de natación a partir de su `swim_role`, modo y zona. | 0 | 1 | 0 |
| `zonaMaximaDelTexto` | función | Zona MAYOR que toca una notación (`"4x50Z2 r=15\""` → `"Z2"`). | 4 | 1 | 0 |
| `metrosDelTexto` | función | Metros de una notación de natación (`"8x50Z2 r=15\""` → 400). | 2 | 1 | 0 |
| `comprobarCalentamiento` | función | Ejecuta la doctrina sobre una pieza propuesta. PURA. | 4 | 2 | 0 |

#### `lib/library/warmup-cooldown-resolver.ts`

RESOLUCIÓN Y AJUSTE DEL CALENTAMIENTO — qué pieza se sirve y con cuántas series.

<sub>523 líneas · 17 exports · llamantes: 13 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `scalingConfigForDiscipline` | reexport de @/lib/library/warmup-doctrine | *sin documentar* | 3 | 1 | 0 |
| `SWIM_WARMUP_SCALING` | reexport de @/lib/library/warmup-doctrine | *sin documentar* | 0 | 2 | 0 |
| `BIKE_RUN_WARMUP_SCALING` | reexport de @/lib/library/warmup-doctrine | *sin documentar* | 0 | 2 | 0 |
| `WarmupMeasureUnit` | reexport de @/lib/library/warmup-doctrine | *sin documentar* | 2 | 0 | 0 |
| `WarmupScalingConfig` | reexport de @/lib/library/warmup-doctrine | *sin documentar* | 1 | 0 | 0 |
| `OrigenDePieza` | tipo | De dónde sale la pieza que se sirve — o por qué no se sirve ninguna. | 1 | 0 | 0 |
| `WarmupCooldownResolution` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `resolveWarmupCooldown` | función | Resuelve el calentamiento y la vuelta a la calma efectivos de una asignación. | 3 | 1 | 0 |
| `WarmupSegmentInput` | interfaz | Una serie de la pieza, tal y como está en `session_segments`. | 1 | 1 | 0 |
| `MotivoDescarte` | tipo | Por qué se descartó una serie. | 2 | 0 | 0 |
| `SerieServida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `CalentamientoAjustado` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `objetivoDeCalentamiento` | función | Cantidad de calentamiento que busca este peldaño, en proporción al volumen de SU principal. Clamp en dos capas: proporción primero (red de seguridad si `targetRatio` se recalibra fuera de `[minRatio, maxRatio]`), absoluto después (siempre… | 0 | 1 | 0 |
| `bandaDeCalentamiento` | función | La BANDA aceptable de tamaño para este peldaño, además del punto objetivo. | 5 | 0 | 0 |
| `ajustarCalentamiento` | función | Ajusta una pieza de calentamiento de N series al peldaño que viene detrás. | 2 | 1 | 0 |
| `ScaledWarmupSegments` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `resolveScaledWarmupSegments` | función | Fachada con la forma que consumen la ficha del bloque (`app/(app)/library/blocks/[blockId]/page.tsx`) y el detalle de la asignación (`components/periodization/assignment-detail-sheet.tsx`). | 3 | 1 | 0 |

#### `lib/library/warmup-doctrine.ts`

DOCTRINA DE CALENTAMIENTOS — fuente ÚNICA de verdad de los parámetros.

<sub>1012 líneas · 35 exports · llamantes: 21 de app, 7 de test, 3 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ZONA_MINIMA_CON_ACTIVACION` | const | Zona MÍNIMA del principal que pide activación. | 1 | 1 | 0 |
| `MAX_SERIES_ACTIVACION` | const | Techo de series de ACTIVACIÓN por pieza. | 6 | 0 | 1 |
| `FRECUENCIA_ACTIVACION_POR_ZONA` ⚠️ | const | Con qué frecuencia sus calentamientos llevan activación, según la zona del principal (medido sobre su histórico real, 2026-08-12). | 0 | 0 | 0 |
| `WARMUP_VOLUME_FLOOR_M` | const | PISO absoluto de calentamiento de natación (m). | 4 | 1 | 2 |
| `WARMUP_VOLUME_SHARE_CEILING` | const | TECHO de calentamiento como fracción del volumen TOTAL de la sesión. | 1 | 0 | 0 |
| `PREFERENCIA_MECANICA_CALENTAMIENTO` | const | Qué mecánica de escalado de nivel intentar primero EN LOS CALENTAMIENTOS. | 1 | 0 | 0 |
| `WarmupMeasureUnit` | tipo | Unidad de medida del calentamiento: metros (natación) o segundos (bici/carrera). | 8 | 0 | 0 |
| `DisciplinaConDoctrina` | tipo | Las tres disciplinas con doctrina de calentamiento medida. | 4 | 0 | 1 |
| `TipoDePiezaDelBloque` | tipo | Qué pieza cuelga del bloque. La vuelta a la calma NO tiene tamaño calibrado. | 2 | 0 | 0 |
| `WarmupScalingConfig` | interfaz | Config de escalado por tamaño: ratio objetivo, banda de proporción y suelo/techo absolutos. | 3 | 0 | 0 |
| `SWIM_WARMUP_SCALING` | const | ✅ DISPUTA RESUELTA POR ÉL — 2026-08-16, con la literatura delante. | 3 | 3 | 1 |
| `BIKE_RUN_WARMUP_SCALING` | const | Bici/carrera — RESPALDO por ratio, para llamantes que no saben la zona. | 2 | 3 | 0 |
| `BandaPorZona` | interfaz | Una banda de calentamiento de bici/carrera según la ZONA del principal. | 2 | 0 | 0 |
| `bandaPorZonaBiciCarrera` | función | EL EJE CORRECTO en bici y carrera es la ZONA del principal, no su tamaño. Decisión suya (2026-08-16, opción «banda por zona, pero Z1-Z2 con pieza corta opcional»), sobre la evidencia verificada: | 1 | 1 | 0 |
| `factorNivelCalentamiento` | función | Factor del volumen TOTAL del calentamiento según el nivel N1..N10. | 4 | 2 | 2 |
| `minutosDeCalentamiento` | función | MINUTOS que dura un calentamiento — el eje en el que razona la literatura. | 1 | 1 | 0 |
| `FRACCION_MAXIMA_DE_ACTIVACION` | const | Fracción MÁXIMA del calentamiento que puede ser activación. | 2 | 0 | 0 |
| `topeDeActivacion` | función | Tope de activación (m o s) de un peldaño: se calcula sobre su objetivo POR DEFECTO, no sobre el tamaño de la variante que se esté escribiendo. | 1 | 1 | 0 |
| `ACTIVACION_REPS_POR_NIVEL` ⚠️ | const | Guía de series de ACTIVACIÓN por nivel — la parte del crecimiento que se concentra arriba. Consenso de expertos (mismo informe): para N1-N3, si hay activación, pocas repeticiones y pausas MÁS largas (los menos entrenados recuperan peor el… | 0 | 0 | 0 |
| `TAMANOS_DE_VARIANTE` | const | Los tres tamaños de una misma coordenada. **Se diferencian en VOLUMEN** (su precisión del 2026-08-17), no en forma: la forma ya varía por otro eje (`WARMUP_VARIANT_BRIEFS`). | 2 | 0 | 0 |
| `TamanoDeVariante` | tipo | *sin documentar* | 3 | 1 | 0 |
| `TamanosMedidos` · | interfaz | Los tres tamaños que él escribe de verdad en una disciplina, ya medidos. | 0 | 0 | 0 |
| `TAMANOS_MEDIDOS_DEL_HISTORICO` | const | LOS TRES TAMAÑOS, MEDIDOS SOBRE SU HISTÓRICO — no elegidos por el agente. | 1 | 1 | 1 |
| `factoresDeVariante` | función | Factores de tamaño de una disciplina, y de dónde salen. | 1 | 1 | 0 |
| `notaDeRatioEnDisputa` | función | La salvedad que hay que decir SIEMPRE que se avise por tamaño, con los números de ESA disciplina. | 5 | 0 | 0 |
| `scalingConfigForDiscipline` | función | Config de escalado + unidad de medida para una disciplina. | 8 | 0 | 0 |
| `CoordenadaDelPeldano` | interfaz | La COORDENADA que decide qué banda manda. Nada más hace falta. | 2 | 0 | 0 |
| `FuenteDeLaBanda` | tipo | De dónde salió la banda. Se DICE en pantalla: un número sin procedencia miente. | 2 | 0 | 0 |
| `RatiosDeRespaldo` | tipo | Los ratios de respaldo SIN banda. | 2 | 0 | 0 |
| `configDelPeldano` | función | LA REGLA DE TAMAÑO DEL CALENTAMIENTO, ESCRITA UNA VEZ. | 2 | 2 | 0 |
| `DeclaracionDeBanda` | interfaz | Declaración de que la banda se cruza **A PROPÓSITO**. | 4 | 0 | 0 |
| `cruceDeclarado` | función | ¿Cubre esta declaración un total que se ha salido de la banda? | 1 | 0 | 0 |
| `objetivoConNivel` | función | El objetivo de la banda ajustado por NIVEL, acotado a la propia banda. | 2 | 2 | 0 |
| `numeroDeZona` | reexport de @/lib/workouts/warmup-ramp | Número de zona de un código `"Z4"` / `"z4"` / `"Z4-Z5"` (toma el MAYOR de un rango). `null` si no parsea. | 4 | 0 | 0 |
| `pideActivacion` | función | ¿Un principal en esta zona pide activación? | 7 | 0 | 0 |

#### `lib/library/warmup-picker.ts`

ELEGIR LA PIEZA DE CALENTAMIENTO PARA UN BLOQUE — por disciplina, tamaño y zona.

<sub>360 líneas · 12 exports · llamantes: 6 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PiezaCandidata` | interfaz | Una pieza candidata, con lo mínimo para juzgar si le pega a un bloque. | 2 | 1 | 0 |
| `BloqueDestino` · | interfaz | El bloque para el que se busca calentamiento — la COORDENADA ENTERA. | 0 | 0 | 0 |
| `MotivoExclusion` · | tipo | Por qué una pieza no sirve para este bloque. | 0 | 0 | 0 |
| `AvisoEncaje` | tipo | Aviso: la pieza sirve, pero con un pero. | 4 | 0 | 0 |
| `PiezaValorada` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `valorarPiezas` | función | Valora una lista de piezas contra un bloque: excluye las de otra disciplina, calcula a cuánto queda cada una del objetivo y anota los avisos de doctrina. | 2 | 1 | 0 |
| `encajaDisciplina` | función | ¿Es esta pieza de la disciplina del bloque? | 0 | 1 | 0 |
| `AVISO_ENCAJE_LABELS` | const | Texto listo para pintar de cada aviso. | 2 | 0 | 0 |
| `tocaZonaDeActivacion` | función | Zona a la que llega una pieza, leída de la zona más alta que toque su texto. Se usa para decidir si una pieza SIN `swim_role` relleno tiene activación de facto — 48 de las 182 series de calentamiento en BD lo tienen a NULL. | 0 | 1 | 0 |
| `zonasDelTexto` | función | Las zonas que menciona un texto de serie (`6x20"Z7/1'40suave` → `["Z7"]`). | 0 | 1 | 0 |
| `SerieDePieza` · | interfaz | Una serie de una pieza, con lo justo para saber si es de activación. | 0 | 0 | 0 |
| `contarActivaciones` | función | CUÁNTAS SERIES DE ACTIVACIÓN tiene una pieza — en las TRES disciplinas. | 2 | 1 | 0 |

#### `lib/library/warmup-proposal-for-block.ts`

POBLAR CALENTAMIENTOS — de la COORDENADA de un bloque a 1-3 propuestas.

<sub>514 líneas · 7 exports · llamantes: 3 de app, 1 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CoordenadaDeBloque` · | interfaz | Lo que hace falta saber de un bloque para proponerle un calentamiento. | 0 | 0 | 0 |
| `cargarCoordenadaDeBloque` | función | Lee la coordenada de un bloque. SOLO LECTURA. | 0 | 0 | 1 |
| `PropuestaDeCalentamiento` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PropuestasParaBloque` | interfaz | *sin documentar* | 3 | 1 | 1 |
| `ProponerParams` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ProponerOpts` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `proponerCalentamientosParaBloque` | función | Propone calentamientos para un bloque. NO ESCRIBE EN EL CATÁLOGO. | 1 | 0 | 1 |

#### `lib/library/warmup-variants-por-agente.ts`

LAS TRES VARIANTES, CONSTRUIDAS POR EL AGENTE — no multiplicadas.

<sub>791 líneas · 8 exports · llamantes: 2 de app, 1 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ParametrosDeConstruccion` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `InyeccionDeModelo` | interfaz | Sustituye las llamadas al modelo. **Solo tests**: son cuatro campos y no dos porque natación y bici/carrera tienen esquemas distintos, y un `unknown` con un cast sería exactamente el agujero por el que se cuela un test que no prueba nada.… | 0 | 1 | 0 |
| `ConstruirOpts` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `FilaDeDiff` · | interfaz | Una fila del diff, en la unidad que toque. Unifica natación y bici/carrera. | 0 | 0 | 0 |
| `VarianteConstruida` | interfaz | *sin documentar* | 0 | 0 | 1 |
| `ResultadoVariantesConAgente` | interfaz | *sin documentar* | 2 | 0 | 1 |
| `construirVariantesConAgente` | función | Construye las variantes de un calentamiento SUYO con el agente que lo entiende. | 1 | 1 | 1 |
| `resumenDeLasVariantes` | función | Las tres piezas construidas, en texto plano, con la pregunta abierta a la vista. Sirve igual para un volcado y para el prompt del que planifica. | 0 | 1 | 0 |

#### `lib/library/warmup-variants.ts`

LAS TRES VARIANTES DE UN MISMO CALENTAMIENTO — corta, media y larga.

<sub>1505 líneas · 29 exports · llamantes: 5 de app, 4 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ETIQUETA_DE_VARIANTE` · | const | Etiqueta corta de cada tamaño, en su idioma. | 0 | 0 | 0 |
| `PapelDeVariante` | tipo | Qué papel juega una variante. NO son tres opciones equivalentes: decisión suya del 2026-08-19, «que la media sea la de referencia». | 1 | 0 | 0 |
| `VarianteDeCalentamiento` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `VariantesDelPeldano` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ParametrosDeVariantes` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `variantesDeCalentamiento` | función | Las tres variantes de una coordenada. PURA — no lee BD, no llama al modelo. | 2 | 1 | 0 |
| `PARA_QUE` · | const | PARA QUÉ es cada una — y dónde se acaba lo medido. | 0 | 0 | 0 |
| `EleccionDeVariante` · | interfaz | Una elección de variante ya declarada, lista para viajar con la asignación. | 0 | 0 | 0 |
| `declararEleccion` | función | Declara qué variante se usa. **Una excepción SIN motivo no se puede declarar.** | 2 | 1 | 0 |
| `CRITERIO_DE_ELECCION` | const | EL HUECO, ESCRITO. Lo lee quien planifica la semana. | 0 | 1 | 0 |
| `OpcionParaElPlanificador` | interfaz | Lo que se le entrega al que planifica la semana: las tres con su criterio, no una lista muda de números. | 1 | 0 | 0 |
| `opcionesParaElPlanificador` | función | *sin documentar* | 1 | 1 | 0 |
| `briefParaElPlanificador` | función | Las tres, en texto, listas para meterse en el prompt del que planifica. | 0 | 1 | 0 |
| `PoliticaDeRecorte` | tipo | ⚠️ DECISIÓN PENDIENTE DEL ENTRENADOR — cómo recorta la variante CORTA. | 1 | 1 | 1 |
| `CAMBIO_DEL_2026_08_19` · | const | ⚠️ QUÉ CAMBIÓ EL 2026-08-19, POR QUÉ, Y QUÉ SIGUE ABIERTO. | 0 | 0 | 0 |
| `POLITICA_DE_RECORTE_POR_DEFECTO` | const | El defecto, y por qué. Se declara en pantalla junto a la variante corta: una política elegida en silencio es indistinguible de una decisión suya. | 1 | 1 | 0 |
| `PREGUNTA_ABIERTA_DEL_RECORTE` | const | La pregunta abierta, con SUS TRES PROCEDENCIAS, para poder enseñarla entera. | 1 | 2 | 1 |
| `LAS_CUATRO_COSAS` | const | Las cuatro que él nombró, literales: *«que las cosas se mantengan: calentamiento, técnica, activación, volumen»* (2026-08-19). | 2 | 1 | 0 |
| `CosaDelCalentamiento` | tipo | *sin documentar* | 2 | 0 | 0 |
| `cosaDelPapel` | función | Qué cosa suya nombra cada papel de la lectura. `null` = la lectura no lo sabe decir, y entonces no se adivina. | 1 | 1 | 0 |
| `TOLERANCIA_DE_CUOTA_PP` | const | CUÁNTO puede moverse el peso de una parte dentro de la pieza, en PUNTOS PORCENTUALES de cuota, antes de que se considere que el reparto se ha roto. | 0 | 1 | 0 |
| `ParteDeLaPieza` · | interfaz | Una serie suya y qué ha sido de ella en la variante. | 0 | 0 | 0 |
| `JuicioDePartes` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `emparejarPartes` | función | Empareja cada tramo de la variante con la serie suya de la que sale. | 0 | 1 | 0 |
| `comprobarPartesDeLaPieza` | función | ¿SE MANTIENEN LAS COSAS? La comprobación que sustituye a «la activación queda intacta en metros». | 2 | 1 | 0 |
| `exencionesDeLaVariante` | función | QUÉ QUEDA FUERA DEL JUICIO DE PARTES EN CADA VARIANTE, y por qué. | 2 | 1 | 0 |
| `ContextoDeVariante` | interfaz | Lo que el agente necesita saber de una variante para poder CONSTRUIRLA. | 2 | 2 | 0 |
| `contextoDeVariante` | función | Empaqueta una variante ya calculada para dársela al agente. | 1 | 1 | 0 |
| `briefDeVariante` | función | LA INSTRUCCIÓN DE FORMA que recibe el agente. Una sola escritura para las tres disciplinas: lo que cambia entre ellas son DOS PALABRAS (activación / aproximación) y la mecánica de la notación, no la regla. | 2 | 1 | 0 |

### `lib/workouts` — Modelo de entreno compartido

#### `lib/workouts/assignment-duration.ts`

LA DURACIÓN DE UNA SESIÓN ASIGNADA — fuente ÚNICA de la regla.

<sub>169 líneas · 6 exports · llamantes: 8 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `duracionQueManda` | función | LA REGLA. La duración del PLAN manda; sin ella, la del catálogo; sin ninguna, `0` («nadie ha guardado cuánto dura», que no es «dura cero» — quien lo pinte debe distinguirlo, ver `plan-totals.tsx`). | 3 | 1 | 0 |
| `BloqueMedible` · | interfaz | Lo mínimo del bloque de catálogo que hace falta para medir una asignación. | 0 | 0 | 0 |
| `AsignacionMedible` · | interfaz | Lo mínimo de una asignación para saber cuánto dura. Estructural a propósito: vale igual con un `AssignmentRow` completo, con la fila cruda de una consulta de export y con las construcciones parciales de los tests. | 0 | 0 | 0 |
| `segundosDelEntrenoDirecto` | función | Segundos del ENTRENO DIRECTO de una asignación (`workout_id`), con la duración del plan mandando. `0` si no hay ninguna medida en tiempo. | 0 | 2 | 0 |
| `segundosDelEntrenoDirectoONull` | función | Igual que `segundosDelEntrenoDirecto` pero devuelve `null` cuando no hay ninguna duración, para los llamantes que distinguen «sin medir» de «cero» (el export, que manda `null` a TrainingPeaks en vez de un 0 inventado). | 3 | 1 | 0 |
| `formatAssignmentTarget` | función | LA ETIQUETA DE DOSIS de una asignación: lo mismo que `formatBlockTarget` (lib/format.ts) —distancia si el bloque la fija, si no duración— pero con la duración del PLAN mandando sobre la del catálogo. | 3 | 1 | 0 |

#### `lib/workouts/assignment-prescription.ts`

EL TEXTO DE UNA SESIÓN ASIGNADA — fuente ÚNICA de la regla.

<sub>241 líneas · 6 exports · llamantes: 5 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AsignacionConTexto` · | interfaz | Lo mínimo de una asignación para saber qué texto servir. | 0 | 0 | 0 |
| `AjusteDelTexto` · | tipo | Qué le ha pasado al texto del catálogo al servirlo en ESTA asignación. | 0 | 0 | 0 |
| `PrescripcionServida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `prescripcionServida` | función | EL TEXTO QUE SE SIRVE para una asignación, ya conciliado con la duración que el plan fija. Todo el que pinte la prescripción de una asignación —la tarjeta del calendario, la ficha de detalle, el CSV y el texto pegable de TrainingPeaks— tie… | 5 | 1 | 0 |
| `avisoDeDosisDistinta` | función | El aviso de UNA línea para el caso `"irreconciliable"`: su texto se queda como está y la tarjeta dice cuál de los dos números manda (el del plan — la regla de `assignment-duration.ts`). `null` en los otros dos casos. | 4 | 1 | 0 |
| `estructuraServida` | función | LA ESTRUCTURA QUE SE SIRVE. El texto no es la única cara de la pieza: del `structure` salen el `.zwo` que llega al reloj y los «Bloques» que el coach copia a TrainingPeaks. Arreglar solo el texto dejaba el fichero del reloj pidiendo los 20… | 2 | 1 | 0 |

#### `lib/workouts/assignment-segments.ts`

Puente PURO entre un `AssignmentRow` del dominio de periodización y la fuente única `lib/workouts/effective-segments.ts`.

<sub>245 líneas · 3 exports · llamantes: 5 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AssignmentWithSegments` · | tipo | Lo mínimo que necesitamos de una asignación para resolver sus segmentos: la sesión y las dos piezas de override. Un `Pick` (y no `AssignmentRow` entero) para que valga igual con la fila completa que con una vista parcial. | 0 | 0 | 0 |
| `assignmentEffectiveSegments` | función | Segmentos EFECTIVOS de la asignación, en orden y con `position` renumerada. | 5 | 1 | 0 |
| `SessionSummary` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |

#### `lib/workouts/brick-split.ts`

brick-split.ts — Reparto de un BRICK (transición) por disciplina.

<sub>250 líneas · 11 exports · llamantes: 4 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BrickSegmentInput` | interfaz | Lo MÍNIMO que necesitamos de un segmento para repartir por disciplina: - `disciplineCode` — la disciplina EFECTIVA del segmento. `null`/`undefined` ⇒ hereda la de la sesión (regla de la columna nullable). El llamante puede resolver la here… | 2 | 1 | 0 |
| `DisciplineDose` · | interfaz | Reparto de dosis de UNA disciplina dentro de un brick. | 0 | 0 | 0 |
| `effectiveSegmentDiscipline` | función | Disciplina EFECTIVA de un segmento: la suya si la declara, si no la de la sesión (regla de `session_segments.discipline_id` nullable ⇒ hereda). Devuelve `null` sólo si ni el segmento ni la sesión resuelven una disciplina. | 1 | 1 | 0 |
| `disciplinesPresent` | función | Disciplinas EFECTIVAS presentes entre los segmentos (heredando la de la sesión donde el segmento no declara una). Orden de PRIMERA APARICIÓN (útil para "líder = arranque" si el coach lo prefiere en el futuro). Segmentos sin disciplina reso… | 2 | 1 | 0 |
| `isBrickSession` | función | ¿Es un BRICK? — hay ≥2 disciplinas EFECTIVAS distintas entre sus segmentos (definición de `is_brick` de la spec §3.1.3, sin materializar columna). Una sesión mono-disciplina (todos los segmentos heredan, o todos declaran la misma) devuelve… | 4 | 1 | 0 |
| `sessionDisciplineSplit` | función | Reparte la DOSIS (segundos + metros) de los segmentos por su disciplina EFECTIVA. Para una sesión mono-disciplina devuelve UNA sola entrada con toda la dosis (idéntico a "todo cuenta como la disciplina de la sesión"); para un brick devuelv… | 1 | 1 | 0 |
| `TRANSITION_COST` | const | *sin documentar* | 0 | 1 | 0 |
| `BRICK_HARDNESS_BUMP` · | const | (b) AGREGACIÓN DE DUREZA de un brick. Decisión del coach (2026-08-08): MÁXIMO de las mitades + un INCREMENTO por el cambio — un brick pesa MÁS que su tramo más duro porque el cambio de gesto (correr con piernas de bici) es lo duro. | 0 | 0 | 0 |
| `aggregateBrickHardness` | función | *sin documentar* | 1 | 2 | 0 |
| `leadDisciplineOf` | función | (c) DISCIPLINA LÍDER de un brick (para "horas/día", icono, listado). | 1 | 1 | 0 |
| `brickLabel` | función | Etiqueta legible de un brick a partir de los códigos de disciplina en orden de aparición: `"Brick bici→carrera"`, `"Brick nado→bici"`, etc. | 2 | 0 | 0 |

#### `lib/workouts/cell-matrix.ts`

EL ESQUELETO DE LA MATRIZ DE UNA CELDA. Puro, determinista, sin LLM.

<sub>3666 líneas · 66 exports · llamantes: 12 de app, 6 de test, 2 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MatrixCell` | interfaz | Una casilla del esqueleto: la FORMA, sin el descanso (que es doctrina). | 5 | 0 | 1 |
| `esCompuesta` | función | ¿Esta casilla es una serie de dos tamaños de pieza? | 2 | 2 | 0 |
| `tramosDeCasilla` ⚠️ | función | Los trozos de una casilla, uno por repetición: `4x50 + 4x25` son [50,50,50,50,25,25,25,25]. Es lo que mide `shapeContinuity`, y expandirlo aquí —en vez de reimplementar la suma de cuadrados— es lo que mantiene UNA sola fórmula de continuid… | 0 | 0 | 0 |
| `piezaEfectiva` | función | LA LONGITUD DE PIEZA EFECTIVA de una casilla: de qué tamaño son sus trozos. | 1 | 1 | 1 |
| `RepartoDeFila` | tipo | ¿Los trozos son todos iguales, o la serie mezcla dos tamaños? | 1 | 0 | 0 |
| `RasgosDeFila` | interfaz | LOS TRES RASGOS QUE IDENTIFICAN UNA FILA. Ver la revisión de doctrina del 2026-08-19 en el docblock del módulo. | 2 | 3 | 0 |
| `DESCANSO_MATCH` | const | CUÁNDO DOS DESCANSOS RELATIVOS SON EL MISMO. **Absoluto, no relativo**, y la diferencia importa. | 1 | 1 | 0 |
| `densidadDeFila` | función | LA COORDENADA DE ORDEN DE UNA FILA: cuánto de concentrado es ese trabajo. | 0 | 1 | 0 |
| `mismaFila` | función | ¿SON LA MISMA FILA? Los CUATRO rasgos, cada uno con su vara. | 1 | 1 | 0 |
| `mismaBandaDeFila` | función | ¿ESTÁ ESTE ENTRENO EN LA BANDA DE ESTA FILA? Los dos rasgos CONTINUOS —forma y descanso— sin mirar el reparto ni los bloques. | 1 | 1 | 0 |
| `repartoDeTramos` | función | EL REPARTO DE UNOS TRAMOS: uniforme si todos miden lo mismo. | 0 | 1 | 0 |
| `descansoRelativoDeMedida` | función | EL DESCANSO RELATIVO de una medida ya hecha: **recuperación partida por trabajo**. Sin unidad, y por eso comparable entre natación (metros) y carrera (segundos). | 1 | 1 | 0 |
| `notacionDeCasilla` | función | LA NOTACIÓN DEL ENTRENADOR para una casilla: `8x200Z4`, `4x50Z7 + 4x25Z7`. | 6 | 3 | 2 |
| `divideEnBloques` | función | ¿SE PARTEN EN `bloques` PARTES IGUALES las repeticiones de esta casilla? | 1 | 1 | 0 |
| `salidasDeCasilla` | función | LA SALIDA DE CADA PARTE DE UNA CASILLA, en segundos — o `null` cuando esta casilla no tiene por qué escribir una. | 0 | 1 | 0 |
| `notacionDeDescanso` | función | EL DESCANSO DE UNA CASILLA, EN SU NOTACIÓN — `"C/≈30\""`, `"r=30\"Z1"`, `"r≥33Z1"`— o `null` cuando la rejilla no tiene nada que escribir ahí. | 3 | 3 | 0 |
| `firmaVisibleDeCasilla` | función | LO QUE LA CASILLA ENSEÑA, en una cadena: su forma y su descanso. | 1 | 1 | 0 |
| `MatrixRow` | interfaz | Una fila de la matriz: la misma forma a distintas dosis. | 0 | 0 | 1 |
| `CellMatrixSkeleton` | interfaz | *sin documentar* | 2 | 2 | 1 |
| `VozDeMaterial` | tipo | SEGUNDA PERSONA SOLO CUANDO EL MATERIAL ES SUYO. | 1 | 0 | 0 |
| `BuildMatrixParams` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `DEFAULT_CONTINUITY_TARGETS` | const | La rejilla de RELLENO. **No es el eje**: es lo que se pone donde sus peldaños no dicen nada. | 0 | 1 | 0 |
| `ContinuityTarget` · | interfaz | Qué es cada fila del eje: una continuidad suya, o relleno de la rejilla. | 0 | 0 | 0 |
| `continuityTargetsFromAnchors` | función | EL EJE DE FILAS DE UNA CELDA REAL: sus peldaños son las ANCLAS y la rejilla por defecto solo rellena los huecos que dejan. | 0 | 2 | 0 |
| `FilaObjetivo` | interfaz | Una fila del eje, ya con sus tres rasgos y con de dónde sale. | 1 | 0 | 0 |
| `filasDesdeAnclas` | función | EL EJE DE FILAS CON LOS TRES RASGOS — el sucesor de `continuityTargetsFromAnchors` desde la revisión del 2026-08-19. | 1 | 1 | 0 |
| `volumeTargetsFromAnchors` · | función | EL EJE DE VOLUMEN, ANCLADO EN SUS DOSIS REALES. | 0 | 0 | 0 |
| `VOLUME_TOLERANCE` | const | BANDA DE TOLERANCIA del volumen. Una casilla vale si su volumen cae a menos de esto del que pide su columna. | 2 | 2 | 0 |
| `validShapes` | función | *sin documentar* | 0 | 2 | 0 |
| `AVISO_COMPUESTA_NO_TUYA` | const | Prefijo del aviso de que se ha apagado el relleno de dos tamaños. Con código propio, como `AVISO_SUELO_FILAS`, para que una pantalla o un test lo encuentren sin buscar una subcadena en castellano. | 0 | 1 | 0 |
| `OpcionesDeCompuesta` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `mejorCompuesta` | función | LA MEJOR SERIE DE DOS TAMAÑOS para una casilla vacía, o `null` si no hay ninguna razonable. Puro y determinista. | 0 | 1 | 0 |
| `buildCellMatrixSkeleton` | función | Construye el esqueleto. Cada fila es una DENSIDAD objetivo (ver `RasgosDeFila`); cada columna, un escalón de volumen. Una fila SOLO entra si aporta una casilla en algún volumen: así el número de filas lo dicta la geometría y nunca aparecen… | 1 | 3 | 0 |
| `ClaseDeHueco` · | tipo | Un hueco NO es un error, y la pantalla tenía que dejar de decir que lo era. | 0 | 0 | 0 |
| `MotivoDeHueco` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `esTopeDeHueco` | función | ¿El hueco choca con un tope suyo? `false` = es aritmética, no una norma. | 1 | 1 | 0 |
| `motivoDeHueco` | función | Por qué esta fila, a esta dosis, se quedó sin forma. | 1 | 1 | 0 |
| `textoDeHueco` | función | El motivo, escrito como lo leería él. Vive aquí y no en el componente por lo mismo que `notacionDeCasilla`: la frase la citan la pantalla Y los avisos de `matriz-celda.ts`, que no puede importar un componente cliente. Dos redacciones para… | 1 | 1 | 0 |
| `StepRatioByLevel` | tipo | Cuánto sube el volumen de una columna a la siguiente, **por nivel**: diez valores en tanto por uno, índice 0 = N1 … índice 9 = N10. | 1 | 0 | 0 |
| `NIVELES` | const | Niveles de la escalera. Convención suya, y lo que hay en la base. | 2 | 1 | 0 |
| `FILAS_MINIMAS` | const | EL SUELO DE FILAS. Su instrucción del 2026-08-19: «esto tendría que tener 10 filas para todos los volúmenes, MÍNIMO». | 1 | 1 | 0 |
| `AVISO_SUELO_FILAS` | const | Prefijo del aviso de que la celda no llega al suelo. Tiene código propio, como `AVISO_TECHO_NIVEL`, para que una pantalla o un test puedan encontrarlo sin buscar una subcadena en castellano. | 0 | 2 | 0 |
| `uniformStepRatios` | función | Una misma tasa para los diez niveles. | 0 | 1 | 0 |
| `DEFAULT_STEP_RATIO` | const | Incremento por defecto del eje de volumen. **+10% sobre el escalón anterior.** | 1 | 1 | 0 |
| `STEP_RATIO_EVIDENCE_RANGE` | const | Horquilla que la literatura sostiene: **5-15%**. Por debajo del 5% el escalón se hunde en el ruido de medida; por encima del 15% se entra en las bandas de riesgo elevado de Frandsen. Fuera de aquí el escalón no se rechaza —lo calibra él— p… | 0 | 1 | 0 |
| `STEP_RATIO_BY_LEVEL` | const | LA TABLA EN USO. Diez niveles, todos al escalón de la literatura. | 1 | 1 | 0 |
| `COACH_CALENDAR_STEP_RATIO` | const | SU PRÁCTICA, eje de CALENDARIO: +20% por escalón. | 1 | 1 | 0 |
| `STEP_RATIO_BY_LEVEL_CALENDARIO_COACH` | const | *sin documentar* | 0 | 1 | 0 |
| `STEP_RATIO_BY_LEVEL_CATALOGO_COACH` | const | SU CATÁLOGO, medido en ESTE eje y POR NIVEL — la única tabla de las tres que de verdad tiene un valor distinto por nivel. | 0 | 1 | 0 |
| `stepRatioForLevel` | función | El escalón de un nivel. **Único camino** para llegar al número: no hay ninguna otra forma de construir el eje de volumen (`volumeSteps` lo llama y no acepta una lista de pasos suelta), así que la tabla no puede quedarse calculada y sin apl… | 1 | 1 | 0 |
| `avisoDeEscalon` | función | ¿El escalón configurado para este nivel sale de lo que la evidencia sostiene? | 0 | 1 | 0 |
| `STEP_TOLERANCE` | const | Margen de redondeo tolerable, en puntos porcentuales sobre el incremento pedido. No hay literatura sobre esto; el anclaje es que la mejor evidencia disponible NO distingue una progresión del 1-10% de una del ≤1% (HRR 1,19; IC 0,90-1,57; p=… | 0 | 1 | 0 |
| `STEP_BAND` | const | Banda de búsqueda alrededor del incremento pedido, en múltiplos de éste. El suelo (la mitad) es donde el escalón deja de distinguirse del anterior; el techo (×1,5) es el 15% de la horquilla defendible cuando se pide el 10%. Fuera de esta b… | 0 | 1 | 0 |
| `CONTINUITY_MATCH_RATIO` | const | Cuándo dos continuidades cuentan como "la misma fila". Es RELATIVA a propósito. | 1 | 1 | 0 |
| `sameContinuity` | función | ¿Son la misma fila? Comparación relativa (ver CONTINUITY_MATCH_RATIO). | 3 | 3 | 0 |
| `StepVolume` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `AVISO_TECHO_NIVEL` | const | Prefijo del aviso de techo. Tiene código propio porque no es la misma clase de cosa que los otros dos: los otros hablan del PARÁMETRO, éste dice que la celda se ha quedado sin recorrido y que el paso siguiente es cambiar de nivel. | 0 | 2 | 0 |
| `VolumeCeiling` · | interfaz | EL TECHO DEL EJE DE VOLUMEN, con de dónde sale — o con por qué no lo hay. | 0 | 0 | 0 |
| `VolumeAxisSpec` · | interfaz | De dónde sale el eje de volumen: del NIVEL. Es un objeto y no dos argumentos sueltos para que el nivel sea obligatorio y visible en la llamada. | 0 | 0 | 0 |
| `volumeSteps` | función | *sin documentar* | 1 | 1 | 0 |
| `SentidoDeDosis` | tipo | Hacia dónde crece el eje de volumen. | 1 | 0 | 0 |
| `DosisVecina` | interfaz | La dosis que tendría la columna nueva, con lo que hay que saber de ella. | 1 | 0 | 0 |
| `MotivoSinDosis` · | tipo | POR QUÉ NO CABE una columna más. Es un código y no solo una frase porque la pantalla decide con él si pinta un botón o una explicación, y buscar una subcadena en castellano para eso es exactamente lo que este repositorio no hace. | 0 | 0 | 0 |
| `DosisQueNoCabe` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `DosisVecinaSpec` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `dosisVecina` | función | LA DOSIS DE LA COLUMNA SIGUIENTE, arriba o abajo — o por qué no la hay. | 1 | 1 | 0 |

#### `lib/workouts/coach-duration.ts`

coach-duration.ts — REDONDEO DE ENTRENADOR para duraciones de SESIÓN generadas (bici/carrera).

<sub>125 líneas · 7 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CoachDurationBand` · | interfaz | Una banda de redondeo: hasta `hastaMinutos` (inclusive) se redondea a `multiploMinutos`. | 0 | 0 | 0 |
| `COACH_DURATION_ROUNDING_BANDS` | const | Bandas de redondeo de entrenador, en orden ascendente de `hastaMinutos`. [doctrina] Son el criterio del coach (2026-08-03), no una constante física: si el coach cambia de criterio, se cambia AQUÍ y toda la generación lo hereda. | 0 | 1 | 0 |
| `COACH_DURATION_MIN_MINUTES` | const | Suelo del resultado para entradas positivas: una duración de sesión generada nunca baja del primer múltiplo (5'). Entradas ≤ 0 o no finitas devuelven 0 ("sin sesión"), nunca un negativo. [doctrina] | 0 | 1 | 0 |
| `COACH_ROUNDING_MIN_SESSION_MINUTES` | const | Puerta para callers que cuantizan valores de ESCALA MIXTA (p. ej. el escalado por niveles de block-resolver, que ve tanto continuos de 150' como piezas de 90"): el redondeo de entrenador solo se aplica a partir de esta duración — por debaj… | 1 | 0 | 0 |
| `roundCoachSessionMinutes` | función | Redondea una duración de SESIÓN (minutos) al múltiplo de entrenador MÁS CERCANO según su banda: 151 → 150 · 172 → 165 · 47 → 45 · 90 → 90. | 1 | 1 | 0 |
| `roundCoachSessionSeconds` | función | Variante en SEGUNDOS (la unidad de `planned_duration_s` y las estructuras). | 2 | 1 | 0 |
| `floorCoachSessionMinutes` | función | Variante HACIA ABAJO: el mayor múltiplo de entrenador ≤ `minutes`. La usa el dimensionado del largo cuando el redondeo al más cercano subiría por encima de un TECHO duro (el cap de presupuesto semanal): antes de reventar el presupuesto, se… | 1 | 1 | 0 |

#### `lib/workouts/codigos.ts`

codigos.ts — Guardas de los dos códigos de dominio que viajan como `string` desde la base: la disciplina (`natacion` · `ciclismo` · `carrera`) y la zona (`Z1`…`Z8`).

<sub>43 líneas · 6 exports · llamantes: 49 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DisciplineCode` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ZoneCode` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `isDisciplineCode` | función | ¿Es una de las tres disciplinas de resistencia? | 28 | 1 | 0 |
| `asDisciplineCode` | función | La disciplina si lo es; `null` si no (vacío, nulo, `gimnasio`, basura). | 7 | 1 | 0 |
| `isZoneCode` | función | ¿Es una zona `Z1`…`Z8`? | 19 | 1 | 0 |
| `asZoneCode` | función | La zona si lo es; `null` si no. | 6 | 1 | 0 |

#### `lib/workouts/composition.ts`

COMPOSICIONES: casillas de la matriz que no son "N piezas iguales".

<sub>484 líneas · 10 exports · llamantes: 5 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `UnidadDePieza` | tipo | En qué se mide la PIEZA de una composición. Es la unidad dominante de la celda, la misma que devuelve `measureHardness(...).unit`. | 1 | 0 | 0 |
| `CompositionPart` · | interfaz | Una sub-serie: `reps × piece` en la zona objetivo. | 0 | 0 | 0 |
| `Composition` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `tramosDeComposicion` | función | Los trozos de una composición, uno por repetición: `3x100 + 2x50` son [100,100,100,50,50]. Es lo que `shapeContinuity` mide, y expandirlo aquí —en vez de reimplementar la suma de cuadrados— es lo que mantiene UNA sola fórmula en el repo. | 1 | 0 | 0 |
| `CompositionTemplate` | interfaz | La forma, sin el tamaño. `shares` y `pieceRatios` suman/normalizan de modo que la misma plantilla vale para cualquier volumen. | 0 | 1 | 0 |
| `readComposition` | función | Lee la composición de una estructura parseada: cada `repeat` de nivel superior cuyo hijo trabaje en la zona es una parte, y un `interval` suelto en zona es una parte de una repetición. Los `rest` entre partes (sus `R=100Z1`) NO son partes:… | 5 | 2 | 0 |
| `compositionTemplate` | función | Extrae la plantilla adimensional de una composición. | 0 | 1 | 0 |
| `BuildCompositionOpts` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `buildComposition` | función | Construye una composición con la FORMA de la plantilla, el volumen pedido y la continuidad pedida. | 0 | 1 | 0 |
| `formatComposition` | función | Notación del entrenador para una composición: partes unidas por ` · `. | 0 | 1 | 0 |

#### `lib/workouts/contexto-ejecucion.ts`

EL CONTEXTO DE EJECUCIÓN de un entreno, para que llegue al atleta.

<sub>83 líneas · 2 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EntradaContextoEjecucion` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `contextoDeEjecucion` | función | El contexto de ejecución de un entreno, o `null` si no hay ninguno. | 4 | 1 | 0 |

#### `lib/workouts/descanso-derivado.ts`

Sin consumidor en producción a 2026-10-11: se conserva porque es método medido (7 de 7 filas con residuo 0) que espera su enchufe natural, la IMPORTACIÓN de TrainingPeaks — ver el final de esta cabecera —; `measureHardness` ya admite su resultado por `descansoAbiertoS` y lo ejercita `hardness-rampa-y-bajada.test.ts`.

<sub>240 líneas · 6 exports · llamantes: 0 de app, 2 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MARCA_DERIVADO` | const | La marca de la casa para un valor DEDUCIDO, no escrito por él. `r=` es suyo; `r≈` es nuestro. Vive aquí para que quien pinte un descanso derivado no tenga que acordarse del convenio. | 0 | 1 | 0 |
| `RATIO_MAXIMO_DERIVADO` | const | TOPE DE LO CREÍBLE: cuántas veces el TRABAJO puede pesar el descanso total despejado antes de que la resta deje de ser información y pase a ser un campo mal puesto. | 0 | 1 | 0 |
| `MotivoNoDerivable` · | tipo | Por qué no se pudo despejar. Se cuenta tal cual, no se disimula. | 0 | 0 | 0 |
| `DescansoAbiertoDerivado` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `derivarDescansoAbierto` | función | Despeja la duración de los descansos SIN MEDIDA de un entreno a partir de la duración planificada que él puso en TrainingPeaks. | 0 | 2 | 0 |
| `textoDescansoDerivado` | función | El texto con que se le enseña a alguien un descanso derivado. Nunca «2’» a secas: siempre con la marca. `120` → `"r≈2’"`. | 0 | 1 | 0 |

#### `lib/workouts/effective-segments.ts`

Fuente ÚNICA de los "segmentos efectivos" de una asignación.

<sub>130 líneas · 3 exports · llamantes: 6 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EffectiveSegmentLike` | interfaz | Lo mínimo que la fuente única necesita de un segmento. | 1 | 0 | 0 |
| `EffectiveSegmentsInput` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `effectiveSegments` | función | Devuelve los segmentos efectivos: el calentamiento y/o la vuelta a la calma sustituidos por el override cuando lo haya, en orden global `calentamiento → (principal/otros) → vuelta a la calma` y con `position` renumerada de forma monótona (… | 5 | 1 | 0 |

#### `lib/workouts/escalado-nivel.ts`

ESCALADO DE NIVEL — bajar (o subir) un contenido de entreno a otro peldaño.

<sub>409 líneas · 11 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Mecanica` | tipo | Las dos mecánicas de su doctrina. No hay una tercera. | 2 | 0 | 0 |
| `PreferenciaMecanica` | tipo | Qué mecánica intentar primero. | 1 | 0 | 0 |
| `SerieEscalable` | interfaz | Una serie/tramo escalable. El llamante no dice qué ES, solo cuánto mide. | 1 | 1 | 0 |
| `PeticionEscalado` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `SerieEscalada` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ResultadoEscalado` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `zonaPicoDeTextos` · | función | Zona pico de un conjunto de textos. `null` si ninguno la declara. | 0 | 0 | 0 |
| `CAMBIO_MINIMO_RELATIVO` · | const | Cambio relativo por debajo del cual bajar la dosis NO es un escalón sino ruido, salvo en alta intensidad. | 0 | 0 | 0 |
| `ZONA_SALTO_FINO` · | const | Zona a partir de la cual un salto fino sí cuenta como escalón. | 0 | 0 | 0 |
| `COBERTURA_MINIMA_BAJAR_DOSIS` · | const | Fracción MÍNIMA del volumen que la mecánica (b) tiene que poder tocar para que aplicarla sea honesto. | 0 | 0 | 0 |
| `escalarANivel` | función | Escala un contenido al peldaño pedido aplicando UNA de las dos mecánicas. | 1 | 1 | 0 |

#### `lib/workouts/explain.ts`

Generador PURO de explicaciones en lenguaje natural a partir de una `WorkoutStructure`. Recorre el árbol de pasos y produce frases en español que el coach puede leer ("8 series de 100 m en Z4 con 20'' de recuperación...").

<sub>182 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DisciplineCode` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `WorkoutExplanation` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `explainStructure` | función | Explica una `WorkoutStructure` en lenguaje natural. El `disciplineCode` se acepta por simetría con parser/stringify y por si en el futuro cambia el formato de unidades por disciplina; hoy no altera el resultado. | 1 | 0 | 0 |

#### `lib/workouts/grano.ts`

LOS GRANOS — con qué rejilla escribe él cada número. Módulo HOJA, puro.

<sub>337 líneas · 13 exports · llamantes: 16 de app, 4 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `notacionDeDosis` | función | UNA DOSIS EN LA NOTACIÓN DEL ENTRENADOR. Metros tal cual; segundos en minutos. | 3 | 0 | 1 |
| `notacionDeVolumen` | función | UN VOLUMEN (el total de una columna o de una casilla), no una repetición. | 12 | 0 | 0 |
| `GRANO_DE_SALIDA_S` | const | LA REJILLA CON LA QUE ÉL ESCRIBE UNA SALIDA: múltiplos de 5 segundos. | 1 | 1 | 0 |
| `ZONA_DE_RECUPERACION` | const | LA ZONA EN LA QUE ÉL RECUPERA: **Z1**, siempre. | 3 | 1 | 0 |
| `GRANO_DE_DESCANSO_S` | const | LA REJILLA CON LA QUE ÉL ESCRIBE UNA RECUPERACIÓN EN TIEMPO: 5" por debajo de los dos minutos, 30" a partir de ahí. | 1 | 0 | 0 |
| `descansoEnSuRejilla` | función | UNA RECUPERACIÓN EN TIEMPO, LLEVADA A SU REJILLA. Ver `GRANO_DE_DESCANSO_S`. | 3 | 1 | 0 |
| `DEFAULT_MAX_REPS` | const | LA LEY DE REPETICIONES: «&lt;30 repeticiones SIEMPRE» (doctrina §2.2). El máximo que se escribe es 29. Lo aplican la rejilla vieja y los rechazos de la derivada (`summarizeWorkload(...).total_reps`). | 4 | 1 | 0 |
| `pasoDePiscina` | función | Paso de redondeo PREFERIDO para un conjunto de distancias. | 1 | 2 | 0 |
| `redondearAPiscina` | función | Redondea al múltiplo válido, sin bajar de un largo. | 1 | 2 | 0 |
| `GRANO_DE_DOSIS_S` | const | LA REJILLA DE UNA DOSIS EN TIEMPO, por tramos. Lo que él escribe como `3’30`, `2’45"`, `17’` o `40"`. | 1 | 1 | 0 |
| `GRANO_DE_DOSIS_M` | const | LA REJILLA DE UNA DOSIS EN METROS FUERA DEL AGUA (carrera, y la bici que va en metros). En natación manda la piscina (`pasoDePiscina`). | 1 | 1 | 0 |
| `granoDeDosis` | función | El grano que toca a una dosis de ese tamaño en esa rejilla. | 0 | 1 | 0 |
| `dosisEnSuRejilla` | función | UNA DOSIS LLEVADA A SU REJILLA, hacia arriba (`"techo"`), hacia abajo (`"suelo"`) o a la más cercana. Nunca por debajo de un grano. | 1 | 1 | 0 |

#### `lib/workouts/grid-autofill.ts`

AUTOCOMPLETADO DE LA CUADRÍCULA — de 1-3 entrenos suyos a una cuadrícula propuesta, casilla a casilla, **con su nivel de confianza**.

<sub>831 líneas · 13 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GridDoctrine` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `GRID_DOCTRINE` · | const | *sin documentar* | 0 | 0 | 0 |
| `MEASURED_ACCURACY` | const | ACIERTO MEDIDO de cada procedencia, para que la pantalla lo pueda DECIR en vez de dar a entender que todo lo propuesto vale lo mismo. | 1 | 1 | 0 |
| `GridAnchor` | interfaz | Un entreno del entrenador colocado en una coordenada de la cuadrícula. | 1 | 1 | 0 |
| `CellConfidence` | tipo | *sin documentar* | 1 | 0 | 0 |
| `CellBasis` · | tipo | Cómo se produjo el texto de una casilla. Es la PROCEDENCIA, y se enseña. | 0 | 0 | 0 |
| `GridCell` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `GridProposal` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `BuildGridOptions` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `buildGrid` | función | Dadas 1..N anclas del entrenador colocadas en la cuadrícula, propone el resto de casillas con su nivel de confianza. | 1 | 1 | 0 |
| `suggestVariation` | función | Sugiere en qué variación cae un entreno recién pegado, comparando su forma con la de las columnas que ya existen en la celda. Si su forma coincide con la de una columna, es esa columna; si no, es una columna NUEVA. | 0 | 1 | 0 |
| `Slot` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `WorkoutShape` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |

#### `lib/workouts/hardness-metrics.ts`

Traduce las métricas de `measureHardness` (lib/workouts/hardness.ts) al PATCH de columnas derivadas que se persiste en `workouts` y `workout_blocks` (migración supabase/migrations/20260802121122_workout_hardness_metrics.sql).

<sub>238 líneas · 9 exports · llamantes: 11 de app, 2 de test, 4 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WorkoutHardnessPatch` | interfaz | Patch de las 9 columnas derivadas de `workouts` (ver la migración). | 1 | 0 | 1 |
| `computeWorkoutHardnessPatch` | función | Dado el `structure` de un workout, calcula el patch completo de columnas derivadas para escribir junto al INSERT/UPDATE que toca `structure`. | 6 | 2 | 2 |
| `PROGRESSION_MECHANICS` | const | Valores válidos de `workout_blocks.progression_mechanic` (CHECK en la migración). | 1 | 0 | 0 |
| `ProgressionMechanic` | tipo | *sin documentar* | 3 | 0 | 3 |
| `classifyProgressionMechanic` | función | La regla de mecánica dominante de una escalera — EXTRAÍDA literalmente de scripts/eval/hardness-validate.ts (ese script ahora IMPORTA esta función en vez de tener su propia copia del branching, para que no puedan divergir). | 1 | 1 | 1 |
| `LadderMechanicResult` | interfaz | *sin documentar* | 0 | 0 | 2 |
| `computeLadderMechanic` | función | Mecánica dominante + recorrido de dureza de UNA escalera: los peldaños de UN `workout_blocks`, en orden de `variation_index`. | 1 | 1 | 2 |
| `workoutHardnessPatchesEqual` | función | ¿Son estos dos patches "el mismo cálculo"? Compara las 8 columnas de métrica — NO `metrics_computed_at`, que es un timestamp de CUÁNDO se calculó, no de QUÉ se calculó — con una tolerancia de punto flotante que evita falsos positivos de "d… | 0 | 1 | 2 |
| `ladderMechanicResultsEqual` | función | Misma idea que `workoutHardnessPatchesEqual`, para el resultado de `computeLadderMechanic`. | 0 | 1 | 2 |

#### `lib/workouts/hardness.ts`

DUREZA de un entreno a volumen-en-zona constante.

<sub>1417 líneas · 14 exports · llamantes: 15 de app, 10 de test, 4 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `HardnessMetrics` | interfaz | *sin documentar* | 2 | 1 | 2 |
| `HardnessWeights` | interfaz | Pesos de la combinación. Expuestos para poder recalibrarlos con datos. | 1 | 0 | 0 |
| `DEFAULT_WORK_TOLERANCE` | const | ENTRENOS MIXTOS — hipótesis probada y DESCARTADA con datos. | 1 | 0 | 0 |
| `ZONA_AJENA_MINIMA_DE_TRABAJO` · | const | EL TERCER CUBO: la zona ajena DURA no es trabajo de la celda, pero tampoco es recuperación. | 0 | 0 | 0 |
| `DEFAULT_HARDNESS_WEIGHTS` | const | CALIBRADOS contra el orden real del coach (163 escaleras completas de su catálogo, scripts/eval/hardness-validate.ts): barriendo el peso, el que mejor reproduce su criterio es ~0,3 densidad / 0,7 continuidad. Es decir: en su cabeza pesa MÁ… | 1 | 0 | 0 |
| `MUTE_RECOVERY_SCALE_RATIO` | const | EL PASO MUDO GRANDE ES RECUPERACIÓN — refinamiento de la herencia de zona (2026-08-06, regresión de la decisión del 2026-08-05). | 1 | 1 | 0 |
| `RAMPA_REPARTO_UNIFORME` | const | LA RAMPA SE REPARTE ENTRE LAS ZONAS QUE ATRAVIESA — decisión suya, 2026-08-24. | 1 | 0 | 0 |
| `tramosDeRampa` | función | Los tramos de una rampa, uno por zona cruzada, en el orden en que la recorre. Ver `RAMPA_REPARTO_UNIFORME` para el supuesto y su procedencia. | 1 | 1 | 0 |
| `effectivePieces` | función | PIEZAS EFECTIVAS — cuántos trozos IGUALES repartirían este volumen con la misma concentración que el reparto real. | 0 | 1 | 0 |
| `shapeContinuity` | función | LA COORDENADA DE FILA de la matriz de una celda = 1 / `effectivePieces`. | 3 | 2 | 0 |
| `inferTargetZone` | función | Zona objetivo de un entreno: la de MAYOR intensidad que aparece. Es la que da nombre a la celda (una sesión "Z4" tiene tramos Z1 de recuperación, pero es una sesión de Z4). Devuelve null si ningún tramo declara zona. | 1 | 2 | 1 |
| `dominantUnit` | función | ¿En qué unidad está escrito este entreno? La del TRABAJO. La natación va siempre en metros y la bici siempre en minutos; carrera mezcla según la zona (ver doctrina §2.7), y algún entreno suelto combina ambas. | 1 | 0 | 0 |
| `measureHardness` | función | Mide la dureza de una estructura. | 11 | 9 | 4 |
| `hardnessToRung` | función | Dureza en la escala 1-10 que usa el coach (el índice del peldaño). Útil para situar un entreno de referencia: "esto es un peldaño ~7". | 0 | 1 | 0 |

#### `lib/workouts/import-trainingpeaks.ts`

IMPORTAR DESDE TRAININGPEAKS — de lo que él pega a candidatos colocables en la cuadrícula.

<sub>640 líneas · 12 exports · llamantes: 4 de app, 2 de test, 2 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TP_ALLOWED_COLUMNS` | const | Las ÚNICAS columnas que este importador lee de un CSV de TrainingPeaks. Cualquier otra se descarta sin mirarla. Misma regla que el script de análisis del histórico: nada de ejecución, nada de salud. | 0 | 1 | 0 |
| `sportToDiscipline` | función | `WorkoutType` de TrainingPeaks → disciplina del modelo. | 0 | 1 | 0 |
| `leerCoordenadaDelTitulo` · | reexport de @/lib/workouts/tp-title-coordinate | *sin documentar* | 0 | 0 | 0 |
| `normalizarSufijo` | reexport de @/lib/workouts/tp-title-coordinate | *sin documentar* | 1 | 0 | 0 |
| `SUFIJO_OBJETIVO_CONFIRMADO` ⚠️ | reexport de @/lib/workouts/tp-title-coordinate | *sin documentar* | 0 | 0 | 0 |
| `TpTitleCoordinate` · | reexport de @/lib/workouts/tp-title-coordinate | *sin documentar* | 0 | 0 | 0 |
| `ImportedLine` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ImportedWorkout` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `TPImportResult` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `PiezaAccesoria` | interfaz | Una parte del pegado que no es la serie principal: el calentamiento, la activación o la vuelta a la calma. | 1 | 0 | 0 |
| `piezasAccesorias` | función | Las partes accesorias de un entreno importado, listas para guardar. | 1 | 1 | 0 |
| `parseTrainingPeaksPaste` | función | Lee lo que él pega: un CSV de "Export Data" de TrainingPeaks, o texto suelto con uno o varios entrenos. | 2 | 2 | 2 |

#### `lib/workouts/ladder-grammar.ts`

GRAMÁTICA DE ESCALERAS — leer un entreno, situarlo en su escalera y construir los peldaños que faltan.

<sub>683 líneas · 15 exports · llamantes: 2 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Lever` | tipo | Las palancas que el entrenador mueve, con el vocabulario de sus propias descripciones. Frecuencia medida sobre 1.088 transiciones de esqueleto estable en los 2 lotes de origen documentado: | 1 | 0 | 0 |
| `LadderDoctrine` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `LADDER_DOCTRINE` | const | *sin documentar* | 2 | 2 | 0 |
| `SlotMask` · | tipo | Cómo estaba escrito el número, para poder volver a escribirlo igual. | 0 | 0 | 0 |
| `Slot` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `WorkoutShape` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `readShape` | función | PASO 1. Lee la descripción del entrenador y devuelve su forma: el andamio (esqueleto) y las palancas con su valor. No interpreta fisiología; solo nombra qué es cada número según dónde está escrito. | 1 | 1 | 0 |
| `renderShape` | función | Vuelve a escribir una forma con otros valores, respetando cómo los escribe él. | 1 | 1 | 0 |
| `KnownRung` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `RungPlacement` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `locateRung` | función | PASO 2. Sitúa un entreno en su escalera: mide su dureza y su volumen entre niveles con los ejes que ya existen, y dice en qué escalón cae. | 0 | 1 | 0 |
| `ProposedRung` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `BuildOptions` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `buildLadder` | función | PASO 3. Dadas las anclas conocidas de una escalera, construye los peldaños que faltan — entre ellas y por encima/por debajo. | 1 | 1 | 0 |
| `leverNotch` | función | El "salto natural" de una palanca: cuánto vale UN movimiento suyo. `null` significa que la palanca no se incrementa, se redefine de golpe (1 solo movimiento sea cual sea la diferencia) — el caso de `salida` y `descanso`. | 1 | 0 | 0 |

#### `lib/workouts/level-volume.ts`

VOLUMEN entre NIVELES de una misma familia — eje NUEVO y DISTINTO del de `lib/workouts/hardness.ts`. Ver engram (proyecto entrenos-online, topic_key `motor/eje-volumen-entre-niveles`) para el encargo completo y la tabla de antes/después.

<sub>665 líneas · 8 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LevelVolumeMetrics` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `measureLevelVolume` | función | Mide el trabajo y el descanso retenido de UN workout. Pura, sin I/O, sin normalizar contra ningún grupo — eso es `rankLevelVolume`. | 4 | 1 | 0 |
| `LevelVolumeWeights` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `DEFAULT_LEVEL_VOLUME_WEIGHTS` | const | PROPUESTA DE PARTIDA — PENDIENTE DE CALIBRAR POR EL COACH. 50/50: ni el volumen ni el descanso dominan a priori. Ver docblock del módulo, §El peso. | 0 | 1 | 0 |
| `REST_SATURATION_TAU_S` | const | PROPUESTA DE PARTIDA — PENDIENTE DE CALIBRAR POR EL COACH. Constante de saturación (segundos) de `restComponent = exp(-avgRestSeconds / tau)`: a `tau` segundos de descanso, el componente ya cayó a `1/e≈0,368`; el grueso de la caída ocurre… | 0 | 1 | 0 |
| `LevelVolumeEntry` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `RankedLevelVolume` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `rankLevelVolume` | función | Normaliza y combina un GRUPO de `measureLevelVolume(...)` ya calculados. El caller decide qué es "el grupo" — típicamente los `workout_blocks` de una `family_id` ordenados por `level_id` (el dominio para el que se diseñó este eje), pero la… | 1 | 1 | 0 |

#### `lib/workouts/operadores.ts`

LOS OPERADORES — cambiar NÚMEROS de una pieza o de una serie de SU texto, escritos como él los escribe, y nada más.

<sub>356 líneas · 17 exports · llamantes: 5 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Operador` | tipo | *sin documentar* | 4 | 0 | 0 |
| `Mecanica` | tipo | La FAMILIA de un operador, que es lo que se cuenta en sus transiciones (P1) y lo que ordena «cuál va en la casilla»: (a) quitar/poner repeticiones o vueltas · (b) bajar/subir dosis · diagonal (trocear/concentrar) · salida · recuperación ·… | 2 | 0 | 0 |
| `FichaDeOperador` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `OPERADORES` | const | *sin documentar* | 3 | 0 | 0 |
| `Aplicado` | interfaz | Lo que devuelve un operador: el texto nuevo, ya re-leído y comprobado. | 1 | 0 | 0 |
| `cambiarReps` | función | quitarRep / ponerRep: las `Nx` de una pieza pasan a `n`. | 1 | 1 | 0 |
| `cambiarRepsDeTodas` | función | quitarRep / ponerRep en VARIAS piezas a la vez, todas en el mismo sentido: su «(a)» del mismo escalón (`6x50Z6 … + 6x50Z5` → `5x50Z6 … + 5x50Z5`, natación·Z6·mantenimiento N10→N9). Es a la (a) lo que `bajarTodas` a la (b). | 1 | 1 | 0 |
| `cambiarVueltas` | función | quitarVuelta / ponerVuelta: el `N` de `Nx(…)` pasa a `n`. | 1 | 1 | 0 |
| `cambiarDosis` | función | bajarDosis / subirDosis: la dosis de UNA pieza pasa a `dosis`. Si la pieza lleva salida y la pieza nueva tiene la suya (`salida`), se cambia a la vez: es su «(b) + salida de esa pieza» (`4x100 C/1’45 → 4x75 C/1’30`). La salida la elige qui… | 1 | 1 | 0 |
| `DosisNueva` | interfaz | Lo que pide `cambiarDosisDeTodas` para una pieza. | 1 | 0 | 0 |
| `cambiarDosisDeTodas` | función | bajarTodas / subirTodas: varias piezas a la vez, todas en el mismo sentido. La pieza que no aparece en `nuevas` se queda como está (en `bajarTodas`, la que está en el tope de su columna). | 1 | 1 | 0 |
| `cambiarRepsYDosis` | función | trocear / concentrar: la pieza pasa a `n` repeticiones de `dosis`. Es su `2x14’→3x10’` y la escalera de carrera·Z4·N10 (6x4’→5x5’→4x7’→3x10’). El `n` y la `dosis` los decide quien llama (`ceil_grano(V/n')`). | 1 | 1 | 0 |
| `cambiarSalida` | función | abrirSalida / cerrarSalida: la salida de una pieza pasa a `salida` (la SUYA). | 1 | 1 | 0 |
| `cambiarRecuperacion` | función | masRecup / menosRecup: la `r=` EN TIEMPO de una pieza pasa a `segundos`. La `r=` en metros y la `R=` no se mueven nunca (§8.2): salen `fijo`. | 1 | 1 | 0 |
| `quitarUltimaSerie` | función | quitarUltimaSerie: fuera la ÚLTIMA pieza de una cadena de ≥3 piezas sueltas (`…; 3’PZ6/bajada; 1’all out` → `…; 3’PZ6/bajada`). Es el único operador que borra texto, y por eso el único que se comprueba contra la forma ENTERA: el árbol nuev… | 2 | 1 | 0 |
| `Redondeo` · | tipo | Cómo se redondea una dosis en proporción (lo pone quien llama). | 0 | 0 | 0 |
| `bajarTodasEnProporcion` | función | La mecánica (b) de su doctrina en proporción —«BAJAR LOS METROS de las series en proporción: 10x400Z4 → 10x300Z4»— sobre un texto sin celda (los calentamientos). TODA pieza de trabajo tiene que poder moverse (si una no se localiza en el te… | 1 | 1 | 0 |

#### `lib/workouts/parser-catalogo-235-fixture.ts`

Fixture REAL: las 235 descripciones que viven hoy en `workouts` con `structure_status='partial'` (catálogo en vivo, Supabase nlxoxzvtykvjuzbwkubs, capturadas 2026-08-10 durante la ampliación de gramática del parser). NO son casos sintéticos — son el texto exacto del entrenador, con el `zone_amount` que ya tiene guardado como referencia (medido en `measure_unit`, escopado a la zona de SU celda del…

<sub>1913 líneas · 2 exports · llamantes: 0 de app, 1 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Catalogo235Case` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `CATALOGO_235_PARTIAL` | const | *sin documentar* | 0 | 1 | 0 |

#### `lib/workouts/parser.ts`

Parser PURO de descripciones de entreno (texto de Borja) → `WorkoutStructure`.

<sub>3221 líneas · 5 exports · llamantes: 56 de app, 20 de test, 4 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DisciplineCode` | tipo | *sin documentar* | 42 | 0 | 4 |
| `FlattenedNote` · | interfaz | Una FORMA que el parser no supo representar y guardó como algo más simple. | 0 | 0 | 0 |
| `ParseResult` | interfaz | *sin documentar* | 4 | 0 | 0 |
| `normalizeNotation` | función | El Excel de Borja mezcla comillas RECTAS y TIPOGRÁFICAS para minutos/segundos: minutos: `'` U+0027, `’` U+2019, `‘` U+2018, `′` U+2032 (prima) segundos: `"` U+0022, `”` U+201D, `“` U+201C, `″` U+2033 (doble prima) Aquí TODAS se colapsan a… | 4 | 0 | 0 |
| `parseWorkoutDescription` | función | *sin documentar* | 36 | 20 | 3 |

#### `lib/workouts/piso-descanso.ts`

EL PISO DE DESCANSO DE UNA CELDA, aplicado a composiciones. Módulo HOJA.

<sub>190 líneas · 7 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `pisoDescansoDeCelda` | función | Piso de descanso (s) de una celda del catálogo. **Única entrada** de todo el catálogo a este parámetro: delega en `zoneRestFloorSeconds` (`lib/ai/swim/session-validity.ts`), que es donde vive la tabla y donde el entrenador la calibra. | 3 | 1 | 0 |
| `DescansoBajoPiso` | interfaz | Una parte cuyo recupero explícito cae por debajo del piso de su zona. | 1 | 0 | 0 |
| `partesBajoPiso` | función | Las partes de una composición cuyo recupero EXPLÍCITO queda por debajo de `piso`. | 2 | 1 | 0 |
| `SalidasBajoPiso` | interfaz | El resultado de pasar el piso por las SALIDAS (`c/…`) de una composición. | 1 | 0 | 0 |
| `salidasBajoPiso` | función | Pasa el piso de la zona por las SALIDAS de una composición. | 2 | 1 | 0 |
| `PisoDesmentido` | interfaz | El piso de una zona, desmentido por los entrenos que el entrenador escribe de verdad. | 1 | 0 | 0 |
| `pisoDesmentidoPorElEntrenador` | función | ¿Alguno de los textos DEL ENTRENADOR incumple el piso de esta zona? | 1 | 0 | 0 |

#### `lib/workouts/progression.ts`

Funciones PURAS de progresión sobre la estructura de un entreno (`WorkoutStructure`). Aplican sobrecarga progresiva de forma inmutable: "+1 repetición la semana que viene", subir zona, alargar duración, escalar distancia, reducir recuperación...

<sub>311 líneas · 7 exports · llamantes: 27 de app, 7 de test, 2 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `addReps` | función | Suma `delta` repeticiones a los `repeat`. - `target = "outermost"` (por defecto): solo los `repeat` de primer nivel. - `target = "all"`: todos los `repeat` del árbol (recursivo). | 1 | 1 | 0 |
| `scaleDuration` | función | Escala todas las duraciones (`duration_s`) del árbol por `factor` (1.1 = +10%). Redondea a segundos enteros. También escala `send_off_s` (salida cada, natación) para mantener la coherencia del bloque. | 1 | 1 | 0 |
| `scaleDistance` | función | Escala todas las distancias (`distance_m`) del árbol por `factor` y redondea al múltiplo `roundTo` más cercano (por defecto 25 m — sensato en natación; usa 100 para carrera/ciclismo). | 1 | 1 | 0 |
| `shiftZone` | función | Sube/baja todas las zonas del árbol `delta` niveles (Z4 +1 → Z5), con clamp en [Z1, Z8]. Afecta a `target`, `ramp_from` y `ramp_to`. Si un target no tiene zona en formato "ZN" (p.ej. solo `modifier`), se deja igual. | 1 | 1 | 0 |
| `reduceRest` | función | Reduce la recuperación (pasos `rest`) por un factor multiplicativo y/o restando segundos fijos, con un mínimo de seguridad. | 1 | 1 | 0 |
| `WorkloadSummary` | interfaz | Resumen de carga total de un entreno, expandiendo los `repeat` (reps × suma de children). Útil para comparar progresión semana a semana (E7) y para sanity-checks. | 3 | 0 | 0 |
| `summarizeWorkload` | función | *sin documentar* | 27 | 7 | 2 |

#### `lib/workouts/reparse-laps.ts`

reparse-laps — re-parseo a mano de la NOTACIÓN de los laps de un entreno.

<sub>117 líneas · 4 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LapsStatus` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ReparseLapsResult` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `lapsToNotation` | función | Renderiza una estructura como notación legible del coach. Devuelve "" si no hay estructura o si el stringify falla (no debería, pero es defensivo). | 1 | 1 | 0 |
| `reparseLaps` | función | Re-parsea la notación editada a mano. Si el texto coincide con la notación original (`originalLaps`), devuelve los laps originales intactos para PRESERVAR los metadatos de natación (stroke/mode/equipment) que el parser no captura. Si el co… | 1 | 1 | 0 |

#### `lib/workouts/repertorio-de-descanso.ts`

LO QUE ÉL ESCRIBE DE DESCANSO, Y NADA MÁS: repertorio y horquilla. Módulo HOJA.

<sub>493 líneas · 14 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `REPERTORIO_DE_DESCANSO_M` | const | SU LISTA DE DESCANSOS DE NATACIÓN, en metros. **Su decisión, literal:** *«Que elija de tu lista {50, 100, 200}»*. | 0 | 1 | 0 |
| `HORQUILLA_ENTRE_BLOQUES_M` | const | SUS EXTREMOS DE `R=` ENTRE BLOQUES EN NATACIÓN, en metros y POR ZONA. | 0 | 1 | 0 |
| `HORQUILLA_ENTRE_BLOQUES_S` · | const | SUS EXTREMOS DE `R=` ENTRE BLOQUES EN TIEMPO, por zona — carrera y ciclismo. | 0 | 0 | 0 |
| `HorquillaDeDescanso` · | interfaz | El suelo y el techo de una zona, con la población de la que salen. | 0 | 0 | 0 |
| `N_MINIMO_DE_HORQUILLA` | const | CUÁNTAS MARCAS SUYAS HACEN FALTA para acotar una zona. | 0 | 1 | 0 |
| `HORQUILLA_DE_DESCANSO_S` | const | SUS EXTREMOS POR ZONA, en segundos — carrera y ciclismo. | 0 | 1 | 0 |
| `CorteDePieza` · | interfaz | EL CORTE DE PIEZA: dónde una zona deja de tener UNA horquilla y pasa a tener DOS, según lo larga que sea la pieza. | 0 | 0 | 0 |
| `CORTE_DE_PIEZA_S` | const | *sin documentar* | 0 | 1 | 0 |
| `corteDePieza` | función | EL CORTE DE UNA CELDA, o `null` donde esa coordenada no tiene ninguno. | 0 | 1 | 0 |
| `horquillaDeDescanso` | función | LA HORQUILLA DE UNA CELDA, o `null` cuando esa zona no tiene corpus con el que acotarla. `null` significa «no se acota», nunca «se acota a cero». | 0 | 1 | 0 |
| `repertorioDeDescansoM` | función | SU LISTA DE DESCANSOS EN METROS para una celda, o `null` donde no la hay. | 0 | 1 | 0 |
| `delRepertorio` | función | EL VALOR DE LA LISTA MÁS CERCANO A `valor`. Nunca devuelve nada de fuera. | 0 | 1 | 0 |
| `AcotadoDeDescanso` · | interfaz | LA RECUPERACIÓN ACOTADA A LO QUE ÉL ESCRIBE, por unidad. | 0 | 0 | 0 |
| `acotadoDeDescanso` | función | EL ACOTADO DE UNA CELDA, listo para pasárselo a `buildCellMatrixSkeleton`. | 1 | 1 | 0 |

#### `lib/workouts/rescale-notation.ts`

REESCALAR LAS DURACIONES de una notación de bici o carrera, in situ —lo que usa `assignment-prescription.ts` para conciliar un texto de catálogo con la duración del plan— sin reimprimir nada: se localizan los números en el texto, se sustituyen y se RE-PARSEA para comprobar que solo cambiaron ellos.

<sub>186 líneas · 4 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `redondearAMinutos` | función | En bici y carrera no hay largos de piscina: la unidad natural en la que él escribe es el MINUTO (`10' Z1 · 3' Z2 · 2' Z3`). La mecánica es la misma —bajar la dosis en proporción sin tocar nada más— y las garantías también: escáner contrast… | 1 | 0 | 0 |
| `candidatosDeMinutos` · | función | Números del texto que son MINUTOS: un entero seguido de `'` (o `’`) que NO lleve detrás los segundos de un minutaje compuesto (`2'30"` es un tiempo de salida, no una dosis). | 0 | 0 | 0 |
| `DuracionReescalada` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `reescalarDuraciones` | función | Mecánica (b) para bici/carrera: baja los MINUTOS en proporción, sin tocar zonas, estructura ni prosa. `null` si no se puede con garantías. | 1 | 1 | 0 |

#### `lib/workouts/segmentar-sesion.ts`

SEGMENTAR UNA SESIÓN PEGADA en preparación / activación / bloque principal / vuelta a la calma.

<sub>681 líneas · 19 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `RolSegmento` | tipo | El papel de un trozo dentro de la sesión. | 2 | 1 | 0 |
| `ROLE_LABEL_PREFIX` | const | Etiqueta de rol al inicio de la línea ("Calentamiento:", "Main set:"). Sin dígitos a propósito: un send-off escrito con dos puntos ("8x100 c/1:40") no puede confundirse con una etiqueta y perder medio set. | 2 | 0 | 0 |
| `ETIQUETA_ROL` | const | Cómo se le dice a cada papel EN PANTALLA. En su idioma, nunca el código. | 3 | 1 | 0 |
| `Isla` · | interfaz | Una isla: un trozo de la descripción, con su sitio exacto en el original. | 0 | 0 | 0 |
| `FormaSesion` | tipo | La forma que tiene la sesión, una vez clasificada. | 1 | 0 | 0 |
| `SesionClasificada` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `TramoSesion` · | interfaz | Un tramo de islas contiguas del mismo papel, ya unido. | 0 | 0 | 0 |
| `norm` | función | Comillas tipográficas, `×`, espacio duro y espacios repetidos. | 1 | 1 | 0 |
| `splitIslands` | función | *sin documentar* | 1 | 1 | 0 |
| `zonesIn` · | función | *sin documentar* | 0 | 0 | 0 |
| `maxZone` | función | *sin documentar* | 0 | 1 | 0 |
| `TrozoTiempo` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `timePieces` · | función | Trozos de tiempo de una isla, con los multiplicadores ENCADENADOS resueltos ("3x 4x20\"" = 12 repeticiones de 20"). Ignora los descansos ("/2'", "R'=3'"). | 0 | 0 | 0 |
| `VolumenEstimado` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `estimateVolume` | función | `{ unidad, cantidad }` — INTERPRETACIÓN, se guarda aparte del literal. | 0 | 1 | 0 |
| `classifyUnits` | función | El algoritmo de anclado a los bordes, sobre UNIDADES cualesquiera. | 1 | 0 | 0 |
| `classifySession` | función | *sin documentar* | 0 | 1 | 0 |
| `mergeRuns` | función | Une islas contiguas del mismo rol en UN segmento, cortando del texto original. | 0 | 1 | 0 |
| `mainZoneOf` | función | *sin documentar* | 0 | 1 | 0 |

#### `lib/workouts/sesion-leida.ts`

LA SESIÓN LEÍDA — un entreno suyo con cada número localizado en su texto.

<sub>656 líneas · 20 exports · llamantes: 6 de app, 3 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CampoNumerico` · | tipo | El campo del árbol que mide un número. | 0 | 0 | 0 |
| `RolDeNumero` · | tipo | Qué es un número en SU entreno. - `veces` — las repeticiones de UNA pieza (`8x50`). - `vueltas` — las de un `Nx(…)` que envuelve una serie entera. - `dosis` — cuánto mide una pieza (`50`, `4’`, `3’30`). - `salida` — su `C/1’15`. - `recuper… | 0 | 0 | 0 |
| `Escritura` · | tipo | Cómo está ESCRITO el número (para volver a escribirlo igual). | 0 | 0 | 0 |
| `NumeroLeido` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `PapelDePieza` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `PiezaLeida` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `SesionLeida` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `escanearNumeros` · | función | Números del texto. Léxico y deliberadamente generoso: lo que vea de más sale INERTE en el sondeo. Solo descarta lo que es seguro que no es una medida: dígitos pegados a una letra (zona `Z4`, `PZ5`, respiración `C3`, marcas `RT200`), porcen… | 0 | 0 | 0 |
| `escribirTiempo` | función | Un TIEMPO en su notación. Por debajo del minuto en segundos (`45"`); desde el minuto, `4’` o `3’30` — sin comillas detrás de los segundos salvo que el número que se sustituye ya las llevara (`2’45"`). El apóstrofo es el que él usó en ese n… | 0 | 1 | 0 |
| `escribirNumero` · | función | El texto con que se escribe `valor` (en la unidad del CAMPO) en el sitio de `n`. | 0 | 0 | 0 |
| `CambioDeCampo` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `diferencias` | función | Qué campos numéricos cambian de `a` a `b`. `"forma"` si no tienen la misma forma (pasos, tipos, campos presentes); `"otro"` si cambia algo que no es un número (zona, nota, material, estilo, modificador). | 2 | 1 | 0 |
| `pasoEn` · | función | El paso de una ruta (`"0.2.1"`). | 0 | 0 | 0 |
| `OpcionesDeLectura` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `volumenDeTrabajo` | función | Volumen de trabajo de una estructura (sin la recuperación activa). | 1 | 0 | 0 |
| `leerSesion` | función | Lee un texto suyo. `null` si el lector no saca estructura (`unparsed`). | 5 | 3 | 0 |
| `CambioPedido` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `Reescrito` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `reescribir` | función | Cambia NÚMEROS en su texto y comprueba con el lector que solo ha cambiado lo pedido. `null` si: · se pide mover un número `fijo` (`R=`, `r=` en metros — §8.2); · un valor no se puede escribir como él lo escribe; · el texto nuevo no se lee,… | 3 | 1 | 0 |
| `normalizarTexto` | función | Su texto, para comparar: sin espacios, comillas unificadas, sin separador final. | 3 | 2 | 0 |

#### `lib/workouts/session-zone-split.ts`

REPARTO POR ZONA de un entreno estructurado (`WorkoutStructure`).

<sub>196 líneas · 4 exports · llamantes: 7 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `RAMP_SPLIT_FRACTION` | const | CONVENCIÓN DE DOSIS DE RAMPA (elegida aquí, documentada para el resto del motor — `summarizeWorkload` en `progression.ts` la reusa): | 1 | 0 | 0 |
| `ZoneSplitUnit` | tipo | Unidad en la que está expresado el reparto de una structure. | 1 | 0 | 0 |
| `SessionZoneSplit` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `sessionZoneSplit` | función | Reparte la DOSIS de un entreno estructurado por zona. | 6 | 2 | 0 |

#### `lib/workouts/stringify.ts`

Stringify PURO: `WorkoutStructure` → texto en la notación de Borja.

<sub>371 líneas · 2 exports · llamantes: 19 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DisciplineCode` | tipo | *sin documentar* | 11 | 0 | 0 |
| `stringifyStructure` | función | *sin documentar* | 10 | 1 | 0 |

#### `lib/workouts/structure-loss.ts`

¿Guardar esta estructura DESTRUIRÍA lo que ya había guardado?

<sub>478 líneas · 7 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MedidaEstructura` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `medirEstructura` | función | Mide una estructura. `null`/vacía mide cero en todo — que es exactamente lo que hace falta: si la nueva es `null`, la pérdida es TODO lo que había. | 1 | 1 | 0 |
| `PerdidaEstructura` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `perdidaAlGuardar` | función | ¿Pasar de `antes` a `despues` PIERDE contenido? | 3 | 1 | 0 |
| `DesfaseNotacion` · | interfaz | ¿Van a quedar juntos un texto y una estructura que dicen CANTIDADES DISTINTAS? | 0 | 0 | 0 |
| `desfaseNotacion` | función | *sin documentar* | 1 | 1 | 0 |
| `mismaEstructura` | función | ¿Son estas dos estructuras LA MISMA, con independencia del orden de claves? | 1 | 1 | 0 |

#### `lib/workouts/structure-to-description.ts`

structure-to-description — PURE helper (no server-only).

<sub>202 líneas · 6 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ProposedBlock` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `ProposedMeta` | interfaz | *sin documentar* | 4 | 1 | 0 |
| `ProposedWorkoutStructure` | interfaz | *sin documentar* | 4 | 1 | 0 |
| `formatDurationShort` | función | Segundos → duración corta en castellano (`1'30"`). | 1 | 1 | 0 |
| `structureToDescription` | función | Converts a proposed workout structure + meta into a compact Spanish description. Format example: "3x10' Z4 con 5' Z1 recovery — Natación, Z4, 45', Objetivo: umbral" | 0 | 1 | 0 |
| `structureToCustomDescription` | función | Returns a multi-line description suitable as `custom_description` for a `workout_assignments` row. More verbose than `structureToDescription`. | 1 | 1 | 0 |

#### `lib/workouts/structure.ts`

Modelo de datos PURO para entrenos estructurados (árbol de pasos parseable).

<sub>368 líneas · 25 exports · llamantes: 101 de app, 54 de test, 7 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `STRUCTURE_STATUSES` | const | Valores válidos de `workouts.structure_status`. - `parsed` — parseado por completo desde la descripción (regex o LLM). - `partial` — parseado parcialmente; quedan partes en `note`/sanity-check falló. - `manual` — construido / editado a man… | 0 | 1 | 0 |
| `StructureStatus` | tipo | *sin documentar* | 5 | 0 | 0 |
| `structureStatusSchema` ⚠️ | const | *sin documentar* | 0 | 0 | 0 |
| `targetSchema` · | const | Objetivo de intensidad de un paso. - `zone` — código de zona "Z1".."Z8" (intensidad principal). - `pct_low` — % del umbral (límite inferior). Lo rellena más tarde la fase de progresión/zonas; opcional en el parseo inicial. - `pct_high` — %… | 0 | 0 | 0 |
| `Target` | tipo | *sin documentar* | 11 | 0 | 0 |
| `progressionSchema` · | const | `4x50/10" PROG 1-4`, `6x50/10" prog 1-3`. | 0 | 0 | 0 |
| `StepProgression` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SWIM_STROKES` | const | Estilo de nado de un paso (solo natación). Es el principal eje de variedad de los entrenos de natación. Opcional: los entrenos antiguos / de otras disciplinas no lo llevan. - `crol` — crol / estilo libre (front crawl). - `espalda` — espald… | 6 | 1 | 0 |
| `SwimStroke` | tipo | *sin documentar* | 8 | 0 | 0 |
| `swimStrokeSchema` · | const | *sin documentar* | 0 | 0 | 0 |
| `SWIM_MODES` | const | Modo de ejecución de un paso de natación. Permite distinguir nado completo de trabajo segmentado (patada/brazada) o técnico, que es otra fuente de variedad clásica en natación. - `nado` — nado completo (por defecto si se omite). - `patada`… | 5 | 1 | 0 |
| `SwimMode` | tipo | *sin documentar* | 10 | 0 | 0 |
| `swimModeSchema` · | const | *sin documentar* | 0 | 0 | 0 |
| `SWIM_EQUIPMENT` | const | Material de natación de un paso. Es una lista porque suelen combinarse (p.ej. `palas` + `pull_buoy`). Opcional. | 6 | 1 | 0 |
| `SwimEquipment` | tipo | *sin documentar* | 14 | 2 | 0 |
| `swimEquipmentSchema` · | const | *sin documentar* | 0 | 0 | 0 |
| `STEP_TYPES` | const | Tipo de paso: - `repeat` — bloque repetido N veces sobre `children` (anidamiento). - `interval` — esfuerzo (distancia XOR duración) con `target`. - `rest` — descanso/recuperación (distancia XOR duración). - `ramp` — rampa de intensidad de… | 0 | 1 | 0 |
| `StepType` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `stepTypeSchema` · | const | *sin documentar* | 0 | 0 | 0 |
| `Step` | interfaz | Nodo del árbol de pasos. La forma base es laxa (todos los campos opcionales salvo `type`); la coherencia entre `type` y los campos requeridos se valida en `.superRefine` para poder dar mensajes de error precisos y soportar la recursión vía… | 52 | 17 | 1 |
| `stepSchema` · | const | *sin documentar* | 0 | 0 | 0 |
| `WorkoutStructure` | interfaz | Estructura completa de un entreno: lista ordenada de pasos de primer nivel. `version` permite migrar el formato del JSON en el futuro sin ambigüedad. | 82 | 48 | 6 |
| `workoutStructureSchema` | const | *sin documentar* | 3 | 2 | 0 |
| `isValidStructure` | función | Type guard: ¿`value` es una `WorkoutStructure` válida? Usa `safeParse` para no lanzar. Útil al leer `structure jsonb` de la DB (que es `unknown`). | 40 | 11 | 4 |
| `emptyStructure` | función | Estructura vacía válida (sin pasos). Punto de partida para el editor. | 1 | 1 | 0 |

#### `lib/workouts/tp-csv.ts`

EL LECTOR DE CSV DE TRAININGPEAKS — el ÚNICO. Trocea el texto de un CSV en filas de celdas (RFC 4180: comillas, comas y saltos de línea dentro de comillas, comillas dobladas), tolerando CRLF y un BOM al principio.

<sub>72 líneas · 2 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `OpcionesCsv` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `parseCsv` | función | Parser CSV mínimo con comillas y saltos de línea dentro de campo. | 2 | 1 | 0 |

#### `lib/workouts/tp-import-plan.ts`

LA PASADA EN SECO — qué va a pasar si escribe, contado, antes de escribir.

<sub>420 líneas · 10 exports · llamantes: 2 de app, 1 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EstadoFila` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `FilaDelPlan` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `CeldaDelPlan` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `SufijoPendiente` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PlanDeImportacion` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `CasillaGuardada` | interfaz | Una casilla tal y como está hoy en la base. | 1 | 1 | 1 |
| `NIVELES` · | const | Los diez niveles y los diez peldaños de una celda completa. | 0 | 0 | 0 |
| `PELDANOS` · | const | *sin documentar* | 0 | 0 | 0 |
| `planificarImportacion` | función | Compara lo que él trae contra lo que hay guardado y devuelve el plan. | 1 | 1 | 1 |
| `describirHuecos` | función | Los huecos, dichos como se leen: **«N7, N8 y N9 enteros»**, no una lista de treinta pares de números. Un nivel al que le faltan los diez peldaños se nombra por el nivel; al que le faltan tres, por sus tres peldaños. | 1 | 1 | 1 |

#### `lib/workouts/tp-title-coordinate.ts`

EL TÍTULO ES LA COORDENADA — la gramática, y nada más.

<sub>241 líneas · 4 exports · llamantes: 3 de app, 1 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TpTitleCoordinate` | interfaz | La coordenada que él escribe en el TÍTULO del entreno en TrainingPeaks. | 2 | 0 | 0 |
| `SUFIJO_OBJETIVO_CONFIRMADO` | const | Los sufijos de objetivo CONFIRMADOS. Nada más entra aquí sin evidencia. | 1 | 1 | 0 |
| `normalizarSufijo` | función | Mayúsculas y sin separadores: `D.A` → `DA`, `D-AR` → `DAR`. | 2 | 1 | 0 |
| `leerCoordenadaDelTitulo` | función | `10N.TOP-Z6.D.A` → nivel 10, peldaño 10, Z6, objetivo `desarrollo_activar`. | 1 | 1 | 1 |

#### `lib/workouts/tp-zip.ts`

ABRIR EL ZIP DE "EXPORT DATA" DE TRAININGPEAKS.

<sub>229 líneas · 5 exports · llamantes: 2 de app, 1 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ZipIlegible` | clase | Lo que un ZIP ilegible cuenta de sí mismo. Nunca «no hay datos». | 2 | 1 | 0 |
| `TextoNoEsUtf8` | clase | Un fichero que no está en UTF-8. Se para y se dice; no se adivina. | 2 | 1 | 0 |
| `decodificarUtf8` | función | Bytes → texto, y **si no son UTF-8 se PARA**. | 2 | 1 | 0 |
| `pareceZip` | función | ¿Estos bytes empiezan por la firma de un ZIP? | 2 | 1 | 0 |
| `leerCsvDelZip` | función | Saca del ZIP el `workouts.csv` (o, si no está, el único CSV que haya). | 2 | 1 | 1 |

#### `lib/workouts/trainingpeaks-format.ts`

Formateo PURO de un entreno del modelo dual → texto pegable en TrainingPeaks.

<sub>563 líneas · 8 exports · llamantes: 14 de app, 3 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DisciplineCode` | tipo | *sin documentar* | 12 | 0 | 0 |
| `structureToTrainingPeaksLaps` | función | Serializa la ESTRUCTURA (laps) de un entreno a texto pegable en TrainingPeaks. Una línea por paso de primer nivel. Cada línea es la notación clara del coach (`8x100 crol nado palas @ Z3 (112-120% CSS) c/1'40"`). En natación incluye estilo/… | 1 | 2 | 0 |
| `TrainingPeaksDual` | interfaz | Resultado dual de `workoutToTrainingPeaks`. | 7 | 0 | 0 |
| `workoutToTrainingPeaks` | función | Devuelve las DOS cadenas del modelo dual listas para copiar a TrainingPeaks: - `laps`: la estructura formateada (ver `structureToTrainingPeaksLaps`). - `description`: la prosa tal cual (con un saneado mínimo de espacios). | 3 | 1 | 0 |
| `PieceSegment` | interfaz | Un segmento de una pieza de calentamiento/vuelta a la calma tal y como vive en `session_segments`: o referencia un workout con su propia `structure`/ `description`, o trae solo su texto suelto (columna `custom_description` cuando `workout_… | 3 | 0 | 0 |
| `pieceToTrainingPeaks` | función | Resuelve los segmentos de una pieza de calentamiento/vuelta a la calma (`workout_sessions` con `piece_kind`) a un `TrainingPeaksDual`. | 3 | 2 | 0 |
| `composeTrainingPeaksSession` | función | Compone calentamiento + principal + vuelta a la calma en un ÚNICO texto pegable por sección (laps y descripción por separado — mismo contrato dual que el resto del módulo). Encargo del coach: *"la idea sería que se copiara con su calentami… | 3 | 1 | 0 |
| `describeTrainingPeaksScope` | función | Describe en prosa corta QUÉ va a copiar el botón, para su `title`/tooltip: "calentamiento + principal + vuelta a la calma", "calentamiento + principal", "principal + vuelta a la calma", o "el bloque principal" cuando el bloque no tiene nin… | 2 | 0 | 0 |

#### `lib/workouts/verificar-columna.ts`

VERIFICA una columna de niveles (N1..N10) contra la doctrina del entrenador.

<sub>240 líneas · 5 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `NivelColumna` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `HallazgoColumna` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `VerificacionColumna` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `MAX_VALORES_DISTINTOS` | const | Máximo de textos distintos tolerado en una columna de 10 niveles. Medido sobre sus escaleras reales: la mediana es 7 y sus columnas de natación van de 2 a 5. Diez de diez es la rampa suave que su doctrina prohíbe. Se expone porque es un PA… | 0 | 1 | 0 |
| `verificarColumna` | función | Comprueba las reglas de escalado de nivel que su doctrina fija y que hoy solo viven dentro de un prompt. `poolLengthM` solo aplica a natación. | 1 | 1 | 0 |

#### `lib/workouts/vocabulario-natacion.ts`

SU GLOSARIO DE NATACIÓN — **UN SOLO SITIO**.

<sub>225 líneas · 8 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SWIM_VOCAB` | const | SU diccionario, dictado por él. Hasta hoy `extractSwimMidProse` reconocía que estas palabras NO son una medida y las apartaba a `executionNotes` sin interpretarlas — se salvaban los metros, pero el CÓMO se nada acababa en un bolsón de text… | 1 | 0 | 0 |
| `SWIM_MARK_PATTERNS` | const | Marcas suyas que SÍ están traducidas pero que el modelo no tiene dónde guardar (no hay campo para "respiración cada 5" ni para "virajes muy largos"). Se reconocen para que no cuenten como texto sin entender, y se conservan literales en el… | 1 | 1 | 0 |
| `SWIM_PHRASES` | const | Marcas de VARIAS PALABRAS que sí caben en el modelo. Van antes que los tokens sueltos porque un token no puede ver a su vecino. | 1 | 0 | 0 |
| `ClaseDeSigla` · | tipo | De qué clase es la sigla. Decide dónde puede entrar en un título. | 0 | 0 | 0 |
| `SiglaTraducida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `GLOSARIO` | const | El glosario entero, ya traducido, ordenado por sigla. | 1 | 0 | 0 |
| `traduceSigla` | función | `AL` → aletas. `null` = no está traducida, y entonces NO se adivina. | 0 | 1 | 0 |
| `SIGLAS_TRADUCIDAS` | const | Las siglas que la app SÍ sabe traducir. Lo que no esté aquí se le pregunta. | 1 | 0 | 0 |

#### `lib/workouts/warmup-ramp.ts`

RAMPA GARANTIZADA hacia (y desde) la zona del main — invariante del ensamblador.

<sub>339 líneas · 7 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AUTO_RAMP_SOURCE` | const | Marca de los segmentos SINTÉTICOS que inserta este módulo (auditable + idempotente). | 2 | 1 | 0 |
| `RampSegmentLike` | interfaz | Lo que la rampa necesita de un segmento, POR ENCIMA de lo que pide `effectiveSegments` (`segment_kind` + `position`): la `structure` parseada (árbol de pasos con zonas) para poder LEER la zona pico y DETECTAR el puente, y un `source` para… | 1 | 0 | 0 |
| `RampUnit` · | tipo | Unidad de las distancias del puente/piso/bajada por disciplina. | 0 | 0 | 0 |
| `EnforceRampOptions` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `zoneNumber` | reexport (barril) | Lectura del código de zona. La definición vive en `@/lib/zones` (fuente única); aquí solo se reexporta porque este módulo y sus consumidores (`warmup-doctrine.ts` la sirve como `numeroDeZona`) la usan en cada paso. | 1 | 0 | 0 |
| `enforceRampToMainZone` | función | Inserta —de forma ADITIVA, DETERMINISTA e IDEMPOTENTE— el puente hacia la zona del main, el piso de calentamiento y la bajada del cooldown que falten. | 1 | 0 | 0 |
| `Target` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |

#### `lib/workouts/workout-title.ts`

Título legible de un entreno de catálogo — PURO, fuente ÚNICA.

<sub>66 líneas · 1 export · llamantes: 5 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `workoutDisplayTitle` | función | Compone "Ciclismo · Desarrollo · 8x(60\"Z6 r':60\"Z1 + 40\"Z7)". | 5 | 1 | 0 |

#### `lib/workouts/zwo-assignment.ts`

Puente PURO entre un `AssignmentRow` del dominio y el generador `.zwo`.

<sub>140 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AssignmentZwoInput` · | interfaz | Entrada de `buildZwo` derivada de un assignment. | 0 | 0 | 0 |
| `assignmentToZwoInput` · | función | Aplana un assignment (sesión / workout suelto / libre) a la entrada de `buildZwo`. Para una sesión concatena los pasos de los segmentos en orden (calentamiento → principal → vuelta a la calma) para que el primer/último paso GLOBAL decida `… | 0 | 0 | 0 |
| `assignmentZwo` | función | `ZwoResult` de un assignment, o `null` si no tiene disciplina válida (libre). Puro: seguro de llamar en cliente (predecir la etiqueta del botón) o en servidor (generar el fichero de verdad). | 1 | 0 | 0 |

#### `lib/workouts/zwo.ts`

Generador PURO de ficheros `.zwo` (Zwift Workout) desde nuestro modelo `structure`. Sin `server-only`/`use client`: es un módulo plano testeable de forma aislada (y — importante en este proyecto — seguro de importar tanto desde Server Components como desde código de cliente; un módulo `"use client"` llamado en un Server Component revienta en runtime sin que `tsc` lo detecte).

<sub>455 líneas · 7 exports · llamantes: 6 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ZwoSport` · | tipo | Deporte de un `.zwo` que sí generamos (natación queda fuera, ver §1). | 0 | 0 | 0 |
| `ZwoUnavailableReason` | tipo | Motivo por el que una sesión NO produce `.zwo` y va como texto. | 2 | 0 | 0 |
| `ZwoResult` | tipo | Resultado de generar un `.zwo`. | 2 | 0 | 0 |
| `ZwoBuildInput` · | interfaz | Entrada de `buildZwo`: metadatos + pasos ya aplanados en orden. | 0 | 0 | 0 |
| `zwoFilename` | función | Nombre de fichero seguro a partir del título (`.zwo`). | 2 | 1 | 0 |
| `buildZwo` | función | Genera un `.zwo` a partir de pasos ya aplanados. Ver decisiones de diseño en la cabecera del módulo. Devuelve `ok: false` (con motivo) cuando la sesión debe ir como texto en vez de como fichero. | 2 | 2 | 0 |
| `workoutStructureToZwo` | función | Genera un `.zwo` desde una `structure` cruda (jsonb de un workout suelto). Valida la estructura; si es null/inválida/sin pasos → `reason: "empty"`. | 2 | 2 | 0 |

### `lib/strength` — Catálogo de gimnasio

#### `lib/strength/catalog.ts`

catalog.ts — El CATALOGO de ejercicios de fuerza para triatlon.

<sub>651 líneas · 16 exports · llamantes: 14 de app, 4 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `STRENGTH_PATTERNS` | const | Patron de movimiento. Es el eje por el que se compone una sesion: se elige UN ejercicio por patron, no varios del mismo (dos sentadillas en la misma sesion es volumen redundante, no estimulo distinto). | 2 | 0 | 0 |
| `StrengthPattern` | tipo | *sin documentar* | 6 | 0 | 0 |
| `StrengthPriority` | tipo | Prioridad en el plan de triatlon. P1 — nucleo: lo que la doctrina nombra explicitamente. P2 — complemento habitual. P3 — accesorio/opcional; el motor no lo prescribe solo. | 2 | 0 | 0 |
| `STRENGTH_REGIMENS` | const | REGIMEN de prescripcion — cuatro, excluyentes. La decision de modelo mas importante del catalogo: dentro de una sesion la sentadilla va al 85% y la plancha no va a ningun %. Forzar un %1RM en todo obligaria a mentir en los accesorios. | 2 | 0 | 0 |
| `StrengthRegimen` | tipo | *sin documentar* | 4 | 0 | 0 |
| `STRENGTH_PHASES` | const | Fase de fuerza (`docs/metodologias/fuerza-resistencia.md`, tabla de fases). Distinta de `MotorPhase`: varias fases del plan mapean a la misma fase de fuerza. El mapeo vive en `session-plan.ts`. | 6 | 1 | 0 |
| `StrengthPhase` | tipo | *sin documentar* | 10 | 1 | 0 |
| `STRENGTH_PHASE_LABELS` | const | Etiquetas de coach para `STRENGTH_PHASES`. Términos ya usados en los comentarios de este fichero ("fuerza maxima" línea ~168, "adaptacion anatomica" en la nota de sentadilla goblet) — no son vocabulario nuevo, solo la primera vez que se mu… | 6 | 0 | 0 |
| `STRENGTH_EQUIPMENT` · | const | Material necesario. Vocabulario controlado y deliberadamente GRUESO: es el que habra que espejar en la ficha del atleta, donde hoy `EQUIPMENT_FLAGS` (lib/athletes/injuries.ts:183-194) no tiene NINGUN material de gimnasio. Sin saber si el a… | 0 | 0 | 0 |
| `StrengthEquipment` | tipo | *sin documentar* | 5 | 0 | 0 |
| `STRENGTH_PATTERN_LABELS` | const | Etiquetas de coach para `STRENGTH_PATTERNS` — usadas por la pantalla Biblioteca > Gimnasio (components/library/gym-catalog-view.tsx) para mostrar el patrón de cada ejercicio del catálogo. No existían antes de esa pantalla (el motor solo co… | 4 | 0 | 0 |
| `STRENGTH_REGIMEN_LABELS` | const | Etiquetas de coach para `STRENGTH_REGIMENS`. El régimen es del EJERCICIO (esta tabla), no de la prescripción — ver el comentario de `regimen` más arriba. Mismo vocabulario que ya usa `strength-actions.ts` en sus mensajes de validación, sol… | 1 | 0 | 0 |
| `StrengthExercise` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `STRENGTH_CATALOG` | const | El catalogo: 39 ejercicios (9 P1, 15 P2, 15 P3). | 1 | 2 | 0 |
| `strengthExerciseByCode` | función | Ejercicio por `code`, o `undefined` si no existe. | 0 | 2 | 0 |
| `strengthExercisesForPhase` | función | Ejercicios que sirven a una fase, opcionalmente filtrados por material disponible y prioridad maxima. | 1 | 1 | 0 |

#### `lib/strength/gym-screen.ts`

gym-screen.ts — La capa PURA de Biblioteca > Gimnasio.

<sub>714 líneas · 32 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GymExerciseRowLike` | interfaz | Lo que devuelve `listGymExercises`. Deliberadamente laxo en `pattern`, `regimen` y `phases`: son `text` en la base y nada garantiza que un valor nuevo no aparezca ahi antes que en el tipo. Un valor desconocido se trata como desconocido, no… | 1 | 1 | 0 |
| `GYM_QUIEN_ELIGE` · | const | `P1 · nucleo` en pantalla es codigo de maquina: el numero va delante de la palabra que lo explica, y lo que de verdad importa —quien elige— no se dice en ningun sitio. Aqui se dice. | 0 | 0 | 0 |
| `quienElige` | función | *sin documentar* | 2 | 1 | 0 |
| `FotoPorConfirmar` · | interfaz | Las 6 que `scripts/seed-strength-media.ts:22-32` (archivo 2026-10-11-scripts-versionados) marca como ANALOGAS: «no son la foto exacta, son el vecino mas parecido del dataset». El script exige `--include-analogs` mas el OK explicito del ent… | 0 | 0 | 0 |
| `GYM_FOTOS_POR_CONFIRMAR` · | const | *sin documentar* | 0 | 0 | 0 |
| `GYM_SIN_FOTO_A_PROPOSITO` · | const | Los 3 que se dejaron SIN foto a proposito: no habia ninguna fiel en la fuente y se prefirio el hueco a una que enganara (`seed-strength-media.ts` (archivo 2026-10-11-scripts-versionados)). | 0 | 0 | 0 |
| `GYM_MEDIA_PROCEDENCIA` | const | Procedencia de toda la media del catálogo. Se enseña en la ficha. | 1 | 0 | 0 |
| `MotivoNoEntra` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `Papel` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `DosisVista` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `FilaGimnasio` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `GrupoGimnasio` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `Poblaciones` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `VistaGimnasioOpts` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `VistaGimnasio` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `textoDeDosis` | función | `4 × 5 · 80 % 1RM · R 2m30` — la notación de la pantalla, no la del histórico. | 0 | 1 | 0 |
| `componerVistaGimnasio` | función | Compone la vista entera. Determinista y pura: los mismos parámetros dan siempre la misma tabla, igual que el motor. | 2 | 1 | 0 |
| `textoDelMotivo` | función | *sin documentar* | 1 | 0 | 0 |
| `CasillaCobertura` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `Cobertura` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `calcularCobertura` | función | *sin documentar* | 1 | 1 | 0 |
| `CampoDivergente` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `Divergencia` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `divergenciasConElCodigo` | función | Compara las filas de la base contra `lib/strength/catalog.ts`, que es la fuente del seed. | 1 | 1 | 0 |
| `codigosSoloEnLaBase` | función | Filas de la base cuyo `code` no está en el catálogo del código. | 1 | 0 | 0 |
| `codigosSoloEnElCodigo` | función | Ejercicios del código que no están en la base. | 1 | 1 | 0 |
| `ResumenCatalogo` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `resumirCatalogo` | función | *sin documentar* | 1 | 1 | 0 |
| `StrengthPattern` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `StrengthPhase` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `StrengthPriority` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |
| `StrengthRegimen` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |

#### `lib/strength/session-plan.ts`

session-plan.ts — De la FASE a los EJERCICIOS concretos de una sesion.

<sub>449 líneas · 8 exports · llamantes: 2 de app, 1 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `strengthPhaseForMotorPhase` | función | Mapeo de la meta-fase del motor a la fase de FUERZA (`fuerza-resistencia.md`, tabla "Fases de la fuerza y su mapeo"). | 1 | 1 | 0 |
| `strengthPhaseLabel` | función | Etiqueta legible de una fase de fuerza (para titulos de sesion). | 0 | 1 | 0 |
| `StrengthPhaseShapeView` · | interfaz | PROYECCION de solo lectura de `PHASE_SHAPES`, para que una pantalla pueda ensenar lo que la fase PIDE — no solo lo que consigue llenar. | 0 | 0 | 0 |
| `strengthPhaseShape` | función | *sin documentar* | 1 | 0 | 0 |
| `StrengthSessionItem` | interfaz | Una linea de la sesion de fuerza. `pct1rm`, `reps` y `durationS` son MUTUAMENTE dependientes del regimen — ver `catalog.ts`, STRENGTH_REGIMENS. | 1 | 0 | 0 |
| `BuildStrengthSessionOpts` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `buildStrengthSession` | función | Construye la sesion de fuerza de una fase. | 2 | 1 | 1 |
| `formatStrengthItem` | función | Una linea en el formato del entrenador — la dosis va en el texto, como en su historico (`4 x 5 (10) ~80% 1RM. R:2m30`). | 0 | 1 | 0 |

### `components/library` — Pantallas

#### `components/library/adapt-to-levels-dialog.tsx`

*Sin docblock de cabecera.*

<sub>819 líneas · 1 export · llamantes: 3 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AdaptToLevelsDialog` | componente | *sin documentar* | 3 | 0 | 0 |

#### `components/library/block-detail-structure-view.tsx`

Pretty-renders the `structure` jsonb of a workout_block.

<sub>190 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BlockDetailStructureView` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/block-ladder-view.tsx`

TUS PELDAÑOS — lo que el entrenador escribió, tal como lo escribió.

<sub>1185 líneas · 14 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LadderRung` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `knownTotalDuration` | función | Duración total del peldaño, **o `null` si no se puede saber entera**. | 0 | 1 | 0 |
| `knownTotalDistance` | función | Distancia total del peldaño, **o `null` si no se puede saber entera**. | 0 | 1 | 0 |
| `structureToPlainText` · | función | Texto plano de NUESTRA lectura de la estructura. Ya NO es lo que se pinta en la columna — eso es su `description`. Vive en el `title` de la celda (para que se pueda ver de dónde salen el volumen y las zonas) y sirve de red por si un peldañ… | 0 | 0 | 0 |
| `coachNotation` | función | Lo que se PINTA en la columna Notación: su texto, tal cual. Solo si el peldaño llegara sin texto se cae a nuestra lectura (hoy, 0 de 3.416). | 0 | 1 | 0 |
| `puedeHeredarLaZonaDeLaCelda` | función | ¿Pueden los pasos de TRABAJO mudos heredar la zona de la celda? Guard de unanimidad, copiado de `canInheritZone`: | 0 | 1 | 0 |
| `zonasEscritasEnConflicto` | función | Las zonas de TRABAJO que él escribió y que NO son la de la celda. Vacío si no hay conflicto. Es la otra mitad de la misma pregunta: cuando esto trae algo, `puedeHeredarLaZonaDeLaCelda` es false y el peldaño se mide por lo suyo. | 0 | 1 | 0 |
| `ZonasDelPeldano` · | interfaz | Lo que la fila necesita saber de sus zonas, resuelto una sola vez. | 0 | 0 | 0 |
| `zonasDelPeldano` · | función | *sin documentar* | 0 | 0 | 0 |
| `zonasDeTrabajo` | función | Las ZONAS DE TRABAJO que pinta la columna `Zonas`, como texto comparable (`"Z3"`, `"Z2+Z6"`, `""` si no hay ninguna). Es exactamente lo que `ZoneSplitBar` escribe al lado de la barra, así que comparar esto es comparar lo que se lee en pant… | 0 | 1 | 0 |
| `esConstante` | función | ¿Vale lo mismo en todas las filas? Con menos de dos filas la respuesta es SIEMPRE `false`: «constante» exige algo con lo que comparar, y esconder la única cifra de un peldaño suelto sería quitar el dato en vez del ruido. | 0 | 1 | 0 |
| `resumenDeLoConstante` · | función | Lo que se dice UNA vez arriba en lugar de repetirlo fila a fila. Devuelve los trozos ya formateados y en el orden en que iban las columnas. | 0 | 0 | 0 |
| `cuentasEnJuego` | función | Nombra SOLO las cuentas que están en pantalla. Si la escalera no pinta la columna de Volumen (todo el ciclismo, p.ej.), decir «su volumen puede quedarse corto» manda a buscar una columna que no existe. | 0 | 1 | 0 |
| `BlockLadderView` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/block-warmup-cooldown-picker.tsx`

*Sin docblock de cabecera.*

<sub>980 líneas · 4 exports · llamantes: 7 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WarmupSeriesPreview` | reexport (barril) | REEXPORT DE COMPATIBILIDAD. El tipo se mudó a `components/library/warmup-series-list.tsx` junto con la vista que lo pinta, y la ficha del bloque lo importa DESDE AQUÍ. Se reexporta en vez de tocar su import para que la mudanza no obligue a… | 1 | 0 | 0 |
| `WarmupCooldownOption` | interfaz | *sin documentar* | 7 | 0 | 0 |
| `ScaledWarmupPreview` · | interfaz | Metraje/duración que se SIRVE realmente para este bloque, tras el escalado al tamaño del principal (`lib/library/warmup-cooldown-resolver.ts`) — vs. `original`, el de la pieza tal cual vive en el catálogo (la misma para los 10 niveles de l… | 0 | 0 | 0 |
| `BlockWarmupCooldownPicker` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/bulk-regenerate-client.tsx`

*Sin docblock de cabecera.*

<sub>829 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BulkRegenerateClient` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/catalog-map.tsx`

CatalogMap — el MAPA del catálogo: zona × objetivo, una pantalla, sin scroll.

<sub>585 líneas · 2 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `cellHref` · | función | *sin documentar* | 0 | 0 | 0 |
| `CatalogMap` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/catalog-sheet.tsx`

*Sin docblock de cabecera.*

<sub>2334 líneas · 1 export · llamantes: 1 de app, 3 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CatalogSheet` | componente | *sin documentar* | 1 | 3 | 0 |

#### `components/library/cell-levels-screen.tsx`

*Sin docblock de cabecera.*

<sub>736 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CellLevelsScreen` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/cell-matrix-panel.tsx`

*Sin docblock de cabecera.*

<sub>1810 líneas · 4 exports · llamantes: 2 de app, 2 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `dosis` · | función | Una dosis en la unidad de la celda, escrita como la escribe ÉL. | 0 | 0 | 0 |
| `ModoProgresionEnRejilla` · | interfaz | LO QUE LA REJILLA NECESITA SABER DE LAS PROGRESIONES. | 0 | 0 | 0 |
| `CellMatrixPanel` | componente | *sin documentar* | 2 | 2 | 0 |
| `descansoDeCasilla` | función | EL DESCANSO DE UNA CASILLA, EN SU NOTACIÓN: `"r=30\""`, `"r≥33 m"` — o `null` cuando la rejilla no tiene nada que escribir ahí. | 0 | 1 | 0 |

#### `components/library/colgar-en-bloques-dialog.tsx`

*Sin docblock de cabecera.*

<sub>371 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ColgarEnBloquesDialog` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/column-fill-dialog.tsx`

*Sin docblock de cabecera.*

<sub>153 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ColumnFillProposal` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `ColumnFillDialog` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/como-queda-la-sesion-dialog.tsx`

*Sin docblock de cabecera.*

<sub>689 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ComoQuedaLaSesionDialog` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/componer-calentamiento.tsx`

*Sin docblock de cabecera.*

<sub>711 líneas · 7 exports · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ParteEditable` | interfaz | Una parte en el editor. `key` es de React, no de la base. | 1 | 1 | 0 |
| `ComponerCalentamientoProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `nuevaClaveDeParte` | función | *sin documentar* | 1 | 0 | 0 |
| `medidaAGuardar` | función | Lo que teclea → lo que se guarda. En natación escribe METROS; en bici y carrera escribe MINUTOS y la columna guarda SEGUNDOS. Meter minutos en la columna de segundos (o al revés) no es cosmético: es el número con el que el selector ordena… | 0 | 1 | 0 |
| `medidaATeclear` | función | Al revés, para poder partir de lo que ya hay puesto. | 1 | 1 | 0 |
| `nombreDeLaComposicion` | función | SU PRIMERA LÍNEA como nombre de la pieza — con varias partes, la de la PRIMERA. Es lo más parecido a un título que hay sin inventarse nada, y se puede cambiar después en la pantalla de la pieza. | 0 | 1 | 0 |
| `ComponerCalentamiento` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/copiar-casilla.tsx`

*Sin docblock de cabecera.*

<sub>322 líneas · 3 exports · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AVISO_SIN_DESCANSO_ENTERO` · | componente | La explicación ENTERA del aviso. Vive aquí y la leyenda de la rejilla la reexporta para escribirla una sola vez: dos redacciones del mismo aviso en la misma pantalla acaban divergiendo, y ésta dice lo que el entrenador tiene que hacer al p… | 0 | 0 | 0 |
| `CopiarCasillaProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `CopiarCasilla` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/copy-to-trainingpeaks.tsx`

*Sin docblock de cabecera.*

<sub>185 líneas · 1 export · llamantes: 4 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CopyToTrainingPeaks` | componente | Dos botones "Copiar para TrainingPeaks" del modelo dual de un entreno: - "Copiar bloques": la ESTRUCTURA (laps) formateada y pegable en el builder. - "Copiar descripción": la PROSA (drills, técnica, material) tal cual. | 4 | 1 | 0 |

#### `components/library/crecer-rejilla-dialog.tsx`

*Sin docblock de cabecera.*

<sub>827 líneas · 2 exports · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PeticionDeCrecimiento` | tipo | QUÉ CRECIMIENTO SE ESTÁ MIRANDO. Es la misma forma que aceptan las tres acciones, a propósito: el cliente no traduce nada — manda lo que pulsó y el servidor resuelve contra la base cuáles son las casillas. | 1 | 0 | 0 |
| `CrecerRejillaDialog` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/escribir-entreno-context.tsx`

*Sin docblock de cabecera.*

<sub>66 líneas · 2 exports · llamantes: 5 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `useEscribirEntreno` | función | `null` fuera de la biblioteca: quien lo use tiene que poder no pintar nada. | 4 | 0 | 0 |
| `EscribirEntrenoProvider` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/escribir-entreno-panel.tsx`

*Sin docblock de cabecera.*

<sub>876 líneas · 6 exports · llamantes: 2 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `OrigenDelTexto` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `CoordenadaFija` · | interfaz | Disciplina · zona · objetivo · nivel: el bloque (su palabra) y el nivel. | 0 | 0 | 0 |
| `CasillaTocada` · | interfaz | La casilla [su «celda»] que ha tocado, con los entrenos que ya la ocupan. | 0 | 0 | 0 |
| `PeticionDeEscribir` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `PeldanoEscritoEnElPanel` | interfaz | El peldaño que acaba de guardar el panel, con su celda y su nivel. | 1 | 0 | 0 |
| `EscribirEntrenoPanel` | componente | *sin documentar* | 2 | 1 | 0 |

#### `components/library/expert-review-button.tsx`

*Sin docblock de cabecera.*

<sub>334 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ExpertReviewButton` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/family-migration-client.tsx`

*Sin docblock de cabecera.*

<sub>455 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `FamilyMigrationClient` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/family-scaling-rule-pane.tsx`

*Sin docblock de cabecera.*

<sub>536 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `FamilyScalingRulePaneProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `FamilyScalingRulePane` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/family-scaling-rule-trigger.tsx`

*Sin docblock de cabecera.*

<sub>233 líneas · 7 exports · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EstadoDelEscalado` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `estadoDelEscalado` | función | *sin documentar* | 0 | 1 | 0 |
| `accionQueToca` | función | LA ACCIÓN QUE TOCA AHORA — una, y nunca una que no pueda funcionar. | 0 | 1 | 0 |
| `FamilyScalingRuleSheetProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `FamilyScalingRuleSheet` · | componente | Solo la hoja. El disparador ya no vive aquí: lo decide `EscaladoDeLaFamilia`, que es quien sabe si lo que toca ahora es calibrar, revisar o adaptar. | 0 | 0 | 0 |
| `EscaladoDeLaFamiliaProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `EscaladoDeLaFamilia` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/generar-calentamiento-sheet.tsx`

*Sin docblock de cabecera.*

<sub>481 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GenerarCalentamientoSheet` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/gym-catalog-view.tsx`

*Sin docblock de cabecera.*

<sub>1132 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GymCatalogView` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/gym-coverage-grid.tsx`

*Sin docblock de cabecera.*

<sub>247 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GymCoverageGrid` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/gym-exercise-sheet.tsx`

*Sin docblock de cabecera.*

<sub>715 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GymMediaThumb` | componente | *sin documentar* | 1 | 0 | 0 |
| `GymExerciseSheet` | componente | *sin documentar* | 1 | 0 | 0 |
| `GYM_EQUIPMENT_LABEL` | export local | *sin documentar* | 1 | 0 | 0 |

#### `components/library/gym-session-preview.tsx`

*Sin docblock de cabecera.*

<sub>380 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GymSessionPreview` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/import-tp-celda.tsx`

*Sin docblock de cabecera.*

<sub>712 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client` · importado dinámicamente</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ImportTpCelda` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/import-tp-grid.tsx`

*Sin docblock de cabecera.*

<sub>826 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ImportTpGrid` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/ladder-copy-actions.tsx`

*Sin docblock de cabecera.*

<sub>165 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LadderCopyActions` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/ladder-curve.tsx`

*Sin docblock de cabecera.*

<sub>300 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LadderCurve` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/ladder-health-tokens.ts`

Tokens visuales de la SALUD de la escalera — el equivalente para esta hoja de lo que `components/domain/zone-tokens.ts` es para las zonas: un único sitio donde vive «este estado se pinta así», para que el badge que acompaña a la curva de la celda (ver la sección "Dureza de los peldaños" en catalog-sheet.tsx) no pueda divergir de su propia paleta.

<sub>57 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LadderHealthToken` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `LADDER_HEALTH_TOKENS` | const | *sin documentar* | 1 | 0 | 0 |

#### `components/library/ladder-preview.tsx`

*Sin docblock de cabecera.*

<sub>276 líneas · 5 exports · llamantes: 2 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LadderViewMode` | tipo | Cuánto se enseña de la escalera en cada celda de la rejilla. | 2 | 0 | 0 |
| `LADDER_VIEW_LABELS` | componente | *sin documentar* | 1 | 0 | 0 |
| `LadderPreviewProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `LadderPreview` | componente | *sin documentar* | 1 | 2 | 0 |
| `NoLadderBadge` | componente | Chivato de celda sin progresión real (1 peldaño, o N idénticos). | 1 | 1 | 0 |

#### `components/library/library-chat-empty-state.tsx`

*Sin docblock de cabecera.*

<sub>84 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryChatEmptyState` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/library-copilot-panel.tsx`

*Sin docblock de cabecera.*

<sub>742 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryCopilotPanel` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/library-new-cta.tsx`

*Sin docblock de cabecera.*

<sub>71 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryNewCta` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/library-sessions-grid.tsx`

*Sin docblock de cabecera.*

<sub>184 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibrarySessionsGrid` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/library-topbar.tsx`

*Sin docblock de cabecera.*

<sub>181 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryTopbar` | componente | Barra horizontal superior de la biblioteca. – Lado izquierdo: pestañas de tipo (Bloques / Calentamientos / Vueltas a la calma / Sesiones / Transiciones). – Centro: separador + pills de disciplina (Natación / Bici / Carrera). – Lado derecho… | 1 | 0 | 0 |

#### `components/library/library-transitions-grid.tsx`

*Sin docblock de cabecera.*

<sub>139 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryTransitionsGrid` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/library-workspace.tsx`

*Sin docblock de cabecera.*

<sub>262 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryWorkspace` | componente | Biblioteca: el catálogo (children) es el contenido principal y el copiloto (chat + voz) es un ASISTENTE. En desktop vive ANCLADO como columna lateral derecha a alto completo — nunca flota sobre la rejilla, así jamás tapa la celda de la que… | 1 | 1 | 0 |

#### `components/library/new-piece-form.tsx`

*Sin docblock de cabecera.*

<sub>668 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `NewPieceCatalog` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PieceTab` | tipo | *sin documentar* | 1 | 0 | 0 |
| `NewPieceForm` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/notation-input.tsx`

*Sin docblock de cabecera.*

<sub>318 líneas · 3 exports · llamantes: 6 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `NotationDisciplineCode` | tipo | *sin documentar* | 5 | 0 | 0 |
| `NotationInputProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `NotationInput` | componente | *sin documentar* | 5 | 0 | 0 |

#### `components/library/piece-peldanos.tsx`

CÓMO SE SIRVE ESTA PIEZA EN CADA PELDAÑO — la sección que le faltaba a la ficha de la pieza (`/library/piezas/[sessionId]`).

<sub>400 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `FamiliaConTramos` | interfaz | Una familia de la que cuelga la pieza, con sus tramos ya calculados. | 1 | 0 | 0 |
| `PiecePeldanosProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PiecePeldanos` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/piece-series-editor.tsx`

*Sin docblock de cabecera.*

<sub>715 líneas · 4 exports · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EditableSeries` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `PieceSeriesEditorProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `newSeriesKey` · | función | *sin documentar* | 0 | 0 | 0 |
| `PieceSeriesEditor` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/progresion-barra.tsx`

*Sin docblock de cabecera.*

<sub>515 líneas · 3 exports · llamantes: 2 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ProgresionBarraProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ProgresionBarra` | componente | *sin documentar* | 1 | 0 | 0 |
| `AroDeOrden` | componente | EL NÚMERO ES EL DATO; EL ARO SOLO LO AGRUPA. Se usa la misma marca aquí y en la casilla de la rejilla para que el ① de la barra y el ① de la rejilla se lean como la misma cosa. | 1 | 0 | 0 |

#### `components/library/progresion-blanco-dialog.tsx`

*Sin docblock de cabecera.*

<sub>266 líneas · 3 exports · llamantes: 2 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BlancoPinchado` | interfaz | Lo que la rejilla sabe de la casilla en blanco que él acaba de pinchar. | 2 | 0 | 0 |
| `ProgresionBlancoDialogProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ProgresionBlancoDialog` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/progresion-selector.tsx`

*Sin docblock de cabecera.*

<sub>324 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ProgresionSelectorProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ProgresionSelector` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/progression-editor.tsx`

*Sin docblock de cabecera.*

<sub>400 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ProgressionEditorProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ProgressionEditor` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/progression-semantics-view.tsx`

*Sin docblock de cabecera.*

<sub>209 líneas · 4 exports · llamantes: 2 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DirectionIcon` · | componente | El eje de la progresión en un glifo. `→` rampa, `⟳` rotación. Importa porque cambia lo que significa una bajada: en una rotación, bajar es doctrina. | 0 | 0 | 0 |
| `ConfidenceMark` · | componente | La marca de "esto habría que mirarlo": un punto de 6 px, hueco en confianza media y relleno en baja. 39 celdas del catálogo están en esa cola de revisión y el coach necesita saber CUÁLES sin que la rejilla se llene de avisos — por eso es u… | 0 | 0 | 0 |
| `ProgressionHeader` | componente | `cell` → dentro de la rejilla: una línea cada cosa, truncadas, con el texto completo en el `title` (hay 400 celdas y ninguna puede crecer sin medida). `popover` → dentro del editor de peldaños: hay sitio, así que se lee entero. | 2 | 0 | 0 |
| `ProgressionKnobLine` | componente | "Progresión compacta" = la escalera entera resumida en UNA frase, que es exactamente lo que el coach pidió. Solo la perilla y el eje: ni esqueleto, ni peldaños, ni barras. Sin perilla devuelve null y la celda cae al arco de siempre (`prime… | 1 | 0 | 0 |

#### `components/library/quick-prompts.ts`

LOS ATAJOS DEL COPILOTO DE BIBLIOTECA — los chips que la pantalla le ofrece.

<sub>68 líneas · 4 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `QuickPrompt` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `GRID_QUICK_PROMPTS` | const | Atajos de la REJILLA. El primero es literalmente lo que él pidió —*«que añada una columna nueva de 15 minutos»*— y por eso está escrito como una frase incompleta: la dosis la escribe él, que es de quien tiene que salir. | 1 | 1 | 0 |
| `ABOUT_QUICK_PROMPTS` | const | Atajos que se ofrecen al abrir el copiloto DESDE un entreno del catálogo. | 1 | 0 | 0 |
| `IMPROVE_QUICK_PROMPTS` | const | Atajos de variación que se ofrecen al abrir el copiloto desde una pieza. | 1 | 0 | 0 |

#### `components/library/reparto-panel.tsx`

*Sin docblock de cabecera.*

<sub>779 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `RepartoPanelProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `RepartoPanel` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/structure-status-badge.tsx`

Indicador sutil del estado de las CUENTAS de un entreno — volumen, duración y zonas, que salen de haber sabido interpretar su notación.

<sub>74 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `StructureStatusBadge` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/titulos-semanticos-dialog.tsx`

*Sin docblock de cabecera.*

<sub>382 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TitulosSemanticosDialog` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/tres-variantes-dialog.tsx`

*Sin docblock de cabecera.*

<sub>557 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TresVariantesDialog` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/use-ladder-mode.ts`

*Sin docblock de cabecera.*

<sub>55 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LADDER_MODES` | const | Valores válidos del modo, para no fiarse de lo que haya en localStorage. | 1 | 0 | 0 |
| `useLadderMode` | función | *sin documentar* | 1 | 0 | 0 |

#### `components/library/use-progresiones-de-celda.ts`

*Sin docblock de cabecera.*

<sub>262 líneas · 4 exports · llamantes: 2 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EstadoDeLectura` | tipo | Lo leído de la base. `listo` con la lista vacía es «no tienes ninguna»; `error` es «no he podido mirar». Las dos cosas NO se dicen igual. | 1 | 0 | 0 |
| `CadenaEnCurso` · | interfaz | Mientras él las pincha. `editando` = el id de la que está reescribiendo. | 0 | 0 | 0 |
| `ProgresionesDeCelda` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `useProgresionesDeCelda` | función | *sin documentar* | 1 | 0 | 0 |

#### `components/library/vista-previa-envio.tsx`

*Sin docblock de cabecera.*

<sub>127 líneas · 1 export · llamantes: 2 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `VistaPreviaEnvio` | componente | *sin documentar* | 2 | 1 | 0 |

#### `components/library/warmup-agent-panel.tsx`

*Sin docblock de cabecera.*

<sub>1693 líneas · 2 exports · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WarmupAgentPanelProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `WarmupAgentPanel` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/warmup-checks-list.tsx`

*Sin docblock de cabecera.*

<sub>186 líneas · 6 exports · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ComprobacionPintable` · | interfaz | La forma común de `Comprobacion` (`warmup-checks`) y `ComprobacionLectura` (`warmup-understanding`). `dura` solo la trae la primera: cuando falta, la comprobación es de LECTURA y nunca bloquea nada. | 0 | 0 | 0 |
| `VeredictoPintado` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `veredictoDe` · | función | El veredicto visible = estado × dureza. Es la regla de arriba, en código. | 0 | 0 | 0 |
| `hayRechazadas` | función | ¿Alguna comprobación rompe una regla INNEGOCIABLE? Lo que bloquea guardar. | 1 | 1 | 0 |
| `WarmupChecksList` | componente | *sin documentar* | 1 | 0 | 0 |
| `WarmupAvisos` | componente | Los avisos en texto plano. Van SIEMPRE abiertos, no dentro de un `&lt;details>`: aquí viaja la procedencia del tamaño ("el número lo puso el sistema, no tú"), y esconderlo tras un clic es lo mismo que no decirlo. | 1 | 0 | 0 |

#### `components/library/warmup-series-list.tsx`

LAS SERIES DE UNA PIEZA, CON LAS QUE NO SE SIRVEN TACHADAS Y CON SU MOTIVO.

<sub>160 líneas · 4 exports · llamantes: 2 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WarmupSeriesPreview` | interfaz | Una SERIE del calentamiento por defecto, tal como se sirve para este bloque. Un calentamiento del entrenador puede tener varias (su 23-12-2025 son cuatro series, 2.000 m); hasta 2026-08-12 el panel solo enseñaba el nombre de la pieza y el… | 2 | 0 | 0 |
| `MOTIVO_DESCARTE_LABEL` · | componente | Los tres motivos del resolutor, dichos en su idioma y de tú. | 0 | 0 | 0 |
| `formatScaledAmount` | función | Una cantidad en la unidad de su disciplina: metros nadando, tiempo fuera. | 1 | 0 | 0 |
| `WarmupSeriesList` | componente | *sin documentar* | 2 | 0 | 0 |

#### `components/library/warmup-shelves-panel.tsx`

*Sin docblock de cabecera.*

<sub>763 líneas · 2 exports · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WarmupShelvesPanelProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `WarmupShelvesPanel` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/workout-filters.tsx`

*Sin docblock de cabecera.*

<sub>180 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WorkoutTag` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `WorkoutFilters` | componente | Multi-select tag filter panel, grouped by dimension in accordion sections. | 1 | 0 | 0 |

### `app/(app)/library` — Rutas y server actions

#### `app/(app)/library/adapt-levels-actions.ts`

*Sin docblock de cabecera.*

<sub>786 líneas · 9 exports · llamantes: 1 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AdaptErrorCode` · | tipo | Códigos de error que la UI trata como ESTADO accionable (no como toast de fallo genérico): | 0 | 0 | 0 |
| `AdaptActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `AdaptLevelPreview` | interfaz | Un nivel (N1..N10) tal como se muestra en el preview. | 1 | 0 | 0 |
| `AdaptPendingDeletion` | interfaz | Un peldaño derivado que "Adaptar a todos los niveles" BORRARÍA ahora mismo si el coach confirma (ver `previewPropagationDeletions` en `lib/library/propagate-family.ts`, paso 5d del motor). El diálogo lo usa para exigir una confirmación exp… | 1 | 0 | 0 |
| `AdaptPreviewData` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `AdaptResultData` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `AdaptBlockRefInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `getAdaptPreview` | función | Lee los 10 niveles actuales del coach para el entreno del bloque dado y resuelve el nivel ancla. NO dispara la propagación — es el estado inicial que ve el coach al abrir el diálogo. | 1 | 0 | 0 |
| `adaptToAllLevels` | función | Dispara la propagación de la familia anclada en el nivel del autor y RELEE los 10 niveles resultantes. Reutiliza el motor existente (`resolveOrCreateFamily` + `propagateFamily`) sin reescribir su lógica. | 1 | 0 | 0 |

#### `app/(app)/library/admin/migrate-families/page.tsx`

*Sin docblock de cabecera.*

<sub>61 líneas · 2 exports · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `metadata` | const | *sin documentar* | 0 | 0 | 0 |
| `default (FamilyMigrationPage)` | componente | Herramienta de UNA SOLA VEZ, fuera del flujo diario: desde el 11-oct no la enlaza nada (salió la llave de la barra de la biblioteca) y solo se llega por la dirección. Decisión del dueño: «terminarla juntos y retirarla». Las propuestas pend… | 0 | 0 | 0 |

#### `app/(app)/library/admin/regenerate/actions.ts`

*Sin docblock de cabecera.*

<sub>179 líneas · 3 exports · llamantes: 1 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SimpleResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `acceptStructure` | función | Persiste la structure propuesta en `workout_blocks.structure`. Defensivo: - Valida con Zod la shape steps: v1 (el endpoint ya la valida, pero el límite del action es una superficie pública). - Solo escribe si `structure IS NULL` para no pi… | 1 | 1 | 0 |
| `rejectProposal` | función | No-op server-side: la rechazo solo limpia estado local del cliente. Existe como server action por consistencia y para validar el input (defensa frente a llamadas malformadas desde devtools). | 1 | 1 | 0 |

#### `app/(app)/library/admin/regenerate/page.tsx`

*Sin docblock de cabecera.*

<sub>38 líneas · 2 exports · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `metadata` | const | *sin documentar* | 0 | 0 | 0 |
| `default (Page)` | componente | *sin documentar* | 0 | 0 | 0 |

#### `app/(app)/library/alternative-actions.ts`

*Sin docblock de cabecera.*

<sub>324 líneas · 9 exports · llamantes: 1 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `PromoteAlternativeInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `PromoteAlternativeData` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `promoteAlternative` | función | *sin documentar* | 1 | 1 | 0 |
| `DiscardAlternativeInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `discardAlternative` | función | *sin documentar* | 1 | 1 | 0 |
| `MoveAlternativeInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `MoveAlternativeData` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `moveAlternativeToLevel` | función | *sin documentar* | 1 | 0 | 0 |

#### `app/(app)/library/blocks/[blockId]/actions.ts`

*Sin docblock de cabecera.*

<sub>500 líneas · 5 exports · llamantes: 4 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AcceptResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SimpleResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `acceptProgressionRules` | función | Accept the progression_rules currently on the row (or replace them with edited rules) and populate the workout_variations cache. | 0 | 1 | 0 |
| `rejectProgressionRules` | función | Clear progression_rules + delete cached variations for this block. Returns to the "no rules" terminal state. | 0 | 1 | 0 |
| `updateBlockWarmupCooldown` | función | Persists the default warmup and/or cooldown session IDs on a block. Pass `null` to clear a field; pass `undefined` / omit to leave it unchanged. | 4 | 1 | 0 |

#### `app/(app)/library/blocks/[blockId]/page.tsx`

Block detail page — server component.

<sub>1353 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `default (BlockDetailPage)` | componente | *sin documentar* | 0 | 0 | 0 |

#### `app/(app)/library/catalog-ai-actions.ts`

*Sin docblock de cabecera.*

<sub>77 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ProposeCatalogColumnInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `proposeCatalogColumn` | función | *sin documentar* | 1 | 0 | 0 |

#### `app/(app)/library/catalog-cell-actions.ts`

*Sin docblock de cabecera.*

<sub>553 líneas · 16 exports · llamantes: 3 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `UpsertCatalogCellInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ClearCatalogCellInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `UpsertCatalogCellsBatchInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ClearCatalogCellsBatchInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SetCatalogLadderInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `CellSaveData` · | interfaz | Resultado de una operación de celda con propagación opcional. | 0 | 0 | 0 |
| `upsertCatalogCell` | función | *sin documentar* | 1 | 0 | 0 |
| `upsertCatalogCellsBatch` | función | *sin documentar* | 1 | 0 | 0 |
| `clearCatalogCell` | función | *sin documentar* | 2 | 0 | 0 |
| `clearCatalogCellsBatch` | función | *sin documentar* | 1 | 0 | 0 |
| `setCatalogLadder` | función | *sin documentar* | 2 | 0 | 0 |
| `ToggleLevelLockInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `toggleLevelLock` | función | Alterna el `level_locked` de un bloque derivado (N1–N9). | 1 | 0 | 0 |
| `TogglePeldanoLockInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `togglePeldanoLock` | función | Alterna el `peldano_locked` de un workout (peldaño) concreto. | 1 | 0 | 0 |

#### `app/(app)/library/celda/[disc]/[zone]/[obj]/page.tsx`

*Sin docblock de cabecera.*

<sub>68 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `default (CatalogCellPage)` | componente | La pantalla de una CELDA del catálogo: los 10 niveles de una coordenada (disciplina × zona × objetivo). Es lo que antes eran 10 columnas apretadas dentro de la hoja y ahora es una pantalla entera. | 0 | 0 | 0 |

#### `app/(app)/library/cell-edit-impact-actions.ts`

*Sin docblock de cabecera.*

<sub>254 líneas · 4 exports · llamantes: 1 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ImpactoResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ImpactoDeEscribirCelda` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `MedirImpactoInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `medirImpactoDeEscribirCelda` | función | Mide lo que pasaría al escribir en la celda a la que pertenece `block_id`. | 1 | 0 | 0 |

#### `app/(app)/library/cell-matrix-actions.ts`

*Sin docblock de cabecera.*

<sub>482 líneas · 7 exports · llamantes: 5 de app, 2 de test, 2 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `CoordenadaDeCelda` | interfaz | La coordenada del catálogo a la que pertenece el entreno semilla. | 1 | 0 | 0 |
| `MatrizDeCeldaVista` | interfaz | *sin documentar* | 1 | 2 | 0 |
| `ProponerMatrizCeldaInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `proponerMatrizCelda` | función | La matriz de la celda a la que pertenece `workout_id`, partiendo de ESE entreno como columna base. | 4 | 0 | 2 |
| `UbicacionDeTexto` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `ubicarTextoEnLaRejilla` | función | DÓNDE CAE UN ENTRENO QUE TODAVÍA NO SE HA GUARDADO. | 1 | 0 | 0 |

#### `app/(app)/library/cell-matrix-write-actions.ts`

*Sin docblock de cabecera.*

<sub>969 líneas · 14 exports · llamantes: 2 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ProponerCrecimientoInput` | tipo | *sin documentar* | 1 | 0 | 0 |
| `EscribirCrecimientoInput` | tipo | *sin documentar* | 1 | 0 | 0 |
| `CasillaPropuesta` · | interfaz | Una casilla ya escrita por el motor y verificada. | 0 | 0 | 0 |
| `CrecimientoPropuesto` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `CasillaDelPlan` · | interfaz | Una casilla que se va a PEDIR: dónde va y qué forma tendrá. Sin texto todavía. | 0 | 0 | 0 |
| `PlanDeCrecimiento` | interfaz | LA CUENTA, ANTES DE GASTAR UN TOKEN. | 1 | 1 | 0 |
| `CrecimientoEscrito` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `planDeCrecimiento` | función | QUÉ VA A PASAR SI SIGUE. Se llama al abrir el cartel y no gasta nada. | 2 | 0 | 0 |
| `proponerCrecimiento` | función | *sin documentar* | 2 | 0 | 0 |
| `escribirCrecimiento` | función | *sin documentar* | 2 | 0 | 0 |
| `RechazarFormaInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `FormaRechazada` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `rechazarForma` | función | RECHAZAR UNA FORMA. Decisión suya, 2026-08-21: el veto es de esa FORMA **en toda la celda**, no de la casilla concreta — *«si rechaza `24x25`, no se la vuelves a proponer en ninguna columna de esa coordenada»* — y **sobrevive a cerrar la p… | 1 | 0 | 0 |

#### `app/(app)/library/copilot-about-actions.ts`

*Sin docblock de cabecera.*

<sub>144 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `getWorkoutAbout` | función | Resuelve `?about=&lt;workoutId>` en el contexto que el copiloto de la biblioteca enseña (chip) y manda al agente: texto del entreno, coordenada (disciplina/zona/objetivo/nivel), peldaño y sus métricas de dureza. | 1 | 0 | 0 |

#### `app/(app)/library/copilot-cell-actions.ts`

*Sin docblock de cabecera.*

<sub>97 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `getCellContext` | función | Resuelve la CELDA que el coach está viendo en `/library/celda/[disc]/[zone]/[obj]`: los 10 niveles con su texto base y su workoutId, para que el copiloto pueda referenciar "este bloque" o "el nivel X" sin que el coach haga clic en nada y s… | 1 | 0 | 0 |

#### `app/(app)/library/copilot-grid-actions.ts`

*Sin docblock de cabecera.*

<sub>280 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `getGridContext` | función | La rejilla del bloque `blockId`, tal como la ve el entrenador. | 1 | 0 | 0 |

#### `app/(app)/library/copilot-suggestions-actions.ts`

*Sin docblock de cabecera.*

<sub>104 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CatalogSuggestion` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `getCatalogSuggestions` | función | Calcula hasta 4 sugerencias proactivas para el copiloto de la biblioteca, basadas en datos reales del catálogo de la disciplina solicitada. | 1 | 0 | 0 |

#### `app/(app)/library/copilot-thread-actions.ts`

*Sin docblock de cabecera.*

<sub>84 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `listLibraryThreadsAction` | función | Lista los hilos de biblioteca del usuario (más reciente primero). | 1 | 0 | 0 |
| `createLibraryThreadAction` | función | Crea un nuevo hilo de biblioteca vacío y devuelve su id + la lista refrescada de hilos para que el cliente lo active sin recargar. | 1 | 0 | 0 |
| `loadLibraryThreadAction` | función | Carga los mensajes de un hilo de biblioteca concreto (al cambiar de hilo en el selector). Valida pertenencia y superficie en el server. | 1 | 0 | 0 |

#### `app/(app)/library/escribir-entreno-actions.ts`

*Sin docblock de cabecera.*

<sub>397 líneas · 8 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `EscribirEntrenoInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `TokenDeshacer` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `EntrenoEscrito` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `escribirEntreno` | función | *sin documentar* | 1 | 0 | 0 |
| `deshacerEscribirEntreno` | función | *sin documentar* | 1 | 0 | 0 |
| `LecturaDeLaIA` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `leerConIA` | función | La IA TRADUCE; no guarda ni decide. Usa el mismo respaldo con modelo que ya tenía el dictado (`splitDictatedWorkout`, gpt-5-nano por `workout_parse`), forzado porque él lo ha pedido. Lo que devuelve es TEXTO: el panel lo vuelve a pasar por… | 1 | 0 | 0 |

#### `app/(app)/library/expert-review-action.ts`

*Sin docblock de cabecera.*

<sub>144 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `reviewWorkoutWithExpert` | función | Revisa un workout de natación ya guardado en el catálogo con el "entrenador experto" (checks deterministas + crítico LLM del rubric del juez). Devuelve el `ExpertReviewResult` para que la UI muestre veredicto/scores/issues y, si hay `propo… | 1 | 0 | 0 |

#### `app/(app)/library/families/[familyId]/actions.ts`

*Sin docblock de cabecera.*

<sub>565 líneas · 7 exports · llamantes: 1 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `FamilyScalingResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SimpleResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `DefaultScalingProposalResult` | tipo | Resultado de `requestDefaultFamilyScalingRule`. NO es un "error" cuando `ok:false`: `reason` explica el GATE en lenguaje de coach (por qué el motor no propone nada para esta familia) para pintarlo como estado, no como fallo. | 1 | 0 | 0 |
| `requestAiFamilyScalingRule` | función | Calls /api/ai/propose-progression using the family's canonical N10 block as the representative block, then stores the proposed rule in `workout_families.scaling_rule`. | 1 | 1 | 0 |
| `requestDefaultFamilyScalingRule` | función | Calcula la propuesta de escalado DETERMINISTA (tablas MEDIDAS sobre los entrenos reales del entrenador) para una familia sin `scaling_rule`. | 1 | 1 | 0 |
| `acceptFamilyScalingRule` | función | Accepts the current `workout_families.scaling_rule` (optionally replacing it with coach-edited `rules`), then calls `propagateFamily` to re-derive all N1–N9 levels from the new effective scaling rule. | 1 | 1 | 0 |
| `rejectFamilyScalingRule` | función | Clears `workout_families.scaling_rule` (back to deterministic default) and clears the pending-review markers on the canonical block. | 1 | 1 | 0 |

#### `app/(app)/library/family-migration-actions.ts`

*Sin docblock de cabecera.*

<sub>276 líneas · 6 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ConfirmFamilyMigrationInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ConfirmFamilyMigrationData` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `confirmFamilyMigration` | función | Persiste una familia candidata confirmada por el coach. | 1 | 0 | 0 |
| `ProposeFamilyMigrationInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `proposeFamilyMigration` | función | Carga los bloques sin familia de una disciplina y devuelve las familias candidatas propuestas por el algoritmo de clustering. | 1 | 0 | 0 |

#### `app/(app)/library/generar-diez-niveles-actions.ts`

*Sin docblock de cabecera.*

<sub>97 líneas · 5 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `previsualizarDiezNiveles` | función | Lo que haría «generar para los diez» con ese peldaño, sin escribir nada. | 1 | 0 | 0 |
| `generarDiezNiveles` | función | Escribe la cadena y devuelve lo escrito y su «Deshacer». | 1 | 0 | 0 |
| `deshacerGenerarDiezNiveles` | función | Deshace lo que escribió `generarDiezNiveles`. El token se valida antes de tocar nada. | 1 | 0 | 0 |
| `guardarSemillaDelPlan` ⚠️ | función | Guarda el peldaño que él escribe en el plan, en su nivel (§6 (1)-(2)); en un nivel lleno sustituye a uno de máquina. | 0 | 0 | 0 |
| `deshacerSemillaDelPlan` ⚠️ | función | Deshace `guardarSemillaDelPlan`: el peldaño vuelve a como estaba (y lo sustituido, de su archivo). | 0 | 0 | 0 |

#### `app/(app)/library/gym-catalog-actions.ts`

*Sin docblock de cabecera.*

<sub>545 líneas · 12 exports · llamantes: 4 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GymCatalogResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `GymExerciseRow` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `listGymExercises` | función | El catálogo entero, listo para Biblioteca > Gimnasio. | 0 | 1 | 0 |
| `Contado` | tipo | Un dato que no se pudo leer NO es un cero. | 2 | 0 | 0 |
| `GymUso` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `GymAtletaResumen` | interfaz | Un atleta que hace gimnasio, con lo que la app sabe de él. Está aquí para cerrar el bucle que falta: el entrenador marca material en `/athletes/[id]` y hoy no ve NUNCA el efecto. Con esto puede mirar el catálogo con el material de una pers… | 1 | 0 | 0 |
| `GymAtletas` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `GymCatalogSnapshot` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `getGymCatalogSnapshot` | función | Lee de una vez lo que la pantalla de gimnasio necesita afirmar. Las tres lecturas son independientes: que falle una NO borra las otras, y la que falla lo dice con su motivo. | 1 | 1 | 0 |
| `updateGymExercise` | función | *sin documentar* | 1 | 1 | 0 |
| `uploadGymExerciseMedia` | función | Sube foto O vídeo del ejercicio CANÓNICO (uno por movimiento, compartido en todas las prescripciones — sin variantes por nivel, así lo asume ya todo el modelo). Reutiliza el patrón de `uploadAthletePhoto` (app/(app)/athletes/actions.ts): l… | 1 | 1 | 0 |
| `removeGymExerciseMedia` | función | *sin documentar* | 1 | 1 | 0 |

#### `app/(app)/library/import-tp-actions.ts`

*Sin docblock de cabecera.*

<sub>536 líneas · 10 exports · llamantes: 2 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ImportPreviewData` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `readTrainingPeaksPaste` | función | *sin documentar* | 1 | 0 | 0 |
| `previewImportedGrid` | función | *sin documentar* | 1 | 0 | 0 |
| `SaveApprovedResult` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `saveApprovedCells` | función | *sin documentar* | 1 | 0 | 0 |
| `PasadaEnSecoData` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `pasadaEnSecoPorTitulo` | función | LA PASADA EN SECO. **No escribe nada.** Dice qué pasaría si escribiera. | 1 | 0 | 0 |
| `ImportacionHecha` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `importarPorTitulo` | función | Escribe lo que la pasada en seco dijo, ni una casilla más. | 1 | 0 | 0 |

#### `app/(app)/library/layout.tsx`

*Sin docblock de cabecera.*

<sub>39 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `default (LibraryLayout)` | componente | *sin documentar* | 0 | 0 | 0 |

#### `app/(app)/library/loading.tsx`

*Sin docblock de cabecera.*

<sub>38 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `default (Loading)` | componente | *sin documentar* | 0 | 0 | 0 |

#### `app/(app)/library/new-piece-actions.ts`

*Sin docblock de cabecera.*

<sub>375 líneas · 5 exports · llamantes: 2 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `CreatePieceSuccess` · | tipo | `createPiece` solo crea piezas de calentamiento / vuelta a la calma, que viven en `workout_sessions` (id uuid). La variante `block` se retiró el 2026-10-14 con la rama `main_block`: el entreno principal se escribe por el panel «Escribir un… | 0 | 0 | 0 |
| `PieceSeriesInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `CreatePieceInput` | tipo | *sin documentar* | 1 | 1 | 0 |
| `createPiece` | función | Crea una pieza suelta reutilizable: `warmup` / `cooldown` → fila en `workout_sessions` (con `piece_kind`) más sus filas de `session_segments`, para que la pieza aparezca en las rejillas de plantillas. Las etiquetas se infieren con `inferPi… | 2 | 1 | 0 |

#### `app/(app)/library/new/page.tsx`

*Sin docblock de cabecera.*

<sub>77 líneas · 2 exports · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `metadata` | const | *sin documentar* | 0 | 0 | 0 |
| `default (NewPiecePage)` | componente | *sin documentar* | 0 | 0 | 0 |

#### `app/(app)/library/page.tsx`

*Sin docblock de cabecera.*

<sub>389 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `default (LibraryPage)` | componente | *sin documentar* | 0 | 0 | 0 |

#### `app/(app)/library/piece-actions.ts`

*Sin docblock de cabecera.*

<sub>489 líneas · 6 exports · llamantes: 1 de app, 2 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SavePieceSeriesInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SavePieceSeriesData` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `savePieceSeries` | función | *sin documentar* | 1 | 2 | 0 |
| `DuplicatePieceInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `duplicatePiece` | función | Copia una pieza (cabecera + TODAS sus series, en orden) a nombre del coach. | 1 | 1 | 0 |

#### `app/(app)/library/piezas/[sessionId]/page.tsx`

FICHA DE UNA PIEZA — `/library/piezas/[sessionId]`.

<sub>470 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `default (PieceDetailPage)` | componente | *sin documentar* | 0 | 0 | 0 |

#### `app/(app)/library/progresiones-actions.ts`

*Sin docblock de cabecera.*

<sub>666 líneas · 12 exports · llamantes: 3 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `CoordenadaDeProgresion` | tipo | *sin documentar* | 1 | 0 | 0 |
| `GuardarProgresionInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `BorrarProgresionInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `EscribirPeldanoInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ProgresionDeCelda` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `ProgresionesDeCelda` · | tipo | UN SOLO ESTADO BUENO, Y UNA LISTA VACÍA ES UNO DE ELLOS. | 0 | 0 | 0 |
| `PeldanoEscrito` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `listarProgresionesDeCelda` | función | Las progresiones de una coordenada, con sus pasos ya resueltos contra el catálogo de HOY. | 1 | 0 | 0 |
| `guardarProgresion` | función | Guarda (o reescribe) una progresión. **No toca ningún entreno**: escribe el ORDEN en que él los encadena y nada más. Es la diferencia con el reparto, que sí escribe encima — y por eso allí el cartel es más duro. | 1 | 0 | 0 |
| `borrarProgresion` | función | Borra la progresión. **Los peldaños siguen en su sitio**: la tabla no toca `workouts` ni `workout_blocks`, y los pasos caen por `on delete cascade`. | 1 | 0 | 0 |
| `escribirPeldanoParaProgresion` | función | ESCRIBE UN PELDAÑO NUEVO EN EL NIVEL QUE ESTÁ MIRANDO, y devuelve su `workouts.id` para que la cadena lo pueda enganchar. | 1 | 0 | 0 |

#### `app/(app)/library/rehacer-maquina-actions.ts`

*Sin docblock de cabecera.*

<sub>65 líneas · 3 exports · llamantes: 0 de app, 0 de test, 0 de script · `use server` · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `previsualizarRehacerMaquina` ⚠️ | función | Qué se rehace en esa celda, qué está en uso y qué espera. No escribe nada. | 0 | 0 | 0 |
| `rehacerPeldanosDeMaquina` ⚠️ | función | Rehace en su sitio los de máquina pedidos (o todos los que se pueden), archivando lo que había. | 0 | 0 | 0 |
| `deshacerRehacerMaquina` ⚠️ | función | Deshace `rehacerPeldanosDeMaquina`: cada peldaño vuelve a su texto y su copia sale del archivo. | 0 | 0 | 0 |

#### `app/(app)/library/reparto-actions.ts`

*Sin docblock de cabecera.*

<sub>131 líneas · 4 exports · llamantes: 2 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `RepartoResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `RepartoAplicado` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `AplicarRepartoInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `aplicarReparto` | función | Asocia la pieza elegida a cada bloque de la lista. | 2 | 1 | 0 |

#### `app/(app)/library/reparto/page.tsx`

*Sin docblock de cabecera.*

<sub>112 líneas · 2 exports · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `metadata` | const | *sin documentar* | 0 | 0 | 0 |
| `default (RepartoPage)` | componente | REPARTIR CALENTAMIENTOS Y VUELTAS A LA CALMA. | 0 | 0 | 0 |

#### `app/(app)/library/swim-catalog-actions.ts`

*Sin docblock de cabecera.*

<sub>420 líneas · 7 exports · llamantes: 2 de app, 2 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SaveSwimBlockInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `saveSwimBlockToCatalog` | función | Guarda una PIEZA de natación generada por el copiloto (un bloque o su variación) como pieza reutilizable del catálogo: upsert del block en su coordenada (natacion · zona · objetivo · nivel) + una variación NUEVA con la estructura DADA (pre… | 1 | 1 | 0 |
| `ApplySwimVariationInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `applySwimVariation` | función | Aplica una variación de un entreno REFERENCIADO que propuso el copiloto. El coach elige el modo al aplicar (decisión de producto, no destructivo por defecto en la UI): - mode="variation": inserta una pieza NUEVA en el mismo block, ligada a… | 2 | 0 | 0 |
| `SaveSwimSessionInput` | tipo | *sin documentar* | 0 | 1 | 0 |
| `saveSwimSessionToLibrary` | función | Guarda una SESIÓN COMPLETA de natación generada por el copiloto (bug F6: la card solo ofrecía "Copiar para TrainingPeaks" porque ni `parseSwimBlockSave` (exige `granularity==='block'`) ni `parseSwimApplyTarget` (exige `kind==='vary'` + `ta… | 1 | 1 | 0 |

#### `app/(app)/library/warmup-agent-actions.ts`

*Sin docblock de cabecera.*

<sub>267 líneas · 6 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EntenderPiezaResult` · | tipo | DOS MOTORES, UNA PUERTA. Natación mide en metros, tiene técnica, material y poyete; bici y carrera miden en segundos y no tienen nada de eso. Por eso son dos motores y no uno con banderas — y por eso el resultado es una UNIÓN DISCRIMINADA… | 0 | 0 | 0 |
| `ModificarPiezaResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `EntenderPiezaInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ModificarPiezaInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `entenderCalentamientoDePieza` | función | Lee una pieza de calentamiento del catálogo Y LA ENTIENDE ENTERA (una llamada al modelo). No la modifica ni la guarda. | 1 | 0 | 0 |
| `modificarCalentamientoDePieza` | función | Entiende la pieza y DESPUÉS la modifica (dos llamadas al modelo, en ese orden: es lo que pidió el entrenador). Devuelve las dos cosas, más las verificaciones deterministas de la modificación. | 1 | 0 | 0 |

#### `app/(app)/library/warmup-panel-actions.ts`

*Sin docblock de cabecera.*

<sub>444 líneas · 10 exports · llamantes: 4 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LePega` | tipo | Cuánto le pega la pieza a ese bloque. Tres palabras, no una nota de 0 a 100: el valorador no ordena por calidad (el foco técnico no correlaciona con nada, r=−0,109 p=0,341), así que un número fingiría una precisión que no hay. | 1 | 0 | 0 |
| `GrupoDeBloque` | tipo | *sin documentar* | 1 | 0 | 0 |
| `BloqueParaLaPieza` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `BloquesParaLaPiezaResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `bloquesParaLaPieza` | función | A qué bloques les pega ESTA pieza, agrupados por lo que llevan hoy. | 2 | 0 | 0 |
| `PeldanoParaGenerar` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `PeldanosResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `peldanosDeLaDisciplina` | función | Los peldaños de una disciplina, para poder empezar por la pregunta que manda: **¿delante de qué va?** Con el bloque elegido, la banda, el nivel y si pide activación salen solos y no hay que teclearlos. | 2 | 0 | 0 |
| `VariantesResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `construirLasTresVariantes` | función | Construye las tres variantes de una pieza suya para un peldaño concreto. | 1 | 0 | 0 |

#### `app/(app)/library/warmup-proposal-actions.ts`

*Sin docblock de cabecera.*

<sub>86 líneas · 3 exports · llamantes: 2 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ProposeWarmupsResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ProposeWarmupsInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `proposeWarmupsForBlock` | función | Propone 2-3 calentamientos para un bloque del catálogo, en la disciplina que toque. Sin escrituras en el catálogo. | 2 | 0 | 0 |

#### `app/(app)/library/warmup-save-actions.ts`

*Sin docblock de cabecera.*

<sub>406 líneas · 5 exports · llamantes: 5 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SaveWarmupsInput` | tipo | *sin documentar* | 0 | 1 | 0 |
| `SaveWarmupsData` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `saveWarmupsToLibrary` | función | Persiste las piezas aceptadas como plantillas del coach y, si se pidió, asocia UNA de ellas al bloque como calentamiento/vuelta a la calma por defecto. Ver la cabecera del módulo para la decisión de "varios aceptados". | 5 | 1 | 0 |
| `resolveBlockIdForWorkout` | función | La tool `propose_swim_warmups` referencia el entreno por `workouts.id` (que es lo que el coach ve y lo que usan el resto de tools de natación), pero la asociación vive en `workout_blocks.default_warmup_session_id`. Esta action traduce de u… | 1 | 1 | 0 |

#### `app/(app)/library/warmup-session-time-actions.ts`

*Sin docblock de cabecera.*

<sub>703 líneas · 6 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PerfilDeZonas` | interfaz | El reparto por zona de la sesión ENTERA, aplanado a arrays. | 1 | 0 | 0 |
| `PeldanoMedido` | interfaz | Un peldaño del bloque, con SU sesión completa medida. | 1 | 0 | 0 |
| `ComoQuedaLaSesionData` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `ComoQuedaLaSesionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ComoQuedaLaSesionInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `comoQuedaLaSesion` | función | Cómo queda la sesión completa con esta pieza delante de ese peldaño. | 1 | 0 | 0 |

#### `app/(app)/library/warmup-titles-actions.ts`

*Sin docblock de cabecera.*

<sub>311 líneas · 6 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TituloPropuesto` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `ProponerTitulosResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `proponerTitulos` | función | *sin documentar* | 1 | 0 | 0 |
| `TitulosGuardados` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `GuardarTitulosResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `guardarTitulos` | función | Escribe los títulos que él ha aprobado. **Es la ÚNICA escritura de este camino**, y va detrás de su clic y de su cartel. | 1 | 0 | 0 |

#### `app/(app)/library/workout-content-hash.ts`

Token de concurrencia optimista para el contenido "pisable" de un workout.

<sub>67 líneas · 2 exports · llamantes: 2 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WorkoutContentSnapshot` · | interfaz | Los campos que un "replace" sobrescribe — lo que hay que vigilar. | 0 | 0 | 0 |
| `hashWorkoutContent` | función | Hash del contenido "pisable" de un workout. Idéntico entrada → idéntico hash; cualquier edición de structure/description/structure_status lo cambia. | 2 | 0 | 0 |

---

## Cómo se vuelve a generar

```bash
npm run inventario:biblioteca          # reescribe este fichero
npm run inventario:biblioteca:check    # no escribe; falla si está desactualizado
```

**Cuándo hay que correrlo:**

- Antes de borrar cualquier cosa de biblioteca por «parece que no se usa» — el censo es la prueba, la impresión no.
- Al cerrar un trabajo que añada o quite módulos en las carpetas del dominio.
- Cuando un export salga en *sin clasificar*: mirarlo y anotar el veredicto en `docs/biblioteca/veredictos.json`. Eso es lo único que se escribe a mano aquí.

No hace falta `.env`, no toca la base de datos y no llama a ningún LLM: es lectura de código.
