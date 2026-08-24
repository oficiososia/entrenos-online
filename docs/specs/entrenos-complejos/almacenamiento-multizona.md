# Almacenamiento de entrenos multi-zona — cómo se guarda hoy y qué se pierde

> [!IMPORTANT]
> **Su §7 está implementado entero, y su tabla de veredictos ya no describe el hoy.**
> Comprobado el 2026-08-24. Este documento es el diagnóstico de la víspera del arreglo:
>
> - **§7.1** `sessionZoneSplit` → `lib/workouts/session-zone-split.ts`.
> - **§7.2** el TID alimentado por el reparto y no por la zona del bloque →
>   `lib/coaching/analysis-queries.ts`.
> - **§7.3** «las rampas aportan 0 dosis» → **ya no**: `lib/workouts/progression.ts` suma la
>   dosis de la rampa, con la fracción de reparto declarada en `session-zone-split.ts`.
>
> Donde su tabla dice «APLANA» y «PIERDE INFO», hoy no aplana ni pierde. **Sí se respetó**
> su recomendación de no tocar `hardness.ts`.
>
> No caduca la medida que lo justificó: ρ 0,673 frente a 0,426 en las 25 sesiones mixtas
> sobre 163 escaleras, ni la decisión de herencia de zona del 2026-08-05.

> Estado: **ANÁLISIS** (2026-08-08). Solo lectura, cero código. Complementa
> `docs/specs/autoria-directa-entrenador/multizona-y-transiciones.md` (la
> investigación de diseño de 2026-08-03, que ya diagnosticó el caso A) y
> `docs/specs/entrenos-complejos/plan.md`.

## Resumen (8-12 líneas)

La zona vive en **tres capas** y con **granularidades distintas**: (1) la ESPINA
del catálogo (`workout_blocks.zone_id`) fija UNA zona por celda; (2) la
ESTRUCTURA interna (`workouts.structure` jsonb) sí lleva `target.zone` **por
paso** y `ramp_from`/`ramp_to` por rampa — es rica y fiel; (3) la CONTABILIDAD
persistida (`target_*`, `zone_volume_*` y el TID del plan) colapsa todo a la zona
titular. **Veredicto por tipo:** (i) una SESIÓN con actos de distinta zona
(warmup Z1 + main Z4 + cooldown Z1) está **bien resuelta** vía
`session_segments` + `effective-segments` — cada segmento apunta a su celda y el
TID los suma por separado; el warmup Z1 NO se cuenta como Z4. (ii) Un MAIN
intrínsecamente multi-zona (roto `Z3-Z5`, `30x50 Z3-Z4`, `prog Z2→Z4`, rampa
`Z3→Z5`) se guarda fielmente en la `structure` **pero se aplana río abajo**: la
medida, el `zone_volume` y el TID lo atribuyen a UNA sola zona (la máxima). La
información no se pierde en el JSON, se pierde en **todo lo que lee agregados**.
Las **rampas además son peores**: aportan cero dosis al modelo, así que ni
siquiera cuentan volumen. **Diagnóstico global: PARCIALMENTE CORRECTO** —
almacenamiento fiel, contabilidad aplanada.

---

## 1. Mapa: dónde vive la zona en cada capa

### Capa A — La ESPINA del catálogo (una zona por celda)

- `workout_blocks.zone_id smallint NOT NULL` → una fila del grid es
  `disciplina × zona × objetivo × nivel`. **Una celda = una zona.** La coordenada
  se resuelve en `lib/library/catalog-cell-core.ts:95` (`resolveCellIds`), donde
  `zone_code` es un escalar (`CellCoord.zone_code: string`).
- Consecuencia: cuando el coach escribe un roto `Z3-Z5` en una celda, esa celda
  ya tiene una zona fija por su coordenada. El texto multi-zona convive con una
  etiqueta mono-zona impuesta por la posición en el grid. Es literalmente lo que
  la memoria llama "el catálogo lo aplana": la coordenada fuerza UNA zona.

### Capa B — La ESTRUCTURA interna (multi-zona fiel, por paso)

`workouts.structure` / `workout_blocks.structure` (jsonb, `WorkoutStructure v1`,
`lib/workouts/structure.ts`) SÍ modela multi-zona con detalle:

- `Step.target.zone` es **por paso** (`structure.ts:59-69`, `153-179`). Un
  `4x(60"Z6 r=60"Z1 + 40"Z7)` guarda literalmente cada zona.
- Anidamiento recursivo (`repeat`/`children`) → un `100Z6-200Z4-100Z5` dentro de
  un `400` se representa como tres intervalos con tres zonas.
- Rampa: `Step.ramp_from` / `ramp_to` (`structure.ts:173-176`), tipo de paso
  `ramp` (`STEP_TYPES`, línea 141). El parser lo produce desde
  `progresivo PZ5 a PZ6` (`lib/workouts/parser.ts:178-187`).
