# Deporte como Dimensión de Primera Clase — Diseño Técnico

---

## Diagrama de capas

```
  ┌─────────────────────────────────────────────────────────────┐
  │  AI Tool  search_knowledge(query, category?, methodology?,  │
  │           sport?)                                           │
  └───────────────────────────┬─────────────────────────────────┘
                              │
  ┌───────────────────────────▼─────────────────────────────────┐
  │  lib/knowledge/search.ts                                    │
  │  searchKnowledge(query, { methodology?, sport? })           │
  └───────────────────────────┬─────────────────────────────────┘
                              │
  ┌───────────────────────────▼─────────────────────────────────┐
  │  RPC  match_knowledge_chunks(                               │
  │    query_embedding, match_threshold, match_count,           │
  │    filter_category?, filter_methodology?, filter_sport?)    │
  └───────────────────────────┬─────────────────────────────────┘
                              │
  ┌───────────────────────────▼─────────────────────────────────┐
  │  knowledge_documents                                        │
  │  knowledge_chunks                                           │
  │  (sport_code, methodology_code — ambas nullable)            │
  └─────────────────────────────────────────────────────────────┘

  ┌─────────────────────────────────────────────────────────────┐
  │  Fase 1 fix: seed-plan-volume-core.ts                       │
  │  resolveModality(sport, distance) → Modality                │
  │      'bike'/'swim'/'duathlon' → nuevas ramas                │
  └─────────────────────────────────────────────────────────────┘
```

---

## FASE 1 — Archivos a tocar

### 1A — Migración: `sport_code` en RAG + `filter_sport` en RPC

**Archivo nuevo**: `supabase/migrations/20260625100000_knowledge_sport_scope.sql`

```sql
-- 1. Columna sport_code en knowledge_documents
--    nullable = transversal (la gran mayoría de los docs existentes)
alter table knowledge_documents
  add column if not exists sport_code text;

-- 2. Reemplazar match_knowledge_chunks con versión que acepta filter_sport.
--    Mantiene todos los parámetros existentes; añade filter_sport.
--    Principio idéntico a filter_methodology
--    (supabase/migrations/20260624140000_knowledge_methodology_scope.sql:27-67).
create or replace function match_knowledge_chunks(
  query_embedding    vector(1536),
  match_threshold    float   default 0.35,
  match_count        int     default 6,
  filter_category    text    default null,
  filter_methodology text    default null,
  filter_sport       text    default null   -- <-- nuevo
)
returns table (
  id                uuid,
  document_id       uuid,
  content           text,
  heading           text,
  category          text,
  methodology_code  text,
  sport_code        text,                  -- <-- nuevo en respuesta
  similarity        float
)
language sql stable as $$
  select
    kc.id,
    kc.document_id,
    kc.content,
    kc.heading,
    kd.category,
    kd.methodology_code,
    kd.sport_code,
    1 - (kc.embedding <=> query_embedding) as similarity
  from knowledge_chunks kc
  join knowledge_documents kd on kd.id = kc.document_id
  where
    (filter_category is null or kd.category = filter_category)
    and (
      kd.methodology_code is null
      or kd.methodology_code = filter_methodology
    )
    and (
      kd.sport_code is null
      or kd.sport_code = filter_sport
    )
    and 1 - (kc.embedding <=> query_embedding) > match_threshold
  order by kc.embedding <=> query_embedding
  limit match_count;
$$;
```

**Decisión**: añadir `sport_code` al `RETURNS TABLE` del RPC para que la capa TypeScript pueda mapear `KnowledgeChunk.sportCode`. Esto es coherente con cómo `methodology_code` ya aparece en la respuesta (`search.ts:74`).

### 1B — `lib/knowledge/search.ts`

**Cambios**:

1. `KnowledgeChunk` → añadir `sportCode: string | null` al tipo.
2. `SearchOptions` → añadir `sport?: string | null`.
3. `searchKnowledge` → pasar `filter_sport: sport ?? null` al RPC.
4. Mapper de fila → mapear `row.sport_code` a `sportCode`.

**Diff lógico** (no implementar, solo referencia):
```typescript
// KnowledgeChunk — añadir campo
sportCode: string | null

// SearchOptions — añadir campo
sport?: string | null

// searchKnowledge — añadir al rpc call
filter_sport: sport ?? null,

// mapper — añadir al return
sportCode: (row.sport_code as string | null) ?? null,
```

**Coherencia con el patrón**: idéntico a como `methodology` / `methodologyCode` fueron añadidos en la migración anterior (`search.ts:11, 21-22, 60, 74`).

### 1C — `lib/ai/knowledge-tools.ts`

