-- =============================================================================
-- LA PISCINA DEL ATLETA Y DEL GRUPO: 25 o 50 m (SIN APLICAR, 17-oct-2026)
-- =============================================================================
--
-- Decisión del entrenador (17-oct-2026): «en natación, en vez de por tiempo, se
-- mide por volumen de metros, y hay que tener en cuenta para qué piscina se
-- planifica, de 25 o 50». Mismo patrón que `tecnica_natacion`
-- (20261017220000): una columna en `athletes` y otra en `athlete_groups`.
--
--   · `athletes.pool_length_m`: la piscina en la que nada el atleta.
--   · `athlete_groups.pool_length_m`: la del grupo. No se hereda: en un turno
--     del grupo manda la del grupo; si no tiene, ninguna (25, como siempre).
--
-- NULL = no se ha dicho (se planifica en 25, como hasta hoy). Lo dicho en el
-- pedido («piscina 50», «en 50») manda sobre lo guardado.
--
-- Efecto (lib/athletes/piscina-natacion.ts): con 50, «Pide un entreno» escribe
-- y verifica las distancias de 50 en 50 (`pasoDePiscina`, `redondearAPiscina`,
-- lib/workouts/grano.ts) y Swim Pro la recibe por defecto.
--
-- Sin esta migración el código sigue funcionando: el 42703 de la columna se
-- detecta, la ficha se pinta con el aviso y guardar dice «falta aplicar un
-- cambio» (`MENSAJE_PISCINA_PENDIENTE`, lib/athletes/piscina-natacion-queries.ts).
--
-- Solo añade columnas nulas: no cambia ninguna fila, ni políticas RLS (las de
-- las dos tablas ya cubren toda la fila), ni funciones.
--
-- Reversible:
--   alter table public.athletes drop column if exists pool_length_m;
--   alter table public.athlete_groups drop column if exists pool_length_m;
-- =============================================================================

alter table public.athletes
  add column if not exists pool_length_m smallint null check (pool_length_m in (25, 50));

alter table public.athlete_groups
  add column if not exists pool_length_m smallint null check (pool_length_m in (25, 50));

comment on column public.athletes.pool_length_m is
  'Piscina en la que se planifica la natación del atleta (17-oct-2026): 25 o 50. NULL = no dicha (25).';

comment on column public.athlete_groups.pool_length_m is
  'Piscina en la que se planifica la natación del grupo (17-oct-2026): 25 o 50. NULL = no dicha (25).';
