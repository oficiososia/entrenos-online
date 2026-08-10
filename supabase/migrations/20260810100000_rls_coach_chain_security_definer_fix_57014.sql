-- ============================================================================
-- RLS: las CINCO policies que quedaron con el vicio en las MISMAS tablas que
--      arregló 20260809160000. Segunda mitad del arreglo del 57014.
-- ============================================================================
--
-- SE APLICA A MANO en el SQL Editor del dashboard de Supabase. NO uses
-- `supabase db push`: hay drift entre el repo y la base remota y falla. Este
-- fichero existe para que el repo NO quede desincronizado del dashboard: es la
-- copia fiel de lo que se pega allí. ES IDEMPOTENTE a propósito (se puede
-- volver a ejecutar entero sin romper): `create or replace function` +
-- `drop policy if exists` antes de cada `create policy`.
-- (Mismo estilo que 20260809160000_rls_strength_items_security_definer_fix_57014.sql.)
--
-- ----------------------------------------------------------------------------
-- POR QUÉ ESTE FICHERO EXISTE (léelo: no es una repetición del de ayer)
-- ----------------------------------------------------------------------------
--
-- 20260809160000 reescribió 7 policies y se aplicó en producción. La
-- comprobación estructural del §4.1 de aquel fichero (barrido de pg_policies)
-- confirmó que esas 7 quedaron limpias — y destapó CINCO MÁS, en las MISMAS
-- tablas, que siguen con el patrón malo:
--
--   tablename          | policyname                    | exists_inline | uid_desnudo
--   mesocycles         | mesocycles_owner              | true          | true
--   microcycles        | microcycles_owner             | true          | true
--   periodizations     | periodizations_owner          | true          | true
--   session_segments   | session_segments_owner_write  | true          | true
--   session_segments   | session_segments_read         | true          | true
--
-- ESTO NO ES COSMÉTICO. Postgres evalúa TODAS las policies PERMISIVAS
-- aplicables de una tabla y las combina con OR — no para en la primera que da
-- true, y sobre todo NO deja de PLANIFICARLAS. Cuando el atleta hace
-- `select ... from mesocycles`, el planner expande la nueva
-- `mesocycles_athlete_read` (rápida, una llamada a fn_*) Y TAMBIÉN
-- `mesocycles_owner` (EXISTS inline contra periodizations y athletes, las dos
-- con RLS -> cascada). El coste de planning de la lenta se paga igual. Es
-- decir: la cascada de 57014 puede seguir viva PESE al arreglo de ayer, porque
-- en cada una de esas tablas quedó una policy sucia al lado de la limpia.
--
-- El patrón es exactamente el mismo que ya se diagnosticó dos veces
-- (20260629110000, 20260719100000): EXISTS inline contra tablas con RLS
-- -> expansión en cascada del planner -> planning lentísimo -> timeout 57014;
-- más `auth.uid()` desnudo -> se reevalúa por fila en vez de resolverse como
-- InitPlan una sola vez.
--
-- Nota el patrón histórico, que explica POR QUÉ se colaron: en
-- `workout_assignments` la policy hermana `wa_owner` SÍ está limpia — se migró
-- en 20260719100000. A sus tres hermanas de 20260524190000_periodization_schema.sql
-- (periodizations_owner / mesocycles_owner / microcycles_owner), creadas en el
-- mismo bloque y con el mismo molde, NUNCA las tocó nadie. Y las dos de
-- `session_segments` (20260526250000_workout_sessions_and_seed.sql) se quedaron
-- fuera de 20260629100000, que sí arregló las CUATRO de `workout_sessions` en
-- ese mismo fichero — se migró la tabla padre y se olvidó la hija.
--
-- ESTE CAMBIO ES DE RENDIMIENTO, NO DE PERMISOS. Cada USING/WITH CHECK de
-- abajo reproduce línea a línea el mismo join chain y la misma columna de
-- comparación que la policy que reemplaza. Lo único que cambia es DÓNDE vive
-- el EXISTS. Cada policy lleva ARRIBA su definición ORIGINAL literal para que
-- se pueda comparar a ojo. Y se COMPRUEBA con el §4, que NO es opcional.
--
-- ----------------------------------------------------------------------------
-- LA TRAMPA DE ESTE FICHERO (no la había ayer, léela antes de tocar nada)
-- ----------------------------------------------------------------------------
--
-- Las 7 policies de ayer eran casi todas `for select`. TRES de las cinco de hoy
-- son `FOR ALL`, o sea que tienen WITH CHECK y se evalúan en INSERT.
--
-- En un INSERT, Postgres evalúa el WITH CHECK **antes** de meter la tupla en el
-- heap (ExecWithCheckOptions corre antes de table_tuple_insert). Por tanto una
-- subconsulta que lea la PROPIA tabla NO ve la fila nueva. Consecuencia: un
-- helper parametrizado por el `id` de la propia fila —del estilo
-- `fn_periodization_owned_by_athlete(id)` que ayer se usó en
-- `periodizations_athlete_read`— devolvería SIEMPRE false en el WITH CHECK y
-- DEJARÍA LA TABLA EN SOLO LECTURA. Ayer eso no explotó porque esa policy es
-- `for select` y nunca llega a evaluar un WITH CHECK.
--
-- Por eso los helpers de hoy se parametrizan por la CLAVE AJENA (athlete_id,
-- periodization_id, mesocycle_id, session_id), no por el `id` de la fila — que
-- además es exactamente por donde estaba escrito el EXISTS original, así que
-- la equivalencia es literal. Es el mismo criterio que ya siguen `wa_owner`
-- (microcycle_id) y `strength_items_coach_all` (assignment_id).
--
-- El §4.3 incluye un INSERT POSITIVO dentro de un rollback justamente para
-- cazar esto: si el helper estuviera mal parametrizado, ese INSERT fallaría con
-- 42501 y la app del coach se quedaría sin poder crear planes.
--
-- ----------------------------------------------------------------------------
-- LA SEGUNDA TRAMPA: estas policies NO son `to authenticated`
-- ----------------------------------------------------------------------------
--
-- periodizations_owner, mesocycles_owner y microcycles_owner se crearon SIN
-- cláusula `to`, así que su rol es `public` — se evalúan también para `anon`.
-- (Hoy anon no ve nada porque `auth.uid()` es NULL y el EXISTS da false, no
-- porque la policy lo excluya.)
--
-- Eso cambia el reparto de privilegios respecto de ayer. Ayer se hizo
-- `revoke execute ... from public` en los helpers nuevos: era seguro porque las
-- policies que los llaman son `to authenticated`. Si se hiciera lo mismo aquí,
-- un `select` de `anon` sobre periodizations pasaría de devolver 0 filas a
-- REVENTAR con 42501 "permission denied for function", porque la expresión de
-- una policy se evalúa con los privilegios del rol que consulta. (Es también,
-- de paso, la razón por la que `wa_owner` funciona hoy para anon: los 3 helpers
-- de 20260629110000 nunca perdieron el EXECUTE de PUBLIC por defecto.)
--
-- Solución adoptada, que conserva la conducta actual SIN volver a abrir a
-- PUBLIC entero: `revoke ... from public` + `grant ... to anon, authenticated,
-- service_role` en los tres helpers de la cadena del coach. Para `anon`,
-- `(select auth.uid())` es NULL -> el helper devuelve false -> 0 filas, igual
-- que hoy. Los dos helpers de session_segments NO llevan `anon`: esas dos
-- policies sí son `to authenticated`.
--
-- El §4.5 comprueba exactamente esto: anon debe ver 0 filas Y NO debe dar error.
--
-- ----------------------------------------------------------------------------
-- QUÉ HACE
-- ----------------------------------------------------------------------------
--   §1  Helpers SECURITY DEFINER: 5 nuevos (3 de la cadena del coach + 2 de
--       workout_sessions). No redefine ninguno de los 7 de ayer: se reusan tal
--       cual donde encajan.
--   §2  Reescribe periodizations_owner / mesocycles_owner / microcycles_owner
--   §3  Reescribe session_segments_read / session_segments_owner_write
--   §4  AVISO DE SEGURIDAD + procedimiento de verificación de aislamiento
--   §5  ALCANCE DUDOSO: session_segments_read — NO se cambia, se reporta
--   §6  Lo que sigue con el mismo vicio y NO se toca aquí
--
-- NO toca: ninguna tabla, ningún índice, ningún código de aplicación, ninguna
-- de las 7 policies de ayer, ni `wa_owner`, ni las 4 de `workout_sessions`
-- (limpias desde 20260629100000/20260629110000).


