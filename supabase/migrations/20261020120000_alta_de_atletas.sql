-- =============================================================================
-- EL ALTA DE ATLETAS: INVITACIÓN CON CÓDIGO + BANDEJA DE ALTAS PENDIENTES (20-oct-2026)
-- =============================================================================
--
-- POR QUÉ: decisión del entrenador del 20-oct para empezar a importar atletas.
-- El atleta rellena un CUESTIONARIO DE ALTA en su app (entrenos-atleta,
-- `/alta/<código>`) sin tener cuenta todavía: el entrenador le pasa un enlace
-- con un código. Lo que rellena NO entra en `athletes`: cae en una BANDEJA de
-- altas pendientes que el entrenador verifica en su lista de atletas (`/athletes`, «Por verificar») y,
-- con «Crear atleta», se convierte en la ficha (athletes + umbrales + lesiones)
-- por los caminos de escritura que ya existen. Así nadie de fuera escribe en
-- la ficha y el entrenador ve todo antes de que exista.
--
-- QUÉ HACE:
--   1. `alta_invitaciones`: un código aleatorio por invitación (12 caracteres
--      hexadecimales, 48 bits), del entrenador que la crea, con grupo opcional
--      (el atleta entra en él al crearlo), caducidad (30 días por defecto) y
--      `usada_en`. Una invitación = UN alta: el atleta puede reenviar y
--      corregir mientras el alta esté pendiente; cuando el entrenador la crea
--      o la descarta, la invitación queda usada y el código muere.
--   2. `altas_pendientes`: el cuestionario (`datos jsonb`, el esquema de
--      `lib/altas/cuestionario.ts`, máx. 16 KB), el consentimiento de datos de
--      salud con su fecha (obligatorio), el estado pendiente/creado/descartado
--      y el `athlete_id` al crearlo.
--   3. RLS: cada entrenador solo ve y gestiona LO SUYO. El entrenador no
--      inserta altas (solo llegan por la función) y de un alta solo cambia el
--      estado y el atleta creado: lo que escribió el atleta no se toca.
--   4. Dos funciones SECURITY DEFINER concedidas a `anon` (el atleta no tiene
--      sesión): `validar_codigo_alta(codigo)` → 'vigente' | 'caducada' |
--      'usada' | 'no_existe', y `enviar_alta(codigo, datos, consentimiento)` →
--      'enviada' o el motivo del rechazo. No devuelven nada más: ni el
--      entrenador, ni el grupo, ni lo enviado antes.
--   5. Un disparador: cuando un alta deja de estar pendiente, su invitación
--      queda usada (en la misma transacción que el cambio de estado).
--
-- QUÉ PASA SIN APLICARLA: la app del atleta enseña «Este enlace no vale» en
-- `/alta/<código>` (la RPC no existe) y en `/athletes` no salen ni «Invitar»
-- ni «Por verificar». Nada más se rompe: ninguna otra pantalla lee estas tablas.
--
-- APLICADA en producción el 20-oct-2026 (MCP). Se escribe sin `drop` (el MCP de Supabase los rechaza) y es
-- idempotente: aplicarla dos veces no cambia nada (lo prueba
-- `lib/altas/migracion-altas.test.ts` sobre PGlite).
--
-- VUELTA ATRÁS (en el editor SQL, a mano):
--   drop function if exists public.enviar_alta(text, jsonb, boolean);
--   drop function if exists public.validar_codigo_alta(text);
--   drop table if exists public.altas_pendientes;
--   drop table if exists public.alta_invitaciones;
--   drop function if exists public.fn_alta_resuelta();
--   drop function if exists public.fn_estado_codigo_alta(text);
-- =============================================================================

-- ── 1. Invitaciones ──────────────────────────────────────────────────────────
create table if not exists public.alta_invitaciones (
  id uuid primary key default gen_random_uuid(),
  -- Los 12 primeros hexadecimales de un uuid v4 son aleatorios (la versión va en el 13.º).
  codigo text not null unique default lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  grupo_id uuid references public.athlete_groups(id) on delete set null,
  -- Para quién es (solo lo ve el entrenador, en su bandeja).
  para text,
  caduca_en timestamptz not null default (now() + interval '30 days'),
  usada_en timestamptz,
  creada_en timestamptz not null default now(),
  constraint alta_invitaciones_codigo_forma check (codigo ~ '^[a-z0-9]{8,32}$'),
  constraint alta_invitaciones_para_largo check (para is null or char_length(para) <= 80)
);