- Progresivo solo-destino (`prog a Z8`, sin origen) NO es rampa: se guarda como
  modificador de texto, no medible (`parser.ts:190-204`).

**Esta capa es correcta y fiel.** El problema no está aquí.

### Capa C — La CONTABILIDAD persistida (aplana a la zona titular)

Aquí es donde el multi-zona muere:

- `workout_blocks.target_volume_meters` / `target_duration_seconds`: volumen
  TOTAL, sin eje de zona. Se derivan de `summarizeWorkload(structure)`
  (`catalog-cell-core.ts:53-61`, `deriveTargets`).
- `workout_blocks.zone_volume_seconds` / `zone_volume_meters`: "trabajo EN LA
  ZONA objetivo del block" (comentario en
  `supabase/migrations/20260803093000_comment_on_core_tables.sql:113-117`). Es un
  **escalar por celda** — el volumen en LA zona del block, no un mapa
  `zona→volumen`. El backfill que los sembró
  (`20260620160000_zone_volume_backfill.sql`) es una tabla plana
  `(disc, zone, obj, lvl) → (sec, met)`: un único número por celda.
- La MEDIDA de dureza (`lib/workouts/hardness.ts`) elige **una** zona objetivo:
  `inferTargetZone` = la de mayor intensidad presente (`hardness.ts:211-225`).
  Todo lo demás es "recuperación".

---

## 2. Qué pasa con la MEDIDA (`measureHardness`)

`measureHardness` (`hardness.ts:516`) mide un entreno CONTRA UNA sola zona:

- `inferTargetZone` toma la zona MÁS ALTA (`hardness.ts:211-225`). Un main
  `Z3-Z5` se mide como un entreno de Z5; los tramos Z3 caen a "recuperación".
- `DEFAULT_WORK_TOLERANCE = 0` (`hardness.ts:137`): **solo la zona exacta cuenta
  como trabajo**. Esto es una decisión **medida y validada** contra el orden real
  del coach (163 escaleras; la cabecera del fichero, `hardness.ts:110-136`, lo
  documenta): contar la zona adyacente como trabajo EMPEORA la reproducción del
  orden del coach (ρ 0,669 → 0,426 en las 25 mixtas). Es correcto **para lo que
  hardness mide** (ordenar peldaños dentro de una celda mono-zona), pero por
  diseño NO responde "¿cuánta carga en Z3 y cuánta en Z5?".
- `zone_volume` que emite (`zoneSeconds`) es **agregado a la zona objetivo**, no
  un mapa por zona (`hardness.ts:587-641`). No hay `Map<zona, segundos>`.

Sobre la herencia de zona de celda (decisión 2026-08-05, `canInheritZone`,
`hardness.ts:265-287`): un paso de TRABAJO sin etiqueta hereda la zona de la
celda SOLO si hay unanimidad. Justo por eso, en un main multi-zona **explícito**
(`b69` con `4x300…Z6` en celda Z5, las rotaciones `b155-164` de bici Z6) la
herencia se ABORTA — el guard detecta que el texto etiqueta zonas distintas y no
hereda nada. Es decir: el sistema ya SABE reconocer que un entreno es multi-zona;
simplemente su respuesta es "no mido con herencia", no "reparto por zona".

### El caso peor: las RAMPAS aportan CERO dosis

Una rampa `Z3→Z5` se guarda fiel en `ramp_from`/`ramp_to`, pero:

- `summarizeWorkload` (`progression.ts:286-289`): *"Las rampas no aportan
  distancia/duración propias en este modelo"* → `break`. Una rampa suma **0** a
  `total_distance_m`, `total_duration_s` y `total_reps`.
- `flatten` en hardness (`hardness.ts:406-411`) lee `s.duration_s`/`s.distance_m`
  de cada hoja; una rampa no los tiene → `amount <= 0` → se ignora (ni siquiera
  corta la racha salvo cruce de unidad).

Resultado: `target_volume_*` y `zone_volume_*` de un entreno con rampa
**infravaloran el volumen** (falta la rampa entera), y la dureza no la ve. La
`structure` es fiel; los agregados mienten.

---

## 3. Qué pasa en el PLAN / ANÁLISIS (el TID por zona)

El reparto por zona del panel de coaching vive en
`lib/coaching/analysis-queries.ts`. Su granularidad determina si el sistema
distingue los dos casos:

### (i) SESIÓN con actos de distinta zona → BIEN

`zoneDurationsOf(a)` (`analysis-queries.ts:94-116`): para una **sesión
compuesta**, itera `assignmentEffectiveSegments(a)` y emite UN par
`(zona, duración)` **por segmento**. Cada segmento lee `block.zone_code` (la zona
de la celda de ESE segmento) y su duración. Luego `flattenMicrocycles`
(`:277-286`) suma cada par a su banda (`zoneBand`, `:51-60`: Z1-2 low, Z3 mid,
Z4+ high).

