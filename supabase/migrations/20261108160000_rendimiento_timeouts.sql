-- ============================================================================
-- 20261108160000 · Rendimiento: los 57014 (statement timeout) de Nexo
--
-- SIN APLICAR (la aplica el dueño, a mano en el SQL Editor; idempotente).
-- Sin CONCURRENTLY: no hay CREATE INDEX; solo un DROP INDEX de un índice
-- redundante (instantáneo con estas tablas) y policies/funciones. Todo va en
-- una transacción: si algo falla, no queda ninguna policy a medias.
--
-- DIAGNÓSTICO (9-nov, EXPLAIN (ANALYZE) como rol `authenticated`, solo lectura):
--  · `trainingpeaks_activities` (6.560 filas): sus policies llaman a
--    fn_athlete_managed_by_coach(athlete_id) y fn_athlete_is_self(athlete_id)
--    POR FILA (son SECURITY DEFINER: no se inlinean, cada llamada es una
--    consulta a `athletes`). 1.000 filas de un atleta: 389 ms; sin RLS, ~10 ms.
--    El histórico entero de un atleta con 1.388 sesiones = 2 páginas = ~0,55 s
--    de puro RLS, y con 10 lecturas a la vez se llega a los 8 s del rol.
--  · `intervals_activity_details` (los streams, ~130 kB cada fila): sus dos
--    policies hacen un join intervals_activities x athletes POR FILA (que
--    además dispara la RLS de intervals_activities): 701 ms vs 197 ms sin RLS
--    para las 131 salidas de un atleta (3,5x).
--  · `trainingpeaks_mmp`: EXISTS contra trainingpeaks_activities con la función
--    por fila (misma causa).
--  La lectura de picos de /analitica (`leerParaPicos`) pasa por las tres.
--
-- ARREGLO (rendimiento, NO de permisos: mismas filas visibles que antes):
--  · Dos funciones SECURITY DEFINER SIN argumentos que devuelven los ids de
--    atleta del usuario (suyos / que entrena). Dentro de la policy van como
--    `athlete_id = ANY ((select fn())::uuid[])`: Postgres las evalúa UNA VEZ por
--    consulta (InitPlan) y usa el índice (athlete_id, start_date_local, id).
--    Medido (mismo SELECT sin RLS + el predicado nuevo): 1.000 filas de TP,
--    389 ms -> 9,7 ms. Es el patrón de 20260629110000 / 20260810144314.
--  · Las policies `FOR ALL` del entrenador se parten en SELECT (rápida) +
--    INSERT/UPDATE/DELETE (con sus USING/WITH CHECK ORIGINALES, literales):
--    una policy ALL se evalúa también en los SELECT.
--  · Se borra `trainingpeaks_activities_athlete_date_idx` (athlete_id,
--    start_date_local): es PREFIJO de `trainingpeaks_activities_athlete_fecha_id_idx`
--    (athlete_id, start_date_local, id), que la sustituye en cualquier consulta.
--
-- NO TOCA: `trainingpeaks_activities_athlete_update` (el atleta no tiene GRANT
-- UPDATE; sigue como está), intervals_activities (su policy ya sale como
-- hashed subplan: 10 ms), los datos ni las funciones fn_* existentes.
--
-- COMPROBAR (solo lectura). Pégalo ANTES de aplicar y guarda la salida, y otra
-- vez DESPUÉS: conteos y md5 deben ser IGUALES. Sustituye <user_id> por el de un
-- atleta, el de un entrenador y el de un extraño (tres pasadas).
--   begin; set local role authenticated;
--   select set_config('request.jwt.claims','{"sub":"<user_id>","role":"authenticated"}',true);
--   select 'tp' t, count(*), md5(coalesce(string_agg(id, ',' order by id),'')) from trainingpeaks_activities
--   union all select 'mmp', count(*), md5(coalesce(string_agg(actividad_id, ',' order by actividad_id),'')) from trainingpeaks_mmp
--   union all select 'det', count(*), md5(coalesce(string_agg(activity_id::text, ',' order by activity_id::text),'')) from intervals_activity_details;
--   explain (analyze, costs off) select id from trainingpeaks_activities
--     where athlete_id = '<athlete_id>' order by start_date_local, id limit 1000;  -- esperado < 30 ms (antes ~390 ms)
--   rollback;
-- REVERTIR: ver el final del fichero.
-- ============================================================================

