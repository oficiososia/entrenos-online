-- =============================================================================
-- EL GRUPO, SECCIÓN SOCIAL · arreglos del validador (2-nov-2026)
-- =============================================================================
--
-- Encima de 20261101160000_grupo_social.sql (YA APLICADA en producción; no se
-- edita) y de 20261102200000_grupo_mis_aplausos_y_comentarios.sql. SIN
-- APLICAR al escribirla: la aplica el dueño. IDEMPOTENTE (create or replace;
-- se puede pegar dos veces) y sin tocar tablas ni datos.
--
-- QUÉ CAMBIA
--   1. LAS INSIGNIAS NO MIRAN LESIONES (como la racha del ranking, que no puede
--      delatarlas). private.grupo_semanas ya no devuelve su columna de lesión
--      ni lee la tabla de lesiones: la sección social deja de tocar datos de
--      salud. Su tipo de vuelta cambia, así que se quita antes con su firma
--      EXACTA (`drop function if exists private.grupo_semanas(uuid[], date, date)`,
--      el ÚNICO drop: una función privada de esta sección; las que la llaman
--      son SQL/plpgsql sin dependencia registrada y la resuelven al ejecutarse).
--   2. «META DEL GRUPO» SIN CIFRAS DEL GRUPO. private.grupo_estadisticas (y con
--      ella grupo_estadisticas_para_insignias y
--      grupo_mis_estadisticas_para_insignias) devuelve cada semana como
--        {semana, planificadas, hechas, nados_hechos, segundos_hechos, meta_alcanzada}
--      — fuera la lesión, grupo_planificadas, grupo_hechas y meta_pct.
--      meta_alcanzada (solo el cron; el atleta recibe NULL) = el grupo llegó a
--      su meta común (la misma cuenta que grupo_meta_calculo) Y el atleta entra
--      en el agregado: mayor que COMPARTE SUS ENTRENOS. Quien no comparte no
--      gana «meta del grupo» (su esfuerzo no está en la meta).
--   3. grupo_quitar_aplauso comprueba la visibilidad del ítem igual que
--      grupo_aplaudir (private.grupo_acceso_item: 42501 no_visible /
--      sin_consentimiento; el entrenador, solo_atletas). Antes devolvía el
--      recuento de aplausos de CUALQUIER ítem cuyo id se conociera.
--   4. SECRETO PROPIO PARA NEXO: grupo_push. grupo_push_destinos_item y
--      grupo_push_soltar aceptan en su camino de servidor SOLO ese secreto (ya
--      no grupo_cron); el camino del entrenador con su JWT no cambia. Las del
--      cron (grupo_estadisticas_para_insignias, grupo_atletas_para_insignias,
--      grupo_otorgar_insignias, grupo_push_destinos_cron,
--      grupo_push_soltar_cron) siguen con grupo_cron. Así el servidor de Nexo
--      ya no tiene la llave que otorga insignias.
--
-- DESPUÉS DE APLICARLA, el dueño registra el secreto nuevo (el MISMO valor que
-- la variable GRUPO_PUSH_DB_SECRET del Vercel de NEXO, distinto del de
-- GRUPO_CRON_DB_SECRET):
--
--   insert into private.webhook_secrets (name, secret_sha256)
--   values ('grupo_push', extensions.digest('<el secreto>', 'sha256'))
--   on conflict (name) do update set secret_sha256 = excluded.secret_sha256, updated_at = now();
--
-- ORDEN: registrar el secreto y poner GRUPO_PUSH_DB_SECRET en Nexo (con su
-- código que lo use) ANTES o a la vez de aplicar esto: desde que se aplica,
-- Nexo con el valor de grupo_cron recibe `unauthorized` y no salen los avisos
-- de aplausos y comentarios (aplaudir y comentar siguen funcionando).
--
-- CÓMO REVERTIR: volver a pegar las funciones de 20261101160000 (sus
-- create or replace; private.grupo_semanas, tras quitar ésta con
-- drop function if exists private.grupo_semanas(uuid[], date, date)).
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1) Lo hecho por semana, SIN lesiones
-- ---------------------------------------------------------------------------