→ Un warmup Z1 (segmento) + main Z4 (segmento) + cooldown Z1 (segmento) se cuenta
como **dos tramos low + un tramo high**. El calentamiento Z1 **NO** se cuenta
como Z4. **Correcto.** Y usa segmentos EFECTIVOS (`effective-segments.ts`), así
que si el coach sustituyó el calentamiento (`override_warmup_session_id`), el TID
lee la pieza nueva, no la de catálogo (`analysis-queries.ts:67-93`). Este es el
override que ya se implementó, y funciona.

### (ii) MAIN intrínsecamente multi-zona → APLANA

Pero el reparto opera a nivel de **bloque/segmento**, leyendo
`block.zone_code` — un ESCALAR. NO recorre la `structure` interna por paso.
Confirmación:

- Workout simple: `zoneDurationsOf` (`:108-116`) devuelve UN par con
  `block.zone_code` y `block.target_duration_seconds`. Todo el tiempo del bloque
  se atribuye a la zona del block.
- Sesión compuesta: cada segmento aporta UN par con la zona de su block. Un
  segmento cuyo main es `30x50 Z3-Z4` cuenta TODO su tiempo en la zona de su
  celda (una sola).

→ Un roto `Z3-Z5`, un `prog Z2→Z4` o un `30x50 Z3-Z4` que es **un solo bloque**
se atribuye ENTERO a una zona (la de la celda / la máxima). El TID NO ve las
zonas internas: `flatten()` de hardness sí las distingue, pero **el TID no llama
a hardness ni recorre la structure**; llama a `block.zone_code`. Este es
exactamente el hallazgo de `multizona-y-transiciones.md §2.C`: *"nada aguas abajo
lee la segunda zona"*.

**Respuesta directa a la pregunta del encargo:** si un entreno etiquetado Z4
lleva 500 m de Z1 de calentamiento:
- si el Z1 es un **segmento** aparte → el TID lo cuenta como Z1 (bien).
- si el Z1 está DENTRO de la `structure` del mismo bloque (un `interval` Z1 al
  principio del árbol) → el TID lo cuenta como Z4 (mal): solo mira
  `block.zone_code`. hardness sí lo trataría como recuperación (no como Z4), pero
  hardness no alimenta el TID.

---

## 4. Casos que rompen y el ESCALADO

| Caso | `structure` (capa B) | Medida / volumen | TID |
|---|---|---|---|
| Warmup Z1 + main Z4 + cooldown Z1 como **segmentos** | fiel | por segmento | **bien** (Z1+Z4+Z1) |
| Los mismos actos DENTRO de un solo bloque | fiel (pasos Z1/Z4) | mide contra Z4; Z1 = recuperación | **aplana** a la zona del block |
| Roto `Z3-Z5` / `30x50 Z3-Z4` | fiel (pasos con zona) | mide contra Z5/Z4; el resto recuperación | **aplana** a una zona |
| Progresivo `prog Z2→Z4` (rampa) | fiel (`ramp_from`/`ramp_to`) | **0 dosis** → infravalora volumen; dureza ciega | **aplana** + pierde volumen |
| `prog a Z8` (solo destino) | modificador de texto, no medible | no medible | zona del block |

### Escalado (rung-generator / resolver)

