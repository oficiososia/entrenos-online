-- ============================================================================
-- Metas mensuales del grupo: RENDIMIENTO y LECTURA SIN ESCRITURA · 15-nov-2026
--
-- NO APLICADA: la pega el dueño en el editor de Supabase. Va DESPUÉS de
-- 20261108130000 (metas), 20261108150000 (metas con TrainingPeaks),
-- 20261109110000 (hitos e historial) y 20261109130000 (avisos de estado).
-- Mismos resultados que antes (probado en PGlite:
-- lib/grupo-social/migracion-metas-rendimiento.test.ts).
--
-- 1) POR QUÉ private.grupo_metas_calculo tardaba 5× (EXPLAIN ANALYZE, BUFFERS
--    en producción, grupo de 3 visibles, 15-nov): la función es SQL con
--    SECURITY DEFINER y SET search_path, así que NI ELLA NI
--    private.grupo_mes_atleta se «inlinean»; el planificador ve
--    grupo_mes_atleta como una caja de coste 10 y 1 fila, y la CTE «reales»
--    (usada una sola vez) se metía DENTRO del nested loop de las referencias:
--    grupo_mes_atleta se EJECUTABA 19 veces (loops=19, 51.600 búferes de
--    52.300; 350-490 ms). Y «mios» (lo propio del que mira) es un subplan por
--    meta: otra llamada por fila. Arreglo: CTE MATERIALIZED (se calculan UNA
--    vez) y UNA sola llamada a grupo_mes_atleta para los visibles y el que mira
--    (la medición es por atleta: añadir uno al array no cambia a los demás).
--    Cada llamada a grupo_mes_atleta cuesta ~2.000 búferes aunque no haya
--    datos (la función SQL se vuelve a planificar en cada llamada): de 19-24
--    llamadas a 1. Medido con la consulta en línea: 52.300 → 7.800 búferes con
--    dos llamadas; con una, ~5.700.
--    Igual en grupo_metas_detalle (grupo_participantes se reejecutaba por
--    meta) y en grupo_metas_hitos («hecho» era un subplan correlacionado por
--    atleta y meta).
--
-- 2) LA LECTURA YA NO ESCRIBE. grupo_metas_mes y grupo_metas_detalle llamaban
--    a grupo_metas_abrir (INSERT + cerrojo) en cada lectura. Ahora:
--    · private.grupo_metas_foto / private.grupo_metas_refs_foto devuelven LA
--      foto del mes: la congelada si el mes está abierto y, si no, la que se
--      congelaría ahora mismo (la misma fórmula: grupo_metas_record y
--      grupo_metas_refs_calculo). Las usan la lectura Y grupo_metas_abrir
--      (un concepto, un sitio).
--    · grupo_metas_mes, grupo_metas_detalle: STABLE y sin abrir (PostgREST las
--      corre en transacción de SOLO LECTURA). Si el mes no está abierto,
--      calculan sin escribir.
--    · public.grupo_metas_abrir_mes(secreto): NUEVA, la llama el cron diario
--      del grupo (/api/cron/grupo, 06:00 UTC) y abre el mes en curso de cada
--      grupo con atletas activos (idempotente). Hasta que pase el cron el día
--      1, la lectura enseña la foto «de ahora»; desde ahí, la congelada.
--    · Siguen abriendo (son escrituras o el propio cron): grupo_metas_ajustar,
--      grupo_metas_excluir, grupo_metas_hitos y grupo_metas_avisos_estado.
--    · grupo_metas_historial: el mes en curso sale siempre con la lectura del
--      grupo (antes dependía de que grupo_metas_mes lo hubiese abierto antes).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) La foto del mes: congelada si está abierto; si no, la de ahora
-- ---------------------------------------------------------------------------

create or replace function private.grupo_metas_foto(p_group_id uuid, p_mes date, p_ids uuid[])
returns table (clave text, unidad text, factor numeric, tope numeric, record_previo numeric, modo text, objetivo_manual numeric)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select g.clave, g.unidad, g.factor, g.tope, g.record_previo, g.modo, g.objetivo_manual
    from public.grupo_metas_del_mes g
   where g.group_id = p_group_id and g.mes = p_mes
  union all
  select c.clave,
         case c.clave when 'natacion' then 'km' when 'carrera' then 'km' when 'fuerza' then 'sesiones' else 'h' end,
         private.grupo_param('metas_factor'),
         private.grupo_param('metas_tope'),
         private.grupo_metas_record(p_ids, p_mes, c.clave),
         'auto'::text,
         null::numeric
    from unnest(array['total', 'natacion', 'ciclismo', 'carrera', 'fuerza']) as c(clave)
   where not exists (select 1 from public.grupo_metas_del_mes x where x.group_id = p_group_id and x.mes = p_mes);
$$;

