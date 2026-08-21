# Spec técnica — Familia de entrenos: propagación viva en niveles × peldaños

> ## ⚠️ AVISO 2026-08-21 — dice «PROPUESTA» y está IMPLEMENTADO, con una deuda
>
> Comprobado: `workout_families.scaling_rule`, `propagateFamily`,
> `resolveOrCreateFamily`, `setCatalogLadder`, `createPiece` y los cierres
> `level_locked` / `peldano_locked` existen y funcionan.
>
> **La deuda que la spec da por hecha y no se hizo:** `resolveBlockFor`
> (`lib/library/block-resolver.ts`) sigue leyendo la regla de
> `workout_blocks.progression_rules`, no de la familia. Existe `resolveWithRule`, que
> recibe la regla por parámetro, pero `resolveBlockFor` no se migró — y
> `progression_rules` se sigue escribiendo desde cinco sitios de `app/(app)/library/`.
> Es decir: el «modelo único, sin legacy» del §3.2 todavía tiene legacy.


## Domain: `library/catalog`
## Change Name: `familia-propagacion-niveles`
## Document Version: 1.1.0
## Estado: PROPUESTA (modelo ya decidido — esta spec lo formaliza, no lo re-litiga)

> **Cambios v1.1.0 (decisiones cerradas por el coach):** la **familia ES el motor de
> progresión** — la regla de escalado vive canónicamente en `workout_families.scaling_rule`
> y `workout_blocks.progression_rules` queda **retirada** como fuente de verdad (§3.2, §5,
> §10). Una familia **siempre materializa los 10 niveles** (N1–N10); no hay familias
> parciales (§2, §4). Identidad (name/notes) vive en la familia/N10 (§3.3). `workout_variations`
> es **caché derivada pura** (§3.1, §10). Lock = nivel + peldaño (sin lock por campo, §2.1, §10).

> **Restricción de implementación (AGENTS.md)**: este repo usa un Next.js modificado
> con breaking changes respecto al training data. Antes de escribir cualquier código
> de esta spec, consulta la guía relevante en `node_modules/next/dist/docs/`
> (Server Actions, `'use cache'`/`cacheTag`/`cacheLife`, `updateTag`/`revalidatePath`).
> Esta spec NO incluye código de implementación; solo contratos y diseño.

---

## 1. Resumen y objetivo

### El problema

Hoy el catálogo se rellena **celda a celda, por nivel**. Cada coordenada
`(disciplina × zona × objetivo × nivel)` es una fila **independiente** de
`workout_blocks` (con su `UNIQUE(discipline_id, zone_id, objective_id, level_id)` —
confirmado por el `onConflict` en `lib/library/catalog-cell-core.ts:198`). **No hay
ningún vínculo entre los 10 niveles de un mismo entreno lógico**: el coach escribe
el N1, el N2, … el N10 a mano (o con "Rellenar ↓" que copia el texto idéntico sin
mantener ningún enlace: `components/library/catalog-sheet.tsx:467-487`).

Consecuencia: editar un entreno significa re-tocar 10 celdas; mantener coherencia
entre niveles es manual y se desincroniza.

### El modelo nuevo (decidido)

Una **familia** es el mismo entreno lógico a través de sus 10 versiones de nivel
(N1–N10). Una familia **siempre materializa los 10 niveles** — no existen familias
parciales (decisión cerrada, §10). **N10 es la única fuente de verdad (canónica)** y,
tras el rediseño, la **fila superior** del catálogo. El coach edita **solo N10**; los
otros 9 niveles se **derivan y re-escalan en vivo**. Hay dos ejes ortogonales:

| Eje | Qué cambia | Dato canónico | Quién lo mueve |
|---|---|---|---|
| **Niveles N1–N10** | Dificultad del atleta (magnitud) | familia, ancla en N10 | propagación viva (esta spec) |
| **Peldaños / escalones** | Estructura (fraccionado→continuo) | `workouts.variation_index` | el motor micro (`peldano-selection.ts`) — **NO se toca** |

**Propagación viva en AMBOS ejes**: editar / añadir / reordenar un peldaño en N10
re-deriva y re-escala los 10 niveles automáticamente. El enlace es **vivo**, no una
copia única.

**Overrides**: una celda concreta (un nivel, o un peldaño concreto) puede fijarse a
mano → se **bloquea** y deja de seguir a N10. La propagación respeta los locks.

### La familia ES el motor de progresión (decisión cerrada)

La regla de escalado N10→NL **vive canónicamente en la familia**
(`workout_families.scaling_rule`), no en cada block. `workout_blocks.progression_rules`
**queda retirada como fuente de verdad** (modelo único, sin legacy — directriz del coach).
De `resolveBlockFor` se reutiliza **solo la MATEMÁTICA de resolución** (aplicar un factor por
nivel a la estructura); se refactoriza para que su **entrada de regla provenga de la familia**,
no de `workout_blocks.progression_rules`. Esto cierra el conflicto que `docs/bloque-motor-progresion-diseno.md`
§8 ya anticipaba (deprecar `progression_rules`/`variation-cache` como primitivas sueltas):
la familia es ahora el hogar de la progresión por nivel (§3.2, §5, §10).

### Qué se reutiliza (no se reinventa)

