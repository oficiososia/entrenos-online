-- El atleta no podia tocar ni un campo de su propia ficha.
--
-- `public.athletes` tiene hoy dos politicas: `athletes_owner` (ALL, para el
-- coach por `coach_id`) y `athletes_self_read` (SELECT, para el atleta por
-- `user_id`). No hay ninguna de UPDATE para el atleta, y en todo el repo de la
-- app del atleta no existe una sola escritura contra esta tabla.
--
-- El problema no es de comodidad: el MOTOR DE PERIODIZACION depende de campos
-- que solo el atleta conoce y que hoy nadie rellena desde su app.
--
--   * `weekly_hours_target` es el input numero uno del reparto de horas
--     (lib/periodization/seed-plan-volume-core.ts). Sin el, el sembrador asume
--     7 h/semana de principiante y emite el aviso `horas_asumidas`.
--   * `available_days` capa el numero de sesiones (dias x 2) y decide en que
--     dia cae cada entreno. Sin el asume los 7 dias, Y NO AVISA.
--   * `max_weekly_hours` es el techo duro que re-escala la semana de impacto.
--     Sin el no hay techo, Y TAMPOCO AVISA.
--
-- Las dos degradaciones mudas son las caras: el plan sale mal y nadie se entera.
--
--
-- POR QUE UNA FUNCION Y NO UN GRANT POR COLUMNA
--
-- La migracion 20260802140000 (strava_activities) acota la escritura con
-- `grant update (col, col, ...) to authenticated`, y ahi funciona porque el
-- atleta y el coach escriben LAS MISMAS cuatro columnas.
--
-- Aqui no vale: los `grant` son por ROL, y `authenticated` es el mismo rol para
-- los dos. Restringir las columnas al atleta se las restringiria tambien al
-- entrenador, y su formulario de ficha —que edita limitadores, notas, nivel y
-- veinte campos mas— dejaria de funcionar. Un grant no puede decir "estas para
-- uno y aquellas para el otro".
--
-- Asi que la separacion se hace donde SI se puede expresar: una funcion
-- SECURITY DEFINER que escribe exactamente siete columnas y solo en la fila del
-- que llama. Mismo patron que las RPC del webhook de Strava
-- (20260731120000_strava_webhook_rpcs.sql).
--
-- Lo que NO abre, y por que:
--   * `performance_limiter_swim/bike/run` — es un DIAGNOSTICO del entrenador
--     sobre donde pierde tiempo el atleta, no una preferencia suya. Y sesga el
--     reparto de horas.
--   * `current_fitness_level`, `recovery_cycle_weeks`, `modality` — del coach.
--   * `constraints_notes`, `coach_notes` — el producto ya los tiene marcados
--     como coach-only a proposito (ATHLETE_COACH_ONLY_FIELDS).
--   * `current_ctl` — no se pregunta: se deriva de Strava.
--   * `coach_id`, `user_id`, `is_active`, `is_test` — nadie los toca a mano.
--
--
-- Y LEVANTA EXCEPCION SI NO ACTUALIZA NADA
--
-- Cuando un UPDATE afecta a 0 filas, PostgREST responde 204 SIN error y el
-- cliente ve un exito que no ocurrio. Es el veneno que ya documenta la
-- migracion de Strava y que dejo 54 actividades sin TSS diciendo que todo habia
-- ido bien. Aqui se corta de raiz: si no hay fila del llamante, `raise`.