comment on function private.grupo_metas_foto(uuid, date, uuid[]) is
  'Las metas de un mes de un grupo: las CONGELADAS (grupo_metas_del_mes) si el mes está abierto; si no, las que grupo_metas_abrir congelaría ahora (factor y tope de los parámetros, récord previo de grupo_metas_record con p_ids = los que comparten hoy, modo auto). Sin escribir nada.';

create or replace function private.grupo_metas_refs_foto(p_group_id uuid, p_mes date, p_ids uuid[])
returns table (clave text, athlete_id uuid, referencia numeric, excluida boolean)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select r.clave, r.athlete_id, r.referencia, r.excluida
    from private.grupo_metas_referencias r
   where r.group_id = p_group_id and r.mes = p_mes
  union all
  select r.clave, r.athlete_id, round(r.referencia, 3), false
    from private.grupo_metas_refs_calculo(p_ids, p_mes) r
   where not exists (select 1 from public.grupo_metas_del_mes x where x.group_id = p_group_id and x.mes = p_mes);
$$;

comment on function private.grupo_metas_refs_foto(uuid, date, uuid[]) is
  'Las referencias por atleta de un mes de un grupo: las CONGELADAS si el mes está abierto; si no, las que grupo_metas_abrir congelaría ahora (grupo_metas_refs_calculo de p_ids, redondeada a 3 decimales, nadie excluido). PRIVADA: nunca sale hacia otro atleta. Sin escribir nada.';

-- ---------------------------------------------------------------------------
-- 2) Abrir el mes: congela LA foto (idempotente, con cerrojo)
-- ---------------------------------------------------------------------------

create or replace function private.grupo_metas_abrir(p_group_id uuid, p_mes date)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_ids uuid[];
begin
  perform pg_advisory_xact_lock(hashtext('grupo_metas:' || p_group_id::text || ':' || p_mes::text));
  if exists (select 1 from public.grupo_metas_del_mes g where g.group_id = p_group_id and g.mes = p_mes) then
    return;
  end if;
  select coalesce(array_agg(x), '{}'::uuid[]) into v_ids from private.grupo_autores_visibles(p_group_id) x;
  -- UNA sentencia: las dos fotos se leen con la misma instantánea (el mes aún
  -- sin abrir, así que son las «de ahora») y la clave ajena de las referencias
  -- se comprueba al final, con las metas ya puestas.
  with metas as (
    insert into public.grupo_metas_del_mes (group_id, mes, clave, unidad, factor, tope, record_previo)
    select p_group_id, p_mes, f.clave, f.unidad, f.factor, f.tope, f.record_previo
      from private.grupo_metas_foto(p_group_id, p_mes, v_ids) f
    returning 1
  )
  insert into private.grupo_metas_referencias (group_id, mes, clave, athlete_id, referencia)
  select p_group_id, p_mes, r.clave, r.athlete_id, r.referencia
    from private.grupo_metas_refs_foto(p_group_id, p_mes, v_ids) r;
end;
$$;

comment on function private.grupo_metas_abrir(uuid, date) is
  'Abre el mes de un grupo si no está abierto: congela LA foto (private.grupo_metas_foto y grupo_metas_refs_foto: una fila por clave con los parámetros y el récord previo, y la referencia de cada atleta que comparte hoy). Idempotente y con cerrojo por grupo y mes. La llaman el cron (grupo_metas_abrir_mes, hitos, avisos) y las escrituras del entrenador; NUNCA una lectura.';

-- ---------------------------------------------------------------------------
-- 3) La lectura de las metas: CTE materializadas, una sola medición
-- ---------------------------------------------------------------------------

