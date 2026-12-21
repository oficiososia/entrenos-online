-- Revierte 20261223120000_icu_puede_quitar_sobrantes.sql. Sin ella, publicar
-- no quita ningún evento de intervals.icu (el código lo trata como «no»).
drop function if exists public.icu_puede_quitar_sobrantes(uuid);
