-- Semana tipo del COACH (autoría-directa-entrenador): hasta ahora el patrón de
-- días ("la larga de bici va el domingo, la calidad de carrera el martes") se
-- declaraba PLAN A PLAN en `periodization_day_preferences` (20260731120000).
-- Un coach que trabaja siempre igual repetía los mismos pines en cada alta.
-- Esta tabla guarda ese patrón UNA vez, como DEFAULT del coach (no del plan):
--
--   - Al CREAR un plan (createPeriodization, app/(app)/periodization/actions.ts)
--     el default se COPIA como filas nuevas de `periodization_day_preferences`
--     (seed por plan, ver lib/periodization/coach-week-pattern.ts). A partir de
--     ahí cada plan es dueño de sus pines: el coach los ajusta por plan sin
--     tocar el default, y editar el default NO toca ningún plan ya creado
--     (son filas independientes, no hay FK entre ambas tablas a propósito).
--   - La siembra NUNCA pisa una preferencia explícita ya presente en el plan
--     (mergeDefaultsIntoPlan rellena solo pares disciplina×tipo vacíos, y el
--     INSERT va con ON CONFLICT DO NOTHING sobre el UNIQUE del plan).
--
-- Misma gramática MULTI-CALIDAD que la tabla espejo por plan (modelo de
-- 20260803150000_day_preferences_multi_quality): la LARGA sigue siendo única
-- por (coach, disciplina); la CALIDAD admite varios días por disciplina — una
-- fila por día, UNIQUE por (coach, disciplina, tipo, día). El tope de 3 pines
-- de calidad por disciplina lo imponen zod y las funciones de escritura
-- (MAX_QUALITY_PINS_PER_DISCIPLINE en lib/periodization/day-preferences.ts),
-- no SQL: un CHECK por-fila no puede contar filas hermanas y un trigger sería
-- desproporcionado para un tope de UX.
create table public.coach_week_pattern (
  id            uuid primary key default gen_random_uuid(),
  -- El dueño es el USUARIO coach directamente (auth.users), no un atleta ni un
  -- plan: el patrón existe antes que cualquier plan. on delete cascade: si el
  -- usuario se borra, su default se va con él.
  coach_id      uuid not null references auth.users(id) on delete cascade,
  discipline_id smallint not null references public.disciplines(id) on delete restrict,
  -- Mismo dominio que periodization_day_preferences.slot_kind:
  -- 'larga'   = la sesión LARGA (isLong) de esa disciplina en la semana.
  -- 'calidad' = una de sus sesiones DURAS (Z4+).
  slot_kind     text not null check (slot_kind in ('larga', 'calidad')),
  -- Mismo convenio que athletes.available_days y
  -- periodization_day_preferences.day_of_week: 1=lunes .. 7=domingo (ISO).
  day_of_week   smallint not null check (day_of_week between 1 and 7),
  created_at    timestamptz not null default now(),
  -- Multi-calidad: el mismo (coach, disciplina, tipo) puede repetirse en días
  -- distintos; el MISMO día dos veces no. Con nombre explícito para que
  -- PostgREST pueda usarla como árbitro de ON CONFLICT si algún día hace falta.
  constraint coach_week_pattern_pin_day_key
    unique (coach_id, discipline_id, slot_kind, day_of_week)
);

-- La LARGA sigue siendo ÚNICA por (coach, disciplina): índice único PARCIAL
-- (un constraint UNIQUE no admite WHERE). Es la mitad "larga" del modelo
-- multi-calidad — la calidad multiplica días, la larga no.
create unique index coach_week_pattern_larga_unica_idx
  on public.coach_week_pattern (coach_id, discipline_id)
  where slot_kind = 'larga';

-- Sin índice extra sobre coach_id: el índice que respalda el UNIQUE
-- (coach_id, discipline_id, slot_kind, day_of_week) ya sirve las búsquedas por
-- coach_id (prefijo del índice compuesto). La tabla espejo por plan sí creó
-- uno aparte, pero era redundante por el mismo motivo — aquí no se repite.

comment on table public.coach_week_pattern is
  'Semana tipo del COACH: su patrón de días por defecto (qué día va la sesión larga y qué días —hasta 3— la calidad de cada disciplina), declarado UNA vez y reutilizado en cada alta de plan. Modelo multi-calidad: larga única por (coach, disciplina) vía índice parcial; calidad una fila por día con UNIQUE (coach, disciplina, tipo, día) y tope de 3 en zod/aplicación. Relación con periodization_day_preferences: esto es el DEFAULT y aquello la copia POR PLAN — al crear una periodización, createPeriodization siembra periodization_day_preferences copiando estas filas (solo los pares disciplina×tipo que el plan no tenga ya fijados; ON CONFLICT DO NOTHING). Después cada plan vive su vida: editar este default NO modifica planes existentes, y editar los pines de un plan no modifica el default. Sin la tabla desplegada la feature se oculta (el código degrada ante 42P01, ver lib/periodization/coach-week-pattern.ts).';

comment on column public.coach_week_pattern.coach_id is
  'Usuario coach dueño del patrón (auth.users). RLS directa coach_id = auth.uid(): a diferencia de periodization_day_preferences (cadena periodization→athlete→coach), aquí no hay plan ni atleta por el que encadenar.';

comment on column public.coach_week_pattern.discipline_id is
  'Disciplina del pin (disciplines.id). on delete restrict: borrar una disciplina del catálogo exige limpiar antes los defaults que la usan — mismo criterio que la tabla espejo por plan.';

comment on column public.coach_week_pattern.slot_kind is
  'larga (la sesión LARGA/isLong de la disciplina; única por disciplina) | calidad (una de sus sesiones DURAS Z4+; hasta 3 días por disciplina, una fila por día). Mismo dominio que periodization_day_preferences.slot_kind — al sembrar se copia tal cual.';

comment on column public.coach_week_pattern.day_of_week is
  'Día de la semana por defecto para este (coach, disciplina, slot_kind). 1=lunes..7=domingo, mismo convenio que athletes.available_days y periodization_day_preferences.day_of_week. Con slot_kind=calidad puede haber varias filas (varios días) para la misma disciplina.';

alter table public.coach_week_pattern enable row level security;

-- RLS directa (sin cadena): el patrón es del usuario autenticado y de nadie
-- más. Mismo patrón que athletes_owner (20260524180000), la política de 2
-- saltos de periodization_day_preferences no aplica aquí porque no hay
-- entidad intermedia.
create policy coach_week_pattern_owner on public.coach_week_pattern
  for all
  using (coach_id = auth.uid())
  with check (coach_id = auth.uid());
