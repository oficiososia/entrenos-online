-- =============================================================================
-- GESTIÓN DE LESIONES — L0: la lesión con ETAPAS y su PLAN DE GESTIÓN
-- =============================================================================
--
-- Diseño: docs/specs/gestion-de-lesiones/propuesta.md §3 y §8, APROBADO por el
-- entrenador el 22-oct-2026 (las 12 decisiones con la opción recomendada).
--
-- QUÉ
--   1. `athlete_injuries` gana el PLAN DE GESTIÓN: tejido, inicio, «cómo la
--      llevamos» (objetivo_gestion), la etapa en la que está, el alta prevista
--      y la nota que verá el atleta. `notes` sigue siendo del entrenador.
--   2. `injury_stages` (NUEVA): las ETAPAS de la lesión (aguda → controlada →
--      vuelta → alta), cada una con sus fechas previstas y reales, SUS
--      restricciones (el MISMO vocabulario y el mismo CHECK que la lista de
--      la lesión), las que él quiere solo como aviso, sus excepciones a la
--      matriz, su escalera de vuelta (una familia de SU biblioteca), su
--      umbral de dolor y su criterio de paso.
--   3. `injury_race_decisions` (NUEVA): qué decide con cada carrera que cae
--      dentro de la lesión (mantener · sin objetivo · no va · pendiente). El
--      EFECTO se escribe por los caminos de siempre (prioridad y `participa`
--      de su participación); aquí queda la decisión y lo que había antes.
--   4. `injury_adjustments` (NUEVA): lo que él ACEPTÓ en una vista previa
--      («por lesión: …»), con el antes y el después, para poder devolverlo.
--      Para el plan del grupo, el «no pisar» sigue siendo `group_slot_overrides`.
--   5. `group_plan_slots.tipo_sesion` (decisión 7): el tipo de sesión del
--      hueco (suave · larga · series · tecnica · gym), guardado al ponerlo.
--      NULL = hueco viejo: se deduce.
--   6. LA FILA QUE HAY se migra: cada lesión sin etapas recibe UNA etapa con
--      sus restricciones de hoy (activa → aguda; recuperandose → vuelta, con
--      TODAS sus restricciones como «solo aviso», que es exactamente lo que
--      hacían hasta hoy; historica → alta). Así lo que hoy respeta la lesión
--      sale igual (test de no-regresión en lib/athletes/lesiones/).
--
-- LO QUE NO HACE (y por qué)
--   · NO quita `athlete_injuries.restrictions`. El código nuevo ya no la lee ni
--     la escribe; se retira en una migración APARTE y pequeña,
--     20261022120100_lesiones_retira_restrictions.sql, que se aplica DESPUÉS
--     de desplegar (vuelve a migrar lo que el código viejo hubiera escrito
--     entre medias y entonces la quita).
--   · NO toca la RLS de lectura del atleta sobre `athlete_injuries` (lee
--     `notes`): es la fase L7 (su app), propuesta §8.6.
--
-- ORDEN: aplicar ANTES de desplegar el código de esta rama (es aditiva: el
--   código desplegado hoy sigue funcionando con ella). Sin ella, el código
--   nuevo pinta «falta la migración» en la ficha y no adapta nada.
--
-- IDEMPOTENTE: `if not exists` en columnas, tablas e índices; constraints y
--   policies dentro de bloques `do` que miran el catálogo; `create or replace`
--   en funciones y triggers. SIN `drop`.
--
-- CÓMO REVERTIR (a mano, en este orden): drop table injury_adjustments,
--   injury_race_decisions; alter table athlete_injuries drop column
--   etapa_actual_id; drop table injury_stages; y las columnas añadidas.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1) athlete_injuries: el plan de gestión
-- ---------------------------------------------------------------------------

