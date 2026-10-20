-- =============================================================================
-- EL ALTA: ENLACE PARA COMPLETAR UNA FICHA Y ENLACE DE GRUPO (20-oct-2026)
-- =============================================================================
--
-- POR QUÉ: dos peticiones del entrenador del 20-oct.
--   · «Cuestionario que COMPLETA»: el flujo real es importar de TrainingPeaks
--     (la ficha nace con nombre, apellidos, email y su histórico) y luego dar
--     al atleta un enlace para rellenar lo que falta. El alta llega a «Por
--     verificar» como «completar a <atleta>» y al verificarla se vuelca en ESA
--     ficha sin crear otra y sin pisar lo que ya tenía.
--   · «Un enlace para el grupo»: muchos atletas con el mismo enlace; cada envío
--     es su propia alta, y al crearla el atleta entra en el grupo.
--
-- QUÉ HACE (sobre `alta_invitaciones`):
--   1. `tipo`: 'individual' (lo de hoy, un uso) · 'grupo' (reutilizable, con
--      `grupo_id`, `usos`, `usos_maximos` opcional, `revocada_en`) ·
--      'completar' (un uso, ligado a `athlete_id`, una ficha que ya existe).
--   2. EL ENLACE DE GRUPO NO SE GASTA: cada envío crea una invitación HIJA
--      individual (`padre_id`) y el alta cuelga de la hija. Así
--      `altas_pendientes.invitacion_id` sigue siendo UNIQUE (quitarla pediría
--      un `drop constraint`, que el MCP rechaza), cada alta tiene su propio
--      ciclo (crear o descartar usa la hija, no el enlace) y la prueba del
--      consentimiento de cada atleta queda aparte.
--   3. `fn_estado_codigo_alta` dice también 'revocada' y trata el de grupo:
--      vigente hasta revocarlo, caducar o llegar a `usos_maximos` ('usada').
--   4. `enviar_alta` (4 argumentos) crea la hija en un enlace de grupo y cuenta
--      el uso, todo bajo el bloqueo de la invitación.
--   5. `datos_para_completar(código)` (anon): nombre, apellidos y email de la
--      ficha, SOLO para un enlace 'completar' vigente. Nada más.
--   6. RLS: una política RESTRICTIVA más en insert/update para que un enlace
--      'completar' solo apunte a un atleta del propio entrenador; y el
--      entrenador solo cambia de una invitación `para`, `caduca_en`,
--      `revocada_en`, `usos_maximos` y `usada_en` (esta, el disparador).
--
-- QUÉ PASA SIN APLICARLA: «Invitar» no puede crear enlaces de grupo ni para
-- completar (las columnas no existen) y lo dice; el enlace individual y todo
-- lo demás siguen como con 20261020200000.
--
-- APLICADA en producción el 20-oct-2026 (MCP; comprobado: permisos, CHECK y funciones). Sin `drop`; idempotente (lib/altas/migracion-altas.test.ts).
--
-- VUELTA ATRÁS (a mano):
--   drop function if exists public.datos_para_completar(text);
--   -- volver a crear fn_estado_codigo_alta y enviar_alta(4) desde 20261020200000.
--   drop policy if exists alta_invitaciones_completar_suyo on public.alta_invitaciones;
--   drop policy if exists alta_invitaciones_completar_suyo_upd on public.alta_invitaciones;
--   grant update on public.alta_invitaciones to authenticated;
--   alter table public.alta_invitaciones drop column if exists tipo, drop column if exists athlete_id,
--     drop column if exists padre_id, drop column if exists usos, drop column if exists usos_maximos,
--     drop column if exists revocada_en;
-- =============================================================================

