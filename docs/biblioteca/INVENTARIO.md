<!-- GENERADO — NO EDITAR A MANO.
     Lo produce scripts/eval/inventario-biblioteca.ts.
     Para regenerarlo:  npm run inventario:biblioteca
     Cualquier edición manual se pierde en la siguiente pasada. -->

# Inventario del dominio de biblioteca

> **Documento generado.** Lo escribe `scripts/eval/inventario-biblioteca.ts` leyendo el código, no una persona recordando. Última pasada: **2026-12-21**.
>
> El «qué es» de cada export sale de **su propio docblock**. Si el export no tiene docblock, aquí pone *sin documentar* — no se inventa una descripción.
>
> El «por qué» —las decisiones de doctrina y su procedencia— vive en [`README.md`](./README.md), que sí está escrito a mano y es corto a propósito.

> [!IMPORTANT]
> **Un «sin llamante» CADUCA.** Todo lo que dice este documento es cierto **el 2026-12-21** y puede dejar de serlo mañana, porque basta con que alguien enchufe la pieza.
>
> No es hipotético: `lib/ai/cell-matrix-generator.ts` figuraba sin llamante y se enchufó el 2026-08-19 (lo importó `cell-matrix-write-actions.ts`). Si se hubiera borrado entonces por «no lo usa nadie», se habría tirado el generador de la rejilla de entonces; se retiró con ella el 2026-10-15, por decisión suya y con su sustituta montada.
>
> **Y este censo NO VE LOS IMPORTS DINÁMICOS.** Una pieza cargada con `await import(...)` sale aquí como «sin llamante» aunque sea código vivo. Pasó el 2026-08-24 con `requestAiProgressionProposal`: figuraba sin enchufar y lo llaman dos sitios de `new-piece-actions.ts`. **Un borrado guiado SOLO por esta tabla es peligroso** — comprueba cada pieza a mano, incluidos los `import()` diferidos.
>
> **Antes de actuar sobre cualquier fila de aquí, vuelve a correrlo:** `npm run inventario:biblioteca`. Tarda segundos y no toca nada. Si la fecha de arriba no es la de hoy, esta lista es una foto vieja, no un diagnóstico.

## Las cifras

| | |
|---|---:|
| Módulos (sin contar ficheros de test) | **286** |
| Exports públicos | **1917** |
| Con docblock propio | 1168 (61 %) |
| Sin ningún llamante (bruto) | 548 |
| **· de esos, código que nadie ejecuta** (ni dentro de su fichero) | **7** |
| · de esos, solo exportados de más (se usan dentro) | 122 |
| · de esos, tipos e interfaces que nadie importa | 419 |
| **Solo los llaman tests o `scripts/`** | **199** |
| Módulos que no alcanza ninguna ruta de Next | 9 |

Por carpeta:

| Carpeta | Qué guarda | Módulos | Exports | Nadie lo ejecuta | Solo tests/scripts |
|---|---|---:|---:|---:|---:|
| `lib/library` | Catálogo y piezas | 103 | 947 | 4 | 118 |
| `lib/workouts` | Modelo de entreno compartido | 62 | 520 | 1 | 53 |
| `lib/strength` | Catálogo de gimnasio | 6 | 85 | 0 | 13 |
| `components/library` | Pantallas | 70 | 158 | 1 | 12 |
| `app/(app)/library` | Rutas y server actions | 45 | 207 | 1 | 3 |

> **El censo excluye `.claude/worktrees/`**, que guarda una copia completa del repo. Sin excluirla los llamantes se cuentan por duplicado y los huérfanos desaparecen.

---

## Cero llamantes

«Sin llamante» **no** quiere decir «basura». `tocaZonaDeActivacion` estuvo meses sin que ninguna pantalla la llamara, era doctrina correcta del entrenador, y hoy está en producción. Borrarla habría sido tirar su método.

Por eso van separados en clases. El censo lo cuenta la máquina; la clase la pone una persona en [`docs/biblioteca/veredictos.json`](./veredictos.json). **Lo que nadie ha clasificado sale como *sin clasificar*** — no se rellena con una suposición.

Esta sección solo trata los **7 exports que nadie ejecuta**: código de verdad (no tipos) que tampoco se usa dentro de su propio fichero. Los otros dos grupos de huérfanos —tipos sin importar y exports de más— están más abajo, aparte, porque son ruido conocido y taparían lo importante.

### 1. Sin llamante, y es doctrina del entrenador — trabajo pendiente, no basura (4)

