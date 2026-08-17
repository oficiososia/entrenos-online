-- F1 (docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md
-- §L1 — "patrón de días"): el
-- entrenador declara, POR PLAN, en qué día de la semana va la sesión LARGA y
-- la de CALIDAD de cada disciplina ("la larga de bici va el domingo, la
-- calidad de carrera el martes"). Hasta ahora no existía dónde fijarlo:
-- scheduleWeek (lib/periodization/session-scheduler.ts) decidía TODO por
-- heurística (weekendScore/stridePack/farthestFreeDay), con solo
-- athletes.available_days como restricción real. Esta tabla es la fuente que
-- el scheduler obedece ANTES de esas heurísticas (ScheduleConstraints.
-- pinnedDays); las heurísticas siguen siendo el fallback cuando no hay pin, o
-- cuando el pin no se puede honrar (día no disponible / disputado por otro
-- pin — el conflicto se reporta como aviso, nunca en silencio).
--
-- Guardar una preferencia NO regenera nada automáticamente (el motor
-- "propone, no pisa"): se aplica en el siguiente Rellenar/Regenerar de la foto.
create table public.periodization_day_preferences (
  id               uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  discipline_id    smallint not null references public.disciplines(id) on delete restrict,
  -- 'larga'   = la sesión LARGA (isLong) de esta disciplina esa semana.
  -- 'calidad' = una de sus sesiones DURAS (Z4+); si la disciplina tiene más
  --             esa semana, las demás se empaquetan alrededor respetando
  --             minRestDaysBetweenHard (ver session-scheduler.ts).
  slot_kind        text not null check (slot_kind in ('larga', 'calidad')),
  -- Mismo convenio que athletes.available_days: 1=lunes .. 7=domingo (ISO).
  day_of_week      smallint not null check (day_of_week between 1 and 7),
  created_at       timestamptz not null default now(),
  unique (periodization_id, discipline_id, slot_kind)
);

create index periodization_day_preferences_periodization_idx
  on public.periodization_day_preferences (periodization_id);

comment on table public.periodization_day_preferences is
  'Patrón semanal declarado por el coach POR PLAN: qué día de la semana fija la sesión larga o la de calidad de cada disciplina. El scheduler (session-scheduler.ts, ScheduleConstraints.pinnedDays) lo obedece ANTES de sus heurísticas de reparto de días; si el día no está disponible o choca con otro pin, cae a la heurística y lo reporta como aviso (calendario_ajustado, canal ya existente de plan_warnings). No dispara regeneración por sí sola: se aplica en el siguiente Rellenar/Regenerar de la foto.';

comment on column public.periodization_day_preferences.slot_kind is
  'larga (la sesión LARGA/isLong de la disciplina) | calidad (una de sus sesiones DURAS Z4+).';

comment on column public.periodization_day_preferences.day_of_week is
  'Día de la semana fijado por el coach para este (periodization, discipline, slot_kind). 1=lunes..7=domingo, mismo convenio que athletes.available_days.';

alter table public.periodization_day_preferences enable row level security;

-- Mismo patrón encadenado que las tablas hermanas de periodización
-- (periodization_id -> periodizations -> athletes.coach_id): ver
-- mesocycles_owner (20260524190000_periodization_schema.sql) y
-- plan_warnings_owner (20260711130000_plan_warnings.sql) — esta última es la
-- más reciente con la MISMA profundidad de cadena (2 saltos) y NO usa los
-- helpers SECURITY DEFINER de 20260629110000: esos existen para cadenas de
-- 3-4 saltos (microcycle_id/session_id) que sí medían timeouts 57014 por RLS
-- anidada; una cadena de 2 saltos como esta no los necesita.
create policy periodization_day_preferences_owner on public.periodization_day_preferences
  for all
  using (exists (
    select 1
    from public.periodizations p
    join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1
    from public.periodizations p
    join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_id and a.coach_id = auth.uid()
  ));
