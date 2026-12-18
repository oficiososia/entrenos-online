# Retroalimentación del entrenador — diseño de la fase 1

> Diseño, **sin implementar**, escrito el 17-dic-2026 sobre `integracion-r1`
> (Claude en toda la IA y la tarjeta de propuesta con «Descartar»). El esquema
> se leyó en producción (`nlxoxzvtykvjuzbwkubs`) **solo con lecturas**; la
> migración está escrita y **sin aplicar**:
> [`PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql`](../../supabase/migrations/PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql)
> y su [`REVERTIR`](../../supabase/migrations/REVERTIR_NO_APLICADA_retroalimentacion_fase1.sql).
> Se probó sobre PGlite (tabla, CHECK, purga y quitado de salud). Cero llamadas
> de IA.

**Qué pide la fase 1.** Cada vez que la IA propone y el entrenador confirma,
guardar si la **aceptó tal cual**, la **editó** antes de aceptarla (con la
diferencia estructurada entre lo propuesto y lo guardado) o la **descartó**
(motivo opcional, sin fricción). Con esos casos, un **banco de pruebas** cuya
respuesta buena es la versión del entrenador, para medir cada cambio de prompt
o de modelo contra SUS decisiones.

**Qué no hace.** No cambia ninguna doctrina, ningún prompt ni ningún modelo.
Solo registra y mide. Las fases 2 (ejemplos recuperados) y 3 (reglas
semanales que él aprueba) solo dejan su hueco (§9).

---

## 1. Censo: dónde propone la IA y confirma el entrenador

Columna **Hoy**: qué rastro queda ahora de su decisión. **F1**: si entra en
la fase 1 (✔), en la 1b (◐, cuando la 1 esté medida) o se lee por adaptador
(⇄, ya guarda la decisión en su tabla).

### 1.1 El copiloto (chat)

| Punto | La IA propone | Él confirma | Hoy | F1 |
|---|---|---|---|---|
| `copiloto_biblioteca` | `create_library_piece` · `create_library_session` · `edit_ladder` (`lib/ai/library-write-tools.ts`, `modelFor("chat")` en `app/api/chat/route.ts:500`) | «Guardar» → `guardarPropuestaDelCopiloto` `app/(app)/library/copiloto-escritura-actions.ts:29`; **«Descartar» solo cambia estado en el cliente** `components/chat/library-write-proposal-card.tsx:177` | Nada del descarte; lo guardado queda en `workouts` sin enlace a la propuesta | ✔ |
| `copiloto_natacion` | `generate_swim_session` · `vary_swim_session` · `generate_swim_block` · `vary_swim_block` · `transform_swim_workout` (`lib/ai/swim-generator.ts:2246`, `:3169`, `:3391`, `:3628`, `:3705`; `lib/ai/swim/transform-workout.ts:380`) | `saveSwimBlockToCatalog` `app/(app)/library/swim-catalog-actions.ts:82`, `applySwimVariation` `:176`, `saveSwimSessionToLibrary` `:339` (desde `components/chat/swim-session-card.tsx:246`, `:422`) | Sin descartar: ignorar = no guardar | ✔ |
| `copiloto_calentamientos` | `propose_swim_warmups` (`lib/ai/swim/warmup-proposals.ts`) y el agente fuera del chat (`app/(app)/library/warmup-proposal-actions.ts:53`, `warmup-agent-actions.ts:126` entender, `:183` modificar) | `saveWarmupsToLibrary` `app/(app)/library/warmup-save-actions.ts:167` (desde `components/chat/swim-warmups-card.tsx:160`) | Nada | ✔ |
| `copiloto_plan` | `propose_session` · `propose_assignment` (`lib/ai/tools.ts`) y la semana de `POST /api/ai/generate-week-v2` (`app/api/ai/generate-week-v2/route.ts:665`) → `ai_workout_proposals` | `acceptProposal` `app/(app)/periodization/proposals-actions.ts:248`, `rejectProposal` `:337`, `acceptProposalBatch` `:400`, `acceptAllProposalBatches` `:540`, `rejectProposalsBulk` `:614`, `undoProposalAcceptance` `:688`, `acceptNewWorkoutProposal` `:764`, `acceptAsCustom` `:914`; `acceptAssignment` `app/(app)/periodization/copilot-card-actions.ts:42` | `ai_workout_proposals.status` + `proposed_workout_structure` (en producción hoy: **0 filas**) | ◐ |
| `objetivo_periodo` | `set_period_objective` (`lib/ai/tools.ts:3892`) | `acceptPeriodObjective` `app/(app)/periodization/[id]/period-objective-actions.ts:217`, `discardPeriodObjective` `:372` | Su tabla de objetivos | ◐ |
| `componer_mesociclo` | `compose_mesocycle` | `acceptComposedMesocycle` `app/(app)/periodization/[id]/compose-mesocycle-actions.ts:130` | Nada | ◐ |
| (en reserva «motor_foto») | `shape_foto_distribution`, ajustes de volumen y carga, `set_inverse` | `upsertMicrocycleType` `app/(app)/periodization/[id]/foto-actions.ts:160`, `upsertPlanVolume` `:195`, `applyGlobalVolumeAdjustment` `:287` | Nada | no (en reserva) |
| `lectura_ia` | `abrir_escribir_entreno` abre el panel con el texto | `escribirEntreno` `app/(app)/library/escribir-entreno-actions.ts:187` | `workouts.source` | ◐ |
| — | `generate_workout_alternative` · `raise_workout_volume` → alternativas colgadas | `promoteAlternative` `app/(app)/library/alternative-actions.ts:124`, `discardAlternative` `:198`, `moveAlternativeToLevel` `:244` | El linaje de `workouts` | ◐ (punto `copiloto_biblioteca`) |

