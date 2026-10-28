-- =============================================================================
-- LA CARGA ES NUESTRA: TSS Y ECO DE TODA ACTIVIDAD, NUNCA LA DE intervals.icu
-- (28-oct-2026)
--
-- La decisión del dueño (literal): «los TSS los tenemos que calcular nosotros
-- de todo, igual que los ECOs; no nos fiamos de intervals en los cálculos».
--
-- La migración 20261028120000_casar_actividades_con_libres.sql dejó a
-- `private.sincronizar_hecho` y a `private.trg_hecho_coherente` tomando, a
-- falta de nuestro TSS, la carga de intervals.icu (`training_load`, por
-- `private.tss_de_actividad`). Ejemplo real: la carrera de Gonzalo del 26-oct,
-- 46', `training_load` = 10 (nuestro rTSS con su umbral de 3:08/km: ~35).
-- Desde aquí la base usa SOLO lo nuestro guardado en la fila:
--   · `tss`, `if_factor`: los de `computeTSS` (lib/actividades/metrics.ts);
--   · `eco` (NUEVA): el ECO de Cejuela de `computeEco`
--     (lib/actividades/eco-de-actividad.ts), con las mismas tablas que el ECO
--     planificado;
--   · `carga_base` (NUEVA): de dónde salió («power·streams», «hr·agregados»…);
--   · `carga_motivo` (NUEVA): por qué NO hay TSS («falta FTP», «la fuerza no
--     suma TSS»…; `motivoSinTss`, lib/actividades/motivo-sin-tss.ts).
-- Y la sesión hecha guarda el ECO de sus actividades en
-- `workout_assignments.actual_eco` (NUEVA), junto a `actual_tss`.
--
-- QUIÉN ESCRIBE la carga (todas por `cargaDeActividad`, la misma función):
--   · con sesión — «Traer actividades», «Recalcular TSS», el cambio de
--     umbrales, la app del atleta: `backfillTssForAthlete`
--     (lib/actividades/metrics-backfill.ts), por la RLS de siempre;
--   · sin sesión — el cron, el webhook y «traer al momento»
--     (lib/intervals/traida-automatica.ts): por las dos RPC NUEVAS con el
--     secreto de la traída (`icu_traida_contexto_carga`, `icu_traida_carga`);
--   · lo ya guardado: scripts/rellenar-carga-nuestra.ts.
--
-- ADITIVA: columnas nuevas (nullable, sin valor por defecto), `create or
-- replace` de funciones y del trigger, y dos RPC. Ningún dato se toca aquí:
-- hasta que corra el relleno, una actividad sin `tss` deja su sesión sin TSS
-- (antes tenía el de intervals.icu). `training_load` se sigue guardando tal
-- cual llega (es SU dato), pero ya no lo lee nada de la carga.
--
-- Probada contra Postgres (PGlite): lib/actividades/migracion-carga-nuestra.test.ts.
-- =============================================================================

begin;

-- 1. Las columnas de la carga ------------------------------------------------

alter table public.intervals_activities
  add column if not exists eco numeric,
  add column if not exists carga_base text,
  add column if not exists carga_motivo text;

alter table public.trainingpeaks_activities
  add column if not exists eco numeric,
  add column if not exists carga_base text,
  add column if not exists carga_motivo text;

alter table public.workout_assignments
  add column if not exists actual_eco numeric;

comment on column public.intervals_activities.tss is
  'NUESTRO TSS (computeTSS, lib/actividades/metrics.ts) con los umbrales del atleta de ese día. Nunca la carga de intervals.icu (training_load).';
comment on column public.intervals_activities.eco is
  'NUESTRO ECO de Cejuela (computeEco, lib/actividades/eco-de-actividad.ts): minutos en zona × valor de la zona × factor del deporte.';
comment on column public.intervals_activities.carga_base is
  'De qué salieron el TSS y el ECO: «power|pace|hr·streams|agregados». NULL sin TSS.';
comment on column public.intervals_activities.carga_motivo is
  'Por qué no hay TSS (motivoSinTss): «falta FTP», «la fuerza no suma TSS»… NULL si lo hay.';
comment on column public.intervals_activities.training_load is
  'La carga que calcula intervals.icu (icu_training_load), tal cual llega. NO se usa en ninguna carga (decisión del 28-oct-2026).';
comment on column public.trainingpeaks_activities.eco is
  'NUESTRO ECO (computeEco), solo cuando esta fila es la representante de la actividad.';
comment on column public.workout_assignments.actual_eco is
  'El ECO de las actividades casadas con la sesión (suma de intervals_activities.eco). Lo escribe solo private.sincronizar_hecho.';

-- La app guarda la carga de las de TrainingPeaks con la sesión del entrenador
-- (o del atleta): el grant de columna es explícito en esa tabla.
grant update (eco, carga_base, carga_motivo) on public.trainingpeaks_activities to authenticated;

-- 2. El TSS de una actividad: el nuestro y nada más ---------------------------
--    Ya no la llama nadie (se queda por si algo externo la usa, y para que
--    no pueda devolver la carga de intervals.icu).

create or replace function private.tss_de_actividad(p_tss numeric, p_training_load integer)
returns numeric
language sql
immutable
set search_path to 'pg_catalog'
as $function$
  select p_tss
$function$;

comment on function private.tss_de_actividad(numeric, integer) is
  'Obsoleta (28-oct-2026): devuelve el TSS nuestro; p_training_load se ignora. No la llama nadie.';

-- 3. El «hecho» de una sesión: con NUESTRO TSS y NUESTRO ECO ------------------

