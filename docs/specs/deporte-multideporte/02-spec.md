# Deporte como Dimensión de Primera Clase — Especificación Funcional

> Referencias de código: `lib/knowledge/search.ts`, `lib/ai/knowledge-tools.ts`,
> `supabase/migrations/20260624140000_knowledge_methodology_scope.sql`,
> `lib/periodization/discipline-volume.ts`, `lib/periodization/seed-plan-volume-core.ts`.

---

## FASE 1 — Scope RAG + Fix Bug + Scope Metodología

### RF-1.1 — Columna `sport_code` en `knowledge_documents` (RAG)

La tabla `knowledge_documents` tendrá una columna `sport_code text` nullable.

**Semántica** (idéntica a `methodology_code`):
- `sport_code IS NULL` → conocimiento transversal (fisiología general, zonas, escaleras, material técnico). Siempre disponible con independencia del deporte activo.
- `sport_code = '<codigo>'` → conocimiento específico de ese deporte (p.ej. "Zonas de pace para running", "FTP en ciclismo"). Solo disponible cuando ese deporte está activo.

**Valores de código permitidos** (iniciales, extensibles por INSERT en `sports` en Fase 2):
`'triathlon'`, `'running'`, `'cycling'`, `'swimming'`, `'duathlon'`.

**Evidencia del patrón a replicar**: `supabase/migrations/20260624140000_knowledge_methodology_scope.sql:21-22` — la columna `methodology_code` sigue exactamente esta semántica.

### RF-1.2 — Parámetro `filter_sport` en RPC `match_knowledge_chunks`

El RPC `match_knowledge_chunks` tendrá un nuevo parámetro `filter_sport text default null`.

**Contrato de filtrado** (acumulable con `filter_methodology`):
```sql
and (
  kd.sport_code is null
  or kd.sport_code = filter_sport
)
```

Cuando `filter_sport IS NULL`, solo se devuelven chunks con `sport_code IS NULL` (transversales). Cuando se pasa un código, se devuelven transversales + específicos de ese deporte. Nunca se mezclan chunks de deportes distintos.

El filtro de sport se aplica **en conjunción** (AND) con el filtro de metodología, de modo que el resultado final son chunks que satisfacen ambas condiciones simultáneamente.

**Criterio de aceptación**:
- `match_knowledge_chunks(embedding, filter_sport='running')` NO devuelve ninguna fila con `sport_code = 'cycling'`.
- `match_knowledge_chunks(embedding, filter_sport=null)` NO devuelve ninguna fila con `sport_code IS NOT NULL`.
- `match_knowledge_chunks(embedding, filter_sport='running', filter_methodology='polarized_80_20')` devuelve solo chunks que son (sport_code IS NULL o sport_code = 'running') AND (methodology_code IS NULL o methodology_code = 'polarized_80_20').

### RF-1.3 — Interfaz TypeScript `SearchOptions` ampliada

`lib/knowledge/search.ts:SearchOptions` tendrá el campo:
```typescript
sport?: string | null
```

El campo se pasa como `filter_sport` al RPC. `KnowledgeChunk` tendrá el campo `sportCode: string | null`.

**Criterio de aceptación**:
- `searchKnowledge('entrenamiento running', { sport: 'running' })` NO devuelve chunks con `sportCode = 'cycling'`.
- `searchKnowledge('zonas de intensidad', { sport: null })` devuelve solo chunks con `sportCode === null`.

### RF-1.4 — AI tool `search_knowledge` con parámetro `sport`

La AI tool `search_knowledge` (`lib/ai/knowledge-tools.ts`) tendrá el parámetro:
```typescript
sport: z.string().optional().describe(
  "Código del deporte activo del atleta (p.ej. 'running', 'cycling', 'triathlon'). " +
  "Pásalo SIEMPRE que busques conocimiento específico de un deporte para no recibir " +
  "doctrina de otro. Omítelo solo para fisiología general transversal a todos los deportes."
)
```

El valor se pasa a `searchKnowledge({ ..., sport })`.