### 1.2 Fuera del chat

| Punto | La IA propone | Él confirma | Hoy | F1 |
|---|---|---|---|---|
| `pedido_entreno` | «Pide un entreno»: `proponerConIA` `app/(app)/library/pedido-actions.ts:212` → `lib/ai/pedido-de-entreno.ts:670` (`workout_request`, Haiku) | `guardarPropuestaEnLaBiblioteca` `pedido-actions.ts:309` → `guardarPropuesta` `lib/library/pedido/guardar.ts:255`; «Deshacer» `pedido-actions.ts:361` | **Ya detecta la edición** paso a paso (`pasoEditado`/`origenDelPaso`, `lib/library/pedido/editar-propuesta.ts:59`, `:64`) y la guarda como `coach_approved` / `coach_authored`; lo propuesto se pierde | ✔ |
| `revision_semana` | «Revisar con IA» de Duplicar semana del grupo: `revisarDuplicadoConIA` `lib/grupos/duplicar-huecos-escritura.ts:517` → `pedirRevisionDeLaSemana` (`lib/ai/progresion-semana-modelo.ts:55`, Opus) → filtro `correccionesDeLaIA` `lib/ai/progresion-semana-revision.ts:186` | Vista previa editable → `duplicarHuecos` `duplicar-huecos-escritura.ts:653`; «Deshacer» `:694` | Nada; el banco v2 (19 casos) se hizo a mano | ✔ |
| `alternativa_hueco` | Alternativas del hueco con swim-pro: `proponerConSwimProAction` `app/(app)/athletes/grupos/alternativas-actions.ts:42` → `lib/ai/swim/nado-en-su-notacion.ts:187` | `elegirAlternativaAction` `:63`, `deshacerAlternativaAction` `:91` | El hueco del grupo | ✔ |
| `lectura_ia` | «Que lo lea la IA»: `leerConIA` `app/(app)/library/escribir-entreno-actions.ts:458`; `leerPedidoConIA` `pedido-actions.ts:268` (`workout_parse`) | Corrige en la caja y guarda con `escribirEntreno` `:187` | Nada | ◐ |
| `relato_temporada` | «Cuéntame la temporada»: `interpretSeasonBrief` `app/(app)/periodization/[id]/season-brief-actions.ts:76` | «Aplicar» (`saveBlockIntents`) y «Descartar» en `components/periodization/season-brief-card.tsx:628` y `:622` | Nada | ◐ |
| — | Catálogo: `proposeCatalogColumn` `app/(app)/library/catalog-ai-actions.ts:58`; regenerar estructura `POST /api/ai/regenerate-block-structure` (`route.ts:286`) | `acceptStructure` / `rejectProposal` en `components/library/bulk-regenerate-client.tsx:285`, `:309` | Nada | ◐ (`copiloto_biblioteca`) |
| `borrador_mensaje` | Borrador de respuesta al atleta: `draftReply` `app/(app)/mensajes/actions.ts:221` → `lib/ai/messages/draft.ts:252` | Lo edita y envía con `postToChannel` `:103` (`components/messages/messages-inbox.tsx:195`, `:212`) | El mensaje enviado | ✔ **solo métricas**, sin textos (§6) |
| ⇄ | «Preparar carrera»: `generarVersion` `lib/preparacion-carrera/motor/servidor.ts:632` (`race_report_prose`) | `aprobar` `:1453` / `descartar` `:1561` (`app/(app)/competiciones/actions.ts:176`, `:193`); previsión `descartarPrevision` `lib/preparacion-carrera/prevision/servidor.ts:218` | **Ya guarda propuesta y decisión**: `informes_carrera_versiones` (`entradas_ia` → `final`, `aprobada_*`, `descartada_*`, `modelo`, `coste_usd`) | ⇄ adaptador |
| ⇄ | Resumen de temporada histórica (`lib/corpus/resumen-core.ts:105`, `season_history_summary`) | `ponerVeredicto` `lib/corpus/veredicto.ts:75` (confirmar · corregir · pendiente) | **Ya guarda el veredicto**: `corpus_temporadas.veredicto` + `veredicto_texto` | ⇄ adaptador |
| — | `POST /api/ai/propose-progression` (`route.ts:343`) | — | **Sin llamante en pantalla** (no se encontró ninguno en `components/`) | no |

### 1.3 Propuestas que NO son de IA (contexto, para no duplicar)

