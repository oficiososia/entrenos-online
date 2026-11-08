-- ============================================================================
-- Metas mensuales del grupo (fase 1) · spec
-- docs/specs/grupo-social/metas-mensuales/DISENO.md · 8-nov-2026
--
-- NO APLICADA: la pega el dueño en el editor de Supabase. Depende de
-- 20261101160000_grupo_social.sql (grupo_hecho, grupo_autores_visibles,
-- grupo_contexto, grupo_participantes, grupo_param, grupo_deporte_libre).
--
-- Qué hace
--   · Metas por deporte (natacion km, ciclismo h, carrera km, fuerza sesiones)
--     y Total en horas, por grupo y mes.
--   · UNA medición: private.grupo_mes_atleta (lo hecho por atleta, mes y
--     deporte, de private.grupo_hecho: sin Strava, solo lo compartible). Es la
--     que alimentará también el mes_record personal.
--   · Objetivo automático: Σ referencias × 1,05 (referencia = media de los 3
--     meses cerrados anteriores del atleta, recortada por lo planificado);
--     las referencias se CONGELAN al abrir el mes (primera lectura del mes: el
--     día 1 en cuanto alguien abre Nexo o el entrenador su panel). Récord =
--     mejor mes histórico con aportes con tope (130 % de la referencia) de los
--     miembros de hoy. Tope por atleta, mínimo meta_minimo_participantes
--     OTROS para enseñar cifras.
--   · El entrenador puede: cambiar el objetivo, marcar descarga (×0,75) o
--     «sin meta», y excluir a un atleta del mes EN SILENCIO.
--   · Nada de lesiones: la referencia sale del plan que el entrenador ya
--     adaptó; ninguna RPC devuelve algo por atleta a otro atleta.
-- Fase 2 (no aquí): insignias meta_mes_* / record_grupo_*, zonas.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) Parámetros (los mismos que lib/grupo-social/metas-mes.ts)
-- ---------------------------------------------------------------------------

insert into private.grupo_social_parametros (clave, valor, nota) values
  ('metas_factor',            1.05, 'metas mensuales: la meta es la suma de referencias × este factor'),
  ('metas_tope',              1.3,  'metas mensuales: lo que cuenta de cada atleta para la barra, como mucho tope × su referencia'),
  ('metas_meses_referencia',  3,    'metas mensuales: meses cerrados de los que sale la referencia de cada atleta'),
  ('metas_descarga',          0.75, 'metas mensuales: factor de la meta en un mes marcado como descarga por el entrenador'),
  ('metas_record_minimo_meses', 3,  'metas mensuales: meses con actividad del grupo que hacen falta para que haya récord')
on conflict (clave) do nothing;

-- ---------------------------------------------------------------------------
-- 2) Tablas
-- ---------------------------------------------------------------------------

create table if not exists public.grupo_metas_del_mes (
  group_id        uuid not null references public.athlete_groups(id) on delete cascade,
  mes             date not null check (mes = date_trunc('month', mes::timestamp)::date),
  clave           text not null check (clave in ('natacion', 'ciclismo', 'carrera', 'fuerza', 'total')),
  unidad          text not null check (unidad in ('km', 'h', 'sesiones')),
  factor          numeric not null,
  tope            numeric not null,
  record_previo   numeric,
  modo            text not null default 'auto' check (modo in ('auto', 'descarga', 'sin_meta')),
  objetivo_manual numeric check (objetivo_manual is null or objetivo_manual >= 0),
  fijado_por      uuid,
  creada_en       timestamptz not null default now(),
  primary key (group_id, mes, clave)
);

comment on table public.grupo_metas_del_mes is
  'La meta mensual de un grupo y deporte (clave natacion|ciclismo|carrera|fuerza|total): parámetros y récord CONGELADOS al abrir el mes, y lo que cambia el entrenador (modo, objetivo_manual). Se escribe SOLO con las RPC grupo_metas_*; sin policies: nadie la lee directamente.';
comment on column public.grupo_metas_del_mes.record_previo is
  'El mejor mes histórico del grupo (con tope por atleta) ANTES de abrir este mes; NULL si había menos de metas_record_minimo_meses meses con actividad.';

