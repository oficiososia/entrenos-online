# Semana base → progresiones

> **Qué es esto.** El diseño de lo que el entrenador pidió con estas palabras:
>
> > *«La idea que me gusta es cómo planifica el entrenador: que haga una **semana
> > base** con nuestros entrenos y luego **se generan las progresiones**, porque
> > él ahora en TrainingPeaks **copia y pega semanas y las cambia**, y esto ya le
> > ayudaría bastante.»*
>
> **Fecha**: 2026-08-29 · **Base**: rama `main`, commit `7e46967`.
> **Método**: lectura del código y consultas a la BD viva
> (`nlxoxzvtykvjuzbwkubs`). Ninguna cifra de aquí viene de la prosa de otro doc.

## §0 · Cómo se lee esto

Se copia la convención de [`../../NUCLEO-PERIODIZACION.md`](../../NUCLEO-PERIODIZACION.md)
§0.1, que es la única del repo que no mezcla lo descriptivo con lo deseado:

| Marca | Significa | Cómo se prueba |
|---|---|---|
| **HOY** | Lo que el sistema hace ahora mismo | Lleva `fichero:línea` o `tabla.columna`. Si no lo lleva, no es HOY |
| **DOCTRINA** | Lo que dice el método del entrenador | Lleva la fuente: su histórico medido, un doc de `docs/`, o una decisión suya fechada |
| **PROPUESTA** | Lo que este documento sugiere y **nadie ha aprobado** | Lleva la etiqueta. Los números van marcados «a calibrar» |

### 0.1 Vocabulario — «bloque» significa TRES cosas y una no está marcada en ningún sitio

De [`../../biblioteca/VOCABULARIO.md`](../../biblioteca/VOCABULARIO.md) (fechado
2026-08-21), **HOY**:

| Él dice | El código dice |
|---|---|
| **bloque** | **familia** (`workout_families`, los diez niveles) |
| **celda** | **casilla** (un cuadrito de la rejilla) |
| — | **celda** = la coordenada disciplina × zona × objetivo (¡su «bloque»!) |
| — | **`workout_blocks`** = **UN nivel**, no su bloque entero |

Y **la que ningún doc marca**: en **periodización**, «bloque» es el
**MESOCICLO** — así lo usan `mesocycles.coach_block_mode`
(`supabase/migrations/20260803161058_plan_templates.sql:111`),
`coach_block_objective` (`:112`) y `mesocycleWeekPositions`
(`lib/periodization/assign-catalog-workouts.ts:876`, cuyo docblock dice literalmente
*«`mesocycles` en este producto NO es el "mesociclo de 21 días" de la doctrina: es
un BLOQUE DE FASE»*).

**Regla de este documento**: donde ponga **bloque** sin más, es el **mesociclo**.
Para lo de la biblioteca se dice **familia**, **casilla** o **coordenada**, nunca
«bloque». Y **peldaño** se usa en el sentido de ÉL —*cualquier paso de una
progresión*— porque el código lo estrechó a `variation_index` y esa es
precisamente la avería que este diseño tiene que sortear (§3.2).

---

# §1 · Reconocimiento: qué parte de esto YA existe

## 1.1 `lib/library/build-progression.ts` — escrito, sin cablear, y **no sirve para esto**

**HOY.** Dos funciones puras, 76 líneas, 8 tests:

- `buildWorkoutProgression(structure, levelN, rule)` — `build-progression.ts:44`
- `buildWorkoutProgressionForZone(structure, levelN, ...ruleArgs)` — `:70`

Entrada: **una estructura** (`Json`), un nivel y una `ProgressionRules`.
Salida: `rule.weeks` pasos, cada uno con la **misma estructura re-escalada** en la
dimensión de la regla, más una etiqueta y el valor computado.

Su cabecera se declara *«el backbone de que el sistema proponga una progresión de
entrenamientos»* (`:10`).

**HOY — nadie la llama.** `git grep buildWorkoutProgression` fuera de
`build-progression.test.ts` da **cero** resultados en `app/`, `lib/`,
`components/` y `scripts/`. Su propia spec ya lo confesó el 2026-08-21:
`docs/specs/copiloto-biblioteca/progresion-de-entrenos.md:3-11` — *«O se cablea, o
se borra el módulo»*.

**Por qué nunca se cableó.** Sus capas 2 y 3 (variedad por LLM y UI del copiloto)
siguen PENDIENTE en la misma spec (`:44-52`), y entretanto el motor de
periodización resolvió la MISMA pregunta con otro mecanismo mejor
(`selectRungByHardness`, D4.3 — §1.6). Es huérfano de una UI que no llegó.

**Y no sirve para esto — MEDIDO, no opinado.** Se pasaron por
`buildWorkoutProgressionForZone` cinco estructuras REALES del catálogo (sacadas
de `workouts.structure`), en su nivel y su zona:

| Peldaño real | Zona | Semanas 1·2·3·4 (valor computado) | Veredicto |
|---|---|---|---|
| `w2499` carrera 43′ continuo | Z2 | 2580 · 2580 · 2580 · 1500 | **3 semanas idénticas**; solo baja en descarga |
| `w2521` nado 7×200 palas | Z2 | 200 · 200 · 200 · 125 | **3 semanas idénticas** |
| `w1360` carrera 10×2′ | Z4 | 120 · 120 · 150 · 60 | La semana 2 = la 1 (el +10 % lo come la cuantización a 30 s) |
| `w1361` carrera 8×500 m | Z4 | 500 · 550 · 600 · 300 | **Funciona** — y produce `8×550 m`, que NO existe en su catálogo |
| `w1359` carrera 2×(3×2′) | Z4 | 0 · 0 · 0 · 0 | **NO-OP total**: las 4 semanas idénticas, ni siquiera descarga |

Las tres causas, en el código:

