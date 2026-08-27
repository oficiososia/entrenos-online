-- ============================================================================
-- VEREDICTO 2026-08-27 — NO SE APLICA. Examinada contra la base VIVA
-- (proyecto nlxoxzvtykvjuzbwkubs, PostgreSQL 17.6), no contra el repo.
-- ============================================================================
-- ESTADO PREVIO COMPROBADO: sin aplicar, ni entera ni a trozos. 0 de las 12
-- columnas denormalizadas existen (information_schema.columns); las 12
-- policies de las 6 tablas siguen siendo las de funcion (pg_policies); no
-- existen fn_owner_ids_for_*, ni los triggers, ni los 12 indices, ni
-- coach_id_sync_audit_log, ni pg_cron (disponible 1.6.4, sin instalar).
--
-- LO QUE SI AGUANTA (medido en pasada en seco, begin/rollback, sin escribir):
--   · Equivalencia de acceso EXACTA. 4 principales x 6 tablas, recuentos
--     antes/despues identicos: coach real 2716/888/2549/2191/0/0 -> lo mismo;
--     atleta con cuenta 0 -> 0; segundo coach 0 -> 0; anon 0 -> 0.
--   · Backfill (una vez corregido, ver abajo): 0 desincronias, 0 nulos, el
--     SET NOT NULL del S6 pasa. 0 filas huerfanas en las 6 tablas.
--   · Trigger de S5.1 en INSERT: rellena coach_id solo y el WITH CHECK acepta.
--   · Cascada del S5.3: al reasignar el atleta, el coach viejo pasa de 2716 a
--     2480 filas visibles y el nuevo de 0 a 236, en la misma transaccion.
--   · Rendimiento REAL, plan 8369f798 (24 microciclos), coach impersonado,
--     5 pasadas, min|media ms:
--       workout_assignments          236 filas  13,19|15,15 -> 0,47|0,61 (28x)
--       microcycle_zone_distribution 228 filas  12,56|14,05 -> 0,44|0,47 (29x)
--       microcycle_zone_targets      134 filas   7,94|11,89 -> 0,42|0,46 (19x)
--       microcycle_plan_volume        72 filas   4,83| 6,52 -> 0,37|0,42 (13x)
--       SUMA (CPU por carga de Foto)  38,5|47,6 ms -> 1,70|1,96 ms       (24x)
--
-- POR QUE NO SE APLICA IGUALMENTE — seis defectos, los tres primeros duros:
--
--  1. NO EJECUTA. El backfill del S4 (lineas 373-406, 5 sentencias) es SQL
--     invalido. Probada la sentencia VERBATIM contra la base:
--       SQLSTATE 42P10 — invalid reference to FROM-clause entry for table "wa"
--     El comentario de la linea 370 ("la llamada a funcion en el FROM de un
--     UPDATE...FROM es implicitamente LATERAL") es FALSO: la tabla objetivo de
--     un UPDATE no se puede referenciar lateralmente desde su propio FROM. La
--     forma correcta (comprobada: 2716 filas, 0 nulos) es la subconsulta en el
--     SET: set (coach_id, athlete_user_id) = (select p_coach_id,
--     p_athlete_user_id from fn_owner_ids_for_microcycle(x.microcycle_id)).
--
--  2. EL S9 ESCRIBE Y NO SE DESHACE. Las lineas 1157-1289 son un bloque DO
--     VIVO que crea una fila en auth.users y REASIGNA un atleta real
--     (update public.athletes set coach_id = ...). Su `rollback;` de la linea
--     1297 esta COMENTADO. Corrido el fichero entero por apply_migration (que
--     confirma), el atleta con mas datos de la base queda colgado de un coach
--     fantasma y el coach real pierde esas 236 asignaciones. Y lo perverso: eso
--     pasa cuando el test PASA; si fallara, abortaria y no se aplicaria nada.
--
--  3. EL REVOKE DEL S6 NO HACE NADA. Lineas 767-772. anon/authenticated/
--     service_role tienen UPDATE a NIVEL DE TABLA en las 6 tablas
--     (role_table_grants); un REVOKE por columna sobre un grant de tabla es un
--     no-op en Postgres. Comprobado: tras el revoke,
--     has_column_privilege('authenticated','workout_assignments','coach_id',
--     'UPDATE') sigue devolviendo TRUE. La "capa (1)" que documenta el S6 no
--     existe, y los ESPERADO del S10.3 (0 filas) y del S10.4 (42501 permission
--     denied for column) son ambos incorrectos: el UPDATE de coach_id lo para
--     el WITH CHECK de la policy, no el privilegio.
--
--  4. athlete_user_id PIERDE UNA INVARIANTE QUE HOY SI EXISTE. athletes.user_id
--     tiene UNIQUE (athletes_user_id_key): una cuenta se ata como mucho a UN
--     atleta. La columna denormalizada no lleva unicidad ninguna. Comprobado en
--     seco: el coach ejecuta `update workout_assignments set athlete_user_id =
--     <cuenta cualquiera> where coach_id = auth.uid()` — ACEPTADO, 2716 filas —
--     y esa cuenta pasa de ver 0 filas a ver las 2716 de los 27 atletas. El
--     trigger no salta (no toca microcycle_id) y el REVOKE no existe (defecto 3).
--
--  5. EL S4-VERIFICA NO ES UNA GUARDA. Lineas 424-477: es un SELECT suelto.
--     Como sentencia de migracion no aborta nada — si el backfill dejara un
--     coach_id EQUIVOCADO (no nulo), el swap de policies del S7 seguiria
--     adelante. La unica guarda real es el SET NOT NULL del S6, y solo caza
--     nulos.
--
--  6. EL BACKSTOP DEL S8 NO LLEGA A EXISTIR. La linea 961 instala pg_cron
--     (disponible pero no instalado), pero el `cron.schedule` esta comentado a
--     proposito (lineas 1104-1108). El job diario en el que se apoyan el S5.4 y
--     el S6 para cubrir lo que el trigger no cubre no queda agendado.
--
-- CAMINO DE IDA (lo que ejecuta de verdad; el resto del fichero es comentario):
--   S2 229-279 · S3 314-356 · S4 373-417 · S4-VERIFICA 424-477 · S5 513-700 ·
--   S6 767-789 · S7 818-939 · S8 961-1083 · S9 1157-1289.
--   No hay ningun bloque begin/rollback de medicion: todos los begin/rollback
--   del fichero (1135, 1138, 1297, 1355-1378) estan DENTRO de comentarios.
--
-- QUE HACE FALTA PARA QUE PASE: arreglar (1) las 5 sentencias del S4, (2)
-- comentar o sacar el S9 del camino de ida, (3) sustituir el REVOKE por algo
-- que muerda, y (4) decidir si athlete_user_id necesita guarda propia. La
-- ganancia (24x, 47,6 ms -> 2,0 ms de CPU por carga de Foto) es real y medida,
-- pero NO es la causa de los timeouts 57014: esa era la cascada de planning y
-- la cerro 20260810144314, que hoy si esta aplicada (las 5 policies de
-- periodizations/mesocycles/microcycles/session_segments ya usan los helpers).
-- Con eso, el S13 del propio autor ("NO recomiendo aplicarlo ahora") sigue
-- en pie.
--
-- Poblacion del examen: 1 coach real, 28 atletas (26 con datos, TODOS
-- is_test=true), 1 sola cuenta de atleta vinculada, 2 usuarios en auth.users,
-- 2716 workout_assignments / 888 mpv / 2549 mzd / 2191 mzt / 0 microcycle_tests
-- / 0 strength_session_items. Ninguna escritura persistio: verificado despues
-- (0 columnas denormalizadas, 12 policies intactas, 2 usuarios, 2716 filas).
-- NOTA: las lineas que cita este veredicto son las del fichero ORIGINAL, sin
-- contar esta cabecera.
-- ============================================================================


-- ============================================================================
-- DISEÑO — Opción 3 del informe RLS: denormalizar coach_id / athlete_user_id
--          en las tablas hoja de la cadena de periodización.
-- ============================================================================
--
-- ESTADO: NO APLICADA. Prefijo PROPUESTA_NO_APLICADA_ a propósito. Este
-- fichero es un DISEÑO, no una orden de ejecución — léelo entero (incluido el
-- §12, "qué se queda fuera y por qué") antes de decidir aplicar nada, y lee
-- primero la recomendación de CUÁNDO en el §13.
--
-- ENCARGO: diseñar la palanca que queda para el impuesto de EJECUCIÓN de la
-- RLS de periodización (no confundir con el impuesto de PLANNING — ver §0.2):
-- reemplazar la llamada opaca a una función SECURITY DEFINER por una
-- comparación de columna indexada, análoga a `athletes_owner`
-- (`coach_id = auth.uid()`, medido en el informe en 0.12-0.17ms — coste≈0).
--
-- CONTEXTO OBLIGATORIO (léelo si no lo has hecho): engram, proyecto
-- entrenos-online, topic_key `research/rls-security-definer-timeout`
-- (observación #1582) — el informe completo con las mediciones originales.
-- Este fichero AÑADE mediciones propias, en vivo, de hoy (2026-08-10), sobre
-- la MISMA base de datos, con la MISMA metodología (impersonación vía
-- set_config + begin/rollback, EXPLAIN ANALYZE BUFFERS) — ver §0.3.
--
-- ----------------------------------------------------------------------------
-- §0.1  Los DOS problemas de la cadena de periodización — no confundirlos
-- ----------------------------------------------------------------------------
--
-- (a) CASCADA DE PLANNING: una policy cuyo USING es un EXISTS inline contra
--     tablas que TAMBIÉN tienen RLS obliga al planner a expandir políticas en
--     cascada (162 subplans, medido en 20260629110000). Se cura moviendo el
--     EXISTS a una función SECURITY DEFINER (patrón `fn_*_managed_by_coach` /
--     `fn_*_owned_by_athlete`, ya aplicado en la mayoría de la cadena).
--
-- (b) IMPUESTO DE EJECUCIÓN: incluso con el patrón SECURITY DEFINER aplicado
--     y SIN cascada, la función sigue siendo una LLAMADA OPACA que Postgres
--     no puede inlinear (SECURITY DEFINER + SET search_path lo impiden — de
--     "SIEMPRE"; verificado en el informe con `fn_athlete_is_self` como
--     control). Esa llamada se paga UNA VEZ POR FILA. Es un impuesto menor
--     que (a) pero no cero, y crece con el nº de filas de la consulta.
--
-- ESTE FICHERO ATACA (b), NO (a). El fichero que ataca (a) para las 5 policies
-- que TODAVÍA lo tienen (periodizations_owner, mesocycles_owner,
-- microcycles_owner, session_segments_read, session_segments_owner_write) es
-- `20260810100000_rls_coach_chain_security_definer_fix_57014.sql` — YA ESCRITO,
-- YA AUTOVERIFICADO, y NO es parte de este diseño. Verificado en vivo AHORA
-- MISMO (§0.3): sigue sin aplicar en producción. Es la acción de mayor valor y
-- menor riesgo disponible HOY y no depende de nada de este fichero — aplicarla
-- es ortogonal y anterior a todo lo que sigue aquí.
--
-- ----------------------------------------------------------------------------
-- §0.2  Por qué la denormalización SÍ resuelve (b) y de paso también (a)
-- ----------------------------------------------------------------------------
-- Si `coach_id`/`athlete_user_id` viven como columna propia de la tabla hoja,
-- la policy pasa a ser `coach_id = (select auth.uid())`: ni EXISTS, ni join, ni
-- función. No hay planning que expandir (adiós a (a) para esa tabla en
-- concreto) ni llamada opaca que pagar por fila (adiós a (b)). Es un fix más
-- completo que el patrón SECURITY DEFINER — el precio es que ahora hay un
-- VALOR DUPLICADO que puede desincronizarse. Todo el §2-§9 de este fichero es
-- gestionar ese precio.
--
-- ----------------------------------------------------------------------------
-- §0.3  Estado en vivo verificado HOY (2026-08-10), read-only, vía MCP
-- ----------------------------------------------------------------------------
-- pg_policies confirma que `periodizations_owner` / `mesocycles_owner` /
-- `microcycles_owner` / `session_segments_read` / `session_segments_owner_write`
-- SIGUEN con el EXISTS inline + auth.uid() desnudo (problema (a) vivo). Y
-- pg_proc confirma que `fn_periodization_managed_by_coach` /
-- `fn_mesocycle_managed_by_coach` / `fn_session_owned_by_user` /
-- `fn_session_readable_by_user` (los helpers de 20260810100000) NO EXISTEN
-- todavía. Esto puede cambiar en cualquier momento si otro proceso aplica esa
-- migración — es lo esperable y deseable, no depende de este fichero.
--
-- Escala real (misma consulta, hoy): 1 coach, 15 atletas, 5 periodizaciones,
-- 17 mesociclos, 115 microciclos, 584 workout_assignments, 9
-- strength_session_items, 298 microcycle_plan_volume, 584
-- microcycle_zone_distribution, 0 microcycle_tests, 639 microcycle_zone_targets,
-- 105 session_segments. Preproducción.
-- ============================================================================


-- ============================================================================
-- §1  ALCANCE — qué entra y qué no, con la medición que lo sostiene
-- ============================================================================
-- Metodología (nueva, hecha para este diseño): plan real "Ironman Vitoria 2027"
-- (00d6cfc5-10dc-4683-a757-c305ca94eafb, coach 9388b85d-83e4-49c9-8627-
-- af64c789cb37, 4 mesociclos, 38 microciclos, 214 workout_assignments). Se
-- impersona al coach (set_config + set local role authenticated, dentro de
-- begin/rollback — cero riesgo, cero escritura) y se compara el MISMO
-- `.in("microcycle_id", [...])` que usa el código real
-- (fetchPeriodizationFotoWithClient / fetchPeriodizationById) CON RLS vs. SIN
-- RLS (mismo filtro, como `postgres`, que tiene BYPASSRLS). IDs literales, no
-- subconsulta contra tablas con RLS — una subconsulta contamina la medición
-- con el problema (a) de periodizations/mesocycles/microcycles, que es un
-- problema DISTINTO (ver §0.1) y ya está aislado en su propio fichero.
--
--   tabla                          | filas | CON RLS   | SIN RLS  | × | incluida
--   -------------------------------|-------|-----------|----------|---|----------
--   workout_assignments            |  214  | 15.19 ms  | 0.39 ms  |39×| SÍ (obligatoria)
--   microcycle_plan_volume         |  149  | 17.66 ms  | 0.31 ms  |57×| SÍ
--   microcycle_zone_distribution   |  292  | 29.45 ms  | 1.35 ms  |22×| SÍ
--   microcycle_zone_targets        |  213  | 28.56 ms  | 2.74 ms  |10×| SÍ
--   microcycle_tests               |    0  |    —      |   —      | — | SÍ (consistencia, ver más abajo)
--   strength_session_items         |    9* |    —      |   —      | — | SÍ (estructural, ver más abajo)
--   mesocycles (este plan)         |    4  |  ~0.6 ms  | ~0.2 ms  |~3×| NO (ver más abajo)
--   microcycles (este plan)        |   38  |    —      |   —      | — | NO (ver más abajo)
--   session_segments               |  105  |    —      |   —      | — | NO — motivo ESTRUCTURAL, no de coste
--
--   * strength_session_items tiene 9 filas en TODA la base, ninguna en este
--     plan concreto — no se pudo medir en contexto. Ver §14 "lo que no se
--     pudo medir".
--
-- Las CUATRO primeras (workout_assignments + 3 de las 4 microcycle_*) muestran
-- el MISMO orden de magnitud que la tabla obligatoria: decenas de ms con RLS
-- vs. fracciones de ms sin ella, 10×-57×. `fetchPeriodizationFotoWithClient`
-- (lib/periodization/fetch-foto-core.ts) las consulta las CUATRO en el MISMO
-- Promise.all — en paralelo, así que la latencia de pared la marca la más
-- lenta (~29ms), pero el CPU de Postgres agregado (lo que importa bajo carga
-- concurrente, la dimensión de crecimiento real señalada en el informe) es la
-- SUMA: ~91ms con RLS vs. ~5ms sin ella, en una sola carga de Foto.
--
-- microcycle_tests: 0 filas hoy (la tabla existe, nunca se ha usado). No hay
-- nada que medir. Se incluye solo porque es EXACTAMENTE la misma forma que sus
-- 3 hermanas (misma FK `microcycle_id`, mismo par de policies
-- `fn_microcycle_managed_by_coach`/`fn_microcycle_owned_by_athlete`) y el
-- coste MARGINAL de tratarla igual es una línea de trigger reutilizando la
-- MISMA función helper — no una tabla nueva que justificar por separado. Es
-- una decisión de CONSISTENCIA (dejar 4 tablas gemelas en 4 patrones
-- distintos es su propia trampa de mantenimiento), no de "por si acaso".
--
-- strength_session_items: 9 filas en TODA la base (el catálogo de fuerza se
-- lanzó el 2026-08-07, 3 días antes de este diseño). Entra por motivo
-- ESTRUCTURAL, no por medición: cuelga de `workout_assignments` por
-- `assignment_id` con `on delete cascade` — es 1:1 con una asignación
-- concreta, NUNCA se comparte entre atletas (la sesión de fuerza de un
-- atleta no es la de otro) — exactamente la misma propiedad que hace segura
-- la denormalización de workout_assignments. El coste marginal de incluirla
-- es mínimo: su columna se deriva en UN salto (workout_assignments.coach_id,
-- que YA existe tras el §2), no hace falta repetir la cadena de 4 tablas.
-- Comparte el motivo del informe original (`strength_items_coach_all`/
-- `strength_items_athlete_read` gatean la MISMA vista de detalle del plan que
-- workout_assignments — fetchPeriodizationById query2b).
--
-- ----------------------------------------------------------------------------
-- §1.1  Por qué NO mesocycles / microcycles (por ahora)
-- ----------------------------------------------------------------------------
-- Estructuralmente encajarían igual de bien (1:1 con un plan de un atleta, sin
-- compartición). Se excluyen por TRES razones combinadas, ninguna suficiente
-- por sí sola:
--
--   1. HOY siguen enredadas con el problema (a) — sus policies `_owner` son
--      las que NO están en el patrón SECURITY DEFINER (§0.3). Medir su
--      impuesto de EJECUCIÓN limpio (problema (b), que es lo que ataca este
--      fichero) exige aislarlo de (a), y ese aislamiento ya se midió: filtrando
--      por `periodization_id`/`mesocycle_id` LITERAL (sin subconsulta) el
--      tiempo de ejecución de mesocycles cae a ~0.6ms sobre 4 filas — orden de
--      magnitud RUIDO, no señal, a esta escala.
--   2. El volumen POR CONSULTA es pequeño y lo seguirá siendo por diseño: un
--      plan tiene decenas de mesociclos/microciclos como mucho (4 y 38 en el
--      plan más grande de la base), nunca cientos — a diferencia de
--      workout_assignments o microcycle_zone_targets, que escalan con
--      semanas × sesiones/zonas. El impuesto por fila (b) importa cuando el
--      nº de filas es grande; aquí no lo es ni lo será.
--   3. Es la MISMA dimensión de "no incluir una tabla solo porque se puede":
--      2 columnas más (coach_id + athlete_user_id) × 2 tablas más = 4 columnas
--      más de superficie de desincronización por una ganancia que hoy no se
--      puede medir por encima del ruido.
--
-- Recomendación: NO diseñar esto ahora. Revisar SOLO si, tras aplicar
-- 20260810100000 (que resuelve su problema (a)), una medición futura muestra
-- que su impuesto (b) es significativo a la escala real del momento.
--
-- ----------------------------------------------------------------------------
-- §1.2  Por qué NO session_segments — motivo ESTRUCTURAL, no de coste
-- ----------------------------------------------------------------------------
-- Este es el "no" más firme del diseño, y es justo la tabla que el informe
-- señaló con el número más alarmante (39× / Nested Loop en
-- fetchPeriodizationFoto). Hay que separar dos cosas:
--
--   (1) `session_segments` NO tiene una relación 1:1 con "el atleta de un
--       coach". Cuelga de `workout_sessions` (session_id), y
--       `workout_sessions` es CATÁLOGO COMPARTIDO por diseño (`kind in
--       ('session','template')`, `owner_user_id` nullable, sin owner =
--       plantilla del sistema) — la MISMA sesión de catálogo puede estar
--       asignada, vía `workout_assignments.session_id`, a atletas de
--       coaches DISTINTOS simultáneamente. Confirmado en el propio esquema:
--       no hay ninguna restricción de unicidad entre `workout_sessions` y
--       `workout_assignments` — es 1 sesión : N asignaciones. Una columna
--       `coach_id` en `session_segments` sería una pregunta mal hecha: ¿el
--       coach que AUTORÓ la plantilla, o CUALQUIERA de los N coaches cuyos
--       atletas la tienen asignada hoy? No hay una respuesta única por fila.
--       Esto no es "más caro de mantener" — es un modelo de datos incorrecto.
--   (2) El camino de acceso del coach a `session_segments` HOY no pasa por
--       `athletes.coach_id` en absoluto en 2 de sus 3 policies:
--       `session_segments_read` / `session_segments_owner_write` comparan
--       `workout_sessions.owner_user_id` (autoría de contenido, un concepto
--       distinto de "quién entrena a quién"). Solo `session_segments_
--       athlete_read` usa la cadena de periodización, y es de LECTURA PARA
--       EL ATLETA (`athletes.user_id`), no del coach.
--   (3) El número "39×/Nested Loop" del informe se midió CONTRA LAS POLICIES
--       SUCIAS de hoy (EXISTS inline + auth.uid() desnudo en
--       `session_segments_read`/`session_segments_owner_write`, confirmado en
--       vivo en §0.3) — es decir, es el problema (a), no el (b). El arreglo
--       correcto YA EXISTE, escrito, autoverificado y lo cubre exactamente:
--       `20260810100000` §3 reescribe esas dos policies a
--       `fn_session_readable_by_user`/`fn_session_owned_by_user`
--       (SECURITY DEFINER, sin cascada). Denormalizar `coach_id` aquí sería
--       diseñar una segunda solución, más peligrosa y conceptualmente
--       incorrecta, para un problema que la primera solución YA resuelve.
--
-- Conclusión: no se toca `session_segments` en absoluto en este diseño.
-- ============================================================================


-- ============================================================================
-- §2  FASE 1 — Columnas nuevas (nullable), FKs, índices
-- ============================================================================
-- Nullable A PROPÓSITO en esta fase: el backfill del §4 las rellena después.
-- Añadir una columna nullable es un cambio de catálogo instantáneo (no
-- reescribe la tabla) incluso en Postgres < 11; aquí además las tablas son
-- minúsculas (584 filas la más grande) así que ni siquiera importa.
--
-- FK con el MISMO on delete que su columna gemela en `athletes` (coach_id ->
-- profiles.id on delete cascade; user_id -> auth.users.id on delete set null
-- — verificado en pg_constraint, no asumido). `athlete_user_id` es nullable
-- PERMANENTEMENTE (igual que `athletes.user_id`: no todos los atletas tienen
-- cuenta vinculada) — solo `coach_id` se aprieta a NOT NULL en el §6, porque
-- `athletes.coach_id` en sí ya es NOT NULL.

alter table public.workout_assignments
  add column if not exists coach_id uuid references public.profiles(id) on delete cascade,
  add column if not exists athlete_user_id uuid references auth.users(id) on delete set null;

alter table public.microcycle_plan_volume
  add column if not exists coach_id uuid references public.profiles(id) on delete cascade,
  add column if not exists athlete_user_id uuid references auth.users(id) on delete set null;

alter table public.microcycle_zone_distribution
  add column if not exists coach_id uuid references public.profiles(id) on delete cascade,
  add column if not exists athlete_user_id uuid references auth.users(id) on delete set null;

alter table public.microcycle_zone_targets
  add column if not exists coach_id uuid references public.profiles(id) on delete cascade,
  add column if not exists athlete_user_id uuid references auth.users(id) on delete set null;

alter table public.microcycle_tests
  add column if not exists coach_id uuid references public.profiles(id) on delete cascade,
  add column if not exists athlete_user_id uuid references auth.users(id) on delete set null;

alter table public.strength_session_items
  add column if not exists coach_id uuid references public.profiles(id) on delete cascade,
  add column if not exists athlete_user_id uuid references auth.users(id) on delete set null;

comment on column public.workout_assignments.coach_id is
  'Denormalizado desde athletes.coach_id via microcycle_id -> microcycles -> mesocycles -> periodizations -> athletes. UNICO camino de escritura: el trigger trg_sync_owner_ids_by_microcycle (siempre RECALCULA, ignora cualquier valor que mande el cliente). No editar a mano. Ver PROPUESTA_NO_APLICADA_denormalizar_coach_id_athlete_user_id.sql.';
comment on column public.workout_assignments.athlete_user_id is
  'Denormalizado desde athletes.user_id (mismo camino que coach_id). NULL si el atleta no tiene cuenta vinculada -- igual semantica que athletes.user_id. Ver comentario de coach_id.';

-- Índices: un btree simple por coach_id (igual patrón que athletes_coach_idx)
-- y uno PARCIAL por athlete_user_id (igual patrón que
-- workout_sessions_owner_idx / athletes_user_id_idx: "where ... is not null",
-- porque muchas filas lo tendrán NULL y no vale la pena indexarlas).

create index if not exists wa_coach_id_idx on public.workout_assignments(coach_id);
create index if not exists wa_athlete_user_id_idx on public.workout_assignments(athlete_user_id) where athlete_user_id is not null;

create index if not exists mpv_coach_id_idx on public.microcycle_plan_volume(coach_id);
create index if not exists mpv_athlete_user_id_idx on public.microcycle_plan_volume(athlete_user_id) where athlete_user_id is not null;

create index if not exists mzd_coach_id_idx on public.microcycle_zone_distribution(coach_id);
create index if not exists mzd_athlete_user_id_idx on public.microcycle_zone_distribution(athlete_user_id) where athlete_user_id is not null;

create index if not exists mzt_coach_id_idx on public.microcycle_zone_targets(coach_id);
create index if not exists mzt_athlete_user_id_idx on public.microcycle_zone_targets(athlete_user_id) where athlete_user_id is not null;

create index if not exists mtests_coach_id_idx on public.microcycle_tests(coach_id);
create index if not exists mtests_athlete_user_id_idx on public.microcycle_tests(athlete_user_id) where athlete_user_id is not null;

create index if not exists ssi_coach_id_idx on public.strength_session_items(coach_id);
create index if not exists ssi_athlete_user_id_idx on public.strength_session_items(athlete_user_id) where athlete_user_id is not null;

-- FIN FASE 1. Checkpoint: esto no cambia ningún comportamiento visible — las
-- columnas están ahí pero NADA las lee todavía (las policies siguen siendo
-- las de siempre). Es seguro dejar el despliegue parado aquí indefinidamente.


-- ============================================================================
-- §3  HELPERS — calculan el valor correcto, se reusan en triggers y backfill
-- ============================================================================
-- Dos funciones, no una: una para las 5 tablas que entran por `microcycle_id`
-- y otra para strength_session_items que entra por `assignment_id` (1 salto
-- más abajo). Usan parámetros OUT (una función, dos valores) para caminar la
-- cadena de joins UNA sola vez por fila en vez de dos (evita llamar dos
-- funciones booleanas distintas como hace el patrón fn_*_managed_by_coach /
-- fn_*_owned_by_athlete, que caminan el MISMO join dos veces).
--
-- SECURITY DEFINER: mismo motivo que el resto de fn_* del proyecto — saltan
-- la RLS de microcycles/mesocycles/periodizations/athletes para poder leer la
-- cadena completa sin importar quién dispara el trigger. STABLE, no VOLATILE:
-- dentro de la misma sentencia el resultado no cambia. `set search_path =
-- public`: obligatorio, evita secuestro de esquema.
--
-- A diferencia de fn_microcycle_managed_by_coach / fn_microcycle_owned_by_
-- athlete, estas NO se llaman nunca desde una policy USING/WITH CHECK — solo
-- desde dentro de los triggers del §5, que YA son SECURITY DEFINER. Por eso
-- NO necesitan GRANT a `anon`/`authenticated`: el dueño de la función
-- (postgres) siempre tiene EXECUTE sobre sus propias funciones, y dentro de
-- un SECURITY DEFINER la comprobación de privilegios de las llamadas internas
-- se hace con la identidad del DUEÑO, no de quien disparó el trigger. Se
-- revoca de PUBLIC explícitamente (higiene, no cambia nada funcional) y se
-- concede a `service_role` solo para permitir diagnóstico manual
-- (`select * from fn_owner_ids_for_microcycle('...')`) sin tener que asumir
-- el rol de la función.

create or replace function public.fn_owner_ids_for_microcycle(
  p_microcycle_id uuid,
  out p_coach_id uuid,
  out p_athlete_user_id uuid
)
language sql
stable
security definer
set search_path = public
as $$
  select a.coach_id, a.user_id
  from microcycles mc
    join mesocycles m on m.id = mc.mesocycle_id
    join periodizations p on p.id = m.periodization_id
    join athletes a on a.id = p.athlete_id
  where mc.id = p_microcycle_id;
$$;

comment on function public.fn_owner_ids_for_microcycle(uuid) is
  'Camina microcycle_id -> microcycles -> mesocycles -> periodizations -> athletes UNA vez y devuelve (coach_id, athlete_user_id) juntos. SECURITY DEFINER: salta la RLS de esas 4 tablas. Usada SOLO por los triggers de sincronia del S5 -- nunca desde una policy. Si no hay fila para ese microcycle_id, devuelve (NULL, NULL) (no exception) -- el trigger que la llama debe decidir si eso es valido.';

create or replace function public.fn_owner_ids_for_assignment(
  p_assignment_id uuid,
  out p_coach_id uuid,
  out p_athlete_user_id uuid
)
language sql
stable
security definer
set search_path = public
as $$
  select wa.coach_id, wa.athlete_user_id
  from workout_assignments wa
  where wa.id = p_assignment_id;
$$;

comment on function public.fn_owner_ids_for_assignment(uuid) is
  'Un solo salto: assignment_id -> workout_assignments.(coach_id, athlete_user_id), que YA estan denormalizados tras el S2/S4. Usada por strength_session_items -- evita repetir la cadena de 4 tablas dos veces (una para workout_assignments, otra para sus items).';

revoke execute on function public.fn_owner_ids_for_microcycle(uuid) from public;
revoke execute on function public.fn_owner_ids_for_assignment(uuid) from public;
grant execute on function public.fn_owner_ids_for_microcycle(uuid) to service_role;
grant execute on function public.fn_owner_ids_for_assignment(uuid) to service_role;


-- ============================================================================
-- §4  FASE 2 — Backfill VERIFICADO FILA A FILA (no una muestra)
-- ============================================================================
-- Las tablas son pequeñas (584 filas la mayor) — una comparación COMPLETA es
-- gratis, no hay motivo para muestrear. Cada UPDATE usa `fn_owner_ids_for_*`
-- (la función que TAMBIÉN usarán los triggers, para que backfill y triggers
-- calculen el valor exactamente igual); cada verificación de abajo usa un
-- JOIN escrito A MANO, independiente de esa función, para poder detectar un
-- bug en la función misma y no solo en si el backfill la usó bien.
--
-- La llamada a función en el FROM de un UPDATE...FROM es implícitamente
-- LATERAL en Postgres (puede referenciar wa.microcycle_id de la propia fila
-- que se actualiza) -- no hace falta la palabra clave LATERAL para funciones.

update public.workout_assignments wa
   set coach_id = o.p_coach_id,
       athlete_user_id = o.p_athlete_user_id
  from public.fn_owner_ids_for_microcycle(wa.microcycle_id) o
 where wa.coach_id is distinct from o.p_coach_id
    or wa.athlete_user_id is distinct from o.p_athlete_user_id;

update public.microcycle_plan_volume t
   set coach_id = o.p_coach_id,
       athlete_user_id = o.p_athlete_user_id
  from public.fn_owner_ids_for_microcycle(t.microcycle_id) o
 where t.coach_id is distinct from o.p_coach_id
    or t.athlete_user_id is distinct from o.p_athlete_user_id;

update public.microcycle_zone_distribution t
   set coach_id = o.p_coach_id,
       athlete_user_id = o.p_athlete_user_id
  from public.fn_owner_ids_for_microcycle(t.microcycle_id) o
 where t.coach_id is distinct from o.p_coach_id
    or t.athlete_user_id is distinct from o.p_athlete_user_id;

update public.microcycle_zone_targets t
   set coach_id = o.p_coach_id,
       athlete_user_id = o.p_athlete_user_id
  from public.fn_owner_ids_for_microcycle(t.microcycle_id) o
 where t.coach_id is distinct from o.p_coach_id
    or t.athlete_user_id is distinct from o.p_athlete_user_id;

update public.microcycle_tests t
   set coach_id = o.p_coach_id,
       athlete_user_id = o.p_athlete_user_id
  from public.fn_owner_ids_for_microcycle(t.microcycle_id) o
 where t.coach_id is distinct from o.p_coach_id
    or t.athlete_user_id is distinct from o.p_athlete_user_id;

-- strength_session_items entra por assignment_id -> workout_assignments, que
-- YA fue backfilleada arriba (misma transacción/sentencia previa) -- se puede
-- leer directo de la tabla en vez de repetir la cadena de 4 tablas.
update public.strength_session_items si
   set coach_id = wa.coach_id,
       athlete_user_id = wa.athlete_user_id
  from public.workout_assignments wa
 where wa.id = si.assignment_id
   and (si.coach_id is distinct from wa.coach_id
        or si.athlete_user_id is distinct from wa.athlete_user_id);

-- ----------------------------------------------------------------------------
-- §4-VERIFICA — checkpoint obligatorio. TODAS deben devolver 0. Si alguna NO
-- da 0: PARAR aquí. No seguir a la FASE 3. Ver el plan de reversión del §11.
-- ----------------------------------------------------------------------------

select 'workout_assignments' as tabla, count(*) as desincronias
from public.workout_assignments wa
join public.microcycles mc on mc.id = wa.microcycle_id
join public.mesocycles m on m.id = mc.mesocycle_id
join public.periodizations p on p.id = m.periodization_id
join public.athletes a on a.id = p.athlete_id
where wa.coach_id is distinct from a.coach_id
   or wa.athlete_user_id is distinct from a.user_id
union all
select 'microcycle_plan_volume', count(*)
from public.microcycle_plan_volume t
join public.microcycles mc on mc.id = t.microcycle_id
join public.mesocycles m on m.id = mc.mesocycle_id
join public.periodizations p on p.id = m.periodization_id
join public.athletes a on a.id = p.athlete_id
where t.coach_id is distinct from a.coach_id
   or t.athlete_user_id is distinct from a.user_id
union all
select 'microcycle_zone_distribution', count(*)
from public.microcycle_zone_distribution t
join public.microcycles mc on mc.id = t.microcycle_id
join public.mesocycles m on m.id = mc.mesocycle_id
join public.periodizations p on p.id = m.periodization_id
join public.athletes a on a.id = p.athlete_id
where t.coach_id is distinct from a.coach_id
   or t.athlete_user_id is distinct from a.user_id
union all
select 'microcycle_zone_targets', count(*)
from public.microcycle_zone_targets t
join public.microcycles mc on mc.id = t.microcycle_id
join public.mesocycles m on m.id = mc.mesocycle_id
join public.periodizations p on p.id = m.periodization_id
join public.athletes a on a.id = p.athlete_id
where t.coach_id is distinct from a.coach_id
   or t.athlete_user_id is distinct from a.user_id
union all
select 'microcycle_tests', count(*)
from public.microcycle_tests t
join public.microcycles mc on mc.id = t.microcycle_id
join public.mesocycles m on m.id = mc.mesocycle_id
join public.periodizations p on p.id = m.periodization_id
join public.athletes a on a.id = p.athlete_id
where t.coach_id is distinct from a.coach_id
   or t.athlete_user_id is distinct from a.user_id
union all
select 'strength_session_items', count(*)
from public.strength_session_items si
join public.workout_assignments wa on wa.id = si.assignment_id
join public.microcycles mc on mc.id = wa.microcycle_id
join public.mesocycles m on m.id = mc.mesocycle_id
join public.periodizations p on p.id = m.periodization_id
join public.athletes a on a.id = p.athlete_id
where si.coach_id is distinct from a.coach_id
   or si.athlete_user_id is distinct from a.user_id;

-- ESPERADO: `desincronias` = 0 en las SEIS filas. Este es el checkpoint del
-- que habla el §11 (orden de despliegue) -- no se avanza a la FASE 3 sin
-- verlo en 0.


-- ============================================================================
-- §5  FASE 3 — Triggers de sincronía
-- ============================================================================
-- Filosofía del diseño (la decisión más importante de este fichero): el
-- trigger NO VALIDA, RECALCULA. No comprueba si el coach_id que trae la fila
-- es correcto y rechaza si no -- lo IGNORA por completo y lo sobreescribe con
-- el valor calculado desde athletes, la fuente de verdad. Consecuencia: da
-- IGUAL qué escriba el cliente en esa columna (INSERT con un valor
-- arbitrario, UPDATE intentando cambiarlo, un bug futuro que la incluya sin
-- querer) -- el trigger lo pisa siempre. Esto es más fuerte que "solo el
-- trigger puede escribir esta columna": es "ESTA COLUMNA ES EFECTIVAMENTE
-- CALCULADA, nadie la escribe de verdad, ni siquiera el trigger 'deja pasar'
-- un valor -- lo IGNORA y pone el suyo". Cierra de un plumazo toda la clase
-- de "alguien escribió el valor incorrecto por error" -- lo único que queda
-- abierto es "alguien hizo que el trigger NO se ejecutara" (ver §5.3 y la
-- tabla de caminos de escritura).
--
-- ----------------------------------------------------------------------------
-- §5.1  Trigger por tabla, disparado por `microcycle_id`
-- ----------------------------------------------------------------------------
-- `BEFORE INSERT OR UPDATE OF microcycle_id` -- el calificador `OF` SOLO
-- restringe el evento UPDATE (se dispara solo si `microcycle_id` está en el
-- SET de ese UPDATE); INSERT se dispara SIEMPRE, sin importar el calificador.
-- Es la granularidad correcta: todo INSERT necesita el valor inicial; un
-- UPDATE que solo cambia `status`/`notes`/`principal`/etc. no necesita
-- recalcular nada (microcycle_id no cambió, el valor ya es el correcto) --
-- evitarlo ahorra caminar la cadena de 4 tablas en updates frecuentes que no
-- tienen nada que ver con la reasignación de coach.

create or replace function public.trg_sync_owner_ids_by_microcycle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coach_id uuid;
  v_athlete_user_id uuid;
begin
  select p_coach_id, p_athlete_user_id
    into v_coach_id, v_athlete_user_id
    from public.fn_owner_ids_for_microcycle(new.microcycle_id);

  new.coach_id := v_coach_id;
  new.athlete_user_id := v_athlete_user_id;
  return new;
end;
$$;

comment on function public.trg_sync_owner_ids_by_microcycle() is
  'Trigger BEFORE INSERT/UPDATE OF microcycle_id: RECALCULA (no valida) coach_id/athlete_user_id desde microcycle_id via fn_owner_ids_for_microcycle. Ignora cualquier valor que trajera la fila -- no hay forma de "colar" un valor incorrecto via INSERT/UPDATE normal. Compartido por las 5 tablas que cuelgan de microcycle_id (una sola funcion, un create trigger por tabla).';

drop trigger if exists sync_owner_ids on public.workout_assignments;
create trigger sync_owner_ids
  before insert or update of microcycle_id on public.workout_assignments
  for each row execute function public.trg_sync_owner_ids_by_microcycle();

drop trigger if exists sync_owner_ids on public.microcycle_plan_volume;
create trigger sync_owner_ids
  before insert or update of microcycle_id on public.microcycle_plan_volume
  for each row execute function public.trg_sync_owner_ids_by_microcycle();

drop trigger if exists sync_owner_ids on public.microcycle_zone_distribution;
create trigger sync_owner_ids
  before insert or update of microcycle_id on public.microcycle_zone_distribution
  for each row execute function public.trg_sync_owner_ids_by_microcycle();

drop trigger if exists sync_owner_ids on public.microcycle_zone_targets;
create trigger sync_owner_ids
  before insert or update of microcycle_id on public.microcycle_zone_targets
  for each row execute function public.trg_sync_owner_ids_by_microcycle();

drop trigger if exists sync_owner_ids on public.microcycle_tests;
create trigger sync_owner_ids
  before insert or update of microcycle_id on public.microcycle_tests
  for each row execute function public.trg_sync_owner_ids_by_microcycle();

-- ----------------------------------------------------------------------------
-- §5.2  strength_session_items — disparado por `assignment_id`
-- ----------------------------------------------------------------------------
create or replace function public.trg_sync_owner_ids_by_assignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coach_id uuid;
  v_athlete_user_id uuid;
begin
  select p_coach_id, p_athlete_user_id
    into v_coach_id, v_athlete_user_id
    from public.fn_owner_ids_for_assignment(new.assignment_id);

  new.coach_id := v_coach_id;
  new.athlete_user_id := v_athlete_user_id;
  return new;
end;
$$;

comment on function public.trg_sync_owner_ids_by_assignment() is
  'Gemela de trg_sync_owner_ids_by_microcycle pero para strength_session_items, que entra por assignment_id (1 salto: workout_assignments.coach_id/athlete_user_id, ya denormalizados).';

drop trigger if exists sync_owner_ids on public.strength_session_items;
create trigger sync_owner_ids
  before insert or update of assignment_id on public.strength_session_items
  for each row execute function public.trg_sync_owner_ids_by_assignment();

-- ----------------------------------------------------------------------------
-- §5.3  LA CASCADA — reasignación de atleta: el evento que hoy no ocurre en
--       la app (verificado: grep de app/(app)/athletes/actions.ts no
--       encuentra ningun UPDATE de coach_id, solo el INSERT inicial al crear
--       el atleta) pero que el trigger DEBE manejar igual -- soporte, un
--       futuro feature, o una correccion manual de datos.
-- ----------------------------------------------------------------------------
-- Eventos: `AFTER UPDATE OF coach_id, user_id ON athletes` -- las DOS
-- columnas de origen, porque las DOS se denormalizan hacia abajo. `WHEN`
-- filtra para que la funcion ni se dispare si ninguna de las dos cambio de
-- verdad (evita trabajo en escrituras normales de athletes que no tocan
-- identidad, ej. cambiar el telefono o las notas).
--
-- CASCADA EXPLICITA, no encadenada: la funcion hace un UPDATE directo por
-- tabla (6 sentencias), todas dentro de la MISMA transaccion que el UPDATE de
-- athletes que la disparo -- atomico, inmediato, sin ventana. Deliberadamente
-- NO se diseña como "el trigger de athletes actualiza solo periodizations, el
-- de periodizations dispara uno en mesocycles, etc." (una cadena de
-- triggers): una cadena depende de que CADA eslabon exista y este bien
-- definido -- un eslabon roto rompe todo lo que cuelga de el, en silencio. Una
-- funcion con 6 UPDATE explicitos es mas codigo pero es auditable de una
-- sola vez y no tiene eslabones que se puedan romper por separado (y ademas
-- periodizations/mesocycles/microcycles NO llevan columna denormalizada en
-- este diseño -- ver S1.1 -- asi que una cadena de triggers no tendria ni
-- donde apoyarse en esos niveles).
--
-- Los 5 UPDATE que entran por microcycle_id usan la MISMA subconsulta
-- (microciclos de este atleta); el de strength_session_items entra por
-- assignment_id -> workout_assignments, usando la MISMA subconsulta de nuevo
-- (no el wa.coach_id que la sentencia anterior acaba de escribir) -- para que
-- el orden interno de las sentencias no importe.

create or replace function public.trg_cascade_athlete_owner_reassignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.workout_assignments wa
     set coach_id = new.coach_id, athlete_user_id = new.user_id
   where wa.microcycle_id in (
     select mc.id from public.microcycles mc
       join public.mesocycles m on m.id = mc.mesocycle_id
       join public.periodizations p on p.id = m.periodization_id
     where p.athlete_id = new.id
   );

  update public.microcycle_plan_volume t
     set coach_id = new.coach_id, athlete_user_id = new.user_id
   where t.microcycle_id in (
     select mc.id from public.microcycles mc
       join public.mesocycles m on m.id = mc.mesocycle_id
       join public.periodizations p on p.id = m.periodization_id
     where p.athlete_id = new.id
   );

  update public.microcycle_zone_distribution t
     set coach_id = new.coach_id, athlete_user_id = new.user_id
   where t.microcycle_id in (
     select mc.id from public.microcycles mc
       join public.mesocycles m on m.id = mc.mesocycle_id
       join public.periodizations p on p.id = m.periodization_id
     where p.athlete_id = new.id
   );

  update public.microcycle_zone_targets t
     set coach_id = new.coach_id, athlete_user_id = new.user_id
   where t.microcycle_id in (
     select mc.id from public.microcycles mc
       join public.mesocycles m on m.id = mc.mesocycle_id
       join public.periodizations p on p.id = m.periodization_id
     where p.athlete_id = new.id
   );

  update public.microcycle_tests t
     set coach_id = new.coach_id, athlete_user_id = new.user_id
   where t.microcycle_id in (
     select mc.id from public.microcycles mc
       join public.mesocycles m on m.id = mc.mesocycle_id
       join public.periodizations p on p.id = m.periodization_id
     where p.athlete_id = new.id
   );

  update public.strength_session_items si
     set coach_id = new.coach_id, athlete_user_id = new.user_id
    from public.workout_assignments wa
   where wa.id = si.assignment_id
     and wa.microcycle_id in (
       select mc.id from public.microcycles mc
         join public.mesocycles m on m.id = mc.mesocycle_id
         join public.periodizations p on p.id = m.periodization_id
       where p.athlete_id = new.id
     );

  return new;
end;
$$;

comment on function public.trg_cascade_athlete_owner_reassignment() is
  'Cuando athletes.coach_id o athletes.user_id cambian, empuja el nuevo valor a las 6 tablas denormalizadas EN LA MISMA TRANSACCION -- sin esto, un atleta reasignado dejaria columnas denormalizadas apuntando al coach/usuario ANTERIOR indefinidamente (fallo de CONFIDENCIALIDAD: el coach anterior seguiria viendo datos del atleta via la policy de columna). No cubre reparenting a nivel intermedio (periodizations.athlete_id, mesocycles.periodization_id, microcycles.mesocycle_id) -- ver la nota de alcance en el propio trigger de abajo y S5.4.';

drop trigger if exists cascade_owner_reassignment on public.athletes;
create trigger cascade_owner_reassignment
  after update of coach_id, user_id on public.athletes
  for each row
  when (old.coach_id is distinct from new.coach_id
        or old.user_id is distinct from new.user_id)
  execute function public.trg_cascade_athlete_owner_reassignment();

-- ----------------------------------------------------------------------------
-- §5.4  HUECO CONSCIENTE, no cubierto por un trigger en tiempo real
-- ----------------------------------------------------------------------------
-- Si `periodizations.athlete_id`, `mesocycles.periodization_id` o
-- `microcycles.mesocycle_id` cambiaran de valor (RE-PARENTAR un plan/bloque/
-- semana a otro atleta/plan/bloque), las columnas denormalizadas de las hojas
-- que cuelgan de ahi NO se recalculan en tiempo real -- ninguno de los
-- triggers de este fichero escucha esos tres eventos.
--
-- Decisión CONSCIENTE, no un descuido: (1) HOY no existe ningún camino de
-- escritura en la app que reparente nada a ese nivel -- ni una migración, ni
-- una action de app/(app)/periodization/ lo hace (create/delete si, mover a
-- otro padre no); (2) añadir 3 triggers más para 3 eventos que no ocurren
-- nunca hoy es exactamente el "por si acaso" que S1 descarta para tablas
-- enteras -- aplica igual a triggers; (3) el job de auditoría del S8 SÍ cubre
-- este hueco -- corre diario contra el join real, así que si alguna vez
-- ocurre un reparenting a este nivel (a mano, por soporte, por un futuro
-- feature), aparece en `coach_id_sync_audit_log` en un plazo máximo de 24h,
-- no permanentemente invisible.
--
-- Si el día de mañana el producto añade "mover este mesociclo a otro plan" (o
-- similar), el arreglo es mecánico: un trigger más, mismo molde que S5.3,
-- `AFTER UPDATE OF periodization_id ON mesocycles` (o la columna que
-- corresponda), cascada hacia las hojas exactamente igual.
-- ============================================================================


-- ============================================================================
-- §6  FASE 4 — REVOKE + NOT NULL(coach_id)
-- ============================================================================
-- DOS capas independientes, no una:
--   (1) REVOKE UPDATE (coach_id, athlete_user_id) — cierra el intento de
--       UPDATE directo A NIVEL DE PRIVILEGIO SQL, antes de que el trigger
--       llegue a ejecutarse: `authenticated`/`anon` intentando
--       `update workout_assignments set coach_id = '...'` recibe 42501 sin
--       que la fila se toque siquiera.
--   (2) El trigger del S5, que RECALCULA sin importar el valor entrante —
--       cubre el camino que (1) NO cubre: un INSERT con un valor explícito en
--       esa columna SÍ pasa el chequeo de privilegio (INSERT no usa GRANT de
--       columna a nivel de UPDATE, y no se tocan los grants de INSERT porque
--       eso obligaría a enumerar columna por columna en TODOS los INSERT de
--       la app — más invasivo de lo que hace falta) pero el trigger BEFORE
--       INSERT lo sobreescribe de todas formas.
--   En la práctica: NINGÚN código de la app hoy referencia `coach_id` ni
--   `athlete_user_id` en un `.insert()/.update()` (son columnas nuevas, nadie
--   las conoce todavía) — este REVOKE no arregla nada que esté roto hoy, es
--   una defensa contra un bug FUTURO (un refactor que empiece a mandar esas
--   columnas por error).
--
-- Se revoca de `anon` TAMBIÉN, no solo de `authenticated` (el encargo pedía
-- "para authenticated"): verificado en vivo (information_schema.role_table_
-- grants) que Supabase concede UPDATE de tabla completa a `anon` por defecto
-- en este proyecto (el patrón estándar de Supabase: privilegios SQL anchos,
-- RLS como única puerta). Hoy `anon` nunca pasa la policy (auth.uid() es
-- NULL), pero revocar la columna en los dos roles cuesta lo mismo que en uno
-- y es defensa en profundidad real, no cosmética.
--
-- `service_role` CONSERVA UPDATE a propósito: lo necesita el propio backfill
-- de este fichero y cualquier script de soporte/mantenimiento legítimo. Es un
-- riesgo residual CONSCIENTE (un script con `SUPABASE_SERVICE_ROLE_KEY` mal
-- escrito podría escribir un valor incorrecto y el trigger NO lo bloquea si
-- el UPDATE no toca `microcycle_id`/`assignment_id`) — cubierto por el job de
-- auditoría del S8, no por RLS ni por REVOKE. Ver S9 "caminos de escritura
-- verificados" para el inventario completo.

revoke update (coach_id, athlete_user_id) on public.workout_assignments from anon, authenticated;
revoke update (coach_id, athlete_user_id) on public.microcycle_plan_volume from anon, authenticated;
revoke update (coach_id, athlete_user_id) on public.microcycle_zone_distribution from anon, authenticated;
revoke update (coach_id, athlete_user_id) on public.microcycle_zone_targets from anon, authenticated;
revoke update (coach_id, athlete_user_id) on public.microcycle_tests from anon, authenticated;
revoke update (coach_id, athlete_user_id) on public.strength_session_items from anon, authenticated;

-- NOT NULL solo en coach_id (athletes.coach_id ya es NOT NULL — todo atleta
-- tiene coach). athlete_user_id se queda nullable para siempre (igual que
-- athletes.user_id). A esta escala (584 filas máx.) el ALTER es instantáneo;
-- no hace falta el patrón CHECK ... NOT VALID + VALIDATE CONSTRAINT que sí
-- justificaría una tabla de millones de filas.
--
-- REQUIERE que el checkpoint del §4 haya dado 0 filas — si alguna quedó NULL
-- (no debería, todo atleta tiene coach_id NOT NULL), este ALTER falla con un
-- error claro en vez de dejar una NOT NULL a medias.

alter table public.workout_assignments alter column coach_id set not null;
alter table public.microcycle_plan_volume alter column coach_id set not null;
alter table public.microcycle_zone_distribution alter column coach_id set not null;
alter table public.microcycle_zone_targets alter column coach_id set not null;
alter table public.microcycle_tests alter column coach_id set not null;
alter table public.strength_session_items alter column coach_id set not null;

-- FIN FASE 4. Checkpoint: repetir la consulta de verificación del §4 —
-- todavía debe dar 0 en las seis filas (nada de esta fase debería haberlo
-- cambiado; es una confirmación barata antes del corte real del §7).


-- ============================================================================
-- §7  FASE 5 — EL CORTE: swap de políticas RLS
-- ============================================================================
-- Esta es la ÚNICA fase que cambia qué mecanismo decide el acceso. Hasta
-- aquí, las columnas nuevas existen, están backfilleadas, se mantienen solas
-- — pero las policies de verdad siguen siendo las de siempre (fn_microcycle_
-- managed_by_coach / fn_microcycle_owned_by_athlete / fn_assignment_*). Si
-- algo de las fases 1-5 estuviera mal, el ACCESO REAL nunca estuvo en riesgo
-- — es exactamente la propiedad de seguridad que exige el §11.
--
-- Cada policy se reemplaza 1:1 en semántica (mismo rol, mismo cmd, mismo
-- coach/atleta que autoriza) — la única diferencia es DÓNDE vive la
-- comparación: antes una llamada opaca a función, ahora una columna indexada
-- directa, exactamente el patrón ya probado y medido de `athletes_owner`
-- (`coach_id = auth.uid()`, coste≈0 según el informe original).

-- ----------------------------------------------------------------------------
-- workout_assignments — wa_owner (FOR ALL, rol PUBLIC -- sin "to", igual que
-- hoy) / wa_athlete_read (FOR SELECT, to authenticated)
-- ANTES: using/with check fn_microcycle_managed_by_coach(microcycle_id) /
--        using fn_microcycle_owned_by_athlete(microcycle_id)
-- ----------------------------------------------------------------------------
drop policy if exists "wa_owner" on public.workout_assignments;
create policy "wa_owner" on public.workout_assignments
  for all
  using      (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

comment on policy "wa_owner" on public.workout_assignments is
  'Coach gestiona (CRUD) sus asignaciones via columna coach_id denormalizada (antes: fn_microcycle_managed_by_coach(microcycle_id), llamada opaca ~15ms/214 filas medido 2026-08-10). Sincronizada por trigger, ver PROPUESTA_NO_APLICADA_denormalizar_coach_id_athlete_user_id.sql. Mismo rol PUBLIC (sin "to") que la version anterior -- no se ha tocado el reparto de permisos, solo el mecanismo.';

drop policy if exists "wa_athlete_read" on public.workout_assignments;
create policy "wa_athlete_read" on public.workout_assignments
  for select
  to authenticated
  using (athlete_user_id = (select auth.uid()));

comment on policy "wa_athlete_read" on public.workout_assignments is
  'Atleta lee sus asignaciones via columna athlete_user_id denormalizada (antes: fn_microcycle_owned_by_athlete(microcycle_id)). Ver comentario de wa_owner.';

-- ----------------------------------------------------------------------------
-- microcycle_plan_volume — mpv_coach_all / mpv_athlete_read (mismo patrón)
-- ----------------------------------------------------------------------------
drop policy if exists "mpv_coach_all" on public.microcycle_plan_volume;
create policy "mpv_coach_all" on public.microcycle_plan_volume
  for all
  to authenticated
  using      (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

drop policy if exists "mpv_athlete_read" on public.microcycle_plan_volume;
create policy "mpv_athlete_read" on public.microcycle_plan_volume
  for select
  to authenticated
  using (athlete_user_id = (select auth.uid()));

comment on policy "mpv_coach_all" on public.microcycle_plan_volume is
  'Ver wa_owner -- mismo patron, columna denormalizada en vez de fn_microcycle_managed_by_coach(microcycle_id) (medido 2026-08-10: 17.66ms/149 filas con RLS opaca vs 0.31ms sin RLS, 57x).';
comment on policy "mpv_athlete_read" on public.microcycle_plan_volume is
  'Ver wa_athlete_read -- mismo patron.';

-- ----------------------------------------------------------------------------
-- microcycle_zone_distribution — mzd_coach_all / mzd_athlete_read
-- ----------------------------------------------------------------------------
drop policy if exists "mzd_coach_all" on public.microcycle_zone_distribution;
create policy "mzd_coach_all" on public.microcycle_zone_distribution
  for all
  to authenticated
  using      (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

drop policy if exists "mzd_athlete_read" on public.microcycle_zone_distribution;
create policy "mzd_athlete_read" on public.microcycle_zone_distribution
  for select
  to authenticated
  using (athlete_user_id = (select auth.uid()));

comment on policy "mzd_coach_all" on public.microcycle_zone_distribution is
  'Ver wa_owner -- mismo patron (medido 2026-08-10: 29.45ms/292 filas con RLS opaca vs 1.35ms sin RLS, 22x -- la de mayor volumen absoluto de las cuatro medidas).';
comment on policy "mzd_athlete_read" on public.microcycle_zone_distribution is
  'Ver wa_athlete_read -- mismo patron.';

-- ----------------------------------------------------------------------------
-- microcycle_zone_targets — microcycle_zone_targets_coach_owner / _athlete_read
-- ----------------------------------------------------------------------------
drop policy if exists "microcycle_zone_targets_coach_owner" on public.microcycle_zone_targets;
create policy "microcycle_zone_targets_coach_owner" on public.microcycle_zone_targets
  for all
  to authenticated
  using      (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

drop policy if exists "microcycle_zone_targets_athlete_read" on public.microcycle_zone_targets;
create policy "microcycle_zone_targets_athlete_read" on public.microcycle_zone_targets
  for select
  to authenticated
  using (athlete_user_id = (select auth.uid()));

comment on policy "microcycle_zone_targets_coach_owner" on public.microcycle_zone_targets is
  'Ver wa_owner -- mismo patron (medido 2026-08-10: 28.56ms/213 filas con RLS opaca vs 2.74ms sin RLS, 10x).';
comment on policy "microcycle_zone_targets_athlete_read" on public.microcycle_zone_targets is
  'Ver wa_athlete_read -- mismo patron.';

-- ----------------------------------------------------------------------------
-- microcycle_tests — mt_coach_all / mt_athlete_read
-- ----------------------------------------------------------------------------
drop policy if exists "mt_coach_all" on public.microcycle_tests;
create policy "mt_coach_all" on public.microcycle_tests
  for all
  to authenticated
  using      (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

drop policy if exists "mt_athlete_read" on public.microcycle_tests;
create policy "mt_athlete_read" on public.microcycle_tests
  for select
  to authenticated
  using (athlete_user_id = (select auth.uid()));

comment on policy "mt_coach_all" on public.microcycle_tests is
  'Ver wa_owner -- mismo patron. Tabla vacia hoy (0 filas, 2026-08-10) -- sin medicion propia, incluida por consistencia con sus 3 hermanas (misma FK microcycle_id, mismo par de policies).';
comment on policy "mt_athlete_read" on public.microcycle_tests is
  'Ver wa_athlete_read -- mismo patron.';

-- ----------------------------------------------------------------------------
-- strength_session_items — strength_items_coach_all / strength_items_athlete_read
-- ----------------------------------------------------------------------------
drop policy if exists "strength_items_coach_all" on public.strength_session_items;
create policy "strength_items_coach_all" on public.strength_session_items
  for all
  to authenticated
  using      (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

drop policy if exists "strength_items_athlete_read" on public.strength_session_items;
create policy "strength_items_athlete_read" on public.strength_session_items
  for select
  to authenticated
  using (athlete_user_id = (select auth.uid()));

comment on policy "strength_items_coach_all" on public.strength_session_items is
  'Ver wa_owner -- mismo patron (antes: fn_assignment_managed_by_coach(assignment_id)). Solo 9 filas en toda la base hoy (2026-08-10) -- sin medicion en contexto, incluida por motivo ESTRUCTURAL (1:1 con una asignacion, nunca compartida -- ver S1).';
comment on policy "strength_items_athlete_read" on public.strength_session_items is
  'Ver wa_athlete_read -- mismo patron (antes: fn_assignment_owned_by_athlete(assignment_id)).';

-- FIN FASE 5. Este es el corte real: a partir de aquí, workout_assignments,
-- microcycle_plan_volume, microcycle_zone_distribution, microcycle_zone_targets,
-- microcycle_tests y strength_session_items filtran por columna indexada, no
-- por llamada a función. Las 12 funciones fn_*_managed_by_coach/fn_*_owned_by_
-- athlete SIGUEN EXISTIENDO (las usan otras tablas: periodizations, mesocycles,
-- microcycles, session_segments — fuera de alcance de este fichero) — no se
-- borra ninguna.
-- ============================================================================


-- ============================================================================
-- §8  pg_cron — job de auditoría (el backstop de lo que el trigger no cubre)
-- ============================================================================
-- PRERREQUISITO verificado en vivo (2026-08-10): la extensión `pg_cron` NO
-- está instalada en este proyecto (pg_extension sin fila para 'pg_cron' ni
-- 'pg_net'). El encargo decía "pg_cron está disponible" -- es correcto en el
-- sentido de que Supabase la ofrece como extensión activable, pero activarla
-- es en sí un cambio de infraestructura (de bajo riesgo, oficialmente
-- soportado) que hay que hacer antes de que este §8 sirva de algo.

create extension if not exists pg_cron;

-- Tabla de hallazgos: persistente y consultable, no solo un WARNING que se
-- pierde en los logs si nadie los está mirando en ese momento. Mismo
-- principio que `data_issues`/`plan_warnings` en el resto del proyecto:
-- degradar visiblemente, nunca en silencio.

create table if not exists public.coach_id_sync_audit_log (
  id                       bigint generated always as identity primary key,
  table_name               text not null,
  row_id                   text not null,
  stored_coach_id          uuid,
  expected_coach_id        uuid,
  stored_athlete_user_id   uuid,
  expected_athlete_user_id uuid,
  detected_at              timestamptz not null default now()
);

comment on table public.coach_id_sync_audit_log is
  'Backstop del job diario fn_audit_coach_id_denormalization: una fila por cada desincronia encontrada entre coach_id/athlete_user_id denormalizado y el valor real via join a athletes. Tabla vacia = todo sincronizado. Cubre lo que el trigger NO cubre (S5.4: reparenting intermedio; S6: escrituras directas via service_role u otro camino que sortee el trigger). Cada corrida del job vuelve a insertar las filas que SIGAN rotas -- si algo aparece varios dias seguidos, lleva ese tiempo sin corregirse. No se autolimpia: investigar el CAMINO DE ESCRITURA antes de borrar hallazgos.';

alter table public.coach_id_sync_audit_log enable row level security;
-- Sin policies para anon/authenticated a proposito: nadie del lado app debe
-- leer esto por RLS normal. Solo postgres/service_role (BYPASSRLS o grants
-- por defecto) -- es una tabla de diagnostico interno, no un dato de negocio.

create or replace function public.fn_audit_coach_id_denormalization()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_found integer := 0;
begin
  insert into public.coach_id_sync_audit_log
    (table_name, row_id, stored_coach_id, expected_coach_id, stored_athlete_user_id, expected_athlete_user_id)
  select 'workout_assignments', wa.id::text, wa.coach_id, a.coach_id, wa.athlete_user_id, a.user_id
  from public.workout_assignments wa
  join public.microcycles mc on mc.id = wa.microcycle_id
  join public.mesocycles m on m.id = mc.mesocycle_id
  join public.periodizations p on p.id = m.periodization_id
  join public.athletes a on a.id = p.athlete_id
  where wa.coach_id is distinct from a.coach_id
     or wa.athlete_user_id is distinct from a.user_id;
  get diagnostics v_found = row_count;

  insert into public.coach_id_sync_audit_log
    (table_name, row_id, stored_coach_id, expected_coach_id, stored_athlete_user_id, expected_athlete_user_id)
  select 'microcycle_plan_volume', t.id::text, t.coach_id, a.coach_id, t.athlete_user_id, a.user_id
  from public.microcycle_plan_volume t
  join public.microcycles mc on mc.id = t.microcycle_id
  join public.mesocycles m on m.id = mc.mesocycle_id
  join public.periodizations p on p.id = m.periodization_id
  join public.athletes a on a.id = p.athlete_id
  where t.coach_id is distinct from a.coach_id
     or t.athlete_user_id is distinct from a.user_id;
  get diagnostics v_found = v_found + row_count;

  insert into public.coach_id_sync_audit_log
    (table_name, row_id, stored_coach_id, expected_coach_id, stored_athlete_user_id, expected_athlete_user_id)
  select 'microcycle_zone_distribution', t.id::text, t.coach_id, a.coach_id, t.athlete_user_id, a.user_id
  from public.microcycle_zone_distribution t
  join public.microcycles mc on mc.id = t.microcycle_id
  join public.mesocycles m on m.id = mc.mesocycle_id
  join public.periodizations p on p.id = m.periodization_id
  join public.athletes a on a.id = p.athlete_id
  where t.coach_id is distinct from a.coach_id
     or t.athlete_user_id is distinct from a.user_id;
  get diagnostics v_found = v_found + row_count;

  insert into public.coach_id_sync_audit_log
    (table_name, row_id, stored_coach_id, expected_coach_id, stored_athlete_user_id, expected_athlete_user_id)
  select 'microcycle_zone_targets', (t.microcycle_id::text || ':' || t.zone_code), t.coach_id, a.coach_id, t.athlete_user_id, a.user_id
  from public.microcycle_zone_targets t
  join public.microcycles mc on mc.id = t.microcycle_id
  join public.mesocycles m on m.id = mc.mesocycle_id
  join public.periodizations p on p.id = m.periodization_id
  join public.athletes a on a.id = p.athlete_id
  where t.coach_id is distinct from a.coach_id
     or t.athlete_user_id is distinct from a.user_id;
  get diagnostics v_found = v_found + row_count;

  -- microcycle_tests: la PK es microcycle_id (no hay columna `id` propia).
  insert into public.coach_id_sync_audit_log
    (table_name, row_id, stored_coach_id, expected_coach_id, stored_athlete_user_id, expected_athlete_user_id)
  select 'microcycle_tests', t.microcycle_id::text, t.coach_id, a.coach_id, t.athlete_user_id, a.user_id
  from public.microcycle_tests t
  join public.microcycles mc on mc.id = t.microcycle_id
  join public.mesocycles m on m.id = mc.mesocycle_id
  join public.periodizations p on p.id = m.periodization_id
  join public.athletes a on a.id = p.athlete_id
  where t.coach_id is distinct from a.coach_id
     or t.athlete_user_id is distinct from a.user_id;
  get diagnostics v_found = v_found + row_count;

  -- strength_session_items: verificacion INDEPENDIENTE hasta athletes (no
  -- reutiliza workout_assignments.coach_id) -- si el bug estuviera en AMBAS
  -- columnas denormalizadas de forma identica, comparar una contra la otra
  -- no lo detectaria; comparar cada una por separado contra la fuente de
  -- verdad (athletes) si.
  insert into public.coach_id_sync_audit_log
    (table_name, row_id, stored_coach_id, expected_coach_id, stored_athlete_user_id, expected_athlete_user_id)
  select 'strength_session_items', si.id::text, si.coach_id, a.coach_id, si.athlete_user_id, a.user_id
  from public.strength_session_items si
  join public.workout_assignments wa on wa.id = si.assignment_id
  join public.microcycles mc on mc.id = wa.microcycle_id
  join public.mesocycles m on m.id = mc.mesocycle_id
  join public.periodizations p on p.id = m.periodization_id
  join public.athletes a on a.id = p.athlete_id
  where si.coach_id is distinct from a.coach_id
     or si.athlete_user_id is distinct from a.user_id;
  get diagnostics v_found = v_found + row_count;

  return v_found;
end;
$$;

comment on function public.fn_audit_coach_id_denormalization() is
  'Job diario (pg_cron): compara coach_id/athlete_user_id denormalizado contra el valor real via join a athletes, en las 6 tablas de este diseño. Inserta cada desincronia en coach_id_sync_audit_log. Devuelve el nº de filas encontradas (0 = todo sincronizado). SECURITY DEFINER: necesita leer las 6 tablas + la cadena completa sin depender de quien la invoque (pg_cron corre como el dueño del job).';

revoke execute on function public.fn_audit_coach_id_denormalization() from public;
grant execute on function public.fn_audit_coach_id_denormalization() to service_role;

-- Diaria, hora valle (6:17 UTC -- arbitrario, evita el minuto/hora exactos
-- para no competir con otros jobs que puedan existir en :00). No es un
-- problema sensible al minuto: una reasignacion de coach es un evento raro y
-- el propio trigger del S5.3 ya la corrige DE INMEDIATO -- este job es para
-- lo que el trigger NO cubre (S5.4, S6), que por definicion no es frecuente.
--
-- select cron.schedule(
--   'audit-coach-id-denormalization',
--   '17 6 * * *',
--   $$select public.fn_audit_coach_id_denormalization();$$
-- );
--
-- NOTA: la linea de arriba esta comentada a proposito. `cron.schedule` es una
-- funcion normal (no DDL) -- ejecutarla la deja agendada de inmediato, y este
-- fichero es un DISEÑO, no una aplicacion. Descomentar solo al aplicar de
-- verdad (FASE 6 del S11).
--
-- NOTA 2 -- "avisar" queda a medio camino: esto DETECTA y DEJA CONSTANCIA
-- (una tabla consultable), pero no envia una notificacion activa (Slack,
-- email...). Eso requeriria pg_net (tampoco instalado hoy) para llamar a un
-- webhook desde el propio job, o una pieza de aplicacion que lea
-- `coach_id_sync_audit_log` periodicamente. Fuera de alcance de una migracion
-- de base de datos -- lo mas honesto es dejarlo anotado como el siguiente
-- paso, no simularlo aqui.
-- ============================================================================


-- ============================================================================
-- §9  TEST DE REASIGNACIÓN — el caso que hoy no existe en el repo
-- ============================================================================
-- El encargo: "reasignar un atleta de un coach a otro y comprobar que el
-- coach anterior pierde visibilidad INMEDIATAMENTE". Hoy no existe ningún
-- test (ni SQL ni TS -- se buscó con grep en todo el repo, cero resultados de
-- `request.jwt.claims` fuera de un script de eval no relacionado) que ejercite
-- este camino, porque el camino en sí no existe todavía en la app.
--
-- FORMA elegida: bloque DO con RAISE EXCEPTION en cada aserción fallida (no
-- una lista de SELECTs para inspeccionar a ojo) -- así el test se autoverifica:
-- si termina sin excepción, pasó; si algo está mal, la excepción señala EXACTAMENTE
-- qué aserción falló, con los números de contraste. Coherente con la regla del
-- proyecto de "nunca degradar en silencio" aplicada a un test.
--
-- SEGURO DE EJECUTAR TAL CUAL, en cualquier momento, en cualquier entorno:
-- crea un coach EFÍMERO (una fila nueva en auth.users -- ver por qué es
-- seguro y correcto más abajo) y reasigna un atleta REAL, pero TODO dentro de
-- begin/rollback -- nada de esto persiste.
--
-- DEPENDE de que las columnas/triggers de los §2-§6 ya existan. Dos formas de
-- correrlo:
--   (A) DRY-RUN COMPLETO, sin aplicar nada de verdad: pega el FICHERO ENTERO
--       (§1 a §13) en el SQL Editor envuelto en un `begin; ... rollback;`
--       exterior que lo abarque todo -- DDL en Postgres es transaccional, así
--       que columnas/funciones/triggers/policies se crean, el test de abajo
--       los ejercita, y el `rollback;` final deshace TODO, sin dejar rastro.
--       Es la forma recomendada de validar este diseño completo con cero
--       riesgo antes de decidir aplicarlo de verdad.
--   (B) EN CALIENTE, tras aplicar el fichero de verdad (sin el rollback
--       final): correr solo este §9 para confirmar que la instalación real
--       funciona.
--
-- POR QUÉ `insert into auth.users (id) values (...)` es seguro y suficiente:
-- verificado en vivo (2026-08-10) que (a) la ÚNICA columna NOT NULL sin
-- default en auth.users es `id`; (b) existe el trigger `on_auth_user_created
-- AFTER INSERT ... EXECUTE FUNCTION handle_new_user()`; (c) el CUERPO real de
-- `handle_new_user()` (leído con pg_get_functiondef, no asumido): si el email
-- del nuevo usuario coincide con el de un atleta sin vincular, lo vincula
-- como ATLETA y NO crea profile; si no coincide (nuestro caso: email NULL, no
-- coincide con nada), inserta en `public.profiles (id, display_name)` y
-- `role` cae a su DEFAULT `'coach'`. Es decir: un `auth.users` mínimo,
-- transaccional, produce exactamente un segundo coach real, con las mismas
-- garantías que el alta normal por /signup.

do $$
declare
  v_athlete_id           uuid;
  v_old_coach_id         uuid;
  v_new_coach_id         uuid;
  v_ve_antes             integer;
  v_ve_coach_viejo_despues integer;
  v_ve_coach_nuevo_despues integer;
  v_filas_wa_con_coach_viejo integer;
  v_desincronias_auditoria   integer;
begin
  -- 0. Elegir un atleta real con datos en varias tablas denormalizadas (el
  --    de mayor volumen de asignaciones, para que el test no sea vacuo).
  select p.athlete_id, a.coach_id
    into v_athlete_id, v_old_coach_id
  from public.periodizations p
  join public.athletes a on a.id = p.athlete_id
  join public.mesocycles m on m.periodization_id = p.id
  join public.microcycles mc on mc.mesocycle_id = m.id
  join public.workout_assignments wa on wa.microcycle_id = mc.id
  group by p.athlete_id, a.coach_id
  order by count(*) desc
  limit 1;

  if v_athlete_id is null then
    raise exception 'TEST VACUO: no hay ningun atleta con asignaciones en esta base -- no se puede probar la reasignacion.';
  end if;

  -- 1. Coach efimero (ver justificacion arriba). Solo persiste dentro de esta
  --    transaccion -- si este bloque corre bajo (A) o bajo un rollback
  --    manual, desaparece entero al hacer rollback.
  insert into auth.users (id) values (gen_random_uuid())
  returning id into v_new_coach_id;

  if not exists (select 1 from public.profiles where id = v_new_coach_id) then
    raise exception 'handle_new_user() no creo el profile esperado para %  -- revisar si el trigger on_auth_user_created sigue existiendo/con el mismo cuerpo.', v_new_coach_id;
  end if;

  -- 2. Snapshot ANTES: cuanto ve el coach VIEJO de este atleta, impersonado.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_old_coach_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_ve_antes
  from public.workout_assignments wa
  join public.microcycles mc on mc.id = wa.microcycle_id
  join public.mesocycles m on m.id = mc.mesocycle_id
  join public.periodizations p on p.id = m.periodization_id
  where p.athlete_id = v_athlete_id;

  reset role;

  if v_ve_antes = 0 then
    raise exception 'TEST VACUO: el coach viejo (%) no ve ninguna asignacion del atleta % ANTES de reasignar -- revisar la eleccion del atleta en el paso 0.', v_old_coach_id, v_athlete_id;
  end if;

  -- 3. LA REASIGNACION -- el evento que hoy la app nunca dispara, pero que el
  --    trigger debe manejar igual.
  update public.athletes set coach_id = v_new_coach_id where id = v_athlete_id;

  -- 4a. INMEDIATO, misma transaccion: ninguna fila denormalizada de este
  --     atleta deberia seguir apuntando al coach viejo.
  select count(*) into v_filas_wa_con_coach_viejo
  from public.workout_assignments wa
  join public.microcycles mc on mc.id = wa.microcycle_id
  join public.mesocycles m on m.id = mc.mesocycle_id
  join public.periodizations p on p.id = m.periodization_id
  where p.athlete_id = v_athlete_id and wa.coach_id = v_old_coach_id;

  if v_filas_wa_con_coach_viejo <> 0 then
    raise exception 'FALLO CRITICO: % filas de workout_assignments del atleta % SIGUEN con coach_id = coach VIEJO (%) tras la reasignacion -- el trigger de cascada (trg_cascade_athlete_owner_reassignment) no funciono.', v_filas_wa_con_coach_viejo, v_athlete_id, v_old_coach_id;
  end if;

  -- 4b. EL TEST CLAVE: impersonando al coach VIEJO, ¿sigue viendo al atleta?
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_old_coach_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_ve_coach_viejo_despues
  from public.workout_assignments wa
  join public.microcycles mc on mc.id = wa.microcycle_id
  join public.mesocycles m on m.id = mc.mesocycle_id
  join public.periodizations p on p.id = m.periodization_id
  where p.athlete_id = v_athlete_id;

  reset role;

  if v_ve_coach_viejo_despues <> 0 then
    raise exception 'FALLO DE SEGURIDAD: el coach viejo (%) TODAVIA VE % asignaciones del atleta % reasignado a otro coach -- exactamente el fallo de confidencialidad que este diseno existe para evitar.', v_old_coach_id, v_ve_coach_viejo_despues, v_athlete_id;
  end if;

  -- 4c. Y el coach NUEVO ya lo ve, sin ningun paso intermedio, con el MISMO
  --     numero de filas que veia el viejo antes (nada se perdio).
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_new_coach_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_ve_coach_nuevo_despues
  from public.workout_assignments wa
  join public.microcycles mc on mc.id = wa.microcycle_id
  join public.mesocycles m on m.id = mc.mesocycle_id
  join public.periodizations p on p.id = m.periodization_id
  where p.athlete_id = v_athlete_id;

  reset role;

  if v_ve_coach_nuevo_despues <> v_ve_antes then
    raise exception 'FALLO: el coach nuevo (%) ve % asignaciones pero el coach viejo veia % ANTES de la reasignacion -- se perdieron/ganaron filas por el camino.', v_new_coach_id, v_ve_coach_nuevo_despues, v_ve_antes;
  end if;

  -- 4d. El job de auditoria del S8, corrido a mano, no deberia encontrar NADA
  --     para este atleta (si el trigger funciono, no hay nada que auditar).
  perform public.fn_audit_coach_id_denormalization();

  select count(*) into v_desincronias_auditoria
  from public.coach_id_sync_audit_log l
  where l.table_name = 'workout_assignments'
    and l.row_id in (
      select wa.id::text
      from public.workout_assignments wa
      join public.microcycles mc on mc.id = wa.microcycle_id
      join public.mesocycles m on m.id = mc.mesocycle_id
      join public.periodizations p on p.id = m.periodization_id
      where p.athlete_id = v_athlete_id
    )
    and l.detected_at >= now() - interval '1 minute';

  if v_desincronias_auditoria <> 0 then
    raise exception 'FALLO: el job de auditoria encontro % desincronias para el atleta % justo despues de la reasignacion -- no deberia haber ninguna si el trigger corrio bien.', v_desincronias_auditoria, v_athlete_id;
  end if;

  raise notice 'TEST DE REASIGNACION: OK. Atleta %, coach viejo % -> coach nuevo %. Antes=% filas, coach viejo despues=0, coach nuevo despues=%. Auditoria: 0 desincronias.', v_athlete_id, v_old_coach_id, v_new_coach_id, v_ve_antes, v_ve_coach_nuevo_despues;
end $$;

-- Si el DO de arriba termina SIN excepcion y ves el RAISE NOTICE "OK", el
-- diseño supera el caso de prueba que motivo el encargo. Si algo dentro
-- lanzo una excepcion, la transaccion ya esta abortada -- lee el mensaje, que
-- señala exactamente que aserción fallo, y NO apliques el resto hasta
-- entenderlo.
--
-- rollback;   -- SIEMPRE, si esto se corrio suelto (fuera de un dry-run del
--             -- fichero completo). Nada de este §9 debe persistir jamas en
--             -- produccion: ni el atleta reasignado, ni el coach efimero.
-- ============================================================================


-- ============================================================================
-- §10  PROCEDIMIENTO DE VERIFICACIÓN GENERAL (estilo 20260810100000 — no es
--      opcional)
-- ============================================================================
-- Mismo espíritu que el §4 de 20260810100000: barrido estructural +
-- impersonación negativa ANTES que positiva + EXPLAIN antes/después. Aquí se
-- añaden los pasos específicos de la denormalización (columnas NOT NULL,
-- triggers instalados, REVOKE efectivo).
--
-- §10.1 — Barrido estructural: las 12 policies tocadas ya no deben mencionar
-- ninguna función fn_*_managed_by_coach / fn_*_owned_by_athlete / fn_
-- assignment_*, solo columnas.
--
--   select tablename, policyname, cmd, roles, qual, with_check
--   from pg_policies
--   where schemaname = 'public'
--     and tablename in ('workout_assignments','microcycle_plan_volume',
--                        'microcycle_zone_distribution','microcycle_zone_targets',
--                        'microcycle_tests','strength_session_items')
--   order by tablename, policyname;
--   -- ESPERADO: qual/with_check solo contienen "coach_id = ..." o
--   -- "athlete_user_id = ...", NUNCA "fn_" ni "EXISTS".
--
-- §10.2 — Triggers instalados y en el orden correcto:
--
--   select event_object_table, trigger_name, action_timing, event_manipulation
--   from information_schema.triggers
--   where trigger_schema = 'public'
--     and event_object_table in ('workout_assignments','microcycle_plan_volume',
--       'microcycle_zone_distribution','microcycle_zone_targets',
--       'microcycle_tests','strength_session_items','athletes')
--   order by 1, 2;
--   -- ESPERADO: `sync_owner_ids` (BEFORE INSERT/UPDATE) en las 6 tablas hoja,
--   -- `cascade_owner_reassignment` (AFTER UPDATE) en athletes.
--
-- §10.3 — REVOKE efectivo (ningun grant de UPDATE en las 2 columnas para
-- anon/authenticated):
--
--   select table_name, grantee, privilege_type, column_name
--   from information_schema.role_column_grants
--   where table_schema = 'public'
--     and column_name in ('coach_id','athlete_user_id')
--     and table_name in ('workout_assignments','microcycle_plan_volume',
--       'microcycle_zone_distribution','microcycle_zone_targets',
--       'microcycle_tests','strength_session_items')
--     and privilege_type = 'UPDATE'
--     and grantee in ('anon','authenticated');
--   -- ESPERADO: 0 filas.
--
-- §10.4 — NEGATIVO primero: un coach NO puede pisar el coach_id de OTRO vía
-- UPDATE directo (debe fallar con 42501, por el REVOKE):
--
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','<UN_COACH_UID>','role','authenticated')::text, true);
--     set local role authenticated;
--     update public.workout_assignments set coach_id = gen_random_uuid()
--     where id = (select id from public.workout_assignments limit 1);
--     -- ESPERADO: ERROR 42501 permission denied for column coach_id
--   rollback;
--
-- §10.5 — POSITIVO: el flujo normal del coach (crear/editar SU asignación)
-- sigue funcionando exactamente igual que antes (el trigger recalcula solo,
-- sin que el cliente mande coach_id/athlete_user_id):
--
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','<COACH_REAL_UID>','role','authenticated')::text, true);
--     set local role authenticated;
--     insert into public.workout_assignments (microcycle_id, scheduled_date, custom_description)
--     values ('<UN_MICROCYCLE_ID_DE_ESE_COACH>', current_date, 'SELF-TEST (rollback)')
--     returning id, coach_id, athlete_user_id;
--     -- ESPERADO: INSERT 0 1, con coach_id = COACH_REAL_UID y athlete_user_id
--     -- correcto (o NULL si el atleta no tiene cuenta vinculada) SIN haberlos
--     -- mandado en el INSERT.
--   rollback;
--
-- §10.6 — EXPLAIN antes/después: repetir exactamente las 4 consultas medidas
-- en el §1 (workout_assignments, microcycle_plan_volume,
-- microcycle_zone_distribution, microcycle_zone_targets, mismo filtro por
-- array literal de microcycle_id, impersonando al coach) tras aplicar el
-- §7. ESPERADO: el plan pasa de "Index Scan ... Filter: fn_microcycle_
-- managed_by_coach(...)" a "Index Scan ... Index Cond: (coach_id = ...)" (o
-- un Bitmap/Index Scan directo sobre el nuevo índice `*_coach_id_idx`), y el
-- Execution Time cae de las decenas de ms medidas en el §1 a un numero
-- comparable al "SIN RLS" de esa misma tabla (la comparación ya no debería
-- distinguirse de "sin RLS": la policy ES una comparación de columna, igual
-- de barata).
--
-- §10.7 — El test de reasignación del §9, en su forma (B) "en caliente".
-- ============================================================================


-- ============================================================================
-- §11  ORDEN DE DESPLIEGUE SEGURO Y PLAN DE ABORTO
-- ============================================================================
-- La secuencia que pide el encargo, con la propiedad de seguridad que la
-- sostiene: HASTA el §7 (Fase 6), el ACCESO REAL lo sigue decidiendo la
-- policy VIEJA (la llamada a función), que sigue intacta y correcta durante
-- todo ese tramo. Las fases 1-5 son "preparar en silencio, sin que nadie
-- dependa todavía de lo preparado". Solo la Fase 6 apuesta el acceso real al
-- mecanismo nuevo — y es la última.
--
--   FASE 1 (§2)  Columnas nuevas, nullable, + FKs + índices.
--                ↓ (nada depende de esto todavía — checkpoint trivial: las
--                  columnas existen y están vacías)
--   FASE 2 (§4)  Backfill completo (las 6 tablas).
--                ↓
--   VERIFICAR    Consulta del §4 → deben ser 0 las SEIS filas.
--                ↓  si NO son 0: PARAR. No se ha tocado ninguna policy — el
--                   acceso real sigue funcionando con el mecanismo viejo.
--                   Investigar por qué el backfill no coincide con el join
--                   real ANTES de continuar (posible bug en
--                   fn_owner_ids_for_microcycle, o datos huérfanos).
--   FASE 3 (§5)  Triggers (por tabla + cascada en athletes).
--                ↓
--   VERIFICAR    Repetir la consulta del §4 (los triggers no deberían haber
--                cambiado nada — es una confirmación, no una segunda
--                oportunidad de arreglar algo). Además: correr §10.5
--                (INSERT positivo) para confirmar que el trigger calcula bien
--                en un caso real.
--                ↓  si falla: PARAR. Acceso real sin tocar todavía.
--   FASE 4 (§6)  REVOKE + NOT NULL(coach_id).
--                ↓
--   VERIFICAR    §10.3 (revoke efectivo) + §10.4 (negativo: UPDATE directo
--                falla).
--                ↓  si el NOT NULL falla con "column contains null values":
--                   significa que el backfill (Fase 2) dejó algo sin
--                   completar — volver a Fase 2, NO forzar el NOT NULL.
--   FASE 5 (§7)  ★ EL CORTE — swap de las 12 policies. A partir de aquí el
--                acceso real depende de las columnas denormalizadas.
--                ↓
--   VERIFICAR    §10.1 (barrido estructural), §10.6 (EXPLAIN antes/después),
--                §9/§10.7 (test de reasignación), y la comprobación externa
--                de verdad: recargar la ficha del plan y la Foto en la app
--                real, impersonación aparte.
--   FASE 6 (§8)  pg_cron: activar extensión + descomentar `cron.schedule`.
--                Puede ir ANTES o DESPUÉS de la Fase 6 indistintamente (es un
--                backstop, no depende de que el corte ya haya pasado) — se
--                deja al final aquí solo porque es la pieza menos urgente.
--
-- ----------------------------------------------------------------------------
-- Qué hacer si hay que ABORTAR A MITAD
-- ----------------------------------------------------------------------------
-- Antes de la Fase 6 (el corte): abortar es SOLO dejar de avanzar. Las
-- columnas/triggers/función de auditoría pueden quedarse instalados sin
-- riesgo (no los usa ninguna policy todavía) o revertirse con:
--   drop trigger cascade_owner_reassignment on public.athletes;
--   drop trigger sync_owner_ids on public.<cada una de las 6 tablas>;
--   alter table public.<cada tabla> drop column coach_id, drop column athlete_user_id;
--   (esto último also dropea los índices y el NOT NULL automáticamente)
--
-- DESPUÉS de la Fase 6 (las policies ya apuntan a las columnas nuevas): si se
-- descubre un problema, la reversión de EMERGENCIA es restaurar las 12
-- policies viejas — están citadas literalmente en los comentarios "ANTES" del
-- §7 original (fn_microcycle_managed_by_coach(microcycle_id) /
-- fn_microcycle_owned_by_athlete(microcycle_id) / fn_assignment_managed_by_
-- coach(assignment_id) / fn_assignment_owned_by_athlete(assignment_id) — las
-- 4 funciones YA EXISTEN, no hace falta recrearlas, solo volver a apuntar las
-- policies a ellas). Las columnas denormalizadas pueden quedarse ahí
-- (inertes, sin policy que las lea) hasta investigar con calma — no hace
-- falta un drop de emergencia.
-- ============================================================================


-- ============================================================================
-- §12  RESUMEN — qué se queda fuera y dónde está razonado
-- ============================================================================
--   · mesocycles, microcycles           → §1.1 (impuesto (a) todavía sin
--                                          arreglar ahí + volumen por consulta
--                                          pequeño, ms bajo el ruido a esta
--                                          escala)
--   · session_segments (y workout_sessions) → §1.2 (motivo ESTRUCTURAL: 1
--                                          sesión de catálogo puede estar
--                                          asignada a atletas de VARIOS
--                                          coaches a la vez — no hay un
--                                          coach_id único por fila; el número
--                                          "39×" del informe era el problema
--                                          (a), ya resuelto por
--                                          20260810100000, no el (b) que
--                                          ataca este fichero)
--   · periodizations                    → no se pidió, y no lo necesita: ya
--                                          tiene `athlete_id` como columna
--                                          propia (1 salto), su policy
--                                          `_owner` de coach hoy paga el
--                                          problema (a) — no el (b) — y
--                                          20260810100000 ya la arregla sin
--                                          denormalizar nada.
--   · reparenting intermedio            → §5.4 (periodizations.athlete_id /
--     (fuera de coach/user_id)            mesocycles.periodization_id /
--                                          microcycles.mesocycle_id — sin
--                                          camino de escritura hoy en la app;
--                                          cubierto por el job de auditoría
--                                          del §8, no por un trigger en
--                                          tiempo real)
-- ============================================================================


-- ============================================================================
-- §13  RECOMENDACIÓN — el CUÁNDO
-- ============================================================================
-- DISEÑADO Y LISTO. NO recomiendo aplicarlo ahora. Razones, en orden de peso:
--
-- 1. ESCALA: 1 coach, 15 atletas, 584 asignaciones — preproducción. Las
--    mediciones de HOY (§1) son reales y reproducibles (10×-57× según la
--    tabla), pero en términos ABSOLUTOS son 15-30ms por consulta. Eso no es
--    lo que hace que una página se sienta lenta a este volumen — la
--    diferencia entre 15ms y 0.4ms es indetectable para un humano cargando
--    `/periodization/[id]`. Donde SÍ importaba (57014, timeouts que tumbaban
--    la página entera) es el problema (a), que NO es este fichero.
--
-- 2. LA ACCIÓN DE MAYOR VALOR YA EXISTE Y NO ES ESTA: aplicar
--    `20260810100000` (escrita, autoverificada, confirmada SIN aplicar en
--    vivo hoy mismo) es más urgente, más barata y de MENOR riesgo que todo
--    este fichero junto — no añade columnas, no añade triggers, no añade una
--    dependencia nueva (pg_cron), es una reescritura de policies 1:1 con su
--    propio procedimiento de verificación ya escrito. Aplicar eso primero (y
--    ver si el problema que de verdad duele — timeouts, páginas en blanco —
--    desaparece) antes de gastar presupuesto de riesgo en esto.
--
-- 3. EL RIESGO QUE ESTE FICHERO EXISTE PARA EVITAR ES HOY TEÓRICO: no hay
--    ningún camino en la app para reasignar un atleta a otro coach
--    (verificado por grep — solo se fija `coach_id` al crear el atleta). El
--    fallo de confidencialidad que motiva todo el §5-§9 no puede ocurrir hoy
--    por la vía normal de la aplicación. Sigue siendo correcto diseñarlo
--    ahora (mejor tenerlo pensado antes de que haga falta) pero no es una
--    vulnerabilidad activa.
--
-- 4. COSTE REAL de aplicarlo: 6 tablas × 2 columnas, 4 funciones nuevas
--    (2 helpers + 2 triggers) + 1 función de cascada + 1 función de
--    auditoría, 1 extensión nueva (pg_cron, hoy apagada), 1 tabla nueva de
--    auditoría, 12 policies reescritas, 12 índices nuevos. No es gigante,
--    pero tampoco es gratis — es superficie de mantenimiento nueva a
--    perpetuidad (cada tabla que se añada a la cadena de periodización en el
--    futuro tiene que RECORDAR seguir este mismo patrón, o queda coja).
--
-- CUÁNDO SÍ aplicarlo — cualquiera de estas dos condiciones, lo que llegue
-- antes:
--   (a) El volumen crece lo bastante para que el impuesto (b) deje de ser
--       ruido: más coaches concurrentes (el informe ya señala "el coste
--       crece con nº de coaches × atletas" como la dimensión real de
--       crecimiento) o planes bastante más grandes que el de 214
--       asignaciones ya usado como referencia. Verificarlo entonces con la
--       MISMA metodología del §1 (EXPLAIN impersonado, con/sin RLS) sobre
--       datos reales de ese momento — no proyectar desde hoy.
--   (b) "Reasignar un atleta a otro coach" se convierte en un feature real
--       de la app. En ese momento el riesgo de confidencialidad deja de ser
--       teórico y el §5-§9 de este fichero deja de ser una previsión para
--       convertirse en un requisito — y en ESE momento, aplicarlo junto con
--       el feature (no antes, no como una pieza suelta sin nada que la
--       ejercite) es lo que tiene sentido.
--
-- Aplicar 20260810100000 AHORA (fuera del alcance de este fichero, pero es la
-- recomendación más honesta que puedo dar sobre el paso siguiente real).
-- ============================================================================


-- ============================================================================
-- §14  LO QUE NO SE PUDO MEDIR (explícito, no escondido en un "no aplica")
-- ============================================================================
-- Mandato del encargo: "sé explícito con lo que no pudiste medir". Inventario
-- completo, sin dorarlo:
--
--   1. strength_session_items EN CONTEXTO: 9 filas en TODA la base, 0 en el
--      plan usado como referencia (00d6cfc5) — no hay un EXPLAIN con/sin RLS
--      que mostrar para esta tabla. Su inclusión en el §1 es por ESTRUCTURA
--      (1:1 con una asignación, mismo patrón exacto que ya se optimizó en
--      workout_assignments), no por medición propia.
--
--   2. microcycle_tests: 0 filas en TODA la base — literalmente nada que
--      medir. Incluida solo por consistencia de forma con sus 3 hermanas.
--
--   3. mesocycles / microcycles DESPUÉS de que 20260810100000 se aplique: hoy
--      solo se pudo medir su estado ACTUAL (sucio, problema (a) todavía
--      presente — ~0.6ms/4 filas, ruido). No existe manera de medir su
--      impuesto de EJECUCIÓN limpio (problema (b), el que ataca este fichero)
--      sin aplicar antes esa otra migración — que este encargo prohíbe tocar.
--      La recomendación de excluirlas (§1.1) se apoya en el volumen POR
--      CONSULTA (pequeño por diseño), no en una medición directa del
--      problema (b) aislado para ellas.
--
--   4. EL RESULTADO REAL TRAS APLICAR ESTE FICHERO (§7/§10.6): todas las
--      cifras "esperadas" tras el corte (coste≈0, comparable a athletes_owner)
--      son una PROYECCIÓN POR ANALOGÍA con `athletes_owner` (0.12-0.17ms,
--      medido en el informe original) — no una medición de ESTE mecanismo en
--      ESTE esquema, porque aplicar la migración está fuera del mandato
--      ("no apliques ninguna migración"). Es una analogía razonable (mismo
--      tipo de comparación, columna uuid indexada contra auth.uid()) pero
--      sigue siendo una proyección, no un hecho medido.
--
--   5. COMPORTAMIENTO BAJO CARGA CONCURRENTE: las 4 mediciones del §1 se
--      hicieron con la base de datos ociosa (una sola conexión, sin otras
--      queries compitiendo). El argumento de "el CPU de Postgres agregado
--      importa bajo carga concurrente" (§1, párrafo final) es RAZONADO desde
--      el propio informe original (que señala nº de coaches × atletas como
--      la dimensión de crecimiento real), no medido con carga simulada — no
--      se generó tráfico concurrente artificial para este diseño.
--
--   6. EL JOB DE pg_cron FUNCIONANDO DE VERDAD: la extensión no está
--      instalada (§8) — no se pudo activar (aplicar una extensión es un
--      cambio de infraestructura, fuera del mandato de solo lectura) ni,
--      por tanto, comprobar que `cron.schedule` agenda y ejecuta
--      correctamente en este proyecto Supabase concreto. El diseño de la
--      función y la consulta SÍ se pudo verificar leyendo (no ejecutando)
--      su SQL con cuidado contra el esquema real.
--
--   7. EL TEST DE REASIGNACIÓN DEL §9: escrito y trazado a mano con cuidado
--      contra el esquema y los triggers REALES verificados en vivo
--      (columnas NOT NULL de auth.users, cuerpo real de `handle_new_user()`
--      leído con `pg_get_functiondef`, no asumido) — pero NUNCA EJECUTADO,
--      ni siquiera dentro de un begin/rollback, porque hacerlo requeriría
--      que las columnas/triggers de los §2-§6 existieran primero (aunque
--      fuera transitoriamente, dentro de la misma transacción) y el mandato
--      es no ejecutar DDL bajo ninguna circunstancia. La forma (A) descrita
--      en el §9 (envolver el fichero entero en un begin/rollback exterior)
--      es la vía recomendada para obtener esa confianza con riesgo cero,
--      pero no es algo que este diseño haya hecho por ti.
-- ============================================================================
