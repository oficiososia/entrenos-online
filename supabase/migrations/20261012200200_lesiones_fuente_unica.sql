-- =============================================================================
-- Unificar conceptos · Lesiones — se retira `athletes.constraints_notes`
-- =============================================================================
--
-- ⚠ APLICAR DESPUÉS DE DESPLEGAR entrenos-online con la rama
--   `unificar-conceptos`. El código desplegado hoy selecciona y escribe
--   `constraints_notes` (ficha, alta, IA, MCP, copiloto de alta) y daría 42703.
--   entrenos-atleta no lo lee ni lo escribe (grep en sus dos ramas).
--   ORDEN: después de 20261012200100 (parte de su versión de
--   `upsert_athlete_field_atomic`) y antes de 20261012200400.
--
-- QUÉ
--   1. Si algún atleta tuviera texto, se conserva al final de `coach_notes`
--      («Restricciones (texto libre antiguo): …»). Un texto libre no se puede
--      convertir en una lesión estructurada (zona, estado, restricciones) sin
--      inventar, así que no se mete en `athlete_injuries`: queda escrito para
--      que el entrenador lo pase a la lista de lesiones si lo es.
--   2. `upsert_athlete_field_atomic` deja de aceptar el campo.
--   3. drop column `athletes.constraints_notes`.
--
-- POR QUÉ
--   «UN concepto, UN sitio». Las lesiones y lo que restringen viven en
--   `athlete_injuries` (zona, lado, estado, gravedad, notas y restricciones
--   compiladas): eso es lo que recorta el plan del motor (assign-catalog-
--   workouts, assign-strength-sessions) y lo que ve el atleta en su app. A su
--   lado, en la MISMA tarjeta «Lesiones y restricciones», había un texto libre
--   «Notas de restricciones» que solo llegaba a la IA — dos sitios para lo
--   mismo, y el motor y la IA podían leer cosas distintas del mismo atleta.
--   Los copilotos leen ahora la ficha estructurada (`fichaDeportivaParaPrompt`
--   → `describeFichaForPrompt`, que existía sin ningún llamador). Lo que no sea
--   una lesión es una nota del entrenador: `coach_notes`.
--
-- PRUEBA (2026-10-12, antes de aplicar): 28 atletas, 0 con texto en
--   `constraints_notes`; 0 filas en `athlete_injuries`; 0 en
--   `athlete_field_history` para el campo. Sin vistas dependientes; la única
--   función que la nombra es `upsert_athlete_field_atomic`, redefinida aquí.
--     select count(*) from public.athletes where nullif(btrim(constraints_notes), '') is not null;
--
-- IDEMPOTENTE: el paso 1 solo corre si la columna existe; drop `if exists`;
--   `create or replace function`.
--
-- CÓMO REVERTIR
--   alter table public.athletes add column constraints_notes text;
--   y la función de 20261012200100 (con la rama 'constraints_notes' del CASE).
--   Los textos movidos quedan en coach_notes.
-- =============================================================================

begin;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'athletes' and column_name = 'constraints_notes'
  ) then
    update public.athletes
    set coach_notes = concat_ws(
      E'\n\n',
      nullif(btrim(coach_notes), ''),
      'Restricciones (texto libre antiguo): ' || btrim(constraints_notes)
    )
    where nullif(btrim(constraints_notes), '') is not null;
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

alter table public.athletes drop column if exists constraints_notes;

commit;