- `lib/library/block-resolver.ts` → **la matemática** de `resolveBlockFor(block, levelN, weekInMeso)`
  (`block-resolver.ts:86`, puro). Se refactoriza para tomar la regla **de la familia**
  (parámetro `ProgressionRules` derivado de `scaling_rule`) en lugar de leer
  `block.progression_rules`. La lógica de aplicación (`applyValueToStructure` y helpers,
  `block-resolver.ts:168-279`) no cambia.
- `lib/library/variation-cache.ts` → `generateAllVariations(blockId)` (server-only), como
  **caché derivada pura** regenerada en cada save de N10 (§3.1). NO es segunda fuente de verdad.
- `lib/library/find-similar-blocks.ts` → similitud para la migración retroactiva.
- `lib/orchestrator/peldano-selection.ts` → `selectPeldano` / `SelectionCriteria`,
  intacto: keya por `variation_index` y por `(level_n, zone_volume, structure)`.

---

## 2. Modelo conceptual

### 2.1 Definiciones

- **Familia (`family`)**: conjunto de **exactamente 10** `workout_blocks` (N1–N10) que
  comparten `(discipline_id, zone_id, objective_id)` y representan el mismo entreno lógico a
  distintos niveles. Tiene exactamente **un ancla canónica = el block de N10**. Una familia
  **siempre** se materializa con sus 10 niveles; no hay familias parciales (decisión cerrada, §10).
- **Canónico (N10)**: el block `level_id = (athlete_levels.n = 10)` de la familia. Es
  la **fuente de verdad**: su estructura, su lista de peldaños (`workouts`) y el
  **orden** de esos peldaños (`variation_index`) definen la familia entera.
- **Derivado (N1–N9)**: cada uno de los otros 9 blocks. Su contenido (peldaños +
  estructura + targets) se **computa** desde el canónico aplicando la regla de
  escalado por nivel (§5). No se edita a mano salvo override.
- **Peldaño**: una fila `workouts` del block, ordenada por `variation_index`
  (idx 1 = más fraccionado … idx N = más continuo). El **conjunto y orden** de
  peldaños es canónico en N10; cada nivel derivado tiene el **mismo número de
  peldaños en el mismo orden**, con valores re-escalados.
- **Override / lock**: marca en una unidad derivada (un block-nivel completo, o un
  peldaño concreto) que la desconecta de la propagación. Una vez locked, N10 deja
  de pisarla. **Granularidad = nivel (`level_locked`) + peldaño (`peldano_locked`)
  solamente** — no hay lock por campo (decisión cerrada, default revisable, §10).

### 2.2 Canónico vs derivado — invariante

```
Familia F = { N10 (canónico) , N9..N1 (derivados) }
  N10.workouts = [p1, p2, …, pK]   (orden por variation_index, canónico)
  Para cada nivel L en 1..9 NO locked:
     NL.workouts[i] = scale( N10.workouts[i] , reglaEscalado(zona, metodología, fase, L) )
     NL.workouts[i].variation_index == N10.workouts[i].variation_index   (orden preservado)
  Para cada unidad locked (NL completo o NL.workouts[i]):
     se conserva tal cual; la propagación la SALTA.
```

La propagación es **idempotente**: re-ejecutarla sobre una familia no-modificada no
cambia nada (igual que `generateAllVariations` ya es idempotente vía upsert —
`variation-cache.ts:124-136`).

---

## 3. Modelo de datos

### 3.1 Estado actual (exacto, con líneas)

**`workout_blocks`** (`lib/database.types.ts:1874-1937`):
```
id: number (serial, id?: never)         owner_user_id: string | null
discipline_id: number                   objective_id: number
zone_id: number                         level_id: number
name: string | null                     notes: string | null
structure: Json | null                  target_duration_seconds: number | null
target_volume_meters: number | null     zone_volume_meters: number | null
zone_volume_seconds: number | null      estimated_tss: number | null
progression_rules: Json | null          progression_proposal_source: string | null
progression_rules_accepted_at: string | null
```
> **`progression_rules` queda DEPRECADA como fuente de verdad** (decisión cerrada, §3.2/§5/§10).
> La regla de escalado canónica pasa a `workout_families.scaling_rule`. La columna se conserva
> físicamente para retro-compat y para el backfill (rellena `scaling_rule` desde
> `progression_rules` donde exista), pero **nada nuevo la lee como fuente**.
```
default_warmup_session_id / default_cooldown_session_id: string | null
```
- Unicidad: `UNIQUE(discipline_id, zone_id, objective_id, level_id)` (vía
  `onConflict` en `catalog-cell-core.ts:198, 276, 370`).
- FKs: `discipline_id`→`disciplines`, `zone_id`→`zones`, `objective_id`→`objectives`,
  `level_id`→`athlete_levels` (`database.types.ts:1938-1981`).

**`workouts`** (`database.types.ts:2182-2226`): los **peldaños**.
```
id: number (serial)        block_id: number (FK→workout_blocks)
description: string        variation_index: number
structure: Json | null     structure_status: string (default)
created_at: string
```
- Existencia chequeada por `(block_id, variation_index)` → implica
  `UNIQUE(block_id, variation_index)` (`catalog-cell-core.ts:148-151`).

