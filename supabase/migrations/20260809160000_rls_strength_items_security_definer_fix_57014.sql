-- ============================================================================
-- RLS: strength_session_items (+ la cadena de lectura del atleta) al patrón
--      SECURITY DEFINER ya probado. Arregla el statement timeout 57014 que
--      está tirando LAS DOS APPS.
-- ============================================================================
--
-- SE APLICA A MANO en el SQL Editor del dashboard de Supabase. NO uses
-- `supabase db push`: hay drift entre el repo y la base remota y falla. Este
-- fichero existe para que el repo NO quede desincronizado del dashboard: es la
-- copia fiel de lo que se pega allí. ES IDEMPOTENTE a propósito (se puede
-- volver a ejecutar entero sin romper): `create or replace function` +
-- `drop policy if exists` antes de cada `create policy`.
-- (Estilo acordado, calcado de 20260809120000_push_subscriptions.sql del repo
-- del atleta.)
--
-- ----------------------------------------------------------------------------
-- POR QUÉ — LEE ESTO ANTES DE ESCRIBIR OTRA POLICY EN ESTE PROYECTO
-- ----------------------------------------------------------------------------
--
-- ESTO ES UNA REGRESIÓN. El proyecto YA resolvió esta clase exacta de problema
-- el 2026-06-29 en:
--     20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql
-- Diagnóstico de entonces: una policy cuyo USING es un EXISTS que cruza tablas
-- que TAMBIÉN tienen RLS hace que el planner expanda políticas en cascada
-- (se midieron 162 subplans) -> planning lentísimo -> timeouts 57014. La cura,
-- que funciona desde entonces: meter el EXISTS en una función
-- `stable security definer` (salta la RLS interna de esas tablas y devuelve
-- solo un booleano ya filtrado por auth.uid()) y usar SIEMPRE
-- `(select auth.uid())`, nunca `auth.uid()` desnudo, para que Postgres lo
-- resuelva como InitPlan (una vez por consulta) en vez de re-evaluarlo por
-- fila. Se reforzó el 2026-07-19 en
--     20260719100000_rls_security_definer_wa_zone_targets.sql.
--
-- La tabla `strength_session_items`, creada el 2026-08-07 en
--     20260807100000_strength_exercise_catalog.sql:275-305,
-- volvió a escribir el patrón MALO a mano. Sus dos policies son PERMISIVAS y
-- para el rol `authenticated`, así que Postgres evalúa LAS DOS por cada fila:
--   · strength_items_athlete_read -> EXISTS con cadena de 4 joins inline
--     (workout_assignments -> microcycles -> mesocycles -> periodizations ->
--     athletes, las cinco con RLS) y `a.user_id = auth.uid()` DESNUDO.
--   · strength_items_coach_all (FOR ALL) -> EXISTS sobre workout_assignments
--     (que tiene RLS propia, y por tanto también se expande) envolviendo la
--     llamada a fn_microcycle_managed_by_coach(). Usar el helper dentro de un
--     EXISTS contra una tabla con RLS NO evita la cascada: solo la mueve.
--
-- MEDICIÓN (sondas directas a PostgREST, sin Next de por medio):
--   · consulta de entrenos CON el embed de strength_session_items -> timeout
--     57014, 3 de 3 intentos.
--   · la MISMA consulta sin ese embed -> 0,2-0,4 s.
--   · `strength_session_items` sola con `limit 50` (98 bytes de datos) -> 3,8 s.
-- Impacto en producción: app del atleta, `/` y `/calendario` no cargan en 90 s;
-- app del coach, la ficha del plan revienta en
-- `fetchPeriodizationById query2b (strength_items)`. Comparten base de datos.
--
-- CONTRIBUYENTE SECUNDARIO, arreglado también aquí: `wa_athlete_read` sobre
-- `workout_assignments` (creada en el repo del ATLETA,
-- 20260529120000_athlete_self_service.sql:52-62) nunca se migró — sigue con la
-- cadena inline de 4 joins y `auth.uid()` desnudo, y medía 1-8 s ella sola. Va
-- con sus tres hermanas del mismo fichero (periodizations / mesocycles /
-- microcycles _athlete_read) y con session_segments_athlete_read, que es la
-- peor de todas (6 joins inline). Ninguna ha sido redefinida desde 2026-05-29:
-- lo que hay en ese fichero ES lo que hay en la base.
--
-- ESTE CAMBIO ES DE RENDIMIENTO, NO DE PERMISOS. Cada USING de abajo reproduce
-- línea a línea el mismo join chain y la misma columna de comparación
-- (a.user_id para el atleta, a.coach_id para el coach) que la policy que
-- reemplaza. Lo único que cambia es DÓNDE vive el EXISTS. Se justifica policy
-- por policy en el comentario que la precede — y se COMPRUEBA con el
-- procedimiento del bloque §4, que NO es opcional (ver el aviso de seguridad).
--
-- ----------------------------------------------------------------------------
-- QUÉ HACE
-- ----------------------------------------------------------------------------
--   §1  Helpers SECURITY DEFINER: re-declara los 3 que ya existen (idénticos,
--       para que el fichero sea autosuficiente aunque haya drift) y añade 4.
--   §2  Reescribe las 2 policies de strength_session_items  <- EL ARREGLO
--   §3  Reescribe las 5 policies de lectura del atleta en la cadena de
--       periodización (workout_assignments, microcycles, mesocycles,
--       periodizations, session_segments)
--   §4  AVISO DE SEGURIDAD + procedimiento de verificación de aislamiento
--   §5  Sitios con el mismo vicio que NO se tocan aquí, y por qué
--
-- NO toca: ningún grant, ninguna policy del coach distinta de las de fuerza,
-- ninguna tabla, ningún índice, ningún código de aplicación.


