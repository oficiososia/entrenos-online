# Importar el histórico real del entrenador — análisis y adaptación

> **Qué es este documento.** El puente entre los datos REALES de prescripción del
> entrenador (export de TrainingPeaks + ficheros FIT) y nuestro modelo de datos.
> No repite el análisis estadístico del histórico (eso está en otros documentos y
> en el inventario machine-readable); explica **cómo entra ese material en
> nuestro sistema**: mapeo campo a campo, qué encaja directo, qué no encaja, qué
> haría falta para que encajara, y un plan de importación por fases.
>
> **Estado**: análisis cerrado, implementación NO empezada.
> **Fecha**: julio 2026.
> **Documento hermano**: [`docs/specs/trainingpeaks-export/importacion.md`](../../../specs/trainingpeaks-export/importacion.md)
> cubre la **viabilidad** de importar desde TrainingPeaks (vías legales, API,
> export manual). Este documento asume que los datos YA están descargados y
> cubre la **mecánica** de meterlos en nuestro catálogo.

> **PRIVACIDAD.** Los ficheros de origen son datos personales y **no están ni
> deben estar en el repositorio**. Se procesan en local. En este documento solo
> aparecen **descripciones de entrenamiento** (contenido de entreno, no salud).
> Ningún dato fisiológico del atleta (FC, peso, potencia media, FTP, TSS
> ejecutado, sensaciones) se reproduce aquí ni debe importarse al catálogo.

---

## 0. Resumen ejecutivo

1. **El material es bueno y hay más del que se creía.** No es un año: son **dos
   exports anuales** (julio 2024→julio 2025 y julio 2025→julio 2026), 1.112
   filas de calendario, **703 con prescripción escrita** y **510 descripciones
   distintas**. El inventario de 277 entrenos únicos que circula por el proyecto
   corresponde **solo al primer export**; al añadir el segundo el corpus casi se
   dobla. Ver §1.

2. **Nuestro modelo de entreno (`Step`) aguanta el 90% de lo que el coach
   escribe.** Series, repeticiones anidadas, descansos, salidas cada X
   (`send_off_s`), rampas, zonas por FC/potencia/ritmo: todo eso ya existe. Lo
   que falta no es el modelo, es el **traductor**. Ver §2 y §3.

3. **El parser determinista actual NO sirve tal cual para este texto: recupera
   el 15% de las descripciones limpias y tira el 69% del contenido a la
   basura.** Medido de verdad, ejecutando `parseWorkoutDescription` sobre las
   486 descripciones de nado/bici/carrera. La causa raíz es una sola y es
   tonta: **el parser separa bloques por `+`, y el coach los separa por espacio**
   (solo 52 de 486 descripciones llevan `+`). Ver §4.

4. **Una capa de normalización de texto —sin tocar el parser— casi duplica lo
   aprovechable.** Prototipada y medida: las descripciones que producen
   estructura limpia pasan de 72 a 129 (15% → 27%), y el contenido estructurado
   pasa de 598 a 1.835 pasos hoja (×3). En carrera el ruido cae del 66% al 27%,
   en bici del 47% al 28%. Ver §4.3.

5. **Natación es el caso duro y no se arregla con regex.** Se queda en un 5% de
   descripciones limpias haga lo que haga la normalización, porque el coach
   codifica en el texto ejes que la notación numérica no expresa (material,
   estilo, técnica, submarcas "1 de cada"). **Ya tenemos la pieza que resuelve
   eso**: el motor de natación (`lib/ai/swim-generator.ts`) hace exactamente esa
   separación —notación numérica por un lado, `stroke`/`mode`/`equipment` por
   otro—. La importación de nado debe **reusar ese contrato**, no inventar otro.
   Ver §4.4 y §6.

6. **Lo que no encaja de verdad son dos cosas**: la **fuerza** (82 filas, ~9-30
   entrenos únicos; no tenemos modelo de series×reps×%1RM) y la **alternancia
   "1 de cada"** de natación (`1 Z1 - 1 PROG Z2`), que nuestro árbol de `Step` no
   sabe expresar. Los "bricks" **no existen** (las 12 filas `Brick` de TP son
   pliometría). Ver §5.

7. **Plan**: 4 fases. La fase 1 no toca el motor ni la base de datos — es un
   script de análisis que produce un informe revisable. La primera escritura en
   BD llega en la fase 2 y va **deploy-gated** por una migración de una línea
   (ampliar el `check` de `workouts.source`). Ver §7.

---

## 1. Qué datos tenemos y de dónde

### 1.1 Export CSV de TrainingPeaks (la prescripción del coach)

Dos exports, un año cada uno, mismo esquema de columnas (44):

| Export | Rango | Filas | Con `WorkoutDescription` |
|---|---|---:|---:|
| A | 2024-07 → 2025-07 | 592 | 367 |
| B | 2025-07 → 2026-07 | 520 | 336 |
| **Total** | 2 años | **1.112** | **703** |

Descripciones **distintas** (tras deduplicar texto literal): **510**. Es decir,
193 filas repiten un entreno ya visto — el coach reutiliza. Por tipo:

| `WorkoutType` | Filas | Descripciones distintas |
|---|---:|---:|
| Run | 361 | 178 |
| Bike | 338 | 118 |
| Swim | 312 | 190 |
| Strength | 83 | ~20 (muy repetidas) |
| Brick | 12 | 2 |
| Custom / Day Off | 6 | 2 |

> **Discrepancia a resolver.** El inventario `INVENTARIO.csv` que produjo el
> análisis estadístico tiene **277 entrenos únicos** y cubre **solo el export
> A** (`primera_fecha` mínima 2024-07-01, máxima 2025). Al añadir el export B el
> corpus sube a ~510 únicos. Todas las cifras de cobertura de este documento
> están calculadas sobre **los dos exports**.