create table if not exists private.grupo_metas_referencias (
  group_id   uuid not null,
  mes        date not null,
  clave      text not null,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  referencia numeric not null check (referencia >= 0),
  excluida   boolean not null default false,
  primary key (group_id, mes, clave, athlete_id),
  foreign key (group_id, mes, clave) references public.grupo_metas_del_mes (group_id, mes, clave) on delete cascade
);

comment on table private.grupo_metas_referencias is
  'La referencia de cada atleta en cada meta del mes, congelada al abrirlo. PRIVADA: nunca sale hacia otro atleta (solo agregados). excluida = el entrenador lo saca de ese mes, en silencio.';

alter table public.grupo_metas_del_mes enable row level security;
alter table private.grupo_metas_referencias enable row level security;

-- ---------------------------------------------------------------------------
-- 3) La medición: lo hecho por atleta, mes y deporte
-- ---------------------------------------------------------------------------

-- natacion y carrera en km, ciclismo en horas, fuerza en sesiones y total en
-- horas (nado + bici + carrera + fuerza, tiempo hecho). Mes = primer día.
create or replace function private.grupo_mes_atleta(p_athlete_ids uuid[], p_desde date, p_hasta date)
returns table (athlete_id uuid, mes date, clave text, valor numeric)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with h as (
    select x.athlete_id, date_trunc('month', x.dia::timestamp)::date as mes, x.deporte, x.segundos, x.metros
      from private.grupo_hecho(p_athlete_ids, p_desde, p_hasta) x
     where x.deporte in ('natacion', 'ciclismo', 'carrera', 'gimnasio')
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
  'LA medición de lo hecho por atleta, mes (primer día) y clave: natacion/carrera en km, ciclismo y total en horas, fuerza en sesiones. Sale de private.grupo_hecho (sin Strava, sin paseos, sin duplicar sesión+actividad). Alimenta las metas del grupo y, en la siguiente fase, el mes_record personal.';

-- Lo planificado en el mes por atleta y clave, en la MISMA unidad. Solo hay
-- fila si el atleta tiene plan ese mes; plan NULL = sin dato en esa unidad
-- (p. ej. una sesión sin distancia): no recorta.
create or replace function private.grupo_metas_plan(p_athlete_ids uuid[], p_mes date)
returns table (athlete_id uuid, clave text, plan numeric)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with asign as (
    select per.athlete_id,
           coalesce(
             ds.code,
             db.code,
             case when wa.workout_id is null and wa.session_id is null
                  then private.grupo_deporte_libre(wa.custom_description) end
           ) as deporte,
           coalesce(wa.planned_duration_s, ws.total_duration_estimate_s, wb.target_duration_seconds) as seg,
           wa.planned_distance_m as m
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
       and wa.scheduled_date >= p_mes
       and wa.scheduled_date < (p_mes + interval '1 month')::date
       and (wa.generated_status is null or wa.generated_status not in ('pending', 'rejected'))
  ),
  por as (
    select a.athlete_id,
           nullif(sum(a.m) filter (where a.deporte = 'natacion'), 0) / 1000.0 as natacion,
           nullif(sum(a.m) filter (where a.deporte = 'carrera'), 0) / 1000.0 as carrera,
           nullif(sum(a.seg) filter (where a.deporte = 'ciclismo'), 0) / 3600.0 as ciclismo,
           (count(*) filter (where a.deporte = 'gimnasio'))::numeric as fuerza,
           nullif(sum(a.seg) filter (where a.deporte in ('natacion', 'ciclismo', 'carrera', 'gimnasio')), 0) / 3600.0 as total
      from asign a
     group by a.athlete_id
  )
  select p.athlete_id, v.clave, v.plan
    from por p
   cross join lateral (values
     ('natacion', p.natacion), ('carrera', p.carrera), ('ciclismo', p.ciclismo),
     ('fuerza', p.fuerza), ('total', p.total)
   ) as v(clave, plan);
$$;

comment on function private.grupo_metas_plan(uuid[], date) is
  'Lo planificado en el mes por atleta y clave (misma unidad que grupo_mes_atleta). Una fila por clave si el atleta tiene plan ese mes; plan NULL/0 = no recorta la referencia.';

-- La referencia de cada atleta: media de lo hecho en los metas_meses_referencia
-- meses cerrados anteriores, contando desde su primer mes con actividad
-- (los meses a cero DESPUÉS de empezar cuentan); el plan del mes la recorta si
-- es menor (el plan de un lesionado ya viene adaptado por el entrenador).
-- Sin datos en la ventana: 0 (no pesa ni suma ese mes; entra al siguiente).
create or replace function private.grupo_metas_refs_calculo(p_athlete_ids uuid[], p_mes date)
returns table (athlete_id uuid, clave text, referencia numeric)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with datos as (
    select m.*
      from private.grupo_mes_atleta(
             p_athlete_ids,
             (p_mes - make_interval(months => private.grupo_param('metas_meses_referencia')::int))::date,
             p_mes - 1
           ) m
  ),
  primero as (
    select d.athlete_id, min(d.mes) as primer from datos d where d.clave = 'total' and d.valor > 0 group by d.athlete_id
  ),
  meses as (
    select p.athlete_id,
           ((extract(year from p_mes) - extract(year from p.primer)) * 12
             + extract(month from p_mes) - extract(month from p.primer))::int as k
      from primero p
  ),
  claves as (
    select unnest(array['natacion', 'ciclismo', 'carrera', 'fuerza', 'total']) as clave
  ),
  base as (
    select a.aid as athlete_id, c.clave,
           case when me.k is null then 0
                else coalesce((select sum(d.valor) from datos d where d.athlete_id = a.aid and d.clave = c.clave and d.mes >= pr.primer), 0) / me.k
           end as media
      from unnest(p_athlete_ids) as a(aid)
     cross join claves c
      left join meses me on me.athlete_id = a.aid
      left join primero pr on pr.athlete_id = a.aid
  ),
  plan as (
    select * from private.grupo_metas_plan(p_athlete_ids, p_mes)
  )
  select b.athlete_id, b.clave,
         case when pl.plan is not null and pl.plan > 0 then least(b.media, pl.plan) else b.media end
    from base b
    left join plan pl on pl.athlete_id = b.athlete_id and pl.clave = b.clave;
$$;

comment on function private.grupo_metas_refs_calculo(uuid[], date) is
  'La referencia de cada atleta y clave para un mes: media de lo hecho en los meses cerrados anteriores desde su primer mes con actividad, recortada por lo planificado ese mes si es menor; 0 sin datos.';

-- El récord: el mejor mes histórico (antes de p_mes) de la suma de aportes con
-- tope de los atletas de p_athlete_ids; la referencia de cada mes es la misma
-- fórmula, sin el recorte por plan. NULL con menos de
-- metas_record_minimo_meses meses con actividad del grupo.
create or replace function private.grupo_metas_record(p_athlete_ids uuid[], p_mes date, p_clave text)
returns numeric
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with n as (
    select private.grupo_param('metas_meses_referencia')::int as meses,
           private.grupo_param('metas_tope') as tope
  ),
  serie as (
    select s.* from private.grupo_mes_atleta(p_athlete_ids, (p_mes - interval '48 months')::date, p_mes - 1) s
  ),
  meses_con_actividad as (
    select count(distinct s.mes) as n from serie s where s.clave = p_clave and s.valor > 0
  ),
  cand as (
    select a.aid as athlete_id, gs::date as mes
      from unnest(p_athlete_ids) as a(aid)
     cross join (select min(s.mes) as primer from serie s) pm
     cross join generate_series(pm.primer::timestamp, (p_mes - interval '1 month')::timestamp, interval '1 month') gs
     where pm.primer is not null
  ),
  calc as (
    select c.athlete_id, c.mes,
           coalesce((select s.valor from serie s where s.athlete_id = c.athlete_id and s.clave = p_clave and s.mes = c.mes), 0) as lo_real,
           (select min(s.mes) from serie s
             where s.athlete_id = c.athlete_id and s.clave = 'total' and s.valor > 0
               and s.mes >= (c.mes - make_interval(months => n.meses))::date and s.mes < c.mes) as primer
      from cand c, n
  ),
  con_ref as (
    select k.athlete_id, k.mes, k.lo_real,
           case when k.primer is null then 0
                else coalesce((select sum(s.valor) from serie s
                                where s.athlete_id = k.athlete_id and s.clave = p_clave
                                  and s.mes >= k.primer and s.mes < k.mes), 0)
                     / (((extract(year from k.mes) - extract(year from k.primer)) * 12
                          + extract(month from k.mes) - extract(month from k.primer))::numeric)
           end as ref
      from calc k
  ),
  por_mes as (
    select r.mes, sum(case when r.ref > 0 and r.lo_real > 0 then least(r.lo_real, n.tope * r.ref) else 0 end) as suma
      from con_ref r, n
     group by r.mes
  )
  select case when (select m.n from meses_con_actividad m) >= private.grupo_param('metas_record_minimo_meses')
              then nullif((select max(p.suma) from por_mes p), 0)
         end;
$$;

comment on function private.grupo_metas_record(uuid[], date, text) is
  'El récord del grupo en una clave: mejor mes histórico (anterior a p_mes) de la suma de aportes con tope (metas_tope × la referencia de ese mes) de los atletas dados. NULL con menos de metas_record_minimo_meses meses con actividad.';

-- ---------------------------------------------------------------------------
-- 4) Abrir el mes: congela referencias, parámetros y récord (idempotente)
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
  v_clave text;