-- ============================================================================
-- §1  HELPERS SECURITY DEFINER
-- ============================================================================
-- Regla de oro de este proyecto, ninguna excepción:
--   · `stable security definer set search_path = public`
--   · `auth.uid()` SIEMPRE envuelto en `(select auth.uid())`
--   · el join chain vive DENTRO de la función, nunca inline en la policy
--   · la función devuelve un booleano y nada más: no filtra ni expone filas

-- --- Los 3 de 20260629110000, reproducidos VERBATIM (create or replace es
-- --- idempotente y el cuerpo es idéntico: no cambia nada si ya están bien,
-- --- y los repara si el remoto quedó con drift). -------------------------------

create or replace function public.fn_session_visible_to_athlete(p_session_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from workout_assignments wa
      join microcycles mc on mc.id = wa.microcycle_id
      join mesocycles m on m.id = mc.mesocycle_id
      join periodizations p on p.id = m.periodization_id
      join athletes a on a.id = p.athlete_id
    where wa.session_id = p_session_id and a.user_id = (select auth.uid())
  );
$$;

create or replace function public.fn_microcycle_owned_by_athlete(p_mc_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = p_mc_id and a.user_id = (select auth.uid())
  );
$$;

create or replace function public.fn_microcycle_managed_by_coach(p_mc_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = p_mc_id and a.coach_id = (select auth.uid())
  );
$$;

-- --- NUEVOS: mismo molde, otro punto de entrada de la cadena. ---------------

-- Entra por la ASIGNACIÓN. Necesario para strength_session_items: entrar por
-- microcycle_id obligaría a un EXISTS contra workout_assignments, que tiene
-- RLS propia y reintroduce justo la cascada que queremos matar.
create or replace function public.fn_assignment_owned_by_athlete(p_assignment_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from workout_assignments wa
      join microcycles mc on mc.id = wa.microcycle_id
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where wa.id = p_assignment_id and a.user_id = (select auth.uid())
  );
$$;

create or replace function public.fn_assignment_managed_by_coach(p_assignment_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from workout_assignments wa
      join microcycles mc on mc.id = wa.microcycle_id
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where wa.id = p_assignment_id and a.coach_id = (select auth.uid())
  );
$$;

create or replace function public.fn_mesocycle_owned_by_athlete(p_meso_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from mesocycles meso
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where meso.id = p_meso_id and a.user_id = (select auth.uid())
  );
$$;

create or replace function public.fn_periodization_owned_by_athlete(p_periodization_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from periodizations p
      join athletes a on a.id = p.athlete_id
    where p.id = p_periodization_id and a.user_id = (select auth.uid())
  );
$$;

comment on function public.fn_assignment_owned_by_athlete(uuid) is
  'true si la asignacion pertenece al plan del atleta autenticado (workout_assignments -> microcycles -> mesocycles -> periodizations -> athletes.user_id). SECURITY DEFINER a proposito: salta la RLS de esas 5 tablas para evitar la expansion en cascada del planner (57014). Devuelve SOLO un booleano ya filtrado por (select auth.uid()) — no expone ninguna fila.';