**Cambios**: añadir parámetro `sport` al `inputSchema` de `searchKnowledgeTool`:

```typescript
sport: z
  .string()
  .optional()
  .describe(
    "Código del deporte activo del atleta (p.ej. 'triathlon', 'running', 'cycling', 'swimming', 'duathlon'). " +
    "Pásalo SIEMPRE que busques conocimiento específico de un deporte — esto garantiza que " +
    "NUNCA se mezcle doctrina de otro deporte en los resultados. " +
    "Omítelo solo para búsquedas de fisiología general transversal a todos los deportes " +
    "(zonas base, material técnico, principios de periodización)."
  ),
```

Y pasar `sport` en la llamada a `searchKnowledge({ ..., sport })`.

### 1D — `scripts/seed-knowledge-base.ts`

**Cambios**:

1. `DocConfig` → añadir `sport_code?: string | null`.
2. Upsert → incluir `sport_code: doc.sport_code ?? null` en el objeto a insertar.

Los documentos existentes (zonas triatlón, escaleras, objetivos catálogo) tienen `sport_code: null` (transversales) — ningún cambio necesario en sus entradas.

Documentos futuros de running/ciclismo/natación deberán incluir `sport_code: 'running'` etc.

### 1E — Migración: `applicable_sports` en `training_methodologies`

**Archivo nuevo**: `supabase/migrations/20260625110000_methodology_applicable_sports.sql`

```sql
-- Añadir applicable_sports a training_methodologies.
-- Array vacío = transversal (aplica a cualquier deporte).
-- ['running'] = específica de running; no visible para ciclistas.
alter table training_methodologies
  add column if not exists applicable_sports text[] not null default '{}';

-- Poblar según research/sport-methodologies.md §6 — Tabla de clasificación
update training_methodologies set applicable_sports = '{running,cycling,swimming,triathlon}'
  where code in ('polarized_80_20', 'pyramidal');

update training_methodologies set applicable_sports = '{triathlon,running,cycling}'
  where code = 'friel';

update training_methodologies set applicable_sports = '{cycling,triathlon}'
  where code = 'threshold_sweet_spot';

-- Las metodologías mono-deporte:
-- daniels_vdot y coggan_ftp podrían estar en el seed;
-- si no existen aún, este update es no-op (idempotente).
update training_methodologies set applicable_sports = '{running}'
  where code = 'daniels_vdot';

update training_methodologies set applicable_sports = '{cycling}'
  where code = 'coggan_ftp';

update training_methodologies set applicable_sports = '{swimming}'
  where code = 'css_swimming';
```

**Alternativa descartada**: tabla junction `methodology_applicable_sports(methodology_id, sport_code)`. Descartada para Fase 1 porque requiere crear antes la tabla `sports` (Fase 2) o duplicar los códigos. Array en columna JSONB/text[] es suficiente para las queries de Fase 1 (filtrado `applicable_sports @> ARRAY['running']` en PostgreSQL). Se puede migrar a junction en Fase 2 si se necesitan joins complejos.

### 1F — Fix bug: `lib/periodization/discipline-volume.ts` + `seed-plan-volume-core.ts`

#### `discipline-volume.ts`

**Tipo `Modality`** (línea 17 actual: `"triathlon" | "running"`):
```typescript
// ANTES:
export type Modality = "triathlon" | "running";

// DESPUÉS:
export type Modality = "triathlon" | "running" | "cycling" | "swimming" | "duathlon";
```

**Nuevas tablas mínimas** (Fase 1 — valores conservadores):

```typescript
// CYCLING_TABLE — ciclista puro: solo ciclismo, distribución idéntica a TRI pero sin nat/car
// La frecuencia por fase se basa en la columna ciclismo de TRI_TABLE como referencia.
// Ejemplo: olympic.base = { ciclismo: 4 } (mismo que TRI_TABLE.olympic.base.ciclismo)
// natacion y carrera siempre 0.
export const CYCLING_SESSIONS: Record<PlanPhase, number> = {
  base: 4, build: 5, peak: 5, taper: 3, maintenance: 3, transition: 2,
};

// SWIMMING_TABLE — nadador puro: solo natación
export const SWIMMING_SESSIONS: Record<PlanPhase, number> = {
  base: 4, build: 5, peak: 5, taper: 3, maintenance: 3, transition: 2,
};

// DUATHLON_TABLE — bici + carrera (sin natación)
// Se aproxima a TRI_TABLE redistribuyendo el % de natación entre bici y carrera.
export const DUATHLON_SESSIONS: Record<PlanPhase, { ciclismo: number; carrera: number }> = {
  base:        { ciclismo: 4, carrera: 3 },
  build:       { ciclismo: 5, carrera: 4 },
  peak:        { ciclismo: 5, carrera: 4 },
  taper:       { ciclismo: 3, carrera: 3 },
  maintenance: { ciclismo: 3, carrera: 3 },
  transition:  { ciclismo: 2, carrera: 2 },
};
```

