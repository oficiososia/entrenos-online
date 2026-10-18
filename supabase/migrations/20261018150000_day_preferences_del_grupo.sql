-- =============================================================================
-- LA SEMANA TIPO DEL GRUPO: la RLS de periodization_day_preferences aprende
-- que un plan puede ser de un GRUPO
-- (APLICADA el 18-oct-2026)
-- =============================================================================
--
-- Decisión del entrenador, 18-oct-2026: la semana tipo (qué día va la larga y
-- qué días la calidad de cada deporte) se edita y se aplica en el GRUPO. El
-- plan del grupo es una periodización (`periodizations.group_id`), así que sus
-- preferencias van a la MISMA tabla `periodization_day_preferences`
-- (lib/grupos/semana-tipo-del-grupo-queries.ts).
--
-- Pero la política de 20260731180856 solo reconoce planes de un ATLETA
-- (`join athletes a on a.id = p.athlete_id`): en un plan de grupo
-- (`athlete_id` nulo) la lectura sale vacía y la escritura choca con 42501.
-- Esta migración la cambia por `fn_periodization_managed_by_coach`, la función
-- que ya cubre los dos dueños desde 20261013200100_plan_del_grupo (la usan
-- `mesocycles`, `group_plan_slots`…). Para los planes de un atleta no cambia
-- nada: la función hace el mismo join con `athletes`.
--
-- Sin esta migración el código sigue funcionando: la tarjeta «Semana tipo»
-- arranca con la propuesta del entrenador (no ve filas) y al guardar dice
-- «falta aplicar un cambio» (`MENSAJE_SEMANA_TIPO_PENDIENTE`); el «＋» del grupo
-- sugiere como sin semana tipo.
--
-- Reversible:
--   drop policy if exists periodization_day_preferences_owner on public.periodization_day_preferences;
--   create policy periodization_day_preferences_owner on public.periodization_day_preferences
--     for all
--     using (exists (select 1 from public.periodizations p join public.athletes a on a.id = p.athlete_id
--                    where p.id = periodization_id and a.coach_id = (select auth.uid())))
--     with check (exists (select 1 from public.periodizations p join public.athletes a on a.id = p.athlete_id
--                    where p.id = periodization_id and a.coach_id = (select auth.uid())));
-- =============================================================================

drop policy if exists periodization_day_preferences_owner on public.periodization_day_preferences;

create policy periodization_day_preferences_owner on public.periodization_day_preferences
  for all
  using (public.fn_periodization_managed_by_coach(periodization_id))
  with check (public.fn_periodization_managed_by_coach(periodization_id));
