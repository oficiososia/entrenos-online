# Transiciones (bricks) en el modelo

> ## ⚠️ AVISO 2026-08-21 — su §1.1 describe un esquema que ya no es
>
> Dice que «`session_segments` **NO** tiene columna `discipline_id`». La tiene: la añadió
> `20260808150000_discipline_nullable_shared.sql`, migración del **mismo día** que este
> documento. Y `sessionSegmentInputSchema` (`lib/schemas/sessions.ts`) sí admite
> disciplina por segmento.
>
> **No se archiva** porque el código de producción lo cita como fuente del reparto de
> carga de un brick: `lib/workouts/brick-split.ts`, `lib/periodization/fetch-foto-core.ts`
> y `lib/coaching/analysis-queries.ts` apuntan a su §3.2, que sigue siendo la referencia
> buena. El que no lo es, es el §1.
>
> Sigue cierto que los bricks sembrados usan `custom_description` sin `workout_id`, y
> que sus segmentos tienen `discipline_id` a NULL hasta que se aplique el backfill.


> **Estado**: diseño / planteamiento. No implementa nada.
> **Objetivo**: representar entrenamientos de **transición** (bricks) — una sesión
> con **dos disciplinas encadenadas** (típico bici→carrera; también nado→bici o
> nado→carrera) — en un modelo que hoy asume **una disciplina por entreno**.

Un brick es entrenamiento **clave** en triatlón: entrena la adaptación
neuromuscular y metabólica del cambio de gesto (las piernas "de bloque" al bajar
de la bici). La transición en sí (T1/T2) tiene coste y es entrenable. El modelo
actual lo aplana a una sola disciplina y **contamina la contabilidad**.

---

## 1. Estado actual — qué soporta y qué no

### 1.1 La disciplina vive en el ENTRENO, nunca en el segmento

- **Catálogo (bloques)**: la disciplina cuelga de `workout_blocks.discipline_id`
  (un bloque = una disciplina). El `workout` hereda su disciplina del bloque; la
  familia agrupa bloques de la misma disciplina.
- **Sesiones compuestas**: `workout_sessions.discipline_id` es **`smallint NOT NULL`**
  — una sola disciplina por sesión, la "disciplina líder"
  (`supabase/migrations/20260526250000_workout_sessions_and_seed.sql:10`).
- **Segmentos**: `session_segments` **NO tiene columna `discipline_id`**
  (`…20260526250000…:42-54`; confirmado en `lib/database.types.ts:1757-1790`).
  Un segmento sólo lleva `segment_kind`, `position`, `custom_description`,
  `duration_seconds`, `volume_meters` y un `workout_id` opcional. Su disciplina
  es, implícitamente, la de la sesión padre.
- **Zod de creación**: `createSessionSchema` tiene **un** `discipline_id` para
  toda la sesión, y `sessionSegmentInputSchema` **no admite** disciplina por
  segmento (`lib/schemas/sessions.ts:82-108` y `:49-72`).

**→ Conclusión**: hoy no existe forma de decir "este segmento es bici y este otro
es carrera" dentro de una misma sesión. La disciplina es un atributo de la
sesión, no del tramo.

### 1.2 Ya hubo un primer intento — los bricks se remodelaron a sesiones

Existe una migración reveladora:
`supabase/migrations/20260617160000_remodel_bricks_to_sessions.sql`.

Los 7 bricks del catálogo (bloques 359-365) estaban modelados como **un único
bloque de ciclismo** con "bici + transición + carrera" metido en el texto. La IA
los planificaba como **ciclismo puro** e **ignoraba la carga de carrera**. Se
remodelaron a `workout_sessions` multi-segmento:

```
main        'Bici 60 min Z2'                    (3600 s)
transition  'Transición (cambio bici→carrera)'  (null)
main        'Carrera 15 min Z2'                 (900 s)
```

Decisiones que dejó ese remodelado (líneas 10-11 de la migración):
- `discipline_id` de la sesión = **ciclismo** ("disciplina líder; arranca en bici").
- Los segmentos usan **`custom_description`** (texto libre), **no** `workout_id`
  → esos tramos **no referencian ninguna disciplina propia**.
- La transición es un `segment_kind='transition'` **con `duration_seconds = null`**
  → coste cero, hoy es sólo una etiqueta.