**Criterio de aceptación**:
- El LLM recibe en su descripción de tool qué códigos de deporte existen y cuándo pasar cada uno.
- Una búsqueda con `sport='running'` no devuelve ningún chunk con `sportCode='cycling'`.

### RF-1.5 — Seeder con campo `sport_code`

`scripts/seed-knowledge-base.ts:DocConfig` tendrá el campo:
```typescript
sport_code?: string | null  // null (default) = transversal
```

El valor se escribe en `knowledge_documents.sport_code` en el upsert.

**Criterio de aceptación**:
- Un documento seeded con `sport_code: 'running'` tiene `sport_code = 'running'` en la BD tras ejecutar el seeder.
- Un documento seeded sin `sport_code` tiene `sport_code IS NULL` en la BD.

### RF-1.6 — `applicable_sports` en `training_methodologies`

La tabla `training_methodologies` tendrá una columna `applicable_sports text[] default '{}'`.

**Semántica**:
- Array vacío `{}` → metodología transversal: aplicable a cualquier deporte.
- `'{running}'` → metodología específica de running; no debe aparecer para atletas de ciclismo o triatlón.
- `'{running, cycling, swimming, triathlon}'` → metodología transversal con operacionalización específica por deporte.

**Valores iniciales** (según `research/sport-methodologies.md §6`):
| Metodología | `applicable_sports` |
|-------------|---------------------|
| `polarized_80_20` | `{running, cycling, swimming, triathlon}` |
| `pyramidal` | `{running, cycling, swimming, triathlon}` |
| `friel` | `{triathlon, running, cycling}` |
| `daniels_vdot` | `{running}` |
| `coggan_ftp` | `{cycling}` |
| `css_swimming` | `{swimming}` |
| `threshold_sweet_spot` | `{cycling, triathlon}` |

**Cómo se obtiene el deporte activo del atleta** (contrato de lectura):
El deporte activo para una periodización se obtiene del evento objetivo de mayor prioridad (`priority = 'A'`) vinculado a esa periodización (`athlete_goal_events.periodization_id = periodization.id`). Si no hay evento A, se usa el primer evento B. Si no hay ningún evento vinculado, se usa `'triathlon'` como fallback conservador.

```
deporte_activo = athlete_goal_events
  WHERE periodization_id = <activo>
  ORDER BY priority ASC, event_date ASC
  LIMIT 1
  → .sport
```

**Criterio de aceptación**:
- Una metodología con `applicable_sports = '{running}'` (p.ej. Daniels VDOT) NO aparece en la lista de metodologías disponibles para un atleta cuyo evento activo tiene `sport = 'bike'`.
- Una metodología con `applicable_sports = '{}'` (array vacío) SÍ aparece para cualquier atleta.
- Una metodología con `applicable_sports = '{running, cycling}'` SÍ aparece para atletas de running y de ciclismo, pero NO para un atleta de natación.

### RF-1.7 — Fix del bug: sport='bike', 'swim', 'duathlon' → modalidad correcta

El motor de volumen en `lib/periodization/seed-plan-volume-core.ts:118` usa actualmente:
```typescript
const modality: Modality = isRunningDistance(distance) ? "running" : "triathlon";
```

Esto hace que `sport='bike'` caiga en `"triathlon"`, produciendo sesiones de natación y carrera para un ciclista puro (`current-model.md §6.2`).

**Nuevo contrato**: la selección de modalidad debe usar **tanto `sport` como `distance`**:

1. Si `sport = 'run'` o `isRunningDistance(distance)` → modalidad `"running"`
2. Si `sport = 'bike'` → modalidad `"cycling"` (nueva)
3. Si `sport = 'swim'` → modalidad `"swimming"` (nueva)
4. Si `sport = 'duathlon'` → modalidad `"duathlon"` (nueva)
5. Si `sport = 'triathlon'` o `sport IS NULL` o `sport = 'other'` → modalidad `"triathlon"`

**Para Fase 1, las nuevas modalidades tienen tablas de volumen mínimas**:
- `"cycling"`: `{ natacion: 0, ciclismo: N, carrera: 0 }` — solo ciclismo. `N` determinado por RUN_TABLE analógo.
- `"swimming"`: `{ natacion: N, ciclismo: 0, carrera: 0 }` — solo natación.
- `"duathlon"`: `{ natacion: 0, ciclismo: N_bike, carrera: N_run }` — bici + carrera.

