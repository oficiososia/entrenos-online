-- ============================================================================
-- APLICADA EN PRODUCCION el 2026-08-15, autorizada por el entrenador
-- ("aplica la migracion del perfil que eso es urgente").
--
-- Comprobado ANTES de aplicar: (1) el cuerpo vivo de `pg_proc.prosrc` coincidia
-- con la transcripcion de abajo, (2) NINGUN llamante usa clave de servicio —
-- `lib/athletes/field-actions.ts` llama con el cliente de la sesion, asi que
-- `auth.uid()` siempre existe y la autorizacion nueva no rompe el camino del
-- coach. Verificado DESPUES: prosecdef=true, search_path fijado, EXECUTE
-- retirado a `public` y `anon`.
-- ============================================================================
--
-- Generada 2026-08-15 por la auditoria del dominio de PERIODIZACION. SOLO
-- LECTURA se uso para producir esto: se inspeccionaron pg_policy, pg_proc y
-- pg_constraint en vivo (proyecto nlxoxzvtykvjuzbwkubs), NUNCA se aplico nada.
-- El coach decide si esto se pega en el SQL Editor.
--
-- ----------------------------------------------------------------------------
-- EL FALLO, VERIFICADO EN VIVO
-- ----------------------------------------------------------------------------
-- Cuando el ATLETA edita su ficha en `/perfil`, su cambio se DESCARTA EN
-- SILENCIO, la app le dice que se ha guardado, y el historial registra que
-- ocurrio. Tres hechos medidos contra la base de datos real:
--
--   1. `public.athletes` tiene EXACTAMENTE dos policies:
--        athletes_owner     FOR ALL    USING/CHECK  coach_id = (select auth.uid())
--        athletes_self_read FOR SELECT USING        user_id  = (select auth.uid())
--      => para el ATLETA no existe NINGUNA policy permisiva de UPDATE.
--
--   2. `public.upsert_athlete_field_atomic(...)` es **SECURITY INVOKER**
--      (pg_proc.prosecdef = false). Su cuerpo hace un
--      `UPDATE public.athletes SET <campo> = ... WHERE id = p_athlete_id`
--      llano, que bajo la sesion del atleta cae en el punto 1.
--      Un UPDATE que RLS filtra NO da error: afecta a 0 filas y sigue.
--
--   3. `public.athlete_field_history` SI tiene policy para el atleta
--      (afh_athlete_all, FOR ALL, `a.user_id = (select auth.uid())`), asi que
--      el INSERT de historial que la funcion hace DESPUES del UPDATE **si
--      pasa**, y la funcion devuelve el old_value sin quejarse.
--
-- Encadenado: 0 filas actualizadas -> historial que dice que se actualizo ->
-- `RETURN old_value` -> la server action lo toma por exito -> toast verde.
-- La app del coach ofrece esa pantalla (`app/(app)/perfil/page.tsx`, "Tu
-- perfil... Tu entrenador vera los cambios al instante") sobre los 9 campos de
-- `lib/athletes/editable-fields.ts`.
--
-- POR QUE IMPORTA EN PERIODIZACION: dos de esos 9 campos son
-- `weekly_hours_target` y `available_days`, justo los dos que el motor asume
-- cuando faltan (7 h por `discipline-volume.ts`, 6 h por `lib/ai/tools.ts`,
-- 10 h por `generate-week-v2`; y los 7 dias por defecto en 8 puntos de
-- lectura). El atleta cree haberlos corregido y el motor sigue planificando
-- con la suposicion.
--
-- ----------------------------------------------------------------------------
-- POR QUE ASI Y NO CON UNA POLICY DE UPDATE ABIERTA
-- ----------------------------------------------------------------------------
-- El patron declarado del proyecto es que el atleta escribe por RPC
-- SECURITY DEFINER, nunca por una policy amplia sobre la tabla (argumentado en
-- `20260720120000_athlete_threshold_proposals.sql` §20-31 y repetido en
-- `20260803170000_coach_athlete_messages.sql`). Una policy `FOR UPDATE` sobre
-- `athletes` dejaria al atleta escribir CUALQUIER columna de su fila —
-- incluidas `coach_id`, `notes` o `coach_notes`. La RPC ya tiene la lista
-- blanca por campo; lo unico que le falta es poder ejecutar el UPDATE y
-- comprobar quien llama.
--
-- TRES CAMBIOS, y el tercero es el que generaliza:
--   (a) SECURITY DEFINER + search_path fijo.
--   (b) Autorizacion EXPLICITA dentro de la funcion (la que RLS ya no hara por
--       ella): coach dueño, o el propio atleta. Y la lista blanca por ROL: el
--       atleta no puede tocar `coach_notes` / `constraints_notes` / `notes`.
--   (c) `GET DIAGNOSTICS ... ROW_COUNT` y RAISE si es 0. Sin esto, cualquier
--       futuro fallo de permisos vuelve a ser un exito de mentira. Un UPDATE
--       de 0 filas no puede reportarse como guardado.
--
-- RIESGO: la funcion pasa a ejecutarse como su OWNER. Mitigado con
-- `SET search_path = public, pg_temp` y con la autorizacion explicita de (b),
-- que es MAS estricta que la RLS de hoy (hoy el coach entra por RLS; aqui se
-- comprueba a mano el mismo predicado).
--
-- VERIFICAR ANTES DE APLICAR: esta funcion NO esta versionada en el repo
-- ("Definida directamente en remoto", docs/bd/RPC_REFERENCE.md:133-137). El
-- cuerpo de abajo es una TRANSCRIPCION del `pg_proc.prosrc` en vivo del
-- 2026-08-15 mas los tres cambios. Vuelve a leer `prosrc` antes de pegarlo por
-- si alguien lo ha tocado en remoto desde entonces.
--
-- DESPUES DE APLICAR: `docs/bd/RPC_REFERENCE.md` mueve esta RPC de §6 a §5
-- (autoservicio del atleta, SECURITY DEFINER) y `lib/athletes/field-actions.ts`
-- corrige su comentario de cabecera (hoy dice "RLS via SECURITY INVOKER").
-- ============================================================================

begin;

create or replace function public.upsert_athlete_field_atomic(
  p_athlete_id      uuid,
  p_field_name      text,
  p_new_value       jsonb,
  p_updated_by      uuid,
  p_updated_by_role text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
DECLARE
  v_old_value  jsonb;
  v_coach_id   uuid;
  v_user_id    uuid;
  v_caller     uuid := (select auth.uid());
  v_rows       integer;
BEGIN
  -- Validacion de rol (igual que antes).
  IF p_updated_by_role NOT IN ('coach', 'athlete') THEN
    RAISE EXCEPTION 'Invalid role: %', p_updated_by_role USING ERRCODE = '22023';
  END IF;

  -- (b) AUTORIZACION EXPLICITA. Al ser SECURITY DEFINER, RLS ya no protege
  -- esta lectura ni el UPDATE: la comprobacion la hace la funcion. El
  -- predicado es el MISMO que la RLS de hoy (coach dueño) mas el que falta
  -- (el propio atleta).
  SELECT a.coach_id, a.user_id INTO v_coach_id, v_user_id
  FROM public.athletes a WHERE a.id = p_athlete_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Athlete % not found', p_athlete_id USING ERRCODE = 'P0002';
  END IF;

  IF v_caller IS NULL OR (v_caller <> v_coach_id AND v_caller IS DISTINCT FROM v_user_id) THEN
    RAISE EXCEPTION 'No autorizado sobre el atleta %', p_athlete_id USING ERRCODE = '42501';
  END IF;

  -- El rol DECLARADO tiene que corresponderse con quien llama de verdad: sin
  -- esto, un atleta podria pasar p_updated_by_role => 'coach' y colarse en la
  -- lista blanca ampliada de mas abajo.
  IF p_updated_by_role = 'coach'  AND v_caller <> v_coach_id THEN
    RAISE EXCEPTION 'Rol declarado "coach" pero quien llama no es el entrenador del atleta'
      USING ERRCODE = '42501';
  END IF;
  IF p_updated_by_role = 'athlete' AND v_caller IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'Rol declarado "athlete" pero quien llama no es ese atleta'
      USING ERRCODE = '42501';
  END IF;

  -- Lista blanca POR ROL. Espejo de `lib/athletes/editable-fields.ts`
  -- (ATHLETE_EDITABLE_FIELDS). Si tocas una, toca la otra.
  IF p_updated_by_role = 'athlete'
     AND p_field_name NOT IN (
       'modality', 'includes_gym', 'weekly_hours_target', 'min_weekly_hours',
       'max_weekly_hours', 'current_fitness_level', 'recovery_cycle_weeks',
       'available_days', 'birthdate'
     ) THEN
    RAISE EXCEPTION 'El atleta no puede editar el campo %', p_field_name USING ERRCODE = '42501';
  END IF;

  -- Old value (jsonb) por campo.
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
    WHEN 'current_fitness_level' THEN
      UPDATE public.athletes SET current_fitness_level = p_new_value #>> '{}' WHERE id = p_athlete_id;
    WHEN 'recovery_cycle_weeks' THEN
      UPDATE public.athletes SET recovery_cycle_weeks = (p_new_value)::smallint WHERE id = p_athlete_id;
    WHEN 'available_days' THEN
      UPDATE public.athletes
      SET available_days = ARRAY(SELECT (jsonb_array_elements_text(p_new_value))::smallint)
      WHERE id = p_athlete_id;
    WHEN 'birthdate' THEN
      UPDATE public.athletes SET birthdate = (p_new_value #>> '{}')::date WHERE id = p_athlete_id;
    -- Solo coach (la lista blanca de arriba ya bloquea al atleta).
    WHEN 'coach_notes' THEN
      UPDATE public.athletes SET coach_notes = p_new_value #>> '{}' WHERE id = p_athlete_id;
    WHEN 'constraints_notes' THEN
      UPDATE public.athletes SET constraints_notes = p_new_value #>> '{}' WHERE id = p_athlete_id;
    WHEN 'notes' THEN
      UPDATE public.athletes SET notes = p_new_value #>> '{}' WHERE id = p_athlete_id;
    ELSE
      RAISE EXCEPTION 'Field % not editable', p_field_name USING ERRCODE = '22023';
  END CASE;

  -- (c) LA GUARDA QUE GENERALIZA: un UPDATE que no toca ninguna fila NO es un
  -- guardado. Es exactamente el modo de fallo de hoy — RLS filtraba la fila,
  -- 0 filas, y el historial + el toast decian que si. Con esto, cualquier
  -- futuro fallo de permisos revienta en vez de mentir.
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
$$;

revoke all on function public.upsert_athlete_field_atomic(uuid, text, jsonb, uuid, text) from public, anon;
grant execute on function public.upsert_athlete_field_atomic(uuid, text, jsonb, uuid, text) to authenticated;

commit;

-- ============================================================================
-- COMO COMPROBAR QUE HA FUNCIONADO (solo lectura, tras aplicar)
-- ============================================================================
-- 1) Modo de la funcion:
--      select proname,
--             case when prosecdef then 'DEFINER' else 'INVOKER' end
--      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--      where n.nspname = 'public' and proname = 'upsert_athlete_field_atomic';
--    Esperado: DEFINER.
--
-- 2) En la app, con sesion de ATLETA: entra en `/perfil`, cambia
--    "horas semanales" y RECARGA. Antes el valor volvia al anterior con un
--    toast verde de por medio. Ahora persiste — y si algo falla, sale un error
--    de verdad en vez de un exito falso.
--
-- 3) Que el motor lo VE (que es lo que cierra el circulo):
--      select id, weekly_hours_target, available_days from public.athletes
--      where user_id = '<uuid del atleta>';
-- ============================================================================