create index if not exists alta_invitaciones_coach_idx on public.alta_invitaciones (coach_id, creada_en desc);

-- ── 2. Altas pendientes ──────────────────────────────────────────────────────
create table if not exists public.altas_pendientes (
  id uuid primary key default gen_random_uuid(),
  invitacion_id uuid not null unique references public.alta_invitaciones(id) on delete cascade,
  coach_id uuid not null references auth.users(id) on delete cascade,
  datos jsonb not null,
  consentimiento_salud boolean not null,
  consentimiento_salud_en timestamptz not null,
  estado text not null default 'pendiente',
  athlete_id uuid references public.athletes(id) on delete set null,
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now(),
  resuelta_en timestamptz,
  constraint altas_pendientes_datos_forma check (jsonb_typeof(datos) = 'object' and octet_length(datos::text) <= 16384),
  constraint altas_pendientes_consentimiento check (consentimiento_salud),
  constraint altas_pendientes_estado check (estado in ('pendiente', 'creado', 'descartado'))
);

create index if not exists altas_pendientes_coach_idx on public.altas_pendientes (coach_id, estado, creada_en desc);

-- ── 3. RLS ───────────────────────────────────────────────────────────────────
alter table public.alta_invitaciones enable row level security;
alter table public.altas_pendientes enable row level security;

-- Nadie sin sesión toca las tablas: el atleta entra SOLO por las dos funciones.
revoke all on public.alta_invitaciones from anon;
revoke all on public.altas_pendientes from anon;
-- El entrenador no inserta altas ni reescribe lo que escribió el atleta.
revoke insert, update on public.altas_pendientes from authenticated;
grant select, delete on public.altas_pendientes to authenticated;
grant update (estado, athlete_id) on public.altas_pendientes to authenticated;
grant select, insert, update, delete on public.alta_invitaciones to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'alta_invitaciones'
                  and policyname = 'alta_invitaciones_coach_select') then
    create policy alta_invitaciones_coach_select on public.alta_invitaciones
      for select to authenticated using (coach_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'alta_invitaciones'
                  and policyname = 'alta_invitaciones_coach_insert') then
    create policy alta_invitaciones_coach_insert on public.alta_invitaciones
      for insert to authenticated with check (
        coach_id = (select auth.uid())
        and (grupo_id is null or exists (
          select 1 from public.athlete_groups g where g.id = grupo_id and g.coach_id = (select auth.uid())))
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'alta_invitaciones'
                  and policyname = 'alta_invitaciones_coach_update') then
    create policy alta_invitaciones_coach_update on public.alta_invitaciones
      for update to authenticated using (coach_id = (select auth.uid()))
      with check (
        coach_id = (select auth.uid())
        and (grupo_id is null or exists (
          select 1 from public.athlete_groups g where g.id = grupo_id and g.coach_id = (select auth.uid())))
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'alta_invitaciones'
                  and policyname = 'alta_invitaciones_coach_delete') then
    create policy alta_invitaciones_coach_delete on public.alta_invitaciones
      for delete to authenticated using (coach_id = (select auth.uid()));
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'altas_pendientes'
                  and policyname = 'altas_pendientes_coach_select') then
    create policy altas_pendientes_coach_select on public.altas_pendientes
      for select to authenticated using (coach_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'altas_pendientes'
                  and policyname = 'altas_pendientes_coach_update') then
    create policy altas_pendientes_coach_update on public.altas_pendientes
      for update to authenticated using (coach_id = (select auth.uid()))
      with check (
        coach_id = (select auth.uid())
        and (athlete_id is null or exists (
          select 1 from public.athletes a where a.id = athlete_id and a.coach_id = (select auth.uid())))
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'altas_pendientes'
                  and policyname = 'altas_pendientes_coach_delete') then
    create policy altas_pendientes_coach_delete on public.altas_pendientes
      for delete to authenticated using (coach_id = (select auth.uid()));
  end if;
end $$;

