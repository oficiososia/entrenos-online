-- ============================================================================
-- QUITAR «Mandar una mejora» (TEMPORAL): deshace 10-sugerencias.sql
-- (migración 20261109100000_nexo_sugerencias.sql). BORRA todas las
-- sugerencias guardadas: si se quieren conservar, exportarlas antes
-- (select * from public.nexo_sugerencias order by created_at).
-- Idempotente. NO toca fn_mis_atletas_ids / fn_mis_atletas_gestionados_ids
-- (las usan otras tablas). Pegar DESPUÉS de desplegar las dos apps sin la
-- sección (ver QUITAR-SUGERENCIAS.md en cada repo).
-- ============================================================================

begin;

drop table if exists public.nexo_sugerencias;  -- arrastra trigger, policies e índices
drop function if exists public.fn_nexo_sugerencias_antes_de_insertar();

commit;
