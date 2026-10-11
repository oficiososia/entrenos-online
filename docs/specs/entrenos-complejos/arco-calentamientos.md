# Arco de calentamientos — subir el Swim Pro al plan

> [!IMPORTANT]
> **Repasado el 2026-08-24. Su Fase 0 se construyó, y con ella caducaron cuatro de sus
> afirmaciones de estado.** El documento **NO se retira**: `lib/library/queries.ts` lo cita
> por nombre como la procedencia de la decisión **«el nado no comparte calentamiento; bici
> y carrera sí»**, que sigue viva, correcta y con test.
>
> Lo que ya no es verdad:
>
> - «el camino de periodización nunca toca el calentamiento con criterio» → lo toca:
>   `lib/workouts/warmup-ramp.ts`, que cita este documento («§2 opción A, §3»).
> - «el selector filtra solo por tipo y disciplina, **nunca por intensidad**» → puntúa por
>   zona (`warmup-picker.ts` + `warmup-doctrine.ts`), y `f71ac0c` metió el suelo por banda.
> - «bici y carrera no siembran calentamiento; salen sin él» → `f71ac0c` movió la pieza
>   preferida de **270 de los 340** bloques de bici y carrera.
> - «el flag `generateOnMiss` está sin cablear» → cableado, con test.
>
> Y hay tres commits posteriores que este diseño no contempla: `3ce3149` (el panel existe),
> `5bb54a3` (un calentamiento son varias series encadenadas) y `fe1819b` (el censo de 112
> piezas: el catálogo no estaba mal medido, estaba mal **mezclado**).
>
> **Sigue en pie** lo que vale: sus tres doctrinas del entrenador, el techo de volumen del
> calentamiento, y las decisiones abiertas nº 1, 2, 4 y 5 de §8 (la nº 3 ya se decidió).

> Estado: **DISEÑO** (2026-08-08, rama `main`). SOLO diseño: no implementa, no
> commitea. Autocontenido, escrito sobre el código real.
>
> Tesis del coach, literal: **"aplicar el Swim Pro para variar los
> entrenamientos"**. El Swim Pro (generador de natación por IA) YA tiene la
> inteligencia de calentamiento que le falta al plan — rampa hacia la zona del
> main, priming, activación ascendente, variación por carencia. El arco es
> **subir ese motor a la planificación y generalizarlo a las 3 disciplinas**, en
> vez de vivir de piezas estáticas sembradas por bloque.
>
> Este doc es la **contra-tesis** de
> [`docs/_archivo/specs/calentamientos-coach/plan.md`](../../_archivo/specs/calentamientos-coach/plan.md),
> que resolvía lo mismo con **piezas sembradas del histórico + default por
> bloque** (capa 0 / `warmup_associations` en fase 2). Aquel plan es el camino
> "datos"; éste es el camino "motor". No son excluyentes (§7), pero apuntan a
> arquitecturas distintas y el coach ha inclinado la decisión hacia el motor.

---

## 1. Estado actual — los dos mundos

Hoy conviven dos maneras de resolver el calentamiento, y **no se hablan**.

### Mundo A — el nado-IA con rampa (el bueno, pero aislado)

Solo el generador de natación por IA tiene la lógica de calentamiento de un
entrenador de verdad. Vive dispersa en tres piezas:

| Pieza | Fichero:línea | Qué garantiza |
|---|---|---|
| Priming Z3→zona-del-main si Z4+ | `lib/ai/swim/warmup-proposals.ts:299-316` (`warmupCoherenceBrief`) | Si el main es alta intensidad, el calentamiento **remata con un puente breve** hacia esa zona (≤15% del metraje), emitido como segmento `role="preset"`. "No se entra en frío a un esfuerzo de Z4." |
| Activación ascendente por nivel | `lib/ai/swim-generator.ts:295-316` (`warmupGuidanceForLevel`) | Tres fases (soltar Z1-Z2 → técnica → activación ascendente), con techo duro de volumen (`WARMUP_VOLUME_SHARE_CEILING`, cita Neiva et al. 2015). La zona del main calibra la activación, no solo el nivel. |
| Piso Z1 determinista | `lib/ai/swim-generator.ts:1015-1038` (`enforceWarmupFloor`) | Guarda dura: el calentamiento nunca sale sin su rodaje suave, independientemente de lo que devuelva el LLM. |
| Enfriamiento escalado al pico | `lib/ai/swim-generator.ts:234-238` (`isHighIntensityZone`) | El cooldown se dimensiona según cuán duro fue el main. |
| Variación por carencia | `warmup-proposals.ts:125-162` (`WARMUP_VARIANT_BRIEFS`) | 6 formas reales (técnica+progresivos, aeróbico+activación, material ligero, estilos mixtos, patada+movilidad, escalera). Rotación del punto de entrada + `avoid_signatures` → dos peticiones seguidas no salen iguales. |