| Qué | Dónde decide | Dónde queda |
|---|---|---|
| El «＋» del hueco (sugeridor por reglas) | `app/(app)/periodization/[id]/planificador-actions.ts:134` (mostradas), `:243` (puesta), `:269` (descartada), `:302` (deshacer); `edit-assignment-actions.ts:370` (editada) | **`sugerencias_decisiones`** (`lib/periodization/registro-de-sugerencias.ts`): «LA SEMILLA DEL APRENDIZAJE». En producción: 174 filas, **todas `mostrada`**, del 15 al 28-oct, 2 planes |
| Umbrales propuestos | `components/athletes/athlete-threshold-proposals-card.tsx` | `athlete_threshold_proposals.status` |
| Adaptación por lesión | `lib/athletes/lesiones/por-lesion.ts` | `injury_adjustments` (`antes`/`despues`/`porque`) |
| Derivadas descartadas | `app/(app)/library/rejilla-derivada-actions.ts:82` | `rejected_cell_shapes` (vetos de forma) |

## 2. Qué existe ya y qué se reutiliza

### 2.1 Censo de lo que se parece

| Ya existe | Qué guarda | ¿Sirve para esto? |
|---|---|---|
| `sugerencias_decisiones` | mostrada · puesta · descartada · editada · quitada de una sugerencia del «＋» | **Es el mismo concepto** (qué hizo con lo que se le propuso), pero atado al hueco: `periodization_id`, `microcycle_id`, `fecha`, `regla` NOT NULL. No guarda lo propuesto ni lo guardado |
| `ai_usage` | tarea, modelo, tokens, coste, `metadata` | Sí, para el COSTE y el MODELO. No se duplica: se casa por `llamada_id` en `metadata` (sin migrar `ai_usage`) |
| `ai_messages.tool_calls` | la salida de cada tool del copiloto | Lo propuesto del chat ya está ahí, pero sin la decisión y atado a una conversación que él puede borrar; no se usa como fuente |
| `ai_workout_proposals` | la cola de propuestas de plan, con `status` | Sigue siendo la cola operativa; la decisión para aprender va a la tabla nueva con `fuente_tabla/fuente_id` |
| `informes_carrera_versiones`, `corpus_temporadas.veredicto` | propuesta + decisión completas | Se leen tal cual por adaptador (⇄). No se copian |
| `workouts.source` (`coach_approved` / `coach_authored`) | si lo guardado del pedido se tocó | Se mantiene; la tabla nueva guarda además QUÉ se tocó |
| `firmaExacta` (`lib/library/firma-exacta.ts:53`) | la ÚNICA definición de «es el mismo entreno» | Decide **aceptada tal cual** |
| `diferencias` (`lib/workouts/sesion-leida.ts:269`), `volumenDeTrabajo` (`:342`), `pasoEditado` (`editar-propuesta.ts:59`) | diferencia campo a campo entre dos lecturas | Primer paso de la diferencia (§4) |
| `saludParaLaIA` (`lib/consentimientos/ia-salud.ts:67`), `CAMPOS_DE_SALUD` | la puerta de la salud hacia la IA | Lo que se guarda de salud es lo que ya pasó por esa puerta |
| `lib/rgpd/plazos.ts` + cron `app/api/cron/rgpd/` + patrón `chat_carrera_purgar` | plazos y purga | Plazo nuevo y función de purga con el mismo secreto |
| Banco v2 de la progresión (`scripts/eval/claude-banco-progresion.ts`, `progresion-semana-bucle.ts`, `claude-contador.ts`) | prompts `prompt-K-hibrido.md`, respuestas, pares, juez | El exportador escribe en ESE formato (§5) |

### 2.2 La decisión: UNA tabla, `decisiones_del_entrenador`

Una sola tabla genérica por punto (`punto` del censo), con lo propuesto, lo
guardado, la diferencia, el desenlace y el motivo. Por qué no ampliar una de
las que hay:

- `sugerencias_decisiones` exige plan, microciclo y fecha. Ni «Pide un
  entreno» desde el catálogo ni el copiloto de biblioteca los tienen. Aflojar
  sus NOT NULL y su CHECK de `regla` la convierte en otra tabla igualmente.
- `ai_workout_proposals` es una cola de plan con FK a `microcycles`.
- `ai_usage` es contabilidad, y hay una propuesta para dejarla en solo SELECT e
  INSERT (`PROPUESTA_NO_APLICADA_ai_usage_solo_insertar.sql`): no debe
  aceptar UPDATE de desenlaces.

### 2.3 Y `sugerencias_decisiones`: se absorbe (decisión del dueño, D1)

Dos tablas con el mismo concepto es justo lo que el dueño no quiere. La tabla
nueva admite `origen = 'regla'` y `punto = 'sugeridor_hueco'` para que el «＋»
escriba ahí, y `cargarHistorial` (regla (d) del sugeridor) lea de ahí. Sus 174
filas son todas `mostrada` (nunca decididas), así que no hay nada que migrar:
se retira la tabla en el mismo paso. Si el dueño prefiere esperar, la fase 1
funciona igual y el adaptador del banco la ignora (no tiene propuesto ni
guardado).

## 3. Modelo de datos

El SQL completo, con comentarios, está en la propuesta de migración. Resumen:

| Columna | Para qué |
|---|---|
| `coach_id` (cascada con `auth.users`), `athlete_id` (cascada con `athletes`), `grupo_id` (cascada con `athlete_groups`) | De quién es y cómo se borra |
| `punto`, `origen` (`ia` · `regla`) | Dónde se propuso (CHECK con la lista del censo) |
| `tarea`, `modelo`, `version_prompt`, `llamada_id`, `disciplina` | Con qué se generó; `llamada_id` = `ai_usage.metadata->>'llamada_id'` |
| `fuente_tabla`, `fuente_id` | La fila de dominio que ya guarda la propuesta (índice único parcial con `punto`) |
| `entrada` (jsonb), `con_salud` | La entrada ESTRUCTURADA para volver a preguntar; salud solo en `entrada->'salud'` y solo con consentimiento |
| `propuesto`, `guardado` (jsonb) | Lo que dijo la IA y lo que guardó él |
| `desenlace` | `mostrada` · `aceptada` · `editada` · `descartada` · `deshecha` |
| `diferencia` (jsonb), `distancia` (0-1) | §4 |
| `motivo_codigo`, `motivo` (≤ 280) | Opcionales |
| `al_banco` | `pendiente` · `incluido` · `excluido` («no usar para aprender») |
| `creado_en`, `decidido_en` | — |

**Restricciones.** Tope de 16 KB por columna jsonb (`pg_column_size`); sin
consentimiento no cabe `entrada->'salud'`; `decidido_en` va con el desenlace.

**Índices.** `(coach_id, creado_en desc)` para su lista; `(punto,
decidido_en desc) where desenlace <> 'mostrada'` para el exportador;
`athlete_id` y `grupo_id` parciales para que las cascadas no recorran la tabla;
`llamada_id` parcial; y el único parcial `(punto, fuente_tabla, fuente_id)`
para no registrar dos veces la misma fila de dominio.

**RLS.** Lectura, alta, cambio y borrado solo con `coach_id = auth.uid()`; el
alta, además, solo con `fn_es_entrenador()` y con un atleta o grupo suyos. El
atleta no tiene acceso (Nexo no la lee). Por columnas: `authenticated` solo
puede cambiar `desenlace`, `guardado`, `diferencia`, `distancia`, `motivo*`,
`al_banco` y `decidido_en`; la propuesta, la entrada y el enlace a `ai_usage`
no se reescriben.

**Escritura.** `lib/ai/retroalimentacion/registro-queries.ts`, con la misma
postura que `registro-de-sugerencias.ts`: best-effort, **nunca lanza**, sin
tabla (42P01/PGRST205) no registra, y un fallo jamás impide guardar, descartar
o deshacer. Dos llamadas:

1. Al enseñar la propuesta (en el servidor que llamó al modelo, o en el
   `execute` de la tool): `registrarPropuesta(...) → decisionId | null`, que
   viaja con la propuesta hasta la tarjeta.
2. Al decidir (en la action que ya existe): `decidir(decisionId, {desenlace,
   guardado, motivo?})`. Aquí se calcula la diferencia, en el servidor, con la
   función pura de §4.

Las actions siguen siendo finas: añaden una línea y delegan en `lib/`.

**Dónde vive el código.**

```
lib/ai/retroalimentacion/
  tipos.ts                  Punto, Desenlace, Propuesto/Guardado por tipo (puro)
  diferencia.ts (+ .test)   la diferencia y la distancia (puro)
  entrada.ts (+ .test)      arma `entrada` por punto; la salud solo por saludParaLaIA (puro)
  registro-queries.ts       registrarPropuesta · decidir · marcarPorFuente (fail-soft)
  caso-del-banco.ts (+ .test) fila → caso del banco, seudónimo y sin salud (puro)
components/ia/motivo-del-descarte.tsx   los chips opcionales (§7)
scripts/eval/banco-del-entrenador.ts    exportar · responder · medir (§5)
```

## 4. Cómo se calcula la diferencia entre lo propuesto y lo guardado

`diferencia.ts`, puro y sin modelo. Un tipo por clase de propuesta:

**`entreno`** (pedido, natación, alternativas, calentamientos, biblioteca):

1. Si `firmaExacta(propuesto) === firmaExacta(guardado)` → **aceptada**,
   distancia 0. Es la misma definición de «es el mismo entreno» que ya usan
   «Descartar», la rejilla y todas las puertas que escriben peldaños.
2. Si no, se leen las dos con el lector de siempre (`leerSesion`) y se usa
   `diferencias(a, b)` (`sesion-leida.ts:269`). Si devuelve una lista, son
   cambios campo a campo con la misma forma: `{ruta, campo, de, a}` (reps,
   distancia, duración, zona, descanso, salida).
3. Si devuelve `"forma"` u `"otro"` (bloques añadidos o quitados), se alinean
   los pasos por su firma de paso (zona + tipo + magnitud) con LCS:
   `añadido` · `quitado` · `cambiado`.
4. Siempre un **resumen** con las cifras que él mira: volumen total (m o s,
   delta en %), trabajo por zona (`volumenDeTrabajo`), dureza
   (`lib/workouts/hardness*`), nº de series, y si solo cambiaron notas
   (`solo_notas: true`, que no cuenta como edición de contenido).
5. **Distancia** 0-1: `min(1, 0,5·|Δvolumen|/volumen + 0,3·zonas cambiadas/zonas + 0,2·pasos tocados/pasos)`.
   Sirve para ordenar y medir, no para decidir nada. Los pesos son parámetros
   con nombre en el módulo (norma: los parámetros son variables).