1. **Z1/Z2 y Z7/Z8 tienen `increment = 0` por construcción.**
   `lib/library/default-scaling-rule.ts:299-301` (`progressesWeekly` devuelve
   `false` para `aerobic` y `neuromuscular`) y `:370`
   (`weeklyGrowth = progressesWeekly(tier) ? 0.10*incrMult : 0`). Es correcto por
   DOCTRINA — P13, *«en base, zona + duración ya son la prescripción completa»*
   (`:57-59`) — pero significa que en las zonas donde escalar sería el mecanismo
   adecuado, esta función no escala.
2. **Sin semilla medible devuelve la estructura intacta con `computed_value = 0`.**
   `lib/library/block-resolver.ts:204-208`. Es lo honesto (mejor eso que inventar
   un absoluto), pero **910 de los 3.416 peldaños del catálogo (26,6 %) tienen un
   `repeat` anidado** (`jsonb_path_exists(structure,'$.steps[*].children[*].children')`,
   consulta a la BD viva) y `w1359` —uno de ellos, real— cae ahí.
3. **Cuando sí escala, fabrica una prescripción que él no ha escrito** (`8×550 m`).
   Eso choca de frente con [`feedback_claude_es_el_juez`] y con el §7 de
   `scripts/eval/_diseno-progresiones.md` (*«No genera nada… encadena lo que ya
   está escrito»*).

**Y sus 8 tests no tocan el camino real.** `build-progression.test.ts:7-13` usa
una regla **escrita a mano** en modo `absolute`; los dos únicos tests de
`buildWorkoutProgressionForZone` (`:66-76`) pasan `structure: null`, que por
`block-resolver.ts:206` es un no-op garantizado — y solo comprueban
`length === 4` y `isDeload`. El camino que se usaría en producción
(`defaultScalingRule` en modo `relative` + estructura real) **no está probado**.

> **Veredicto**: `build-progression.ts` responde a otra pregunta —«¿cómo escalo
> ESTA estructura?»— y la de aquí es «¿qué peldaño SUYO toca ahora?». **No se
> reutiliza en este diseño.** Lo que este diseño sí propone es cerrar su ficha:
> o se cablea en el copiloto de biblioteca, que es donde nació, o se borra
> (§7.3).

## 1.2 `duplicateMicrocycleAssignments` — duplica IDÉNTICO

**HOY.** `app/(app)/periodization/actions.ts:1473`. Lee de la semana origen
exactamente estos campos (`:1553-1555`):

```
scheduled_date, scheduled_time, workout_id, session_id, custom_description,
override_warmup_session_id, override_cooldown_session_id, planned_duration_s, planned_tss
```

y los reinserta mapeando por día de la semana
(`lib/periodization/duplicate-week.ts:120` · `buildDuplicatedAssignmentRows`).
**El `workout_id` viaja tal cual: no hay ni un peldaño de diferencia.** Es
literalmente el «copiar y pegar» de TrainingPeaks, sin el «y las cambia».

Lo que sí trae ya, y hay que conservar:

- **Guarda del pasado** (`:1537`): una semana ya vivida no se sobreescribe.
- **Guarda de día** en la semana en curso (`:1549`, `minDate = todayIso()`).
- **Misma periodización** obligatoria (`:1516-1525`).
- Marca `is_manual_override: true` (`:1616`) para que «Regenerar» no la borre.
- **UI existente**: `components/periodization/duplicate-week-dialog.tsx`, con un
  `Switch` para `replace` (`:193`) — el patrón exacto donde encaja el interruptor
  nuevo de §7.1.

## 1.3 La capa de plantilla — se queda en FASES y SEMANAS, nunca llega a la sesión

**HOY.** `plan_templates` / `template_blocks` / `template_week_pattern`
(`supabase/migrations/20260803161058_plan_templates.sql`), con
`planToTemplate` (`lib/periodization/plan-templates.ts:389`) y
`templateToPlanDraft` (`:542`), y sus actions (`app/(app)/periodization/template-actions.ts:249,384,543,770`).

Lo que una plantilla guarda: fase + `weeks` + `loading_pattern` +
`coach_block_mode` + `coach_block_objective` + `coach_limiter_discipline`
(`migración :98-113`), y la semana tipo como **días** (`:158-174`).
**No hay ni un `workouts.id` en toda la capa.**

**El grano de sesión nunca se creó — CONFIRMADO por tres vías.** La migración lo
dice en su propia cabecera (`:24-26`): *«La "celda mínima" del diseño (§L1
`template_slots`: week_offset × día × disciplina × zona × banda de dosis) queda
para un incremento posterior»*. Y además:

- `git grep template_slots` fuera de `.claude/worktrees/` da **3 resultados**, los
  tres en docs y en ese comentario. Cero en `.sql`, cero en `.ts`.
- `template_slots` no está en `lib/database.types.ts` (0 coincidencias).
- Consulta a `information_schema.tables` de la BD viva: **la tabla no existe**.

**Y la capa está vacía**: `plan_templates` = **0 filas**, `template_blocks` = **0**,
`template_week_pattern` = **0** (BD viva, 2026-08-29).

## 1.4 `coach_week_pattern` — solo QUÉ DÍA, nunca QUÉ ENTRENO

**HOY.** `supabase/migrations/20260803161009_coach_week_pattern.sql:25-45`.
Cuatro columnas útiles: `coach_id`, `discipline_id`,
`slot_kind ∈ {larga, calidad}`, `day_of_week ∈ 1..7`.

Eso es todo. **No hay `workout_id`, ni zona, ni objetivo, ni dosis.** Responde
«la larga de bici va el domingo y la calidad de carrera el martes» y nada más.
Se copia a `periodization_day_preferences` al crear un plan
(`lib/periodization/coach-week-pattern.ts:170`) y de ahí la obedece el scheduler.

**7 filas** en la BD viva — es la única de estas tablas que él usa.

## 1.5 Los mecanismos de progresión ya vivos