**Clave: nada de esto es schema ni catálogo.** Es doctrina viva que consume la
zona del main en tiempo de generación. Es exactamente lo que el coach llama
"Swim Pro". Y hoy **solo existe para natación y solo por el chat**.

### Mundo B — el plan estático (lo que ve el coach en la foto)

El path de periodización **nunca toca el warmup con criterio**:

- La asociación es al **BLOQUE del catálogo** (familia×nivel), no al tipo de
  entreno: `workout_blocks.default_warmup_session_id` /
  `default_cooldown_session_id`. Precedencia `override-atleta → default-bloque →
  nada` en `lib/library/warmup-cooldown-resolver.ts:27-56`, aplicada en
  `lib/workouts/effective-segments.ts:65-97`, leída en
  `lib/periodization/queries.ts:1023-1024`.
- La asignación automática **sale la pieza estática del bloque sin mirar la zona
  del main**: `lib/periodization/assign-catalog-workouts.ts` (el motor escribe
  `workout_id` + carga; nunca toca `override_warmup_*`, ver el inventario en
  `:166, 215-225`).
- El selector de piezas filtra **solo por `segment_kind` y `discipline`**, nunca
  por intensidad: `lib/library/queries.ts:225-369`
  (`getWarmupOrCooldownTemplatesRaw` — filtra `.eq("segment_kind", …)` y
  `.in("discipline_id", …)`, y nada más).
- **Bici y carrera no siembran calentamiento**: `seed-columna-z3-bici.ts` (archivo 2026-10-11-scripts-versionados) no
  cablea ningún default. Salen sin warmup.

Resultado: en el plan, un bloque de umbral y uno de rodaje reciben (como mucho)
el **mismo** calentamiento estático del bloque, o ninguno. La rampa del Mundo A
no llega nunca.

### El puente que ya existe pero está OFF

- `resolveOrGenerateAsync` + `lib/periodization/swim-generate-hook.ts`
  (`makeSwimGenerateOnMissHook`) es la vía para meter generación on-demand en la
  asignación. Hoy el flag `generateOnMiss` está **sin cablear**:
  `assign-catalog-workouts.ts` nunca pasa el hook, y el hook solo genera para
  natación (gate `disciplineCode ?? "natacion"`, `swim-generate-hook.ts:105-108`).
  Su comentario ya anticipa el arco: *"cablear bici/carrera es añadir su
  generador en un hook, no tocar el resolver"* (`:28-29`).
- El backlog de Swim Pro incluye la migración de rol `20260805210000` sin
  aplicar.

---

## 2. La tesis "Swim Pro al plan" — cómo se implementa

El objetivo: llevar la lógica de warmup del generador (priming / rampa / piso /
variación) **al ensamblado de la sesión planificada**, generalizada a las 3
disciplinas, de forma que el calentamiento **conozca la zona del main** en vez de
salir de una pieza fija.

Hay dos vías, no excluyentes. Se recomienda **A como invariante + B como motor de
contenido**.

### Opción A — `enforceRampToMainZone` genérico en el ensamblador (la rampa como INVARIANTE)

Extraer la parte determinista del Mundo A —priming, piso, techo, escalón hacia
la zona del main— a una **función pura por disciplina** que se aplica **siempre**,
sea cual sea el origen del calentamiento (pieza estática, generado, o vacío).

- **Dónde**: un nuevo `lib/workouts/warmup-ramp.ts` con
  `enforceRampToMainZone(segments, { discipline, mainZone, level })`, invocado
  desde `effective-segments.ts` justo después de resolver el warmup efectivo
  (`:77-85`), antes de renumerar posiciones (`:94-96`).
- **Qué hace**: garantiza que el warmup efectivo (a) arranca con piso Z1-Z2, (b)
  si el main es Z4+ termina con un **puente hacia la zona del main** (Z1→Z2→Z3→
  toque), (c) el cooldown se escala al pico. Es la generalización multidisciplina
  de `warmupCoherenceBrief` + `enforceWarmupFloor`, pero como transformación
  determinista de segmentos, no como brief de prompt.
