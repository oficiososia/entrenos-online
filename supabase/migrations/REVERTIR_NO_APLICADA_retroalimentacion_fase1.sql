-- ============================================================================
-- REVERTIR_NO_APLICADA_retroalimentacion_fase1.sql
--
-- Deshace PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql. Borra la tabla y
-- sus decisiones (no hay nada que conservar: es aprendizaje, no histórico del
-- atleta). El código de lib/ai/retroalimentacion/ es best-effort y sigue
-- funcionando sin la tabla (42P01/PGRST205 → no registra).
--
-- Si ya se absorbió `sugerencias_decisiones` (decisión del dueño, §2.3 del
-- diseño), revertir ANTES esa absorción: este fichero no la deshace.
-- ============================================================================

begin;

drop function if exists public.decisiones_purgar(text, timestamptz, timestamptz);
drop table if exists public.decisiones_del_entrenador;

commit;