drop function if exists private.grupo_semanas(uuid[], date, date);

-- LA SEMANA de unos atletas: planificadas y hechas de su plan, nados hechos y
-- segundos hechos (private.grupo_hecho). Una fila por atleta y semana del
-- rango, aunque esté vacía (las rachas la necesitan). Sin lesiones.
create or replace function private.grupo_semanas(p_athlete_ids uuid[], p_desde date, p_hasta date)
returns table (
  athlete_id      uuid,
  semana          date,
  planificadas    integer,
  hechas          integer,
  nados_hechos    integer,
  segundos_hechos integer
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with lim as (
    select date_trunc('week', p_desde::timestamp)::date as l1,
           date_trunc('week', p_hasta::timestamp)::date as l2
  ),
  semanas as (
    select x.aid, gs::date as semana
      from lim
     cross join unnest(p_athlete_ids) as x(aid)
     cross join generate_series(lim.l1::timestamp, lim.l2::timestamp, interval '1 week') as gs
  ),
  plan as (
    select per.athlete_id as aid,
           date_trunc('week', wa.scheduled_date::timestamp)::date as semana,
           count(*)::int as planificadas,
           (count(*) filter (where wa.status = 'completed'))::int as hechas
      from lim, public.workout_assignments wa
      join public.microcycles mc on mc.id = wa.microcycle_id
      join public.mesocycles me on me.id = mc.mesocycle_id
      join public.periodizations per on per.id = me.periodization_id
     where per.athlete_id = any (p_athlete_ids)
       and wa.scheduled_date between lim.l1 and lim.l2 + 6
       and (wa.generated_status is null or wa.generated_status not in ('pending', 'rejected'))
     group by 1, 2
  ),
  hecho as (
    select h.athlete_id as aid,
           date_trunc('week', h.dia::timestamp)::date as semana,
           (count(*) filter (where h.item_tipo = 'sesion' and h.deporte = 'natacion'))::int as nados,
           coalesce(sum(h.segundos), 0)::int as segundos
      from lim, private.grupo_hecho(p_athlete_ids, lim.l1, lim.l2 + 6) h
     group by 1, 2
  )
  select s.aid,
         s.semana,
         coalesce(p.planificadas, 0),
         coalesce(p.hechas, 0),
         coalesce(h.nados, 0),
         coalesce(h.segundos, 0)
    from semanas s
    left join plan p on p.aid = s.aid and p.semana = s.semana
    left join hecho h on h.aid = s.aid and h.semana = s.semana;
$$;

comment on function private.grupo_semanas(uuid[], date, date) is
  'Por atleta y semana (lunes): planificadas y hechas de su plan, nados hechos y segundos hechos. Base de rankings, meta e insignias. NO mira lesiones (20261102210000): ni los rankings ni las insignias las usan.';

revoke all on function private.grupo_semanas(uuid[], date, date) from public;

-- ---------------------------------------------------------------------------
-- 2) Las estadísticas de las insignias: sin lesión ni cifras del grupo
-- ---------------------------------------------------------------------------
-- Una fila por atleta con jsonb ya agrupado (lib/grupo-social/insignias.ts).
-- p_con_grupo: si decide meta_alcanzada. SOLO el cron (con secreto) lo pide;
-- al atleta le llega NULL.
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
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object('clave', gi.clave, 'periodo', gi.periodo) order by gi.ganada_en)
             from public.grupo_insignias gi where gi.athlete_id = atl.id
         ), '[]'::jsonb)
    from atl;
$$;

comment on function private.grupo_estadisticas(uuid[], date, integer, boolean) is
  'Lo que lib/grupo-social/insignias.ts necesita por atleta: semanas [{semana, planificadas, hechas, nados_hechos, segundos_hechos, meta_alcanzada}] (meta_alcanzada solo si p_con_grupo, si no NULL: el grupo llegó a su meta común y el atleta comparte sus entrenos; sin cifras del grupo ni lesiones), meses de toda su historia (segundos, planificadas, hechas), récords de distancia (cada vez que superó su mejor marca en natación/carrera/ciclismo, de intervals.icu sin Strava) e insignias ya ganadas.';

