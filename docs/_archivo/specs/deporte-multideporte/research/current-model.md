# Modelo actual de deporte/disciplina — Investigación de codebase

> Archivo de solo-lectura. Fecha: 2026-06-24.
> Autogenerado como base para la spec `deporte-multideporte`.

---

## Área 1 — Modelo de disciplinas/deporte

### 1.1 Tabla `disciplines`

La tabla `disciplines` existe en la base de datos pero **no fue creada por ningún archivo de migración en el repositorio**. Su esquema se recupera únicamente de `lib/database.types.ts`:

```
disciplines:
  id            number   (generated identity, smallint)
  code          text     (NOT NULL, unique)
  name          text     (NOT NULL)
  order_index   number   (default 0)
```

Referencia: `lib/database.types.ts:950-970`

Los IDs hardcodeados en seeds y código son:
- `natacion = 1`
- `ciclismo = 2`
- `carrera = 3`

Evidencia del hardcoding: `supabase/migrations/20260526250100_workout_sessions_seed_templates.sql:4` comenta explícitamente `-- discipline_id: natacion=1, ciclismo=2, carrera=3` y usa los literales `1::smallint`, `2::smallint`, `3::smallint` en las filas insertadas.

No hay CHECK constraint ni enum que limite la tabla a exactamente 3 filas; la restricción es de facto (los seeds y la lógica de código asumen exactamente esos 3 códigos). **No existe ninguna migración que haga `CREATE TABLE public.disciplines`** — la tabla precede a todas las migraciones del repositorio.

### 1.2 Tabla `athlete_discipline_levels`

Definida en `supabase/migrations/20260524180000_athletes_and_levels.sql:22-28`:

```sql
create table public.athlete_discipline_levels (
  athlete_id    uuid     not null references public.athletes(id)   on delete cascade,
  discipline_id smallint not null references public.disciplines(id) on delete cascade,
  level_id      smallint not null references public.athlete_levels(id),
  updated_at    timestamptz not null default now(),
  primary key (athlete_id, discipline_id)
);
```

La FK a `disciplines` es la única referencia de nivel de esquema que ata a ese catálogo. Un atleta puede tener 0, 1, 2 o 3 filas (una por disciplina). No hay restricción que obligue a tener exactamente 3.

### 1.3 Tipo `Modality` y tablas TRI_TABLE / RUN_TABLE / TRI_TIME_SHARE

Definidos en `lib/periodization/discipline-volume.ts`:

```typescript
// :17
export type Modality = "triathlon" | "running";

// :35
export type Discipline = "natacion" | "ciclismo" | "carrera";

// :37-41
export interface DisciplineSessions {
  natacion: number;
  ciclismo: number;
  carrera: number;
}
```

`Modality` solo admite dos valores. No existe `"cycling"`, `"swimming"` ni `"duathlon"` como modalidad independiente. La selección de modalidad (`lib/periodization/seed-plan-volume-core.ts:118`) se hace con:

```typescript
// seed-plan-volume-core.ts:118
const modality: Modality = isRunningDistance(distance) ? "running" : "triathlon";
```

Es decir, cualquier evento que no sea `5k/10k/half_marathon/marathon/ultra` cae en `"triathlon"`, incluido `"custom"`.

**TRI_TABLE** (`discipline-volume.ts:58-95`): matriz `sprint | olympic | 70.3 | ironman` × `PlanPhase` → `DisciplineSessions`. Fija los 3 campos `natacion/ciclismo/carrera` en todos los valores.

**RUN_TABLE** (`discipline-volume.ts:98-104`): matriz `string` × `PlanPhase` → `number` (solo `carrera`). La función retorna `{ natacion: 0, ciclismo: 0, carrera: run }`.

**TRI_TIME_SHARE** (`discipline-volume.ts:112-149`): misma estructura que TRI_TABLE pero con fracciones de tiempo (sumando 1.0 por fila). Igual de fijo a los 3 campos.

