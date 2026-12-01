-- ═══════════════════════════════════════════════════════════════════════════
-- LA PÁGINA PARA QUIEN TE ANIMA (F6 de PROPUESTA-MEJORAS-2026-11-30, 1-dic-2026)
-- Copia idéntica: docs/entregables/aplicar-en-supabase/45-animadores.sql (y supabase/migrations/20261201145000_animadores.sql)
--
-- El atleta de Nexo, con SU sesión, crea un enlace (sin cuenta, sin indexar) que
-- comparte con su familia y amigos: dónde y a qué hora verle. Solo sale de la
-- versión ENTREGADA (la fila de `informes_carrera` en `listo`: lo que aprobó su
-- entrenador) y solo lo que hace falta para animar:
--   · la carrera (nombre, fecha, ciudad, web oficial para el seguimiento en directo);
--   · SU salida (la hora de su oleada y su número; nunca la marca que la da);
--   · los pasos del plan aprobado (km y hora estimada, `cifras.plan.pasos`);
--   · la salida, la meta y los puntos de encuentro de la logística oficial, y los
--     hechos de «cómo llegar» (transporte, cortes) y del encuentro tras la meta.
-- NADA de salud, peso, tomas, cafeína, hidratos, ni el nombre del atleta.
--
-- Lo decide el atleta (opt-in), lo puede quitar cuando quiera y caduca solo el
-- D+2 de la carrera (a las 00:00 del día D+3, hora de Madrid). La base guarda
-- solo la HUELLA (sha256) de la ficha del enlace: la ficha en claro se devuelve
-- UNA vez al crearlo. Crear otro quita el anterior. Lo lee el servidor de Nexo
-- con el secreto `preparar_carrera` (como el enlace personal, migración 41).
--
-- Depende de la 24 (`informes_carrera`, `private.preparar_huella`,
-- `private.preparar_ficha`) y de `public.fn_mis_atletas_ids()` (la 8).
-- Se puede pegar dos veces: create … if not exists / create or replace, sin drops.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. La tabla ────────────────────────────────────────────────────────────

create table if not exists public.informes_carrera_animadores (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes_carrera(id) on delete cascade,
  -- El dueño (para la RLS): el atleta del informe. Se borra con su cuenta.
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  -- La huella de la ficha del enlace; nunca la ficha.
  huella text not null unique check (huella ~ '^[0-9a-f]{64}$'),
  creado_at timestamptz not null default now(),
  caduca_at timestamptz not null,
  quitado_at timestamptz,
  constraint informes_carrera_animadores_caduca_check check (caduca_at > creado_at)
);

comment on table public.informes_carrera_animadores is
  'La página para quien anima (F6, 1-dic-2026): enlaces que el atleta crea y quita. Solo la huella de la ficha; caduca el D+2. Se escribe solo por las RPC informe_carrera_animadores_*.';

-- Un enlace vivo por informe como mucho.
create unique index if not exists informes_carrera_animadores_vivo_idx
  on public.informes_carrera_animadores (informe_id) where quitado_at is null;
create index if not exists informes_carrera_animadores_athlete_idx
  on public.informes_carrera_animadores (athlete_id);

alter table public.informes_carrera_animadores enable row level security;

-- El atleta ve los suyos (sin la huella); nadie escribe por la tabla.
revoke all on table public.informes_carrera_animadores from public, anon, authenticated;
grant select (id, informe_id, athlete_id, creado_at, caduca_at, quitado_at) on table public.informes_carrera_animadores to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informes_carrera_animadores'
                  and policyname = 'informes_carrera_animadores_atleta_select') then
    create policy informes_carrera_animadores_atleta_select on public.informes_carrera_animadores
      for select to authenticated
      using (athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]));
  end if;
end $$;

-- ── 2. Cuándo deja de valer: a las 00:00 del D+3 (hora de Madrid) ──────────

create or replace function private.animadores_caduca(p_fecha date)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select ((p_fecha + 3)::timestamp at time zone 'Europe/Madrid');
$$;
revoke all on function private.animadores_caduca(date) from public, anon, authenticated;

