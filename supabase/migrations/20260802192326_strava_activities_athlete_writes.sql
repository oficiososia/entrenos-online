-- La cadena Strava -> TSS -> CTL -> PMC nunca escribio nada desde la app.
--
-- `strava_activities` tenia SOLO politicas de SELECT (una para el atleta, otra
-- para su coach). Los dos unicos caminos de escritura que salen de una sesion
-- `authenticated` casaban por tanto con 0 filas:
--
--   1) `manuallyPairActivity`  -> matched_assignment_id, manual_pair
--      (app/(app)/strava/pair-actions.ts)
--   2) `backfillTssForAthlete` -> tss, if_factor
--      (lib/strava/metrics-backfill.ts, llamado desde /zonas, /api/strava/sync,
--       /api/strava/recompute-tss y, en el repo del coach, desde
--       /api/coach/recompute-tss/[athleteId])
--
-- Y ahi esta el veneno: cuando RLS deja un UPDATE en 0 filas, PostgREST NO
-- devuelve error — responde 204. El codigo veia `error === null`, contaba la
-- fila como actualizada e informaba de un exito que no habia ocurrido. Con
-- FTP = 193 W guardado en `athlete_physiology`, las 54 actividades del atleta
-- de prueba seguian con `tss` a null y su CTL a 0, y la pantalla decia que
-- todo habia ido bien.
--
-- Aqui se abre esa escritura, y solo esa, por los dos ejes:
--
--   * Por COLUMNA (grant): unicamente las 4 que el producto deja tocar. Esto
--     es una REDUCCION de privilegio frente a hoy, donde `authenticated` tiene
--     UPDATE sobre la tabla entera (el default de Supabase) y lo unico que lo
--     frenaba era la ausencia de politica. Nadie mas escribe esta tabla desde
--     una sesion de usuario: comprobado en los dos repos.
--
--   * Por FILA (RLS): el atleta dueno de la actividad, o el coach de ese
--     atleta — exactamente los mismos duenos que ya definen las dos politicas
--     de lectura de arriba.
--
-- El webhook de Strava no se toca: entra por las RPC SECURITY DEFINER de
-- 20260731120000_strava_webhook_rpcs.sql y no depende de estos permisos. El
-- emparejado automatico tampoco: `auto_match_activity_to_assignment` tambien
-- es SECURITY DEFINER.

revoke update on public.strava_activities from authenticated;

grant update (tss, if_factor, matched_assignment_id, manual_pair)
  on public.strava_activities to authenticated;

drop policy if exists strava_activities_athlete_update on public.strava_activities;
create policy strava_activities_athlete_update
  on public.strava_activities
  for update
  to authenticated
  using (
    exists (
      select 1 from public.athletes a
       where a.id = strava_activities.athlete_id
         and a.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.athletes a
       where a.id = strava_activities.athlete_id
         and a.user_id = auth.uid()
    )
  );

drop policy if exists strava_activities_coach_update on public.strava_activities;
create policy strava_activities_coach_update
  on public.strava_activities
  for update
  to authenticated
  using (
    exists (
      select 1 from public.athletes a
       where a.id = strava_activities.athlete_id
         and a.coach_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.athletes a
       where a.id = strava_activities.athlete_id
         and a.coach_id = auth.uid()
    )
  );

-- `athlete_physiology.updated_at` se quedo congelado en la fecha de creacion
-- (29/05) por un motivo mas tonto: la columna existe, ningun escritor la pone
-- y la tabla no tenia trigger. Se engancha `touch_updated_at()` — el mismo que
-- ya usan otras 4 tablas y el unico de los dos que fija `search_path` — para
-- que la fecha sea cierta escriba quien escriba: el atleta desde /zonas o el
-- coach desde su panel de umbrales.
drop trigger if exists athlete_physiology_touch_updated_at on public.athlete_physiology;
create trigger athlete_physiology_touch_updated_at
  before update on public.athlete_physiology
  for each row execute function public.touch_updated_at();