**→ Este es exactamente el "el modelo compositivo existe pero el catálogo lo
aplana" de la memoria.** La forma compositiva (`workout_sessions` +
`session_segments` con `segment_kind='transition'`) ya existe y ya se usó para
bricks; lo que sigue aplanado es **la disciplina** (una sola para la sesión) y
**la carga** (todo cuenta como ciclismo).

### 1.3 Cómo lo VE hoy el plan / calendario

- Un `workout_assignment` resuelve su disciplina por **una de dos vías**
  (`lib/periodization/queries.ts:802-847`):
  - **3a** `workout_id → workout_blocks.disciplines.code` (entreno simple), o
  - **3b** `session_id → workout_sessions.disciplines(code)` (sesión compuesta,
    **una sola** disciplina, línea 827).
- En la vía 3b, los `session_segments` traen su contenido pero **la disciplina
  del brick es la de la sesión** (ciclismo). Si un segmento referenciara un
  `workout_id`, la query sí trae `…workout_blocks.disciplines(code)` por segmento
  (`:831-841`), pero los bricks sembrados usan `custom_description` → **los
  segmentos no tienen disciplina**.

**→ Un brick ocupa un día y cuenta como una sesión de ciclismo. Las horas y la
carga de la parte de carrera son invisibles para el plan.**

### 1.4 Cómo lo mide ECO / dureza

- **ECO** (`lib/planning/eco-load.ts`): el modelo **ya es multidisciplina**, pero
  la unidad es la **sesión-con-una-disciplina** (`EcoSession.disciplineCode`,
  `:30-44`). El factor de disciplina (`ECO_DISCIPLINE_FACTOR`: carrera 1.0, bici
  0.5, nado…) se aplica a **toda** la sesión. Un brick alimentado como una sola
  `EcoSession` de ciclismo aplicaría factor **0.5 a los 15' de carrera** → carga
  infraestimada y mal atribuida.
- **Dureza** (`lib/workouts/hardness.ts`): mide **una `structure` a zona
  constante**. No tiene noción de disciplina ni de dos bloques encadenados; mide
  densidad/continuidad de un único entreno. Un brick con dos estructuras (bici +
  carrera) no es medible como una sola estructura.

**→ Ni ECO ni dureza saben partir una sesión en dos disciplinas. Ambos operan
por (estructura, disciplina) simple.**

### 1.5 Cómo lo generaría el copiloto hoy

- El planificador de semana **ya conoce el brick como tipo de slot**:
  `SlotType` incluye `"brick"` (`lib/ai/week-planner.ts:37`), con descripción
  "Sesión combinada bici+carrera Z2 para adaptación a transición" (`:501`),
  ventana de duración 40-240 min (`:1033`) y una regla de asignación de
  disciplina: **"brick → always ciclismo+carrera (mark as ciclismo)"**
  (`:694`, `:715-717`). Es decir: el copiloto **decide** que un día es brick,
  pero luego lo **marca como ciclismo** — mismo aplanamiento.
- El constructor de sesiones (`lib/ai/sessions-helper.ts`) crea una sesión con
  **un** `disciplineCode` y segmentos warmup/main/cooldown de esa disciplina
  (`:27`, `:291-296`, `:338`). **No sabe** construir un main de bici seguido de un
  main de carrera.

**→ El copiloto ya "quiere" poner bricks, pero no tiene con qué expresarlos más
allá de marcarlos como ciclismo.**

### 1.6 Encaje con la periodización — y una colisión de nombres a evitar

- La frecuencia por disciplina la resuelve `lib/periodization/discipline-volume.ts`
  como un **presupuesto de sesiones/semana por disciplina** (tablas
  TRI/RUN/CYCLING…). No existe concepto de brick: un brick **debería** descontar
  a la vez del cupo de bici **y** del de carrera, cosa que hoy no ocurre.
- **⚠ Colisión de nombres**: `"transition"` en `discipline-volume.ts:38,113,…`
  y la fase `transicion` de `training_phases`
  (`…20260524190000_periodization_schema.sql:18`) significan **fase de
  transición / offseason** (Friel), **no** la transición T1/T2 del brick. Cualquier
  diseño debe evitar sobrecargar esta palabra. Sugerencia: usar **`brick`** para
  el entreno y **`transition`/`T1`/`T2`** sólo para el tramo de cambio.

### 1.7 Qué hace el histórico del coach (fuera del repo)

