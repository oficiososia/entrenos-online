-- =============================================================================
-- Unificar conceptos · Notas del entrenador — `athletes.notes` se funde en `coach_notes`
-- =============================================================================
--
-- ⚠ APLICAR DESPUÉS DE DESPLEGAR entrenos-online con la rama
--   `unificar-conceptos`. El código desplegado hoy selecciona `athletes.notes`
--   (lista y ficha de atletas, IA de refinado y de metodología, tool
--   get_athlete_profile) y daría 42703. entrenos-atleta no lo lee ni lo
--   escribe (grep en sus dos ramas).
--   ORDEN: la ÚLTIMA de las tres que redefinen `upsert_athlete_field_atomic`
--   (después de 20261012200100 y 20261012200200: parte de su versión).
--
-- QUÉ
--   1. El texto de `notes` pasa a `coach_notes`: si `coach_notes` está vacío
--      lo ocupa tal cual; si no, se añade debajo con la marca «Notas antiguas:».
--   2. `upsert_athlete_field_atomic` deja de aceptar el campo.
--   3. drop column `athletes.notes`.
--
-- POR QUÉ
--   «UN concepto, UN sitio». Las notas privadas del entrenador sobre su atleta
--   son `coach_notes` (la tarjeta «Notas privadas del entrenador», lo que
--   leen el MCP y las IAs de refinado y metodología). `notes` era el campo
--   heredado: la ficha lo enseñaba como «Notas antiguas (solo lectura)» solo
--   si tenía algo, nadie podía escribirlo desde la interfaz, y aun así la tool
--   `get_athlete_profile` del copiloto leía ESE y no `coach_notes` — el
--   copiloto de chat no veía lo que el entrenador escribe hoy.
--
-- PRUEBA (2026-10-12, antes de aplicar): 1 atleta con texto en `notes`
--   (5edf55f9…, real, 66 caracteres) y `coach_notes` vacío → lo ocupa tal
--   cual. 0 filas de historial para el campo. Sin vistas dependientes; la
--   única función que la nombra es `upsert_athlete_field_atomic`.
--     select id, coach_notes is null from public.athletes
--     where nullif(btrim(notes), '') is not null;
--
-- IDEMPOTENTE: el paso 1 solo corre si la columna existe; drop `if exists`;
--   `create or replace function`.
--
-- CÓMO REVERTIR
--   alter table public.athletes add column notes text;
--   y la función de 20261012200200 (con la rama 'notes' del CASE). El texto
--   movido sigue en coach_notes; para devolverlo a `notes` hay que copiarlo a
--   mano (con un solo atleta afectado, es una línea).
-- =============================================================================

begin;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'athletes' and column_name = 'notes'
  ) then
    update public.athletes
    set coach_notes = case
      when nullif(btrim(coach_notes), '') is null then btrim(notes)
      else coach_notes || E'\n\nNotas antiguas: ' || btrim(notes)
    end
    where nullif(btrim(notes), '') is not null;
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

alter table public.athletes drop column if exists notes;

comment on column public.athletes.coach_notes is
  'Notas privadas del entrenador sobre su atleta (el atleta no las ve). Fuente única desde 20261012200400: absorbió athletes.notes, y las migraciones 200100/200200 dejaron aquí, como texto, lo que hubiera en current_fitness_level y constraints_notes.';

commit;
