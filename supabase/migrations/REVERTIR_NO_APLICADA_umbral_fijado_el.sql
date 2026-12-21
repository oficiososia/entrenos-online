-- Deshace 20261221100000_umbral_fijado_el.sql (21-dic-2026). NO APLICADA.
-- Quita el disparador, su función y la columna. Las fechas guardadas se pierden;
-- los umbrales no se tocan. La app del atleta sigue funcionando sin la columna
-- (Zonas deja de enseñar la fecha).

begin;

drop trigger if exists athlete_thresholds_umbral_fijado_at on public.athlete_thresholds;
drop function if exists public.fn_athlete_thresholds_umbral_fijado_at();
alter table public.athlete_thresholds drop column if exists umbral_fijado_at;

commit;