- **Ventaja**: es una red de seguridad. Aunque el calentamiento venga de una
  pieza estática vieja del catálogo, la rampa se **garantiza** en render/export.
  No depende del LLM ni de que haya generación.
- **Límite**: para bici/carrera un puente "de verdad" necesita construir
  segmentos con contenido (p.ej. `4x40" progresivos`). La versión pura solo puede
  garantizar la **forma** (zonas de los tramos), no redactar el contenido rico —
  eso lo hace el motor (Opción B).

### Opción B — generador de calentamiento por disciplina vía el hook `generateOnMiss`

Cablear `generateOnMiss` en `assign-catalog-workouts.ts` y **extender el hook** a
las 3 disciplinas, de modo que cuando el plan asigna un main sin calentamiento
adecuado, el motor **genere** el warmup coherente con la zona de ese main.

- **Dónde**: (1) `assign-catalog-workouts.ts` pasa `generateOnMiss` a
  `resolveOrGenerateAsync`; (2) un hook de warmup por disciplina —
  `makeWarmupGenerateHook({ discipline, generate })`— que recibe la coordenada
  (disciplina, zona del main, nivel) y devuelve segmentos de calentamiento. Para
  natación reutiliza `proposeSwimWarmups` (ya lo hace todo: coherencia +
  variación + estilo del coach). Para bici/carrera, un generador nuevo con el
  mismo contrato (empieza determinista, ver §3).
- **Ventaja**: contenido rico y variado, exactamente el Swim Pro. Ya hay
  precedente probado (`makeSwimGenerateOnMissHook`), la mecánica del resolver es
  genérica, y el hook **nunca lanza** (declina → degrada con seguridad,
  `swim-generate-hook.ts:98-141`).
- **Límite**: coste/latencia (gpt-5 tarda 80-120 s por pieza,
  `warmup-proposals.ts:392-398`). Inaceptable en el path síncrono de asignar un
  plan de 12 semanas. → **Por eso la generación NO puede ser por-sesión en el
  plan**: tiene que ser **una vez por bloque/mesociclo y cachear** (§4). Ahí es
  donde A y B se encuentran con la doctrina de consistencia semanal.

### Recomendación

- **A siempre** (invariante barato, determinista, sin LLM): la rampa hacia la
  zona del main deja de ser doctrina-de-prompt y pasa a ser **invariante del
  ensamblador**, para las 3 disciplinas.
- **B para el contenido**, disparado **una vez por bloque** y cacheado como
  pieza reutilizable (§4). El motor de nado añade su variación de sesión sobre
  ese patrón estable (§5).

---

## 3. Rampa garantizada multidisciplina

El puente a la zona del main + cooldown progresivo como **invariante**, no como
doctrina de prompt. La forma canónica, por régimen del main:

| Régimen del main | Warmup (forma garantizada) | Cooldown |
|---|---|---|
| Z1-Z2 (rodaje) | Soltar Z1-Z2 + activación suave. Sin puente fuerte. | Z1 corto. |
| Z3 (tempo) | Soltar Z1→Z2 + progresivos hasta Z3. | Z1-Z2 escalado. |
| Z4+ (umbral/VO2) | Soltar Z1→Z2→Z3 + **puente/toque** a la zona del main (≤15% del metraje). | Z1 continuo, dimensionado al pico. |

- **Natación**: ya lo hace el prompt (`warmupCoherenceBrief`,
  `warmupGuidanceForLevel`) + guardas duras (`enforceWarmupFloor`). La Opción A lo
  **eleva a invariante post-render** para que también aplique a piezas estáticas.
- **Bici/carrera**: sin motor todavía. La versión determinista de A construye la
  forma (tramos por zona con duración proporcional); el contenido "de coach"
  (p.ej. `20'Z1 + 4x40" progresivos` en carrera, `50'Z1 + 4x1'Z5` en bici — los
  rituales que el histórico ya tiene, `calentamientos-coach/plan.md:178-179`) lo
  aporta B cuando esté cableado, o una plantilla-ritual sembrada mientras tanto.

**Invariante de partida (barato, sin LLM):** `enforceRampToMainZone` garantiza
que ninguna sesión planificada Z4+ salga sin puente a su zona, en las 3
disciplinas. Eso solo ya cierra el gap más visible del Mundo B.

