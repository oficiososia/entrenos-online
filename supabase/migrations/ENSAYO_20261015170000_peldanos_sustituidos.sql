-- =============================================================================
-- ENSAYO de 20261015170000_peldanos_sustituidos.sql — NO deja nada escrito
-- =============================================================================
--
-- Pégalo ENTERO en el editor SQL de Supabase y ejecútalo. Va todo dentro de un
-- bloque DO que TERMINA EN ERROR a propósito: el error deshace la migración y
-- la prueba, así que no puede quedar nada guardado aunque se ejecute dos veces.
-- El mensaje del error ES el resultado. Debe decir exactamente:
--
--   ENSAYO (nada se ha guardado): tabla=peldanos_sustituidos politicas=3
--   archivada_como_coach=1 vista_como_coach=1 anon_puede_leer=false
--
-- (archivada_como_coach: el entrenador archiva un peldaño de máquina con su
-- sesión, como lo hará la app; vista_como_coach: y lo lee; anon no.)
-- Si dice otra cosa, NO apliques la migración y avísame.
-- Después, para confirmar que no quedó nada: select to_regclass('public.peldanos_sustituidos');  → NULL
--
-- El bloque entre $mig$ es COPIA LITERAL del cuerpo de la migración (lo
-- comprueba lib/library/peldanos-sustituidos-migracion.test.ts, que además
-- ejecuta este ensayo sobre un Postgres en memoria).
-- =============================================================================

do $ensayo$
declare
  v_tabla text;
  v_politicas int;
  v_coach uuid;
  v_workout int;
  v_archivada int;
  v_vista int;
  v_anon boolean;
begin
  execute $mig$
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
$mig$;

  v_tabla := to_regclass('public.peldanos_sustituidos')::text;
  select count(*) into v_politicas from pg_policies
    where schemaname = 'public' and tablename = 'peldanos_sustituidos';

  -- Un peldaño de máquina cualquiera, y el entrenador dueño de su nivel (o,
  -- si el nivel es del catálogo compartido, el entrenador).
  select w.id, coalesce(b.owner_user_id, (select p.id from public.profiles p where p.role = 'coach' order by p.id limit 1))
    into v_workout, v_coach
    from public.workouts w join public.workout_blocks b on b.id = w.block_id
    where w.source = 'machine_generated' and w.variation_index is not null
    order by w.id
    limit 1;

  -- Como ese entrenador, con su sesión: lo archiva y lo ve.
  perform set_config('request.jwt.claim.sub', v_coach::text, true);
  execute 'set local role authenticated';
  insert into public.peldanos_sustituidos (workout_id, block_id, variation_index, description, structure, source)
    select w.id, w.block_id, w.variation_index, w.description, w.structure, w.source
    from public.workouts w
    where w.id = v_workout;
  get diagnostics v_archivada = row_count;
  select count(*) into v_vista from public.peldanos_sustituidos;
  execute 'reset role';

  v_anon := has_table_privilege('anon', 'public.peldanos_sustituidos', 'select');

  raise exception 'ENSAYO (nada se ha guardado): tabla=% politicas=% archivada_como_coach=% vista_como_coach=% anon_puede_leer=%',
    v_tabla, v_politicas, v_archivada, v_vista, v_anon::text;
end
$ensayo$;