begin;
set local lock_timeout = '3s';

-- 1. Los ids de atleta del usuario, UNA vez por consulta.
create or replace function public.fn_mis_atletas_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(a.id), '{}'::uuid[])
    from athletes a
   where a.user_id = (select auth.uid());
$$;

create or replace function public.fn_mis_atletas_gestionados_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(a.id), '{}'::uuid[])
    from athletes a
   where a.coach_id = (select auth.uid());
$$;

revoke all on function public.fn_mis_atletas_ids() from public, anon;
revoke all on function public.fn_mis_atletas_gestionados_ids() from public, anon;
grant execute on function public.fn_mis_atletas_ids() to authenticated, service_role;
grant execute on function public.fn_mis_atletas_gestionados_ids() to authenticated, service_role;

-- 2. trainingpeaks_activities
--    ORIGINAL athlete_select: using (fn_athlete_is_self(athlete_id))
--    ORIGINAL coach_all (ALL): using y with check (fn_athlete_managed_by_coach(athlete_id))
drop policy if exists trainingpeaks_activities_athlete_select on public.trainingpeaks_activities;
create policy trainingpeaks_activities_athlete_select on public.trainingpeaks_activities
  for select to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]));

drop policy if exists trainingpeaks_activities_coach_all on public.trainingpeaks_activities;
drop policy if exists trainingpeaks_activities_coach_select on public.trainingpeaks_activities;
drop policy if exists trainingpeaks_activities_coach_insert on public.trainingpeaks_activities;
drop policy if exists trainingpeaks_activities_coach_update on public.trainingpeaks_activities;
drop policy if exists trainingpeaks_activities_coach_delete on public.trainingpeaks_activities;
create policy trainingpeaks_activities_coach_select on public.trainingpeaks_activities
  for select to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));
create policy trainingpeaks_activities_coach_insert on public.trainingpeaks_activities
  for insert to authenticated
  with check (fn_athlete_managed_by_coach(athlete_id));
create policy trainingpeaks_activities_coach_update on public.trainingpeaks_activities
  for update to authenticated
  using (fn_athlete_managed_by_coach(athlete_id))
  with check (fn_athlete_managed_by_coach(athlete_id));
create policy trainingpeaks_activities_coach_delete on public.trainingpeaks_activities
  for delete to authenticated
  using (fn_athlete_managed_by_coach(athlete_id));

-- 3. trainingpeaks_mmp
--    ORIGINAL athlete_select: using (exists (select 1 from trainingpeaks_activities t
--       where t.id = actividad_id and fn_athlete_is_self(t.athlete_id)))
--    ORIGINAL coach_all: using (exists (... fn_athlete_managed_by_coach(t.athlete_id)))
--       with check ((exists (... fn_athlete_managed_by_coach(t.athlete_id)))
--                   and importacion_id in (select i.id from tp_importaciones i
--                                           where i.coach_id = (select auth.uid())))
drop policy if exists trainingpeaks_mmp_athlete_select on public.trainingpeaks_mmp;
create policy trainingpeaks_mmp_athlete_select on public.trainingpeaks_mmp
  for select to authenticated
  using (actividad_id in (
    select t.id from public.trainingpeaks_activities t
     where t.athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[])));

drop policy if exists trainingpeaks_mmp_coach_all on public.trainingpeaks_mmp;
drop policy if exists trainingpeaks_mmp_coach_select on public.trainingpeaks_mmp;
drop policy if exists trainingpeaks_mmp_coach_insert on public.trainingpeaks_mmp;
drop policy if exists trainingpeaks_mmp_coach_update on public.trainingpeaks_mmp;
drop policy if exists trainingpeaks_mmp_coach_delete on public.trainingpeaks_mmp;
create policy trainingpeaks_mmp_coach_select on public.trainingpeaks_mmp
  for select to authenticated
  using (actividad_id in (
    select t.id from public.trainingpeaks_activities t
     where t.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])));
