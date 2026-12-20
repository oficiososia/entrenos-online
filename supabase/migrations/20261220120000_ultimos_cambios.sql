-- «Últimos cambios» — el historial de lo que él ha hecho, con su «Deshacer»
-- (20-dic-2026, fase 4 del rediseño de la biblioteca). NO APLICADA.
--
-- Plan: docs/biblioteca-plan.md (fase 4). Deshacer: REVERTIR_NO_APLICADA_ultimos_cambios.sql.
-- Tests: lib/ultimos-cambios/migracion-ultimos-cambios.test.ts (PGlite).
--
-- Qué hace: UNA tabla para todos los ámbitos (biblioteca, periodización…):
-- quién, en qué ámbito, qué tipo de cambio, qué y dónde (texto que se le
-- enseña), lo necesario para deshacerlo (`deshacer`, el mismo token que ya
-- devuelven las acciones y que la app valida antes de usar) y si ya se deshizo.
-- Lo descartado de la rejilla también se apunta aquí: se recupera desde la lista.
--
-- Acceso: cada entrenador ve, apunta y marca como deshecho SOLO lo suyo. No se
-- reescribe lo apuntado: de una fila solo se puede cambiar `deshecho_at`.
-- La pantalla enseña 7 días; lo de más de 30 lo purga la app al leer.

begin;

create table public.ultimos_cambios (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ambito text not null check (ambito in ('biblioteca', 'periodizacion')),
  tipo text not null check (tipo ~ '^[a-z][a-z0-9_]{1,59}$'),
  que text not null check (char_length(btrim(que)) between 1 and 300),
  donde text check (donde is null or char_length(donde) <= 300),
  deshacer jsonb,
  deshecho_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.ultimos_cambios is
  'Historial de cambios del entrenador con su token para deshacer (Últimos cambios). Uno por ámbito: biblioteca, periodizacion.';

create index ultimos_cambios_owner_ambito_fecha
  on public.ultimos_cambios (owner_id, ambito, created_at desc);

alter table public.ultimos_cambios enable row level security;

create policy ultimos_cambios_select on public.ultimos_cambios
  for select to authenticated using (owner_id = (select auth.uid()));
create policy ultimos_cambios_insert on public.ultimos_cambios
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy ultimos_cambios_update on public.ultimos_cambios
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy ultimos_cambios_delete on public.ultimos_cambios
  for delete to authenticated using (owner_id = (select auth.uid()));

revoke all on public.ultimos_cambios from anon, authenticated;
grant select, insert, delete on public.ultimos_cambios to authenticated;
-- De una fila solo se cambia si está deshecha.
grant update (deshecho_at) on public.ultimos_cambios to authenticated;
grant all on public.ultimos_cambios to service_role;

commit;