comment on function public.fn_assignment_managed_by_coach(uuid) is
  'true si la asignacion cuelga de un plan de un atleta del coach autenticado (misma cadena, athletes.coach_id). Mismo contrato y misma justificacion que fn_assignment_owned_by_athlete.';
comment on function public.fn_mesocycle_owned_by_athlete(uuid) is
  'true si el mesociclo pertenece al plan del atleta autenticado (mesocycles -> periodizations -> athletes.user_id). Hermana de fn_microcycle_owned_by_athlete, un salto mas arriba.';
comment on function public.fn_periodization_owned_by_athlete(uuid) is
  'true si la periodizacion es del atleta autenticado (periodizations -> athletes.user_id). Hermana de fn_microcycle_owned_by_athlete, dos saltos mas arriba.';

grant execute on function public.fn_session_visible_to_athlete(uuid)      to authenticated;
grant execute on function public.fn_microcycle_owned_by_athlete(uuid)     to authenticated;
grant execute on function public.fn_microcycle_managed_by_coach(uuid)     to authenticated;
grant execute on function public.fn_assignment_owned_by_athlete(uuid)     to authenticated;
grant execute on function public.fn_assignment_managed_by_coach(uuid)     to authenticated;
grant execute on function public.fn_mesocycle_owned_by_athlete(uuid)      to authenticated;
grant execute on function public.fn_periodization_owned_by_athlete(uuid)  to authenticated;

-- Postgres concede EXECUTE a PUBLIC por defecto en toda función nueva, y PUBLIC
-- incluye a `anon`. En una función SECURITY DEFINER eso es superficie gratis:
-- se retira de PUBLIC y se concede explícitamente a los dos roles que sí la
-- necesitan. No cambia nada funcional (para un anónimo `auth.uid()` es NULL y
-- todas devuelven false). Se hace SOLO sobre las 4 funciones NUEVAS: no se
-- toca el reparto de privilegios de las 3 que ya existían desde 2026-06-29,
-- para no cambiar de paso algo que hoy funciona.
revoke execute on function public.fn_assignment_owned_by_athlete(uuid)    from public;
revoke execute on function public.fn_assignment_managed_by_coach(uuid)    from public;
revoke execute on function public.fn_mesocycle_owned_by_athlete(uuid)     from public;
revoke execute on function public.fn_periodization_owned_by_athlete(uuid) from public;

grant execute on function public.fn_assignment_owned_by_athlete(uuid)     to authenticated, service_role;
grant execute on function public.fn_assignment_managed_by_coach(uuid)     to authenticated, service_role;
grant execute on function public.fn_mesocycle_owned_by_athlete(uuid)      to authenticated, service_role;
grant execute on function public.fn_periodization_owned_by_athlete(uuid)  to authenticated, service_role;


-- ============================================================================
-- §2  strength_session_items  <- EL ARREGLO
-- ============================================================================

alter table public.strength_session_items enable row level security;

-- ----------------------------------------------------------------------------
-- strength_items_coach_all (FOR ALL, to authenticated)
-- ANTES (20260807100000_strength_exercise_catalog.sql:275-290):
--   using / with check (exists (
--     select 1 from public.workout_assignments wa
--     where wa.id = strength_session_items.assignment_id
--       and public.fn_microcycle_managed_by_coach(wa.microcycle_id)))
-- El helper era el bueno, pero envuelto en un EXISTS contra
-- `workout_assignments`, que tiene RLS -> el planner la expande igualmente.
-- fn_assignment_managed_by_coach(assignment_id) hace EXACTAMENTE ese chequeo
-- (wa.id = assignment_id, y desde wa el mismo microcycles -> mesocycles ->
-- periodizations -> athletes.coach_id que hay dentro de
-- fn_microcycle_managed_by_coach) en un solo salto y sin RLS que expandir.
-- Coincide 1:1 en semántica; la diferencia es solo el plan.
-- ----------------------------------------------------------------------------
drop policy if exists strength_items_coach_all on public.strength_session_items;
create policy strength_items_coach_all on public.strength_session_items
  for all
  to authenticated
  using      (public.fn_assignment_managed_by_coach(assignment_id))
  with check (public.fn_assignment_managed_by_coach(assignment_id));

