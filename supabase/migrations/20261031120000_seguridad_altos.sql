-- =============================================================================
-- SEGURIDAD: LOS TRES ALTOS DE LA AUDITORÍA (31-oct-2026)
--
-- docs/specs/seguridad-oct-2026/AUDITORIA.md, A1–A3 (y M6). Un solo proyecto
-- Supabase sirve a las dos apps; el entrenador tiene fila en `profiles`
-- (role 'coach' | 'admin' | 'prueba') y el atleta NO: se enlaza por
-- `athletes.user_id`. Hasta hoy la base no distinguía uno de otro.
--
-- A1 — intervals.icu. `icu_save_connection` dejaba al atleta escribir
--   cualquier `athletes.intervals_icu_athlete_id` con token nulo; sin token,
--   `resolveIcuCredential` usa la clave GLOBAL del entrenador, que ve a todos
--   sus atletas: el atacante traía las actividades (pulso, potencia, GPS) de
--   otro y escribía en su reloj. Desde aquí:
--     · `icu_save_connection` exige token y NUNCA toca la ficha; el id que
--       devuelve intervals.icu para ese token queda, solo informativo, en
--       `intervals_icu_connections.icu_athlete_id` (NUEVA). La firma no cambia
--       (el callback de Nexo la sigue llamando igual).
--     · el id de la ficha lo pone solo el entrenador (formulario, alta,
--       emparejado): un trigger exige que el `coach_id` de una ficha con id
--       sea una cuenta 'coach' o 'admin'. 'prueba' y las cuentas sin perfil no
--       pueden apuntar fichas a intervals.icu, porque la clave es global.
--       Comprobado el 31-oct: las 4 fichas de 'prueba' tienen id nulo.
--     · índice único sobre el id normalizado («i123» = «123» = « I123 »):
--       dos fichas no pueden apuntar a la misma cuenta. Comprobado: 0
--       duplicados en las 4 fichas con id.
--     · `icu_emparejado_enlazar` (el emparejado automático, con secreto)
--       compara ya con la MISMA normalización (antes `trim`, que dejaba pasar
--       «i123» frente a «123» y ahora chocaría con el índice) y se salta, en
--       vez de reventar por el trigger, las fichas de una cuenta que no es
--       'coach'/'admin'.
--
-- A2 — `athletes.user_id`. Cualquier dueño de ficha podía reescribirlo y la
--   Edge Function `acceso-atleta` le devolvía un enlace de recuperación de la
--   cuenta de ese usuario. Un trigger lo hace inmutable para los roles de la
--   API (`authenticated`, `anon`): en INSERT debe llegar nulo y en UPDATE no
--   puede cambiar. `handle_new_user` (SECURITY DEFINER, corre como su dueño
--   `postgres`) y la service role siguen pudiendo. Comprobado en código
--   (git grep en app/, lib/ y en entrenos-atleta): ninguna escritura desde el
--   cliente pone `user_id` en `athletes`; las RPC que actualizan `athletes`
--   (`athlete_update_own_profile`, `upsert_athlete_field_atomic`) no lo tocan.
--   Por eso el trigger es SECURITY INVOKER: `current_user` tiene que ser el
--   rol de quien escribe, no el dueño de la función.
--
-- A3 — el atleta opera como entrenador. `public.fn_es_entrenador()` (perfil
--   con role 'coach'/'admin'/'prueba') entra como política RESTRICTIVA de
--   INSERT y UPDATE (solo WITH CHECK; las lecturas y los borrados no cambian)
--   en las tablas RAÍZ donde una cuenta crea su propio espacio con
--   `coach_id/owner_user_id/user_id = auth.uid()`:
--     athletes, athlete_groups, alta_invitaciones (las tres pedidas),
--     carreras, coach_week_pattern, corpus_perfiles, tp_importaciones,
--     plan_templates, workout_sessions (biblioteca propia),
--     ai_conversations, ai_messages, ai_voice_transcripts, ai_workout_proposals.
--   Todo lo demás del entrenador cuelga de estas por `fn_athlete_managed_by_
--   coach`, `fn_periodization_managed_by_coach`, `plan_templates.owner…` o ya
--   exige `profiles.role` (workouts, workout_blocks, workout_families,
--   variations, knowledge_*, cell_progressions…): sin raíz propia, el atleta
--   no tiene dónde colgar nada.
--   Por qué RESTRICTIVA y no tocando el WITH CHECK de cada política: se suma
--   (AND) a la permisiva existente sin reescribirla, así que no hay riesgo de
--   copiar mal una condición vieja, y se quita con un `drop policy`.
--   NO se tocan (el atleta los usa legítimamente o no dan nada): mensajes,
--   lesiones, actividades, fisiología, objetivos, push, clima, su perfil por
--   RPC; ni `ai_usage` (es el registro de gasto: impedir que se escriba no
--   para el gasto, solo lo esconde, y la cuota de M1 se leerá de ahí).
--   Datos ya existentes de cuentas sin perfil en esas tablas (31-oct): 0, salvo
--   UNA `ai_conversations` vacía (0 mensajes) de un atleta, del 13-ago. Ya no
--   podrá escribir en ella; se puede borrar a mano.
--
-- M6 — `alta_invitaciones_completar_suyo(_upd)`. La auditoría las daba por
--   agujero, pero en producción son RESTRICTIVAS (se suman con AND a las
--   `_coach_*`, que ya exigen `coach_id = auth.uid()`), así que el `USING
--   true` no abría nada. Se rehacen igualmente con `coach_id = auth.uid()` en
--   USING y CHECK, conservando la condición de `athlete_id`: así cada una se
--   sostiene sola y nadie la vuelve a leer como permisiva. No se quitan porque
--   NO son redundantes: las `_coach_*` no comprueban `athlete_id`.
--
-- QUÉ DEBE HACER EL CÓDIGO (no lo hace esta migración):
--   · con token del atleta, el id para hablar con intervals.icu ya no está en
--     la ficha si el entrenador no lo puso: usar `icu_athlete_id` de la
--     conexión (o el atleta «0», que intervals.icu resuelve al dueño del
--     token). Nexo `/actividades` decide «conectado» por el id de la ficha.
--   · el índice único devuelve 23505 `athletes_icu_id_unico` al formulario.
--   · el trigger de A1 devuelve 42501 si una cuenta 'prueba' pone un id.
--
-- VUELTA ATRÁS (a mano):
--   drop trigger if exists athletes_user_id_inmutable on public.athletes;
--   drop trigger if exists athletes_icu_solo_entrenador on public.athletes;
--   drop function if exists private.trg_athletes_user_id_inmutable();
--   drop function if exists private.trg_athletes_icu_solo_entrenador();
--   drop index if exists public.athletes_icu_id_unico;
--   -- y por cada tabla de la lista: drop policy <tabla>_solo_entrenador_ins
--   -- y <tabla>_solo_entrenador_upd; luego drop function public.fn_es_entrenador();
--   -- icu_save_connection e icu_emparejado_enlazar: ver su versión anterior
--   -- en el bloque de comprobación (pg_get_functiondef antes de aplicar).
-- =============================================================================

