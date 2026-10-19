# Multi-zona y transiciones (brick) — dos huecos del modelo

> [!IMPORTANT]
> **«Cero código escrito» dejó de ser verdad cinco días después. Corregido el 2026-08-24.**
> De la propuesta de este documento se construyó casi todo, y **NO se retira** porque
> `lib/workouts/session-zone-split.ts:5` lo cita por nombre («§4 Medir»):
>
> - **§4 y §7.1 · `sessionZoneSplit`** → `lib/workouts/session-zone-split.ts` (2026-08-08).
> - **§5 y §7.2 · el reparto del brick por disciplina** → `lib/workouts/brick-split.ts`, con
>   su pantalla.
> - **§5 «Esquema» · la columna nueva** → `20260808150000_discipline_nullable_shared.sql`
>   hizo `session_segments.discipline_id` nullable con su índice. (El backfill de los siete
>   bricks sigue escrito y **sin aplicar a propósito**, decisión suya.)
> - **El TID** ya lee el reparto real, no la zona del bloque.
>
> Por tanto también son falsas las dos afirmaciones de esquema del cuerpo:
> `workout_sessions.discipline_id` ya no es NOT NULL, y `session_segments` **sí** tiene
> `discipline_id`.
>
> **Lo único de la propuesta que sigue pendiente es §7.3: `alsoLoads` en el scheduler no
> existe**, y con él la regla de ≥48 h cruzada entre disciplinas. Es el pendiente real.
>
> Y no caduca nada de §1 —sus 1.112 sesiones, las 261 multi-zona, los **9 bricks en dos
> años**, siete de ellos en julio-agosto y nunca en lunes ni sábado— ni §3.

> Estado: **INVESTIGACIÓN DE DISEÑO** (2026-08-03). Cero código escrito. Entra en el arco
> `autoria-directa-entrenador`; se apoya en `docs/specs/entrenos-complejos/plan.md`. Privacidad:
> del histórico solo se han leído `Title`, `WorkoutType`, `WorkoutDescription`, `PlannedDuration`,
> `PlannedDistanceInMeters`, `WorkoutDay`. Ningún dato fisiológico.

**Los dos casos no son el mismo problema ni tienen la misma urgencia.** Multi-zona es masivo
(261 sesiones, 41% de las que nombran zona) y el almacenamiento **ya lo soporta**: falla la
**contabilidad**. Brick es raro (9 en 2 años), **ya se intentó una vez**, y necesita una columna.

---

# PARTE I — EVIDENCIA

## 1. Cómo lo escribe él (histórico real, n=1112)

**1112 sesiones** (592 en 24/25 + 520 en 25/26); **703 con texto de prescripción** (63%).
Tipos: Run 361 · Bike 338 · Swim 312 · Strength 83 · Brick 12 · Custom 5 · Day Off 1.

### 1.A Multi-zona — es la norma, no la excepción

| Métrica | n | sobre |
|---|---|---|
| Sesiones que nombran alguna zona | 634 | 1112 (57%) |
| …con **≥2 zonas distintas** | **261** | 634 (**41%**) |
| …con ≥3 zonas distintas | 94 | 634 (15%) |
| …con **≥2 zonas DURAS (≥Z4)**, descontando Z1 | **73** | 634 (12%) |
| …de esas 73, con las dos duras **en la parte principal** | **65** | 73 (89%) |

Esas 65 son la prueba de que **son dos estímulos**, no un calentamiento mal contado.
Por disciplina (sobre las que nombran zona): natación 109/202 (54%) · carrera 93/212 (44%) ·
bici 58/219 (26%). Con ≥2 duras: carrera 27 · natación 25 · bici 21. Parejas más frecuentes:
`Z4+Z6` (21) · `Z4+Z5` (17) · `Z4+Z7` (9) · `Z5+Z6` (6) · `Z4+Z5+Z6` (5).
**No es un fenómeno de fase**: aparece en 21 de los 24 meses.

**Cinco escrituras, todas suyas:**

1. **Lo declara en el TÍTULO** — 32 sesiones se titulan `Zx + Zy` o `Zx/Zy`: `Z4/Z6` (6),
   `Z4/Z7` (5), `Z4/Z5` (4), `Z6 + Z8` (3), `Z5 + Z6` (3), `Z4 + Z8` (3). El `+` = dos bloques
   **separados y secuenciales**; el `/` = **oscila dentro** del mismo bloque
   (`2x12' Z4/Z5 en circuito`, bici 2025-06-14).