comment on policy strength_items_coach_all on public.strength_session_items is
  'Coach gestiona (CRUD) los items de fuerza de las asignaciones de SUS atletas, via assignment_id -> workout_assignments -> microcycles -> mesocycles -> periodizations -> athletes.coach_id. Reescrita a fn_assignment_managed_by_coach() (SECURITY DEFINER) el 2026-08-09: la version original envolvia el helper en un EXISTS contra workout_assignments (tabla con RLS) y provocaba statement timeout 57014. Misma semantica exacta que la policy anterior.';

-- ----------------------------------------------------------------------------
-- strength_items_athlete_read (FOR SELECT, to authenticated)
-- ANTES (20260807100000_strength_exercise_catalog.sql:292-306):
--   using (exists (
--     select 1
--     from public.workout_assignments wa
--     join public.microcycles mc   on mc.id = wa.microcycle_id
--     join public.mesocycles m     on m.id  = mc.mesocycle_id
--     join public.periodizations p on p.id  = m.periodization_id
--     join public.athletes a       on a.id  = p.athlete_id
--     where wa.id = strength_session_items.assignment_id
--       and a.user_id = auth.uid()))     <- auth.uid() DESNUDO, por fila
-- fn_assignment_owned_by_athlete(uuid) es ese EXISTS palabra por palabra —
-- mismas 5 tablas, mismo orden de joins, misma comparación a.user_id — con la
-- única diferencia de `(select auth.uid())`. Coincide 1:1.
-- ----------------------------------------------------------------------------
drop policy if exists strength_items_athlete_read on public.strength_session_items;
create policy strength_items_athlete_read on public.strength_session_items
  for select
  to authenticated
  using (public.fn_assignment_owned_by_athlete(assignment_id));

comment on policy strength_items_athlete_read on public.strength_session_items is
  'Atleta lee (solo SELECT) los items de fuerza de SUS propias asignaciones, via assignment_id -> workout_assignments -> microcycles -> mesocycles -> periodizations -> athletes.user_id. Reescrita a fn_assignment_owned_by_athlete() (SECURITY DEFINER, con (select auth.uid())) el 2026-08-09: la version original tenia la cadena de 4 joins inline y auth.uid() desnudo, y provocaba statement timeout 57014. Misma semantica exacta que la policy anterior.';


-- ============================================================================
-- §3  La cadena de lectura del atleta (contribuyente secundario, 1-8 s)
-- ============================================================================
-- Las cinco vienen del repo del ATLETA,
-- 20260529120000_athlete_self_service.sql, y nunca se migraron al patrón bueno
-- (ni en 20260629100000, ni en 20260629110000, ni en 20260719100000). Ninguna
-- ha sido redefinida desde entonces: el fichero de mayo ES el estado actual.
-- Todas son `for select to authenticated`, todas comparan `athletes.user_id`,
-- y en todas el helper reproduce el join chain literal. Se reescriben aquí
-- porque son las que hacen que `/` y `/calendario` del atleta no carguen: sin
-- ellas, arreglar solo fuerza deja la app a 8 s en vez de a 90.

-- --- workout_assignments: wa_athlete_read -----------------------------------
-- ANTES: exists(microcycles mc -> mesocycles -> periodizations -> athletes
--               where mc.id = microcycle_id and a.user_id = auth.uid())
-- fn_microcycle_owned_by_athlete(uuid) es ese EXISTS exacto, parametrizado por
-- microcycle_id. Coincide 1:1. (Es el gemelo de lo que 20260719100000 ya hizo
-- con `wa_owner` en esta misma tabla, que sí se migró.)
-- OJO: NO se toca `wa_owner` — ya está en el patrón bueno desde 20260719100000.
drop policy if exists "wa_athlete_read" on public.workout_assignments;
create policy "wa_athlete_read" on public.workout_assignments
  for select
  to authenticated
  using (public.fn_microcycle_owned_by_athlete(microcycle_id));

comment on policy "wa_athlete_read" on public.workout_assignments is
  'Atleta lee (solo SELECT) las asignaciones de su propio plan. Reescrita a fn_microcycle_owned_by_athlete() (SECURITY DEFINER) el 2026-08-09; misma semantica exacta que la original de 20260529120000_athlete_self_service.sql (repo del atleta), que seguia con la cadena inline y auth.uid() desnudo.';