| Export | Módulo | Qué es (su docblock) | Por qué está clasificado así |
|---|---|---|---|
| `ETIQUETA_HUECO` | `lib/library/hueco-sin-rellenar.ts`:59 | Lo que se le enseña al entrenador en lugar del falso entreno. | El texto que se le enseña al entrenador en lugar del falso entreno. Todo el módulo está sin enchufar: `esHuecoSinRellenar` detecta las 14 filas Z4 que la siembra dejó con pinta de entreno, y ninguna pantalla lo llama todavía — la celda sigue contando esos huecos como cobertura *(2026-08-21)* |
| `EXPLICACION_HUECO` | `lib/library/hueco-sin-rellenar.ts`:66 | La explicación. De dónde salió la cifra es cosa del sistema, no suya: lo único que cambia lo que él hace es que aquí falta un entreno y lo puede escribir. | La otra mitad del mismo aviso al entrenador. Mismo estado que ETIQUETA_HUECO *(2026-08-21)* |
| `ACTIVACION_REPS_POR_NIVEL` | `lib/library/warmup-doctrine.ts`:576 | Guía de series de ACTIVACIÓN por nivel — la parte del crecimiento que se concentra arriba. Consenso de expertos (mismo informe): para N1-N3, si hay activación, pocas repeticiones y pausas MÁS largas (los menos entrenados recuperan peor el… | Consenso de expertos sobre series de activación por nivel (N1-N3 pocas repeticiones y pausas más largas). Es la mitad por nivel de la misma regla que FRECUENCIA_ACTIVACION_POR_ZONA: las dos entran o no entran juntas *(2026-08-21)* |
| `FRECUENCIA_ACTIVACION_POR_ZONA` | `lib/library/warmup-doctrine.ts`:86 | Con qué frecuencia sus calentamientos llevan activación, según la zona del principal (medido sobre su histórico real, 2026-08-12). | Medido sobre su histórico real el 2026-08-12: con qué frecuencia sus calentamientos llevan activación según la zona del principal. Nadie lo lee todavía — el motor decide la activación por otro camino. Es doctrina medida esperando enchufe, no código sobrante *(2026-08-21)* |

### 2. Sin llamante y candidato a borrar (0)

*Ninguno.*

### 3. Sin llamante, sin clasificar todavía (2)

Nadie los ha mirado uno a uno. **No dan permiso para borrar**: hasta que alguien decida, son desconocidos, no basura.

| Export | Módulo | Qué es (su docblock) | ¿Tiene test? |
|---|---|---|---|
| `upsertCatalogCell` | `app/(app)/library/catalog-cell-actions.ts`:277 | *sin documentar* | no |
| `MeterEntrenoBoton` | `components/library/meter-entreno-boton.tsx`:15 | *sin documentar* | no |

### 4. Sin llamante a propósito — puntos de entrada declarados (1)

| Export | Módulo | Qué es (su docblock) | Por qué está clasificado así |
|---|---|---|---|
| `structureStatusSchema` | `lib/workouts/structure.ts`:42 | *sin documentar* | NO es sobra: es la mitad zod de un contrato de columna que la cabecera del módulo documenta a mano (`workouts.structure_status text 'parsed'\|'partial'\|'manual'\|'unparsed'`) y promete como parte de la superficie («helpers puros mínimos: validación, vacío, constantes de estado»). No se compone con los otros siete porque NO PUEDE: `workoutStructureSchema` es `.strict()` sobre {version, steps, pool_length_m} y `structure_status` es una columna HERMANA, no un campo del JSON. Sus dos gemelos están vivos: `STRUCTURE_STATUSES` tiene test (structure.test.ts:201) y el tipo `StructureStatus` lo importan 6+ ficheros de app. Y hay cuatro lectores en producción haciendo `as StructureStatus` sin validar (blocks/[blockId]/page.tsx:643 y :924, swim-tools.ts:544 y :550) — justo el hueco que este schema tapa *(2026-08-24)* |

### El ruido conocido (aquí abajo para que no tape lo de arriba)

**Exportados de más (122).** Nadie los importa, pero sí se usan dentro de su propio fichero: quitarles el `export` no cambia nada de lo que hace la app. Limpieza cosmética, no hallazgo.

`BAJADAS_MAXIMAS` <sub>lib/library/pedido/buscar-queries.ts</sub> · `BANDAS_DE_DOSIS` <sub>lib/library/pedido/buscar.ts</sub> · `BANDA_DE_DESCARGA` <sub>lib/library/pedido/escalera-del-bloque.ts</sub> · `BRICK_HARDNESS_BUMP` <sub>lib/workouts/brick-split.ts</sub> · `CAMBIOS_FRACCION_MAXIMA` <sub>lib/library/pedido/verificar.ts</sub> · `CAMBIO_DEL_2026_08_19` <sub>lib/library/warmup-variants.ts</sub> · `CAMBIO_MINIMO_RELATIVO` <sub>lib/workouts/escalado-nivel.ts</sub> · `COACH_SLOTS` <sub>lib/strength/session-plan.ts</sub> · `COBERTURA_MINIMA_BAJAR_DOSIS` <sub>lib/workouts/escalado-nivel.ts</sub> · `COPY_MARKER_PREFIX` <sub>lib/library/piece-provenance.ts</sub> · `CORTE_DE_PIEZA_S` <sub>lib/workouts/repertorio-de-descanso.ts</sub> · `ConfidenceMark` <sub>components/library/progression-semantics-view.tsx</sub> · `DEFAULT_DISC` <sub>lib/library/queries.ts</sub> · `DEFAULT_TIPO` <sub>lib/library/queries.ts</sub> · `DirectionIcon` <sub>components/library/progression-semantics-view.tsx</sub> · `ESQUEMA_CATALOGO` <sub>lib/library/bd-catalogo-pglite.ts</sub> · `ETIQUETA_DE_VARIANTE` <sub>lib/library/warmup-variants.ts</sub> · `GRANO_DEL_AJUSTE_M` <sub>lib/workouts/marco-del-entreno.ts</sub> · `GRANO_DEL_AJUSTE_S` <sub>lib/workouts/marco-del-entreno.ts</sub> · `GRID_DOCTRINE` <sub>lib/workouts/grid-autofill.ts</sub> · `GYM_FOTOS_POR_CONFIRMAR` <sub>lib/strength/gym-screen.ts</sub> · `GYM_QUIEN_ELIGE` <sub>lib/strength/gym-screen.ts</sub> · `GYM_SIN_FOTO_A_PROPOSITO` <sub>lib/strength/gym-screen.ts</sub> · `HORQUILLA_DE_DESCANSO_S` <sub>lib/workouts/repertorio-de-descanso.ts</sub> · `HORQUILLA_ENTRE_BLOQUES_M` <sub>lib/workouts/repertorio-de-descanso.ts</sub> · `HORQUILLA_ENTRE_BLOQUES_S` <sub>lib/workouts/repertorio-de-descanso.ts</sub> · `LARGO_MAXIMO_DE_LINEA` <sub>lib/workouts/marco-editado.ts</sub> · `LAST_LOW_RUNG` <sub>lib/library/nado-z6-ladder-law.ts</sub> · `LINEAS_MAXIMAS_DEL_MARCO` <sub>lib/workouts/marco-editado.ts</sub> · `MARGEN_DE_DUREZA` <sub>lib/library/pedido/dureza.ts</sub> · `MARGEN_DE_VOLUMEN` <sub>lib/library/pedido/dureza.ts</sub> · `METROS_MAXIMOS_POR_EJERCICIO` <sub>lib/library/pedido/tecnica-en-el-calentamiento.ts</sub> · `METROS_MINIMOS_POR_EJERCICIO` <sub>lib/library/pedido/tecnica-en-el-calentamiento.ts</sub> · `MIGRACION_MARCO_EDITADO` <sub>lib/workouts/marco-editado-queries.ts</sub> · `MIGRACION_SEGUNDO_BLOQUE` <sub>lib/library/segundo-bloque.ts</sub> · `MOTIVO_DESCARTE_LABEL` <sub>components/library/warmup-series-list.tsx</sub> · `NADO_Z6_MAX_BOUT_M` <sub>lib/library/nado-z6-ladder-law.ts</sub> · `NIVELES` <sub>lib/workouts/tp-import-plan.ts</sub> · `NOTA_SESION_SIN_TEXTO` <sub>lib/workouts/sesion-sin-texto.ts</sub> · `N_MINIMO_DE_HORQUILLA` <sub>lib/workouts/repertorio-de-descanso.ts</sub> · `OBJECTIVE_CODES` <sub>lib/library/queries.ts</sub> · `OBJECTIVE_LABELS` <sub>lib/library/types.ts</sub> · `ORIGEN_DE_LO_GUARDADO` <sub>lib/library/pedido/guardar.ts</sub> · `PALABRAS_DE_ZONA` <sub>lib/library/pedido/leer-pedido.ts</sub> · `PAPELES_CALENTAMIENTO` <sub>lib/library/warmup-checks.ts</sub> · `PARAMETROS_DE_ESCALERA` <sub>lib/library/pedido/escalera-del-bloque.ts</sub> · `PARA_QUE` <sub>lib/library/warmup-variants.ts</sub> · `PELDANOS` <sub>lib/workouts/tp-import-plan.ts</sub> · `PESO_DE_LA_FORMA_EMBEBIDA` <sub>lib/library/pedido/tecnica-en-el-calentamiento.ts</sub> · `PISCINA_M` <sub>lib/workouts/ley-dura.ts</sub> · `RECUPERACION_ENTRE_SERIES_MAXIMA` <sub>lib/workouts/ley-dura.ts</sub> · `REPETICIONES_SUELTAS_M` <sub>lib/library/pedido/tecnica-en-el-calentamiento.ts</sub> · `REP_LARGA_S` <sub>lib/library/pedido/escalera-del-bloque.ts</sub> · `RITMO_DEL_TECHO_DE_CARRERA_S_POR_KM` <sub>lib/library/pedido/escalera-del-bloque.ts</sub> · `SIBLING_VOLUME_TOLERANCE_RATIO` <sub>lib/library/hanging-alternatives.ts</sub> · `STRENGTH_EQUIPMENT` <sub>lib/strength/catalog.ts</sub> · `STRENGTH_SESSION_FORMATS` <sub>lib/strength/session-plan.ts</sub> · `STRENGTH_SLOTS` <sub>lib/strength/session-plan.ts</sub> · `TECHO_NADO_M` <sub>lib/library/pedido/escalera-del-bloque.ts</sub> · `TECHO_Z3_S` <sub>lib/library/pedido/escalera-del-bloque.ts</sub> · `TOLERANCIA_DE_DURACION` <sub>lib/library/pedido/marco.ts</sub> · `VALID_ZONE_CODES` <sub>lib/library/queries.ts</sub> · `ZONA_AJENA_MINIMA_DE_TRABAJO` <sub>lib/workouts/hardness.ts</sub> · `ZONA_DEL_CALENTAMIENTO` <sub>lib/workouts/marco-del-entreno.ts</sub> · `ZONA_DEL_SUAVE` <sub>lib/library/pedido/tecnica-en-el-calentamiento.ts</sub> · `ZONA_DE_LA_RECUPERACION` <sub>lib/workouts/marco-del-entreno.ts</sub> · `ZONA_DE_LA_VUELTA` <sub>lib/workouts/marco-del-entreno.ts</sub> · `ZONA_MAXIMA_DE_LO_SUAVE` <sub>lib/workouts/marco-del-entreno.ts</sub> · `ZONA_MINIMA` <sub>lib/library/pedido/dureza.ts</sub> · `ZONA_SALTO_FINO` <sub>lib/workouts/escalado-nivel.ts</sub> · `assignmentToZwoInput` <sub>lib/workouts/zwo-assignment.ts</sub> · `bandaDeMetros` <sub>lib/library/pedido/tecnica-en-el-calentamiento.ts</sub> · `candidatosDeMinutos` <sub>lib/workouts/rescale-notation.ts</sub> · `cellHref` <sub>components/library/catalog-map.tsx</sub> · `corteDePieza` <sub>lib/workouts/repertorio-de-descanso.ts</sub> · `ejerciciosDeLaSesion` <sub>lib/library/pedido/tecnica-en-el-calentamiento.ts</sub> · `elegirDosis` <sub>lib/library/derivar-nivel.ts</sub> · `esPieza` <sub>lib/library/queries.ts</sub> · `generadorConSemilla` <sub>lib/library/pedido/tecnica-en-el-calentamiento.ts</sub> · `getTransitionSessionsRaw` <sub>lib/library/transitions-queries.ts</sub> · `getUserSessionsRaw` <sub>lib/library/queries.ts</sub> · `granoDeDistancia` <sub>lib/library/derivar/variantes.ts</sub> · `granoQueManda` <sub>lib/library/derivar-nivel.ts</sub> · `granoSuyo` <sub>lib/library/derivar-nivel.ts</sub> · `gruposDeUnaSola` <sub>lib/workouts/ley-dura.ts</sub> · `guardadoEncima` <sub>lib/library/catalog-cell-core.ts</sub> · `leerCoordenadaDelTitulo` <sub>lib/workouts/import-trainingpeaks.ts</sub> · `leerElPedido` <sub>lib/library/pedido/pedir.ts</sub> · `limpia` <sub>components/library/ventana-entreno/transicion.tsx</sub> · `lineaDeRecuperacion` <sub>lib/workouts/marco-del-entreno.ts</sub> · `medidaDeLineas` <sub>lib/workouts/marco-del-entreno.ts</sub> · `medirTramo` <sub>lib/library/transiciones/multitransicion.ts</sub> · `medir` <sub>lib/library/derivar/variantes.ts</sub> · `mismasLineas` <sub>lib/workouts/marco-editado.ts</sub> · `muestraDelNivel` <sub>lib/library/catalog-map.ts</sub> · `newSeriesKey` <sub>components/library/piece-series-editor.tsx</sub> · `nivelesSinEscribir` <sub>lib/library/pedido/guardar.ts</sub> · `nombrePapel` <sub>lib/library/warmup-checks.ts</sub> · `notacionDeRodaje` <sub>lib/workouts/sesion-sin-texto.ts</sub> · `progressionSchema` <sub>lib/workouts/structure.ts</sub> · `repeticionesSueltas` <sub>lib/library/pedido/tecnica-en-el-calentamiento.ts</sub> · `resumenDeLoConstante` <sub>components/library/block-ladder-view.tsx</sub> · `sitioDeLaPropuesta` <sub>lib/library/pedido/guardar.ts</sub> · `stepSchema` <sub>lib/workouts/structure.ts</sub> · `stepTypeSchema` <sub>lib/workouts/structure.ts</sub> · `structureToPlainText` <sub>components/library/block-ladder-view.tsx</sub> · `suyosDeLaCelda` <sub>lib/library/pedido/pedir.ts</sub> · `swimEquipmentSchema` <sub>lib/workouts/structure.ts</sub> · `swimModeSchema` <sub>lib/workouts/structure.ts</sub> · `swimStrokeSchema` <sub>lib/workouts/structure.ts</sub> · `targetSchema` <sub>lib/workouts/structure.ts</sub> · `tiempoEnSuNotacion` <sub>lib/workouts/marco-del-entreno.ts</sub> · `timePieces` <sub>lib/workouts/segmentar-sesion.ts</sub> · `toleranciaDelDescanso` <sub>lib/library/pedido/serie.ts</sub> · `unidadDe` <sub>lib/workouts/marco-del-entreno.ts</sub> · `unirFilasDeLaHoja` <sub>lib/library/segundo-bloque.ts</sub> · `veredictoDe` <sub>components/library/warmup-checks-list.tsx</sub> · `violacionesDeLasSalidas` <sub>lib/library/pedido/verificar.ts</sub> · `vueltasDeLaPosicion` <sub>lib/workouts/bloques-en-su-notacion.ts</sub> · `zonaQueJuzga` <sub>lib/library/reparto-calentamientos.ts</sub> · `zonasDelPeldano` <sub>components/library/block-ladder-view.tsx</sub> · `zonesIn` <sub>lib/workouts/segmentar-sesion.ts</sub>

**Tipos e interfaces que nadie importa (419).** En su mayoría son la forma del argumento o del resultado de una server action: TypeScript los comprueba por estructura, así que no hace falta importarlos por su nombre para que sirvan. No son código muerto.

---

## Construido y sin enchufar

Esto es exactamente *«códigos que dejamos hechos pero no se conectan»*: código escrito, probado, y que ninguna pantalla ni acción de la app llega a usar.

### Módulos enteros que la app nunca importa (7)

Ningún fichero de `app/`, `components/` ni `lib/` los importa: solo los tocan sus tests o algún script de `scripts/`. Son ficheros completos, no exports sueltos.

| Módulo | Qué es (cabecera del fichero) | Exports | Quién lo importa |
|---|---|---:|---|
| `lib/library/bd-catalogo-pglite.ts` | EL CATÁLOGO EN UN POSTGRES DE VERDAD, EN MEMORIA (PGlite) — SOLO PARA TESTS de las escrituras de la rejilla derivada (generar para los diez, rehacer los de máquina, el archivo de sustituidos). | 10 | 8 tests |
| `lib/library/columna-nado-z6-mantenimiento.ts` | Sin consumidor en producción a 2026-10-11: se conserva porque es el registro verificable de los 70 peldaños sembrados el 2026-08-10 en los bloques 135–141 (su script de siembra está archivado) y su test les pasa la ley dura en cada `npm test`; si alguien los toca en la base, aquí está contra qué comparar. | 2 | 1 test |
| `lib/library/default-scaling-rule.ts` | Regla de escalado determinista por (zona × metodología × fase). | 5 | 2 tests |
| `lib/library/entreno-completo.ts` | «EL BLOQUE ES EL ENTRENAMIENTO COMPLETO» — los tres estados del montaje. | 5 | 1 test |
| `lib/library/hueco-sin-rellenar.ts` | LOS HUECOS QUE LA SIEMBRA DEJÓ CON PINTA DE ENTRENO. | 3 | 1 test |
| `lib/library/nado-z6-ladder-law.ts` | Sin consumidor en producción a 2026-10-11: se conserva porque es doctrina medida (doctrina-escalera.md §2.1-§2.2 y la firma del molde N8–N10) que hoy solo aplica el test de `columna-nado-z6-mantenimiento.ts`; espera enchufe en quien genere o valide escaleras de nado Z6. | 6 | 1 test |
| `lib/workouts/parser-catalogo-235-fixture.ts` | Fixture REAL: las 235 descripciones que viven hoy en `workouts` con `structure_status='partial'` (catálogo en vivo, Supabase nlxoxzvtykvjuzbwkubs, capturadas 2026-08-10 durante la ampliación de gramática del parser). NO son casos sintéticos — son el texto exacto del entrenador, con el `zone_amount` que ya tiene guardado como referencia (medido en `measure_unit`, escopado a la zona de SU celda del… | 2 | 1 test |

### Exports sueltos sin enchufar (34)

Viven en módulos que la app **sí** usa, pero a estos en concreto no llega nadie — ni siquiera el resto de su propio fichero.

| Export | Módulo | Qué es (su docblock) | Quién lo llama |
|---|---|---|---|
| `isScaffoldCoordComplete` | `lib/library/catalog-scaffold.ts`:181 | ¿La coordenada parcial está completa y es válida? Conveniencia booleana. | 1 test |
| `derivarNivel` | `lib/library/derivar-nivel.ts`:1081 | EL NIVEL: sus peldaños en SU orden (los de máquina también, con su procedencia) y las derivadas de cada uno (§3, layout A). | 2 tests |
| `celdaFija` | `lib/library/derivar/oraculo-fixture.ts`:837 | Una celda del fixture por su coordenada. | 7 tests |
| `variantesDelPeldano` | `lib/library/derivar/variantes.ts`:537 | Las cuatro variantes de un peldaño; una columna que no cumple sale con su porqué. | 1 test |
| `hayFiltro` | `lib/library/filtro-del-mapa.ts`:45 | *sin documentar* | 1 test |
| `ordenDe` | `lib/library/progresiones-de-celda.ts`:336 | El orden (1-indexado) de un entreno en la cadena, o `null` si no está. | 1 test |
| `getWarmupOrCooldownTemplatesRaw` | `lib/library/queries.ts`:322 | *sin documentar* | 1 test |
| `hayMigracionDelSegundoBloque` | `lib/library/segundo-bloque.ts`:73 | ¿Está la migración del segundo bloque? Una consulta de una fila. | 1 test |
| `hasVersionLineage` | `lib/library/version-lineage.ts`:261 | True cuando la pieza tiene algún linaje que merezca una sección propia: algo que NO escribió el entrenador, o alguna variación derivada de otra. | 1 test |
| `BIKE_RUN_WARMUP_SCALING` | `lib/library/warmup-cooldown-resolver.ts`:67 | *sin documentar* | 2 tests |
| `objetivoDeCalentamiento` | `lib/library/warmup-cooldown-resolver.ts`:221 | Cantidad de calentamiento que busca este peldaño, en proporción al volumen de SU principal. Clamp en dos capas: proporción primero (red de seguridad si `targetRatio` se recalibra fuera de `[minRatio, maxRatio]`), absoluto después (siempre… | 1 test |
| `SWIM_WARMUP_SCALING` | `lib/library/warmup-cooldown-resolver.ts`:67 | *sin documentar* | 2 tests |
| `resumenDeLasVariantes` | `lib/library/warmup-variants-por-agente.ts`:750 | Las tres piezas construidas, en texto plano, con la pregunta abierta a la vista. Sirve igual para un volcado y para el prompt del que planifica. | 1 test |
| `briefParaElPlanificador` | `lib/library/warmup-variants.ts`:668 | Las tres, en texto, listas para meterse en el prompt del que planifica. | 1 test |
| `strengthExerciseByName` | `lib/strength/catalog.ts`:836 | Ejercicio por NOMBRE o ALIAS, tal y como lo escribe el entrenador («Dorsal remo», «paso profundo», «Press de Hombro»). Ignora mayusculas, tildes y espacios; `undefined` si no lo reconoce. | 1 test |
| `ID_EXERCISEDB_RE` | `lib/strength/exercisedb.ts`:39 | Forma de un id de ExerciseDB (7 caracteres alfanuméricos). | 1 test |
| `idsEnlazados` | `lib/strength/exercisedb.ts`:175 | Todos los ids enlazados desde el catálogo (sin repetir). | 1 test |
| `segundosDelEntrenoDirecto` | `lib/workouts/assignment-duration.ts`:123 | Segundos del ENTRENO DIRECTO de una asignación (`workout_id`), con la duración del plan mandando. `0` si no hay ninguna medida en tiempo. | 2 tests |
| `TRANSITION_COST` | `lib/workouts/brick-split.ts`:179 | *sin documentar* | 1 test |
| `derivarDescansoAbierto` | `lib/workouts/descanso-derivado.ts`:184 | Despeja la duración de los descansos SIN MEDIDA de un entreno a partir de la duración planificada que él puso en TrainingPeaks. | 2 tests |
| `textoDescansoDerivado` | `lib/workouts/descanso-derivado.ts`:233 | El texto con que se le enseña a alguien un descanso derivado. Nunca «2’» a secas: siempre con la marca. `120` → `"r≈2’"`. | 1 test |
| `bloquesDeEstructura` | `lib/workouts/entreno-por-bloques.ts`:526 | El entreno del CATÁLOGO (ya trae su estructura), por bloques. null si no tiene pasos. | 2 tests |
| `suggestVariation` | `lib/workouts/grid-autofill.ts`:810 | Sugiere en qué variación cae un entreno recién pegado, comparando su forma con la de las columnas que ya existen en la celda. Si su forma coincide con la de una columna, es esa columna; si no, es una columna NUEVA. | 1 test |
| `ladderMechanicResultsEqual` | `lib/workouts/hardness-metrics.ts`:230 | Misma idea que `workoutHardnessPatchesEqual`, para el resultado de `computeLadderMechanic`. | 1 test + 2 scripts |
| `workoutHardnessPatchesEqual` | `lib/workouts/hardness-metrics.ts`:210 | ¿Son estos dos patches "el mismo cálculo"? Compara las 8 columnas de métrica — NO `metrics_computed_at`, que es un timestamp de CUÁNDO se calculó, no de QUÉ se calculó — con una tolerancia de punto flotante que evita falsos positivos de "d… | 1 test + 2 scripts |
| `hardnessToRung` | `lib/workouts/hardness.ts`:1415 | Dureza en la escala 1-10 que usa el coach (el índice del peldaño). Útil para situar un entreno de referencia: "esto es un peldaño ~7". | 1 test |
| `locateRung` | `lib/workouts/ladder-grammar.ts`:327 | PASO 2. Sitúa un entreno en su escalera: mide su dureza y su volumen entre niveles con los ejes que ya existen, y dice en qué escalón cae. | 1 test |
| `totalConMarcoGuardado` | `lib/workouts/marco-del-entreno.ts`:464 | Lo que mide el entreno con un marco GUARDADO (sus líneas, con el lector). | 1 test |
| `partesBajoPiso` | `lib/workouts/piso-descanso.ts`:67 | Las partes de una composición cuyo recupero EXPLÍCITO queda por debajo de `piso`. | 1 test |
| `mergeRuns` | `lib/workouts/segmentar-sesion.ts`:684 | Une islas contiguas del mismo rol en UN segmento, cortando del texto original. | 1 test |
| `sesionPorSuDuracion` | `lib/workouts/sesion-sin-texto.ts`:128 | La primera regla «por su duración» que aplique: rodaje sin texto o nado libre. | 1 test |
| `desfaseNotacion` | `lib/workouts/structure-loss.ts`:377 | *sin documentar* | 1 test |
| `structureToDescription` | `lib/workouts/structure-to-description.ts`:104 | Converts a proposed workout structure + meta into a compact Spanish description. Format example: "3x10' Z4 con 5' Z1 recovery — Natación, Z4, 45', Objetivo: umbral" | 1 test |
| `traduceSigla` | `lib/workouts/vocabulario-natacion.ts`:368 | `AL` → aletas. `null` = no está traducida, y entonces NO se adivina. | 4 tests |

<sub>Los otros 165 exports que solo tocan tests o scripts **no** son un hallazgo: o están en los módulos de arriba, o son ayudantes que su propio fichero usa y que se exportan para que el test los alcance. Patrón normal.</sub>

---

## Módulos que ninguna ruta de Next alcanza (9)

Comprobación distinta de la de arriba, y más dura: un módulo puede tener llamantes de app y aun así no ejecutarse nunca, si a quien lo llama tampoco lo alcanza nadie. Se calcula recorriendo el grafo de imports desde cada `page.tsx` / `layout.tsx` / `route.ts` del repo.

7 ya salen arriba. Los **2** que añade esta comprobación, y solo esta:

| Módulo | Qué es (cabecera del fichero) | Exports | Llamantes de app |
|---|---|---:|---:|
| `components/library/meter-entreno-boton.tsx` | *sin documentar* | 1 | 0 |
| `lib/library/derivar/oraculo-fixture.ts` | FIXTURE DEL ORÁCULO — sus peldaños de nueve celdas, tal como están en la base. | 6 | 1 |

---

## Módulos sin docblock de cabecera (105 de 286)

Nadie puede saber para qué son sin leerlos enteros. Aquí no se rellena la descripción: se marca el hueco.

`app/(app)/library/admin/migrate-families/page.tsx` · `app/(app)/library/admin/regenerate/actions.ts` · `app/(app)/library/admin/regenerate/page.tsx` · `app/(app)/library/alternative-actions.ts` · `app/(app)/library/blocks/[blockId]/actions.ts` · `app/(app)/library/catalog-ai-actions.ts` · `app/(app)/library/catalog-cell-actions.ts` · `app/(app)/library/celda/[disc]/[zone]/[obj]/page.tsx` · `app/(app)/library/cell-edit-impact-actions.ts` · `app/(app)/library/copilot-about-actions.ts` · `app/(app)/library/copilot-cell-actions.ts` · `app/(app)/library/copilot-grid-actions.ts` · `app/(app)/library/copilot-suggestions-actions.ts` · `app/(app)/library/copilot-thread-actions.ts` · `app/(app)/library/escribir-entreno-actions.ts` · `app/(app)/library/expert-review-action.ts` · `app/(app)/library/family-migration-actions.ts` · `app/(app)/library/generar-diez-niveles-actions.ts` · `app/(app)/library/gym-catalog-actions.ts` · `app/(app)/library/import-tp-actions.ts` · `app/(app)/library/layout.tsx` · `app/(app)/library/loading.tsx` · `app/(app)/library/new-piece-actions.ts` · `app/(app)/library/new/page.tsx` · `app/(app)/library/page.tsx` · `app/(app)/library/pedido-actions.ts` · `app/(app)/library/piece-actions.ts` · `app/(app)/library/progresiones-actions.ts` · `app/(app)/library/rehacer-maquina-actions.ts` · `app/(app)/library/rejilla-derivada-actions.ts` · `app/(app)/library/reparto-actions.ts` · `app/(app)/library/reparto/page.tsx` · `app/(app)/library/swim-catalog-actions.ts` · `app/(app)/library/transiciones-actions.ts` · `app/(app)/library/ultimos-cambios-actions.ts` · `app/(app)/library/ventana-entreno-actions.ts` · `app/(app)/library/warmup-agent-actions.ts` · `app/(app)/library/warmup-panel-actions.ts` · `app/(app)/library/warmup-proposal-actions.ts` · `app/(app)/library/warmup-save-actions.ts` · `app/(app)/library/warmup-session-time-actions.ts` · `app/(app)/library/warmup-titles-actions.ts` · `components/library/avance-de-la-biblioteca.tsx` · `components/library/bajar-el-nivel.tsx` · `components/library/block-warmup-cooldown-picker.tsx` · `components/library/borrar-pieza-boton.tsx` · `components/library/bulk-regenerate-client.tsx` · `components/library/catalog-sheet.tsx` · `components/library/cell-levels-screen.tsx` · `components/library/colgar-en-bloques-dialog.tsx` · `components/library/column-fill-dialog.tsx` · `components/library/como-queda-la-sesion-dialog.tsx` · `components/library/componer-calentamiento.tsx` · `components/library/copy-to-trainingpeaks.tsx` · `components/library/escribir-entreno-context.tsx` · `components/library/expert-review-button.tsx` · `components/library/family-migration-client.tsx` · `components/library/filtros-del-mapa.tsx` · `components/library/generar-calentamiento-sheet.tsx` · `components/library/gym-catalog-view.tsx` · `components/library/gym-coverage-grid.tsx` · `components/library/gym-exercise-sheet.tsx` · `components/library/gym-session-preview.tsx` · `components/library/import-tp-celda.tsx` · `components/library/import-tp-grid.tsx` · `components/library/ladder-copy-actions.tsx` · `components/library/ladder-curve.tsx` · `components/library/ladder-preview.tsx` · `components/library/library-chat-empty-state.tsx` · `components/library/library-copilot-panel.tsx` · `components/library/library-new-cta.tsx` · `components/library/library-sessions-grid.tsx` · `components/library/library-topbar.tsx` · `components/library/library-transitions-grid.tsx` · `components/library/library-workspace.tsx` · `components/library/meter-entreno-boton.tsx` · `components/library/new-piece-form.tsx` · `components/library/notation-input.tsx` · `components/library/pide-un-entreno.tsx` · `components/library/piece-series-editor.tsx` · `components/library/progresion-barra.tsx` · `components/library/progresion-selector.tsx` · `components/library/progression-semantics-view.tsx` · `components/library/rejilla-derivada.tsx` · `components/library/reparto-panel.tsx` · `components/library/titulos-semanticos-dialog.tsx` · `components/library/tres-variantes-dialog.tsx` · `components/library/ultimos-cambios-de-la-biblioteca.tsx` · `components/library/use-ladder-mode.ts` · `components/library/use-progresiones-de-celda.ts` · `components/library/ventana-entreno/bajar-a-otros-niveles.tsx` · `components/library/ventana-entreno/como-lo-he-leido.tsx` · `components/library/ventana-entreno/transicion.tsx` · `components/library/ventana-entreno/varios-entrenos.tsx` · `components/library/ventana-entreno/ventana-de-entreno.tsx` · `components/library/vista-previa-envio.tsx` · `components/library/warmup-agent-panel.tsx` · `components/library/warmup-checks-list.tsx` · `components/library/warmup-shelves-panel.tsx` · `components/library/workout-filters.tsx` · `lib/library/display-name.ts` · `lib/library/piece-queries.ts` · `lib/library/queries.ts` · `lib/library/transitions-queries.ts` · `lib/library/viaje-de-celda.ts`

---

## Detalle, módulo a módulo

Las tres últimas columnas cuentan **ficheros distintos** que importan ese export, no veces. Junto al nombre: **⚠️** = no lo llama nadie y tampoco se usa dentro de su fichero; **·** = no lo importa nadie, pero es un tipo o se usa aquí dentro.

### `lib/library` — Catálogo y piezas

#### `lib/library/avisos-del-bloque.ts`

LOS AVISOS DE UN BLOQUE (disciplina × zona × objetivo) — qué le queda por revisar y los recuentos que acompañan.

<sub>107 líneas · 5 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TonoDeAviso` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `AvisoDelBloque` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `esPorRevisar` | función | *sin documentar* | 2 | 0 | 0 |
| `avisosDelBloque` | función | *sin documentar* | 2 | 1 | 0 |
| `tieneAlgoQueRevisar` | función | *sin documentar* | 1 | 1 | 0 |

#### `lib/library/bd-catalogo-pglite.ts`

EL CATÁLOGO EN UN POSTGRES DE VERDAD, EN MEMORIA (PGlite) — SOLO PARA TESTS de las escrituras de la rejilla derivada (generar para los diez, rehacer los de máquina, el archivo de sustituidos).

<sub>192 líneas · 10 exports · llamantes: 0 de app, 8 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `COACH` | const | *sin documentar* | 0 | 6 | 0 |
| `OTRO_COACH` | const | *sin documentar* | 0 | 2 | 0 |
| `ATLETA` | const | *sin documentar* | 0 | 2 | 0 |
| `MIGRACION_SUSTITUIDOS` | const | *sin documentar* | 0 | 1 | 0 |
| `ENSAYO_SUSTITUIDOS` | const | *sin documentar* | 0 | 1 | 0 |
| `ESQUEMA_CATALOGO` · | const | *sin documentar* | 0 | 0 | 0 |
| `catalogoEnMemoria` | función | Un catálogo vacío con su esquema; `conMigracion` aplica el archivo de sustituidos. | 0 | 8 | 0 |
| `OpcionesDeSiembra` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `sembrarCelda` | función | Siembra una celda del fixture (sus bloques y sus peldaños, con su id real). | 0 | 7 | 0 |
| `fotoDeLaCelda` | función | Las filas de `workouts` de una celda sembrada, por (nivel, vi), para comparar antes/después. | 0 | 1 | 0 |

#### `lib/library/block-hardness-sync.ts`

Sincroniza `workout_blocks.progression_mechanic` / `hardness_span` (D4.3, migración 20260802121122_workout_hardness_metrics.sql) tras escribir los peldaños (`workouts`) de un block.

<sub>109 líneas · 1 export · llamantes: 2 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `syncBlockLadderMechanic` | función | Relee los peldaños de `blockId`, recalcula la mecánica dominante de la escalera y actualiza `workout_blocks.progression_mechanic`/`hardness_span`. Nunca lanza — los errores se registran y se tragan (ver cabecera). | 2 | 2 | 0 |

#### `lib/library/block-resolver.ts`

Resolución de workout_blocks para un nivel y semana concretos.

<sub>766 líneas · 9 exports · llamantes: 4 de app, 3 de test, 0 de script · importado dinámicamente</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LevelRule` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ScalingDimension` · | tipo | Dimensión sobre la que actúa la regla. | 0 | 0 | 0 |
| `ScalingMode` · | tipo | Cómo hay que leer `base`/`increment`: - `"absolute"` — son el valor final (series, segundos, metros). Por defecto. - `"relative"` — son factores (N10 = 1.00) que multiplican la MEDIDA DE LA SEMILLA. La estructura entra en el cálculo: dos s… | 0 | 0 | 0 |
| `RestProgression` | interfaz | Progresión de DENSIDAD (no de volumen): el descanso se acorta semana a semana mientras el trabajo total se mantiene. Es la mecánica del trabajo neuromuscular (Z7/Z8): "R' 5' → 3' → desaparece", con el trabajo fijo. | 1 | 0 | 0 |
| `ProgressionRules` | interfaz | *sin documentar* | 4 | 2 | 0 |
| `BlockToResolve` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `ResolvedBlock` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `resolveWithRule` | función | Resuelve la estructura concreta para un nivel y semana usando la regla pasada como argumento. | 0 | 1 | 0 |
| `resolveBlockFor` | función | *sin documentar* | 2 | 1 | 0 |

#### `lib/library/catalog-cell-core.ts`

Núcleo PURO de escritura del catálogo (sin "use server", sin auth, sin revalidate de Next). Recibe un cliente Supabase (server con cookies o service-role) y el userId. Lo usan las server actions (app/(app)/library/catalog-cell-actions.ts) y el harness de integración (scripts/eval/catalog-actions-integration.ts), para medir/blindar EXACTO la ruta de escritura sin duplicar lógica.

<sub>1856 líneas · 31 exports · llamantes: 7 de app, 8 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CoreResult` | tipo | *sin documentar* | 1 | 0 | 0 |
| `OpcionesEscritura` · | interfaz | Opciones comunes de los caminos de escritura del catálogo. | 0 | 0 | 0 |
| `CellCoord` | interfaz | *sin documentar* | 2 | 0 | 1 |
| `PeldanoInput` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `readableSupabaseError` | función | *sin documentar* | 3 | 1 | 0 |
| `resolveCellIds` | función | *sin documentar* | 1 | 0 | 1 |
| `SIN_PERMISO_NIVEL_COMPARTIDO` | const | Un nivel del catálogo compartido (sin dueño) que este entrenador no puede escribir. | 0 | 1 | 0 |
| `PerdidaCelda` · | interfaz | Una celda de un lote que se ha omitido porque escribirla habría destruido. | 0 | 0 | 0 |
| `etiquetarCeldasOmitidas` | función | "Z6 · MANT · N4, Z8 · ACT · N2" — para nombrar las celdas omitidas. | 1 | 0 | 0 |
| `VariationLineage` · | interfaz | Linaje de una variación insertada: enlaza la nueva fila con el entreno de origen (`parent_workout_id`) cuando deriva de otro. | 0 | 0 | 0 |
| `upsertCellCore` | función | *sin documentar* | 1 | 2 | 1 |
| `upsertCellWithStructureCore` | función | Guarda una PIEZA reutilizable (bloque o variación) cuya estructura ya viene ensamblada por el copiloto (con stroke/mode/equipment), SIN re-parsear el texto (que perdería esos metadatos). | 1 | 1 | 0 |
| `ApplyVariationMode` | tipo | Modos de aplicación de una variación propuesta sobre un entreno de origen. | 1 | 0 | 0 |
| `applySwimVariationCore` | función | APLICA una variación generada por el copiloto sobre el entreno REFERENCIADO (`targetWorkoutId`), preservando la estructura DADA tal cual (sin re-parsear). | 1 | 2 | 0 |
| `BatchCell` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `upsertCellsBatchCore` | función | D4.3: cada celda escrita SÍ lleva sus métricas de dureza propias (vía `writeBaseVariation`, compartido con el resto del fichero) — lo que este batch NO hace, a propósito, es llamar a `syncBlockLadderMechanic` por cada celda: un fill-down/p… | 1 | 1 | 1 |
| `clearCellCore` | función | *sin documentar* | 1 | 0 | 1 |
| `clearCellsBatchCore` | función | *sin documentar* | 1 | 0 | 1 |
| `markBlockLevelLocked` | función | Marca un block-nivel derivado (N1–N9) como `level_locked = true`. Se llama cuando el coach edita directamente un nivel derivado, convirtiendo la celda en un override manual (spec §2.1, §4.4). | 1 | 1 | 0 |
| `markPeldanoLocked` | función | Marca un peldaño concreto (workouts.id) como `peldano_locked = true`. Se llama cuando el coach edita directamente un peldaño de un nivel derivado (spec §2.1, §4.4). | 1 | 1 | 0 |
| `unlockBlockLevel` | función | Desbloquea un block-nivel derivado (`level_locked = false`) para que vuelva a seguir al N10 en la próxima propagación (spec §6, override toggle). | 1 | 0 | 0 |
| `unlockPeldano` | función | Desbloquea un peldaño concreto (`peldano_locked = false`) para que vuelva a ser derivado del canónico en la próxima propagación (spec §6). | 1 | 0 | 0 |
| `setLadderCore` | función | *sin documentar* | 2 | 2 | 1 |
| `FotoDePeldano` · | interfaz | Lo que había en un peldaño ANTES de escribirlo. Viaja al cliente dentro del «Deshacer» y vuelve aquí si lo pulsa (`deshacerPeldanoCore`). Solo lleva las columnas que la escritura toca: las de dureza se RECALCULAN de la estructura al restau… | 0 | 0 | 0 |
| `FotoDeCabecera` · | interfaz | La cabecera del bloque antes de escribir (solo cambia al tocar el peldaño 1). | 0 | 0 | 0 |
| `PeldanoEscrito` | interfaz | *sin documentar* | 4 | 0 | 0 |
| `escribirPeldanoCore` | función | Escribe `text` en EL peldaño que se le dice —o en uno nuevo al final de la espina— y en ningún otro sitio. | 4 | 3 | 0 |
| `peldanoNuevoEnUso` | función | ¿Se puede deshacer sin dejar a nadie con el hueco vacío? Solo importa cuando deshacer BORRA el peldaño (no había foto de antes): si ya está en el plan de un atleta o de un grupo (`peldanosEnUso`), se niega. Lo llama `deshacerPeldanoCore` y… | 1 | 0 | 0 |
| `HAY_OTRO_GUARDADO_ENCIMA` | const | El «no» de deshacer un guardado que tiene otro encima (M15). | 0 | 1 | 0 |
| `guardadoEncima` · | función | ¿Hay un guardado ENCIMA de éste? (M15) Deshacer devuelve la foto de lo que había ANTES; si después se guardó otra cosa en la misma casilla, aplicarla pisaría lo de encima, y deshacer luego lo de encima resucitaría lo deshecho. La casilla t… | 0 | 0 | 0 |
| `deshacerPeldanoCore` | función | DESHACER `escribirPeldanoCore`: deja el peldaño (y la cabecera, si se tocó) como estaban. Si el peldaño no existía se borra —salvo que ya esté en el plan de alguien (`peldanoNuevoEnUso`): entonces se niega SIN escribir nada—; si el bloque… | 4 | 1 | 0 |

#### `lib/library/catalog-map.ts`

Catalog MAP — la hoja del catálogo COLAPSADA por nivel.

<sub>443 líneas · 10 exports · llamantes: 7 de app, 5 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CatalogMapCell` | interfaz | *sin documentar* | 5 | 1 | 0 |
| `CellMuestra` · | interfaz | El arco de la matriz de UN nivel, en la notación del entrenador. | 0 | 0 | 0 |
| `CellProvenance` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `CatalogMapCoverage` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `catalogMapKey` | función | *sin documentar* | 2 | 1 | 0 |
| `muestraDelNivel` · | función | La muestra de un nivel: su matriz del primero al último peldaño. | 0 | 0 | 0 |
| `buildCatalogMap` | función | Agrupa las filas de la hoja (una por zona × objetivo × nivel) en las 40 celdas del mapa. Devuelve SIEMPRE las 40, llenas o vacías: el scaffold fijo es lo que hace visibles los huecos, igual que en la hoja vieja. | 3 | 4 | 0 |
| `catalogMapCoverage` | función | Los dos contadores que el coach necesita a la vez: cuántas COORDENADAS tienen algo (la lectura nueva: 23/40) y cuántos PELDAÑOS de nivel están llenos (el 162/400 de siempre, que sigue siendo la deuda real del catálogo). | 1 | 1 | 0 |
| `missingLevelRanges` | función | Los tramos de niveles que faltan, en lenguaje del coach: `[[1,3],[7,7]]` → "faltan N1–N3 y N7". Vacío cuando la escalera está completa (o la celda no tiene nada, donde el hueco es la celda entera y se dice de otra forma). | 1 | 1 | 0 |
| `formatMissingLevels` | función | `[[1,3],[7,7]]` → "N1–N3 · N7". "" si no falta nada. | 1 | 1 | 0 |

#### `lib/library/catalog-scaffold.ts`

Catalog scaffold — single source of truth for the "Hoja del catálogo" grid.

<sub>184 líneas · 13 exports · llamantes: 29 de app, 5 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SCAFFOLD_ZONE_CODES` | const | *sin documentar* | 17 | 0 | 0 |
| `ObjectiveParent` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ScaffoldObjective` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `SCAFFOLD_OBJECTIVES` | const | The 5 canonical objectives, in display order: the four "Desarrollo" sub-codes first (grouped under one Desarrollo band), then "Mantenimiento". | 27 | 5 | 0 |
| `SCAFFOLD_LEVELS` | const | *sin documentar* | 15 | 0 | 0 |
| `NIVEL_DE_REFERENCIA` | const | El nivel de referencia (N10): donde él escribe y desde donde se baja a los demás. UNA definición para la biblioteca (20-dic: había cuatro). La copia de `lib/periodization/selector-del-hueco.ts` es de periodización y se une en la limpieza. | 3 | 0 | 0 |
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

#### `lib/library/default-scaling-rule.ts`

Regla de escalado determinista por (zona × metodología × fase).

<sub>422 líneas · 5 exports · llamantes: 0 de app, 2 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ZoneCode` · | tipo | Códigos de zona soportados (Z1–Z8). Mapeado desde `zones.code` en la DB. | 0 | 0 | 0 |
| `MethodologyCode` · | tipo | Códigos de metodología de entrenamiento conocidos. Null/undefined = sin metodología → usar tablas medias. | 0 | 0 | 0 |
| `PhaseCode` · | tipo | Fases de periodización conocidas (real + legacy). Null/undefined → usar factores medios de fase. | 0 | 0 | 0 |
| `defaultScalingRule` | función | Produce la regla de escalado determinista por defecto para una familia. | 0 | 2 | 0 |
| `levelFactor` | función | Devuelve el factor de escalado NL/N(ancla) para una zona y metodología dadas. Utilidad para tests y para el motor de propagación cuando quiere aplicar el factor directamente sobre la estructura (en lugar de a través de by_level). | 0 | 1 | 0 |

#### `lib/library/derivar-nivel.ts`

DERIVAR UN NIVEL — de cada peldaño suyo, sus versiones más fáciles y más difíciles, sacadas de SU estructura y con SUS números.

<sub>1100 líneas · 19 exports · llamantes: 10 de app, 6 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Columna` | tipo | Las cuatro columnas que no son «tuyo». | 3 | 1 | 0 |
| `COLUMNAS` | const | *sin documentar* | 2 | 1 | 0 |
| `Derivada` | interfaz | Una derivada (contrato del §6). | 1 | 0 | 0 |
| `FilaDerivada` | interfaz | Una fila de la rejilla: un peldaño suyo (o de máquina) y sus derivadas. | 0 | 1 | 0 |
| `OpcionesDeDerivacion` | interfaz | Los parámetros de doctrina. Todos tienen valor por defecto; ninguno está enterrado. | 1 | 1 | 0 |
| `OPCIONES_POR_DEFECTO` | const | Los valores por defecto de la doctrina del motor: los lee también la salud (`saltoMaximo`). | 1 | 0 | 0 |
| `ContextoDeCelda` | interfaz | *sin documentar* | 4 | 0 | 0 |
| `contextoDeCelda` | función | Lee la celda una vez: sus peldaños, su tabla de salidas, su oráculo. | 6 | 5 | 1 |
| `susDosisDeEsaMagnitud` | función | SUS DOSIS DE ESA MAGNITUD en esa zona: la muestra con la que `granoSuyo` mide su grano. Las de la banda (objetivo/`banda`…objetivo×`banda`) de la celda si hay al menos `minimo`; si no, las de su disciplina·zona (`SUS_DOSIS_EN_TIEMPO`, solo… | 1 | 0 | 0 |
| `granoSuyo` · | función | EL GRANO QUE ÉL USA para dosis de esa magnitud en esa zona (ver `OpcionesDeDerivacion.granoSuyo`): el mayor candidato que divide todas sus dosis de esa magnitud (`susDosisDeEsaMagnitud`). `null` si no hay bastantes en ninguna. | 0 | 0 | 0 |
| `granoQueManda` · | función | El grano SUYO para una dosis nueva de ese tamaño, si manda: lo hay y no es más fino que el general (ni que la piscina). `null` = el general. | 0 | 0 | 0 |
| `redondeoDeSuGrano` | función | EL REDONDEO A SU GRANO de una dosis de la magnitud de `objetivo`: el grano suyo si manda (`granoQueManda`), la piscina en el agua y si no la rejilla general (`dosisEnSuRejilla`). Exportado para «Pide un entreno» (`lib/library/pedido/dosis.… | 1 | 0 | 0 |
| `elegirDosis` · | función | LA DOSIS NUEVA (§2.2): el valor más cercano a `dosis × escalón`, más allá del original, de (i) esa pieza en su columna, (ii) su vocabulario de la celda, (iii) el grano. `soloColumna` es la regla de `bajarTodas`: la pieza que está en el top… | 0 | 0 | 0 |
| `fueraDelNivel` | función | ¿CABE ESTE VOLUMEN EN EL NIVEL? — su decisión del 15-oct (2): las versiones más fáciles y más difíciles se guardan en el MISMO nivel, como variantes suyas, así que no pueden pasar del peldaño suyo más grande del nivel de arriba ni quedarse… | 1 | 0 | 0 |
| `dondeLoEscribe` | función | El peldaño suyo con ese texto, el más cercano al nivel de destino («N9·#1»). | 1 | 0 | 0 |
| `PeldanoADerivar` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `derivarPeldano` | función | Las derivadas de UN peldaño (guardado o no), por columna, ordenadas: la primera es la de la casilla. Columnas vacías = ninguna derivada sobrevive a los rechazos (la casilla queda en blanco). | 2 | 1 | 0 |
| `porQueNoHay` | función | POR QUÉ UNA COLUMNA SE QUEDA VACÍA, en palabras suyas. Traduce el primer rechazo del motor (`rechazo`, que habla para los tests) a una frase corta para la casilla vacía de la pantalla del bloque. `motivo === null` = el peldaño no tiene nad… | 0 | 1 | 0 |
| `derivarNivel` | función | EL NIVEL: sus peldaños en SU orden (los de máquina también, con su procedencia) y las derivadas de cada uno (§3, layout A). | 0 | 2 | 0 |

#### `lib/library/derivar/celda-queries.ts`

LEER UNA CELDA DE LA BASE para derivarla: sus diez niveles (con el volumen de zona y el candado) y todos sus peldaños con `variation_index`, suyos y de máquina. Recibe el cliente de Supabase (el de la sesión o el de servicio).

<sub>186 líneas · 6 exports · llamantes: 11 de app, 3 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CoordenadaDeCelda` | interfaz | La coordenada de una celda: disciplina × zona × objetivo (su «bloque»). | 5 | 0 | 0 |
| `NivelDeBase` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PeldanoDeBase` | interfaz | Un peldaño tal como está en la base. Su `variation_index` es su NÚMERO EN EL NIVEL (`posicionEnElNivel`: #1…#10 el bloque 1, #11… el 2), que es lo que deriva el motor y lo que se enseña; su sitio en la base es (`block_id`, `indice_del_bloq… | 1 | 0 | 0 |
| `CeldaDeBase` | interfaz | La celda tal como está en la base, lista para derivar y para escribir. | 3 | 0 | 0 |
| `LecturaDeCelda` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `leerCeldaDerivable` | función | *sin documentar* | 10 | 3 | 1 |

#### `lib/library/derivar/celda.ts`

LA CELDA QUE SE DERIVA — los datos de una coordenada disciplina × zona × objetivo (su «bloque») tal como los necesitan el oráculo, la derivación de un nivel y la generación para los diez niveles. Puro, sin BD.

<sub>69 líneas · 6 exports · llamantes: 9 de app, 7 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PeldanoDeCelda` | interfaz | *sin documentar* | 4 | 1 | 0 |
| `NivelDeCelda` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `CeldaDerivable` | interfaz | *sin documentar* | 9 | 6 | 0 |
| `peldanosDelNivel` | función | Sus peldaños de un nivel, en SU orden. | 3 | 1 | 0 |
| `peldanoEn` | función | El peldaño (nivel, variation_index), si existe. | 2 | 2 | 0 |
| `escalon` | función | EL ESCALÓN entre dos niveles: volumen de zona del destino / el del origen (`zone_volume_*`, propuesta §2.2). Se usa la unidad que tengan LOS DOS niveles (metros si ambos la tienen; si no, segundos). `null` si no hay dato. | 1 | 0 | 0 |

#### `lib/library/derivar/diez-niveles.ts`

EL PLAN DE «GENERAR PARA LOS DIEZ» — puro, sin base.

<sub>326 líneas · 8 exports · llamantes: 6 de app, 4 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AccionDeNivel` | tipo | *sin documentar* | 4 | 0 | 0 |
| `Ocupante` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `NivelPlaneado` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `SemillaDiezNiveles` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `Ocupacion` | tipo | Qué hay en el sitio (nivel, `variation_index` de la semilla). | 2 | 2 | 0 |
| `OpcionesDeCadena` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `pesosDeNivel` | función | LO QUE PESA CADA NIVEL de la celda, en la unidad de la semilla, como un índice relativo (el nivel 10 no tiene por qué valer 1). Paso a paso entre niveles vecinos: la razón de las medianas de SUS peldaños de los dos niveles si ambos tienen;… | 1 | 1 | 1 |
| `planearDiezNiveles` | función | El plan de los diez niveles. `ocupacion` dice qué hay en cada sitio; el contexto trae la celda (sus peldaños, su tabla de salidas, su oráculo). | 3 | 3 | 0 |

#### `lib/library/derivar/maquina.ts`

LOS PELDAÑOS DE MÁQUINA DE UNA CELDA — la marca y qué se puede hacer con cada uno (P7 de `docs/specs/rejilla-derivada/propuesta.md`, §5). Puro, sin BD.

<sub>178 líneas · 7 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CasoDeMaquina` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `EstadoDeMaquina` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `estadoDeMaquina` | función | La marca y el caso de un peldaño de la celda. | 0 | 1 | 0 |
| `EstadoAlRehacer` | tipo | Qué pasa con un peldaño de máquina al rehacer. | 1 | 0 | 0 |
| `PeldanoARehacer` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PlanDeRehacer` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `planearRehacer` | función | *sin documentar* | 1 | 0 | 0 |

#### `lib/library/derivar/oraculo-fixture.ts`

FIXTURE DEL ORÁCULO — sus peldaños de nueve celdas, tal como están en la base.

<sub>842 líneas · 6 exports · llamantes: 1 de app, 18 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PeldanoFijo` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `NivelFijo` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `CeldaFija` | interfaz | *sin documentar* | 1 | 4 | 0 |
| `CELDAS_ORACULO` | const | *sin documentar* | 0 | 12 | 0 |
| `celdaDeFixture` | función | La celda del fixture en la forma que leen el oráculo y la derivación. | 0 | 4 | 0 |
| `celdaFija` | función | Una celda del fixture por su coordenada. | 0 | 7 | 0 |

#### `lib/library/derivar/oraculo.ts`

EL ORÁCULO — qué operador usó él para bajar cada peldaño suyo un nivel.

<sub>288 líneas · 6 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Explicacion` | tipo | *sin documentar* | 1 | 0 | 0 |
| `explicarTransicion` | función | ¿Con qué operador pasa `desde` a `hacia`? Funciona en los dos sentidos: al bajar (N(k+1) → N(k)) sale `bajarDosis`, `quitarRep`…; al subir, su inverso. | 1 | 1 | 0 |
| `TransicionSuya` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `MedidaDeCelda` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `medirCelda` | función | Sus pares N(k+1) → N(k) del mismo `variation_index`, explicados. | 1 | 1 | 0 |
| `frecuenciasDeCelda` | función | Las mecánicas que él usa en esta celda, de la más usada a la menos (criterio (2) de «cuál va en la casilla»). Las que no usa nunca van al final, en el orden de su doctrina: (b) antes que (a) (`escalado-nivel.ts`), y la diagonal, la salida… | 1 | 1 | 0 |

#### `lib/library/derivar/tabla-de-salidas.ts`

SU TABLA DE SALIDAS — la salida que él escribe para cada pieza en cada nivel.

<sub>135 líneas · 4 exports · llamantes: 2 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TablaDeSalidas` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `RITMO_DE_SALIDA` | const | EL RITMO DE UNA SALIDA (s por 100 m) que se cree: ni más rápido que `min` ni más lento que `max`. Es un PARÁMETRO (`OpcionesDeDerivacion.ritmoDeSalida`). | 1 | 0 | 0 |
| `salidaPlausible` | función | ¿Se cree una salida de `salida` s para `distancia` m? | 1 | 0 | 0 |
| `tablaDeSalidas` | función | La tabla de una celda, de SUS peldaños (`esDelEntrenador`). | 2 | 0 | 0 |

#### `lib/library/derivar/variantes.ts`

variantes.ts — LAS CUATRO VARIANTES DE UN PELDAÑO (−vol · −dens · +dens · +vol) con reglas fijas, y el validador que las comprueba. Puro: sin BD ni IA.

<sub>583 líneas · 15 exports · llamantes: 1 de app, 3 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ColumnaDeVariante` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `COLUMNAS_DE_VARIANTE` | const | *sin documentar* | 0 | 1 | 0 |
| `ReglasDeVariantes` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `REGLAS_POR_DEFECTO` | const | *sin documentar* | 1 | 0 | 0 |
| `Variante` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `Resultado` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `Medida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `medir` · | función | *sin documentar* | 0 | 0 | 0 |
| `descansoRedondo` | función | La rejilla de descansos: 5" por debajo del minuto, 15" desde el minuto. | 0 | 1 | 0 |
| `granoDeDistancia` · | función | El grano de una distancia: la piscina en el agua; fuera, 100 m (50 m por debajo de 400 m: `20x250`). | 0 | 0 | 0 |
| `Comprobacion` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `validarVariante` | función | ¿Cumple `texto` las reglas de su columna respecto al original? | 0 | 3 | 0 |
| `alternativasDeDensidad` | función | Las variantes de DENSIDAD que cumplen, en su orden: primero mover los descansos, luego juntar (+dens) o partir (−dens). Las dos se validan; la rejilla enseña la primera y deja la otra como alternativa. | 1 | 1 | 0 |
| `alternativasDeVolumen` | función | Las variantes de VOLUMEN que cumplen, en su orden: primero el reparto en proporción entre todas las piezas y luego la búsqueda de la combinación más cercana al paso (`buscarVolumen`). Todas pasan el validador; la rejilla enseña la primera… | 1 | 1 | 0 |
| `variantesDelPeldano` | función | Las cuatro variantes de un peldaño; una columna que no cumple sale con su porqué. | 0 | 1 | 0 |

#### `lib/library/display-name.ts`

*Sin docblock de cabecera.*

<sub>29 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `extractDisplayName` | función | Extracts a display name for a block. | 1 | 0 | 0 |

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

#### `lib/library/etiquetas-del-peldano.ts`

LAS ETIQUETAS DE UN PELDAÑO — un solo sistema para toda la biblioteca (fase 7, 20-dic): Tuyo · De la máquina · En uso · Bloqueado · Nuevo, y «No cabe» / «Este» para la bajada a otros niveles.

<sub>48 líneas · 4 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EtiquetaDelPeldano` | tipo | *sin documentar* | 1 | 0 | 0 |
| `TEXTO_DE_ETIQUETA` | const | Las palabras, tal como se leen en pantalla. | 1 | 1 | 0 |
| `etiquetasDelPeldano` | función | Las etiquetas de un peldaño guardado, en el orden en que se pintan. | 1 | 1 | 0 |
| `ETIQUETA_DEL_SITIO` | const | La etiqueta de cada sitio al bajar un peldaño a otros niveles. | 1 | 1 | 0 |

#### `lib/library/fetch-empty-blocks.ts`

Fetcher para los bloques canónicos del catálogo cuya `structure` está vacía y por tanto deben pasar por el flujo de regeneración con IA.

<sub>109 líneas · 3 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EmptyBlockRow` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `SupabaseLike` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `fetchEmptyBlocks` | const | *sin documentar* | 1 | 1 | 0 |

#### `lib/library/filtro-del-mapa.ts`

EL FILTRO DEL MAPA DE BLOQUES — por zona, por objetivo y «Tiene algo que revisar» (fase 7, 20-dic).

<sub>66 líneas · 6 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `FiltroDelMapa` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `SIN_FILTRO` | const | *sin documentar* | 1 | 1 | 0 |
| `filtroDelMapa` | función | El filtro de la dirección. Lo que no es una zona u objetivo del scaffold se ignora. | 1 | 1 | 0 |
| `hayFiltro` | función | *sin documentar* | 0 | 1 | 0 |
| `pasaElFiltro` | función | *sin documentar* | 1 | 0 | 0 |
| `hrefDelFiltro` | función | La dirección de la biblioteca con el filtro cambiado; conserva lo demás (`type`, `disc`…). | 1 | 1 | 0 |

#### `lib/library/find-similar-blocks.ts`

RAG retrieval para el AI Progression Proposer.

<sub>356 líneas · 4 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SimilarBlock` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `FindSimilarBlocksInput` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `SupabaseLike` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `findSimilarBlocks` | función | Devuelve hasta `limit` blocks del catálogo con `progression_rules` definidas que más se parezcan al objetivo (misma discipline + same-zone bonus + shared-tag bonus). | 2 | 1 | 0 |

#### `lib/library/firma-exacta.ts`

LA FIRMA EXACTA DE UN ENTRENO — y la ÚNICA comprobación de «ya está en este nivel».

<sub>81 líneas · 3 exports · llamantes: 13 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `firmaExacta` | función | La notación canónica de un texto en esa celda (disciplina y zona). | 6 | 1 | 0 |
| `PeldanoComparable` | interfaz | Un peldaño con el que comparar. | 5 | 0 | 0 |
| `buscarDuplicado` | función | El peldaño de `otros` que es el MISMO entreno que `texto`, sin contar el que está en `indice` (reescribir un peldaño con su propio texto no es duplicarlo). `null` si no hay ninguno. | 5 | 1 | 0 |

#### `lib/library/generar-diez-niveles.ts`

«GENERAR PARA LOS DIEZ» — un peldaño suyo, llevado a los diez niveles con su notación (P8 de `docs/specs/rejilla-derivada/propuesta.md`, §6).

<sub>656 líneas · 21 exports · llamantes: 8 de app, 3 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ORIGEN_DE_LAS_DERIVADAS` | const | El origen de lo que escribe la cadena: máquina (ver la cabecera). | 1 | 1 | 0 |
| `OpcionesDiezNiveles` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `NivelGenerado` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `DeshacerDiezNiveles` | interfaz | Lo que viaja al cliente para «Deshacer» (y se valida al volver: `deshacerDiezNivelesSchema`). | 1 | 0 | 0 |
| `DiezNiveles` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `ResultadoDiezNiveles` | tipo | *sin documentar* | 1 | 0 | 0 |
| `SemillaEnSuBloque` · | interfaz | La semilla de la cadena: su nivel, su bloque y su `variation_index` DENTRO de ese bloque. | 0 | 0 | 0 |
| `planearEnSuBloque` | función | LA CADENA de una semilla. UNA función para escribir (`generarParaDiezNiveles`) y para toda vista previa (la de un nivel entero y la de una propuesta, `nivelesDeLaPropuesta` en `pedido/guardar.ts`): lo que él ve es lo que se guarda. · El CO… | 1 | 0 | 0 |
| `generarParaDiezNiveles` | función | Lleva el peldaño `workoutId` a los diez niveles. En `vista_previa` solo planea; en `escribir` guarda y devuelve lo necesario para deshacer (`deshacerDiezNiveles`). Un fallo a medias deshace lo ya escrito. | 3 | 2 | 0 |
| `deshacerDiezNiveles` | función | Deshace lo que escribió `generarParaDiezNiveles`: desliga la familia y devuelve cada peldaño, en orden inverso. | 2 | 1 | 0 |
| `deshacerDiezNivelesSchema` | const | El «Deshacer» de los diez niveles tal como vuelve del cliente: se valida antes de tocar nada. | 2 | 1 | 0 |
| `PeldanoEnDiez` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `NivelEnDiez` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `DeshacerNivelEnDiez` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ResultadoNivelEnDiez` | tipo | *sin documentar* | 1 | 0 | 0 |
| `generarNivelParaDiezNiveles` | función | «Bajar N… a todos los niveles»: cada peldaño con notación del nivel, llevado a los diez con la cadena de la rejilla derivada. La vista previa planea todos con UNA lectura de la celda; escribir los hace de uno en uno con `generarParaDiezNiv… | 1 | 1 | 0 |
| `deshacerNivelEnDiez` | función | Deshace `generarNivelParaDiezNiveles`: cada peldaño, en orden inverso. | 1 | 1 | 0 |
| `deshacerNivelEnDiezSchema` | const | *sin documentar* | 1 | 1 | 0 |
| `NivelLleno` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `ResultadoSemilla` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `escribirSemillaDelPlan` | función | (1)-(2) del §6: el peldaño que él escribe en el plan se lee con `leerEntreno` y se guarda en su nivel por la única puerta (`destino: "nuevo"`). Con el nivel LLENO (su regla del 15-oct: «creados por el entrenador solo hay 10, el resto son v… | 2 | 3 | 0 |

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

<sub>180 líneas · 5 exports · llamantes: 8 de app, 4 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CLAVE_PEGADO_PARA_IMPORTAR` | const | Clave de `sessionStorage` con la que la ventana le pasa al importador por lotes (`components/library/import-tp-grid.tsx`) un pegado con VARIOS entrenos. | 2 | 0 | 0 |
| `Entendida` | tipo | Qué tal se ha entendido una parte. Tres estados, los mismos del lector. | 1 | 0 | 0 |
| `ParteLeida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `LecturaDeEntreno` | tipo | *sin documentar* | 2 | 0 | 0 |
| `leerEntreno` | función | Lee lo que hay en la caja. `disciplina` es la de la celda cuando se sabe: decide si un `200` desnudo son metros o segundos. | 6 | 4 | 0 |

#### `lib/library/nado-z6-ladder-law.ts`

Sin consumidor en producción a 2026-10-11: se conserva porque es doctrina medida (doctrina-escalera.md §2.1-§2.2 y la firma del molde N8–N10) que hoy solo aplica el test de `columna-nado-z6-mantenimiento.ts`; espera enchufe en quien genere o valide escaleras de nado Z6.

<sub>176 líneas · 6 exports · llamantes: 0 de app, 1 de test, 0 de script · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `NADO_Z6_MAX_BOUT_M` · | const | Tope de tramo continuo en nado Z6 (doctrina §2.1): el de la ley dura, leído de `continuousCapFor`. | 0 | 0 | 0 |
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

#### `lib/library/pedido/bloque-del-hueco-queries.ts`

bloque-del-hueco-queries.ts — LEER el bloque del plan en el que cae el hueco del que se pide un entreno de natación con técnica: la FASE del mesociclo (la banda de metros de la técnica del calentamiento), el mesociclo y la semana del bloque (la ventana en la que se mantiene el foco). Decisión del entrenador del 19-oct-2026: «el volumen de técnica, según fase». Lo puro —qué banda y qué foco salen…

<sub>76 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `leerBloqueDelHueco` | función | *sin documentar* | 1 | 1 | 0 |

#### `lib/library/pedido/buscar-queries.ts`

buscar-queries.ts — LEER LOS CANDIDATOS de un pedido: sus peldaños de la disciplina y zona pedidas (todas las celdas, todos los bloques) en el nivel del atleta y en N10, y, si en su nivel no hay nada de una celda, la BAJADA a su nivel de los de N10 que encajan (`generarParaDiezNiveles` en vista previa: no escribe). Lo ordena `buscar.ts`.

<sub>247 líneas · 9 exports · llamantes: 2 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BAJADAS_MAXIMAS` · | const | Cuántas bajadas de N10 se calculan como mucho (cada una lee la celda). | 0 | 0 | 0 |
| `NIVEL_DE_REFERENCIA` | reexport de @/lib/library/catalog-scaffold | El nivel de referencia: donde él escribe y desde donde se baja. | 1 | 0 | 0 |
| `PeldanoDeLaCelda` · | interfaz | Un peldaño de N10 de una celda, con si es SUYO (`esDelEntrenador`): de lo suyo sale su terreno. | 0 | 0 | 0 |
| `CandidatosDelPedido` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ritmoDeLaZonaN10` | función | El ritmo de la zona en N10 (s/100 m) en el agua, con `zonePaceSecondsPer100` (el mismo cálculo que el guardarraíl de la salida). Lo usa la verificación de las salidas (`violacionesDeLasSalidas`, `verificar.ts`). Una lectura que falla da `n… | 0 | 1 | 0 |
| `Lectura` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `leerCandidatos` | función | *sin documentar* | 1 | 0 | 0 |
| `buscarPedido` | función | Buscar = leer los candidatos y ordenarlos. | 1 | 0 | 0 |
| `objetivoDelPedido` | función | La celda donde se guarda lo que proponga la IA: el objetivo que nombró, el que trae quien lo monta, o la celda de SU terreno (`celdaDelTerreno`: sin «puerto / subida / subiendo / cuesta», su celda de llano — 16-oct: «bici Z4» caía en su ce… | 2 | 1 | 0 |

#### `lib/library/pedido/buscar.ts`

buscar.ts — QUÉ ES «LO ENCONTRÓ»: de los peldaños de su biblioteca con la disciplina y la zona pedidas, los que encajan, en su orden. Puro. Propuesta §3.

<sub>291 líneas · 12 exports · llamantes: 5 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BandaDeDosis` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `BANDAS_DE_DOSIS` · | const | ⚠️ PARÁMETRO DE DOCTRINA — cuánto volumen en zona escribe él en una sesión de esa duración. Medido: sus 19 bicis de ~2 h con Z4 llevan de 8' a 33' de Z4 (corpus, propuesta §1.1). Donde no hay medida, no hay banda (no se inventa). | 0 | 0 | 0 |
| `bandaDeDosis` | función | *sin documentar* | 1 | 0 | 0 |
| `Candidato` | interfaz | Un peldaño de la base (o una bajada de uno de N10 a su nivel). | 1 | 1 | 0 |
| `OrigenDelEncontrado` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `Encontrado` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `Terreno` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `terrenoDelPedido` | función | El terreno del pedido: subida solo si lo dice («puerto», «subida», «subiendo», «cuesta»); todo lo demás —«en llano», «llano», «rodillo» o nada— es LLANO. 16-oct: «bici Z4» iba a su celda de puerto. | 1 | 1 | 0 |
| `celdaDelTerreno` | función | LA CELDA DE SU TERRENO, derivada de SU notación y no de una tabla: de sus peldaños de N10 de esa disciplina·zona (`esDelEntrenador`), por objetivo, qué parte escribe «en llano» y qué parte «subiendo puerto» / «cuesta». Llano → la que menos… | 1 | 1 | 0 |
| `buscarEnLaBiblioteca` | función | Los candidatos que encajan con el pedido, ordenados. `nivel` es el del atleta (o 10 para él). Necesita disciplina y zona en el pedido. | 1 | 1 | 0 |
| `FilaDelPedido` | interfaz | Una fila de la lista de «Pide un entreno», sin la estructura (lo justo para pintar). | 2 | 1 | 0 |
| `filaDelEncontrado` | función | *sin documentar* | 1 | 0 | 0 |

#### `lib/library/pedido/descansos.ts`

descansos.ts — LOS DESCANSOS DE LA PRINCIPAL PROPUESTA, puestos con SU doctrina y no con la de la IA. Puro. Su petición del 16-oct: las sesiones de la IA salían «durísimas, mal enfocadas» porque nadie aplicaba su doctrina del descanso (medida el 29-ago sobre 1.730 peldaños suyos).

<sub>212 líneas · 3 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `unirDescansosSeguidos` | función | Une en UNO los dos descansos seguidos del primer nivel (`descansosSeguidosArriba`): la `R=` colgando detrás de la serie se quita; dos sueltos pegados pasan a uno con la suma. Si el lector no lee lo reescrito como se espera, no se toca. | 0 | 1 | 0 |
| `PrincipalCorregida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `corregirLaPrincipal` | función | *sin documentar* | 1 | 1 | 0 |

#### `lib/library/pedido/dosis.ts`

dosis.ts — LAS DOSIS DE LA PRINCIPAL PROPUESTA, escritas con SUS números y no con los de la IA. Puro.

<sub>149 líneas · 2 exports · llamantes: 1 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DosisCorregidas` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `corregirLasDosis` | función | Lleva cada pieza de trabajo de la principal a SUS números (ver cabecera). `suyos`: sus peldaños de esa disciplina·zona (texto), si los hay; su vocabulario se suma al de la disciplina·zona. | 1 | 2 | 0 |

#### `lib/library/pedido/dureza.ts`

dureza.ts — CONTRA LO SUYO: la comprobación de cordura de una principal propuesta frente a SUS peldaños de esa disciplina·zona·objetivo en N10. Pura. Su queja del 16-oct: lo de la IA salía «durísimo» (la validación lo midió: «2 h bici series Z4» daba 8x10' = 80' de Z4).

<sub>132 líneas · 4 exports · llamantes: 1 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MARGEN_DE_DUREZA` · | const | ⚠️ PARÁMETRO — cuánto puede pasar la dureza (0-1) de su peldaño más duro. | 0 | 0 | 0 |
| `MARGEN_DE_VOLUMEN` · | const | ⚠️ PARÁMETRO — cuánto puede pasar el trabajo en zona de su peldaño más grande (0 = nada). | 0 | 0 | 0 |
| `ZONA_MINIMA` · | const | ⚠️ PARÁMETRO — desde qué zona se compara (Z3). | 0 | 0 | 0 |
| `contraLoSuyo` | función | Lo que la deja fuera de lo suyo, literal; `[]` si cabe (o si no hay con qué comparar). `suyos` = sus peldaños de esa disciplina·zona(·objetivo) en N10. | 1 | 2 | 0 |

#### `lib/library/pedido/editar-propuesta.ts`

editar-propuesta.ts — LO QUE ÉL CORRIGE de una propuesta de la IA antes de guardarla: la principal y cada paso de la escalera, en su notación. Puro: la pantalla lo llama en cada tecla (16-oct: «que se pueda editar, no solo ver»).

<sub>251 líneas · 12 exports · llamantes: 6 de app, 4 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ORIGEN_DE_LO_APROBADO` | const | Lo que propuso la IA y él guarda sin tocar: lo aprobó (suyo). | 1 | 1 | 0 |
| `ORIGEN_DE_LO_EDITADO` | const | Lo que él corrigió antes de guardar: lo escribió él. | 0 | 1 | 0 |
| `PapelDelPaso` | tipo | *sin documentar* | 1 | 1 | 0 |
| `pasoEditado` | función | ¿Lo ha cambiado? (espacios y comillas aparte). | 2 | 1 | 0 |
| `origenDelPaso` | función | El origen con el que se guarda un paso: suyo escrito si lo corrigió, suyo aprobado si no. | 1 | 3 | 0 |
| `LecturaDelPaso` | interfaz | Lo que el lector de la biblioteca (`leerEntreno`) entiende de un texto. | 1 | 0 | 0 |
| `leerPaso` | función | Lee un paso con el lector de la biblioteca, el mismo con el que se guarda. | 1 | 0 | 0 |
| `PasoRemedido` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PropuestaRemedida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `remedirPropuesta` | función | Vuelve a medir y verificar la propuesta con los `textos` de la pantalla (uno por paso, en el orden de `originales`: descarga, base, +1…). | 2 | 2 | 0 |
| `nivelesSinDerivar` | función | Los niveles en los que la cadena de los diez niveles (`nivelesDeLaPropuesta`, `planearDiezNiveles`) no encuentra un paso: vienen SIN texto. Pasa, por ejemplo, con una principal más grande que lo más grande que él tiene en su nivel: la cade… | 2 | 1 | 0 |
| `violacionSinDerivar` | función | Lo que falla si hay niveles sin derivar (en sus palabras), o `null`. | 2 | 1 | 0 |

#### `lib/library/pedido/escalera-del-bloque.ts`

escalera-del-bloque.ts — LA ESCALERA de un bloque desde la principal de su semana 1: cuántos peldaños hacen falta, en qué orden se guardan, CÓMO SE CALCULAN (su regla del 16-oct) y si una escalera dada la cumple. Puro. Propuesta §4.3 y «Decisión 16-oct: progresión de la escalera».

<sub>653 líneas · 26 exports · llamantes: 5 de app, 3 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `REP_LARGA_S` · | const | ⚠️ PARÁMETRO — repetición «larga», desde la que +2’ por repetición es palanca (8’). | 0 | 0 | 0 |
| `TECHO_Z4_S` | const | ⚠️ PARÁMETRO — techo de trabajo en Z4 por sesión (60’, él 16-oct). | 0 | 1 | 0 |
| `TECHO_Z5_S` | const | ⚠️ PARÁMETRO — techo de trabajo en Z5 por sesión (24’, él 16-oct). | 0 | 1 | 0 |
| `TECHO_Z3_S` · | const | ⚠️ PARÁMETRO — techo de trabajo en Z3: configurable, SIN número por defecto (`null` = sin techo). | 0 | 0 | 0 |
| `TECHO_DE_TRABAJO_S` | const | Los techos por zona en segundos (bici y carrera). Zona que no está = sin techo. | 2 | 0 | 0 |
| `TECHO_NADO_M` · | const | ⚠️ PARÁMETRO — techos de nado por zona en metros: sin número (no lo ha dado). | 0 | 0 | 0 |
| `RITMO_DEL_TECHO_DE_CARRERA_S_POR_KM` · | const | ⚠️ PARÁMETRO — el ritmo con que su techo en TIEMPO pasa a metros en carrera (s/km): 165, el ritmo de Z6 de su N10 en `level_thresholds` (lo leído el 16-oct; N1 = 300 … N10 = 165). Es el MÁS RÁPIDO de sus diez niveles, así que el techo en m… | 0 | 0 | 0 |
| `TECHO_CARRERA_M` | const | ⚠️ PARÁMETRO — los techos de CARRERA en metros (`10x400 Z5`): los de `TECHO_DE_TRABAJO_S` pasados a metros (Z4 60’ → 21.800 m, Z5 24’ → 8.700 m; Z3 sin techo, como en segundos). Antes, una carrera en metros usaba la tabla de NADO (vacía) y… | 0 | 1 | 0 |
| `BANDA_DE_DESCARGA` · | const | ⚠️ PARÁMETRO — la descarga: tiempo en zona entre el 40 y el 60 % de la semana de carga más alta. | 0 | 0 | 0 |
| `ParametrosDeEscalera` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PARAMETROS_DE_ESCALERA` · | const | *sin documentar* | 0 | 0 | 0 |
| `SemanaDelBloque` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `semanasDelBloque` | función | Las semanas de un bloque con su patrón. Sin patrón (o «sin»), todas de carga. `cicloDelPatron` dice cuántas de carga van antes de cada descarga. | 1 | 3 | 0 |
| `PeldanosDelBloque` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `peldanosDelBloque` | función | *sin documentar* | 1 | 3 | 0 |
| `Palanca` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `PasoDeEscalera` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `EscaleraPropuesta` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `EscaleraVerificada` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `MotivoDeMeseta` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `EscaleraCalculada` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `SiguientePaso` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `siguientePaso` | función | El paso de carga que sigue a `actual` con su regla (cabecera, 1-3). Sin palanca que valga, la meseta (`palanca: null`, el mismo texto). | 1 | 1 | 0 |
| `descargaDesde` | función | La descarga desde la semana de carga más alta (regla 4). `null` si ninguna versión de la misma sesión cae en la banda por debajo de la base. | 0 | 1 | 0 |
| `escaleraDesdeLaSemana1` | función | LA ESCALERA desde la principal de la semana 1, con su regla (cabecera). El `nivel` no cambia la regla (el nivel lo fija la base que llega); va en la firma para quien llama. `cabe` dice si un paso cabe en lo pedido. | 1 | 1 | 0 |
| `verificarEscalera` | función | Verifica una escalera con su regla (cabecera; cada principal la verifica `verificarPrincipal` aparte) y la pone en su orden de guardado. AVISA, no bloquea. `pide` es lo que necesita el bloque (`peldanosDelBloque`). | 1 | 2 | 0 |

#### `lib/library/pedido/fuerza-del-hueco-queries.ts`

fuerza-del-hueco-queries.ts — LEER el bloque de fuerza en el que cae el hueco del que se pide («Pide un entreno», fuerza): la FASE de fuerza del mesociclo, la posición de la semana en él y si es de descarga. Lo puro, qué sesión sale de ahí, está en `fuerza.ts`.

<sub>68 líneas · 2 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `semanaQueContiene` | función | La última semana del plan que empieza en `fecha` o antes, si `fecha` cae en sus siete días. | 1 | 1 | 0 |
| `leerBloqueDeFuerza` | función | *sin documentar* | 1 | 0 | 0 |

#### `lib/library/pedido/fuerza.ts`

fuerza.ts — la SESIÓN DE FUERZA de «Pide un entreno», que sale del CÓDIGO y no de la IA. PURA y apta para el navegador. Un concepto, un sitio: aquí no se escribe ninguna dosis; se llama a lo que ya decide la sesión de gimnasio del plan.

<sub>95 líneas · 4 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BloqueDeFuerza` | interfaz | El bloque en el que cae la sesión, en lo que la fuerza necesita. | 2 | 0 | 0 |
| `BLOQUE_DE_FUERZA_POR_DEFECTO` | const | Sin bloque: lo más conservador del motor (adaptación anatómica, primer peldaño). | 0 | 1 | 0 |
| `PropuestaDeFuerza` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `propuestaDeFuerza` | función | La sesión de fuerza que pide el pedido, calculada con el motor del plan. | 1 | 1 | 0 |

#### `lib/library/pedido/guardar.ts`

guardar.ts — GUARDAR EN SU BIBLIOTECA lo que propuso la IA (o la bajada de uno suyo de N10), con «Deshacer» exacto. Propuesta §5-§6; sus decisiones del 16-oct.

<sub>531 líneas · 14 exports · llamantes: 3 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ORIGEN_DE_LO_GUARDADO` · | const | Lo que la IA propone y él guarda sin tocar: suyo (su decisión del 16-oct). Lo corregido, `ORIGEN_DE_LO_EDITADO`. | 0 | 0 | 0 |
| `DeshacerPropuesta` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `deshacerPropuestaSchema` | const | *sin documentar* | 1 | 0 | 0 |
| `PropuestaGuardada` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `NivelSinEscribir` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `nivelesSinEscribir` · | función | Los niveles de una cadena escrita que se quedaron sin su derivada. | 0 | 0 | 0 |
| `ResultadoGuardar` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SitioDeLaPropuesta` · | interfaz | DÓNDE ENTRA una propuesta de `cuantos` pasos en N`nivel`: en qué bloque, en qué `variation_index` de ese bloque cada paso y, si es un paso suelto en un nivel lleno, a qué peldaño de máquina sustituye. UNA función para guardar y para la vis… | 0 | 0 | 0 |
| `sitioDeLaPropuesta` · | función | *sin documentar* | 0 | 0 | 0 |
| `guardarPropuesta` | función | Guarda los `pasos` (en su orden) en el nivel `nivel` de la celda y, si `bajar`, los lleva a los otros nueve. Todo o nada: un fallo a medias deshace lo escrito. | 1 | 2 | 0 |
| `deshacerPropuesta` | función | Deshace `guardarPropuesta`: los otros niveles y después lo suyo, en orden inverso. | 1 | 1 | 0 |
| `NivelDeLaPropuesta` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `nivelesDeLaPropuesta` | función | Lo que la cadena de los diez niveles escribiría para `texto` en N`nivel`, sin escribir nada: la tabla «cómo le queda a cada nivel» de una propuesta. Si `texto` es un paso de una escalera, `escalera` son todos sus pasos en su orden de guard… | 3 | 1 | 0 |
| `nivelesDeLaEscalera` | función | La tabla de cada paso de una propuesta (en su orden de guardado), planeada como se GUARDA: en el sitio que decide `sitioDeLaPropuesta`, con lo que hay en ese sitio en cada nivel, sobre la celda como queda tras escribir los pasos y, de paso… | 1 | 1 | 0 |

#### `lib/library/pedido/leer-pedido.ts`

leer-pedido.ts — ENTENDER UN PEDIDO («2 h bici series Z4») con reglas, sin IA. Puro y apto para el navegador.

<sub>532 líneas · 9 exports · llamantes: 12 de app, 15 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PALABRAS_DE_ZONA` · | const | ⚠️ PARÁMETRO DE DOCTRINA — palabra → zona. La propuesta (§2) midió que sin esta tabla fallan «umbral» y «aeróbico». La edita él. | 0 | 0 | 0 |
| `PedidoDeFuerza` | interfaz | Lo que el lector entiende de un pedido de fuerza. | 1 | 0 | 0 |
| `CampoDelPedido` | tipo | *sin documentar* | 1 | 0 | 0 |
| `Pedido` | interfaz | *sin documentar* | 8 | 2 | 0 |
| `METROS_PARA_PREGUNTAR` | const | ⚠️ PARÁMETRO — los metros que se ofrecen con botones cuando un pedido de natación no los dice («natación 1h Z2»): en el agua se pide en metros. | 1 | 1 | 0 |
| `textoDeMetros` | función | «2.000 m» (el `toLocaleString` de es-ES no agrupa los de cuatro cifras). | 2 | 0 | 0 |
| `PREGUNTA_DE_LOS_METROS` | const | La pregunta cuando en el agua faltan los metros (no se convierte el tiempo). | 1 | 1 | 0 |
| `textoDeLoQueFalta` | función | Lo que se le dice cuando no se puede buscar ni proponer: SOLO lo que falta de lo imprescindible (deporte y zona), nunca lo que ya dijo. «carrera 10x400» → «Di la zona.» (16-oct: salía «Di el deporte y la zona.» con el deporte leído). `null… | 2 | 1 | 0 |
| `leerPedido` | función | Lee el pedido. `disciplina` y `zona` son las que ya trae quien lo monta (el pop-up con «Bici · Z4» elegidos): mandan si el texto no nombra otras. | 5 | 15 | 0 |

#### `lib/library/pedido/marco.ts`

marco.ts — EL MARCO de una sesión pedida: calentamiento de su doctrina + principal + vuelta a la calma, y el RESTO hasta la duración que pidió. Puro.

<sub>267 líneas · 16 exports · llamantes: 9 de app, 8 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TOLERANCIA_DE_DURACION` · | const | ⚠️ PARÁMETRO — sus «2 h» van de 1h48 a 2h12 (corpus, 19/19). | 0 | 0 | 0 |
| `VUELTA_A_LA_CALMA_S` | const | ⚠️ PARÁMETRO — la vuelta a la calma de bici y carrera: 10' Z1 (pieza del catálogo, 310 niveles). | 2 | 2 | 0 |
| `PARTE_DEL_RESTO_ANTES` | const | ⚠️ PARÁMETRO — qué parte del resto va ANTES de la principal (el resto, después). | 2 | 0 | 0 |
| `GRANO_DEL_MARCO_S` | const | ⚠️ PARÁMETRO — el grano de las piezas del marco en bici y carrera: 5’ (él, 16-oct: «números redondos, múltiplos de 5»). Calentamiento, resto y vuelta salen múltiplos de este grano. | 1 | 1 | 0 |
| `GRANO_DEL_MARCO_M` | const | ⚠️ PARÁMETRO — el grano en el agua: 100 m. | 2 | 0 | 0 |
| `TOLERANCIA_DEL_TOTAL_EN_EL_AGUA_EN_LARGOS` | const | ⚠️ PARÁMETRO — A CALIBRAR POR EL ENTRENADOR. En el agua el total se mide en metros: no pasa de lo pedido más que este número de largos de SU piscina (1 largo: 25 m en piscina de 25, 50 m en la de 50). Sustituye al 10 % de bici y carrera (`… | 0 | 1 | 0 |
| `topeDelTotal` | función | Lo más que puede sumar la sesión para lo pedido: en bici y carrera, pedido × (1 + `TOLERANCIA_DE_DURACION`); en el agua, pedido + un grano de piscina (`TOLERANCIA_DEL_TOTAL_EN_EL_AGUA_EN_LARGOS`). Una cuenta para el marco, «no cabe» y el p… | 1 | 1 | 0 |
| `ZONA_DEL_RESTO_POR_DEFECTO` | const | La zona del resto si él no dice otra. | 1 | 0 | 0 |
| `Marco` | interfaz | *sin documentar* | 5 | 0 | 0 |
| `calentamientoDeDoctrina` | función | Calentamiento de su doctrina, en segundos (bici, carrera) o metros (nado). | 3 | 4 | 0 |
| `marcoDeLaSesion` | función | El marco de una principal de `principal` (segundos, o metros en el agua) para un pedido de `pedido` en la misma unidad. | 4 | 7 | 0 |
| `textoDelResto` | función | El RESTO en su notación: lo que va antes del calentamiento y lo que va antes de la vuelta («28’ Z1-Z2»); `null` donde no hay. La misma línea en la pantalla (`lineasDeLaSesion`) y en lo que se copia (`relleno.ts`). | 1 | 0 | 0 |
| `lineaDelCalentamiento` | función | La línea del calentamiento del marco («15’ progresivo»; en el agua con técnica, la suya). La misma en la pantalla de «Pide un entreno» y en lo que se copia de una sesión sin pieza de calentamiento (`componerElMarco`). | 1 | 0 | 0 |
| `lineaDeLaVuelta` | función | La línea de la vuelta a la calma del marco («10’ Z1»), o `null` si no lleva. | 1 | 0 | 0 |
| `partesDeLaSesion` | función | La sesión entera en TRES trozos: lo de antes de la principal (resto y calentamiento), la línea de la principal (con el contexto) y lo de después (resto y vuelta). Es lo que el cuadro editable parte y compara (`sesion-editable.ts`): el marc… | 1 | 1 | 0 |
| `lineasDeLaSesion` | función | La sesión entera en su notación, una parte por línea: lo que se enseña al desplegar una propuesta y lo que se copia. La principal va tal cual; el contexto, aparte. | 3 | 4 | 0 |

#### `lib/library/pedido/natacion.ts`

natacion.ts — LO DEL AGUA EN «PIDE UN ENTRENO»: su vocabulario para el prompt, la PALANCA de cada «Proponer uno nuevo» y «la misma forma con otros números». Puro. Encargo del 17-oct: «que "Pide un entreno" en natación use Swim Pro y lo que ya existe, que salga variado» (`docs/specs/autoria-directa-entrenador/swim-pro-revision-2026-10-17.md`, §2 y §5.4-5.5).

<sub>213 líneas · 10 exports · llamantes: 5 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GrupoDeVocabulario` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `VocabularioDeNatacion` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `vocabularioDeNatacion` | función | Su vocabulario de natación que el lector lee, agrupado (memoizado: el glosario es constante). | 2 | 1 | 0 |
| `reglasDeVocabularioDeNatacion` | función | Las líneas de vocabulario para las reglas del prompt de natación. Todo derivado del glosario; solo lo que el lector lee. | 1 | 1 | 0 |
| `PALANCAS` | const | *sin documentar* | 0 | 1 | 0 |
| `Palanca` | tipo | *sin documentar* | 1 | 0 | 0 |
| `palancasDe` | función | Las palancas que ya usa un texto suyo (o propuesto) de natación. | 2 | 1 | 0 |
| `palancaParaElPedido` | función | La palanca de esta pulsación, DETERMINISTA: entre las que no usa nada de lo excluido (si todas están usadas, entre todas), la que toca por el número de excluidos. Sin nada excluido, la primera (material). | 1 | 1 | 0 |
| `instruccionDePalanca` | función | La instrucción de la palanca para el prompt, con su vocabulario (derivado). | 1 | 1 | 0 |
| `mismaFormaQue` | función | El texto excluido que tiene la MISMA FORMA que la principal (mismo árbol: mismo nº de partes y misma estructura de repeticiones; solo cambian números), o `null`. Reutiliza `diferencias` (`sesion-leida.ts`): un array (vacío o no) es «solo c… | 1 | 1 | 0 |

#### `lib/library/pedido/pedido-del-dia.ts`

pedido-del-dia.ts — la sesión tipo de la MINI SEMANA de un día, dicha como la lee «Pide un entreno» (`leerPedido`): es lo que arranca escrito en su campo cuando se abre desde un hueco (H16, docs/specs/mini-semana-mesociclo/ propuesta.md §5.5). PURA. Lo llama `pedidosDeLaMiniSemanaDelDia` (lib/periodization/sugeridor-de-huecos-datos.ts).

<sub>32 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `pedidoDeLaSesionTipo` | función | «bici series Z4 1h», «natación continuo Z2 1h30»; «gimnasio» en la sesión de gym (el lector lo reconoce como fuerza). | 1 | 1 | 0 |

#### `lib/library/pedido/pedir.ts`

pedir.ts — EL FLUJO de «Pide un entreno» en el servidor, de punta a punta: leer el pedido (reglas) → buscar en su biblioteca → y, cuando él lo pulsa («Proponer uno nuevo», haya resultados o no), UNA propuesta de la IA (con su reintento, `lib/ai/pedido-de-entreno.ts`) y la tabla de cómo le queda a cada nivel. Propuesta §1-§6.

<sub>309 líneas · 14 exports · llamantes: 2 de app, 4 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BloqueDelPedido` · | interfaz | El bloque en el que cae la sesión (lo trae quien lo monta). | 0 | 0 | 0 |
| `EntradaDePedir` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `leerElPedido` · | función | El pedido leído con la piscina que manda (la dicha, o la guardada) y, en el agua, la técnica que rige para su calentamiento (semilla: el día del hueco; sin él, el texto del pedido; la fase y el foco, del bloque del hueco). | 0 | 0 | 0 |
| `EXCLUSIONES_MAXIMAS` | const | Tope de textos en la lista de lo que no se repite (tokens del prompt). | 0 | 1 | 0 |
| `suyosDeLaCelda` · | función | El listón de «contra lo suyo» (`dureza.ts`): SUS peldaños de N10 de la celda donde se guarda (disciplina·zona·objetivo); si en esa celda no escribe ninguno, los suyos de esa disciplina·zona en cualquier objetivo. | 0 | 0 | 0 |
| `exclusionesDelPedido` | función | Lo que la IA no puede devolver: lo ya propuesto en la pantalla (primero: lo último que vio él) y lo encontrado en su biblioteca, sin repetidos y con tope. | 0 | 1 | 0 |
| `ResultadoDeBuscar` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `Resultado` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `buscar` | función | Leer y buscar. Sin IA. | 1 | 1 | 0 |
| `PropuestaParaEnsenar` | interfaz | *sin documentar* | 2 | 1 | 0 |
| `ResultadoDeProponer` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `DependenciasDePedir` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `proponer` | función | Proponer con la IA: UNA propuesta por llamada (con su reintento si no pasa la verificación). Vuelve a buscar para saber qué no repetir y dónde guardar. | 1 | 3 | 0 |
| `proponerFuerza` | función | La sesión de FUERZA que pide el texto (`pedido.fuerza`), del código: sin biblioteca ni IA. `e.fuerza` es el bloque del hueco (lo lee la acción); sin él, la fase más conservadora y el primer peldaño (`sinBloque`). | 1 | 1 | 0 |

#### `lib/library/pedido/relleno.ts`

relleno.ts — EL RESTO de una sesión PUESTA con la duración que él pidió («2 h bici series Z4» → `planned_duration_s` = 7200), para lo que se COPIA a TrainingPeaks. Puro. Propuesta §6 y P8.

<sub>91 líneas · 4 exports · llamantes: 2 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `RellenoDeLaSesion` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `EntradaDelPedido` | interfaz | *sin documentar* | 0 | 2 | 0 |
| `marcoDelPedido` | función | El MARCO de una sesión puesta con su duración (calentamiento + principal + vuelta + resto), o `null` si no hay marco que poner (los casos de la cabecera, menos «ya llena lo pedido»: entonces hay marco con resto 0). | 1 | 2 | 0 |
| `rellenoDelMarco` | función | El resto de un marco, o `null` si no falta nada. | 1 | 2 | 0 |

#### `lib/library/pedido/serie.ts`

serie.ts — LA SERIE QUE ÉL DICE en el pedido («tres series de 5 minutos con dos de descanso», `3x5' r=2'`) y la que tiene una principal escrita: cuántas repeticiones de la zona, de cuánto cada una y cuánto descanso REAL hay entre un esfuerzo y el siguiente. Puro y apto para el navegador.

<sub>168 líneas · 8 exports · llamantes: 6 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SerieDelPedido` | interfaz | Lo que él dijo de la serie; cada campo, `null` si no lo dijo. | 1 | 0 | 0 |
| `SerieLeida` · | interfaz | La serie de una principal escrita, desplegada. | 0 | 0 | 0 |
| `serieDeLaEstructura` | función | La serie de una estructura en la zona de trabajo; `null` si no tiene ningún esfuerzo de la zona. | 5 | 0 | 0 |
| `descansoDeLaSerie` | función | El descanso que más se repite entre esfuerzos (a igualdad, el más corto); `null` si no hay. | 1 | 0 | 0 |
| `toleranciaDelDescanso` · | función | La tolerancia de un descanso: la rejilla de su recuperación. | 0 | 0 | 0 |
| `frasesDeLaSerie` | función | La serie del pedido en una frase («3 repeticiones de 5’ con 2’ de descanso»), para el prompt. | 1 | 0 | 0 |
| `violacionesDeLaSerie` | función | Lo que la serie leída no cumple de lo pedido, literal (va al reintento de la IA). `[]` = lo cumple. | 1 | 0 | 0 |
| `encajaLaSerie` | función | ¿Encaja una serie leída con lo pedido? (la búsqueda en su biblioteca). | 1 | 0 | 0 |

#### `lib/library/pedido/sesion-editable.ts`

sesion-editable.ts — «LO QUE SE COPIA» EDITABLE: el cuadro con la sesión entera, una parte por línea (17-oct: «poder editar TODO en ese mismo cuadro»), partido en tres trozos: lo de ANTES de la principal, la línea de la PRINCIPAL y lo de DESPUÉS. Puro: la pantalla lo llama en cada tecla.

<sub>176 líneas · 10 exports · llamantes: 1 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SesionPartida` | interfaz | La sesión en tres trozos, con las líneas tal cual las tiene escritas (vacías incluidas). | 1 | 2 | 0 |
| `textoDeLaSesion` | función | El texto del cuadro. | 1 | 2 | 0 |
| `partirPorLaPrincipal` | función | Parte una sesión por la línea que dice la `principal` (la primera); sin ella, todo es «antes» y no hay principal. | 1 | 1 | 0 |
| `partirLaEdicion` | función | La edición: el texto `nuevo` partido según la partida `previa` (la que tenía el cuadro antes de la tecla). `vigente` es la línea de la principal que manda ahora (para recuperar una principal borrada). | 0 | 1 | 0 |
| `EdicionDeLaSesion` | interfaz | Lo que él lleva tocado del cuadro: lo último que escribió y qué trozos del marco ha cambiado. Lo que no ha tocado sigue al marco calculado (si cambia la principal, cambia el resto); lo tocado se queda como él lo dejó. | 1 | 0 | 0 |
| `sesionEnPantalla` | función | Lo que enseña el cuadro: lo calculado con lo que él lleva tocado encima. `principalAlDia = false` cuando la principal se cambió por otro sitio (la escalera): manda la calculada. | 1 | 2 | 0 |
| `editarLaSesion` | función | Una tecla en el cuadro: la edición nueva. | 1 | 2 | 0 |
| `sinElContexto` | función | La principal sin el contexto que la pantalla le añade al final («… (subiendo puerto)»). | 1 | 1 | 0 |
| `LecturaDeLaSesion` · | interfaz | Lo que dice el cuadro, para la pantalla y para «Poner». | 0 | 0 | 0 |
| `leerLaSesion` | función | `guardarElMarco`: el calculado lleva algo que sin marco guardado se perdería al copiar (la técnica en el calentamiento): el marco se guarda tal cual esté en la pantalla, lo haya tocado o no. | 1 | 2 | 0 |

#### `lib/library/pedido/tecnica-en-el-calentamiento.ts`

tecnica-en-el-calentamiento.ts — LA TÉCNICA VA EN EL CALENTAMIENTO (decisión del entrenador, 18-oct-2026, «muy importante»: «en natación la técnica va casi siempre en el calentamiento, porque en la parte fuerte el nadador no la va a hacer»). Puro: sin BD, sin LLM, sin `Math.random`.

<sub>738 líneas · 32 exports · llamantes: 8 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `FaseDeLaTecnica` | tipo | Las tres fases que distinguen la banda de técnica. | 0 | 1 | 0 |
| `BANDA_DE_METROS_POR_FASE` | const | ⚠️ PARÁMETRO — A CALIBRAR POR EL ENTRENADOR (propuesta del 19-oct-2026): los metros del BLOQUE de técnica según la fase del mesociclo, de `PASO_DE_METROS_DE_TECNICA` en `PASO_DE_METROS_DE_TECNICA`. · base 300-600: el techo es el de la lite… | 0 | 1 | 0 |
| `FASE_SIN_DATO` | const | ⚠️ PARÁMETRO — sin fase (sin plan, o no se pudo leer): la banda media. | 0 | 1 | 0 |
| `PASO_DE_METROS_DE_TECNICA` | const | ⚠️ PARÁMETRO — el paso de la banda y del reparto entre ejercicios, por piscina: 50 m en la de 25; 100 m en la de 50, para que cada ejercicio pueda ir embebido en repeticiones de 100 («50 X-50 Z1») sin partir la piscina. | 0 | 1 | 0 |
| `faseDeLaTecnica` | función | La fase de la técnica de la fase del plan (`PlanPhase`, la de `planPhaseFromTrainingPhaseCode`): base, mantenimiento y transición → base; específico → específico; pico y descarga (taper) → puesta a punto. `null` sin fase. PURA. | 0 | 1 | 0 |
| `bandaDeMetros` · | función | La banda de metros que rige: la de la fase, o la media sin fase. | 0 | 0 | 0 |
| `PESO_DE_LA_FORMA_EMBEBIDA` · | const | ⚠️ PARÁMETRO — la probabilidad (con semilla) de que un ejercicio vaya EMBEBIDO con nado completo detrás en vez de en serie suelta. Pesa más que la suelta: su histórico (casi siempre embebida) y la literatura (transfiere mejor). 0 = siempre… | 0 | 0 | 0 |
| `FORMAS_EMBEBIDAS` | const | ⚠️ PARÁMETRO — las repeticiones EMBEBIDAS por piscina: el ejercicio va delante (`ejercicio` m) y el nado completo detrás (`nado` m, en Z1). En 25: «25 X-25 Z1» (la literatura: 25 + 25) y «25 X-75 Z1» (su `75Z1-25DESC`); en 50 el ejercicio… | 0 | 1 | 0 |
| `REPETICIONES_SUELTAS_M` · | const | ⚠️ PARÁMETRO — largos de repetición de la serie SUELTA (m). En una piscina de 50 m solo valen los múltiplos de 50 (`repeticionesSueltas`). | 0 | 0 | 0 |
| `BANDA_DE_EJERCICIOS` | const | ⚠️ PARÁMETRO — cuántos ejercicios distintos por bloque (1-3; nunca menos que sus carencias, hasta el tope). | 0 | 1 | 0 |
| `REPETICIONES_MAXIMAS_POR_EJERCICIO` | const | ⚠️ PARÁMETRO — tope de repeticiones de un mismo ejercicio (400 m no son 16x25 de lo mismo). | 0 | 1 | 0 |
| `METROS_MAXIMOS_POR_EJERCICIO` · | const | ⚠️ PARÁMETRO — tope de metros de un mismo ejercicio (con 600 m de base, al menos dos ejercicios). | 0 | 0 | 0 |
| `METROS_MINIMOS_POR_EJERCICIO` · | const | ⚠️ PARÁMETRO — metros mínimos de un ejercicio mientras el bloque dé para ello, por piscina: dos repeticiones de su forma embebida más corta (en 25, 2x50 = 100 m, lo de su histórico: 4-6 de 25 de cada ejercicio; en 50, 2x100). Un bloque muy… | 0 | 0 | 0 |
| `ACTIVACION_FINAL` | const | ⚠️ PARÁMETRO — la activación corta que CIERRA el calentamiento, justo antes de la serie: SU escritura literal (`4x50 PROG 1-4`, 23-dic-2025, repetida el 30-dic y el 8-ene). 4x50 vale en las dos piscinas. | 0 | 1 | 0 |
| `ZONA_DEL_SUAVE` · | const | ⚠️ PARÁMETRO — la zona del suave con el que abre (y la del nado completo de la forma embebida). | 0 | 0 | 0 |
| `ModoDeVariacion` | tipo | Cómo varía el bloque entre sesiones. | 0 | 1 | 0 |
| `MODO_DE_VARIACION_POR_DEFECTO` | const | ⚠️ PARÁMETRO — el modo por defecto (19-oct: «las dos», y por defecto el foco fijo). | 0 | 1 | 0 |
| `SEMANAS_CON_EL_MISMO_FOCO` | const | ⚠️ PARÁMETRO — semanas que se mantiene el foco (su histórico: 3-6). | 0 | 1 | 0 |
| `EJERCICIOS_DEL_FOCO` | const | ⚠️ PARÁMETRO — cuántos ejercicios del foco rotan entre sesiones (la literatura: 2-3). | 0 | 1 | 0 |
| `repeticionesSueltas` · | función | Los largos de la serie suelta en esa piscina: los de la lista que son múltiplo de su largo. | 0 | 0 | 0 |
| `TecnicaEnElPedido` | interfaz | Lo que viaja en el pedido (serializable: va y vuelve de la pantalla). | 2 | 1 | 0 |
| `BloqueDeLaTecnica` | interfaz | El bloque del plan en el que cae el hueco (lo lee `bloque-del-hueco-queries.ts`). | 3 | 0 | 0 |
| `ventanaDelFoco` | función | La VENTANA del foco: con bloque, el bloque y el tramo de `SEMANAS_CON_EL_MISMO_FOCO` semanas en él (semanas 1-4, 5-8…); sin bloque, el tramo de semanas del año de la fecha; sin nada, `null`. PURA. | 1 | 1 | 0 |
| `tecnicaParaElPedido` | función | Lo que viaja en el pedido con la técnica que rige: sus carencias (foco del grupo + adaptaciones; si solo hay nota, las que se leen en ella con `classifySwimCarencia`), la semilla de la sesión, la fase del bloque y la ventana del foco. `nul… | 1 | 1 | 0 |
| `generadorConSemilla` · | función | mulberry32: un generador con semilla (mismo texto, misma secuencia). | 0 | 0 | 0 |
| `escrituraDelEjercicio` | función | Cómo se escribe un ejercicio del repertorio en SU notación: el modo, el ejercicio bautizado que lo nombra, su respiración y su material. `null` si lleva un material que su escritura no nombra o si el lector no lo lee entero dentro de una s… | 0 | 1 | 0 |
| `ejerciciosParaLasCarencias` | función | Los ejercicios del bloque: `pickDrills` con la semilla, solo los que su escritura nombra y el lector lee, sin dos escritos igual. PURA. | 2 | 0 | 0 |
| `ejerciciosDeLaSesion` · | función | Los ejercicios de ESTA sesión. «cada_sesion»: de la semilla del día. «foco_fijo»: los `EJERCICIOS_DEL_FOCO` del foco salen de la semilla de la VENTANA (fijos durante esas semanas) y el día elige `cuantos` de ellos, rotando (el día del huec… | 0 | 0 | 0 |
| `seLeeIgualEmbebido` | función | ¿El lector lee el ejercicio EMBEBIDO («2x100 25 TEC PUÑOS-75 Z1») igual que suelto («4x50 TEC PUÑOS»): el mismo modo, ejercicio, estilo y material, y detrás el nado completo en su zona? Si no, ese ejercicio va suelto. | 0 | 1 | 0 |
| `EjercicioDelCalentamiento` | interfaz | Un ejercicio del bloque: el del repertorio, cómo se escribe, en qué forma y cuánto. | 1 | 0 | 0 |
| `CalentamientoConTecnica` | interfaz | El calentamiento con técnica: suave → técnica → activación. | 1 | 1 | 0 |
| `calentamientoConTecnica` | función | El calentamiento de `calentamiento` metros con la técnica dentro, en su orden: suave → técnica → activación. `null` (el calentamiento de siempre) sin técnica o si no cabe el bloque sin bajar lo que no es técnica del piso. `zona` es el TIPO… | 1 | 1 | 0 |

#### `lib/library/pedido/tecnica-queries.ts`

tecnica-queries.ts — LEER la técnica de natación que tiene en cuenta «Pide un entreno» para quien se pide (lo puro, qué rige y cómo se combina, en `tecnica.ts`).

<sub>106 líneas · 2 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ParaQuien` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `leerTecnicaDelPedido` | función | La técnica que rige para el pedido de `para` el día `fecha` (YYYY-MM-DD; sin fecha, la del grupo sin mesociclo). `null` si no hay ninguna o no se pudo leer. Nunca lanza. | 1 | 1 | 0 |

#### `lib/library/pedido/tecnica.ts`

tecnica.ts — LA TÉCNICA DE NATACIÓN QUE TIENE EN CUENTA «PIDE UN ENTRENO» (petición del entrenador, 18-oct-2026: «que tenga en cuenta la técnica guardada cuando el pedido es de natación»). Puro: sin BD, sin LLM.

<sub>111 líneas · 4 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TecnicaDelPedido` | interfaz | La técnica que se tiene en cuenta en un pedido. | 4 | 0 | 0 |
| `LoLeidoDeLaTecnica` | interfaz | Lo leído para resolverla (lo trae `tecnica-queries.ts`). | 1 | 0 | 0 |
| `resolverTecnicaDelPedido` | función | La técnica del pedido: el foco del grupo + las adaptaciones del atleta. `null` si no hay nada. PURA. | 1 | 1 | 0 |
| `lineaDeLaTecnica` | función | La línea de la pantalla. Con el calentamiento que la lleva: «Técnica en el calentamiento: grupo Máster, este mesociclo (Patada) · adaptaciones de Ana (Respiración) — patada con tabla, bilateral cada 3»; sin él (no cupo, o no hay marco), «T… | 1 | 1 | 0 |

#### `lib/library/pedido/verificar.ts`

verificar.ts — LA VERIFICACIÓN de una principal propuesta para un pedido: seguridad, no ancla. Pura. Propuesta §4.2.

<sub>336 líneas · 10 exports · llamantes: 7 de app, 6 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MedidaDeLaPrincipal` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `medirPrincipal` | función | Mide una principal en una celda (disciplina + zona). | 6 | 1 | 0 |
| `CAMBIO_DE_RITMO_MAXIMO_S` | const | ⚠️ PARÁMETRO — un cambio de ritmo es una pieza de una zona más alta de 2’ como mucho. | 1 | 0 | 0 |
| `CAMBIOS_FRACCION_MAXIMA` · | const | ⚠️ PARÁMETRO — los cambios suman como mucho el 25 % del trabajo en la zona pedida. | 0 | 0 | 0 |
| `PIDE_CAMBIOS` | const | ¿El pedido habla de cambios de ritmo? | 1 | 0 | 0 |
| `violacionesDeLasSalidas` · | función | 3c. Las SALIDAS en el agua, contra SU RITMO: con el ritmo de la zona del nivel, el piso del descanso REAL que deja la salida (`salidasBajoPiso`, `piso-descanso.ts`): que dé tiempo a nadar la pieza y descansar lo mínimo de esa zona. SIN hor… | 0 | 0 | 0 |
| `violacionesDeLaPiscina` | reexport (barril) | 3d. Con PISCINA DE 50, cada distancia de la principal va de 50 en 50. La regla vive en `lib/workouts/piscina.ts` (la usa también Swim Pro); se re-exporta aquí porque es lo que importan los tests y la pantalla de este módulo. | 0 | 1 | 0 |
| `Verificacion` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `pedidoEnSuUnidad` | función | Lo pedido en la unidad del marco (segundos, o metros en el agua). | 2 | 0 | 0 |
| `verificarPrincipal` | función | Verifica una principal para un pedido con disciplina y zona. `espina` son los peldaños del nivel donde se guardaría (para «ya lo tienes»). | 2 | 6 | 0 |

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

#### `lib/library/peldanos-en-uso.ts`

¿ESTÁ EN USO? — un peldaño (`workouts.id`) o una pieza (`workout_sessions.id`) que el plan de un atleta o de un grupo ya referencia. UN sitio para las dos preguntas (antes vivía solo la de los peldaños, en `sustituir-peldano.ts`, que la re-exporta).

<sub>101 líneas · 3 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `noSeDeshaceEnUso` | función | El «no» de un deshacer que borraría algo puesto en el plan. | 2 | 1 | 0 |
| `peldanosEnUso` | función | Los peldaños de `ids` que están EN USO: los referencia alguna sesión puesta a un atleta (`workout_assignments`) o algún hueco vivo del plan de un grupo (`group_plan_slots` sin `borrado_en`). Medido el 16-oct: el 2565 está en un hueco de gr… | 2 | 1 | 0 |
| `usosDeLaPieza` | función | Cuántas veces está en uso una pieza: sesiones de atleta que la llevan (`session_id`, `override_warmup_session_id`, `override_cooldown_session_id`), niveles de la biblioteca que la tienen colgada (`default_warmup_session_id`, `default_coold… | 2 | 1 | 0 |

#### `lib/library/piece-delete-core.ts`

piece-delete-core.ts — BORRAR UNA PIEZA O SESIÓN PROPIA de la biblioteca (`workout_sessions` con `owner_user_id` = el usuario). Lo llama la action `borrarPieza` (app/(app)/library/piece-actions.ts), que lo monta en la ficha `/library/piezas/[sessionId]`.

<sub>104 líneas · 3 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ClienteDePiezas` | interfaz | Lo mínimo que se usa del cliente de Supabase (así el test lo imita sin pelear con los tipos). | 0 | 1 | 0 |
| `ResultadoBorrado` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `borrarPiezaPropia` | función | *sin documentar* | 1 | 1 | 0 |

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

#### `lib/library/piezas/firma-de-pieza.ts`

LA FIRMA DE UNA PIEZA (calentamiento, suave entre bloques, vuelta a la calma) — fase 6 del rediseño, 20-dic. Es la firma de los peldaños (`firmaExacta`) aplicada a la pieza entera (sus partes unidas en orden), leída en Z1: dos maneras de escribir la misma pieza firman igual, cualquier cambio de dosis firma distinto. Con ella, guardar una pieza que ya existe REUSA la suya.

<sub>56 líneas · 3 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `firmaDePieza` | función | *sin documentar* | 1 | 1 | 0 |
| `PiezaPorFirma` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `buscarPiezaPorFirma` | función | *sin documentar* | 1 | 0 | 0 |

#### `lib/library/piezas/suaves-del-peldano.ts`

LOS SUAVES ENTRE BLOQUES DE UN PELDAÑO, COMO PIEZAS (M16, 21-dic).

<sub>153 líneas · 7 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SuaveEnHueco` | reexport de @/lib/library/ventana-entreno/trozos | *sin documentar* | 1 | 0 | 0 |
| `EnlaceDeSuave` | interfaz | Un hueco del peldaño y la pieza que lleva. | 1 | 0 | 0 |
| `suavesDeLaPrincipal` | función | Los suaves de una principal escrita, por la regla de la ventana. | 1 | 1 | 0 |
| `LecturaDeEnlaces` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `leerEnlacesDeSuaves` | función | Los huecos que tiene ahora un peldaño (la foto para deshacer). | 1 | 1 | 0 |
| `colgarSuaves` | función | Deja los huecos del peldaño EXACTAMENTE como `enlaces`: quita los suyos y pone éstos. Lo usan guardar (los nuevos) y deshacer (la foto de antes). | 1 | 1 | 0 |
| `suavesPintados` | función | Los suaves guardados de cada peldaño de `workoutIds`, con el texto de SU pieza (sus partes, en orden, unidas con « + »). Sin la tabla, vacío. | 1 | 1 | 0 |

#### `lib/library/procedencia-de-celda.ts`

DE QUIÉN ES EL MATERIAL DE UN NIVEL, y cómo se le titula en consecuencia.

<sub>86 líneas · 3 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ProcedenciaDeCelda` · | interfaz | Cuántos de los peldaños que alimentan una rejilla los escribió él. | 0 | 0 | 0 |
| `procedenciaDeCelda` | función | El censo de procedencia de una lista de peldaños. Puro. | 1 | 1 | 0 |
| `tituloDeLosPeldanos` | función | EL TITULAR DE LA SECCIÓN DE PELDAÑOS, según de quién sea el material. | 1 | 1 | 0 |

#### `lib/library/progresiones-de-celda.ts`

UNA PROGRESIÓN SUYA: varias celdas puestas en el orden en que las pinchó.

<sub>360 líneas · 15 exports · llamantes: 5 de app, 1 de test, 0 de script</sub>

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
| `EslabonEnConstruccion` | interfaz | Un eslabón mientras él lo está pinchando. Es lo que la rejilla sabe de una casilla suya: el entreno, dónde cayó y qué pone. | 3 | 1 | 0 |
| `alternarEslabon` | función | VOLVER A PINCHAR LA MISMA CASILLA LA QUITA, y renumera. Es el gesto de deshacer que él espera de un modo en el que se pincha: si añadir es un clic, quitar tiene que ser el mismo clic. | 1 | 1 | 0 |
| `moverEslabon` | función | Mover un chip de sitio: reordenar sin volver a empezar. | 1 | 1 | 0 |
| `ordenDe` | función | El orden (1-indexado) de un entreno en la cadena, o `null` si no está. | 0 | 1 | 0 |
| `nombrePorDefecto` | función | UN NOMBRE POR DEFECTO QUE NO MIENTE. | 1 | 1 | 0 |

#### `lib/library/queries.ts`

*Sin docblock de cabecera.*

<sub>1438 líneas · 39 exports · llamantes: 14 de app, 10 de test, 0 de script</sub>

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
| `leerTodasLasPaginas` | función | Recorre una consulta entera con `.range()`. | 4 | 0 | 0 |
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
| `CatalogSheetRow` | interfaz | One row of data per workout_block for the catalog sheet view. Columns of the sheet are pivoted from (zone × parent_code × obj_code). | 5 | 7 | 0 |
| `CatalogSheetResult` · | interfaz | Resultado de `getCatalogSheet`/`getCatalogSheetRaw`. Regla 2 (audit/errores-tragados-como-vacio, engram proyecto entrenos-online): la hoja del catálogo DECORA una pantalla que ya existe (`/library?type=block`) — un fallo de lectura no debe… | 0 | 0 | 0 |
| `getCatalogSheetRaw` | función | *sin documentar* | 0 | 2 | 0 |
| `getCatalogSheet` | función | Returns all blocks for a discipline, shaped for the catalog sheet (hoja). Cached with `library:blocks:{userId}` — busted by any block mutation. Always requires cookieList for RLS-safe cookie injection. | 4 | 0 | 0 |

#### `lib/library/rehacer-maquina.ts`

REHACER LOS PELDAÑOS DE MÁQUINA de una celda desde su peldaño de arriba (P7 de `docs/specs/rejilla-derivada/propuesta.md`, §5).

<sub>144 líneas · 7 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ResultadoPlanRehacer` | tipo | *sin documentar* | 1 | 0 | 0 |
| `previsualizarRehacer` | función | La vista previa: qué se rehace, qué está en uso y qué espera. No escribe nada. | 1 | 1 | 0 |
| `RehacerHecho` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ResultadoRehacer` | tipo | *sin documentar* | 1 | 0 | 0 |
| `rehacerMaquina` | función | Rehace en su sitio los peldaños de máquina pedidos (`workoutIds`; sin ellos, todos los que la vista previa daría por «rehacer»). Vuelve a calcular el plan en el momento de escribir: lo que se escribe es lo de ahora, no lo de la vista previ… | 1 | 1 | 0 |
| `deshacerRehacerSchema` | const | El «Deshacer» de rehacer, tal como vuelve del cliente. | 1 | 0 | 0 |
| `deshacerRehacer` | función | *sin documentar* | 1 | 1 | 0 |

#### `lib/library/rejilla-derivada.ts`

LA PANTALLA DE UN NIVEL, COMO DATOS — la rejilla derivada lista para pintar.

<sub>265 líneas · 10 exports · llamantes: 5 de app, 4 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ColumnaDeRejilla` | tipo | Las cinco columnas en el orden de la pantalla. | 1 | 0 | 0 |
| `COLUMNAS_DE_REJILLA` | const | *sin documentar* | 1 | 0 | 0 |
| `CABECERA_DE_COLUMNA` | const | Las cabeceras, tal como se leen. | 1 | 0 | 0 |
| `CasillaDerivada` | interfaz | Una derivada como se pinta y como se encadena. | 2 | 0 | 0 |
| `FilaDeRejilla` | interfaz | Una fila: un peldaño del nivel y sus derivadas (todas; la primera va en la casilla). | 1 | 0 | 0 |
| `RejillaDerivadaVista` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `firmaEnLaCelda` | función | LA FIRMA EXACTA de un texto en esta celda: la clave de «Descartar». Es su notación CANÓNICA (`stringifyStructure` de lo que lee el lector), así que dos maneras de escribir la misma sesión (espacios, comillas, `2'` o `2’`) firman igual, y c… | 1 | 1 | 0 |
| `fueraDeSuNivel` | función | ¿Cabe este texto en el nivel? La comprobación de guardar una derivada tal cual (`escribirEntreno`), la misma que la rejilla aplica antes de ofrecerla. `null` = cabe (o no se puede leer: entonces no se para nada). | 1 | 1 | 0 |
| `OpcionesDeRejilla` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `rejillaDeNivel` | función | La rejilla de un nivel, con las opciones por defecto del motor. | 3 | 4 | 0 |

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

#### `lib/library/segundo-bloque.ts`

segundo-bloque.ts — EL SEGUNDO BLOQUE de una celda en un nivel: cuando los diez de un nivel son suyos y quiere otra escalera de la misma zona y objetivo (su decisión del 16-oct, «Pide un entreno» §8.3), se abre otro bloque con su propio orden de diez, en vez de pisar uno suyo.

<sub>301 líneas · 21 exports · llamantes: 13 de app, 3 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MIGRACION_SEGUNDO_BLOQUE` · | const | *sin documentar* | 0 | 0 | 0 |
| `FALTA_MIGRACION_SEGUNDO_BLOQUE` | const | *sin documentar* | 2 | 1 | 0 |
| `BLOQUES_MAXIMOS` | const | El tope de bloques de una celda en un nivel (el CHECK de la migración). | 2 | 0 | 0 |
| `faltaLaColumna` | función | ¿El error es «esa columna no existe»? (42703, o el mensaje de PostgREST). | 1 | 0 | 0 |
| `LecturaDeMigracion` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `hayMigracionDelSegundoBloque` | función | ¿Está la migración del segundo bloque? Una consulta de una fila. | 0 | 1 | 0 |
| `BloqueDeLaCelda` | interfaz | Un bloque de la celda con su nivel y su número de bloque. | 2 | 0 | 0 |
| `LecturaDeBloques` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `bloquesDeLaCelda` | función | Los bloques de una celda con su `bloque_n`; `null` si la migración no está. | 2 | 2 | 0 |
| `celdaDelBloque` | función | La celda con UN solo bloque por nivel, el `n`: sus peldaños (con el `variation_index` de SU bloque, 1…10) y la cabecera de cada nivel (volumen de zona, candado) del bloque `n`. Un nivel sin bloque `n` queda vacío (`block_id` null). Puro. | 2 | 1 | 0 |
| `bloqueNDe` | función | El `bloque_n` de un bloque (1 si no está en la lista). | 1 | 0 | 0 |
| `PELDANOS_POR_BLOQUE` | const | Peldaños de un bloque: el CHECK de `workouts.variation_index` (1…10). | 2 | 0 | 0 |
| `posicionEnElNivel` | función | EL NÚMERO de un peldaño en su nivel: #1…#10 el bloque 1, #11…#20 el 2… La única definición del orden de un nivel con varios bloques. | 7 | 1 | 0 |
| `sitioEnElNivel` | función | Al revés: de su número en el nivel a su sitio (bloque y `variation_index`). | 2 | 1 | 0 |
| `BloqueDeUnNivel` · | interfaz | Un bloque y la clave de su nivel (coordenada × nivel, como la arme quien llama). | 0 | 0 | 0 |
| `nDelBloque` | función | El `bloque_n` de un bloque en el mapa de `bloqueNDeLosNiveles` (1 si no está). | 5 | 0 | 0 |
| `bloqueNDeLosNiveles` | función | El `bloque_n` de los bloques que COMPARTEN nivel con otro (misma `nivel`). Los demás no entran en el mapa: son el 1. Sin ningún nivel repetido —sin la migración no puede haberlo; con ella, mientras nadie abra un segundo bloque— no consulta… | 5 | 1 | 0 |
| `enOrdenDeBloque` | función | Bloques en el orden del nivel: por su número y, en el raro empate, por creación. | 3 | 0 | 0 |
| `primerosBloques` | función | De cada nivel, solo su PRIMER bloque: lo que toca una escritura por la coordenada sin `bloqueN` (importar de TrainingPeaks, la hoja). Para que la pasada en seco mire exactamente lo que se va a escribir. Sin niveles con dos bloques devuelve… | 1 | 1 | 0 |
| `hojaPorNivel` | función | Las filas de la hoja (una por BLOQUE, como las lee `getCatalogSheetRaw`) unidas en UNA por nivel: la cabecera (id, nombre, volúmenes, familia, candado, dureza) es la del primer bloque; los peldaños, los de todos sus bloques en el orden del… | 1 | 1 | 0 |
| `unirFilasDeLaHoja` · | función | Lo puro de `hojaPorNivel`, con el mapa de `bloqueNDeLosNiveles`. | 0 | 0 | 0 |

#### `lib/library/structured-coverage-note.ts`

Nota corta y honesta de "esto NO cruzará estructurado por NUESTRA vía actual", derivada de la MISMA predicción `.zwo` que ya usa el export (`lib/workouts/zwo.ts` vía `workoutStructureToZwo`/`assignmentZwo`) — no una segunda heurística. La diferencia es DÓNDE se muestra: hoy el coach solo lo descubre al exportar (`assignment-detail-sheet.tsx`); esta función deja la misma información lista para pin…

<sub>58 líneas · 1 export · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `structuredCoverageNote` | función | *sin documentar* | 2 | 1 | 0 |

#### `lib/library/sustituir-peldano.ts`

SUSTITUIR UN PELDAÑO DE MÁQUINA EN SU SITIO, guardando antes lo que había.

<sub>267 líneas · 11 exports · llamantes: 6 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `FALTA_MIGRACION_SUSTITUIDOS` | const | *sin documentar* | 0 | 1 | 0 |
| `comprobarArchivo` | función | ¿Está la tabla del archivo? Antes de escribir NADA. | 1 | 0 | 0 |
| `peldanosEnUso` | reexport (barril) | *sin documentar* | 5 | 0 | 0 |
| `CeldaDeLaSustitucion` · | interfaz | La coordenada de la celda (disciplina × zona × objetivo). | 0 | 0 | 0 |
| `Sustituible` · | interfaz | Lo que se sustituye: el peldaño de máquina que ocupa el sitio. Su sitio es (nivel, `bloque_n`, `variation_index` DENTRO de su bloque, 1…10): con un segundo bloque en el nivel, la escritura va a ESE bloque y no a la coordenada a secas (segu… | 0 | 0 | 0 |
| `Sustitucion` | interfaz | Una sustitución hecha: lo escrito (con su foto para deshacer) y la fila del archivo. | 4 | 0 | 0 |
| `ResultadoSustitucion` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `sustituirEnSuSitio` | función | Sustituye UN peldaño de máquina en su sitio. Comprueba de nuevo, en el momento de escribir, que sigue siendo de máquina y que no está en uso (lo que enseñó la vista previa puede haber cambiado). Si escribir falla después de archivar, borra… | 2 | 2 | 0 |
| `deshacerSustituciones` | función | Deshace sustituciones en orden inverso: el texto de antes vuelve y su fila del archivo se borra. | 3 | 1 | 0 |
| `peldanoEscritoSchema` | const | Un `PeldanoEscrito` tal como sale de `escribirPeldanoCore` (mismo esquema que «Escribir un entreno»). | 2 | 0 | 0 |
| `sustitucionSchema` | const | *sin documentar* | 3 | 0 | 0 |

#### `lib/library/tiempo-de-la-sesion.ts`

EN CUÁNTO TIEMPO SE LE QUEDA LA SESIÓN — calentamiento + principal + vuelta.

<sub>549 líneas · 14 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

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
| `tiempoDeLaEstructura` | función | El tiempo de UNA estructura (un calentamiento, un principal, una vuelta). | 2 | 1 | 0 |
| `ClaveDeParte` | tipo | Las tres partes de una sesión, en el orden en que se hacen. | 2 | 0 | 0 |
| `CLAVES_DE_PARTE` | const | Las tres, en orden. Fuente única del orden de lectura. | 1 | 0 | 0 |
| `ParteDeLaSesion` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `TiempoDeLaSesion` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `tiempoDeLaSesion` | función | El tiempo de la SESIÓN entera: calentamiento + principal + vuelta a la calma. | 1 | 1 | 0 |

#### `lib/library/titulo-de-calentamiento.ts`

EL TÍTULO DE UN CALENTAMIENTO — un NOMBRE, no una descripción.

<sub>445 líneas · 5 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SerieParaTitular` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `PiezaParaTitular` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `TituloSemantico` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `tituloSemanticoDeCalentamiento` | función | Compone un NOMBRE a partir de lo que la pieza hace. | 1 | 1 | 0 |
| `trabajaTecnica` | función | ¿Esta pieza trabaja técnica? | 1 | 1 | 0 |

#### `lib/library/tope-espina.ts`

EL TOPE DE LA ESPINA — cuántos peldaños caben en un nivel. Módulo hoja.

<sub>48 líneas · 3 exports · llamantes: 6 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TOPE_ESPINA` | const | CUÁNTOS PELDAÑOS CABEN EN UNA CELDA. **Diez, y lo impone la base de datos.** | 6 | 0 | 0 |
| `PROCEDENCIA_TOPE_ESPINA` | const | De dónde sale el tope, para que la pantalla lo pueda enseñar y él contradecirlo. | 1 | 0 | 0 |
| `plazasLibres` | función | Sitios libres en la espina de una celda. Nunca negativo. | 1 | 0 | 0 |

#### `lib/library/transiciones/multitransicion.ts`

UNA TRANSICIÓN CON VARIOS BRICKS (fase 9 del rediseño, 20-dic). Lo puro.

<sub>194 líneas · 15 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TramoDeTransicion` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `BrickDeTransicion` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `Transicion` | interfaz | *sin documentar* | 3 | 1 | 0 |
| `FALTA_MIGRACION_TRANSICIONES` | const | Lo que dice `guardarTransicion` si la base aún no tiene las columnas de brick. | 1 | 0 | 0 |
| `NOMBRE_DISCIPLINA` | const | *sin documentar* | 2 | 0 | 0 |
| `medirTramo` · | función | Lo que mide un tramo: trabajo + suave, en su unidad. `null` si no se lee. | 0 | 0 | 0 |
| `VolumenPorDisciplina` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `VolumenDeLaTransicion` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `volumenDeLaTransicion` | función | *sin documentar* | 1 | 1 | 0 |
| `resumenDelVolumen` | función | «Bici 1 h 05 · Carrera 9 km» (el total por disciplina, una vez). | 1 | 0 | 0 |
| `FilaDeTramo` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `filasDeLaTransicion` | función | Los tramos tal como se guardan: cada brick UNA vez, con cuántas vueltas da. | 1 | 1 | 0 |
| `EntrenoExportado` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `tramosParaExportar` | función | Para un destino sin multideporte: un entreno por cada tramo seguido de la misma disciplina, con las vueltas desplegadas y el descanso entre vueltas escrito delante del tramo que lo sigue. | 2 | 1 | 0 |
| `queFaltaParaGuardar` | función | *sin documentar* | 2 | 1 | 0 |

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

<sub>239 líneas · 21 exports · llamantes: 29 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `StructureStatus` | reexport (barril) | *sin documentar* | 1 | 0 | 0 |
| `SessionSegmentSummary` | reexport (barril) | *sin documentar* | 1 | 0 | 0 |
| `DisciplineCode` | tipo | NOTA: este `DisciplineCode` es LOCAL a la biblioteca (grupos de calentamiento/cooldown/sesión, `TemplatesByDiscipline`/`SessionsByDiscipline` más abajo). NO es el mismo tipo que `lib/workouts/parser.ts` o `lib/workouts/trainingpeaks-format… | 2 | 0 | 0 |
| `ZoneCode` | tipo | *sin documentar* | 11 | 0 | 0 |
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
| `VALID_ZONE_CODES` | const | *sin documentar* | 10 | 0 | 0 |
| `OBJECTIVE_CODES` | const | *sin documentar* | 1 | 0 | 0 |
| `ObjectiveCode` | tipo | *sin documentar* | 1 | 0 | 0 |
| `OBJECTIVE_LABELS` · | const | *sin documentar* | 0 | 0 | 0 |
| `objectiveLabel` | función | Nombre legible de un objetivo, para cualquier sitio que reciba el CÓDIGO. | 3 | 0 | 0 |
| `BlockAxisFilters` | interfaz | Filters specific to the block browsing path (type=block). | 1 | 0 | 0 |
| `LibraryNav` | interfaz | *sin documentar* | 1 | 0 | 0 |

#### `lib/library/ultimos-cambios.ts`

«Últimos cambios» de la BIBLIOTECA: sus tipos de cambio y cómo se dice el sitio. Lo genérico vive en `lib/ultimos-cambios/`; el registro (cómo se deshace cada tipo) en `app/(app)/library/ultimos-cambios-actions.ts`.

<sub>30 líneas · 7 exports · llamantes: 5 de app, 1 de test, 0 de script · importado dinámicamente</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TIPO_ESCRIBIR_ENTRENO` | const | *sin documentar* | 2 | 0 | 0 |
| `TIPO_ESCRIBIR_VARIOS` | const | *sin documentar* | 2 | 0 | 0 |
| `TIPO_BAJAR_NIVELES` | const | *sin documentar* | 2 | 0 | 0 |
| `TIPO_BAJAR_NIVEL_ENTERO` | const | *sin documentar* | 2 | 0 | 0 |
| `TIPO_DESCARTAR_DERIVADA` | const | *sin documentar* | 2 | 0 | 0 |
| `TIPO_GUARDAR_TRANSICION` | const | *sin documentar* | 2 | 0 | 0 |
| `dondeEnLaBiblioteca` | función | «Natación · Z6 · Desarrollo · N10» (sin nivel, el bloque entero). | 3 | 0 | 0 |

#### `lib/library/variation-cache.ts`

Cache de variaciones de workout_blocks.

<sub>144 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GenerateVariationsResult` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `generateAllVariations` | función | Genera las variaciones de un block para todos los niveles (1..10) y todas las semanas del mesociclo definido en `progression_rules.weeks`. | 1 | 0 | 0 |

#### `lib/library/ventana-entreno/peldanos-del-nivel.ts`

LOS PELDAÑOS DE UN NIVEL, para la ventana «Meter un entreno».

<sub>77 líneas · 3 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PeldanoDelNivel` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `PeldanosDelNivel` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `peldanosDelNivel` | función | *sin documentar* | 1 | 0 | 0 |

#### `lib/library/ventana-entreno/trozos.ts`

LOS TROZOS DE LA VENTANA «METER UN ENTRENO» — lo que el entrenador ajusta sobre la lectura antes de guardar, y LA regla de qué se guarda.

<sub>278 líneas · 15 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Trozo` | interfaz | Una parte de lo escrito, con el papel que él le da. | 1 | 0 | 0 |
| `Trozos` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `trozosDeLaLectura` | función | Lo leído, tal cual, como punto de partida. | 2 | 1 | 0 |
| `separar` | función | Separa una serie de varios bloques en sus bloques; la principal pasa al primero. | 1 | 1 | 0 |
| `unirConElSiguiente` | función | Une el trozo `i` con el siguiente en UNA serie: los textos con « + », como los escribe él, y los bloques de los dos para poder volver a separarlos. La unión es principal y pasa a ser la que va al peldaño. | 1 | 1 | 0 |
| `cambiarPapel` | función | Cambia el papel de un trozo. Si deja de ser principal el que iba al peldaño, pasa la principal a la siguiente serie principal que haya (o a ninguna). Si se marca principal y no había ninguna, va ésta. | 1 | 1 | 0 |
| `elegirPrincipal` | función | Elige el trozo que va al peldaño (y lo marca como serie principal). | 1 | 1 | 0 |
| `Medida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `medir` | función | Cuánto hay en zona y cuánto suave en un texto. | 1 | 1 | 0 |
| `FilaDeSerie` · | interfaz | Una fila del desglose de una serie de varios bloques. | 0 | 0 | 0 |
| `SuaveEnHueco` | interfaz | Un suave entre bloques y su hueco: `posicion` k = entre el bloque k y el k+1. | 1 | 0 | 0 |
| `suavesDeLaSerie` | función | Los suaves ENTRE los bloques de una serie (lo que él escribe tras `R=` al final de cada bloque menos el último), con su hueco. Es lo que se guarda como pieza `suave` y se cuelga del peldaño (`peldano_suaves`, M16). | 1 | 1 | 0 |
| `filasDeLaSerie` | función | El desglose de una serie de varios bloques: cada bloque y el suave que lo sigue (lo que él escribe tras `R=`). Vacío si el trozo no tiene bloques. `guardados` (hueco → texto): los suaves que ya están guardados como pieza del peldaño; se pi… | 1 | 1 | 0 |
| `QueSeGuarda` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `queSeGuarda` | función | *sin documentar* | 2 | 1 | 0 |

#### `lib/library/ventana-entreno/varios.ts`

VARIOS ENTRENOS PEGADOS A LA VEZ, en la ventana «Meter un entreno» (fase 5 del rediseño, 20-dic). Lo puro: trocear el pegado en entrenos (el lector de TrainingPeaks), leer de cada uno su sitio (el título trae zona, objetivo, nivel y peldaño) y sus piezas, y decir QUÉ HARÍA cada uno al guardarlo: · nuevo — entra como #n al final del nivel; · sustituye — el título dice un peldaño que ya existe: va…

<sub>134 líneas · 7 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EntrenoDelLote` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `QueHace` | tipo | *sin documentar* | 1 | 0 | 0 |
| `PlanDelEntreno` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `ETIQUETA_QUE_HACE` | const | *sin documentar* | 1 | 0 | 0 |
| `claveDelNivel` | función | La clave de un nivel: para pedir sus peldaños una sola vez. | 1 | 0 | 0 |
| `entrenosDelPegado` | función | Los entrenos del pegado, cada uno con su sitio y sus piezas. | 1 | 1 | 0 |
| `queHace` | función | Qué haría guardarlo, con los peldaños de su nivel (`null` = aún no leídos). `antes` son los del mismo lote que van delante al mismo nivel: cuentan como ya puestos (dos iguales en el lote, el segundo es duplicado). | 1 | 1 | 0 |

#### `lib/library/version-lineage.ts`

PROCEDENCIA y linaje de las variaciones de una pieza (`workout_block`).

<sub>266 líneas · 14 exports · llamantes: 27 de app, 7 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WORKOUT_SOURCES` | const | Los siete orígenes posibles de una fila de `workouts`. Espeja el CHECK `workouts_source_check` (migración 20260813162447_workouts_source_vocabulario.sql). Si añades un valor aquí, añádelo también allí — y al revés. | 0 | 1 | 0 |
| `WorkoutSource` | tipo | *sin documentar* | 6 | 0 | 0 |
| `SourceFamily` | tipo | Familias con las que se agrupa la procedencia de un vistazo. | 1 | 0 | 0 |
| `SOURCE_FAMILY` | const | *sin documentar* | 1 | 1 | 0 |
| `esDelEntrenador` | función | ¿ES DEL ENTRENADOR? — LA ÚNICA definición de «suyo» de toda la app. | 18 | 7 | 0 |
| `esDeMaquina` | función | ¿Es de máquina? Exactamente lo que NO es del entrenador (`esDelEntrenador`): generado, compuesto, o sin origen. Es la marca «máquina» del selector de peldaños, lo que la progresión automática NO recorre y lo que un peldaño suyo nuevo puede… | 6 | 1 | 0 |
| `LineageBadgeVariant` · | tipo | Variante visual del Badge del repo (components/ui/badge.tsx). | 0 | 0 | 0 |
| `LineageBadge` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `LineageInput` | interfaz | Datos mínimos de un workout para calcular su linaje. | 0 | 1 | 0 |
| `ResolvedLineage` | interfaz | Linaje resuelto de una variación, listo para pintar. | 1 | 0 | 0 |
| `asWorkoutSource` | función | Normaliza un valor crudo de `source` a un origen del vocabulario, traduciendo los valores heredados. NULL/desconocido → `unknown`, que es un origen de pleno derecho: «no lo sé» se pinta, no se esconde. | 4 | 1 | 0 |
| `badgeForSource` | función | Mapea un `source` a su badge de origen. Siempre devuelve uno. | 0 | 1 | 0 |
| `resolveLineages` | función | Calcula el linaje de cada variación a partir de la lista completa de workouts de la pieza. Resuelve el `variation_index` del padre vía lookup por `parent_workout_id`. | 1 | 1 | 0 |
| `hasVersionLineage` | función | True cuando la pieza tiene algún linaje que merezca una sección propia: algo que NO escribió el entrenador, o alguna variación derivada de otra. | 0 | 1 | 0 |

#### `lib/library/vetos-de-forma.ts`

LAS FORMAS QUE ÉL HA DESCARTADO EN UN NIVEL — el veto que sobrevive a cerrar la pantalla.

<sub>84 líneas · 5 exports · llamantes: 2 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LecturaDeVetos` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `vetosDelNivel` | función | Las formas descartadas en ese nivel (`workout_blocks.id`). | 2 | 0 | 0 |
| `ResultadoDeVeto` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `vetarForma` | función | Veta una forma en ese nivel. Idempotente: el UNIQUE hace que vetar dos veces sea vetar una. | 1 | 0 | 0 |
| `quitarVeto` | función | Quita un veto: el «Deshacer» de descartar. | 1 | 0 | 0 |

#### `lib/library/viaje-de-celda.ts`

*Sin docblock de cabecera.*

<sub>10 líneas · 1 export · llamantes: 2 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `nombreDeViajeDeCelda` | función | viaje-de-celda.ts — El NOMBRE del elemento compartido entre la celda de la matriz (`components/library/catalog-map.tsx`) y la cabecera de su pantalla (`components/library/cell-levels-screen.tsx`): con el mismo nombre en los dos `&lt;ViewTrans… | 2 | 0 | 0 |

#### `lib/library/warmup-checks.ts`

LA DOCTRINA DEL CALENTAMIENTO, **EJECUTADA** SOBRE LO QUE DEVUELVE EL MODELO.

<sub>676 líneas · 21 exports · llamantes: 13 de app, 2 de test, 0 de script</sub>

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
| `zonaMaximaDelTexto` | función | Zona MAYOR que toca una notación (`"4x50Z2 r=15\""` → `"Z2"`). | 5 | 1 | 0 |
| `metrosDelTexto` | función | Metros de una notación de natación (`"8x50Z2 r=15\""` → 400). | 2 | 1 | 0 |
| `comprobarCalentamiento` | función | Ejecuta la doctrina sobre una pieza propuesta. PURA. | 4 | 2 | 0 |

#### `lib/library/warmup-cooldown-resolver.ts`

RESOLUCIÓN Y AJUSTE DEL CALENTAMIENTO — qué pieza se sirve y con cuántas series.

<sub>523 líneas · 17 exports · llamantes: 16 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `scalingConfigForDiscipline` | reexport de @/lib/library/warmup-doctrine | *sin documentar* | 3 | 1 | 0 |
| `SWIM_WARMUP_SCALING` | reexport de @/lib/library/warmup-doctrine | *sin documentar* | 0 | 2 | 0 |
| `BIKE_RUN_WARMUP_SCALING` | reexport de @/lib/library/warmup-doctrine | *sin documentar* | 0 | 2 | 0 |
| `WarmupMeasureUnit` | reexport de @/lib/library/warmup-doctrine | *sin documentar* | 2 | 0 | 0 |
| `WarmupScalingConfig` | reexport de @/lib/library/warmup-doctrine | *sin documentar* | 1 | 0 | 0 |
| `OrigenDePieza` | tipo | De dónde sale la pieza que se sirve — o por qué no se sirve ninguna. | 3 | 0 | 0 |
| `WarmupCooldownResolution` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `resolveWarmupCooldown` | función | Resuelve el calentamiento y la vuelta a la calma efectivos de una asignación. | 5 | 1 | 0 |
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

<sub>1012 líneas · 35 exports · llamantes: 24 de app, 7 de test, 3 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ZONA_MINIMA_CON_ACTIVACION` | const | Zona MÍNIMA del principal que pide activación. | 1 | 1 | 0 |
| `MAX_SERIES_ACTIVACION` | const | Techo de series de ACTIVACIÓN por pieza. | 6 | 0 | 1 |
| `FRECUENCIA_ACTIVACION_POR_ZONA` ⚠️ | const | Con qué frecuencia sus calentamientos llevan activación, según la zona del principal (medido sobre su histórico real, 2026-08-12). | 0 | 0 | 0 |
| `WARMUP_VOLUME_FLOOR_M` | const | PISO absoluto de calentamiento de natación (m). | 5 | 1 | 2 |
| `WARMUP_VOLUME_SHARE_CEILING` | const | TECHO de calentamiento como fracción del volumen TOTAL de la sesión. | 1 | 0 | 0 |
| `PREFERENCIA_MECANICA_CALENTAMIENTO` | const | Qué mecánica de escalado de nivel intentar primero EN LOS CALENTAMIENTOS. | 1 | 0 | 0 |
| `WarmupMeasureUnit` | tipo | Unidad de medida del calentamiento: metros (natación) o segundos (bici/carrera). | 8 | 0 | 0 |
| `DisciplinaConDoctrina` | tipo | Las tres disciplinas con doctrina de calentamiento medida. | 4 | 0 | 1 |
| `TipoDePiezaDelBloque` | tipo | Qué pieza cuelga del bloque. La vuelta a la calma NO tiene tamaño calibrado. | 2 | 0 | 0 |
| `WarmupScalingConfig` | interfaz | Config de escalado por tamaño: ratio objetivo, banda de proporción y suelo/techo absolutos. | 3 | 0 | 0 |
| `SWIM_WARMUP_SCALING` | const | ✅ DISPUTA RESUELTA POR ÉL — 2026-08-16, con la literatura delante. | 4 | 3 | 1 |
| `BIKE_RUN_WARMUP_SCALING` | const | Bici/carrera — RESPALDO por ratio, para llamantes que no saben la zona. | 3 | 3 | 0 |
| `BandaPorZona` | interfaz | Una banda de calentamiento de bici/carrera según la ZONA del principal. | 2 | 0 | 0 |
| `bandaPorZonaBiciCarrera` | función | EL EJE CORRECTO en bici y carrera es la ZONA del principal, no su tamaño. Decisión suya (2026-08-16, opción «banda por zona, pero Z1-Z2 con pieza corta opcional»), sobre la evidencia verificada: | 2 | 1 | 0 |
| `factorNivelCalentamiento` | función | Factor del volumen TOTAL del calentamiento según el nivel N1..N10. | 5 | 2 | 2 |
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
| `scalingConfigForDiscipline` | función | Config de escalado + unidad de medida para una disciplina. | 9 | 0 | 0 |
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

<sub>360 líneas · 12 exports · llamantes: 7 de app, 2 de test, 0 de script</sub>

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
| `zonasDelTexto` | función | Las zonas que menciona un texto de serie (`6x20"Z7/1'40suave` → `["Z7"]`). | 1 | 1 | 0 |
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

<sub>171 líneas · 6 exports · llamantes: 7 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `duracionQueManda` | función | LA REGLA. La duración del PLAN manda; sin ella, la del catálogo; sin ninguna, `0` («nadie ha guardado cuánto dura», que no es «dura cero» — quien lo pinte debe distinguirlo, ver `plan-totals.tsx`). | 3 | 1 | 0 |
| `BloqueMedible` · | interfaz | Lo mínimo del bloque de catálogo que hace falta para medir una asignación. | 0 | 0 | 0 |
| `AsignacionMedible` · | interfaz | Lo mínimo de una asignación para saber cuánto dura. Estructural a propósito: vale igual con un `AssignmentRow` completo, con la fila cruda de una consulta de export y con las construcciones parciales de los tests. | 0 | 0 | 0 |
| `segundosDelEntrenoDirecto` | función | Segundos del ENTRENO DIRECTO de una asignación (`workout_id`), con la duración del plan mandando. `0` si no hay ninguna medida en tiempo. | 0 | 2 | 0 |
| `segundosDelEntrenoDirectoONull` | función | Igual que `segundosDelEntrenoDirecto` pero devuelve `null` cuando no hay ninguna duración, para los llamantes que distinguen «sin medir» de «cero» (el export, que manda `null` a TrainingPeaks en vez de un 0 inventado). | 3 | 1 | 0 |
| `formatAssignmentTarget` | función | LA ETIQUETA DE DOSIS de una asignación: la medida de la tarjeta (`medidaDeTarjeta`, lib/workouts/medida-de-tarjeta.ts: el NADO en metros — los planificados, los del bloque o los que mide el lector en su texto—; lo demás, distancia si el bl… | 2 | 1 | 0 |

#### `lib/workouts/assignment-prescription.ts`

EL TEXTO DE UNA SESIÓN ASIGNADA — fuente ÚNICA de la regla.

<sub>241 líneas · 6 exports · llamantes: 6 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AsignacionConTexto` · | interfaz | Lo mínimo de una asignación para saber qué texto servir. | 0 | 0 | 0 |
| `AjusteDelTexto` · | tipo | Qué le ha pasado al texto del catálogo al servirlo en ESTA asignación. | 0 | 0 | 0 |
| `PrescripcionServida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `prescripcionServida` | función | EL TEXTO QUE SE SIRVE para una asignación, ya conciliado con la duración que el plan fija. Todo el que pinte la prescripción de una asignación —la tarjeta del calendario, la ficha de detalle, el CSV y el texto pegable de TrainingPeaks— tie… | 6 | 1 | 0 |
| `avisoDeDosisDistinta` | función | El aviso de UNA línea para el caso `"irreconciliable"`: su texto se queda como está y la tarjeta dice cuál de los dos números manda (el del plan — la regla de `assignment-duration.ts`). `null` en los otros dos casos. | 4 | 1 | 0 |
| `estructuraServida` | función | LA ESTRUCTURA QUE SE SIRVE. El texto no es la única cara de la pieza: del `structure` salen el `.zwo` que llega al reloj y los «Bloques» que el coach copia a TrainingPeaks. Arreglar solo el texto dejaba el fichero del reloj pidiendo los 20… | 3 | 1 | 0 |

#### `lib/workouts/assignment-segments.ts`

Puente PURO entre un `AssignmentRow` del dominio de periodización y la fuente única `lib/workouts/effective-segments.ts`.

<sub>245 líneas · 3 exports · llamantes: 5 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AssignmentWithSegments` · | tipo | Lo mínimo que necesitamos de una asignación para resolver sus segmentos: la sesión y las dos piezas de override. Un `Pick` (y no `AssignmentRow` entero) para que valga igual con la fila completa que con una vista parcial. | 0 | 0 | 0 |
| `assignmentEffectiveSegments` | función | Segmentos EFECTIVOS de la asignación, en orden y con `position` renumerada. | 5 | 1 | 0 |
| `SessionSummary` · | reexport (barril) | *sin documentar* | 0 | 0 | 0 |

#### `lib/workouts/bloques-en-su-notacion.ts`

bloques-en-su-notacion.ts — los BLOQUES de una línea de natación en su notación de TrainingPeaks, con su posición en el texto, y si el reparto de dentro de la repetición cuadra con su dosis. Puro: sin BD ni LLM.

<sub>238 líneas · 7 exports · llamantes: 5 de app, 1 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BloqueEnSuNotacion` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `bloquesDeLaLinea` | función | Los bloques de UNA línea, en orden; un separador «-----» corta (su TP los pega en la misma línea). PURA. | 2 | 1 | 0 |
| `rotacionesDe` | función | Las rotaciones de un contenido: «2- Z1 2- RESP 2- TCA» → [2, 2, 2] (cada grupo, cuántas repeticiones); «3/50Z1-25ESP 3/25N1BZO-50Z1» → [3, 3]. Menos de dos grupos no es una rotación. PURA. | 1 | 0 | 0 |
| `cicloDelBloque` | función | El ciclo de un bloque de repeticiones: las repeticiones van en múltiplos de él (1 = ninguno). PURA. | 1 | 1 | 0 |
| `repartoQueNoCuadra` | función | Los bloques cuyo reparto no cuadra con su dosis (vacío = cuadran), en palabras: «6x100/15" TUBO 1- 25 REM-25 Z1 1- 50 Z1: 50 m en una repetición de 100». PURA. | 3 | 1 | 1 |
| `vueltasDeLaPosicion` · | función | Las vueltas que alcanzan a la posición `i` de un nado en su notación (ver la cabecera del módulo): la cabecera `Kx` más cercana por detrás, en su misma parte. 1 si ninguna. PURA. | 0 | 0 | 0 |
| `metrosDelCambio` | función | Los METROS que añade (o quita) a un nado cambiar las REPETICIONES de una pieza `NxD` (y nada más), en su notación: (N' − N) × D × las vueltas que la alcanzan (`vueltasDeLaPosicion`). null si el cambio no es ese (las vueltas de una cabecera… | 1 | 1 | 0 |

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

<sub>43 líneas · 6 exports · llamantes: 58 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DisciplineCode` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ZoneCode` | tipo | *sin documentar* | 2 | 0 | 0 |
| `isDisciplineCode` | función | ¿Es una de las tres disciplinas de resistencia? | 35 | 1 | 0 |
| `asDisciplineCode` | función | La disciplina si lo es; `null` si no (vacío, nulo, `gimnasio`, basura). | 8 | 1 | 0 |
| `isZoneCode` | función | ¿Es una zona `Z1`…`Z8`? | 18 | 1 | 0 |
| `asZoneCode` | función | La zona si lo es; `null` si no. | 7 | 1 | 0 |

#### `lib/workouts/composition.ts`

COMPOSICIONES: leer una serie que no es "N piezas iguales".

<sub>224 líneas · 4 exports · llamantes: 3 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `UnidadDePieza` · | tipo | En qué se mide la PIEZA de una composición. Es la unidad dominante de la celda, la misma que devuelve `measureHardness(...).unit`. | 0 | 0 | 0 |
| `CompositionPart` · | interfaz | Una sub-serie: `reps × piece` en la zona objetivo. | 0 | 0 | 0 |
| `Composition` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `readComposition` | función | Lee la composición de una estructura parseada: cada `repeat` de nivel superior cuyo hijo trabaje en la zona es una parte, y un `interval` suelto en zona es una parte de una repetición. Los `rest` entre partes (sus `R=100Z1`) NO son partes:… | 2 | 2 | 0 |

#### `lib/workouts/contexto-ejecucion.ts`

EL CONTEXTO DE EJECUCIÓN de un entreno, para que llegue al atleta.

<sub>83 líneas · 2 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EntradaContextoEjecucion` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `contextoDeEjecucion` | función | El contexto de ejecución de un entreno, o `null` si no hay ninguno. | 4 | 1 | 0 |

#### `lib/workouts/descanso-derivado.ts`

Sin consumidor en producción a 2026-10-11: se conserva porque es método medido (7 de 7 filas con residuo 0) que espera su enchufe natural, la IMPORTACIÓN de TrainingPeaks — ver el final de esta cabecera —; `measureHardness` ya admite su resultado por `descansoAbiertoS` y lo ejercita `hardness-rampa-y-bajada.test.ts`.

<sub>240 líneas · 6 exports · llamantes: 1 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MARCA_DERIVADO` | const | La marca de la casa para un valor DEDUCIDO, no escrito por él. `r=` es suyo; `r≈` es nuestro. Vive aquí para que quien pinte un descanso derivado no tenga que acordarse del convenio. | 0 | 1 | 0 |
| `RATIO_MAXIMO_DERIVADO` | const | TOPE DE LO CREÍBLE: cuántas veces el TRABAJO puede pesar el descanso total despejado antes de que la resta deje de ser información y pase a ser un campo mal puesto. | 1 | 1 | 0 |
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

#### `lib/workouts/entreno-por-bloques.ts`

entreno-por-bloques.ts — EL ENTRENO MAQUETADO POR BLOQUES: una fila por serie, en vez de la tira de texto de TrainingPeaks (25-oct-2026: «que el entreno salga maquetado por bloques para los atletas»).

<sub>571 líneas · 12 exports · llamantes: 6 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PiezaDeSerie` | interfaz | Una pieza de dentro de una repetición: «75 Z1», «25 DESC», «25 patada». | 1 | 0 | 0 |
| `FilaSerie` | interfaz | Una serie: «6 × 100 /10″ · 75 Z1 · 25 DESC». | 1 | 2 | 0 |
| `FilaGrupo` | interfaz | Un bloque repetido que contiene series: «2x 8x75… 8x25…». | 0 | 1 | 0 |
| `FilaTexto` · | interfaz | Un trozo que el lector no leyó (o una nota de ejecución): tal cual. | 0 | 0 | 0 |
| `Fila` | tipo | *sin documentar* | 1 | 1 | 0 |
| `SeccionDeBloques` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `EntrenoPorBloques` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `tiempoCorto` | función | 10 → «10″», 90 → «1′30″», 240 → «4′», 3600 → «1h», 5400 → «1h30′». | 4 | 1 | 0 |
| `entrenoPorBloques` | función | El entreno de un TEXTO, por bloques. `texto` es el cuerpo, sin la cabecera «Natación» del Libre. null si no hay nada que maquetar (vacío, o nada leído: entonces se enseña el texto como siempre). | 5 | 2 | 0 |
| `bloquesDeEstructura` | función | El entreno del CATÁLOGO (ya trae su estructura), por bloques. null si no tiene pasos. | 0 | 2 | 0 |
| `metrosLeidos` | función | Los metros que mide el lector en un texto; null si no lee ninguno. | 1 | 1 | 0 |
| `filasQueCambian` | función | Lo que CAMBIA de un entreno respecto a otro de referencia (la columna «Niveles» del modal del hueco: de cada atleta, solo las series que no son las del nivel de referencia). Fila a fila, en orden: la que también está en la referencia no sa… | 1 | 1 | 0 |

#### `lib/workouts/escalado-nivel.ts`

ESCALADO DE NIVEL — bajar (o subir) un contenido de entreno a otro peldaño.

<sub>409 líneas · 11 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Mecanica` | tipo | Las dos mecánicas de su doctrina. No hay una tercera. | 2 | 0 | 0 |
| `PreferenciaMecanica` | tipo | Qué mecánica intentar primero. | 1 | 0 | 0 |
| `SerieEscalable` | interfaz | Una serie/tramo escalable. El llamante no dice qué ES, solo cuánto mide. | 1 | 1 | 0 |
| `PeticionEscalado` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `SerieEscalada` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ResultadoEscalado` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `zonaPicoDeTextos` | función | Zona pico de un conjunto de textos. `null` si ninguno la declara. | 1 | 0 | 0 |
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

<sub>414 líneas · 14 exports · llamantes: 23 de app, 6 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `notacionDeDosis` | función | UNA DOSIS EN LA NOTACIÓN DEL ENTRENADOR. Metros tal cual; segundos en minutos. | 1 | 0 | 0 |
| `notacionDeVolumen` | función | UN VOLUMEN (el total de una columna o de una casilla), no una repetición. | 7 | 0 | 0 |
| `GRANO_DE_SALIDA_S` | const | LA REJILLA CON LA QUE ÉL ESCRIBE UNA SALIDA: múltiplos de 5 segundos. | 2 | 0 | 0 |
| `ZONA_DE_RECUPERACION` | const | LA ZONA EN LA QUE ÉL RECUPERA: **Z1**, siempre. | 1 | 0 | 0 |
| `GRANO_DE_DESCANSO_S` | const | LA REJILLA CON LA QUE ÉL ESCRIBE UNA RECUPERACIÓN EN TIEMPO: 5" por debajo de los dos minutos, 30" a partir de ahí. | 3 | 0 | 0 |
| `descansoEnSuRejilla` | función | UNA RECUPERACIÓN EN TIEMPO, LLEVADA A SU REJILLA. Ver `GRANO_DE_DESCANSO_S`. | 4 | 1 | 0 |
| `pasoDePiscina` | función | Paso de redondeo PREFERIDO para un conjunto de distancias. | 4 | 3 | 0 |
| `redondearAPiscina` | función | Redondea al múltiplo válido, sin bajar de un largo. | 3 | 2 | 0 |
| `GRANO_DE_DOSIS_S` | const | LA REJILLA DE UNA DOSIS EN TIEMPO, por tramos. Lo que él escribe como `3’30`, `2’45"`, `17’` o `40"`. | 2 | 2 | 0 |
| `GRANO_DE_DOSIS_M` | const | LA REJILLA DE UNA DOSIS EN METROS FUERA DEL AGUA (carrera, y la bici que va en metros). En natación manda la piscina (`pasoDePiscina`). | 1 | 2 | 0 |
| `SUS_DOSIS_EN_TIEMPO` | const | SUS DOSIS EN TIEMPO DE CADA DISCIPLINA Y ZONA, fuera del agua: los valores (en segundos) que él escribe, todos los distintos. Es el vocabulario de la disciplina·zona, un escalón por encima del de la celda y por debajo de la rejilla general… | 2 | 1 | 0 |
| `granoDeDosis` | función | El grano que toca a una dosis de ese tamaño en esa rejilla. | 2 | 2 | 0 |
| `dosisEnSuRejilla` | función | UNA DOSIS LLEVADA A SU REJILLA, hacia arriba (`"techo"`), hacia abajo (`"suelo"`) o a la más cercana. Nunca por debajo de un grano. | 1 | 1 | 0 |
| `granoAlEscalar` | función | ⚠️ PARÁMETRO — el grano de un TROZO de nado en metros: con él se redondea cada trozo al escalar a otro nivel (el factor es UNO para toda la sesión y la proporción técnica/serie se conserva; `lib/grupos/alternativas-del-hueco.ts`, `nado-en-… | 5 | 0 | 0 |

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

<sub>238 líneas · 9 exports · llamantes: 10 de app, 2 de test, 4 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WorkoutHardnessPatch` | interfaz | Patch de las 9 columnas derivadas de `workouts` (ver la migración). | 1 | 0 | 1 |
| `computeWorkoutHardnessPatch` | función | Dado el `structure` de un workout, calcula el patch completo de columnas derivadas para escribir junto al INSERT/UPDATE que toca `structure`. | 5 | 2 | 2 |
| `PROGRESSION_MECHANICS` | const | Valores válidos de `workout_blocks.progression_mechanic` (CHECK en la migración). | 1 | 0 | 0 |
| `ProgressionMechanic` | tipo | *sin documentar* | 3 | 0 | 3 |
| `classifyProgressionMechanic` | función | La regla de mecánica dominante de una escalera — EXTRAÍDA literalmente de scripts/eval/hardness-validate.ts (ese script ahora IMPORTA esta función en vez de tener su propia copia del branching, para que no puedan divergir). | 1 | 1 | 1 |
| `LadderMechanicResult` | interfaz | *sin documentar* | 0 | 0 | 2 |
| `computeLadderMechanic` | función | Mecánica dominante + recorrido de dureza de UNA escalera: los peldaños de UN `workout_blocks`, en orden de `variation_index`. | 1 | 1 | 2 |
| `workoutHardnessPatchesEqual` | función | ¿Son estos dos patches "el mismo cálculo"? Compara las 8 columnas de métrica — NO `metrics_computed_at`, que es un timestamp de CUÁNDO se calculó, no de QUÉ se calculó — con una tolerancia de punto flotante que evita falsos positivos de "d… | 0 | 1 | 2 |
| `ladderMechanicResultsEqual` | función | Misma idea que `workoutHardnessPatchesEqual`, para el resultado de `computeLadderMechanic`. | 0 | 1 | 2 |

#### `lib/workouts/hardness.ts`

DUREZA de un entreno a volumen-en-zona constante.

<sub>1419 líneas · 14 exports · llamantes: 16 de app, 8 de test, 4 de script</sub>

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
| `shapeContinuity` | función | LA COORDENADA DE FILA de la matriz de una celda = 1 / `effectivePieces`. | 1 | 1 | 0 |
| `inferTargetZone` | función | Zona objetivo de un entreno: la de MAYOR intensidad que aparece. Es la que da nombre a la celda (una sesión "Z4" tiene tramos Z1 de recuperación, pero es una sesión de Z4). Devuelve null si ningún tramo declara zona. | 3 | 2 | 1 |
| `dominantUnit` | función | ¿En qué unidad está escrito este entreno? La del TRABAJO. La natación va siempre en metros y la bici siempre en minutos; carrera mezcla según la zona (ver doctrina §2.7), y algún entreno suelto combina ambas. | 1 | 0 | 0 |
| `measureHardness` | función | Mide la dureza de una estructura. | 11 | 8 | 4 |
| `hardnessToRung` | función | Dureza en la escala 1-10 que usa el coach (el índice del peldaño). Útil para situar un entreno de referencia: "esto es un peldaño ~7". | 0 | 1 | 0 |

#### `lib/workouts/import-trainingpeaks.ts`

IMPORTAR DESDE TRAININGPEAKS — de lo que él pega a candidatos colocables en la cuadrícula.

<sub>771 líneas · 11 exports · llamantes: 6 de app, 3 de test, 2 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TP_ALLOWED_COLUMNS` | const | Las ÚNICAS columnas que este importador lee de un CSV de TrainingPeaks. Cualquier otra se descarta sin mirarla. Misma regla que el script de análisis del histórico: nada de ejecución, nada de salud. | 0 | 1 | 0 |
| `sportToDiscipline` | función | `WorkoutType` de TrainingPeaks → disciplina del modelo. | 1 | 1 | 0 |
| `leerCoordenadaDelTitulo` · | reexport de @/lib/workouts/tp-title-coordinate | *sin documentar* | 0 | 0 | 0 |
| `normalizarSufijo` | reexport de @/lib/workouts/tp-title-coordinate | *sin documentar* | 1 | 0 | 0 |
| `TpTitleCoordinate` · | reexport de @/lib/workouts/tp-title-coordinate | *sin documentar* | 0 | 0 | 0 |
| `ImportedLine` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ImportedWorkout` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `TPImportResult` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `PiezaAccesoria` | interfaz | Una parte del pegado que no es la serie principal: el calentamiento, la activación o la vuelta a la calma. | 1 | 0 | 0 |
| `piezasAccesorias` | función | Las partes accesorias de un entreno importado, listas para guardar. | 1 | 1 | 0 |
| `parseTrainingPeaksPaste` | función | Lee lo que él pega: un CSV de "Export Data" de TrainingPeaks, o texto suelto con uno o varios entrenos. | 3 | 3 | 2 |

#### `lib/workouts/ladder-grammar.ts`

GRAMÁTICA DE ESCALERAS — leer un entreno, situarlo en su escalera y construir los peldaños que faltan.

<sub>683 líneas · 15 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Lever` | tipo | Las palancas que el entrenador mueve, con el vocabulario de sus propias descripciones. Frecuencia medida sobre 1.088 transiciones de esqueleto estable en los 2 lotes de origen documentado: | 1 | 0 | 0 |
| `LadderDoctrine` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `LADDER_DOCTRINE` | const | *sin documentar* | 1 | 1 | 0 |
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

<sub>665 líneas · 8 exports · llamantes: 6 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LevelVolumeMetrics` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `measureLevelVolume` | función | Mide el trabajo y el descanso retenido de UN workout. Pura, sin I/O, sin normalizar contra ningún grupo — eso es `rankLevelVolume`. | 6 | 1 | 0 |
| `LevelVolumeWeights` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `DEFAULT_LEVEL_VOLUME_WEIGHTS` | const | PROPUESTA DE PARTIDA — PENDIENTE DE CALIBRAR POR EL COACH. 50/50: ni el volumen ni el descanso dominan a priori. Ver docblock del módulo, §El peso. | 0 | 1 | 0 |
| `REST_SATURATION_TAU_S` | const | PROPUESTA DE PARTIDA — PENDIENTE DE CALIBRAR POR EL COACH. Constante de saturación (segundos) de `restComponent = exp(-avgRestSeconds / tau)`: a `tau` segundos de descanso, el componente ya cayó a `1/e≈0,368`; el grueso de la caída ocurre… | 0 | 1 | 0 |
| `LevelVolumeEntry` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `RankedLevelVolume` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `rankLevelVolume` | función | Normaliza y combina un GRUPO de `measureLevelVolume(...)` ya calculados. El caller decide qué es "el grupo" — típicamente los `workout_blocks` de una `family_id` ordenados por `level_id` (el dominio para el que se diseñó este eje), pero la… | 1 | 1 | 0 |

#### `lib/workouts/ley-dura-de-la-propuesta.ts`

ley-dura-de-la-propuesta.ts — LA MISMA comprobación que «Pide un entreno» para los otros caminos que escriben entrenos: la ley dura (`violacionesDeLeyDura`, `ley-dura.ts`) y los descansos acotados a lo que él escribe (`acotadoDeDescanso`, `repertorio-de-descanso.ts`). Aquí NO hay reglas nuevas: solo se aplican esas dos sobre una ESTRUCTURA ya escrita. Puro salvo `proponerConLeyDura`, que recibe l…

<sub>294 líneas · 12 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `zonaDeTrabajo` | función | La zona del trabajo: la declarada (la de la celda), y si no hay, la más alta escrita en la estructura. `null` si no hay ninguna. | 1 | 1 | 0 |
| `desplazarZona` | función | La zona movida `delta` escalones, dentro de Z1-Z8 (como `shiftZone`). | 1 | 1 | 0 |
| `DescansosAcotados` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `acotarDescansos` | función | Los descansos de sus series a lo que él escribe. No muta la entrada. | 0 | 1 | 0 |
| `ControlDeLeyDura` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `controlarLeyDura` | función | Acota los descansos y mide la ley dura sobre lo acotado. | 0 | 1 | 0 |
| `ReintentoDeLeyDura` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `ResultadoConLeyDura` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `proponerConLeyDura` | función | El patrón del pedido sobre una llamada que devuelve una estructura: si no cumple la ley dura, UN reintento con sus violaciones; si sigue sin cumplir, la última se devuelve CON sus violaciones. Si el reintento falla, vale la primera, tambié… | 1 | 1 | 0 |
| `rechazoDeProgresion` | función | Por qué una progresión NO vale, o `[]`. No vale si: · rompe la ley dura en algo que la base no rompía (tope continuo, repeticiones, piso del agua…); · deja un descanso de serie bajo su suelo (`acotadoDeDescanso` lo subiría) que en la base… | 1 | 1 | 0 |
| `BloquePlano` · | interfaz | Un bloque plano de sesión: una duración en una zona, uno detrás de otro. | 0 | 0 | 0 |
| `violacionesDeBloques` | función | La ley dura de una sesión escrita como bloques planos (sin descansos: cada bloque es un tramo en su zona; los de zona baja cortan el tramo de la zona de trabajo como cualquier recuperación). `[]` = la cumple. | 1 | 1 | 0 |

#### `lib/workouts/ley-dura.ts`

ley-dura.ts — LA LEY DURA de su doctrina de escalera sobre UNA estructura escrita entera: lo que un entreno no puede llevar nunca, sea suyo, derivado o propuesto por la IA. Puro: sin BD, sin modelo, apto para el navegador.

<sub>342 líneas · 14 exports · llamantes: 9 de app, 5 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `esContextoDePuerto` | reexport de @/lib/workouts/tope-continuo | *sin documentar* | 3 | 1 | 0 |
| `REPETICIONES_MAXIMAS` | const | Doctrina §2.2: «&lt;30 repeticiones SIEMPRE». | 4 | 1 | 0 |
| `PISCINA_M` · | const | La longitud de piscina con la que se mide el «múltiplo de». | 0 | 0 | 0 |
| `RECUPERACION_ENTRE_SERIES_MAXIMA` · | const | ⚠️ PARÁMETRO — la `R=` entre series no pasa de 2 veces el trabajo de UNA serie (validación del 16-oct: `3x(5' PZ4 r=2'PZ2)R=20'` pasaba). | 0 | 0 | 0 |
| `OpcionesDeLey` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `claveDeTramoSeguido` | función | La clave de `tramoMasLargo` para el tramo SEGUIDO de una zona. | 1 | 1 | 0 |
| `tramoSeguido` | función | El tramo seguido más largo de la zona de la celda (las piezas sin descanso entre ellas, juntas), con su unidad; `null` si no se mide. La MISMA medida con la que la ley lo juzga: quien anota su tramo (`contextoDeCelda`) la usa. | 1 | 0 | 0 |
| `GrupoDeUnaSola` · | interfaz | Un `Nx(…)` cuyo paréntesis envuelve UNA sola repetición. | 0 | 0 | 0 |
| `gruposDeUnaSola` · | función | Los `Nx(…)` cuyo paréntesis envuelve UNA sola repetición (sin `+` ni otro `Mx` dentro), con N > 1 (`1x(…)` ya lo caza la ley de la estructura), y cómo se escriben sin paréntesis: con `r=` dentro, `Nx&lt;dentro>` y la `R=` de fuera se cae (era… | 0 | 0 | 0 |
| `sinParentesisDeUnaSola` | función | El texto con cada `Nx(una sola)` escrito sin paréntesis (`gruposDeUnaSola`). | 1 | 1 | 0 |
| `violacionesDeLaNotacion` | función | La violación literal de cada `Nx(una sola)`, con cómo escribirlo, para el reintento. | 1 | 0 | 0 |
| `descansosSeguidosArriba` | función | Dos descansos seguidos en el PRIMER nivel (fuera de todo grupo), o `null`: · `colgando` — una serie que acaba en su `r=` y detrás una `R=` con la que no viene nada más (`4x8' PZ4 r=2' PZ2 R=2' PZ1`, 16-oct): esa `R=` no separa ningún esfue… | 1 | 2 | 0 |
| `tramosSobreElTope` | función | Los tramos por encima de su tope (la parte de la ley que mira el tramo continuo). Cada pieza que no es Z1, contra el tope de su zona o su pieza más larga de esa zona; y la zona de la celda, según `medida`: · `"seguido"` (la ley): su tramo… | 1 | 1 | 0 |
| `violacionesDeLeyDura` | función | Las violaciones de la ley dura, en palabras suyas. `[]` = la cumple. `zonaDeCelda` es la zona pedida (la del trabajo). | 3 | 4 | 0 |

#### `lib/workouts/marco-compuesto.ts`

marco-compuesto.ts — EL MARCO DE UNA SESIÓN DE BIBLIOTECA, compuesto UNA vez: lo que va antes y después de la principal, y lo que cuenta. Puro.

<sub>306 líneas · 7 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SerieDePieza` | interfaz | Una serie de una pieza (`session_segments`), venga de donde venga la lectura. | 3 | 1 | 0 |
| `EntradaDelMarcoCompuesto` | interfaz | *sin documentar* | 0 | 1 | 0 |
| `ParteDelMarco` · | interfaz | Una parte del marco, lista para contar. | 0 | 0 | 0 |
| `MarcoCompuesto` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `componerElMarco` | función | Compone el marco de una sesión de biblioteca sin marco aceptado. | 2 | 1 | 0 |
| `tssDeLasPartes` | función | El TSS de unas partes del marco: la suma de las de cada una (la fórmula es aditiva). | 1 | 1 | 0 |
| `partesDeLasLineas` | función | Unas líneas sueltas (las de un marco aceptado) como partes. | 1 | 1 | 0 |

#### `lib/workouts/marco-del-entreno.ts`

marco-del-entreno.ts — EL MARCO DE UN ENTRENO ESCRITO: calentamiento, recuperaciones entre series (si no están escritas) y vuelta a la calma, PROPUESTO cuando lo leído no llega a lo planificado, y editable. Puro.

<sub>616 líneas · 32 exports · llamantes: 6 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ZONA_DE_LA_RECUPERACION` · | const | ⚠️ PARÁMETRO — la zona de la recuperación entre series que se propone: su «r=…Z1». | 0 | 0 | 0 |
| `ZONA_DE_LA_VUELTA` · | const | ⚠️ PARÁMETRO — la zona de la vuelta a la calma (la de «Pide un entreno»: «10′ Z1»). | 0 | 0 | 0 |
| `GRANO_DEL_AJUSTE_S` · | const | ⚠️ PARÁMETRO — con qué grano se lleva la vuelta lo que quede para que la suma cuadre con lo planificado: 1′ fuera del agua, 50 m dentro. | 0 | 0 | 0 |
| `GRANO_DEL_AJUSTE_M` · | const | *sin documentar* | 0 | 0 | 0 |
| `ZonaDelMarco` | tipo | La zona de una fila: una zona, o el «progresivo» de su doctrina (Z1 → Z2). | 1 | 0 | 0 |
| `ZONA_DEL_CALENTAMIENTO` · | const | ⚠️ PARÁMETRO — el calentamiento que se propone: su progresivo, Z1 → Z2. | 0 | 0 | 0 |
| `Unidad` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `FilaDelMarco` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `RecuperacionDelMarco` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `MarcoDelEntreno` | interfaz | El marco como filas editables. | 1 | 0 | 0 |
| `PrincipalLeida` · | interfaz | Lo que el lector lee de la principal. | 0 | 0 | 0 |
| `unidadDe` · | función | *sin documentar* | 0 | 0 | 0 |
| `medidaDeLinea` | función | Lo que mide UNA línea del marco en la unidad, o null. Con el lector; y si no la lee, la forma «N′ Z1-Z2» que escribe «Pide un entreno» (el lector no lee las bandas): una línea guardada nunca deja de contar. | 1 | 1 | 0 |
| `medidaDeLineas` · | función | Lo que miden unas líneas (null si alguna no se mide). | 0 | 0 | 0 |
| `leerPrincipal` | función | Lo que el lector lee de la principal (`texto` = el cuerpo, sin la cabecera del Libre). | 2 | 1 | 0 |
| `ZONA_MAXIMA_DE_LO_SUAVE` · | const | ⚠️ PARÁMETRO — la zona más alta de una pieza suave (calentamiento o vuelta escritos). | 0 | 0 | 0 |
| `tiempoEnSuNotacion` · | función | 600 → «10′», 90 → «1′30″», 45 → «45″». | 0 | 0 | 0 |
| `lineaDeFila` | función | Una fila → su línea: «10′ progresivo Z1 a Z2», «10′ Z1», «400 progresivo Z1 a Z2». | 0 | 1 | 0 |
| `lineaDeRecuperacion` · | función | La recuperación → su marca: «r=4′ Z1», «r=100 Z1». | 0 | 0 | 0 |
| `filaDeLinea` | función | Una línea guardada → su fila, si es UNA pieza que se mide (si no, `null`: se respeta tal cual). | 0 | 1 | 0 |
| `recuperacionDeLinea` | función | La marca de recuperación guardada → la recuperación, o null. | 1 | 0 | 0 |
| `principalConRecuperacion` | función | La principal con la recuperación del marco escrita detrás de cada serie que no la tiene: «4x22' faciles» + «r=4′ Z1» → «4x22' faciles r=4′ Z1». Se comprueba con el lector (lo nuevo mide lo de antes + una recuperación por repetición); si no… | 0 | 1 | 0 |
| `principalConMarco` | función | La principal con el marco guardado: su recuperación, si la lleva. | 3 | 1 | 0 |
| `sesionEnteraConMarco` | función | La sesión entera en texto, una parte por línea: la cabecera del Libre si la tiene («Ciclismo · …»), lo de antes, la principal con su recuperación y lo de después. Lo que enseña la ficha del entreno (`assignment-detail-sheet.tsx`). | 1 | 1 | 0 |
| `marcoDeLoGuardado` | función | Lo guardado → las filas del editor. | 1 | 1 | 0 |
| `marcoAGuardar` | función | Las filas → lo que se guarda (`marco_editado`). | 1 | 2 | 0 |
| `MARCO_VACIO` | const | El marco vacío: «sin marco», decidido por él. | 1 | 1 | 0 |
| `totalConMarco` | función | Lo que mide el entreno con su marco: la principal (con la recuperación) + lo de antes + lo de después. null si la principal no se mide. | 1 | 1 | 0 |
| `totalConMarcoGuardado` | función | Lo que mide el entreno con un marco GUARDADO (sus líneas, con el lector). | 0 | 1 | 0 |
| `leerCantidadDelMarco` | función | Lo tecleado en la casilla de una fila → su cantidad: fuera del agua, minutos («10», «1:30», «1'30», «1,5»); en el agua, metros («400»). `null` = vacío; `false` = no vale. | 1 | 1 | 0 |
| `cantidadEnTexto` | función | La cantidad de una fila como se teclea: «10», «1:30»; «400» en el agua. | 1 | 1 | 0 |
| `proponerMarco` | función | EL MARCO PROPUESTO para una principal escrita, o `null` si no falta nada (o no se puede medir: sin principal legible o sin lo planificado en su unidad). `planificado` = segundos en bici y carrera, metros en el agua. Lo que él ya escribió (… | 1 | 2 | 0 |

#### `lib/workouts/marco-editado-queries.ts`

marco-editado-queries.ts — GUARDAR el marco que él editó en «lo que se copia» (`lib/workouts/marco-editado.ts`) en la fila del atleta (`workout_assignments.marco_editado`) o en el hueco del grupo (`group_plan_slots.marco_editado`).

<sub>64 líneas · 7 exports · llamantes: 5 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SupabaseLike` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `COLUMNA_MARCO_EDITADO` | const | *sin documentar* | 2 | 0 | 0 |
| `MIGRACION_MARCO_EDITADO` · | const | *sin documentar* | 0 | 0 | 0 |
| `MENSAJE_MARCO_PENDIENTE` | const | *sin documentar* | 2 | 1 | 0 |
| `faltaElMarcoEditado` | función | ¿Este error es «no existe `marco_editado`»? | 4 | 0 | 0 |
| `MarcoGuardado` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `guardarMarcoEditado` | función | Guarda el marco en esa fila (nada si es `null`). | 1 | 1 | 0 |

#### `lib/workouts/marco-editado.ts`

marco-editado.ts — EL MARCO QUE ÉL EDITÓ de una sesión pedida: lo que va ANTES de la principal y lo que va DESPUÉS, una parte por línea, en su notación (17-oct: «poder editar TODO en ese mismo cuadro»). Puro.

<sub>116 líneas · 10 exports · llamantes: 25 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LINEAS_MAXIMAS_DEL_MARCO` · | const | ⚠️ PARÁMETRO — cuántas líneas caben a cada lado de la principal. | 0 | 0 | 0 |
| `LARGO_MAXIMO_DE_LINEA` · | const | ⚠️ PARÁMETRO — largo máximo de una línea del marco. | 0 | 0 | 0 |
| `marcoEditadoSchema` | const | *sin documentar* | 5 | 1 | 0 |
| `MarcoEditado` | tipo | *sin documentar* | 17 | 0 | 0 |
| `leerMarcoEditado` | función | Lo guardado (jsonb) → el marco, o `null` si no lo hay o no tiene la forma. | 2 | 1 | 0 |
| `lineasLimpias` | función | Las líneas de verdad: sin espacios de más y sin las vacías. | 4 | 0 | 0 |
| `mismasLineas` · | función | ¿Dicen lo mismo dos listas de líneas (espacios, vacías y comillas aparte)? | 0 | 0 | 0 |
| `mismoMarco` | función | ¿Es el mismo marco (o los dos ninguno)? | 2 | 1 | 0 |
| `marcoSiDifiere` | función | El marco que se GUARDA: el editado, limpio, solo si difiere del calculado (`null` = el calculado manda, como siempre). | 1 | 1 | 0 |
| `piezasDelMarco` | función | El marco como las dos piezas de lo que se copia: lo de antes ocupa el sitio del calentamiento y lo de después el de la vuelta a la calma (texto, una parte por línea); `null` donde no hay nada. | 3 | 1 | 0 |

#### `lib/workouts/material-de-sesion.ts`

material-de-sesion.ts — EL MATERIAL QUE PIDE UNA SESIÓN ENTERA, con lo que se hace con cada uno: «Pull 800 m · Palas 800 m · Tubo 800 m · Aletas 800 m» (25-oct-2026: «una línea con el material que va a necesitar […] sumando el total de todo»).

<sub>87 líneas · 3 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MaterialDeSesion` | interfaz | Un material de la sesión y lo que se hace con él. | 1 | 0 | 0 |
| `NOMBRE_DE_MATERIAL` | const | El nombre de cada material, como lo dice él (`snorkel` es su «tubo»; `pull_buoy`, su `BR`). | 1 | 0 | 0 |
| `materialDeSesion` | función | El material de todos los pasos, sin repetir, con su volumen. Vacío si no lleva ninguno. | 1 | 1 | 0 |

#### `lib/workouts/medida-corta.ts`

medida-corta.ts — LO QUE MIDE UNA SESIÓN en la cabecera de su tarjeta de vista previa («45′», «1h30′», «2400 m», «12,5 km»), como en las tarjetas del calendario: los metros de un nado, el tiempo de lo demás y, si no se dice ninguno (un peldaño de la biblioteca no trae ni minutos ni metros pedidos), el total que se lee de su propio texto, solo si se lee entero (`entrenoPorBloques`). La usan `compo…

<sub>30 líneas · 1 export · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `medidaCorta` | función | *sin documentar* | 3 | 1 | 0 |

#### `lib/workouts/medida-de-tarjeta.ts`

medida-de-tarjeta.ts — LA MEDIDA de arriba a la derecha de la tarjeta de una sesión en la semana («3000 m», «1h 10'»). UNA regla para las dos semanas: la del grupo (`tarjetaDeHueco`, lib/grupos/semana-del-grupo.ts) y la del atleta (`components/periodization/assignment-card.tsx`).

<sub>63 líneas · 2 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `metrosDelNado` | función | Los metros de un NADO por la regla de la tarjeta: la distancia del plan, si no la del bloque, si no la que mide el lector en su texto; solo los creíbles (`MEDIDA_MINIMA_CREIBLE_M`). null = no se mide en metros. | 1 | 0 | 0 |
| `medidaDeTarjeta` | función | *sin documentar* | 2 | 1 | 0 |

#### `lib/workouts/medida-escrita.ts`

medida-escrita.ts — LA DURACIÓN Y LA DISTANCIA que el entrenador ESCRIBE a mano en los modales del entreno (el del hueco del grupo y el del atleta), como en TrainingPeaks: «1:15:00», «1:15» o «75» (minutos); «8,74» km en bici y carrera, metros en natación. Leer lo escrito y volver a escribirlo. PURO.

<sub>63 líneas · 5 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `relojLargo` | función | `4500` → «1:15:00» (siempre con horas, como TrainingPeaks). PURA. | 3 | 1 | 0 |
| `leerDuracion` | función | Lo que escribe en «Duración» a segundos: «1:15:00», «1:15» (h:mm), «75» (minutos), «1h30». Vacío → null; lo que no se entiende → `false`. PURA. | 3 | 1 | 0 |
| `unidadDeDistancia` | función | En qué se escribe la distancia: metros en natación, kilómetros en lo demás. PURA. | 3 | 0 | 0 |
| `distanciaEnTexto` | función | `8740` → «8,74» (km) o «2000» (m). PURA. | 3 | 1 | 0 |
| `leerDistancia` | función | Lo escrito en «Distancia» (en su unidad) a metros. Vacío → null; lo que no se entiende → `false`. PURA. | 3 | 1 | 0 |

#### `lib/workouts/operadores.ts`

LOS OPERADORES — cambiar NÚMEROS de una pieza o de una serie de SU texto, escritos como él los escribe, y nada más.

<sub>359 líneas · 17 exports · llamantes: 9 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `Operador` | tipo | *sin documentar* | 4 | 0 | 0 |
| `Mecanica` | tipo | La FAMILIA de un operador, que es lo que se cuenta en sus transiciones (P1) y lo que ordena «cuál va en la casilla»: (a) quitar/poner repeticiones o vueltas · (b) bajar/subir dosis · diagonal (trocear/concentrar) · salida · recuperación ·… | 2 | 0 | 0 |
| `FichaDeOperador` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `OPERADORES` | const | *sin documentar* | 3 | 0 | 0 |
| `Aplicado` | interfaz | Lo que devuelve un operador: el texto nuevo, ya re-leído y comprobado. | 3 | 0 | 0 |
| `cambiarReps` | función | quitarRep / ponerRep: las `Nx` de una pieza pasan a `n`. | 4 | 1 | 0 |
| `cambiarRepsDeTodas` | función | quitarRep / ponerRep en VARIAS piezas a la vez, todas en el mismo sentido: su «(a)» del mismo escalón (`6x50Z6 … + 6x50Z5` → `5x50Z6 … + 5x50Z5`, natación·Z6·mantenimiento N10→N9). Es a la (a) lo que `bajarTodas` a la (b). | 1 | 1 | 0 |
| `cambiarVueltas` | función | quitarVuelta / ponerVuelta: el `N` de `Nx(…)` pasa a `n`. | 4 | 1 | 0 |
| `cambiarDosis` | función | bajarDosis / subirDosis: la dosis de UNA pieza pasa a `dosis`. Si la pieza lleva salida y la pieza nueva tiene la suya (`salida`), se cambia a la vez: es su «(b) + salida de esa pieza» (`4x100 C/1’45 → 4x75 C/1’30`). La salida la elige qui… | 5 | 1 | 0 |
| `DosisNueva` | interfaz | Lo que pide `cambiarDosisDeTodas` para una pieza. | 1 | 0 | 0 |
| `cambiarDosisDeTodas` | función | bajarTodas / subirTodas: varias piezas a la vez, todas en el mismo sentido. La pieza que no aparece en `nuevas` se queda como está (en `bajarTodas`, la que está en el tope de su columna). | 2 | 1 | 0 |
| `cambiarRepsYDosis` | función | trocear / concentrar: la pieza pasa a `n` repeticiones de `dosis`. Es su `2x14’→3x10’` y la escalera de carrera·Z4·N10 (6x4’→5x5’→4x7’→3x10’). El `n` y la `dosis` los decide quien llama (`ceil_grano(V/n')`). | 1 | 1 | 0 |
| `cambiarSalida` | función | abrirSalida / cerrarSalida: la salida de una pieza pasa a `salida` (la SUYA). | 1 | 1 | 0 |
| `cambiarRecuperacion` | función | masRecup / menosRecup: la `r=` EN TIEMPO de una pieza pasa a `segundos`. La `r=` en metros y la `R=` no se mueven nunca (§8.2): salen `fijo`. | 2 | 1 | 0 |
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

<sub>4190 líneas · 8 exports · llamantes: 104 de app, 52 de test, 4 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DisciplineCode` | tipo | *sin documentar* | 83 | 5 | 4 |
| `FlattenedNote` · | interfaz | Una FORMA que el parser no supo representar y guardó como algo más simple. | 0 | 0 | 0 |
| `ParseResult` | interfaz | *sin documentar* | 4 | 0 | 0 |
| `normalizeNotation` | función | El Excel de Borja mezcla comillas RECTAS y TIPOGRÁFICAS para minutos/segundos: minutos: `'` U+0027, `’` U+2019, `‘` U+2018, `′` U+2032 (prima) segundos: `"` U+0022, `”` U+201D, `“` U+201C, `″` U+2033 (doble prima) Aquí TODAS se colapsan a… | 4 | 0 | 0 |
| `quitarPuntoTrasSalida` | función | EL PUNTO QUE ÉL PONE DETRÁS DE LA SALIDA / DEL DESCANSO: `4x100/10". 75Z1-25DESC`, `4x200/20". 75Z1-25ESP`, `8x50/10". 1 Z1 - 1 PROG Z2`. Es puntuación de separación (en su corpus 19 de 191 sesiones de nado lo llevan) y el lector no la con… | 0 | 1 | 0 |
| `despegarPalabraDeSoltar` | función | LA PALABRA DE SOLTAR PEGADA AL TIEMPO (bici y carrera, TrainingPeaks): `15'Z1 8x3'Z5/1'suave 8'Z1` y `6x20"Z7/1'40suave"`. Con espacio (`8x3'Z5/1' suave`) el lector ya los lee; pegados, el tramo entero iba a notas y la sesión medía 23′ de… | 0 | 1 | 0 |
| `normalizarRespiracionSuelta` | función | *sin documentar* | 0 | 1 | 0 |
| `parseWorkoutDescription` | función | *sin documentar* | 54 | 51 | 4 |

#### `lib/workouts/piscina.ts`

piscina.ts — LA PISCINA DE 50 sobre una ESTRUCTURA de natación. Puro.

<sub>71 líneas · 3 exports · llamantes: 2 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `distanciasDeLaEstructura` | función | Las distancias de trabajo (no los descansos) de una estructura, desplegadas. | 0 | 2 | 0 |
| `violacionesDeLaPiscina` | función | Con PISCINA DE 50, cada distancia va de 50 en 50: `pasoDePiscina` dice 50 solo si TODAS lo son. Con 25 (o sin piscina) no añade nada. | 1 | 1 | 0 |
| `alinearEstructuraAPiscina` | función | Lleva cada distancia a múltiplo de 50 (la más cercana, nunca menos de un largo). Devuelve pasos NUEVOS y las parejas `[antes, después]` que movió. Con piscina distinta de 50 devuelve los mismos pasos y nada movido. | 1 | 1 | 0 |

#### `lib/workouts/piso-descanso.ts`

EL PISO DE DESCANSO DE UNA CELDA, aplicado a composiciones. Módulo HOJA.

<sub>140 líneas · 5 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `pisoDescansoDeCelda` | función | Piso de descanso (s) de una celda del catálogo. **Única entrada** de todo el catálogo a este parámetro: delega en `zoneRestFloorSeconds` (`lib/ai/swim/session-validity.ts`), que es donde vive la tabla y donde el entrenador la calibra. | 2 | 1 | 0 |
| `DescansoBajoPiso` · | interfaz | Una parte cuyo recupero explícito cae por debajo del piso de su zona. | 0 | 0 | 0 |
| `partesBajoPiso` | función | Las partes de una composición cuyo recupero EXPLÍCITO queda por debajo de `piso`. | 0 | 1 | 0 |
| `SalidasBajoPiso` · | interfaz | El resultado de pasar el piso por las SALIDAS (`c/…`) de una composición. | 0 | 0 | 0 |
| `salidasBajoPiso` | función | Pasa el piso de la zona por las SALIDAS de una composición. | 1 | 1 | 0 |

#### `lib/workouts/progression.ts`

Funciones PURAS de progresión sobre la estructura de un entreno (`WorkoutStructure`). Aplican sobrecarga progresiva de forma inmutable: "+1 repetición la semana que viene", subir zona, alargar duración, escalar distancia, reducir recuperación...

<sub>311 líneas · 7 exports · llamantes: 32 de app, 17 de test, 3 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `addReps` | función | Suma `delta` repeticiones a los `repeat`. - `target = "outermost"` (por defecto): solo los `repeat` de primer nivel. - `target = "all"`: todos los `repeat` del árbol (recursivo). | 1 | 2 | 0 |
| `scaleDuration` | función | Escala todas las duraciones (`duration_s`) del árbol por `factor` (1.1 = +10%). Redondea a segundos enteros. También escala `send_off_s` (salida cada, natación) para mantener la coherencia del bloque. | 1 | 1 | 0 |
| `scaleDistance` | función | Escala todas las distancias (`distance_m`) del árbol por `factor` y redondea al múltiplo `roundTo` más cercano (por defecto 25 m — sensato en natación; usa 100 para carrera/ciclismo). | 1 | 1 | 0 |
| `shiftZone` | función | Sube/baja todas las zonas del árbol `delta` niveles (Z4 +1 → Z5), con clamp en [Z1, Z8]. Afecta a `target`, `ramp_from` y `ramp_to`. Si un target no tiene zona en formato "ZN" (p.ej. solo `modifier`), se deja igual. | 1 | 2 | 0 |
| `reduceRest` | función | Reduce la recuperación (pasos `rest`) por un factor multiplicativo y/o restando segundos fijos, con un mínimo de seguridad. | 1 | 2 | 0 |
| `WorkloadSummary` | interfaz | Resumen de carga total de un entreno, expandiendo los `repeat` (reps × suma de children). Útil para comparar progresión semana a semana (E7) y para sanity-checks. | 3 | 0 | 0 |
| `summarizeWorkload` | función | *sin documentar* | 32 | 16 | 3 |

#### `lib/workouts/prosa.ts`

LA PROSA DEL ENTRENADOR, reescrita a su notación (revisión de intervals.icu, 20-dic-2026, `docs/intervals-revision-2026-12.md` P0-1). PURO.

<sub>77 líneas · 2 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `sinPuntoDeMiles` | función | `2.000` → `2000` cuando es un punto de miles: 1–3 cifras, punto, exactamente tres cifras y nada numérico detrás, y no son kilómetros (`2.500 km` puede ser 2,5 km escrito con punto). | 1 | 1 | 0 |
| `reescribirProsa` | función | *sin documentar* | 1 | 1 | 0 |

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

<sub>505 líneas · 14 exports · llamantes: 3 de app, 2 de test, 0 de script · importado dinámicamente</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `REPERTORIO_DE_DESCANSO_M` | const | SU LISTA DE DESCANSOS DE NATACIÓN, en metros. **Su decisión, literal:** *«Que elija de tu lista {50, 100, 200}»*. | 0 | 1 | 0 |
| `HORQUILLA_ENTRE_BLOQUES_M` · | const | SUS EXTREMOS DE `R=` ENTRE BLOQUES EN NATACIÓN, en metros y POR ZONA. | 0 | 0 | 0 |
| `HORQUILLA_ENTRE_BLOQUES_S` · | const | SUS EXTREMOS DE `R=` ENTRE BLOQUES EN TIEMPO, por zona — carrera y ciclismo. | 0 | 0 | 0 |
| `HorquillaDeDescanso` · | interfaz | El suelo y el techo de una zona, con la población de la que salen. | 0 | 0 | 0 |
| `N_MINIMO_DE_HORQUILLA` · | const | CUÁNTAS MARCAS SUYAS HACEN FALTA para acotar una zona. | 0 | 0 | 0 |
| `HORQUILLA_DE_DESCANSO_S` · | const | SUS EXTREMOS POR ZONA, en segundos — carrera y ciclismo. | 0 | 0 | 0 |
| `CorteDePieza` · | interfaz | EL CORTE DE PIEZA: dónde una zona deja de tener UNA horquilla y pasa a tener DOS, según lo larga que sea la pieza. | 0 | 0 | 0 |
| `CORTE_DE_PIEZA_S` · | const | *sin documentar* | 0 | 0 | 0 |
| `corteDePieza` · | función | EL CORTE DE UNA CELDA, o `null` donde esa coordenada no tiene ninguno. | 0 | 0 | 0 |
| `horquillaDeDescanso` | función | LA HORQUILLA DE UNA CELDA, o `null` cuando esa zona no tiene corpus con el que acotarla. `null` significa «no se acota», nunca «se acota a cero». | 1 | 1 | 0 |
| `repertorioDeDescansoM` | función | SU LISTA DE DESCANSOS EN METROS para una celda, o `null` donde no la hay. | 1 | 0 | 0 |
| `delRepertorio` | función | EL VALOR DE LA LISTA MÁS CERCANO A `valor`. Nunca devuelve nada de fuera. | 1 | 0 | 0 |
| `AcotadoDeDescanso` · | interfaz | LA RECUPERACIÓN ACOTADA A LO QUE ÉL ESCRIBE, por unidad. | 0 | 0 | 0 |
| `acotadoDeDescanso` | función | EL ACOTADO DE UNA CELDA, listo para pasárselo a `buildCellMatrixSkeleton`. | 2 | 0 | 0 |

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

<sub>712 líneas · 21 exports · llamantes: 11 de app, 1 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `RolSegmento` | tipo | El papel de un trozo dentro de la sesión. | 4 | 1 | 0 |
| `ROLE_LABEL_PREFIX` | const | Etiqueta de rol al inicio de la línea ("Calentamiento:", "Main set:"). Sin dígitos a propósito: un send-off escrito con dos puntos ("8x100 c/1:40") no puede confundirse con una etiqueta y perder medio set. | 3 | 0 | 0 |
| `ETIQUETA_ROL` | const | Cómo se le dice a cada papel EN PANTALLA. En su idioma, nunca el código. | 4 | 1 | 0 |
| `Isla` · | interfaz | Una isla: un trozo de la descripción, con su sitio exacto en el original. | 0 | 0 | 0 |
| `FormaSesion` | tipo | La forma que tiene la sesión, una vez clasificada. | 1 | 0 | 0 |
| `SesionClasificada` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `TramoSesion` · | interfaz | Un tramo de islas contiguas del mismo papel, ya unido. | 0 | 0 | 0 |
| `norm` | función | Comillas tipográficas, `×`, espacio duro y espacios repetidos. | 1 | 1 | 0 |
| `splitIslands` | función | *sin documentar* | 3 | 1 | 0 |
| `esEsfuerzoMaximo` | función | Un esfuerzo AL MÁXIMO escrito sin zona («ALL OUT», «al 100 %», «a tope», «a muerte», «máximo», «PMAX»): por encima de cualquier tope de zona aunque no diga cuál. Un «tope» SUELTO no lo es («FC tope 150», «tope Z2»: validador del 2-nov-2026… | 3 | 1 | 0 |
| `conEsfuerzoMaximoComo` | función | El texto con cada esfuerzo máximo escrito («ALL OUT», «a tope»…) cambiado por `por` (los progresivos de un traslado a carrera). | 1 | 0 | 0 |
| `zonesIn` · | función | *sin documentar* | 0 | 0 | 0 |
| `maxZone` | función | *sin documentar* | 1 | 1 | 1 |
| `TrozoTiempo` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `timePieces` · | función | Trozos de tiempo de una isla, con los multiplicadores ENCADENADOS resueltos ("3x 4x20\"" = 12 repeticiones de 20"). Ignora los descansos ("/2'", "R'=3'"). | 0 | 0 | 0 |
| `VolumenEstimado` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `estimateVolume` | función | `{ unidad, cantidad }` — INTERPRETACIÓN, se guarda aparte del literal. | 0 | 1 | 0 |
| `classifyUnits` | función | El algoritmo de anclado a los bordes, sobre UNIDADES cualesquiera. | 1 | 0 | 0 |
| `classifySession` | función | *sin documentar* | 1 | 1 | 0 |
| `mergeRuns` | función | Une islas contiguas del mismo rol en UN segmento, cortando del texto original. | 0 | 1 | 0 |
| `mainZoneOf` | función | *sin documentar* | 1 | 1 | 0 |

#### `lib/workouts/sesion-leida.ts`

LA SESIÓN LEÍDA — un entreno suyo con cada número localizado en su texto.

<sub>656 líneas · 20 exports · llamantes: 20 de app, 7 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CampoNumerico` · | tipo | El campo del árbol que mide un número. | 0 | 0 | 0 |
| `RolDeNumero` · | tipo | Qué es un número en SU entreno. - `veces` — las repeticiones de UNA pieza (`8x50`). - `vueltas` — las de un `Nx(…)` que envuelve una serie entera. - `dosis` — cuánto mide una pieza (`50`, `4’`, `3’30`). - `salida` — su `C/1’15`. - `recuper… | 0 | 0 | 0 |
| `Escritura` · | tipo | Cómo está ESCRITO el número (para volver a escribirlo igual). | 0 | 0 | 0 |
| `NumeroLeido` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `PapelDePieza` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `PiezaLeida` | interfaz | *sin documentar* | 8 | 0 | 0 |
| `SesionLeida` | interfaz | *sin documentar* | 6 | 0 | 0 |
| `escanearNumeros` | función | Números del texto. Léxico y deliberadamente generoso: lo que vea de más sale INERTE en el sondeo. Solo descarta lo que es seguro que no es una medida: dígitos pegados a una letra (zona `Z4`, `PZ5`, respiración `C3`, marcas `RT200`), porcen… | 1 | 0 | 0 |
| `escribirTiempo` | función | Un TIEMPO en su notación. Por debajo del minuto en segundos (`45"`); desde el minuto, `4’` o `3’30` — sin comillas detrás de los segundos salvo que el número que se sustituye ya las llevara (`2’45"`). El apóstrofo es el que él usó en ese n… | 2 | 1 | 0 |
| `escribirNumero` | función | El texto con que se escribe `valor` (en la unidad del CAMPO) en el sitio de `n`. | 1 | 0 | 0 |
| `CambioDeCampo` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `diferencias` | función | Qué campos numéricos cambian de `a` a `b`. `"forma"` si no tienen la misma forma (pasos, tipos, campos presentes); `"otro"` si cambia algo que no es un número (zona, nota, material, estilo, modificador). | 3 | 1 | 0 |
| `pasoEn` | función | El paso de una ruta (`"0.2.1"`). | 1 | 0 | 0 |
| `OpcionesDeLectura` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `volumenDeTrabajo` | función | Volumen de trabajo de una estructura (sin la recuperación activa). | 2 | 0 | 0 |
| `leerSesion` | función | Lee un texto suyo. `null` si el lector no saca estructura (`unparsed`). | 16 | 7 | 1 |
| `CambioPedido` | interfaz | *sin documentar* | 3 | 0 | 0 |
| `Reescrito` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `reescribir` | función | Cambia NÚMEROS en su texto y comprueba con el lector que solo ha cambiado lo pedido. `null` si: · se pide mover un número `fijo` (`R=`, `r=` en metros — §8.2); · un valor no se puede escribir como él lo escribe; · el texto nuevo no se lee,… | 3 | 1 | 0 |
| `normalizarTexto` | función | Su texto, para comparar: sin espacios, comillas unificadas, sin separador final. | 8 | 2 | 0 |

#### `lib/workouts/sesion-sin-texto.ts`

LA SESIÓN DE TRAININGPEAKS SIN TEXTO — un rodaje en Z1 por su duración.

<sub>135 líneas · 6 exports · llamantes: 3 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `NOTA_SESION_SIN_TEXTO` · | const | La nota que deja: de dónde sale el rodaje, que él no lo escribió así. | 0 | 0 | 0 |
| `notacionDeRodaje` · | función | La notación suya del mismo rodaje (`45'Z1`, `2h`→`120'Z1`), para quien necesite texto. | 0 | 0 | 0 |
| `rodajeDeSesionSinTexto` | función | *sin documentar* | 3 | 1 | 0 |
| `NOTA_NADO_LIBRE` | const | La nota del nado libre: de dónde sale, que él no lo escribió con dosis. | 0 | 1 | 0 |
| `nadoLibreDeSuDuracion` | función | `0W` / `open water` → aguas abiertas en Z1 de su duración; `variiaados` → contenido libre de su duración (sin zona: hereda la de la celda, como cualquier `variado`). Fuera del agua, con más texto o sin duración: null. | 3 | 1 | 0 |
| `sesionPorSuDuracion` | función | La primera regla «por su duración» que aplique: rodaje sin texto o nado libre. | 0 | 1 | 0 |

#### `lib/workouts/session-zone-split.ts`

REPARTO POR ZONA de un entreno estructurado (`WorkoutStructure`).

<sub>196 líneas · 4 exports · llamantes: 8 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `RAMP_SPLIT_FRACTION` | const | CONVENCIÓN DE DOSIS DE RAMPA (elegida aquí, documentada para el resto del motor — `summarizeWorkload` en `progression.ts` la reusa): | 1 | 0 | 0 |
| `ZoneSplitUnit` | tipo | Unidad en la que está expresado el reparto de una structure. | 1 | 0 | 0 |
| `SessionZoneSplit` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `sessionZoneSplit` | función | Reparte la DOSIS de un entreno estructurado por zona. | 7 | 2 | 0 |

#### `lib/workouts/stringify.ts`

Stringify PURO: `WorkoutStructure` → texto en la notación de Borja.

<sub>379 líneas · 2 exports · llamantes: 23 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DisciplineCode` | tipo | *sin documentar* | 14 | 0 | 0 |
| `stringifyStructure` | función | *sin documentar* | 11 | 2 | 0 |

#### `lib/workouts/structure-loss.ts`

¿Guardar esta estructura DESTRUIRÍA lo que ya había guardado?

<sub>478 líneas · 7 exports · llamantes: 3 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MedidaEstructura` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `medirEstructura` | función | Mide una estructura. `null`/vacía mide cero en todo — que es exactamente lo que hace falta: si la nueva es `null`, la pérdida es TODO lo que había. | 0 | 1 | 0 |
| `PerdidaEstructura` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `perdidaAlGuardar` | función | ¿Pasar de `antes` a `despues` PIERDE contenido? | 3 | 1 | 0 |
| `DesfaseNotacion` · | interfaz | ¿Van a quedar juntos un texto y una estructura que dicen CANTIDADES DISTINTAS? | 0 | 0 | 0 |
| `desfaseNotacion` | función | *sin documentar* | 0 | 1 | 0 |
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

<sub>387 líneas · 25 exports · llamantes: 122 de app, 65 de test, 9 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `STRUCTURE_STATUSES` | const | Valores válidos de `workouts.structure_status`. - `parsed` — parseado por completo desde la descripción (regex o LLM). - `partial` — parseado parcialmente; quedan partes en `note`/sanity-check falló. - `manual` — construido / editado a man… | 0 | 1 | 0 |
| `StructureStatus` | tipo | *sin documentar* | 5 | 0 | 0 |
| `structureStatusSchema` ⚠️ | const | *sin documentar* | 0 | 0 | 0 |
| `targetSchema` · | const | Objetivo de intensidad de un paso. - `zone` — código de zona "Z1".."Z8" (intensidad principal). - `pct_low` — % del umbral (límite inferior). Lo rellena más tarde la fase de progresión/zonas; opcional en el parseo inicial. - `pct_high` — %… | 0 | 0 | 0 |
| `Target` | tipo | *sin documentar* | 10 | 0 | 0 |
| `progressionSchema` · | const | `4x50/10" PROG 1-4`, `6x50/10" prog 1-3`. | 0 | 0 | 0 |
| `StepProgression` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SWIM_STROKES` | const | Estilo de nado de un paso (solo natación). Es el principal eje de variedad de los entrenos de natación. Opcional: los entrenos antiguos / de otras disciplinas no lo llevan. - `crol` — crol / estilo libre (front crawl). - `espalda` — espald… | 6 | 1 | 0 |
| `SwimStroke` | tipo | *sin documentar* | 10 | 0 | 0 |
| `swimStrokeSchema` · | const | *sin documentar* | 0 | 0 | 0 |
| `SWIM_MODES` | const | Modo de ejecución de un paso de natación. Permite distinguir nado completo de trabajo segmentado (patada/brazada) o técnico, que es otra fuente de variedad clásica en natación. - `nado` — nado completo (por defecto si se omite). - `patada`… | 5 | 1 | 0 |
| `SwimMode` | tipo | *sin documentar* | 11 | 0 | 0 |
| `swimModeSchema` · | const | *sin documentar* | 0 | 0 | 0 |
| `SWIM_EQUIPMENT` | const | Material de natación de un paso. Es una lista porque suelen combinarse (p.ej. `palas` + `pull_buoy`). Opcional. | 6 | 1 | 0 |
| `SwimEquipment` | tipo | *sin documentar* | 19 | 2 | 0 |
| `swimEquipmentSchema` · | const | *sin documentar* | 0 | 0 | 0 |
| `STEP_TYPES` | const | Tipo de paso: - `repeat` — bloque repetido N veces sobre `children` (anidamiento). - `interval` — esfuerzo (distancia XOR duración) con `target`. - `rest` — descanso/recuperación (distancia XOR duración). - `ramp` — rampa de intensidad de… | 0 | 1 | 0 |
| `StepType` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `stepTypeSchema` · | const | *sin documentar* | 0 | 0 | 0 |
| `Step` | interfaz | Nodo del árbol de pasos. La forma base es laxa (todos los campos opcionales salvo `type`); la coherencia entre `type` y los campos requeridos se valida en `.superRefine` para poder dar mensajes de error precisos y soportar la recursión vía… | 70 | 25 | 3 |
| `stepSchema` · | const | *sin documentar* | 0 | 0 | 0 |
| `WorkoutStructure` | interfaz | Estructura completa de un entreno: lista ordenada de pasos de primer nivel. `version` permite migrar el formato del JSON en el futuro sin ambigüedad. | 90 | 52 | 7 |
| `workoutStructureSchema` | const | *sin documentar* | 3 | 2 | 0 |
| `isValidStructure` | función | Type guard: ¿`value` es una `WorkoutStructure` válida? Usa `safeParse` para no lanzar. Útil al leer `structure jsonb` de la DB (que es `unknown`). | 36 | 10 | 4 |
| `emptyStructure` | función | Estructura vacía válida (sin pasos). Punto de partida para el editor. | 1 | 1 | 0 |

#### `lib/workouts/tope-continuo.ts`

tope-continuo.ts — el tope de TRAMO CONTINUO por disciplina y zona (ley dura §2.1 de su doctrina de escalera, y la Z1 por función de `doctrina-z1.ts`), y la detección de contexto de puerto que lo cambia en bici Z4.

<sub>204 líneas · 5 exports · llamantes: 7 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TOPE_Z4_BICI_LLANO_S` | const | Tope de tramo continuo por disciplina×zona (doctrina §2.1, techos observados). `sClimb` es el tope alternativo en contexto de puerto/cuesta (solo bici Z4: "60' en puerto / 2' en llano — el contexto manda"), detectado vía `hasClimbContext`… | 0 | 1 | 0 |
| `esContextoDePuerto` | función | ¿Un texto habla de puerto o cuesta? EL ÚNICO test de puerto: lo usan `hasClimbContext` (sobre el `modifier` de cada paso) y la ley dura (`ley-dura.ts`, que lo reexporta) sobre el contexto escrito aparte. Antes eran dos expresiones y la de… | 1 | 1 | 0 |
| `hasClimbContext` | función | ¿Algún paso lleva un `modifier` de puerto/cuesta? (doctrina §2.1, bici Z4). | 3 | 0 | 0 |
| `TopeContinuo` | interfaz | El tope de tramo continuo de una zona, con la fuente que lo respalda. | 2 | 0 | 0 |
| `continuousCapFor` | función | EL LECTOR LIMPIO DE `CONTINUOUS_CAP` — el único, y ahora exportado. | 6 | 0 | 0 |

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
| `SUFIJO_OBJETIVO_CONFIRMADO` | const | Los sufijos de objetivo CONFIRMADOS. Nada más entra aquí sin evidencia. | 0 | 1 | 0 |
| `normalizarSufijo` | función | Mayúsculas y sin separadores: `D.A` → `DA`, `D-AR` → `DAR`. | 2 | 1 | 0 |
| `leerCoordenadaDelTitulo` | función | `10N.TOP-Z6.D.A` → nivel 10, peldaño 10, Z6, objetivo `desarrollo_activar`. | 1 | 1 | 1 |

#### `lib/workouts/tp-zip.ts`

ABRIR EL ZIP DE "EXPORT DATA" DE TRAININGPEAKS.

<sub>317 líneas · 12 exports · llamantes: 3 de app, 1 de test, 2 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ZipIlegible` | clase | Lo que un ZIP ilegible cuenta de sí mismo. Nunca «no hay datos». | 2 | 1 | 0 |
| `TextoNoEsUtf8` | clase | Un fichero que no está en UTF-8. Se para y se dice; no se adivina. | 2 | 1 | 0 |
| `decodificarUtf8` | función | Bytes → texto, y **si no son UTF-8 se PARA**. | 2 | 1 | 0 |
| `pareceZip` | función | ¿Estos bytes empiezan por la firma de un ZIP? | 3 | 1 | 0 |
| `esGzip` | función | ¿Estos bytes son un gzip (un `.fit.gz`, p. ej.)? | 1 | 0 | 1 |
| `descomprimirGzip` | función | Un gzip → sus bytes. Lanza `ZipIlegible` si no se puede. | 1 | 0 | 1 |
| `EntradaDeZip` | interfaz | Un fichero de dentro del ZIP, tal como lo dice su índice. | 1 | 0 | 1 |
| `ZipAbierto` | interfaz | Un ZIP abierto: su índice y cómo sacar cada fichero. | 1 | 0 | 1 |
| `abrirZip` | función | Abre un ZIP: lee su índice (el directorio central) y deja sacar cada fichero cuando se pida. Lanza `ZipIlegible` con el motivo si no puede. | 1 | 0 | 1 |
| `elegirCsv` | función | Cuál es el CSV de resumen de entre los ficheros del ZIP: `workouts.csv` (el que baja «Export Data») o, si no está, el único CSV que haya. `null` si no hay ningún CSV. Con varios y ninguno que se llame así, se para y se dice (`ZipIlegible`)… | 1 | 0 | 0 |
| `sinCsv` | función | «Dentro del ZIP no hay ningún CSV. Lo que hay es: …» | 1 | 0 | 0 |
| `leerCsvDelZip` | función | Saca del ZIP el `workouts.csv` (o, si no está, el único CSV que haya). | 1 | 1 | 1 |

#### `lib/workouts/trainingpeaks-format.ts`

Formateo PURO de un entreno del modelo dual → texto pegable en TrainingPeaks.

<sub>563 líneas · 8 exports · llamantes: 14 de app, 4 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `DisciplineCode` | tipo | *sin documentar* | 10 | 1 | 0 |
| `structureToTrainingPeaksLaps` | función | Serializa la ESTRUCTURA (laps) de un entreno a texto pegable en TrainingPeaks. Una línea por paso de primer nivel. Cada línea es la notación clara del coach (`8x100 crol nado palas @ Z3 (85-98% CSS) c/1'40"`). En natación incluye estilo/mo… | 0 | 1 | 0 |
| `TrainingPeaksDual` | interfaz | Resultado dual de `workoutToTrainingPeaks`. | 8 | 0 | 0 |
| `workoutToTrainingPeaks` | función | Devuelve las DOS cadenas del modelo dual listas para copiar a TrainingPeaks: - `laps`: la estructura formateada (ver `structureToTrainingPeaksLaps`). - `description`: la prosa tal cual (con un saneado mínimo de espacios). | 3 | 2 | 0 |
| `PieceSegment` | interfaz | Un segmento de una pieza de calentamiento/vuelta a la calma tal y como vive en `session_segments`: o referencia un workout con su propia `structure`/ `description`, o trae solo su texto suelto (columna `custom_description` cuando `workout_… | 4 | 0 | 0 |
| `pieceToTrainingPeaks` | función | Resuelve los segmentos de una pieza de calentamiento/vuelta a la calma (`workout_sessions` con `piece_kind`) a un `TrainingPeaksDual`. | 3 | 2 | 0 |
| `composeTrainingPeaksSession` | función | Compone calentamiento + principal + vuelta a la calma en un ÚNICO texto pegable por sección (laps y descripción por separado — mismo contrato dual que el resto del módulo). Encargo del coach: *"la idea sería que se copiara con su calentami… | 3 | 1 | 0 |
| `describeTrainingPeaksScope` | función | Describe en prosa corta QUÉ va a copiar el botón, para su `title`/tooltip: "calentamiento + principal + vuelta a la calma", "calentamiento + principal", "principal + vuelta a la calma", o "el bloque principal" cuando el bloque no tiene nin… | 2 | 0 | 0 |

#### `lib/workouts/trasladar-sesion.ts`

trasladar-sesion.ts — SU MISMA SESIÓN DE TEXTO, en otra disciplina o recortada en la suya. Las dos opciones que la lesión le enseña para una sesión escrita a mano (Libres y huecos de texto del grupo); su decisión del 29-oct-2026: «que elija yo cada vez» (no hay una por defecto).

<sub>818 líneas · 18 exports · llamantes: 7 de app, 2 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PARAMETROS_DEL_TRASLADO` | const | *sin documentar* | 0 | 1 | 0 |
| `REGLAS_DEL_TRASLADO_Y_EL_RECORTE` | const | LAS REGLAS DEL TRASLADO Y EL RECORTE por lesión, de la investigación del 2-nov-2026 (`docs/investigacion/lesion-traslado-y-recorte.md` §5). TODAS son parámetros que el entrenador retoca; cada una lleva su fuente y su grado. Las leen `ajust… | 2 | 2 | 0 |
| `RitmoPorZona` | tipo | Segundos por unidad (s/km en carrera, s/100 m en natación) en una zona; null = no consta. | 1 | 0 | 0 |
| `RitmosDelAtleta` | tipo | Sus ritmos por disciplina (los que tienen metros). Ausente = sin dato: el de por defecto. | 4 | 0 | 0 |
| `ritmoDesdeZonas` | función | Su ritmo por zona desde sus zonas (`AthleteDisciplineZones.zones`, la cascada única): el punto medio de la banda. `null` = sin zonas. | 0 | 1 | 0 |
| `ritmosDeSusZonas` | función | Sus ritmos de carrera y natación desde sus zonas por disciplina (`zonasDelAtletaCon`). | 2 | 0 | 0 |
| `redondearTiempoEstimado` | función | Un tiempo estimado, redondeado como él lo escribiría: 5″ por debajo de 2′, 15″ hasta 10′, 30″ por encima. | 0 | 1 | 0 |
| `SesionTrasladada` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `trasladarSesion` | función | SU MISMA SESIÓN en `destino`. `null` = no se puede con garantías (no se lee, hay una cantidad que el lector no mide, o lo trasladado no se lee igual). | 1 | 1 | 0 |
| `SesionRecortada` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `duracionDelTexto` | función | Lo que dura SU TEXTO (con o sin cabecera), los metros con su ritmo en la zona de cada trozo o, sin dato, con el de partida. `null` = no se lee o no se mide. | 1 | 2 | 1 |
| `esTextoParcial` | función | Su texto solo dice la serie de una sesión más larga (`2x(6x10" ALL OUT)` en una bici de 86′): lo escrito dura menos de `fraccionDeUnTextoParcial` de la sesión. Entonces manda el tiempo de la sesión, no el del texto. | 1 | 1 | 1 |
| `tiempoPermitido` | función | Lo que permite la etapa: su fracción del volumen (en múltiplos de 5′) y su tope de duración; null = sin límite. | 1 | 0 | 0 |
| `cabeEnElTiempo` | función | Su texto recortado cabe en lo que permite la etapa (con la holgura del redondeo). `false` = ni recortado cabe: quien llama no lo enseña como si cupiera. | 1 | 0 | 0 |
| `recortarSesion` | función | LA MISMA DISCIPLINA, con el tope de zona, el factor y el tope de duración de su etapa. Un trozo AL MÁXIMO sin zona («ALL OUT», `esEsfuerzoMaximo`) pasa cualquier tope: se quita (no se puede bajar al tope), también en los bordes. Lo que aún… | 1 | 1 | 0 |
| `AjusteAlDestino` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ajustarAlDestino` | función | Su sesión YA TRASLADADA, con lo que manda en el destino y la investigación del 2-nov (`docs/investigacion/lesion-traslado-y-recorte.md` §5.1): · sus esprints máximos, si el destino es carrera, a progresivos (o fuera); · fuera lo que pasa d… | 1 | 1 | 0 |
| `partirEnBloques` | función | Su `tope_bloque`: cada tramo SUELTO más largo que `topeS` pasa a bloques de `topeS` (en minutos enteros) con `pausaS` entre ellos —`65'Z1` con 8′ → `8x8'Z1 r=1'`—; lo demás, igual. Devuelve el texto (el mismo si no hay nada que partir) o `… | 1 | 0 | 0 |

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

<sub>418 líneas · 17 exports · llamantes: 9 de app, 5 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SWIM_VOCAB` | const | SU diccionario, dictado por él. Hasta hoy `extractSwimMidProse` reconocía que estas palabras NO son una medida y las apartaba a `executionNotes` sin interpretarlas — se salvaban los metros, pero el CÓMO se nada acababa en un bolsón de text… | 6 | 0 | 0 |
| `SWIM_PALABRAS` | const | PALABRAS EN PROSA que significan lo mismo que una de sus siglas, solo para LEER (`parser.ts`, vía `vocabDeNado`). No van en `SWIM_VOCAB` a propósito: esa tabla es SU glosario de siglas y de ella salen la lista que se le da a la IA de natac… | 1 | 0 | 0 |
| `vocabDeNado` | función | Lo que dice una palabra de nado: su sigla o, si no, su palabra en prosa. | 1 | 0 | 0 |
| `SWIM_MARK_PATTERNS` | const | Marcas suyas que SÍ están traducidas pero que el modelo no tiene dónde guardar (no hay campo para "respiración cada 5" ni para "virajes muy largos"). Se reconocen para que no cuenten como texto sin entender, y se conservan literales en el… | 2 | 1 | 0 |
| `SWIM_PHRASES` | const | Marcas de VARIAS PALABRAS que sí caben en el modelo. Van antes que los tokens sueltos porque un token no puede ver a su vecino. | 3 | 0 | 0 |
| `SWIM_VARIADO_RE` | const | «VARIADO(S)» = CONTENIDO LIBRE. Dictado del entrenador, 2026-10-22, literal de la respuesta: *«lo que quiera el nadador; solo cuenta la zona y la distancia»*. En su corpus: `10x300 variados en Z1`, `9x300 variado`, `6x200/20"Z1 variado`. | 3 | 0 | 0 |
| `SWIM_VARIADO_NOTA` | const | *sin documentar* | 2 | 0 | 0 |
| `SWIM_AGUAS_ABIERTAS_RE` | const | «0W» / «OW» / «OPEN WATER» = AGUAS ABIERTAS. Dictado del entrenador, 2026-10-24: *«`0W`, `open water` […] sin más texto = nado libre de su duración: aguas abiertas suave (Z1) de la duración planificada»*. `0W` es su `OW` con un cero. Es CO… | 2 | 0 | 0 |
| `SWIM_AGUAS_ABIERTAS_NOTA` | const | *sin documentar* | 2 | 0 | 0 |
| `ClaseDeSigla` · | tipo | De qué clase es la sigla. Decide dónde puede entrar en un título. | 0 | 0 | 0 |
| `SiglaTraducida` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `GLOSARIO` | const | El glosario entero, ya traducido, ordenado por sigla. | 3 | 2 | 0 |
| `traduceSigla` | función | `AL` → aletas. `null` = no está traducida, y entonces NO se adivina. | 0 | 4 | 0 |
| `SIGLAS_TRADUCIDAS` | const | Las siglas que la app SÍ sabe traducir. Lo que no esté aquí se le pregunta. | 1 | 0 | 0 |
| `ClaseDeMarcaDeCarga` | tipo | De qué palanca de carga es una marca suya. | 1 | 0 | 0 |
| `MarcaDeCarga` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `MARCAS_DE_CARGA` | const | LAS MARCAS DE CARGA QUE EL LECTOR YA LEE. La respiración (`RESP C3-C5`) ya estaba arriba, en `SWIM_MARK_PATTERNS`, pero solo como patrón y comentario; el ritmo de una distancia (`RT200`) vive en el lector (`SWIM_RT_RE`, `parser.ts`); y el… | 1 | 1 | 0 |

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

<sub>866 líneas · 18 exports · llamantes: 17 de app, 6 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `STRENGTH_PATTERNS` | const | Patron de movimiento. Es el eje por el que se compone una sesion: se elige UN ejercicio por patron, no varios del mismo (dos sentadillas en la misma sesion es volumen redundante, no estimulo distinto). | 2 | 0 | 0 |
| `StrengthPattern` | tipo | *sin documentar* | 6 | 0 | 0 |
| `StrengthPriority` | tipo | Prioridad en el plan de triatlon. P1 — nucleo: lo que la doctrina nombra explicitamente. P2 — complemento habitual. P3 — accesorio/opcional; el motor no lo prescribe solo. | 2 | 0 | 0 |
| `STRENGTH_REGIMENS` | const | REGIMEN de prescripcion — cuatro, excluyentes. La decision de modelo mas importante del catalogo: dentro de una sesion la sentadilla va al 85% y la plancha no va a ningun %. Forzar un %1RM en todo obligaria a mentir en los accesorios. | 2 | 0 | 0 |
| `StrengthRegimen` | tipo | *sin documentar* | 4 | 0 | 0 |
| `STRENGTH_PHASES` | const | Fase de fuerza (`docs/metodologias/fuerza-resistencia.md`, tabla de fases). Distinta de `MotorPhase`: varias fases del plan mapean a la misma fase de fuerza. El mapeo vive en `session-plan.ts`. | 6 | 1 | 0 |
| `StrengthPhase` | tipo | *sin documentar* | 11 | 1 | 0 |
| `STRENGTH_PHASE_LABELS` | const | Etiquetas de coach para `STRENGTH_PHASES`. Términos ya usados en los comentarios de este fichero ("fuerza maxima" línea ~168, "adaptacion anatomica" en la nota de sentadilla goblet) — no son vocabulario nuevo, solo la primera vez que se mu… | 6 | 0 | 0 |
| `STRENGTH_EQUIPMENT` · | const | Material necesario. Vocabulario controlado y deliberadamente GRUESO: es el que habra que espejar en la ficha del atleta, donde hoy `EQUIPMENT_FLAGS` (lib/athletes/injuries.ts:183-194) no tiene NINGUN material de gimnasio. Sin saber si el a… | 0 | 0 | 0 |
| `StrengthEquipment` | tipo | *sin documentar* | 5 | 0 | 0 |
| `STRENGTH_PATTERN_LABELS` | const | Etiquetas de coach para `STRENGTH_PATTERNS` — usadas por la pantalla Biblioteca > Gimnasio (components/library/gym-catalog-view.tsx) para mostrar el patrón de cada ejercicio del catálogo. No existían antes de esa pantalla (el motor solo co… | 4 | 0 | 0 |
| `STRENGTH_REGIMEN_LABELS` | const | Etiquetas de coach para `STRENGTH_REGIMENS`. El régimen es del EJERCICIO (esta tabla), no de la prescripción — ver el comentario de `regimen` más arriba. Mismo vocabulario que ya usa `strength-actions.ts` en sus mensajes de validación, sol… | 1 | 0 | 0 |
| `StrengthExercise` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `STRENGTH_CATALOG` | const | El catalogo: 50 ejercicios (10 P1, 21 P2, 19 P3). Los 11 anadidos el 2026-10-18 (y los nombres «Sentadilla», «Press de banca», «Press de hombro», «Dominadas», «Remo dorsal», «Pasos profundos») salen del corpus de TrainingPeaks del entrenad… | 2 | 3 | 0 |
| `strengthExerciseByCode` | función | Ejercicio por `code`, o `undefined` si no existe. | 3 | 3 | 0 |
| `normalizeStrengthName` | función | Minusculas, sin tildes y con los espacios colapsados: «Press de Hombro» = «press de hombro». | 0 | 1 | 0 |
| `strengthExerciseByName` | función | Ejercicio por NOMBRE o ALIAS, tal y como lo escribe el entrenador («Dorsal remo», «paso profundo», «Press de Hombro»). Ignora mayusculas, tildes y espacios; `undefined` si no lo reconoce. | 0 | 1 | 0 |
| `strengthExercisesForPhase` | función | Ejercicios que sirven a una fase, opcionalmente filtrados por material disponible y prioridad maxima. | 1 | 1 | 0 |

#### `lib/strength/exercisedb.ts`

exercisedb.ts — Enlace de los ejercicios de gimnasio a su ficha de ExerciseDB.

<sub>178 líneas · 11 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MENCION_EXERCISEDB` | const | La atribución que pide la licencia. Una sola vez en la pantalla. | 1 | 0 | 0 |
| `ID_EXERCISEDB_RE` | const | Forma de un id de ExerciseDB (7 caracteres alfanuméricos). | 0 | 1 | 0 |
| `MusculoExerciseDb` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `MUSCULO_ES` | const | *sin documentar* | 0 | 1 | 0 |
| `MusculosDeLaFicha` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `MUSCULOS_POR_ID` | const | Músculos de cada ficha, por id de ExerciseDB. Copiados una vez (ver cabecera). | 0 | 1 | 0 |
| `urlDelGif` | función | *sin documentar* | 0 | 1 | 0 |
| `urlDeLaFicha` | función | *sin documentar* | 0 | 1 | 0 |
| `EnlaceExerciseDb` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `enlaceExerciseDb` | función | El enlace de un ejercicio del catálogo por su `code`, o `null` si no lo tiene. | 1 | 1 | 0 |
| `idsEnlazados` | función | Todos los ids enlazados desde el catálogo (sin repetir). | 0 | 1 | 0 |

#### `lib/strength/fuerza-escrita.ts`

fuerza-escrita.ts — LEER LA SESIÓN DE FUERZA tal como se escribe en un hueco o en un Libre («Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30» + «Trabajo acumulado: Cargada Press de banca Sentadillas…», el formato de `tituloDeDosisDeFuerza` y `describeStrengthSession`, y el de lo importado de TrainingPeaks, que llega SIN comas entre ejercicios) para pintarla como estructura: la dosis en una línea y los ejerc…

<sub>79 líneas · 2 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `FuerzaEscrita` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `leerFuerzaEscrita` | función | La sesión de fuerza de un texto; null si no es UNA dosis (sola en su línea) con, debajo, nada o su «Trabajo …: ejercicios». Nunca deja una palabra fuera: lo que no encaja entero no se lee, y se enseña el texto tal cual. PURA. | 2 | 1 | 0 |

#### `lib/strength/gym-screen.ts`

gym-screen.ts — La capa PURA de Biblioteca > Gimnasio.

<sub>721 líneas · 32 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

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

#### `lib/strength/plantillas-complementarias.ts`

plantillas-complementarias.ts — Las sesiones de fuerza «que no son la del titulo» que el entrenador manda de verdad.

<sub>175 líneas · 4 exports · llamantes: 3 de app, 2 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `STRENGTH_COMPLEMENTARY_KINDS` | const | *sin documentar* | 0 | 1 | 0 |
| `StrengthComplementaryKind` | tipo | *sin documentar* | 1 | 0 | 0 |
| `StrengthComplementarySession` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `buildComplementarySession` | función | Las cuatro, en su forma literal. | 2 | 2 | 0 |

#### `lib/strength/session-plan.ts`

session-plan.ts — De la FASE a los EJERCICIOS concretos de una sesion.

<sub>801 líneas · 18 exports · llamantes: 4 de app, 2 de test, 1 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `strengthPhaseForMotorPhase` | función | Mapeo de la meta-fase del motor a la fase de FUERZA (`fuerza-resistencia.md`, tabla "Fases de la fuerza y su mapeo"). | 1 | 1 | 0 |
| `STRENGTH_SESSION_FORMATS` · | const | Los dos FORMATOS del entrenador (corpus 2024-26), con la variante por pares: | 0 | 0 | 0 |
| `StrengthSessionFormat` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `STRENGTH_SLOTS` · | const | Los cinco HUECOS de su sesion tipo. Un hueco no es un patron: el empuje horizontal y el vertical son el mismo patron (`empuje`) y el entrenador pone los dos. | 0 | 0 | 0 |
| `StrengthSlot` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `STRENGTH_SLOT_VARIANTS` | const | Las variantes que EL usa en cada hueco, por orden de frecuencia en el corpus (cargada 32 sesiones, peso muerto 15, hip thrust 7…). La rotacion recorre esta lista; un code que no sirve a la fase o al material se salta. | 0 | 1 | 0 |
| `COACH_SLOTS` · | const | Su sesion tipo de 5 ejercicios, en su orden. | 0 | 0 | 0 |
| `strengthSessionFormat` | función | Formato de la sesion. AA siempre circuito y mantenimiento siempre acumulado (fijos de fase). En fuerza maxima y conversion manda el PELDANO (3x8 y 4x8 acumulado; 4x6 y 4x5 circuito, como en su historico) y, dentro del acumulado, una de cad… | 0 | 1 | 0 |
| `strengthPhaseLabel` | función | Etiqueta legible de una fase de fuerza (para titulos de sesion). | 1 | 1 | 0 |
| `StrengthPhaseShapeView` · | interfaz | PROYECCION de solo lectura de `PHASE_SHAPES`, para que una pantalla pueda ensenar lo que la fase PIDE — no solo lo que consigue llenar. | 0 | 0 | 0 |
| `strengthPhaseShape` | función | *sin documentar* | 1 | 1 | 0 |
| `StrengthSessionItem` | interfaz | Una linea de la sesion de fuerza. `pct1rm`, `reps` y `durationS` son MUTUAMENTE dependientes del regimen — ver `catalog.ts`, STRENGTH_REGIMENS. | 2 | 0 | 0 |
| `BuildStrengthSessionOpts` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `StrengthSessionPlan` · | interfaz | La sesion entera: ejercicios + formato + titulo y descripcion a SU manera. | 0 | 0 | 0 |
| `buildStrengthSession` | función | Construye la sesion de fuerza de una fase. | 1 | 1 | 1 |
| `buildStrengthSessionPlan` | función | *sin documentar* | 3 | 2 | 0 |
| `describeStrengthSession` | función | La DESCRIPCION a su manera — en su TrainingPeaks el titulo es la dosis y la descripcion la lista de ejercicios: | 0 | 1 | 0 |
| `formatStrengthItem` | función | Una linea en el formato del entrenador — la dosis va en el texto, como en su historico (`4 x 5 (10) ~80% 1RM. R:2m30`). | 1 | 2 | 0 |

### `components/library` — Pantallas

#### `components/library/avance-de-la-biblioteca.tsx`

*Sin docblock de cabecera.*

<sub>50 líneas · 4 exports · llamantes: 3 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `AvanceDeLaBiblioteca` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `AvanceProvider` | componente | *sin documentar* | 1 | 0 | 0 |
| `useAvanceDeLaBiblioteca` | función | *sin documentar* | 1 | 0 | 0 |
| `PublicarAvance` | componente | Lo monta el mapa con sus cifras; no pinta nada. | 1 | 0 | 0 |

#### `components/library/avisos-del-bloque.tsx`

Los avisos de un bloque: el PUNTO del mapa y el DETALLE de la pantalla del bloque (fase 7, 20-dic). Los dos leen `avisosDelBloque` (`lib/library/avisos-del-bloque.ts`), así que dicen lo mismo.

<sub>55 líneas · 2 exports · llamantes: 2 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `PuntoDeRevisar` | componente | El punto del mapa: solo si hay algo que revisar. La frase va en su etiqueta. | 1 | 0 | 0 |
| `AvisosDelBloque` | componente | El detalle dentro del bloque: cada aviso con su frase entera, en una línea. | 1 | 1 | 0 |

#### `components/library/bajar-el-nivel.tsx`

*Sin docblock de cabecera.*

<sub>236 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CoordenadaDeBajada` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `BajarElNivel` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/block-detail-structure-view.tsx`

Pretty-renders the `structure` jsonb of a workout_block.

<sub>190 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BlockDetailStructureView` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/block-ladder-view.tsx`

TUS PELDAÑOS — lo que el entrenador escribió, tal como lo escribió.

<sub>1184 líneas · 14 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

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

<sub>979 líneas · 4 exports · llamantes: 6 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `WarmupSeriesPreview` | reexport (barril) | REEXPORT DE COMPATIBILIDAD. El tipo se mudó a `components/library/warmup-series-list.tsx` junto con la vista que lo pinta, y la ficha del bloque lo importa DESDE AQUÍ. Se reexporta en vez de tocar su import para que la mudanza no obligue a… | 1 | 0 | 0 |
| `WarmupCooldownOption` | interfaz | *sin documentar* | 6 | 0 | 0 |
| `ScaledWarmupPreview` · | interfaz | Metraje/duración que se SIRVE realmente para este bloque, tras el escalado al tamaño del principal (`lib/library/warmup-cooldown-resolver.ts`) — vs. `original`, el de la pieza tal cual vive en el catálogo (la misma para los 10 niveles de l… | 0 | 0 | 0 |
| `BlockWarmupCooldownPicker` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/borrar-pieza-boton.tsx`

*Sin docblock de cabecera.*

<sub>111 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BorrarPiezaBoton` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/bulk-regenerate-client.tsx`

*Sin docblock de cabecera.*

<sub>829 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BulkRegenerateClient` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/catalog-map.tsx`

CatalogMap — el MAPA del catálogo: zona × objetivo, una pantalla, sin scroll.

<sub>494 líneas · 2 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `cellHref` · | función | *sin documentar* | 0 | 0 | 0 |
| `CatalogMap` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/catalog-sheet.tsx`

*Sin docblock de cabecera.*

<sub>2335 líneas · 1 export · llamantes: 1 de app, 3 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CatalogSheet` | componente | *sin documentar* | 1 | 3 | 0 |

#### `components/library/cell-levels-screen.tsx`

*Sin docblock de cabecera.*

<sub>661 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CellLevelsScreen` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/colgar-en-bloques-dialog.tsx`

*Sin docblock de cabecera.*

<sub>378 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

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

#### `components/library/copy-to-trainingpeaks.tsx`

*Sin docblock de cabecera.*

<sub>185 líneas · 1 export · llamantes: 4 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CopyToTrainingPeaks` | componente | Dos botones "Copiar para TrainingPeaks" del modelo dual de un entreno: - "Copiar bloques": la ESTRUCTURA (laps) formateada y pegable en el builder. - "Copiar descripción": la PROSA (drills, técnica, material) tal cual. | 4 | 1 | 0 |

#### `components/library/escribir-entreno-context.tsx`

*Sin docblock de cabecera.*

<sub>67 líneas · 2 exports · llamantes: 8 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `useEscribirEntreno` | función | `null` fuera de la biblioteca: quien lo use tiene que poder no pintar nada. | 7 | 0 | 0 |
| `EscribirEntrenoProvider` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/etiqueta-del-peldano.tsx`

La chapa de una etiqueta de peldaño (Tuyo · De la máquina · En uso · Bloqueado · Nuevo · No cabe · Este). Las palabras salen de `lib/library/etiquetas-del-peldano.ts`; aquí solo el tono de cada una.

<sub>33 líneas · 1 export · llamantes: 2 de app, 0 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EtiquetaDePeldano` | componente | *sin documentar* | 2 | 0 | 0 |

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

#### `components/library/filtros-del-mapa.tsx`

*Sin docblock de cabecera.*

<sub>147 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `FiltrosDelMapa` | componente | Rediseño iPhone (20-dic-2026): Z1–Z8, Objetivo y «Tiene algo que revisar» se van a una HOJA de Filtros que abre el botón «Filtros» (con cuántos hay puestos). Los controles y lo que hacen son los mismos de antes. | 1 | 0 | 0 |

#### `components/library/generar-calentamiento-sheet.tsx`

*Sin docblock de cabecera.*

<sub>481 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GenerarCalentamientoSheet` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/gym-catalog-view.tsx`

*Sin docblock de cabecera.*

<sub>1129 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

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

#### `components/library/gym-exercisedb.tsx`

gym-exercisedb.tsx — El GIF de referencia y los músculos de un ejercicio de gimnasio, sacados de su ficha de ExerciseDB (`lib/strength/exercisedb.ts`).

<sub>49 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GymExerciseDb` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/gym-session-preview.tsx`

*Sin docblock de cabecera.*

<sub>387 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `GymSessionPreview` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/import-tp-celda.tsx`

*Sin docblock de cabecera.*

<sub>727 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client` · importado dinámicamente</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ImportTpCelda` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/import-tp-grid.tsx`

*Sin docblock de cabecera.*

<sub>828 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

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

<sub>740 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryCopilotPanel` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/library-new-cta.tsx`

*Sin docblock de cabecera.*

<sub>88 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryNewCta` | componente | `enCabecera`: el botón blanco de la cabecera de marca (rediseño iPhone, 20-dic-2026), la única acción principal de la biblioteca. Dentro está «Meter entreno», que antes era además un botón suelto en el catálogo. | 1 | 0 | 0 |

#### `components/library/library-sessions-grid.tsx`

*Sin docblock de cabecera.*

<sub>184 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibrarySessionsGrid` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/library-topbar.tsx`

*Sin docblock de cabecera.*

<sub>237 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryTopbar` | componente | Barra superior de la biblioteca. Rediseño iPhone (20-dic-2026): arriba la CABECERA DE MARCA (título, el avance que publica el mapa, «Últimos cambios» y «Ver hoja completa» como iconos y la única acción principal, Nuevo); debajo el deporte… | 1 | 0 | 0 |

#### `components/library/library-transitions-grid.tsx`

*Sin docblock de cabecera.*

<sub>139 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryTransitionsGrid` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/library-workspace.tsx`

*Sin docblock de cabecera.*

<sub>272 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LibraryWorkspace` | componente | Biblioteca: el catálogo (children) es el contenido principal y el copiloto (chat + voz) es un ASISTENTE. En desktop vive ANCLADO como columna lateral derecha a alto completo — nunca flota sobre la rejilla, así jamás tapa la celda de la que… | 1 | 1 | 0 |

#### `components/library/meter-entreno-boton.tsx`

*Sin docblock de cabecera.*

<sub>25 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · `use client` · **no lo alcanza ninguna ruta**</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `MeterEntrenoBoton` ⚠️ | componente | *sin documentar* | 0 | 0 | 0 |

#### `components/library/new-piece-form.tsx`

*Sin docblock de cabecera.*

<sub>643 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `NewPieceCatalog` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PieceTab` | tipo | *sin documentar* | 1 | 0 | 0 |
| `NewPieceForm` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/notation-input.tsx`

*Sin docblock de cabecera.*

<sub>318 líneas · 3 exports · llamantes: 4 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `NotationDisciplineCode` | tipo | *sin documentar* | 3 | 0 | 0 |
| `NotationInputProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `NotationInput` | componente | *sin documentar* | 4 | 0 | 0 |

#### `components/library/pide-un-entreno.tsx`

*Sin docblock de cabecera.*

<sub>1196 líneas · 5 exports · llamantes: 4 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EntrenoElegido` · | interfaz | Lo que se le entrega a quien lo monta al pulsar «Poner». | 0 | 0 | 0 |
| `LlevadoALaVentana` · | interfaz | Lo que «Guardar» lleva a la ventana «Meter un entreno». | 0 | 0 | 0 |
| `PideUnEntrenoProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `PideUnEntreno` | componente | *sin documentar* | 2 | 1 | 0 |
| `PideUnEntrenoEnLaBiblioteca` | componente | «Pide un entreno» en la cabecera del catálogo: sin «Poner» (no hay hueco) y, al guardar o deshacer, relee la página para que el mapa lo cuente. | 2 | 0 | 0 |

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

#### `components/library/progresion-selector.tsx`

*Sin docblock de cabecera.*

<sub>324 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ProgresionSelectorProps` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `ProgresionSelector` | componente | *sin documentar* | 1 | 0 | 0 |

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

<sub>67 líneas · 4 exports · llamantes: 1 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `QuickPrompt` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `GRID_QUICK_PROMPTS` | const | Atajos de la REJILLA derivada (sus peldaños del nivel y sus versiones más fáciles y más difíciles). El primero acaba en la única puerta de escribir (`abrir_escribir_entreno`); el segundo solo lee. | 1 | 1 | 0 |
| `ABOUT_QUICK_PROMPTS` | const | Atajos que se ofrecen al abrir el copiloto DESDE un entreno del catálogo. | 1 | 0 | 0 |
| `IMPROVE_QUICK_PROMPTS` | const | Atajos de variación que se ofrecen al abrir el copiloto desde una pieza. | 1 | 0 | 0 |

#### `components/library/rejilla-derivada.tsx`

*Sin docblock de cabecera.*

<sub>541 líneas · 7 exports · llamantes: 2 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `CoordenadaDeRejilla` · | interfaz | La coordenada del nivel que se pinta. | 0 | 0 | 0 |
| `ModoDeProgresion` · | interfaz | El modo «Nueva progresión», visto desde la tabla. | 0 | 0 | 0 |
| `Toque` · | interfaz | Lo que se toca: una fila y una columna. | 0 | 0 | 0 |
| `RehacerDeFila` · | interfaz | Lo que diría «Rehacer» de una fila de máquina (de la vista previa de P7). | 0 | 0 | 0 |
| `RehacerEnTabla` · | interfaz | «Rehacer» en la tabla: qué dice cada fila de máquina y cuál se está confirmando. | 0 | 0 | 0 |
| `TarjetasDelNivel` | componente | LOS PELDAÑOS DEL NIVEL, COMO TARJETAS (fase 7, 20-dic; pantalla «Bloque» del mockup). Cada tarjeta es un peldaño con sus etiquetas (Tuyo / De la máquina · En uso · Bloqueado, `etiquetasDelPeldano`), su volumen y su texto. Al abrirla salen… | 0 | 1 | 0 |
| `RejillaDerivada` | componente | *sin documentar* | 2 | 1 | 0 |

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

#### `components/library/ultimos-cambios-de-la-biblioteca.tsx`

*Sin docblock de cabecera.*

<sub>34 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `UltimosCambiosDeLaBiblioteca` | componente | *sin documentar* | 1 | 0 | 0 |

#### `components/library/use-ladder-mode.ts`

*Sin docblock de cabecera.*

<sub>55 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `LADDER_MODES` | const | Valores válidos del modo, para no fiarse de lo que haya en localStorage. | 1 | 0 | 0 |
| `useLadderMode` | función | *sin documentar* | 1 | 0 | 0 |

#### `components/library/use-progresiones-de-celda.ts`

*Sin docblock de cabecera.*

<sub>270 líneas · 4 exports · llamantes: 2 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EstadoDeLectura` | tipo | Lo leído de la base. `listo` con la lista vacía es «no tienes ninguna»; `error` es «no he podido mirar». Las dos cosas NO se dicen igual. | 1 | 0 | 0 |
| `CadenaEnCurso` · | interfaz | Mientras él las pincha. `editando` = el id de la que está reescribiendo. | 0 | 0 | 0 |
| `ProgresionesDeCelda` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `useProgresionesDeCelda` | función | *sin documentar* | 1 | 0 | 0 |

#### `components/library/ventana-entreno/bajar-a-otros-niveles.tsx`

*Sin docblock de cabecera.*

<sub>185 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `BajarAOtrosNiveles` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/ventana-entreno/como-lo-he-leido.tsx`

*Sin docblock de cabecera.*

<sub>287 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ComoLoHeLeido` | componente | *sin documentar* | 1 | 0 | 0 |
| `zonaPrincipal` | función | La zona de una serie (`Z6`) por la regla del segmentador; `null` si no dice zona. | 1 | 0 | 0 |

#### `components/library/ventana-entreno/tipos.ts`

LO QUE PIDE QUIEN ABRE LA VENTANA «METER UN ENTRENO» — el contrato entre las puertas (rejilla, pantalla de niveles, «+ Nuevo», copiloto, planificación y la hoja) y la ventana (`ventana-de-entreno.tsx`). El panel lateral que lo tenía se retiró en la fase 10, y su nombre viejo (`escribir-entreno-panel.tsx`) el 21-dic, cuando «Escribir otro» pasó a importar la ventana.

<sub>78 líneas · 5 exports · llamantes: 4 de app, 1 de test, 0 de script</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `OrigenDelTexto` | tipo | De dónde viene el texto. `propuesta` = una derivada de la REJILLA que él guarda tal cual: se firma `coach_approved`, que desde el 15-oct cuenta como SUYO (`esDelEntrenador`). `maquina` (un peldaño de máquina) y `copiloto` (lo que prepara e… | 2 | 0 | 0 |
| `CoordenadaFija` · | interfaz | Disciplina · zona · objetivo · nivel: el bloque (su palabra) y el nivel. | 0 | 0 | 0 |
| `CasillaTocada` · | interfaz | La casilla [su «celda»] que ha tocado en la rejilla del nivel: en qué columna, de qué peldaño sale y las otras derivadas de esa columna. | 0 | 0 | 0 |
| `PeticionDeEscribir` | interfaz | *sin documentar* | 2 | 1 | 0 |
| `PeldanoEscritoEnElPanel` | interfaz | El peldaño que acaba de guardar el panel, con su celda y su nivel. | 1 | 0 | 0 |

#### `components/library/ventana-entreno/transicion.tsx`

*Sin docblock de cabecera.*

<sub>271 líneas · 2 exports · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `limpia` · | función | Lo que se guarda: sin tramos vacíos. | 0 | 0 | 0 |
| `TransicionEnLaVentana` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/ventana-entreno/varios-entrenos.tsx`

*Sin docblock de cabecera.*

<sub>186 líneas · 1 export · llamantes: 1 de app, 1 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `VariosEntrenos` | componente | *sin documentar* | 1 | 1 | 0 |

#### `components/library/ventana-entreno/ventana-de-entreno.tsx`

*Sin docblock de cabecera.*

<sub>1085 líneas · 2 exports · llamantes: 2 de app, 2 de test, 0 de script · `use client`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `VentanaDeEntreno` | componente | *sin documentar* | 2 | 1 | 0 |
| `propuestoParaSustituir` | función | El que se propone quitar de un nivel lleno: el de máquina libre más alto (la misma regla que aplica el guardado solo), y si no hay, el suyo libre más alto. Nunca uno en uso. | 0 | 1 | 0 |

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

<sub>320 líneas · 2 exports · llamantes: 4 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `SimpleResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `updateBlockWarmupCooldown` | función | Persists the default warmup and/or cooldown session IDs on a block. Pass `null` to clear a field; pass `undefined` / omit to leave it unchanged. | 4 | 1 | 0 |

#### `app/(app)/library/blocks/[blockId]/page.tsx`

Block detail page — server component.

<sub>1278 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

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

<sub>554 líneas · 16 exports · llamantes: 3 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `UpsertCatalogCellInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ClearCatalogCellInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `UpsertCatalogCellsBatchInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ClearCatalogCellsBatchInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SetCatalogLadderInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `CellSaveData` · | interfaz | Resultado de una operación de celda con propagación opcional. | 0 | 0 | 0 |
| `upsertCatalogCell` ⚠️ | función | *sin documentar* | 0 | 0 | 0 |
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

<sub>69 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `default (CatalogCellPage)` | componente | La pantalla de una CELDA del catálogo: los 10 niveles de una coordenada (disciplina × zona × objetivo). Es lo que antes eran 10 columnas apretadas dentro de la hoja y ahora es una pantalla entera. | 0 | 0 | 0 |

#### `app/(app)/library/cell-edit-impact-actions.ts`

*Sin docblock de cabecera.*

<sub>226 líneas · 4 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ImpactoResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ImpactoDeEscribirCelda` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `MedirImpactoInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `medirImpactoDeEscribirCelda` | función | Mide lo que pasaría al escribir en la celda a la que pertenece `block_id`. | 1 | 0 | 0 |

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

<sub>180 líneas · 1 export · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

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

<sub>89 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `listLibraryThreadsAction` | función | Lista los hilos de biblioteca del usuario (más reciente primero). | 1 | 0 | 0 |
| `createLibraryThreadAction` | función | Crea un nuevo hilo de biblioteca vacío y devuelve su id + la lista refrescada de hilos para que el cliente lo active sin recargar. | 1 | 0 | 0 |
| `loadLibraryThreadAction` | función | Carga los mensajes de un hilo de biblioteca concreto (al cambiar de hilo en el selector). Valida pertenencia y superficie en el server. | 1 | 0 | 0 |

#### `app/(app)/library/escribir-entreno-actions.ts`

*Sin docblock de cabecera.*

<sub>810 líneas · 14 exports · llamantes: 3 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `EscribirEntrenoInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SuavesDelGuardado` · | interfaz | Los suaves entre bloques del peldaño (M16): los huecos de antes y las piezas que se crearon. | 0 | 0 | 0 |
| `TokenDeshacer` | interfaz | *sin documentar* | 1 | 1 | 0 |
| `EntrenoEscrito` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `escribirEntreno` | función | *sin documentar* | 1 | 1 | 0 |
| `deshacerEscribirEntreno` | función | *sin documentar* | 2 | 1 | 0 |
| `DeshechoEntreno` · | interfaz | Lo deshecho. `aviso`: la casilla ya está como estaba, pero algo de las piezas no se ha podido quitar. | 0 | 0 | 0 |
| `LecturaDeLaIA` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `leerConIA` | función | La IA TRADUCE; no guarda ni decide. Usa el mismo respaldo con modelo que ya tenía el dictado (`splitDictatedWorkout`, gpt-5-nano por `workout_parse`), forzado porque él lo ha pedido. Lo que devuelve es TEXTO: el panel lo vuelve a pasar por… | 1 | 0 | 0 |
| `LoteEscrito` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `TokenDeshacerLote` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `escribirVariosEntrenos` | función | Guarda los entrenos del lote por la MISMA regla que uno suelto (cada uno con sus piezas). Todo o nada: si uno falla, se deshacen los ya guardados. Se apunta UNA vez en «Últimos cambios», con un «Deshacer» para todo el lote. | 1 | 1 | 0 |
| `deshacerEscribirVarios` | función | Deshace el lote entero, del último al primero. Con `cambioId` (toast y lista), una vez. | 2 | 0 | 0 |

#### `app/(app)/library/expert-review-action.ts`

*Sin docblock de cabecera.*

<sub>144 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `reviewWorkoutWithExpert` | función | Revisa un workout de natación ya guardado en el catálogo con el "entrenador experto" (checks deterministas + crítico LLM del rubric del juez). Devuelve el `ExpertReviewResult` para que la UI muestre veredicto/scores/issues y, si hay `propo… | 1 | 0 | 0 |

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

<sub>175 líneas · 6 exports · llamantes: 5 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `previsualizarDiezNiveles` | función | Lo que haría «generar para los diez» con ese peldaño, sin escribir nada. | 2 | 0 | 0 |
| `generarDiezNiveles` | función | Escribe la cadena y devuelve lo escrito y su «Deshacer». Con `seleccion` (la ventana de la biblioteca: «marca los que quieras; puedes tocar el texto»), solo esos niveles por debajo del suyo, con su texto corregido. | 3 | 0 | 0 |
| `deshacerGenerarDiezNiveles` | función | Deshace lo que escribió `generarDiezNiveles`. El token se valida antes de tocar nada; con `cambioId` (el toast y la lista) se reclama antes: una vez. | 3 | 0 | 0 |
| `previsualizarNivelEnDiez` | función | Lo que haría bajar cada peldaño del nivel a los diez, sin escribir nada. | 1 | 0 | 0 |
| `generarNivelEnDiez` | función | Escribe la cadena de cada peldaño del nivel y devuelve su «Deshacer». | 1 | 0 | 0 |
| `deshacerNivelEnDiezAccion` | función | Deshace `generarNivelEnDiez`. El token se valida antes de tocar nada; con `cambioId`, una vez. | 2 | 0 | 0 |

#### `app/(app)/library/gym-catalog-actions.ts`

*Sin docblock de cabecera.*

<sub>564 líneas · 12 exports · llamantes: 4 de app, 1 de test, 0 de script · `use server`</sub>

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

<sub>566 líneas · 10 exports · llamantes: 2 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ImportPreviewData` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `readTrainingPeaksPaste` | función | *sin documentar* | 1 | 0 | 0 |
| `previewImportedGrid` | función | *sin documentar* | 1 | 0 | 0 |
| `SaveApprovedResult` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `saveApprovedCells` | función | *sin documentar* | 1 | 1 | 0 |
| `PasadaEnSecoData` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `pasadaEnSecoPorTitulo` | función | LA PASADA EN SECO. **No escribe nada.** Dice qué pasaría si escribiera. | 1 | 0 | 0 |
| `ImportacionHecha` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `importarPorTitulo` | función | Escribe lo que la pasada en seco dijo, ni una casilla más. | 1 | 0 | 0 |

#### `app/(app)/library/layout.tsx`

*Sin docblock de cabecera.*

<sub>42 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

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

<sub>376 líneas · 5 exports · llamantes: 2 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `CreatePieceSuccess` · | tipo | `createPiece` solo crea piezas de calentamiento / vuelta a la calma, que viven en `workout_sessions` (id uuid). La variante `block` se retiró el 2026-10-14 con la rama `main_block`: el entreno principal se escribe por el panel «Escribir un… | 0 | 0 | 0 |
| `PieceSeriesInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `CreatePieceInput` | tipo | *sin documentar* | 1 | 1 | 0 |
| `createPiece` | función | Crea una pieza suelta reutilizable: `warmup` / `cooldown` → fila en `workout_sessions` (con `piece_kind`) más sus filas de `session_segments`, para que la pieza aparezca en las rejillas de plantillas. Las etiquetas se infieren con `inferPi… | 2 | 1 | 0 |

#### `app/(app)/library/new/page.tsx`

*Sin docblock de cabecera.*

<sub>72 líneas · 2 exports · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `metadata` | const | *sin documentar* | 0 | 0 | 0 |
| `default (NewPiecePage)` | componente | *sin documentar* | 0 | 0 | 0 |

#### `app/(app)/library/page.tsx`

*Sin docblock de cabecera.*

<sub>411 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `default (LibraryPage)` | componente | Cambiar de deporte o de tipo funde el contenido en vez de saltar (`&lt;Transicion>` con `key`: el viejo sale y el nuevo entra, clase `fundido` de globals.css). | 0 | 0 | 0 |

#### `app/(app)/library/pedido-actions.ts`

*Sin docblock de cabecera.*

<sub>369 líneas · 12 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `EntradaDelPedidoEnPantalla` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `Accion` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `BusquedaEnPantalla` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `buscarEntreno` | función | *sin documentar* | 1 | 0 | 0 |
| `PropuestaEnPantalla` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `proponerConIA` | función | *sin documentar* | 1 | 0 | 0 |
| `proponerFuerza` | función | Fuerza: del código, sin IA (por eso sin tope de llamadas). El bloque lo lee el servidor. | 1 | 0 | 0 |
| `leerPedidoConIA` | función | La IA traduce la pieza a su notación; el lector decide en la pantalla. | 1 | 0 | 0 |
| `PropuestaGuardadaEnPantalla` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `guardarPropuestaEnLaBiblioteca` | función | *sin documentar* | 1 | 0 | 0 |
| `nivelesDelTextoCorregido` | función | Cómo le queda a cada nivel la principal que él ha corregido. Sin escribir nada. | 1 | 0 | 0 |
| `deshacerGuardarPropuesta` | función | *sin documentar* | 1 | 0 | 0 |

#### `app/(app)/library/piece-actions.ts`

*Sin docblock de cabecera.*

<sub>519 líneas · 7 exports · llamantes: 2 de app, 2 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SavePieceSeriesInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SavePieceSeriesData` · | interfaz | *sin documentar* | 0 | 0 | 0 |
| `savePieceSeries` | función | *sin documentar* | 1 | 2 | 0 |
| `DuplicatePieceInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `duplicatePiece` | función | Copia una pieza (cabecera + TODAS sus series, en orden) a nombre del coach. | 1 | 1 | 0 |
| `borrarPieza` | función | Borra una pieza o sesión PROPIA de la biblioteca (nunca lo compartido, ni lo que algo usa). La lógica y sus guardas, en `lib/library/piece-delete-core.ts`. | 1 | 0 | 0 |

#### `app/(app)/library/piezas/[sessionId]/page.tsx`

FICHA DE UNA PIEZA — `/library/piezas/[sessionId]`.

<sub>481 líneas · 1 export · llamantes: 0 de app, 0 de test, 0 de script · entrada de Next</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `default (PieceDetailPage)` | componente | *sin documentar* | 0 | 0 | 0 |

#### `app/(app)/library/progresiones-actions.ts`

*Sin docblock de cabecera.*

<sub>556 líneas · 9 exports · llamantes: 2 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `CoordenadaDeProgresion` | tipo | *sin documentar* | 1 | 0 | 0 |
| `GuardarProgresionInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `BorrarProgresionInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `ProgresionDeCelda` | interfaz | *sin documentar* | 2 | 0 | 0 |
| `ProgresionesDeCelda` · | tipo | UN SOLO ESTADO BUENO, Y UNA LISTA VACÍA ES UNO DE ELLOS. | 0 | 0 | 0 |
| `listarProgresionesDeCelda` | función | Las progresiones de una coordenada, con sus pasos ya resueltos contra el catálogo de HOY. | 1 | 0 | 0 |
| `guardarProgresion` | función | Guarda (o reescribe) una progresión. **No toca ningún entreno**: escribe el ORDEN en que él los encadena y nada más. Es la diferencia con el reparto, que sí escribe encima — y por eso allí el cartel es más duro. | 1 | 0 | 0 |
| `borrarProgresion` | función | Borra la progresión. **Los peldaños siguen en su sitio**: la tabla no toca `workouts` ni `workout_blocks`, y los pasos caen por `on delete cascade`. | 1 | 0 | 0 |

#### `app/(app)/library/rehacer-maquina-actions.ts`

*Sin docblock de cabecera.*

<sub>65 líneas · 3 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `previsualizarRehacerMaquina` | función | Qué se rehace en esa celda, qué está en uso y qué espera. No escribe nada. | 1 | 0 | 0 |
| `rehacerPeldanosDeMaquina` | función | Rehace en su sitio los de máquina pedidos (o todos los que se pueden), archivando lo que había. | 1 | 0 | 0 |
| `deshacerRehacerMaquina` | función | Deshace `rehacerPeldanosDeMaquina`: cada peldaño vuelve a su texto y su copia sale del archivo. | 1 | 0 | 0 |

#### `app/(app)/library/rejilla-derivada-actions.ts`

*Sin docblock de cabecera.*

<sub>151 líneas · 5 exports · llamantes: 3 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `leerRejillaDerivada` | función | *sin documentar* | 1 | 0 | 0 |
| `DescarteHecho` | interfaz | Lo que viaja al cliente para «Deshacer» un descarte. | 1 | 0 | 0 |
| `descartarDerivada` | función | Veta en ese nivel la FORMA de una derivada: no vuelve a salir hasta que lo deshaga. | 1 | 0 | 0 |
| `deshacerDescarte` | función | El «Deshacer» de descartar: la forma vuelve a salir. Con `cambioId` (toast y lista), una vez. | 2 | 0 | 0 |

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

<sub>421 líneas · 7 exports · llamantes: 2 de app, 3 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `ActionResult` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `SaveSwimBlockInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `saveSwimBlockToCatalog` | función | Guarda una PIEZA de natación generada por el copiloto (un bloque o su variación) como pieza reutilizable del catálogo: upsert del block en su coordenada (natacion · zona · objetivo · nivel) + una variación NUEVA con la estructura DADA (pre… | 1 | 2 | 0 |
| `ApplySwimVariationInput` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `applySwimVariation` | función | Aplica una variación de un entreno REFERENCIADO que propuso el copiloto. El coach elige el modo al aplicar (decisión de producto, no destructivo por defecto en la UI): - mode="variation": inserta una pieza NUEVA en el mismo block, ligada a… | 2 | 0 | 0 |
| `SaveSwimSessionInput` | tipo | *sin documentar* | 0 | 1 | 0 |
| `saveSwimSessionToLibrary` | función | Guarda una SESIÓN COMPLETA de natación generada por el copiloto (bug F6: la card solo ofrecía "Copiar para TrainingPeaks" porque ni `parseSwimBlockSave` (exige `granularity==='block'`) ni `parseSwimApplyTarget` (exige `kind==='vary'` + `ta… | 1 | 1 | 0 |

#### `app/(app)/library/transiciones-actions.ts`

*Sin docblock de cabecera.*

<sub>148 líneas · 3 exports · llamantes: 2 de app, 1 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `TransicionGuardada` · | tipo | *sin documentar* | 0 | 0 | 0 |
| `guardarTransicion` | función | *sin documentar* | 1 | 0 | 0 |
| `deshacerGuardarTransicion` | función | Quita la transición recién guardada (sus tramos caen con ella). Si ya está en el plan de algún atleta (o colgada de un nivel), NO se borra: el plan se quedaría con el hueco vacío (ON DELETE SET NULL). Con `cambioId`, una vez. | 2 | 1 | 0 |

#### `app/(app)/library/ultimos-cambios-actions.ts`

*Sin docblock de cabecera.*

<sub>87 líneas · 2 exports · llamantes: 1 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `leerUltimosCambiosDeLaBiblioteca` | función | *sin documentar* | 1 | 0 | 0 |
| `deshacerCambioDeLaBiblioteca` | función | *sin documentar* | 1 | 0 | 0 |

#### `app/(app)/library/ventana-entreno-actions.ts`

*Sin docblock de cabecera.*

<sub>99 líneas · 3 exports · llamantes: 2 de app, 0 de test, 0 de script · `use server`</sub>

| Export | Tipo | Qué es (su docblock) | App | Test | Script |
|---|---|---|---:|---:|---:|
| `leerPeldanosDelNivel` | función | *sin documentar* | 1 | 0 | 0 |
| `EntrenoPlaneado` | interfaz | *sin documentar* | 1 | 0 | 0 |
| `planearVariosEntrenos` | función | Lo pegado, entreno a entreno: dónde va, sus piezas y qué haría guardarlo (nuevo / sustituye / duplicado / por revisar). Lee cada nivel una vez. No escribe nada; guardar es `escribirVariosEntrenos`. | 1 | 0 | 0 |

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

<sub>456 líneas · 5 exports · llamantes: 5 de app, 1 de test, 0 de script · `use server`</sub>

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
