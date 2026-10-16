-- =============================================================================
-- BLOQUES SIN DUEÑO · su cabecera la puede escribir el entrenador (SIN APLICAR)
-- =============================================================================
--
-- ⚠ LA APLICA EL DUEÑO en el editor SQL de Supabase. Antes, si quiere, el
--   ensayo: `ENSAYO_20261016120000_bloques_sin_dueno_cabecera.sql` (termina en
--   error a propósito y no deja nada).
--   Sin esta migración el código NO falla en silencio: escribir el peldaño 1 de
--   un nivel sin dueño (o deshacer su cabecera) devuelve «Falta aplicar la
--   migración de los niveles sin dueño» ANTES de escribir el peldaño
--   (`escribirCabeceraDelBloque`, lib/library/catalog-cell-core.ts).
--
-- QUÉ
--   Una política de UPDATE en `workout_blocks` para los bloques SIN dueño
--   (`owner_user_id IS NULL`, el catálogo compartido: 130 de 502 el 16-oct),
--   para cualquier entrenador: la MISMA regla con la que ya se escriben sus
--   peldaños (`workouts_write_coach`) y con la que se archivan
--   (`peldanos_sustituidos`). Hasta hoy solo existía `workout_blocks_update_own`
--   (dueño = auth.uid()), así que escribir la cabecera de uno sin dueño
--   (el peldaño 1, o el «Deshacer» de su cabecera) cambiaba CERO filas y el
--   código lo daba por bueno.
--
-- LO QUE NO HACE
--   No reclama: el `with check` exige que el bloque SIGA sin dueño, y como las
--   políticas de UPDATE combinan sus WITH CHECK con OR (el de `update_own`
--   dejaría ponerse de dueño), un disparador lo cierra para la sesión de la app
--   (`authenticated`/`anon`). El único reclamo del catálogo fue la migración
--   20260620180000, de una vez y como administrador.
--
-- IDEMPOTENTE: `drop policy if exists`.
--
-- Reversible:
--   drop trigger if exists workout_blocks_sin_reclamo on public.workout_blocks;
--   drop function if exists public.workout_blocks_sin_reclamo();
--   drop policy if exists workout_blocks_update_sin_dueno on public.workout_blocks;
-- =============================================================================

drop policy if exists workout_blocks_update_sin_dueno on public.workout_blocks;
create policy workout_blocks_update_sin_dueno on public.workout_blocks
  for update to authenticated
  using (
    owner_user_id is null
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach')
  )
  with check (
    owner_user_id is null
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach')
  );

-- Las políticas de UPDATE se combinan con OR también en su WITH CHECK: sin
-- esto, el de `update_own` (dueño = auth.uid()) dejaría a un entrenador
-- ponerse de dueño de un nivel sin dueño. Con la sesión de la app, no se puede.
create or replace function public.workout_blocks_sin_reclamo()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.owner_user_id is null and new.owner_user_id is not null and current_user in ('authenticated', 'anon') then
    raise exception 'Un nivel sin dueño no se reclama al escribirlo.' using errcode = '42501';
  end if;
  return new;
end
$$;
drop trigger if exists workout_blocks_sin_reclamo on public.workout_blocks;
create trigger workout_blocks_sin_reclamo before update of owner_user_id on public.workout_blocks
  for each row execute function public.workout_blocks_sin_reclamo();