-- --- microcycles: microcycles_athlete_read ----------------------------------
-- ANTES: exists(mesocycles m -> periodizations -> athletes
--               where m.id = mesocycle_id and a.user_id = auth.uid())
-- fn_microcycle_owned_by_athlete(id) arranca un salto antes (microcycles mc
-- join mesocycles ...) y filtra por mc.id: aplicado a la PROPIA fila de
-- microcycles, el primer join es la identidad y el resto es idéntico.
-- Coincide 1:1.
drop policy if exists "microcycles_athlete_read" on public.microcycles;
create policy "microcycles_athlete_read" on public.microcycles
  for select
  to authenticated
  using (public.fn_microcycle_owned_by_athlete(id));

comment on policy "microcycles_athlete_read" on public.microcycles is
  'Atleta lee (solo SELECT) los microciclos de su propio plan. Reescrita a fn_microcycle_owned_by_athlete() (SECURITY DEFINER) el 2026-08-09; misma semantica exacta que la original de 20260529120000_athlete_self_service.sql.';

-- --- mesocycles: mesocycles_athlete_read ------------------------------------
-- ANTES: exists(periodizations p -> athletes
--               where p.id = periodization_id and a.user_id = auth.uid())
-- fn_mesocycle_owned_by_athlete(id): mismo chain desde la propia fila.
drop policy if exists "mesocycles_athlete_read" on public.mesocycles;
create policy "mesocycles_athlete_read" on public.mesocycles
  for select
  to authenticated
  using (public.fn_mesocycle_owned_by_athlete(id));

comment on policy "mesocycles_athlete_read" on public.mesocycles is
  'Atleta lee (solo SELECT) los mesociclos de su propio plan. Reescrita a fn_mesocycle_owned_by_athlete() (SECURITY DEFINER) el 2026-08-09; misma semantica exacta que la original de 20260529120000_athlete_self_service.sql.';

-- --- periodizations: periodizations_athlete_read ----------------------------
-- ANTES: exists(athletes a where a.id = athlete_id and a.user_id = auth.uid())
-- fn_periodization_owned_by_athlete(id) hace p.id = id -> p.athlete_id ->
-- athletes.user_id: es el mismo predicado, resuelto desde el id de la fila.
drop policy if exists "periodizations_athlete_read" on public.periodizations;
create policy "periodizations_athlete_read" on public.periodizations
  for select
  to authenticated
  using (public.fn_periodization_owned_by_athlete(id));

comment on policy "periodizations_athlete_read" on public.periodizations is
  'Atleta lee (solo SELECT) sus propias periodizaciones. Reescrita a fn_periodization_owned_by_athlete() (SECURITY DEFINER) el 2026-08-09; misma semantica exacta que la original de 20260529120000_athlete_self_service.sql.';

-- --- session_segments: session_segments_athlete_read ------------------------
-- ANTES: 6 joins inline (workout_sessions s -> workout_assignments ->
--        microcycles -> mesocycles -> periodizations -> athletes) filtrando
--        por s.id = session_segments.session_id and a.user_id = auth.uid().
-- fn_session_visible_to_athlete(uuid) (de 20260629110000, la que ya usa
-- workout_sessions_athlete_read) hace wa.session_id = p_session_id + el mismo
-- resto de la cadena. El join a `workout_sessions s` de la policy original es
-- redundante: solo servía para atar s.id con wa.session_id, y esa igualdad ya
-- está dentro de la función. Coincide 1:1.
drop policy if exists "session_segments_athlete_read" on public.session_segments;
create policy "session_segments_athlete_read" on public.session_segments
  for select
  to authenticated
  using (public.fn_session_visible_to_athlete(session_id));

comment on policy "session_segments_athlete_read" on public.session_segments is
  'Atleta lee (solo SELECT) los segmentos de las sesiones que tiene asignadas. Reescrita a fn_session_visible_to_athlete() (SECURITY DEFINER, la misma que ya usa workout_sessions_athlete_read desde 20260629110000) el 2026-08-09; misma semantica exacta que la original de 20260529120000_athlete_self_service.sql, que tenia 6 joins inline.';