begin
  perform pg_advisory_xact_lock(hashtext('grupo_metas:' || p_group_id::text || ':' || p_mes::text));
  if exists (select 1 from public.grupo_metas_del_mes g where g.group_id = p_group_id and g.mes = p_mes) then
    return;
  end if;
  select coalesce(array_agg(x), '{}'::uuid[]) into v_ids from private.grupo_autores_visibles(p_group_id) x;
  foreach v_clave in array array['total', 'natacion', 'ciclismo', 'carrera', 'fuerza'] loop
    insert into public.grupo_metas_del_mes (group_id, mes, clave, unidad, factor, tope, record_previo)
    values (
      p_group_id, p_mes, v_clave,
      case v_clave when 'natacion' then 'km' when 'carrera' then 'km' when 'fuerza' then 'sesiones' else 'h' end,
      private.grupo_param('metas_factor'),
      private.grupo_param('metas_tope'),
      private.grupo_metas_record(v_ids, p_mes, v_clave)
    );
  end loop;
  insert into private.grupo_metas_referencias (group_id, mes, clave, athlete_id, referencia)
  select p_group_id, p_mes, r.clave, r.athlete_id, round(r.referencia, 3)
    from private.grupo_metas_refs_calculo(v_ids, p_mes) r;
end;
$$;

