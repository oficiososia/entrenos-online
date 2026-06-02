-- Restringe writes en el catálogo global (workouts, workout_blocks) a coaches.
-- Antes: las policies *_write_authenticated permitían a CUALQUIER usuario
-- authenticated (incluido un atleta de entrenos-atleta) hacer INSERT/UPDATE/DELETE
-- sobre el catálogo compartido. Ahora exigimos profiles.role = 'coach'.
-- Reads se mantienen permisivos para que los atletas puedan leer los workouts
-- asignados a su periodización.

drop policy if exists "workouts_write_authenticated" on public.workouts;
drop policy if exists "workout_blocks_write_authenticated" on public.workout_blocks;

create policy "workouts_write_coach"
  on public.workouts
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

create policy "workout_blocks_write_coach"
  on public.workout_blocks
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