2. **Separador `--------`** — 28 sesiones (17 en 3 trozos, 10 en 2). Dos estímulos duros seguidos
   con Z1 de puente: `20'Z1 4x40" progresivos --------6x800/1' Z6 5' Z1 6x30"Z8 / 30"andando.
   -------- 5'Z1` (Run 2025-01-08, título `Z6 + Z8`).
3. **Zona dentro o entre repeticiones** — 24 sesiones con `Zx-Zy`: `2x 800 LOCOMOTOR Z4-Z1` ·
   `400. 100Z6-200Z4-100Z5` (un 400 en tres zonas) · `4x200 Z4 /50" 1Z4-1Z5` (alterna por rep).
4. **Rampa a lo largo de la serie** (su "pirámide"): `8x50/20" prog 1-4 Z3-Z7` (Swim 2024-07-04);
   156 sesiones contienen `prog`/`progresivo`.
5. En bici a veces basta con **yuxtaponer**: `5x1' Z6 2x15' Z4` (2025-01-11), sin título ni separador.

### 1.B Brick — raro, estacional, cinco escrituras

`Brick` **es** un WorkoutType de TrainingPeaks y él lo usa — pero **6 de los 12 están mal
etiquetados** (son "Multisaltos", pliometría). Reales bajo el tipo `Brick`: 6. Sumando los
escondidos en otros tipos: **9 bricks reales en 2 años (0,8% del corpus)**.

Fechas: 2024-07-05 · 2025-07-03 · 2025-08-20 · 2025-08-22 · 2025-08-24 · 2025-08-28 · 2025-08-31 ·
2025-10-02 · 2025-12-26. **7 de 9 en julio-agosto** (fase de competición). Días: Vie 3 · Jue 2 ·
Dom 2 · Mié 1 — **nunca lunes ni sábado**. 2–2,5 h cuando declara duración.

1. **Fases nombradas** (2025-08-24, tipo `Brick`): `calentamiento: 60' bici + 10' carrera parte
   principal: 2x 12' RP bici 2x1km/1' RP carrera *primera carrera transicion real vuelta a la
   calma: 10' carrera + 20' en bici` → bici y carrera **alternan dentro de cada fase**.
2. **Compresión numérica pura** (2025-07-03): `3x 400/8'/1KM` — 3 vueltas de 400 nado / 8' bici /
   1 km carrera. La disciplina va **implícita en la unidad**.
3. **Prefijo de disciplina + bloque repetido** (2025-12-26; lo tipa `Custom` porque `Brick` no le
   sirve): `transiciones: calentamiento: B-20' C-10' 2x (8'-20'-8') carrera 5'Z1 + 5'Z3 bicicleta
   8'Z1 + 8x20" Z8 +1'20" Z1 carrera 5' Z3 + 5'Z1 *10' suaves entre bloques.`
   → `B-`/`C-` = bici/carrera · `2x(8'-20'-8')` = **el bloque brick se repite** · cada tramo lleva
   su propia estructura multi-zona. **Es el caso A y el caso B a la vez, y con repetición.**
4. **Marcador inline dentro de una sesión mono-disciplina** (2024-07-05, tipado `Swim`, titulado
   "transicion"): `9x200/20" variados 4x100/15" mejor media -transicion a carrera- 200Z1 400.
   100Z6-200Z4-100Z5 -transicion a carrera- 200Z1`.
5. **Dos sesiones acopladas por texto** (2025-10-02, `Run`): `10' Z1 tras cada bloque de rodillo`
   — la carrera se define **por referencia** a la sesión de bici del mismo día.

**Lectura**: no tiene una notación de brick; tiene un concepto ("transiciones") y cinco
escrituras. Lo estable: **fases nombradas · disciplina en palabra o en unidad · el ciclo se puede
repetir**. Y no siempre es bici→carrera: **2 de 9 son nado→carrera**.

## 2. Qué soporta ya el código

### 2.A Multi-zona ya se almacena — a dos niveles

- **Dentro de un solo entreno**: `workouts.structure` (JSON v1, `lib/workouts/structure.ts:153-179`)
  tiene **`target.zone` por paso**, anidamiento recursivo (`repeat`/`children`) y `ramp_from`/
  `ramp_to`; `lib/workouts/parser.ts` ya lo parsea. El ejemplo del coach
  `4x(60"Z6 r=60"Z1 + 40"Z7) R=3'Z1` es **100% representable hoy**.