begin;

create schema if not exists private;

-- 1. ¿Quién llama es entrenador? -------------------------------------------
-- Devuelve solo un booleano sobre el propio usuario: no filtra nada de nadie.
-- La necesitan las políticas (que se evalúan como `authenticated`), así que
-- `authenticated` conserva EXECUTE; `anon` no la necesita (no tiene uid).

create or replace function public.fn_es_entrenador()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.profiles p
     where p.id = (select auth.uid())
       and p.role in ('coach', 'admin', 'prueba')
  );
$$;

comment on function public.fn_es_entrenador() is
  'true si la sesión es de una cuenta de entrenador (profiles.role coach/admin/prueba). El atleta no tiene perfil. Seguridad oct-2026, A3.';

revoke all on function public.fn_es_entrenador() from public, anon;
grant execute on function public.fn_es_entrenador() to authenticated, service_role;

-- 2. A1: la conexión guarda su id, la ficha no se toca ----------------------

alter table public.intervals_icu_connections
  add column if not exists icu_athlete_id text;

comment on column public.intervals_icu_connections.icu_athlete_id is
  'El id que devolvió intervals.icu para ESTE token (callback OAuth). Solo informativo: el id con el que se trae y se publica es athletes.intervals_icu_athlete_id, que pone el entrenador.';

create or replace function public.icu_save_connection(
  p_athlete_id uuid,
  p_icu_athlete_id text,
  p_access_token text,
  p_scope text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.icu_can_manage_athlete(p_athlete_id) then
    raise exception 'no autorizado para este atleta' using errcode = '42501';
  end if;

  -- Sin token, la app caería a la clave global del entrenador: nunca.
  if p_access_token is null or btrim(p_access_token) = '' then
    raise exception 'icu_save_connection: falta el token de intervals.icu'
      using errcode = '22023';
  end if;

  insert into public.intervals_icu_connections(athlete_id, access_token, scope, icu_athlete_id)
  values (
    p_athlete_id,
    btrim(p_access_token),
    coalesce(p_scope, ''),
    nullif(btrim(coalesce(p_icu_athlete_id, '')), '')
  )
  on conflict (athlete_id) do update set
    access_token   = excluded.access_token,
    scope          = excluded.scope,
    icu_athlete_id = excluded.icu_athlete_id,
    updated_at     = now();

  -- A propósito NO se escribe athletes.intervals_icu_athlete_id (A1).
end;
$$;

-- 3. A1: solo una cuenta 'coach'/'admin' apunta fichas a intervals.icu -----

create or replace function private.trg_athletes_icu_solo_entrenador()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(coalesce(new.intervals_icu_athlete_id, '')), '') is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.intervals_icu_athlete_id is not distinct from old.intervals_icu_athlete_id
     and new.coach_id is not distinct from old.coach_id then
    return new;
  end if;
  if not exists (
    select 1 from public.profiles p
     where p.id = new.coach_id
       and p.role in ('coach', 'admin')
  ) then
    raise exception 'Solo una cuenta de entrenador puede enlazar una ficha con intervals.icu'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.trg_athletes_icu_solo_entrenador() from public, anon, authenticated;