En `C:\Users\migue\Desktop\historico-tp\y2526\workouts.csv` hay **bricks reales**
del coach. TrainingPeaks tiene un **`WorkoutType = "Brick"` nativo**, y el coach
los etiqueta con la familia/título `transiciones`. Ejemplos literales:

- `"transiciones" | Brick | "calentamiento: 60' bici + 10' carrera · parte
  principal: 2x 12' RP bici / 2x1km RP carrera *primera carrera transición real ·
  vuelta a la calma: 10' carrera + 20' en bici"` — **bici↔carrera alternadas
  varias veces**, no un simple A→B.
- `"transiciones" | Brick | "30' carrera · 1400 natación · 2x(200 nadando +
  1000 corriendo) · 200 nadando · 1000 corriendo"` — brick **nado↔carrera**
  (existen bricks que no son bici→carrera).
- `Brick | "3x 400/8'/1KM"` — repetición de mini-bricks (bloque repetido).

**Matiz importante**: en `y2425` el coach usó el tipo `"Brick"` para **pliometría
/ multisaltos** ("saltos pies juntos…"), **no** para multi-disciplina. El propio
label está **sobrecargado en sus datos** — un diseño no puede asumir que
`WorkoutType=Brick` ⇒ multi-disciplina; hay que mirar el contenido.

**Lecciones del histórico**:
1. Un brick puede tener **N cambios**, no sólo uno (bici↔carrera repetido).
2. Existen bricks **no bici→carrera** (nado→carrera, nado→bici).
3. El texto mezcla libremente las disciplinas en un solo campo — lo que
   confirma que **el segmento es la unidad natural** para separar disciplinas.

---

## 2. Opciones de diseño

### (a) Sesión compuesta con disciplina por segmento

Añadir `session_segments.discipline_id` (nullable → hereda de la sesión si null)
y usar el `segment_kind='transition'` ya existente para el cambio. La sesión
mantiene `discipline_id` como **disciplina líder** (la de arranque, para
listados/icono), pero **la carga real se computa por segmento**.

```
workout_sessions (discipline_id = ciclismo, is_brick = true)
 └ session_segments
     main        discipline=ciclismo   'Bici 60' Z2'         3600 s
     transition  discipline=null       'T2 bici→carrera'      120 s   ← con coste
     main        discipline=carrera    'Carrera 15' Z2'       900 s
```

**Qué falta en el esquema**: (1) columna `discipline_id` en `session_segments`;
(2) dar **duración** a los segmentos `transition` (hoy `null`); (3) un flag
`is_brick` (o derivarlo de "≥2 disciplinas distintas entre segmentos"); (4) que
las lecturas de plan/ECO **iteren por segmento** en vez de por sesión.

**Pros**
- Reutiliza el modelo compositivo que **ya existe y ya se usó para bricks**
  (migración 20260617160000). Cambio aditivo y no-breaking (columna nullable).
- Es la unidad natural según el histórico (N cambios, cualquier par de
  disciplinas, nado↔carrera incluido).
- **Un brick = un día = un assignment** (encaja con el calendario tal cual).
- ECO y horas **se pueden partir por segmento** con lo que ya hay: cada segmento
  se convierte en una `EcoSession` con su `disciplineCode` y su
  `plannedDurationSeconds`. El factor de disciplina se aplica **correctamente**
  a cada tramo.
- La transición es un segmento **de primera clase** con coste propio.

**Cons**
- Toca **todas** las lecturas que hoy asumen "sesión = 1 disciplina": queries de
  plan (`queries.ts`), volumen por disciplina, dashboards, export TP/zwo,
  render del detalle. Es el cambio más profundo aunque el más limpio.
- La dureza (`hardness.ts`) sigue midiendo una estructura; para un brick habría
  que medir **por segmento** y decidir cómo agregar (ver §3.3).
- Frecuencia por disciplina: un brick debe contar **+1 en dos cupos**
  (`discipline-volume.ts`), que hoy razona por sesiones mono-disciplina.

### (b) Dos assignments enlazados el mismo día (grupo brick)

Dos `workout_assignments` la misma fecha (uno bici, uno carrera), unidos por un
`brick_group_id` (o `linked_assignment_id`) y ordenados, marcados como brick.

**Pros**
- **Cero cambios** en `workout_sessions`/`session_segments`.
- Cada mitad es un entreno **mono-disciplina normal** → ECO, dureza, horas y
  frecuencia funcionan **sin tocar nada**: la carga de carrera se cuenta como
  carrera, la de bici como bici, automáticamente.