- **Entre segmentos**: `session_segments` (`…20260526250000_workout_sessions_and_seed.sql:42-55`)
  — `position` · `segment_kind check in ('warmup','main','cooldown','`**`transition`**`','free')` ·
  `workout_id → workouts(id)` · `custom_description` · **`duration_seconds`, `volume_meters`**
  (dosis propia). La coordenada se alcanza vía `workout_id → workouts.block_id →
  workout_blocks.(discipline_id, zone_id, objective_id, level_id)`, todas `NOT NULL`
  (`lib/database.types.ts:2231-2256`); y `workout_blocks` ya guarda **`zone_volume_seconds`** — el
  volumen EN su zona, justo el número que hace falta.

→ **El caso A no es problema de modelo, es de contabilidad.** Nada aguas abajo lee la segunda zona.

### 2.B Caso B: bloqueado por una columna — y ya se intentó

`workout_sessions.discipline_id smallint **NOT NULL**` (misma migración, :7-20): **una sesión, una
disciplina**. `session_segments` **no tiene `discipline_id` ni `zone_id` propios**, y ningún CHECK
obliga a que el `workout_id` de un segmento coincida con la disciplina del padre — nada lo impide,
pero **nada aguas abajo lo leería**. La intención sí está escrita: `lib/sessions/types.ts:42` →
`` `transition` — transición (tri / multideporte) ``.

Y **los 7 bricks ya se remodelaron**: `supabase/migrations/20260617160000_remodel_bricks_to_sessions.sql`
convirtió los bloques 359-365 ("un único bloque de ciclismo con bici+transición+carrera dentro")
en 7 `workout_sessions` × 3 segmentos (**14 `main` + 7 `transition`**). Su cabecera ya diagnostica:

> "un brick es multi-disciplina; como bloque de ciclismo la IA lo planificaba como ciclismo puro
> (ignora la carga de carrera)"

La salida fue **sacarlos del reparto automático** (`discipline_id` = ciclismo, "disciplina líder";
"disponibles para asignación manual"). Los tres segmentos son **texto libre**, ninguno usa
`workout_id`: `'Bici 60 min Z2'`, `'Transición (cambio bici→carrera)'`, `'Carrera 15 min Z2'` — la
carga de carrera es invisible para todo motor. El escape sigue cableado:
`lib/periodization/assign-catalog-workouts.ts:215` → `if (a.session_id != null) return false;`
(el auto-asignador **solo escribe `workout_id`**). *Ojo:* `docs/specs/deporte-multideporte/` **no
trata esto** — resuelve qué disciplinas entran en el reparto semanal según el deporte objetivo;
0 menciones de brick ni de `session_segments`.

### 2.C Dónde se rompe: foto, scheduler y dureza

- **Foto** — `microcycle_zone_distribution` es `(microcycle_id, discipline_id, zone_id) →
  planned_sessions_count` (`lib/database.types.ts:1432-1440`): **conteo entero de sesiones, sin
  eje de minutos**; se calcula en `foto-fill.ts:710` (`computeZoneDistribution`) y se persiste en
  `foto-fill-core.ts:561-599`. `microcycle_plan_volume` es `(microcycle_id, discipline_id) →
  planned_duration_s / …` (:1355-1366): **horas sin eje de zona**. **No existe tabla que registre
  "X min en Z6 + Y min en Z7" ni "X min bici + Y min carrera" en la misma sesión**: el reparto es
  todo-o-nada a una celda. La vista "tiempo" no lo arregla — se deriva del plan
  (`horas × % de zona`, `fetch-foto-core.ts:675-684`), no de lo asignado.
- **Scheduler** — el aplanado ocurre en `lib/periodization/build-week-schedule.ts:67-73`: cada
  `count` se expande en `count` objetos `{ discipline, zone }` **independientes**.
  `session-scheduler.ts:28-39`: `PrescribedSession = { discipline; zone; … }` → una disciplina,
  una zona; `isHardZone` (:87) decide con una sola. Dos hallazgos que **facilitan** la propuesta:
  `allowSameDayCrossDisciplineHard` (:49) estaba **declarado y nunca leído** (flag muerto; retirado el 19-oct-2026 en la F6 de la mini semana, lo sustituye el pin exacto), y
  `usedHardDays` (:303) es **un único `Set` compartido entre disciplinas** → hoy nunca se colocan
  dos duras el mismo día. Pero el aviso de `<48 h` es **por disciplina** (:345-350):
  *"Cross-disciplina contiguas NO generan aviso"*. Hoy un brick no tiene camino: mono-disciplina,
  la carga de carrera desaparece; partido en dos, nada obliga a que caigan el mismo día — la
  lógica de fáciles (:359-375) **activamente las separa**.
