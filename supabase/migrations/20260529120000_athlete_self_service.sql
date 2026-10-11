-- Athlete self-service: link athletes to auth users + read access down the
-- periodization chain + a safe RPC for the athlete to log status/feedback.
--
-- NOTA: se aplica sobre el MISMO proyecto Supabase que usa entrenos-online
-- (coach). Todo es ADITIVO: las policies existentes (coach_id = auth.uid())
-- siguen intactas; las nuevas se combinan con OR (RLS permisiva).

------------------------------------------------------------------------------
-- 1) Vincular ficha de atleta a un usuario de auth
------------------------------------------------------------------------------
alter table public.athletes
  add column if not exists user_id uuid unique references auth.users(id) on delete set null;

create index if not exists athletes_user_id_idx on public.athletes(user_id);

-- El atleta puede leer su propia ficha
drop policy if exists "athletes_self_read" on public.athletes;
create policy "athletes_self_read" on public.athletes
  for select to authenticated
  using (user_id = auth.uid());

------------------------------------------------------------------------------
-- 2) Lectura de la cadena de periodizacion para el atleta dueño
------------------------------------------------------------------------------
drop policy if exists "periodizations_athlete_read" on public.periodizations;
create policy "periodizations_athlete_read" on public.periodizations
  for select to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_id and a.user_id = auth.uid()
  ));

drop policy if exists "mesocycles_athlete_read" on public.mesocycles;
create policy "mesocycles_athlete_read" on public.mesocycles
  for select to authenticated
  using (exists (
    select 1 from public.periodizations p
    join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_id and a.user_id = auth.uid()
  ));

drop policy if exists "microcycles_athlete_read" on public.microcycles;
create policy "microcycles_athlete_read" on public.microcycles
  for select to authenticated
  using (exists (
    select 1 from public.mesocycles m
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a on a.id = p.athlete_id
    where m.id = mesocycle_id and a.user_id = auth.uid()
  ));

drop policy if exists "wa_athlete_read" on public.workout_assignments;
create policy "wa_athlete_read" on public.workout_assignments
  for select to authenticated
  using (exists (
    select 1 from public.microcycles mc
    join public.mesocycles m on m.id = mc.mesocycle_id
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a on a.id = p.athlete_id
    where mc.id = microcycle_id and a.user_id = auth.uid()
  ));

------------------------------------------------------------------------------
-- 3) Lectura de sesiones/segmentos referenciados por las asignaciones del atleta
--    (los entrenos de catalogo via workout_id ya son legibles por authenticated)
------------------------------------------------------------------------------
drop policy if exists "workout_sessions_athlete_read" on public.workout_sessions;
create policy "workout_sessions_athlete_read" on public.workout_sessions
  for select to authenticated
  using (exists (
    select 1 from public.workout_assignments wa
    join public.microcycles mc on mc.id = wa.microcycle_id
    join public.mesocycles m on m.id = mc.mesocycle_id
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a on a.id = p.athlete_id
    where wa.session_id = workout_sessions.id and a.user_id = auth.uid()
  ));

drop policy if exists "session_segments_athlete_read" on public.session_segments;
create policy "session_segments_athlete_read" on public.session_segments
  for select to authenticated
  using (exists (
    select 1
    from public.workout_sessions s
    join public.workout_assignments wa on wa.session_id = s.id
    join public.microcycles mc on mc.id = wa.microcycle_id
    join public.mesocycles m on m.id = mc.mesocycle_id
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a on a.id = p.athlete_id
    where s.id = session_segments.session_id and a.user_id = auth.uid()
  ));

------------------------------------------------------------------------------
-- 4) RPC seguro: el atleta registra SOLO status + feedback de SUS asignaciones
------------------------------------------------------------------------------
create or replace function public.athlete_log_assignment(
  p_assignment_id uuid,
  p_status        text,
  p_feedback      text
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if p_status is not null and p_status not in ('planned','completed','skipped') then
    raise exception 'estado invalido: %', p_status;
  end if;

  update public.workout_assignments wa
  set status = coalesce(p_status, wa.status),
      athlete_feedback = p_feedback
  where wa.id = p_assignment_id
    and exists (
      select 1 from public.microcycles mc
      join public.mesocycles m on m.id = mc.mesocycle_id
      join public.periodizations p on p.id = m.periodization_id
      join public.athletes a on a.id = p.athlete_id
      where mc.id = wa.microcycle_id and a.user_id = auth.uid()
    );

  if not found then
    raise exception 'asignacion no encontrada o sin permiso';
  end if;
end;
$$;

revoke execute on function public.athlete_log_assignment(uuid, text, text) from anon, public;
grant execute on function public.athlete_log_assignment(uuid, text, text) to authenticated;

------------------------------------------------------------------------------
-- 5) Trigger de alta de usuarios: si el email coincide con un atleta sin
--    vincular, se enlaza y NO se crea fila de coach (profiles). En cualquier
--    otro caso mantiene el comportamiento previo (crear profiles).
------------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $function$
declare
  matched_athlete uuid;
begin
  -- Intentar vincular un atleta existente sin user_id con este email
  update public.athletes
     set user_id = new.id
   where lower(email) = lower(new.email) and user_id is null
   returning id into matched_athlete;

  if matched_athlete is not null then
    return new; -- atleta vinculado: NO crear fila de coach
  end if;

  -- Comportamiento original: alta de coach
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1))
  );
  return new;
end;
$function$;

------------------------------------------------------------------------------
-- 6) RPC de pre-chequeo: ¿este email puede registrarse como atleta?
--    Devuelve true si existe una fila en athletes con ese email y user_id null.
--    Sirve para que el formulario del atleta avise antes de llamar a signUp.
------------------------------------------------------------------------------
create or replace function public.athlete_can_register(p_email text)
returns boolean
language sql
security definer
set search_path = public, pg_catalog
stable
as $$
  select exists (
    select 1 from public.athletes
    where lower(email) = lower(p_email) and user_id is null
  );
$$;

revoke execute on function public.athlete_can_register(text) from public;
grant execute on function public.athlete_can_register(text) to anon, authenticated;