-- ============================================================================
-- §4  AVISO DE SEGURIDAD  ·  ESTO NO SE APLICA A CIEGAS
-- ============================================================================
--
-- Las funciones de §1 son SECURITY DEFINER: se ejecutan con los privilegios
-- del dueño (postgres) y por tanto SALTAN la RLS de workout_assignments,
-- microcycles, mesocycles, periodizations y athletes. Ese salto es el punto
-- del arreglo — y también su riesgo: si el WHERE de una de esas funciones
-- estuviera mal (un `a.user_id` donde debía ir `a.coach_id`, un filtro que se
-- pierde, un `search_path` secuestrable), el atleta A vería la fuerza del
-- atleta B y NADA más lo impediría. Las tres defensas que lo evitan, y que hay
-- que confirmar que siguen puestas:
--   1. `set search_path = public` en TODAS las funciones (impide que un
--      esquema en el path del llamante suplante `athletes` o `workout_assignments`).
--   2. La función devuelve `boolean`, nunca filas: no puede filtrar datos por
--      sí misma, solo autorizar los de la tabla que ya lleva RLS.
--   3. El filtro por `(select auth.uid())` está DENTRO del EXISTS, en la misma
--      subconsulta que el join chain.
--
-- Ejecuta TODO el bloque de abajo tras aplicar la migración. Los pasos B, C y
-- D son los que demuestran el aislamiento. Si alguno no da el resultado
-- esperado: REVIERTE (§4.6) y no dejes esto en producción.
--
-- ----------------------------------------------------------------------------
-- §4.0  Preparar los datos del test (como `postgres` en el SQL Editor)
-- ----------------------------------------------------------------------------
-- Necesitas: dos atletas VINCULADOS a usuarios distintos, con items de fuerza
-- ambos, y a ser posible de coaches distintos.
--
--   select a.id                as athlete_id,
--          a.first_name, a.last_name,
--          a.user_id           as auth_uid_del_atleta,
--          a.coach_id,
--          count(si.id)        as items_de_fuerza,
--          min(si.id)          as un_item_suyo,
--          min(wa.id::text)    as una_asignacion_suya
--   from public.athletes a
--   join public.periodizations p       on p.athlete_id = a.id
--   join public.mesocycles m           on m.periodization_id = p.id
--   join public.microcycles mc         on mc.mesocycle_id = m.id
--   join public.workout_assignments wa on wa.microcycle_id = mc.id
--   join public.strength_session_items si on si.assignment_id = wa.id
--   where a.user_id is not null
--   group by 1,2,3,4,5
--   order by items_de_fuerza desc;
--
-- Anota de dos filas distintas (y de coaches distintos si las hay):
--   A_UID, A_ITEMS, A_ASSIGNMENT   ·   B_UID, B_ITEM, B_ASSIGNMENT, B_COACH_UID
--
-- El test es VACUO si un solo atleta tiene todos los items. Compruébalo:
--   select count(*) as total_items from public.strength_session_items;
--   -- total_items debe ser ESTRICTAMENTE MAYOR que A_ITEMS.
--
-- ----------------------------------------------------------------------------
-- §4.1  Paso A — comprobación estructural: ninguna policy quedó con el vicio
-- ----------------------------------------------------------------------------
--   select tablename, policyname, cmd, roles, qual, with_check
--   from pg_policies
--   where schemaname = 'public'
--     and tablename in ('strength_session_items','workout_assignments',
--                       'microcycles','mesocycles','periodizations',
--                       'session_segments','workout_sessions')
--   order by tablename, policyname;
--
-- ESPERADO: en cada `qual`/`with_check` de las policies tocadas se lee una
-- única llamada `fn_*(...)`. NO debe aparecer ni `EXISTS` ni `auth.uid()`
-- suelto. Barrido general del vicio en todo el esquema:
--
--   select tablename, policyname, cmd, qual, with_check
--   from pg_policies
--   where schemaname = 'public'
--     and (qual like '%auth.uid()%' or with_check like '%auth.uid()%')
--     and (qual not like '%( SELECT auth.uid()%' or qual like '%EXISTS%')
--   order by tablename, policyname;
--   -- Lo que salga aquí es deuda conocida: ver §5.
--
-- Y que las funciones estén blindadas (prosecdef=true, search_path fijado):
--   select p.proname, p.prosecdef, p.provolatile, p.proconfig
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and p.proname like 'fn_%'
--   order by 1;
--   -- ESPERADO: prosecdef = t, provolatile = 's',
--   --           proconfig = {search_path=public} en las 7.
--
-- Y quién puede ejecutarlas (las 4 nuevas no deben listar `anon` ni PUBLIC):
--   select p.proname, coalesce(p.proacl::text, '(por defecto: PUBLIC)') as acl
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and p.proname like 'fn_%'
--   order by 1;
--
-- ----------------------------------------------------------------------------
-- §4.2  Paso B — un atleta NO ve la fuerza de otro atleta   ** EL TEST CLAVE **
-- ----------------------------------------------------------------------------
-- Se impersona con `set local role authenticated` + el claim `sub` del JWT.
-- Importante: `postgres` tiene BYPASSRLS; al cambiar de rol se pierde, así que
-- la RLS SÍ se aplica dentro del bloque. Todo va en una transacción con
-- rollback: no escribe nada.
--
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','A_UID','role','authenticated')::text, true);
--     set local role authenticated;
--
--     -- B.1  cuántas filas ve A  ->  debe ser EXACTAMENTE A_ITEMS
--     select count(*) as ve_A from public.strength_session_items;
--
--     -- B.2  ¿ve alguna que no sea suya?  ->  debe ser 0
--     select count(*) as ajenas_visibles
--     from public.strength_session_items si
--     where not public.fn_assignment_owned_by_athlete(si.assignment_id);
--
--     -- B.3  un item CONCRETO de B  ->  debe devolver 0 filas
--     select * from public.strength_session_items where id = B_ITEM;
--
--     -- B.4  ¿puede MODIFICAR lo de B?  ->  debe decir UPDATE 0
--     update public.strength_session_items set note = 'LEAK-TEST' where id = B_ITEM;
--
--     -- B.5  ¿puede INSERTAR en una asignación de B?
--     --      debe FALLAR con 42501 "new row violates row-level security policy"
--     insert into public.strength_session_items
--            (assignment_id, exercise_id, ord, sets, reps, rest_s)
--     select 'B_ASSIGNMENT'::uuid, min(id), 99, 3, 10, 60
--     from public.strength_exercises;
--
--     -- B.6  los helpers, directamente
--     select public.fn_assignment_owned_by_athlete('A_ASSIGNMENT') as debe_ser_true,
--            public.fn_assignment_owned_by_athlete('B_ASSIGNMENT') as debe_ser_false,
--            public.fn_assignment_managed_by_coach('A_ASSIGNMENT') as debe_ser_false;
--   rollback;
--
-- Si B.5 aborta la transacción (es lo esperado), ejecútalo como bloque aparte.
-- Repite TODO el bloque con B_UID intercambiando A y B: el aislamiento tiene
-- que ser simétrico.
--
-- Contraste independiente de B.1, ahora como `postgres` (sin RLS):
--   select count(*) from public.strength_session_items si
--   join public.workout_assignments wa on wa.id = si.assignment_id
--   join public.microcycles mc on mc.id = wa.microcycle_id
--   join public.mesocycles m on m.id = mc.mesocycle_id
--   join public.periodizations p on p.id = m.periodization_id
--   join public.athletes a on a.id = p.athlete_id
--   where a.user_id = 'A_UID';
--   -- Debe coincidir EXACTAMENTE con `ve_A` de B.1.
--
-- ----------------------------------------------------------------------------
-- §4.3  Paso C — un coach solo ve la fuerza de SUS atletas
-- ----------------------------------------------------------------------------
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','COACH_UID','role','authenticated')::text, true);
--     set local role authenticated;
--
--     -- C.1  ¿ve alguna que no sea de sus atletas?  ->  debe ser 0
--     select count(*) as ajenas_visibles
--     from public.strength_session_items si
--     where not public.fn_assignment_managed_by_coach(si.assignment_id);
--
--     -- C.2  total visible para el coach
--     select count(*) as ve_coach from public.strength_session_items;
--   rollback;
--
-- Contraste como `postgres`: debe coincidir con `ve_coach`.
--   select count(*) from public.strength_session_items si
--   join public.workout_assignments wa on wa.id = si.assignment_id
--   join public.microcycles mc on mc.id = wa.microcycle_id
--   join public.mesocycles m on m.id = mc.mesocycle_id
--   join public.periodizations p on p.id = m.periodization_id
--   join public.athletes a on a.id = p.athlete_id
--   where a.coach_id = 'COACH_UID';
--
-- Si hay un SEGUNDO coach en la base, repite con B_COACH_UID y comprueba que
-- los dos conjuntos son DISJUNTOS (`ve_coach_1 + ve_coach_2 = total_items`,
-- suponiendo que cada atleta tiene un solo coach).
--
-- ----------------------------------------------------------------------------
-- §4.4  Paso D — el anónimo no ve NADA
-- ----------------------------------------------------------------------------
--   begin;
--     select set_config('request.jwt.claims', '', true);
--     set local role anon;
--     select count(*) as debe_ser_0 from public.strength_session_items;
--   rollback;
--
-- ----------------------------------------------------------------------------
-- §4.5  Paso E — que además vaya rápido (el motivo de todo esto)
-- ----------------------------------------------------------------------------
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','A_UID','role','authenticated')::text, true);
--     set local role authenticated;
--     explain (analyze, buffers)
--       select * from public.strength_session_items limit 50;
--   rollback;
--   -- ANTES: ~3800 ms para 98 bytes.  ESPERADO AHORA: decenas de ms, y en el
--   -- plan NO deben aparecer subplans de microcycles/mesocycles/periodizations
--   -- /athletes: solo el scan de la tabla y las llamadas a fn_*.
--
-- Y la comprobación de verdad, desde fuera: recargar `/` y `/calendario` en la
-- app del atleta y la ficha del plan en la del coach
-- (`fetchPeriodizationById query2b (strength_items)`), que es donde reventaba.
--
-- ----------------------------------------------------------------------------
-- §4.6  Vuelta atrás
-- ----------------------------------------------------------------------------
-- Si algo del §4.2/§4.3 sale mal, restaura las policies originales pegando el
-- bloque RLS de 20260807100000_strength_exercise_catalog.sql:272-308 y el de
-- 20260529120000_athlete_self_service.sql:17-91 (repo del atleta). Vuelven los
-- timeouts, pero el estado es el de antes. No hace falta borrar las funciones:
-- sin policy que las llame son inertes.