- **Dureza** — `lib/workouts/hardness.ts:97-124` cita **el ejemplo exacto del coach** y documenta
  una hipótesis **probada y descartada con datos** (163 escaleras, 25 mixtas,
  `scripts/eval/hardness-validate.ts`): tolerancia 0 → ρ 0,673 (mixtas 0,669) · tolerancia 1 →
  0,636 (mixtas **0,426**). De ahí `DEFAULT_WORK_TOLERANCE = 0` e `inferTargetZone` = zona más
  alta (:147); `flatten()` (:183-234) **sí** ve la zona de cada paso, pero el agregado colapsa.
  **No se toca — pero tampoco responde a esto.** Mide *el orden de una escalera dentro de una
  celda*, no *"¿cuánta carga deja esta sesión en Z6 y cuánta en Z7?"*. Dos funciones; solo existe
  la primera (`dureza-validacion.md`: ρ 0,636).

### 2.D Qué cubre `entrenos-complejos/plan.md` y qué no

- **Cubre el caso A por la FORMA**: §2-B mains complejos (roto, pirámide, compuesto), §3.1
  gramática de patrones, §3.2 composición por slots, §3.4 complejidad medible. Su §1 ya nombra el
  cuello: *"la celda del catálogo guarda y muestra solo el MAIN, aplanado a una línea"*.
- **No cubre las ZONAS**: su pirámide `400/300/200/100` es de **distancia**. Cero menciones al
  reparto de zonas ni a la contabilidad de la foto.
- **No cubre el caso B**: **0 menciones de "brick"**. §4 lista F4 — Multideporte como última fase
  ("mismo contrato para bici/carrera") — reusar patrones *en otra disciplina*, no una sesión con dos.
- `lib/workouts/effective-segments.ts` (fuente única, ya usada por render + export TP + `.zwo`)
  reordena warmup→medio→cooldown (:94), pero **no sabe expresar un grupo repetido**
  `2x(8'-20'-8')`: `session_segments` es plano y posicional.

## 3. Qué hacen los demás

**El patrón es unánime: un workout PLANIFICADO es mono-deporte por especificación.** El
multideporte-en-un-objeto solo existe del lado de la **grabación**.

| Plataforma | Multideporte en 1 workout planificado | Multi-zona dentro del workout | Carga entre deportes |
|---|---|---|---|
| **TrainingPeaks** | **No.** "Brick" es categoría de registro manual, no del builder ni del AutoSync a Garmin. Petición de 2012 **rechazada** en 2014: *"we encourage using separate bike and run workouts"*. TSS combinado incorrecto sigue abierto (50 votos) | Sí, **por paso** (1 target primario + cadencia secundaria) | PMC filtrable por sport type — solo correcto si son **dos** entradas |
| **Intervals.icu** | **No.** Un sport type por workout. Parte las actividades multideporte importadas en **una por deporte**, y la transición pasó a ser **su propio tipo de actividad** | Sí, por paso (`Z2`, `%`, `Pace`, rangos, `ramp`) | Load propio por deporte, porque cada tramo es su propia actividad |
| **Zwift / `.zwo`** | **No.** `<sportType>` único y obligatorio. Brick = cambiar de deporte en vivo → **genera dos FIT** | Sí (`SteadyState`, `IntervalsT`, `Ramp`, `FreeRide`; sin HR) | Separada, al ser dos ficheros |
| **Garmin FIT — workout planificado** | **No, por especificación**: el mensaje `workout` tiene un `sport` único y *"individual Workout Step messages do not carry their own sport or sub_sport fields"* | Sí, por paso (`target_type` + rango) | N/A (mono-deporte por diseño) |
| **FIT / HealthKit — actividad grabada** | **Sí, de primera clase**: `sport.transition`(3), `sport.multisport`(18), `sub_sport` `bike_to_run_transition`(32)/`run_to_bike`(33)/`swim_to_bike`(34). HealthKit: `swimBikeRun` + `transition` (2022) | N/A | Cada tramo y **cada transición** es su propia sesión con deporte propio |