| Pieza | Dónde | Qué hace | Estado (BD viva) |
|---|---|---|---|
| `workout_families.scaling_rule` | `lib/library/block-resolver.ts:166` (`resolveWithRule`) | Escala una estructura por **nivel** y por semana | 388 de 502 `workout_blocks` tienen `family_id` |
| `defaultScalingRule` | `lib/library/default-scaling-rule.ts:352` | Regla determinista por zona×metodología×fase cuando no hay `scaling_rule` | — |
| `workouts.variation_index` | — | El peldaño dentro de un nivel (1..N) | **3.416** peldaños |
| `workout_variations` | `lib/library/variation-cache.ts:50` (`generateAllVariations`) | Caché nivel × semana de estructuras resueltas | **40 filas** (residual) |
| `selectRungByHardness` | `lib/periodization/select-rung-by-hardness.ts:388` | Qué peldaño toca, por **objetivo de dureza**; techo por fase, cupo del top, descarga que baja de verdad | En producción |
| `selectRungBySemantics` | `lib/periodization/select-rung-by-semantics.ts:571` | Bifurca por `progression_semantics`: rampa / rotación LRU / índice si el volumen es el eje | **329** de 502 casillas-nivel con semántica |
| `progression_mechanic` | `supabase/migrations/20260802121122_workout_hardness_metrics.sql:77` | `densidad \| consolidacion \| mixta \| plana` | Poblada |
| `cell_progressions` / `_steps` | `supabase/migrations/20260827153158_progresiones_de_celda.sql:64,100` | **Su** progresión: pasos ordenados que apuntan a `workouts.id` y **cruzan niveles** | **Tablas desplegadas, 0 filas** — ver el aviso de abajo |

> [!WARNING]
> **AVISO DE ESTADO CADUCADO (hallazgo de esta revisión).** Tres sitios del repo
> afirman que las tablas de progresiones **no están aplicadas**:
> `app/(app)/library/progresiones-actions.ts:18-21`, el bloque `-- PROPUESTA — NO
> APLICADA` de la migración (`:1-56`), y `scripts/eval/_prog-migracion-no-aplicada.ts`,
> cuyo nombre lo da por hecho. `lib/database.types.ts` tampoco las tiene (0
> coincidencias), y de ahí sale la inferencia.
>
> **La BD viva dice lo contrario.** `information_schema.columns` devuelve las dos
> tablas con **exactamente** las columnas de la migración:
> `cell_progressions(id, discipline_id, zone_id, objective_id, nombre, notas, created_by, created_at, updated_at)` y
> `cell_progression_steps(id, progression_id, orden, workout_id, level_id, notacion_al_guardar, created_at)`.
> **Están aplicadas y vacías (0 filas).** `lib/database.types.ts` está sin
> regenerar desde entonces.
>
> Consecuencia práctica: la pantalla sirve hoy el estado `sin_tabla`
> (`progresiones-actions.ts:130-132`) por un motivo que ya no es cierto. **Esto
> hay que comprobarlo en pantalla antes de construir nada encima** — es la
> avería de «la consulta falló mostrado como no hay datos» al revés.

## 1.6 `microcycle_zone_distribution` y `assignCatalogWorkouts` — cómo se colocan HOY los entrenos

**HOY**, el camino determinista completo, sin LLM
([`NUCLEO-PERIODIZACION.md`](../../NUCLEO-PERIODIZACION.md) §0.2):

```
createPeriodization → seedMicrocycleZoneTargets → fillFotoGridCore → assignCatalogWorkouts
```

- **La Foto** es `microcycle_zone_distribution`: `(microcycle_id, zone_id,
  discipline_id, planned_sessions_count, is_manual_override)`. **2.549 filas** en
  la BD viva. La escribe `lib/periodization/foto-fill-core.ts:1036` y la lee
  `assign-catalog-workouts.ts:1494`. **No tiene `CREATE TABLE` en
  `supabase/migrations/`** — se creó fuera del control de migraciones.
- **`assignCatalogWorkouts`** (`lib/periodization/assign-catalog-workouts.ts:1294`)
  recorre las celdas de la Foto, resuelve una COORDENADA, y **ahí sí da el paso de
  escalera**:
  - `loadCatalogIndex` (`:988`) trae `variation_index`, `family_id`, `hardness`,
    `hardness_span` y `progression_semantics`;
  - `collectFamilyRungs` (`:839`) junta los peldaños hermanos;
  - `mesocycleWeekPositions` (`:876`) calcula `weekInBlock` y, sobre todo,
    `loadWeeks` = **la racha de semanas de CARGA entre dos descargas** (no el
    mesociclo entero: `:849-873` explica por qué, con la medida que lo demuestra);
  - `selectRungBySemantics` (`:2029`) elige el peldaño;
  - el cursor por familia (`ladderCursor`, `:1675`, `:2152`) es **de la pasada, no
    de la BD** — `athlete_family_progress` no se escribe ni se lee a propósito
    (`:100-119`), y en la BD viva tiene **0 filas**.

**El paso de escalera semanal, con descarga que baja de verdad, YA FUNCIONA.**
Lo único que le falta para servir aquí es **poder arrancar del peldaño que eligió
él** en lugar del que eligió el motor.

## 1.7 `trayectoria-escalera.ts` — la escalera YA se ve en pantalla, hacia atrás

**HOY**, y esto es la pieza más reutilizable de todas:
`lib/periodization/trayectoria-escalera.ts` (608 líneas, pura) reconstruye **a
partir de lo que el plan ya tiene escrito** dónde está cada entreno en su
escalera y cómo va la trayectoria del plan. **Está cableada**: la usan
`app/(app)/periodization/[id]/page.tsx:98`,
`components/periodization/escalera-de-celda.tsx`,
`components/periodization/trayectoria-del-plan.tsx`,
`components/periodization/assignment-detail-sheet.tsx:89`,
`periodization-timeline.tsx:48` y `validation-queue-panel.tsx:24`.