**Nuevas ramas en `resolveWeeklySessionsByDiscipline`**:
```typescript
case "cycling":
  return { natacion: 0, ciclismo: CYCLING_SESSIONS[phase], carrera: 0 };
case "swimming":
  return { natacion: SWIMMING_SESSIONS[phase], ciclismo: 0, carrera: 0 };
case "duathlon":
  const d = DUATHLON_SESSIONS[phase];
  return { natacion: 0, ciclismo: d.ciclismo, carrera: d.carrera };
```

**`FALLBACK_WEEKLY_HOURS`** (línea 180-183 actual):
```typescript
// ANTES — solo triathlon y running:
const FALLBACK_WEEKLY_HOURS: Record<Modality, Record<Tier, number>> = {
  triathlon: { beginner: 7, competitive: 11, elite: 18 },
  running:   { beginner: 3.5, competitive: 6, elite: 11 },
};

// DESPUÉS — añadir nuevas modalidades:
const FALLBACK_WEEKLY_HOURS: Record<Modality, Record<Tier, number>> = {
  triathlon: { beginner: 7, competitive: 11, elite: 18 },
  running:   { beginner: 3.5, competitive: 6, elite: 11 },
  cycling:   { beginner: 5, competitive: 8, elite: 14 },
  swimming:  { beginner: 3, competitive: 5, elite: 9 },
  duathlon:  { beginner: 5, competitive: 8, elite: 13 },
};
```

#### `lib/periodization/seed-plan-volume-core.ts`

**Función `resolveModality`** (nueva función extrayendo la lógica de línea 118):

```typescript
// Antes (línea 118):
const modality: Modality = isRunningDistance(distance) ? "running" : "triathlon";

// Después: nueva función pura (testeable):
export function resolveModality(sport: string | null | undefined, distance: EventDistance): Modality {
  if (sport === 'run' || isRunningDistance(distance)) return "running";
  if (sport === 'bike')     return "cycling";
  if (sport === 'swim')     return "swimming";
  if (sport === 'duathlon') return "duathlon";
  return "triathlon"; // triathlon, other, null, custom
}

// Uso en seed-plan-volume-core.ts:118 (ya con sport disponible del evento):
const modality = resolveModality(linkedEvent?.sport, distance);
```

**Cómo se obtiene `sport` del evento**: el caller `seed-plan-volume-core.ts` ya recibe el evento objetivo como `linked` (del código circundante en líneas 113-119). Se añade `linked?.sport` como argumento a `resolveModality`.

#### `lib/periodization/foto-fill.ts`

`ENDURANCE_DISCIPLINES` (línea 23-35) es un array fijo. En Fase 1 se añade lógica condicional:

```typescript
export function getEnduranceDisciplines(sport?: string | null): readonly string[] {
  if (sport === 'bike') return ['ciclismo'] as const;
  if (sport === 'swim') return ['natacion'] as const;
  if (sport === 'run')  return ['carrera'] as const;
  if (sport === 'duathlon') return ['ciclismo', 'carrera'] as const;
  return ENDURANCE_DISCIPLINES; // triatlón: ['natacion', 'ciclismo', 'carrera']
}
```

`foto-fill-core.ts:134` deberá recibir el sport del contexto y usar `getEnduranceDisciplines(sport)`.

---

## FASE 2 — Esquema de base de datos

### Migración: `supabase/migrations/20260630100000_sports_multisport_model.sql`