revoke all on function private.grupo_estadisticas(uuid[], date, integer, boolean) from public;

comment on function public.grupo_estadisticas_para_insignias(text, date, integer, uuid[]) is
  'CRON con secreto grupo_cron (GRUPO_CRON_DB_SECRET). Por atleta (p_athlete_ids; el cron los pide en lotes con grupo_atletas_para_insignias; NULL = todos los miembros activos de algún grupo): semanas [{semana, planificadas, hechas, nados_hechos, segundos_hechos, meta_alcanzada}] (meta_alcanzada = el grupo llegó a su meta común y este atleta comparte sus entrenos; ni lesiones ni cifras del grupo), meses [{mes, segundos, planificadas, hechas}] de toda su historia, records [{deporte, dia, metros}] y ganadas [{clave, periodo}]. Entrada de evaluarInsignias (lib/grupo-social/insignias.ts).';

comment on function public.grupo_mis_estadisticas_para_insignias(date, integer) is
  'ATLETA. Lo mismo que grupo_estadisticas_para_insignias, SOLO de sus fichas y con meta_alcanzada a NULL (meta_del_grupo la decide solo el cron): para que Nexo enseñe al momento su progreso y las próximas. Sin lesiones. SOLO LECTURA: otorgar es del cron.';

-- ---------------------------------------------------------------------------
-- 3) Quitar un aplauso: solo de lo que ves (como aplaudir)
-- ---------------------------------------------------------------------------

create or replace function public.grupo_quitar_aplauso(p_item_tipo text, p_item_id text)
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  a record;
begin
  -- Lanza 42501 no_visible (o sin_consentimiento) como grupo_aplaudir: sin
  -- esto, cualquiera sacaba el recuento de aplausos de un ítem ajeno.
  select * into a from private.grupo_acceso_item(p_item_tipo, p_item_id);
  if a.es_entrenador or a.viewer is null then
    raise exception 'grupo_social: solo_atletas' using errcode = '42501';
  end if;
  delete from public.grupo_aplausos ga
   where ga.item_tipo = p_item_tipo and ga.item_id = p_item_id
     and ga.autor_athlete_id in (select x.id from public.athletes x where x.user_id = auth.uid());
  return private.grupo_n_aplausos(p_item_tipo, p_item_id, a.group_id);
end;
$$;

comment on function public.grupo_quitar_aplauso(text, text) is
  'ATLETA que ve el ítem (grupo_acceso_item, como grupo_aplaudir; si no, 42501 no_visible / sin_consentimiento; el entrenador, solo_atletas). Quita SU aplauso y devuelve cuántos ve el grupo.';

