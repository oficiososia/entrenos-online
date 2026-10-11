-- El atleta LEE los overrides de zona que le pone su entrenador.
--
-- SE APLICA A MANO en el SQL Editor del dashboard de Supabase. NO uses
-- `supabase db push`: hay drift entre el repo y la base remota y falla. Este
-- fichero existe para que el repo NO quede desincronizado del dashboard: es la
-- copia fiel de lo que se pegó allí.
--
-- ES IDEMPOTENTE a propósito (se puede volver a ejecutar entero sin romper):
-- cada policy va precedida de su `drop policy if exists`, y la función helper
-- va con `create or replace`.
--
-- ---------------------------------------------------------------------------
-- EL PROBLEMA
--
-- `public.athlete_zone_overrides` (tabla del repo del ENTRENADOR, migración
-- `entrenos-online/supabase/migrations/20260528010000_athlete_zone_overrides.sql`)
-- guarda el retoque MANUAL que el coach hace sobre UNA zona concreta de un
-- atleta. Ese valor MANDA sobre el rango calculado desde el umbral.
--
-- Su ÚNICA policy es `athlete_zone_overrides_coach_rw`:
--
--     create policy "athlete_zone_overrides_coach_rw" on public.athlete_zone_overrides
--       for all to authenticated
--       using (exists (select 1 from public.athletes a
--                      where a.id = athlete_zone_overrides.athlete_id
--                        and a.coach_id = auth.uid()))
--       with check (...igual...);
--
-- Con la sesión del ATLETA ese SELECT no da error: devuelve CERO filas. O sea
-- que en la app del atleta las zonas retocadas a mano por su entrenador se
-- veían con el valor CALCULADO, en silencio y sin un solo log. Dos apps
-- enseñando números distintos para la misma zona.
--
-- ---------------------------------------------------------------------------
-- LO QUE HACE ESTA MIGRACIÓN
--
--   1. Garantiza que existe `public.fn_athlete_is_self(uuid)` (ver más abajo).
--   2. Añade UNA policy de SELECT para el atleta dueño de la fila.
--
-- LO QUE **NO** HACE, a propósito:
--   · NO toca ni dropea `athlete_zone_overrides_coach_rw`. La escritura del
--     coach sigue exactamente igual.
--   · NO da INSERT/UPDATE/DELETE al atleta. El override es una decisión del
--     ENTRENADOR; el atleta solo la lee. (Misma doctrina que las propuestas de
--     umbral: gana el entrenador — `20260720120000_athlete_threshold_proposals.sql`
--     del repo del coach.)
--   · NO toca `athlete_thresholds`, `athlete_discipline_levels` ni
--     `level_thresholds`. Esas SIGUEN siendo coach-only y el atleta las sigue
--     sin ver. Se cierran, si se cierran, en otro sitio (vista
--     `athlete_prescription` del plan de convergencia).
--
-- ---------------------------------------------------------------------------
-- POR QUÉ EL `create or replace` DE `fn_athlete_is_self`
--
-- La función ya está definida en el repo del coach
-- (`20260720120000_athlete_threshold_proposals.sql`) y ESA es su fuente de
-- verdad. Se reproduce aquí LITERAL (mismo cuerpo, mismo `stable`, mismo
-- `security definer`, mismo `search_path`) por una razón operativa: las
-- migraciones se aplican A MANO y hay drift entre repos, así que no podemos
-- dar por hecho que la función esté en la base donde se pegue esto. Con el
-- `create or replace` la migración es segura EXISTA O NO: si ya está, la
-- reescribe con el mismo cuerpo (no-op); si no está, la crea.
--
-- Si algún día cambia el cuerpo en el repo del coach, hay que copiarlo aquí
-- también. No se "mejora" en este lado.
--
-- POR QUÉ LA FUNCIÓN Y NO UN `exists` EN LÍNEA: un `exists (select 1 from
-- athletes ...)` escrito dentro de la policy vuelve a evaluar la RLS de
-- `athletes` (que tiene sus propias policies), y esa expansión en cascada fue
-- la causa raíz de los timeouts 57014 que se arreglaron en el repo del coach
-- (`20260718120000_perf_indexes_57014.sql`,
-- `20260719100000_rls_security_definer_wa_zone_targets.sql`). Dentro de una
-- función SECURITY DEFINER el EXISTS salta la RLS y se evalúa una sola vez.
-- ---------------------------------------------------------------------------

-- 1) Helper SECURITY DEFINER — COPIA LITERAL del repo del coach.
create or replace function public.fn_athlete_is_self(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from athletes a
    where a.id = p_athlete_id and a.user_id = (select auth.uid())
  );
$$;

comment on function public.fn_athlete_is_self(uuid) is
  'true si el atleta ES el usuario autenticado (athletes.user_id). SECURITY DEFINER por el mismo motivo que fn_athlete_managed_by_coach.';

revoke execute on function public.fn_athlete_is_self(uuid) from anon, public;
grant execute on function public.fn_athlete_is_self(uuid) to authenticated;

-- 2) La policy de LECTURA del atleta. Solo SELECT, solo sus propias filas.
drop policy if exists "athlete_zone_overrides_athlete_read"
  on public.athlete_zone_overrides;
create policy "athlete_zone_overrides_athlete_read"
  on public.athlete_zone_overrides for select to authenticated
  using (public.fn_athlete_is_self(athlete_id));
