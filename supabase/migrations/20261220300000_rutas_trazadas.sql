-- =============================================================================
-- «MIS RUTAS»: RUTAS TRAZADAS EN EL MAPA (Nexo, 20-dic-2026). NO APLICADA.
--
-- El atleta toca puntos en el mapa (o parte de un segmento o de otra ruta) y
-- Nexo traza el recorrido por carreteras y caminos con BRouter
-- (`entrenos-atleta/app/(app)/rutas/trazar`). Se guarda en `athlete_routes`
-- como las demás, con dos cambios:
--   · `origen` admite 'trazada' (además de 'gpx' y 'pueblos');
--   · `puntos_de_paso`: los puntos tocados ({lat, lon}, de 2 a 30), para volver
--     a trazarla. Solo en las trazadas (CHECK).
--
-- ORDEN DE DESPLIEGUE: da igual. Nexo sin esta migración guarda la ruta
-- trazada como 'gpx' y sin sus puntos de paso (`esBaseSinTrazadas` en
-- `lib/rutas/rutas-escritura.ts`): solo se pierde volver a trazarla desde sus
-- puntos. RLS: no cambia (las policies de la tabla cubren la columna nueva).
--
-- Lleva un `drop constraint` (el CHECK de `origen` se cambia): el MCP de
-- Supabase lo rechaza; se pega en el editor SQL. Se deshace con
-- REVERTIR_NO_APLICADA_rutas_trazadas.sql.
-- =============================================================================

begin;

alter table public.athlete_routes
  add column if not exists puntos_de_paso jsonb;

alter table public.athlete_routes
  drop constraint if exists athlete_routes_origen_check;
alter table public.athlete_routes
  add constraint athlete_routes_origen_check check (origen in ('gpx', 'pueblos', 'trazada'));

alter table public.athlete_routes
  drop constraint if exists athlete_routes_puntos_de_paso_check;
alter table public.athlete_routes
  add constraint athlete_routes_puntos_de_paso_check check (
    puntos_de_paso is null
    or (
      origen = 'trazada'
      and jsonb_typeof(puntos_de_paso) = 'array'
      and jsonb_array_length(puntos_de_paso) between 2 and 30
    )
  );

comment on column public.athlete_routes.puntos_de_paso is
  'Solo en las rutas trazadas en el mapa: los puntos tocados [{lat, lon}] (2-30), para volver a trazarla.';

commit;