**`semana`** (`revision_semana`): una diferencia `entreno` por hueco, con su
clave de hueco, y aparte qué correcciones de la IA pasaron el filtro
(`correccionesDeLaIA`) y cuáles tocó o quitó él en la vista previa.

**`campos`** (objetivo de periodo, componer mesociclo, relato de temporada):
diferencia campo a campo del JSON propuesto (`{campo, de, a}`); la distancia es
la fracción de campos cambiados.

**`texto`** (`borrador_mensaje`): solo métricas: distancia de edición por
palabras / longitud, longitud antes y después. **No se guarda ningún texto**
(§6).

**Desenlace.** `aceptada` si la distancia es 0 (o solo notas); `editada` si
no; `descartada` con el botón; `deshecha` si usa «Deshacer» tras aceptar (el
desenlace previo queda en `diferencia.antes_de_deshacer`). Lo que se enseña y
se ignora sigue `mostrada`: **ignorar no es rechazar** (la misma regla que ya
dejó escrita `agregarHistorial`), no entra en el banco y se borra a los 30
días.

**Edición después de guardar.** Como hace `marcarPorSesion` con el «＋»: si
edita la sesión guardada en los 7 días siguientes, `marcarPorFuente` pasa la
decisión de `aceptada` a `editada` con la nueva diferencia. Después de 7
días se considera otra decisión (una semana que cambió), no una corrección
de la propuesta.

## 5. El banco: casos generados y cómo los usa el arnés

### 5.1 De la tabla al caso

`scripts/eval/banco-del-entrenador.ts` (con su `npm run eval:banco-entrenador`
y su línea en `scripts/README.md`), tres órdenes:

| Orden | Qué hace | ¿Gasta? |
|---|---|---|
| `exportar --punto P [--desde F]` | Lee las decisiones con `desenlace in (editada, descartada, aceptada)` y `al_banco <> 'excluido'`, más los adaptadores ⇄ (carrera, veredicto del corpus). Escribe un caso por fichero en `scripts/eval/_banco-entrenador/<punto>/` (ignorado por git) | No. Cliente envuelto en `soloLectura`, como `swim-pro-bucle.ts` |
| `responder --punto P [--modelo M] [--gastar]` | Vuelve a llamar al generador ACTUAL de ese punto con cada `entrada` (las funciones de `lib/` con sus dependencias inyectadas, sin BD). Sin `--gastar`, solo imprime cuántas llamadas y el coste estimado (`lib/ai/pricing.ts`) y se para | Sí, y solo con `--gastar` (norma: nada de pago sin preguntar) |
| `medir --punto P --respuestas R` | Compara cada respuesta nueva con la del entrenador **con la misma `diferencia.ts`** | No |

Un caso:

```json
{
  "id": "d-3f9a…", "punto": "pedido_entreno", "tarea": "workout_request",
  "capturado_con": { "modelo": "claude-haiku-5-5", "version_prompt": "a1b2c3" },
  "entrada": { "pedido": "2 h bici series Z4", "disciplina": "bike", "nivel": 7, "atleta": "a-71e0" },
  "propuesto": { "texto": "4x8' Z4 r=2' Z1" },
  "referencia": { "texto": "4x10' Z4 r=3' Z1" },
  "desenlace": "editada",
  "diferencia": { "cambios": [{ "ruta": "0", "campo": "duracion", "de": 480, "a": 600 }], "resumen": { "volumen_pct": 25 } },
  "motivo": null
}
```

Para un caso `descartada`, `referencia` es `null` y el caso cuenta como
**lo que no hay que repetir**.

### 5.2 Las medidas

Por punto, y por zona y disciplina:

- **Acierto tal cual**: % de respuestas nuevas con distancia 0 a la
  referencia (editadas y aceptadas).
- **Mejora sobre lo que se propuso**: % de casos en que la respuesta nueva
  queda más cerca de su versión que la propuesta original
  (`distancia(nueva, ref) < distancia(propuesto, ref)`).
- **Distancia media** a su versión.
- **Repite lo descartado**: % de casos `descartada` cuya respuesta nueva tiene
  la misma `firmaExacta` que lo que él descartó. Es la regresión que más
  importa.
- Coste y latencia por caso, del contador del cable (`claude-contador.ts`).

Sale una tabla en Markdown junto a los casos. Cada cambio de prompt o de
modelo se mide **antes y después con el mismo corte de casos** (`--desde`,
`--hasta`), como en las mejoras del 14-dic.

### 5.3 Encaje con el arnés que ya hay

- **`revision_semana`**: el exportador escribe `prompt-K-hibrido.md` con el
  MISMO constructor de prompt (`lib/ai/progresion-semana-prompt.ts`) desde la
  `entrada`, y `referencia-K.json` con su semana guardada. Así
  `claude-banco-progresion.ts responder --dir <dir>` funciona sin cambios.
  `juzgar` gana un modo `--contra-referencia` (pares «modelo frente a lo que
  hizo él» en vez de «código frente a modelo»). El banco v2 de 19 casos hechos
  a mano sigue igual; los casos reales se suman con un prefijo distinto.