alter table public.athlete_injuries
  add column if not exists tejido text,
  add column if not exists inicio text,
  add column if not exists objetivo_gestion text,
  add column if not exists etapa_actual_id uuid,
  add column if not exists alta_prevista date,
  add column if not exists nota_para_atleta text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'athlete_injuries_tejido_chk') then
    alter table public.athlete_injuries add constraint athlete_injuries_tejido_chk
      check (tejido is null or tejido in ('hueso', 'tendon', 'musculo', 'articulacion', 'otro'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'athlete_injuries_inicio_chk') then
    alter table public.athlete_injuries add constraint athlete_injuries_inicio_chk
      check (inicio is null or inicio in ('agudo', 'repetitivo', 'mixto'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'athlete_injuries_objetivo_gestion_chk') then
    alter table public.athlete_injuries add constraint athlete_injuries_objetivo_gestion_chk
      check (objetivo_gestion is null or objetivo_gestion in ('mantener_forma', 'proteger', 'llegar_a_carrera', 'aprovechar'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'athlete_injuries_nota_para_atleta_chk') then
    alter table public.athlete_injuries add constraint athlete_injuries_nota_para_atleta_chk
      check (nota_para_atleta is null or char_length(nota_para_atleta) <= 500);
  end if;
  -- (id, athlete_id) único: lo usan las claves ajenas compuestas de las tablas
  -- hijas, que así llevan su `athlete_id` (para la RLS con los helpers de
  -- siempre) sin poder discrepar del de su lesión.
  if not exists (select 1 from pg_constraint where conname = 'athlete_injuries_id_athlete_uk') then
    alter table public.athlete_injuries add constraint athlete_injuries_id_athlete_uk unique (id, athlete_id);
  end if;
end $$;

comment on column public.athlete_injuries.tejido is
  'hueso | tendon | musculo | articulacion | otro. Fija el umbral de dolor por defecto (hueso 0/10, tendon 5/10; el resto lo fija el entrenador) y la plantilla de etapas (propuesta gestion-de-lesiones §3.4, decision 10). NULL = sin decir.';
comment on column public.athlete_injuries.inicio is
  'agudo | repetitivo | mixto (consenso IOC, Bahr 2020). Contexto para recidivas. NULL = sin decir.';
comment on column public.athlete_injuries.objetivo_gestion is
  '«Como la llevamos»: mantener_forma | proteger | llegar_a_carrera | aprovechar. Mueve la matriz de sustitucion de lib/athletes/lesiones/matriz.ts. NULL = SIN PLAN DE GESTION: lo que la lesion cambiaria sale como conflicto en la vista previa y no se escribe hasta que el entrenador decida (decision 2).';
comment on column public.athlete_injuries.etapa_actual_id is
  'La etapa en la que esta HOY (injury_stages.id). La escribe SOLO el guardado de la lesion y «Pasar de etapa» (lib/athletes/lesiones/etapas.ts, estadoDesdeEtapas): status y resolved_on se derivan de ella.';
comment on column public.athlete_injuries.alta_prevista is
  'Fin previsto de la ultima etapa antes del alta: lo calcula estadoDesdeEtapas al guardar. Para el roster y para saber que carreras caen dentro de la lesion.';
comment on column public.athlete_injuries.nota_para_atleta is
  'Lo unico de texto que vera el atleta en su app (max 500). notes sigue siendo privada del entrenador.';
comment on column public.athlete_injuries.status is
  'Etiqueta gruesa DERIVADA de la etapa actual (aguda/controlada -> activa, vuelta -> recuperandose, alta -> historica); la escribe estadoDesdeEtapas. Desde el 22-oct-2026 recuperandose YA NO degrada sus restricciones a aviso: manda lo que diga cada etapa (injury_stages.solo_aviso).';

-- ---------------------------------------------------------------------------
-- 2) injury_stages: las etapas
-- ---------------------------------------------------------------------------

create table if not exists public.injury_stages (
  id                      uuid primary key default gen_random_uuid(),
  injury_id               uuid not null,
  athlete_id              uuid not null,
  orden                   smallint not null check (orden between 1 and 12),
  etapa                   text not null check (etapa in ('aguda', 'controlada', 'vuelta', 'alta')),
  inicio_previsto         date,
  fin_previsto            date,
  inicio_real             date,
  fin_real                date,
  restrictions            text[] not null default '{}'
                            constraint injury_stages_restrictions_vocab_chk
                            check (public.fn_injury_restrictions_valid(restrictions)),
  solo_aviso              text[] not null default '{}'
                            constraint injury_stages_solo_aviso_chk check (solo_aviso <@ restrictions),
  politica                jsonb not null default '{}'::jsonb
                            constraint injury_stages_politica_chk check (jsonb_typeof(politica) = 'object'),
  vuelta_family_id        uuid references public.workout_families(id) on delete set null,
  vuelta_peldano_inicial  smallint check (vuelta_peldano_inicial is null or vuelta_peldano_inicial between 1 and 30),
  vuelta_ritmo            smallint check (vuelta_ritmo is null or vuelta_ritmo between 1 and 12),
  umbral_dolor            smallint check (umbral_dolor is null or umbral_dolor between 0 and 10),
  criterio_paso           text check (criterio_paso is null or char_length(criterio_paso) <= 300),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint injury_stages_injury_fk foreign key (injury_id, athlete_id)
    references public.athlete_injuries (id, athlete_id) on delete cascade,
  constraint injury_stages_orden_uk unique (injury_id, orden),
  constraint injury_stages_previsto_chk
    check (inicio_previsto is null or fin_previsto is null or inicio_previsto <= fin_previsto),
  constraint injury_stages_real_chk
    check (inicio_real is null or fin_real is null or inicio_real <= fin_real)
);

create index if not exists injury_stages_athlete_idx on public.injury_stages (athlete_id);

create or replace trigger trg_injury_stages_updated
  before update on public.injury_stages
  for each row execute function public.set_updated_at();

comment on table public.injury_stages is
  'Las ETAPAS de una lesion (aguda -> controlada -> vuelta -> alta; no todas monta cada lesion). Cada una con fechas previstas (para adaptar semanas FUTURAS) y reales, SUS restricciones y su criterio de paso. Nunca se pasa de etapa sola por llegar la fecha: lo decide el entrenador («Pasar de etapa»). Propuesta gestion-de-lesiones §3.1-3.4.';
comment on column public.injury_stages.athlete_id is
  'El atleta de la lesion, copiado para la RLS (fn_athlete_managed_by_coach). La clave ajena compuesta (injury_id, athlete_id) impide que discrepe.';
comment on column public.injury_stages.orden is
  'Posicion 1..12 dentro de la lesion. UNIQUE (injury_id, orden).';
comment on column public.injury_stages.restrictions is
  'Codigos del vocabulario CERRADO v1 (fn_injury_restriction_code_valid), los MISMOS que tenia athlete_injuries.restrictions: lo que rige en una FECHA es lo de la etapa prevista para esa fecha (lib/athletes/lesiones/etapas.ts, etapaEnLaFecha).';
comment on column public.injury_stages.solo_aviso is
  'Los codigos de restrictions que el entrenador quiere SOLO como aviso en esta etapa (subconjunto, CHECK). Sustituye a la degradacion entera de «recuperandose».';
comment on column public.injury_stages.politica is
  'Sus excepciones a la matriz de sustitucion: {"excepciones": [{"restriccion": "sin:carrera", "tipo": "series", "fase": "pico"|null, "opcion": "quitar"}]}. Validado con zod (lib/athletes/lesiones/etapas.ts, politicaSchema). Documentado en docs/bd/JSONB_SCHEMAS.md.';
comment on column public.injury_stages.vuelta_family_id is
  'La escalera de vuelta (una familia de SU biblioteca, workout_families): en la etapa vuelta, la sesion de esa disciplina es el peldano que toca. NULL = sin escalera: rigen los topes de la etapa.';
comment on column public.injury_stages.vuelta_peldano_inicial is 'Peldano de entrada (1-based). NULL = 1.';
comment on column public.injury_stages.vuelta_ritmo is 'Semanas por peldano (a calibrar; NULL = el defecto de PARAMETROS_DE_LESION).';
comment on column public.injury_stages.umbral_dolor is 'Umbral de dolor 0-10 para no subir de paso. NULL = el del tejido (hueso 0, tendon 5, el resto lo fija el entrenador).';
comment on column public.injury_stages.criterio_paso is 'El criterio de paso en sus palabras (max 300): «sin dolor durante y a la manana siguiente».';

-- La etapa actual de la lesión, ahora que existe la tabla.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'athlete_injuries_etapa_actual_fk') then
    alter table public.athlete_injuries add constraint athlete_injuries_etapa_actual_fk
      foreign key (etapa_actual_id) references public.injury_stages(id) on delete set null;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3) injury_race_decisions: cada carrera dentro de la lesión
