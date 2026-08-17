-- L1 — PLANTILLAS DE PERIODIZACIÓN del entrenador ("esqueletos", SIN atleta y
-- SIN fechas absolutas). docs/specs/autoria-directa-entrenador/
-- diseno-plantilla-adaptador.md §L1: el entrenador manda en la ESTRUCTURA —
-- la plantilla declara bloques (fase × semanas × patrón de carga × intención)
-- y la semana tipo (qué día va la larga/calidad de cada disciplina), y el
-- instantiate determinista la convierte en un plan real anclado a fechas.
--
-- POR QUÉ TABLAS PARALELAS y no las reales (auditoria-plantillas-ui.md §0 y
-- §2.a — cinco capas lo impiden, ninguna opcional): `periodizations.athlete_id`
-- es NOT NULL con FK a athletes, y TODA la cadena de RLS de periodización
-- (`periodizations_owner`, 20260524190000_periodization_schema.sql:74-77)
-- exige `athletes.coach_id = auth.uid()` VÍA el athlete_id — una fila sin
-- atleta no sería ni legible. Las plantillas viven aparte, con ownership del
-- coach DIRECTO (owner_user_id) y tiempo RELATIVO (semanas por bloque, no
-- fechas): es la "Alternativa B" de la auditoría §4, elegida cuando el destino
-- es un catálogo de plantillas de verdad, no un atleta ficticio.
--
-- Tiempo RELATIVO: `template_blocks.weeks` (duración) + `position` (orden).
-- Las fechas absolutas las produce `templateToPlanDraft`
-- (lib/periodization/plan-templates.ts) al instanciar, con dos anclajes:
-- por fecha de inicio o por evento-A-al-final (el taper acaba en el evento,
-- misma regla de oro que buildAnchoredDefaultMacro).
--
-- La "celda mínima" del diseño (§L1 template_slots: week_offset × día ×
-- disciplina × zona × banda de dosis) queda para un incremento posterior —
-- este L1 entrega el esqueleto usable: bloques + semana tipo.

-- ---------------------------------------------------------------------------
-- 1) plan_templates — cabecera de la plantilla (owner = coach, sin atleta)
-- ---------------------------------------------------------------------------