create or replace function private.grupo_metas_calculo(p_group_id uuid, p_mes date, p_viewer uuid, p_es_entrenador boolean)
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
  participantes integer
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with vis as materialized (
    select coalesce(array_agg(x), '{}'::uuid[]) as ids from private.grupo_autores_visibles(p_group_id) x
  ),
  metas as materialized (
    select f.* from vis, private.grupo_metas_foto(p_group_id, p_mes, vis.ids) f
  ),
  refs as materialized (
    select r.clave, r.athlete_id, r.referencia
      from vis, private.grupo_metas_refs_foto(p_group_id, p_mes, vis.ids) r
     where r.athlete_id = any (vis.ids) and not r.excluida and r.referencia > 0
  ),
  -- UNA medición para los visibles y el que mira (aunque él no comparta).
  medido as materialized (
    select h.athlete_id, h.clave, h.valor
      from vis, private.grupo_mes_atleta(
             case when p_viewer is null or p_viewer = any (vis.ids) then vis.ids else vis.ids || p_viewer end,
             p_mes, ((p_mes + interval '1 month')::date - 1)) h
  ),
  partes as (
    select r.clave, r.athlete_id, r.referencia, coalesce(re.valor, 0) as lo_real
      from refs r
      left join medido re on re.athlete_id = r.athlete_id and re.clave = r.clave
  ),
  agg as (
    select p.clave,
           sum(least(p.lo_real, g.tope * p.referencia)) as contado,
           sum(p.referencia) as suma_ref,
           count(*)::int as n,
           (count(*) filter (where p.athlete_id is distinct from p_viewer))::int as otros
      from partes p
      join metas g on g.clave = p.clave
     group by p.clave
  ),
  fin as (
    select p_mes as mes, g.clave, g.unidad, g.modo, a.contado, a.n, a.otros, g.record_previo,
           case when g.objetivo_manual is not null then g.objetivo_manual
                else a.suma_ref * g.factor * (case when g.modo = 'descarga' then private.grupo_param('metas_descarga') else 1 end)
           end as obj
      from metas g
      join agg a on a.clave = g.clave
     where (g.modo <> 'sin_meta' or p_es_entrenador)
  )
  select f.mes, f.clave, f.unidad, f.modo,
         case when p_es_entrenador or f.otros >= private.grupo_param('meta_minimo_participantes') then round(f.contado, 1) end,
         case when p_es_entrenador or f.otros >= private.grupo_param('meta_minimo_participantes') then round(f.obj, 1) end,
         case when p_es_entrenador or f.otros >= private.grupo_param('meta_minimo_participantes') then round(f.record_previo, 1) end,
         (f.obj > 0 and f.contado >= f.obj),
         (f.record_previo is not null and f.contado > f.record_previo),
         (select round(m.valor, 1) from medido m where p_viewer is not null and m.athlete_id = p_viewer and m.clave = f.clave),
         case when p_es_entrenador or f.otros >= private.grupo_param('meta_minimo_participantes') then f.n end
    from fin f
   order by array_position(array['total', 'natacion', 'ciclismo', 'carrera', 'fuerza'], f.clave);
$$;

comment on function private.grupo_metas_calculo(uuid, date, uuid, boolean) is
  'Las metas de un mes (de LA foto: congelada o, sin abrir, la de ahora; no escribe): hecho CONTADO (con tope por atleta) de quien comparte hoy y está en la foto, objetivo (Σ referencias × factor, o el manual del entrenador), récord previo, si se alcanzó y si se batió, y lo propio del que mira (real, sin tope). Con menos de meta_minimo_participantes OTROS con referencia, hecho/objetivo/récord/participantes van a NULL (solo queda si se alcanzó); el entrenador ve siempre. Sin ninguna cifra por atleta. Las metas en modo sin_meta solo las ve el entrenador. CTE materializadas: grupo_mes_atleta se ejecuta UNA vez.';

create or replace function public.grupo_metas_mes(p_mes date default null, p_group_id uuid default null)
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
  participantes integer
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v record;
  v_mes date := date_trunc('month', coalesce(p_mes, private.grupo_hoy())::timestamp)::date;
  v_actual date := date_trunc('month', private.grupo_hoy()::timestamp)::date;
begin
  select * into v from private.grupo_contexto(p_group_id);
  if not v.es_entrenador and v_mes not in (v_actual, (v_actual - interval '1 month')::date) then
    raise exception 'grupo_social: mes_no_permitido' using errcode = '22023';
  end if;
  if v_mes > v_actual then
    raise exception 'grupo_social: mes_no_permitido' using errcode = '22023';
  end if;
  return query select * from private.grupo_metas_calculo(v.group_id, v_mes, v.athlete_id, v.es_entrenador);
end;
$$;

comment on function public.grupo_metas_mes(date, uuid) is
  'ATLETA miembro (su grupo; mes actual o anterior, si no 22023 mes_no_permitido; lo ve aunque no consienta, como la meta común) o ENTRENADOR del grupo (p_group_id, cualquier mes hasta el actual). SOLO LEE: si el mes no está abierto calcula con la foto de ahora (lo abre el cron, grupo_metas_abrir_mes). Una fila por meta con el AGREGADO del grupo (ver private.grupo_metas_calculo). mi_parte solo para el atleta.';