**`workout_variations`** (`database.types.ts:2134-2180`): **caché derivada pura**
`(block_id, level_n, week_in_meso) → structure`. La escribe `generateAllVariations`;
hoy **se escribe pero casi no se lee** salvo el contador en
`blocks/[blockId]/page.tsx:156-159`. Unicidad `(block_id, level_n, week_in_meso)`
(`variation-cache.ts:127`). **Decisión cerrada (§10):** se mantiene como **salida**
del motor de familia — se **regenera en cada save de N10**, nunca es una segunda fuente
de verdad. Por eso no viola "sin legacy": es un output, no un origen.

**`athlete_levels`** (`database.types.ts:612-626`): `{ id, n }`, n = 1..10.

**`athlete_discipline_levels`** (`database.types.ts:451-493`): nivel del atleta por
disciplina — `(athlete_id, discipline_id, level_id)`. **No se toca**.

**`workout_assignments`** (`database.types.ts:1778-1872`): referencia `workout_id`
(FK→`workouts`, no a block ni a level). **No se toca** — ver §3.5.

### 3.2 Decisión de diseño: dónde vive `family_id`

**Decisión: nueva tabla `workout_families` + columnas `family_id` + flags en
`workout_blocks`.** Justificación:

1. La familia es una entidad de primera clase (tiene ancla, **regla de escalado
   canónica**, identidad/metadatos, metadatos de migración). Una tabla lo modela limpio
   y permite un único punto de verdad para "qué block es el canónico" **y para la regla de
   progresión por nivel** (que deja de vivir suelta en `workout_blocks.progression_rules`).
2. Mantiene `workout_blocks` retro-compatible: las 6 queries existentes que leen
   `workout_blocks` siguen funcionando sin join obligatorio (`family_id` es
   nullable durante la transición).
3. Evita inventar un "anchor flag" booleano suelto que habría que mantener consistente
   por trigger; el ancla es una FK explícita `canonical_block_id`.

#### Esquema propuesto (aditivo, no destructivo)

```sql
-- 1. Tabla familia
CREATE TABLE workout_families (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  discipline_id      int  NOT NULL REFERENCES disciplines(id),
  zone_id            int  NOT NULL REFERENCES zones(id),
  objective_id       int  NOT NULL REFERENCES objectives(id),
  owner_user_id      uuid REFERENCES auth.users(id),         -- NULL = seed canónico
  canonical_block_id int  REFERENCES workout_blocks(id) ON DELETE SET NULL,
  -- Identidad de la familia. name/notes viven AQUÍ (y/o en el N10 canónico);
  -- los derivados N1–N9 NO llevan nombre propio (decisión cerrada §3.3, §10).
  name               text,
  notes              text,
  -- Regla de escalado CANÓNICA de la familia (fuente de verdad, §5).
  -- NULL → usa el default determinista por (zona × metodología × fase).
  -- Reemplaza a workout_blocks.progression_rules como origen de la progresión por nivel.
  scaling_rule       jsonb,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  -- Una familia por coordenada (zona × objetivo) y owner.
  UNIQUE (discipline_id, zone_id, objective_id, owner_user_id)
);

-- 2. Vínculo block → familia + flags de override
ALTER TABLE workout_blocks
  ADD COLUMN family_id     uuid REFERENCES workout_families(id) ON DELETE SET NULL,
  -- TRUE = este nivel está fijado a mano y la propagación NO lo pisa.
  ADD COLUMN level_locked  boolean NOT NULL DEFAULT false,
  -- Procedencia del contenido de este nivel.
  ADD COLUMN derived_from_canonical_at timestamptz;  -- última vez que se re-derivó

CREATE INDEX idx_workout_blocks_family ON workout_blocks(family_id);

-- 3. Lock por peldaño (granularidad fina del override)
ALTER TABLE workouts
  ADD COLUMN peldano_locked boolean NOT NULL DEFAULT false;
```

**Notas:**
- `canonical_block_id` apunta al N10. La regla "N10 = ancla" se valida en el
  motor de propagación (§4), no por trigger, para mantener la lógica testeable en TS.
- `scaling_rule jsonb` reutiliza la **forma** de `ProgressionRules`
  (`block-resolver.ts:38-44`) — es la **fuente canónica** de la progresión por nivel de
  la familia (§5). El campo es opcional; si es NULL corre el default determinista.
  La matemática de aplicación es la de `resolveBlockFor`, refactorizada para tomar esta
  regla como entrada (en vez de `workout_blocks.progression_rules`).
- `name`/`notes` en la familia: la **identidad** del entreno lógico vive aquí (espejada en
  el N10 canónico). Los derivados N1–N9 **no** llevan nombre/identidad propios; la
  propagación no crea divergencia de nombre por nivel salvo que el nivel esté locked (§3.3).
- **Migración / backfill:** una migración aditiva rellena `scaling_rule` desde
  `workout_blocks.progression_rules` del N10 (o nivel más alto) donde exista, de modo que
  retirar `progression_rules` como fuente no pierde reglas ya creadas.
- **No** se añade nada a `workout_assignments` ni a `workouts.variation_index`.

### 3.3 Cómo se relacionan los 9 derivados con N10