---

## 4. Consistencia semanal — el mecanismo (y la tensión que resuelve)

Doctrina del coach nº1: **los calentamientos deben ser SIMILARES semana a semana
dentro de un bloque** (no reinventarse cada microciclo). Esto choca de frente con
"generar por sesión" (caro y variable) y con la variación del nado (nº2).

La resolución: **generar/elegir el calentamiento UNA VEZ por (bloque × mesociclo)
y cachear**; el nado añade su variación de sesión **sobre** ese patrón estable.

### Mecanismo: patrón de bloque cacheado

1. **Unidad de estabilidad = el bloque del catálogo** (`workout_blocks`,
   coordenada `discipline × zone × objective × level`). Ya es la unidad de la
   asociación actual, así que encaja sin schema nuevo para la mayoría del caso.
2. **Primera vez que un bloque aparece en el plan** (o al sembrar el mesociclo):
   se resuelve el calentamiento — por Opción A (determinista) o por Opción B
   (motor, si está cableado) — y se **materializa como pieza**
   (`workout_sessions.piece_kind='warmup'`) asociada al bloque vía
   `default_warmup_session_id`. Coste del motor amortizado: **una generación por
   bloque, no por sesión.**
3. **Resto de microciclos del mismo bloque**: heredan esa pieza (el resolver ya
   lo hace, `warmup-cooldown-resolver.ts:33`). → **Consistencia semanal
   garantizada por construcción**: mismo bloque ⇒ mismo patrón de calentamiento.
4. **Determinismo alternativo (sin cache)**: si no se quiere materializar, la
   Opción A pura es **determinista por familia+zona+nivel** (misma entrada ⇒
   misma forma), lo que da consistencia semanal "gratis" sin persistir nada. Es
   el camino más barato para la rampa-forma; la cache solo hace falta para el
   contenido rico del motor (B).

**Regla de oro**: la variación es **entre bloques/mesociclos** (el patrón cambia
cuando cambia el bloque o la fase), no **entre microciclos del mismo bloque**.

---

## 5. Nado varía — anclado a un patrón estable

Doctrina nº2: **el nado es el único que varía** (técnica/drills/material por
carencia). Esto se reconcilia con la consistencia semanal así:

- El **patrón** del calentamiento de nado (metraje, fases, zona del puente) queda
  fijado por el bloque (§4) — estable semana a semana.
- La **variación de forma** (`WARMUP_VARIANT_BRIEFS`, `warmup-proposals.ts:125-162`)
  se aplica **dentro** de ese patrón: qué drill, qué material ligero, qué estilos.
  Es variación de contenido técnico, no de estructura ni de intensidad.
- Mecánica: cuando el nado se genera por sesión (chat) o se regenera, arranca del
  patrón del bloque como restricción (metraje + zona del main + fases) y solo
  rota el `WARMUP_VARIANT_BRIEF` y el `avoid_signatures`. Así dos semanas del
  mismo bloque comparten forma pero pueden diferir en el drill del día —
  exactamente lo que pide el coach.
- **Bici/carrera NO varían**: comparten un mismo calentamiento (nº3, §6). Su hook
  (si se cablea) devuelve la misma forma-ritual para toda la coordenada; no rota
  briefs de carencia.

---

## 6. Bici + carrera comparten — el cambio de esquema (doble beneficio)

> ✅ **ESTO YA ESTÁ HECHO. La sección se conserva por el razonamiento, no como
> diagnóstico.** Se eligió la opción «nullable» y se aplicó
> (`supabase/migrations/20260808150000_discipline_nullable_shared.sql`, más el
> backfill `20260810170000_backfill_transition_segment_discipline.sql`).
> Comprobado el 2026-08-18 leyendo `lib/database.types.ts`:
>
> - `workout_sessions.discipline_id` es **`number | null`** (`:3062` Row,
>   `:3078` Insert, `:3094` Update) — ya NO es NOT NULL.
> - `session_segments` **sí tiene** `discipline_id`, y nullable (`:2120`,
>   `:2133`, `:2146`, con FK en `:2159`) — el gap de los bricks está cerrado.
> - El filtro del selector **ya se reescribió**: `lib/library/queries.ts:280`
>   define `SHARED_MULTIDISC_CODES` y `:290` `shouldIncludeMultidisciplinePieces`,
>   consumido en `:308`. El comentario de ese código cita este mismo documento
>   como origen de la decisión.
>
> Las referencias `lib/database.types.ts:2479, 2491` y `:1757-1790` de abajo
> apuntaban a otras tablas y ya eran erróneas cuando se escribieron.