-- ============================================================================
-- §1  HELPERS SECURITY DEFINER
-- ============================================================================
-- Regla de oro del proyecto, ninguna excepción:
--   · `stable security definer set search_path = public`
--   · `auth.uid()` SIEMPRE envuelto en `(select auth.uid())`
--   · el join chain vive DENTRO de la función, nunca inline en la policy
--   · la función devuelve un booleano y nada más: no filtra ni expone filas
--   · se parametriza por la CLAVE AJENA que usa el EXISTS original, nunca por
--     el `id` de la propia fila si la policy tiene WITH CHECK (ver la trampa
--     de la cabecera)

-- --- Cadena del coach: athletes.coach_id -------------------------------------

-- Un salto. Para periodizations_owner, cuyo EXISTS original entra por
-- `athlete_id`. No se puede usar fn_periodization_managed_by_coach(id) aquí:
-- la policy es FOR ALL y en el INSERT la fila todavía no existe.
create or replace function public.fn_athlete_managed_by_coach(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from athletes a
    where a.id = p_athlete_id and a.coach_id = (select auth.uid())
  );
$$;

-- Dos saltos. Para mesocycles_owner, que entra por `periodization_id`.
-- Hermana exacta de fn_periodization_owned_by_athlete (de ayer), cambiando
-- a.user_id por a.coach_id.
create or replace function public.fn_periodization_managed_by_coach(p_periodization_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from periodizations p
      join athletes a on a.id = p.athlete_id
    where p.id = p_periodization_id and a.coach_id = (select auth.uid())
  );
$$;

-- Tres saltos. Para microcycles_owner, que entra por `mesocycle_id`.
-- Hermana exacta de fn_mesocycle_owned_by_athlete (de ayer), cambiando
-- a.user_id por a.coach_id.
create or replace function public.fn_mesocycle_managed_by_coach(p_meso_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from mesocycles meso
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where meso.id = p_meso_id and a.coach_id = (select auth.uid())
  );
$$;

-- --- Cadena de la biblioteca: workout_sessions.owner_user_id -----------------
-- `workout_sessions` tiene CUATRO policies permisivas propias (read / write /
-- update / delete). Un EXISTS inline contra ella desde session_segments obliga
-- al planner a expandir las cuatro: exactamente la cascada que se quiere matar.

-- Propiedad estricta. Para session_segments_owner_write.
create or replace function public.fn_session_owned_by_user(p_session_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from workout_sessions s
    where s.id = p_session_id and s.owner_user_id = (select auth.uid())
  );
$$;

-- Visibilidad de lectura: propia O de catálogo compartido (owner_user_id null).
-- REPRODUCE, no corrige, el predicado de session_segments_read. Es el mismo
-- booleano que ya usa la policy `workout_sessions_read` sobre la tabla padre
-- desde 20260629100000. Ver §5: su alcance es ancho a propósito (o eso parece)
-- y NO se estrecha aquí.
create or replace function public.fn_session_readable_by_user(p_session_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from workout_sessions s
    where s.id = p_session_id
      and (s.owner_user_id is null or s.owner_user_id = (select auth.uid()))
  );
$$;

comment on function public.fn_athlete_managed_by_coach(uuid) is
  'true si el atleta pertenece al coach autenticado (athletes.coach_id). SECURITY DEFINER a proposito: salta la RLS de athletes para evitar la expansion en cascada del planner (57014). Devuelve SOLO un booleano ya filtrado por (select auth.uid()) — no expone ninguna fila. Se parametriza por athlete_id (clave ajena) y no por el id de la fila, porque la policy que lo usa es FOR ALL y en el INSERT la fila aun no existe.';
comment on function public.fn_periodization_managed_by_coach(uuid) is
  'true si la periodizacion es de un atleta del coach autenticado (periodizations -> athletes.coach_id). Hermana de fn_periodization_owned_by_athlete con a.coach_id en vez de a.user_id. Mismo contrato y misma justificacion.';
comment on function public.fn_mesocycle_managed_by_coach(uuid) is
  'true si el mesociclo cuelga de un plan de un atleta del coach autenticado (mesocycles -> periodizations -> athletes.coach_id). Hermana de fn_mesocycle_owned_by_athlete con a.coach_id en vez de a.user_id.';
comment on function public.fn_session_owned_by_user(uuid) is
  'true si la sesion de la biblioteca pertenece al usuario autenticado (workout_sessions.owner_user_id). SECURITY DEFINER para evitar que el planner expanda las 4 policies permisivas de workout_sessions al evaluarla desde session_segments.';
comment on function public.fn_session_readable_by_user(uuid) is
  'true si la sesion es de catalogo compartido (owner_user_id is null) O del usuario autenticado. Reproduce literalmente el predicado de la policy workout_sessions_read. OJO: es deliberadamente ANCHA (cualquier autenticado ve el catalogo compartido); no endurecer sin decision explicita del entrenador.';