Vía `workout_families.canonical_block_id` (= el N10) y `workout_blocks.family_id`.
Los 9 derivados comparten `family_id`; su `level_id` los distingue. La propagación
(§4) lee el canónico, computa cada nivel y hace **upsert** en el block-nivel
correspondiente (creándolo si no existe) salvo `level_locked = true`.

**Identidad en la familia (decisión cerrada, default revisable, §10):** `name`/`notes`
/identidad pertenecen a la familia y a su N10 canónico. Los blocks derivados N1–N9 **no**
portan nombre independiente; la propagación **no** genera divergencia de nombre por nivel
(salvo que el nivel esté locked/overridden, en cuyo caso conserva lo que tuviera). En la UI
los derivados muestran el nombre de la familia, no uno propio editable.

### 3.4 Cómo se almacenan los peldaños y su orden, canónico y derivado

- **Canónico**: `workouts` del N10, `ORDER BY variation_index`. El **orden** ES
  `variation_index` (idx 1 fraccionado → idx N continuo). Reordenar en N10 = reescribir
  los `variation_index` (§4.3).
- **Derivado**: cada nivel tiene `workouts` con los **mismos `variation_index`** que el
  canónico (mismo número, mismo orden), pero `description` / `structure` / targets
  re-escalados. Si un peldaño concreto tiene `peldano_locked = true`, se conserva.

`CatalogSheetRow.peldanos` (`lib/library/queries.ts:570-571, 616-621`) ya expone
`Array<{ idx, text }>` ordenado por `variation_index` — la UI no cambia de forma,
solo de origen (lee del canónico para los derivados; ver §6).

### 3.5 `workout_assignments` y `peldano-selection` siguen igual

- `workout_assignments.workout_id` → `workouts.id` (`database.types.ts:1865-1871`).
  Como cada nivel sigue teniendo sus propias filas `workouts` (derivadas pero reales),
  el calendario apunta a un `workout_id` válido como hoy. **Sin cambios**.
- `selectPeldano(candidates, criteria)` (`peldano-selection.ts:138-174`) recibe
  candidatos ya filtrados por familia/nivel y elige por `level_n` +
  `continuityTarget` + volumen + `previousVariationIndex`. Sigue keyando por
  `variation_index` y `zone_volume_*`, que conservamos. **Sin cambios**.
- El micro-pipeline que enriquece candidatos seguirá leyendo `workouts` por
  `(discipline, zone, objective, level)`. Como la propagación garantiza que cada
  nivel derivado **tiene** sus `workouts`, los candidatos no se vacían.

---

## 4. Motor de propagación

### 4.1 Contrato (nueva orquestación)

Nueva función server-only, p.ej. `lib/library/propagate-family.ts`:

```ts
export async function propagateFamily(
  familyId: string,
  opts?: { onlyLevels?: number[] }   // por defecto: SIEMPRE 1..9 (N10 nunca se deriva)
): Promise<{ ok: true; levelsWritten: number } | { ok: false; error: string }>
```

**Cuándo corre:** en el **save de N10** (cualquier mutación de la celda/peldaños del
canónico) — ver §4.4. También invocable manualmente ("Re-sincronizar familia") y
desde la migración retroactiva.

### 4.2 Algoritmo (deriva todos los niveles desde N10)

```
1. Cargar la familia y su canonical_block_id (N10) con sus workouts (peldaños),
   ordenados por variation_index. Este es el patrón canónico.
2. Resolver la regla de escalado efectiva (la regla vive en la FAMILIA, §5):
     family.scaling_rule  ??  defaultScalingRule(zone, methodology, phase)   (§5)
3. Para CADA nivel L en 1..9 (la familia SIEMPRE materializa los 10; `onlyLevels` solo
   restringe un re-cómputo parcial, nunca deja una familia con menos de 10 niveles):
   a. Si existe el block-nivel y level_locked = true → SALTAR (override de nivel).
   b. Si no existe el block-nivel → crearlo (upsert workout_blocks con la coord
      discipline_id,zone_id,objective_id,level_id=(n=L), family_id, owner del canónico).
      Como la familia es siempre completa, este paso garantiza los 10 niveles.
   c. Para cada peldaño canónico pK (variation_index = vK):
        - Si el peldaño-nivel correspondiente (block-nivel L, variation_index vK)
          existe y peldano_locked = true → SALTAR (override de peldaño).
        - Si no: computar la estructura/targets escalados para (L, vK) y upsert en
          `workouts` por (block_id_L, variation_index = vK). Reutiliza la **matemática**
          de `resolveBlockFor` (refactorizada para tomar la regla de la familia como
          entrada) para aplicar el factor de nivel a la estructura.
   d. Eliminar peldaños-nivel cuyo variation_index ya NO existe en el canónico
      (salvo locked) → mantiene el conjunto de peldaños alineado tras un borrado en N10.
   e. Recalcular target_duration_seconds / target_volume_meters del block-nivel L
      (vía summarizeWorkload sobre el peldaño base, igual que catalog-cell-core).
   f. Set derived_from_canonical_at = now().
4. Regenerar la caché de variaciones de cada nivel tocado con
   generateAllVariations(blockId) — idempotente (variation-cache.ts).
```