create policy trainingpeaks_mmp_coach_insert on public.trainingpeaks_mmp
  for insert to authenticated
  with check (
    exists (select 1 from trainingpeaks_activities t where t.id = trainingpeaks_mmp.actividad_id and fn_athlete_managed_by_coach(t.athlete_id))
    and importacion_id in (select i.id from tp_importaciones i where i.coach_id = (select auth.uid())));
create policy trainingpeaks_mmp_coach_update on public.trainingpeaks_mmp
  for update to authenticated
  using (exists (select 1 from trainingpeaks_activities t where t.id = trainingpeaks_mmp.actividad_id and fn_athlete_managed_by_coach(t.athlete_id)))
  with check (
    exists (select 1 from trainingpeaks_activities t where t.id = trainingpeaks_mmp.actividad_id and fn_athlete_managed_by_coach(t.athlete_id))
    and importacion_id in (select i.id from tp_importaciones i where i.coach_id = (select auth.uid())));
create policy trainingpeaks_mmp_coach_delete on public.trainingpeaks_mmp
  for delete to authenticated
  using (exists (select 1 from trainingpeaks_activities t where t.id = trainingpeaks_mmp.actividad_id and fn_athlete_managed_by_coach(t.athlete_id)));

-- 4. intervals_activity_details
--    ORIGINAL athlete_all / coach_all (ALL, using = with check):
--      exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
--               where ia.id = intervals_activity_details.activity_id
--                 and a.user_id  = (select auth.uid()))       -- athlete_all
--                 and a.coach_id = (select auth.uid()))       -- coach_all
--    Para escribir se conservan tal cual; para LEER, el predicado de una vez.
drop policy if exists intervals_activity_details_athlete_all on public.intervals_activity_details;
drop policy if exists intervals_activity_details_athlete_select on public.intervals_activity_details;
drop policy if exists intervals_activity_details_athlete_insert on public.intervals_activity_details;
drop policy if exists intervals_activity_details_athlete_update on public.intervals_activity_details;
drop policy if exists intervals_activity_details_athlete_delete on public.intervals_activity_details;
create policy intervals_activity_details_athlete_select on public.intervals_activity_details
  for select to authenticated
  using (activity_id in (
    select ia.id from public.intervals_activities ia
     where ia.athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[])));
create policy intervals_activity_details_athlete_insert on public.intervals_activity_details
  for insert to authenticated
  with check (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                       where ia.id = intervals_activity_details.activity_id and a.user_id = (select auth.uid())));
create policy intervals_activity_details_athlete_update on public.intervals_activity_details
  for update to authenticated
  using (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                  where ia.id = intervals_activity_details.activity_id and a.user_id = (select auth.uid())))
  with check (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                       where ia.id = intervals_activity_details.activity_id and a.user_id = (select auth.uid())));
create policy intervals_activity_details_athlete_delete on public.intervals_activity_details
  for delete to authenticated
  using (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                  where ia.id = intervals_activity_details.activity_id and a.user_id = (select auth.uid())));

drop policy if exists intervals_activity_details_coach_all on public.intervals_activity_details;
drop policy if exists intervals_activity_details_coach_select on public.intervals_activity_details;
drop policy if exists intervals_activity_details_coach_insert on public.intervals_activity_details;
drop policy if exists intervals_activity_details_coach_update on public.intervals_activity_details;
drop policy if exists intervals_activity_details_coach_delete on public.intervals_activity_details;
create policy intervals_activity_details_coach_select on public.intervals_activity_details
  for select to authenticated
  using (activity_id in (
    select ia.id from public.intervals_activities ia
     where ia.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])));
create policy intervals_activity_details_coach_insert on public.intervals_activity_details
  for insert to authenticated
  with check (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                       where ia.id = intervals_activity_details.activity_id and a.coach_id = (select auth.uid())));
create policy intervals_activity_details_coach_update on public.intervals_activity_details
  for update to authenticated
  using (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                  where ia.id = intervals_activity_details.activity_id and a.coach_id = (select auth.uid())))
  with check (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                       where ia.id = intervals_activity_details.activity_id and a.coach_id = (select auth.uid())));
create policy intervals_activity_details_coach_delete on public.intervals_activity_details
  for delete to authenticated
  using (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                  where ia.id = intervals_activity_details.activity_id and a.coach_id = (select auth.uid())));