**Columnas que importan** (el resto son métricas de ejecución del atleta, que
NO se importan — ver §3.3): `Title`, `WorkoutType`, `WorkoutDescription`,
`PlannedDuration` (horas decimales), `PlannedDistanceInMeters`, `WorkoutDay`,
`CoachComments`.

Tres hechos del corpus que condicionan el mapeo:

- **El `Title` suele ser la zona.** 347 de 1.112 filas tienen como título un
  código de zona (`Z1`, `Z4`, `Z6 + Z8`, `Z4/Z7`, `Z1 LARGO`…). Es la señal más
  barata y fiable para deducir la zona dominante del entreno. El resto de
  títulos son etiquetas de TrainingPeaks (`Running`, `Road Cycling`, `Lap
  Swimming`), `GRUPO`, o el nombre del bloque.
- **La distancia planificada solo existe en natación.** 248/312 filas de nado
  traen `PlannedDistanceInMeters`; en bici es **1 de 338** y en carrera 17 de
  361. En bici/carrera la magnitud disponible es la **duración**.
- **El coach no escribe el entreno aeróbico.** La mayoría de sesiones de bici y
  carrera son "Z1 + duración" sin descripción. Lo que escribe son **las series**
  (Z3-Z8). Esto encaja con nuestro modelo de coordenada: lo que hay que sembrar
  en el catálogo son **las series**, no el rodaje.

### 1.2 Ficheros FIT (lo ejecutado)

401 ficheros `.fit` de un tercer año (2023-24). De ellos, **115 sesiones de
natación** se reconstruyen largo a largo: el FIT de piscina graba cada largo con
su estilo y el descanso entre series, así que la estructura ejecutada sale
completa y con `stroke` **ya resuelto**, sin necesidad de IA. Ejemplo real de
reconstrucción:

```
2023-12-01  3900m  59'  ::  12x50 crol r8" + 3x(4x200 crol r17" + 4x75 crol r10")
```

Eso es directamente traducible a nuestro árbol de `Step`. **Pero es lo
EJECUTADO, no lo prescrito**: no tiene zonas objetivo, no tiene material, no
distingue patada/brazada de forma fiable, y arrastra el ruido de lo que el
atleta hizo de verdad (largos sueltos, series partidas). Su valor no es sembrar
catálogo, es **validar y enriquecer** (ver §7, fase 4).

---

## 2. Cómo modela nuestro sistema un entreno

### 2.1 El árbol de pasos — `lib/workouts/structure.ts`

La unidad es `Step` (`lib/workouts/structure.ts:153`), un nodo de un árbol
recursivo validado con zod (`stepSchema`, línea 181). Cuatro tipos
(`STEP_TYPES`, línea 141):

| `type` | Qué es | Campos obligatorios |
|---|---|---|
| `repeat` | bloque repetido N veces | `reps >= 1` **y** `children` no vacío |
| `interval` | esfuerzo | `distance_m` **XOR** `duration_s` (exactamente uno) |
| `rest` | descanso / recuperación | `distance_m` **XOR** `duration_s` |
| `ramp` | rampa de intensidad | `ramp_from` **y** `ramp_to` |

La regla XOR se valida en el `.superRefine` (líneas 199-251) y es la restricción
dura que más nos va a estorbar al importar: **un paso no puede tener a la vez
distancia y duración**, y **no puede no tener ninguna de las dos**. Cuando el
parser no sabe medir algo, mete `distance_m: 1` con el texto en `note` — ese es
el "paso basura" que cuento en §4.

Campos opcionales de un `Step`:

- `target?: Target` — `{ zone?, metric?: "power"|"hr"|"pace", pct_low?, pct_high?, modifier? }`
  (`targetSchema`, línea 59). `zone` es un **string suelto** (`"Z1".."Z8"`), no un
  enum: no hay rangos de zona (`Z4/Z5` no se puede expresar como tal).
  `modifier` es el cajón de sastre para texto irreductible de ciclismo
  ("cuesta 5-7%", "de pie").
- `send_off_s?: number` — la **salida cada** de natación (`c/1'35`). Ojo: es
  salida, no descanso; el descanso es un `rest`.
- `stroke?`, `mode?`, `equipment?[]` — los tres ejes de natación
  (`SWIM_STROKES` línea 85, `SWIM_MODES` línea 106, `SWIM_EQUIPMENT` línea 116):
  `crol|espalda|braza|mariposa|estilos`, `nado|patada|brazada|tecnica`,
  `palas|pull_buoy|aletas|tabla|banda|snorkel|paracaidas`.
- `note?: string` — texto libre que no se pudo descomponer.

El contenedor es `WorkoutStructure` (línea 262): `{ version: 1, steps: Step[],
pool_length_m? }`. `pool_length_m` es metadato de sesión, no de paso.

### 2.2 El catálogo — tablas y coordenada

Verificado en `lib/database.types.ts` y en las migraciones de
`supabase/migrations/`.

```
workout_families ──1:N── workout_blocks ──1:N── workouts
                              │                    │
                              │                    └── structure jsonb + structure_status
                              └── coordenada: (discipline_id, zone_id, objective_id, level_id)

workout_sessions ──1:N── session_segments ──N:1── workouts
```

- **`workout_blocks`** = la **celda del catálogo**. Su clave lógica es la
  **coordenada** `(discipline_id, zone_id, objective_id, level_id)` — es el
  `onConflict` real que usa `lib/library/catalog-cell-core.ts` (líneas 258, 320,
  468, 632). Lleva además `family_id`, `name`, `notes`, `structure`,
  `estimated_tss`, `target_duration_seconds`, `target_volume_meters`,
  `zone_volume_meters` / `zone_volume_seconds`, `owner_user_id`, `level_locked`,
  `progression_rules`.
