-- Notas privadas del entrenador · 1 de 2: su tabla (27-dic-2026).
--
-- Deshacer: REVERTIR_NO_APLICADA_notas_privadas_tabla.sql.
--
-- ⚠ APLICAR ANTES de desplegar entrenos-online con `athlete_coach_notes`. La
--   fuga NO se cierra aquí: se cierra con la 2 de 2
--   (20261227110000_notas_privadas_vaciar_columna.sql), tras el despliegue.
--
-- QUÉ PASA. `athletes.coach_notes` es del entrenador, pero el atleta lee su fila
-- entera (`athletes_self_read`). Un revoke de columna no sirve: entrenador y
-- atleta son el mismo rol de base, `authenticated`. La RLS es por filas, así que
-- las notas necesitan su propia tabla.
--
-- QUÉ HACE
--   1. `athlete_coach_notes`: una fila por atleta CON nota (sin nota no hay fila).
--      La lee y escribe quien gestiona al atleta (su entrenador, el responsable
--      de su club y el super admin: `fn_mis_atletas_gestionados_ids`), y solo
--      desde una cuenta de entrenador (`fn_es_entrenador`), que un atleta no
--      tiene. El atleta no tiene ninguna política.
--   2. Mientras conviven las dos versiones de la app, dos disparadores mantienen
--      iguales la columna y la tabla, en los dos sentidos. Los quita la 2 de 2.
--   3. Copia las notas que hay, tal cual.
--   4. `upsert_athlete_field_atomic` deja de aceptar `coach_notes`: dejaba el
--      texto en `athlete_field_history`, que el atleta también lee. Nadie lo
--      llamaba con ese campo (0 filas de historial en producción, 27-dic).

begin;
set local lock_timeout = '5s';

create table public.athlete_coach_notes (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  notes      text not null check (btrim(notes) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.athlete_coach_notes is
  'Notas privadas del entrenador sobre su atleta. El atleta NO las lee por ninguna vía: no añadirle política ni meterlas en una RPC suya. Sin nota no hay fila. Sustituye a athletes.coach_notes.';

create trigger athlete_coach_notes_updated_at
  before update on public.athlete_coach_notes
  for each row execute function public.set_updated_at();

alter table public.athlete_coach_notes enable row level security;

-- La clave primaria es `athlete_id`: sirve de índice para la política y la FK.
create policy athlete_coach_notes_entrenador on public.athlete_coach_notes
  for all to authenticated
  using (
    (select public.fn_es_entrenador())
    and athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])
  )
  with check (
    (select public.fn_es_entrenador())
    and athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])
  );

-- Las tablas nuevas no heredan la del super admin (20261220100000_clubes.sql).
create policy super_admin_todo on public.athlete_coach_notes
  for all to authenticated
  using ((select public.fn_es_super_admin()))
  with check ((select public.fn_es_super_admin()));

-- Los permisos por defecto del esquema lo dan todo a anon y authenticated.
revoke all on public.athlete_coach_notes from public, anon, authenticated;
grant select, insert, update, delete on public.athlete_coach_notes to authenticated;
grant all on public.athlete_coach_notes to service_role;

-- Convivencia. SECURITY DEFINER: escriben por el entrenador que ya pasó la RLS de
-- la otra tabla. Cada una solo escribe si hay diferencia, así que no se persiguen.
create function private.fn_notas_privadas_de_columna_a_tabla()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.coach_notes is not distinct from old.coach_notes then
    return null;
  end if;
  if nullif(btrim(new.coach_notes), '') is null then
    delete from public.athlete_coach_notes n where n.athlete_id = new.id;
  else
    insert into public.athlete_coach_notes as n (athlete_id, notes)
    values (new.id, new.coach_notes)
    on conflict (athlete_id) do update
      set notes = excluded.notes
      where n.notes is distinct from excluded.notes;
  end if;
  return null;
end $$;
revoke all on function private.fn_notas_privadas_de_columna_a_tabla() from public, anon, authenticated;

create function private.fn_notas_privadas_de_tabla_a_columna()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.athletes a set coach_notes = null
     where a.id = old.athlete_id and a.coach_notes is not null;
  else
    update public.athletes a set coach_notes = new.notes
     where a.id = new.athlete_id and a.coach_notes is distinct from new.notes;
  end if;
  return null;
end $$;
revoke all on function private.fn_notas_privadas_de_tabla_a_columna() from public, anon, authenticated;

create trigger trg_notas_privadas_de_columna_a_tabla
  after insert or update of coach_notes on public.athletes
  for each row execute function private.fn_notas_privadas_de_columna_a_tabla();

create trigger trg_notas_privadas_de_tabla_a_columna
  after insert or update or delete on public.athlete_coach_notes
  for each row execute function private.fn_notas_privadas_de_tabla_a_columna();

-- La copia, con los disparadores ya puestos (crearlos bloquea las escrituras en
-- `athletes` hasta el commit: ninguna nota se cuela entre medias).
insert into public.athlete_coach_notes (athlete_id, notes)
select a.id, a.coach_notes
  from public.athletes a
 where nullif(btrim(a.coach_notes), '') is not null
on conflict (athlete_id) do nothing;

do $$
begin
  if exists (
    select 1
      from public.athletes a
      left join public.athlete_coach_notes n on n.athlete_id = a.id
     where nullif(btrim(a.coach_notes), '') is not null
       and n.notes is distinct from a.coach_notes
  ) then
    raise exception 'notas_privadas: la copia no ha salido igual; no se aplica nada';
  end if;
end $$;

-- La de 20261012500400 sin la rama 'coach_notes'.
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
  'EN RETIRADA: el atleta lee su fila entera, así que aquí no puede haber notas. Están en athlete_coach_notes. La vacía 20261227110000.';

commit;
