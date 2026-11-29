-- =============================================================================
-- 20261129140000 · PREPARAR CARRERA — LA BASE DEL MAPA DEL RECORRIDO
-- (29-nov-2026, docs/specs/preparar-carrera/MAPA-RECORRIDO.md §1).
--
-- SIN APLICAR. SOLO AÑADE (ni un `drop` ni un `delete`): vale por el MCP de
-- Supabase. Se puede pegar dos veces. Copia idéntica:
-- docs/entregables/aplicar-en-supabase/38-mapa-base.sql. Probada en PGlite:
-- lib/preparacion-carrera/migracion-mapa-base.test.ts.
--
-- QUÉ AÑADE
--   `carreras_catalogo.mapa_base` (jsonb, opcional): el dibujo de OpenFreeMap
--   de cada mapa de la carrera (por tramo con línea, o el de la salida y la
--   meta), ya proyectado y en trazos SVG. Lo escribe
--   `scripts/catalogo/perfiles-de-desnivel.ts --apply` (clave de servicio) y lo
--   leen la guía, el A4 personal y Nexo con `leerLoDelMapa` (una fila). En su
--   columna y no en `extra` porque `extra` viaja en la lista entera del
--   catálogo y una base de ciudad pesa decenas de KB. Forma:
--   `MapaBaseDeLaCarrera` en lib/preparacion-carrera/mapa/base.ts.
--
-- QUIÉN LA VE: la misma RLS de la fila (`carreras_catalogo_leer`: lo visible,
-- para todos; todo, para el entrenador). Nadie con sesión escribe en el
-- catálogo: eso no cambia. El CHECK solo admite un objeto (o nada) y corta a
-- 512 KB: una base es de 10 a 80 KB.
-- =============================================================================

alter table public.carreras_catalogo add column if not exists mapa_base jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'carreras_catalogo_mapa_base_objeto') then
    alter table public.carreras_catalogo
      add constraint carreras_catalogo_mapa_base_objeto
      check (mapa_base is null or (jsonb_typeof(mapa_base) = 'object' and pg_column_size(mapa_base) <= 524288));
  end if;
end $$;

comment on column public.carreras_catalogo.mapa_base is
  'La base del mapa del recorrido (OpenFreeMap, ya proyectada): MapaBaseDeLaCarrera, lib/preparacion-carrera/mapa/base.ts. La escribe scripts/catalogo/perfiles-de-desnivel.ts --apply.';