- **`workouts`** = un **peldaño / variación** dentro de un bloque. Columnas:
  `block_id`, `description` (el texto literal), `structure` (jsonb),
  `structure_status`, `variation_index`, `parent_workout_id`, `peldano_locked`,
  **`source`**.
- **`workout_families`** = ata las variantes del mismo entreno a lo largo de los
  10 niveles: `canonical_block_id`, `discipline_id`, `zone_id`, `objective_id`,
  `scaling_rule`, `owner_user_id`.
- **`workout_variations`** = la caché de la propagación por nivel:
  `block_id`, `level_n`, `week_in_meso`, `structure`,
  `computed_volume_meters`, `computed_duration_seconds`.
- **`workout_sessions` + `session_segments`** = el modelo **compositivo**: una
  sesión es N segmentos ordenados (`position`, `segment_kind`), cada uno
  apuntando a un `workout_id` o con `custom_description`. Es la pieza que hace
  falta para una sesión de nado real de 5 bloques.

`structure_status` (`STRUCTURE_STATUSES`, `structure.ts:33`) toma
`parsed | partial | manual | unparsed`. Es la columna que marca la confianza y
la que usaremos para segregar lo importado.

Códigos de `objectives` en uso: `mantenimiento`, `desarrollo_activar`,
`desarrollo_habilidad`, `desarrollo_progresion`, `desarrollo_generico` (este
último es "último recurso", según `lib/ai/library-write-tools.ts:463`).

### 2.3 Marca de origen — `workouts.source`

Existe (`supabase/migrations/20260627190100_workout_variation_lineage.sql`) y
está **restringida por constraint**:

```sql
alter table public.workouts
  add constraint workouts_source_check
  check (source is null or source in ('coach', 'llm_variation', 'voice'));
```

Esto es importante para el plan: **no se puede marcar nada como importado sin
una migración** que amplíe el `check`. Es la única migración obligatoria de la
fase 2 y es de una línea.

---

## 3. El mapeo campo a campo

### 3.1 CSV → nuestro modelo

| Columna CSV | Destino | Transformación | Riesgo |
|---|---|---|---|
| `WorkoutType` | `workout_blocks.discipline_id` | `Swim→natacion`, `Bike→ciclismo`, `Run→carrera`, `Strength→gimnasio(id 4)` | **Directo**. `Brick`/`Custom` no mapean (§5.3) |
| `WorkoutDescription` | `workouts.description` (literal) + `workouts.structure` (parseado) | Normalizar (§4.3) → `parseWorkoutDescription` → revisar | **El grueso del trabajo**. Ver §4 |
| `Title` | `workout_blocks.zone_id` (si es zona) · si no, `workout_blocks.name` | regex de zona; `Z6 + Z8` → zona **dominante** = la de mayor volumen en la estructura, no la del título | Medio: 347/1112 son zona; el resto hay que deducirla de la estructura |
| `PlannedDuration` (horas) | `workout_blocks.target_duration_seconds` | `× 3600`, redondeo a entero | **Directo** |
| `PlannedDistanceInMeters` | `workout_blocks.target_volume_meters` | directo | **Directo** pero solo existe en nado |
| `WorkoutDay` | *(no se importa al catálogo)* | se usa solo para deduplicar y para contar usos | — |
| `CoachComments` | `workouts.note` / `workout_blocks.notes` | texto libre | Bajo. **Revisar antes**: puede contener datos personales |
| métricas de ejecución (`HeartRate*`, `Power*`, `TSS`, `IF`, `Energy`, `Rpe`, `Feeling`, `HRZone*Minutes`, `PWRZone*Minutes`) | **NADA** | — | **No importar.** Son datos de salud del atleta y no aportan al catálogo |

**Lo que hay que DEDUCIR (no viene en el CSV) para poder escribir una celda:**

| Campo obligatorio | Cómo se deduce | Confianza |
|---|---|---|
| `zone_id` | `Title` si es zona; si no, zona de mayor volumen en la estructura parseada | Alta cuando hay título; media si no |
| `objective_id` | **No hay señal directa.** Heurística por forma: fraccionado corto+denso→`desarrollo_activar`; series largas/continuo→`desarrollo_progresion`; volumen sin intensidad→`mantenimiento` | **Baja — decisión abierta (§8.2)** |
| `level_id` | Del volumen/duración del entreno frente a `level_thresholds`. El atleta del histórico es uno solo → todo el corpus es **un nivel**, no diez | Media. Ver §6.2 |
| `family_id` | Agrupando descripciones parecidas con `lib/library/find-similar-blocks.ts` / `cluster-blocks-into-families.ts` | Media |

### 3.2 Notación del coach → `Step`

