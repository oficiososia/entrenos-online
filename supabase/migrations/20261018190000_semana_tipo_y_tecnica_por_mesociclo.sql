-- =============================================================================
-- LA SEMANA TIPO Y LA TÉCNICA DE NATACIÓN DEL GRUPO, POR MESOCICLO (SIN APLICAR)
-- =============================================================================
--
-- Decisión del entrenador, 18-oct-2026: la «Semana tipo» del grupo y su
-- «Técnica de natación» pueden definirse POR MESOCICLO del plan del grupo, para
-- que cambiar un mesociclo no afecte a los anteriores y quede guardado cómo
-- organizó cada uno.
--
-- MODELO (lib/grupos/por-mesociclo.ts):
--   · Lo de la pestaña Grupo sigue siendo la BASE de toda la temporada: la
--     semana tipo en `periodization_day_preferences` del plan del grupo
--     (20261018150000) y la técnica en `athlete_groups.tecnica_natacion`
--     (20261017220000). Esta migración NO toca ninguna de las dos.
--   · Cada mesociclo puede tener la SUYA; si no, HEREDA la base. Se vuelve
--     propia con el primer toque en ese mesociclo (se copia la base y se aplica
--     el cambio sobre la copia) y vuelve a heredar con «Usar la de la temporada».
--
-- Qué añade:
--   · `mesocycles.semana_tipo_propia boolean not null default false` — la MARCA
--     de «este mesociclo tiene semana tipo propia». Hace falta además de las
--     filas porque una semana tipo propia VACÍA (el entrenador quita todos los
--     días de ese bloque) es distinta de «hereda la de la temporada»: sin la
--     marca, cero filas no distinguiría los dos casos.
--   · `mesocycles.tecnica_natacion jsonb null` — la técnica del mesociclo, con
--     la MISMA forma que `athlete_groups.tecnica_natacion`
--     ({"carencias": [...], "nota": "..."}). NULL = hereda la del grupo; la
--     propia vacía se guarda como {"carencias": [], "nota": null}.
--   · `mesocycle_day_preferences` — los días de la semana tipo propia de un
--     mesociclo, con las MISMAS reglas que la tabla base tras
--     20260803161121_day_preferences_multi_quality: la larga ÚNICA por
--     disciplina (índice único parcial) y la calidad una fila por día (UNIQUE
--     con day_of_week; el tope de MAX_QUALITY_PINS_PER_DISCIPLINE lo imponen el
--     código y zod, como en la base). Cuelga del mesociclo con ON DELETE
--     CASCADE: si el mapa quita un bloque, se va su semana tipo.
--   · RLS: `fn_mesocycle_managed_by_coach(mesocycle_id)`, el helper SECURITY
--     DEFINER que ya usan las otras tablas hijas de `mesocycles`
--     (`mesocycle_discipline_intent`, 20261014163000): resuelve mesociclo →
--     plan y cubre los dos dueños (atleta y grupo) desde 20261013200100. Las
--     columnas nuevas de `mesocycles` quedan bajo su política de siempre.
--
-- NO se toca `periodization_day_preferences` (scheduler, clonado, plantillas,
-- MCP… siguen igual).
--
-- SIN APLICAR, EL CÓDIGO FUNCIONA como hasta hoy (solo la base): la lectura
-- detecta el 42703 de las columnas y el 42P01 de la tabla, todos los
-- mesociclos heredan, el «＋» del grupo y Swim Pro usan la base, y al intentar
-- guardar algo de un mesociclo se dice «falta aplicar un cambio»
-- (`MENSAJE_POR_MESOCICLO_PENDIENTE`, lib/grupos/por-mesociclo-queries.ts).
--
-- REQUIERE 20261013200100_plan_del_grupo (aplicada): `fn_mesocycle_managed_by_coach`
-- con la rama del grupo.
--
-- Reversible:
--   drop table if exists public.mesocycle_day_preferences;
--   alter table public.mesocycles
--     drop column if exists semana_tipo_propia,
--     drop column if exists tecnica_natacion;
-- =============================================================================

alter table public.mesocycles
  add column if not exists semana_tipo_propia boolean not null default false,
  add column if not exists tecnica_natacion jsonb null;

comment on column public.mesocycles.semana_tipo_propia is
  'El mesociclo tiene semana tipo PROPIA (18-oct-2026): sus días en mesocycle_day_preferences (puede ser vacía). false = hereda la del plan (periodization_day_preferences).';

comment on column public.mesocycles.tecnica_natacion is
  'Técnica de natación PROPIA del mesociclo (18-oct-2026), misma forma que athlete_groups.tecnica_natacion: {"carencias": [...], "nota": texto}. NULL = hereda la del grupo; {"carencias": [], "nota": null} = propia vacía.';

create table if not exists public.mesocycle_day_preferences (
  id            uuid primary key default gen_random_uuid(),
  mesocycle_id  uuid not null references public.mesocycles(id) on delete cascade,
  discipline_id smallint not null references public.disciplines(id) on delete restrict,
  slot_kind     text not null check (slot_kind in ('larga', 'calidad')),
  day_of_week   smallint not null check (day_of_week between 1 and 7),
  created_at    timestamptz not null default now(),
  constraint mesocycle_day_preferences_pin_day_key unique (mesocycle_id, discipline_id, slot_kind, day_of_week)
);

-- La LARGA, única por (mesociclo, disciplina): mismo criterio y nombre-espejo que la base.
create unique index if not exists mesocycle_day_preferences_larga_unica_idx
  on public.mesocycle_day_preferences (mesocycle_id, discipline_id)
  where slot_kind = 'larga';

comment on table public.mesocycle_day_preferences is
  'Semana tipo PROPIA de un mesociclo (18-oct-2026): qué día va la larga (única por disciplina) y qué días —hasta 3, una fila por día— la calidad de cada disciplina. Solo cuenta si mesocycles.semana_tipo_propia; si no, rige la del plan (periodization_day_preferences).';

alter table public.mesocycle_day_preferences enable row level security;

drop policy if exists mesocycle_day_preferences_owner on public.mesocycle_day_preferences;
create policy mesocycle_day_preferences_owner on public.mesocycle_day_preferences
  for all
  to authenticated
  using (public.fn_mesocycle_managed_by_coach(mesocycle_id))
  with check (public.fn_mesocycle_managed_by_coach(mesocycle_id));

grant select, insert, update, delete on table public.mesocycle_day_preferences to authenticated;
