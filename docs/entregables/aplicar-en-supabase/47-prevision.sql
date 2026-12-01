-- =============================================================================
-- 20261201220000 · PREPARAR CARRERA — LA PREVISIÓN DE D-2 (1-dic-2026).
--
-- Los informes se hacen semanas antes con el tiempo típico (o una previsión
-- temprana); a dos días de la carrera la previsión ya es fiable. Cada mañana
-- el cron (`app/api/cron/prevision-carrera`, `lib/preparacion-carrera/prevision/pasada.ts`)
-- pide la previsión hora a hora de la ventana de la persona (de su oleada a su
-- llegada), arma con el motor (sin IA, con la prosa aprobada) lo que cambiaría
-- y guarda UNA FOTO DE LA PREVISIÓN por expediente entregado: el tiempo, la
-- estructura que se mandaría y qué cambia (tiempo y consejos). NO toca lo
-- entregado: la persona no ve nada hasta que el entrenador la envía
-- (`prevision/servidor.ts`: con SU sesión abre una versión `regenerar`, la
-- guarda con la estructura de la foto, la aprueba y, en un atleta de Nexo, la
-- entrega). Una foto pendiente por expediente; la de ayer queda sustituida.
--
-- SIN APLICAR. SOLO CREA Y AÑADE (ni un `drop` ni un `delete`, tampoco dentro
-- de funciones): vale por el MCP de Supabase y se puede pegar dos veces. Va
-- DESPUÉS de la 30-34 (motor único: `private.informe_es_del_entrenador`,
-- `public.fn_informe_es_del_entrenador`). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/47-prevision.sql. Probada en PGlite:
-- lib/preparacion-carrera/prevision/migracion.test.ts.
--
-- ── LAS RPC ──────────────────────────────────────────────────────────────────
-- Errores «<rpc>: <motivo>» como el motor (42501 no_es_tuyo / secreto,
-- 22023 contenido_no_valido · valor_no_valido, 55000 no_listo · version_vieja ·
-- transicion_no_valida · version_no_valida).
--
--  informes_carrera_para_prevision(p_secreto, p_desde date, p_hasta date, p_limite int)
--      SECRETO (`preparar_carrera`). Los expedientes ENTREGADOS (`listo`, con
--      carrera del catálogo) cuya carrera cae entre p_desde y p_hasta, con lo
--      que hace falta para pedir la previsión y su ÚLTIMA foto (`ultima`:
--      id, estado, base_version, tipo, creada_at) para decidir si toca otra.
--  informe_prevision_guardar(p_secreto, p_informe_id, p_base_version, p_contenido jsonb) → uuid
--      SECRETO. p_base_version = la versión entregada con la que se comparó (si
--      ya no es la de la fila: version_vieja). p_contenido: { fecha_carrera,
--      dias_antes 0..2, clima {}, estructura {entradas, cifras, secciones, …},
--      cambios {}, conflictos [], resumen {}, tipo solo_tiempo|cambia_consejo|revisar,
--      consultado_at }. La pendiente anterior pasa a `sustituida` (y suelta su estructura).
--  informes_carrera_previsiones_caducar(p_secreto, p_hoy date) → integer
--      SECRETO. Las pendientes de carreras ya pasadas → `caducada` (sin estructura).
--  informe_prevision_decidir(p_id uuid, p_estado text, p_version_n integer default null) → boolean
--      ENTRENADOR dueño del expediente. pendiente → aprobada | en_revision | descartada;
--      en_revision → aprobada | descartada. aprobada y en_revision llevan la
--      versión que se abrió con ella (de ese expediente y posterior a la base).
--      Al decidir, la foto suelta su estructura (ya está en la versión): no
--      guarda dos copias de los datos de nadie.
--
-- RLS: la tabla, solo SELECT del entrenador dueño (`fn_informe_es_del_entrenador`);
-- nadie escribe con sesión: solo las RPC. El atleta y `anon`, nada.
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): quitar
-- las cuatro funciones y la tabla `informes_carrera_previsiones`.
-- =============================================================================

begin;

-- ── 1. La foto de la previsión ──────────────────────────────────────────────

create table if not exists public.informes_carrera_previsiones (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes_carrera(id) on delete cascade,
  -- La versión ENTREGADA con la que se comparó.
  base_version integer not null check (base_version between 1 and 1000),
  fecha_carrera date not null,
  dias_antes smallint not null check (dias_antes between 0 and 2),
  -- El tiempo nuevo (`ClimaDelInforme`, la forma que ya pintan el A4, Nexo y la guía).
  clima jsonb not null check (jsonb_typeof(clima) = 'object'),
  -- Lo que se mandaría (entradas, entradas_ia, cifras, secciones…). Vacío ({}) en cuanto se decide.
  estructura jsonb not null check (jsonb_typeof(estructura) = 'object' and octet_length(estructura::text) <= 400000),
  cambios jsonb not null default '{}'::jsonb check (jsonb_typeof(cambios) = 'object' and octet_length(cambios::text) <= 32000),
  conflictos jsonb not null default '[]'::jsonb check (jsonb_typeof(conflictos) = 'array'),
  -- Solo claves y números (G-01): el tiempo antes/ahora en su ventana y los consejos que cambian.
  resumen jsonb not null check (jsonb_typeof(resumen) = 'object' and octet_length(resumen::text) <= 32000),
  tipo text not null check (tipo in ('solo_tiempo', 'cambia_consejo', 'revisar')),
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'aprobada', 'en_revision', 'descartada', 'sustituida', 'caducada')),
  version_n integer check (version_n is null or version_n between 1 and 1000),
  consultado_at timestamptz,
  creada_at timestamptz not null default now(),
  decidida_at timestamptz,
  decidida_por uuid references public.profiles(id) on delete set null
);