create or replace function public.athlete_update_own_profile(
  p_available_days        int[]   default null,
  p_weekly_hours_target   numeric default null,
  p_min_weekly_hours      numeric default null,
  p_max_weekly_hours      numeric default null,
  p_includes_gym          boolean default null,
  p_equipment_profile     jsonb   default null,
  p_body_weight_kg        numeric default null
)
returns public.athletes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fila public.athletes;
begin
  -- Rangos: no es paranoia de tipos, es que un 400 en horas semanales haria
  -- que el sembrador repartiera un disparate sin quejarse.
  if p_weekly_hours_target is not null
     and (p_weekly_hours_target < 0 or p_weekly_hours_target > 40) then
    raise exception 'Las horas semanales objetivo deben estar entre 0 y 40';
  end if;

  if p_min_weekly_hours is not null
     and (p_min_weekly_hours < 0 or p_min_weekly_hours > 40) then
    raise exception 'El minimo de horas debe estar entre 0 y 40';
  end if;

  if p_max_weekly_hours is not null
     and (p_max_weekly_hours < 0 or p_max_weekly_hours > 40) then
    raise exception 'El maximo de horas debe estar entre 0 y 40';
  end if;

  if p_min_weekly_hours is not null and p_max_weekly_hours is not null
     and p_min_weekly_hours > p_max_weekly_hours then
    raise exception 'El minimo de horas no puede superar al maximo';
  end if;

  if p_available_days is not null then
    if array_length(p_available_days, 1) is null then
      raise exception 'Hay que dejar al menos un dia disponible';
    end if;
    if exists (select 1 from unnest(p_available_days) d where d < 1 or d > 7) then
      raise exception 'Los dias disponibles van de 1 (lunes) a 7 (domingo)';
    end if;
  end if;

  if p_body_weight_kg is not null
     and (p_body_weight_kg < 25 or p_body_weight_kg > 250) then
    raise exception 'El peso debe estar entre 25 y 250 kg';
  end if;

  -- `coalesce` = solo se pisa lo que viene. Mandar un campo a null no lo borra:
  -- para eso haria falta un parametro aparte, y hoy el formulario no lo pide.
  update public.athletes a
     set available_days      = coalesce(p_available_days,      a.available_days),
         weekly_hours_target = coalesce(p_weekly_hours_target, a.weekly_hours_target),
         min_weekly_hours    = coalesce(p_min_weekly_hours,    a.min_weekly_hours),
         max_weekly_hours    = coalesce(p_max_weekly_hours,    a.max_weekly_hours),
         includes_gym        = coalesce(p_includes_gym,        a.includes_gym),
         equipment_profile   = coalesce(p_equipment_profile,   a.equipment_profile),
         body_weight_kg      = coalesce(p_body_weight_kg,      a.body_weight_kg)
   where a.user_id = (select auth.uid())
  returning a.* into v_fila;

  if not found then
    raise exception 'No hay ninguna ficha de atleta vinculada a este usuario'
      using errcode = '42501';
  end if;

  return v_fila;
end;
$$;

comment on function public.athlete_update_own_profile is
  'Autoservicio del ATLETA sobre su ficha. Escribe exactamente siete columnas '
  '—horas objetivo/minimo/maximo, dias disponibles, gimnasio, material y peso— '
  'y solo en la fila de quien llama. SECURITY DEFINER porque un grant por '
  'columna no puede separar al atleta del coach: comparten el rol '
  '`authenticated`. Levanta excepcion si no encuentra fila, para que un fallo '
  'de permisos no llegue al cliente como un 204 silencioso.';

revoke all on function public.athlete_update_own_profile from public;
grant execute on function public.athlete_update_own_profile to authenticated;

-- Y a `anon` por su nombre: Supabase le concede EXECUTE por DEFECTO sobre las
-- funciones nuevas de `public`, asi que el `revoke ... from public` de arriba
-- no le quita nada — tiene concesion propia. Comprobado tras aplicar: seguia
-- en `true` hasta este revoke.
--
-- Era inocuo (sin sesion `auth.uid()` es null, el update casa 0 filas y la
-- funcion levanta excepcion), pero una funcion de autoservicio del atleta no
-- tiene por que estar al alcance de quien no ha entrado.
revoke execute on function public.athlete_update_own_profile(
  int[], numeric, numeric, numeric, boolean, jsonb, numeric
) from anon;
