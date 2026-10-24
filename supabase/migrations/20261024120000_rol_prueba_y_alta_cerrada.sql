-- ════════════════════════════════════════════════════════════════════════════
-- Rol «prueba» (entrenador de PRUEBA para que los agentes verifiquen en
-- pantalla) y cierre de tres agujeros del alta, medidos el 2026-10-24.
--
-- LOS AGUJEROS (antes de esta migración)
--   1. `handle_new_user()` daba un perfil con el rol por DEFECTO ('coach') a
--      todo usuario nuevo de Auth cuyo email no fuera el de un atleta. El alta
--      pública de Supabase Auth está ABIERTA (disable_signup = false) y con
--      autoconfirmación, así que cualquiera con la clave pública (va en el
--      bundle de las dos apps) se hacía entrenador con un POST a
--      /auth/v1/signup: escritura en TODA la biblioteca compartida (workouts,
--      familias, progresiones, conocimiento, metodologías…), que es global.
--   2. `profiles_insert_own` dejaba a un usuario sin perfil (un atleta)
--      insertarse su fila de `profiles` → rol por defecto 'coach'.
--   3. `profiles_update_own` (sin WITH CHECK y con UPDATE en todas las
--      columnas) dejaba a cualquiera cambiarse `role`.
--   (+) `workout_variations` admitía escritura de CUALQUIER autenticado.
--
-- LO QUE HACE
--   a. `profiles.role` admite 'prueba'. La RLS de la biblioteca compartida
--      exige 'coach' (o `fn_is_coach_or_admin()` = coach|admin), así que una
--      cuenta 'prueba' la LEE pero no la escribe. Lo aislado por
--      `coach_id = auth.uid()` (atletas, grupos, planes, lesiones, carreras,
--      actividades, mensajes) no mira el rol: la cuenta de prueba trabaja ahí
--      como un entrenador, sobre SUS datos y solo los suyos. No hace falta una
--      función «entrenador o prueba»: ninguna policy de lo aislado pide rol.
--   b. `handle_new_user()` ya NO regala rol: el rol sale de
--      `auth.users.raw_app_meta_data->>'entrenos_rol'` ('coach' | 'prueba'),
--      que SOLO escribe la service role / el panel (el usuario controla
--      `raw_user_meta_data`, NUNCA `raw_app_meta_data`). Sin esa marca, el
--      usuario nuevo no tiene perfil y por tanto ningún permiso de entrenador.
--      Se dispara también al cambiar `raw_app_meta_data` (la API de admin
--      puede escribirlo después del INSERT) y nunca cambia un rol existente.
--      → ALTA DE UN ENTRENADOR NUEVO A PARTIR DE AHORA: crearlo con
--        app_metadata {"entrenos_rol": "coach"} (o insertar su fila de
--        profiles a mano en el SQL Editor).
--   c. Fuera `profiles_insert_own`; `authenticated`/`anon` pierden INSERT en
--      profiles y el UPDATE queda en las tres columnas que la app edita
--      (display_name, voice_provider, funciones_en_reserva_visibles).
--   d. `workout_variations`: escribir pasa a exigir coach|admin.
--
-- El entrenador real (único perfil hoy, rol 'coach') no cambia.
-- Lo crea: scripts/crear-entrenador-de-prueba.ts (app_metadata entrenos_rol = 'prueba').
-- ════════════════════════════════════════════════════════════════════════════

-- a. El rol.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role = any (array['coach'::text, 'admin'::text, 'prueba'::text]));

-- b. El alta.
create or replace function public.handle_new_user()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
declare
  matched_athlete uuid;
  v_rol text;
begin
  if tg_op = 'INSERT' then
    update public.athletes
       set user_id = new.id
     where lower(email) = lower(new.email) and user_id is null
     returning id into matched_athlete;

    if matched_athlete is not null then
      return new;
    end if;
  end if;

  -- Solo la service role / el panel escriben raw_app_meta_data.
  v_rol := new.raw_app_meta_data->>'entrenos_rol';
  if v_rol is null or v_rol not in ('coach', 'prueba') then
    return new;
  end if;

  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    v_rol
  )
  on conflict (id) do nothing;  -- nunca cambia el rol de quien ya lo tiene
  return new;
end;
$function$;

drop trigger if exists on_auth_user_app_meta_updated on auth.users;
create trigger on_auth_user_app_meta_updated
  after update of raw_app_meta_data on auth.users
  for each row
  when (new.raw_app_meta_data->>'entrenos_rol' is distinct from old.raw_app_meta_data->>'entrenos_rol')
  execute function public.handle_new_user();

-- c. Nadie se da (ni se cambia) el rol a sí mismo.
drop policy if exists profiles_insert_own on public.profiles;
revoke insert, update on public.profiles from anon, authenticated;
grant update (display_name, voice_provider, funciones_en_reserva_visibles) on public.profiles to authenticated;

-- d. Variaciones: solo coach|admin escriben.
drop policy if exists variations_write_authenticated on public.workout_variations;
create policy variations_write_coach on public.workout_variations
  for all to authenticated
  using (public.fn_is_coach_or_admin())
  with check (public.fn_is_coach_or_admin());