- Reutiliza catálogo existente (un workout de bici + uno de carrera).

**Cons**
- **Rompe el invariante "un día, una fila de plan"**: dos assignments el mismo
  día. El calendario, el drag&drop (`drag-drop.ts`), las métricas por día y la
  UI tendrían que entender "grupo". Es intrusivo de otra forma.
- La **transición no tiene dónde vivir**: no hay tramo `transition` entre dos
  assignments; su coste se pierde o hay que inventar un tercer assignment.
- Un brick con **N cambios** (bici↔carrera↔bici↔carrera del histórico) explota a
  N assignments enlazados — antinatural.
- El brick **como pieza reutilizable del catálogo** no existe: es un patrón de
  calendario, no una entidad; no se puede guardar/arrastrar "el brick" a la
  biblioteca.

### (c) Disciplina/tipo especial "transición"

Una disciplina `brick`/`transicion` en `disciplines`, o un `session.kind='brick'`.

**Pros**
- Cambio mínimo; el brick es "visible" como categoría propia; fácil de filtrar.

**Cons**
- **No resuelve nada del fondo**: sigue siendo una sesión mono-"disciplina", sólo
  que ahora la disciplina es un cajón de sastre. ECO no sabría qué factor aplicar
  (¿0.5 de bici? ¿1.0 de carrera? ¿un factor inventado?), la frecuencia por
  disciplina no sabría a qué cupo cargarlo, y la dureza seguiría sin poder medir
  dos estructuras.
- **Reintroduce el aplanamiento** que la migración 20260617160000 quitó a
  propósito (volver a "un bloque brick opaco"). Es un paso atrás.
- Colisiona con la fase `transicion` (§1.6).

---

## 3. Recomendación

**Adoptar (a) — disciplina por segmento — como modelo de fondo, con `(b)` como
NO-opción** y `(c)` descartada.

Es la única que (1) reutiliza la infraestructura compositiva que **ya existe y ya
se usó para bricks**, (2) captura los bricks **reales** del coach (N cambios,
cualquier par de disciplinas), (3) permite **atribuir carga y horas a la
disciplina correcta** sin mentir, y (4) mantiene el invariante "un brick = un día
= un assignment". `(b)` gana en "no tocar código" pero pierde el invariante de
calendario, la transición-con-coste y el brick-como-pieza; `(c)` no resuelve el
problema y deshace trabajo previo.

### 3.1 Cambio de esquema (aditivo, no-breaking)

1. `alter table session_segments add column discipline_id smallint references disciplines(id)`
   — **nullable**; `null` ⇒ hereda `workout_sessions.discipline_id` (regresión
   garantizada para todas las sesiones mono-disciplina actuales).
2. Poblar duración de los segmentos `transition` de los 7 bricks sembrados
   (hoy `null`) con un coste por defecto (p.ej. 60-120 s, parámetro de doctrina).
3. Derivar `is_brick` como **"≥2 `discipline_id` efectivas distintas entre los
   segmentos"** (no una columna nueva si se puede evitar; si se materializa, que
   sea consistente con esa definición).

### 3.2 Lecturas del plan (una sola fuente por segmento)

- **Horas por disciplina**: iterar `session_segments`, atribuyendo
  `duration_seconds` a `coalesce(segment.discipline_id, session.discipline_id)`.
- **ECO**: **una `EcoSession` por segmento** (la primitiva ya existe,
  `eco-load.ts:30`), cada una con su `disciplineCode` y `plannedDurationSeconds`.
  El factor de disciplina cae correctamente por tramo — **cero cambios en la
  fórmula ECO**, sólo en cómo se **alimenta**.
- **Disciplina "líder" para icono/listado**: `workout_sessions.discipline_id`
  (la de arranque). Se conserva tal cual.

### 3.3 Dureza del brick