-- Postgres concede EXECUTE a PUBLIC por defecto en toda función nueva, y PUBLIC
-- incluye a `anon`. En una función SECURITY DEFINER eso es superficie gratis:
-- se retira de PUBLIC y se concede explícitamente a los roles que la necesitan.
revoke execute on function public.fn_athlete_managed_by_coach(uuid)       from public;
revoke execute on function public.fn_periodization_managed_by_coach(uuid) from public;
revoke execute on function public.fn_mesocycle_managed_by_coach(uuid)     from public;
revoke execute on function public.fn_session_owned_by_user(uuid)          from public;
revoke execute on function public.fn_session_readable_by_user(uuid)       from public;

-- `anon` SÍ en los tres de la cadena del coach: las policies que los llaman
-- tienen rol `public`, así que anon las evalúa. Sin este grant, un select
-- anónimo sobre periodizations/mesocycles/microcycles pasaría de "0 filas" a
-- error 42501. Con él, la conducta es idéntica a la de hoy (auth.uid() es NULL
-- para anon -> el helper devuelve false -> 0 filas). Ver §4.5.
grant execute on function public.fn_athlete_managed_by_coach(uuid)       to anon, authenticated, service_role;
grant execute on function public.fn_periodization_managed_by_coach(uuid) to anon, authenticated, service_role;
grant execute on function public.fn_mesocycle_managed_by_coach(uuid)     to anon, authenticated, service_role;

-- Los dos de session_segments NO llevan `anon`: sus policies son
-- `to authenticated`, anon nunca llega a evaluarlas.
grant execute on function public.fn_session_owned_by_user(uuid)          to authenticated, service_role;
grant execute on function public.fn_session_readable_by_user(uuid)       to authenticated, service_role;


-- ============================================================================
-- §2  La cadena del coach: periodizations / mesocycles / microcycles
-- ============================================================================
-- Las tres vienen de 20260524190000_periodization_schema.sql:71-104, son
-- `for all` SIN cláusula `to` (rol `public`), y nunca han sido redefinidas ni
-- por `alter policy` ni por `drop/create` en ningún fichero del repo: lo que
-- hay en aquel fichero ES lo que hay en la base. Se conserva la ausencia de
-- `to` — cambiar el rol sería un cambio de permisos, no de rendimiento.

alter table public.periodizations enable row level security;
alter table public.mesocycles     enable row level security;
alter table public.microcycles    enable row level security;

-- ----------------------------------------------------------------------------
-- periodizations_owner  (FOR ALL, rol public)
-- ORIGINAL (20260524190000_periodization_schema.sql:73-76), literal:
--   create policy "periodizations_owner" on public.periodizations
--     for all
--     using (exists (select 1 from public.athletes a
--                    where a.id = athlete_id and a.coach_id = auth.uid()))
--     with check (exists (select 1 from public.athletes a
--                    where a.id = athlete_id and a.coach_id = auth.uid()));
-- fn_athlete_managed_by_coach(athlete_id) es ese EXISTS palabra por palabra:
-- misma tabla, mismo `a.id = athlete_id`, misma comparación `a.coach_id`. La
-- única diferencia es `(select auth.uid())`. Coincide 1:1.
-- ----------------------------------------------------------------------------
drop policy if exists "periodizations_owner" on public.periodizations;
create policy "periodizations_owner" on public.periodizations
  for all
  using      (public.fn_athlete_managed_by_coach(athlete_id))
  with check (public.fn_athlete_managed_by_coach(athlete_id));

comment on policy "periodizations_owner" on public.periodizations is
  'Coach gestiona (CRUD) las periodizaciones de SUS atletas via athlete_id -> athletes.coach_id. Reescrita a fn_athlete_managed_by_coach() (SECURITY DEFINER, con (select auth.uid())) el 2026-08-10: la version original de 20260524190000 tenia el EXISTS inline contra athletes (tabla con RLS) y auth.uid() desnudo, y seguia expandiendose en cascada al lado de periodizations_athlete_read pese al arreglo de 20260809160000. Misma semantica exacta que la policy anterior, incluido el rol public (sin clausula to).';

-- ----------------------------------------------------------------------------
-- mesocycles_owner  (FOR ALL, rol public)
-- ORIGINAL (20260524190000_periodization_schema.sql:79-89), literal:
--   create policy "mesocycles_owner" on public.mesocycles
--     for all
--     using (exists (
--       select 1 from public.periodizations p
--       join public.athletes a on a.id = p.athlete_id
--       where p.id = periodization_id and a.coach_id = auth.uid()
--     ))
--     with check (exists (   -- idéntico
--       select 1 from public.periodizations p
--       join public.athletes a on a.id = p.athlete_id
--       where p.id = periodization_id and a.coach_id = auth.uid()
--     ));
-- fn_periodization_managed_by_coach(periodization_id): mismas dos tablas, mismo
-- join, mismo `p.id = periodization_id`, misma comparación `a.coach_id`.
-- Coincide 1:1.
-- ----------------------------------------------------------------------------
drop policy if exists "mesocycles_owner" on public.mesocycles;
create policy "mesocycles_owner" on public.mesocycles
  for all
  using      (public.fn_periodization_managed_by_coach(periodization_id))
  with check (public.fn_periodization_managed_by_coach(periodization_id));

comment on policy "mesocycles_owner" on public.mesocycles is
  'Coach gestiona (CRUD) los mesociclos de los planes de SUS atletas via periodization_id -> periodizations -> athletes.coach_id. Reescrita a fn_periodization_managed_by_coach() (SECURITY DEFINER) el 2026-08-10; misma semantica exacta que la original de 20260524190000, incluido el rol public. Se parametriza por periodization_id y no por id porque la policy es FOR ALL: en el INSERT la fila aun no esta en la tabla y un helper sobre el propio id daria false siempre.';

-- ----------------------------------------------------------------------------
-- microcycles_owner  (FOR ALL, rol public)
-- ORIGINAL (20260524190000_periodization_schema.sql:93-105), literal:
--   create policy "microcycles_owner" on public.microcycles
--     for all
--     using (exists (
--       select 1 from public.mesocycles m
--       join public.periodizations p on p.id = m.periodization_id
--       join public.athletes a on a.id = p.athlete_id
--       where m.id = mesocycle_id and a.coach_id = auth.uid()
--     ))
--     with check (exists (   -- idéntico
--       select 1 from public.mesocycles m
--       join public.periodizations p on p.id = m.periodization_id
--       join public.athletes a on a.id = p.athlete_id
--       where m.id = mesocycle_id and a.coach_id = auth.uid()
--     ));
-- fn_mesocycle_managed_by_coach(mesocycle_id): mismas tres tablas, mismo orden
-- de joins, mismo `m.id = mesocycle_id`, misma comparación `a.coach_id`.
-- Coincide 1:1.
-- ----------------------------------------------------------------------------
drop policy if exists "microcycles_owner" on public.microcycles;
create policy "microcycles_owner" on public.microcycles
  for all
  using      (public.fn_mesocycle_managed_by_coach(mesocycle_id))
  with check (public.fn_mesocycle_managed_by_coach(mesocycle_id));