Doctrina nº3: **bici y carrera comparten un mismo calentamiento** (rampa
progresiva común). El diagnóstico de entonces (2026-08-08), ya superado:

- `workout_sessions.discipline_id` era **NOT NULL**. Un calentamiento estaba
  atado a **una** disciplina. Para que bici y carrera compartieran la misma
  pieza había que **duplicarla** (una fila por disciplina) o hacer la columna
  **nullable**.

### Opción esquema: `discipline_id` nullable / flag multidisciplina

Hacer `workout_sessions.discipline_id` nullable (o añadir un flag/tabla
`session_disciplines` N:M) para que una pieza de calentamiento pueda declararse
**multidisciplina** (`null` = "aplica a bici y carrera", o el set explícito).

**Doble beneficio — resuelve a la vez el gap de los bricks.** El mismo problema
existía en `session_segments`, que entonces **no tenía columna `discipline_id`**
(hoy sí: `lib/database.types.ts:2120`). La disciplina de un segmento solo era
inferible por su sesión padre, lo que rompía los **bricks** (una sesión con
segmentos de nado + bici + carrera no podía etiquetar cada tramo con su
disciplina). El cambio que permite "un calentamiento compartido" es **el mismo**
que permite "un segmento sabe su disciplina":

- Camino coherente: **`session_segments.discipline_id` nullable** (hereda de la
  sesión si null; explícito para bricks) **+** `workout_sessions.discipline_id`
  nullable (null = multidisciplina). Una sola migración conceptual, dos gaps
  cerrados.

**Pros (nullable/multidisciplina):**
- Bici+carrera comparten una **única** pieza (sin duplicar, sin drift entre
  copias).
- Desbloquea los bricks (`session_segments.discipline_id`) — mismo cambio.
- El calentamiento-ritual común se sied una vez y sirve a las dos disciplinas.

**Contras (nullable/multidisciplina)** — los tres se pagaron ya:
- ~~El selector `getWarmupOrCooldownTemplatesRaw` filtra por `.in("discipline_id",
  …)` y **excluye NULL**~~ → **reescrito**: `lib/library/queries.ts:290`
  (`shouldIncludeMultidisciplinePieces`), aplicado en `:308`.
- Todo consumidor que asume `discipline_id` NOT NULL (denormalización en
  `queries.ts:315-319`) necesita un fallback para null.
- La denormalización de disciplina en la card se vuelve condicional ("Bici+Carrera").

**Alternativa (duplicar):**
- **Pro**: cero cambios de esquema; cada disciplina tiene su fila con
  `discipline_id` concreto; selector intacto.
- **Contra**: dos copias que **derivan** (editar una no toca la otra);
  contradice "comparten"; y **no** resuelve el gap de bricks. Es deuda que hay
  que reconciliar a mano.

**Recomendación**: nullable/multidisciplina, por el doble beneficio. Es un
cambio de esquema con impacto en el selector, así que va en su propia fase (§7)
y detrás de una decisión explícita del coach (§8).

---

## 7. Fases de implementación (priorizadas)

**Fase 0 — Rampa como invariante (barato, sin LLM, sin schema).**
1. `lib/workouts/warmup-ramp.ts` con `enforceRampToMainZone` puro por disciplina
   (§2-A, §3). Determinista por familia+zona+nivel ⇒ consistencia semanal gratis.
2. Invocarlo en `effective-segments.ts:77-96` tras resolver el warmup efectivo.
3. Tests puros: Z4+ siempre lleva puente; Z1-Z2 no; techo de volumen respetado.
> Cierra el gap más visible (planes Z4+ sin puente) sin tocar esquema ni motor.
> Riesgo bajo. **Recomendado arrancar aquí.**

**Fase 1 — Cablear el motor por bloque (Swim Pro al plan, nado).**
1. Cablear `generateOnMiss` en `assign-catalog-workouts.ts`
   (`resolveOrGenerateAsync`).
2. Generar el calentamiento **una vez por bloque** y materializar como pieza
   (`piece_kind='warmup'` + `default_warmup_session_id`), reutilizando
   `proposeSwimWarmups` para nado (§4).