comment on function private.grupo_metas_abrir(uuid, date) is
  'Abre el mes de un grupo si no está abierto: una fila por clave con los parámetros y el récord previo CONGELADOS, y la referencia de cada atleta que comparte hoy. Idempotente y con cerrojo por grupo y mes.';

-- ---------------------------------------------------------------------------
-- 5) Lectura de las metas (atleta y entrenador)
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
  with vis as (
    select coalesce(array_agg(x), '{}'::uuid[]) as ids from private.grupo_autores_visibles(p_group_id) x
  ),
  reales as (
    select h.athlete_id, h.clave, h.valor
      from vis, private.grupo_mes_atleta(vis.ids, p_mes, ((p_mes + interval '1 month')::date - 1)) h
  ),
  mios as (
    select h.clave, h.valor
      from private.grupo_mes_atleta(array[p_viewer], p_mes, ((p_mes + interval '1 month')::date - 1)) h
     where p_viewer is not null
  ),
  partes as (
    select r.clave, r.athlete_id, r.referencia, coalesce(re.valor, 0) as lo_real
      from private.grupo_metas_referencias r
      join vis on r.athlete_id = any (vis.ids)
      left join reales re on re.athlete_id = r.athlete_id and re.clave = r.clave
     where r.group_id = p_group_id and r.mes = p_mes
       and not r.excluida and r.referencia > 0
  ),
  agg as (
    select p.clave,
           sum(least(p.lo_real, g.tope * p.referencia)) as contado,
           sum(p.referencia) as suma_ref,
           count(*)::int as n,
           (count(*) filter (where p.athlete_id is distinct from p_viewer))::int as otros
      from partes p
      join public.grupo_metas_del_mes g on g.group_id = p_group_id and g.mes = p_mes and g.clave = p.clave
     group by p.clave
  ),
  fin as (
    select g.mes, g.clave, g.unidad, g.modo, a.contado, a.n, a.otros, g.record_previo,
           case when g.objetivo_manual is not null then g.objetivo_manual
                else a.suma_ref * g.factor * (case when g.modo = 'descarga' then private.grupo_param('metas_descarga') else 1 end)
           end as obj
      from public.grupo_metas_del_mes g
      join agg a on a.clave = g.clave
     where g.group_id = p_group_id and g.mes = p_mes and (g.modo <> 'sin_meta' or p_es_entrenador)
  )
  select f.mes, f.clave, f.unidad, f.modo,
         case when p_es_entrenador or f.otros >= private.grupo_param('meta_minimo_participantes') then round(f.contado, 1) end,
         case when p_es_entrenador or f.otros >= private.grupo_param('meta_minimo_participantes') then round(f.obj, 1) end,
         case when p_es_entrenador or f.otros >= private.grupo_param('meta_minimo_participantes') then round(f.record_previo, 1) end,
         (f.obj > 0 and f.contado >= f.obj),
         (f.record_previo is not null and f.contado > f.record_previo),
         (select round(m.valor, 1) from mios m where m.clave = f.clave),
         case when p_es_entrenador or f.otros >= private.grupo_param('meta_minimo_participantes') then f.n end
    from fin f
   order by array_position(array['total', 'natacion', 'ciclismo', 'carrera', 'fuerza'], f.clave);