```sql
-- Precaución: disciplines ya existe como tabla sin migración (current-model.md §1.1).
-- Crear migración idempotente para tener la tabla bajo control del repo.
create table if not exists public.disciplines (
  id          smallint generated always as identity primary key,
  code        text not null unique,
  name        text not null,
  order_index int not null default 0
);
-- No-op si ya existe con los datos correctos.
insert into public.disciplines (code, name, order_index) values
  ('natacion', 'Natación',  1),
  ('ciclismo', 'Ciclismo',  2),
  ('carrera',  'Carrera',   3)
on conflict (code) do nothing;

-- Tabla sports: catálogo extensible de deportes
create table if not exists public.sports (
  id            uuid    primary key default gen_random_uuid(),
  code          text    not null unique,
  name          text    not null,
  is_multisport boolean not null default false,
  created_at    timestamptz not null default now()
);

-- Composición deporte → disciplinas
create table if not exists public.sport_disciplines (
  sport_id        uuid     not null references public.sports(id)      on delete cascade,
  discipline_id   smallint not null references public.disciplines(id) on delete restrict,
  sequence_order  int      not null,
  min_volume_pct  numeric(5,2) not null default 0,
  max_volume_pct  numeric(5,2) not null default 100,
  primary key (sport_id, discipline_id)
);

-- Distancias por deporte
create table if not exists public.sport_distances (
  id                       uuid primary key default gen_random_uuid(),
  sport_id                 uuid not null references public.sports(id) on delete cascade,
  code                     text not null,
  name                     text not null,
  typical_duration_minutes int,
  disciplines_breakdown    jsonb,
  unique (sport_id, code)
);

-- Reparto de volumen por (deporte, fase, disciplina)
-- Reemplaza TRI_TABLE, RUN_TABLE, TRI_TIME_SHARE de discipline-volume.ts
create table if not exists public.sport_phase_distributions (
  sport_id          uuid       not null references public.sports(id)      on delete cascade,
  phase_code        text       not null check (phase_code in ('base','build','peak','race','transition','taper','maintenance')),
  discipline_id     smallint   not null references public.disciplines(id) on delete restrict,
  sessions_per_week int        not null default 0,
  volume_pct        numeric(5,2) not null default 0,  -- % de tiempo (análogo a TRI_TIME_SHARE)
  primary key (sport_id, phase_code, discipline_id)
);

-- Variantes de metodología por deporte (operacionalización de zonas)
create table if not exists public.methodology_sport_variants (
  methodology_id   uuid not null references public.training_methodologies(id) on delete cascade,
  sport_code       text not null,
  zone_definitions jsonb not null default '{}',
  measurement_unit text not null check (measurement_unit in ('pace','power','css','heart_rate')),
  primary key (methodology_id, sport_code)
);
```

### Seed inicial (dentro de la misma migración o migración separada `...100100_seed_sports.sql`)

```sql
-- Deportes iniciales
insert into public.sports (code, name, is_multisport) values
  ('triathlon', 'Triatlón',  true),
  ('running',   'Running',   false),
  ('cycling',   'Ciclismo',  false),
  ('swimming',  'Natación',  false),
  ('duathlon',  'Duatlón',   true)
on conflict (code) do nothing;

-- Composición triatlón (IDs de disciplines: natacion=1, ciclismo=2, carrera=3)
insert into public.sport_disciplines (sport_id, discipline_id, sequence_order, min_volume_pct, max_volume_pct)
select s.id, 1, 1, 10, 25 from sports s where s.code = 'triathlon'
union all
select s.id, 2, 2, 35, 50 from sports s where s.code = 'triathlon'
union all
select s.id, 3, 3, 25, 45 from sports s where s.code = 'triathlon'
on conflict do nothing;

-- Running puro
insert into public.sport_disciplines (sport_id, discipline_id, sequence_order, min_volume_pct, max_volume_pct)
select s.id, 3, 1, 100, 100 from sports s where s.code = 'running'
on conflict do nothing;

-- Ciclismo puro
insert into public.sport_disciplines (sport_id, discipline_id, sequence_order, min_volume_pct, max_volume_pct)
select s.id, 2, 1, 100, 100 from sports s where s.code = 'cycling'
on conflict do nothing;

-- Natación pura
insert into public.sport_disciplines (sport_id, discipline_id, sequence_order, min_volume_pct, max_volume_pct)
select s.id, 1, 1, 100, 100 from sports s where s.code = 'swimming'
on conflict do nothing;

-- Duatlón (bici + carrera)
insert into public.sport_disciplines (sport_id, discipline_id, sequence_order, min_volume_pct, max_volume_pct)
select s.id, 2, 1, 35, 55 from sports s where s.code = 'duathlon'
union all
select s.id, 3, 2, 35, 55 from sports s where s.code = 'duathlon'
on conflict do nothing;
```

El seed de `sport_phase_distributions` se hace en migración separada y es la conversión literal de `TRI_TABLE` (sessions), `TRI_TIME_SHARE` (volume_pct) y `RUN_TABLE` a filas SQL — ver tarea T-2.3.

---

## Archivos afectados — resumen

### Fase 1

