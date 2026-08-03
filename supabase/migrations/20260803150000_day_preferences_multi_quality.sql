-- MULTI-CALIDAD en el patrón semanal POR PLAN (autoría-directa-entrenador):
-- el coach quiere fijar VARIOS días de calidad por disciplina ("la calidad de
-- carrera va martes Y jueves") y el UNIQUE de 3 columnas de 20260731120000
-- (periodization_id, discipline_id, slot_kind) lo impedía — el segundo pin de
-- calidad chocaba con 23505.
--
-- MODELO NUEVO (el mismo en las 3 tablas hermanas; coach_week_pattern y
-- template_week_pattern nacen ya así en 20260803110000/20260803120000):
--   · 'larga'   → sigue ÚNICA por (plan, disciplina): índice único PARCIAL
--                 sobre slot_kind='larga' (un constraint UNIQUE no admite WHERE).
--   · 'calidad' → hasta 3 días por disciplina, una fila por día: el UNIQUE
--                 pasa a incluir day_of_week. El tope de 3 lo imponen zod y
--                 las funciones de escritura (MAX_QUALITY_PINS_PER_DISCIPLINE
--                 en lib/periodization/day-preferences.ts), no SQL — un CHECK
--                 por-fila no puede contar filas hermanas y un trigger sería
--                 desproporcionado para un tope de UX.
--
-- SIN REESCRITURA DE DATOS: el UNIQUE viejo era estrictamente más restrictivo
-- que el nuevo (≤1 fila por par ⇒ imposible violar ni el UNIQUE de 4 columnas
-- ni el parcial de la larga), así que solo cambian constraints e índices.
--
-- IDEMPOTENTE y deploy-gated: el código multi-pin llega a producción ANTES que
-- esta migración. Con la tabla vieja, el 2º pin de calidad devuelve un mensaje
-- claro pidiendo aplicar esta migración (ver
-- MULTI_QUALITY_MIGRATION_PENDING_MESSAGE en day-preferences.ts) — la página
-- degrada a 1 pin, nunca rompe.

-- 1) Fuera el UNIQUE viejo de 3 columnas. Su nombre lo generó Postgres al
--    crear la tabla (UNIQUE inline sin nombre), así que se localiza por sus
--    columnas exactas en vez de asumirlo.
do $$
declare
  con_name text;
begin
  select c.conname
    into con_name
  from pg_constraint c
  where c.conrelid = 'public.periodization_day_preferences'::regclass
    and c.contype = 'u'
    and (
      select array_agg(a.attname order by a.attname)
      from unnest(c.conkey) as k
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k
    ) = array['discipline_id', 'periodization_id', 'slot_kind']::name[];

  if con_name is not null then
    execute format(
      'alter table public.periodization_day_preferences drop constraint %I',
      con_name
    );
  end if;
end $$;

-- 2) UNIQUE nuevo (con day_of_week): mismo (plan, disciplina, tipo) en días
--    distintos sí; el mismo día dos veces no. Nombre explícito — espejo de
--    coach_week_pattern_pin_day_key / template_week_pattern_pin_day_key — para
--    que PostgREST pueda usarlo como árbitro de ON CONFLICT.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.periodization_day_preferences'::regclass
      and conname = 'periodization_day_preferences_pin_day_key'
  ) then
    alter table public.periodization_day_preferences
      add constraint periodization_day_preferences_pin_day_key
      unique (periodization_id, discipline_id, slot_kind, day_of_week);
  end if;
end $$;

-- 3) La LARGA sigue única por (plan, disciplina): índice único PARCIAL, mismo
--    criterio y nombre-espejo que en las tablas hermanas.
create unique index if not exists periodization_day_preferences_larga_unica_idx
  on public.periodization_day_preferences (periodization_id, discipline_id)
  where slot_kind = 'larga';

-- 4) Comentarios al día con el modelo nuevo.
comment on table public.periodization_day_preferences is
  'Patrón semanal declarado por el coach POR PLAN: qué día va la sesión larga (única por disciplina, índice parcial) y qué días —hasta 3, una fila por día— la calidad de cada disciplina. El scheduler (session-scheduler.ts, ScheduleConstraints.pinnedDays) lo obedece ANTES de sus heurísticas de reparto de días; si un día no está disponible o choca con otro pin, cae a la heurística y lo reporta como aviso (calendario_ajustado, canal ya existente de plan_warnings); dos pines de calidad de la misma disciplina a <48h se respetan (el pin del coach manda) pero también se avisan. No dispara regeneración por sí sola: se aplica en el siguiente Rellenar/Regenerar de la foto.';

comment on column public.periodization_day_preferences.slot_kind is
  'larga (la sesión LARGA/isLong de la disciplina; única por disciplina) | calidad (una de sus sesiones DURAS Z4+; hasta 3 días por disciplina, una fila por día — tope en zod/aplicación, no en SQL).';

comment on column public.periodization_day_preferences.day_of_week is
  'Día de la semana fijado por el coach para este (periodization, discipline, slot_kind). 1=lunes..7=domingo, mismo convenio que athletes.available_days. Con slot_kind=calidad puede haber varias filas (varios días) para la misma disciplina.';