$$;

comment on function private.grupo_metas_calculo(uuid, date, uuid, boolean) is
  'Las metas de un mes: hecho CONTADO (con tope por atleta) de quien comparte hoy y está en la foto del día 1, objetivo (Σ referencias × factor, o el manual del entrenador), récord previo, si se alcanzó y si se batió, y lo propio del que mira (real, sin tope). Con menos de meta_minimo_participantes OTROS con referencia, hecho/objetivo/récord/participantes van a NULL (solo queda si se alcanzó); el entrenador ve siempre. Sin ninguna cifra por atleta. Las metas en modo sin_meta solo las ve el entrenador (para poder reactivarlas).';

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
volatile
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
  perform private.grupo_metas_abrir(v.group_id, v_mes);
  return query select * from private.grupo_metas_calculo(v.group_id, v_mes, v.athlete_id, v.es_entrenador);
end;
$$;

comment on function public.grupo_metas_mes(date, uuid) is
  'ATLETA miembro (su grupo; mes actual o anterior, si no 22023 mes_no_permitido; lo ve aunque no consienta, como la meta común) o ENTRENADOR del grupo (p_group_id, cualquier mes hasta el actual). Abre el mes si hace falta (congela referencias) y devuelve una fila por meta con el AGREGADO del grupo (ver private.grupo_metas_calculo). mi_parte solo para el atleta.';

-- ---------------------------------------------------------------------------
-- 6) El entrenador: detalle por atleta, ajustar, excluir
-- ---------------------------------------------------------------------------

create or replace function public.grupo_metas_detalle(p_group_id uuid, p_mes date default null)
returns table (athlete_id uuid, nombre text, clave text, referencia numeric, lo_real numeric, contado numeric, excluida boolean, comparte boolean)
language plpgsql
volatile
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
  perform private.grupo_metas_abrir(p_group_id, v_mes);
  return query
    select r.athlete_id, p.nombre, r.clave, round(r.referencia, 1),
           round(coalesce(h.valor, 0), 1),
           round(case when r.referencia > 0 and not r.excluida and p.comparte_entrenos and not p.es_menor
                      then least(coalesce(h.valor, 0), g.tope * r.referencia) else 0 end, 1),
           r.excluida,
           (p.comparte_entrenos and not p.es_menor)
      from private.grupo_metas_referencias r
      join public.grupo_metas_del_mes g on g.group_id = r.group_id and g.mes = r.mes and g.clave = r.clave
      join private.grupo_participantes(p_group_id) p on p.athlete_id = r.athlete_id
      left join private.grupo_mes_atleta(array(select q.athlete_id from private.grupo_participantes(p_group_id) q), v_mes, ((v_mes + interval '1 month')::date - 1)) h
        on h.athlete_id = r.athlete_id and h.clave = r.clave
     where r.group_id = p_group_id and r.mes = v_mes
     order by p.nombre, array_position(array['total', 'natacion', 'ciclismo', 'carrera', 'fuerza'], r.clave);