**FALLBACK_WEEKLY_HOURS** (`discipline-volume.ts:180-183`):
```typescript
const FALLBACK_WEEKLY_HOURS: Record<Modality, Record<Tier, number>> = {
  triathlon: { beginner: 7, competitive: 11, elite: 18 },
  running:   { beginner: 3.5, competitive: 6, elite: 11 },
};
```
Solo indexado por las dos modalidades conocidas.

### 1.4 `athlete_goal_events.sport` — enum de la tabla

Definido en `supabase/migrations/20260603120000_phase_a_goal_events_and_tss_targets.sql:26`:

```sql
sport text check (sport is null or sport in ('triathlon','run','bike','swim','duathlon','other'))
```

Los valores válidos son: `triathlon | run | bike | swim | duathlon | other`.

En TypeScript (`lib/periodization/goal-events-queries.ts:17-23`):

```typescript
export type GoalSport =
  | "triathlon" | "run" | "bike" | "swim" | "duathlon" | "other";
```

**Nota crítica:** `bike` y `swim` existen como valores de `athlete_goal_events.sport` pero **no tienen ningún `Modality` ni tabla de volumen** asociada en `discipline-volume.ts`. El campo `sport` está actualmente desconectado del motor de volumen: `seed-plan-volume-core.ts` solo usa el campo `distance` del evento (no `sport`) para inferir la modalidad.

### 1.5 Tabla `periodizations` — columnas relacionadas con deporte/modalidad

`supabase/migrations/20260524190000_periodization_schema.sql` no incluye ningún campo de modalidad o deporte en `periodizations`. La migración `20260525170000_athlete_availability_and_event_type.sql` añade:

```sql
-- periodizations.event_type
check (event_type in ('sprint','olimpico','medio','iron','otro'))
```

Este campo es para **tipo de distancia de evento** (no deporte), y está **desconectado** del motor de volumen (el motor lee el campo `distance` de `athlete_goal_events`, no `periodizations.event_type`).

La migración `20260603150000_training_methodologies.sql:176-184` añade:
```sql
alter table public.periodizations add column if not exists methodology_id uuid references public.training_methodologies(id);
```

No existe ninguna columna `sport`, `modality`, o similar en `periodizations`. La periodización es agnóstica al deporte; el deporte se infiere del evento objetivo.

### 1.6 Puntos de acoplamiento a las 3 disciplinas fijas

| Archivo | Línea(s) | Naturaleza del acoplamiento |
|---------|----------|-----------------------------|
| `lib/periodization/discipline-volume.ts` | 17, 35-41, 58-149, 180-183 | `Modality` solo 2 valores; `DisciplineSessions` fija 3 campos hardcoded |
| `lib/periodization/seed-plan-volume-core.ts` | 40-41, 118-119, 191 | `const DISCIPLINES = ["natacion","ciclismo","carrera"]`; bucle fijo |
| `lib/periodization/foto-fill.ts` | 23-35 | `ENDURANCE_DISCIPLINES = ["natacion","ciclismo","carrera"]` |
| `lib/periodization/foto-fill-core.ts` | 134 | pasa `ENDURANCE_DISCIPLINES` fijo a `computeZoneDistribution` |
| `supabase/migrations/20260526250100_workout_sessions_seed_templates.sql` | 4, 10-44 | IDs 1/2/3 hardcodeados en seed de 15 plantillas |
| `lib/ai/system-prompt.ts` | 111 | `discipline: "natacion" \| "ciclismo" \| "carrera"` en el system prompt del copiloto |
| `lib/ai/tools.ts` | 59 | `const disciplineEnum = z.enum(["natacion", "ciclismo", "carrera"])` |
| `supabase/migrations/20260528000000_athlete_thresholds_and_zones.sql` | 88-89 | Seed de zone_definitions hace cross join con `(values (1),(2),(3))` |
| `lib/export/trainingpeaks.ts` | 74 | `TPSport = "Swim" \| "Bike" \| "Run" \| ""` — solo mapea 3 disciplinas |

---

## Área 2 — Metodologías y relación con el deporte