| Archivo | Tipo | Cambio |
|---------|------|--------|
| `supabase/migrations/20260625100000_knowledge_sport_scope.sql` | NUEVO | Columna `sport_code` + RPC actualizado |
| `supabase/migrations/20260625110000_methodology_applicable_sports.sql` | NUEVO | Columna `applicable_sports` + seed valores |
| `lib/knowledge/search.ts` | MODIFICAR | `SearchOptions.sport`, `KnowledgeChunk.sportCode`, `filter_sport` en RPC call |
| `lib/ai/knowledge-tools.ts` | MODIFICAR | Parámetro `sport` en `inputSchema` y `execute` |
| `scripts/seed-knowledge-base.ts` | MODIFICAR | Campo `sport_code` en `DocConfig` y upsert |
| `lib/periodization/discipline-volume.ts` | MODIFICAR | Tipo `Modality` + nuevas tablas + nuevas ramas + `FALLBACK_WEEKLY_HOURS` |
| `lib/periodization/seed-plan-volume-core.ts` | MODIFICAR | `resolveModality()` nueva función + uso |
| `lib/periodization/foto-fill.ts` | MODIFICAR | `getEnduranceDisciplines(sport?)` + condicional |
| `lib/periodization/foto-fill-core.ts` | MODIFICAR | Pasar `sport` a `getEnduranceDisciplines` |

### Fase 2

| Archivo | Tipo | Cambio |
|---------|------|--------|
| `supabase/migrations/20260630100000_sports_multisport_model.sql` | NUEVO | Tablas `sports`, `sport_disciplines`, `sport_distances`, `sport_phase_distributions`, `methodology_sport_variants` |
| `supabase/migrations/20260630100100_seed_sports.sql` | NUEVO | Seed TRI/RUN/BIKE/SWIM/DUA + composición + `sport_phase_distributions` con valores de TRI_TABLE/RUN_TABLE |
| `lib/periodization/discipline-volume.ts` | MODIFICAR | Reemplazar constantes hardcoded por queries a `sport_phase_distributions` |
| `lib/periodization/foto-fill.ts` | MODIFICAR | `ENDURANCE_DISCIPLINES` dinámico desde `sport_disciplines` |
| `lib/ai/tools.ts` | MODIFICAR | `disciplineEnum` dinámico según deporte activo (o ampliado con todas las disciplinas posibles) |
| `lib/ai/system-prompt.ts` | MODIFICAR | Identidad condicional: "entrenador de {deporte}" en lugar de hardcoded triatlón |

---

## Decisiones de diseño y alternativas descartadas

### Decisión 1: Fase 1 como mirror estricto de `methodology_code`

El patrón `methodology_code` → `filter_methodology` está probado, en producción y bien documentado. Replicarlo exactamente para `sport_code` → `filter_sport` reduce el riesgo de introducir comportamientos inesperados. El único cambio es el nombre del campo.

**Alternativa descartada**: implementar sport scope con un enum Postgres en lugar de texto libre. Descartada porque requiere un `ALTER TYPE` por cada deporte nuevo — incompatible con el objetivo de extensibilidad sin cambios de código.

### Decisión 2: `applicable_sports` como array text[] (Fase 1) vs tabla junction (Fase 2)

En Fase 1, `text[]` es suficiente: la query de filtrado es `applicable_sports = '{}'::text[] OR applicable_sports @> ARRAY[deporte_activo]`, soportada nativamente por PostgreSQL. No requiere joins.

En Fase 2, si se necesitan queries complejas (p.ej. "metodologías que aplican a exactamente estos dos deportes"), se puede migrar a tabla junction `methodology_applicable_sports(methodology_id uuid, sport_code text)` en una migración aditiva, sin romper el comportamiento existente.

### Decisión 3: No añadir `sport_id` a `periodizations` en Fase 1

El deporte se infiere del evento objetivo (RF-1.6 contrato). Añadir una columna `sport_id` requiere una decisión sobre el valor por defecto para periodizaciones existentes y una migración cuidadosa. Diferido a Fase 2 si se necesita para optimización de queries.

### Decisión 4: Tablas mínimas de Fase 1 para `cycling`/`swimming`/`duathlon`

En lugar de calcular las frecuencias y % de tiempo desde primeros principios, las tablas de Fase 1 se derivan conservadoramente de las columnas correspondientes de `TRI_TABLE`. Esto garantiza que los valores son al menos plausibles mientras se prepara el modelo de datos completo de Fase 2. Los valores se documentan explícitamente para que sean fáciles de revisar/ajustar.

### Decisión 5: `disciplines` tabla bajo control del repo

La tabla `disciplines` existe pero sin migración (`current-model.md §1.1`). Se crea una migración idempotente `CREATE TABLE IF NOT EXISTS` como primer paso de Fase 2 para que el esquema esté bajo control de versiones. El `INSERT ... ON CONFLICT DO NOTHING` garantiza que los IDs existentes (1=natación, 2=ciclismo, 3=carrera) no se alteran.
