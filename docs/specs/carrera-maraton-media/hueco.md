# Maratón y media maratón: el censo del hueco

> **Qué es esto.** El inventario honesto de lo que falta para que el sistema
> planifique a un **corredor puro** (`athletes.modality = 'running_only'`) hacia
> un **maratón** o una **media maratón**. No es una lista de deseos: cada
> afirmación lleva `fichero:línea`, `tabla.columna` o una consulta a la BD viva.
>
> **Fecha**: 2026-08-29 · **Base**: rama `main`, commit `b786b42` ·
> **BD**: `nlxoxzvtykvjuzbwkubs` (dev), consultada en vivo.
>
> **Convención**: la de [`docs/NUCLEO-PERIODIZACION.md`](../../NUCLEO-PERIODIZACION.md) §0.1.

---

## §0 · Cómo se lee esto

| Marca | Significa | Cómo se prueba |
|---|---|---|
| **HOY** | Lo que el sistema hace ahora mismo | Lleva `fichero:línea` o `tabla.columna`. Si no lo lleva, no es HOY |
| **DOCTRINA** | Lo que dice el método del entrenador o la literatura | Lleva la fuente |
| **PROPUESTA** | Lo que este documento sugiere y **nadie ha aprobado** | Etiqueta explícita; los números van marcados «a calibrar» |

Y la regla de siempre: **los parámetros de doctrina los calibra el entrenador,
no el código.** Donde hace falta un número que él no ha dado, aquí hay una
propuesta marcada, nunca un valor presentado como suyo.

---

## §1 · El veredicto, y una corrección a la premisa

### 1.1 El hueco en tres frases

1. **Funciona ya**: el motor determinista tiene camino de **carrera pura
   completo y medido** — reparto de sesiones, presupuesto de horas, largo por
   distancia, patrón semanal, taper por distancia y prioridad, zonas y ritmos.
   Un plan de maratón sale del motor con **83 de 83 sesiones en carrera** y
   **cero filas de nado o bici**.
2. **Hay que parametrizar**: la modalidad efectiva sale del **evento**, nunca de
   la ficha (`app/(app)/periodization/actions.ts:437`), y **la interfaz** —
   Foto, PMC, umbrales, ficha, diales — pinta las tres disciplinas cableadas
   aunque dos estén a cero.
3. **Falta crear**: **el contenido**. La tirada larga más larga de todo el
   catálogo de carrera son **135 minutos**, y el motor pide **165** para un
   maratón; las 40 casillas de Z1/Z2 de carrera tienen **un solo peldaño cada
   una**; y **no existe ni un bloque** de ritmo de maratón o de media.

### 1.2 La corrección: esto está MUCHO más cerca de lo que la premisa sugiere

Tres hechos medidos que contradicen la premisa del encargo, y que cambian el
tamaño del trabajo:

**(a) El maratón ya se planifica, se ejecuta y se juzga — desde hace 17
iteraciones.** **HOY** `scripts/eval/build-plans-v2.ts:125-126` incluye un
escenario `maraton` (16 semanas, 9 h, tier B, N5) y otro `diez-k` (tier C) en la
batería estándar. En el último veredicto del juez
(`docs/specs/motor-mejora-continua/iteracion-17-veredicto.md:101-102`) sobre la
ESTRUCTURA de los 13 planes:

| Plan | Nota |
|---|---|
| im-ancla (Ironman) | 97 |
| diez-k (10k) | **96** |
| half-limitador (70.3) | 96 |
| **maraton** | **94** |
| sprint-novato | 93 |

El 10k es el **segundo mejor de los trece**. El maratón empata con el olímpico
con diales y con el fondo de bici, y va por delante del sprint. Con cobertura de
catálogo del 100 % (`null_zone=0`, `generated_only=0`, `unresolved=0` en los 13
planes, `iteracion-17-veredicto.md:139-141`).

**(b) La Fase 1 de `docs/specs/deporte-multideporte/` está construida, aunque el
documento diga que no.** `04-tasks.md` tiene **15 casillas y 0 marcadas**. Pero
en la BD y en el código:

| Lo que pedía la spec | Estado real |
|---|---|
| RF-1.1 `sport_code` en `knowledge_documents` | ✅ existe (columna presente) |
| RF-1.2 `filter_sport` en `match_knowledge_chunks` | ✅ existe (firma del RPC verificada) |
| RF-1.6 `applicable_sports` en `training_methodologies` | ✅ existe y está poblado |
| RF-1.7 fix del bug `sport='bike'/'swim'/'duathlon'` | ✅ `discipline-volume.ts:398-427` |
| **Fase 2** (`sports`, `sport_disciplines`, `sport_distances`, `sport_phase_distributions`, `methodology_sport_variants`) | ❌ **ninguna de las 5 tablas existe** |

**La lección de método: no te fíes de las casillas.** El documento mezcla lo
hecho con lo deseado y nunca se actualizó.

**(c) La base aeróbica sin escalera NO muerde más al maratón: muerde MÁS al
triatlón.** El aviso `bloque_sin_escalera` salta en **los 13 planes**. Medido
sobre las asignaciones reales de la batería `v2 it01`:

| Plan | Sesiones | Sin escalera | % |
|---|---|---|---|
| EDGE mantenimiento | 75 | 75 | 100,0 % |
| Sprint principiante | 52 | 42 | 80,8 % |
| **70.3 limitador natación** | 204 | 159 | **77,9 %** |
| **IM ancla** | 222 | 168 | **75,7 %** |
| IM ventana justa | 146 | 110 | 75,3 % |
| Fondo bici | 67 | 50 | 74,6 % |
| 10k | 42 | 28 | 66,7 % |
| **Maratón** | 83 | 54 | **65,1 %** |
| Duatlón sprint | 90 | 58 | 64,4 % |
| Olímpico | 99 | 57 | 57,6 % |

El maratón es el **tercero por la cola**: sufre la falta de escalera **menos**
que cualquier plan de larga distancia de triatlón. La escalera plana es un P0
**del sistema**, no un P0 **de carrera**. Arreglarlo por el maratón sería
arreglarlo por el sitio equivocado.

### 1.3 El hallazgo que sí es específico y sí es grave: **la costura del largo**

