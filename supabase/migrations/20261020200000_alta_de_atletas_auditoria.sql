-- =============================================================================
-- EL ALTA DE ATLETAS, ANTES DE ABRIRLA A ATLETAS REALES (20-oct-2026)
-- =============================================================================
--
-- POR QUÉ: la auditoría del alta por cuestionario (20261020120000, aplicada)
-- encontró lo que falta para dárselo a atletas reales: la prueba del
-- consentimiento no guardaba QUÉ texto se aceptó, el entrenador podía borrar
-- esa prueba (DELETE de la fila o de su invitación, en cascada), no podía
-- borrar los datos de salud de un alta ya resuelta, dos «Crear atleta» a la vez
-- creaban dos fichas, y el atleta podía pisar lo enviado recargando el enlace.
--
-- QUÉ HACE (sobre `altas_pendientes`):
--   1. Columnas nuevas: `consentimiento_version` (la versión del texto
--      aceptado, `CONSENTIMIENTO_VERSION` de `lib/altas/cuestionario.ts`),
--      `tutor_nombre` (quien acepta por un menor de 14), `reabierta` (el
--      entrenador deja al atleta reenviar), `reservada_en` (el cierre atómico
--      de «Crear atleta») y `datos_borrados_en`.
--   2. La PRUEBA DEL CONSENTIMIENTO NO SE BORRA: se quita el DELETE al
--      entrenador en las dos tablas (la invitación borraría el alta en
--      cascada). Lo que sí puede es VACIAR los datos de un alta resuelta con
--      `borrar_datos_alta(alta)`: `datos` queda `{}` y se conservan la fecha,
--      la versión del texto, el tutor y el estado.
--   3. `enviar_alta(código, datos, consentimiento, versión)`: la de 4
--      argumentos guarda la versión y el tutor, y NO pisa un alta ya enviada
--      ('ya_enviada') salvo que el entrenador la haya reabierto. La de 3
--      argumentos (la app del atleta anterior) deja de admitir altas:
--      devuelve 'version_no_valida' (no guardaba qué texto se aceptó).
--   4. `validar_codigo_alta` dice 'enviada' cuando ya hay un alta pendiente sin
--      reabrir: el enlace enseña «ya enviado», no un formulario vacío.
--   5. El entrenador puede tocar `reabierta` y `reservada_en`; el disparador
--      limpia ambas al resolver el alta.
--
-- QUÉ PASA SIN APLICARLA: la app del atleta nueva llama a `enviar_alta` con 4
-- argumentos, que no existe: el atleta ve «No se ha podido enviar». La bandeja
-- del entrenador lee columnas que no existen y avisa de que falta la migración.
--
-- APLICADA en producción el 20-oct-2026 (MCP; comprobado: permisos, CHECK y funciones). Sin `drop`; idempotente (lo prueba lib/altas/migracion-altas.test.ts).
--
-- VUELTA ATRÁS (a mano):
--   drop function if exists public.enviar_alta(text, jsonb, boolean, text);
--   drop function if exists public.borrar_datos_alta(uuid);
--   grant delete on public.altas_pendientes, public.alta_invitaciones to authenticated;
--   -- y volver a crear enviar_alta(3) y fn_estado_codigo_alta desde 20261020120000.
--   alter table public.altas_pendientes drop column if exists consentimiento_version,
--     drop column if exists tutor_nombre, drop column if exists reabierta,
--     drop column if exists reservada_en, drop column if exists datos_borrados_en;
-- =============================================================================

-- ── 1. Columnas ──────────────────────────────────────────────────────────────
alter table public.altas_pendientes
  add column if not exists consentimiento_version text,
  add column if not exists tutor_nombre text,
  add column if not exists reabierta boolean not null default false,
  add column if not exists reservada_en timestamptz,
  add column if not exists datos_borrados_en timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'altas_pendientes_tutor_largo') then
    alter table public.altas_pendientes
      add constraint altas_pendientes_tutor_largo check (tutor_nombre is null or char_length(tutor_nombre) <= 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'altas_pendientes_version_forma') then
    alter table public.altas_pendientes
      add constraint altas_pendientes_version_forma
      check (consentimiento_version is null or consentimiento_version ~ '^[a-z0-9.-]{1,40}$');
  end if;
end $$;

-- ── 2. La prueba del consentimiento no se borra ─────────────────────────────
revoke delete on public.altas_pendientes from authenticated;
revoke delete on public.alta_invitaciones from authenticated;
grant update (reabierta, reservada_en) on public.altas_pendientes to authenticated;

