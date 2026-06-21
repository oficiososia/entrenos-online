-- ============================================================
-- F1 — Esquema: familia de entrenos + propagación por niveles
-- Spec: docs/specs/familia-propagacion-niveles/design.md §3.2
-- Aditivo / no-destructivo. progression_rules se conserva físicamente.
-- ============================================================

-- ---------------------------------------------------------------
-- 1. Tabla workout_families
-- ---------------------------------------------------------------
create table if not exists public.workout_families (
  id                 uuid        primary key default gen_random_uuid(),
  discipline_id      int         not null references public.disciplines(id),
  zone_id            int         not null references public.zones(id),
  objective_id       int         not null references public.objectives(id),
  -- NULL → seed canónico (coach único); no-null → coach propietario
  owner_user_id      uuid        references auth.users(id),
  -- Ancla canónica = el workout_block de nivel 10 de la familia.
  -- ON DELETE SET NULL: si el N10 se borra la familia queda sin ancla (caso §8).
  canonical_block_id int         references public.workout_blocks(id) on delete set null,
  -- Identidad del entreno lógico (§3.3). Los derivados N1–N9 muestran
  -- este nombre; no llevan nombre propio (decisión cerrada §10.1.4).
  name               text,
  notes              text,
  -- Regla de escalado canónica (fuente de verdad, §5.3).
  -- NULL → motor usa defaultScalingRule(zone, methodology, phase).
  -- Forma compatible con ProgressionRules en block-resolver.ts:38-44.
  scaling_rule       jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- Una familia por coordenada (disciplina × zona × objetivo) y owner.
  unique (discipline_id, zone_id, objective_id, owner_user_id)
);

-- Trigger updated_at (reutiliza la función touch_updated_at ya existente)
create trigger workout_families_updated_at
  before update on public.workout_families
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------
-- 2. RLS en workout_families — mismo patrón que workout_blocks
--    (20260525160000 + 20260603130000):
--    - lectura: cualquier authenticated
--    - escritura: solo coach (profiles.role = 'coach')
-- ---------------------------------------------------------------
alter table public.workout_families enable row level security;

create policy "workout_families_read_authenticated"
  on public.workout_families
  for select
  to authenticated
  using (true);

create policy "workout_families_write_coach"
  on public.workout_families
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'coach'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'coach'
    )
  );

-- ---------------------------------------------------------------
-- 3. Columnas adicionales en workout_blocks (§3.2)
-- ---------------------------------------------------------------
alter table public.workout_blocks
  add column if not exists family_id                  uuid        references public.workout_families(id) on delete set null,
  add column if not exists level_locked               boolean     not null default false,
  add column if not exists derived_from_canonical_at  timestamptz;

create index if not exists idx_workout_blocks_family
  on public.workout_blocks(family_id);

-- ---------------------------------------------------------------
-- 4. Columna adicional en workouts (§3.2)
-- ---------------------------------------------------------------
alter table public.workouts
  add column if not exists peldano_locked boolean not null default false;

-- ---------------------------------------------------------------
-- 5. Backfill: copiar progression_rules → workout_families.scaling_rule
--    donde exista.
--    Estrategia (§3.2, §7.3):
--    - Para cada terna (discipline_id, zone_id, objective_id, owner_user_id)
--      tomar el workout_block con el nivel (n) más alto que tenga
--      progression_rules no-null.
--    - Crear la familia (si no existe) con ese scaling_rule y
--      canonical_block_id = el block de nivel n=10 en esa terna
--      (o el más alto disponible si no hay n=10).
--    - No se crea family_id en los blocks: eso se hace en F5
--      (migración retroactiva con confirmación del coach).
--    - progression_rules queda físicamente; nada nuevo la lee como fuente.
-- ---------------------------------------------------------------
do $$
declare
  rec record;
  new_family_id uuid;
  canonical_id  int;
begin
  for rec in
    -- Una fila por terna: toma el block con el nivel más alto
    -- que tenga progression_rules definidas.
    select distinct on (wb.discipline_id, wb.zone_id, wb.objective_id, wb.owner_user_id)
      wb.discipline_id,
      wb.zone_id,
      wb.objective_id,
      wb.owner_user_id,
      wb.progression_rules   as scaling_rule,
      wb.id                  as source_block_id,
      al.n                   as level_n
    from public.workout_blocks wb
    join public.athlete_levels al on al.id = wb.level_id
    where wb.progression_rules is not null
    order by
      wb.discipline_id,
      wb.zone_id,
      wb.objective_id,
      wb.owner_user_id,
      al.n desc          -- nivel más alto primero
  loop
    -- Buscar el block canónico (n=10) de la misma terna; si no existe
    -- usar el block con el nivel más alto (source_block_id ya lo es).
    select wb.id into canonical_id
    from public.workout_blocks wb
    join public.athlete_levels al on al.id = wb.level_id
    where wb.discipline_id = rec.discipline_id
      and wb.zone_id       = rec.zone_id
      and wb.objective_id  = rec.objective_id
      and (wb.owner_user_id = rec.owner_user_id
           or (wb.owner_user_id is null and rec.owner_user_id is null))
      and al.n = 10
    limit 1;

    if canonical_id is null then
      canonical_id := rec.source_block_id;
    end if;

    -- Upsert la familia (la terna puede ya existir si se re-ejecuta la migración)
    insert into public.workout_families (
      discipline_id,
      zone_id,
      objective_id,
      owner_user_id,
      canonical_block_id,
      scaling_rule
    )
    values (
      rec.discipline_id,
      rec.zone_id,
      rec.objective_id,
      rec.owner_user_id,
      canonical_id,
      rec.scaling_rule
    )
    on conflict (discipline_id, zone_id, objective_id, owner_user_id)
    do update set
      scaling_rule       = excluded.scaling_rule,
      canonical_block_id = coalesce(workout_families.canonical_block_id, excluded.canonical_block_id),
      updated_at         = now()
    where workout_families.scaling_rule is null;  -- no pisar si ya tenía regla

  end loop;

  raise notice 'Backfill workout_families.scaling_rule completado.';
end $$;
