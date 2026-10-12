-- =============================================================================
-- Unificar conceptos · Nivel — se retira `athletes.current_fitness_level`
-- =============================================================================
--
-- ⚠ APLICAR DESPUÉS DE DESPLEGAR entrenos-online con la rama
--   `unificar-conceptos`. El código desplegado hoy selecciona
--   `current_fitness_level` (ficha, Foto, copiloto de alta, /perfil) y daría
--   42703. entrenos-atleta no lo lee ni lo escribe (grep en sus dos ramas).
--   ORDEN con las otras migraciones de este lote: antes que 20261012200200 y
--   20261012200400, que vuelven a redefinir `upsert_athlete_field_atomic`
--   partiendo de esta versión.
--
-- QUÉ
--   1. Si algún atleta tuviera valor, se conserva como TEXTO al final de
--      `coach_notes` («Nivel de forma (ficha antigua): …»): weak/strong no se
--      traduce a un N1-N10 por disciplina sin inventar, así que no se mueve a
--      `athlete_discipline_levels`, se deja escrito para el entrenador.
--   2. `upsert_athlete_field_atomic` deja de aceptar el campo (lista blanca
--      del atleta y CASE), espejo de lib/athletes/editable-fields.ts.
--   3. drop column `athletes.current_fitness_level`.
--
-- POR QUÉ
--   «UN concepto, UN sitio». El NIVEL del atleta es el N1-N10 por disciplina
--   de `athlete_discipline_levels` (61 filas): lo leen el motor
--   (`resolveDisciplineLevels`, `resolveLevelN`) y la ficha. A su lado vivía
--   `current_fitness_level` (weak/strong): la ficha lo rotulaba «Nivel de
--   forma actual» con la ayuda «Afecta cuánta base extra se añade entre
--   carreras objetivo» —ningún cálculo lo leía, la promesa era falsa— y la
--   Foto lo pintaba como «Nivel», el mismo nombre que el N1-N10. Solo le
--   llegaba a un prompt. Ahora la Foto y el copiloto de alta pintan el N1-N10
--   por disciplina (lib/athletes/niveles-por-disciplina.ts).
--
-- PRUEBA (2026-10-12, antes de aplicar): 28 atletas, 0 con valor; 0 filas en
--   `athlete_field_history` para el campo. Sin vistas que dependan de la
--   columna (pg_depend). La única función que la nombra es
--   `upsert_athlete_field_atomic`, que se redefine aquí.
--     select count(*) from public.athletes where current_fitness_level is not null;
--
-- IDEMPOTENTE: el paso 1 solo corre si la columna existe; drop `if exists`;
--   `create or replace function`.
--
-- CÓMO REVERTIR
--   alter table public.athletes add column current_fitness_level text
--     check (current_fitness_level in ('weak','strong'));
--   y la versión anterior de la función: 20260815102608_athlete_self_write_
--   upsert_field.sql (con 'current_fitness_level' en la lista blanca del
--   atleta y en el CASE). Los textos movidos quedan en coach_notes.
-- =============================================================================

begin;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'athletes' and column_name = 'current_fitness_level'
  ) then
    update public.athletes
    set coach_notes = concat_ws(
      E'\n\n',
      nullif(btrim(coach_notes), ''),
      'Nivel de forma (ficha antigua): '
        || case current_fitness_level
             when 'weak' then 'principiante o sin historial reciente'
             when 'strong' then 'veterano con base sólida'
             else current_fitness_level
           end
    )
    where current_fitness_level is not null;
  end if;
end
$$;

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
    WHEN 'constraints_notes' THEN
      UPDATE public.athletes SET constraints_notes = p_new_value #>> '{}' WHERE id = p_athlete_id;
    WHEN 'notes' THEN
      UPDATE public.athletes SET notes = p_new_value #>> '{}' WHERE id = p_athlete_id;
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

alter table public.athletes drop column if exists current_fitness_level;

commit;