**Reutilización exacta:**
- La **matemática** de `resolveBlockFor(blockToResolve, levelN, week)` (`block-resolver.ts:86`)
  ya escala una estructura para un nivel: la usamos para el paso 3c (con `week=1` o la semana
  base, ya que la progresión semanal es del motor, no de la familia). **Refactor requerido:**
  la regla deja de leerse de `block.progression_rules`; se pasa como argumento derivado de
  `family.scaling_rule` (o del default determinista). Una firma posible:
  `resolveBlockFor(structure, levelN, week, rule)`, conservando intactos `applyValueToStructure`
  y los helpers (`block-resolver.ts:168-279`). Standalone `progression_rules` ya no es la entrada.
- `summarizeWorkload` (vía `parseCell`/`deriveTargets` en `catalog-cell-core.ts:51-84`)
  para recomputar targets — preferible **reutilizar `setLadderCore`/`writeBaseVariation`**
  (`catalog-cell-core.ts:137-165, 346-393`) como capa de escritura para no duplicar el
  parse→targets→upsert. La propagación puede construir `PeldanoInput[]` escalados y
  delegar la escritura a `setLadderCore` por cada nivel derivado.

### 4.3 Semántica de reordenar / añadir / borrar peldaños en N10

- **Añadir peldaño en N10**: nuevo `variation_index` (siguiente disponible). La
  propagación crea el peldaño correspondiente en cada nivel no-locked.
- **Reordenar en N10**: la UI reescribe los `variation_index` del canónico
  (el `PeldanosEditor` actual ya maneja `peldano` como índice editable —
  `catalog-sheet.tsx:1351-1517`; falta drag-reorder, §6). La propagación reescribe
  los `variation_index` derivados para **espejar** el nuevo orden. Como
  `peldano-selection` climba por `variation_index`, el orden importa y debe quedar
  idéntico canónico↔derivado.
- **Borrar peldaño en N10**: paso 3d elimina ese `variation_index` en los derivados
  no-locked.

> ⚠️ Reordenar con peldaños locked en derivados es un caso borde (§8): si N10 mueve
> el orden pero un derivado tiene `peldano_locked`, el lock gana y se marca conflicto.

### 4.4 Disparo en el save de N10 (wiring en las server actions)

Las actions de escritura del catálogo viven en
`app/(app)/library/catalog-cell-actions.ts` y delegan al core
(`catalog-cell-core.ts`). Se extiende el **patrón fino** existente (validar → auth →
core → revalidate) con un paso de propagación cuando la celda escrita es el **N10**
de una familia:

- `upsertCatalogCell` / `setCatalogLadder` (`catalog-cell-actions.ts:110-189`): tras
  el core OK, si `coord.level_n === 10` → resolver/crear la familia, set
  `canonical_block_id`, y llamar `propagateFamily(familyId)` **antes** del `bustCache`.
- Si la celda escrita NO es N10 (edición directa de un derivado) → marcar
  `level_locked = true` (o `peldano_locked` en el peldaño) en lugar de propagar: editar
  a mano un derivado lo convierte en override (§2.1).

`bustCache(userId)` (`catalog-cell-actions.ts:105-108`) ya invalida
`library:blocks:${userId}` + `revalidatePath("/library","page")`; cubre los 10 niveles
porque el tag es por-usuario, no por-block.

---

## 5. Regla de escalado

### 5.1 Default determinista (zona × metodología × fase)

El escalado N10→NL es **determinista por defecto**: un factor (o base+incremento por
nivel) que reduce magnitud al bajar de nivel. La forma reutiliza
`ProgressionRules.by_level` (`block-resolver.ts:38-44`): `{ base, increment }` por
nivel + `dimension: "reps" | "duration_s" | "distance_m"`. El default se calcula a
partir de:
- **Zona**: zonas de calidad (Z4–Z8) escalan distinto que aeróbicas.
- **Metodología**: del coach (`training_methodologies`, migración
  `20260603150000`); afecta cuánto comprime entre niveles.
- **Fase**: el factor base de fase del motor (documentado en
  `docs/bloque-motor-progresion-diseno.md` §7) puede informar el rango.

La función `defaultScalingRule(zone, methodology, phase)` es **pura** y vive junto al
resolver para ser testeable sin DB. Produce un `ProgressionRules`-compatible que la
**matemática** de `resolveBlockFor` aplica — pero la regla efectiva proviene de la
**familia** (`family.scaling_rule ?? defaultScalingRule(...)`), nunca de
`workout_blocks.progression_rules`.

### 5.2 Propuesta IA opcional

`POST /api/ai/propose-progression` (`app/api/ai/propose-progression/route.ts`) ya
existe y propone una regla con la **forma** `ProgressionRules` usando `findSimilarBlocks`
como few-shot. Se reutiliza como **propuesta opcional**: el coach puede pedir a la IA una
regla de escalado para la familia; al aceptarla se guarda en `workout_families.scaling_rule`
(**no** en `workout_blocks.progression_rules`, que está retirada como fuente — §5.3) y
dispara `propagateFamily`. El default determinista (§5.1) es lo que corre si el coach no
pide IA. El route no cambia de contrato; solo cambia el **destino** de guardado (lo decide
la action).

### 5.3 La familia ES el motor de progresión — `progression_rules` retirada (RESUELTO)