-- ---------------------------------------------------------------------------

create table if not exists public.injury_race_decisions (
  injury_id        uuid not null,
  athlete_id       uuid not null,
  -- LA CARRERA (la identidad de «la misma carrera», carreras-efectivas.ts), no
  -- la participación: una carrera del grupo no tiene fila propia del atleta
  -- hasta que se le cambia algo.
  carrera_id       uuid not null references public.carreras(id) on delete cascade,
  decision         text not null default 'pendiente'
                     check (decision in ('mantener', 'sin_objetivo', 'no_va', 'pendiente')),
  -- Lo que había en SU participación antes de que la decisión la tocara, para
  -- devolverlo si cambia de idea: { "priority": "A", "participa": true, "creada": false }.
  antes            jsonb,
  nota             text check (nota is null or char_length(nota) <= 300),
  decidido_en      timestamptz not null default now(),
  decidido_por     uuid default auth.uid() references auth.users(id) on delete set null,
  primary key (injury_id, carrera_id),
  constraint injury_race_decisions_injury_fk foreign key (injury_id, athlete_id)
    references public.athlete_injuries (id, athlete_id) on delete cascade
);

create index if not exists injury_race_decisions_athlete_idx on public.injury_race_decisions (athlete_id);

comment on table public.injury_race_decisions is
  'Que decide el entrenador con cada carrera que cae entre hoy y el alta prevista (+ afinamiento): mantener | sin_objetivo | no_va | pendiente. Nunca se decide sola (R10). El EFECTO va por los caminos de siempre: sin_objetivo baja la prioridad de SU participacion a C; no_va = participa false. Aqui queda la decision, su porque y lo que habia antes (antes) para devolverlo.';

