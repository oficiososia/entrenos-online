-- =============================================================================
-- Funciona-2 · 2/3 — «HECHO» de una asignación: una sola fuente
-- =============================================================================
--
-- CONSTRUYE ENCIMA DE 20261011100500_auto_match_propiedad.sql (pendiente de
-- aplicar): no toca `private.auto_match_activity_to_assignment` ni la RPC
-- pública; cuelga del UPDATE de `matched_assignment_id` que el emparejado
-- hace, venga del trigger, de la RPC o del emparejado a mano. Se puede aplicar
-- antes o después de aquella, pero el orden natural es después.
--
-- QUÉ
--   «Hecho» = `status = 'completed'` con `completed_at` puesto, SIEMPRE juntos
--   (CHECK al final). Lo garantiza un trigger BEFORE sobre
--   `workout_assignments`, sea quien sea el que escriba:
--     · la RPC del atleta `athlete_log_assignment` (status) — antes ponía el
--       status y NO completed_at;
--     · el entrenador desde su app (status, o `completed_at` + `actual_tss`
--       al corregir el TSS a mano — `upsertActualTss`);
--     · el emparejado con Strava (nuevo, abajo).
--   Columnas nuevas:
--     · `completed_by`  ('athlete' | 'coach' | 'strava') — quién lo dio por
--       hecho. Hace falta para deshacer bien: si se desempareja la actividad,
--       solo vuelve a «planificado» lo que hizo hecho el emparejado.
--     · `actual_tss_source` ('coach' | 'strava') — de dónde sale `actual_tss`.
--       Una corrección a mano del entrenador NUNCA la pisa Strava, y el PMC
--       solo trata como corrección lo que es del entrenador.
--
-- AL EMPAREJAR UNA ACTIVIDAD (trigger sobre strava_activities)
--   Cuando una actividad queda emparejada con una asignación —o cambia su TSS,
--   su fecha, o se desempareja o se borra—, la asignación se recalcula desde
--   TODAS sus actividades emparejadas (`private.sincronizar_hecho`):
--     · status 'completed', salvo que esté 'skipped' (el atleta o el entrenador
--       la saltaron a propósito: eso manda);
--     · completed_at = inicio de la primera actividad emparejada (la fecha de
--       la actividad, no la del emparejado);
--     · actual_tss = suma del TSS de sus actividades, salvo corrección del
--       entrenador (`actual_tss_source = 'coach'`);
--     · si ya no le queda ninguna actividad: se retira lo que puso Strava
--       (TSS, y el «hecho» si lo había dado Strava). Lo que marcaron el atleta
--       o el entrenador se queda.
--   Y como el TSS de una actividad se recalcula cada vez que cambia el umbral
--   (`backfillTssForAthlete`), la copia se mantiene al día sola: no es un
--   número congelado.
--
-- POR QUÉ (medido el 2026-10-11)
--   2716 asignaciones, todas 'planned', 0 con completed_at, 0 con actual_tss y
--   0 actividades emparejadas. El PMC y el cumplimiento del entrenador leen
--   completed_at/actual_tss; la app del atleta solo ponía status; y emparejar
--   con Strava no marcaba nada. El % de cumplimiento salía ~0 aunque el atleta
--   entrenara. Hoy no ha mordido porque el único atleta real con actividades
--   (f9c8…) no tiene plan asignado: el backfill de abajo toca 0 filas hoy.
--
-- BACKFILL (idempotente; hoy 0 filas)
--   · completed sin completed_at → completed_at = su `scheduled_date` (no
--     sabemos cuándo lo marcó; el día planificado es la mejor fecha que hay)
--     y completed_by NULL (desconocido: no se inventa quién fue).
--   · completed_at puesto con status distinto → era una corrección del
--     entrenador (`upsertActualTss` era el único escritor): status
--     'completed', completed_by 'coach'.
--   · actual_tss sin origen → 'coach' (mismo motivo).
--   · las asignaciones con actividades emparejadas → `sincronizar_hecho`.
--
-- CÓMO REVERTIR
--   alter table public.workout_assignments drop constraint workout_assignments_hecho_coherente;
--   drop trigger strava_activities_sincronizar_hecho on public.strava_activities;
--   drop trigger workout_assignments_hecho_coherente on public.workout_assignments;
--   drop function private.trg_sincronizar_hecho(), private.trg_hecho_coherente(),
--                 private.sincronizar_hecho(uuid);
--   restaurar athlete_log_assignment (cuerpo anterior: el mismo sin `completed_by`);
--   alter table public.workout_assignments drop column completed_by, drop column actual_tss_source;
-- =============================================================================