comment on policy "microcycles_owner" on public.microcycles is
  'Coach gestiona (CRUD) los microciclos de los planes de SUS atletas via mesocycle_id -> mesocycles -> periodizations -> athletes.coach_id. Reescrita a fn_mesocycle_managed_by_coach() (SECURITY DEFINER) el 2026-08-10; misma semantica exacta que la original de 20260524190000, incluido el rol public. Parametrizada por mesocycle_id (clave ajena) por la misma razon que mesocycles_owner.';


-- ============================================================================
-- §3  La biblioteca: session_segments
-- ============================================================================
-- Las dos vienen de 20260526250000_workout_sessions_and_seed.sql:59-81, las dos
-- son `to authenticated`, y nunca se redefinieron. 20260629100000 arregló las
-- CUATRO policies de la tabla PADRE (`workout_sessions`) en ese mismo fichero
-- y dejó estas dos fuera; 20260809160000 añadió aquí
-- `session_segments_athlete_read` (limpia) sin tocarlas. Resultado hoy: tres
-- policies permisivas en la tabla, dos de ellas sucias.

alter table public.session_segments enable row level security;

-- ----------------------------------------------------------------------------
-- session_segments_read  (FOR SELECT, to authenticated)   <- LEER §5
-- ORIGINAL (20260526250000_workout_sessions_and_seed.sql:59-67), literal:
--   create policy "session_segments_read" on public.session_segments
--     for select to authenticated
--     using (
--       exists (
--         select 1 from public.workout_sessions s
--         where s.id = session_segments.session_id
--           and (s.owner_user_id is null or s.owner_user_id = auth.uid())
--       )
--     );
-- fn_session_readable_by_user(session_id) es ese EXISTS palabra por palabra:
-- misma tabla, mismo `s.id = session_id`, mismo OR con `owner_user_id is null`
-- INTACTO. Se conserva la disyunción tal cual: NO se estrecha el alcance aquí.
-- Es el mismo booleano que la policy `workout_sessions_read` de la tabla padre.
-- Coincide 1:1.
-- ----------------------------------------------------------------------------
drop policy if exists "session_segments_read" on public.session_segments;
create policy "session_segments_read" on public.session_segments
  for select
  to authenticated
  using (public.fn_session_readable_by_user(session_id));

comment on policy "session_segments_read" on public.session_segments is
  'Lectura de segmentos: cualquier autenticado ve los de sesiones de CATALOGO COMPARTIDO (workout_sessions.owner_user_id is null) y los de SUS propias sesiones. Reescrita a fn_session_readable_by_user() (SECURITY DEFINER) el 2026-08-10; el predicado, incluida la disyuncion owner_user_id is null, es literalmente el de la original de 20260526250000 — el alcance NO se ha tocado. Es el mismo booleano que la policy workout_sessions_read de la tabla padre.';

-- ----------------------------------------------------------------------------
-- session_segments_owner_write  (FOR ALL, to authenticated)
-- ORIGINAL (20260526250000_workout_sessions_and_seed.sql:69-81), literal:
--   create policy "session_segments_owner_write" on public.session_segments
--     for all to authenticated
--     using (
--       exists (
--         select 1 from public.workout_sessions s
--         where s.id = session_segments.session_id and s.owner_user_id = auth.uid()
--       )
--     )
--     with check (   -- idéntico
--       exists (
--         select 1 from public.workout_sessions s
--         where s.id = session_segments.session_id and s.owner_user_id = auth.uid()
--       )
--     );
-- fn_session_owned_by_user(session_id): misma tabla, mismo `s.id = session_id`,
-- misma comparación `s.owner_user_id`, SIN el OR de catálogo (aquí no lo había).
-- Coincide 1:1. Parametrizada por session_id (clave ajena), imprescindible
-- porque es FOR ALL.
-- ----------------------------------------------------------------------------
drop policy if exists "session_segments_owner_write" on public.session_segments;
create policy "session_segments_owner_write" on public.session_segments
  for all
  to authenticated
  using      (public.fn_session_owned_by_user(session_id))
  with check (public.fn_session_owned_by_user(session_id));

comment on policy "session_segments_owner_write" on public.session_segments is
  'Escritura (CRUD) de segmentos: solo el DUENO de la sesion, via session_id -> workout_sessions.owner_user_id. Sin el OR de catalogo compartido: los segmentos de las sesiones de catalogo (owner_user_id is null) NO son editables por nadie a traves de esta policy — igual que en la original de 20260526250000. Reescrita a fn_session_owned_by_user() (SECURITY DEFINER) el 2026-08-10; misma semantica exacta.';