**HOY** el motor escribe la duración correcta y sirve el contenido equivocado, y
las dos cifras no se hablan.

- `resolveLongSessionDuration` (`lib/periodization/discipline-volume.ts:879`)
  calcula el largo desde `RUN_LONG_PEAK_MIN` (`:794-800`): maratón **165′**,
  media **110′**, 10k **75′**.
- `resolveLongDurationOverride` (`lib/periodization/assign-catalog-workouts.ts:761-769`)
  lo escribe en `workout_assignments.planned_duration_s`.
- Verificado exacto al minuto en `iteracion-15-veredicto.md:100`:
  `maraton (marathon) → 165 min (9900s) → 165 min ✓ exacto`.

Pero el entreno que hay debajo es **`Carrera largo N5`** (`workout_blocks.id =
420`), cuyo `workouts.description` dice literalmente **`"97' continuo Z2"`** y
cuyo `structure.steps[0].duration_s = 5820` (97 minutos). Consultado sobre el
plan `Maratón (run) · tier B · batería v2 it01`:

| Duración asignada | Duración del bloque | Casilla servida | Veces |
|---|---|---|---|
| **165′** | 61′ | `Carrera rodaje aeróbico N5` | 2 |
| **165′** | 97′ | `Carrera largo N5` | 1 |
| 150′ | 97′ | `Carrera largo N5` | 1 |
| 135′ | 97′ | `Carrera largo N5` | 2 |
| 120′ | 97′ | `Carrera largo N5` | 2 |
| 100′ | 97′ | `Carrera largo N5` | 2 |
| 90′ | 97′ | `Carrera largo N5` | 1 |
| 80′ | 97′ | `Carrera largo N5` | 2 |

**La misma casilla, el mismo y único peldaño, servido a siete duraciones
distintas.** Y un rodaje de 61′ de contenido servido dos veces como tirada larga
de 165′ — 2,7 veces su propio contenido.

**Y la duración que viaja al atleta NO es la del motor.** Todos los consumidores
que calculan la duración real de una sesión **ignoran
`planned_duration_s`** y caen al bloque:

| Consumidor | Línea | Qué usa |
|---|---|---|
| Exportación genérica | `lib/export/export-queries.ts:44` | `duration_seconds ?? block.target_duration_seconds` |
| Exportación TrainingPeaks | `lib/export/trainingpeaks.ts:258` | ídem |
| Totales de la semana en pantalla | `components/periodization/plan-totals.tsx:65` | ídem |
| Análisis del coach | `lib/coaching/analysis-queries.ts:113` y `:213` | ídem |
| Publicación a intervals.icu | `lib/publish/icu-payload.ts:167` | el docblock lo dice: *«el llamante se queda con `target_duration_seconds` del bloque»* |

**Consecuencia HOY**: el motor prescribe 165′, el reloj del atleta recibe 97′, y
el total semanal que el coach ve en pantalla también dice 97′. La progresión del
largo existe **solo en una columna que casi nadie lee**.

Este es el hallazgo que hay que arreglar primero, y no es «falta contenido»: es
**una costura entre dos capas que ya funcionan por separado**.

---

## §2 · (a) Lo que YA funciona tal cual

Todo lo de esta sección está **HOY** en producción y **no hay que tocarlo**.

### 2.1 El vocabulario de datos

**HOY** — verificado contra los `CHECK` de la BD:

- `athletes.modality` acepta `triathlon | running_only | cycling_only | swimming_only`
  (`athletes_modality_check`).
- `athlete_goal_events.sport` acepta `triathlon | run | bike | swim | duathlon | other`
  (`athlete_goal_events_sport_check`).
- `athlete_goal_events.distance` acepta `… | half_marathon | marathon | 5k | 10k | ultra | custom`
  (`athlete_goal_events_distance_check`).
- `athlete_goal_events.priority` acepta `A | B | C`.

Un maratón de prioridad A para un corredor puro es **representable hoy, sin
migración ninguna**.

### 2.2 El reparto de volumen para carrera pura

**HOY** — `lib/periodization/discipline-volume.ts`:

- `resolveModality(sport, distance)` (`lib/periodization/seed-plan-volume-core.ts:66-77`):
  `sport='run'` → `"running"`; sin `sport`, cae a `isRunningDistance(distance)`
  (`discipline-volume.ts:948-956`), que reconoce `5k · 10k · half_marathon ·
  marathon · ultra`.
- **Frecuencia**: `RUN_TABLE` (`:203-210`) — maratón `base 5 / build 6 / peak 6 /
  taper 4 / maintenance 3 / transition 2`; media maratón `4/5/5/4/3/2`. Rama
  aplicada en `:398-405` (`{ natacion: 0, ciclismo: 0, carrera: run }`), con
  ajuste por tier (`beginner −1`, `elite +1`).
- **Horas**: rama de carrera en `:700-704` (todo el presupuesto a carrera) y
  `FALLBACK_WEEKLY_HOURS.running = { beginner: 3.5, competitive: 6, elite: 11 }`
  (`:309`).
- **El largo**: `RUN_LONG_PEAK_MIN` (`:794-800`) — `5k 60 · 10k 75 ·
  half_marathon 110 · marathon 165 · ultra 210`, monótona; modulada por
  `LONG_PHASE_FRACTION` (`:814-821`) y capada por presupuesto
  (`LONG_MAX_WEEKLY_SHARE = 0.6`, `:826`).

### 2.3 El patrón semanal

**HOY** `disciplinesForModality` (`lib/periodization/coach-week-pattern.ts:70-82`)
devuelve `["carrera"]` para `running`, y su docblock lo dice explícito: *«un plan
SOLO-carrera no debe nacer con el pin de la larga de bici»*. Se usa al crear el
plan (`app/(app)/periodization/actions.ts:680`) para sembrar
`periodization_day_preferences`.

### 2.4 El taper — es la pieza mejor construida para carrera

**HOY** `lib/planning/event-windows.ts`, con procedencia explícita:

| Tabla | marathon | half_marathon | Fuente citada en el código |
|---|---|---|---|
| `A_TAPER_DAYS` (`:114-121`) | **14 d** | **10 d** | — |
| `B_TAPER_DAYS` (`:159-167`) | 5 d | 3 d | — |
| Días de recuperación (`:140-142`) | **21 d** | **14 d** | *«running puro → recovery más corta (Pfitzinger/Daniels/Friel)»* |

