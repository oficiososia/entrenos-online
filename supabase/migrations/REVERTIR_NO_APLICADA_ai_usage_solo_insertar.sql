-- ============================================================================
-- REVERTIR — deshace PROPUESTA_NO_APLICADA_ai_usage_solo_insertar.sql
-- Vuelve a la política `ai_usage_owner` (ALL, propia) de
-- 20260810150225_rls_initplan_auth_uid_wrap_batch1.sql y a los privilegios por
-- defecto de Supabase. OJO: reabre R2-M1 (el entrenador puede borrar su gasto
-- y resetear la cuota de IA).
-- ============================================================================

begin;

drop policy if exists ai_usage_select_propio on public.ai_usage;
drop policy if exists ai_usage_insert_propio on public.ai_usage;

create policy ai_usage_owner on public.ai_usage
  for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant update, delete, truncate on public.ai_usage to anon, authenticated;

commit;
