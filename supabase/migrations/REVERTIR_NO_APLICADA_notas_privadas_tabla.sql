-- Deshace 20261227100000_notas_privadas_tabla.sql. SIN APLICAR.
--
-- ⚠ Solo con la versión de entrenos-online que lee `athletes.coach_notes` ya
--   desplegada otra vez. Si la 2 de 2 está aplicada, deshacer ANTES esa
--   (REVERTIR_NO_APLICADA_notas_privadas_vaciar_columna.sql): esta lo comprueba y
--   aborta si alguna nota de la tabla no está en la columna.

begin;
set local lock_timeout = '5s';

lock table public.athletes, public.athlete_coach_notes in share row exclusive mode;

do $$
declare
  v_faltan integer;
begin
  select count(*) into v_faltan
    from public.athlete_coach_notes n
    join public.athletes a on a.id = n.athlete_id
   where a.coach_notes is distinct from n.notes;
  if v_faltan > 0 then
    raise exception 'notas_privadas: % nota(s) no están en athletes.coach_notes; deshacer antes la 2 de 2', v_faltan;
  end if;
end $$;

drop trigger if exists trg_notas_privadas_de_columna_a_tabla on public.athletes;
drop table public.athlete_coach_notes;
drop function if exists private.fn_notas_privadas_de_columna_a_tabla();
drop function if exists private.fn_notas_privadas_de_tabla_a_columna();

-- La de 20261012500400, con su rama 'coach_notes'.
create or replace function public.upsert_athlete_field_atomic(
  p_athlete_id uuid,
  p_field_name text,
  p_new_value jsonb,
  p_updated_by uuid,
  p_updated_by_role text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
DECLARE
  v_old_value  jsonb;
  v_coach_id   uuid;
  v_user_id    uuid;
  v_caller     uuid := (select auth.uid());
  v_rows       integer;
BEGIN
  IF p_updated_by_role NOT IN ('coach', 'athlete') THEN
    RAISE EXCEPTION 'Invalid role: %', p_updated_by_role USING ERRCODE = '22023';
  END IF;

  -- AUTORIZACION EXPLICITA. Al ser SECURITY DEFINER, RLS ya no protege esta
  -- lectura ni el UPDATE: la comprobacion la hace la funcion.
  SELECT a.coach_id, a.user_id INTO v_coach_id, v_user_id
  FROM public.athletes a WHERE a.id = p_athlete_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Athlete % not found', p_athlete_id USING ERRCODE = 'P0002';
  END IF;

  IF v_caller IS NULL OR (v_caller <> v_coach_id AND v_caller IS DISTINCT FROM v_user_id) THEN
    RAISE EXCEPTION 'No autorizado sobre el atleta %', p_athlete_id USING ERRCODE = '42501';
  END IF;

  IF p_updated_by_role = 'coach' AND v_caller <> v_coach_id THEN
    RAISE EXCEPTION 'Rol declarado "coach" pero quien llama no es el entrenador del atleta'
      USING ERRCODE = '42501';
  END IF;
  IF p_updated_by_role = 'athlete' AND v_caller IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'Rol declarado "athlete" pero quien llama no es ese atleta'
      USING ERRCODE = '42501';
  END IF;

  -- Lista blanca POR ROL. Espejo de lib/athletes/editable-fields.ts.
  IF p_updated_by_role = 'athlete'
     AND p_field_name NOT IN (
       'modality', 'includes_gym', 'weekly_hours_target', 'min_weekly_hours',
       'max_weekly_hours', 'recovery_cycle_weeks',
       'available_days', 'birthdate'
     ) THEN
    RAISE EXCEPTION 'El atleta no puede editar el campo %', p_field_name USING ERRCODE = '42501';
  END IF;

  EXECUTE format('SELECT to_jsonb(%I) FROM public.athletes WHERE id = $1', p_field_name)
  INTO v_old_value
  USING p_athlete_id;

  CASE p_field_name
    WHEN 'modality' THEN
      UPDATE public.athletes SET modality = p_new_value #>> '{}' WHERE id = p_athlete_id;
    WHEN 'includes_gym' THEN
      UPDATE public.athletes SET includes_gym = (p_new_value)::boolean WHERE id = p_athlete_id;
    WHEN 'weekly_hours_target' THEN
      UPDATE public.athletes SET weekly_hours_target = (p_new_value)::numeric WHERE id = p_athlete_id;
    WHEN 'min_weekly_hours' THEN
      UPDATE public.athletes SET min_weekly_hours = (p_new_value)::numeric WHERE id = p_athlete_id;
    WHEN 'max_weekly_hours' THEN
      UPDATE public.athletes SET max_weekly_hours = (p_new_value)::numeric WHERE id = p_athlete_id;
    WHEN 'recovery_cycle_weeks' THEN
      UPDATE public.athletes SET recovery_cycle_weeks = (p_new_value)::smallint WHERE id = p_athlete_id;
    WHEN 'available_days' THEN
      UPDATE public.athletes
      SET available_days = ARRAY(SELECT (jsonb_array_elements_text(p_new_value))::smallint)
      WHERE id = p_athlete_id;
    WHEN 'birthdate' THEN
      UPDATE public.athletes SET birthdate = (p_new_value #>> '{}')::date WHERE id = p_athlete_id;
    WHEN 'coach_notes' THEN
      UPDATE public.athletes SET coach_notes = p_new_value #>> '{}' WHERE id = p_athlete_id;
    ELSE
      RAISE EXCEPTION 'Field % not editable', p_field_name USING ERRCODE = '22023';
  END CASE;

  -- Un UPDATE que no toca ninguna fila NO es un guardado.
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RAISE EXCEPTION 'El UPDATE de %.% no afecto a ninguna fila (atleta %)',
      'athletes', p_field_name, p_athlete_id USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.athlete_field_history (
    athlete_id, field_name, old_value, new_value, updated_by, updated_by_role
  ) VALUES (
    p_athlete_id, p_field_name, v_old_value, p_new_value, p_updated_by, p_updated_by_role
  );

  RETURN COALESCE(v_old_value, 'null'::jsonb);
END;
$function$;

comment on column public.athletes.coach_notes is
  'Notas privadas del entrenador sobre su atleta (el atleta no las ve). Fuente única desde 20261012500400: absorbió athletes.notes, y las migraciones 500100/500200 dejaron aquí, como texto, lo que hubiera en current_fitness_level y constraints_notes.';

commit;