`taperWeeksForEvent` (`:321-353`) redondea a semanas, añade una **tercera**
semana solo en prioridad A con ventana larga, y **nunca a costa de la carga**
(`MIN_LOAD_WEEKS`). Y `validateEventLabeling` (`:379-448`) ya avisa de
combinaciones sospechosas: `B+marathon` (info), `C+marathon` (warning),
`C+half_marathon` (warning).

Verificado en la batería (`iteracion-17-veredicto.md:119-120`): «maratón (B) = 1
semana; 10k (C) = train-through SIN taper».

### 2.5 La banda de distancia y el reparto de zonas

**HOY** `distanceToBand` (`lib/periodization/zone-emphasis.ts:110-115`):
`marathon · half_marathon · ultra` → `"long"`; `5k · 10k` → `"short"`. Las
distancias de carrera **no caen al genérico**: llegan a las plantillas reales.

`methodology_zone_templates` tiene **848 filas** repartidas en tres bandas
(`all` 285, `short` 283, `long` 280), y `seedMicrocycleZoneTargets`
(`lib/methodologies/seed-zone-targets.ts:241-256`) filtra por banda con
*fallback* a `all`.

Y **DOCTRINA**: para banda `long` la polarización va a la banda MEDIA (Z3/Z4 =
ritmo de competición), no a la ALTA (`zone-emphasis.ts:128-132`, citando Cejuela
+ Filipas 2022). Para un maratón eso es **exactamente correcto**: el juez lo
valida — el pico del maratón tiene **0,0 % de Z5+** y 41,4 % de Z3/Z4
(`iteracion-17-veredicto.md:135-137`).

### 2.6 Las zonas y el ritmo de un corredor sin datos de bici ni nado

**HOY** — verificado en BD:

- `zone_definitions` tiene **8 filas por disciplina** y las **tres son
  idénticas** (Z1 0,60-0,75 … Z8 1,35-1,60 del umbral). Nada que traducir.
- `level_thresholds` tiene **10 filas para carrera (`discipline_id = 3`), las 10
  con `z4_pace_seconds`**.
- La cascada (`lib/athletes/zones-queries.ts:195-240`) resuelve
  `athlete_thresholds.threshold_pace_seconds` → si no,
  `level_thresholds.z4_pace_seconds` del nivel declarado → si no,
  `thresholdSource = "none"`.

**Conclusión**: un corredor con un nivel de carrera declarado y **sin ningún
umbral medido** obtiene las 8 zonas en s/km. **La traducción Z1-Z8 → ritmo
funciona.** Lo que no funciona es la pantalla que le pide además el FTP y el CSS
(§3.7).

### 2.7 Dos metodologías de carrera ya sembradas

**HOY** — `training_methodologies`:

| `code` | `applicable_sports` | `applicable_modalities` |
|---|---|---|
| `daniels_vdot` | `['running']` | `['running_only']` |
| `pfitzinger` | `['running']` | `['running_only']` |
| `polarized_80_20` | `['running','cycling','swimming','triathlon','duathlon']` | `['triathlon','running_only','cycling_only']` |
| `friel` | `['triathlon','running','cycling','duathlon']` | `['triathlon','running_only']` |

Y no son cascarones: `daniels_vdot` y `pfitzinger` tienen **96 filas cada una en
`methodology_zone_templates`** (32 por cada una de las 3 bandas, 4 fases, 8
zonas) y **6 filas cada una en `methodology_phase_guidance`**, con patrones
semanales escritos en lenguaje de corredor:

- `daniels_vdot` · específico: `M:T 2x12min+E 35min | J:I 5x4min+E 35min | S:E largo 1.75h`
- `pfitzinger` · base: `M:Z1 80min | S:Z1 largo 2h | D:Z1 80min`

**Cuatro** de las nueve metodologías declaran ser aplicables a `running_only`.

### 2.8 El gimnasio es agnóstico de disciplina

**HOY** `sesionesDeGymPorSemana` (`lib/periodization/doctrina-gimnasio.ts:219-226`)
depende solo de `{ horasSemanales, fase, incluyeGym, tipoMicrociclo }` —
`SesionesDeGymInput` (`:186-193`) **no menciona ni una disciplina**. Y el orden
de cesión (`lib/periodization/reparto-gimnasio.ts`, con sus 22 referencias
verificadas) es igual de válido para un corredor.

### 2.9 El cumplimiento es por ZONA, no por disciplina

**HOY** `lib/methodologies/compliance.ts:13-30` razona sobre `Z1..Z8` y **no
tiene una sola referencia a disciplina**. Un corredor puro obtiene exactamente
la misma calidad de cumplimiento que un triatleta. **No hay nada que arreglar
aquí.**

### 2.10 Y la prueba de que la cadena entera cierra

**HOY** — consulta sobre el plan `Maratón (run) · tier B · batería v2 it01`:

- `microcycle_plan_volume`: **16 filas, todas de Carrera**, 115,0 h y 83 sesiones.
  **Cero filas de natación o ciclismo** (no filas a cero: filas ausentes).
- `workout_assignments`: **83 de 83 en Carrera**.

---

## §3 · (b) Construido, pero asume triatlón — hay que parametrizar

### 3.1 🔴 Manda el evento, nunca la ficha

**HOY** `app/(app)/periodization/actions.ts:437`:

```ts
let planModality: Modality = "triathlon";
```

y solo se sobreescribe desde el evento — del borrador (`:440`) o del evento
vinculado (`:450`). **`athletes.modality` no se lee en ningún punto de
`lib/periodization/*` ni de `lib/methodologies/*`.**

Los cuatro puntos donde entra la modalidad, todos desde el evento:

| Fichero:línea | Qué decide |
|---|---|
| `app/(app)/periodization/actions.ts:437,450` | La modalidad del plan al crearlo |
| `lib/periodization/seed-plan-volume-core.ts:340` | El reparto de horas y sesiones |
| `lib/periodization/foto-fill-core.ts:434` | Qué disciplinas entran en la rejilla de zonas |
| `lib/periodization/foto-fill.ts:42-48` | `getEnduranceDisciplines(sport)`; **sin `sport` devuelve las tres** |