- **Natación** (`copiloto_natacion`, `alternativa_hueco`): `responder` reutiliza
  lo que ya hace `swim-pro-bucle.ts` (`generateSwimSession`,
  `escribirYComprobar` con las reglas del grupo). `medir` añade las cifras de
  §5.2 a la rúbrica, no la sustituye.
- **Juez.** Las medidas de §5.2 son deterministas y gratis. El juez de Claude
  (de pago) queda como opción para los casos donde la distancia no basta, y
  siempre a ciegas. La norma del dueño se mantiene: el veredicto de calidad
  final lo da Claude leyendo una muestra, no el juez API.
- **Caso congelado.** Un caso guarda la entrada del día en que se capturó. Si
  después cambia su doctrina (los parámetros son variables), un caso viejo
  puede «castigar» al modelo por obedecer la doctrina nueva. Por eso `medir`
  filtra por fecha y avisa si el caso es anterior al último cambio de los
  parámetros de doctrina del punto (se ve en `git log` de su fichero de
  doctrina).

## 6. Privacidad y retención

**Quién ve qué.** El entrenador, solo lo suyo (RLS). El atleta, nada. El banco
exportado vive en el equipo del dueño, fuera de git.

**Salud.** La `entrada` se arma con lo que YA viajó al modelo. Los campos de
`CAMPOS_DE_SALUD` solo van en `entrada->'salud'` y solo si `saludParaLaIA` dio
permiso (consentimiento `ia_salud`); entonces `con_salud = true`. La base
impide guardar salud sin esa marca. Si el atleta retira el consentimiento,
el cron diario quita `entrada->'salud'` de sus filas (`decisiones_purgar`,
probado en PGlite). **El exportador nunca escribe `salud` en el banco**, haya
consentimiento o no: el banco mide el entreno, no la salud.

**Seudónimo.** Ninguna fila guarda nombres: la entrada se arma con campos
estructurados, nunca con el prompt renderizado (que lleva el nombre del
atleta). En el banco, `athlete_id` y `grupo_id` pasan a un seudónimo `a-xxxx`
con un HMAC y una sal local que no se versiona.

**Mensajes.** `borrador_mensaje` guarda solo métricas (distancia, longitudes,
desenlace), nunca el texto: el hilo con el atleta ya se conserva en la
mensajería con sus plazos, y copiarlo aquí sería otra copia de una
conversación privada.

**Supresión.** Borrar al atleta (`rgpd_borrar_atleta`, «Borrar mi cuenta» de
Nexo) borra sus decisiones por la cascada de `athlete_id`. Borrar el grupo
borra las del grupo. La cuenta del entrenador, por `coach_id`. Cualquier fila
se puede excluir del banco (`al_banco = 'excluido'`) o borrar.

**Plazos** (en `lib/rgpd/plazos.ts`, con su párrafo):

- `MESES_DECISIONES_DEL_ENTRENADOR = 24`: lo que sirve para comparar prompts
  y modelos a lo largo de dos temporadas.
- `DIAS_DECISION_SIN_DESENLACE = 30`: lo enseñado y nunca decidido.

Lo ejecuta `decisiones_purgar(secreto, corte, corte_mostradas)` desde el cron
RGPD que ya existe (`app/api/cron/rgpd/`), con el secreto `rgpd_purga`, como
`chat_carrera_purgar`.

**Documentación legal** que hay que tocar al aplicarlo:
`docs/legal/registro-de-actividades.md` (nueva actividad: mejora de las
propuestas de la IA del entrenador; base, la ejecución del servicio al
entrenador; encargado, Supabase; sin transferencia nueva) y
`docs/legal/evaluacion-de-impacto.md` (los datos de salud, solo con
`ia_salud`). La finalidad «medir la IA contra las decisiones del entrenador»
la decide el dueño (D4).

**Coste de almacenamiento.** Con el tope de 16 KB por columna, una fila típica
ronda 2-6 KB. `ai_usage` registra hoy 309 llamadas en toda su historia; aunque
fueran 100 decisiones por semana, serían unos 5.200 al año, unos 30 MB en el
peor caso. La base mide hoy 121 MB, con un límite de 500 MB en el plan
gratuito. Escrituras: una inserción al proponer y un cambio al decidir.

## 7. Sin fricción para el entrenador

- **Aceptar y editar no cambian.** El registro va dentro de las actions que ya
  existen. Él no ve nada nuevo.
- **Descartar es un toque**, como hoy. Después, la tarjeta plegada enseña una
  fila de chips **opcionales**, «Muy duro · Muy suave · No encaja · Formato ·
  Otro…», que desaparece al seguir trabajando. «Otro…» abre un campo de una
  línea. No hay modal y nada es obligatorio. Es una pieza compartida
  (`components/ia/motivo-del-descarte.tsx`) que usan todas las tarjetas.
- **La tarjeta del copiloto de biblioteca** («Descartar» hoy solo en el
  cliente) pasa a llamar a una action fina, `descartarPropuesta(decisionId,
  motivo?)`.
- **Sin pantallas nuevas en la fase 1.** Ver y excluir casos llega con la
  fase 3, en la misma pantalla en la que él apruebe las reglas.