-- ── 3. Crear (el atleta, con su sesión) ────────────────────────────────────
-- Resultado: {resultado: ok, ficha, caduca_at} | sin_entregar | sin_fecha |
-- pasada | demasiadas. Uno ajeno o inexistente: 42501 (no dice si existe).

create or replace function public.informe_carrera_animadores_crear(p_informe_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_athlete uuid;
  v_estado text;
  v_fecha date;
  v_plan jsonb;
  v_caduca timestamptz;
  v_hoy integer;
  v_ficha text;
begin
  if (select auth.uid()) is null then
    raise exception 'sin sesión' using errcode = '42501';
  end if;
  select i.athlete_id, i.estado, i.fecha_carrera, i.cifras -> 'plan'
    into v_athlete, v_estado, v_fecha, v_plan
    from public.informes_carrera i where i.id = p_informe_id;
  if not found or v_athlete is null or not (v_athlete = any (public.fn_mis_atletas_ids())) then
    raise exception 'no es tuyo' using errcode = '42501';
  end if;
  if v_estado <> 'listo' or v_plan is null or jsonb_typeof(v_plan) <> 'object' then
    return jsonb_build_object('resultado', 'sin_entregar');
  end if;
  if v_fecha is null then
    return jsonb_build_object('resultado', 'sin_fecha');
  end if;
  v_caduca := private.animadores_caduca(v_fecha);
  if v_caduca <= now() then
    return jsonb_build_object('resultado', 'pasada');
  end if;
  -- Como mucho 10 enlaces nuevos al día por informe (crear otro quita el anterior).
  select count(*) into v_hoy from public.informes_carrera_animadores a
   where a.informe_id = p_informe_id and a.creado_at > now() - interval '1 day';
  if v_hoy >= 10 then
    return jsonb_build_object('resultado', 'demasiadas');
  end if;
  update public.informes_carrera_animadores a set quitado_at = now()
   where a.informe_id = p_informe_id and a.quitado_at is null;
  v_ficha := private.preparar_ficha();
  insert into public.informes_carrera_animadores (informe_id, athlete_id, huella, caduca_at)
  values (p_informe_id, v_athlete, private.preparar_huella(v_ficha), v_caduca);
  -- Limpieza (RGPD 5.1.e): lo caducado o quitado hace más de 30 días no se guarda.
  delete from public.informes_carrera_animadores a
   where coalesce(a.quitado_at, a.caduca_at) < now() - interval '30 days';
  return jsonb_build_object('resultado', 'ok', 'ficha', v_ficha, 'caduca_at', v_caduca);
end $$;

comment on function public.informe_carrera_animadores_crear(uuid) is
  'La página para quien anima (F6): el atleta crea el enlace de SU informe entregado. Quita el anterior; devuelve la ficha en claro UNA vez; caduca el D+2.';
revoke all on function public.informe_carrera_animadores_crear(uuid) from public, anon;
grant execute on function public.informe_carrera_animadores_crear(uuid) to authenticated, service_role;

-- ── 4. Quitar (el atleta) ──────────────────────────────────────────────────

create or replace function public.informe_carrera_animadores_quitar(p_informe_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.informes_carrera i
     where i.id = p_informe_id and i.athlete_id = any (public.fn_mis_atletas_ids())
  ) then
    raise exception 'no es tuyo' using errcode = '42501';
  end if;
  update public.informes_carrera_animadores a set quitado_at = now()
   where a.informe_id = p_informe_id and a.quitado_at is null;
  return found;
end $$;

comment on function public.informe_carrera_animadores_quitar(uuid) is
  'La página para quien anima (F6): el atleta quita el enlace vivo de su informe; deja de funcionar al momento.';
revoke all on function public.informe_carrera_animadores_quitar(uuid) from public, anon;
grant execute on function public.informe_carrera_animadores_quitar(uuid) to authenticated, service_role;

-- ── 5. Ver (el servidor de Nexo, secreto `preparar_carrera`) ────────────────
-- null = ficha que no vale, quitada, caducada o informe sin entregar. Devuelve
-- SOLO lo que pinta la página (la minimización es aquí, no en la app).

create or replace function public.informe_carrera_animadores_ver(p_secreto text, p_ficha text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caduca timestamptz;
  v_fecha date;
  v_c jsonb;
  v_p jsonb;
  v_l jsonb;
  v_o jsonb;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select least(a.caduca_at, private.animadores_caduca(i.fecha_carrera)), i.fecha_carrera,
         i.entradas -> 'carrera', i.cifras -> 'plan'
    into v_caduca, v_fecha, v_c, v_p
    from public.informes_carrera_animadores a
    join public.informes_carrera i on i.id = a.informe_id
   where a.huella = private.preparar_huella(p_ficha)
     and a.quitado_at is null
     and i.estado = 'listo'
     and i.fecha_carrera is not null;
  if not found or v_caduca <= now() or v_p is null or jsonb_typeof(v_p) <> 'object' then
    return null;
  end if;
  v_c := case when jsonb_typeof(v_c) = 'object' then v_c else '{}'::jsonb end;
  v_l := case when jsonb_typeof(v_c -> 'logistica') = 'object' then v_c -> 'logistica' else '{}'::jsonb end;
  v_o := v_p -> 'salida' -> 'oleada';
  return jsonb_build_object(
    'carrera', jsonb_build_object(
      'clave', v_c -> 'clave', 'edicion', v_c -> 'edicion', 'nombre', v_c -> 'nombre',
      'fecha', coalesce(v_c -> 'fecha', to_jsonb(v_fecha)), 'ciudad', v_c -> 'ciudad',
      'distancia_oficial', v_c -> 'distancia_oficial', 'web_oficial', v_c -> 'web_oficial',
      'hora_salida', v_c -> 'hora_salida',
      'recorrido', jsonb_build_object(
        'bici', jsonb_build_object('distancia_m', v_c -> 'recorrido' -> 'bici' -> 'distancia_m'),
        'carrera', jsonb_build_object('distancia_m', v_c -> 'recorrido' -> 'carrera' -> 'distancia_m'))),
    'logistica', jsonb_build_object(
      'salida', v_l -> 'salida', 'meta', v_l -> 'meta', 'encuentro', v_l -> 'encuentro',
      'llegada', case when jsonb_typeof(v_l -> 'llegada' -> 'hechos') = 'array'
                      then jsonb_path_query_array(v_l -> 'llegada' -> 'hechos', '$[*] ? (@.tema == "transporte" || @.tema == "cortes")')
                      else '[]'::jsonb end,
      'tras_la_meta', case when jsonb_typeof(v_l -> 'tras_la_meta' -> 'hechos') = 'array'
                           then jsonb_path_query_array(v_l -> 'tras_la_meta' -> 'hechos', '$[*] ? (@.tema == "encuentro")')
                           else '[]'::jsonb end),
    'triatlon', coalesce(v_p -> 'triatlon', 'false'::jsonb),
    'salida', jsonb_build_object(
      'hora', v_p -> 'salida' -> 'hora', 'oficial', v_p -> 'salida' -> 'oficial',
      'oleada', case when jsonb_typeof(v_o) = 'object' then jsonb_build_object('n', v_o -> 'n', 'hora', v_o -> 'hora') end),
    'pasos', case when jsonb_typeof(v_p -> 'pasos') = 'array'
                  then (select coalesce(jsonb_agg(jsonb_build_object('km', x -> 'km', 'tipo', x -> 'tipo', 'tiempo_s', x -> 'tiempo_s', 'hora', x -> 'hora')), '[]'::jsonb)
                          from jsonb_array_elements(v_p -> 'pasos') x)
                  else '[]'::jsonb end,
    'fecha_carrera', v_fecha,
    'caduca_at', v_caduca);
end $$;

comment on function public.informe_carrera_animadores_ver(text, text) is
  'La página para quien anima (F6; servidor de Nexo, secreto preparar_carrera): lo mínimo de la versión entregada (carrera, su oleada, los pasos con su hora, salida, meta y encuentro). Sin salud, peso, tomas ni nombre. null si la ficha no vale, está quitada o caducada.';
revoke all on function public.informe_carrera_animadores_ver(text, text) from public;
grant execute on function public.informe_carrera_animadores_ver(text, text) to anon, authenticated, service_role;