**Decisión cerrada (§10):** la **fuente canónica** de la progresión por nivel es
`workout_families.scaling_rule`. `workout_blocks.progression_rules` queda **retirada como
fuente de verdad** — se conserva físicamente solo para retro-compat / backfill, pero ningún
camino nuevo la lee como origen. En la propagación la regla efectiva es siempre
`family.scaling_rule ?? defaultScalingRule(...)`.

De `resolveBlockFor` se reutiliza **solo la matemática de aplicación**, refactorizada para
recibir la regla **como argumento** (derivado de la familia) en lugar de leer
`block.progression_rules`. Es decir: la familia es el nuevo hogar de la progresión por nivel,
y el motor de aplicación (la mate de `resolveBlockFor`) se conserva pero ya no se alimenta de
la columna por-block.

> **Conflicto con `docs/bloque-motor-progresion-diseno.md` §8 — RESUELTO.** Aquel doc
> planeaba **deprecar** `progression_rules`/`variation-cache` como primitivas sueltas. Esta
> spec lo cierra del mismo modo: `progression_rules` standalone queda retirada como fuente,
> la regla vive en la familia, y `variation_index`/`variation-cache` quedan como **caché
> derivada pura** (§3.1). Se reutiliza únicamente la *matemática* del resolver, no la columna.
> Satisface la directriz del coach "modelo único, sin legacy".

---

## 6. Cambios de UI (catálogo)

Fichero: `components/library/catalog-sheet.tsx` (la "Hoja del catálogo").

Estado actual: filas = niveles `SCAFFOLD_LEVELS` (N1..N10, de arriba a abajo,
`catalog-sheet.tsx:834`), columnas = zona × objetivo. Cada celda se edita
inline (`SingleCellEditor` / `PeldanosEditor`, `catalog-sheet.tsx:1148-1517`). Ya
existe lógica especial N10: en N10 se ofrece "Generar N1–N9 con IA"
(`catalog-sheet.tsx:1300-1311`).

Cambios:

1. **N10 arriba**: invertir el orden visual de filas para que N10 sea la fila
   superior (cambio en cómo se itera `SCAFFOLD_LEVELS` al render — `catalog-sheet.tsx:834`).
   La coordenada lógica no cambia, solo la presentación.
2. **Edición solo en N10**: el editor completo (peldaños, reordenar, regla de
   escalado, **nombre/notas de la familia**) se ofrece en la celda canónica. La identidad
   (name/notes) es de la familia/N10; los derivados N1–N9 muestran ese nombre, no uno
   propio editable (§3.3). En N1–N9 la edición directa NO es el camino primario: abre un
   editor "este nivel sigue a N10 — ¿desvincular para editar?" que, si se acepta, set
   `level_locked` (override).
3. **Derivados en estado "auto" (atenuado)**: celdas N1–N9 no-locked se renderizan
   con tinte atenuado + badge "auto" indicando que derivan del canónico. Las locked
   muestran badge "fijado" (override) y son plenamente editables. Reusa el patrón de
   `bandTint` / clases condicionales (`catalog-sheet.tsx:1014-1020`).
4. **Affordance de override**: en una celda derivada, un control "Fijar / Desvincular"
   togglea `level_locked`. En el `PeldanosEditor`, un toggle por fila para
   `peldano_locked`.
5. **Reordenar peldaños en N10**: añadir drag-reorder (o subir/bajar) al
   `PeldanosEditor` (`catalog-sheet.tsx:1351-1517`) que reescribe `variation_index`
   y, al guardar, dispara `propagateFamily`. Hoy el editor permite editar texto y
   añadir filas pero no reordenar (`addRow` en `catalog-sheet.tsx:1368-1373`).
6. **Feedback de propagación**: tras guardar N10, toast "Familia re-sincronizada · N
   niveles" y `router.refresh()` (ya hay `router.refresh()` en cada save).

Conceptualmente alineado con los mockups acordados (N10 protagonista arriba, niveles
derivados atenuados, override explícito).

---

## 7. Migración retroactiva

Objetivo: agrupar los `workout_blocks` ya escritos a mano (por nivel, sin familia) en
familias, fijando `family_id` y `canonical_block_id`.

### 7.1 Algoritmo de clustering

Reutiliza `find-similar-blocks.ts` (`findSimilarBlocks`) — su scoring ya hace
discipline (filtro duro) + same-zone (+2) + tags compartidos (+1)
(`find-similar-blocks.ts:85-86, 211-233`). Adaptación para clustering:

```
Para cada disciplina:
  1. Agrupar candidatos por (discipline_id, zone_id, objective_id) — la clave natural
     de familia. La mayoría de familias caen aquí directamente porque esa terna +
     level_id ya es la unicidad de workout_blocks.
  2. Dentro de cada grupo, ordenar por level_id (n). El N10 (o el nivel más alto
     presente) es el candidato a canónico.
  3. Para grupos ambiguos (varios blocks al mismo nivel, o estructuras divergentes),
     usar findSimilarBlocks / similitud de `structure` (discipline + zone + objective +
     forma de la estructura) para confirmar que pertenecen a la misma familia lógica.
  4. Crear una workout_families por grupo confirmado; set canonical_block_id = N10;
     set family_id en cada block del grupo; level_locked = true en TODOS inicialmente
     (no pisamos trabajo del coach sin confirmación).
```

### 7.2 UX de confirmación