Medir dureza **por segmento** (`measureHardness` de cada estructura) y **no
inventar** una dureza-de-brick agregada hasta tener criterio del coach. La
dificultad de un brick no es la media de sus mitades: **el cambio** es lo duro.
Dejar la agregación como **decisión abierta** (ver §4) en vez de codificar una
heurística sin su validación (coherente con la doctrina "el juez soy yo" y "no
recalibro parámetros a ojo").

### 3.4 Copiloto

- El slot `"brick"` ya existe (`week-planner.ts:37`). Cambiar la regla
  "mark as ciclismo" (`:694,:715`) por "construir sesión con **disciplina
  líder** = arranque y segmentos de **dos disciplinas** + `transition`".
- Extender `sessions-helper.ts` para aceptar una **secuencia de mains con
  disciplina** (bici-main, transition, carrera-main) en vez de un único
  `disciplineCode`.

### 3.5 Periodización / frecuencia

- Un brick descuenta **+1 en el cupo de cada disciplina que toca** (bici y
  carrera) en `discipline-volume.ts`, o se define como un cupo propio "bricks/sem"
  por fase — **decisión de doctrina** (§4).
- Los bricks son típicos de **fase específica/build y pico** (adaptación a
  competición). El presupuesto de bricks debería **crecer** hacia la
  competición y **desaparecer** en base temprana — parametrizable por fase, no
  constante.

---

## 4. Decisiones que quedan para el coach

1. **Coste de la transición (T1/T2)**: ¿duración fija por defecto (¿60 s? ¿120 s?)
   o dependiente del par de disciplinas (T1 nado→bici ≠ T2 bici→carrera)? ¿Cuenta
   como qué disciplina a efectos de ECO — ninguna, la de destino, un factor propio?
2. **Dureza del brick**: ¿cómo se agrega? ¿la media de las mitades, la más dura,
   o un **recargo por cambio** (el brick pesa más que la suma por el estrés de la
   transición)? Necesita su criterio antes de codificar nada.
3. **Frecuencia**: ¿un brick cuenta como **+1 bici y +1 carrera** en el
   presupuesto semanal, o existe un **cupo propio "bricks/semana"** por fase que
   no descuenta de los mono-disciplina?
4. **Reparto de horas/ECO**: cuando el coach fija "8h bici / 3h carrera", ¿las
   horas de brick **se reparten** entre bici y carrera según sus segmentos
   (recomendado), o el brick tiene su propia cuota?
5. **Disciplina líder**: confirmar que la sesión se **etiqueta e iconiza por la
   de arranque** (ciclismo en bici→carrera) — como decidió la migración
   20260617160000 — vs. una etiqueta "brick" explícita en la UI.
6. **Periodización**: ¿en qué fases aparecen los bricks y con qué frecuencia
   creciente hacia la competición? (parámetro de doctrina, no constante).
7. **Nomenclatura**: fijar que **`brick`** nombra el entreno y **`transition`/
   `T1`/`T2`** el tramo, sin colisionar con la **fase** `transicion` (offseason).
8. **Alcance de bricks**: ¿sólo bici→carrera, o también nado→bici y nado→carrera
   (existen en su histórico)? ¿bricks con **N cambios** repetidos
   (bici↔carrera×3) desde el principio, o A→B simple primero?

---

## Apéndice — referencias de código

| Tema | Fichero:línea |
|---|---|
| `workout_sessions.discipline_id` (1 por sesión, NOT NULL) | `supabase/migrations/20260526250000_workout_sessions_and_seed.sql:10` |
| `session_segments` sin `discipline_id`, con `segment_kind='transition'` | `…20260526250000…:42-54` |
| Tipos generados (segment sin disciplina) | `lib/database.types.ts:1757-1790` |
| Remodelado de bricks a sesiones (el intento previo) | `supabase/migrations/20260617160000_remodel_bricks_to_sessions.sql` |
| Resolución de disciplina del assignment (3a workout / 3b session) | `lib/periodization/queries.ts:802-847` |
| Zod: sesión con 1 `discipline_id`, segmento sin disciplina | `lib/schemas/sessions.ts:82-108`, `:49-72` |
| ECO multidisciplina pero por sesión-única | `lib/planning/eco-load.ts:30-44` |
| Dureza mide una estructura a zona constante | `lib/workouts/hardness.ts:516` |
| Slot `"brick"` en el copiloto + regla "mark as ciclismo" | `lib/ai/week-planner.ts:37`, `:501`, `:694`, `:715-717` |
| Constructor de sesión mono-disciplina | `lib/ai/sessions-helper.ts:27`, `:291-296`, `:338` |
| Frecuencia/presupuesto por disciplina (sin brick) | `lib/periodization/discipline-volume.ts` |
| Colisión de nombre: fase `transicion` (offseason) | `…20260524190000_periodization_schema.sql:18` |
| Bricks reales del coach (bici↔carrera, nado↔carrera, N cambios) | `C:\Users\migue\Desktop\historico-tp\y2526\workouts.csv` |