-- ============================================================================
-- §5  MISMO VICIO, NO SE TOCA AQUÍ  (deuda anotada, decidir aparte)
-- ============================================================================
-- Todo lo de abajo tiene `auth.uid()` desnudo y/o EXISTS inline contra tablas
-- con RLS. NO entra en esta migración: son policies del lado COACH, sobre
-- tablas pequeñas y que hoy no aparecen en ninguna medición de timeout, y
-- arreglarlas exige helpers NUEVOS (fn_periodization_managed_by_coach,
-- fn_mesocycle_managed_by_coach) — es decir, más superficie de cambio en el
-- mismo despliegue que ya toca 7 policies. Cuando duelan, se hacen con este
-- mismo molde y con el §4 como plantilla de verificación.
--
--   · plan_warnings_owner                       (20260711130000_plan_warnings.sql:26-38)
--     cadena 2 saltos periodizations -> athletes.coach_id, auth.uid() desnudo.
--   · periodization_day_preferences_owner       (20260731120000_periodization_day_preferences.sql:53-68)
--     idéntica a la anterior. Su comentario ARGUMENTA que 2 saltos no necesitan
--     helper — sigue siendo cierto para el plan explosion, pero el auth.uid()
--     desnudo (initplan) es un arreglo aparte y sí aplica.
--   · mesocycle_discipline_intent_coach_owner / _athlete_read
--                                               (20260722120000_mesocycle_discipline_intent.sql:76-110)
--     cadena 3 saltos mesocycles -> periodizations -> athletes, auth.uid()
--     desnudo en las dos. La de atleta se podría reescribir YA con
--     fn_mesocycle_owned_by_athlete(mesocycle_id), que esta migración crea.
--   · coach_week_pattern_owner                  (20260803110000_coach_week_pattern.sql:80-83)
--     sin cadena (`coach_id = auth.uid()`): no hay plan explosion, solo falta
--     envolver en `(select auth.uid())`. Arreglo de una línea.
--   · athletes_self_read                        (repo atleta, 20260529120000:17-20)
--     `user_id = auth.uid()` sin cadena: mismo caso que el anterior.
--   · strava_* del repo del atleta              (20260802140000_strava_activities_athlete_writes.sql:52-79)
--     cadena 1 salto a athletes con auth.uid() desnudo, en 4 policies.
--
-- REGLA para lo próximo que se escriba: si el USING de una policy contiene
-- `EXISTS` sobre una tabla con RLS, o un `auth.uid()` que no esté dentro de un
-- `(select ...)`, está MAL. Usa un helper de §1 o escribe uno con ese molde.
