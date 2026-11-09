-- ============================================================================
-- 20261108150000 · Metas mensuales del grupo con TrainingPeaks
--
-- SIN APLICAR (la aplica el dueño). ENCADENADA tras 20261108142000_grupo_estadisticas_con_trainingpeaks.sql
-- (usa private.grupo_familia_deporte, que crea esa; se vuelve a declarar aquí,
-- idéntica, para que esta migración se pueda pegar sola).
-- La versión VIVA de private.grupo_mes_atleta es la de 20261108130000_metas_mensuales_grupo.sql
-- (comprobado el 9-nov con pg_get_functiondef, solo lectura): esta parte de ella.
--
-- El problema: la medición de las metas (private.grupo_mes_atleta) sale de
-- private.grupo_hecho, que solo lee intervals_activities. Quien viene de
-- TrainingPeaks tiene su histórico en trainingpeaks_activities: un atleta con
-- 1,7 h de natación en el feed salía con 0 km en la meta de natación, y la
-- referencia y el récord de esos atletas salían a cero.
--
-- Qué cambia (solo esa función; misma firma, mismo retorno):
--  · A lo hecho de private.grupo_hecho se le suman las filas de
--    trainingpeaks_activities que NO sean ya esa misma sesión. «Misma sesión» =
--    la regla de `emparejarTp` (lib/actividades/fusion.ts) tal como la copió
--    20261108142000: mismo día + misma familia de deporte + duración a 10 % o
--    180 s de una actividad de intervals.icu (sin Strava).
--  · Y tampoco se suma una fila de TrainingPeaks si ese día el atleta ya tiene
--    una sesión hecha de su plan del mismo deporte (private.grupo_tiene_sesion_hecha,
--    la misma guarda que grupo_hecho aplica a las actividades sueltas de intervals.icu).
--  Strava sigue fuera. TrainingPeaks aporta día, duración y distancia: nada de
--  hora ni franja ni título (RGPD: solo cifras del propio atleta, como el resto).
--
-- Ojo: las REFERENCIAS de un mes ya abierto están congeladas (primera lectura
-- del mes). Lo hecho, el récord de los meses que se abran y las referencias de
-- los meses nuevos sí usan ya TrainingPeaks; las del mes en curso no cambian.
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

revoke all on function private.grupo_familia_deporte(text) from public;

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

comment on function private.grupo_mes_atleta(uuid[], date, date) is
  'LA medición de lo hecho por atleta, mes (primer día) y clave: natacion/carrera en km, ciclismo y total en horas, fuerza en sesiones. Sale de private.grupo_hecho (sin Strava, sin paseos, sin duplicar sesión+actividad) MÁS las actividades de TrainingPeaks que no son ya esa misma sesión (regla de emparejarTp: mismo día, misma familia, duración a 10 % o 180 s; ni una sesión hecha del plan del mismo deporte ese día). Alimenta las metas del grupo y, en la siguiente fase, el mes_record personal.';

revoke all on function private.grupo_mes_atleta(uuid[], date, date) from public;