create or replace function public.grupo_metas_detalle(p_group_id uuid, p_mes date default null)
returns table (athlete_id uuid, nombre text, clave text, referencia numeric, lo_real numeric, contado numeric, excluida boolean, comparte boolean)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v_mes date := date_trunc('month', coalesce(p_mes, private.grupo_hoy())::timestamp)::date;
begin
  if auth.uid() is null or not public.fn_grupo_del_entrenador(p_group_id) then
    raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
  end if;
  return query
    with part as materialized (
      select * from private.grupo_participantes(p_group_id)
    ),
    vis as materialized (
      select coalesce(array_agg(x), '{}'::uuid[]) as ids from private.grupo_autores_visibles(p_group_id) x
    ),
    metas as materialized (
      select f.* from vis, private.grupo_metas_foto(p_group_id, v_mes, vis.ids) f
    ),
    refs as materialized (
      select r.* from vis, private.grupo_metas_refs_foto(p_group_id, v_mes, vis.ids) r
    ),
    medido as materialized (
      select h.athlete_id, h.clave, h.valor
        from private.grupo_mes_atleta(array(select q.athlete_id from part q), v_mes, ((v_mes + interval '1 month')::date - 1)) h
    )
    select r.athlete_id, p.nombre, r.clave, round(r.referencia, 1),
           round(coalesce(h.valor, 0), 1),
           round(case when r.referencia > 0 and not r.excluida and p.comparte_entrenos and not p.es_menor
                      then least(coalesce(h.valor, 0), g.tope * r.referencia) else 0 end, 1),
           r.excluida,
           (p.comparte_entrenos and not p.es_menor)
      from refs r
      join metas g on g.clave = r.clave
      join part p on p.athlete_id = r.athlete_id
      left join medido h on h.athlete_id = r.athlete_id and h.clave = r.clave
     order by p.nombre, array_position(array['total', 'natacion', 'ciclismo', 'carrera', 'fuerza'], r.clave);
end;
$$;

comment on function public.grupo_metas_detalle(uuid, date) is
  'SOLO el entrenador del grupo: por atleta y meta, su referencia (congelada, o la de ahora si el mes no está abierto: SOLO LEE), lo hecho, lo contado (con tope), si está excluido y si hoy comparte. Es lo que él ya ve de sus atletas; nunca lo recibe otro atleta.';

-- ---------------------------------------------------------------------------
-- 4) El historial: el mes en curso, siempre con la lectura del grupo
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
    -- El mes en curso siempre tiene metas (lo abre el cron; hasta entonces, la foto de ahora).
    if v_mes = v_actual or exists (select 1 from public.grupo_metas_del_mes g where g.group_id = v.group_id and g.mes = v_mes) then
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
  'ATLETA miembro (su grupo) o ENTRENADOR del grupo (p_group_id): las metas de los últimos p_meses meses (1-12, el actual incluido): el mes en curso y los ABIERTOS, con la misma lectura que grupo_metas_mes (agregado con tope, cifras a NULL con menos de meta_minimo_participantes OTROS, mi_parte solo del que mira; abierta = true). De un mes pasado sin metas abiertas, solo lo propio del atleta (abierta = false). No abre ningún mes.';

-- ---------------------------------------------------------------------------
-- 5) Los hitos del cron: lo mismo, con la medición materializada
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
      with metas as materialized (
        select k.clave, k.alcanzada, k.record_batido
          from private.grupo_metas_calculo(v_g, v_mes, null, true) k
         where k.modo <> 'sin_meta' and (k.alcanzada or k.record_batido)
      ),
      vis as materialized (
        select coalesce(array_agg(x), '{}'::uuid[]) as ids from private.grupo_autores_visibles(v_g) x
      ),
      hecho as materialized (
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
-- 6) El cron abre el mes en curso (NUEVA)
-- ---------------------------------------------------------------------------

create or replace function public.grupo_metas_abrir_mes(p_secreto text)
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
set statement_timeout = '120s'
as $$
declare
  v_mes date := date_trunc('month', private.grupo_hoy()::timestamp)::date;
  v_g   uuid;
  v_n   integer := 0;
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  for v_g in
    select distinct m.group_id
      from public.athlete_group_members m
      join public.athletes a on a.id = m.athlete_id
     where a.is_active
  loop
    if not exists (select 1 from public.grupo_metas_del_mes x where x.group_id = v_g and x.mes = v_mes) then
      perform private.grupo_metas_abrir(v_g, v_mes);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

comment on function public.grupo_metas_abrir_mes(text) is
  'SOLO el cron (secreto grupo_cron): abre el mes EN CURSO (Europe/Madrid) de cada grupo con atletas activos que aún no lo tenga (grupo_metas_abrir: congela referencias y récord). Idempotente; devuelve cuántos grupos abrió en esta llamada. La llama /api/cron/grupo cada día: el día 1 congela la foto del mes; el resto de días no hace nada. Las lecturas nunca abren.';

-- ---------------------------------------------------------------------------
-- 7) Permisos
-- ---------------------------------------------------------------------------

revoke all on function private.grupo_metas_foto(uuid, date, uuid[]) from public;
revoke all on function private.grupo_metas_refs_foto(uuid, date, uuid[]) from public;
revoke all on function public.grupo_metas_abrir_mes(text) from public;
-- El cron habla sin sesión (clave anon) y con el secreto, como grupo_metas_hitos.
grant execute on function public.grupo_metas_abrir_mes(text) to anon, authenticated;
