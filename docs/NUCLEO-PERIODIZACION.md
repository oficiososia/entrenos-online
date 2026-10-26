# El núcleo de periodización — documento canónico

> **Qué es esto.** La capa conceptual del motor de periodización: qué significa
> cada concepto **en este sistema**, qué tiene que ser verdad siempre, cómo baja
> un concepto hasta convertirse en un entreno colocado en un martes, y cómo esa
> misma ontología gobierna todo lo que cuelga del núcleo (biblioteca,
> calentamientos, fuerza, agentes, app del atleta, exportación).
>
> **No es** un inventario de ficheros (eso es [`ESTRUCTURA.md`](ESTRUCTURA.md))
> ni un mapa de tablas (eso es [`bd/DATABASE_SCHEMA.md`](bd/DATABASE_SCHEMA.md))
> ni el plan de obra del rediseño (eso es
> [`specs/nucleo-rediseno/diseno.md`](specs/nucleo-rediseno/diseno.md)).
>
> **Fecha**: revisado **a 2026-10-11** sobre `main` (`1e5f3d7`). Escrito el
> 2026-08-20 sobre `4620b91`, justo antes de que se demoliera el asistente de
> fases (`ce08a82`, `b4aa91a`).
> **Origen**: auditoría de cuatro frentes sobre `docs/` y sobre las 38.434 líneas
> de `lib/periodization/` + `lib/orchestrator/` + `lib/planning/`, verificada
> contra el código y contra la base de datos viva.
>
> **Qué cambió en la revisión del 2026-10-11.** §0.2 se reescribió desde el
> código (los motores, la Foto, los dos interruptores). Lo que describía código
> borrado —el wizard, `macro-pipeline.ts`, `micro-pipeline.ts`, el motor 3— sale
> del presente y queda en [Retirado](#retirado). Se corrigieron las afirmaciones
> que el código ya contradice (modalidad, días de descanso, PATH B, `run/`). La
> doctrina —§1, §2, §3 y §5, que son del entrenador— se conserva.
> **15-oct-2026 — dónde se planifica.** «Periodización» salió del menú y la
> pantalla del plan (`/periodization/[id]`) se retiró: un plan se crea, se
> fecha y se edita en el MAPA DE TEMPORADA (atleta: `/athletes/[id]/temporada`;
> grupo: `/athletes/grupos/[id]?tab=temporada`), cuyo único escritor de bloques
> es `escribirCambiosDeBloques`; la Foto se ve allí en solo lectura. El alta
> conversacional y sus endpoints LLM se retiraron (`createPeriodization` queda
> sin llamante), y el motor de la Foto (Rellenar/Regenerar), los objetivos de
> bloque, la individualización y «Generar semanas con IA» son funciones EN
> RESERVA (Ajustes › En reserva; apagadas por defecto). Lo que sigue describe
> el motor, que no cambió; donde dice «la vista del plan», léase esa reserva.
> **Ojo con los `fichero:línea`**: se midieron el 2026-08-20 y las líneas han
> derivado desde entonces (los ficheros crecieron); las de esta revisión que se
> volvieron a medir llevan el número nuevo. Ante la duda, busca el **símbolo**
> citado, no la línea.
>
> **Este documento es la vara.** Cualquier cosa que se construya después del
> núcleo —una pantalla, un agente, una exportación— se mide contra §1 (¿usa las
> palabras bien?), §2 (¿rompe alguna invariante?) y §3 (¿en qué escalón entra?).

---

## §0 · Cómo se lee esto

### 0.1 Los tres registros

Todo el documento distingue **tres cosas que no se pueden mezclar**, y cada
afirmación dice de cuál es:

| Marca | Significa | Cómo se prueba |
|---|---|---|
| **HOY** | Lo que el sistema hace ahora mismo | Lleva `fichero:línea` o `tabla.columna`. Si no lo lleva, no es HOY |
| **DOCTRINA** | Lo que dice el método del entrenador | Lleva la fuente: su histórico medido, un doc de `docs/metodologias/`, o una decisión suya fechada |
| **PROPUESTA** | Lo que este documento sugiere y **nadie ha aprobado** | Lleva la etiqueta explícita. Los números que aparezcan van marcados **«a calibrar»** |

Una regla que se repite en todo el repo y que este documento respeta: **los
parámetros de doctrina los calibra el entrenador, no el código.** Donde hace
falta un número que él no ha dado, aquí hay una propuesta marcada, nunca un
valor presentado como si fuera suyo.

### 0.2 El núcleo HOY, dicho de entrada

Nada de lo que sigue se entiende sin esto. Medido contra el código a 2026-10-11.

**Un solo camino crea un plan.** El asistente de fases (wizard macro/meso/micro,
`app/api/ai/orchestrate/`) se retiró el 2026-08-20; ver [Retirado](#retirado).

1. **Alta** — desde el 15-oct-2026, el borrador del mapa de temporada
   (`crearPlanDelAtleta`, `lib/periodization/mapa-temporada/plan-del-atleta-escritura.ts`;
   el del grupo en `lib/grupos/`), que escribe EXACTAMENTE los bloques del
   entrenador con `escribirCambiosDeBloques`, sin metodología ni objetivos de
   zona sembrados. El alta anterior, hoy sin llamante:
   `createPeriodization` (`app/(app)/periodization/actions.ts:240`):
   estructura de mesociclos (`lib/methodologies/propose-structure.ts`, o
   `lib/periodization/build-default-macro.ts` sin metodología; el taper sale de
   `taperWeeksForEvent`), objetivos de bloque (`proposeBlockObjectives`) y
   objetivos de zona (`seedMicrocycleZoneTargets`,
   `lib/methodologies/seed-zone-targets.ts`). Sus dos puntos con LLM —refinar
   la estructura y sugerir metodología— se retiraron con el alta conversacional.
2. **La Foto** — `fillFotoGridCore` (`lib/periodization/foto-fill-core.ts`, la
   lanzan «Rellenar foto»/«Regenerar» desde `foto-actions.ts` y los guardados
   de diales, modo de bloque y objetivo de periodo — todo ello, desde el
   15-oct-2026, funciones en reserva): horas por disciplina y
   semana (`seedPlanVolumeCore`), sesiones por zona (`computeZoneDistribution`)
   y, al final, el calendario.
3. **El calendario** — `assignCatalogWorkouts`
   (`lib/periodization/assign-catalog-workouts.ts`): resuelve cada slot a una
   coordenada del catálogo, elige el peldaño (`peldanoDelMotor`,
   `siguiente-peldano.ts`: el criterio único desde el 23-oct-2026) y el día
   (`session-scheduler.ts`). Sin LLM. La
   fuerza la coloca `assign-strength-sessions.ts`.

**Dos motores eligen entreno, no tres.** El de arriba (motor 1, el que escribe
`workout_assignments`) y la **generación semanal con IA** (motor 2,
`POST /api/ai/generate-week-v2`: `lib/ai/week-planner.ts` +
`lib/planning/workout-selector.ts` → `lib/orchestrator/peldano-selection.ts`),
que **no escribe el plan**: deja propuestas en `ai_workout_proposals` que el
coach acepta. Lo lanza «Generar semanas con IA» (función en reserva, un botón
por bloque en `/athletes/[id]/temporada/reserva`). El copiloto de planificación propone por su lado con tools
(`propose_assignment`, `compose_mesocycle`…), siempre como propuesta. Ver §4.2.

**Dos interruptores, apagados en el código.** Las dos capacidades nuevas del
motor 1 están construidas y cableadas detrás de variables de entorno, y con
ellas apagadas el plan sale bit a bit como antes:

| Interruptor | Variable | Qué hace encendido |
|---|---|---|
| **PATH B** (`path-b-config.ts`, `path-b-wiring.ts`, `generate-on-miss-production.ts`) | `MOTOR_PATH_B_GENERAR` | Cuando una `(disciplina, zona)` no tiene catálogo, GENERA la sesión en su zona (natación con `generateSwimSession`; bici/carrera con `findOrGenerateRung`, que declina si la zona entera está vacía) en vez de adaptar la vecina. Con presupuesto de generaciones por pasada |
| **Horizonte de materialización** (`doctrina-horizonte.ts`, `horizonte-materializacion.ts`, `materializacion-automatica.ts`) | `MOTOR_HORIZONTE_MATERIALIZACION` — o, sin ella, **por plan** con `periodizations.horizonte_activo = true` (`horizonte-del-plan.ts`; la columna llega con `20261011100600_horizonte_activo_por_plan.sql`) | Escribe entrenos solo en las semanas dentro del horizonte (2 por defecto, cascada plan → atleta) y materializa la semana entrante al abrir el plan, sin cron. Desde 2026-10-11 la fuerza respeta ese alcance y las semanas «previstas» no disparan `capa3_fallida` (`horizonte-encendido.test.ts`) |

El valor de esas variables en producción **no se ve desde el repo**: antes de
afirmar que algo «está encendido», se mira en Vercel.

**Este documento describe la ontología del motor 1**, que es el que manda.
Donde el motor 2 usa otro vocabulario o otra doctrina, se dice.

### 0.3 Qué archiva este documento

Estos cinco documentos de junio-2026 son **investigación bibliográfica nunca
implementada**. Los cinco tienen un único commit en toda su vida (el de alta,
`d8e2e69`). Describen un motor en pseudocódigo Python que no existe
(`load_methodology`, `generate_workouts_for_phase`,
`materialize_periodization_into_macros`: **0 ficheros** en todo el repo).

| Documento (ya en `docs/_archivo/`) | Qué lo sustituye |
|---|---|
| `MINIMAL_PERIODIZATION_SCHEMA.md` | §1 de este documento |
| `README-coaching-engine-schema.md` | §1 y §3 |
| `coaching-engine-parameter-schema.yaml` | §1.6 y §2 |
| `periodization-codification-guide.md` | §3 |
| `periodization-comparison-table.md` | §1.2 (conservar solo su bibliografía, L336-344) |

> **HECHO el 2026-08-21.** Los cinco están en
> [`_archivo/`](_archivo/README.md), y ANTES se cortó el puntero de
> `docs/bd/DATABASE_SCHEMA.md`, que los avalaba como documentación complementaria
> viva. Ese orden importaba: sin cortar el puntero, el archivado no sirve de nada
> — cualquier agente que leyera el esquema de BD seguiría llegando a ellos.

> **Ya hecho**: `docs/PLANIFICACION-referencia-entrenador.md` se retiró del RAG
> el 2026-08-20 (`scripts/seed-knowledge-base.ts:94`), con el motivo escrito en
> el propio fichero. Estaba sembrado como «metodología interna» y el copiloto
> citaba de él tres cifras que el motor contradice.

---

# §1 · EL VOCABULARIO

## 1.0 La regla que hace falta antes que las definiciones

> **Un concepto mal definido no rompe: degrada en silencio.** Desalinea a los
> agentes, envenena el RAG y hace que dos capas del producto se contradigan sin
> que nadie vea un error.

De ahí tres reglas de nomenclatura que este documento fija:

1. **Un nombre, un significado, en todo el sistema.** Si dos cosas distintas
   necesitan el mismo nombre, una de las dos se renombra. `loading_pattern`
   (§1.6 C1) es el contraejemplo vivo.
2. **Cuando hay traducción, hay UN traductor y está nombrado.**
   `lib/periodization/phase-map.ts` es el modelo: se autodeclara fuente única y
   dice por qué (`:11-14`). Todo diccionario duplicado es un bug futuro.
3. **El vocabulario cerrado se declara en código, no en un comentario.**
   `ZONE_CODES` (`zone-emphasis.ts:65`), `BLOCK_MODES` (`block-modes.ts:99`),
   `INTENT_DISCIPLINES` (`discipline-intent.ts:33`) son el patrón correcto.

---

## 1.1 El eje del TIEMPO — el esqueleto

### Macrociclo (`periodizations`)

**Qué es.** El plan entero de un atleta: de una fecha a otra, con una
metodología y —normalmente— un evento objetivo al final.

**Dónde vive.** `periodizations` — `athlete_id`, `start_date`, `end_date`,
`methodology_id` (**nullable**), `is_inverse_active`,
`preferences_text`, `recovery_cycle_weeks_override`.

**Valores.** Duración típica 8-24 semanas; hay planes de 38 y de 52.

**Con qué se confunde.**
- Con «temporada». Un atleta puede tener varios macrociclos en una temporada.
- El **evento objetivo NO vive aquí**. `periodizations.target_event` no existe
  (los docs de mayo lo dan por hecho). El evento vive en `athlete_goal_events`
  con prioridad A/B/C y distancia, y se resuelve en
  `lib/periodization/resolve-target-event.ts`.
- `methodology_id` es nullable: **HOY** un plan puede existir sin metodología
  (el alta usa entonces `buildAnchoredDefaultMacro`). El relleno silencioso con
  `"polarized_80_20"` que hacía el camino de IA murió con `macro-pipeline.ts`
  (`b4aa91a`).

### Mesociclo (`mesocycles`) — «bloque», en su boca

**Qué es.** Un tramo de 3-6 semanas con **una fase**, **un carácter** y **una
intención por disciplina**. Es la unidad donde el entrenador piensa: la escalera
del catálogo **es** el mesociclo.

**Dónde vive.** `mesocycles` — `phase_id` (FK a `training_phases`),
`order_index`, `start_date`/`end_date`, `loading_pattern`, `weekly_hours_target`,
`coach_block_mode`, `coach_block_objective`, `coach_limiter_discipline`,
`coach_block_adjusted`.

**Con qué se confunde.** Con «fase». Un mesociclo **tiene** una fase; una fase
puede repartirse en varios mesociclos. La fase es doctrina; el mesociclo es un
tramo de calendario.

### Microciclo (`microcycles`) — la semana

**Qué es.** Una semana ISO. `week_start` es **siempre lunes** y es único por
mesociclo.

**Dónde vive.** `microcycles` — `week_start`, `microcycle_type`, `target_tss`,
`notes`.

**Con qué se confunde.** Con «la foto de esa semana». La foto son **tres tablas
más**: `microcycle_plan_volume` (horas/sesiones por disciplina),
`microcycle_zone_distribution` (sesiones por zona × disciplina) y
`microcycle_zone_targets` (% por zona). El microciclo es la fila; la foto es lo
que cuelga de ella.

### Tipo de microciclo (`microcycles.microcycle_type`)

**Qué es.** El **carácter de carga** de la semana. Cinco valores, y cada uno
tiene un factor de volumen medido o declarado:

| Código | Qué es | Factor | Procedencia |
|---|---|---:|---|
| `CARGA` | Semana de referencia | 1,0 | por definición |
| `IMPACTO` | Semana de sobrecarga / pico del bloque | 1,1 | doctrina de bloque |
| `AJUSTE` | Semana recortada del taper | 0,8 | doctrina del taper |
| `REC` | Descarga | **0,70** (un 3+1; 0,80 · 0,75 · 0,70 · 0,65 según las cargas del ciclo) | decisión del entrenador del 17-oct-2026, `factor-de-descarga.ts`; su dato medido (P8) es 0,67 y se le parece |
| `RECU` | Descarga TOTAL (la excepción) | 0,4 | la semana de Navidad de su histórico |

`lib/periodization/microcycle-type-factors.ts` — fuente única de los factores
por tipo; el de `REC` lo lee de `lib/periodization/factor-de-descarga.ts`, que
es la verdad de la descarga.

**Con qué se confunde.**
- **REC ≠ RECU.** REC recorta el volumen **y conserva la calidad** (el recorte
  cae entero en el aeróbico). RECU baja también la intensidad. Confundirlos
  convierte una descarga en una semana perdida.
- **La descarga vale 0,70 en el código, no 0,67** (corregido el 23-oct-2026:
  este documento seguía diciendo 0,67). El 0,67 es su dato MEDIDO (P8, sus 11
  descargas de 2 años) y vive aparte como `VOLUMEN_DESCARGA_MEDIDO_P8`
  (`microcycle-type-factors.ts`), para quien hable de su historia: el corpus
  y los factores de transición y de «solo rodajes» del mapa. El factor del
  motor es el de `factor-de-descarga.ts` desde el 17-oct-2026 («la descarga
  quita demasiadas horas»), y el entrenador lo ajusta por bloque
  (`mesocycles.deload_factor`). Los documentos que dicen 0,5
  (`REPARTO-disciplinas-investigacion.md:45,160`,
  `bloque-motor-progresion-diseno.md:88,121,170`) son anteriores a los dos.
- Los docs viejos hablan de `intensity_target`. Esa columna nunca la escribió
  nadie (solo un script de demo) y se retiró el 2026-10-12
  (`20261012300000_retirar_columnas_huerfanas`): el eje real es
  `microcycle_type` + `target_tss`.

**Quién lo decide.** No el coach a mano por defecto: lo deriva
`resolveWeekPlansByMicrocycle` (`mesocycle-progression.ts`) a partir de la fase y
el número de semanas del bloque, y `fillFotoGridCore` lo escribe. El coach puede
pisarlo (`upsertMicrocycleType`).

### Patrón de carga (`loading_pattern`) — **el nombre más peligroso del repo**

**Qué es HOY.** Cuántas semanas de carga por cada semana de descarga dentro de
un mesociclo. Valores: `4+1 | 3+1 | 2+1 | 1+1 | custom`.

**Dónde vive.** `mesocycles.loading_pattern` y `template_blocks.loading_pattern`
(`lib/mcp/domain.ts:66`; CHECK en
`20260803093000_comment_on_core_tables.sql:141-142`).

**Con qué se confunde — y esto es una colisión real, no un matiz.**
`docs/_archivo/MINIMAL_PERIODIZATION_SCHEMA.md:97-113` declara un
`training_methodologies.loading_pattern` con valores
`polarized|threshold|pyramidal|block|linear`. **Esa columna no existe.** Un
agente que lea el doc y consulte `mesocycles.loading_pattern` obtiene `"3+1"` y
lo interpreta como «piramidal». Ver §1.6 C1.

**Estado real de la columna (importante).** **HOY es decorativa.** Se calcula
(`build-default-macro.ts:131`), se copia en plantillas
(`plan-templates.ts:128,183`), `foto-fill-core.ts:222` la **selecciona de la
BD**… y `resolveWeekPlansByMicrocycle` solo acepta `{id, phase}`
(`mesocycle-progression.ts:290-292`). La cadencia real la fija la **fase**
(`loadingPatternForPhase`, `mesocycle-progression.ts:56-72`: base→4+1,
build→3+1, peak→2+1, maintenance→3+1) — y para mesociclos de ≤5 semanas, que es
el caso real, ni siquiera eso: `singlePeakBlockSlots` pone **siempre una REC al
final**.

---

## 1.2 El eje de la INTENCIÓN — lo que el coach quiere de este tramo

### Fase (`training_phases.code`) — **cinco vocabularios, uno gana**

**Qué es.** El papel que un tramo del macrociclo juega en la preparación.

**Dónde vive.** `training_phases` (catálogo) ← `mesocycles.phase_id`.

**Los valores canónicos, HOY, son SEIS**:
`base · especifico · pico · descarga · transicion · mantenimiento`
(`20260524190000_periodization_schema.sql:13-18` +
`20260617155322_add_mantenimiento_transicion_phases.sql:14`).

**Y hay dos traducciones legítimas, con un solo traductor cada una:**

```
training_phases.code (6, español)   ── phase-map.ts:43 ──▶   MotorPhase (6, inglés)
base                                                          base
especifico                                                    build
pico                                                          peak
descarga                                                      taper
transicion                                                    recovery
mantenimiento                                                 base      ← colapsa a propósito

MotorPhase (6)  ── phase-map.ts:91 ──▶  FourPhase (4)   ← plantillas de zona y foto
base/recovery                            base
build                                    build
peak                                     peak
race/taper                               race            ← taper→race: la distribución
                                                            de intensidad del taper es
                                                            la de competición, no la de base
```

`lib/periodization/phase-map.ts` **se autodeclara fuente única y explica el
porqué** (`:11-14`): un whitelist ingenuo colapsaba todas las fases salvo `base`
al fallback, y el motor planificaba siempre como fase base aunque el microciclo
estuviera en pico.

**Con qué se confunde — el censo completo de los cinco vocabularios:**

| Fuente | Vocabulario | Veredicto |
|---|---|---|
| `PLANIFICACION-referencia-entrenador.md:105-110` | Pretemporada / Prep. general / Prep. específica / Taper | ❌ no existe en ningún sitio del código |
| `coaching-engine-parameter-schema.yaml:29` | base / specific / peak / taper | ❌ no existe |
| `MINIMAL_PERIODIZATION_SCHEMA.md:33`, `CREAR-METODOLOGIA…md:109-116` | base / build / peak / race | ⚠️ es el **legacy de 4**, sigue aceptado en el CHECK |
| `IMPLEMENTATION_PLAN.md:241` | base / especifico / pico / descarga / transicion (5) | ⚠️ le falta `mantenimiento` |
| **Código HOY** | **base / especifico / pico / descarga / transicion / mantenimiento (6)** | ✅ **manda** |

Las **4 legacy siguen vivas en la misma columna** que las 6, «for backward
compat», y lo dice la propia migración
(`20260620200000_methodology_phase_directives.sql:1-28`). El traductor en ese
sentido es `fromMetaPhase` (`propose-structure.ts:131`), que va de la meta-fase
de 4 al `training_phases.code` real por coincidencia de subcadena.

> **Y hay una SEGUNDA colapsación, distinta, y es correcta.**
> `lib/planning/workout-selector.ts::mapToWeekPlannerPhase` colapsa
> `taper → peak`, no `taper → race`, porque razona sobre el **patrón de la
> semana** (una semana reducida de pico), no sobre el **reparto de zonas**. Son
> dos doctrinas distintas a propósito, y `phase-map.ts:82-88` lo documenta. Que
> nadie las «unifique».

**PROPUESTA de higiene.** Ningún consumidor nuevo debe escribir el diccionario
español→inglés: importa de `phase-map.ts`. Y ningún doc nuevo puede presentar
uno de los dos juegos como «el único» — miente por omisión.

### Metodología (`training_methodologies`)

**Qué es.** La escuela de periodización que fija **el reparto de zonas por
(fase × banda de distancia)** y las directrices por fase.

**Dónde vive.** `training_methodologies` con dos tablas hijas:
- `methodology_zone_templates` — `(methodology_id, phase_code, zone_code,
  target_pct, **distance_band**)`. La quinta columna es la que casi todos los
  docs viejos olvidan, y es la que hace que un Ironman y un sprint no reciban
  el mismo reparto.
- `methodology_phase_guidance` — `phase_focus`, `ai_guidance`, `weekly_pattern`,
  `warnings`, `tss_weekly_min/max`, `quality_sessions_per_week` (**smallint, por
  fase**), `deload_volume_reduction_pct`, `taper_strategy`,
  `continuity_target_by_zone`.

**Valores.** **NUEVE códigos**, no seis (`lib/methodologies/queries.ts:18`):
`polarized_80_20`, `threshold_sweet_spot`, `pyramidal`, `friel`, `block_issurin`,
`linear_matveyev`, `cejuela`, `daniels_vdot`, `pfitzinger`.

**DOCTRINA.** La **ancla del proyecto es `cejuela`** (`lib/mcp/domain.ts`,
`listMethodologies` devuelve `ancla: "cejuela"`): ECO como moneda primaria,
zonas ancladas a VT1/VT2, distribución y periodización de esa escuela.

**Con qué se confunde.**
- Los docs de junio usan **códigos que no existen**: `friel_ftp`,
  `coggan_threshold`, `matveyev_linear`, `polarized` a secas.
- `README-coaching-engine-schema.md:83,214` dice «Matveyev: **unsupported, skip
  it**». Está implementado, activo, con ratios propios y zonas sembradas. Un
  agente que siga el doc rechazaría una metodología del producto.
- **La metodología NO fija el taper.** Lo fija prioridad × distancia × longitud
  del plan (§3, escalón E2).
- `RATIOS` (`propose-structure.ts:81`) son las proporciones de fase por
  metodología, y su campo `race` es **fallback**: con evento y distancia
  conocidos manda `taperWeeksForEvent`.
- No hay ninguna vía de **alta** de metodología desde la app. Entran por
  migración SQL. `CREAR-METODOLOGIA-cuestionario-entrenador.md` promete lo
  contrario.

### Banda de distancia (`DistanceBand`)

**Qué es.** El eje de **especificidad**: `long | short | all`
(`zone-emphasis.ts:63`), derivado de la distancia del evento por
`distanceToBand` (`:110`).

**Por qué existe.** «Lo específico» de un Ironman es Z3-Z4 (ritmo de
competición); lo específico de un sprint es Z5+. Sin este eje, «énfasis en lo
específico» empuja siempre hacia arriba y arruina el plan de larga.

**Con qué se confunde.** Con la **distancia** del evento (`sprint | olympic |
70.3 | ironman | half_marathon | marathon | 5k | 10k | ultra | custom`). La
distancia es el hecho; la banda es su proyección en tres cubos, y es la que
indexa `methodology_zone_templates`.

**Cuidado.** `all` no es «todas»: es «genérico, sin especificidad». Una consulta
de plantillas de zona **sin filtrar por banda** devuelve las 24 filas de las tres
bandas y gana una arbitrariamente. Ese es exactamente el bug que la RPC
`orchestrate_macro_materialize` arrastraba
(`20260812072301_…sql:381-390`): un Ironman recibía Z5=3% y Z6=2% cuando su
doctrina dice cero en ambas. Se cerró por retirada, no por arreglo: su único
llamante era el asistente de fases (`ce08a82`). La RPC sigue definida en la BD
con EXECUTE revocado (`20260820203000_revoke_orchestrate_rpcs_wizard_retirado.sql`),
y su envoltorio `callMacroMaterialize` (`lib/orchestrator/db-helpers.ts`) sigue
en el árbol **sin consumidor** a 2026-10-11.

### Modo de bloque (`mesocycles.coach_block_mode`)

**Qué es.** El **carácter** que el coach le pide a un mesociclo, en su idioma, no
en sliders. Cuatro valores (`block-modes.ts:97`):

| Modo | Horas | Distribución |
|---|---|---|
| `base` | ↑ | hacia Z1/Z2 |
| `calidad` | = | hacia **la calidad de SU distancia** (Z3-Z4 en larga, Z5+ en corta) |
| `descarga` | ↓↓ (×0,70, `DELOAD_HOURS_MULTIPLIER` = `FACTOR_DESCARGA_POR_DEFECTO`) | conserva la calidad: el recorte cae entero en el aeróbico |
| `afinamiento` | ↓ (×0,88) | mantiene la calidad de su distancia |

**Con qué se confunde.**
- Con la **fase**. La fase es doctrina de la metodología; el modo es la voz del
  coach encima. `suggestBlockModeByPhase` (`block-modes.ts:274`) propone uno a
  partir de la fase, pero el coach manda.
- Con el **tipo de microciclo**. El modo es del **bloque**; el tipo es de la
  **semana**. `descarga` + semanas `RECU` es la vía para «apágalo todo».
- Con los **diales**. El modo se traduce a diales, no los sustituye.

### Objetivo de bloque (`mesocycles.coach_block_objective`)

**Qué es HOY.** Una **frase libre** del coach sobre el bloque.
**Y HOY nadie la lee en el motor**: es inerte. Por eso
`proposeBlockObjectives` deliberadamente **no la propone**
(`propose-block-objectives.ts:28-30`): proponerla generaría ruido que el coach
tendría que borrar.

**Con qué se confunde.** Con el **objetivo de sesión** (§1.3), que es un código
cerrado del catálogo, y con el **objetivo de periodo** (abajo), que sí mueve el
motor.

### Intención por disciplina (`mesocycle_discipline_intent`)

**Qué es.** Por cada mesociclo, qué disciplinas participan y con qué énfasis.
**La EXISTENCIA de la fila es el dato**: «esta disciplina entra en este bloque».

**Dónde vive.** `mesocycle_discipline_intent` — `(mesocycle_id,
discipline_code)`, `intent_text`, `quality_emphasis` (−2..+2), `quality_band`
(`mid | high | null`).

**Valores de disciplina** (`discipline-intent.ts:33`): `natacion · ciclismo ·
carrera · gimnasio`.

**Con qué se confunde.** **La fuerza es una disciplina AQUÍ y solo aquí.**
`gimnasio` entra en `INTENT_DISCIPLINES` pero **no** en `ENDURANCE_DISCIPLINES`
ni en la rejilla de zonas: una sesión de fuerza no tiene zona aeróbica, su dosis
es series × reps × %1RM. Esta es la capa de **intención**, no la de reparto.

### Diales del coach (`coach_dial_overrides`)

**Qué es.** Tres mandos por plan, con valor en `[−1, +1]`
(`dial-actions.ts:34-36`):
`volume_vs_intensity` · `progresion_base_vs_especifico` · `limiter_emphasis`.

**Con qué se confunde.** `volume_vs_intensity` hace **dos cosas** por dos vías
distintas y no se suman: mueve el **presupuesto de horas** ±12%
(`seed-plan-volume-core.ts:366-378`) y mueve el **énfasis de zona** vía
`applyZoneEmphasis`. Son ejes distintos que se componen; el modo de bloque
**sustituye** el acople de horas, no se suma a él (`block-modes.ts:61-65`).

### Objetivo de periodo (`period_objectives`)

**Qué es.** Una intención del coach acotada a `(disciplina × rango de semanas)`
que se traduce en un `zone_weight_delta` y un `volume_delta_pct`.

**Regla dura.** Un objetivo **aceptado** (`status='accepted'`) **SUSTITUYE** el
resultado de `applyZoneEmphasis` para esa disciplina/semana; **nunca se
multiplica con él**. La cuenta vive en un solo sitio
(`lib/periodization/objetivo-de-periodo.ts`) y su docblock cuenta la vez que se
desincronizó: una copia se quedó con la regla vieja del suelo del 2% y resucitó
Z5-Z8 durante seis semanas — intensidad que nadie prescribió, propagada al
calendario.

---

## 1.3 El eje del CONTENIDO — de la intención al entreno concreto

### Zona (`Z1`–`Z8`)

**Qué es.** El escalón de intensidad, **relativo al umbral del atleta**, nunca
absoluto.

**Valores.** **OCHO**: `Z1..Z8` (`zone-emphasis.ts:65`;
`20260528000000_athlete_thresholds_and_zones.sql:49`). Z4 cruza el 1,0 del
umbral.

**La cascada del ritmo real** (`doctrina-escalera.md` §2.8): `level_thresholds`
(referencia por nivel × disciplina) → `athlete_thresholds` (el umbral canónico,
lo escribe **solo el coach**) → `athlete_zone_overrides` (override por zona), con
`zone_definitions` dando el `pct_low`/`pct_high` de cada zona sobre el umbral.

**DOCTRINA innegociable.** *El peldaño es zona-relativo y jamás lleva ritmo
embebido.* La prescripción dice `19x1000 Z3`; el ritmo lo pone después el atleta
concreto vía esa cascada. Cualquier tiempo que aparezca en la contabilidad del
catálogo es **referencia de dosis, no prescripción de ritmo**.

**Con qué se confunde.**
- **Z1-Z5 de los docs de junio.** Cuatro documentos (`MINIMAL…`,
  `README-coaching-engine…:216`, `comparison-table:22`, `yaml:30`) razonan sobre
  cinco zonas. El sistema tiene ocho, y hay una migración cuyo nombre es
  literalmente el arreglo de ese error
  (`20260614120000_fix_microcycle_zone_targets_zone_code_z1_z8.sql`).
- **Zona ≠ macro-Z1 de Cejuela.** En la taxonomía Cejuela, Z1 y Z2 juntas son
  «la base aeróbica». `session-objective.ts` lo trata así:
  `isAerobicBaseZone(zone)` es `Z1 || Z2`.
- **Zona dura ≠ Z5+.** `isHardZone` (`session-scheduler.ts:143`) corta en **Z4**.
  El suelo del 2% corta en Z1/Z2. Tres cortes distintos sobre el mismo eje, cada
  uno con su razón; ninguno es «la zona alta».

### Objetivo de sesión (`objectives.code`)

**Qué es.** El **propósito exacto** de una sesión. Es lo que convierte un slot
«Z2» —que es ambiguo— en una coordenada del catálogo.

**Dos familias** (`session-objective.ts:22-30`):
- **BASE (Z1/Z2), por FUNCIÓN**: `recuperacion · base_aerobica · salida_larga ·
  tecnica`. **La larga es ortogonal a la zona**: un rodaje largo puede ser Z1
  (típico Ironman) o Z2, y prioriza sobre recuperación/base.
- **CALIDAD (Z3-Z8), los 5 del scaffold**: `desarrollo_activar ·
  desarrollo_habilidad · desarrollo_progresion · desarrollo_generico ·
  mantenimiento`.

**GOTCHA verificado en BD.** Los objetivos de base **no existen como filas de
`objectives`**: los bloques Z1/Z2 están tagueados con códigos de calidad. Por eso
el match del catálogo es jerárquico (§1.3, «coordenada»).

**Cuál toca en cada fase** — `QUALITY_OBJECTIVE_BY_PHASE`
(`session-objective.ts:83`): base→progresión, build→genérico, peak→habilidad,
taper→activar, maintenance/transition→mantenimiento. Está marcado
**[heurística]** en el propio fichero: **el coach lo calibra** (§5, A8).

### Coordenada

**Qué es.** La tupla `(disciplina × zona × objetivo × nivel)` — más el flag
`esLarga`. Es **el contrato entre el motor y la biblioteca**: tiene un UNIQUE en
`workout_blocks`, así que una coordenada identifica exactamente una celda.

**Cómo se resuelve** (`resolve-catalog-workout.ts:260-284`), en tiers, y **nunca
inventa**:
1. `(disciplina, zona, nivel, objetivo)` exacto
2. `(disciplina, zona, nivel)`
3. `(disciplina, zona, objetivo)`
4. `(disciplina, zona)`
5. Si no hay nada en esa `(disciplina, zona)` → **`null`**, y el motor adapta el
   vecino de zona marcando `generated_status='pending'`.

### Celda — **es una MATRIZ, no una lista**

**DOCTRINA suya, 2026-08-14 + revisión 2026-08-19.** Una celda del catálogo no
es una lista de peldaños: es una rejilla.

```
              vol×1      vol×1,1     vol×1,2    →  EJE VOLUMEN (la dosis)
  fila 1      .......    .......     .......
  fila 2      .......    .......     .......
  fila N      .......    .......     .......
     ↓
  EJE DENSIDAD — mismo volumen, más concentrado (trozos más largos o
  menos descanso). «Es la opción 1 pero en la columna, hacia abajo,
  porque es más concentrado manteniendo volumen» (él, 2026-08-19).
```

**Lo que cambió el 2026-08-19 y hay que retener**: la fila **dejó de ser el
tamaño de trozo** y pasó a ser **densidad**, de la que el tamaño de trozo y el
descanso son dos expresiones. Su escalera de carrera·Z4·activar·N1 son diez
peldaños que son todos `10x2'Z4` y solo cambian el descanso: con la vara vieja
los diez eran la MISMA casilla. Medido sobre 3.390 peldaños suyos: la vara nueva
saca 2.714 filas frente a 1.673, y baja las casillas con entrenos apilados del
23,7% al 8,2%.

**Y las 10 filas pasaron de techo a SUELO**: «esto tendría que tener 10 filas
para todos los volúmenes, MÍNIMO, porque no aparecen» (él). (`lib/workouts/cell-matrix.ts`,
que guardaba los dos criterios, se retiró el 2026-10-15: la rejilla de un nivel
ya no son filas de volumen sino SUS peldaños con sus derivadas, ver
`docs/specs/rejilla-derivada/propuesta.md`.) Ver §5, A9.

### Peldaño — **son DOS ejes, no uno**

**«Peldaño» es SU palabra**: cualquier paso de una progresión. Y el hallazgo
estructural de `doctrina-escalera.md` §1 es que significa **dos cosas
distintas**:

| Eje | Dónde vive HOY | Qué escala | Evidencia |
|---|---|---|---|
| **Peldaño-tier** (consolidación) | `workouts.variation_index` (1..10) | **MISMA dosis**, menos fragmentación | iso en 8-9 de cada 10 peldaños de los 28 bloques muestreados |
| **Peldaño-semana** (dosis) | El calendario | Volumen **×1,20 mediano** al subir (65% entre +10% y +20%) | R3, 75 subidas medidas |

**Consecuencia, dicha por la propia doctrina**: *«Hoy ambos ejes van aplastados
en un solo índice.»* La escalera semanal no debería recorrer el
`variation_index` como si fuera carga. Ver §5, A4.

**Con qué se confunde.** Con «nivel». Un peldaño se mueve **dentro** de una
celda; el nivel **cambia de celda**. Y la correlación mandaba: `corr(nivel,
volumen) = +0,95`, mientras que en el eje variación el volumen se mantiene.

### Nivel (`N1`–`N10`)

**Qué es.** La competencia del atleta **en una disciplina**, del 1 al 10.

**Dónde vive.** `athlete_levels` (catálogo N1..N10) ←
`athlete_discipline_levels` (una fila por atleta × disciplina, **independientes
entre sí**) y `workout_blocks.level_id` (el nivel de la celda).

**Con qué se confunde — y aquí hay tres números distintos en producción:**

| Sitio | Nivel asumido cuando no hay dato |
|---|---|
| `assign-catalog-workouts.ts:1348` | **6** |
| `lib/orchestrator/resolve-athlete-context.ts:77,93,99` | **5** |
| El aviso que el coach lee (`plan-warnings.ts:425`) | dice **«N5»** |

Y agregan distinto: uno hace **media redondeada** de las tres disciplinas, el
otro **mínimo**. El aviso nombra el valor que el motor de calendario **no usa**.
Ver §5, A5.

**Segunda confusión — CERRADA el 12-oct.** `athletes.current_fitness_level`
(`weak|strong`) era **un segundo sistema de niveles solapado**, con **cero
lectores** en el motor. Se retiró (migración `20261012500100`): la cabecera del
plan y el copiloto de alta pintan ahora el N1-N10 por disciplina
(`lib/athletes/niveles-por-disciplina.ts`). Ver §5, A6.

### Familia (`workout_families`) y regla de escalado

**Qué es.** El entreno lógico que **ata los diez niveles**. Una familia tiene un
nivel **ancla** (canónicamente N10) y una `scaling_rule` que dice cómo se
encoge hacia abajo.

**Regla verificada.** `(family_id, level_id)` ↔ `workout_blocks` es **1:1**
(338 bloques con familia = 338 pares): «la familia a MI nivel» identifica
exactamente un bloque y sus ≤10 peldaños.

**DOCTRINA del escalado** (`lib/library/default-scaling-rule.ts`): la dirección
depende de **zona** (Z4-Z8 comprimen más entre niveles que Z1-Z3), de
**metodología** y de **fase**. Y la regla se emite en **modo relativo** (el nivel
ancla = 1,00): antes se emitían absolutos con un `REFERENCE_VALUE` inventado y
`8x100`, `4x1'` y `14x50` colapsaban a la misma escalera.

**Con qué se confunde.** Con la escalera de una celda. La familia es el eje
**vertical** (niveles); la escalera es el eje **dentro** de un nivel (peldaños).
La propagación entre niveles **se aborta si falta la regla de escalado**.

### Dureza (`workouts.hardness`)

**Qué es.** Cuánto cuesta un entreno **a volumen-en-zona constante**. Es
**derivada**, nunca se edita a mano, y sale de `workouts.structure`.

**Dos dimensiones, las dos de SU Excel, las dos en [0,1]**
(`lib/workouts/hardness.ts`):
- **DENSIDAD** — fracción del tiempo total que se pasa en zona.
  `8x3'Z4 r=2' → r=30"`: 0,60 → 0,86.
- **CONTINUIDAD** — fracción del trabajo que va en el trozo más largo.
  `9x2' → … → 18' seguidos`: 0,11 → 1,00.

**Los pesos NO se ponen a ojo**: se contrastan contra **el orden que el propio
coach dio a sus 255 escaleras completas**. Su orden es la verdad; la medida solo
intenta reproducirlo.

**Con qué se confunde.**
- Con TSS. La dureza es forma a dosis constante; el TSS es dosis.
- Con la zona. Un Z4 continuo y un Z4 muy troceado tienen la misma zona y
  distinta dureza — eso es justamente lo que mide.
- `densityReliable = false` cuando el entreno mezcla unidades (trabajo en metros
  con descansos en tiempo, que es su notación normal): ahí la dureza se apoya
  **solo en continuidad**. Ignorar ese flag infla la densidad.

### Semántica de progresión (`workout_blocks.progression_semantics`)

**Qué es.** Cómo se lee la escalera de una celda, **en dos ejes**:
- `direccion`: `hacia_continuo` (una rampa: se funden las piezas, encoge el
  descanso) o `rotacion` (se rotan formas del repertorio a volumen fijo — **la
  dureza sube y baja adrede y eso NO es un dato roto**).
- `volumen_zona`: `constante` o `creciente`.

**Sembrado** el 2026-08-05 en las 322 celdas con ≥8 peldaños (265 rampas / 57
rotaciones; 249 constantes / 73 crecientes), todas con `origen='agente'` — el
lápiz rojo del coach corrige encima.

**Regla del parser, a rajatabla**: ante la duda, `null`. Un `null` significa «no
sé qué progresión es esta celda» y el motor lo traduce a «haz lo de siempre» (la
rampa por dureza). **Nunca** a «es una rampa». Inventar una semántica es peor que
no tenerla: cambia el entreno que recibe el atleta sin que nadie lo haya dicho.

---

## 1.4 El eje del ATLETA — dónde entra la persona

### Limitador (`athletes.performance_limiter_{swim,bike,run}`, `mesocycles.coach_limiter_discipline`)

**Qué es.** La disciplina que frena el rendimiento del atleta y que merece
prioridad.

**Dos formas, y no son la misma.**
- **Declarado** — lo dice el coach en la ficha
  (`resolveDeclaredLimiter`, `seed-plan-volume-core.ts`). Es el valor POR
  DEFECTO; `mesocycles.coach_limiter_discipline` es el OVERRIDE de un bloque y
  NULL significa «hereda la ficha». Todas las vías (horas, zona al crear,
  clonar, re-sembrar o insertar un bloque, foto, avisos, diales) lo resuelven
  con `resolveEffectiveLimiterDiscipline`; crear el plan ya NO copia el de la
  ficha en cada bloque (lo congelaba; corregido el 12-oct, migración
  `20261012500000`).
- **Medido** — la brecha entre niveles por disciplina
  (`computeGapNormalizado`), que alimenta `computeLimiterVolumeBonus`
  (`discipline-volume.ts:604`).

**Qué mueve HOY.** Dos cosas, no una: **frecuencia** (+1 sesión a la disciplina
más débil) y **volumen** de forma continua (bonus proporcional a la brecha,
fuerza `DEFAULT_LIMITER_K = 0,10`, `discipline-volume.ts:507`). Además hay un
sesgo de **zona** (`limiter_zone_bias`) y un dial (`limiter_emphasis`) que lo
escala.

**Con qué se confunde.** `REPARTO-disciplinas-investigacion.md` §3c dice que el
limitador solo mueve **frecuencia**. Eso era verdad en junio.

### Los datos de la ficha, y cuáles mueven el plan

| Dato | ¿Entra en el motor determinista? | Dónde |
|---|---|---|
| `weekly_hours_target` | **Sí** — es el presupuesto | `seed-plan-volume-core.ts:351-361` |
| `max_weekly_hours` | **Sí** — techo duro, re-escala todo el reparto | `seed-plan-volume-core.ts:541-542` |
| `min_weekly_hours` | **NO** en el determinista; **sí** en el motor LLM | `workout-selector.ts:339` |
| `available_days` | **Sí** | `:392`, `assign-catalog-workouts.ts:1349-1358` |
| `includes_gym` | **Sí** | `:362` → `doctrina-gimnasio.ts:220` |
| `performance_limiter_*` | **Sí** | `:252-274` |
| `athlete_discipline_levels` | **Sí** — nivel real por disciplina | `:207-235` |
| `athlete_injuries.restrictions` | **Sí** | `foto-fill-core.ts:451` |
| `equipment_profile` (días de piscina) | **Sí** | `assign-strength-sessions.ts:223,239` |
| CTL de hoy (al vuelo, `ctlAnclaDeHoy`; la columna `current_ctl` se retiró el 2026-10-11) | **Sí**, pero solo como cap de rampa y una vez | `foto-fill-core.ts` → `lib/periodization/ctl-de-hoy.ts` |
| `birthdate` (edad) | **NO** — la leía el macro-pipeline retirado; hoy solo el copiloto y la proyección ATP | `lib/ai/tools.ts`, `lib/planning/fetch-proyeccion-atp.ts` |
| **`recovery_cycle_weeks`** | **Sí** desde 2026-08-21 — cadencia de descargas Y troceado | `ciclo-de-recuperacion.ts` → `mesocycle-progression.ts` + `build-default-macro.ts` |
| **`current_fitness_level`** | **NO** — y se pinta | `:291` |
| **`athletes.modality`** | **Sí** desde 2026-08-29 — manda la ficha | `lib/periodization/modalidad.ts` → `seed-plan-volume-core.ts`, `foto-fill-core.ts` (§1.6 C4) |
| **`athlete_physiology` entera** | **NO** — cero lectores en `lib/periodization/` | — |

Las filas en negrita que dicen NO son **la parte que miente**: la pantalla
certifica un dato que no mueve ni un minuto. §5 y §3.10 tratan cada una.
(`recovery_cycle_weeks` estuvo en esta lista hasta el 2026-08-21 y
`athletes.modality` hasta el 2026-08-29 — ya no.)

### Ciclo de recuperación (`athletes.recovery_cycle_weeks`)

**Qué es.** Cada cuántas semanas descarga este atleta. Validado 2-8, editable
por coach y atleta, pintado en la cabecera del plan, leído por el copiloto de
chat (`lib/ai/tools.ts:384`), por el MCP — **y por el motor, desde 2026-08-21**.

**Semántica (decisión del entrenador, 2026-08-21, cerró A1):** **N = semanas de
CARGA antes de la descarga** — «3» es el patrón `3+1` (ciclo de 4 semanas), el
mismo vocabulario que `loading_pattern`.

**Cómo entra.** Cascada **plan → atleta → doctrina por fase**
(`lib/periodization/ciclo-de-recuperacion.ts`, calcada de `resolverHorizonte`):
`periodizations.recovery_cycle_weeks_override` (con escritor desde 2026-08-21:
`upsertRecoveryCycleOverride`, `foto-actions.ts`) gana al campo del atleta, y
sin ninguno el motor hace lo de siempre (la fase decide, null = HOY bit a bit).
Muerde en las DOS mitades: la ondulación (`mesocycleWeekPlan`, opción
`cicloSemanasDeCarga` — la regla de resolución cuando el bloque no es múltiplo
del ciclo está en el docblock de `cicloBlockSlots`: cede el CICLO, nunca el
bloque ni su REC de cierre) y el troceado (`idealBlockWeeks` en
`build-default-macro.ts` + `nudgeWeeksTowardCycle` en `propose-structure.ts`).
La cabecera del plan pinta ahora el valor RESUELTO con su origen
(`CicloRecuperacionField`).

### Modalidad — **dos vocabularios, UN traductor (desde 2026-08-29)**

| Fuente | Valores |
|---|---|
| Ficha del atleta (`lib/schemas.ts:173`) | `triathlon · running_only · cycling_only · swimming_only` — **sin duatlón** |
| Motor (`discipline-volume.ts:22`) | `triathlon · running · cycling · swimming · duathlon` |

Hasta 2026-08-29 **la modalidad del plan no salía de la ficha**: salía del
**evento**, y sin evento vinculado devolvía `"triathlon"` — **a un corredor puro
sin evento se le sembraba un reparto de triatlón**, con el único aviso
(`sin_evento`) hablando de la falta de evento y no de la modalidad asumida.

Hoy **manda la ficha** y la traducción entre los dos vocabularios vive en UN
sitio, `lib/periodization/modalidad.ts` (`modalidadDeFicha`), que es también
donde se declara el vocabulario cerrado de la columna (`MODALIDADES_FICHA`, que
importan los esquemas de zod para no poder divergir del CHECK). La precedencia y
sus avisos, en §1.6 C4.

---

## 1.5 Las tres monedas de carga

El sistema mide carga de tres formas, y **no son intercambiables**:

| Moneda | Qué mide | Dónde vive | Cuándo se usa |
|---|---|---|---|
| **Horas** | Tiempo | `microcycle_plan_volume.planned_duration_s` | El presupuesto. Es la moneda del reparto por disciplina — y **decide cuánto dura cada sesión**: el motor reparte las horas de la semana entre sus rodajes Z1/Z2 y la larga (la calidad y lo que va en metros conservan su dosis), así que la Foto y el calendario suman lo mismo ±10 % (`duracion-al-presupuesto.ts`, desde el 13-oct; antes el calendario llegaba al doble) |
| **TSS** | Carga con intensidad, modelo TrainingPeaks | `microcycles.target_tss`, `workout_assignments.planned_tss`; el PMC NO se guarda: se calcula al vuelo (`lib/strava/metrics-sql.ts`) | Rampa, CTL/ATL/TSB, avisos de riesgo |
| **ECO** | Escuela Cejuela: minutos en zona × valor de zona × **factor de disciplina** | Calculado (`lib/planning/eco-load.ts`), no persistido | La moneda **primaria de la doctrina ancla** |

**Los factores de disciplina de ECO**: carrera 1,0 · natación 0,75 · ciclismo
0,5. Consecuencia directa y contraintuitiva: **1 h de carrera equivale a 2 h de
bici**. Una semana con mucha bici y poca carrera tiene un reparto de horas muy
distinto al reparto de ECO — y `eco-load.ts` existe precisamente para hacer
visible esa diferencia.

**Con qué se confunde.** `eco_planned` en la foto es **pura intención**
(horas × %zona); `eco_real` necesita sesiones ejecutadas. Y
`planned_load_is_estimate` **no** es la señal de «esta semana no tiene entrenos»:
es la señal de «el atleta no ha completado nada con `actual_tss`». Son preguntas
distintas.

---

## 1.6 LAS COLISIONES — resueltas, con veredicto

### C1 · `loading_pattern` — dos semánticas incompatibles → **gana «semanas carga+descarga»**

| Lectura | Fuente | Veredicto |
|---|---|---|
| Escuela de periodización (`polarized`, `pyramidal`…) en `training_methodologies` | `MINIMAL…md:97-113`, `yaml:79` | ❌ **la columna no existe** |
| Semanas carga+descarga (`4+1`, `3+1`…) en `mesocycles` y `template_blocks` | `lib/mcp/domain.ts:66`, CHECK en BD | ✅ **gana** |

Mismo nombre, otra tabla, otro tipo, otro significado. Un agente que lea el doc y
consulte la columna real obtiene `"3+1"` y lo interpreta como una escuela.
**Regla nueva: la escuela de periodización se llama SIEMPRE «metodología»
(`methodology_code`), nunca «loading pattern».**

### C2 · Fases — cinco vocabularios → **ganan las 6 de BD, con dos traductores nombrados**

Resuelto en §1.2. En corto:
- **Canónico**: los 6 `training_phases.code` en español.
- **Traductor 1**: `phase-map.ts:43` (BD → `MotorPhase`, 6 en inglés).
- **Traductor 2**: `phase-map.ts:91` (`MotorPhase` → `FourPhase`, para
  plantillas de zona y foto). `taper → race`.
- **Traductor 3, legítimo y distinto**: `workout-selector.ts::mapToWeekPlannerPhase`
  colapsa `taper → peak`, porque razona sobre el **patrón de la semana**, no
  sobre el reparto de zonas.
- **Traductor inverso**: `fromMetaPhase` (`propose-structure.ts:131`), de las 4
  legacy al `training_phases.code` real.
- **Prohibido**: escribir un cuarto diccionario español↔inglés en cualquier sitio.

### C3 · Zonas — Z1-Z5 vs Z1-Z8 → **ganan las OCHO**

Cuatro documentos de junio razonan sobre cinco zonas. El sistema tiene ocho desde
`20260528000000_athlete_thresholds_and_zones.sql:49`, hay una migración cuyo
nombre es el arreglo del error, y los seeds traen 180+ filas de Z6/Z7/Z8. El
cuestionario del entrenador (jun-15) ya decía ocho, **seis días antes** que los
docs que dicen cinco.

### C4 · Modalidad — ficha vs motor → **RESUELTO 2026-08-29: manda la FICHA**

Dos enums que no casan (§1.4) y un tercer hecho: la modalidad efectiva salía del
**evento**, no de la ficha — y `athletes.modality` no se leía en NINGÚN punto de
`lib/periodization/*`.

**Veredicto del entrenador**: «la ficha del atleta para toda la información que
sale, y luego la prueba objetivo». Precedencia **`ficha → evento → aviso`**, al
revés de lo que proponía este documento:

- **Manda `athletes.modality`.** Un corredor puro sigue siéndolo aunque le
  enganchen un triatlón.
- **El evento AFINA donde la ficha no llega**: la ficha no tiene duatlón, así que
  ficha `triathlon` + evento de duatlón planifica duatlón. Es el único
  refinamiento, y no es teórico — 2 de los 28 atletas de la base están ahí.
- **Sin ninguno de los dos** se asume triatlón y se AVISA: `modalidad_asumida`,
  hermano de `horas_asumidas`/`dias_asumidos`. Cualquier otra divergencia
  ficha↔evento mantiene la ficha y levanta `modalidad_contradictoria`.

**Traductor ÚNICO y nombrado**: `lib/periodization/modalidad.ts`
(`modalidadDeFicha` · `resolveModality` · `disciplinesForModality` ·
`resolverModalidad`). Absorbió los tres diccionarios que vivían sueltos — el
`as Modality` mentiroso de `lib/ai/tools.ts`, el `sportCodeByModality` escrito
DOS veces en `workout-selector.ts`, y `getEnduranceDisciplines` (retirado). El
`as Modality` no era cosmético: dejaba `FALLBACK_WEEKLY_HOURS["running_only"] →
undefined → .beginner → TypeError` armado para los 6 atletas mono-deporte.

**Queda pendiente** (migración, no hecha): añadir `duathlon` al CHECK de
`athletes.modality` y a la ficha, para que la modalidad se pueda declarar entera
sin depender del evento. Ver §5, A3.

### C5 · «Peldaño» — dos ejes aplastados en uno → **resuelto conceptualmente, no en código**

`variation_index` lleva el eje de **consolidación**, pero la escalera semanal lo
recorre como si fuera **dosis**. La doctrina separa los dos ejes; el motor no.
Ver §5, A4.

### C6 · Nivel asumido — tres valores → **hay que unificar antes de preguntar**

6 en el motor de calendario, 5 en el de contexto, «N5» en el aviso. Cualquier
pantalla que pregunte al coach por «el nivel asumido» preguntaría por un número
que el motor no usa. **Primero se unifica, después se pregunta.** Ver §5, A5.

### C7 · «Materializar» — dos significados → **el nombre ya está ocupado**

| Uso | Qué materializa |
|---|---|
| `materialize-composed-mesocycle.ts`, `orchestrate_macro_materialize` | La **intención**: mesociclos, semanas, % de zona. **Cero `workout_assignments`** |
| El horizonte (diseño R2) | Los **entrenos concretos** |

**PROPUESTA de nomenclatura**: reservar «materializar» para los **entrenos** (que
es como lo va a leer el coach) y renombrar el otro uso a «instanciar el bloque»
o similar. Si no, la pantalla y el código dirán lo contrario.

### C8 · «Adaptación» — tres significados en tres ficheros

| Fichero | Qué significa ahí |
|---|---|
| `clone-level-adaptation.ts` | Adaptar al **nivel declarado** al clonar un plan |
| `restriccion_adaptada` (aviso) | Recortar el contenido por una **lesión** |
| R3 (`plan_adaptations`, propuesto) | Adaptar la progresión al **cumplimiento real** |

Ninguno es el otro. El tercero **no existe todavía**.

### C9 · Códigos de metodología en los docs muertos

`friel_ftp` → `friel` · `coggan_threshold` → `threshold_sweet_spot` ·
`matveyev_linear` → `linear_matveyev` · `polarized` → `polarized_80_20`.
Ninguno de los cuatro literales de los docs existe en el código.

### C10 · `quality_sessions_per_week` — cardinalidad y tipo

Los docs lo dan como `number` fraccionario **por metodología** (polarized 2,5).
Es `smallint` **por (metodología × fase)** en `methodology_phase_guidance`, y
para `polarized_80_20` vale 1/2/2/0. El campo aterrizó, pero con otra
cardinalidad y otro tipo — el caso puro de concepto derivado, que confunde más
que uno que no existe.

---

# §2 · LOS INVARIANTES

> **Cómo leer esta sección.** Cada invariante es una frase comprobable sobre un
> plan bien formado. Detrás lleva **dónde se comprueba HOY** —con
> `fichero:línea`— o la marca **🔴 NADIE**, que significa que el sistema puede
> violarla sin que salte nada.
>
> Recuento (2026-08-20): **32 invariantes · 19 comprobadas · 4 parciales · 9 sin
> comprobar.** A 2026-10-11, E6 pasó a comprobada por construcción: **20 · 4 · 8**.

## 2.A · Estructura del plan

| # | Invariante | Se comprueba en |
|---|---|---|
| **A1** | Todo microciclo pertenece a un mesociclo, y todo mesociclo a un macrociclo | ✅ FK + CASCADE en BD |
| **A2** | `week_start` es siempre lunes ISO y único por mesociclo | ✅ UNIQUE en BD + `getISOWeekStart` (`utils.ts`) |
| **A3** | Los mesociclos cubren `[start_date, end_date]` sin solapes ni huecos, con `order_index` contiguo | ⚠️ **parcial**: garantizado al construir (`propose-structure.ts:442`) y al insertar/borrar (`mesocycle-structure.ts`); ningún chequeo global lo re-verifica |
| **A4** | La suma de semanas de los mesociclos = semanas del plan | ⚠️ **parcial**: por construcción, no re-verificado tras editar |
| **A5** | El taper **nunca** deja menos de `MIN_LOAD_WEEKS` de carga | ✅ `event-windows.ts:352` (`while (weeks > 0 && plan_weeks - weeks < MIN_LOAD_WEEKS) weeks--`) |
| **A6** | Prioridad C ⇒ **cero** semanas de taper (train-through) | ✅ `event-windows.ts:331` + aviso `sin_taper_train_through` |
| **A7** | Todo mesociclo de carga cierra con descarga, **salvo** el que precede a un taper | ✅ por construcción, `singlePeakBlockSlots` (`mesocycle-progression.ts:119`), con la excepción explícita `endsInImpact` |
| **A8** | No más de N semanas de carga consecutivas | 🔴 **NADIE**. La única constante que lo nombraba, `MAX_CONSECUTIVE_LOAD_WEEKS`, vivía en `macro-pipeline.ts` **declarada y sin lector**, y se fue con él (`b4aa91a`). Hoy no hay ni la constante |
| **A9** | La ventana hasta el evento A basta para preparar la distancia | ✅ aviso `ventana_insuficiente` (`plan-warnings.ts:324`) |

## 2.B · Volumen

| # | Invariante | Se comprueba en |
|---|---|---|
| **B1** | El volumen de una semana es **una sola fórmula**: `weekly_hours × PHASE_VOLUME_FACTOR[fase] × TRI_TIME_SHARE[distancia][fase][disc] × hoursFactor(semana)` | ✅ fuente única en `seed-plan-volume-core.ts` (factores en `discipline-volume.ts:371` y `mesocycle-progression.ts`) |
| **B2** | Ninguna semana supera `max_weekly_hours`; si se pasa, **se re-escala todo el reparto**, no se recorta una disciplina | ✅ `seed-plan-volume-core.ts:541-542` |
| **B3** | Ninguna semana baja de `min_weekly_hours` | 🔴 **NADIE en el determinista**. El motor LLM **sí** lo respeta (`workout-selector.ts:339`, `clampWeeklyHours`) y hasta emite un warning. **Dos motores con dos doctrinas** |
| **B4** | Las sesiones prescritas caben en la agenda: `sesiones ≤ días_disponibles × maxPerDay` (`maxPerDay = 1` en taper) | ✅ `capSessionsByDays` (`discipline-volume.ts:87`), aplicado dentro del reparto de gimnasio (`seed-plan-volume-core.ts:548-556`) |
| **B5** | La media de las semanas de trabajo de un mesociclo = 1,0 del presupuesto (re-anclaje) | ✅ por construcción, `mesocycleWeekPlan` (`mesocycle-progression.ts:267`) |
| **B6** | Una semana `REC` recorta **volumen**, no calidad; el recorte cae en el aeróbico | ✅ dos mecanismos que se componen: `MICROCYCLE_TYPE_FACTORS.REC = 0,70` (de `factor-de-descarga.ts`) y `QUALITY_FRACTION_BY_TYPE` (`foto-fill.ts:497`) |
| **B7** | Cada fila de `TRI_TIME_SHARE` suma 1 | ⚠️ **parcial**: cierto en la tabla (`discipline-volume.ts:239`), ningún chequeo en runtime |
| **B8** | El tipo de semana y su factor de volumen **nunca** se desincronizan | ✅ los dos derivan de `mesocycleWeekPlan`; es el motivo por el que ese módulo existe |

## 2.C · Zonas

| # | Invariante | Se comprueba en |
|---|---|---|
| **C1** | Los `%` de zona de un microciclo **suman exactamente 100** (enteros, método del resto mayor) | ✅ `renormalizeTo100` (`foto-copilot-helpers.ts:57`), usado por `applyZoneEmphasis` y por `aplicarDeltaDeObjetivo` |
| **C2** | El suelo del 2% aplica **solo** a las zonas aeróbicas (Z1/Z2) **que ya estaban > 0** | ✅ `ZONE_FLOOR_PCT` + `isAerobicFloorZone` (`zone-emphasis.ts:70,88`) — fuente única |
| **C3** | Nunca un plan sin base aeróbica | ✅ corolario de C2 |
| **C4** | Las zonas de **calidad** pueden quedar en ~0. Una fase base —o el pico de un Ironman— **no** recibe VO2 que nadie prescribió | ✅ C2 lo garantiza. La violaba la RPC del wizard (`…guard_orchestrate_meso_commit…sql:381-390`, siembra sin filtrar `distance_band`); cerrada por retirada del wizard (`ce08a82`) |
| **C5** | Un `zone_code` siempre está en `Z1..Z8` | ✅ CHECK en BD + `ZONE_CODES` |
| **C6** | Una fila con `is_manual_override = true` **no la reescribe ninguna pasada** | ✅ `microcycle_zone_targets` (`reseed-zone-targets.ts:52-60`), `microcycle_zone_distribution` (`foto-fill-core.ts`), `microcycle_plan_volume` |
| **C7** | Un objetivo de periodo aceptado **sustituye**, nunca multiplica | ✅ `objetivo-de-periodo.ts` (cuenta única), doctrina en `zone-emphasis.ts:24-30` |
| **C8** | Las plantillas de zona se consultan **siempre** con `(methodology_id, phase_code, distance_band)` | 🔴 **NADIE lo impone**. Dos consultas lo violaban: la RPC citada y el `micro-pipeline.ts` del wizard (que además omitía `phase_code`, colapsando las 4 fases). Las dos murieron con la retirada del wizard (`ce08a82`, `b4aa91a`), pero **nada impide escribir la tercera** |

## 2.D · Contenido y peldaño

| # | Invariante | Se comprueba en |
|---|---|---|
| **D1** | Una coordenada `(disciplina × zona × objetivo × nivel)` identifica **una** celda | ✅ UNIQUE en `workout_blocks` |
| **D2** | El motor **nunca inventa una zona**: sin celda, adapta la vecina y lo marca `generated_status='pending'` | ✅ `resolve-catalog-workout.ts:260-284` + aviso `contenido_generado` |
| **D3** | Dos días de la misma semana no llevan el mismo entreno | ✅ `excludeWorkoutIds`; si agota todos los tiers reintenta sin exclusión y marca `repeated:true` |
| **D4** | Regenerar media periodización da **exactamente** los mismos entrenos que regenerarla entera (**idempotencia**) | ✅ por diseño: `weekIndexByMicro` es global sobre todo el plan (`assign-catalog-workouts.ts:1462`), y el módulo **no lee ni escribe `athlete_family_progress`** (`:77-96`, con los tres motivos escritos) |
| **D5** | Los peldaños de una celda tienen el **mismo volumen en zona**; lo que cambia es la forma | **DOCTRINA**, medida (iso en 8-9 de cada 10). 🔴 **el motor no lo comprueba al elegir** |
| **D6** | Ley dura de la escalera: tope de tramo continuo por zona×disciplina; **<30 repeticiones siempre**; descanso acoplado a la longitud de la repetición | **DOCTRINA** medida (`doctrina-escalera.md` §2). 🔴 **NADIE la comprueba en el núcleo de periodización** — vive en el generador de biblioteca |
| **D7** | Una escalera **termina con freno** el 82% de las veces. Un plan cuya escalera acaba en máximo es sospechoso por defecto | **DOCTRINA** medida. 🔴 **NADIE** |
| **D8** | El peldaño **no depende del atleta** | ✅ hecho verificable: `peldanoDelMotor` y `siguientePeldano` (`siguiente-peldano.ts`) **no tienen un solo campo de atleta**. Es la invariante que R3 quiere romper **a propósito** |
| **D9** | El peldaño es **zona-relativo** y nunca lleva ritmo embebido | **DOCTRINA** (decisión del coach 2026-08-01). ✅ respetado en la exportación (`lib/export/trainingpeaks.ts:19-24`) |

## 2.E · Colocación en el calendario

Las cinco reglas de separación viven **en un solo sitio**,
`countPlacementBreaches` (`session-scheduler.ts:213`), que es pura, testeada y
**no juzga: cuenta**.

| # | Invariante | Se comprueba en |
|---|---|---|
| **E1** | ≤1 sesión **dura** (Z4+) por día | ⚠️ **solo dentro de la generación** (`assign-catalog-workouts.ts:1761,1775`). Marcada `[HEURÍSTICA]` en el código |
| **E2** | ≥2 días entre duras **del mismo sistema** (~48 h) | ⚠️ ídem. **[evidencia: 48-72 h]**. Es **por disciplina a propósito**: bici Z5 el martes + carrera Z5 el miércoles **no cuenta** |
| **E3** | ≤2 sesiones/día (1 en taper) | ⚠️ ídem |
| **E4** | Fuerza no comparte día con una dura de resistencia | ⚠️ ídem. **[evidencia: Robineau 2016]**. **Sin opción de configuración** |
| **E5** | Nada fuera de los días permitidos (agenda del atleta, días de piscina) | ⚠️ ídem |
| **E6** | ≥2 días de descanso y ≤5 días de entreno por semana | ✅ **por construcción** (verificado a 2026-10-11): `diasEfectivosDeEntreno` (`doctrina-gimnasio.ts:446`) capa los días declarados a `MAX_DIAS_ENTRENO_SEMANA` al dimensionar la semana (`seed-plan-volume-core.ts:401`, `reparto-gimnasio.ts:225`) y `plan-warnings.ts` avisa cuando recorta. (Hasta entonces la constante estaba declarada sin llamador.) No se re-verifica tras editar a mano: eso es E7 |
| **E7** | Al **mover, asignar o duplicar a mano**, E1-E5 se siguen cumpliendo | 🔴 **NADIE**. `grep` de `countPlacementBreaches` en `app/` y `components/` devuelve **una línea, y es un comentario** (`weekly-pattern-grid.tsx:9`). `moveAssignment` (`actions.ts:1493`) hace UPDATE ciego y responde `toast.success("Entrenamiento movido.")` |
| **E8** | Los **pines del coach** mandan sobre las heurísticas del scheduler | ✅ `toPinnedDays` (`day-preferences.ts:100`) se aplica **antes** |
| **E9** | Las reglas que auditan y las que generan son **las mismas** | ⚠️ hoy sí, porque las dos leen los mismos defaults. **Frágil**: cuando E7 se cablee, tiene que haber **un solo resolutor** o el producto se contradirá solo |

## 2.F · Propiedad y tiempo

| # | Invariante | Se comprueba en |
|---|---|---|
| **F1** | El motor **solo borra filas que puede demostrar que sembró** | ✅ `isEngineSeededAssignment` (`assign-catalog-workouts.ts:334`), nueve condiciones. Su docblock declara la regla **no negociable**: nunca se estrecha |
| **F2** | El alcance de una pasada **se intersecta, nunca se amplía** | ✅ dos veces: `foto-fill-core.ts:920-924` y `scopeIds` (`assign-catalog-workouts.ts:1432`) |
| **F3** | **Nada escribe una semana ya vivida** | 🔴 **NADIE**. Lo único que protege es `.eq("status","planned")` (`:982`), y esa es **otra pregunta**: `status` responde «¿lo hizo el atleta?», `week_start` responde «¿pasó la semana?». El atleta que desaparece dos semanas deja sesiones `planned` intactas que «Regenerar» reescribe — borrando justo el histórico que R3 necesita |
| **F4** | Una fila con RPE, feedback o `actual_tss` **no se puede recommitear** | ✅ guarda SQL (`20260812072301_guard_orchestrate_meso_commit_protected_data.sql:124-134`) |
| **F5** | **El motor propone, no pisa** | **DOCTRINA**, escrita en tres sitios (`calendar-drift.ts:56-65`, `day-preferences.ts:39-40`, `ai_plan_proposals.coach_decision`, tabla que se quedó sin escritores al retirarse el wizard). ⚠️ **no hay un mecanismo único que la imponga**: se cumple caso a caso |
| **F6** | Guardar un pin, un modo de bloque o un objetivo **no regenera nada por sí solo** | ⚠️ **falso hoy para dos de los tres**: `mesocycle-mode-actions.ts` y `period-objective-actions.ts` disparan `fillFotoGridCore` tras guardar. Solo el pin respeta la regla |
| **F7** | **El motor no se suma encima de una semana del entrenador**: toda semana con algún entreno suyo (`is_manual_override`, salvo la fuerza que siembra el propio motor) queda fuera entera y la pasada lo cuenta | ✅ desde 2026-10-11: `cargarSemanasDelEntrenador` (`semanas-del-entrenador.ts`) dentro de `assignCatalogWorkouts` y `assignStrengthSessions` — el embudo de Rellenar/Regenerar, diales, carácter de bloque, objetivo de periodo, resync y horizonte. El resultado trae `semanasDelEntrenadorExcluidas` y los toasts lo dicen («No he tocado 2 semanas tuyas»). Antes: 6 entrenos suyos + «Rellenar» = 15 filas (`foto-fill-semanas-del-entrenador.test.ts`) |

## 2.G · Honestidad (las invariantes sobre lo que el producto DICE)

| # | Invariante | Estado |
|---|---|---|
| **G1** | Todo default que cambia el plan es visible para el coach | 🔴 **NADIE**. De ~44 defaults censados, **4 avisan** |
| **G2** | El default se aplica **al USAR, nunca al leer**; el origen del dato viaja con él | 🔴 **violado** en `lib/athletes/queries.ts:330,512` (`availableDaysOrAssumed` al leer ⇒ la ficha **no puede** pintar «sin declarar»). ✅ **respetado** en `lib/periodization/queries.ts:1298`. Hay precedente correcto en casa |
| **G3** | Un aviso dice **el valor que el motor usó** | 🔴 **violado**: `plan-warnings.ts:425` dice «N5»; el motor de calendario usa 6 |
| **G4** | Un aviso persistido es **recomputable** desde la BD | 🔴 **violado**: `calendario_ajustado` se calcula solo dentro de la generación (`foto-fill-core.ts:1305`). Un plan generado limpio y destrozado a mano después muestra **cero avisos** |
| **G5** | Un campo que la pantalla enseña, el motor lo usa | 🔴 **violado** por `min_weekly_hours` y `current_fitness_level` — pintados en la cabecera del plan. (`recovery_cycle_weeks` salió de esta lista el 2026-08-21: cableado, y la cabecera pinta el valor resuelto con su origen) |
| **G6** | Ninguna pantalla certifica un dato calculado que caduque solo | ⚠️ es la razón por la que el estado temporal de una semana debe **derivarse** y solo persistirse un **sello** (`materialized_at`) |

### 2.H · Las que nadie comprueba, juntas

Para que no se pierdan entre tablas (eran nueve el 2026-08-20; E6 salió de la
lista al cablearse `diasEfectivosDeEntreno`):

1. **A8** — semanas de carga consecutivas sin tope efectivo.
2. **B3** — `min_weekly_hours` ignorado por el motor determinista.
3. **C8** — nada obliga a filtrar las plantillas de zona por `distance_band`.
4. **D5/D6/D7** — la ley dura de la escalera (volumen iso, <30 reps, tope de
   tramo continuo, freno final) no la valida el núcleo.
5. **E7** — **mover un entreno a mano no valida nada.** La función auditora
   existe y ningún componente la importa (recomprobado a 2026-10-11:
   `countPlacementBreaches` solo tiene llamadores en `lib/periodization/`).
6. **F3** — nada protege una semana ya vivida.
7. **G1** — los ~44 defaults silenciosos.
8. **G4** — el aviso de colocación es una foto congelada del pasado.

**De todas, la que más duele es E7**, porque la pieza que falta **no es
lógica de dominio** —ya está escrita y testeada— sino su **llamada** desde
`moveAssignment` / `assignWorkout` / `duplicateMicrocycleAssignments`. Y hay una
ironía: mover a mano marca `is_manual_override: true`, lo que impide que
«Regenerar» pise esa fila. **Un movimiento inválido sobrevive a la regeneración,
que es la única capa capaz de detectarlo.**

---

# §3 · LA CASCADA DE DECISIONES

> De «este atleta corre un Ironman en mayo» a «el martes 14 hace 10x400 Z5».
> Diez escalones. Para cada uno: **qué entra · qué decide · con qué doctrina ·
> qué queda libre**.

```
 E0  ATLETA + EVENTO           →  ¿qué modalidad, qué distancia, qué banda?
 E1  VENTANA                   →  ¿cuántas semanas hay, y llegan?
 E2  TAPER                     →  ¿cuántas semanas se reservan al final?
 E3  FASES Y MESOCICLOS        →  ¿cómo se reparte lo que queda?
 E4  CARÁCTER DEL BLOQUE       →  ¿qué quiere el coach de cada bloque?
 E5  TIPO DE SEMANA            →  CARGA / IMPACTO / REC dentro del bloque
 E6  HORAS                     →  presupuesto × fase × disciplina × semana
 E7  ZONAS                     →  el % de cada zona y cuántas sesiones de calidad
 E8  COORDENADA                →  disciplina × zona × objetivo × nivel
 E9  PELDAÑO Y DÍA             →  qué entreno exacto, y en qué día cae
```

---

### E0 · Atleta + evento objetivo → **modalidad, distancia, banda**

| | |
|---|---|
| **Entra** | `athlete_goal_events` (fecha, prioridad A/B/C, distancia, deporte), `athletes.modality` |
| **Decide** | `distance` (`sprint…custom`), `Modality`, `DistanceBand` (`long \| short \| all`) |
| **Doctrina** | La especificidad se define por banda: en larga lo específico es Z3-Z4; en corta, Z5+ |
| **Dónde** | `selectPlanTargetEvent` (`resolve-target-event.ts`) → `resolverModalidad` (`modalidad.ts:178`, llamada desde `seed-plan-volume-core.ts`) → `distanceToBand` (`zone-emphasis.ts:110`) |
| **Queda libre** | Nada. Es determinista |
| **Dato del atleta que entra aquí** | Su evento **y su modalidad**: desde 2026-08-29 manda `athletes.modality`, el evento solo afina (duatlón) y sin ninguno se asume triatlón **avisando** (`modalidad_asumida`) |

> **Este es el primer punto donde R1 se gana o se pierde.** Hasta el 2026-08-29
> un corredor puro sin evento vinculado salía de E0 marcado como triatleta y
> todos los escalones siguientes heredaban el error; lo cerró C4 (§1.6).

### E1 · Ventana → **cuántas semanas hay**

| | |
|---|---|
| **Entra** | `start_date`, `end_date`, fecha del evento |
| **Decide** | Semanas del plan; si la ventana basta para la distancia |
| **Doctrina** | Hay un mínimo de preparación por distancia |
| **Dónde** | `enumerateWeekStarts` (`utils.ts`), aviso `ventana_insuficiente` (`plan-warnings.ts:324`) |
| **Queda libre** | El coach elige las fechas |

### E2 · Taper → **cuántas semanas se reservan al final**

| | |
|---|---|
| **Entra** | prioridad × distancia × semanas del plan |
| **Decide** | 0, 1, 2 o 3 semanas de descarga final |
| **Doctrina** | Días base por distancia: sprint 7 · olympic 7 · 70.3 y media maratón 10 · ironman, maratón y ultra 14 · 5k **5** · 10k 7 (`event-windows.ts:117`). 3ª semana **solo** si la ventana es larga **y** el evento es de fondo. **Prioridad C ⇒ 0**. **Nunca a costa de la carga mínima** |
| **Dónde** | `taperWeeksForEvent` (`event-windows.ts:323-356`) |
| **Queda libre** | Nada |

> **La metodología NO manda aquí.** Decisión del coach de 2026-08-10, documentada
> en `propose-structure.ts:290-320`: el campo `race` de `RATIOS` quedó como
> fallback para cuando no hay evento o no se conoce su distancia. Tres documentos
> del repo siguen diciendo lo contrario, cada uno con una cifra distinta.

### E3 · Fases y mesociclos → **cómo se reparte lo que queda**

| | |
|---|---|
| **Entra** | Semanas libres tras E2, metodología, fases disponibles |
| **Decide** | Cuántos mesociclos, con qué fase cada uno, de qué duración |
| **Doctrina** | `RATIOS[metodología]` (`propose-structure.ts:81`) reparte `base/build/peak` sobre lo que deja el taper. Ejemplo: friel `{0,60 / 0,25 / 0,08}`, threshold `{0,30 / 0,45 / 0,17}` |
| **Dónde** | `buildMesocycleStructure` (`propose-structure.ts:734`) → `proposeMesocycleStructure` (`:442`); sin metodología, `buildAnchoredDefaultMacro` (`build-default-macro.ts:354`) |
| **Queda libre** | **Mucho.** El coach puede refinar la estructura con IA (`POST /api/ai/refine-mesocycles`, el **único** punto donde entra un LLM en el alta), insertar/borrar/reordenar mesociclos, o cambiar sus fechas |
| **Dato del atleta** | `recovery_cycle_weeks` (desde 2026-08-21, ver el aviso de abajo). Fuera de eso, **este escalón no sabe nada de la persona salvo su evento** |

> **`recovery_cycle_weeks` entra aquí desde 2026-08-21.** El troceado partía el
> plan en bloques de ~4 semanas antes de que existiera ningún patrón; ahora, con
> ciclo del atleta, el divisor es el múltiplo de N+1 más cercano a 4
> (`idealBlockWeeks`, `build-default-macro.ts`) y el reparto por RATIOS se
> empuja ±1 hacia múltiplos del ciclo (`nudgeWeeksTowardCycle`,
> `propose-structure.ts`): un coach que descarga cada 3 recibe trozos donde el
> 3+1 cabe entero. Sin ciclo declarado, el troceado de siempre, bit a bit.

### E4 · Carácter del bloque → **qué quiere el coach de cada mesociclo**

| | |
|---|---|
| **Entra** | Fase del bloque, banda de distancia, limitador declarado, modalidad, `includes_gym` |
| **Decide** | `coach_block_mode`, `coach_limiter_discipline`, y qué disciplinas participan con qué énfasis |
| **Doctrina** | `suggestBlockModeByPhase` (`block-modes.ts:274`) + banda de calidad por distancia (larga→`mid`, corta→`high`) |
| **Dónde** | `proposeBlockObjectives` (`propose-block-objectives.ts`) al crear el plan con `createPeriodization` (sin llamante desde el 15-oct-2026); el coach lo edita en «Objetivos de los bloques» (función en reserva, `/athletes/[id]/temporada/reserva`) |
| **Queda libre** | **Todo.** La propuesta es un punto de partida, no un candado: `proposeBlockObjectives` **nunca pisa un valor que el coach ya fijó** |
| **Dato del atleta** | Limitador declarado, modalidad, si va al gimnasio |

> **Este escalón es la contribución de agosto y es la que hizo que las nueve
> metodologías dejaran de dar el mismo plan** (commit `e4c1fc3`). Y es también el
> escalón que **la batería de evals nunca ha evaluado**: `build-plans.ts` tiene
> cero apariciones de `createPeriodization`, `buildMesocycleStructure`,
> `taperWeeksForEvent`, `proposeBlockObjectives` y `mesocycle_discipline_intent`.

### E5 · Tipo de semana → **la ondulación dentro del bloque**

| | |
|---|---|
| **Entra** | Nº de semanas del mesociclo, fase, si le sigue un taper, y el **ciclo de recuperación del atleta** (cascada plan→atleta, 2026-08-21) |
| **Decide** | `microcycle_type` de cada semana + su `hoursFactor` |
| **Doctrina** | Mesos ≤5 semanas (**el caso real**): cargas → un solo IMPACTO (el penúltimo) → REC de cierre. Cada semana de carga sube **+4 % sobre la anterior** con la suya (la mediana de sus planes, `rampa-del-ciclo.ts`, 26-oct-2026), ajustable por plan en la barra del mapa («Subida»: suave 2 % · la tuya 4 % · rápida 6,5 % o a mano, `periodizations.load_ramp_per_week`); del 22 al 26-oct fue +7 % de la primera a la última (hasta entonces 0,82 → 1,18 y 0,7/0,85/1,0, seis veces más empinadas que sus planes). *«El penúltimo microciclo es el de mayor carga y el bloque cierra con descarga»* (Cejuela). Mesos ≥6: tileado por patrón. Taper: descenso lineal 1,0 → 0,6 |
| **Dónde** | `mesocycleWeekPlan` (`mesocycle-progression.ts:267`), consumido por `foto-fill-core.ts` (tipo) y por los sembradores (factor) — **los dos derivan de aquí, por eso nunca se desincronizan** |
| **Queda libre** | El coach puede pisar el tipo de cualquier semana |
| **Dato del atleta** | `recovery_cycle_weeks` (cascada plan→atleta, `ciclo-de-recuperacion.ts`): con N, ciclos de N cargas + REC en TODAS las fases de carga; sin él, la fase decide (HOY bit a bit). **Muerde desde 2026-08-21** — este escalón decía «Ninguno» |

### E6 · Horas → **el presupuesto, repartido**

| | |
|---|---|
| **Entra** | `weekly_hours_target` (o fallback por modalidad/tier), dial `volume_vs_intensity` (±12%), fase, distancia, tipo de semana, `max_weekly_hours`, `available_days`, nivel por disciplina, limitador, `includes_gym` |
| **Decide** | `planned_duration_s` y `planned_sessions_count` **por disciplina y semana** |
| **Doctrina** | **B1**: `horas × PHASE_VOLUME_FACTOR[fase] × TRI_TIME_SHARE[distancia][fase][disc] × hoursFactor`. `PHASE_VOLUME_FACTOR` = base 0,85 · build 1,0 · peak 0,9 · taper 0,5 · maintenance 0,6 · transition 0,4. `TRI_TIME_SHARE` está validada con el coach y es monótona: el share de nado baja y el de bici sube con la distancia; carrera se queda en ~28-30% |
| **Dónde** | `seedPlanVolumeCore` (`seed-plan-volume-core.ts`) → RPC `seed_microcycle_plan_volume` |
| **Queda libre** | Cada celda admite `is_manual_override` |
| **Dato del atleta** | **El máximo de datos de toda la cascada**: horas objetivo, techo, días, niveles, limitador, gimnasio |

> **Aquí entra también el gimnasio y su orden de cesión.** «Uno, dos o tres días
> máximo de gym a la semana, y en función de la parte de la temporada» (él,
> 2026-08-16). Dos diales —horas y fase— y la sesión de la semana es el **mínimo**
> de los dos: el dial de horas es un **techo**, no un objetivo.

### E7 · Zonas → **el % de cada zona y cuántas sesiones son de calidad**

| | |
|---|---|
| **Entra** | `methodology_zone_templates[metodología][fase][banda]`, modo de bloque, diales, sesgo de limitador, intención por disciplina, objetivos de periodo aceptados, tipo de semana |
| **Decide** | `microcycle_zone_targets` (% por zona) y `microcycle_zone_distribution` (sesiones por zona × disciplina) |
| **Doctrina** | Orden de aplicación fijo (`zone-emphasis.ts:16-22`): plantilla base → factor de secuencia de fase (**pirámide en base → polariza cerca del evento**) → diales → sesgo de limitador → normaliza a 100 con suelo aeróbico. **La dirección está en Filipas 2022; las magnitudes son heurística de ingeniería, y ningún rationale puede citar a Filipas como fuente del %** |
| **Dónde** | `seedMicrocycleZoneTargets` (`seed-zone-targets.ts:196`) para los targets; `computeZoneDistribution` (`foto-fill.ts:1124`) para las sesiones |
| **Queda libre** | Edición de celda (`is_manual_override`), objetivos de periodo, el copiloto de la foto |
| **Dato del atleta** | Limitador (sesgo de zona), nivel (vía la brecha) |

**La precedencia canónica, de mayor a menor**: edición manual de celda → objetivo
de periodo aceptado → diales → modo de bloque → plantilla de la metodología.

### E8 · Coordenada → **de un slot de zona a una celda del catálogo**

| | |
|---|---|
| **Entra** | Disciplina, zona del slot, fase, tipo de semana, nivel del atleta en esa disciplina, si es la sesión larga |
| **Decide** | `(disciplina × zona × objetivo × nivel)` + `esLarga` |
| **Doctrina** | Z1/Z2 por **función** (recuperación / base / **larga** / técnica), donde la larga prioriza y es ortogonal a la zona. Z3-Z8 por **objetivo de fase** (`QUALITY_OBJECTIVE_BY_PHASE`, marcado **[heurística]**). En semana REC/RECU, la calidad se aligera a `desarrollo_activar` |
| **Dónde** | `deriveSessionObjective` (`session-objective.ts`) |
| **Queda libre** | Nada automático |
| **Dato del atleta** | **El nivel por disciplina** — y aquí es donde se asume 6 si falta (`assign-catalog-workouts.ts:1348`), **en silencio** |

### E9 · Peldaño y día → **el entreno exacto, en su día**

| | |
|---|---|
| **Entra** | La celda resuelta, sus peldaños con dureza y `variation_index`, la semántica de progresión, la posición en el bloque (semana n de N), el tipo de semana, la continuidad que pide la fase, los pines del coach, los días disponibles, los días de piscina, las restricciones de lesión |
| **Decide** | `workout_id` (o `session_id`) + `scheduled_date` |
| **Doctrina** | **Peldaño** (desde el 23-oct-2026, su decisión de §6 de `investigacion/progresion-historico-vs-app.md`): sube el VOLUMEN EN ZONA ~+25 % entre SUS peldaños (`zone_amount`), sus escaleras de densidad por dureza, la descarga baja el volumen con el factor de su ciclo, el cursor no se reinicia entre bloques y la fase pone la partida y el techo (`PARTIDA_POR_FASE`, `VENTANA_POR_FASE`). Las celdas `rotacion` a volumen clavado rotan formas. La continuidad objetivo la pide `methodology_phase_guidance.continuity_target_by_zone`. **Día**: los pines primero, luego las cinco reglas de separación (§2.E) |
| **Dónde** | `peldanoDelMotor` (`siguiente-peldano.ts`); `buildWeekSchedule` → `scheduleWeek` (`session-scheduler.ts:374`) |
| **Queda libre** | Todo, a mano — **y sin ninguna validación** (invariante E7) |
| **Dato del atleta** | Días disponibles, días de piscina, restricciones de lesión. 🔴 **Nada sobre lo que hizo o dejó de hacer** |

---

## 3.10 · El mapa de R1: en qué escalón entra cada dato del atleta

> Esta tabla es la respuesta operativa a «individualizarse completamente». Un
> dato que no aparece en ninguna columna **no individualiza nada**.

| Dato del atleta | Escalón | Qué mueve | Si falta |
|---|---|---|---|
| Evento (fecha, prioridad, distancia, deporte) | **E0, E2** | Banda, taper; afina la modalidad (duatlón) | Distancia `custom`; avisa `sin_evento` |
| `weekly_hours_target` | **E6** | El presupuesto entero | Fallback por modalidad; avisa `horas_asumidas` |
| `max_weekly_hours` | **E6** | Techo duro, re-escala | Sin techo |
| `min_weekly_hours` | 🔴 **ninguno** (solo el motor LLM) | — | — |
| `available_days` | **E6, E9** | Capacidad y colocación | Se asume `[1..7]`; avisa `dias_asumidos`… pero el default se aplica **al leer** y el origen se pierde |
| `athlete_discipline_levels` | **E6, E8, E9** | Frecuencia, celda, peldaño | Se asume 6 (o 5 según el camino); avisa `nivel_asumido` diciendo 5 |
| `performance_limiter_*` | **E4, E6, E7** | Bloque, horas, zonas | Sin sesgo; avisa `limitador_sin_efecto` |
| `includes_gym` + horas | **E4, E6** | Días de gimnasio | Se asume `false` |
| `equipment_profile` (piscina) | **E9** | Días permitidos de nado | Sin restricción |
| `athlete_injuries.restrictions` | **E6, E9** | Excluye disciplinas, topa zonas, fija días | Sin restricción; avisa `restriccion_adaptada` |
| CTL de hoy (al vuelo) | **E3** (cap de rampa), display | Techo de progresión | Avisa `ctl_desconocido` |
| `birthdate` | 🔴 **ninguno** (lo leía el macro-pipeline retirado) | Nada en el motor | — |
| **`recovery_cycle_weeks`** | ✅ **E3 y E5** desde 2026-08-21 | Troceado compatible + cadencia de descargas | Cabecera con origen (`CicloRecuperacionField`) |
| **`current_fitness_level`** | 🔴 **ninguno** | Nada | — |
| **`athletes.modality`** | ✅ **E0** desde 2026-08-29 | Disciplinas del plan y su reparto | Triatlón, avisa `modalidad_asumida` |
| **`athlete_physiology`** (FTP, FCmáx, CSS…) | 🔴 **ninguno** — y es correcto | Nada | Pertenece a **prescripción**, no a periodización (§4.7) |
| **Lo que el atleta HIZO** (RPE, `status`, `actual_tss`) | 🔴 **ninguno** | Nada | Es R3 |

### El punto exacto donde R1 se pierde

Tres cosas, en este orden de gravedad:

1. **La pantalla certifica lo que el motor ignora.** El coach rellena una ficha
   rica, ve «Rango 8-12 h · Nivel fuerte» en la cabecera del plan y concluye
   —razonablemente— que el plan los usa. Ninguno de los dos mueve nada. **No es
   un dato que falta: es una pantalla que miente.** (El tercero de esta lista,
   «Ciclo recu», dejó de mentir el 2026-08-21: se cableó y pinta el valor
   resuelto con su origen.)
2. **Los dos motores individualizan distinto.** `min_weekly_hours` **sí está
   cableado**, pero solo en el motor 2 (`generate-week-v2`). Eso es peor que un
   campo muerto, porque el mismo atleta recibe dos criterios según por dónde
   entres. (`athletes.modality` estaba en el mismo caso hasta el 2026-08-29.)
3. **El default se aplica al leer.** `availableDaysOrAssumed` en
   `lib/athletes/queries.ts:330,512` destruye la distinción declarado/asumido
   **antes** de que llegue a nadie. La regla correcta —y hay precedente en casa,
   `lib/periodization/queries.ts:1298`— es: **una `queries.ts` devuelve la
   columna; un motor devuelve una decisión; el default es una decisión.**

**PROPUESTA estructural** (de `specs/nucleo-rediseno/diseno.md` §6): un **libro
de suposiciones** por pasada —un array plano `{campo, asumido, sustituye_a,
cuándo}` que el motor rellena cada vez que resuelve un default— que
`computePlanWarnings` **consume** en vez de re-derivar cada suposición a mano.
Esa re-derivación manual es la razón mecánica de que solo 4 de 44 avisen: cada
aviso hubo que escribirlo por separado. Con el libro, declarar una suposición
nueva cuesta una línea, y el bug del «N5» se arregla en la raíz.

## 3.11 · Lo que NO entra en ningún escalón

Dicho explícitamente, porque varios documentos lo dan por hecho:

- **Recálculo automático del plan al registrar una lesión.** Registrar una lesión
  solo hace `revalidatePath`. El recálculo real es reejecutar la foto a mano.
- **Cualquier modelo de parón, enfermedad o viaje.** No hay entidad, ni código,
  ni código de aviso.
- **Bloque de retorno progresivo** y umbral «no llego al evento A».
- **El horizonte temporal — salvo con su interruptor.** `assign-catalog-workouts.ts`
  sigue sin saber qué día es hoy. El horizonte (R2) se construyó **por fuera**,
  calculando qué microciclos le pasa `fillFotoGridCore`
  (`doctrina-horizonte.ts`, `horizonte-materializacion.ts`,
  `materializacion-automatica.ts`), y está **apagado en el código** salvo que
  `MOTOR_HORIZONTE_MATERIALIZACION` lo encienda (§0.2). Apagado, una pasada
  escribe las 38 o 52 semanas de golpe, como el 2026-08-20.
- **El cumplimiento del atleta.** Ni el peldaño ni la ondulación reciben un solo
  campo de atleta.

---

# §4 · CÓMO SE APLICA A LO DEMÁS

> Cada frontera con el núcleo tiene **un concepto que manda** y **una traducción
> que hace falta**. Cuando la traducción no está nombrada, se inventa dos veces y
> divergen.

## 4.0 · El mapa de fronteras

| Frontera | Concepto que MANDA | Traducción que hace falta |
|---|---|---|
| Biblioteca / catálogo | **La coordenada** `(disciplina × zona × objetivo × nivel)` | Ninguna: es un UNIQUE compartido |
| Escalera dentro de la celda | **El peldaño**, en sus dos ejes | 🔴 falta: hoy los dos ejes van aplastados en `variation_index` |
| Calentamientos | **La zona** de lo que viene detrás | Zona → banda de dosis (absoluta en nado, por zona en bici/carrera) |
| Fuerza / gimnasio | **La fase** y **las horas** | Fase → sesiones/semana; la fuerza **no tiene zona** |
| Agentes de IA / RAG | **El vocabulario cerrado** | Códigos → prompt; `sport_scope` y `methodology_code` como sellos |
| App del atleta | **La sesión asignada** | Zona → ritmo real, vía la cascada de umbrales |
| TrainingPeaks / intervals.icu | **La zona relativa** | Zona → `% del umbral`, **nunca** ritmo absoluto |

## 4.1 · La biblioteca y el catálogo

**Qué manda.** La **coordenada**. El motor no sabe qué es un entreno: sabe pedir
`(natacion, Z4, desarrollo_progresion, N6)` y recibir uno.

**Las tres estructuras que hay que no confundir:**

```
workout_families   el entreno lógico; ata los 10 niveles      ← eje NIVEL
  └─ workout_blocks   la CELDA = disc × zona × objetivo × nivel  ← la coordenada
       └─ workouts       los PELDAÑOS de la celda                 ← eje FORMA
```

**Reglas de frontera:**

1. **El motor nunca inventa una zona.** Sin celda para `(disciplina, zona)`,
   adapta la vecina y lo marca `generated_status='pending'` para que el coach lo
   valide. Nunca calla.
2. **La celda es una matriz**, no una lista (§1.3). Cualquier UI o generador que
   la trate como lista rompe la doctrina de 2026-08-19.
3. **La dureza es derivada**, nunca editada. Un flujo que la escriba a mano
   rompe la comparabilidad de toda la escalera.
4. **`progression_semantics` ante la duda es `null`**, y `null` significa «haz
   lo de siempre», nunca «es una rampa».
5. **Peligro conocido**: guardar un entreno **re-parsea** su texto y puede
   machacar la estructura semántica. Es un riesgo vivo del catálogo, no del
   núcleo, pero el núcleo lo hereda: si la estructura cambia, la dureza cambia, y
   el peldaño que el motor elige cambia sin que nadie lo haya decidido.

## 4.2 · Los motores de selección de entreno — la deuda real

**HOY** (2026-10-11) conviven **dos** criterios para «qué entreno va en esta
semana», con dos tablas de destino distintas. Eran tres el 2026-08-20; el
tercero, el micro-pipeline del wizard (`POST /api/ai/orchestrate` `mode=micro`,
el LLM elegía del catálogo y escribía en `ai_plan_proposals`), se retiró entero
en `ce08a82`/`b4aa91a` — era duplicación pura con dos bugs propios (candidatos
sin filtrar fase ni banda; juez contra una sola distribución por plan).

| # | Camino | Selector | Escribe en |
|---|---|---|---|
| 1 | `fillFotoGridCore` → `assignCatalogWorkouts` (determinista, **el principal**) | `siguiente-peldano` (`peldanoDelMotor`) | `workout_assignments` |
| 2 | `POST /api/ai/generate-week-v2` | `lib/ai/week-planner.ts` + `lib/planning/workout-selector.ts` → `lib/orchestrator/peldano-selection.ts`, y el LLM para lo que falta | `ai_workout_proposals` (el coach acepta) |

**Qué tiene cada uno que el otro no:**

- **Motor 1**: la escalera por peldaño, la idempotencia, la doctrina de celda.
- **Motor 2**: *genera* un entreno nuevo con LLM cuando el catálogo no tiene la
  coordenada, con RAG anclado al deporte; y lee `athlete_family_progress` (el
  peldaño **alcanzado** por el atleta, vía `lib/planning/family-progress.ts`),
  que avanza al aceptar la propuesta (`updateFamilyProgress` en
  `app/(app)/chat/proposals-actions.ts`).

**La decisión tomada** (`specs/nucleo-rediseno/diseno.md` §7): motor 3 fuera
—hecho—; del motor 2 se preserva la generación con LLM y se enchufa en el motor
1. **Ese enchufe ya está construido**: es el PATH B (§0.2) —
`resolveOrGenerateAsync` (`resolve-catalog-workout.ts:758`) con el hook de
`generate-on-miss-production.ts`, cableado por `path-b-wiring.ts` en los dos
llamantes de `assignCatalogWorkouts`—, **apagado** detrás de
`MOTOR_PATH_B_GENERAR`. Mientras siga apagado, el motor 2 sigue siendo el único
camino que genera, y sigue vivo: lo lanzan los botones de generar semana y
mesociclo de la vista del plan. Retirarlo exige antes encender el PATH B con el
visto bueno del entrenador.

**Tensión que hay que nombrar**: el motor 2 lee `athlete_family_progress` y el
motor 1 **deliberadamente no**, porque es lo que le da la idempotencia (D4). No
es una capacidad que se pueda «mover»: es un **conflicto doctrinal**. El propio
módulo lo sentenció: *«Que un plan continúe la escalera real del atleta es una
decisión del coach, no algo que colar en silencio.»*

## 4.3 · Los calentamientos

**Qué manda: la ZONA de lo que viene detrás.** Un calentamiento no es un prefijo
fijo: es **función del bloque principal**.

**DOCTRINA calibrada por él (2026-08-16), tres piezas:**
1. Dosis **absoluta con meseta** en natación (banda 1300-2100 m), **no** un ratio
   del volumen total.
2. Banda **por zona** en bici y carrera.
3. Factor de nivel aplicado sobre **todo** el volumen del calentamiento.

**Dónde vive.** `lib/ai/swim/` y `lib/ai/bike/` tienen el trío completo
(`warmup-proposals` · `warmup-understanding` · `warmup-modification`);
carrera **no tiene carpeta**: usa `bike/` directamente, porque la doctrina de
calentamiento de bici y carrera es la misma medida y la disciplina entra como
parámetro (`DisciplinaTiempo = "ciclismo" | "carrera"`; el porqué, en la
cabecera de `lib/ai/bike/warmup-proposals.ts`). El reexport `lib/ai/run/` que
hubo no lo importaba nadie y se retiró el 2026-10-11.

**Regla de frontera con el núcleo.** El calentamiento **no consume presupuesto de
zona**: no altera `microcycle_zone_targets`. Si algún día se contabilizara,
tendría que hacerlo en Z1 y por la vía del ECO, no restando de la zona de
calidad. Y **Z1 no lleva pieza de calentamiento** — es la propia zona de
activación.

**Y las tres variantes se construyen quitando series enteras, no multiplicando**
(commits `98c90fc`, `4620b91`): las tres llevan las cuatro cosas; se encoge por
dentro.

## 4.4 · La fuerza y el gimnasio

**Qué manda: la FASE y las HORAS**, en ese orden, con la doctrina en un solo
fichero (`doctrina-gimnasio.ts`).

**La regla del entrenador, literal (2026-08-16):** *«Se puede ajustar la carga de
gimnasio en función de las horas: uno, dos o tres días máximo de gym a la
semana, y en función de la parte de la temporada.»*

Dos diales, y la sesión de la semana es el **mínimo** de los dos — el dial de
horas es un **techo**, no un objetivo.

**Reglas de frontera:**
1. **La fuerza es una disciplina en la capa de INTENCIÓN y solo ahí.** No entra
   en la rejilla de zonas: su dosis es series × reps × %1RM.
2. **La fuerza no comparte día con una sesión dura** (invariante E4,
   `[evidencia: Robineau 2016]`).
3. **Orden de cesión cuando no cabe todo**, tomado de la literatura y **con la
   premisa vieja retirada**: compartir día → recortar gym → recortar horas →
   **la frecuencia el último**. La solución anterior —bajar la frecuencia de
   resistencia manteniendo las horas— la rechazó él: *«hacer menos sesiones pero
   más largas es pésimo»*.
4. **Las dos fuentes de %1RM no se mezclan**: la medida (del atleta) y la
   doctrinal (de la tabla).

## 4.5 · Los agentes de IA y el RAG

**Qué manda: el vocabulario cerrado.** Un agente que use un código que no existe
no falla: produce algo plausible y equivocado.

**Reglas de frontera:**

1. **Los vocabularios cerrados van al prompt tal cual**, no parafraseados.
   `lib/mcp/domain.ts` es el modelo: `DOMAIN_SUMMARY` está **hardcodeado a
   propósito** —no leído de `docs/` en runtime— porque en Vercel un `readFile` de
   markdown sería un fallo silencioso en producción. El precio es mantener los
   dos sincronizados; el mecanismo es que toda migración que cambie el esquema
   obliga a tocar `docs/bd/`.
2. **La postura del MCP es LECTURA + PROPUESTA.** Ninguna tool escribe el
   calendario: `propose_assignment` crea una propuesta `pending` que el coach
   acepta. Esa postura es la misma doctrina «propone, no pisa» del motor.
3. **El RAG se sella por deporte y por metodología.** `sport_scope` en
   `knowledge_documents` y `methodology_code` en el conocimiento específico. Sin
   el sello, doctrina de un deporte contamina a otro; el motor 2 lo hace bien
   (`sportCodeForCatalogDiscipline`). El motor 1 **no consulta el RAG** salvo a
   través del PATH B encendido, cuyo generador ancla el RAG al deporte y a la
   metodología del plan (`path-b-wiring.ts`).
4. **Un doc mal calibrado en el RAG es peor que ninguno.** Precedente: durante
   dos meses el copiloto citó «Friel 10/40/35/15» y «no hay método por defecto»
   con autoridad de metodología interna. La retirada de ese documento
   (`seed-knowledge-base.ts:94`) deja escrito el patrón: **si solo una parte del
   documento se sostiene, se extrae esa parte a un fichero propio y se siembra
   ese** — nunca se devuelve el documento entero.
5. **Un agente que dé un número tiene que decir su procedencia.** El repo ya usa
   tres marcas: `[evidencia]` (medido, con cita), `[heurística]` (juicio de
   ingeniería declarado), `[PROPUESTA]` (pendiente de que él lo confirme).
   Citar una fuente que solo avala la **dirección** como si avalara la
   **magnitud** es la falta más frecuente y `zone-emphasis.ts:33-36` la prohíbe
   por nombre.

## 4.6 · La app del atleta

**Qué manda: la sesión asignada.** El atleta ve `workout_assignments`, no la
foto.

**Reglas de frontera:**
1. **La zona se traduce a ritmo real en la app del atleta, nunca antes.** La
   cascada es `level_thresholds → athlete_thresholds → athlete_zone_overrides`
   con `zone_definitions` dando las fracciones. El coach escribe el umbral
   canónico; el atleta solo puede **proponer** uno.
2. **El bucle está a medio construir, y el repo ya se lo reprocha**: *«es
   HALF-DUPLEX: el coach lee "me costó muchísimo, RPE 9" y no tiene ningún camino
   dentro del producto para contestar.»* La bandeja `/mensajes` cierra ese hueco.
3. **La ruta crítica de R3 no pasa por el motor: pasa por desplegar la app del
   atleta.** De 15 atletas, **uno tiene `user_id`**, y `athlete_log_assignment`
   autoriza por `athletes.user_id = auth.uid()`. Los otros catorce **no pueden
   registrar aunque quieran**. Con **cero** sesiones completadas en la vida del
   producto, el motor adaptativo se puede construir pero **no se puede calibrar
   ni validar**.
4. **Con la única señal que hoy existe (Strava, 84 actividades de 1 atleta, con
   pulso a cero), se puede medir dosis y jamás intensidad.** «No aguantó la Z4»
   es hoy **inobservable**; «hizo la mitad del rodaje» sí. Cualquier detector
   tiene que **declarar con qué grada de señal trabaja** y **callarse cuando no
   tiene datos** — un motor que baja un peldaño porque «no hay registro» convierte
   el silencio en castigo.

## 4.7 · La exportación: TrainingPeaks e intervals.icu

**Qué manda: la ZONA RELATIVA.**

**La regla, y su porqué** (`lib/export/trainingpeaks.ts:19-24`): se exporta
`Z4 (94-105% umbral)`, **nunca** un ritmo absoluto. TrainingPeaks calcula el
ritmo con el threshold que el atleta tiene en **su** perfil de TP. Meter el ritmo
absoluto crearía conflicto si los dos umbrales no coinciden y no se adaptaría
cuando el atleta mejora. **El ritmo absoluto se queda dentro de la app.**

Es exactamente la misma doctrina que la invariante D9 («el peldaño es
zona-relativo y jamás lleva ritmo embebido»), aplicada en la frontera de salida.

**Matiz honesto que la UI debe conservar**: el CSV de TrainingPeaks **no es un
import** —TP no tiene botón de importar CSV para planes—: es una hoja de
referencia. La vía real al reloj es **intervals.icu**
(`publishWeekToIntervalsIcu`), que publica **una semana** y es idempotente por
`external_id`: republicar una semana corregida la **actualiza**, no la duplica.

**Frontera pendiente**: publicar una semana **sin entrenos** hoy publicaría
**nada, en silencio**. Con horizonte de materialización eso pasa de imposible a
frecuente, y necesita una guarda que falle en voz alta.

---

# §5 · LAS AMBIGÜEDADES QUE SOLO PUEDE ZANJAR EL ENTRENADOR

> Cada una lleva las opciones y una recomendación. La recomendación es
> **PROPUESTA**, no doctrina. Las tres primeras eran bloqueantes: sin respuesta se
> cablea mal, y recablear después cambia la forma de todos los planes.
> (A1 quedó **respondida y cableada** el 2026-08-21, A3 el 2026-08-29, y A2 está
> construida detrás de su interruptor — ver cada apartado.)

### A1 · ✅ RESUELTO Y CABLEADO (2026-08-21) — «ciclo de recuperación 3» = 3+1

**La decisión del entrenador:** la opción **(a)** — N = semanas de CARGA antes
de la descarga; «3» es el patrón `3+1` (bloque de 4). Coherente con
`loading_pattern`.

**Y se cableó en las DOS mitades**, exactamente como advertía este apartado:
- **Ondulación** — `mesocycleWeekPlan`/`resolveWeekPlansByMicrocycle` aceptan
  `cicloSemanasDeCarga` (cascada plan→atleta,
  `lib/periodization/ciclo-de-recuperacion.ts`), y los SEIS consumidores lo
  pasan (foto-fill, seed de horas, seed de TSS, foto, asignación de catálogo,
  panel de sugerencias). Regla de resolución cuando el bloque no es múltiplo:
  **cede el ciclo, nunca el bloque ni su REC de cierre** (docblock de
  `cicloBlockSlots`; estiramiento máximo configurable,
  `CICLO_ESTIRAMIENTO_MAX`).
- **Troceado** — `idealBlockWeeks` (`build-default-macro.ts`) y
  `nudgeWeeksTowardCycle` (`propose-structure.ts`) empujan los bloques hacia
  múltiplos de N+1, desde los dos diálogos de alta.

Con el campo a null, TODO es idéntico a antes bit a bit (demostrado por test y
por mutación). El override por plan (`recovery_cycle_weeks_override`) estrenó
escritor (`upsertRecoveryCycleOverride`) y migración de regularización
(`20260821192307`).

### A2 · ✅ CONSTRUIDO, APAGADO EN EL CÓDIGO — El horizonte: ¿cuántas semanas de entrenos por delante?

> **Estado a 2026-10-11.** Construido detrás de `MOTOR_HORIZONTE_MATERIALIZACION`
> (§0.2): **2 semanas** como decisión suya (`doctrina-horizonte.ts`, con override
> por atleta y por plan), materialización **automática** de la semana entrante al
> abrir el plan (`materializacion-automatica.ts`; su cabecera explica por qué no
> puede ser un cron) en vez del banner manual que se recomendaba abajo, y la
> semana con plan sin entrenos se llama **«Prevista»**. El razonamiento original
> sigue debajo porque explica el riesgo que el interruptor protege.
>
> **Revisado encendido, 2026-10-11** (`horizonte-encendido.test.ts`, sin mocks del
> motor). Dos fallos que impedían encenderlo, cerrados: la **fuerza** recorría el
> plan entero y escribía gimnasio en todas las semanas (que luego entraban por el
> suelo: el plan se materializaba entero por la puerta de atrás), y cada semana
> «prevista» disparaba el aviso `capa3_fallida`. Con la guarda de semanas del
> entrenador (F7) no escribe en una semana suya. **Lo que dispara**: solo dos
> cosas — una pasada del motor (Rellenar/Regenerar, diales, carácter de bloque,
> objetivo de periodo, resync), que acota el calendario al horizonte, y **abrir
> el plan**, que desde Funciona-3 **solo avisa** (`MaterializacionAlAbrir` →
> `semanasDelHorizontePorRellenar`: «Las semanas del … están vacías — Rellenar ·
> Ahora no») y únicamente al pulsar «Rellenar» materializa
> (`rellenarSemanasDelHorizonte`, con «Deshacer»). No hay cron. **Necesita
> la Foto hecha**: una semana que entra en el horizonte sin rejilla se sella
> vacía y no se reintenta hasta el siguiente «Rellenar». Se puede encender **por
> plan** (`periodizations.horizonte_activo`) para probarlo en uno antes que en
> todos.

**El problema.** Se escribían las 38 o 52 semanas el día 1. Tú pediste «una o
dos semanas antes solamente».

- **¿Cuántas?** Recomendación: **2**, entendido como **la semana en curso + la
  siguiente** (el atleta ve siempre entre 8 y 14 días de trabajo concreto). Con
  1, el lunes ve 7 días y el sábado ve 2.
- **¿Manual o automático?** Recomendación: **manual, con un banner que detecta**
  —copiando la forma exacta de `CalendarDriftBanner`, que ya funciona y ya lleva
  la frase que hace que pulses sin miedo: *«Lo que hayas puesto, editado o
  validado a mano no se toca»*.
- **¿Y los planes de 52 semanas ya escritos?** Recomendación: **sellar y
  dejarlos**. Desmaterializar en SQL es peligroso: el criterio de propiedad tiene
  nueve condiciones y cada arrastre tuyo marca `is_manual_override`, así que un
  borrado ciego se lleva tu trabajo manual por delante.
- **¿Cómo se llama en pantalla una semana con plan pero sin entrenos?**
  Propuesta: **«Prevista»**, con el subtítulo «se pondrán los entrenos el 1 de
  nov». Lo importante no es la palabra: es que **nunca** se lea como ausencia
  («vacía», «sin entrenos», «—»). El estado normal del futuro no puede parecer un
  fallo. **La palabra es tuya.**

> **Riesgo que hay que decirte antes de construirlo, no después**: hoy es
> imposible que un atleta se quede sin entrenos. Con horizonte, no abrir la app
> durante un mes tiene consecuencias que hoy no tiene. El cambio es de
> «demasiado, demasiado pronto» a «nada, demasiado tarde».

### A3 · ✅ CONTESTADO 2026-08-29 — Modalidad: manda la FICHA

**El problema.** Dos enums que no casan (§1.4) y una precedencia no declarada:
mandaba el evento, y sin evento se asumía triatlón **en silencio**.

**Su respuesta**: «la ficha del atleta para toda la información que sale, y
luego la prueba objetivo» — es decir **ficha → evento → aviso**, lo contrario de
lo que este documento recomendaba (el evento). Con ficha «solo carrera» y un
triatlón vinculado gana la ficha, y la contradicción se enseña
(`modalidad_contradictoria`). Implementado en `lib/periodization/modalidad.ts`;
detalle y consecuencias en §1.6 C4.

**Lo que sigue abierto**: ¿entra **duatlón** en la ficha? El motor lo tiene y la
columna no, así que hoy el duatlón solo puede llegar por el evento (es el único
refinamiento que se le permite). Meterlo en la ficha es una migración del CHECK
`athletes_modality_check` + la opción en las dos pantallas de ficha; ninguna
migración de DATOS, porque ningún atleta tendría que cambiar de valor.

### A4 · «Peldaño»: ¿el motor recorre `variation_index` como dosis o como consolidación?

**El problema.** Tu doctrina separa dos ejes (peldaño-tier = consolidación,
peldaño-semana = dosis). El motor los tiene aplastados en un solo índice.

| Opción | Consecuencia |
|---|---|
| **(a)** Dejarlo como está | La escalera semanal sigue recorriendo el índice como si fuera carga |
| **(b)** Separar los dos ejes | La dosis semanal sigue la banda ×1,10-1,25 + la ondulación del meso; la consolidación avanza como textura dentro de la familia |

**Recomendación: (b)**, porque es lo que dice tu propia doctrina — pero es un
arco de trabajo, no un parche, y toca el corazón del selector de peldaño.

### A5 · El nivel asumido: ¿5 o 6?

Tres valores distintos en producción (§1.6 C6), y el aviso nombra el que el motor
de calendario no usa. **Recomendación: unificar primero, preguntarte después.**
La pregunta que te toca es solo: **¿6 (competitivo medio) o 5?** Y si prefieres
que no haya default: que el plan **no se pueda crear** sin niveles declarados.

### A6 · `current_fitness_level` («fuerte/débil»): ¿aporta algo? — RESUELTA (12-oct: retirado)

Cero lectores, y es un **segundo sistema de niveles** solapado con
`athlete_discipline_levels` (que es 1-10, por disciplina, y sí se usa).
**Recomendación: quitarlo de la interfaz.** Si te sirve, el cableado honesto es
como **desempate del peldaño inicial** de la escalera, no como segundo eje de
nivel.

### A7 · `min_weekly_hours`: ¿suelo semanal o suelo de la media?

**Recomendación: la media**, con **REC y taper exentos por definición**. Un
mínimo no es simétrico de un máximo: forzar horas **arriba** en una semana de
descarga o en un taper sería justo lo contrario de lo que el mínimo quiere decir.

### A8 · El objetivo de calidad por fase: ¿es tuyo?

`QUALITY_OBJECTIVE_BY_PHASE` (`session-objective.ts:83`) dice base→Progresión,
build→Desarrollo, pico→Habilidad, taper→Activar, y está marcado **[heurística]**
en el propio código. Es una de las tablas que más cambia el entreno que sale y
**no la has calibrado tú**.

### A9 · Las 10 filas de la celda: ¿techo o suelo?

El 2026-08-14 dijiste «10 filas pero pueden ser menos, habitualmente lo serán»
(techo). El 2026-08-19 dijiste «tendría que tener 10 filas para todos los
volúmenes, **mínimo**» (suelo). El módulo conserva las dos frases a propósito.
**Hace falta que zanjes cuál rige**, porque el generador de celdas hace una cosa
u otra según la respuesta.

### A10 · La separación entre duras de DISTINTA disciplina

Hoy bici Z5 el martes + carrera Z5 el miércoles **no cuenta como infracción en
ninguna capa**, y es deliberado (la regla agrupa por disciplina).
**Recomendación: añadir la regla, apagada por defecto.** Es la infracción más
frecuente en un triatleta y hoy es invisible; encenderla de golpe pintaría de
rojo todos los planes ya hechos.

### A11 · Al mover un entreno a un día en que el atleta NO entrena

Las otras cuatro reglas de separación son doctrina tuya; esta es un **hecho del
atleta**. **Recomendación: pedirte confirmación explícita** (diálogo, no toast),
sin llegar a bloquear. El resto: **avisar + proponer alternativa + persistir**,
**nunca bloquear** — el agujero real no es que rompas tu propia regla a
sabiendas, es que hoy el producto **te certifica que todo va bien**.

### A12 · La adaptación por cumplimiento: ¿empezamos con media señal?

Con Strava y sin pulso solo se mide **dosis**, y «no registró» y «se saltó» son
**indistinguibles**. **Recomendación: que el detector trabaje y declare su
grada** — media señal declarada es mejor que ninguna—, que **proponga y tú
aceptes** (nunca automático), y que la primera reacción sea **no subir** antes
que **bajar**. Los cortes del índice de cumplimiento y la magnitud del recorte
son tuyos: aquí no hay ni un número medido que ofrecerte.

### A13 · ¿Qué se hace con la frase del bloque (`coach_block_objective`)?

Hoy la escribes y **nadie la lee**. Dos salidas: que el motor la use (entraría
como sesgo en E7, vía el copiloto), o que la interfaz deje claro que es una nota
para ti. Lo que no puede seguir es **parecer que la usa**.

---

## Apéndice A · Los cinco documentos que este sustituye

| Documento | Estado | Cabecera que debe llevar al archivarlo |
|---|---|---|
| `MINIMAL_PERIODIZATION_SCHEMA.md` | Legacy muerto (~20% se sostiene) | «Investigación bibliográfica de jun-2026. **Nunca implementada.** Zonas Z1-Z8, no Z1-Z5. `loading_pattern` significa `4+1\|3+1\|…`. Ver `docs/NUCLEO-PERIODIZACION.md`» |
| `README-coaching-engine-schema.md` | Legacy muerto (~10%) | ídem. Además: `linear_matveyev` **sí** está implementado |
| `coaching-engine-parameter-schema.yaml` | Legacy muerto (~10%) | ídem. Sus códigos de metodología no existen |
| `periodization-codification-guide.md` | Legacy muerto (~5%) | ídem. `CoachingEngine`, `load_methodology` y `generate_phase_plan` no existen |
| `periodization-comparison-table.md` | Legacy muerto; **conservar la bibliografía** (L336-344) | ídem, y mover a `docs/research/` |

**Hecho el 2026-08-21**: los cinco están en [`_archivo/`](_archivo/README.md), y
antes se cortó el puntero de `docs/bd/DATABASE_SCHEMA.md` que avalaba dos de
ellos como documentación viva (§0.3).

## Apéndice B · Dónde vive cada concepto, en una tabla

| Concepto | Fichero canónico | Tabla |
|---|---|---|
| Fases y sus traducciones | `lib/periodization/phase-map.ts` | `training_phases` |
| Proporciones por metodología | `lib/methodologies/propose-structure.ts:81` | `training_methodologies` |
| Taper | `lib/planning/event-windows.ts:323` | `athlete_goal_events` |
| Tipo de semana y ondulación | `lib/periodization/mesocycle-progression.ts` | `microcycles.microcycle_type` |
| Factores de tipo de semana | `lib/periodization/microcycle-type-factors.ts:39` | — |
| Horas por disciplina | `lib/periodization/discipline-volume.ts:239,371` | `microcycle_plan_volume` |
| Modos de bloque | `lib/periodization/block-modes.ts` | `mesocycles.coach_block_mode` |
| Énfasis de zona | `lib/periodization/zone-emphasis.ts` | `microcycle_zone_targets` |
| Objetivo de periodo | `lib/periodization/objetivo-de-periodo.ts` | `period_objectives` |
| Intención por disciplina | `lib/periodization/discipline-intent.ts` | `mesocycle_discipline_intent` |
| Objetivo de sesión | `lib/periodization/session-objective.ts` | `objectives` |
| Coordenada → entreno | `lib/periodization/resolve-catalog-workout.ts` | `workout_blocks` |
| Peldaño | `lib/periodization/siguiente-peldano.ts` (el criterio único) | `workouts.variation_index`, `zone_amount`, `hardness` |
| Semántica de progresión | `lib/periodization/progression-semantics.ts` | `workout_blocks.progression_semantics` |
| Dureza | `lib/workouts/hardness.ts` | `workouts.hardness` |
| Rejilla de un nivel (derivada) | `lib/library/derivar-nivel.ts` + `lib/library/rejilla-derivada.ts` | — |
| Escalado entre niveles | `lib/library/default-scaling-rule.ts` | `workout_families.scaling_rule` |
| Reglas de colocación | `lib/periodization/session-scheduler.ts:213` | — |
| Días pinchados | `lib/periodization/day-preferences.ts` | `periodization_day_preferences` |
| Gimnasio | `lib/periodization/doctrina-gimnasio.ts` + `reparto-gimnasio.ts` | `strength_session_items` |
| Avisos | `lib/periodization/plan-warnings.ts` | `plan_warnings` |
| Estado temporal del plan | `lib/periodization/plan-temporal-state.ts:74` | — |
| Horizonte de materialización | `lib/periodization/doctrina-horizonte.ts` + `horizonte-materializacion.ts` | — |
| Generación cuando falta catálogo (PATH B) | `lib/periodization/path-b-config.ts` + `generate-on-miss-production.ts` | — |
| Modalidad | `lib/periodization/modalidad.ts` | `athletes.modality` |
| Ciclo de recuperación | `lib/periodization/ciclo-de-recuperacion.ts` | `athletes.recovery_cycle_weeks` |
| Vocabulario para agentes | `lib/mcp/domain.ts` | — |
| Doctrina de escalera | `docs/specs/autoria-directa-entrenador/doctrina-escalera.md` | — |

---

## Retirado

Lo que este documento describía en presente el 2026-08-20 y ya no existe. Se
deja aquí, corto, para que quien lea un commit, una migración o un comentario
viejo sepa qué era.

| Qué | Cuándo y dónde | Qué lo sustituye |
|---|---|---|
| **El asistente de fases** — wizard macro/meso/micro con IA (`app/api/ai/orchestrate/`, `app/(app)/periodization/[id]/ai-proposal-actions.ts`, `AiPhaseWizard`), que escribía en `ai_plan_proposals` y se materializaba al aceptar (`acceptAiProposal`) | `ce08a82`, 2026-08-20 — «fuera el asistente de fases: un solo camino para crear un plan» | El alta determinista de §0.2, con `refine-mesocycles` y `suggest-methodology` como únicas ayudas de IA |
| **Los pipelines del wizard** — `lib/orchestrator/macro-pipeline.ts`, `meso-pipeline.ts`, `micro-pipeline.ts`, sus prompts (`lib/orchestrator/prompts/`) y la batería vieja (`scripts/eval/macro-quality-battery.ts`) | `b4aa91a`, 2026-08-21 — 14.500 líneas, con luz verde del coach | Nada: eran el motor 3 (§4.2). Con ellos se fueron el relleno silencioso de `polarized_80_20`, la lectura de `birthdate`, `MAX_CONSECUTIVE_LOAD_WEEKS` y la consulta de plantillas sin `phase_code` (C8) |
| Restos en el árbol | — | `lib/orchestrator/` conserva `db-helpers.ts` (de cuyas tres llamadas a RPC solo `callMesoCommit` tiene consumidor, `materialize-composed-mesocycle.ts`), `peldano-selection.ts` y la resolución de contexto y CTL del atleta (`resolve-athlete-*.ts`), que usan el motor 1, el motor 2 y `refine-mesocycles`. La tabla `ai_plan_proposals` sigue en la BD sin escritor en la app, y las RPC `orchestrate_macro_materialize`, `orchestrate_macro_commit` y `orchestrate_micro_commit` siguen definidas pero con EXECUTE revocado a `authenticated` (`20260820203000_revoke_orchestrate_rpcs_wizard_retirado.sql`): `callMacroMaterialize` y `callMicroCommit` fallarían si alguien las llamara |
