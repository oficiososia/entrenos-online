-- =============================================================================
-- CASAR LAS ACTIVIDADES CON LA SESIÓN DEL DÍA, TAMBIÉN CON LOS «LIBRES» (28-oct-2026)
--
-- La queja (literal): «no se están asociando los entrenos que suben los atletas
-- a los entrenamientos planificados». Medido el 28-oct: TODAS las actividades
-- de intervals.icu desde el 24-oct tenían `matched_assignment_id` NULL aunque
-- el atleta tenía ese día una sesión del mismo deporte (Gonzalo, Iván,
-- Alejandro: carreras del 26 y bicis del 27).
--
-- La causa: `private.asignacion_libre` (20261024180000_retira_strava.sql)
-- hacía INNER JOIN con `workouts` → `workout_blocks` → `disciplines`: solo
-- casaba sesiones con entreno del catálogo. Las del plan del grupo puestas por
-- «Aplicar» son LIBRES (sin `workout_id`, el deporte en la primera línea de
-- `custom_description`: «Carrera\n45'Z1»), y nunca se casaban en la base.
-- Las apps las casaban «al leer» (`casarSueltasDelDia`), pero eso no se guarda:
-- `status` seguía 'planned', `actual_tss` NULL, y lo que lee solo la base (el
-- borde verde de la tarjeta, «sin hacer esta semana», el cumplimiento del
-- roster, la insignia de la ficha, el «Hoy» del atleta, el PMC de TSS) lo
-- veía sin hacer.
--
-- LA REGLA (una sola; la misma que `casarSueltasDelDia`, lib/actividades/
-- hecho-del-dia.ts, en las dos apps):
--   una actividad se casa con una sesión del MISMO ATLETA, del MISMO DÍA
--   (`start_date_local`, que guarda la hora local como si fuera UTC) y del
--   MISMO DEPORTE, que no esté saltada ni ocupada por otra actividad. Si hay
--   varias, la de duración planificada más parecida a la de la actividad; a
--   igualdad, la de hora más temprana, la creada antes y el id.
--   · El deporte de la sesión (`private.disciplina_de_asignacion`): el de su
--     sesión compuesta, el del bloque de su entreno, o —un Libre— el de su
--     cabecera (`disciplinaDelLibre`, estricta: «Carrera», «Ciclismo · …»,
--     «Natación», «Fuerza · …»). Sin deporte, no se casa: no se adivina.
--   · El deporte de la actividad (`private.disciplina_de_deporte`): el de
--     siempre, y ahora también la FUERZA (WeightTraining, Crossfit →
--     'gimnasio'), como `esDeporteDeFuerza` en las apps.
--   · Una actividad ya casada con una sesión que sigue valiendo (mismo
--     atleta, día y deporte) se queda donde está: volver a traerla no la
--     cambia de sesión.
--
-- LO QUE NO SE PISA: `manual_pair = true` (casada o DESCASADA a mano por el
-- atleta; desde hoy descasar también la deja manual, pair-actions.ts de
-- entrenos-atleta), y lo que el atleta o el entrenador marcaron: si el atleta
-- marcó «hecho sin datos» y luego llega la actividad, la sesión queda CON la
-- actividad (`matched_assignment_id` y su TSS) y conserva `completed_by =
-- 'athlete'` (`sincronizar_hecho`, sin cambios en eso). El TSS corregido por el
-- entrenador (`actual_tss_source = 'coach'`) manda.
--
-- EL TSS REAL: el nuestro (`tss`) y, si no lo hay, la carga de intervals.icu
-- (`training_load` > 0) — la misma regla que la fusión de las apps
-- (`TSS_RESPALDO_CARGA_INTERVALS`, lib/actividades/reglas.ts). El 28-oct, 5
-- de las 6 actividades nuevas no tenían `tss` y sí `training_load`.
--
-- CUÁNDO SE CASA (todo en la base: vale para el cron, «Traer», el webhook
-- futuro y lo ya guardado):
--   · al guardar o cambiar una actividad (trigger de siempre,
--     `intervals_activities_auto_match`);
--   · NUEVO: al crear una sesión, moverla de día o cambiarle el deporte
--     (`workout_assignments_recasar`): las actividades sueltas de ese atleta y
--     ese día se vuelven a casar, y las que estaban casadas con ella y ya no
--     son de su día se sueltan y buscan otra. Así un plan aplicado DESPUÉS de
--     entrenar (o re-aplicado, que borra y crea) también casa.
--
-- ADITIVA: solo `create or replace` de funciones y triggers; ninguna tabla ni
-- columna, ningún dato. Lo ya guardado se recasa aparte
-- (`PROPUESTA_NO_APLICADA_recasar_actividades_sueltas.sql`).
-- Probada contra Postgres (PGlite): lib/actividades/migracion-casar-libres.test.ts.
-- =============================================================================

begin;

-- 1. El deporte de una actividad (ahora también la fuerza) ---------------------

create or replace function private.disciplina_de_deporte(p_deporte text)
returns text
language sql
immutable
set search_path to 'pg_catalog'
as $function$
  select case p_deporte
    when 'Run' then 'carrera'
    when 'TrailRun' then 'carrera'
    when 'VirtualRun' then 'carrera'
    when 'Ride' then 'ciclismo'
    when 'VirtualRide' then 'ciclismo'
    when 'GravelRide' then 'ciclismo'
    when 'MountainBikeRide' then 'ciclismo'
    when 'EBikeRide' then 'ciclismo'
    when 'EMountainBikeRide' then 'ciclismo'
    when 'TrackRide' then 'ciclismo'
    when 'Cyclocross' then 'ciclismo'
    when 'Swim' then 'natacion'
    when 'OpenWaterSwim' then 'natacion'
    when 'WeightTraining' then 'gimnasio'
    when 'Crossfit' then 'gimnasio'
    else null
  end
$function$;

-- 2. El deporte de un Libre por su cabecera (espejo de `disciplinaDelLibre`) ---

create or replace function private.disciplina_del_libre(p_texto text)
returns text
language sql
immutable
set search_path to 'pg_catalog'
as $function$
  select case lower(btrim(
           split_part(split_part(replace(coalesce(p_texto, ''), E'\r', ''), E'\n', 1), '·', 1),
           E' \t\n\f\v' || chr(160)))
    when 'natación' then 'natacion'
    when 'ciclismo' then 'ciclismo'
    when 'carrera'  then 'carrera'
    when 'fuerza'   then 'gimnasio'
    else null
  end
$function$;

-- 3. El deporte de una sesión del plan (espejo de `medirAsignacion`) -----------
--    Una propuesta sin aceptar (`pending`/`rejected`) no cuenta: null.

create or replace function private.disciplina_de_asignacion(p_assignment_id uuid)
returns text
language sql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
  select case
    when wa.generated_status in ('pending', 'rejected') then null
    when wa.session_id is not null then ds.code
    when wa.workout_id is not null then db.code
    else coalesce(
      private.disciplina_del_libre(wa.custom_description),
      case
        when exists (select 1 from public.strength_session_items si where si.assignment_id = wa.id) then 'gimnasio'
        when wa.custom_description ~* '(?p)^\s*\d+\s*x\s*\d+\y.*\y1RM\y' then 'gimnasio'
      end)
  end
    from public.workout_assignments wa
    left join public.workout_sessions ws on ws.id = wa.session_id
    left join public.disciplines      ds on ds.id = ws.discipline_id
    left join public.workouts         w  on w.id  = wa.workout_id
    left join public.workout_blocks   wb on wb.id = w.block_id
    left join public.disciplines      db on db.id = wb.discipline_id
   where wa.id = p_assignment_id
$function$;

-- 4. La duración planificada que manda (la de la fila; si no, la del catálogo) -

create or replace function private.duracion_planificada(p_assignment_id uuid)
returns integer
language sql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
  select coalesce(
           nullif(wa.planned_duration_s, 0),
           nullif(wb.target_duration_seconds, 0),
           nullif(ws.total_duration_estimate_s, 0))::integer
    from public.workout_assignments wa
    left join public.workouts         w  on w.id  = wa.workout_id
    left join public.workout_blocks   wb on wb.id = w.block_id
    left join public.workout_sessions ws on ws.id = wa.session_id
   where wa.id = p_assignment_id
$function$;

-- 5. LA REGLA: la sesión de una actividad -------------------------------------

create or replace function private.asignacion_para_actividad(p_activity_id text)
returns uuid
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_athlete_id uuid;
  v_date       date;
  v_discipline text;
  v_duracion   integer;
  v_actual     uuid;
  v_id         uuid;
begin
  select a.athlete_id,
         (a.start_date_local at time zone 'UTC')::date,
         private.disciplina_de_deporte(a.type),
         coalesce(nullif(a.moving_time_s, 0), nullif(a.elapsed_time_s, 0)),
         a.matched_assignment_id
    into v_athlete_id, v_date, v_discipline, v_duracion, v_actual
    from public.intervals_activities a
   where a.id = p_activity_id;

  if v_athlete_id is null or v_date is null or v_discipline is null then
    return null;
  end if;

  -- La que ya tiene, si sigue valiendo: traerla otra vez no la mueve.
  if v_actual is not null and exists (
    select 1
      from public.workout_assignments wa
      join public.microcycles    mc on mc.id = wa.microcycle_id
      join public.mesocycles     ms on ms.id = mc.mesocycle_id
      join public.periodizations p  on p.id  = ms.periodization_id
     where wa.id = v_actual
       and p.athlete_id = v_athlete_id
       and wa.scheduled_date = v_date
       and private.disciplina_de_asignacion(wa.id) = v_discipline
  ) then
    return v_actual;
  end if;

  select wa.id
    into v_id
    from public.workout_assignments wa
    join public.microcycles    mc on mc.id = wa.microcycle_id
    join public.mesocycles     ms on ms.id = mc.mesocycle_id
    join public.periodizations p  on p.id  = ms.periodization_id
   where p.athlete_id      = v_athlete_id
     and wa.scheduled_date = v_date
     and wa.status is distinct from 'skipped'
     and private.disciplina_de_asignacion(wa.id) = v_discipline
     and not private.asignacion_ocupada(wa.id, p_activity_id)
   order by abs(private.duracion_planificada(wa.id) - v_duracion) asc nulls last,
            wa.scheduled_time asc nulls last,
            wa.created_at asc,
            wa.id asc
   limit 1;

  return v_id;
end;
$function$;

create or replace function private.auto_match_intervals_activity(p_activity_id text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_manual boolean;
  v_nueva  uuid;
begin
  select coalesce(a.manual_pair, false)
    into v_manual
    from public.intervals_activities a
   where a.id = p_activity_id;

  if v_manual is null or v_manual then return; end if;

  v_nueva := private.asignacion_para_actividad(p_activity_id);

  update public.intervals_activities
     set matched_assignment_id = v_nueva
   where id = p_activity_id
     and matched_assignment_id is distinct from v_nueva;
end;
$function$;

-- La firma vieja ya no la llama nadie (la llamaba solo la función de arriba).
drop function if exists private.asignacion_libre(uuid, date, text, text);

-- 6. El TSS real de una actividad: el nuestro o, si no, la carga de intervals --

create or replace function private.tss_de_actividad(p_tss numeric, p_training_load integer)
returns numeric
language sql
immutable
set search_path to 'pg_catalog'
as $function$
  select coalesce(p_tss, case when p_training_load > 0 then p_training_load::numeric end)
$function$;

create or replace function private.sincronizar_hecho(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_n      integer;
  v_tss    numeric;
  v_inicio timestamptz;
begin
  if p_assignment_id is null then
    return;
  end if;

  -- Las actividades emparejadas (hoy, solo intervals.icu: Strava se retiró el
  -- 24-oct-2026; TrainingPeaks no se empareja con el plan). Su TSS: el nuestro
  -- o la carga de intervals.icu (`tss_de_actividad`, 28-oct).
  select count(*), sum(private.tss_de_actividad(ia.tss, ia.training_load)), min(ia.start_date_local)
    into v_n, v_tss, v_inicio
    from public.intervals_activities ia
   where ia.matched_assignment_id = p_assignment_id;

  perform set_config('entrenos.sincronizando_hecho', 'on', true);

  if v_n > 0 then
    update public.workout_assignments wa
       set status            = case when wa.status = 'skipped' then 'skipped' else 'completed' end,
           completed_at      = case when wa.status = 'skipped' then null else v_inicio end,
           completed_by      = case
                                 when wa.status = 'skipped' then null
                                 when wa.status = 'completed' and wa.completed_by in ('athlete', 'coach') then wa.completed_by
                                 else 'actividad'
                               end,
           actual_tss        = case when wa.actual_tss_source = 'coach' then wa.actual_tss else v_tss end,
           actual_tss_source = case
                                 when wa.actual_tss_source = 'coach' then 'coach'
                                 when v_tss is null then null
                                 else 'actividad'
                               end
     where wa.id = p_assignment_id;
  else
    update public.workout_assignments wa
       set actual_tss        = case when wa.actual_tss_source = 'actividad' then null else wa.actual_tss end,
           actual_tss_source = case when wa.actual_tss_source = 'actividad' then null else wa.actual_tss_source end,
           status            = case when wa.completed_by = 'actividad' then 'planned' else wa.status end,
           completed_at      = case when wa.completed_by = 'actividad' then null else wa.completed_at end,
           completed_by      = case when wa.completed_by = 'actividad' then null else wa.completed_by end
     where wa.id = p_assignment_id
       and (wa.actual_tss_source = 'actividad' or wa.completed_by = 'actividad');
  end if;

  perform set_config('entrenos.sincronizando_hecho', 'off', true);
end;
$function$;

create or replace function private.trg_hecho_coherente()
returns trigger
language plpgsql
set search_path to 'public', 'pg_catalog'
as $function$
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
  -- TSS vuelve a ser el de sus actividades, no un hueco.
  if tg_op = 'UPDATE' and not v_sync
     and old.actual_tss is not null and new.actual_tss is null then
    -- (La regla de `tss_de_actividad` escrita aquí: este trigger corre con
    -- los permisos de quien escribe, que no ve el esquema `private`.)
    select sum(coalesce(ia.tss, case when ia.training_load > 0 then ia.training_load::numeric end)),
           case when count(coalesce(ia.tss, case when ia.training_load > 0 then ia.training_load::numeric end)) > 0
                then 'actividad' end
      into new.actual_tss, new.actual_tss_source
      from public.intervals_activities ia
     where ia.matched_assignment_id = new.id;
  end if;

  return new;
end;
$function$;

-- Que el «hecho» se rehaga también cuando llega la carga de intervals.icu.
create or replace trigger intervals_activities_sincronizar_hecho
  after insert or delete or update of matched_assignment_id, tss, training_load, start_date_local
  on public.intervals_activities
  for each row execute function private.trg_sincronizar_hecho();

-- 7. NUEVO: recasar al crear, mover o cambiar de deporte una sesión ------------

create or replace function private.trg_asignacion_recasar()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_athlete_id uuid;
  r record;
begin
  -- Lo que escribe el propio «hecho» (status, TSS) no es una sesión nueva.
  if coalesce(current_setting('entrenos.sincronizando_hecho', true), '') = 'on' then
    return null;
  end if;

  -- Las que estaban casadas con ella y ya no son de su día (o de su deporte):
  -- se recasan (con otra, o con ninguna).
  if tg_op = 'UPDATE' then
    for r in
      select ia.id
        from public.intervals_activities ia
       where ia.matched_assignment_id = new.id
         and not coalesce(ia.manual_pair, false)
       order by ia.start_date_local, ia.id
    loop
      perform private.auto_match_intervals_activity(r.id);
    end loop;
  end if;

  select p.athlete_id
    into v_athlete_id
    from public.microcycles    mc
    join public.mesocycles     ms on ms.id = mc.mesocycle_id
    join public.periodizations p  on p.id  = ms.periodization_id
   where mc.id = new.microcycle_id;

  if v_athlete_id is null or new.scheduled_date is null then
    return null;
  end if;

  -- Las sueltas de ese atleta y ese día, por orden de llegada.
  for r in
    select ia.id
      from public.intervals_activities ia
     where ia.athlete_id = v_athlete_id
       and ia.matched_assignment_id is null
       and not coalesce(ia.manual_pair, false)
       and (ia.start_date_local at time zone 'UTC')::date = new.scheduled_date
     order by ia.start_date_local, ia.id
  loop
    perform private.auto_match_intervals_activity(r.id);
  end loop;

  return null;
end;
$function$;

create or replace trigger workout_assignments_recasar
  after insert or update of scheduled_date, workout_id, session_id, custom_description, generated_status, status, microcycle_id
  on public.workout_assignments
  for each row execute function private.trg_asignacion_recasar();

-- Solo los triggers y la RPC pública las llaman.
revoke all on function private.disciplina_del_libre(text) from public, anon, authenticated;
revoke all on function private.disciplina_de_asignacion(uuid) from public, anon, authenticated;
revoke all on function private.duracion_planificada(uuid) from public, anon, authenticated;
revoke all on function private.asignacion_para_actividad(text) from public, anon, authenticated;
revoke all on function private.trg_asignacion_recasar() from public, anon, authenticated;
revoke all on function private.tss_de_actividad(numeric, integer) from public, anon, authenticated;

commit;