Lo que exporta y que este diseño necesita **tal cual**:

| Función | Línea | Qué da |
|---|---|---|
| `situarEnLaEscalera` | `:172` | «peldaño 3 de 9 · dureza 4,2» para un entreno |
| `estadoDeLaCelda` | `:132` | Cuatro estados que **nunca se conflactan** (abajo) |
| `construirTrayectoriaDelPlan` | `:431` | La trayectoria de cada casilla a lo largo del plan |
| `ordenarPeldanos` | `:161` | El orden canónico de los peldaños |
| `formatearDureza` | `:226` | La dureza en la escala del coach |

Y `lib/periodization/fetch-escaleras.ts` trae **todas las escaleras de un plan en
una consulta**, troceada en lotes porque *«PostgREST corta en 1.000 filas y
`.limit()` NO levanta ese tope ni avisa»* (`:21-27`) — la trampa que ya costó
cara en esta casa.

**Los cuatro estados** (`trayectoria-escalera.ts:105-109`), que son exactamente el
vocabulario que le falta al resumen previo de §7.1:

- `escalera` — ≥2 peldaños: hay recorrido.
- `plana_por_diseno` — 1 peldaño en Z1/Z2. **No es carencia**: DOCTRINA §2.9.
- `plana_por_carencia` — 1 peldaño de Z3 para arriba. **Este sí es el hueco.**
- `sin_celda` — la coordenada no existe: el motor adaptó la vecina o generó.

> **Consecuencia para este diseño**: la pantalla ya sabe DECIR la escalera hacia
> atrás. Lo que falta es **recorrerla hacia adelante**. §7.1 no inventa
> vocabulario nuevo: reutiliza estos cuatro estados.

> [!NOTE]
> `trayectoria-escalera.ts`, `select-rung-by-hardness.ts` y
> `select-rung-by-semantics.ts` aparecen **modificados en el árbol de trabajo**
> el 2026-08-29 sin commit. Hay otra sesión trabajando ahí (lo mismo que avisa
> `scripts/eval/_diseno-progresiones.md:367`). Antes de implementar §7.1 hay que
> releer los tres: las líneas citadas aquí son del estado del árbol a esa fecha.

## 1.8 El dato que encuadra todo

**HOY**, BD viva 2026-08-29: `workout_assignments` = **2.716 filas**, de las cuales
**2.716 tienen `workout_id`**, **0 tienen `session_id`** y **0 tienen
`is_manual_override = true`**. Con 26 periodizaciones, todas de atletas de test.

Traducción: **el calendario de hoy lo ha escrito el motor entero, y el entrenador
no ha compuesto ni una semana a mano en la app.** Todo lo de §2 en adelante se
diseña sobre una capacidad que existe (`assignWorkout`, `actions.ts:1016`) y que
nadie ha usado todavía.

---

# §2 · El hueco exacto

> **En una frase**: lo que falta es que **una semana que él ha compuesto pueda
> declararse punto de partida y proyectarse hacia adelante haciendo avanzar el
> peldaño de cada entreno**; el paso de peldaño ya existe y funciona, pero hoy
> solo sabe arrancar de la coordenada que elige el motor, no del entreno que
> elige él.

**Sobre la sospecha del encargo** —*«el material está casi todo y lo que falta es
la ENTIDAD "semana tipo con entrenos concretos" y el acto de proyectarla»*—:
**confirmada en el acto de proyectar; matizada en la entidad.**

- **El acto: confirmado.** No existe. Lo único que hay es
  `duplicateMicrocycleAssignments` y duplica idéntico (§1.2).
- **La entidad: existe ya, y no hay que crearla.** Un `microcycles` con sus
  `workout_assignments` **es** «una semana con entrenos concretos en días
  concretos». 2.716 filas lo demuestran. Lo que no existe es una entidad
  *reutilizable entre atletas* con ese grano (`template_slots`, §1.3) — pero eso
  es un problema DISTINTO y posterior (§4.6).
- **Y falta una tercera cosa que el encargo no nombra**, que es donde este diseño
  se juega la credibilidad: **la escalera del motor no cruza niveles**.
  `collectFamilyRungs` filtra `r.familyId === block.familyId && r.levelId ===
  block.levelId` (`assign-catalog-workouts.ts:845`), o sea **mismo nivel
  siempre**. Y por **DOCTRINA** medida (355 secuencias,
  `scripts/eval/_diseno-progresiones.md:58-80`):
  - **la COLUMNA** (mismo peldaño, nivel a nivel) es el eje del **VOLUMEN**: sube
    el 59,1 % de las transiciones, **mediana +10,0 %**;
  - **la FILA** (mismo nivel, peldaño a peldaño) es el eje del **TIEMPO**: el
    volumen se queda igual el 47,4 % y el reloj se mueve el 68,6 %.

  Proyectar con la escalera de hoy mueve **la fila y solo la fila**. Es media
  progresión suya, y hay que decirlo en pantalla en vez de venderlo entero (§3.4).

---

# §3 · El modelo

## 3.1 La decisión: la semana base es un MICROCICLO. No hay entidad nueva

**PROPUESTA.** La semana base **no es una tabla**: es el microciclo del plan que
él acaba de componer. «Proyectar» es una **acción**, no un modelo de datos.

En su forma mínima no hace falta ni una columna nueva: el diálogo que ya existe
pregunta origen y destino (§1.2). Si más adelante hace falta recordar cuál era la
base de un bloque, es una columna nullable —**PROPUESTA**
`microcycles.es_semana_base boolean` — y ni siquiera en la primera versión.

**Por qué, y contra qué.**

### Alternativa A — `plan_templates` con grano de sesión (revivir `template_slots`). RECHAZADA

Tres razones, ninguna de estilo:

