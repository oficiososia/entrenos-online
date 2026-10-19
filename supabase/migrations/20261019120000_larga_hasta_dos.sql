-- =============================================================================
-- HASTA DOS DÍAS DE LARGA POR DISCIPLINA EN LA SEMANA TIPO (SIN APLICAR)
-- =============================================================================
--
-- Petición del entrenador, 19-oct-2026: «ponlos por si acaso en algún momento
-- queremos eso» — poder marcar hasta 2 días de larga por disciplina en las
-- preferencias de la semana tipo (no obligatorio; lo normal sigue siendo 1).
--
-- Hoy la larga es ÚNICA por (plan, disciplina) por un índice único PARCIAL
-- sobre slot_kind = 'larga'. Esta migración quita ese índice en las tres tablas
-- de patrón semanal que lo tenían:
--   · periodization_day_preferences (20260803161121)  — la semana tipo del plan
--     (atleta y grupo);
--   · coach_week_pattern            (20260803161009)  — la semana tipo del
--     entrenador (la propuesta con la que arranca el grupo);
--   · template_week_pattern         (20260803161058)  — la de las plantillas.
-- (La de mesocycle_day_preferences, 20261018190000, nace ya sin él: editada
-- antes de aplicarse.)
--
-- El UNIQUE (…, slot_kind, day_of_week) de cada tabla se queda: el mismo día
-- no se repite. El TOPE de 2 largas por disciplina no está en SQL (como el de
-- 3 de calidad): lo imponen el código y zod, con un parámetro con nombre,
-- MAX_LONG_PINS_PER_DISCIPLINE (lib/periodization/day-preferences.ts).
--
-- SIN REESCRITURA DE DATOS: el índice viejo era más restrictivo que lo que
-- queda, así que ninguna fila existente puede violar nada.
--
-- SIN APLICAR, EL CÓDIGO FUNCIONA como hasta hoy: la 2ª larga de una
-- disciplina choca con el índice (23505) y se dice
-- `LARGA_DOBLE_MIGRATION_PENDING_MESSAGE` («falta aplicar la migración
-- pendiente…») sin guardar nada; la siembra de la propuesta se queda con la
-- primera larga por disciplina. Nada se rompe.
--
-- Qué hace el motor con la 2ª larga: hoy sigue generando UNA larga por
-- disciplina y semana; la colocación usa el PRIMER día marcado libre (por día
-- de la semana). Partir la larga en dos es una decisión de doctrina pendiente
-- (docs/PENDIENTES.md, «Dudas para el entrenador»).
--
-- Reversible (solo si NINGUNA disciplina tiene ya dos largas en el mismo plan,
-- plantilla o semana tipo; si las hay, el índice no se puede crear — quita
-- antes la sobrante):
--   create unique index if not exists periodization_day_preferences_larga_unica_idx
--     on public.periodization_day_preferences (periodization_id, discipline_id)
--     where slot_kind = 'larga';
--   create unique index if not exists coach_week_pattern_larga_unica_idx
--     on public.coach_week_pattern (coach_id, discipline_id)
--     where slot_kind = 'larga';
--   create unique index if not exists template_week_pattern_larga_unica_idx
--     on public.template_week_pattern (template_id, discipline_id)
--     where slot_kind = 'larga';
--   create unique index if not exists mesocycle_day_preferences_larga_unica_idx
--     on public.mesocycle_day_preferences (mesocycle_id, discipline_id)
--     where slot_kind = 'larga';
-- =============================================================================

drop index if exists public.periodization_day_preferences_larga_unica_idx;
drop index if exists public.coach_week_pattern_larga_unica_idx;
drop index if exists public.template_week_pattern_larga_unica_idx;
-- Por si el 20261018190000 se aplicó ANTES de editarse (con el índice):
drop index if exists public.mesocycle_day_preferences_larga_unica_idx;

comment on table public.periodization_day_preferences is
  'Patrón semanal declarado por el coach POR PLAN: qué días van la sesión larga (normalmente 1, hasta 2 por disciplina desde 20261019120000) y qué días —hasta 3, una fila por día— la calidad de cada disciplina. El scheduler (session-scheduler.ts, ScheduleConstraints.pinnedDays) lo obedece ANTES de sus heurísticas de reparto de días; si un día no está disponible o choca con otro pin, cae a la heurística y lo reporta como aviso (calendario_ajustado, canal ya existente de plan_warnings); dos pines de calidad de la misma disciplina a <48h se respetan (el pin del coach manda) pero también se avisan. Con una sola larga en la semana, gana el primer día de larga marcado que esté libre. No dispara regeneración por sí sola: se aplica en el siguiente Rellenar/Regenerar de la foto.';

comment on column public.periodization_day_preferences.slot_kind is
  'larga (la sesión LARGA/isLong de la disciplina; normalmente 1 día, hasta 2) | calidad (una de sus sesiones DURAS Z4+; hasta 3 días por disciplina, una fila por día). Los topes están en zod/aplicación (day-preferences.ts), no en SQL.';
