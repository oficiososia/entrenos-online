-- APLICADA (version 20260719110000 en supabase_migrations.schema_migrations).
-- Comprobado 2026-08-29 contra la base: la unica fila de `athlete_physiology`
-- trae ftp_watts=193, max_hr=220 y css_swim_s_per_100m=70, que es justo lo que
-- este backfill copia desde `athlete_thresholds` (1 fila). La cabecera decia
-- "DEPLOY-GATED: NO aplicada por el agente" y era falso.
--
-- Hallazgo #8 Review 2.0 — unificación de los dos paneles de umbrales de
-- /athletes/[id] (pestaña Zonas). Hasta ahora convivían DOS almacenes del
-- mismo concepto sin sincronizar:
--
--   · athlete_thresholds  (fila por disciplina) → alimenta las zonas Z1-Z8
--     (natación/carrera en seg de ritmo; ciclismo en W/kg).
--   · athlete_physiology  (fila única por atleta) → alimenta el TSS/IF de
--     actividades Strava y la curva PMC (ciclismo en vatios ABSOLUTOS).
--
-- El write-path ya quedó unificado en la app (upsertAthleteThreshold espeja
-- cada guardado hacia athlete_physiology). Esta migración hace el BACKFILL
-- one-shot de los datos históricos: copia el valor del panel de abajo
-- (athlete_thresholds, el que los coaches SÍ rellenaban) a los huecos del de
-- arriba (athlete_physiology, el que TSS/PMC lee y estaba vacío).
--
-- Dirección ÚNICA thresholds → physiology, y SOLO huecos (ningún valor
-- existente de athlete_physiology se pisa): las zonas no cambian para nadie
-- y el TSS solo GANA datos. Idempotente: re-ejecutarla no cambia nada.
--
-- Ciclismo: vatios = round(W/kg × athletes.body_weight_kg); sin peso no se
-- puede derivar y el hueco se queda como está (el panel avisa al coach).
-- updated_at: se conserva la fecha real de la medición (athlete_thresholds
-- .updated_at) para no falsear la frescura F7; updated_by queda NULL
-- (backfill de sistema, no una edición humana).

-- ---------------------------------------------------------------------------
-- 1. Atletas CON umbrales y SIN fila en athlete_physiology → INSERT.
-- ---------------------------------------------------------------------------
insert into public.athlete_physiology
  (athlete_id, css_swim_s_per_100m, threshold_pace_s_per_km, ftp_watts, updated_at)
select
  a.id,
  swim.threshold_pace_seconds,
  run.threshold_pace_seconds,
  case
    when bike.threshold_cycling_decimal is not null
     and a.body_weight_kg is not null and a.body_weight_kg > 0
    then round(bike.threshold_cycling_decimal * a.body_weight_kg)::int
  end,
  greatest(
    coalesce(swim.updated_at, 'epoch'::timestamptz),
    coalesce(run.updated_at, 'epoch'::timestamptz),
    coalesce(bike.updated_at, 'epoch'::timestamptz)
  )
from public.athletes a
left join public.athlete_thresholds swim
  on swim.athlete_id = a.id and swim.discipline_id = 1
left join public.athlete_thresholds run
  on run.athlete_id = a.id and run.discipline_id = 3
left join public.athlete_thresholds bike
  on bike.athlete_id = a.id and bike.discipline_id = 2
where not exists (
    select 1 from public.athlete_physiology ap where ap.athlete_id = a.id
  )
  and (
    swim.threshold_pace_seconds is not null
    or run.threshold_pace_seconds is not null
    or (
      bike.threshold_cycling_decimal is not null
      and a.body_weight_kg is not null and a.body_weight_kg > 0
    )
  )
on conflict (athlete_id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Filas de athlete_physiology existentes con HUECOS rellenables → UPDATE.
--    coalesce(ap.columna, relleno): solo escribe donde había NULL.
-- ---------------------------------------------------------------------------
update public.athlete_physiology ap
set
  css_swim_s_per_100m =
    coalesce(ap.css_swim_s_per_100m, swim.threshold_pace_seconds),
  threshold_pace_s_per_km =
    coalesce(ap.threshold_pace_s_per_km, run.threshold_pace_seconds),
  ftp_watts = coalesce(
    ap.ftp_watts,
    case
      when bike.threshold_cycling_decimal is not null
       and a.body_weight_kg is not null and a.body_weight_kg > 0
      then round(bike.threshold_cycling_decimal * a.body_weight_kg)::int
    end
  ),
  -- La fila gana la fecha del umbral más reciente que aporte dato (nunca
  -- retrocede respecto a la suya).
  updated_at = greatest(
    ap.updated_at,
    coalesce(swim.updated_at, ap.updated_at),
    coalesce(run.updated_at, ap.updated_at),
    coalesce(bike.updated_at, ap.updated_at)
  )
from public.athletes a
left join public.athlete_thresholds swim
  on swim.athlete_id = a.id and swim.discipline_id = 1
left join public.athlete_thresholds run
  on run.athlete_id = a.id and run.discipline_id = 3
left join public.athlete_thresholds bike
  on bike.athlete_id = a.id and bike.discipline_id = 2
where ap.athlete_id = a.id
  and (
    (ap.css_swim_s_per_100m is null and swim.threshold_pace_seconds is not null)
    or (ap.threshold_pace_s_per_km is null and run.threshold_pace_seconds is not null)
    or (
      ap.ftp_watts is null
      and bike.threshold_cycling_decimal is not null
      and a.body_weight_kg is not null and a.body_weight_kg > 0
    )
  );