1. **La plantilla es libre de atleta y por tanto libre de NIVEL; un entreno
   concreto no lo es.** `workouts.id` cuelga de `workout_blocks`, y una fila de
   `workout_blocks` **es un nivel** (`VOCABULARIO.md:52`). Un `template_slot` que
   apuntara a `workouts.id` congelaría el N7 de un atleta que todavía no existe.
   Y si en vez del entreno guarda la coordenada, entonces **ya está construido y
   se llama `microcycle_zone_distribution`** (2.549 filas, §1.6): sería una
   segunda Foto con otro nombre, que es exactamente el error que
   [`NUCLEO-PERIODIZACION.md`](../../NUCLEO-PERIODIZACION.md) §1.0 regla 1 prohíbe.
2. **La capa está fría.** `plan_templates` lleva desplegada desde el 2026-08-03 y
   tiene **0 filas**. Construir el grano de sesión encima es apostar el trabajo a
   una capa que él no ha tocado. Su petición no dice «plantilla»: dice *«que haga
   una semana base… porque él ahora copia y pega semanas»* — la unidad de la que
   habla es **la semana de un plan**, no un catálogo de esqueletos.
3. **Duplicaría la guarda del pasado.** Toda la protección de «no reescribir lo
   vivido» (`isWeekLived`/`isDateLived`, `assign-catalog-workouts.ts:60-80`,
   `actions.ts:1537`) está escrita contra microciclos con fechas. Una capa
   paralela sin fechas necesitaría la suya, o entraría sin ella.

> Esto **no** dice que `plan_templates` sobre. Dice que **primero** se proyecta
> sobre planes reales y **después**, si la proyección le sirve, «guardar esta
> semana base como plantilla» es un incremento pequeño encima de algo probado
> (§7.3).

### Alternativa B — una `workout_session` por día. RECHAZADA

Una sesión compone bloques de **un día**. No sabe de día de la semana, ni de
semana, ni de descarga, ni de familia — todo lo que la proyección necesita. Y
está fría de verdad: **0 de 2.716** `workout_assignments` usan `session_id` (BD
viva). Grano equivocado y capa muerta.

### Alternativa C — un microciclo marcado como plantilla. **ELEGIDA, con un matiz**

La elegida es esta, con el matiz de que **la marca no hace falta para empezar**.
Ventajas, todas verificables:

- **La entidad ya está llena y probada**: 2.716 asignaciones, todas con
  `workout_id`.
- **La UI ya existe**: componer (`assignWorkout`, `actions.ts:1016`), mover
  (`moveAssignment`, `:1336`), duplicar
  (`components/periodization/duplicate-week-dialog.tsx`).
- **Las guardas ya existen** y no hay que reescribirlas.
- **La escalera ya existe** y solo hay que darle otro punto de partida (§3.2).
- **Es reversible**: si no le sirve, se apaga un interruptor y queda el duplicado
  de siempre.

### Alternativa D — entidad nueva. RECHAZADA

Ya hay **cuatro** entidades disputándose el nombre «semana tipo»:
`coach_week_pattern` (7 filas), `template_week_pattern` (0),
`periodization_day_preferences` y `microcycle_zone_distribution` (2.549). Una
quinta es la avería de `loading_pattern` otra vez
([`NUCLEO-PERIODIZACION.md`](../../NUCLEO-PERIODIZACION.md) §1.0 regla 1: *«Si dos
cosas distintas necesitan el mismo nombre, una de las dos se renombra»*).

## 3.2 Cómo progresa cada entreno al proyectar — **el meollo**

**PROPUESTA.** Dos fuentes de verdad, con precedencia estricta:

```
1. ¿El entreno de la semana base es paso de una `cell_progressions` suya?
      → se recorren SUS pasos, en SU orden. Cruza niveles. Es su progresión.
2. ¿Su casilla-nivel tiene más de un peldaño?
      → escalera del motor: selectRungBySemantics, arrancando del peldaño que él puso.
3. Ni lo uno ni lo otro
      → se repite el mismo entreno y SE DICE (§3.3). Nunca se inventa.
```

**Hoy la rama 1 no puede dispararse nunca**: `cell_progressions` tiene 0 filas
(§1.5). Se escribe igual porque es la única rama que reproduce **los dos ejes** y
porque la tabla ya está desplegada esperándolo — el día que él encadene su primera
progresión, la proyección la obedece sin tocar nada más.

### Qué peldaño toca en cada semana de un bloque 3+1

**DOCTRINA.** «3+1» = **3 semanas de CARGA + 1 de DESCARGA**
(`lib/periodization/mesocycle-progression.ts:47-72`; base = `4+1`, build = `3+1`,
pico = `2+1`). Y la escalera de la doctrina no es el bloque entero sino **el ciclo
de carga**: la racha entre dos descargas
(`assign-catalog-workouts.ts:849-873`, con la medida del plan real que lo demuestra).

Con la semana base en la posición 1 de un ciclo 3+1, y llamando
`P₀` al peldaño que **él** puso:

| Semana | Tipo | Qué se entrega | Cómo se calcula |
|---|---|---|---|
| **1** | carga | **`P₀` exacto** | No se toca. Su semana es su semana |
| **2** | carga | `selectRungBySemantics({ previousVariationIndex: P₀, previousTargetHardness: h(P₀), weekInBlock: 2, deload: false, loadWeeksInBlock: 3, phase })` | Rampa: objetivo `h(P₀) + paso`, con `paso = ventana_de_la_fase / 3` |
| **3** | carga | Idem con el cursor de la semana 2 y `weekInBlock: 3` | El objetivo es **acumulativo**, no relativo a lo entregado (`select-rung-by-hardness.ts:47-56`) |
| **4** | **descarga** | **Estrictamente MENOS duro que el de la semana 3** | `deload: true` → garantía dura §2.6/R5. **NO sube** |

Y las particularidades que ya están resueltas en el motor y que hay que **dejar
que sigan mandando**, no reimplementar:

- **Rotación** (`direccion: 'rotacion'`, volumen constante): no hay rampa. Se
  elige el **menos usado recientemente** (`select-rung-by-semantics.ts:75-101`),
  y la descarga rota **dentro** de los estrictamente más blandos (R-5b).
- **Volumen creciente** (`volumen_zona: 'creciente'`, 73 celdas): el paso es por
  **índice**, no por dureza — la dureza es ciega ahí por construcción
  (`select-rung-by-semantics.ts:50-64`).
- **Z1/Z2**: **DOCTRINA** — no hay escalera de catálogo
  (`docs/specs/autoria-directa-entrenador/doctrina-escalera.md` §2.9: *«0 bloques
  con escalera completa… doctrina: sesión computada»*). Al proyectar, un entreno
  Z1/Z2 **se repite tal cual** y su dosis la mueve el presupuesto semanal, que ya
  ondula con el mesociclo. No es un fallo: es la regla.
- **Peldaño más duro de la casilla**: reservado a pico y con cupo
  (`select-rung-by-hardness.ts` `topRungPhases`/`maxTopRungUses`) — **DOCTRINA**:
  lo más duro de una coordenada aparece una mediana de ~2,5 veces al año.

### La limitación que hay que decir en voz alta

**HOY** la escalera es **de nivel fijo** (`assign-catalog-workouts.ts:845`). Por
tanto la proyección de la rama 2 mueve la **FILA** (forma, densidad, reloj) y
**NO** la **COLUMNA** (volumen). Según la medida de §2, eso es la mitad de su
maniobra.

**PROPUESTA** — no taparlo, enseñarlo: la pantalla de confirmación dice qué eje se
está moviendo, con sus dos carriles (volumen y reloj), exactamente como el diseño
de progresiones ya resolvió para la rejilla
(`scripts/eval/_diseno-progresiones.md:288-306`). *«La barra enseña lo medido y se
calla. El juez eres tú.»*

**PROPUESTA (a calibrar por él)** — hacer que la escalera cruce niveles es un
cambio de una línea en `collectFamilyRungs` (levantar el filtro de `levelId`) más
una política de cuándo se permite subir de nivel. **No se propone hacerlo en esta
entrega**: cambiaría el comportamiento de `assignCatalogWorkouts` en producción
para los 26 planes existentes, y el criterio de «cuándo un atleta sube de nivel»
es **suyo**, no del código (ver `project_ley_de_bajar_nivel`). La puerta correcta
para cruzar niveles es la rama 1 —**su** progresión declarada—, donde el salto de
nivel lo decidió él al encadenar.

## 3.3 Cuando la familia se queda sin peldaños

**DOCTRINA — decisión suya, 2026-08-29**: *«cuando una progresión termina, termina
y listo, no tiene más»*.

**PROPUESTA.** Al llegar al final:

1. **Se repite el último peldaño entregado** y la semana queda marcada
   **«progresión agotada»**, visible en el resumen previo y en el aviso posterior.
2. **NUNCA se cicla al peldaño 1.** Ese es exactamente el `pickRotating` que D4.3
   arregló: *«un paseo cíclico que volvía al peldaño 1 cada n semanas y no bajaba
   nunca en la descarga»* (`assign-catalog-workouts.ts:84-88`).
3. **NUNCA se inventa un peldaño escalando la estructura.** Es lo que hace
   `build-progression.ts` y lo que §1.1 descarta.
4. **Agotarse es normal, no un fallo.** **DOCTRINA**: *«la escalera TERMINA CON
   FRENO (82 %)… solo el 25 % pica en el último peldaño»*
   (`doctrina-escalera.md` §2.6). Un bloque que acaba en el techo es sospechoso
   por defecto; uno que se agota y se frena es su método.

**Cuánto pasa esto — MEDIDO** (BD viva): de **361** casillas-nivel con familia,
**138 (38 %) tienen un solo peldaño**. La mediana es 10, pero la cola es gorda.
O sea: **en más de un tercio de las coordenadas la proyección no puede progresar
nada desde la semana 2**, y eso tiene que salir en el resumen previo antes de
escribir, no descubrirse después. (Es la lección de
[`project_errores_tragados_y_rls`]: «la consulta falló» mostrado como «no hay
datos» se pagó doce veces en esta casa.)

**Y no hay que inventar cómo decirlo.** `estadoDeLaCelda`
(`lib/periodization/trayectoria-escalera.ts:132`, §1.7) ya separa los cuatro
casos y ya distingue **`plana_por_diseno`** (Z1/Z2, correcto por doctrina) de
**`plana_por_carencia`** (Z3+, hueco real). El resumen previo usa esos estados,
no unos nuevos.

## 3.4 Qué se escribe en la fila proyectada

**PROPUESTA.** Igual que el duplicado de hoy, con dos diferencias:

| Campo | Duplicado HOY | Proyección PROPUESTA |
|---|---|---|
| `workout_id` | el mismo | **el peldaño de esa semana** |
| `custom_description` | el mismo | el mismo, salvo que venga del entreno |
| `is_manual_override` | `true` (`actions.ts:1616`) | **`false`** — ver abajo |
| `generated_status` | `null` | `null` (es material suyo, no generado) |
| warmup/cooldown, hora | se copian | se copian |
| `status`, `athlete_feedback` | no se copian | no se copian |

**Por qué `is_manual_override: false`.** El duplicado de hoy pone `true` para que
«Regenerar» no lo borre, y eso es correcto para una copia a mano. Pero una semana
**proyectada** es **derivada**: si él cambia la semana base, lo proyectado debería
poder recalcularse. **A calibrar con él**: es un cambio de comportamiento
observable y la respuesta la da él, no el código. Si dice `true`, se pone `true` y
se documenta que reproyectar exige reemplazar.

---

# §4 · Fuerza y días de gimnasio

**HOY**, la fuerza va por un camino paralelo y **ya tiene su propia progresión
semanal**:

