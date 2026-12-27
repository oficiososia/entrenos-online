-- El resultado de cada importación de intervals.icu, por atleta (27-dic-2026). NO APLICADA.
--
-- Deshacer: REVERTIR_NO_APLICADA_icu_estado_de_la_traida.sql.
-- Test: lib/intervals/estado-de-la-traida-migracion.test.ts (PGlite).
--
-- Por qué. Desde la 20261222100000 (21-dic) el cron no trae nada de quien no ha
-- dado su permiso, y acababa como si todo fuera bien: seis días sin una
-- actividad y nadie lo supo. El cron apunta aquí qué pasó con cada atleta y la
-- app del entrenador lo lee para avisarle (Inicio) y enseñárselo (Ajustes ›
-- Integraciones).
--
-- Qué hace:
--   1. `private.icu_traida_estado`: UNA fila por atleta, la última. Sin
--      actividades, sin tokens y sin datos de salud: un código y cuatro fechas.
--      Vive en `private` (fuera de la API), con RLS y sin políticas: solo se
--      entra por las funciones de abajo.
--   2. `icu_traida_estado_guardar` (secreto `icu_traida`): lo escribe el servidor.
--   3. `icu_traida_conocidas` (secreto `icu_traida`): de unos ids, los que ya
--      estaban. Sin esto, «importadas» contaba cada noche la semana entera.
--   4. `icu_estado_de_mis_atletas` (con sesión): lo de los atletas DE QUIEN
--      PREGUNTA (`coach_id = auth.uid()`), nunca los de otro entrenador, ni por
--      club ni por super admin.
--   5. Arregla `icu_traida_turno`: soltaba el turno con un DELETE sin WHERE, que
--      `safeupdate` (cargado en el rol de la API) rechaza: «DELETE requires a
--      WHERE clause», 21000, el 400 de cada madrugada. El turno se quedaba
--      tomado sus 15 minutos.
--
-- Sin aplicarla, la app funciona: avisa de quien no ha dado su permiso
-- (`icu_status`) y no sabe de los permisos rechazados ni de los fallos.

begin;

-- 1. La tabla ----------------------------------------------------------------

create table if not exists private.icu_traida_estado (
  athlete_id     uuid primary key references public.athletes(id) on delete cascade,
  resultado      text not null check (resultado in
                   ('importadas', 'nada_nuevo', 'sin_permiso', 'permiso_rechazado', 'error_proveedor', 'error_nexo')),
  comprobado_en  timestamptz not null default now(),
  desde          timestamptz not null default now(),
  funciona_desde timestamptz,
  ultima_ok_en   timestamptz
);

comment on table private.icu_traida_estado is
  'La última importación de intervals.icu de cada atleta. Solo por icu_traida_estado_guardar (servidor) e icu_estado_de_mis_atletas (su entrenador).';
comment on column private.icu_traida_estado.desde is
  'Desde cuándo está en esta situación. «importadas» y «nada_nuevo» son la misma (funciona), y los dos errores también.';
comment on column private.icu_traida_estado.funciona_desde is
  'Desde cuándo tiene un permiso que vale. Un fallo pasajero no la mueve; perder el permiso la borra.';

alter table private.icu_traida_estado enable row level security;
revoke all on table private.icu_traida_estado from public, anon, authenticated;

-- 2. Apuntar -----------------------------------------------------------------