El entrenador ya ha decidido que debe mandar la ficha. Esto es **A3 de
`docs/NUCLEO-PERIODIZACION.md:1482-1494`**, marcada 🔴 BLOQUEANTE y todavía
abierta.

**Contraste importante**: el camino de IA **sí** lee la ficha —
`lib/planning/workout-selector.ts:358-372` y `:395-407` mapean `running_only →
run → ["carrera"]` y filtran el catálogo. **Los dos motores conviven y
discrepan.**

### 3.2 🔴 Dos vocabularios de modalidad que no casan

**HOY**:

| Fuente | Valores |
|---|---|
| Ficha (`lib/schemas.ts:173`, `lib/athletes/field-actions.ts:97`) | `triathlon · running_only · cycling_only · swimming_only` |
| Motor (`lib/periodization/discipline-volume.ts:22`) | `triathlon · running · cycling · swimming · duathlon` |

**No existe función de traducción.** Y donde el puente se intenta, revienta.

### 3.3 🔴 El único sitio que alimenta la ficha al motor **lanza una excepción**

**HOY** `lib/ai/tools.ts:1408`:

```ts
fallbackWeeklyHours((athlete.modality as Modality | null) ?? "triathlon")
```

`fallbackWeeklyHours` (`discipline-volume.ts:331-333`) hace
`FALLBACK_WEEKLY_HOURS[modality].beginner`. Con `modality = "running_only"` esa
clave **no existe** en `FALLBACK_WEEKLY_HOURS` (`:308-312`, cuyas claves son
`triathlon/running/cycling/swimming/duathlon`) → `undefined.beginner` →
**`TypeError`**.

**Condiciones de disparo**: solo cuando `hours_target`,
`meso.weekly_hours_target` **y** `athlete.weekly_hours_target` son los tres
`null`. Es decir: **un corredor puro sin horas declaradas, por el camino del
copiloto**. El `as Modality` silencia el error en compilación; TypeScript no
puede verlo.

### 3.4 🟠 Los dos constructores de macro discrepan en el taper de prioridad C

**HOY** hay dos:

| Constructor | Taper de tier C |
|---|---|
| `buildDefaultMacro` (`lib/periodization/build-default-macro.ts:157`) | `taperWeeksFor(...)` → **0**, honesto |
| `proposeMesocycleStructure` → `resolveRaceWeeks` (`lib/methodologies/propose-structure.ts:358`) | `Math.max(1, weeksFromDistance)` → **1**, traga el cero |

Y `buildMesocycleStructure` (`propose-structure.ts:753-758`) usa **el segundo**
cuando hay metodología seleccionada — que es siempre, porque los dos diálogos de
alta la piden: `components/periodization/new-periodization-dialog.tsx:317` y
`components/periodization/conversational-periodization.tsx:264`.

**Comprobado en la BD, no deducido.** El mismo escenario (10k, tier C, 10
semanas), construido por los dos caminos:

| Plan | Fases | `sin_taper_train_through` |
|---|---|---|
| `10k (run) · tier C · batería v2 it01` | `base(4s) → especifico(3s) → pico(2s) → **descarga(1s)**` | **AUSENTE** |
| `10k (run) · tier C · batería itv1diff` | `base(4s) → especifico(3s) → pico(3s)` | **presente** |

El defecto que había que verificar **es real**: `Math.max(1, …)` fuerza un taper
que la doctrina no quiere, y al crear el meso de descarga hace que
`hasTaperMeso` (`lib/periodization/foto-fill-core.ts:568`) sea `true`, con lo
que el aviso de `plan-warnings.ts:244-251` **no puede saltar**. Un coach que
etiquete su media maratón de preparación como C recibirá un afilamiento que no
pidió, sin que nadie se lo diga.

### 3.5 🟠 La metodología ancla se declara aplicable a ningún deporte

**HOY** `training_methodologies` fila `cejuela`: `applicable_sports = []` (array
**vacío**) y `applicable_modalities = ['triathlon']`.

Y esa es justamente la metodología del **andamio**: `SCAFFOLD_METHODOLOGY_CODE =
"cejuela"` (`lib/methodologies/seed-zone-targets.ts:74`). Un plan sin metodología
—de un corredor puro incluido— arranca con el reparto de zonas de una
metodología de triatlón.

### 3.6 🟠 Las dos metodologías de carrera **nunca se han ejecutado**

**HOY** `scripts/eval/build-plans-v2.ts:1234`:

```ts
const methodologies = [{ id: methodologyId, code: "cejuela" }];
```

Los **13** escenarios —maratón y 10k incluidos— corren con `cejuela`. El
`94/100` del maratón se consiguió con una metodología de triatlón. **`daniels_vdot`
y `pfitzinger` no han pasado por el motor ni una vez.**

Y sus proporciones de fase son provisionales por confesión propia
(`propose-structure.ts:88-90`): *«Aún sin proporciones propias (mapeo provisional
a la más cercana)»* — `daniels_vdot` copia las de `threshold_sweet_spot`,
`pfitzinger` las de `friel`.

### 3.7 🟠 La pantalla de umbrales pide tres y no se puede cerrar nunca

**HOY** `computeMissingPhysiology` (`lib/athletes/threshold-sync.ts:141-161`)
exige **los cuatro** valores (FTP bici, FC, ritmo carrera, CSS nado) **sin
mirar la modalidad**. El aviso ámbar de
`components/athletes/athlete-thresholds-card.tsx:169-182` dice *«Sin estos
valores no podemos calcular el TSS automático ni la curva PMC: FTP en vatios
(ciclismo), CSS de natación»* — y para un corredor puro **es imposible de
apagar**.

En la misma pantalla, `app/(app)/athletes/[id]/page.tsx:178-210` construye
siempre tres bloques de umbral, tres tablas de zonas y tres filas de
experiencia; `lib/athletes/zones-queries.ts:97-100` lo dice en su docblock:
*«devolver siempre las 3»*.

### 3.8 🟠 El PMC tiene tres series cableadas, y el cero miente

**HOY**:

| Fichero:línea | Qué asume |
|---|---|
| `lib/planning/pmc.ts:34,36` | `type DisciplineKey = 1 \| 2 \| 3` y `PMC_DISCIPLINES = [1,2,3]` |
| `app/(app)/athletes/[id]/pmc-actions.ts:91-96` | `current: { global, nat, cic, car }` — 4 series fijas |
| `app/(app)/athletes/[id]/pmc-actions.ts:113-115` | `emptySeries()` = `{ctl:0, atl:0, tsb:0}` |
| `app/(app)/athletes/[id]/pmc-actions.ts:283-296` | Persiste snapshots de las 3 en `athlete_performance_history` |
| `components/profile/profile-pmc-card.tsx:14-22,84-93` | Pinta 3 barras CTL/ATL sin filtro |

El caso feo: **`TSB = 0` se lee en el semáforo como «neutro, en forma»**, no como
«sin datos». Un corredor puro ve en su propio perfil dos barras a cero que dicen
que está fresco de nado y de bici.

Y en el análisis del coach (`app/(app)/athletes/[id]/analysis/page.tsx`) hay
**tres tarjetas exclusivamente ciclistas** que quedan vacías para siempre:
«Tiempo en zonas — Potencia ciclismo» (`:288-298`), «Curva de potencia»
(`:318-325`) y «Modelo de potencia (Monod-Scherrer)» (`:331-339`). La única útil
para un corredor es «Mejores marcas — Carrera» (`:348-355`).

### 3.9 🟡 La Foto pinta nueve filas y dos se quedan en blanco

**HOY** `components/periodization/periodization-foto.tsx:1731`:
`enduranceDisciplines = disciplines.filter(d => d.code !== "gimnasio")` →
**siempre tres**. Y `:2082-2170` pinta **tres filas por disciplina** (km, h:mm,
nº sesiones) = **nueve filas**, de las que seis quedan vacías. Los «Totales del
plan» (`components/periodization/plan-totals.tsx:15-27,118-124`) muestran
siempre **tres tarjetas**, dos con `0:00 · 0 sesiones`.

Peor que vacío: el popover de edición de la celda de zona
(`periodization-foto.tsx:714-716`) **ofrece un input por cada una de las tres
disciplinas**, dejando al coach escribir «2 sesiones de natación» a un corredor.

Lo mismo en: los chips de intención de bloque
(`components/periodization/block-objective-editor.tsx:662`), los diales por
disciplina (`components/periodization/coach-dials-panel.tsx:82-91,545-568`, tres
textareas), el selector de limitador
(`components/periodization/mesocycle-mode-panel.tsx:113-117`, ofrece «punto
débil: Natación»), las pestañas del panel lateral de entrenos
(`components/periodization/workouts-side-panel.tsx:29-51`), los tres selectores
de limitador de la ficha (`components/athletes/athlete-form.tsx:743-772`, que
**ni siquiera reaccionan al selector de modalidad del mismo formulario**,
`:352-370`), y los tres *badges* de nivel del listado
(`components/athletes/athletes-table.tsx:184-202`: todo corredor sale como
`Nat — Cic — Car N5`).

### 3.10 🟡 Dos avisos con texto o lógica de triatleta

**HOY**:

- `lib/periodization/plan-warnings.ts:632` — el mensaje de `gym_comparte_dia`
  termina en *«…la sesión de resistencia, que es **la prioritaria del
  triatleta**»*. Cosmético, pero es la app hablándole a un corredor de un
  deporte que no hace.
- `lib/periodization/plan-warnings.ts:339-343` — `limitador_sin_efecto` exige
  nivel declarado en **≥2 disciplinas** para que el limitador tenga efecto. Un
  corredor puro **nunca** puede cumplirlo.

### 3.11 🟡 La ruta `generate-week-v2` cablea las tres en su propia entrada

**HOY** `app/api/ai/generate-week-v2/route.ts:377` pasa
`disciplines: ["natacion","ciclismo","carrera"]` fijo en `weekPlanInput`, aunque
`lib/planning/workout-selector.ts` —al que llama— **sí** conoce la modalidad. La
ruta se pisa a sí misma.

### 3.12 🟡 El *scope* de deporte del RAG es fontanería sin contenido

**HOY** la columna `knowledge_documents.sport_code` existe y
`lib/knowledge/search.ts:97` pasa `filter_sport`. Pero en la BD viva:
**`sport_code` es `NULL` en los 16 documentos**. Sí hay un documento propio para
`daniels_vdot` y otro para `pfitzinger` (vía `methodology_code`), pero **cero
conocimiento etiquetado como de carrera**. El filtro no rompe (el contrato,
documentado en `search.ts:35`, incluye siempre lo transversal), simplemente no
tiene nada que filtrar.

### 3.13 🟡 La banda `long` mete la media maratón en el mismo saco que un Ironman

**HOY** `LONG_DISTANCE_CODES` (`lib/periodization/zone-emphasis.ts:101`) =
`{70.3, ironman, marathon, half_marathon, ultra}`.

Para el maratón es correcto (§2.5). Para la **media** es discutible: **DOCTRINA**
— el ritmo de una media está en el umbral (≈Z4), no en Z3, y la regla de la
banda `long` mantiene la banda ALTA **≤1,0** cerca del evento
(`zone-emphasis.ts:128-132`). Con un maratón el efecto es deseado; con una media
puede infra-servir el trabajo de VO2/umbral alto. **PROPUESTA**: una cuarta banda
`half` o mover `half_marathon` a `short` — **a calibrar por el entrenador**, no
por el código.

### 3.14 🟡 El escalón de horas del gimnasio está anclado en horas de triatlón

**HOY** `GYM_TOPE_POR_HORAS` (`lib/periodization/doctrina-gimnasio.ts:157-161`):
`≥10 h → 3 días · ≥5 h → 2 · resto → 1`, y el razonamiento del docblock
(`:143-152`) habla de presupuestos de 6, 10 y 14 h — horas de triatleta. Un
corredor de 5 h/semana cae en «2 días de gimnasio», el ~30 % de su semana. **La
fórmula no rompe; los cortes merecen recalibrarse.** **PROPUESTA**, a calibrar.

Y hay un contagio: `lib/periodization/seed-plan-volume-core.ts:583` pasa
`horasSemanales: weeklyHours ?? fallbackWeeklyHours(modality)` — con la modalidad
asumida a triatlón (§3.1), el presupuesto de reserva infla el tope de gimnasio.