### 2.1 Tabla `training_methodologies`

Definida en `supabase/migrations/20260603150000_training_methodologies.sql:21-42`. Columnas clave:
- `id uuid`, `code text unique`, `name text`
- `ai_system_instructions text` — instrucciones inyectadas en el system prompt
- Sin columna de disciplina/deporte ni FK a `disciplines`

Las metodologías son **completamente transversales al deporte**: no hay FK ni columna que restrinja una metodología a una disciplina específica.

### 2.2 Tabla `methodology_zone_templates`

`supabase/migrations/20260603150000_training_methodologies.sql:66-76`:

```sql
create table public.methodology_zone_templates (
  methodology_id uuid not null references training_methodologies(id),
  phase_code text not null check (phase_code in ('base','build','peak','race')),
  zone_code  text not null check (zone_code in ('Z1','Z2','Z3','Z4','Z5')),
  target_pct numeric(5,2) not null,
  primary key (methodology_id, phase_code, zone_code)
);
```

Sin FK ni columna de deporte/disciplina. Los % de zona son **genéricos** — aplican igual a todas las disciplinas en un microciclo.

### 2.3 Tabla `methodology_phase_guidance`

`supabase/migrations/20260603150000_training_methodologies.sql:78-88`:
- `methodology_id uuid`, `phase_code text`, `phase_focus text`, `ai_guidance text`, `weekly_pattern text`
- Sin columna de deporte/disciplina

El contenido del `ai_system_instructions` en el seed (`20260603150100_seed_training_methodologies.sql`) es sport-agnóstico (habla de "esfuerzos", "zonas", "sesiones" sin mencionar natación, ciclismo o carrera). Las metodologías no diferencian por deporte.

### 2.4 `lib/ai/methodology-context.ts`

`lib/ai/methodology-context.ts:46-98`: El fetcher `fetchMethodologyAiContextByPeriodizationId` consulta `periodizations → methodology_id → training_methodologies` y `methodology_phase_guidance`. No pasa ni usa ningún campo de deporte.

### 2.5 `ai_system_instructions` y diferenciación por deporte

El system prompt base (`lib/ai/system-prompt.ts:4`) abre con:
> "Eres el asistente de un entrenador de triatlón."

El sistema de instrucciones está **hardcodeado para triatlón** en su texto de identidad. No hay diferenciación por deporte en `ai_system_instructions`.

---

## Área 3 — Reparto de volumen por disciplina

### 3.1 Estructura completa de `discipline-volume.ts`

**TRI_TABLE** (frecuencias, sessions/week): `discipline-volume.ts:58-95`
- Dimensiones: `{sprint, olympic, 70.3, ironman}` × `{base, build, peak, taper, maintenance, transition}`
- Estructura fija con 3 campos: `natacion`, `ciclismo`, `carrera`
- Ejemplo: `ironman.build = { natacion: 4, ciclismo: 4, carrera: 4 }`

**RUN_TABLE** (solo frecuencia carrera): `discipline-volume.ts:98-104`
- Distancias: `5k, 10k, half_marathon, marathon, ultra`
- Devuelve `{ natacion: 0, ciclismo: 0, carrera: run }` — la estructura sigue siendo `DisciplineSessions` con los otros dos campos en 0

**TRI_TIME_SHARE** (% de tiempo por disciplina): `discipline-volume.ts:112-149`
- Mismas dimensiones que TRI_TABLE
- Fracciones suman 1.0 por fila
- Ejemplo: `ironman.build = { natacion: 0.11, ciclismo: 0.61, carrera: 0.28 }`

**Selección de modalidad** (`seed-plan-volume-core.ts:117-119`):
```typescript
const distance = (linked?.distance ?? "custom") as EventDistance;
const modality: Modality = isRunningDistance(distance) ? "running" : "triathlon";
```