-- ── 1. Columnas ──────────────────────────────────────────────────────────────
alter table public.alta_invitaciones
  add column if not exists tipo text not null default 'individual',
  add column if not exists athlete_id uuid references public.athletes(id) on delete set null,
  add column if not exists padre_id uuid references public.alta_invitaciones(id) on delete set null,
  add column if not exists usos integer not null default 0,
  add column if not exists usos_maximos integer,
  add column if not exists revocada_en timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'alta_invitaciones_tipo') then
    alter table public.alta_invitaciones
      add constraint alta_invitaciones_tipo check (tipo in ('individual', 'grupo', 'completar'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'alta_invitaciones_grupo_con_grupo') then
    alter table public.alta_invitaciones
      add constraint alta_invitaciones_grupo_con_grupo check (tipo <> 'grupo' or grupo_id is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'alta_invitaciones_usos_maximos') then
    alter table public.alta_invitaciones
      add constraint alta_invitaciones_usos_maximos check (usos_maximos is null or usos_maximos between 1 and 500);
  end if;
end $$;

create index if not exists alta_invitaciones_athlete_idx on public.alta_invitaciones (athlete_id) where athlete_id is not null;

-- ── 2. Permisos ──────────────────────────────────────────────────────────────
revoke update on public.alta_invitaciones from authenticated;
grant update (para, caduca_en, revocada_en, usos_maximos, usada_en) on public.alta_invitaciones to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'alta_invitaciones'
                  and policyname = 'alta_invitaciones_completar_suyo') then
    create policy alta_invitaciones_completar_suyo on public.alta_invitaciones
      as restrictive for insert to authenticated
      with check (athlete_id is null or exists (
        select 1 from public.athletes a where a.id = athlete_id and a.coach_id = (select auth.uid())));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'alta_invitaciones'
                  and policyname = 'alta_invitaciones_completar_suyo_upd') then
    create policy alta_invitaciones_completar_suyo_upd on public.alta_invitaciones
      as restrictive for update to authenticated
      using (true)
      with check (athlete_id is null or exists (
        select 1 from public.athletes a where a.id = athlete_id and a.coach_id = (select auth.uid())));
  end if;
end $$;

-- ── 3. El estado del código ──────────────────────────────────────────────────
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
  select i.id, i.tipo, i.caduca_en, i.usada_en, i.revocada_en, i.usos, i.usos_maximos, i.athlete_id
    into v_inv from public.alta_invitaciones i where i.codigo = v_codigo;
  if not found then
    return 'no_existe';
  end if;
  if v_inv.revocada_en is not null then
    return 'revocada';
  end if;
  if v_inv.tipo = 'completar' and v_inv.athlete_id is null then
    return 'no_existe';
  end if;
  if v_inv.tipo = 'grupo' then
    if v_inv.caduca_en <= now() then
      return 'caducada';
    end if;
    if v_inv.usos_maximos is not null and v_inv.usos >= v_inv.usos_maximos then
      return 'usada';
    end if;
    return 'vigente';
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

-- ── 4. Enviar: el enlace de grupo crea una hija por envío ────────────────────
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
  v_destino uuid;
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

  -- Bloquea la invitación: dos envíos a la vez no crean dos altas ni se saltan el límite.
  select i.id, i.coach_id, i.tipo, i.grupo_id, i.caduca_en, i.usos, i.usos_maximos
    into v_inv from public.alta_invitaciones i where i.codigo = v_codigo for update;

  if v_inv.tipo = 'grupo' then
    if v_inv.usos_maximos is not null and v_inv.usos >= v_inv.usos_maximos then
      return 'usada';
    end if;
    insert into public.alta_invitaciones (coach_id, grupo_id, caduca_en, tipo, padre_id)
    values (v_inv.coach_id, v_inv.grupo_id, v_inv.caduca_en, 'individual', v_inv.id)
    returning id into v_destino;
    update public.alta_invitaciones set usos = usos + 1 where id = v_inv.id;
  else
    v_destino := v_inv.id;
    select a.estado, a.reabierta into v_previa from public.altas_pendientes a where a.invitacion_id = v_destino;
    if found and v_previa.estado <> 'pendiente' then
      return 'usada';
    end if;
    if found and not v_previa.reabierta then
      return 'ya_enviada';
    end if;
  end if;

  insert into public.altas_pendientes
    (invitacion_id, coach_id, datos, consentimiento_salud, consentimiento_salud_en, consentimiento_version, tutor_nombre)
  values (v_destino, v_inv.coach_id, p_datos, true, now(), p_version, v_tutor)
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

revoke all on function public.enviar_alta(text, jsonb, boolean, text) from public;
grant execute on function public.enviar_alta(text, jsonb, boolean, text) to anon, authenticated;

-- ── 5. Lo que el enlace para completar enseña ya rellenado ───────────────────
create or replace function public.datos_para_completar(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_codigo text := lower(btrim(coalesce(p_codigo, '')));
  v_res jsonb;
begin
  if public.fn_estado_codigo_alta(v_codigo) <> 'vigente' then
    return null;
  end if;
  select jsonb_build_object('first_name', a.first_name, 'last_name', a.last_name, 'email', a.email)
    into v_res
    from public.alta_invitaciones i join public.athletes a on a.id = i.athlete_id
   where i.codigo = v_codigo and i.tipo = 'completar';
  return v_res;
end $$;

revoke all on function public.datos_para_completar(text) from public;
grant execute on function public.datos_para_completar(text) to anon, authenticated;