| Notación real | Significado | Campo destino | ¿Lo entiende el parser hoy? |
|---|---|---|---|
| `10x300` | 10 repeticiones de 300 m | `repeat{reps:10} > interval{distance_m:300}` | **Sí** |
| `6x3'` | 6 × 3 minutos | `repeat > interval{duration_s:180}` | **Sí** |
| `Z4`, `PZ6` | zona por FC / por potencia | `target.zone` + `target.metric:"power"` | **Sí** (`parseZoneSuffix`) |
| `/10"` tras distancia (`8x50/10"`) | descanso entre reps | `rest{duration_s:10}` | **Sí** (`SLASH_REST_RE`) |
| `/10"` tras **tiempo** (`6x10"/10"`) | descanso entre reps | `rest{duration_s:10}` | **NO** — bug, ver §4.2 |
| `c/1'35` | **salida cada** | `send_off_s: 95` | **Sí** (`extractSendOff`) |
| `r=2'` / `R'=3'` | recuperación intra / de serie | `rest` intra / tras el grupo | **Sí** (`RECOVERY_RE`) |
| `(...)` anidado | grupo | `repeat > children` | **Sí** |
| `prog PZ5 a PZ6` | rampa | `ramp{ramp_from, ramp_to}` | **Sí** (`extractModifiers`) |
| `al 100%`, `cuesta 5-7%`, `de pie` | modificador de ciclismo | `target.modifier` + `pct_low/high` | **Sí** |
| espacio entre bloques | separador | nuevo `Step` de primer nivel | **NO** — causa raíz, §4.1 |
| `--------` | separador de bloque | nuevo `Step` | **NO** |
| `AL`, `PA`, `PN`, `BR`, `TUBO` | aletas, palas, patada, brazos, pull | `equipment` / `mode` | **NO** (solo el motor de nado) |
| `ESP`, `M`, `EST` | espalda, mariposa, estilos | `stroke` | **NO** (solo el motor de nado) |
| `RESP C3` | respiración cada 3 | `note` | **NO** |
| `PROG 1-4` | progresivo de la 1ª a la 4ª rep | *(no hay campo)* | **NO** — §5.2 |
| `1 Z1 - 1 PROG Z2` | alternancia "una de cada" | *(no hay campo)* | **NO** — §5.2 |
| `Z4/Z5` | rango de zonas | *(no hay campo; `zone` es un string)* | **NO** — §5.2 |
| `RT200` | ritmo de 200 | *(no hay campo)* | **NO** |

### 3.3 Qué se pierde por el camino

- **Todo lo de ejecución** (deliberado: datos de salud + reflejan el umbral del
  atleta, no la intención del coach).
- **El calendario**: qué día cayó cada entreno. Se usa para deduplicar y contar
  usos, pero no entra al catálogo. *(Es, sin embargo, la señal que quiere el
  motor de periodización — es otro trabajo, no este.)*
- **Los matices de nado no modelados**: `PROG 1-4`, `RESP C3-C5`, `RT200`,
  alternancias. Van a `note` o se pierden.
- **Los rangos de zona** (`Z4/Z5`, `Z4-Z1`): hay que elegir una.

---

## 4. La prueba de fuego: el parser contra el texto real

Todo lo de esta sección está **medido**, no estimado: se ejecutó
`parseWorkoutDescription` (`lib/workouts/parser.ts:708`) sobre las **486**
descripciones distintas de nado/bici/carrera de los dos exports.

### 4.1 Estado actual — el parser no sirve tal cual

| | n | `parsed` | `partial` | `unparsed` | pasos hoja | pasos basura | descripciones limpias |
|---|---:|---:|---:|---:|---:|---:|---:|
| Swim | 190 | 9 (5%) | 165 | 16 | 189 | 176 (93%) | 9 |
| Run | 178 | 28 (16%) | 150 | 0 | 232 | 153 (66%) | 28 |
| Bike | 118 | 32 (27%) | 83 | 3 | 177 | 83 (47%) | 35 |
| **Total** | **486** | **69 (14%)** | **398** | **19** | **598** | **412 (69%)** | **72 (15%)** |

> "Paso basura" = `interval{distance_m: 1, note: "<texto crudo>"}`. Es el
> marcador de que el parser se rindió; el propio proyecto ya lo reconoce como
> tal en `lib/ai/swim-generator.ts:538` (`hasDegenerateInterval`, que descarta
> intervalos de ≤10 m por ser "colapso basura del parser").

**La causa raíz.** `parseSequence` (`parser.ts:688`) trocea por `+` y `;`
(`splitTopLevel`, línea 255). **Solo 52 de las 486 descripciones contienen `+` o
`;`.** El coach separa bloques por **espacio** o por `--------`. Resultado: la
descripción entera llega como **un solo segmento**, `parseLeaf` falla, y todo el
entreno colapsa en un único paso basura.

Ejemplo mínimo, tal cual sale hoy:

```
IN     : 10x300 variando material en Z1
STATUS : partial
OUT    : - interval distance_m=1 note="10x300 variando material en Z1"
```

Ni siquiera conserva el `10x300` que sí sabe parsear: `parseSegment` consume la
cadena de reps, falla en la hoja, y descarta el `repsChain` al devolver el paso
basura (`parser.ts:576-580`).

### 4.2 Los cuatro atascos concretos

1. **Separador de bloques** (§4.1). El más caro con diferencia.
2. **`/REC` tras un valor en tiempo.** `SLASH_REST_RE` (`parser.ts:398`) exige
   un **dígito** justo antes de la barra: `(\d)\s*\/…`. Con `8x50/10"` funciona
   (antes de `/` hay un `0`), pero con `6x10"/10"` el carácter previo es `"` y
   no casa → el segmento entero se pierde. Es la notación estándar del coach en
   bici y carrera.
3. **Palabra cualificadora pegada a la medida.** `4x40" progresivos`,
   `2' suaves`, `30"andando`: `parseLeaf` (`parser.ts:424`) exige que el cuerpo
   sea `^\d+$` tras quitar la zona; cualquier palabra sobrante lo tumba.
   `extractModifiers` (línea 152) ya hace esto para el vocabulario de ciclismo
   (`cuesta`, `de pie`, `al X%`) pero no conoce `progresivos`/`suaves`/`andando`.