El campo `sport` se lee del evento objetivo activo vinculado a la periodización. Si no hay evento vinculado, `sport` es `null` y se usa `isRunningDistance` como fallback (comportamiento actual).

**Criterio de aceptación**:
- Un atleta con `sport='bike'` y cualquier `distance` produce `modality = "cycling"` y `DisciplineSessions = { natacion: 0, ciclismo: N, carrera: 0 }` con `N > 0`.
- Un atleta con `sport='swim'` y cualquier `distance` produce `DisciplineSessions = { natacion: N, ciclismo: 0, carrera: 0 }`.
- Un atleta con `sport='duathlon'` produce `DisciplineSessions = { natacion: 0, ciclismo: M, carrera: K }` con `M > 0` y `K > 0`.
- Un atleta con `sport='triathlon'` y `distance='ironman'` produce el mismo resultado que hoy (no hay regresión).
- Un atleta con `sport='run'` y `distance='marathon'` produce el mismo resultado que hoy (no hay regresión).

---

## FASE 2 — Modelo de datos extensible

### RF-2.1 — Tabla `sports` (catálogo extensible)

```
sports:
  id            uuid     PRIMARY KEY DEFAULT gen_random_uuid()
  code          text     NOT NULL UNIQUE   -- 'triathlon', 'running', 'cycling', 'duathlon', 'aquathlon', 'swimrun'
  name          text     NOT NULL
  is_multisport boolean  NOT NULL DEFAULT false
  created_at    timestamptz NOT NULL DEFAULT now()
```

**Criterio de aceptación**: Un INSERT de un nuevo deporte (p.ej. `code='swimrun'`) no requiere cambios en código TypeScript.

### RF-2.2 — Tabla `sport_disciplines` (composición deporte → disciplinas)

```
sport_disciplines:
  sport_id        uuid      NOT NULL REFERENCES sports(id)
  discipline_id   smallint  NOT NULL REFERENCES disciplines(id)
  sequence_order  int       NOT NULL   -- orden de ejecución (triatlón: 1=swim, 2=bike, 3=run)
  min_volume_pct  numeric(5,2) NOT NULL DEFAULT 0
  max_volume_pct  numeric(5,2) NOT NULL DEFAULT 100
  PRIMARY KEY (sport_id, discipline_id)
```

Permite componer cualquier deporte sin alterar código (`research/multisport-modeling.md §1`).

**Criterio de aceptación**: La consulta `SELECT discipline_id FROM sport_disciplines WHERE sport_id = <triathlon_id> ORDER BY sequence_order` devuelve los ids de natación, ciclismo, carrera (en ese orden).

### RF-2.3 — Tabla `sport_distances` (distancias por deporte)

```
sport_distances:
  id                       uuid     PRIMARY KEY DEFAULT gen_random_uuid()
  sport_id                 uuid     NOT NULL REFERENCES sports(id)
  code                     text     NOT NULL   -- 'sprint', 'olympic', '70.3', 'ironman', '5k', 'marathon', etc.
  name                     text     NOT NULL
  typical_duration_minutes int
  disciplines_breakdown    jsonb    -- { "natacion": { "distance": 1500, "unit": "m" }, ... }
  UNIQUE (sport_id, code)
```

**Criterio de aceptación**: `SELECT code FROM sport_distances WHERE sport_id = <running_id>` devuelve `'5k', '10k', 'half_marathon', 'marathon', 'ultra'`. La misma query para triatlón devuelve `'sprint', 'olympic', '70.3', 'ironman'`.

### RF-2.4 — Tabla `sport_phase_distributions` (reemplaza TRI_TABLE / RUN_TABLE)