---

## §4 · (c) Lo que NO existe y hay que crear

### 4.1 🔴 Una tirada larga que llegue a distancia de maratón

**HOY**, medido sobre `workout_blocks` en la BD viva. El catálogo entero de
carrera (`discipline_id = 3`, 226 casillas) tiene como **duración máxima 135
minutos**, y esa casilla es `Carrera largo N10` (`id = 511`). Comparado con
ciclismo, cuyo máximo es **270 minutos**: el techo **no es del sistema, es del
contenido de carrera**.

La colección completa de tiradas largas de carrera — **una por nivel, ni una
más**:

| Nivel | Casilla | Duración | Peldaños |
|---|---|---|---|
| N1 | `Carrera largo N1` (419) | 68′ | 1 |
| N2 | `Carrera largo N2` (439) | 76′ | 1 |
| N3 | `Carrera largo N3` (448) | 84′ | 1 |
| N4 | `Carrera largo N4` (457) | 90′ | 1 |
| **N5** | **`Carrera largo N5` (420)** | **97′** | **1** |
| N6 | `Carrera largo N6` (475) | 104′ | 1 |
| N7 | `Carrera largo N7` (484) | 112′ | 1 |
| N8 | `Carrera largo N8` (421) | 120′ | 1 |
| N9 | `Carrera largo N9` (502) | 127′ | 1 |
| N10 | `Carrera largo N10` (511) | 135′ | 1 |

Frente a lo que el motor pide (`RUN_LONG_PEAK_MIN`, §2.2):

| Objetivo | El motor pide | El catálogo da (N5) | El catálogo da (N10) |
|---|---|---|---|
| **Maratón** | **165′** | 97′ (**−68′**) | 135′ (**−30′**) |
| **Media** | **110′** | 97′ (−13′) | 135′ (sobra) |
| 10k | 75′ | 97′ (sobra) | 135′ (sobra) |

**Para la media maratón el catálogo casi llega. Para el maratón no llega ni al
nivel máximo.**

Y lo que la propia doctrina sembrada pide tampoco cabe:
`methodology_phase_guidance` de `pfitzinger` · base dice `S:Z1 largo 2h` (120′) y
`daniels_vdot` · específico dice `S:E largo 1.75h` (105′). **A N5 ninguna de las
dos se puede servir.**

### 4.2 🔴 Una escalera en la base aeróbica de carrera

**HOY**, censo de `workout_blocks` × `workouts` para `discipline_id = 3`:

| Zona | Casillas | Peldaños | Peldaños/casilla |
|---|---|---|---|
| **Z1** | 20 | 20 | **1,00** |
| **Z2** | 20 | 20 | **1,00** |
| Z3 | 20 | 200 | 10,00 |
| Z4 | 40 | 400 | 10,00 |
| Z5 | 40 | 400 | 10,00 |
| Z6 | 40 | 400 | 10,00 |
| Z7 | 30 | 299 | 9,97 |
| Z8 | 16 | 159 | 9,94 |
| **Total** | **226** | **1.898** | 8,40 |

Las **40 casillas de Z1+Z2 de carrera** tienen un peldaño cada una, con
`progression_mechanic` y `progression_rules` a `NULL` en las 40. El único eje de
progresión de la base aeróbica de carrera es **el nivel del atleta**, que el
motor no cambia dentro de un plan.

**Con la salvedad de §1.2(c)**: esto es un P0 del sistema entero, y golpea más
fuerte al triatlón que a la carrera.

### 4.3 🔴 Contenido específico de maratón y media

**HOY** — consulta sobre los 226 bloques de carrera buscando en el nombre
`marat`, `media`, `ritmo`, `compet`, `21` o `42`: **0 coincidencias**.

No existe:
- la tirada larga con final a ritmo de maratón,
- el bloque de ritmo de competición dentro del rodaje largo,
- la simulación de media,
- el «long run progresivo».

Lo que sí existe y es aprovechable: a N5 hay un tramo continuo de Z3 de **13.000
m** (`workouts.longest_bout`), que a ritmo de maratón son ~60 minutos. **La
materia prima de ritmo específico está; lo que falta es la sesión que la combina
con el largo.**

### 4.4 🟠 La costura entre la duración prescrita y el contenido servido

Descrita en §1.3. **No existe** hoy ninguna de estas tres cosas (elegir una es
una decisión de arquitectura, no de contenido):

- que `assignCatalogWorkouts` **elija una casilla cuya duración se parezca al
  target** en vez de estirar la que tiene;
- que la publicación y los totales **lean `planned_duration_s`** cuando existe;
- que salte un aviso cuando el *override* se aleja del bloque más de un umbral.

### 4.5 🟠 La función de traducción de modalidad y el aviso `modalidad_asumida`

**No existe** ni la traducción `running_only ↔ running` (§3.2) ni ningún aviso
que diga «he asumido triatlón». `sin_evento`
(`lib/periodization/plan-warnings.ts:226-232`) habla de la **falta de evento**,
no de la **modalidad asumida**. Es A3 de `NUCLEO-PERIODIZACION.md`, todavía
abierta.

### 4.6 🟡 La banda de horas típicas para distancias de carrera

**HOY** `TYPICAL_WEEKLY_HOURS_BY_DISTANCE`
(`lib/periodization/plan-warnings.ts:145-150`) solo tiene las cuatro distancias
de triatlón, y **es deliberado**: su docblock (`:141-144`) dice *«Distancias FUERA
de la tabla (carrera pura, 'custom'…) NO generan aviso: sin distancia no hay
incoherencia que detectar»*. No es un bug: es **contenido que nadie ha
calibrado**. El aviso `volumen_fuera_de_banda` está mudo para todo plan de
carrera.

### 4.7 🟡 El modelo extensible de deporte (Fase 2 de `deporte-multideporte`)

**HOY** ninguna de las cinco tablas diseñadas existe en la BD: `sports`,
`sport_disciplines`, `sport_distances`, `sport_phase_distributions`,
`methodology_sport_variants`. `RUN_TABLE`, `TRI_TABLE` y `RUN_LONG_PEAK_MIN`
siguen siendo constantes de TypeScript. **PROPUESTA**: no hace falta para
maratón/media — hace falta para el sexto deporte, no para el segundo.