4. **Grupo implícito sin paréntesis.** `3x 1'30Z6/1'30 1'15 Z6/1'15 1' Z6/1'`
   — el `3x` se aplica a una lista de esfuerzos que el coach no encierra en
   paréntesis. El parser solo sabe envolver grupos `(...)`.

Además, `looksLikeFreeText` (`parser.ts:82`) descarta de entrada cualquier
descripción con `nado`, `técnic`, `remad`, `calentamiento`, `vuelta a la calma`
o `regresiv` → 16 descripciones de nado salen `unparsed` sin intentarlo.

### 4.3 Prototipo medido: una capa de normalización, sin tocar el parser

Se prototipó un **normalizador de la notación del coach** que actúa **antes**
del parser (transformaciones de texto puras, cero riesgo para lo existente):

- `--------` y `. ` y doble espacio → ` + `
- insertar ` + ` antes de una nueva serie (`\d+x\d`) o de una medida con zona pegada
- reescribir `10"/10"` → `10" r=10"` (esquiva el bug del §4.2.2 sin tocar el regex)
- apartar el vocabulario cualificador conocido (`progresivos`, `suaves`, `andando`…)

Resultado sobre las mismas 486 descripciones:

| Variante | `parsed` | pasos hoja | pasos basura | descripciones limpias |
|---|---:|---:|---:|---:|
| Hoy (crudo) | 69 (14%) | 598 | 412 (**69%**) | 72 (15%) |
| Solo separar bloques | 79 (16%) | 1.777 | 969 (55%) | 82 (17%) |
| **+ normalizar notación** | **126 (26%)** | **1.835** | **883 (48%)** | **129 (27%)** |

Por disciplina, el efecto de la normalización completa:

| | `parsed` antes → después | basura antes → después |
|---|---|---|
| Run | 28 (16%) → **69 (39%)** | 66% → **27%** |
| Bike | 32 (27%) → **48 (41%)** | 47% → **28%** |
| Swim | 9 (5%) → **9 (5%)** | 93% → 64% |

**Lectura**: en bici y carrera la normalización sola deja el material en un
estado utilizable (≈40% listo para sembrar sin tocar, ≈72% del contenido
estructurado). En natación **no mueve la aguja** — y eso es un resultado, no un
fracaso: dice que el problema del nado es semántico, no sintáctico.

Ejemplos reales del antes/después (salida literal del parser):

```
IN   : 15'Z1 6x3' Z4/2' 5'Z1
NORM : 15'Z1 + 6x3' Z4/2' + 5'Z1
OUT  : PARSED
       - interval duration_s=900 target={"zone":"Z1"}
       - repeat reps=6
         - interval duration_s=180 target={"zone":"Z4"}
         - rest duration_s=120
       - interval duration_s=300 target={"zone":"Z1"}
```

```
IN   : 6x10"/10". 2' suaves 3x20"/20". 2' suaves 6x10"/10". 2' suaves
NORM : 6x10" r=10" + 2' + 3x20" r=20" + 2' + 6x10" r=10" + 2'
OUT  : PARSED   (3 series de sprints con su micro-descanso + recuperaciones)
       - repeat reps=6 > interval duration_s=10 · rest duration_s=10
       - interval duration_s=120
       - repeat reps=3 > interval duration_s=20 · rest duration_s=20
       - interval duration_s=120
       - repeat reps=6 > interval duration_s=10 · rest duration_s=10
       - interval duration_s=120
```

```
IN   : 50' Z1 2x30" al 100% R'=3'. R:5'Z1 + 6x20" al 100% R'=2' 20'Z1
OUT  : PARSED
       - interval duration_s=3000 target={"zone":"Z1"}
       - repeat reps=2 > interval duration_s=30 target={"modifier":"al 100%","pct_low":100,"pct_high":100}
       - rest duration_s=180
       - rest duration_s=300 target={"zone":"Z1"}
       - repeat reps=6 > interval duration_s=20 target={"modifier":"al 100%","pct_low":100,"pct_high":100}
       - rest duration_s=120
       - interval duration_s=1200 target={"zone":"Z1"}
```

```
IN   : 15'Z1 4x40" progresivos ---- 2x1000/1' Z6 2x800/1' Z6 2x600/1' Z6
       2x400/1' Z6 5' Z1 6x30"Z8 / 30"andando. ---- 5'Z1
OUT  : PARTIAL — pero recupera 12 de los 14 pasos:
       - interval duration_s=900 target={"zone":"Z1"}
       - repeat reps=4 > interval duration_s=40
       - repeat reps=2 > interval distance_m=1000 target={"zone":"Z6"} · rest duration_s=60
       - repeat reps=2 > interval distance_m=800  target={"zone":"Z6"} · rest duration_s=60
       - repeat reps=2 > interval distance_m=600  target={"zone":"Z6"} · rest duration_s=60
       - repeat reps=2 > interval distance_m=400  target={"zone":"Z6"} · rest duration_s=60
       - interval duration_s=300 target={"zone":"Z1"}
       - interval distance_m=1 note="6x30\"Z8 / 30\"andando"     ← se atraganta aquí
       - interval duration_s=300 target={"zone":"Z1"}
```

> Este último caso enseña algo importante para el plan: **`structure_status` es
> binario y pesimista**. Un entreno con 12 pasos correctos y 1 basura se marca
> `partial` igual que uno que no recuperó nada. Para decidir qué se siembra hay
> que mirar **la proporción de pasos basura**, no el `status`.

Y uno que **pasa el filtro pero es semánticamente falso** — el peor caso, porque
no da warning:

```
IN   : ... 1 Z1 - 1 PROG Z2 ...       (= "una repetición en Z1, otra progresiva a Z2")
OUT  : - interval distance_m=1 target={"zone":"Z1"}     ← ¡un intervalo de 1 metro!
```