revoke all on function public.grupo_quitar_aplauso(text, text) from public, anon;
grant execute on function public.grupo_quitar_aplauso(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Avisos push del servidor de Nexo: SU secreto, grupo_push
-- ---------------------------------------------------------------------------
-- Mismo cuerpo que en 20261101160000 salvo el nombre del secreto del camino
-- (b). El camino del entrenador (sin secreto, con su JWT) no cambia.

create or replace function public.grupo_push_destinos_item(
  p_item_tipo     text,
  p_item_id       text,
  p_motivo        text,
  p_secreto       text default null,
  p_autor_user_id uuid default null
)
returns table (
  athlete_id    uuid,
  endpoint      text,
  p256dh        text,
  auth          text,
  autores       text[],
  total_autores integer,
  titulo_item   text
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v_it record;
  v_autor_user uuid;
  v_autor_atleta uuid;
  v_coment record;
  v_ventana interval;
  v_ultimo timestamptz;
  v_autores text[];
  v_total integer;
begin
  if p_motivo is null or p_motivo not in ('aplauso', 'comentario') then
    raise exception 'grupo_social: motivo_no_valido' using errcode = '22023';
  end if;

  if p_secreto is not null then
    -- (b) El servidor de Nexo: SU secreto (grupo_push) + quién aplaudió o comentó.
    perform private.assert_webhook_secret('grupo_push', p_secreto);
    if p_autor_user_id is null then
      raise exception 'grupo_social: sin_accion' using errcode = '42501';
    end if;
    select * into v_it from private.grupo_item_visible(p_item_tipo, p_item_id);
    v_autor_user := p_autor_user_id;
  else
    -- (a) El entrenador del grupo con su sesión. Un atleta con su JWT, nunca.
    if auth.uid() is null then
      raise exception 'grupo_social: sin_sesion' using errcode = '42501';
    end if;
    if not exists (select 1 from public.athlete_groups g where public.fn_grupo_del_entrenador(g.id)) then
      raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
    end if;
    select * into v_it from private.grupo_item_visible(p_item_tipo, p_item_id);
    if not public.fn_grupo_del_entrenador(v_it.group_id) then
      raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
    end if;
    v_autor_user := auth.uid();
  end if;

  -- Un aviso por destinatario a la vez.
  perform pg_advisory_xact_lock(hashtext('grupo_aviso:' || v_it.dueno::text));

  if p_motivo = 'aplauso' then
    select ga.autor_athlete_id into v_autor_atleta
      from public.grupo_aplausos ga
      join public.athletes au on au.id = ga.autor_athlete_id
     where ga.item_tipo = p_item_tipo and ga.item_id = p_item_id
       and ga.group_id = v_it.group_id
       and au.user_id = v_autor_user
       and ga.creado_en > now() - interval '10 minutes'
     order by ga.creado_en desc
     limit 1;
    if v_autor_atleta is null then
      raise exception 'grupo_social: sin_accion' using errcode = '42501';
    end if;
    v_ventana := make_interval(hours => private.grupo_param('ventana_aplausos_horas')::int);
    select max(e.enviado_en) into v_ultimo
      from public.grupo_avisos_enviados e
     where e.destinatario_athlete_id = v_it.dueno and e.motivo = 'aplauso';
    if v_ultimo is not null and v_ultimo > now() - v_ventana then
      return; -- ya se le avisó dentro de la ventana: este aplauso irá en el siguiente
    end if;
    select array_agg(x.nombre order by x.ultimo desc), count(*)::int
      into v_autores, v_total
      from (
        select ga.autor_athlete_id,
               max(ga.creado_en) as ultimo,
               private.grupo_nombre_visible(au.first_name, au.last_name) as nombre
          from public.grupo_aplausos ga
          join public.athletes au on au.id = ga.autor_athlete_id
         where ga.dueno_athlete_id = v_it.dueno
           and ga.group_id = v_it.group_id
           and ga.autor_athlete_id in (select private.grupo_autores_visibles(v_it.group_id))
           and ga.creado_en > greatest(coalesce(v_ultimo, now() - v_ventana), now() - interval '7 days')
         group by ga.autor_athlete_id, au.first_name, au.last_name
      ) x;
    v_autores := v_autores[1:3];
  else
    -- El último comentario de ese autor en el ítem (< 10 min); cada
    -- comentario pide destinos UNA vez (avisado_en).
    select gc.id, gc.autor_athlete_id, gc.avisado_en into v_coment
      from public.grupo_comentarios gc
     where gc.item_tipo = p_item_tipo and gc.item_id = p_item_id
       and gc.group_id = v_it.group_id
       and gc.autor_user_id = v_autor_user and gc.borrado_en is null
       and gc.creado_en > now() - interval '10 minutes'
     order by (gc.avisado_en is null) desc, gc.creado_en desc
     limit 1
     for update;
    if not found then
      raise exception 'grupo_social: sin_accion' using errcode = '42501';
    end if;
    if v_coment.avisado_en is not null then
      return;
    end if;
    update public.grupo_comentarios gc set avisado_en = now() where gc.id = v_coment.id;
    v_autor_atleta := v_coment.autor_athlete_id;
    -- Uno no se avisa a sí mismo.
    if v_autor_atleta = v_it.dueno then
      return;
    end if;
    -- Como mucho un aviso por autor y destinatario en ventana_comentarios_minutos.
    v_ventana := make_interval(mins => private.grupo_param('ventana_comentarios_minutos')::int);
    if exists (
      select 1 from public.grupo_avisos_enviados e
       where e.destinatario_athlete_id = v_it.dueno and e.motivo = 'comentario'
         and e.autor_user_id = v_autor_user
         and e.enviado_en > now() - v_ventana
    ) then
      return;
    end if;
    if v_autor_atleta is null then
      select array[coalesce(nullif(btrim(pr.display_name), ''), 'Tu entrenador')] into v_autores
        from public.profiles pr where pr.id = v_autor_user;
      v_autores := coalesce(v_autores, array['Tu entrenador']);
    else
      select array[private.grupo_nombre_visible(au.first_name, au.last_name)] into v_autores
        from public.athletes au where au.id = v_autor_atleta;
    end if;
    v_total := 1;
  end if;

  insert into public.grupo_avisos_enviados (destinatario_athlete_id, motivo, item_tipo, item_id, autor_user_id)
  values (v_it.dueno, p_motivo, p_item_tipo, p_item_id, v_autor_user);

  return query
    select s.athlete_id, s.endpoint, s.p256dh, s.auth, v_autores, coalesce(v_total, 0), v_it.titulo
      from public.push_subscriptions s
     where s.athlete_id = v_it.dueno;
end;
$$;

comment on function public.grupo_push_destinos_item(text, text, text, text, uuid) is
  'Los destinos Web Push del DUEÑO de un ítem del feed tras un aplauso o un comentario. DOS caminos: (a) el ENTRENADOR del grupo con su sesión (p_secreto NULL; autor = él; en la práctica, comentarios); (b) el SERVIDOR de Nexo con p_secreto = grupo_push (GRUPO_PUSH_DB_SECRET; NO el grupo_cron del cron) y p_autor_user_id = quien aplaudió o comentó. Un atleta con su JWT y sin secreto: 42501. Exige que el autor tenga ese aplauso o comentario en el ítem (este grupo, < 10 min). Devuelve las suscripciones + autores (hasta 3 nombres, el último primero), total_autores y titulo_item (el título del feed, leído aquí; insignia para una insignia). Aplausos agrupados por destinatario (ventana_aplausos_horas); comentarios: cada uno avisa UNA vez y como mucho uno por autor y destinatario en ventana_comentarios_minutos. Cero filas si no toca avisar. Uno no se avisa a sí mismo.';

revoke all on function public.grupo_push_destinos_item(text, text, text, text, uuid) from public, anon;
grant execute on function public.grupo_push_destinos_item(text, text, text, text, uuid) to authenticated;

create or replace function public.grupo_push_soltar(p_endpoint text, p_secreto text default null)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_athlete uuid;
begin
  if p_secreto is not null then
    perform private.assert_webhook_secret('grupo_push', p_secreto);
    delete from public.push_subscriptions s where s.endpoint = p_endpoint;
    return;
  end if;
  -- Sin secreto, solo un ENTRENADOR, y solo la de un miembro de su grupo.
  if auth.uid() is null
     or not exists (select 1 from public.athlete_groups g where public.fn_grupo_del_entrenador(g.id)) then
    raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
  end if;
  select s.athlete_id into v_athlete from public.push_subscriptions s where s.endpoint = p_endpoint;
  if v_athlete is null then
    return; -- ya no estaba
  end if;
  if not exists (
    select 1 from public.athlete_group_members m
     where m.athlete_id = v_athlete and public.fn_grupo_del_entrenador(m.group_id)
  ) then
    raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
  end if;
  delete from public.push_subscriptions s where s.endpoint = p_endpoint;
end;
$$;

comment on function public.grupo_push_soltar(text, text) is
  'Quita una suscripción caducada (el servicio de push respondió 404/410): el ENTRENADOR del grupo del dueño de la suscripción (sin secreto) o el servidor de Nexo con p_secreto = grupo_push (GRUPO_PUSH_DB_SECRET). Un atleta con su JWT: 42501. El cron usa grupo_push_soltar_cron (grupo_cron).';

revoke all on function public.grupo_push_soltar(text, text) from public, anon;
grant execute on function public.grupo_push_soltar(text, text) to authenticated;

commit;