### 4.8 🟡 Un escenario de evaluación con metodología de carrera

**No existe**. Añadir `daniels_vdot` y `pfitzinger` a la batería es el test que
falta (§3.6).

---

## §5 · (d) Qué es contenido del entrenador y qué es código

Esta es la separación que importa para presupuestar el trabajo.

### 5.1 Le toca al ENTRENADOR (contenido de la biblioteca)

| Qué | Volumen aproximado | Por qué solo él |
|---|---|---|
| **La progresión de la tirada larga**, hasta 165′ como mínimo | ~10 casillas nuevas o extender las 10 existentes con **peldaños** | Cuántos minutos sube por semana, dónde está la meseta y dónde el techo por nivel es doctrina suya. La literatura del repo (`reference_salto_progresion_volumen`) dice **+10 % por sesión, proporcional**, pero el techo por nivel lo fija él |
| **Peldaños para las 40 casillas de Z1/Z2 de carrera** | 40 casillas × N peldaños | Es el P0 del sistema. Y **A9** de `NUCLEO-PERIODIZACION.md` sigue abierta: ¿10 filas es techo o suelo? |
| **Sesiones de ritmo de maratón** | ~4-6 familias × 10 niveles | Combinación largo + ritmo específico. No hay nada de lo que derivarlo |
| **Sesiones de ritmo de media** | ~3-4 familias × 10 niveles | Ídem, en Z4 |
| **La banda de horas semanales de `marathon` / `half_marathon` / `10k` / `5k`** | 4 pares `[min, max]` | §4.6. Es un parámetro de doctrina; el código ya está |
| **Si `cejuela` aplica a carrera sola** | 1 decisión + `applicable_sports` | Hoy declara `[]`. Es su metodología ancla |
| **Los cortes de horas del gimnasio para un corredor** | 2-3 números | §3.14 |
| **Si la media va en banda `long`, `short` o propia** | 1 decisión | §3.13 |

### 5.2 Le toca al PROGRAMADOR (código)

| Qué | Dónde | Tamaño |
|---|---|---|
| Función de traducción `running_only ↔ running` + precedencia `evento → ficha → aviso` | `discipline-volume.ts` + los 4 *call sites* de §3.1 | **S** — un módulo puro y cuatro llamadas |
| Aviso `modalidad_asumida` | `lib/periodization/plan-warnings.ts` | **XS** |
| Arreglar el `TypeError` de `lib/ai/tools.ts:1408` | 1 línea + tipar el borde | **XS** |
| Unificar el taper de tier C entre los dos constructores | `propose-structure.ts:358` | **XS** (pero hay que decidir cuál gana) |
| Cerrar la costura duración prescrita ↔ contenido servido | §4.4 | **M** — decisión de arquitectura |
| Filtrar por modalidad la Foto, el PMC, los umbrales, la ficha y los diales | ~15 componentes de §3.7-3.9 | **M** — mecánico pero ancho |
| `TSB = null` ≠ `TSB = 0` en el PMC | `pmc-actions.ts:113-115` + el semáforo | **S** |
| Añadir `daniels_vdot` / `pfitzinger` a la batería | `scripts/eval/build-plans-v2.ts` | **S** |
| Etiquetar `sport_code` en el RAG | `lib/knowledge/ingest.ts` ya lo acepta; falta re-ingerir | **S** |

### 5.3 La regla que se deduce de todo lo anterior

**El código de carrera está esencialmente hecho; el contenido de carrera no.**
De los ~20 arreglos de código, **ninguno es grande salvo la costura del largo**.
De los ~8 encargos de contenido, **cuatro son grandes** (largo, base aeróbica,
ritmo de maratón, ritmo de media).

Escribir código antes de que él cargue el contenido no acerca el producto: un
maratón con la costura arreglada y sin tiradas de 165′ sigue sin ser
defendible.

---

## §6 · (e) El camino más corto

### 6.1 La media maratón está mucho más cerca que el maratón

**El argumento, en números.** Lo único que separa una media defendible de lo que
hay hoy es **13 minutos de tirada larga a N5** (110′ pedidos, 97′ disponibles),
y a N6 ya sobra (104′) y a N8 sobra de largo (120′). Para el maratón faltan
**68 minutos a N5** y **30 minutos incluso a N10**.

| | Media maratón | Maratón |
|---|---|---|
| Largo que pide el motor | 110′ | 165′ |
| Mejor largo del catálogo (N5) | 97′ | 97′ |
| Mejor largo del catálogo (N10) | 135′ ✅ | 135′ ❌ |
| Ventana mínima (`MIN_WEEKS_BY_DISTANCE`) | 10 semanas | 14 semanas |
| Taper A | 10 días | 14 días (3ª semana en ventana larga) |
| Nivel a partir del cual el catálogo cubre el largo | **N7** (112′) | **ninguno** |

### 6.2 El camino corto — media maratón, atleta de nivel ≥7

**Cuatro pasos, y solo el primero es imprescindible.**

**Paso 1 · Que la ficha mande (código, S).** Traducción `running_only → running`,
precedencia `evento → ficha → default`, y aviso `modalidad_asumida`. Toca los 4
*call sites* de §3.1. **Esto solo desbloquea el 60 % del censo de la interfaz**:
en cuanto la modalidad llega bien, `getEnduranceDisciplines` devuelve
`["carrera"]`, `disciplinesForModality` ya funciona, y la Foto deja de sembrar
filas de nado y bici. Sin esto no hay nada; con esto, un corredor con un evento
`sport='run'` ya tiene hoy un plan correcto.

**Paso 2 · Arreglar el `TypeError` de `lib/ai/tools.ts:1408` (código, XS).** Es
un *crash*, no una imprecisión, y cae justo en el perfil nuevo.

**Paso 3 · Cerrar la costura del largo (código, M — decisión de arquitectura).**
Elegir entre: (i) que los consumidores lean `planned_duration_s`, (ii) que el
selector elija la casilla por duración, o (iii) las dos. **PROPUESTA**: (i)
primero, porque es donde hoy se rompe la promesa hacia el atleta, y (ii) después.

