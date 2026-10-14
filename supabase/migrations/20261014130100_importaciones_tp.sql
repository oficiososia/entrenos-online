-- =============================================================================
-- IMPORTADOR DE TRAININGPEAKS · la importación y su «Deshacer» (SIN APLICAR)
-- =============================================================================
--
-- ⚠ APLICAR CON F1 del importador (docs/specs/importador-tp-atletas/
--   propuesta.md §3.4 y §3.8, migración 2). Sin ella el código NO falla en
--   silencio: `aplicarImportacion` y `deshacerImportacion` devuelven un error
--   explícito «falta aplicar la migración 20261014130100_importaciones_tp.sql»
--   en vez de enseñar «no hay importaciones».
--
-- QUÉ
--   `public.tp_importaciones`: UNA fila por importación. Es el sello de todo
--   lo que esa importación escribe y lo que hace posible deshacerla:
--     · quién la hizo y cuándo (`coach_id`, `created_at`);
--     · el consentimiento que el entrenador DECLARÓ, con fecha y versión del
--       texto (§3.5: los atletas consienten ante él, la app lo deja escrito);
--     · qué creó: los atletas (`atletas_creados`) y los grupos
--       (`grupos_creados`);
--     · cómo estaban los grupos de los atletas que movió
--       (`pertenencias_antes`: filas de `athlete_group_members`, para
--       `restaurarPertenencias`);
--     · las cifras de la pasada en seco (`resumen`);
--     · cuándo se deshizo (`deshecha_at`; nunca se borra la fila: queda el
--       rastro de que existió).
--   En F2 las tablas de datos importados (`trainingpeaks_activities`, y en F4
--   `corpus_*`) llevarán `importacion_id` apuntando aquí con ON DELETE CASCADE:
--   deshacer es borrar POR SELLO, sin fotos.
--
-- POR QUÉ NO `lotes_automaticos` / `conLote`
--   Es la foto de UN plan (asignaciones, rejilla, sellos) atada a una
--   periodización. Esto no es un plan: son atletas, grupos y, después,
--   actividades. Sí se reutiliza `restaurarPertenencias` de lib/grupos.
--
-- RLS
--   `coach_id = auth.uid()` para todo, como `athlete_groups_owner`. El atleta
--   no ve esta tabla. Nada salta RLS: no hace falta service_role ni RPC.
--
-- NO LLEVA FK de `atletas_creados` / `grupos_creados`: son arrays de ids que
--   pueden dejar de existir (la importación se deshace, o el entrenador borra
--   la ficha) y la fila debe sobrevivir.
--
-- PRUEBA (14-oct-2026): `select to_regclass('public.tp_importaciones')` →
--   null en producción (no existía). Sin triggers ni dependencias.
--
-- IDEMPOTENTE: `if not exists` y `drop policy if exists`.
--
-- Reversible:
--   drop table public.tp_importaciones;
-- =============================================================================

create table if not exists public.tp_importaciones (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  -- El entrenador declara que tiene el consentimiento de los atletas (§3.5).
  consentimiento_declarado_at timestamptz not null,
  -- Versión del texto que aceptó (`CONSENTIMIENTO_VERSION` en
  -- lib/importacion-tp/consentimiento.ts): si el texto cambia, la versión también.
  consentimiento_version text not null check (char_length(btrim(consentimiento_version)) > 0),
  atletas_creados uuid[] not null default '{}',
  grupos_creados uuid[] not null default '{}',
  -- Filas de athlete_group_members de los atletas que movió, tal como estaban.
  pertenencias_antes jsonb not null default '[]'::jsonb,
  -- Las cifras de la pasada en seco, para enseñarlas en «Importaciones anteriores».
  resumen jsonb not null default '{}'::jsonb,
  deshecha_at timestamptz
);

comment on table public.tp_importaciones is
  'Una importación de TrainingPeaks: el sello de lo que escribió (atletas y grupos creados, pertenencias de antes, consentimiento declarado) y lo que permite deshacerla. Ver lib/importacion-tp/.';

create index if not exists tp_importaciones_coach_fecha
  on public.tp_importaciones (coach_id, created_at desc);

alter table public.tp_importaciones enable row level security;

drop policy if exists tp_importaciones_owner on public.tp_importaciones;
create policy tp_importaciones_owner on public.tp_importaciones
  for all to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));
