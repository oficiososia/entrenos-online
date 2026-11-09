-- ============================================================================
-- 20261109110000 · Metas mensuales del grupo, FASE 2: insignias, avisos e historial
-- spec docs/specs/grupo-social/metas-mensuales/DISENO.md (§2.7, §2.8, §2.9, §10)
--
-- SIN APLICAR (la aplica el dueño). ENCADENADA tras 20261108150000_metas_con_trainingpeaks.sql
-- (usa private.grupo_mes_atleta en su versión con TrainingPeaks) y parte de las
-- versiones VIVAS comprobadas el 9-nov con pg_get_functiondef (solo lectura):
--  · private.grupo_estadisticas = la de 20261108142000 (md5 del cuerpo idéntico);
--  · el CHECK de grupo_insignias = el de 20261108125000 (23 claves);
--  · el CHECK de grupo_avisos_enviados.motivo = ('aplauso', 'comentario').
--
-- Qué hace
--  1) Claves nuevas de insignia: meta_mes_{total,natacion,ciclismo,carrera,fuerza}
--     («Meta del mes») y record_grupo_{…} («Récord del grupo»). Periodo «YYYY-MM».
--     Las da el cron del entrenador al cerrar el mes (lib/grupo-social/cron-insignias.ts)
--     a quien comparte sus entrenos y aportó ≥ 1 actividad ese mes en ese deporte.
--  2) «Mes récord» personal ampliado: private.grupo_estadisticas saca lo hecho por
--     mes de LA medición de las metas (private.grupo_mes_atleta) — su Total en
--     «segundos» y cada deporte en «por_deporte» — en vez de private.grupo_hecho.
--     Un concepto, un sitio: metas del grupo, récord del grupo y Mes récord miden igual.
--  3) public.grupo_metas_hitos(secreto, mes): por grupo, meta y atleta que comparte,
--     si el grupo llegó / batió su récord y si él aportó. Abre el mes en curso si
--     nadie lo había abierto aún (el día 1 a las 06:00 UTC, con el cron).
--  4) Avisos push de meta y récord (motivos nuevos meta_mes / record_grupo en
--     grupo_avisos_enviados; uno por atleta, meta y mes): public.grupo_metas_avisos_marcar
--     los apunta y devuelve SOLO los nuevos (dos pasadas el mismo día no avisan dos veces).
--  5) public.grupo_metas_historial(meses, grupo): las metas de los últimos meses
--     ya abiertos (la hoja de detalle de Nexo) y, de los demás, solo lo propio.
--  Nada de lesiones ni cifras por atleta hacia otro atleta. Sin tablas nuevas.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) Claves de insignia
-- ---------------------------------------------------------------------------

alter table public.grupo_insignias drop constraint if exists grupo_insignias_clave_check;
alter table public.grupo_insignias add constraint grupo_insignias_clave_check check (clave in (
  'semana_cumplida', 'racha_4', 'racha_8', 'racha_12', 'racha_26', 'mes_constante', 'vuelta',
  'agua_constante', 'meta_del_grupo', 'primera_distancia', 'mes_record', 'desnivel',
  'salida_larga', 'gran_fondo', 'brick', 'triatleta', 'aniversario', 'sesiones', 'horario',
  'racha_dias', 'animador', 'km_anio', 'desnivel_mes',
  'meta_mes_total', 'meta_mes_natacion', 'meta_mes_ciclismo', 'meta_mes_carrera', 'meta_mes_fuerza',
  'record_grupo_total', 'record_grupo_natacion', 'record_grupo_ciclismo', 'record_grupo_carrera', 'record_grupo_fuerza'
));

-- ---------------------------------------------------------------------------
-- 2) Motivos de aviso: meta y récord del mes (uno por atleta, meta y mes)
-- ---------------------------------------------------------------------------

alter table public.grupo_avisos_enviados drop constraint if exists grupo_avisos_enviados_motivo_check;
alter table public.grupo_avisos_enviados add constraint grupo_avisos_enviados_motivo_check
  check (motivo in ('aplauso', 'comentario', 'meta_mes', 'record_grupo'));

create unique index if not exists grupo_avisos_enviados_metas_unico
  on public.grupo_avisos_enviados (destinatario_athlete_id, motivo, item_id)
  where motivo in ('meta_mes', 'record_grupo');

-- ---------------------------------------------------------------------------
-- 3) «Mes récord» con LA medición (versión viva de 20261108142000 + meses nuevos)
-- ---------------------------------------------------------------------------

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