Fuentes: [UserVoice brick, rechazada](https://peaksware.uservoice.com/forums/106657-trainingpeaks-customer-feedback/suggestions/2947419-brick-workouts) · [UserVoice TSS de brick](https://peaksware.uservoice.com/forums/106657-trainingpeaks-customer-feedback/suggestions/7915221-correct-tss-for-combined-swim-bike-run-brick-worko) · [FIT Workout file](https://developer.garmin.com/fit/file-types/workout/) · [enum sport/sub_sport](https://github.com/BenBanerjeeRichards/FIT-File-Parser/blob/master/types.csv) · [ZWO reference](https://github.com/h4l/zwift-workout-file-reference) · [Zwift "switch sports"](https://forums.zwift.com/t/brick-bike-run-and-double-brick-workouts/12179) · [Intervals.icu](https://forum.intervals.icu/t/multisport-brick-triathlon-swimrun-etc-activities-imported-as-one/3070) · [HealthKit swimBikeRun](https://developer.apple.com/documentation/healthkit/hkworkoutactivitytype/swimbikerun).

**Tres consecuencias para nosotros.** (1) **Nadie modela un recargo de carga por la transición** —
ni TrainingPeaks tras años de peticiones; el consenso es **sumar cada disciplina por separado**.
(2) Al exportar, **un brick sale como DOS ficheros** (`.zwo` y FIT son mono-deporte).
(3) Nuestro `workout_sessions` + `session_segments` con `transition` ya es **más expresivo que el
estándar de planificación**; el vocabulario de FIT (`bike_to_run`, `run_to_bike`, `swim_to_bike`)
es el que conviene copiar.

---

# PARTE II — PROPUESTA

**Principio rector: el SEGMENTO es la unidad de contabilidad; la SESIÓN es la unidad de
colocación.** La celda del catálogo (disciplina × zona × objetivo × nivel) **no se toca**: sigue
siendo la unidad de progresión, que es donde la escalera está validada.

## 4. CASO A — multi-zona

| | |
|---|---|
| **Catalogar** | *Reutiliza todo, cero esquema.* Dos vías ya existentes: dentro de un entreno (`structure` con `target.zone` por paso) o entre segmentos (uno por estímulo, cada uno a su celda). El `Z6 + Z8` de 2025-01-08 = `warmup(Z1) · main(Z6) · main(Z8) · cooldown(Z1)`. Su propio título nombra las **dos** zonas: la etiqueta de la sesión debe ser el **conjunto**, no la máxima. |
| **Medir** | *Dos funciones separadas.* (a) `hardness` **se queda como está, por segmento**, dentro de la celda donde está validada — no se toca `DEFAULT_WORK_TOLERANCE`. (b) **NUEVO** `sessionZoneSplit(session) → Map<zona, segundos>`: suma `zone_volume_seconds` (o el `duration_seconds` del segmento) por zona, y para un `structure` recorre los pasos con `flatten()`, que **ya distingue la zona de cada paso**. Es agregación, no un modelo nuevo de intensidad. Dureza *de la sesión* = `max()` de sus segmentos **+ marca "≥2 estímulos duros"**. |
| **Foto** | `planned_sessions_count` es entero: repartir rompería el invariante "la fila suma sesiones". Dejo el **conteo en la zona titular** y muevo la verdad a la **vista de tiempo**, alimentándola de `sessionZoneSplit` en vez de derivarla del plan. Esa vista ya existe (toggle sesión↔tiempo) y ya es la que *"revela lo que sesión esconde por redondeo"* (`fetch-foto-core.ts:132`). Cero consumidores rotos, cero migración. |
| **Scheduler** | Sigue siendo **una** sesión de **una** disciplina: entra tal cual. Único cambio: `PrescribedSession.zone` → `zones: string[]`, para que `isHardZone` vea las dos y la regla de 48 h cuente el sistema correcto. Local y pequeño. |
| **Esquema** | **Ninguno obligatorio.** Opcional: `session_segments.zone_id smallint null`, solo para segmentos de `custom_description` (los que hoy no resuelven coordenada). |

## 5. CASO B — brick / transición

| | |
|---|---|
| **Catalogar** | Sesión con segmentos, **como ya están los 7** — pero con la disciplina legible por máquina. **NUEVO: `session_segments.discipline_id smallint null references disciplines(id)`**; `null` = hereda de la sesión, así que ningún segmento actual cambia de significado. Con `workout_id` es un override; con `custom_description` es la única fuente. `workout_sessions.discipline_id` **se reinterpreta como disciplina LÍDER** (la migración de junio ya la llama así) — no se toca la columna. `segment_kind='transition'` ya existe y ya se usa. "Es brick" es **derivado**, no columna: `nº de disciplinas distintas entre sus segmentos > 1`. Para nombrar la transición, copiar el vocabulario FIT: `bike_to_run` / `run_to_bike` / `swim_to_bike`. |
| **Medir** | `hardness.ts` **no aplica y no debe forzarse**: sin coordenada única no hay escalera que ordenar. Se mide por partes — carga por disciplina = suma de `duration_seconds` de sus segmentos de esa disciplina; dureza por segmento con su celda. **Sumar por separado es además lo que hace toda la industria** (§3). El extra de la transición queda como **parámetro de doctrina configurable** `brickTransitionPenalty`, **por defecto 1.0 = sin recargo**: nadie lo ha cuantificado, así que no invento la constante (`feedback_parametros_doctrina_configurables`). |
| **Foto** | El brick **se reparte** entre filas de `microcycle_plan_volume` según los segundos de sus segmentos: `Bici 60 + T + Carrera 15` → 3600 s a ciclismo y 900 s a carrera. **Esto arregla el bug que la migración de junio documentó y no resolvió.** `planned_sessions_count`: 1 en la líder, 0 en la otra — el conteo pasa a significar "sesiones que **arrancan en** esta disciplina". |
| **Scheduler** | Donde más valor hay y donde el cambio es menor de lo que parece. Entra como **una** `PrescribedSession` con `discipline` = líder más un campo nuevo `alsoLoads: Array<{discipline, zone}>`. Ocupa **un** día → nada que cambiar en la colocación. Cuenta como **una** dura, que es consistente con el `usedHardDays` global que ya existe. Y la regla de **≥48 h del mismo sistema** consulta `alsoLoads`: un brick con carrera dura bloquea también la siguiente carrera dura — **esto es exactamente lo que hoy no pasa**, y es el riesgo real de lesión. |
| **Cuándo** | Sus datos mandan: **fase de competición** (7 de 9 en julio-agosto) y **Jue/Vie/Dom**. Es regla de fase, no de scheduler: el motor solo debería *proponer* bricks en `peak`/`race`; a mano, siempre asignable. |
| **Exportar** | Un brick sale como **dos ficheros** (`.zwo`/FIT son mono-deporte, §3): `zwo-assignment.ts` y `export/trainingpeaks.ts` agrupan los segmentos por disciplina y emiten uno por grupo. |
| **Esquema** | **Una columna nueva** y **una reinterpretación documentada**. Nada más. |

## 6. Qué NO resolvería ahora, y por qué

1. **Grupos repetidos** `2x(8'-20'-8')` (2025-12-26). `session_segments` es plano y posicional;
   anidarlo es rehacer la tabla. **Se desenrolla**: 6 segmentos en vez de 3 — se pierde la
   intención ("es un ciclo ×2") en la UI, no la carga. **n=1**.
2. **Parsear sus cinco notaciones de brick.** Con **n=9 en 2 años** no compensa un parser: la
   autoría directa (componer segmentos) cubre el caso y el dictado por voz ya existe. Multi-zona
   sí lo merece — pero eso ya es el arco de `entrenos-complejos`.
3. **Fijar la penalización por transición.** Nadie en la industria la cuantifica → parámetro a 1.0.
4. **Que la IA *genere* bricks.** Requiere doctrina propia (cuándo, cuánto, qué progresión).
   Primero que el coach pueda **crearlos y que cuenten bien**.
5. **Tocar `hardness.ts`.** Está medido contra su propio orden. Lo que falta se añade al lado.
6. **El acoplamiento por texto** (`10' Z1 tras cada bloque de rodillo`): dos sesiones con una
   dependencia. Es un tipo de relación nuevo. **n=1**.

## 7. Orden sugerido

1. `sessionZoneSplit` + vista de tiempo alimentada de lo asignado (caso A, **sin migración**).
2. `session_segments.discipline_id` + reparto del brick en `microcycle_plan_volume` (cierra el bug
   de junio de 2026).
3. `alsoLoads` en el scheduler (la regla de 48 h cruzada — lo que más protege al atleta).
4. UI de composición por segmentos (ya prevista como F0/F3 en `entrenos-complejos`).
