-- La misma salida por dos caminos cuenta UNA vez (27-dic-2026). NO APLICADA.
--
-- Deshacer: REVERTIR_NO_APLICADA_gemelas_una_vez.sql.
-- Tests (PGlite): lib/actividades/migracion-gemelas.test.ts y
-- lib/grupo-social/migracion-gemelas-en-el-grupo.test.ts.
--
-- Por qué. El atleta puede subir su .FIT a mano (`source = 'NEXO_FIT'`) y
-- intervals.icu traer después esa misma salida: dos filas en
-- `intervals_activities`. Las dos apps las funden al leer
-- (lib/actividades/gemelas.ts), pero estas funciones cuentan las filas solas:
--   · el grupo (`grupo_hecho`, `grupo_mes_atleta`, `grupo_estadisticas`): el
--     feed enseñaba la salida dos veces, y horas, km, metas e insignias la sumaban dos;
--   · la sesión (`sincronizar_hecho`, `trg_hecho_coherente`): su TSS y su ECO
--     sumaban las dos si estaban casadas con la misma;
--   · el emparejado (`asignacion_para_actividad`): en un día con dos sesiones
--     del mismo deporte, la traída se casaba con la OTRA y la daba por hecha; y
--     volvía a casar la salida que el atleta había descasado a mano.
--
-- Qué hace:
--   1. `private.actividades_gemelas`: LA REGLA, la misma que `emparejarSubidas`
--      de lib/actividades/gemelas.ts (deporte, comienzo y duración; una con una,
--      de la más próxima a la más lejana). Si cambia allí, cambia aquí: el test
--      compara las dos con parejas al azar.
--   2. `private.actividades_repetidas`: de cada pareja, la que no se cuenta. Se
--      queda la casada con el plan; si lo están las dos o ninguna, la traída, salvo
--      que la subida tenga aplausos o comentarios del grupo (no se pierden).
--   3. `private.hecho_de_la_sesion`: lo hecho de una sesión, con la pareja una vez.
--   4. Reemplaza las seis funciones de arriba. Lo demás de cada una es copia
--      literal de lo que hay en producción (comprobado el 27-dic-2026).
--      `trg_hecho_coherente` pasa a `security definer`: quien edita (rol
--      `authenticated`) no puede entrar en `private`, y ahora llama a (3).
--
-- No cambia ni borra ningún dato, ni recalcula lo ya guardado. Sin subidas a
-- mano (hoy no hay ninguna) da lo mismo que antes. Las apps funcionan igual
-- antes y después de aplicarla.

begin;
set local lock_timeout = '5s';

