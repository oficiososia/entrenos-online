-- ============================================================================
-- 20261108142000 · Estadísticas de insignias con TrainingPeaks
--
-- SIN APLICAR (la aplica el dueño). ENCADENADA tras 20261108125000_insignias_logros.sql
-- (la versión VIVA de private.grupo_estadisticas es la de esa migración: esta parte de ella).
--
-- El problema: grupo_estadisticas solo leía intervals_activities. Las actividades
-- de quien viene de TrainingPeaks están en trainingpeaks_activities (6.560 filas,
-- 11 atletas, desde jul-2024), que no leía: los récords de distancia y los logros
-- se quedaban en cero («Aún sin 1 km» con nados de 2 km en el feed).
--
-- Qué cambia:
--  1) Función nueva private.grupo_familia_deporte(text): la `familiaDeporte` de
--     lib/actividades/fusion.ts (swim / ride / run / otro).
--  2) private.grupo_estadisticas (misma firma y mismo retorno) lee las actividades
--     de las DOS fuentes y no cuenta dos veces la misma sesión: la regla de
--     `emparejarTp` (mismo día + misma familia + duración a 10 % o 180 s).
--     Comprobado en vivo: 115 filas de TrainingPeaks casan con una de intervals.icu.
--  3) Las insignias que miran el desnivel o la hora no cambian: TrainingPeaks no
--     trae ni una ni otra (el desnivel de esas filas no cuenta; no entran en alba/noche).
--  Strava sigue fuera. Lesiones y cifras del grupo siguen fuera (validador2:
--  `meta_alcanzada` solo del cron, nada de lesiones). meses/meses.segundos siguen
--  viniendo de private.grupo_hecho (no se toca): «mes récord» no cambia.
--  RGPD: solo actividades del propio atleta.
-- ============================================================================

create or replace function private.grupo_familia_deporte(p_tipo text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case
    when p_tipo is null or p_tipo = '' then null
    when lower(p_tipo) like '%swim%' then 'swim'
    when lower(p_tipo) like '%ride%' or lower(p_tipo) like '%bike%' or lower(p_tipo) like '%cycl%' then 'ride'
    when lower(p_tipo) like '%run%' or lower(p_tipo) like '%walk%' or lower(p_tipo) like '%hike%' then 'run'
    else lower(p_tipo)
  end
$$;

comment on function private.grupo_familia_deporte(text) is
  'Familia de deporte (swim | ride | run | el propio tipo en minúsculas), la misma que familiaDeporte() de lib/actividades/fusion.ts. Sirve para casar una fila de TrainingPeaks con la de intervals.icu que es su misma sesión.';

revoke all on function private.grupo_familia_deporte(text) from public;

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

comment on function private.grupo_estadisticas(uuid[], date, integer, boolean) is
  'Lo que lib/grupo-social/insignias.ts y logros.ts necesitan por atleta: semanas [{semana, planificadas, hechas, nados_hechos, segundos_hechos, meta_alcanzada}] (sin lesiones ni cifras del grupo), meses de toda su historia, records (distancia por deporte; desnivel_carrera/desnivel_ciclismo por salida; y los hechos de logros: tiempo_*, gran_fondo, brick, triatleta, alta, alba, noche, racha_dias, km_mes_*, desn_mes_*, aplausos_mes, comentarios_mes) de intervals.icu (sin Strava) y TrainingPeaks, sin contar dos veces la misma sesión (regla de emparejarTp) e insignias ya ganadas.';

revoke all on function private.grupo_estadisticas(uuid[], date, integer, boolean) from public;