```
sport_phase_distributions:
  sport_id      uuid       NOT NULL REFERENCES sports(id)
  phase_code    text       NOT NULL CHECK (phase_code IN ('base','build','peak','race','transition','taper','maintenance'))
  discipline_id smallint   NOT NULL REFERENCES disciplines(id)
  volume_pct    numeric(5,2) NOT NULL   -- % del volumen semanal total asignado a esta disciplina en esta fase
  sessions_per_week int    NOT NULL DEFAULT 0   -- frecuencia semanal (análogo a TRI_TABLE)
  PRIMARY KEY (sport_id, phase_code, discipline_id)
```

**Semántica**: reemplaza las constantes `TRI_TABLE`, `RUN_TABLE` y `TRI_TIME_SHARE` de `discipline-volume.ts:58-149`. Los valores iniciales se derivan exactamente de esas tablas para evitar regresión.

**Criterio de aceptación**:
- `SELECT sessions_per_week FROM sport_phase_distributions WHERE sport_id=<TRI> AND phase_code='build' AND discipline_id=<swim>` devuelve `4` (equivalente a `TRI_TABLE.olympic.build.natacion = 4`).
- La suma de `volume_pct` para un `(sport_id, phase_code)` dado es exactamente `100`.

### RF-2.5 — Tabla `methodology_sport_variants` (operacionalización por deporte)

```
methodology_sport_variants:
  methodology_id   uuid     NOT NULL REFERENCES training_methodologies(id)
  sport_code       text     NOT NULL   -- código del deporte (coincide con sports.code)
  zone_definitions jsonb    NOT NULL   -- { "z1": { "name": "...", "range": "88-93% FTP", "unit": "power" }, ... }
  measurement_unit text     NOT NULL CHECK (measurement_unit IN ('pace', 'power', 'css', 'heart_rate'))
  PRIMARY KEY (methodology_id, sport_code)
```

Según `research/sport-methodologies.md §5`: running usa pace/VDOT, ciclismo usa FTP, natación usa CSS.

**Criterio de aceptación**: Una metodología transversal (p.ej. polarized_80_20) tiene filas en `methodology_sport_variants` para `sport_code IN ('running', 'cycling', 'swimming', 'triathlon')`, cada una con `measurement_unit` diferente.

### RF-2.6 — Convivencia mono+multideporte

Un atleta puede tener periodizaciones activas en distintos deportes simultáneamente. Las tablas `athlete_discipline_levels` y los umbrales en `athletes` (`ftp_cycling`, `css_swimming`, `vma_running`) se comparten entre deportes que usen esas disciplinas.

**No** se añade ninguna columna `sport_id` a `periodizations` en Fase 2 (ese deporte se infiere del evento objetivo, RF-1.6). Esto minimiza la migración y mantiene la arquitectura actual.

**Criterio de aceptación**:
- Un atleta puede tener dos periodizaciones activas: una con evento `sport='triathlon'` y otra con evento `sport='running'`, sin conflicto.
- Los niveles en `athlete_discipline_levels` (natación, ciclismo, carrera) son compartidos por ambas periodizaciones.

---

## Contratos de datos cruzados

### Contrato de scope RAG (Fase 1 completa)

```
searchKnowledge(query, { sport: S, methodology: M })
  → devuelve chunks donde:
    (sport_code IS NULL OR sport_code = S)
    AND
    (methodology_code IS NULL OR methodology_code = M)
```

Si `S = null` → solo chunks con `sport_code IS NULL`.
Si `M = null` → solo chunks con `methodology_code IS NULL`.

### Contrato de deporte activo (Fase 1)

```
deporte_activo_para_periodizacion(periodization_id):
  1. SELECT sport FROM athlete_goal_events
     WHERE periodization_id = $1 AND sport IS NOT NULL
     ORDER BY (CASE priority WHEN 'A' THEN 0 WHEN 'B' THEN 1 WHEN 'C' THEN 2 END), event_date
     LIMIT 1
  2. Si no hay resultado → fallback 'triathlon'
```

### Contrato de modalidad de volumen (Fase 1 — fix bug)

```
resolveModality(sport, distance):
  IF sport = 'run' OR isRunningDistance(distance) → "running"
  IF sport = 'bike'      → "cycling"
  IF sport = 'swim'      → "swimming"
  IF sport = 'duathlon'  → "duathlon"
  DEFAULT                → "triathlon"
```