3. La variación de nado (`WARMUP_VARIANT_BRIEFS`) se ancla al patrón del bloque
   (§5).
> Riesgo medio (coste/cache). Solo natación. Aplica la migración de rol
> `20260805210000` pendiente.

**Fase 2 — Esquema multidisciplina (bici+carrera comparten + bricks).**
1. Migración: `workout_sessions.discipline_id` nullable +
   `session_segments.discipline_id` nullable (§6).
2. Reescribir el filtro de `getWarmupOrCooldownTemplatesRaw` para incluir NULL /
   multidisciplina.
3. Sembrar el **ritual común** bici+carrera como una pieza multidisciplina.
> Riesgo medio-alto (toca el selector y todo consumidor de `discipline_id`). Va
> detrás de decisión del coach.

**Fase 3 — Generador bici/carrera on-miss.**
1. `makeWarmupGenerateHook` para bici/carrera (empieza determinista con la forma
   de A; contenido rico luego).
2. Extender el gate del hook más allá de natación
   (`swim-generate-hook.ts:105-108`).
> El resolver ya es genérico; el trabajo es el generador de contenido por
> disciplina.

---

## 8. Decisiones abiertas para el coach

1. **¿Rampa como invariante duro?** ¿El ensamblador debe **forzar** el puente a
   la zona del main en Z4+ aunque el coach haya puesto a mano una pieza sin
   puente? (Opción A pisa lo estático). O ¿la rampa es solo una **propuesta**
   que el coach puede desactivar? (recomiendo invariante con escape manual).
2. **¿Cache por bloque o por mesociclo?** La consistencia semanal exige fijar la
   unidad. ¿El patrón de calentamiento es estable por **bloque** (misma
   coordenada, toda la temporada) o por **mesociclo** (puede evolucionar por
   fase)? Afecta a cuándo se regenera.
3. **¿Multidisciplina por esquema (nullable) o por duplicación?** Es la decisión
   nº3 y la más cara. El nullable resuelve también los bricks (doble beneficio)
   pero toca el selector; duplicar es barato pero deja copias que derivan.
4. **¿La variación de nado se mantiene entre semanas del mismo bloque, o se
   congela?** El coach dice "el nado varía" y "consistencia semanal". §5 propone:
   patrón estable, drill/material del día variable. ¿Es esa la lectura correcta,
   o quiere el **mismo** calentamiento exacto toda la semana y variación solo
   entre bloques?
5. **¿Se retiran las piezas estáticas sembradas** una vez el motor está al mando,
   o conviven como fallback cuando el LLM declina? (El plan hermano
   `calentamientos-coach` las hace fundacionales; esta tesis las degrada a
   fallback).

---

## Resumen (10-12 líneas)

Hoy hay **dos mundos** que no se hablan: el generador de nado por IA tiene rampa,
priming, piso y variación de calentamiento que conocen la zona del main
(`warmup-proposals.ts`, `swim-generator.ts`); el plan solo saca una **pieza
estática del bloque** sin mirar la intensidad, y bici/carrera ni eso. La tesis
del coach —"aplicar el Swim Pro para variar los entrenamientos"— es **subir ese
motor al ensamblado del plan y generalizarlo a las 3 disciplinas**. Se implementa
en dos capas: (A) un `enforceRampToMainZone` **determinista** en
`effective-segments` que garantiza el puente a la zona del main como
**invariante** —barato, sin LLM, consistencia semanal gratis por ser función de
(familia,zona,nivel)—; y (B) el **motor por el hook `generateOnMiss`** (hoy OFF,
sin cablear) generando el contenido rico **una vez por bloque y cacheándolo**,
para no pagar el coste por sesión. La **consistencia semanal** se resuelve fijando
el patrón al bloque; el **nado varía** rotando `WARMUP_VARIANT_BRIEFS` dentro de
ese patrón estable. **Bici+carrera comparten** vía `discipline_id` nullable, un
cambio de esquema que **resuelve a la vez** el gap de `session_segments.discipline_id`
de los bricks (doble beneficio) frente a duplicar piezas que derivan. Fases: rampa
invariante (barata, recomendada primero) → motor por bloque en nado → esquema
multidisciplina → generador bici/carrera. Cinco decisiones abiertas para el coach.

**Doc:** `docs/specs/entrenos-complejos/arco-calentamientos.md`