Pantalla de migración (admin) que muestra, por disciplina, las familias propuestas
con su N10 y los niveles detectados. El coach:
- **Confirma** una familia → se persiste `family_id` + `canonical_block_id`; los
  niveles quedan `level_locked = true` (preservados). Opcionalmente "desbloquear y
  re-derivar desde N10" si quiere adoptar el modelo vivo para esa familia.
- **Edita** el agrupamiento (mover un block a otra familia, marcar canónico distinto).
- **Pospone** las ambiguas.

### 7.3 Casos sin match / ambiguos

- Block sin otros niveles en su terna → familia con ese block como canónico; al confirmar
  y adoptar el modelo vivo, la propagación **materializa los 9 niveles restantes** (familia
  siempre completa, §2/§4). Si el block existente no es N10, se promueve a canónico el nivel
  más alto presente (con confirmación del coach) y desde él se derivan los demás.
- Conflicto (dos blocks plausibles como N10) → se marca para revisión manual, no se
  auto-resuelve.
- Estructuras incompatibles dentro de la terna → no se agrupan; quedan como familias
  separadas hasta decisión del coach.

Backfill = migración SQL aditiva que solo añade columnas; el llenado de `family_id`
ocurre vía la action de confirmación (no en SQL ciego), para respetar el "con
confirmación del coach".

---

## 8. Casos borde

| Caso | Tratamiento |
|---|---|
| **Nivel sin N10 canónico** | La familia no tiene ancla → no se puede propagar. El nivel más alto presente se ofrece como candidato a canónico; hasta confirmar, la familia no deriva. Tras confirmar, la propagación materializa los 10 niveles. |
| ~~**Familia parcial**~~ | **Fuera de alcance (decisión cerrada §10): la familia SIEMPRE materializa los 10 niveles.** No hay familias parciales; la propagación crea los blocks-nivel faltantes (paso 3b) y nunca deja una familia con menos de 10. Un nivel que el coach no quiera tocar se gestiona vía `level_locked`, no borrándolo. |
| **Todos los niveles overridden** | Familia 100% locked → propagar es no-op. La UI lo indica ("familia desvinculada"). Editar N10 no afecta a nadie hasta desbloquear. |
| **Borrar el canónico (N10)** | `canonical_block_id` queda `NULL` (`ON DELETE SET NULL`). La familia pierde fuente de verdad → se promueve el siguiente nivel más alto a canónico (con confirmación) o la familia queda inerte. Los derivados conservan su último estado (no se borran en cascada). |
| **Renombrar el canónico** | `name`/`notes` viven en la familia/N10 (§3.3). Renombrar actualiza la identidad de la familia entera; los derivados muestran ese nombre. No hay divergencia de nombre por nivel salvo nivel locked. **Decisión cerrada** (antes abierta). |
| **Nº de peldaños distinto entre niveles** (legacy) | Tras migración los niveles quedan locked, así que pueden divergir. Al "re-derivar desde N10" se alinean al conjunto canónico (paso 3c/3d). |
| **Cambio de metodología del atleta/coach** | `defaultScalingRule` depende de metodología; cambiarla NO re-deriva automáticamente (evita reescrituras masivas sorpresa). Se re-deriva al próximo save de N10 o vía "re-sincronizar familia" explícito. |
| **Conflicto reorder vs peldaño locked** | Si N10 reordena pero un derivado tiene `peldano_locked`, el lock gana y se marca conflicto visible en la UI; no se rompe el orden del locked. |

---

## 9. Plan por fases (incrementos shippables, cada uno testeable)

| Fase | Qué entrega | Test independiente |
|---|---|---|
| **F1 — Esquema** | Migración aditiva: `workout_families` (con `scaling_rule`, `name`, `notes`), `family_id`/`level_locked`/`derived_from_canonical_at` en `workout_blocks`, `peldano_locked` en `workouts`. **Backfill** de `scaling_rule` desde `progression_rules` del N10 donde exista. Regenerar `database.types.ts`. | `tsc` 0 · migración aplica y revierte conceptualmente · tablas existen · backfill copia reglas. |
| **F2 — Motor de propagación** | `propagateFamily` + `defaultScalingRule` (puros donde se pueda) reusando la **matemática** de `resolveBlockFor` (refactorizada para tomar la regla de la familia) + `setLadderCore`/`generateAllVariations`. Siempre materializa los 10 niveles. Aún sin UI: invocable por harness. | Unit de `defaultScalingRule` + de la mate de `resolveBlockFor` con regla externa + integration de `propagateFamily` (familia semilla → 10 niveles materializados, locks respetados, idempotencia). Extiende `scripts/eval/catalog-actions-integration.ts`. |
| **F3 — Wiring en save de N10** | Las actions del catálogo crean/resuelven familia en N10 y disparan propagación; editar derivado = lock. | Integration sobre `catalog-cell-actions`: editar N10 propaga; editar N5 lo bloquea. |
| **F4 — UI catálogo** | N10 arriba, derivados atenuados "auto", override toggle, reorder de peldaños en N10. | Vitest de `catalog-sheet` (orden de filas, badges auto/fijado) + manual. |
| **F5 — Migración retroactiva** | Clustering con `findSimilarBlocks` + pantalla de confirmación + backfill de `family_id`. | Integration: dataset legacy → familias propuestas correctas; confirmación persiste `family_id`. |
| **F6 — Escalado IA (opcional)** | Enchufar `/api/ai/propose-progression` como propuesta de `scaling_rule` de familia. | Test del route existente sigue verde + nuevo path de guardado en `workout_families`. |

