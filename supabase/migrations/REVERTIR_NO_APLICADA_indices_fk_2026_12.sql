-- REVERTIR — deshace PROPUESTA_NO_APLICADA_indices_fk_2026_12.sql. NO APLICADA.
-- Deja las 14 políticas EXACTAMENTE como estaban el 13-dic-2026 (texto leído de
-- pg_policies en nlxoxzvtykvjuzbwkubs) y retira los 8 índices.

drop index if exists public.workout_assignments_workout_id_idx;
drop index if exists public.workout_assignments_group_application_id_idx;
drop index if exists public.workout_assignments_override_cooldown_session_id_idx;
drop index if exists public.session_segments_workout_id_idx;
drop index if exists public.grupo_chat_mensajes_autor_user_id_idx;
drop index if exists public.grupo_chat_mensajes_cita_id_idx;
drop index if exists public.grupo_chat_mensajes_respuesta_a_idx;
drop index if exists public.grupo_chat_mensajes_solo_para_athlete_id_idx;

alter policy "athlete deletes own push subscriptions" on public.push_subscriptions
  using (athlete_id in (select athletes.id from public.athletes where athletes.user_id = auth.uid()));
alter policy "athlete inserts own push subscriptions" on public.push_subscriptions
  with check (athlete_id in (select athletes.id from public.athletes where athletes.user_id = auth.uid()));
alter policy "athlete selects own push subscriptions" on public.push_subscriptions
  using (athlete_id in (select athletes.id from public.athletes where athletes.user_id = auth.uid()));
alter policy "athlete updates own push subscriptions" on public.push_subscriptions
  using (athlete_id in (select athletes.id from public.athletes where athletes.user_id = auth.uid()))
  with check (athlete_id in (select athletes.id from public.athletes where athletes.user_id = auth.uid()));

alter policy workout_blocks_delete_own on public.workout_blocks
  using (owner_user_id = auth.uid()
         and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach'));
alter policy workout_blocks_insert_coach on public.workout_blocks
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach')
              and owner_user_id = auth.uid());
alter policy workout_blocks_update_own on public.workout_blocks
  using (owner_user_id = auth.uid()
         and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach'))
  with check (owner_user_id = auth.uid());

alter policy workout_families_write_coach on public.workout_families
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach'));

alter policy session_tags_delete on public.workout_session_tags
  using (exists (select 1 from public.workout_sessions ws
                 where ws.id = workout_session_tags.session_id and ws.owner_user_id = auth.uid()));
alter policy session_tags_insert on public.workout_session_tags
  with check (exists (select 1 from public.workout_sessions ws
                      where ws.id = workout_session_tags.session_id and ws.owner_user_id = auth.uid()));
alter policy session_tags_select on public.workout_session_tags
  using (exists (select 1 from public.workout_sessions ws
                 where ws.id = workout_session_tags.session_id
                   and (ws.owner_user_id is null or ws.owner_user_id = auth.uid())));

alter policy workout_tag_assignments_coach_delete on public.workout_tag_assignments
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach'));
alter policy workout_tag_assignments_coach_write on public.workout_tag_assignments
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach'));

alter policy workouts_write_coach on public.workouts
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach'));