drop trigger if exists athletes_icu_solo_entrenador on public.athletes;
create trigger athletes_icu_solo_entrenador
  before insert or update of intervals_icu_athlete_id, coach_id on public.athletes
  for each row execute function private.trg_athletes_icu_solo_entrenador();

-- 4. A1: una cuenta de intervals.icu, una ficha -----------------------------

do $$
begin
  if exists (
    select 1 from public.athletes
     where nullif(btrim(intervals_icu_athlete_id), '') is not null
     group by regexp_replace(lower(btrim(intervals_icu_athlete_id)), '^i', '')
    having count(*) > 1
  ) then
    raise exception 'Hay fichas con el mismo id de intervals.icu (normalizado); resolverlas antes de crear athletes_icu_id_unico';
  end if;
end $$;

create unique index if not exists athletes_icu_id_unico
  on public.athletes (regexp_replace(lower(btrim(intervals_icu_athlete_id)), '^i', ''))
  where intervals_icu_athlete_id is not null and btrim(intervals_icu_athlete_id) <> '';

-- El emparejado automático: misma normalización que el índice y, en vez de
-- reventar contra el trigger, se salta fichas de cuentas que no son
-- 'coach'/'admin'. Misma firma y mismo contrato (true = enlazada).
create or replace function public.icu_emparejado_enlazar(
  p_secret text,
  p_athlete_id uuid,
  p_icu_athlete_id text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_id text := btrim(coalesce(p_icu_athlete_id, ''));
  v_clave text;
  v_n integer;
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  if v_id = '' then
    raise exception 'icu_emparejado_enlazar: id vacío' using errcode = '22023';
  end if;
  v_clave := regexp_replace(lower(v_id), '^i', '');

  if exists (
    select 1 from public.athletes o
     where nullif(btrim(o.intervals_icu_athlete_id), '') is not null
       and regexp_replace(lower(btrim(o.intervals_icu_athlete_id)), '^i', '') = v_clave
       and o.id <> p_athlete_id
  ) then
    return false;
  end if;

  update public.athletes a
     set intervals_icu_athlete_id = v_id
   where a.id = p_athlete_id
     and coalesce(btrim(a.intervals_icu_athlete_id), '') = ''
     and exists (
       select 1 from public.profiles p
        where p.id = a.coach_id and p.role in ('coach', 'admin')
     );
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

-- 5. A2: athletes.user_id no lo escribe la API ------------------------------
-- SECURITY INVOKER a propósito: current_user es el rol de quien escribe
-- (`authenticated`/`anon` desde PostgREST; `postgres` dentro de
-- handle_new_user; `service_role` desde la Edge Function).

create or replace function private.trg_athletes_user_id_inmutable()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if (tg_op = 'INSERT' and new.user_id is not null)
       or (tg_op = 'UPDATE' and new.user_id is distinct from old.user_id) then
      raise exception 'La cuenta enlazada a una ficha (athletes.user_id) no se puede escribir desde la app'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Un trigger no comprueba EXECUTE al dispararse (igual que
-- private.sincronizar_hecho): nadie necesita llamarla directamente.
revoke all on function private.trg_athletes_user_id_inmutable() from public, anon, authenticated;

drop trigger if exists athletes_user_id_inmutable on public.athletes;
create trigger athletes_user_id_inmutable
  before insert or update on public.athletes
  for each row execute function private.trg_athletes_user_id_inmutable();

-- 6. A3: solo un entrenador crea o cambia filas raíz ------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'athletes', 'athlete_groups', 'alta_invitaciones',
    'carreras', 'coach_week_pattern', 'corpus_perfiles', 'tp_importaciones',
    'plan_templates', 'workout_sessions',
    'ai_conversations', 'ai_messages', 'ai_voice_transcripts', 'ai_workout_proposals'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_solo_entrenador_ins', t);
    execute format(
      'create policy %I on public.%I as restrictive for insert to authenticated
         with check ((select public.fn_es_entrenador()))',
      t || '_solo_entrenador_ins', t);

    execute format('drop policy if exists %I on public.%I', t || '_solo_entrenador_upd', t);
    execute format(
      'create policy %I on public.%I as restrictive for update to authenticated
         using (true)
         with check ((select public.fn_es_entrenador()))',
      t || '_solo_entrenador_upd', t);
  end loop;
end $$;

-- 7. M6: las dos restrictivas de alta_invitaciones, que se sostengan solas --

drop policy if exists alta_invitaciones_completar_suyo on public.alta_invitaciones;
create policy alta_invitaciones_completar_suyo on public.alta_invitaciones
  as restrictive for insert to authenticated
  with check (
    coach_id = (select auth.uid())
    and (athlete_id is null or exists (
      select 1 from public.athletes a
       where a.id = athlete_id and a.coach_id = (select auth.uid())))
  );

drop policy if exists alta_invitaciones_completar_suyo_upd on public.alta_invitaciones;
create policy alta_invitaciones_completar_suyo_upd on public.alta_invitaciones
  as restrictive for update to authenticated
  using (coach_id = (select auth.uid()))
  with check (
    coach_id = (select auth.uid())
    and (athlete_id is null or exists (
      select 1 from public.athletes a
       where a.id = athlete_id and a.coach_id = (select auth.uid())))
  );

commit;

-- =============================================================================
-- COMPROBACIÓN (pegar en el editor DESPUÉS de aplicar; todo SELECT salvo el
-- simulacro final, que acaba en ROLLBACK)
-- =============================================================================
--
-- -- a) La función y sus permisos (anon NO debe aparecer):
-- select grantee, privilege_type from information_schema.routine_privileges
--  where routine_schema = 'public' and routine_name = 'fn_es_entrenador';
--
-- -- b) icu_save_connection ya no escribe athletes y exige token:
-- select pg_get_functiondef('public.icu_save_connection(uuid,text,text,text)'::regprocedure);
--
-- -- c) Triggers en athletes (deben salir los dos):
-- select tgname, pg_get_triggerdef(oid) from pg_trigger
--  where tgrelid = 'public.athletes'::regclass and not tgisinternal;
--
-- -- d) El índice único:
-- select indexdef from pg_indexes where indexname = 'athletes_icu_id_unico';
--
-- -- e) Las restrictivas nuevas (13 tablas × 2 = 26) y las dos de alta:
-- select tablename, policyname, permissive, cmd, qual, with_check
--   from pg_policies
--  where schemaname = 'public'
--    and (policyname like '%\_solo\_entrenador\_%' or policyname like 'alta_invitaciones_completar_suyo%')
--  order by 1, 2;
--
-- -- f) Ninguna ficha con id de intervals.icu de una cuenta que no sea coach/admin
-- --    (debe dar 0 filas):
-- select a.id, p.role from public.athletes a left join public.profiles p on p.id = a.coach_id
--  where nullif(btrim(a.intervals_icu_athlete_id), '') is not null
--    and coalesce(p.role, '') not in ('coach', 'admin');
--
-- -- g) Conexiones cuyo dueño de token no coincide con el id de la ficha
-- --    (sospechosas de A1; icu_athlete_id solo se rellena desde hoy):
-- select c.athlete_id, c.icu_athlete_id, a.intervals_icu_athlete_id
--   from public.intervals_icu_connections c join public.athletes a on a.id = c.athlete_id
--  where c.icu_athlete_id is not null
--    and regexp_replace(lower(btrim(c.icu_athlete_id)), '^i', '')
--        is distinct from regexp_replace(lower(btrim(a.intervals_icu_athlete_id)), '^i', '');
--
-- -- h) Simulacro como ATLETA (sustituir <uuid-de-un-atleta> por un auth.users.id
-- --    sin perfil; todo debe fallar con 42501 / "new row violates row-level
-- --    security policy"). Lanzar cada INSERT por separado: el primer error
-- --    aborta la transacción.
-- begin;
--   set local role authenticated;
--   select set_config('request.jwt.claims',
--     json_build_object('sub', '<uuid-de-un-atleta>', 'role', 'authenticated')::text, true);
--   select public.fn_es_entrenador();                       -- false
--   insert into public.athletes (coach_id, first_name)
--     values ('<uuid-de-un-atleta>', 'x');                  -- falla (RLS)
-- rollback;
--
-- -- i) Simulacro de user_id como ENTRENADOR (su uuid de profiles; debe fallar 42501):
-- begin;
--   set local role authenticated;
--   select set_config('request.jwt.claims',
--     json_build_object('sub', '<uuid-del-entrenador>', 'role', 'authenticated')::text, true);
--   update public.athletes set user_id = gen_random_uuid()
--    where id = (select id from public.athletes where coach_id = '<uuid-del-entrenador>' limit 1);
-- rollback;
