-- Deshace 20261220300000_rutas_trazadas.sql (20-dic-2026). NO APLICADA.
-- Las rutas trazadas que ya existan pasan a 'gpx' (son su línea, como un GPX) y
-- pierden sus puntos de paso; ninguna ruta se borra.

begin;

alter table public.athlete_routes drop constraint if exists athlete_routes_puntos_de_paso_check;
update public.athlete_routes set origen = 'gpx' where origen = 'trazada';
alter table public.athlete_routes drop column if exists puntos_de_paso;
alter table public.athlete_routes drop constraint if exists athlete_routes_origen_check;
alter table public.athlete_routes
  add constraint athlete_routes_origen_check check (origen in ('gpx', 'pueblos'));

commit;