Cualquier importador debe rechazar `interval` con `distance_m <= 10`, igual que
ya hace `hasDegenerateInterval`.

### 4.4 Natación: por qué el regex no basta y qué usar en su lugar

Una descripción de nado real del coach:

```
12x100/10" 4/ 25Z1 25DESC 50Z1 4/ 25 PN 25 Z1 4/ 25M - 25 ESP- 50 Z1
2x 4x100/10" tca. puños-ok-manos-progresivo  8x50/10" Z5  400. 100RESP C3-5
```

Aquí conviven: la serie (`12x100/10"`), la **submarca** (`4/ …` = "las 4
primeras así, las 4 siguientes asá"), el **material** (`PN` = patada), el
**estilo** (`M` mariposa, `ESP` espalda), el **drill** (`tca. puños-ok-manos`) y
la **respiración** (`RESP C3-5`). La notación numérica es solo una capa de las
cuatro.

**Ya tenemos resuelto exactamente este problema.** El motor de natación
(`lib/ai/swim-generator.ts`) define `SwimSegmentSchema` (línea 179):

```ts
const SwimSegmentSchema = z.object({
  role: z.enum(SWIM_SEGMENT_ROLES),       // warmup|drill|preset|main|pull|kick|cooldown
  text: z.string().min(1).max(300),       // notación NUMÉRICA, sin palabras de estilo/material
  stroke: z.enum(SWIM_STROKES).nullable(),
  mode: z.enum(SWIM_MODES).nullable(),
  equipment: z.array(z.enum(SWIM_EQUIPMENT)).nullable(),
  note: z.string().max(200).nullable(),
});
```

…y `injectSwimMeta` (línea 458) camina el árbol ya parseado inyectando
`stroke`/`mode`/`equipment` en los `interval` hoja. Es decir: **el contrato
"separa la notación numérica de los metadatos, parsea la primera con el parser
determinista, inyecta los segundos" ya existe y está probado en producción.**

La importación de natación debe **invertir el flujo del generador**: donde hoy
el LLM *produce* segmentos, en la importación el LLM *descompone* la descripción
del coach en esos mismos segmentos. El resto de la tubería (parser →
`injectSwimMeta` → `WorkoutStructure`) se reutiliza sin tocar nada.

El glosario de abreviaturas del coach (`AL`=aletas, `PA`=palas, `PN`=patada,
`BR`=brazos, `TUBO`=pull, `ESP`=espalda, `M`=mariposa, `EST`=estilos,
`RESP Cn`=respiración cada n, `PROG 1-4`, `TOPE`, `sv`=suave, `vr`=variado)
entra en el **prompt** de esa descomposición, no en un regex.

---

## 5. Lo que NO encaja

### 5.1 Fuerza — no hay modelo (gap real)

83 filas `Strength`, con una particularidad de formato: **la dosis va en el
`Title` y los ejercicios en la descripción**.

```
Title : 3 x 8 (20) ~65% 1RM. R:1m30
Desc  : 4 x 8 zancada trasera con ketelbell encima de la cabeza
        4 x 8 aperturas de hombros  4 x 3 dominadas con 5 kg
        4 (4x2 saltos máxima longitud)  3x8 pressbanca ... 50 kg
```

Nuestro modelo no puede expresar esto: `Step` mide **distancia o tiempo**, y una
serie de fuerza mide **repeticiones × carga**. No hay campo para `%1RM`, ni para
kg, ni para el nombre del ejercicio (más allá de `note`).

`docs/specs/gym-fuerza/spec.md` ya lo tiene mapeado: la disciplina `gimnasio`
(id 4) existe en BD pero está vacía; la v1 solo planifica **número de sesiones
por semana**, y explícitamente deja fuera "modelo de estructura de fuerza (series
× reps × %1RM × descanso) — tabla nueva, distinta del modelo de zonas" (§6 de
esa spec).

**Qué haría falta**: una tabla propia (`strength_exercises` + `strength_sets`) o
un `Step` con `type: "strength"` y campos `reps`/`load_pct_1rm`/`exercise`. Es
una decisión de diseño que **excede este trabajo**. Recomendación: **no importar
fuerza en las fases 1-3**; guardar el texto literal para cuando exista el modelo
(el material es pequeño, ~20 entrenos únicos, y muy repetido).

### 5.2 Tres notaciones que el árbol de `Step` no sabe decir

| Notación | Qué significa | Por qué no cabe | Qué haría falta |
|---|---|---|---|
| `1 Z1 - 1 PROG Z2` · `4/ 25Z1 4/ 25 PN` | alternancia: cada rep de la serie es distinta | `repeat` aplica **los mismos** `children` N veces | Desenrollar (perder la intención) o un `repeat` con `children` alternantes / `variants[]` |
| `PROG 1-4` | la intensidad sube de la rep 1 a la 4 | `ramp` es un paso, no un modificador de una serie | Un `progression?: "asc"\|"desc"` en `repeat`, o desenrollar a 4 intervalos con zona creciente |
| `Z4/Z5`, `Z4-Z1` | rango o transición de zona | `target.zone` es **un** string | `zone_high?` en `Target`, o usar `ramp` cuando sea transición real |

Ninguna es bloqueante: las tres se pueden **desenrollar** (convertir en pasos
explícitos) a costa de perder la intención compacta. Es una decisión abierta
(§8.3).

### 5.3 Bricks y "Custom" — no existen