comment on function private.grupo_estadisticas(uuid[], date, integer, boolean) is
  'Lo que lib/grupo-social/insignias.ts y logros.ts necesitan por atleta: semanas [{semana, planificadas, hechas, nados_hechos, segundos_hechos, meta_alcanzada}] (sin lesiones ni cifras del grupo), meses de toda su historia [{mes, segundos, planificadas, hechas, por_deporte}] con lo hecho de LA medición de las metas (private.grupo_mes_atleta: segundos = su Total; por_deporte = natacion/carrera km, ciclismo h, fuerza sesiones), records (distancia por deporte; desnivel_carrera/desnivel_ciclismo por salida; y los hechos de logros: tiempo_*, gran_fondo, brick, triatleta, alta, alba, noche, racha_dias, km_mes_*, desn_mes_*, aplausos_mes, comentarios_mes) de intervals.icu (sin Strava) y TrainingPeaks, sin contar dos veces la misma sesión (regla de emparejarTp) e insignias ya ganadas.';

revoke all on function private.grupo_estadisticas(uuid[], date, integer, boolean) from public;

-- ---------------------------------------------------------------------------
-- 4) Los hitos del mes (solo el cron, con el secreto grupo_cron)
-- ---------------------------------------------------------------------------

create or replace function public.grupo_metas_hitos(p_secreto text, p_mes date default null)
returns table (group_id uuid, mes date, athlete_id uuid, clave text, alcanzada boolean, record_batido boolean, aporto boolean)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
set statement_timeout = '120s'
as $$
#variable_conflict use_column
declare
  v_mes    date := date_trunc('month', coalesce(p_mes, private.grupo_hoy())::timestamp)::date;
  v_actual date := date_trunc('month', private.grupo_hoy()::timestamp)::date;
  v_g      uuid;
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  if v_mes > v_actual then
    raise exception 'grupo_social: mes_no_permitido' using errcode = '22023';
  end if;
  for v_g in
    select distinct m.group_id
      from public.athlete_group_members m
      join public.athletes a on a.id = m.athlete_id
     where a.is_active
  loop
    -- El mes en curso se abre aquí si nadie lo abrió (congela referencias y récord).
    -- Un mes pasado que nadie abrió no tuvo meta: no se abre a posteriori.
    if v_mes = v_actual then
      perform private.grupo_metas_abrir(v_g, v_mes);
    end if;
    if not exists (select 1 from public.grupo_metas_del_mes x where x.group_id = v_g and x.mes = v_mes) then
      continue;
    end if;
    return query
      with metas as (
        select k.clave, k.alcanzada, k.record_batido
          from private.grupo_metas_calculo(v_g, v_mes, null, true) k
         where k.modo <> 'sin_meta' and (k.alcanzada or k.record_batido)
      ),
      vis as (
        select coalesce(array_agg(x), '{}'::uuid[]) as ids from private.grupo_autores_visibles(v_g) x
      ),
      hecho as (
        select h.athlete_id, h.clave
          from vis, private.grupo_mes_atleta(vis.ids, v_mes, ((v_mes + interval '1 month')::date - 1)) h
      )
      select v_g, v_mes, a.aid, mt.clave, mt.alcanzada, mt.record_batido,
             exists (select 1 from hecho hh where hh.athlete_id = a.aid and hh.clave = mt.clave)
        from metas mt
       cross join vis
       cross join lateral unnest(vis.ids) as a(aid);
  end loop;
end;
$$;

comment on function public.grupo_metas_hitos(text, date) is
  'SOLO el cron (secreto grupo_cron). Por grupo, meta del mes (fuera las sin_meta) que se ALCANZÓ o cuyo récord se BATIÓ, y por atleta que hoy comparte sus entrenos (mayor de edad): aporto = tiene al menos una actividad ese mes en ese deporte (en total, en cualquiera). Sin cifras. Abre el mes en curso si no estaba abierto; un mes pasado sin abrir no devuelve nada. Lo usa lib/grupo-social/cron-insignias.ts: insignias meta_mes_*/record_grupo_* del mes cerrado y avisos push del mes en curso.';

-- ---------------------------------------------------------------------------
-- 5) Avisos de meta y récord: apuntarlos y devolver SOLO los nuevos
-- ---------------------------------------------------------------------------

