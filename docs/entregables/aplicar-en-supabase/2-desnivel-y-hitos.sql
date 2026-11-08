-- ============================================================================
-- 20261108120000 · Insignias: desnivel, hitos de nado 1-10 km, bici 100/150/200
--
-- SIN APLICAR (la aplica el dueño, después de 20261101160000 y 20261102210000;
-- esta redefine private.grupo_estadisticas partiendo de la de 20261102210000).
-- Contexto: lib/grupo-social/{parametros,insignias}.ts de Nexo (manda Nexo).
--
--  1) grupo_insignias admite la clave nueva «desnivel» (periodo «ciclismo-1000»:
--     deporte-metros de desnivel positivo de UNA salida).
--  2) private.grupo_estadisticas devuelve además los récords de desnivel (en
--     `records`, con deporte «desnivel_carrera»/«desnivel_ciclismo»). Misma firma
--     y mismo tipo de retorno: los envoltorios públicos no cambian.
--  3) La insignia de «Primeros 160 km en bici» desaparece del catálogo (ahora
--     100/150/200). Quien ya la tenía conserva el logro como «150 km»: se
--     renombra el periodo (160 km ≥ 150 km, así que lo ha ganado de sobra) o,
--     si ya tenía además el 150, se quita el duplicado. El resto de hitos
--     (nado 1-10, bici 200) no necesitan SQL: son periodos nuevos de
--     `primera_distancia` y el cron los otorga desde `inicioInsignias`.
--  Los dos drops (la restricción y, en 3, el delete del duplicado) son los
--  únicos destructivos; revísalos antes de pegar.
-- ============================================================================

-- 1) La clave nueva.
alter table public.grupo_insignias drop constraint if exists grupo_insignias_clave_check;
alter table public.grupo_insignias add constraint grupo_insignias_clave_check check (clave in (
  'semana_cumplida', 'racha_4', 'racha_8', 'racha_12', 'racha_26',
  'mes_constante', 'vuelta', 'agua_constante', 'meta_del_grupo',
  'primera_distancia', 'mes_record', 'desnivel'));

comment on table public.grupo_insignias is
  'Insignias ganadas. periodo: semana ISO «2026-W45», mes «2026-11», «carrera-21100» (primera_distancia: deporte-metros de distancia de UNA sesión) o «ciclismo-1000» (desnivel: deporte-metros de desnivel positivo de UNA salida). Las decide lib/grupo-social/insignias.ts y las inserta SOLO el cron con secreto (grupo_otorgar_insignias). Las lee el atleta y su entrenador; en el feed salen si comparte_insignias.';

-- 2) Las estadísticas, con los récords de desnivel.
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
  hecho_mes as (
    select h.athlete_id as aid, to_char(h.dia, 'YYYY-MM') as mes, coalesce(sum(h.segundos), 0)::bigint as segundos
      from private.grupo_hecho(p_athlete_ids, date '2000-01-01', p_hasta) h
     group by 1, 2
  ),
  meses as (
    select coalesce(p.aid, h.aid) as aid, coalesce(p.mes, h.mes) as mes,
           coalesce(h.segundos, 0) as segundos,
           coalesce(p.planificadas, 0) as planificadas,
           coalesce(p.hechas, 0) as hechas
      from plan_mes p full join hecho_mes h on h.aid = p.aid and h.mes = p.mes
  ),
  dist as (
    select ia.athlete_id as aid,
           private.grupo_deporte_actividad(ia.type) as deporte,
           (ia.start_date_local at time zone 'UTC')::date as dia,
           ia.start_date_local as t,
           ia.distance_m as m
      from public.intervals_activities ia
     where ia.athlete_id = any (p_athlete_ids)
       and upper(coalesce(ia.source, '')) <> 'STRAVA'
       and ia.distance_m > 0
       and ia.start_date_local < ((p_hasta + 1)::timestamp at time zone 'UTC')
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
    select ia.athlete_id as aid,
           private.grupo_deporte_actividad(ia.type) as deporte,
           (ia.start_date_local at time zone 'UTC')::date as dia,
           ia.start_date_local as t,
           ia.total_elevation_gain as m
      from public.intervals_activities ia
     where ia.athlete_id = any (p_athlete_ids)
       and upper(coalesce(ia.source, '')) <> 'STRAVA'
       and ia.total_elevation_gain between 1 and 15000
       and coalesce(ia.trainer, false) = false
       and ia.start_date_local < ((p_hasta + 1)::timestamp at time zone 'UTC')
  ),
  alt_prev as (
    select d.*,
           max(d.m) over (partition by d.aid, d.deporte order by d.t, d.m
                          rows between unbounded preceding and 1 preceding) as previo
      from alt d
     where d.deporte in ('carrera', 'ciclismo')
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
                    'planificadas', me.planificadas, 'hechas', me.hechas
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
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object('clave', gi.clave, 'periodo', gi.periodo) order by gi.ganada_en)
             from public.grupo_insignias gi where gi.athlete_id = atl.id
         ), '[]'::jsonb)
    from atl;
$$;

comment on function private.grupo_estadisticas(uuid[], date, integer, boolean) is
  'Lo que lib/grupo-social/insignias.ts necesita por atleta: semanas [{semana, planificadas, hechas, nados_hechos, segundos_hechos, meta_alcanzada}] (meta_alcanzada solo si p_con_grupo, si no NULL; sin cifras del grupo ni lesiones), meses de toda su historia, records (cada vez que superó su mejor marca de DISTANCIA en natación/carrera/ciclismo, y de DESNIVEL positivo por salida en carrera/ciclismo con deporte desnivel_carrera/desnivel_ciclismo; de intervals.icu sin Strava; el desnivel sin rodillo) e insignias ya ganadas.';

revoke all on function private.grupo_estadisticas(uuid[], date, integer, boolean) from public;

-- 3) Quien ya ganó «Primeros 160 km en bici» la conserva como 150 km.
--    (a) Si ya tiene también el 150: se quita el 160 (duplicado del mismo logro).
delete from public.grupo_insignias g
 where g.clave = 'primera_distancia'
   and g.periodo = 'ciclismo-160000'
   and exists (
     select 1 from public.grupo_insignias h
      where h.athlete_id = g.athlete_id and h.clave = 'primera_distancia' and h.periodo = 'ciclismo-150000');

--    (b) El resto: el mismo registro (misma fecha y mismo id, así el feed y los
--        aplausos siguen colgando de él) pasa a 150 km.
update public.grupo_insignias
   set periodo = 'ciclismo-150000',
       detalle = jsonb_set(detalle, '{metros}', '150000'::jsonb)
 where clave = 'primera_distancia'
   and periodo = 'ciclismo-160000';