create or replace function public.icu_traida_estado_guardar(
  p_secret text,
  p_athlete_id uuid,
  p_resultado text
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_ok boolean := p_resultado in ('importadas', 'nada_nuevo');
  v_sin_permiso boolean := p_resultado in ('sin_permiso', 'permiso_rechazado');
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  insert into private.icu_traida_estado as e
    (athlete_id, resultado, comprobado_en, desde, funciona_desde, ultima_ok_en)
  values (
    p_athlete_id, p_resultado, now(), now(),
    case when v_ok then now() end,
    case when v_ok then now() end
  )
  on conflict (athlete_id) do update set
    resultado = excluded.resultado,
    comprobado_en = excluded.comprobado_en,
    desde = case
      when e.resultado = excluded.resultado then e.desde
      when v_ok and e.resultado in ('importadas', 'nada_nuevo') then e.desde
      when p_resultado in ('error_proveedor', 'error_nexo') and e.resultado in ('error_proveedor', 'error_nexo') then e.desde
      else excluded.desde
    end,
    funciona_desde = case
      when v_sin_permiso then null
      when v_ok then coalesce(e.funciona_desde, excluded.funciona_desde)
      else e.funciona_desde
    end,
    ultima_ok_en = coalesce(excluded.ultima_ok_en, e.ultima_ok_en);
end;
$function$;

-- 3. Las que ya estaban ------------------------------------------------------

create or replace function public.icu_traida_conocidas(p_secret text, p_athlete_id uuid, p_ids text[])
returns text[]
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  return coalesce(
    (select array_agg(ia.id)
       from public.intervals_activities ia
      where ia.id = any (p_ids) and ia.athlete_id = p_athlete_id),
    '{}'::text[]
  );
end;
$function$;

-- 4. Lo que lee el entrenador ------------------------------------------------

create or replace function public.icu_estado_de_mis_atletas()
returns table (
  athlete_id uuid,
  tiene_permiso boolean,
  resultado text,
  comprobado_en timestamptz,
  desde timestamptz,
  funciona_desde timestamptz,
  ultima_ok_en timestamptz,
  ultima_actividad timestamptz
)
language sql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
  select a.id,
         nullif(btrim(c.access_token), '') is not null,
         e.resultado, e.comprobado_en, e.desde, e.funciona_desde, e.ultima_ok_en,
         u.start_date_local
    from public.athletes a
    left join public.intervals_icu_connections c on c.athlete_id = a.id
    -- Un rechazo de ANTES de volver a conectar ya no dice nada del permiso nuevo.
    left join private.icu_traida_estado e
      on e.athlete_id = a.id
     and (e.resultado <> 'permiso_rechazado' or e.comprobado_en >= c.connected_at)
    -- La última que llegó de intervals.icu: lo que el atleta sube a mano no cuenta.
    left join lateral (
      select ia.start_date_local
        from public.intervals_activities ia
       where ia.athlete_id = a.id
         and ia.source is distinct from 'NEXO_FIT'
       order by ia.start_date_local desc
       limit 1
    ) u on true
   where a.coach_id = (select auth.uid())
     and nullif(btrim(a.intervals_icu_athlete_id), '') is not null;
$function$;

-- 5. El turno del cron: el DELETE, con su WHERE ------------------------------

create or replace function public.icu_traida_turno(p_secret text, p_segundos integer, p_soltar boolean default false)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_ok boolean;
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  if p_soltar then
    -- `where id` (solo hay una fila, con id = true): sin WHERE, `safeupdate` lo rechaza.
    delete from private.icu_traida_turno where id;
    return true;
  end if;
  insert into private.icu_traida_turno (id, hasta, tomado_en)
  values (true, now() + make_interval(secs => greatest(p_segundos, 1)), now())
  on conflict (id) do update
     set hasta = excluded.hasta, tomado_en = excluded.tomado_en
   where private.icu_traida_turno.hasta < now()
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$function$;

-- Permisos -------------------------------------------------------------------
-- Las del servidor llegan como `anon` y se guardan con su secreto; la del
-- entrenador, solo con sesión.

revoke all on function public.icu_traida_estado_guardar(text, uuid, text) from public;
revoke all on function public.icu_traida_conocidas(text, uuid, text[]) from public;
revoke all on function public.icu_estado_de_mis_atletas() from public, anon;
grant execute on function public.icu_traida_estado_guardar(text, uuid, text) to anon, authenticated, service_role;
grant execute on function public.icu_traida_conocidas(text, uuid, text[]) to anon, authenticated, service_role;
grant execute on function public.icu_estado_de_mis_atletas() to authenticated;

commit;