Verificación tras cada fase (convención del repo): `tsc --noEmit` · `npm test` ·
`eval:integration` · sin commit hasta que el coach lo pida.

---

## 10. Riesgos y decisiones

### 10.1 Decisiones cerradas (por el coach — v1.1.0)

1. **La familia ES el motor de progresión.** No se mantiene `progression_rules` como
   concepto por-block bajo la familia. La regla de escalado vive **canónicamente** en
   `workout_families.scaling_rule`. De `resolveBlockFor` se reutiliza **solo la matemática**
   de resolución, refactorizada para que su entrada de regla provenga de la familia, no de
   `workout_blocks.progression_rules`. **Standalone `progression_rules` queda retirada como
   fuente de verdad** (se conserva físicamente para retro-compat; un backfill rellena
   `scaling_rule` desde ella). *Rationale:* directriz del coach "modelo único, sin legacy";
   cierra el conflicto con `docs/bloque-motor-progresion-diseno.md` §8 del mismo modo que
   aquel doc ya planeaba (deprecar `progression_rules`/`variation-cache` como primitivas
   sueltas). Ver §1, §3.2, §5.3.
2. **Dónde vive la regla de escalado → en la familia.** Consecuencia directa de (1):
   `workout_families.scaling_rule` es la fuente; `workout_blocks.progression_rules` no.
3. **La familia SIEMPRE materializa los 10 niveles (N1–N10).** No hay familias parciales.
   Editar N10 deriva siempre el conjunto completo N1–N9; los blocks-nivel faltantes se crean.
   Un nivel que el coach no quiera tocar se gestiona con `level_locked`, no borrándolo.
   *Rationale:* simplifica el motor y la UI; elimina el caso borde de familia parcial. Ver §2, §4, §7.3, §8.
4. **Identidad en la familia** *(default, revisable).* name/notes/identidad pertenecen a la
   familia / N10 canónico; los derivados N1–N9 no llevan nombre propio. La propagación no
   crea divergencia de nombre por nivel salvo nivel locked. Ver §3.3, §6.2, §8.
5. **`workout_variations` = caché derivada pura** *(default, revisable).* Se regenera en cada
   save de N10 y nunca es segunda fuente de verdad → es un **output** del motor de familia, no
   legacy. No se elimina en este rediseño. Ver §3.1.
6. **Granularidad del lock = nivel + peldaño** *(default, revisable).* `level_locked` +
   `peldano_locked` solamente; **sin lock por campo** por ahora. Ver §2.1.

### 10.2 Decisiones genuinamente abiertas

1. **Coste de propagación**: editar N10 reescribe 9 blocks × K peldaños + regenera caché.
   Para K grande puede ser pesado en una Server Action. Considerar batching/cola si se nota
   (hoy `generateAllVariations` ya itera 10×weeks). *No bloquea el diseño; es de implementación.*

---

## 11. Plan de pruebas

### Unit
- `defaultScalingRule(zone, methodology, phase)` — factores esperados por zona/fase.
- Matemática de `resolveBlockFor` con **regla externa** (de la familia) en vez de
  `block.progression_rules`: confirmar que el refactor no cambia el resultado para una regla
  dada (ya tiene cobertura base; añadir casos de familia y el caso "regla por argumento").
- `selectPeldano` — **regresión**: confirmar que sigue verde sin cambios
  (`peldano-selection.ts` intacto); el orden `variation_index` derivado debe espejar
  el canónico para que el climb funcione.

### Integration
- `propagateFamily`: familia semilla → **10 niveles materializados** (N1–N9 derivados desde
  N10); locks de nivel y de peldaño respetados; idempotencia (re-ejecutar no cambia nada);
  borrado de peldaño en N10 propaga; reorder propaga; familia siempre completa (nunca <10).
- `catalog-cell-actions` extendido en `scripts/eval/catalog-actions-integration.ts`
  (hoy 33/33 según memoria del proyecto): añadir casos N10-propaga y derivado-bloquea.
- Migración retroactiva: dataset legacy → familias correctas; ambiguos no auto-resueltos.

### Tests existentes en riesgo (revisar)
- `lib/library/find-similar-blocks` (si existe `.test.ts`) — el clustering reusa esta
  función; verificar que no se cambia su contrato, solo se consume.
- `lib/library/variation-cache` — la propagación la invoca; sin cambio de firma.
- `app/api/ai/propose-progression/route.test.ts` — si se reusa para `scaling_rule`,
  confirmar que el route no cambia (solo el destino de guardado lo hace la action).
- `scripts/eval/catalog-actions-integration.ts` — se EXTIENDE; asegurar que los 33
  casos actuales siguen verdes tras añadir la rama de propagación.
- Cualquier `.test.ts` que asuma que `workout_blocks` no tiene `family_id` /
  `workouts` no tiene `peldano_locked` al construir filas mock — actualizar fixtures.
- Tests del detalle de block (`blocks/[blockId]/page`) que cuentan
  `workout_variations` — siguen válidos (la caché se sigue generando).