- Vive en `workout_assignments` con `workout_id: null` y la dosis como texto en
  `custom_description` (`lib/periodization/assign-strength-sessions.ts:486-500`),
  más los ejercicios en `strength_session_items` colgando de `assignment_id`
  (`:683`).
- **Su escalera**: `STRENGTH_LADDER` (`lib/periodization/strength-volume.ts:238-242`)
  — 3 peldaños `3×8 @65 %` → `4×6 @75 %` → `4×5 @80 %`, **inversa** (las repes
  bajan y el %1RM sube, **DOCTRINA** P12). Se acota a los extremos: **no cicla**.
- **El índice de peldaño ES la semana dentro del mesociclo**
  (`assign-strength-sessions.ts:283-294`), y las semanas REC/RECU/AJUSTE restan
  una sesión (`strength-volume.ts:147`).
- La colocación en el día la decide `placeStrengthSessions` (`:390`), no
  `buildWeekSchedule` — el gimnasio no tiene zonas y por eso **no tiene filas en
  la Foto**.

**Dos averías HOY, ambas en el duplicado de semana:**

1. **Los ejercicios no viajan.** `duplicateMicrocycleAssignments` no menciona
   `strength_session_items` en ninguna línea de `app/(app)/periodization/actions.ts`.
   La copia nace con el título de dosis correcto y **cero ejercicios**.
   `clonePeriodizationToAthlete` sí los recuelga
   (`app/(app)/periodization/clone-periodization-actions.ts:308,589`, con el
   comentario *«segunda/tercera pérdida silenciosa»*): el problema se identificó y
   se arregló en el clonado, **no** en el duplicado.
2. **La dosis se congela y se blinda.** Duplicar la semana 1 sobre la semana 3
   entrega `3×8 @65 %` donde la escalera pedía `4×5 @80 %`, y como la copia queda
   `is_manual_override: true`, «Regenerar» ya no la corrige.

**PROPUESTA — la fuerza NO se proyecta: se RE-DERIVA.**

Para cada semana destino, la fila de fuerza no se copia: se recalcula con
`strengthDoseForStep(weekIndex)` (`strength-volume.ts:283`) y se reinsertan sus
`strength_session_items`, exactamente como hace `assignStrengthSessions`
(`assign-strength-sessions.ts:141`). Lo único que se hereda de la semana base es
**el día** — su colocación manda sobre `placeStrengthSessions`.

Esto arregla las dos averías por construcción y respeta la doctrina: el gimnasio
ya sabe progresar solo; lo que había que hacer es **dejarlo progresar**.

**Lo que este diseño NO arregla de fuerza** (y hay que decirlo):
- La unidad real de progresión del entrenador es el **bloque de 3-14 semanas**, no
  la semana; hoy se indexa por semana. Está confesado en el propio código
  (`strength-volume.ts:233-237`).
- **No existe 1RM medido por atleta en ninguna tabla.** `pct_1rm` es una
  prescripción, nunca kilos.

---

# §5 · Dónde entra la IA

**DOCTRINA del repo**: *el entrenador manda en la ESTRUCTURA, el código manda en
la DOSIS, el modelo manda en la FORMA*. Y *propone, no pisa*.

Aplicado aquí:

| Capa | Quién manda | En esta propuesta |
|---|---|---|
| **ESTRUCTURA** — qué días, qué disciplinas, qué coordenadas | **El entrenador** | Es la semana base. **La IA no la toca** |
| **DOSIS** — qué peldaño toca cada semana | **El código** | Determinista: `selectRungBySemantics` o los pasos de su `cell_progressions`. **Sin LLM** |
| **FORMA** — cómo se escribe un peldaño que no existe | El modelo | **Solo en la frontera de §3.3** |

**En la versión mínima (§7.1) la IA no aparece en ninguna parte.** Es una
proyección sobre material que él ya escribió. Eso es una virtud, no una carencia:
el motor de gasto ya enseñó que dos llamadas se comieron el 81 % del coste y
devolvieron cero caracteres.

**PROPUESTA, y solo para después:** cuando la escalera se agota o la casilla tiene
un solo peldaño (§3.3), ofrecer —**nunca ejecutar sola**— generar el peldaño
siguiente con `lib/ai/rung-generator.ts`, que ya implementa el protocolo correcto
de la doctrina (*«BUSCAR primero en el catálogo real… nunca se genera si ya hay un
peldaño que sirve»*, `:12-15`). La propuesta entraría con
`generated_status: 'pending'` —columna que ya existe
(`supabase/migrations/20260718090000_workout_assignments_generated_status.sql`)— y
**no se escribe en el calendario hasta que él la acepta**. Es la cola de «Por
validar» que ya está construida.

---

# §6 · Qué NO hace esta propuesta

Para que no se lea como más de lo que es:

1. **No sustituye a la Foto ni a `assignCatalogWorkouts`.** Es un segundo camino
   de entrada al mismo calendario, para el coach que compone a mano. El camino
   determinista sigue siendo el que llena un plan desde cero.
2. **No decide qué día va cada cosa.** Eso ya lo hacen `coach_week_pattern`,
   `periodization_day_preferences` y `buildWeekSchedule`. La semana base **ya
   trae los días** y se respetan.
3. **No mueve el volumen entre semanas.** Mueve el **peldaño**. El volumen sigue
   viniendo del presupuesto semanal (`target_tss`, `planned_duration_s`), que ya
   ondula con el mesociclo.
4. **No cruza niveles** mientras `cell_progressions` esté vacía (§3.2). Es media
   progresión suya y se dice en pantalla.
5. **No persiste el cursor de escalera.** `athlete_family_progress` sigue con 0
   filas y así se queda: el peldaño de una semana es función de las anteriores del
   mismo plan y es recomputable (`assign-catalog-workouts.ts:113-115`).
6. **No es una plantilla reutilizable entre atletas.** Eso es `plan_templates`,
   está vacío, y es el paso de después (§7.3).