end;
$$;

comment on function public.grupo_metas_detalle(uuid, date) is
  'SOLO el entrenador del grupo: por atleta y meta, su referencia congelada, lo hecho, lo contado (con tope), si está excluido y si hoy comparte. Es lo que él ya ve de sus atletas; nunca lo recibe otro atleta.';

create or replace function public.grupo_metas_ajustar(p_group_id uuid, p_mes date, p_clave text, p_modo text, p_objetivo numeric default null)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_mes date := date_trunc('month', coalesce(p_mes, private.grupo_hoy())::timestamp)::date;
begin
  if auth.uid() is null or not public.fn_grupo_del_entrenador(p_group_id) then
    raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
  end if;
  if p_modo not in ('auto', 'descarga', 'sin_meta') then
    raise exception 'grupo_social: modo_no_valido' using errcode = '22023';
  end if;
  if p_objetivo is not null and p_objetivo < 0 then
    raise exception 'grupo_social: objetivo_no_valido' using errcode = '22023';
  end if;
  perform private.grupo_metas_abrir(p_group_id, v_mes);
  update public.grupo_metas_del_mes g
     set modo = p_modo, objetivo_manual = p_objetivo, fijado_por = auth.uid()
   where g.group_id = p_group_id and g.mes = v_mes and (p_clave is null or g.clave = p_clave);
end;
$$;

comment on function public.grupo_metas_ajustar(uuid, date, text, text, numeric) is
  'SOLO el entrenador del grupo: modo del mes (auto | descarga | sin_meta) y objetivo manual (NULL = el automático) de una meta (p_clave) o de todas (p_clave NULL).';

create or replace function public.grupo_metas_excluir(p_group_id uuid, p_mes date, p_athlete_id uuid, p_excluir boolean)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_mes date := date_trunc('month', coalesce(p_mes, private.grupo_hoy())::timestamp)::date;
begin
  if auth.uid() is null or not public.fn_grupo_del_entrenador(p_group_id) then
    raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
  end if;
  perform private.grupo_metas_abrir(p_group_id, v_mes);
  update private.grupo_metas_referencias r
     set excluida = coalesce(p_excluir, true)
   where r.group_id = p_group_id and r.mes = v_mes and r.athlete_id = p_athlete_id;
end;
$$;

comment on function public.grupo_metas_excluir(uuid, date, uuid, boolean) is
  'SOLO el entrenador del grupo: saca (o devuelve) a un atleta de las metas de ese mes, en silencio: el atleta sigue viendo su parte y nada más.';

-- ---------------------------------------------------------------------------
-- 7) Permisos
-- ---------------------------------------------------------------------------

revoke all on function private.grupo_mes_atleta(uuid[], date, date) from public;
revoke all on function private.grupo_metas_plan(uuid[], date) from public;
revoke all on function private.grupo_metas_refs_calculo(uuid[], date) from public;
revoke all on function private.grupo_metas_record(uuid[], date, text) from public;
revoke all on function private.grupo_metas_abrir(uuid, date) from public;
revoke all on function private.grupo_metas_calculo(uuid, date, uuid, boolean) from public;

revoke all on function public.grupo_metas_mes(date, uuid) from public, anon;
revoke all on function public.grupo_metas_detalle(uuid, date) from public, anon;
revoke all on function public.grupo_metas_ajustar(uuid, date, text, text, numeric) from public, anon;
revoke all on function public.grupo_metas_excluir(uuid, date, uuid, boolean) from public, anon;
grant execute on function public.grupo_metas_mes(date, uuid) to authenticated;
grant execute on function public.grupo_metas_detalle(uuid, date) to authenticated;
grant execute on function public.grupo_metas_ajustar(uuid, date, text, text, numeric) to authenticated;
grant execute on function public.grupo_metas_excluir(uuid, date, uuid, boolean) to authenticated;