create schema if not exists private;

-- 1. Columnas ----------------------------------------------------------------
alter table public.workout_assignments
  add column if not exists completed_by text,
  add column if not exists actual_tss_source text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'workout_assignments_completed_by_chk') then
    alter table public.workout_assignments
      add constraint workout_assignments_completed_by_chk
      check (completed_by is null or completed_by in ('athlete', 'coach', 'strava'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'workout_assignments_actual_tss_source_chk') then
    alter table public.workout_assignments
      add constraint workout_assignments_actual_tss_source_chk
      check (actual_tss_source is null or actual_tss_source in ('coach', 'strava'));
  end if;
end $$;

comment on column public.workout_assignments.completed_by is
  'Quién la dio por hecha: athlete (su RPC), coach (su app), strava (emparejado). NULL si no está hecha o si es anterior a 2026-10-11.';
comment on column public.workout_assignments.actual_tss_source is
  'De dónde sale actual_tss: coach (corrección a mano, manda) o strava (suma de las actividades emparejadas, se recalcula sola).';

-- El emparejado busca por `matched_assignment_id` (aquí y en el auto_match,
-- que ya lo hacía sin índice).
create index if not exists strava_activities_matched_assignment_idx
  on public.strava_activities (matched_assignment_id)
  where matched_assignment_id is not null;

-- 2. El invariante: status y completed_at van juntos --------------------------
create or replace function private.trg_hecho_coherente()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  v_sync boolean := coalesce(current_setting('entrenos.sincronizando_hecho', true), '') = 'on';
begin
  -- Quien solo toca completed_at (la corrección a mano del entrenador lo hacía
  -- así) está diciendo «hecho» / «no hecho»: el status le sigue.
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    if old.completed_at is null and new.completed_at is not null then
      new.status := 'completed';
    elsif old.completed_at is not null and new.completed_at is null and old.status = 'completed' then
      new.status := 'planned';
    end if;
  end if;

  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
    if new.completed_by is null and not v_sync and auth.uid() is not null then
      -- El atleta llega por su RPC, que se identifica; cualquier otra
      -- escritura con sesión es la app del entrenador.
      new.completed_by := 'coach';
    end if;
  else
    new.completed_at := null;
    new.completed_by := null;
  end if;

  if new.actual_tss is null then
    new.actual_tss_source := null;
  elsif not v_sync then
    -- Un TSS escrito fuera del emparejado sin decir de dónde es la corrección
    -- del entrenador (`upsertActualTss` era y es su único escritor).
    if tg_op = 'INSERT' then
      new.actual_tss_source := coalesce(new.actual_tss_source, 'coach');
    elsif new.actual_tss is distinct from old.actual_tss
          and new.actual_tss_source is not distinct from old.actual_tss_source then
      new.actual_tss_source := 'coach';
    end if;
  end if;

  -- Si se QUITA la corrección y la sesión tiene actividades emparejadas, el
  -- TSS vuelve a ser el de Strava, no un hueco.
  if tg_op = 'UPDATE' and not v_sync
     and old.actual_tss is not null and new.actual_tss is null then
    select sum(sa.tss), case when count(sa.tss) > 0 then 'strava' end
      into new.actual_tss, new.actual_tss_source
      from public.strava_activities sa
     where sa.matched_assignment_id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists workout_assignments_hecho_coherente on public.workout_assignments;
create trigger workout_assignments_hecho_coherente
  before insert or update on public.workout_assignments
  for each row execute function private.trg_hecho_coherente();

-- 3. La asignación, recalculada desde sus actividades emparejadas -------------
create or replace function private.sincronizar_hecho(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_n      integer;
  v_tss    numeric;
  v_inicio timestamptz;
begin
  if p_assignment_id is null then
    return;
  end if;

  select count(*), sum(sa.tss), min(sa.start_date_local)
    into v_n, v_tss, v_inicio
    from public.strava_activities sa
   where sa.matched_assignment_id = p_assignment_id;

  perform set_config('entrenos.sincronizando_hecho', 'on', true);

  if v_n > 0 then
    update public.workout_assignments wa
       set status            = case when wa.status = 'skipped' then 'skipped' else 'completed' end,
           completed_at      = case when wa.status = 'skipped' then null else v_inicio end,
           completed_by      = case
                                 when wa.status = 'skipped' then null
                                 when wa.status = 'completed' and wa.completed_by in ('athlete', 'coach') then wa.completed_by
                                 else 'strava'
                               end,
           actual_tss        = case when wa.actual_tss_source = 'coach' then wa.actual_tss else v_tss end,
           actual_tss_source = case
                                 when wa.actual_tss_source = 'coach' then 'coach'
                                 when v_tss is null then null
                                 else 'strava'
                               end
     where wa.id = p_assignment_id;
  else
    update public.workout_assignments wa
       set actual_tss        = case when wa.actual_tss_source = 'strava' then null else wa.actual_tss end,
           actual_tss_source = case when wa.actual_tss_source = 'strava' then null else wa.actual_tss_source end,
           status            = case when wa.completed_by = 'strava' then 'planned' else wa.status end,
           completed_at      = case when wa.completed_by = 'strava' then null else wa.completed_at end,
           completed_by      = case when wa.completed_by = 'strava' then null else wa.completed_by end
     where wa.id = p_assignment_id
       and (wa.actual_tss_source = 'strava' or wa.completed_by = 'strava');
  end if;

  perform set_config('entrenos.sincronizando_hecho', 'off', true);
end;
$$;

revoke all on function private.sincronizar_hecho(uuid) from public, anon, authenticated;
grant execute on function private.sincronizar_hecho(uuid) to service_role;

create or replace function private.trg_sincronizar_hecho()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.sincronizar_hecho(old.matched_assignment_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and new.matched_assignment_id is distinct from
         (case when tg_op = 'UPDATE' then old.matched_assignment_id end) then
    perform private.sincronizar_hecho(new.matched_assignment_id);
  end if;
  return null;
end;
$$;

revoke all on function private.trg_sincronizar_hecho() from public, anon, authenticated;

-- Sin `OF tss`/`OF start_date_local` el trigger saltaría en cada webhook; con
-- ellos, solo cuando cambia algo que mueve el «hecho» o su TSS.
drop trigger if exists strava_activities_sincronizar_hecho on public.strava_activities;
create trigger strava_activities_sincronizar_hecho
  after insert or delete or update of matched_assignment_id, tss, start_date_local
  on public.strava_activities
  for each row execute function private.trg_sincronizar_hecho();

-- 4. La RPC del atleta dice quién es ------------------------------------------
create or replace function public.athlete_log_assignment(
  p_assignment_id uuid,
  p_status text,
  p_feedback text,
  p_rpe smallint default null::smallint,
  p_feeling text default null::text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if p_status is not null and p_status not in ('planned','completed','skipped') then
    raise exception 'estado invalido: %', p_status;
  end if;
  if p_rpe is not null and (p_rpe < 0 or p_rpe > 10) then
    raise exception 'rpe invalido: %', p_rpe;
  end if;
  if p_feeling is not null and p_feeling not in
    ('very_bad','bad','normal','good','very_good') then
    raise exception 'feeling invalido: %', p_feeling;
  end if;

  -- completed_at lo pone el trigger `workout_assignments_hecho_coherente` al
  -- pasar a 'completed' (y lo quita al salir). Aquí solo se dice quién fue.
  update public.workout_assignments wa
  set status           = coalesce(p_status, wa.status),
      completed_by     = case
                           when p_status = 'completed' and wa.status <> 'completed' then 'athlete'
                           else wa.completed_by
                         end,
      athlete_feedback = coalesce(p_feedback, wa.athlete_feedback),
      athlete_rpe      = coalesce(p_rpe, wa.athlete_rpe),
      athlete_feeling  = coalesce(p_feeling, wa.athlete_feeling)
  where wa.id = p_assignment_id
    and exists (
      select 1 from public.microcycles mc
      join public.mesocycles m on m.id = mc.mesocycle_id
      join public.periodizations p on p.id = m.periodization_id
      join public.athletes a on a.id = p.athlete_id
      where mc.id = wa.microcycle_id and a.user_id = auth.uid()
    );

  if not found then
    raise exception 'asignacion no encontrada o sin permiso';
  end if;
end;
$$;

-- 5. Backfill (idempotente) ----------------------------------------------------
update public.workout_assignments
   set completed_at = scheduled_date::timestamptz
 where status = 'completed' and completed_at is null;

update public.workout_assignments
   set status = 'completed', completed_by = coalesce(completed_by, 'coach')
 where completed_at is not null and status <> 'completed';

update public.workout_assignments
   set actual_tss_source = 'coach'
 where actual_tss is not null and actual_tss_source is null;

select private.sincronizar_hecho(x.matched_assignment_id)
  from (select distinct matched_assignment_id
          from public.strava_activities
         where matched_assignment_id is not null) x;

-- 6. Y desde aquí, la base no deja separarlos --------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'workout_assignments_hecho_coherente') then
    alter table public.workout_assignments
      add constraint workout_assignments_hecho_coherente
      check ((status = 'completed') = (completed_at is not null));
  end if;
end $$;