-- ============================================================================
-- §4  AVISO DE SEGURIDAD  ·  ESTO NO SE APLICA A CIEGAS
-- ============================================================================
--
-- Las funciones de §1 son SECURITY DEFINER: se ejecutan con los privilegios del
-- dueño (postgres) y por tanto SALTAN la RLS de athletes, periodizations,
-- mesocycles y workout_sessions. Ese salto es el punto del arreglo — y también
-- su riesgo: si el WHERE de una de ellas estuviera mal (un `a.user_id` donde
-- debía ir `a.coach_id`, un filtro que se pierde, un `search_path`
-- secuestrable), el coach A vería y EDITARÍA los planes de los atletas del
-- coach B, y NADA más lo impediría. Aquí el riesgo es mayor que ayer porque
-- tres de las cinco son FOR ALL: no se filtran datos, se pueden ESCRIBIR.
--
-- Las tres defensas que lo evitan, y que hay que confirmar que siguen puestas:
--   1. `set search_path = public` en TODAS las funciones.
--   2. La función devuelve `boolean`, nunca filas.
--   3. El filtro por `(select auth.uid())` está DENTRO del EXISTS, en la misma
--      subconsulta que el join chain.
--
-- Ejecuta TODO el bloque de abajo tras aplicar la migración. Los pasos B a E
-- son los que demuestran el aislamiento. Si alguno no da el resultado esperado:
-- REVIERTE (§4.8) y no dejes esto en producción.
--
-- ----------------------------------------------------------------------------
-- §4.0  Preparar los datos del test (como `postgres` en el SQL Editor)
-- ----------------------------------------------------------------------------
-- Necesitas DOS COACHES distintos, cada uno con al menos un atleta con plan; y
-- dos atletas vinculados a usuarios distintos. Si en la base solo hay un coach,
-- el paso C se queda a medias: dilo y decide si se crea un coach de prueba.
--
--   select a.coach_id                       as coach_uid,
--          count(distinct a.id)             as atletas,
--          count(distinct p.id)             as periodizaciones,
--          count(distinct m.id)             as mesociclos,
--          count(distinct mc.id)            as microciclos,
--          min(a.id::text)                  as un_atleta_suyo,
--          min(p.id::text)                  as una_periodizacion_suya,
--          min(m.id::text)                  as un_mesociclo_suyo
--   from public.athletes a
--   left join public.periodizations p  on p.athlete_id = a.id
--   left join public.mesocycles m      on m.periodization_id = p.id
--   left join public.microcycles mc    on mc.mesocycle_id = m.id
--   where a.coach_id is not null
--   group by 1
--   order by periodizaciones desc;
--
-- Anota de DOS filas distintas:
--   C1_UID, C1_ATHLETE, C1_PERIODIZATION, C1_MESO
--   C2_UID, C2_ATHLETE, C2_PERIODIZATION, C2_MESO
--
-- Y dos atletas con usuario, para el paso D:
--   select a.id, a.user_id as auth_uid, a.coach_id, count(p.id) as planes
--   from public.athletes a
--   left join public.periodizations p on p.athlete_id = a.id
--   where a.user_id is not null
--   group by 1,2,3 order by planes desc;
--   -- Anota A_UID y B_UID (usuarios de dos atletas DISTINTOS).
--
-- Totales de contraste:
--   select (select count(*) from public.periodizations) as total_periodizaciones,
--          (select count(*) from public.mesocycles)     as total_mesociclos,
--          (select count(*) from public.microcycles)    as total_microciclos,
--          (select count(*) from public.session_segments) as total_segmentos;
--   -- El test es VACUO si un solo coach tiene TODO. Compruébalo.
--
-- Y una sesión de otro usuario + una de catálogo, para el paso F:
--   select id, name, owner_user_id from public.workout_sessions
--   where owner_user_id is not null order by created_at desc limit 5;   -- OTRO_SESSION
--   select id, name from public.workout_sessions
--   where owner_user_id is null order by created_at desc limit 5;       -- CATALOGO_SESSION
--
-- ----------------------------------------------------------------------------
-- §4.1  Paso A — comprobación estructural: ninguna policy queda con el vicio
-- ----------------------------------------------------------------------------
-- Este es el barrido que destapó las cinco de este fichero. Debe salir VACÍO
-- para las cinco tablas de estas dos migraciones.
--
--   select tablename, policyname, cmd, roles,
--          (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%EXISTS%'
--            as exists_inline,
--          replace(coalesce(qual,'') || ' ' || coalesce(with_check,''),
--                  '( SELECT auth.uid() AS uid)', '') like '%auth.uid()%'
--            as uid_desnudo
--   from pg_policies
--   where schemaname = 'public'
--     and tablename in ('periodizations','mesocycles','microcycles',
--                       'session_segments','workout_assignments',
--                       'workout_sessions','strength_session_items')
--   order by tablename, policyname;
--   -- ESPERADO: exists_inline = f y uid_desnudo = f en TODAS las filas.
--
-- Y la versión "solo lo malo", que es la que se pega en el informe:
--
--   select tablename, policyname, cmd, qual, with_check
--   from pg_policies
--   where schemaname = 'public'
--     and tablename in ('periodizations','mesocycles','microcycles',
--                       'session_segments','workout_assignments',
--                       'workout_sessions','strength_session_items')
--     and ( (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%EXISTS%'
--        or replace(coalesce(qual,'') || ' ' || coalesce(with_check,''),
--                   '( SELECT auth.uid() AS uid)', '') like '%auth.uid()%' )
--   order by tablename, policyname;
--   -- ESPERADO: 0 filas. Si sale algo, NO está terminado.
--
-- Barrido general del vicio en TODO el esquema (lo que salga es la deuda de §6):
--
--   select tablename, policyname, cmd, qual, with_check
--   from pg_policies
--   where schemaname = 'public'
--     and ( (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%EXISTS%'
--        or replace(coalesce(qual,'') || ' ' || coalesce(with_check,''),
--                   '( SELECT auth.uid() AS uid)', '') like '%auth.uid()%' )
--   order by tablename, policyname;
--
-- Funciones blindadas (las 12 fn_*: 7 de ayer + 5 de hoy):
--   select p.proname, p.prosecdef, p.provolatile, p.proconfig
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and p.proname like 'fn_%'
--   order by 1;
--   -- ESPERADO: prosecdef = t, provolatile = 's',
--   --           proconfig = {search_path=public} en TODAS.
--
-- Quién puede ejecutarlas:
--   select p.proname, coalesce(p.proacl::text, '(por defecto: PUBLIC)') as acl
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and p.proname like 'fn_%'
--   order by 1;
--   -- ESPERADO: fn_athlete_managed_by_coach / fn_periodization_managed_by_coach
--   --           / fn_mesocycle_managed_by_coach -> anon + authenticated + service_role
--   --           fn_session_owned_by_user / fn_session_readable_by_user
--   --           -> authenticated + service_role, SIN anon
--
-- ----------------------------------------------------------------------------
-- §4.2  Paso B — un coach solo ve lo de SUS atletas
-- ----------------------------------------------------------------------------
-- Se impersona con `set local role authenticated` + el claim `sub` del JWT.
-- `postgres` tiene BYPASSRLS; al cambiar de rol se pierde, así que la RLS SÍ se
-- aplica dentro del bloque. Todo en una transacción con rollback: no escribe.
--
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','C1_UID','role','authenticated')::text, true);
--     set local role authenticated;
--
--     -- B.1  qué ve
--     select (select count(*) from public.periodizations) as ve_periodizaciones,
--            (select count(*) from public.mesocycles)     as ve_mesociclos,
--            (select count(*) from public.microcycles)    as ve_microciclos;
--
--     -- B.2  ¿ve algo que NO sea de sus atletas?  ->  las tres deben ser 0
--     select
--       (select count(*) from public.periodizations p
--         where not public.fn_athlete_managed_by_coach(p.athlete_id))       as periodizaciones_ajenas,
--       (select count(*) from public.mesocycles m
--         where not public.fn_periodization_managed_by_coach(m.periodization_id)) as mesociclos_ajenos,
--       (select count(*) from public.microcycles mc
--         where not public.fn_mesocycle_managed_by_coach(mc.mesocycle_id))  as microciclos_ajenos;
--
--     -- B.3  una periodización CONCRETA del OTRO coach  ->  0 filas
--     select * from public.periodizations where id = 'C2_PERIODIZATION';
--     select * from public.mesocycles     where periodization_id = 'C2_PERIODIZATION';
--
--     -- B.4  los helpers, directamente
--     select public.fn_athlete_managed_by_coach('C1_ATHLETE')             as debe_ser_true,
--            public.fn_athlete_managed_by_coach('C2_ATHLETE')             as debe_ser_false,
--            public.fn_periodization_managed_by_coach('C1_PERIODIZATION') as debe_ser_true,
--            public.fn_periodization_managed_by_coach('C2_PERIODIZATION') as debe_ser_false,
--            public.fn_mesocycle_managed_by_coach('C1_MESO')              as debe_ser_true,
--            public.fn_mesocycle_managed_by_coach('C2_MESO')              as debe_ser_false;
--   rollback;
--
-- Contraste independiente de B.1, ahora como `postgres` (sin RLS):
--   select
--     (select count(*) from public.periodizations p
--        join public.athletes a on a.id = p.athlete_id
--        where a.coach_id = 'C1_UID')                                   as periodizaciones,
--     (select count(*) from public.mesocycles m
--        join public.periodizations p on p.id = m.periodization_id
--        join public.athletes a on a.id = p.athlete_id
--        where a.coach_id = 'C1_UID')                                   as mesociclos,
--     (select count(*) from public.microcycles mc
--        join public.mesocycles m on m.id = mc.mesocycle_id
--        join public.periodizations p on p.id = m.periodization_id
--        join public.athletes a on a.id = p.athlete_id
--        where a.coach_id = 'C1_UID')                                   as microciclos;
--   -- Debe coincidir EXACTAMENTE con B.1.
--
-- ----------------------------------------------------------------------------
-- §4.3  Paso C — dos coaches son DISJUNTOS, y las escrituras respetan el muro
-- ----------------------------------------------------------------------------
-- Repite TODO el §4.2 con C2_UID intercambiando C1 y C2: el aislamiento tiene
-- que ser simétrico. Después comprueba la disjunción:
--   ve_periodizaciones(C1) + ve_periodizaciones(C2) <= total_periodizaciones,
--   y = total si en la base solo hay esos dos coaches y cada atleta tiene uno.
--
-- ESCRITURAS. Estas tres policies son FOR ALL: hay que probar el WITH CHECK en
-- las dos direcciones. Todo dentro de rollback.
--
--   -- C.1  NEGATIVO: el coach 1 NO puede crear un plan al atleta del coach 2.
--   --      ESPERADO: error 42501 "new row violates row-level security policy".
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','C1_UID','role','authenticated')::text, true);
--     set local role authenticated;
--     insert into public.periodizations (athlete_id, name, start_date, end_date)
--     values ('C2_ATHLETE', 'LEAK-TEST', current_date, current_date + 30);
--   rollback;
--
--   -- C.2  NEGATIVO: tampoco un mesociclo bajo una periodización ajena.
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','C1_UID','role','authenticated')::text, true);
--     set local role authenticated;
--     insert into public.mesocycles (periodization_id, phase_id, start_date, end_date, order_index)
--     values ('C2_PERIODIZATION', 1, current_date, current_date + 7, 99);
--   rollback;
--
--   -- C.3  NEGATIVO: ni un microciclo bajo un mesociclo ajeno.
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','C1_UID','role','authenticated')::text, true);
--     set local role authenticated;
--     insert into public.microcycles (mesocycle_id, week_start)
--     values ('C2_MESO', current_date);
--   rollback;
--
--   -- C.4  NEGATIVO: no puede EDITAR lo ajeno  ->  debe decir UPDATE 0 / 0 filas
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','C1_UID','role','authenticated')::text, true);
--     set local role authenticated;
--     update public.periodizations set name = 'LEAK-TEST' where id = 'C2_PERIODIZATION';
--     delete from public.mesocycles where periodization_id = 'C2_PERIODIZATION';
--   rollback;
--
--   -- C.5  POSITIVO  ** IMPRESCINDIBLE: es el que caza la trampa del WITH CHECK
--   --      en INSERT descrita en la cabecera. Si esto falla con 42501, el helper
--   --      está mal parametrizado y el coach se queda SIN PODER CREAR PLANES.
--   --      ESPERADO: los tres INSERT dicen INSERT 0 1.
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','C1_UID','role','authenticated')::text, true);
--     set local role authenticated;
--
--     insert into public.periodizations (athlete_id, name, start_date, end_date)
--     values ('C1_ATHLETE', 'SELF-TEST (rollback)', current_date, current_date + 30)
--     returning id;                                    -- anota NEW_PERIODIZATION
--
--     insert into public.mesocycles (periodization_id, phase_id, start_date, end_date, order_index)
--     select id, 1, current_date, current_date + 7, 99
--     from public.periodizations where name = 'SELF-TEST (rollback)'
--     returning id;                                    -- anota NEW_MESO
--
--     insert into public.microcycles (mesocycle_id, week_start)
--     select id, current_date
--     from public.mesocycles where order_index = 99
--       and periodization_id = (select id from public.periodizations
--                               where name = 'SELF-TEST (rollback)')
--     returning id;
--
--     -- y que las vea inmediatamente (USING funciona sobre lo recién escrito)
--     select count(*) as debe_ser_1 from public.periodizations
--     where name = 'SELF-TEST (rollback)';
--   rollback;
--   -- Comprueba después, como postgres, que no quedó nada:
--   --   select count(*) as debe_ser_0 from public.periodizations
--   --   where name = 'SELF-TEST (rollback)';
--
-- Si un INSERT aborta la transacción (es lo esperado en C.1-C.3), ejecuta cada
-- bloque por separado.
--
-- ----------------------------------------------------------------------------
-- §4.4  Paso D — un atleta no ve el plan de otro atleta
-- ----------------------------------------------------------------------------
-- Esto valida que la reescritura de §2 no ha abierto por el lado del atleta:
-- ahora sobre cada tabla hay DOS policies permisivas (la _owner del coach y la
-- _athlete_read de ayer) y el resultado es su OR. Un atleta no es coach de
-- nadie, así que la _owner debe aportar CERO.
--
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','A_UID','role','authenticated')::text, true);
--     set local role authenticated;
--
--     -- D.1  qué ve
--     select (select count(*) from public.periodizations) as ve_periodizaciones,
--            (select count(*) from public.mesocycles)     as ve_mesociclos,
--            (select count(*) from public.microcycles)    as ve_microciclos;
--
--     -- D.2  ¿ve algo que no sea suyo?  ->  las tres deben ser 0
--     select
--       (select count(*) from public.periodizations p
--         where not public.fn_periodization_owned_by_athlete(p.id))  as periodizaciones_ajenas,
--       (select count(*) from public.mesocycles m
--         where not public.fn_mesocycle_owned_by_athlete(m.id))      as mesociclos_ajenos,
--       (select count(*) from public.microcycles mc
--         where not public.fn_microcycle_owned_by_athlete(mc.id))    as microciclos_ajenos;
--
--     -- D.3  la policy del coach no le aporta NADA  ->  las tres deben ser 0
--     select
--       (select count(*) from public.periodizations p
--         where public.fn_athlete_managed_by_coach(p.athlete_id))            as como_coach_p,
--       (select count(*) from public.mesocycles m
--         where public.fn_periodization_managed_by_coach(m.periodization_id)) as como_coach_m,
--       (select count(*) from public.microcycles mc
--         where public.fn_mesocycle_managed_by_coach(mc.mesocycle_id))       as como_coach_mc;
--
--     -- D.4  ¿puede ESCRIBIR?  ->  UPDATE 0 (la _athlete_read es solo SELECT)
--     update public.periodizations set name = 'LEAK-TEST';
--   rollback;
--
-- Repite con B_UID y comprueba que los conjuntos de A y B son DISJUNTOS.
-- Contraste como `postgres`, debe coincidir con D.1:
--   select count(*) from public.periodizations p
--   join public.athletes a on a.id = p.athlete_id where a.user_id = 'A_UID';
--
-- ----------------------------------------------------------------------------
-- §4.5  Paso E — el anónimo no ve NADA (y NO da error)
-- ----------------------------------------------------------------------------
-- Las tres policies de §2 tienen rol `public`, así que anon SÍ las evalúa. Este
-- paso comprueba las dos mitades: 0 filas Y sin 42501 por el EXECUTE del helper
-- (ver la segunda trampa de la cabecera). Si alguna de estas consultas devuelve
-- ERROR en vez de 0, falta el `grant ... to anon` de §1.
--
--   begin;
--     select set_config('request.jwt.claims', '', true);
--     set local role anon;
--     select (select count(*) from public.periodizations)   as debe_ser_0_p,
--            (select count(*) from public.mesocycles)       as debe_ser_0_m,
--            (select count(*) from public.microcycles)      as debe_ser_0_mc,
--            (select count(*) from public.session_segments) as debe_ser_0_ss;
--     -- y los helpers directamente: deben devolver false, no error
--     select public.fn_athlete_managed_by_coach('C1_ATHLETE')             as debe_ser_false,
--            public.fn_periodization_managed_by_coach('C1_PERIODIZATION') as debe_ser_false,
--            public.fn_mesocycle_managed_by_coach('C1_MESO')              as debe_ser_false;
--   rollback;
--
-- ----------------------------------------------------------------------------
-- §4.6  Paso F — session_segments: el catálogo sigue siendo legible, lo ajeno no
-- ----------------------------------------------------------------------------
-- Aquí lo que se comprueba es que el alcance NO ha cambiado: la lectura del
-- catálogo compartido tiene que SEGUIR funcionando (si se rompe, la biblioteca
-- del coach se queda vacía) y la escritura tiene que seguir siendo solo del
-- dueño. Ver §5.
--
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','C1_UID','role','authenticated')::text, true);
--     set local role authenticated;
--
--     -- F.1  ve los segmentos del CATÁLOGO compartido  ->  > 0 (igual que antes)
--     select count(*) as ve_catalogo
--     from public.session_segments ss
--     join public.workout_sessions s on s.id = ss.session_id
--     where s.owner_user_id is null;
--
--     -- F.2  ve segmentos de sesiones de OTRO usuario que no le han asignado
--     --      ->  debe ser 0
--     select count(*) as ajenos_visibles
--     from public.session_segments ss
--     where not public.fn_session_readable_by_user(ss.session_id)
--       and not public.fn_session_visible_to_athlete(ss.session_id);
--
--     -- F.3  NO puede escribir en una sesión ajena  ->  UPDATE 0
--     update public.session_segments set notes = 'LEAK-TEST'
--     where session_id = 'OTRO_SESSION';
--
--     -- F.4  NO puede escribir en el catálogo compartido  ->  UPDATE 0
--     --      (owner_user_id is null nunca cumple owner_user_id = auth.uid())
--     update public.session_segments set notes = 'LEAK-TEST'
--     where session_id = 'CATALOGO_SESSION';
--
--     -- F.5  los helpers
--     select public.fn_session_readable_by_user('CATALOGO_SESSION') as debe_ser_true,
--            public.fn_session_owned_by_user('CATALOGO_SESSION')    as debe_ser_false,
--            public.fn_session_owned_by_user('OTRO_SESSION')        as debe_ser_false;
--   rollback;
--
-- Contraste de F.1 como `postgres` (sin RLS): debe dar el MISMO número.
--   select count(*) from public.session_segments ss
--   join public.workout_sessions s on s.id = ss.session_id
--   where s.owner_user_id is null;
--
-- ----------------------------------------------------------------------------
-- §4.7  Paso G — que además vaya rápido: EXPLAIN ANTES / DESPUÉS
-- ----------------------------------------------------------------------------
-- ESTO ES LA PRUEBA DEL DELITO. Ejecuta el bloque ANTES de aplicar §1-§3 y
-- guarda la salida; luego aplica y ejecútalo otra vez. Es el mismo SQL: lo
-- único que cambia entre las dos pasadas es la migración.
--
-- Impersonando a un ATLETA (es el caso que revienta: `/` y `/calendario`):
--
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','A_UID','role','authenticated')::text, true);
--     set local role authenticated;
--
--     explain (analyze, buffers, verbose)
--       select * from public.periodizations limit 50;
--
--     explain (analyze, buffers, verbose)
--       select * from public.mesocycles limit 50;
--
--     explain (analyze, buffers, verbose)
--       select * from public.microcycles limit 50;
--
--     explain (analyze, buffers, verbose)
--       select * from public.session_segments limit 50;
--
--     -- la consulta real del calendario, con el embed que revienta
--     explain (analyze, buffers)
--       select wa.*, ss.*
--       from public.workout_assignments wa
--       left join public.session_segments ss on ss.session_id = wa.session_id
--       limit 50;
--   rollback;
--
-- QUÉ MIRAR, y en este orden:
--   1. `Planning Time`. Es el número que importa: la cascada se paga PLANIFICANDO.
--      Si baja de cientos/miles de ms a decenas, el arreglo funcionó.
--   2. En el plan NO debe quedar NINGÚN `SubPlan` ni `InitPlan` que lea
--      athletes / periodizations / mesocycles / microcycles / workout_sessions.
--      ANTES: uno anidado por cada policy expandida (es lo que en 20260629110000
--      se midió como "162 subplans"). DESPUÉS: solo el scan de la tabla y las
--      llamadas a `fn_*` en el Filter.
--   3. El único InitPlan aceptable es el de `auth.uid()` — uno por consulta.
--
-- Cuenta objetiva de subplans, para no discutir a ojo (pégale la salida del
-- explain como texto):
--   -- ANTES y DESPUÉS, sobre el mismo explain:
--   --   nº de líneas que contienen 'SubPlan'  -> debe caer a 0
--   --   nº de apariciones de 'athletes'       -> debe caer a 0
--
-- Y el mismo bloque impersonando al COACH (es donde expira la ficha del plan):
--
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','C1_UID','role','authenticated')::text, true);
--     set local role authenticated;
--     explain (analyze, buffers)
--       select * from public.periodizations where id = 'C1_PERIODIZATION';
--     explain (analyze, buffers)
--       select m.*, mc.*
--       from public.mesocycles m
--       left join public.microcycles mc on mc.mesocycle_id = m.id
--       where m.periodization_id = 'C1_PERIODIZATION';
--   rollback;
--
-- Y la comprobación de verdad, desde fuera: recargar `/` y `/calendario` en la
-- app del atleta y la ficha del plan en la del coach
-- (`fetchPeriodizationById`), que es donde reventaba.
--
-- ----------------------------------------------------------------------------
-- §4.8  Vuelta atrás
-- ----------------------------------------------------------------------------
-- Si algo de §4.2-§4.6 sale mal, restaura las policies originales pegando el
-- bloque RLS de 20260524190000_periodization_schema.sql:71-104 (las tres de la
-- cadena del coach) y el de 20260526250000_workout_sessions_and_seed.sql:57-81
-- (las dos de session_segments). Vuelven los timeouts, pero el estado es el de
-- antes. No hace falta borrar las funciones: sin policy que las llame son
-- inertes.
--
-- CASO ESPECIAL: si lo que falla es §4.3-C.5 (el INSERT positivo), REVIERTE YA
-- — significa que el coach no puede crear planes, que es peor que el timeout.


-- ============================================================================
-- §5  ALCANCE DUDOSO — NO SE CAMBIA AQUÍ, SE REPORTA
-- ============================================================================
--
-- `session_segments_read` es MÁS ANCHA de lo que su nombre sugiere. Su
-- predicado real es:
--
--     workout_sessions.owner_user_id IS NULL  OR  owner_user_id = auth.uid()
--
-- es decir: CUALQUIER usuario autenticado —incluidos TODOS los atletas, que
-- comparten esta base de datos— puede leer los segmentos de TODA sesión con
-- `owner_user_id is null`, o sea de todo el catálogo compartido. No hay filtro
-- por coach, ni por asignación, ni por disciplina.
--
-- Es coherente con la tabla padre: `workout_sessions_read` tiene exactamente el
-- mismo predicado desde 20260526250000, y ahí parece deliberado (el catálogo de
-- 15 plantillas era contenido compartido del sistema). Pero desde entonces el
-- catálogo ha crecido con material de autoría del entrenador, y `owner_user_id`
-- se quedó NULL en buena parte de él — así que hoy "catálogo compartido"
-- significa, en la práctica, bastante más de lo que significaba en mayo.
--
-- ESTO NO SE TOCA EN ESTE FICHERO. La reescritura conserva la disyunción letra
-- por letra (`fn_session_readable_by_user`). Estrecharla sería un cambio de
-- PERMISOS colado en una migración de RENDIMIENTO, y además rompería la
-- biblioteca del coach si el catálogo se sirve por esta vía.
--
-- DECISIÓN PENDIENTE DEL ENTRENADOR, con los datos para tomarla:
--   -- ¿cuánto material hay hoy con owner NULL, y de qué tipo?
--   select kind, count(*) as sesiones,
--          count(*) filter (where owner_user_id is null) as sin_dueno
--   from public.workout_sessions group by kind order by 1;
--
--   -- ¿cuántos segmentos quedan expuestos a cualquier autenticado?
--   select count(*) as segmentos_visibles_por_cualquiera
--   from public.session_segments ss
--   join public.workout_sessions s on s.id = ss.session_id
--   where s.owner_user_id is null;
--
-- Si la respuesta es "esto ya no debería verlo cualquier atleta", el arreglo NO
-- es tocar session_segments_read: es poner `owner_user_id` a las sesiones de
-- autoría y decidir qué significa exactamente "catálogo". Eso es un cambio de
-- modelo, no de RLS, y va aparte.


-- ============================================================================
-- §6  MISMO VICIO, NO SE TOCA AQUÍ  (deuda anotada, decidir aparte)
-- ============================================================================
-- La lista de §5 de 20260809160000 sigue vigente, menos lo que ya cubre este
-- fichero. Queda pendiente:
--
--   · plan_warnings_owner                       (20260711130000_plan_warnings.sql:26-38)
--     cadena 2 saltos periodizations -> athletes.coach_id, auth.uid() desnudo.
--     AHORA SE PUEDE arreglar en una línea con
--     fn_periodization_managed_by_coach(periodization_id), que crea este fichero.
--   · periodization_day_preferences_owner       (20260731120000_periodization_day_preferences.sql:53-68)
--     idéntica a la anterior, y con el mismo helper ya disponible.
--   · mesocycle_discipline_intent_coach_owner / _athlete_read
--                                               (20260722120000_mesocycle_discipline_intent.sql:76-110)
--     cadena 3 saltos. Las DOS se pueden reescribir ya:
--     _coach_owner  -> fn_mesocycle_managed_by_coach(mesocycle_id)  (este fichero)
--     _athlete_read -> fn_mesocycle_owned_by_athlete(mesocycle_id)  (20260809160000)
--   · plan_templates_owner / template_blocks_owner / template_week_pattern_owner
--                                               (20260803120000_plan_templates.sql:216-247)
--     revisar: son del lado coach y no aparecen en ninguna medición todavía.
--   · coach_week_pattern_owner                  (20260803110000_coach_week_pattern.sql:80-83)
--     sin cadena (`coach_id = auth.uid()`): solo falta `(select ...)`.
--   · athletes_self_read                        (repo atleta, 20260529120000:17-20)
--     `user_id = auth.uid()` sin cadena: mismo caso.
--   · strava_* del repo del atleta              (20260802140000_strava_activities_athlete_writes.sql:52-79)
--     cadena 1 salto a athletes con auth.uid() desnudo, en 4 policies.
--
-- Con este fichero, las CINCO tablas de la cadena de periodización
-- (periodizations, mesocycles, microcycles, workout_assignments,
-- session_segments) + workout_sessions + strength_session_items quedan
-- COMPLETAMENTE limpias: ninguna policy con EXISTS inline ni auth.uid()
-- desnudo. Lo que queda arriba son tablas satélite.
--
-- REGLA para lo próximo que se escriba: si el USING de una policy contiene
-- `EXISTS` sobre una tabla con RLS, o un `auth.uid()` que no esté dentro de un
-- `(select ...)`, está MAL. Y si la policy es FOR ALL, el helper se parametriza
-- por la CLAVE AJENA, nunca por el `id` de la propia fila.
