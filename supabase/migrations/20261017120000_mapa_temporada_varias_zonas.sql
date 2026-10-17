-- =============================================================================
-- MAPA DE TEMPORADA · VARIAS ZONAS DE FOCO EN UNA CASILLA (APLICADA el 17-oct-2026)
-- =============================================================================
--
-- Lo pidió el entrenador el 17-oct-2026: «si quiero tocar varias zonas en
-- este periodo no puedo; ¿cómo lo hacemos para que puedas poner, por ejemplo,
-- zona 5 y zona 7?». La casilla de un deporte en un bloque (la del mapa de
-- temporada, 20261014163000) pasa a admitir UNA o VARIAS zonas de foco.
--
-- NO SE AÑADE COLUMNA: varias zonas van en la MISMA `focus_zone` (texto),
-- unidas por comas, ordenadas de Z1 a Z8 y sin repetir: 'Z5,Z7'. Una sola
-- zona se sigue escribiendo igual ('Z5'), así que lo ya guardado vale tal
-- cual y no hay que migrar datos. Solo cambia el CHECK `mdi_casilla_check`,
-- que hasta ahora solo admitía una zona. Ninguna función ni vista de la base
-- lee `focus_zone` (comprobado el 17-oct-2026); la lee y la escribe solo el
-- mapa (lib/periodization/mapa-temporada/casillas-guardadas.ts y
-- zonas-de-foco.ts).
--
-- Por qué no un `text[]` nuevo: obligaría a una tercera lectura fail-soft
-- (con y sin la columna nueva) y a decidir cuál de las dos columnas manda.
-- Con la misma columna, sin esta migración el código sigue funcionando:
-- `casillas-queries.ts` detecta el 23514 de una casilla con varias zonas, la
-- guarda con la primera y dice «falta aplicar un cambio».
--
-- REQUIERE 20261014163000_mapa_temporada_casillas (aplicada).
--
-- Reversible (antes, dejar una sola zona en las filas que tengan varias:
--   update public.mesocycle_discipline_intent
--     set focus_zone = split_part(focus_zone, ',', 1) where focus_zone like '%,%';):
--   alter table public.mesocycle_discipline_intent drop constraint if exists mdi_casilla_check;
--   y volver a crear el CHECK de 20261014163000 con
--   (focus_zone is null or focus_zone in ('Z1','Z2','Z3','Z4','Z5','Z6','Z7','Z8')).
-- =============================================================================

alter table public.mesocycle_discipline_intent drop constraint if exists mdi_casilla_check;

alter table public.mesocycle_discipline_intent
  add constraint mdi_casilla_check check (
    (
      discipline_code = 'gimnasio'
      and (phase_code is null or phase_code in ('aa','mxs','conversion','mantenimiento'))
      and focus_zone is null
      and load_mode is null
    )
    or (
      discipline_code in ('natacion','ciclismo','carrera')
      and (phase_code is null or phase_code in ('base','especifico','pico','descarga','transicion','mantenimiento'))
      -- Una zona o varias separadas por comas: 'Z5', 'Z5,Z7'.
      and (focus_zone is null or focus_zone ~ '^Z[1-8](,Z[1-8]){0,7}$')
      and (load_mode is null or load_mode in ('normal','sin_carga'))
    )
  );

comment on column public.mesocycle_discipline_intent.focus_zone is
  'Zona(s) de foco de este deporte en el bloque: una (Z1..Z8) o varias separadas por comas, de menor a mayor y sin repetir (''Z5,Z7''; 17-oct-2026). Solo resistencia. NULL = sin zona de foco.';