- Se comprueba en el iPad (1366×1024 y 1024×1366, sin hover), con áreas de
  toque de 44 px.

## 8. Riesgos

| Riesgo | Qué se hace |
|---|---|
| Registrar rompe un guardado | Best-effort y fail-soft (el patrón de `registro-de-sugerencias.ts`), con un test por punto: «sin tabla, guarda igual» |
| Casos sesgados: solo se registra lo que se edita mucho | Se cuentan también las `aceptada`; las medidas se dan por punto y zona, con el nº de casos; con menos de 10 casos no se da porcentaje |
| Doctrina que cambia y deja casos viejos «equivocados» | Corte por fecha y aviso en `medir` (§5.3) |
| Sobreajustar a un mes concreto | El banco es para MEDIR. Nada de lo capturado entra en un prompt en la fase 1 |
| Datos de salud en el banco | Nunca se exportan; en la base, solo con consentimiento, y se quitan al retirarlo |
| El entrenador no quiere que «la IA aprenda» de él | `al_banco = 'excluido'` por fila; la fase 3 añade «no usar» global. La fase 1 no cambia nada de su doctrina |
| Gasto de IA al medir | `responder` solo con `--gastar` y tras imprimir la estimación; `exportar` y `medir` son gratis |
| Dos tablas para el mismo concepto | D1: absorber `sugerencias_decisiones`. Los adaptadores ⇄ leen, no copian |
| `entrada` incompleta: el caso no se puede volver a preguntar | Un test por punto: «la entrada guardada basta para llamar al generador» (con el modelo de mentira, `claude-de-mentira.ts`) |
| `diferencias` da «otro» en sesiones raras | LCS de respaldo; si tampoco lee, `diferencia.tipo = 'ilegible'`, y el caso va al banco sin distancia (lo mide el juez) |

## 9. Lo que queda para después (solo el hueco)

- **Fase 2: ejemplos recuperados por el copiloto.** Lee de
  `decisiones_del_entrenador` los `editada` de distancia baja con el mismo
  punto, disciplina y zona (índice `decisiones_punto_decididas_idx`, sin
  embeddings al principio). Mete 2-3 pares «propuesto → su versión» en el
  prompt del punto. Siempre se mide antes con el banco de la fase 1.
- **Fase 3: propuesta semanal de reglas.** Una pasada semanal (cron) agrega
  los desenlaces por punto, zona y motivo, y propone REGLAS en palabras
  («en Z4 de bici alargas las series un 25 %»). Él las aprueba, las corrige o
  las tira. Solo lo aprobado entra en un prompt o en un parámetro de
  doctrina, con su procedencia. Necesitará su propia tabla de reglas
  propuestas; la fase 1 no la crea. **Nada cambia su doctrina en silencio.**

## 10. Tareas, en orden

| # | Tarea | Estimación |
|---|---|---|
| 1 | El dueño decide D1-D4 (abajo) | — |
| 2 | Aplicar la migración (el dueño), regenerar `lib/database.types.ts`, `docs/bd/` | 0,5 d |
| 3 | `tipos.ts` + `diferencia.ts` con tests (firma, campo a campo, LCS, resumen, distancia, solo notas) | 1,5 d |
| 4 | `entrada.ts` (salud solo por `saludParaLaIA`) + `registro-queries.ts` fail-soft, con test sobre PGlite (RLS, CHECK, purga) | 1 d |
| 5 | Cablear `pedido_entreno` (reutiliza `pasoEditado`) | 0,5 d |
| 6 | Cablear `revision_semana` (diferencia `semana`, correcciones filtradas frente a las tocadas) | 1 d |
| 7 | Cablear `alternativa_hueco` | 0,5 d |
| 8 | Cablear `copiloto_biblioteca` (Descartar al servidor) y `copiloto_natacion` + `copiloto_calentamientos` (`decisionId` en la salida de la tool) | 1,5 d |
| 9 | `borrador_mensaje`, solo métricas | 0,5 d |
| 10 | Chips del motivo, compartidos; verlo en el iPad en los dos sentidos | 0,5 d |
| 11 | Si D1 = sí: el «＋» escribe en la tabla nueva, `cargarHistorial` lee de ella, se retira `sugerencias_decisiones` en el mismo paso | 1 d |
| 12 | Plazos en `plazos.ts`, llamada en el cron RGPD, docs legales | 0,5 d |
| 13 | `banco-del-entrenador.ts`: `exportar` + `medir` (gratis) + adaptadores ⇄ + seudónimo; ignorar `scripts/eval/_banco-entrenador/` en `.gitignore` | 1,5 d |
| 14 | `responder` con `--gastar`, y el modo `--contra-referencia` de `claude-banco-progresion.ts` | 1 d |
| 15 | Agente validador que intente tumbarlo (cero escrituras) y `npm run salud` | 0,5 d |
| 16 | Fase 1b: `copiloto_plan`, `objetivo_periodo`, `componer_mesociclo`, `relato_temporada`, `lectura_ia`, catálogo | 2 d |

**Fase 1 (tareas 2-15): unos 12 días. Con la 1b, unos 14.**

## 11. Decisiones

### 11.1 Las que tiene que tomar el dueño

