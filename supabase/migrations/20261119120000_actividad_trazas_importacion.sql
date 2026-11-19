-- =============================================================================
-- EL SELLO DE LA IMPORTACIÓN EN LA TRAZA RESUMIDA (19-nov-2026, paso R1 de
-- `docs/specs/mis-rutas/REIMPORTAR-FIT-TP.md`: la importación de TrainingPeaks
-- guarda el recorrido de cada salida de bici y carrera al aire libre).
--
-- POR QUÉ. Hasta hoy `actividad_trazas` solo tenía trazas de intervals.icu
-- (`i…`). La importación de TrainingPeaks (`/athletes/importar`) empieza a
-- guardar en ella la traza de cada fichero .FIT, con id `tp-<uuid>` (el CHECK
-- del id y la RLS ya lo admitían: 20261118110000). Una importación se puede
-- DESHACER, y lo que guardó se borra por su sello; pero esta tabla no cuelga de
-- la sesión (no hay clave foránea a la actividad: son dos tablas de origen) ni
-- llevaba sello: al deshacer, sus trazas quedarían huérfanas.
--
-- QUÉ AÑADE (y nada más)
--   1. `actividad_trazas.importacion_id uuid NULL`, con clave foránea a
--      `tp_importaciones(id)` y borrado en cascada, como `trainingpeaks_mmp` y
--      `trainingpeaks_detalle`: lo que guardó una importación se va con ella.
--      VACÍA en las trazas de intervals.icu (las 174 que hay, y todas las que
--      lleguen por la traída): ninguna fila existente cambia.
--   2. Un índice parcial por ese sello (solo las filas que lo llevan): el
--      borrado y el recuento de «Importaciones anteriores» van por él.
--
-- QUÉ NO TOCA. Ni la RLS (un entrenador ya puede guardar, cambiar y borrar las
-- trazas de SUS atletas; al guardar, la actividad —también una `tp-…`— tiene
-- que existir y ser de ese atleta), ni los permisos (son de tabla: cubren la
-- columna nueva), ni `icu_traida_traza` (no nombra la columna: sus filas la
-- dejan vacía), ni los pasos de un segmento (`segmento_pasos.actividad_id` ya
-- borra en cascada con su traza: al deshacer una importación, los pasos
-- medidos sobre sus trazas se van solos).
--
-- SOLO AÑADE: ni un borrado, ni cambios en nada que exista (vale por el MCP de
-- Supabase). Se puede pegar dos veces: la columna y el índice son
-- `if not exists`.
--
-- NECESITA: `actividad_trazas` (20261118110000) y `tp_importaciones`
-- (20261014130100), las dos ya aplicadas.
--
-- ORDEN DE DESPLIEGUE: da igual. Sin esta columna, la importación sigue como
-- antes y NO guarda recorridos (no se podrían deshacer): la pasada en seco lo
-- dice en la tarjeta de cada atleta y el resultado, en un aviso. Con la columna
-- y sin la app nueva, nadie la escribe.
--
-- PRUEBA: `lib/importacion-tp/migracion-trazas-importacion.test.ts` la ejecuta
-- de verdad sobre Postgres en memoria (PGlite), encima de las de las trazas y
-- los segmentos.
--
-- CÓMO REVERTIR (a mano, en el editor de SQL; aquí no se escribe la orden):
-- quitar el índice `actividad_trazas_importacion_idx` y la columna
-- `actividad_trazas.importacion_id`. Antes, si se quiere, borrar las trazas
-- `tp-…` (son las únicas que la llevan): el mapa de Nexo vuelve a pintar la
-- línea del detalle de TrainingPeaks y «Mis segmentos» deja de medir sobre
-- ellas.
-- =============================================================================

begin;

alter table public.actividad_trazas
  add column if not exists importacion_id uuid
    references public.tp_importaciones(id) on delete cascade;

comment on column public.actividad_trazas.importacion_id is
  'La importación de TrainingPeaks que guardó esta traza (las tp-<uuid>); vacía en las de intervals.icu. '
  'Deshacer la importación la borra por este sello (lib/importacion-tp/trazas-core.ts).';

create index if not exists actividad_trazas_importacion_idx
  on public.actividad_trazas (importacion_id)
  where importacion_id is not null;

commit;