comment on table public.informes_carrera_previsiones is
  'La previsión de D-2 de un expediente entregado (cron con secreto). La persona no la ve hasta que el entrenador la envía (informe_prevision_decidir + el ciclo del motor).';

create unique index if not exists informes_carrera_previsiones_una_pendiente
  on public.informes_carrera_previsiones (informe_id) where estado = 'pendiente';
create index if not exists informes_carrera_previsiones_por_informe
  on public.informes_carrera_previsiones (informe_id, creada_at desc);
create index if not exists informes_carrera_previsiones_pendientes
  on public.informes_carrera_previsiones (fecha_carrera) where estado = 'pendiente';

alter table public.informes_carrera_previsiones enable row level security;
revoke all on table public.informes_carrera_previsiones from public, anon, authenticated;
grant select on table public.informes_carrera_previsiones to authenticated;
grant all on table public.informes_carrera_previsiones to service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informes_carrera_previsiones'
                  and policyname = 'informes_carrera_previsiones_entrenador_select') then
    create policy informes_carrera_previsiones_entrenador_select on public.informes_carrera_previsiones
      for select to authenticated
      using ((select public.fn_informe_es_del_entrenador(informe_id)));
  end if;
end $$;

-- ── 2. Lo que toca mirar (cron) ─────────────────────────────────────────────