**Añadir un nuevo deporte requeriría:**
1. Nuevo valor en `type Modality` (actualmente `"triathlon" | "running"`)
2. Nueva tabla de frecuencias análoga a `TRI_TABLE` / `RUN_TABLE`
3. Nueva tabla de % de tiempo análoga a `TRI_TIME_SHARE`
4. Nueva rama en `resolveWeeklySessionsByDiscipline` y `resolveDisciplineHours`
5. Nueva entrada en `FALLBACK_WEEKLY_HOURS`
6. Actualizar la lógica de selección de modalidad en `seed-plan-volume-core.ts:118`

---

## Área 4 — Patrón RAG de metodología (para replicar en sport)

### 4.1 Columna nullable en `knowledge_documents`

`supabase/migrations/20260624140000_knowledge_methodology_scope.sql:21-22`:

```sql
alter table knowledge_documents
  add column if not exists methodology_code text;
-- nullable = agnóstico (la gran mayoría de los docs existentes)
```

**Semántica:**
- `methodology_code IS NULL` → conocimiento AGNÓSTICO (fisiología, zonas, escaleras) — siempre visible
- `methodology_code = '<codigo>'` → conocimiento ESPECÍFICO de esa metodología — solo visible cuando esa metodología está activa

### 4.2 RPC `match_knowledge_chunks` con `filter_methodology`

`supabase/migrations/20260624140000_knowledge_methodology_scope.sql:27-67`:

```sql
create or replace function match_knowledge_chunks(
  query_embedding    vector(1536),
  match_threshold    float   default 0.35,
  match_count        int     default 6,
  filter_category    text    default null,
  filter_methodology text    default null   -- <-- param añadido
)
returns table (
  id uuid, document_id uuid, content text, heading text,
  category text, methodology_code text, similarity float
) ...
where
  (filter_category is null or kd.category = filter_category)
  and (
    kd.methodology_code is null
    or kd.methodology_code = filter_methodology
  )
  and 1 - (kc.embedding <=> query_embedding) > match_threshold
```

Aislamiento estricto: `filter_methodology = null` devuelve SOLO agnósticos. `filter_methodology = 'polarized_80_20'` devuelve agnósticos + chunks de esa metodología. **Nunca mezcla doctrina de metodologías distintas.**

### 4.3 Capa TypeScript en `lib/knowledge/search.ts`

`lib/knowledge/search.ts:14-23`:

```typescript
export interface SearchOptions {
  matchThreshold?: number
  matchCount?: number
  category?: string
  methodology?: string | null   // <-- param añadido
}
```

`lib/knowledge/search.ts:55-61`:
```typescript
const { data, error } = await supabase.rpc('match_knowledge_chunks', {
  query_embedding: queryEmbedding,
  match_threshold: matchThreshold,
  match_count: matchCount,
  filter_category: category ?? null,
  filter_methodology: methodology ?? null,   // pasado al RPC
})
```

El resultado mapea `row.methodology_code` a `KnowledgeChunk.methodologyCode`.

### 4.4 Parámetro `methodology` en la AI tool

`lib/ai/knowledge-tools.ts:27-36`:

```typescript
methodology: z
  .string()
  .optional()
  .describe(
    "Código de la metodología ACTIVA del atleta. " +
    "Pásalo SIEMPRE que busques conocimiento de planificación... " +
    "Déjalo vacío solo para búsquedas de fisiología general."
  ),
```

La tool `search_knowledge` acepta `{ query, category?, methodology? }` y pasa `methodology` directamente a `searchKnowledge()`.

### 4.5 Seeder con `methodology_code` (`scripts/seed-knowledge-base.ts`)

`scripts/seed-knowledge-base.ts:32-44`:

```typescript
interface DocConfig {
  file: string
  title: string
  category: string
  description: string
  source: string
  methodology_code?: string | null   // null = agnóstico (default)
}
```

Docs específicas de metodología (`scripts/seed-knowledge-base.ts:88-137`):
```typescript
{
  file: 'docs/metodologias/polarized_80_20.md',
  methodology_code: 'polarized_80_20',
  ...
},
{
  file: 'docs/metodologias/pyramidal.md',
  methodology_code: 'pyramidal',
  ...
},
// friel, threshold_sweet_spot, etc.
```