create or replace function public.grupo_metas_avisos_marcar(p_secreto text, p_avisos jsonb)
returns table (athlete_id uuid, motivo text, item_id text)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  if jsonb_typeof(coalesce(p_avisos, '[]'::jsonb)) <> 'array' then
    raise exception 'grupo_social: avisos_no_validos' using errcode = '22023';
  end if;
  return query
    with entrada as (
      select (e ->> 'athlete_id')::uuid as aid, e ->> 'motivo' as motivo, e ->> 'item_id' as item_id
        from jsonb_array_elements(coalesce(p_avisos, '[]'::jsonb)) as e
       where e ->> 'motivo' in ('meta_mes', 'record_grupo')
         and coalesce(e ->> 'item_id', '') ~ '^[0-9a-f-]{36}:[0-9]{4}-[0-9]{2}:[a-z]+$'
    ),
    puestos as (
      insert into public.grupo_avisos_enviados (destinatario_athlete_id, motivo, item_tipo, item_id)
      select en.aid, en.motivo, 'grupo_meta', en.item_id
        from entrada en
        join public.athletes a on a.id = en.aid
      on conflict (destinatario_athlete_id, motivo, item_id) where motivo in ('meta_mes', 'record_grupo') do nothing
      returning grupo_avisos_enviados.destinatario_athlete_id, grupo_avisos_enviados.motivo, grupo_avisos_enviados.item_id
    )
    select * from puestos;
end;
$$;

comment on function public.grupo_metas_avisos_marcar(text, jsonb) is
  'SOLO el cron (secreto grupo_cron). Apunta en grupo_avisos_enviados los avisos de meta del mes / récord del grupo ([{athlete_id, motivo meta_mes|record_grupo, item_id «group_id:YYYY-MM:clave»}]) y devuelve SOLO los que no estaban: a esos se les envía el push. Uno por atleta, meta y mes.';

-- ---------------------------------------------------------------------------
-- 6) El historial de las metas (la hoja de detalle de Nexo)
-- ---------------------------------------------------------------------------

create or replace function public.grupo_metas_historial(p_meses integer default 6, p_group_id uuid default null)
returns table (
  mes           date,
  clave         text,
  unidad        text,
  modo          text,
  hecho         numeric,
  objetivo      numeric,
  record        numeric,
  alcanzada     boolean,
  record_batido boolean,
  mi_parte      numeric,
  participantes integer,
  abierta       boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v        record;
  v_actual date := date_trunc('month', private.grupo_hoy()::timestamp)::date;
  v_mes    date;
  i        integer;
begin
  select * into v from private.grupo_contexto(p_group_id);
  for i in 0 .. least(greatest(coalesce(p_meses, 6), 1), 12) - 1 loop
    v_mes := (v_actual - make_interval(months => i))::date;
    if exists (select 1 from public.grupo_metas_del_mes g where g.group_id = v.group_id and g.mes = v_mes) then
      return query
        select k.mes, k.clave, k.unidad, k.modo, k.hecho, k.objetivo, k.record, k.alcanzada, k.record_batido,
               k.mi_parte, k.participantes, true
          from private.grupo_metas_calculo(v.group_id, v_mes, v.athlete_id, v.es_entrenador) k;
    elsif v.athlete_id is not null then
      -- Un mes sin metas abiertas: solo lo propio (nada del grupo).
      return query
        select v_mes, h.clave,
               case h.clave when 'natacion' then 'km' when 'carrera' then 'km' when 'fuerza' then 'sesiones' else 'h' end,
               'auto'::text, null::numeric, null::numeric, null::numeric, false, false,
               round(h.valor, 1), null::integer, false
          from private.grupo_mes_atleta(array[v.athlete_id], v_mes, ((v_mes + interval '1 month')::date - 1)) h;
    end if;
  end loop;
end;
$$;

comment on function public.grupo_metas_historial(integer, uuid) is
  'ATLETA miembro (su grupo) o ENTRENADOR del grupo (p_group_id): las metas de los últimos p_meses meses (1-12, el actual incluido) que estén ABIERTAS, con la misma lectura que grupo_metas_mes (agregado con tope, cifras a NULL con menos de meta_minimo_participantes OTROS, mi_parte solo del que mira; abierta = true). De un mes sin metas abiertas, solo lo propio del atleta (abierta = false). No abre ningún mes.';

-- ---------------------------------------------------------------------------
-- 7) Permisos
-- ---------------------------------------------------------------------------

revoke all on function public.grupo_metas_hitos(text, date) from public;
revoke all on function public.grupo_metas_avisos_marcar(text, jsonb) from public;
revoke all on function public.grupo_metas_historial(integer, uuid) from public, anon;
-- El cron habla sin sesión (clave anon) y con el secreto, como grupo_otorgar_insignias.
grant execute on function public.grupo_metas_hitos(text, date) to anon, authenticated;
grant execute on function public.grupo_metas_avisos_marcar(text, jsonb) to anon, authenticated;
grant execute on function public.grupo_metas_historial(integer, uuid) to authenticated;