7. **No toca semanas vividas.** Hereda las guardas que ya existen y no las relaja.
8. **No juzga la semana base.** Ni nota, ni semáforo, ni «esta semana está mal».
   El juez es él.

---

# §7 · El camino más corto a algo usable

## 7.1 Lo mínimo — «Duplicar semana» pasa a ser «Duplicar y progresar»

**PROPUESTA.** Un interruptor en un diálogo que ya existe. Nada de tablas nuevas,
nada de pantallas nuevas, nada de IA.

**Lo que hay que tocar:**

1. **`app/(app)/periodization/actions.ts:1473`** (`duplicateMicrocycleAssignments`),
   parámetro nuevo `opts.progresar?: boolean` (por defecto `false`, así nada
   cambia para quien no lo pida). Cuando va a `true`, entre leer las filas origen
   (`:1551`) y construir las de destino (`:1569`):
   - `loadCatalogIndex` (`assign-catalog-workouts.ts:988`) — **ya exportada
     precisamente para reutilizarla**;
   - por cada fila con `workout_id`, `collectFamilyRungs` (`:839`);
   - `mesocycleWeekPositions` (`:876`) para `weekInBlock`, `loadWeeks` y si la
     semana destino es descarga (`microcycles.microcycle_type`, con la derivación
     de `resolveWeekPlansByMicrocycle` como respaldo, igual que `:1470-1480`);
   - `selectRungBySemantics` (`select-rung-by-semantics.ts:571`) con
     `previousVariationIndex` = el del entreno que él puso;
   - se sustituye `workout_id` por el del peldaño elegido. **Todo lo demás del
     duplicado se queda igual**, guardas incluidas.
2. **`components/periodization/duplicate-week-dialog.tsx`** — un segundo `Switch`
   junto al de `replace` (`:193`): **«Progresar los entrenos»**, apagado por
   defecto.
3. **El resumen ANTES de escribir**, con el tono del cartel de `/library/reparto`
   (`reparto-panel.tsx:445-470`) y de este mismo diálogo. Por entreno: de qué
   peldaño a cuál, si sube o si se repite, y **por qué** cuando se repite. **No
   hay que construirlo desde cero**: `fetch-escaleras.ts` ya trae las escaleras
   del plan en una consulta, `situarEnLaEscalera`
   (`trayectoria-escalera.ts:172`) ya redacta «peldaño 3 de 9 · dureza 4,2» y
   `estadoDeLaCelda` (`:132`) ya da los cuatro estados honestos (§1.7). Sin esto
   no se entrega: 138 de 361 casillas no pueden progresar y descubrirlo después
   es la avería de siempre.
4. **La fuerza se re-deriva en vez de copiarse** (§4). Arregla dos bugs vivos.

**Por qué esto ya le sirve.** Es literalmente lo que hace hoy en TrainingPeaks
—copiar la semana— con el «y las cambia» hecho por el sistema. Duplicando tres
veces sobre las semanas 2, 3 y 4 de un bloque, tiene su 3+1 con la escalera dada.

**Lo que NO entra en el mínimo:** proyectar sobre un bloque entero de una vez, la
marca `es_semana_base`, `cell_progressions`, plantillas, IA.

## 7.2 El paso siguiente — «Proyectar sobre el bloque»

**PROPUESTA.** Un solo acto: elegir la semana base y el mesociclo destino, y
rellenar todas sus semanas de golpe con el ciclo de carga correcto
(`mesocycleWeekPositions` ya da `loadWeeks` y `weekInBlock` para todas). Es el
mismo motor de §7.1 con un bucle y un resumen más grande.

Aquí sí conviene `microcycles.es_semana_base` para poder **reproyectar** cuando él
cambie la base.

## 7.3 Lo completo

En este orden, y cada paso solo si el anterior le sirvió:

1. **`cell_progressions` como fuente de verdad del orden de peldaños** (rama 1 de
   §3.2). Requiere primero **verificar en pantalla** el aviso de §1.5 —las tablas
   están desplegadas y el código cree que no— y que él conteste las 5 preguntas de
   `scripts/eval/_diseno-progresiones.md` §8. Es lo que hace que la proyección
   **cruce niveles** y mueva el volumen, o sea que sea su progresión entera.
2. **Guardar la semana base como plantilla** — ahí sí `plan_templates`, con el
   grano de sesión resuelto como **coordenada + progresión**, nunca como
   `workouts.id` (§3.1 alternativa A).
3. **La IA en la frontera** (§5).
4. **Cerrar la ficha de `build-progression.ts`**: o se cablea en el copiloto de
   biblioteca, que es donde nació, o se borra con su spec. Hoy es un módulo que
   nadie llama, con 8 tests que no prueban su camino real (§1.1), y que la norma
   de limpieza del repo obliga a resolver en un sentido o en el otro.

---

# §8 · Lo que hay que preguntarle

1. **`is_manual_override` en lo proyectado** (§3.4): ¿una semana proyectada es
   suya y por tanto intocable por «Regenerar», o es derivada y debe poder
   recalcularse cuando cambie la semana base?
2. **Cruzar niveles** (§3.2): ¿cuándo puede la proyección subir de nivel por su
   cuenta, o eso solo pasa cuando lo declara él encadenando una progresión?
3. **Las 5 preguntas abiertas de las progresiones de celda**
   (`scripts/eval/_diseno-progresiones.md` §8), que bloquean §7.3.1 — la primera
   (si un peldaño puede repetirse en una progresión) es la única que cambia una
   línea de SQL.
4. **Qué debe pasar con el CALENTAMIENTO al proyectar.** El duplicado copia
   `override_warmup_session_id`/`override_cooldown_session_id` tal cual
   (`actions.ts:1554`); si el peldaño de la semana 3 es más duro, su calentamiento
   quizá ya no sea el mismo. Lo de calentamientos tiene doctrina propia
   (`project_calentamientos_dos_actos`) y este documento **no la toca**.