create table public.plan_templates (
  id                uuid primary key default gen_random_uuid(),
  -- Mismo destino de FK que athletes.coach_id (20260524180000): el coach es
  -- una fila de public.profiles espejo de auth.users. Borrar el perfil se
  -- lleva sus plantillas (igual que se lleva sus atletas).
  owner_user_id     uuid not null references public.profiles(id) on delete cascade,
  name              text not null check (char_length(name) between 1 and 80),
  notes             text,
  -- Mismo FK y semántica que periodizations.methodology_id (20260603150000:
  -- 177): NULL = sin metodología; borrar la metodología deja la plantilla viva.
  methodology_id    uuid references public.training_methodologies(id) on delete set null,
  -- Distancia del evento para el que está calibrada la plantilla. MISMO
  -- vocabulario que athlete_goal_events.distance (GoalDistance,
  -- lib/periodization/goal-events-queries.ts) — es el que consumen
  -- distanceToBand/taperWeeksForEvent al sembrar zonas; NO el legado
  -- periodizations.event_type (sprint|olimpico|medio|iron|otro).
  target_event_type text check (target_event_type in
    ('sprint','olympic','70.3','ironman','half_marathon','marathon','5k','10k','ultra','custom')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index plan_templates_owner_idx on public.plan_templates (owner_user_id);

-- set_updated_at ya existe (20260603120000, create or replace idempotente).
create trigger trg_plan_templates_updated
  before update on public.plan_templates
  for each row execute function public.set_updated_at();

comment on table public.plan_templates is
  'Plantilla de periodización del coach (L1 de diseno-plantilla-adaptador.md): esqueleto SIN atleta y con tiempo RELATIVO (bloques en semanas, no fechas). Paralela a periodizations a propósito (auditoria-plantillas-ui.md §0: athlete_id NOT NULL + RLS encadenada a athletes.coach_id impiden reutilizarla). Se instancia a plan real con templateToPlanDraft (lib/periodization/plan-templates.ts) + createPeriodization.';

comment on column public.plan_templates.id is
  'PK de la plantilla.';
comment on column public.plan_templates.owner_user_id is
  'Coach dueño (FK a profiles, mismo destino que athletes.coach_id). El ownership de RLS es DIRECTO contra auth.uid() — sin cadena vía atleta, porque no hay atleta.';
comment on column public.plan_templates.name is
  'Nombre de la plantilla (1-80 chars; el zod planTemplateCreateSchema impone el mismo tope).';
comment on column public.plan_templates.notes is
  'Notas libres del coach sobre la plantilla.';
comment on column public.plan_templates.methodology_id is
  'Metodología con la que se calibró la plantilla (FK training_methodologies). NULL = sin metodología; al instanciar se copia a periodizations.methodology_id.';
comment on column public.plan_templates.target_event_type is
  'Distancia del evento objetivo para el que está pensada la plantilla. Vocabulario de athlete_goal_events.distance (GoalDistance): sprint|olympic|70.3|ironman|half_marathon|marathon|5k|10k|ultra|custom. NULL = genérica. Al instanciar alimenta event_distance de createPeriodization (banda de zonas/taper).';
comment on column public.plan_templates.created_at is
  'Alta de la plantilla.';
comment on column public.plan_templates.updated_at is
  'Última edición (trigger set_updated_at).';

-- ---------------------------------------------------------------------------
-- 2) template_blocks — bloques relativos (el "mesociclo" de la plantilla)
-- ---------------------------------------------------------------------------

create table public.template_blocks (
  id                       uuid primary key default gen_random_uuid(),
  template_id              uuid not null references public.plan_templates(id) on delete cascade,
  -- Orden del bloque dentro de la plantilla (0-based, como mesocycles.
  -- order_index). SIN unique a propósito — mismo criterio que mesocycles
  -- (invariante 1 de lib/periodization/mesocycle-structure.ts): un swap son
  -- dos UPDATEs sin transacción DDL vía PostgREST y un UNIQUE lo rompería en
  -- el estado intermedio; la capa pura ordena por (position, id) y re-canoniza.
  position                 smallint not null check (position >= 0),
  -- Mismo FK que mesocycles.phase_id (20260524190000): catálogo
  -- training_phases (base|especifico|pico|descarga|transicion|mantenimiento).
  -- La capa de dominio habla phase_code y la action mapea code→id, exactamente
  -- como createPeriodization.
  phase_id                 smallint not null references public.training_phases(id),
  -- Duración RELATIVA del bloque. La BD solo exige >0; el tope de producto
  -- (1-26) lo impone el zod (MAX_TEMPLATE_BLOCK_WEEKS, hermano de
  -- MAX_INSERT_WEEKS en mesocycle-structure.ts).
  weeks                    smallint not null check (weeks > 0),
  -- Los CUATRO escalares de intención copian EXACTAMENTE los dominios de sus
  -- columnas espejo en mesocycles (así planToTemplate/templateToPlanDraft son
  -- copias sin traducción):
  --   loading_pattern           — CHECK de mesocycles.loading_pattern
  --   coach_block_mode          — 20260714130000_mesocycle_block_mode.sql
  --   coach_block_objective     — 20260720130000_mesocycle_block_objective.sql
  --   coach_limiter_discipline  — 20260714130000_mesocycle_block_mode.sql
  loading_pattern          text check (loading_pattern in ('4+1','3+1','2+1','1+1','custom')),
  coach_block_mode         text check (coach_block_mode in ('base','calidad','descarga','afinamiento')),
  coach_block_objective    text check (coach_block_objective is null or char_length(coach_block_objective) <= 500),
  coach_limiter_discipline text check (coach_limiter_discipline in ('natacion','ciclismo','carrera')),
  created_at               timestamptz not null default now()
);

create index template_blocks_template_idx
  on public.template_blocks (template_id, position);

comment on table public.template_blocks is
  'Bloque RELATIVO de una plantilla (espejo sin fechas de mesocycles): fase + semanas + patrón de carga + intención del coach. position ordena (0-based, sin UNIQUE — mismo criterio que mesocycles.order_index); al instanciar, templateToPlanDraft convierte weeks en ventanas contiguas de fechas (next.start = prev.end + 1, como buildAnchoredDefaultMacro).';

comment on column public.template_blocks.id is
  'PK del bloque.';
comment on column public.template_blocks.template_id is
  'Plantilla a la que pertenece (cascade: borrar la plantilla se lleva sus bloques).';
comment on column public.template_blocks.position is
  'Posición del bloque en la plantilla (0-based, espejo de mesocycles.order_index). Sin UNIQUE deliberadamente; la capa pura ordena por (position, id) y re-canoniza como mesocycle-structure.ts hace con order_index.';
comment on column public.template_blocks.phase_id is
  'Fase del bloque (FK training_phases, igual que mesocycles.phase_id). La app habla phase_code y mapea code→id en la action (patrón createPeriodization).';
comment on column public.template_blocks.weeks is
  'Duración del bloque en semanas (>0; tope de producto 1-26 en zod). Es el tiempo RELATIVO que sustituye a start_date/end_date.';
comment on column public.template_blocks.loading_pattern is
  'Patrón de semanas del bloque: 4+1 | 3+1 | 2+1 | 1+1 | custom. MISMO dominio que mesocycles.loading_pattern. NULL = sin declarar.';
comment on column public.template_blocks.coach_block_mode is
  'Modo de bloque (base|calidad|descarga|afinamiento), espejo de mesocycles.coach_block_mode (20260714130000). NULL = sin modo declarado.';
comment on column public.template_blocks.coach_block_objective is
  'Frase libre de objetivo del bloque (<=500 chars), espejo de mesocycles.coach_block_objective (20260720130000). NULL = sin objetivo.';
comment on column public.template_blocks.coach_limiter_discipline is
  'Disciplina a priorizar en el bloque (natacion|ciclismo|carrera), espejo de mesocycles.coach_limiter_discipline (20260714130000). NULL = la del perfil del atleta al instanciar.';
comment on column public.template_blocks.created_at is
  'Alta del bloque.';

-- ---------------------------------------------------------------------------
-- 3) template_week_pattern — semana tipo (espejo de periodization_day_preferences)
-- ---------------------------------------------------------------------------

