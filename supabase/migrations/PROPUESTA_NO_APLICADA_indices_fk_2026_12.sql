-- PROPUESTA — NO APLICADA. La aplica el dueño, a mano, cuando quiera.
-- Revertir: REVERTIR_NO_APLICADA_indices_fk_2026_12.sql
--
-- Auditoría 2026-12, 02 M10 (validada en 06: unindexed_fk 86, auth_rls_initplan 14).
-- Nombres de tablas, columnas y políticas comprobados el 13-dic-2026 contra
-- nlxoxzvtykvjuzbwkubs en SOLO LECTURA (pg_constraint / pg_policies). Si al
-- aplicarla algo no casa, para: la base ha cambiado desde entonces.
--
-- ── 1. Índices de las FK que ya importan ─────────────────────────────────────
-- Una FK sin índice en el lado hijo obliga a un seq_scan del hijo cada vez que
-- se borra o cambia la fila padre (y en cada join por esa columna). Aquí solo
-- las tres tablas calientes que nombra M10; las otras ~78 FK del aviso son de
-- tablas pequeñas o frías y no se tocan (índice que no se usa = escritura más
-- cara a cambio de nada; ya hay 44 sin uso).
-- Las columnas que casi siempre van a NULL llevan índice PARCIAL: la búsqueda
-- de la FK (`col = $1`) implica `col IS NOT NULL`, así que lo usa igual y pesa
-- menos.
-- Sin CONCURRENTLY a propósito: el editor SQL de Supabase envuelve en una
-- transacción y CONCURRENTLY no puede ir dentro. Las tablas son pequeñas (946
-- filas en workout_assignments): el bloqueo es de milisegundos.

create index if not exists workout_assignments_workout_id_idx
  on public.workout_assignments (workout_id);
create index if not exists workout_assignments_group_application_id_idx
  on public.workout_assignments (group_application_id) where group_application_id is not null;
create index if not exists workout_assignments_override_cooldown_session_id_idx
  on public.workout_assignments (override_cooldown_session_id) where override_cooldown_session_id is not null;

create index if not exists session_segments_workout_id_idx
  on public.session_segments (workout_id) where workout_id is not null;

create index if not exists grupo_chat_mensajes_autor_user_id_idx
  on public.grupo_chat_mensajes (autor_user_id);
create index if not exists grupo_chat_mensajes_cita_id_idx
  on public.grupo_chat_mensajes (cita_id) where cita_id is not null;
create index if not exists grupo_chat_mensajes_respuesta_a_idx
  on public.grupo_chat_mensajes (respuesta_a) where respuesta_a is not null;
create index if not exists grupo_chat_mensajes_solo_para_athlete_id_idx
  on public.grupo_chat_mensajes (solo_para_athlete_id) where solo_para_athlete_id is not null;

-- ── 2. auth_rls_initplan: `auth.uid()` evaluado UNA vez, no por fila ─────────
-- Las 14 políticas que el asesor marca. Mismo patrón que
-- 20260810150225_rls_initplan_auth_uid_wrap_batch1.sql: envolver en
-- `(select auth.uid())` convierte la llamada en un InitPlan. La LÓGICA no
-- cambia ni una coma: `ALTER POLICY` conserva comando, roles y PERMISSIVE.

-- push_subscriptions
alter policy "athlete deletes own push subscriptions" on public.push_subscriptions
  using (athlete_id in (select athletes.id from public.athletes where athletes.user_id = (select auth.uid())));
alter policy "athlete inserts own push subscriptions" on public.push_subscriptions
  with check (athlete_id in (select athletes.id from public.athletes where athletes.user_id = (select auth.uid())));
alter policy "athlete selects own push subscriptions" on public.push_subscriptions
  using (athlete_id in (select athletes.id from public.athletes where athletes.user_id = (select auth.uid())));
alter policy "athlete updates own push subscriptions" on public.push_subscriptions
  using (athlete_id in (select athletes.id from public.athletes where athletes.user_id = (select auth.uid())))
  with check (athlete_id in (select athletes.id from public.athletes where athletes.user_id = (select auth.uid())));

-- workout_blocks
alter policy workout_blocks_delete_own on public.workout_blocks
  using (owner_user_id = (select auth.uid())
         and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach'));
alter policy workout_blocks_insert_coach on public.workout_blocks
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach')
              and owner_user_id = (select auth.uid()));
alter policy workout_blocks_update_own on public.workout_blocks
  using (owner_user_id = (select auth.uid())
         and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach'))
  with check (owner_user_id = (select auth.uid()));

-- workout_families
alter policy workout_families_write_coach on public.workout_families
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach'))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach'));

-- workout_session_tags
alter policy session_tags_delete on public.workout_session_tags
  using (exists (select 1 from public.workout_sessions ws
                 where ws.id = workout_session_tags.session_id and ws.owner_user_id = (select auth.uid())));
alter policy session_tags_insert on public.workout_session_tags
  with check (exists (select 1 from public.workout_sessions ws
                      where ws.id = workout_session_tags.session_id and ws.owner_user_id = (select auth.uid())));
alter policy session_tags_select on public.workout_session_tags
  using (exists (select 1 from public.workout_sessions ws
                 where ws.id = workout_session_tags.session_id
                   and (ws.owner_user_id is null or ws.owner_user_id = (select auth.uid()))));

-- workout_tag_assignments
alter policy workout_tag_assignments_coach_delete on public.workout_tag_assignments
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach'));
alter policy workout_tag_assignments_coach_write on public.workout_tag_assignments
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach'));

-- workouts
alter policy workouts_write_coach on public.workouts
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach'))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach'));

-- Comprobación tras aplicar (solo lectura): debe salir 0 filas en el asesor
-- `auth_rls_initplan` y estos índices en pg_indexes:
--   select indexname from pg_indexes where schemaname = 'public' and indexname in (
--     'workout_assignments_workout_id_idx', 'workout_assignments_group_application_id_idx',
--     'workout_assignments_override_cooldown_session_id_idx', 'session_segments_workout_id_idx',
--     'grupo_chat_mensajes_autor_user_id_idx', 'grupo_chat_mensajes_cita_id_idx',
--     'grupo_chat_mensajes_respuesta_a_idx', 'grupo_chat_mensajes_solo_para_athlete_id_idx');
