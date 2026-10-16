-- =============================================================================
-- PELDAÑOS SUSTITUIDOS · el archivo de lo que se reescribe en su sitio (SIN APLICAR)
-- =============================================================================
--
-- ⚠ LA APLICA EL DUEÑO en el editor SQL de Supabase. Antes, si quiere, el
--   ensayo: `ENSAYO_20261015170000_peldanos_sustituidos.sql` (la ejecuta
--   dentro de BEGIN … ROLLBACK y comprueba lo de abajo sin dejar nada).
--   Sin esta migración el código NO falla en silencio: rehacer los de máquina y
--   sustituir uno de máquina en un nivel lleno devuelven «Falta aplicar la
--   migración de peldaños sustituidos» ANTES de escribir nada
--   (lib/library/sustituir-peldano.ts, 42P01 / PGRST205).
--
-- QUÉ
--   `public.peldanos_sustituidos`: UNA fila por peldaño de máquina que se
--   reescribe EN SU SITIO (mismo `workouts.id`, mismo `variation_index`): su
--   texto, su estructura y su origen de ANTES. Su respuesta del 15-oct-2026:
--   lo de máquina se archiva al sustituirlo, no se borra; `workouts` no tiene
--   archivo (ni `deleted_at` ni `is_archived`), así que el archivo es esto.
--   La escriben:
--     · rehacer los de máquina desde su peldaño de arriba (P7 de
--       docs/specs/rejilla-derivada/propuesta.md, lib/library/rehacer-maquina.ts);
--     · un peldaño suyo nuevo en un nivel con diez, que sustituye a uno de
--       máquina (lib/library/generar-diez-niveles.ts, escribirSemillaDelPlan).
--   «Deshacer» devuelve el texto al peldaño y BORRA su fila de aquí.
--
-- POR QUÉ `workout_id` SIN CLAVE AJENA
--   El archivo sobrevive al peldaño: si un día se borra la fila de `workouts`,
--   lo que había antes sigue aquí. `block_id` sí la lleva (la RLS mira de quién
--   es el nivel) y cae con el nivel.
--
-- RLS — solo el entrenador dueño del NIVEL (`workout_blocks.owner_user_id`)
--   lee, archiva y deshace. Los niveles SIN dueño (el catálogo compartido: 130
--   bloques, 107 de sus peldaños de máquina, medido el 15-oct) los puede tocar
--   cualquier entrenador: es la misma regla con la que hoy se escriben sus
--   peldaños (`workouts_write_coach`). Quien archiva firma (`por_usuario`). El
--   atleta y `anon`, nada. Sin UPDATE: lo archivado no se edita.
--
-- IDEMPOTENTE: `if not exists` y `drop policy if exists`.
--
-- Reversible:
--   drop table public.peldanos_sustituidos;
-- =============================================================================

create table if not exists public.peldanos_sustituidos (
  id bigserial primary key,
  workout_id int not null,
  block_id int not null references public.workout_blocks(id) on delete cascade,
  variation_index smallint not null check (variation_index between 1 and 10),
  description text,
  structure jsonb,
  source text,
  sustituido_en timestamptz not null default now(),
  por_usuario uuid default auth.uid()
);

comment on table public.peldanos_sustituidos is
  'Archivo de los peldaños de máquina reescritos en su sitio (rehacer desde su peldaño de arriba; un peldaño suyo nuevo en un nivel lleno). Su texto, estructura y origen de antes. Ver lib/library/sustituir-peldano.ts.';

create index if not exists peldanos_sustituidos_workout
  on public.peldanos_sustituidos (workout_id, sustituido_en desc);
create index if not exists peldanos_sustituidos_block
  on public.peldanos_sustituidos (block_id);

alter table public.peldanos_sustituidos enable row level security;

-- ¿Es suyo ese nivel? Dueño del bloque, o bloque sin dueño y él entrenador.
drop policy if exists peldanos_sustituidos_leer on public.peldanos_sustituidos;
create policy peldanos_sustituidos_leer on public.peldanos_sustituidos
  for select to authenticated
  using (
    exists (
      select 1 from public.workout_blocks b
      where b.id = peldanos_sustituidos.block_id
        and (
          b.owner_user_id = (select auth.uid())
          or (
            b.owner_user_id is null
            and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach')
          )
        )
    )
  );

drop policy if exists peldanos_sustituidos_archivar on public.peldanos_sustituidos;
create policy peldanos_sustituidos_archivar on public.peldanos_sustituidos
  for insert to authenticated
  with check (
    por_usuario = (select auth.uid())
    and exists (
      select 1 from public.workout_blocks b
      where b.id = peldanos_sustituidos.block_id
        and (
          b.owner_user_id = (select auth.uid())
          or (
            b.owner_user_id is null
            and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach')
          )
        )
    )
  );

-- «Deshacer» borra la fila que archivó.
drop policy if exists peldanos_sustituidos_deshacer on public.peldanos_sustituidos;
create policy peldanos_sustituidos_deshacer on public.peldanos_sustituidos
  for delete to authenticated
  using (
    exists (
      select 1 from public.workout_blocks b
      where b.id = peldanos_sustituidos.block_id
        and (
          b.owner_user_id = (select auth.uid())
          or (
            b.owner_user_id is null
            and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach')
          )
        )
    )
  );

revoke all on public.peldanos_sustituidos from anon;
grant select, insert, delete on public.peldanos_sustituidos to authenticated;
grant usage, select on sequence public.peldanos_sustituidos_id_seq to authenticated;