- **D1.** ¿Se absorbe `sugerencias_decisiones` en la tabla nueva y se retira?
  Recomendado: sí (UN concepto, UN sitio; sus 174 filas nunca se decidieron).
- **D2.** ¿Plazo de 24 meses? La alternativa es atarlo solo a la vida del
  atleta, con la cascada y los 12 meses tras la baja.
- **D3.** ¿Chips de motivo al descartar, o descartar sin nada más? Recomendado:
  chips opcionales.
- **D4.** ¿Entran en el banco las decisiones sobre atletas reales
  (seudonimizadas, sin salud, fuera de git) o solo las de la cuenta de prueba
  `entrenador.prueba`? Es una finalidad nueva sobre sus datos y hay que
  anotarla en el registro de actividades.

### 11.2 Las que tomé yo, y por qué

- **Una tabla genérica por `punto`, no columnas en las tablas de cada
  dominio.** Así el banco y las fases 2 y 3 leen de un sitio. Lo que ya
  guarda la decisión entera (carrera, veredicto del corpus) se lee por
  adaptador y no se copia.
- **Se guarda la ENTRADA estructurada, no el prompt.** Es más barato, no lleva
  nombres, y es justo lo que hace falta para probar un prompt nuevo: el banco
  reconstruye el prompt con el código actual.
- **El coste y el modelo servido se quedan en `ai_usage`**, casados por
  `llamada_id` en `metadata`. Sin migrar `ai_usage`, y compatible con dejarla
  en solo INSERT.
- **La diferencia reutiliza `firmaExacta` y `diferencias`.** Ya son la
  definición de «mismo entreno» y de «qué cambió»: no se crea una segunda.
- **«Ignorada» no es «descartada»**: no entra en el banco y se borra a los
  30 días (la regla ya escrita en `agregarHistorial`).
- **Del borrador de mensajes no se guarda texto**, solo métricas.
- **Medir es gratis y determinista; responder solo con `--gastar`.** Por la
  norma de no gastar sin preguntar.
- **La edición en los 7 días siguientes cuenta como corrección de la
  propuesta**; después, ya es otra decisión.

## Hallazgos de paso

- `sugerencias_decisiones` está en producción con 174 filas, **todas
  `mostrada`**, del 15 al 28-oct y en solo 2 planes. El código marca
  `puesta`, `descartada` y `editada` (`planificador-actions.ts:243`, `:274`;
  `edit-assignment-actions.ts:370`), así que o el «＋» con sugerencias casi no
  se ha usado desde entonces, o el cambio falla en silencio
  (`avisar` solo escribe en la consola). Conviene mirarlo antes de D1.
- **Causa de las 174 `mostrada` (investigado el 17-dic, solo lecturas en
  producción).** **No es un fallo del cambio de estado**: los permisos de la
  tabla y la política RLS dejan actualizar las 174 filas (comprobado fila a
  fila: plan → atleta → entrenador = el que registró), y `marcarDesenlace`
  actualiza por `id` como debe. Lo que pasó es que **no se decidió nada desde
  el panel**: las 174 filas son 24 aperturas del panel del hueco (de 7-8
  sugerencias cada una), todas del 15 al 16-oct salvo una del 28-oct, de un
  solo entrenador y casi siempre en parejas a 2-4 s (abrir, cerrar, volver a
  abrir). En la hora siguiente a cada apertura no se creó **ninguna** sesión
  en ese microciclo y ese día, y nunca se pulsó «Descartar». Desde el 28-oct
  no hay filas: el panel no se ha vuelto a abrir en producción. Lo que sí es
  defecto del diseño viejo, y el código nuevo no repite:
  1. **Cada apertura vuelve a registrar todas las sugerencias** como filas
     nuevas: abrir dos veces el mismo día = el doble de filas. Ahora lo
     enseñado y no decidido se purga a los 30 días (`decisiones_purgar`) y no
     entra nunca en el banco ni en la regla (d).
  2. **«Poner» desde otro sitio del mismo panel** (el selector deporte → zona
     → tipo, «Pide un entreno», el buscador) pasa `decisionId: null` aunque el
     entreno sea uno de los sugeridos: queda `mostrada`. Se mantiene (no es la
     sugerencia lo que eligió), pero ahora se sabe y está en la cabecera del
     módulo.
  3. **Un fallo del registro solo se veía en la consola** (`avisar`). Sigue
     sin bloquear nunca, pero ahora `registro-queries.ts` registra el código
     del error con su prefijo `[retroalimentacion]` para poder buscarlo.
- «Descartar» de la tarjeta del copiloto de biblioteca no deja ningún rastro
  en el servidor (`library-write-proposal-card.tsx:177`).
- `POST /api/ai/propose-progression` no tiene llamante en pantalla.

## Decisiones del dueño (17-dic)

- **D1:** se absorbe `sugerencias_decisiones` en `decisiones_del_entrenador` y se retira la antigua.
- **D2:** las decisiones se guardan 24 meses.
- **D3:** al descartar aparecen botones de motivo opcionales (Muy duro · Muy suave · No encaja · Formato · Otro), sin texto obligatorio ni ventanas.
- **D4:** entran en el banco las decisiones sobre atletas reales, con seudónimo, sin salud y fuera de git. Hay que apuntar la finalidad nueva en el registro de actividades.