-- ESPEJO 1:1 de periodization_day_preferences EN SU MODELO MULTI-CALIDAD
-- (20260731120000 + 20260803150000_day_preferences_multi_quality), cambiando
-- periodization_id por template_id: mismo slot_kind, mismo convenio de día
-- (1=lunes..7=domingo, como athletes.available_days). La LARGA es única por
-- (template, disciplina) — índice parcial —; la CALIDAD admite varios días
-- (una fila por día, UNIQUE con day_of_week; tope de 3 por disciplina en zod:
-- templateWeekPatternListSchema). Al instanciar, las filas se copian TAL CUAL
-- a periodization_day_preferences (day_of_week es un entero abstracto — no
-- hay fecha que remapear, ver buildClonedDayPreferenceRows en
-- lib/periodization/clone-periodization.ts).
create table public.template_week_pattern (
  id            uuid primary key default gen_random_uuid(),
  template_id   uuid not null references public.plan_templates(id) on delete cascade,
  discipline_id smallint not null references public.disciplines(id) on delete restrict,
  -- 'larga'   = la sesión LARGA (isLong) de esa disciplina cada semana.
  -- 'calidad' = una de sus sesiones DURAS (Z4+); si hay más duras que pines,
  --             las demás se empaquetan alrededor respetando
  --             minRestDaysBetweenHard (session-scheduler.ts).
  slot_kind     text not null check (slot_kind in ('larga', 'calidad')),
  -- Mismo convenio que athletes.available_days: 1=lunes .. 7=domingo (ISO).
  day_of_week   smallint not null check (day_of_week between 1 and 7),
  created_at    timestamptz not null default now(),
  -- Multi-calidad: mismo (template, disciplina, tipo) en días distintos sí;
  -- el mismo día dos veces no. Nombre explícito, espejo del de coach_week_pattern.
  constraint template_week_pattern_pin_day_key
    unique (template_id, discipline_id, slot_kind, day_of_week)
);