El upsert (`scripts/seed-knowledge-base.ts:177`) escribe `methodology_code` en `knowledge_documents`.

### 4.6 Patrón completo paso a paso

Para replicar para `sport_code`:

| Paso | Qué hacer |
|------|-----------|
| 1. Migración | `ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS sport_code text` (nullable = agnóstico) |
| 2. RPC | Reemplazar `match_knowledge_chunks` añadiendo `filter_sport text default null` + cláusula `AND (kd.sport_code IS NULL OR kd.sport_code = filter_sport)` |
| 3. `SearchOptions` | Añadir `sport?: string \| null` a la interfaz |
| 4. `searchKnowledge` | Pasar `filter_sport: sport ?? null` al RPC |
| 5. `KnowledgeChunk` | Añadir `sportCode: string \| null` al tipo de retorno |
| 6. AI tool | Añadir param `sport?: z.string().optional()` a `search_knowledge` |
| 7. Seeder | Añadir `sport_code?: string \| null` a `DocConfig` y pasarlo al upsert |

---

## Área 5 — Eventos y distancias

### 5.1 Columnas de `athlete_goal_events`

`supabase/migrations/20260603120000_phase_a_goal_events_and_tss_targets.sql:20-32`:

```sql
create table public.athlete_goal_events (
  id           uuid,
  athlete_id   uuid,
  event_date   date,
  name         text,
  priority     text check (priority in ('A','B','C')),
  sport        text check (sport is null or sport in ('triathlon','run','bike','swim','duathlon','other')),
  notes        text,
  created_by   uuid,
  ...
);
```

El campo `distance` **no figura en esta migración de creación**. Aparece en `lib/database.types.ts:598` como `distance: string | null` y en `lib/periodization/goal-events-queries.ts:25-35` con el tipo:

```typescript
export type GoalDistance =
  | "sprint" | "olympic" | "70.3" | "ironman"
  | "half_marathon" | "marathon"
  | "5k" | "10k" | "ultra" | "custom";
```

Esto indica que `distance` fue añadido vía una migración o dashboard posterior a `20260603120000` (no capturado en el repositorio). El campo también es `string | null` sin CHECK constraint en los types generados — la validación es solo en la capa TypeScript.

La tabla además tiene `periodization_id` (FK nullable a `periodizations`) que también se añadió después.

### 5.2 Valores de distancia por modalidad

**Triatlón** (usados en TRI_TABLE): `sprint`, `olympic`, `70.3`, `ironman`

**Carrera** (usados en RUN_TABLE): `5k`, `10k`, `half_marathon`, `marathon`, `ultra`

**Custom**: cae en triatlón-olímpico como default (`discipline-volume.ts:236-237`):
```typescript
input.distance === "ironman" ? input.distance : "olympic"; // custom → olympic
```

**Brecha**: los valores `bike` y `swim` de `athlete_goal_events.sport` no tienen distancias ni tablas de volumen correspondientes. Un evento `sport='bike'` con `distance='fondistas'` caería en la rama triatlón con distancia "olympic" (silenciosamente incorrecto).

### 5.3 Función `isRunningDistance`

`lib/periodization/discipline-volume.ts:350-358`:
```typescript
export function isRunningDistance(distance: EventDistance): boolean {
  return distance === "5k" || distance === "10k" ||
         distance === "half_marathon" || distance === "marathon" ||
         distance === "ultra";
}
```

Esta función es el **único punto de decisión** entre triatlón y running. Cycling/swimming puro no tiene rama propia.

---

## Área 6 — Comportamiento del atleta mono-deporte

### 6.1 Correcto hoy: runner puro