-- ---------------------------------------------------------------------------
-- 4) injury_adjustments: lo que aceptó en una vista previa
-- ---------------------------------------------------------------------------

create table if not exists public.injury_adjustments (
  id               uuid primary key default gen_random_uuid(),
  injury_id        uuid not null,
  athlete_id       uuid not null,
  stage_id         uuid references public.injury_stages(id) on delete set null,
  assignment_id    uuid references public.workout_assignments(id) on delete set null,
  slot_id          uuid references public.group_plan_slots(id) on delete set null,
  override_id      uuid references public.group_slot_overrides(id) on delete set null,
  application_id   uuid references public.group_plan_applications(id) on delete set null,
  accion           text not null check (accion in ('sustituir', 'reducir', 'vuelta', 'quitar', 'como_el_grupo')),
  antes            jsonb,
  despues          jsonb,
  porque           text not null check (char_length(porque) <= 500),
  decidido_por     uuid default auth.uid() references auth.users(id) on delete set null,
  decidido_en      timestamptz not null default now(),
  revertido_en     timestamptz,
  constraint injury_adjustments_injury_fk foreign key (injury_id, athlete_id)
    references public.athlete_injuries (id, athlete_id) on delete cascade
);

create index if not exists injury_adjustments_athlete_idx on public.injury_adjustments (athlete_id);
create index if not exists injury_adjustments_injury_idx on public.injury_adjustments (injury_id) where revertido_en is null;
create index if not exists injury_adjustments_application_idx on public.injury_adjustments (application_id) where application_id is not null;

comment on table public.injury_adjustments is
  'Lo que el entrenador ACEPTO en una vista previa por una lesion (sustituir | reducir | vuelta | quitar | como_el_grupo), con el antes y el despues y el porque («por lesion: rodilla dcha · aguda · series de carrera -> series de bici»). Registro para devolverlo al alta (propuesta §6.3). En el plan del grupo el «no pisar» es group_slot_overrides (override_id lo enlaza); esto no lo duplica como verdad.';

-- ---------------------------------------------------------------------------
-- 5) group_plan_slots.tipo_sesion (decisión 7)
-- ---------------------------------------------------------------------------