-- ── 4. Al resolver un alta: fechas, y la invitación queda usada ──────────────
create or replace function public.fn_alta_resuelta()
returns trigger
language plpgsql
as $$
begin
  -- Un alta resuelta no vuelve atrás ni cambia de desenlace.
  if old.estado <> 'pendiente' and new.estado is distinct from old.estado then
    raise exception 'alta ya resuelta (%)', old.estado using errcode = 'check_violation';
  end if;
  new.actualizada_en := now();
  if new.estado <> 'pendiente' and old.estado = 'pendiente' then
    new.resuelta_en := now();
    -- Con la sesión del entrenador: la RLS de las invitaciones le deja tocar la suya.
    update public.alta_invitaciones set usada_en = coalesce(usada_en, now()) where id = new.invitacion_id;
  end if;
  return new;
end $$;

create or replace trigger trg_alta_resuelta
  before update on public.altas_pendientes
  for each row execute function public.fn_alta_resuelta();

-- ── 5. Las dos puertas del atleta sin sesión ─────────────────────────────────

-- El estado de un código, sin decir de quién es. Interna (no se concede a nadie).
create or replace function public.fn_estado_codigo_alta(p_codigo text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_codigo text := lower(btrim(coalesce(p_codigo, '')));
  v_inv record;
begin
  if v_codigo !~ '^[a-z0-9]{8,32}$' then
    return 'no_existe';
  end if;
  select i.caduca_en, i.usada_en into v_inv from public.alta_invitaciones i where i.codigo = v_codigo;
  if not found then
    return 'no_existe';
  end if;
  if v_inv.usada_en is not null then
    return 'usada';
  end if;
  if v_inv.caduca_en <= now() then
    return 'caducada';
  end if;
  return 'vigente';
end $$;

revoke all on function public.fn_estado_codigo_alta(text) from public, anon, authenticated;

create or replace function public.validar_codigo_alta(p_codigo text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.fn_estado_codigo_alta(p_codigo);
$$;

create or replace function public.enviar_alta(p_codigo text, p_datos jsonb, p_consentimiento boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codigo text := lower(btrim(coalesce(p_codigo, '')));
  v_estado text;
  v_inv record;
  v_previa text;
begin
  v_estado := public.fn_estado_codigo_alta(v_codigo);
  if v_estado <> 'vigente' then
    return v_estado;
  end if;
  if not coalesce(p_consentimiento, false) then
    return 'sin_consentimiento';
  end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    return 'datos_no_validos';
  end if;
  if octet_length(p_datos::text) > 16384 then
    return 'demasiado_grande';
  end if;
  -- Lo mínimo para que la bandeja tenga a quién enseñar; la forma entera la
  -- valida el servidor de la app del atleta con el esquema compartido.
  if jsonb_typeof(p_datos -> 'first_name') is distinct from 'string'
     or jsonb_typeof(p_datos -> 'last_name') is distinct from 'string'
     or char_length(btrim(p_datos ->> 'first_name')) not between 1 and 80
     or char_length(btrim(p_datos ->> 'last_name')) not between 1 and 120 then
    return 'datos_no_validos';
  end if;

  -- Bloquea la invitación: dos envíos a la vez no crean dos altas.
  select i.id, i.coach_id into v_inv from public.alta_invitaciones i where i.codigo = v_codigo for update;

  select a.estado into v_previa from public.altas_pendientes a where a.invitacion_id = v_inv.id;
  if v_previa is not null and v_previa <> 'pendiente' then
    return 'usada';
  end if;

  insert into public.altas_pendientes (invitacion_id, coach_id, datos, consentimiento_salud, consentimiento_salud_en)
  values (v_inv.id, v_inv.coach_id, p_datos, true, now())
  on conflict (invitacion_id) do update
    set datos = excluded.datos,
        consentimiento_salud = true,
        consentimiento_salud_en = excluded.consentimiento_salud_en,
        actualizada_en = now()
    where public.altas_pendientes.estado = 'pendiente';

  return 'enviada';
end $$;

revoke all on function public.validar_codigo_alta(text) from public;
revoke all on function public.enviar_alta(text, jsonb, boolean) from public;
grant execute on function public.validar_codigo_alta(text) to anon, authenticated;
grant execute on function public.enviar_alta(text, jsonb, boolean) to anon, authenticated;