Un atleta con `athlete_goal_events.sport = 'run'` y `distance = 'marathon'`:
- `isRunningDistance('marathon') === true` → `modality = "running"`
- `resolveWeeklySessionsByDiscipline({ modality: "running", ... })` → `{ natacion: 0, ciclismo: 0, carrera: N }`
- `resolveDisciplineHours({ modality: "running", ... })` → `{ natacion: 0, ciclismo: 0, carrera: H }`
- El seeder de volumen (`seed-plan-volume-core.ts:191-196`) itera sobre `DISCIPLINES = ["natacion","ciclismo","carrera"]` pero solo inserta filas donde `scaledSessions > 0 || durationS > 0` → en la práctica solo inserta `carrera`.

Resultado: el runner puro **funciona** en la capa de volumen. No rompe nada.

### 6.2 Roto hoy: ciclista puro o nadador puro

Un atleta con `sport = 'bike'` y cualquier distancia:
- Ninguna distancia de ciclismo existe en `RUN_TABLE`
- `isRunningDistance(distance)` → `false` para cualquier valor
- `modality = "triathlon"`
- El motor usa TRI_TABLE (distancia → "olympic" como default) y reparte horas entre `natacion`, `ciclismo`, `carrera`
- Resultado: **un ciclista puro recibe sesiones de natación y carrera en su foto y plan de volumen** (silenciosamente incorrecto)

### 6.3 Roto hoy: duatlón

`sport = 'duathlon'` no tiene modalidad ni tabla propia. Cae en triatlón con reparto tripartito incluyendo natación. No hay tabla de volumen para `bici + carrera`.

### 6.4 Constantes hardcodeadas asumiendo 3 disciplinas

`lib/periodization/foto-fill.ts:23-35`:
```typescript
export const ENDURANCE_DISCIPLINES = ["natacion", "ciclismo", "carrera"] as const;
export const DEFAULT_WEEKLY_SESSIONS_BY_DISCIPLINE: Record<string, number> = {
  natacion: 3, ciclismo: 3, carrera: 4,
};
```
Un ciclista puro en la foto recibirá sesiones de natación y carrera desde este baseline.

`lib/ai/tools.ts:59`:
```typescript
const disciplineEnum = z.enum(["natacion", "ciclismo", "carrera"]);
```
La IA solo puede proponer workouts de estas 3 disciplinas.

`lib/ai/system-prompt.ts:111`:
```
discipline: "natacion" | "ciclismo" | "carrera"
```
El system prompt expone exactamente 3 opciones al LLM.

### 6.5 Zona de calentamientos/cooldowns

`supabase/migrations/20260526250100_workout_sessions_seed_templates.sql`: Las 15 plantillas de calentamiento y vuelta a la calma están hardcodeadas para disciplinas 1, 2, 3. Un deporte nuevo (p.ej. ciclismo de montaña como deporte separado) no tendría plantillas.

---

## Resumen de tablas que tocaría un modelo de deporte de primera clase

| Tabla/Archivo | Cambio necesario |
|---------------|-----------------|
| `disciplines` | Añadir filas (o mantener y expandir el catálogo) |
| `athlete_discipline_levels` | Sin cambio estructural; ya soporta N disciplinas |
| `athlete_goal_events.sport` | Expandir CHECK o mover a FK |
| `lib/periodization/discipline-volume.ts` | Nuevo tipo `Modality`, nuevas tablas de volumen |
| `lib/periodization/foto-fill.ts` | `ENDURANCE_DISCIPLINES` dinámico por deporte |
| `lib/ai/tools.ts` | `disciplineEnum` dinámico o ampliado |
| `lib/ai/system-prompt.ts` | Prompt condicional por deporte |
| `knowledge_documents` | Añadir `sport_code` (patrón RAG) |
| `match_knowledge_chunks` RPC | Añadir `filter_sport` |
| `lib/knowledge/search.ts` | Añadir `sport?` a `SearchOptions` |
| `lib/ai/knowledge-tools.ts` | Añadir `sport?` al tool |
| `scripts/seed-knowledge-base.ts` | Añadir `sport_code` a `DocConfig` |
| Seed de 15 plantillas | Añadir plantillas para disciplinas nuevas |
| `lib/export/trainingpeaks.ts` | Expandir `TPSport` |