`lib/ai/rung-generator.ts` resuelve el problema inverso ("dame un peldaño de esta
celda con esta dureza"): BUSCA en el catálogo o GENERA con LLM y **mide** el
candidato con `measureHardness` contra la zona de la celda (una sola). No
"escala el primer repeat": genera de cero y verifica dureza + volumen + ley dura
(`rung-generator.ts:12-48`). Como mide con la zona única de la celda, un
candidato multi-zona se juzgaría contra su zona máxima igual que todo lo demás.
El escalado de zona propiamente dicho (`shiftTargetZone`, `progression.ts:172-189`)
SÍ desplaza `target`, `ramp_from` y `ramp_to` a la vez — es decir, propagar un
nivel a otra zona respeta la forma multi-zona de la `structure`. **El escalado no
es el punto de rotura**; la contabilidad sí.

---

## 5. Veredicto por tipo de caso

| Caso | Almacenamiento (structure) | Contabilidad (medida/TID/volumen) | Veredicto |
|---|---|---|---|
| Sesión con actos de distinta zona (warmup/main/cooldown) **como segmentos** | fiel | correcto (por segmento efectivo) | **CORRECTO** |
| Actos de distinta zona dentro de UN bloque | fiel | aplana (TID lee `block.zone_code`) | **APLANA** |
| Main multi-zona (roto, `Zx-Zy`, alternancia por rep) | fiel | aplana a la zona máxima | **APLANA** |
| Progresivo / rampa (`prog Zx→Zy`) | fiel (`ramp_from`/`to`) | aplana + **PIERDE VOLUMEN** (rampa = 0 dosis) | **PIERDE INFO** |

## 6. Qué se pierde exactamente y dónde duele

1. **MEDIDA (dureza):** por diseño y validado, mide contra UNA zona. No es un bug
   para su propósito (ordenar la escalera), pero significa que no existe una
   segunda función "carga en cada zona". Duele si se quiere responder "¿cuánto
   estímulo Z6 y cuánto Z7?" en un mixto.
2. **VOLUMEN por zona:** `zone_volume_*` es un escalar por celda, no un mapa. Un
   main multi-zona guarda el volumen en su zona titular; la otra zona no tiene
   dónde vivir. Las **rampas ni siquiera suman al total** (0 dosis).
3. **TID / polarización del plan:** `analysis-queries.ts` reparte por
   `block.zone_code` (escalar por segmento), no por la `structure` interna. Un
   main multi-zona dentro de un solo bloque contamina la banda de la zona
   máxima con tiempo que era de otra zona. Duele en el aviso de polarización y en
   la banda `low/mid/high`.
4. **Lo que NO se pierde:** la `structure` jsonb es fiel en todos los casos
   (salvo `prog`-solo-destino, que es texto libre a propósito). El render, el
   export a TrainingPeaks y el `.zwo` recorren la structure paso a paso, así que
   **lo que el atleta ve y ejecuta es correcto**. El agujero es analítico.

## 7. Recomendación

**No tocar `hardness.ts` ni el modelo de `structure`** (ambos correctos para su
propósito). El arreglo es de CONTABILIDAD y ya está diseñado en
`multizona-y-transiciones.md §4`:

1. **`sessionZoneSplit(session) → Map<zona, segundos>`** — función NUEVA de
   agregación: para segmentos, suma por `block.zone_code`; para un `structure`,
   recorre los pasos con la lógica de `flatten()` (que YA distingue la zona de
   cada paso) y reparte el tiempo/volumen por zona interna. Esto cierra a la vez
   el caso (ii) — main multi-zona dentro de un bloque — que hoy `zoneDurationsOf`
   aplana. Es agregación pura, cero migración.
2. **Alimentar el TID (`analysis-queries.ts`) de `sessionZoneSplit`** en lugar de
   `block.zone_code`, para que la banda `low/mid/high` vea las zonas reales.
3. **Rampas:** decidir una convención de dosis (p. ej. repartir la duración de la
   rampa mitad y mitad entre `ramp_from` y `ramp_to`, o al punto medio) para que
   `summarizeWorkload` deje de emitir 0 — hoy infravaloran el volumen total del
   entreno, que es un bug silencioso más allá del multi-zona.
4. **Etiqueta de sesión:** cuando una sesión/main tiene ≥2 zonas, mostrar el
   CONJUNTO (`Z3-Z5`), no la máxima — el propio coach titula así.

Prioridad: (1)+(2) son el 80% del valor sin migración; (3) es un bug de volumen
independiente que conviene arreglar aunque no se toque el multi-zona.

---

## Anexo — ficheros y líneas clave

- `lib/workouts/structure.ts:59-69, 153-179` — `target.zone` por paso,
  `ramp_from`/`ramp_to`.
- `lib/workouts/hardness.ts:137` (`DEFAULT_WORK_TOLERANCE=0`), `:211-225`
  (`inferTargetZone` = zona máxima), `:265-287` (`canInheritZone`),
  `:516-641` (`measureHardness` agrega a una zona).
- `lib/workouts/progression.ts:286-289` — rampa aporta 0 dosis.
- `lib/library/catalog-cell-core.ts:95` (`resolveCellIds`, `zone_code` escalar),
  `:53-61` (`deriveTargets` desde volumen total).
- `lib/coaching/analysis-queries.ts:94-116` (`zoneDurationsOf` por
  `block.zone_code`), `:277-286` (suma a bandas), `:51-60` (`zoneBand`).
- `lib/workouts/effective-segments.ts` + `assignment-segments.ts` — override de
  warmup/cooldown (el caso (i) bien resuelto).
- `supabase/migrations/20260620160000_zone_volume_backfill.sql` — `zone_volume_*`
  como escalar por celda.
- `supabase/migrations/20260803093000_comment_on_core_tables.sql:107-117` —
  `structure` = semilla; `zone_volume_*` = trabajo en LA zona del block.
- `docs/specs/autoria-directa-entrenador/multizona-y-transiciones.md` — la
  investigación previa (2026-08-03) que ya diagnosticó el caso A y propuso
  `sessionZoneSplit`.