**Paso 4 · Que el entrenador cargue la escalera del largo (contenido).** Con
peldaños sobre las 10 casillas `Carrera largo N*` la media queda cubierta a
partir de N5 y el maratón a partir de N7-N8.

**Lo que NO hace falta para la media**: la Fase 2 de `deporte-multideporte`, las
sesiones de ritmo de maratón, el modelo extensible de deporte, ni recalibrar el
gimnasio. **PROPUESTA**: dejarlos fuera del primer corte.

### 6.3 Lo que separa la media del maratón completo

Con la media entregada, para el maratón faltan **cuatro cosas más, todas de
contenido salvo una**:

1. **Tiradas de 150-180′** — hoy el techo absoluto es 135′ (contenido).
2. **Sesiones de ritmo de maratón** — hoy no existe ninguna (contenido).
3. **La banda de horas de `marathon`** para que `volumen_fuera_de_banda` deje de
   estar mudo (contenido: 2 números).
4. **Verificar la ondulación del largo en una ventana de 16-20 semanas** con
   `daniels_vdot` o `pfitzinger`, que nunca se han ejecutado (código: 1 escenario
   de batería).

### 6.4 El orden que este documento recomienda

> **PROPUESTA · sin aprobar**
>
> 1. Paso 1 + Paso 2 (código, ~1 sesión de trabajo). Desbloquea el perfil entero.
> 2. Encargo de contenido al entrenador: **peldaños de las 10 casillas
>    `Carrera largo N*`**, hasta 165′ en N10. Es el único encargo que sirve a la
>    media **y** al maratón.
> 3. Paso 3, la costura (código, decisión de arquitectura primero).
> 4. Batería con `daniels_vdot` y `pfitzinger`, y juicio del entrenador sobre el
>    plan de media resultante.
> 5. Solo entonces: la interfaz (§3.7-3.9), que es ancha pero mecánica y no
>    bloquea a nadie.

---

## §7 · Lo que NO hay que tocar

Tan importante como la lista de arreglos, porque cada uno de estos ya resuelve
bien el caso del corredor puro:

| Pieza | Fichero:línea | Por qué está bien |
|---|---|---|
| Cumplimiento por zona | `lib/methodologies/compliance.ts:13-30` | Es por zona, no por disciplina |
| Doctrina de gimnasio | `lib/periodization/doctrina-gimnasio.ts:186-193` | Depende de horas y fase, no de disciplinas |
| Orden de cesión del gimnasio | `lib/periodization/reparto-gimnasio.ts` | Agnóstico |
| Reparto de volumen mono-deporte | `discipline-volume.ts:398-427`, `:700-720`, `:850-857` | Ramas explícitas de `running` |
| Patrón semanal por modalidad | `coach-week-pattern.ts:70-82` | Ya devuelve solo `["carrera"]` |
| Objetivos de bloque por modalidad | `propose-block-objectives.ts:50-78` | Correcto |
| Selector de entrenos del camino IA | `workout-selector.ts:358-372`, `:395-407` | **Sí lee `athletes.modality`** |
| Resumen de semana prevista | `lib/periodization/resumen-semana-prevista.ts` | Ya filtra por «volumen > 0» a propósito |
| Taper por distancia y prioridad | `lib/planning/event-windows.ts:114-200` | Con doctrina de carrera citada |
| `MIN_WEEKS_BY_DISTANCE` | `plan-warnings.ts:114-124` | Ya incluye las 5 distancias de carrera |
| PMC global del análisis | `app/(app)/athletes/[id]/analysis/page.tsx:229-230` | Usa el global, no el desglose |
| Todo `lib/library/*` y `app/(app)/library/*` | — | Es el **catálogo del entrenador**, no la ficha de un atleta: debe seguir teniendo las 3 |

---

## §8 · Lo que hay que preguntarle al entrenador

Reunidas en una sola encuesta, como pide su método:

1. **¿Manda la ficha o el evento?** Ficha «solo carrera» + triatlón vinculado:
   ¿cuál gana? (A3 de `NUCLEO-PERIODIZACION.md`, sigue abierta).
2. **¿La tirada larga de maratón llega a 165′?** El motor lo dice hoy; el
   catálogo no. ¿Es el número correcto y cuál es el techo por nivel?
3. **¿Cuántos peldaños tiene una tirada larga**, y cuánto sube cada uno? (La
   literatura del repo dice +10 % por sesión, proporcional).
4. **¿`cejuela` aplica a un corredor puro?** Hoy declara `applicable_sports = []`.
   Y si no: ¿qué metodología es el andamio de un corredor sin metodología —
   `daniels_vdot`, `pfitzinger`, o `polarized_80_20`?
5. **¿La media maratón va en banda `long` (Z3/Z4, como el Ironman) o merece
   banda propia?**
6. **¿Un evento de prioridad C debe llevar taper?** Hoy dos constructores dicen
   cosas distintas y hay que zanjar cuál gana.
7. **¿Cuáles son las horas semanales típicas de un maratón y de una media?**
   (Cuatro pares de números; hoy el aviso está mudo).
8. **¿Los cortes de horas del gimnasio (5 h / 10 h) valen para un corredor?**

---

## §9 · Procedencia

- **Código**: `git grep` sobre `main@b786b42`, excluyendo `node_modules/` y
  `.claude/worktrees/`.
- **BD**: consultas directas al proyecto `nlxoxzvtykvjuzbwkubs` (2026-08-29) sobre
  `workout_blocks`, `workouts`, `zones`, `zone_definitions`, `level_thresholds`,
  `training_methodologies`, `methodology_zone_templates`,
  `methodology_phase_guidance`, `knowledge_documents`, `periodizations`,
  `mesocycles`, `microcycles`, `microcycle_plan_volume`, `workout_assignments`,
  `plan_warnings`, y los `CHECK` de `athletes` y `athlete_goal_events`.
- **Veredictos del juez**: `docs/specs/motor-mejora-continua/iteracion-15-veredicto.md`
  y `iteracion-17-veredicto.md`.
- **Specs leídas y contrastadas**: `docs/specs/deporte-multideporte/{01-proposal,
  02-spec,04-tasks,design}.md` — **y verificadas contra el código y la BD**, con
  el resultado de §1.2(b).