-- 5. Índice redundante (prefijo de trainingpeaks_activities_athlete_fecha_id_idx).
drop index if exists public.trainingpeaks_activities_athlete_date_idx;

commit;

-- ----------------------------------------------------------------------------
-- REVERTIR (descomenta el bloque y pégalo tal cual si algo va mal): vuelve a las
-- policies ORIGINALES. Las funciones fn_mis_* pueden quedarse.
-- ----------------------------------------------------------------------------
-- begin;
-- set local lock_timeout = '3s';
-- drop policy if exists trainingpeaks_activities_athlete_select on public.trainingpeaks_activities;
-- drop policy if exists trainingpeaks_activities_coach_select on public.trainingpeaks_activities;
-- drop policy if exists trainingpeaks_activities_coach_insert on public.trainingpeaks_activities;
-- drop policy if exists trainingpeaks_activities_coach_update on public.trainingpeaks_activities;
-- drop policy if exists trainingpeaks_activities_coach_delete on public.trainingpeaks_activities;
-- create policy trainingpeaks_activities_athlete_select on public.trainingpeaks_activities for select to authenticated using (fn_athlete_is_self(athlete_id));
-- create policy trainingpeaks_activities_coach_all on public.trainingpeaks_activities for all to authenticated using (fn_athlete_managed_by_coach(athlete_id)) with check (fn_athlete_managed_by_coach(athlete_id));
-- drop policy if exists trainingpeaks_mmp_athlete_select on public.trainingpeaks_mmp;
-- drop policy if exists trainingpeaks_mmp_coach_select on public.trainingpeaks_mmp;
-- drop policy if exists trainingpeaks_mmp_coach_insert on public.trainingpeaks_mmp;
-- drop policy if exists trainingpeaks_mmp_coach_update on public.trainingpeaks_mmp;
-- drop policy if exists trainingpeaks_mmp_coach_delete on public.trainingpeaks_mmp;
-- create policy trainingpeaks_mmp_athlete_select on public.trainingpeaks_mmp for select to authenticated
--   using (exists (select 1 from trainingpeaks_activities t where t.id = trainingpeaks_mmp.actividad_id and fn_athlete_is_self(t.athlete_id)));
-- create policy trainingpeaks_mmp_coach_all on public.trainingpeaks_mmp for all to authenticated
--   using (exists (select 1 from trainingpeaks_activities t where t.id = trainingpeaks_mmp.actividad_id and fn_athlete_managed_by_coach(t.athlete_id)))
--   with check (exists (select 1 from trainingpeaks_activities t where t.id = trainingpeaks_mmp.actividad_id and fn_athlete_managed_by_coach(t.athlete_id))
--               and importacion_id in (select i.id from tp_importaciones i where i.coach_id = (select auth.uid())));
-- drop policy if exists intervals_activity_details_athlete_select on public.intervals_activity_details;
-- drop policy if exists intervals_activity_details_athlete_insert on public.intervals_activity_details;
-- drop policy if exists intervals_activity_details_athlete_update on public.intervals_activity_details;
-- drop policy if exists intervals_activity_details_athlete_delete on public.intervals_activity_details;
-- drop policy if exists intervals_activity_details_coach_select on public.intervals_activity_details;
-- drop policy if exists intervals_activity_details_coach_insert on public.intervals_activity_details;
-- drop policy if exists intervals_activity_details_coach_update on public.intervals_activity_details;
-- drop policy if exists intervals_activity_details_coach_delete on public.intervals_activity_details;
-- create policy intervals_activity_details_athlete_all on public.intervals_activity_details for all to authenticated
--   using (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id where ia.id = intervals_activity_details.activity_id and a.user_id = (select auth.uid())))
--   with check (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id where ia.id = intervals_activity_details.activity_id and a.user_id = (select auth.uid())));
-- create policy intervals_activity_details_coach_all on public.intervals_activity_details for all to authenticated
--   using (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id where ia.id = intervals_activity_details.activity_id and a.coach_id = (select auth.uid())))
--   with check (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id where ia.id = intervals_activity_details.activity_id and a.coach_id = (select auth.uid())));
-- create index if not exists trainingpeaks_activities_athlete_date_idx on public.trainingpeaks_activities (athlete_id, start_date_local);
-- commit;