alter table public.group_plan_slots add column if not exists tipo_sesion text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'group_plan_slots_tipo_sesion_chk') then
    alter table public.group_plan_slots add constraint group_plan_slots_tipo_sesion_chk
      check (tipo_sesion is null or tipo_sesion in ('suave', 'larga', 'series', 'tecnica', 'gym'));
  end if;
end $$;

comment on column public.group_plan_slots.tipo_sesion is
  'El tipo de sesion del hueco (vocabulario de la mini semana: suave | larga | series | tecnica | gym), guardado al ponerlo (decision 7 de gestion-de-lesiones). NULL = hueco viejo o tipo no dicho: se deduce de zona, duracion y familia (lib/athletes/lesiones/tipo-de-sesion.ts) y la vista previa dice «leida como …».';

-- ---------------------------------------------------------------------------
-- 6) RLS — entrenador todo; el atleta lee SUS etapas
-- ---------------------------------------------------------------------------
-- Con los helpers SECURITY DEFINER de siempre (20260720120000) sobre la
-- `athlete_id` de cada fila: nada de EXISTS en línea (los 57014).

alter table public.injury_stages enable row level security;
alter table public.injury_race_decisions enable row level security;
alter table public.injury_adjustments enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'injury_stages' and policyname = 'injury_stages_coach_all') then
    create policy injury_stages_coach_all on public.injury_stages
      for all to authenticated
      using (public.fn_athlete_managed_by_coach(athlete_id))
      with check (public.fn_athlete_managed_by_coach(athlete_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'injury_stages' and policyname = 'injury_stages_athlete_read') then
    create policy injury_stages_athlete_read on public.injury_stages
      for select to authenticated
      using (public.fn_athlete_is_self(athlete_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'injury_race_decisions' and policyname = 'injury_race_decisions_coach_all') then
    create policy injury_race_decisions_coach_all on public.injury_race_decisions
      for all to authenticated
      using (public.fn_athlete_managed_by_coach(athlete_id))
      with check (public.fn_athlete_managed_by_coach(athlete_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'injury_adjustments' and policyname = 'injury_adjustments_coach_all') then
    create policy injury_adjustments_coach_all on public.injury_adjustments
      for all to authenticated
      using (public.fn_athlete_managed_by_coach(athlete_id))
      with check (public.fn_athlete_managed_by_coach(athlete_id));
  end if;
end $$;

revoke all on public.injury_stages, public.injury_race_decisions, public.injury_adjustments from anon;
grant select, insert, update, delete on public.injury_stages, public.injury_race_decisions, public.injury_adjustments to authenticated;

-- ---------------------------------------------------------------------------
-- 7) La fila que hay: una etapa por lesión sin etapas
-- ---------------------------------------------------------------------------
-- activa → aguda (sus restricciones en vigor, como hoy); recuperandose →
-- vuelta con TODAS sus restricciones como «solo aviso» (lo que hacía la
-- degradación hasta hoy: el efecto es el mismo y él decide qué endurece);
-- historica → alta. Fechas: inicio = started_on (o el día que se creó); fin
-- previsto = resolved_on si la hay.

insert into public.injury_stages (injury_id, athlete_id, orden, etapa, inicio_previsto, inicio_real, fin_previsto, fin_real, restrictions, solo_aviso)
select
  i.id,
  i.athlete_id,
  1,
  case i.status when 'activa' then 'aguda' when 'recuperandose' then 'vuelta' else 'alta' end,
  coalesce(i.started_on, least(i.created_at::date, coalesce(i.resolved_on, i.created_at::date))),
  coalesce(i.started_on, least(i.created_at::date, coalesce(i.resolved_on, i.created_at::date))),
  case when i.status = 'historica' then i.resolved_on end,
  case when i.status = 'historica' then i.resolved_on end,
  coalesce(i.restrictions, '{}'),
  case when i.status = 'recuperandose' then coalesce(i.restrictions, '{}') else '{}' end
from public.athlete_injuries i
where not exists (select 1 from public.injury_stages s where s.injury_id = i.id);

update public.athlete_injuries i
set etapa_actual_id = s.id
from public.injury_stages s
where s.injury_id = i.id
  and s.orden = (select max(s2.orden) from public.injury_stages s2 where s2.injury_id = i.id)
  and i.etapa_actual_id is null;

commit;