create or replace function private.sincronizar_hecho(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_n      integer;
  v_tss    numeric;
  v_eco    numeric;
  v_inicio timestamptz;
begin
  if p_assignment_id is null then
    return;
  end if;

  -- Las actividades emparejadas (hoy, solo intervals.icu: TrainingPeaks no se
  -- empareja con el plan). Su carga: la NUESTRA (`tss`, `eco`); sin ella, nada
  -- (la de intervals.icu no cuenta, 28-oct-2026).
  select count(*), sum(ia.tss), sum(ia.eco), min(ia.start_date_local)
    into v_n, v_tss, v_eco, v_inicio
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
                               end,
           actual_eco        = v_eco
     where wa.id = p_assignment_id;
  else
    update public.workout_assignments wa
       set actual_tss        = case when wa.actual_tss_source = 'actividad' then null else wa.actual_tss end,
           actual_tss_source = case when wa.actual_tss_source = 'actividad' then null else wa.actual_tss_source end,
           actual_eco        = null,
           status            = case when wa.completed_by = 'actividad' then 'planned' else wa.status end,
           completed_at      = case when wa.completed_by = 'actividad' then null else wa.completed_at end,
           completed_by      = case when wa.completed_by = 'actividad' then null else wa.completed_by end
     where wa.id = p_assignment_id
       and (wa.actual_tss_source = 'actividad' or wa.completed_by = 'actividad' or wa.actual_eco is not null);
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
  -- TSS vuelve a ser el NUESTRO de sus actividades, no un hueco (y nunca la
  -- carga de intervals.icu, 28-oct-2026).
  if tg_op = 'UPDATE' and not v_sync
     and old.actual_tss is not null and new.actual_tss is null then
    select sum(ia.tss),
           case when count(ia.tss) > 0 then 'actividad' end
      into new.actual_tss, new.actual_tss_source
      from public.intervals_activities ia
     where ia.matched_assignment_id = new.id;
  end if;

  return new;
end;
$function$;

-- Que el «hecho» se rehaga cuando llega o cambia NUESTRA carga (y ya no
-- cuando cambia la de intervals.icu).
create or replace trigger intervals_activities_sincronizar_hecho
  after insert or delete or update of matched_assignment_id, tss, eco, start_date_local
  on public.intervals_activities
  for each row execute function private.trg_sincronizar_hecho();

-- 4. La carga sin sesión: el cron, el webhook y «traer al momento» ------------
--    Mismo secreto que el resto de la traída (`icu_traida`,
--    20261024170000_icu_traida_automatica.sql).

-- Lo que hace falta para calcular la carga de unas actividades de UN atleta:
-- sus umbrales de hoy, sus fotos con fecha, sus temporadas y los streams
-- guardados de esas actividades (solo de las suyas).
create or replace function public.icu_traida_contexto_carga(
  p_secret text,
  p_athlete_id uuid,
  p_ids text[]
)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  return jsonb_build_object(
    'actuales', (
      select to_jsonb(x) from (
        select p.ftp_watts, p.threshold_hr, p.max_hr, p.threshold_pace_s_per_km, p.css_swim_s_per_100m
          from public.athlete_physiology p
         where p.athlete_id = p_athlete_id
      ) x),
    'fotos', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.valid_from) from (
        select h.valid_from, h.ftp_watts, h.threshold_hr, h.max_hr, h.threshold_pace_s_per_km, h.css_swim_s_per_100m
          from public.athlete_physiology_history h
         where h.athlete_id = p_athlete_id
      ) x), '[]'::jsonb),
    'temporadas', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.desde) from (
        select t.desde, t.hasta, t.ftp_watts, t.threshold_hr, t.max_hr, t.threshold_pace_s_per_km, t.css_swim_s_per_100m
          from public.athlete_physiology_temporadas t
         where t.athlete_id = p_athlete_id
      ) x), '[]'::jsonb),
    'streams', coalesce((
      select jsonb_object_agg(d.activity_id, d.streams)
        from public.intervals_activity_details d
        join public.intervals_activities a on a.id = d.activity_id
       where a.athlete_id = p_athlete_id
         and d.activity_id = any (coalesce(p_ids, '{}'))
         and d.streams is not null
    ), '{}'::jsonb)
  );
end;
$function$;

-- Guarda la carga calculada de actividades de UN atleta. `p_cargas`: un array
-- de `{ id, tss, if_factor, eco, carga_base, carga_motivo }`. Solo toca filas
-- de ese atleta. Devuelve cuántas escribió.
create or replace function public.icu_traida_carga(
  p_secret text,
  p_athlete_id uuid,
  p_cargas jsonb
)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_n integer;
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  if jsonb_typeof(coalesce(p_cargas, '[]'::jsonb)) <> 'array' then
    raise exception 'p_cargas debe ser un array';
  end if;
  with c as (
    select x.id, x.tss, x.if_factor, x.eco, x.carga_base, x.carga_motivo
      from jsonb_to_recordset(coalesce(p_cargas, '[]'::jsonb))
           as x(id text, tss numeric, if_factor numeric, eco numeric, carga_base text, carga_motivo text)
  ), u as (
    update public.intervals_activities a
       set tss = c.tss,
           if_factor = c.if_factor,
           eco = c.eco,
           carga_base = c.carga_base,
           carga_motivo = c.carga_motivo
      from c
     where a.id = c.id
       and a.athlete_id = p_athlete_id
    returning 1
  )
  select count(*) into v_n from u;
  return v_n;
end;
$function$;

revoke all on function public.icu_traida_contexto_carga(text, uuid, text[]) from public;
revoke all on function public.icu_traida_carga(text, uuid, jsonb) from public;
grant execute on function public.icu_traida_contexto_carga(text, uuid, text[]) to anon, authenticated;
grant execute on function public.icu_traida_carga(text, uuid, jsonb) to anon, authenticated;

commit;