Las 12 filas `Brick` de TrainingPeaks **no son bricks** (bici→carrera): son
sesiones de **pliometría/multisaltos** ("Saltos pies juntos al frente rodillas
estiradas", "Heidis pierna izquierda"). Las 6 `Custom` son técnica pre-carrera y
una sesión de transiciones. **No hay que diseñar soporte de brick**: no hay
material. La pliometría cae en el mismo saco que la fuerza (§5.1).

### 5.4 Un año, un atleta, un nivel

El corpus es la prescripción para **un atleta**. Nuestro catálogo está indexado
por `level_id` (1-10) y las familias propagan un canónico a los 10 niveles. El
histórico da **una columna de esa matriz**, no las diez. Ver §6.2.

---

## 6. Dónde encajan los entrenos importados

### 6.1 La pieza correcta: bloque, no sesión

El coach escribe **la serie**, no la sesión completa (el aeróbico ni lo escribe).
Eso coincide exactamente con `workout_blocks` = celda de catálogo. Por tanto:

- Cada descripción distinta → **un `workout_blocks`** con su coordenada
  `(discipline_id, zone_id, objective_id, level_id)` + **un `workouts`** con la
  `description` literal y la `structure`.
- Las sesiones de nado de 4-5 bloques (§4.4) → **un `workout_sessions`** con sus
  `session_segments`, cada segmento apuntando al `workout_id` del bloque
  correspondiente. Esto además **valida el modelo compositivo** con material
  real, que es justo lo que pide `docs/specs/entrenos-complejos/plan.md`.

### 6.2 Familias y niveles

Lo importado es **nivel único**. Dos opciones:

- **(A) Sembrar como canónico y dejar que propague.** Estimar el `level_id` del
  atleta (por volumen frente a `level_thresholds`), crear la familia con ese
  bloque como `canonical_block_id`, y dejar que la `scaling_rule` genere los
  otros 9 niveles. Rellena catálogo rápido; el riesgo es que 9 de cada 10
  celdas sean invento escalado.
- **(B) Sembrar solo el nivel real y marcarlo.** El catálogo queda con huecos
  pero cada celda es verdad del coach.

Recomendación: **(B) en las fases 1-3**, y (A) solo tras que el coach revise y
diga "esta familia sí, escálala". El motivo es el de siempre en este proyecto:
el valor del material es que es **suyo**; escalarlo automáticamente lo diluye.

Herramientas ya existentes para agrupar: `lib/library/find-similar-blocks.ts`,
`lib/library/cluster-blocks-into-families.ts`, `lib/library/resolve-or-create-family.ts`.

---

## 7. Plan de importación por fases

Principio: **nada escribe en BD hasta que el coach haya visto lo que se va a
escribir.**

### Fase 1 — Traductor + informe revisable · sin BD, sin migración

Un script `scripts/import-coach-history.ts` (patrón calcado de
`scripts/migrate-workout-structures.ts`: lee JSON local, **emite fichero**, no
toca la red) que:

1. Lee los dos CSV desde una ruta local (nunca del repo).
2. Deduplica por texto literal → ~510 candidatos.
3. Aplica el **normalizador de notación** (§4.3) — módulo nuevo
   `lib/workouts/coach-notation.ts`, puro, con tests, **sin tocar `parser.ts`**.
4. Ejecuta `parseWorkoutDescription`.
5. Clasifica cada candidato en **verde** (0 pasos basura), **ámbar** (basura
   < 30% de los pasos) y **rojo** (el resto).
6. Emite un informe (Markdown/CSV local) con: texto original, texto normalizado,
   estructura resultante y semáforo.

*Entregable*: el informe. *Riesgo*: cero. *Verificación*: `npx tsc --noEmit` +
`npx vitest run` verdes; tests unitarios del normalizador.
*Objetivo medible*: ≥40% verde en bici y carrera (hoy 27% y 41% de `parsed`;
con el semáforo por pasos basura la cifra sube).

### Fase 2 — Sembrar lo verde de bici y carrera · **deploy-gated**

1. **Migración obligatoria** (una línea): ampliar el `check` de
   `workouts.source` para admitir `'import_tp'`.
   ```sql
   alter table public.workouts drop constraint workouts_source_check;
   alter table public.workouts add constraint workouts_source_check
     check (source is null or source in ('coach','llm_variation','voice','import_tp'));
   ```
2. Emitir SQL `insert … on conflict do nothing` para los candidatos **verdes**
   de bici y carrera, con `source='import_tp'` y `structure_status='parsed'`.
3. Aplicar por lotes, verificando el conteo entre lote y lote (mismo protocolo
   que `migrate-workout-structures.ts`).

*Por qué bici/carrera primero*: son las disciplinas donde el normalizador
funciona, la notación es homogénea y el volumen es manejable (≈300
descripciones). *Riesgo*: bajo y reversible (`delete where source='import_tp'`).

### Fase 3 — Natación por la vía del motor de nado

1. Reusar `SwimSegmentSchema` (`lib/ai/swim-generator.ts:179`) como **schema de
   salida** de un descomponedor LLM que recibe la descripción del coach + el
   glosario de abreviaturas y devuelve segmentos.
2. Parsear el `text` de cada segmento con el parser determinista + normalizador.
3. `injectSwimMeta` para `stroke`/`mode`/`equipment`.
4. Ensamblar la sesión multi-bloque en `workout_sessions` + `session_segments`.
5. **Revisión del coach obligatoria** antes de sembrar (es el patrón ya usado en
   el lote de sesiones de umbral: generar → juez → revisión → sembrar).

*Riesgo*: medio (hay LLM de por medio). *Mitigación*: el juez de natación ya
existe (`lib/ai/swim/expert-review.ts`) y `hasDegenerateInterval` filtra basura.

### Fase 4 — FIT como validación, y fuerza como diseño aparte

- **FIT**: cruzar las 115 sesiones de nado reconstruidas con las descripciones
  prescritas del mismo periodo para **medir la fidelidad** de la traducción
  (¿lo que interpretamos coincide con lo que se nadó?). No siembra catálogo.
- **Fuerza**: no importar. Abrir spec de modelo de fuerza (v2 de
  `docs/specs/gym-fuerza/spec.md`) y volver luego.

---

## 8. Riesgos y decisiones abiertas

### 8.1 Propiedad del contenido — **la decisión más importante**

Son los entrenos **del entrenador**, de su prescripción real a un atleta suyo.
Nuestro esquema ya contempla las dos posturas: `workout_blocks.owner_user_id`,
`workout_families.owner_user_id` y `workout_sessions.owner_user_id` son
nullable — **null = catálogo común, con valor = privado del coach**.

**Pregunta al usuario**: ¿los ~500 entrenos importados van al **catálogo común**
(los ve cualquier coach de la app) o quedan **privados** de este entrenador?

Consecuencias: si van al común, mejoran el motor para todos pero regalamos el
know-how de un profesional; si van a privado, el motor solo mejora para él y
hay que decidir cómo aprende el sistema de ellos sin exponerlos. Mi
recomendación: **privados por defecto** (`owner_user_id` = el coach), y una
decisión explícita y posterior para promover al común los que él marque.

### 8.2 Cómo se asigna `objective_id`

No hay señal en el CSV. Opciones: (a) heurística por forma de la serie, (b)
`desarrollo_generico` para todo y que el coach reclasifique, (c) pedírselo al
LLM. La (b) es la más honesta pero ensucia el catálogo justo en el campo que el
proyecto ya considera "último recurso"
(`lib/ai/library-write-tools.ts:463`). **Decisión pendiente.**

### 8.3 Desenrollar o perder las notaciones no modeladas

`PROG 1-4`, `1 Z1 - 1 PROG Z2`, `Z4/Z5` (§5.2): ¿se desenrollan a pasos
explícitos (fiel al trabajo, infiel a la intención, estructuras más largas) o se
guardan en `note` (fiel a la intención, inútil para el motor)? **Decisión
pendiente**; afecta sobre todo a natación.

### 8.4 Calidad: ¿sembrar todo o filtrar?

El corpus incluye ruido real: descripciones truncadas (`(recuperando la bajada`
sin cerrar), erratas del coach (`TRRENO`, `COTINUOS`, `PORG`), y una sesión de
bici que es la narración de una competición interna del club. **Recomendación**:
sembrar solo verde/ámbar revisado, y guardar el rojo en una tabla de espera o
simplemente no importarlo (el texto original no se pierde, sigue en los CSV
locales del coach).

### 8.5 Duplicados con el catálogo actual

El catálogo ya tiene ~2.374 entrenos. Antes de sembrar hay que pasar los
candidatos por `lib/library/find-similar-blocks.ts` para no duplicar. Riesgo
concreto: el catálogo actual **ya salió en parte del Excel de este mismo
entrenador**, así que el solape puede ser alto. **Medir el solape en la fase 1.**

### 8.6 Trazabilidad

Todo lo importado debe ser identificable y borrable de un tirón:
`workouts.source = 'import_tp'` (requiere la migración de §7 fase 2) y
`workout_blocks.notes` con una marca de procedencia. Sin esto, un error de
importación es irreversible.

### 8.7 El inventario existente cubre solo la mitad del corpus

`INVENTARIO.csv` (277 entrenos) se construyó sobre el export A. Cualquier
decisión de alcance basada en esa cifra subestima el trabajo ~2×. **Regenerar el
inventario sobre los dos exports antes de planificar esfuerzo.**

---

## 9. Referencias rápidas de código

| Qué | Dónde |
|---|---|
| Modelo `Step` / `WorkoutStructure` / validación XOR | `lib/workouts/structure.ts:153`, `:181`, `:262` |
| Ejes de natación (`stroke`/`mode`/`equipment`) | `lib/workouts/structure.ts:85`, `:106`, `:116` |
| Parser determinista (entrada pública) | `lib/workouts/parser.ts:708` `parseWorkoutDescription` |
| Troceo por `+`/`;` (la causa raíz de §4.1) | `lib/workouts/parser.ts:255` `splitTopLevel`, `:688` `parseSequence` |
| Bug `/REC` tras comilla | `lib/workouts/parser.ts:398` `SLASH_REST_RE` |
| Modificadores de ciclismo (dónde ampliar vocabulario) | `lib/workouts/parser.ts:152` `extractModifiers` |
| Descarte por texto libre | `lib/workouts/parser.ts:73` `FREE_TEXT_HINTS` |
| Contrato segmento-de-nado (a reusar en la importación) | `lib/ai/swim-generator.ts:179` `SwimSegmentSchema` |
| Inyección de metadatos de nado en el árbol | `lib/ai/swim-generator.ts:458` `injectSwimMeta` |
| Detector de basura del parser | `lib/ai/swim-generator.ts:538` `hasDegenerateInterval` |
| Coordenada de la celda de catálogo | `lib/library/catalog-cell-core.ts:258` (`onConflict`) |
| Agrupar en familias | `lib/library/find-similar-blocks.ts`, `cluster-blocks-into-families.ts` |
| Patrón de migración masiva JSON→SQL | `scripts/migrate-workout-structures.ts` |
| Constraint de `workouts.source` | `supabase/migrations/20260627190100_workout_variation_lineage.sql:29` |
| Viabilidad legal de la importación desde TP | `docs/specs/trainingpeaks-export/importacion.md` |
| Estado de fuerza/gimnasio | `docs/specs/gym-fuerza/spec.md` |