-- La LARGA sigue única por (template, disciplina): índice único PARCIAL,
-- mismo criterio que coach_week_pattern_larga_unica_idx.
create unique index template_week_pattern_larga_unica_idx
  on public.template_week_pattern (template_id, discipline_id)
  where slot_kind = 'larga';

-- Sin índice extra por template_id: el UNIQUE de arriba ya indexa ese prefijo
-- (el índice separado del espejo periodization_day_preferences era redundante
-- con su propio UNIQUE por la misma razón; aquí no se repite).

comment on table public.template_week_pattern is
  'Semana tipo de la plantilla: qué día va la sesión larga (único por disciplina) y qué días —hasta 3— la calidad de cada disciplina. ESPEJO multi-calidad de periodization_day_preferences (20260731120000 + 20260803150000) con template_id en vez de periodization_id; al instanciar se copia fila a fila (day_of_week es abstracto, sin fechas) y el scheduler la obedece vía ScheduleConstraints.pinnedDays.';

comment on column public.template_week_pattern.id is
  'PK del pin.';
comment on column public.template_week_pattern.template_id is
  'Plantilla a la que pertenece (cascade).';
comment on column public.template_week_pattern.discipline_id is
  'Disciplina del pin (FK disciplines, restrict — mismo criterio que periodization_day_preferences).';
comment on column public.template_week_pattern.slot_kind is
  'larga (la sesión LARGA/isLong de la disciplina; única por disciplina) | calidad (una de sus sesiones DURAS Z4+; hasta 3 días por disciplina, una fila por día). Mismo dominio que periodization_day_preferences.slot_kind.';
comment on column public.template_week_pattern.day_of_week is
  'Día de la semana fijado para este (template, discipline, slot_kind). 1=lunes..7=domingo, mismo convenio que athletes.available_days. Con slot_kind=calidad puede haber varias filas (varios días) para la misma disciplina.';
comment on column public.template_week_pattern.created_at is
  'Alta del pin.';

-- ---------------------------------------------------------------------------
-- 4) RLS — ownership del coach DIRECTO (sin cadena vía atleta: no hay atleta)
-- ---------------------------------------------------------------------------

-- Patrón imitado: ai_conversations_owner (owner directo `user_id = auth.uid()`)
-- + ai_messages_owner (hijas a 1 salto vía FK al padre), de
-- 20260525180000_ai_conversations_and_messages.sql — la pareja del repo con
-- EXACTAMENTE esta forma de ownership. Se envuelve auth.uid() en (select ...)
-- por el convenio de initplan de 20260629100000 (se evalúa una vez por query,
-- no por fila). No aplican los helpers SECURITY DEFINER de 20260629110000:
-- existen para cadenas de 3-4 saltos; aquí la cadena es de 0-1 saltos.

alter table public.plan_templates enable row level security;

create policy plan_templates_owner on public.plan_templates
  for all
  to authenticated
  using (owner_user_id = (select auth.uid()))
  with check (owner_user_id = (select auth.uid()));

alter table public.template_blocks enable row level security;

create policy template_blocks_owner on public.template_blocks
  for all
  to authenticated
  using (exists (
    select 1
    from public.plan_templates t
    where t.id = template_id and t.owner_user_id = (select auth.uid())
  ))
  with check (exists (
    select 1
    from public.plan_templates t
    where t.id = template_id and t.owner_user_id = (select auth.uid())
  ));

alter table public.template_week_pattern enable row level security;

create policy template_week_pattern_owner on public.template_week_pattern
  for all
  to authenticated
  using (exists (
    select 1
    from public.plan_templates t
    where t.id = template_id and t.owner_user_id = (select auth.uid())
  ))
  with check (exists (
    select 1
    from public.plan_templates t
    where t.id = template_id and t.owner_user_id = (select auth.uid())
  ));