-- ── 3. Al resolver: fechas, la invitación usada, y fuera reserva y reapertura ─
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
    new.reservada_en := null;
    new.reabierta := false;
    -- Con la sesión del entrenador: la RLS de las invitaciones le deja tocar la suya.
    update public.alta_invitaciones set usada_en = coalesce(usada_en, now()) where id = new.invitacion_id;
  end if;
  return new;
end $$;

-- ── 4. El estado del código: también «ya enviada» ───────────────────────────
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
  select i.id, i.caduca_en, i.usada_en into v_inv from public.alta_invitaciones i where i.codigo = v_codigo;
  if not found then
    return 'no_existe';
  end if;
  if v_inv.usada_en is not null then
    return 'usada';
  end if;
  if exists (select 1 from public.altas_pendientes a
              where a.invitacion_id = v_inv.id and a.estado = 'pendiente' and not a.reabierta) then
    return 'enviada';
  end if;
  if v_inv.caduca_en <= now() then
    return 'caducada';
  end if;
  return 'vigente';
end $$;

revoke all on function public.fn_estado_codigo_alta(text) from public, anon, authenticated;

-- ── 5. Enviar, con la versión del texto aceptado ─────────────────────────────
create or replace function public.enviar_alta(p_codigo text, p_datos jsonb, p_consentimiento boolean, p_version text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codigo text := lower(btrim(coalesce(p_codigo, '')));
  v_estado text;
  v_inv record;
  v_previa record;
  v_tutor text;
begin
  v_estado := public.fn_estado_codigo_alta(v_codigo);
  if v_estado = 'enviada' then
    return 'ya_enviada';
  end if;
  if v_estado <> 'vigente' then
    return v_estado;
  end if;
  if p_version is null or p_version !~ '^[a-z0-9.-]{1,40}$' then
    return 'version_no_valida';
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
  if jsonb_typeof(p_datos -> 'first_name') is distinct from 'string'
     or jsonb_typeof(p_datos -> 'last_name') is distinct from 'string'
     or char_length(btrim(p_datos ->> 'first_name')) not between 1 and 80
     or char_length(btrim(p_datos ->> 'last_name')) not between 1 and 120 then
    return 'datos_no_validos';
  end if;
  v_tutor := nullif(btrim(coalesce(p_datos -> 'tutor' ->> 'nombre', '')), '');
  if v_tutor is not null and char_length(v_tutor) > 120 then
    return 'datos_no_validos';
  end if;

  -- Bloquea la invitación: dos envíos a la vez no crean dos altas.
  select i.id, i.coach_id into v_inv from public.alta_invitaciones i where i.codigo = v_codigo for update;

  select a.estado, a.reabierta into v_previa from public.altas_pendientes a where a.invitacion_id = v_inv.id;
  if found and v_previa.estado <> 'pendiente' then
    return 'usada';
  end if;
  if found and not v_previa.reabierta then
    return 'ya_enviada';
  end if;

  insert into public.altas_pendientes
    (invitacion_id, coach_id, datos, consentimiento_salud, consentimiento_salud_en, consentimiento_version, tutor_nombre)
  values (v_inv.id, v_inv.coach_id, p_datos, true, now(), p_version, v_tutor)
  on conflict (invitacion_id) do update
    set datos = excluded.datos,
        consentimiento_salud = true,
        consentimiento_salud_en = excluded.consentimiento_salud_en,
        consentimiento_version = excluded.consentimiento_version,
        tutor_nombre = excluded.tutor_nombre,
        reabierta = false,
        actualizada_en = now()
    where public.altas_pendientes.estado = 'pendiente';

  return 'enviada';
end $$;

-- La de 3 argumentos no guardaba qué texto se aceptó: deja de admitir altas.
create or replace function public.enviar_alta(p_codigo text, p_datos jsonb, p_consentimiento boolean)
returns text
language sql
security definer
set search_path = ''
as $$
  select 'version_no_valida'::text;
$$;

revoke all on function public.enviar_alta(text, jsonb, boolean, text) from public;
grant execute on function public.enviar_alta(text, jsonb, boolean, text) to anon, authenticated;

-- ── 6. Vaciar los datos de un alta resuelta (la prueba se queda) ─────────────
create or replace function public.borrar_datos_alta(p_alta uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estado text;
begin
  select a.estado into v_estado from public.altas_pendientes a
   where a.id = p_alta and a.coach_id = (select auth.uid());
  if not found then
    return 'no_existe';
  end if;
  if v_estado = 'pendiente' then
    return 'pendiente';
  end if;
  update public.altas_pendientes
     set datos = '{}'::jsonb, datos_borrados_en = coalesce(datos_borrados_en, now())
   where id = p_alta;
  return 'borrados';
end $$;

revoke all on function public.borrar_datos_alta(uuid) from public, anon;
grant execute on function public.borrar_datos_alta(uuid) to authenticated;