create or replace function public.informes_carrera_para_prevision(
  p_secreto text,
  p_desde date,
  p_hasta date,
  p_limite integer default 50
) returns table (
  id uuid,
  version integer,
  tipo text,
  athlete_id uuid,
  peticion_id uuid,
  catalogo_id uuid,
  fecha_carrera date,
  d7_modo text,
  version_borrador integer,
  entradas jsonb,
  ultima jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_webhook_secret('preparar_carrera', coalesce(p_secreto, ''));
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 7 then
    raise exception 'informes_carrera_para_prevision: valor_no_valido' using errcode = '22023';
  end if;
  return query
  with base as (
    select i.*,
           coalesce(i.fecha_carrera,
                    case when i.entradas->'carrera'->>'fecha' ~ '^\d{4}-\d{2}-\d{2}$'
                         then (i.entradas->'carrera'->>'fecha')::date end) as la_fecha
      from public.informes_carrera i
     where i.estado = 'listo' and i.catalogo_id is not null
  )
  select b.id, b.version, b.tipo, b.athlete_id, b.peticion_id, b.catalogo_id, b.la_fecha, b.d7_modo,
         b.version_borrador, b.entradas,
         (select jsonb_build_object('id', p.id, 'estado', p.estado, 'base_version', p.base_version,
                                    'tipo', p.tipo, 'creada_at', p.creada_at)
            from public.informes_carrera_previsiones p
           where p.informe_id = b.id
           order by p.creada_at desc, p.id
           limit 1)
    from base b
   where b.la_fecha between p_desde and p_hasta
   order by b.la_fecha, b.id
   limit least(greatest(coalesce(p_limite, 50), 1), 200);
end $$;

revoke all on function public.informes_carrera_para_prevision(text, date, date, integer) from public;
grant execute on function public.informes_carrera_para_prevision(text, date, date, integer) to anon, authenticated, service_role;

-- ── 3. Guardar la foto (cron) ───────────────────────────────────────────────

create or replace function public.informe_prevision_guardar(
  p_secreto text,
  p_informe_id uuid,
  p_base_version integer,
  p_contenido jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i public.informes_carrera%rowtype;
  v_id uuid;
  v_dias integer;
begin
  perform private.assert_webhook_secret('preparar_carrera', coalesce(p_secreto, ''));
  if p_contenido is null or jsonb_typeof(p_contenido) <> 'object'
     or jsonb_typeof(p_contenido->'clima') is distinct from 'object'
     or jsonb_typeof(p_contenido->'estructura') is distinct from 'object'
     or jsonb_typeof(p_contenido->'estructura'->'entradas') is distinct from 'object'
     or jsonb_typeof(p_contenido->'estructura'->'cifras') is distinct from 'object'
     or jsonb_typeof(p_contenido->'estructura'->'secciones') is distinct from 'array'
     or jsonb_typeof(p_contenido->'resumen') is distinct from 'object'
     or (p_contenido ? 'cambios' and jsonb_typeof(p_contenido->'cambios') <> 'object')
     or (p_contenido ? 'conflictos' and jsonb_typeof(p_contenido->'conflictos') <> 'array')
     or coalesce(p_contenido->>'tipo', '') not in ('solo_tiempo', 'cambia_consejo', 'revisar')
     or coalesce(p_contenido->>'fecha_carrera', '') !~ '^\d{4}-\d{2}-\d{2}$'
     or jsonb_typeof(p_contenido->'dias_antes') is distinct from 'number'
     or (p_contenido ? 'consultado_at' and jsonb_typeof(p_contenido->'consultado_at') not in ('string', 'null')) then
    raise exception 'informe_prevision_guardar: contenido_no_valido' using errcode = '22023';
  end if;
  v_dias := (p_contenido->>'dias_antes')::numeric::integer;
  if v_dias not between 0 and 2 then
    raise exception 'informe_prevision_guardar: contenido_no_valido' using errcode = '22023';
  end if;

  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  if not found or v_i.estado <> 'listo' then
    raise exception 'informe_prevision_guardar: no_listo' using errcode = '55000';
  end if;
  if v_i.version is distinct from p_base_version then
    raise exception 'informe_prevision_guardar: version_vieja' using errcode = '55000';
  end if;

  update public.informes_carrera_previsiones p
     set estado = 'sustituida', estructura = '{}'::jsonb, decidida_at = now()
   where p.informe_id = p_informe_id and p.estado = 'pendiente';

  insert into public.informes_carrera_previsiones
    (informe_id, base_version, fecha_carrera, dias_antes, clima, estructura, cambios, conflictos, resumen, tipo, consultado_at)
  values
    (p_informe_id, p_base_version, (p_contenido->>'fecha_carrera')::date, v_dias,
     p_contenido->'clima', p_contenido->'estructura',
     coalesce(p_contenido->'cambios', '{}'::jsonb), coalesce(p_contenido->'conflictos', '[]'::jsonb),
     p_contenido->'resumen', p_contenido->>'tipo',
     case when jsonb_typeof(p_contenido->'consultado_at') = 'string' then (p_contenido->>'consultado_at')::timestamptz end)
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.informe_prevision_guardar(text, uuid, integer, jsonb) from public;
grant execute on function public.informe_prevision_guardar(text, uuid, integer, jsonb) to anon, authenticated, service_role;

-- ── 4. Caducar las de carreras pasadas (cron) ───────────────────────────────

create or replace function public.informes_carrera_previsiones_caducar(p_secreto text, p_hoy date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  perform private.assert_webhook_secret('preparar_carrera', coalesce(p_secreto, ''));
  if p_hoy is null then
    raise exception 'informes_carrera_previsiones_caducar: valor_no_valido' using errcode = '22023';
  end if;
  update public.informes_carrera_previsiones p
     set estado = 'caducada', estructura = '{}'::jsonb, decidida_at = now()
   where p.estado = 'pendiente' and p.fecha_carrera < p_hoy;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.informes_carrera_previsiones_caducar(text, date) from public;
grant execute on function public.informes_carrera_previsiones_caducar(text, date) to anon, authenticated, service_role;

-- ── 5. Lo que decide el entrenador ──────────────────────────────────────────

create or replace function public.informe_prevision_decidir(
  p_id uuid,
  p_estado text,
  p_version_n integer default null
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.informes_carrera_previsiones%rowtype;
begin
  select * into v from public.informes_carrera_previsiones p where p.id = p_id for update;
  if not found or not private.informe_es_del_entrenador(v.informe_id) then
    raise exception 'informe_prevision_decidir: no_es_tuyo' using errcode = '42501';
  end if;
  if p_estado is null or p_estado not in ('aprobada', 'en_revision', 'descartada') then
    raise exception 'informe_prevision_decidir: valor_no_valido' using errcode = '22023';
  end if;
  if not (v.estado = 'pendiente' or (v.estado = 'en_revision' and p_estado in ('aprobada', 'descartada'))) then
    raise exception 'informe_prevision_decidir: transicion_no_valida' using errcode = '55000';
  end if;
  if p_estado in ('aprobada', 'en_revision') then
    if p_version_n is null or p_version_n <= v.base_version or not exists (
         select 1 from public.informes_carrera_versiones x
          where x.informe_id = v.informe_id and x.n = p_version_n) then
      raise exception 'informe_prevision_decidir: version_no_valida' using errcode = '55000';
    end if;
  end if;
  update public.informes_carrera_previsiones p
     set estado = p_estado,
         version_n = case when p_estado = 'descartada' then p.version_n else p_version_n end,
         estructura = '{}'::jsonb,
         decidida_at = now(),
         decidida_por = (select auth.uid())
   where p.id = p_id;
  return true;
end $$;

revoke all on function public.informe_prevision_decidir(uuid, text, integer) from public, anon;
grant execute on function public.informe_prevision_decidir(uuid, text, integer) to authenticated, service_role;

commit;
