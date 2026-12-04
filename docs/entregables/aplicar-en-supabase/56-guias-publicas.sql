-- =============================================================================
-- 56 · PREPARAR CARRERA — EL ENLACE PÚBLICO DE LA GUÍA (4-dic-2026).
--
-- La guía de carrera genérica (`informes_carrera.tipo = 'guia'`), igual para
-- todos y sin datos de nadie, se publica en un enlace ESTABLE de Nexo:
--   /preparar/guia/<dirección del entrenador>/<clave de la carrera>
-- con su PDF descargable (móvil y A4).
--
-- DÓNDE VIVE: este bucket PÚBLICO `guias`, tres objetos por guía, con rutas
-- SIN número de versión (el enlace no cambia si el entrenador aprueba otra):
--   <entrenador>/<carrera>/guia.html  (la vista móvil, autocontenida)
--   <entrenador>/<carrera>/movil.pdf
--   <entrenador>/<carrera>/a4.pdf
-- Los sube (y los quita) el script `scripts/guia-carrera/generar.ts`
-- (`--publicar` / `--despublicar`) con la clave de servicio, y solo pinta la
-- versión APROBADA. Nexo lee `guia.html` en el servidor y lo sirve con su CSP
-- (Supabase sirve el HTML de Storage como texto plano, a propósito).
--
-- ESCRIBE SOLO EL `service_role`, que ya salta la RLS: NINGUNA política de
-- escritura para `anon` ni `authenticated` (sin políticas, la RLS de
-- `storage.objects` les niega insert, update y delete). Leer no necesita
-- política: un bucket público se sirve por `/storage/v1/object/public/…`.
--
-- LÍMITES: 15 MB por objeto (el HTML lleva la letra, las fotos y el mapa en
-- `data:`) y solo `text/html` y `application/pdf`.
--
-- IDEMPOTENTE (`on conflict do nothing`) y SIN `drop` (el MCP los rechaza).
-- Copia byte a byte en docs/entregables/aplicar-en-supabase/56-guias-publicas.sql.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'guias',
  'guias',
  true,
  15728640,
  array['text/html', 'application/pdf']
)
on conflict (id) do nothing;