-- ───────────────────────────────────────────────────────────── 1. La regla
create or replace function private.actividades_gemelas(p_athlete_ids uuid[], p_desde timestamptz, p_hasta timestamptz)
returns table (subida_id text, importada_id text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  r record;
  v_subidas    text[] := '{}';
  v_importadas text[] := '{}';
begin
  for r in
    select x.s, x.i
      from (
        select s.id as s, i.id as i,
               case
                 -- Ninguna duración que comparar: solo si empezaron casi a la vez.
                 when m.corta is null then case when c.ms <= 120000 then 1 + c.ms / 300000 end
                 when c.ms > least(300000, m.corta * 250) then null
                 else c.ms / 300000 + m.cuadra / m.corta
               end as d
          from public.intervals_activities s
          join public.intervals_activities i
            on i.athlete_id = s.athlete_id
           and i.source is distinct from 'NEXO_FIT'
           and upper(coalesce(i.source, '')) <> 'STRAVA'
           and i.start_date_local between s.start_date_local - interval '1 day' and s.start_date_local + interval '1 day'
         cross join lateral (
           select private.grupo_familia_deporte(s.type) as fs, private.grupo_familia_deporte(i.type) as fi,
                  s.moving_time_s > 0 and i.moving_time_s > 0 as hay_m,
                  s.elapsed_time_s > 0 and i.elapsed_time_s > 0 as hay_e,
                  abs(s.moving_time_s - i.moving_time_s)::float8 as dm,
                  abs(s.elapsed_time_s - i.elapsed_time_s)::float8 as de
         ) f
         cross join lateral (
           -- El instante real si lo tienen las dos; si no, la hora local.
           select abs(extract(epoch from case
                    when s.start_date is not null and i.start_date is not null then s.start_date - i.start_date
                    else s.start_date_local - i.start_date_local end))::float8 * 1000 as ms
         ) c
         cross join lateral (
           select least(case when f.hay_m then least(s.moving_time_s, i.moving_time_s) end,
                        case when f.hay_e then least(s.elapsed_time_s, i.elapsed_time_s) end)::float8 as corta,
                  least(case when f.hay_m and f.dm <= greatest(60, 0.05::float8 * greatest(s.moving_time_s, i.moving_time_s)) then f.dm end,
                        case when f.hay_e and f.de <= greatest(60, 0.05::float8 * greatest(s.elapsed_time_s, i.elapsed_time_s)) then f.de end) as cuadra
         ) m
         where s.source = 'NEXO_FIT'
           and s.athlete_id = any (p_athlete_ids)
           and s.start_date_local between p_desde and p_hasta
           and (f.fs is null or f.fi is null or f.fs = f.fi or f.fs = 'workout' or f.fi = 'workout')
      ) x
     where x.d is not null
     order by x.d, x.s collate "C", x.i collate "C"
  loop
    if r.s = any (v_subidas) or r.i = any (v_importadas) then
      continue;
    end if;
    v_subidas := v_subidas || r.s;
    v_importadas := v_importadas || r.i;
    subida_id := r.s;
    importada_id := r.i;
    return next;
  end loop;
end;
$$;

comment on function private.actividades_gemelas(uuid[], timestamptz, timestamptz) is
  'De cada actividad subida a mano (NEXO_FIT) que ya trajo intervals.icu, su pareja. La misma regla que emparejarSubidas (lib/actividades/gemelas.ts, en las dos apps).';

-- ─────────────────────────────────────────────── 2. La que no se cuenta
create or replace function private.actividades_repetidas(p_athlete_ids uuid[], p_desde date, p_hasta date)
returns table (repetida_id text, misma_sesion boolean)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select case
           when s.matched_assignment_id is not null and i.matched_assignment_id is null then i.id
           when s.matched_assignment_id is null and i.matched_assignment_id is not null then s.id
           when s.matched_assignment_id is null
                and (exists (select 1 from public.grupo_aplausos ga
                              where ga.item_tipo = 'actividad' and ga.item_id = s.id)
                     or exists (select 1 from public.grupo_comentarios gc
                                 where gc.item_tipo = 'actividad' and gc.item_id = s.id and gc.borrado_en is null))
             then i.id
           else s.id
         end,
         coalesce(s.matched_assignment_id = i.matched_assignment_id, false)
    -- Un día más por cada lado: la pareja puede caer al otro lado de la medianoche.
    from private.actividades_gemelas(p_athlete_ids,
           (p_desde - 1)::timestamp at time zone 'UTC', (p_hasta + 2)::timestamp at time zone 'UTC') g
    join public.intervals_activities s on s.id = g.subida_id
    join public.intervals_activities i on i.id = g.importada_id;
$$;

comment on function private.actividades_repetidas(uuid[], date, date) is
  'De cada salida que está dos veces (subida a mano y traída de intervals.icu), la fila que no se cuenta. misma_sesion: las dos están casadas con la misma sesión del plan.';

-- ─────────────────────────────────────────── 3. Lo hecho de una sesión
create or replace function private.hecho_de_la_sesion(p_assignment_id uuid)
returns table (n integer, tss numeric, eco numeric, inicio timestamptz)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with filas as (
    select ia.id, ia.athlete_id, ia.source, ia.start_date_local, ia.tss, ia.eco
      from public.intervals_activities ia
     where ia.matched_assignment_id = p_assignment_id
  ),
  -- Casi siempre hay una fila: solo se buscan parejas si hay más y alguna es subida.
  busca as (
    select f.athlete_id, min(f.start_date_local) as desde, max(f.start_date_local) as hasta
      from filas f
     group by f.athlete_id
    having count(*) > 1 and bool_or(f.source = 'NEXO_FIT')
  ),
  parejas as (
    select g.subida_id, g.importada_id
      from busca b
     cross join lateral private.actividades_gemelas(array[b.athlete_id], b.desde, b.hasta) g
     where g.importada_id in (select f.id from filas f)
       and g.subida_id in (select f.id from filas f)
  )
  -- Manda la traída; si aún no tiene carga, la de la subida.
  select count(*)::integer, sum(coalesce(f.tss, s.tss)), sum(coalesce(f.eco, s.eco)), min(f.start_date_local)
    from filas f
    left join parejas p on p.importada_id = f.id
    left join filas s on s.id = p.subida_id
   where f.id not in (select p2.subida_id from parejas p2);
$$;

comment on function private.hecho_de_la_sesion(uuid) is
  'Cuántas actividades tiene casadas una sesión, su TSS, su ECO y cuándo empezó. La misma salida subida a mano y traída de intervals.icu cuenta una vez.';

revoke all on function private.actividades_gemelas(uuid[], timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.actividades_repetidas(uuid[], date, date) from public, anon, authenticated;
revoke all on function private.hecho_de_la_sesion(uuid) from public, anon, authenticated;

-- ───────────────────── 4. Las que cuentan (copia literal salvo lo marcado)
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

  -- 20261228160000: la misma salida por el otro camino (subida a mano o traída)
  -- ya tiene sesión, o la descasó el atleta a mano: esta no coge OTRA.
  if exists (
    select 1
      from public.intervals_activities a
      cross join lateral private.actividades_gemelas(
        array[v_athlete_id], a.start_date_local - interval '1 day', a.start_date_local + interval '1 day') g
      join public.intervals_activities otra
        on otra.id = case p_activity_id when g.subida_id then g.importada_id when g.importada_id then g.subida_id end
     where a.id = p_activity_id
       and (otra.matched_assignment_id is not null or coalesce(otra.manual_pair, false))
  ) then
    return null;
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
  -- La subida a mano y la traída que son la misma salida, UNA vez (20261228160000).
  select h.n, h.tss, h.eco, h.inicio
    into v_n, v_tss, v_eco, v_inicio
    from private.hecho_de_la_sesion(p_assignment_id) h;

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
security definer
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
    select h.tss,
           case when h.tss is not null then 'actividad' end
      into new.actual_tss, new.actual_tss_source
      from private.hecho_de_la_sesion(new.id) h;
  end if;

  return new;
end;
$function$;

create or replace function private.grupo_hecho(p_athlete_ids uuid[], p_desde date, p_hasta date)
returns table (
  athlete_id uuid,
  item_tipo  text,
  item_id    text,
  dia        date,
  franja     text,
  deporte    text,
  titulo     text,
  segundos   integer,
  metros     integer
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with asign as (
    select per.athlete_id,
           wa.id,
           wa.scheduled_date,
           wa.planned_duration_s,
           wa.planned_distance_m,
           ws.name as nombre_sesion,
           ws.total_duration_estimate_s,
           wb.target_duration_seconds,
           coalesce(
             ds.code,
             db.code,
             case when wa.workout_id is null and wa.session_id is null
                  then private.grupo_deporte_libre(wa.custom_description) end
           ) as deporte
      from public.workout_assignments wa
      join public.microcycles mc on mc.id = wa.microcycle_id
      join public.mesocycles me on me.id = mc.mesocycle_id
      join public.periodizations per on per.id = me.periodization_id
      left join public.workout_sessions ws on ws.id = wa.session_id
      left join public.disciplines ds on ds.id = ws.discipline_id
      left join public.workouts w on w.id = wa.workout_id
      left join public.workout_blocks wb on wb.id = w.block_id
      left join public.disciplines db on db.id = wb.discipline_id
     where per.athlete_id = any (p_athlete_ids)
       and wa.status = 'completed'
       and wa.scheduled_date between p_desde and p_hasta
       and (wa.generated_status is null or wa.generated_status not in ('pending', 'rejected'))
  ),
  -- La misma salida subida a mano y traída de intervals.icu (20261228160000).
  rep as materialized (
    select r.repetida_id, r.misma_sesion
      from private.actividades_repetidas(p_athlete_ids, p_desde, p_hasta) r
  ),
  casadas as (
    select ia.matched_assignment_id as aid,
           sum(ia.moving_time_s)::bigint as seg,
           sum(ia.distance_m) as m,
           min(ia.start_date_local) as inicio
      from public.intervals_activities ia
     where ia.matched_assignment_id in (select a.id from asign a)
       and upper(coalesce(ia.source, '')) <> 'STRAVA'
       and ia.id not in (select rep.repetida_id from rep where rep.misma_sesion)
     group by ia.matched_assignment_id
  )
  select a.athlete_id,
         'sesion'::text,
         a.id::text,
         -- start_date_local guarda la hora LOCAL como si fuera UTC.
         coalesce((c.inicio at time zone 'UTC')::date, a.scheduled_date),
         -- Franja SOLO de una actividad real casada; la hora planificada no
         -- dice cuándo entrenó (NULL = sin franja).
         private.grupo_franja(extract(hour from c.inicio at time zone 'UTC')::int),
         a.deporte,
         private.grupo_titulo(a.nombre_sesion, a.deporte),
         coalesce(nullif(c.seg, 0), a.planned_duration_s, a.total_duration_estimate_s, a.target_duration_seconds)::int,
         round(coalesce(nullif(c.m, 0), a.planned_distance_m))::int
    from asign a
    left join casadas c on c.aid = a.id
  union all
  select ia.athlete_id,
         'actividad'::text,
         ia.id,
         (ia.start_date_local at time zone 'UTC')::date,
         private.grupo_franja(extract(hour from ia.start_date_local at time zone 'UTC')::int),
         d.deporte,
         private.grupo_etiqueta_deporte(d.deporte),
         ia.moving_time_s,
         round(ia.distance_m)::int
    from public.intervals_activities ia
    cross join lateral (select private.grupo_deporte_actividad(ia.type) as deporte) d
   where ia.athlete_id = any (p_athlete_ids)
     and ia.matched_assignment_id is null
     and ia.id not in (select rep.repetida_id from rep)
     and upper(coalesce(ia.source, '')) <> 'STRAVA'
     and d.deporte is not null
     and not private.grupo_tiene_sesion_hecha(ia.athlete_id, (ia.start_date_local at time zone 'UTC')::date, d.deporte)
     and ia.start_date_local >= (p_desde::timestamp at time zone 'UTC')
     and ia.start_date_local <  ((p_hasta + 1)::timestamp at time zone 'UTC');
$$;

create or replace function private.grupo_mes_atleta(p_athlete_ids uuid[], p_desde date, p_hasta date)
returns table (athlete_id uuid, mes date, clave text, valor numeric)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with ia_f as (
    select ia.id, ia.athlete_id as aid, ia.type as tipo,
           (ia.start_date_local at time zone 'UTC')::date as dia,
           ia.moving_time_s as seg
      from public.intervals_activities ia
     where ia.athlete_id = any (p_athlete_ids)
       and upper(coalesce(ia.source, '')) <> 'STRAVA'
       and ia.start_date_local >= (p_desde::timestamp at time zone 'UTC')
       and ia.start_date_local <  ((p_hasta + 1)::timestamp at time zone 'UTC')
       and ia.id not in (select r.repetida_id from private.actividades_repetidas(p_athlete_ids, p_desde, p_hasta) r)
  ),
  tp_f as (
    select tp.id, tp.athlete_id as aid, tp.sport_type as tipo, tp.workout_day as dia,
           tp.distance_m as dist, tp.moving_time_s as seg,
           private.grupo_deporte_actividad(tp.sport_type) as deporte
      from public.trainingpeaks_activities tp
     where tp.athlete_id = any (p_athlete_ids)
       and tp.workout_day between p_desde and p_hasta
  ),
  -- La regla de emparejado de 20261108142000 (emparejarTp): la fila de
  -- TrainingPeaks que es la misma sesión que una de intervals.icu no se suma.
  tp_pares as (
    select tf.id as tp_id, tf.aid, tf.dia, private.grupo_familia_deporte(tf.tipo) as fam, i.id as ia_id,
           case when coalesce(tf.seg, 0) > 0 and coalesce(i.seg, 0) > 0
                then abs(tf.seg - i.seg)::numeric / greatest(tf.seg, i.seg)
                else 1 end as sep
      from tp_f tf
      join ia_f i on i.aid = tf.aid and i.dia = tf.dia
     where (private.grupo_familia_deporte(tf.tipo) is null
            or private.grupo_familia_deporte(i.tipo) is null
            or private.grupo_familia_deporte(tf.tipo) = private.grupo_familia_deporte(i.tipo))
       and (coalesce(tf.seg, 0) = 0 or coalesce(i.seg, 0) = 0
            or abs(tf.seg - i.seg) <= 180
            or abs(tf.seg - i.seg)::numeric / greatest(tf.seg, i.seg) <= 0.1)
  ),
  tp_mejor as (
    select tp_id, aid, dia, fam, min(sep) as sep from tp_pares group by 1, 2, 3, 4
  ),
  tp_dup as (
    select r.tp_id
      from (
        select m.*,
               row_number() over (partition by m.aid, m.dia, m.fam order by m.sep, m.tp_id) as pos,
               (select count(distinct p.ia_id) from tp_pares p
                 where p.aid = m.aid and p.dia = m.dia and p.fam is not distinct from m.fam) as nia
          from tp_mejor m
      ) r
     where r.pos <= r.nia
  ),
  tp_nuevas as (
    select f.aid, f.dia, f.deporte, f.seg, f.dist
      from tp_f f
     where f.deporte in ('natacion', 'ciclismo', 'carrera', 'gimnasio')
       and f.id not in (select tp_id from tp_dup)
       and not private.grupo_tiene_sesion_hecha(f.aid, f.dia, f.deporte)
  ),
  h as (
    select x.athlete_id, date_trunc('month', x.dia::timestamp)::date as mes, x.deporte, x.segundos::bigint as segundos, x.metros::bigint as metros
      from private.grupo_hecho(p_athlete_ids, p_desde, p_hasta) x
     where x.deporte in ('natacion', 'ciclismo', 'carrera', 'gimnasio')
    union all
    select n.aid, date_trunc('month', n.dia::timestamp)::date, n.deporte, n.seg::bigint, round(n.dist)::bigint
      from tp_nuevas n
  )
  select h.athlete_id, h.mes,
         case h.deporte when 'gimnasio' then 'fuerza' else h.deporte end,
         case h.deporte
           when 'natacion' then coalesce(sum(h.metros), 0) / 1000.0
           when 'carrera'  then coalesce(sum(h.metros), 0) / 1000.0
           when 'ciclismo' then coalesce(sum(h.segundos), 0) / 3600.0
           else count(*)::numeric
         end
    from h
   group by h.athlete_id, h.mes, h.deporte
  union all
  select h.athlete_id, h.mes, 'total', coalesce(sum(h.segundos), 0) / 3600.0
    from h
   group by h.athlete_id, h.mes;
$$;

create or replace function private.grupo_estadisticas(p_athlete_ids uuid[], p_hasta date, p_semanas integer, p_con_grupo boolean)
returns table (athlete_id uuid, group_id uuid, semanas jsonb, meses jsonb, records jsonb, ganadas jsonb)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with atl as (
    select a.id, m.group_id
      from public.athletes a
      left join public.athlete_group_members m on m.athlete_id = a.id
     where a.id = any (p_athlete_ids)
  ),
  rango as (
    select date_trunc('week', p_hasta::timestamp)::date - 7 * (greatest(p_semanas, 1) - 1) as desde,
           p_hasta as hasta
  ),
  miembros as (
    select g.group_id, x.aid as athlete_id
      from (select distinct atl.group_id from atl where atl.group_id is not null and p_con_grupo) g
     cross join lateral private.grupo_autores_visibles(g.group_id) as x(aid)
  ),
  todos as (
    select array_agg(distinct x.id) as ids
      from (select atl.id from atl union select miembros.athlete_id from miembros) x
  ),
  sem as (
    select s.* from rango, todos, private.grupo_semanas(todos.ids, rango.desde, rango.hasta) s
  ),
  semg as (
    select mi.group_id, s.semana, sum(s.planificadas)::int as pl, sum(s.hechas)::int as he
      from sem s join miembros mi on mi.athlete_id = s.athlete_id
     group by mi.group_id, s.semana
  ),
  -- La meta de cada grupo (la de grupo_meta_calculo): la suya o la de los
  -- parámetros. «Alcanzada» se decide AQUÍ, con la misma cuenta que la meta
  -- común, para que las cifras del grupo no salgan de la base.
  metas as (
    select g.id as group_id,
           coalesce(g.meta_semanal_pct::int, round(private.grupo_param('meta_del_grupo') * 100)::int) as meta
      from public.athlete_groups g
     where p_con_grupo and g.id in (select atl.group_id from atl)
  ),
  plan_mes as (
    select per.athlete_id as aid,
           to_char(wa.scheduled_date, 'YYYY-MM') as mes,
           count(*)::int as planificadas,
           (count(*) filter (where wa.status = 'completed'))::int as hechas
      from public.workout_assignments wa
      join public.microcycles mc on mc.id = wa.microcycle_id
      join public.mesocycles me on me.id = mc.mesocycle_id
      join public.periodizations per on per.id = me.periodization_id
     where per.athlete_id = any (p_athlete_ids)
       and wa.scheduled_date <= p_hasta
       and (wa.generated_status is null or wa.generated_status not in ('pending', 'rejected'))
     group by 1, 2
  ),
  -- 20261109110000: lo hecho por mes sale de LA medición de las metas
  -- (private.grupo_mes_atleta: intervals.icu sin Strava + TrainingPeaks sin
  -- duplicar). «segundos» es su Total (nado + bici + carrera + fuerza) y
  -- «por_deporte» lo de cada deporte en la unidad de su meta (natacion y
  -- carrera km, ciclismo h, fuerza sesiones): el «Mes récord» por deporte.
  hecho_mes as (
    select h.athlete_id as aid, to_char(h.mes, 'YYYY-MM') as mes,
           round(coalesce(sum(h.valor) filter (where h.clave = 'total'), 0) * 3600)::bigint as segundos,
           jsonb_object_agg(h.clave, round(h.valor, 2)) filter (where h.clave <> 'total') as por_deporte
      from private.grupo_mes_atleta(p_athlete_ids, date '2000-01-01', p_hasta) h
     group by 1, 2
  ),
  meses as (
    select coalesce(p.aid, h.aid) as aid, coalesce(p.mes, h.mes) as mes,
           coalesce(h.segundos, 0) as segundos,
           h.por_deporte,
           coalesce(p.planificadas, 0) as planificadas,
           coalesce(p.hechas, 0) as hechas
      from plan_mes p full join hecho_mes h on h.aid = p.aid and h.mes = p.mes
  ),
  -- 20261108142000: LAS ACTIVIDADES, de las dos fuentes. intervals.icu (la viva,
  -- sin Strava) y TrainingPeaks (el histórico: solo día y duración/distancia,
  -- sin hora ni desnivel). La MISMA regla que lib/actividades/fusion.ts
  -- (`emparejarTp`): una fila de TrainingPeaks es la misma sesión que una de
  -- intervals.icu si es el mismo día local, la misma familia de deporte (si
  -- alguna no la dice no se descarta) y la duración está a 10 % o a 180 s (lo
  -- que dé más margen; si alguna no la dice, vale pero es la peor pareja). Cada
  -- fila de intervals.icu empareja con UNA sola de TrainingPeaks; las de
  -- TrainingPeaks no se emparejan entre sí. Aquí el reparto uno a uno es
  -- por rango (las k mejores de cada día/familia, k = filas de intervals.icu
  -- candidatas), no el reparto global de la app: da lo mismo salvo en un día de
  -- doble sesión del mismo deporte con duraciones casi iguales. Solo se cuenta
  -- UNA vez cada sesión (importa en km del año, brick, triatleta, días seguidos).
  ia_f as (
    select ia.id, ia.athlete_id as aid, ia.type as tipo,
           (ia.start_date_local at time zone 'UTC')::date as dia,
           ia.start_date_local as t,
           extract(hour from (ia.start_date_local at time zone 'UTC'))::int as hora,
           ia.distance_m as dist,
           ia.moving_time_s as seg,
           ia.total_elevation_gain as desn,
           coalesce(ia.trainer, false) as rodillo
      from public.intervals_activities ia
     where ia.athlete_id = any (p_athlete_ids)
       and upper(coalesce(ia.source, '')) <> 'STRAVA'
       and ia.start_date_local < ((p_hasta + 1)::timestamp at time zone 'UTC')
       -- 20261228160000: la misma salida subida a mano y traída, una vez.
       and ia.id not in (select r.repetida_id from private.actividades_repetidas(p_athlete_ids, date '2000-01-01', p_hasta) r)
  ),
  tp_f as (
    select tp.id, tp.athlete_id as aid, tp.sport_type as tipo,
           tp.workout_day as dia,
           tp.start_date_local as t,
           null::int as hora,          -- TrainingPeaks no trae hora: no cuenta para alba/noche
           tp.distance_m as dist,
           tp.moving_time_s as seg,
           null::numeric as desn,      -- ni desnivel
           false as rodillo
      from public.trainingpeaks_activities tp
     where tp.athlete_id = any (p_athlete_ids)
       and tp.workout_day <= p_hasta
  ),
  tp_pares as (
    select tf.id as tp_id, tf.aid, tf.dia, private.grupo_familia_deporte(tf.tipo) as fam, i.id as ia_id,
           case when coalesce(tf.seg, 0) > 0 and coalesce(i.seg, 0) > 0
                then abs(tf.seg - i.seg)::numeric / greatest(tf.seg, i.seg)
                else 1 end as sep
      from tp_f tf
      join ia_f i on i.aid = tf.aid and i.dia = tf.dia
     where (private.grupo_familia_deporte(tf.tipo) is null
            or private.grupo_familia_deporte(i.tipo) is null
            or private.grupo_familia_deporte(tf.tipo) = private.grupo_familia_deporte(i.tipo))
       and (coalesce(tf.seg, 0) = 0 or coalesce(i.seg, 0) = 0
            or abs(tf.seg - i.seg) <= 180
            or abs(tf.seg - i.seg)::numeric / greatest(tf.seg, i.seg) <= 0.1)
  ),
  tp_mejor as (
    select tp_id, aid, dia, fam, min(sep) as sep from tp_pares group by 1, 2, 3, 4
  ),
  tp_dup as (
    select r.tp_id
      from (
        select m.*,
               row_number() over (partition by m.aid, m.dia, m.fam order by m.sep, m.tp_id) as pos,
               (select count(distinct p.ia_id) from tp_pares p
                 where p.aid = m.aid and p.dia = m.dia and p.fam is not distinct from m.fam) as nia
          from tp_mejor m
      ) r
     where r.pos <= r.nia
  ),
  act as (
    select f.aid, private.grupo_deporte_actividad(f.tipo) as deporte, f.dia, f.t, f.hora, f.dist, f.seg, f.desn, f.rodillo
      from ia_f f
    union all
    select f.aid, private.grupo_deporte_actividad(f.tipo), f.dia, f.t, f.hora, f.dist, f.seg, f.desn, f.rodillo
      from tp_f f
     where f.id not in (select tp_id from tp_dup)
  ),
  dist as (
    select a.aid, a.deporte, a.dia, a.t, a.dist as m
      from act a
     where a.dist > 0
  ),
  dist_prev as (
    select d.*,
           max(d.m) over (partition by d.aid, d.deporte order by d.t, d.m
                          rows between unbounded preceding and 1 preceding) as previo
      from dist d
     where d.deporte in ('natacion', 'carrera', 'ciclismo')
  ),
  -- 20261108120000: desnivel positivo de UNA salida (carrera y bici). Mismo
  -- criterio que la distancia (intervals.icu, sin Strava) y, además, sin
  -- rodillo/cinta (trainer: el desnivel virtual no es subir de verdad) y sin
  -- lecturas imposibles del barómetro (> 15.000 m).
  alt as (
    select a.aid, a.deporte, a.dia, a.t, a.desn as m
      from act a
     where a.desn between 1 and 15000
       and not a.rodillo
  ),
  alt_prev as (
    select d.*,
           max(d.m) over (partition by d.aid, d.deporte order by d.t, d.m
                          rows between unbounded preceding and 1 preceding) as previo
      from alt d
     where d.deporte in ('carrera', 'ciclismo')
  ),
  -- 20261108130000: todas las actividades (intervals.icu, sin Strava) con lo
  -- que necesitan las insignias de logros (lib/grupo-social/logros.ts).
  act3 as (select * from act where deporte in ('natacion', 'carrera', 'ciclismo')),
  -- Salida larga: récord de tiempo en movimiento de UNA actividad.
  tiempo_prev as (
    select a.*,
           max(a.seg) over (partition by a.aid, a.deporte order by a.t, a.seg
                            rows between unbounded preceding and 1 preceding) as previo
      from act3 a
     where a.seg > 0
  ),
  dias_dep as (select aid, dia, deporte, sum(seg) as seg from act3 group by 1, 2, 3),
  -- Brick: bici y carrera el mismo día, ≥ 30 min cada una (constante: 1800 s).
  brick_dias as (
    select b.aid, b.dia
      from dias_dep b
      join dias_dep c on c.aid = b.aid and c.dia = b.dia and c.deporte = 'carrera' and c.seg >= 1800
     where b.deporte = 'ciclismo' and b.seg >= 1800
  ),
  -- Triatleta: semanas (lunes) con los tres deportes.
  tri_semanas as (
    select aid, date_trunc('week', dia::timestamp)::date as lunes
      from act3 group by 1, 2 having count(distinct deporte) = 3
  ),
  -- Alba (< 7:00) y noche (>= 21:00): días con actividad a esa hora (constantes: 7 y 21).
  hora_dias as (
    select distinct aid, dia, case when hora < 7 then 'alba' else 'noche' end as tipo
      from act3 where hora < 7 or hora >= 21
  ),
  -- Días seguidos: rachas completas de ≥ 7 días con alguna actividad (constante: 7, el mínimo de los hitos).
  dias_activos as (select distinct aid, dia from act where deporte is not null),
  racha_g as (select aid, dia, dia - (row_number() over (partition by aid order by dia))::int as g from dias_activos),
  rachas as (select aid, min(dia) as inicio, count(*) as largo from racha_g group by aid, g having count(*) >= 7),
  -- Kilómetros del año y desnivel del mes: sumas por mes (TS las acumula).
  mes_dist as (
    select aid, deporte, to_char(dia, 'YYYY-MM-01') as mes, sum(dist) as m
      from act3 where dist > 0 group by 1, 2, 3
  ),
  mes_desn as (
    select aid, deporte, to_char(dia, 'YYYY-MM-01') as mes, sum(desn) as m
      from act3
     where deporte in ('carrera', 'ciclismo') and desn between 1 and 15000 and not rodillo
     group by 1, 2, 3
  ),
  -- Animador: aplausos y comentarios (sin borrar) que ha dado, por mes.
  aplausos_mes as (
    select autor_athlete_id as aid, to_char(creado_en at time zone 'Europe/Madrid', 'YYYY-MM-01') as mes, count(*) as n
      from public.grupo_aplausos where autor_athlete_id = any (p_athlete_ids) group by 1, 2
  ),
  comentarios_mes as (
    select autor_athlete_id as aid, to_char(creado_en at time zone 'Europe/Madrid', 'YYYY-MM-01') as mes, count(*) as n
      from public.grupo_comentarios
     where autor_athlete_id = any (p_athlete_ids) and borrado_en is null group by 1, 2
  )
  select atl.id,
         atl.group_id,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'semana', s.semana,
                    'planificadas', s.planificadas,
                    'hechas', s.hechas,
                    'nados_hechos', s.nados_hechos,
                    'segundos_hechos', s.segundos_hechos,
                    -- El grupo llegó a su meta Y él está en el agregado (mayor
                    -- que comparte sus entrenos): quien no comparte no la gana.
                    'meta_alcanzada', case when p_con_grupo then (
                        exists (select 1 from miembros mi where mi.group_id = atl.group_id and mi.athlete_id = atl.id)
                        and coalesce(g.pl, 0) > 0
                        and 100.0 * g.he / g.pl >= mt.meta
                      ) end
                  ) order by s.semana)
             from sem s
             left join semg g on g.group_id = atl.group_id and g.semana = s.semana
             left join metas mt on mt.group_id = atl.group_id
            where s.athlete_id = atl.id
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'mes', me.mes, 'segundos', me.segundos,
                    'planificadas', me.planificadas, 'hechas', me.hechas,
                    'por_deporte', coalesce(me.por_deporte, '{}'::jsonb)
                  ) order by me.mes)
             from meses me where me.aid = atl.id
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object('deporte', d.deporte, 'dia', d.dia, 'metros', round(d.m))
                            order by d.t)
             from dist_prev d
            where d.aid = atl.id and (d.previo is null or d.m > d.previo)
         ), '[]'::jsonb)
         -- Récords de desnivel, en el MISMO array con deporte «desnivel_carrera» /
         -- «desnivel_ciclismo» (metros = D+). Un lector antiguo (el cron sin
         -- actualizar) los ignora porque filtra por los tres deportes de distancia.
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'desnivel_' || d.deporte, 'dia', d.dia, 'metros', round(d.m))
                            order by d.t)
             from alt_prev d
            where d.aid = atl.id and (d.previo is null or d.m > d.previo)
         ), '[]'::jsonb)
         -- 20261108130000: los hechos de las insignias de logros, en el mismo array (deporte = el tipo de hecho).
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'tiempo_' || d.deporte, 'dia', d.dia, 'metros', d.seg) order by d.t)
             from tiempo_prev d
            where d.aid = atl.id and (d.previo is null or d.seg > d.previo)
         ), '[]'::jsonb)
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'gran_fondo', 'dia', d.dia, 'metros', round(d.dist), 'extra', round(d.desn)) order by d.t)
             from act3 d
            where d.aid = atl.id and d.deporte = 'ciclismo' and d.dist >= 50000 and d.desn >= 1 and not d.rodillo
         ), '[]'::jsonb)
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'brick', 'dia', d.dia, 'metros', 1) order by d.dia)
             from brick_dias d
            where d.aid = atl.id
         ), '[]'::jsonb)
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'triatleta', 'dia', d.lunes, 'metros', 1) order by d.lunes)
             from tri_semanas d
            where d.aid = atl.id
         ), '[]'::jsonb)
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'alta', 'dia', d.created_at::date, 'metros', 0) order by d.id)
             from public.athletes d
            where d.id = atl.id
         ), '[]'::jsonb)
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', d.tipo, 'dia', d.dia, 'metros', 1) order by d.dia)
             from hora_dias d
            where d.aid = atl.id
         ), '[]'::jsonb)
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'racha_dias', 'dia', d.inicio, 'metros', d.largo) order by d.inicio)
             from rachas d
            where d.aid = atl.id
         ), '[]'::jsonb)
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'km_mes_' || d.deporte, 'dia', d.mes, 'metros', round(d.m)) order by d.mes)
             from mes_dist d
            where d.aid = atl.id
         ), '[]'::jsonb)
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'desn_mes_' || d.deporte, 'dia', d.mes, 'metros', round(d.m)) order by d.mes)
             from mes_desn d
            where d.aid = atl.id
         ), '[]'::jsonb)
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'aplausos_mes', 'dia', d.mes, 'metros', d.n) order by d.mes)
             from aplausos_mes d
            where d.aid = atl.id
         ), '[]'::jsonb)
         || coalesce((
           select jsonb_agg(jsonb_build_object('deporte', 'comentarios_mes', 'dia', d.mes, 'metros', d.n) order by d.mes)
             from comentarios_mes d
            where d.aid = atl.id
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object('clave', gi.clave, 'periodo', gi.periodo) order by gi.ganada_en)
             from public.grupo_insignias gi where gi.athlete_id = atl.id
         ), '[]'::jsonb)
    from atl;
$$;

commit;
