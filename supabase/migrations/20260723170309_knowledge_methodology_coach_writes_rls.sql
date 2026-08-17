-- Escrituras de /knowledge y /metodologias bajo RLS (sin service_role en el runtime)
--
-- CONTEXTO
-- 56b327a (16-jun) sacó el service_role del runtime de la app (borró
-- lib/supabase/admin.ts) y dejó escrita la regla: "la feature funciona en prod
-- SIN SUPABASE_SERVICE_ROLE_KEY en Vercel". 3234879 (24-jun, el del RAG)
-- reintrodujo sin querer el patrón
--   createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!)
-- en las server actions de /knowledge y /metodologias. Como esa variable NO
-- existe en Vercel, el constructor recibía `undefined` y reventaba en
-- producción: "Error: supabaseKey is required." (POST /knowledge 200
-- [error/serverless]).
--
-- QUÉ FALTABA EN LA BD
-- Las tablas implicadas ya dejaban LEER a cualquier authenticated, pero NINGUNA
-- tenía policy de ESCRITURA para authenticated:
--   knowledge_documents / knowledge_chunks  (20250623120000_knowledge_base.sql)
--     select -> auth.role() = 'authenticated'   OK: lecturas ya cubiertas
--     all    -> auth.role() = 'service_role'    solo la clave de servicio escribía
--   training_methodologies / methodology_phase_guidance / methodology_zone_templates
--     (20260603150000_training_methodologies.sql)
--     select -> to authenticated using (true)   OK: lecturas ya cubiertas
--     writes -> sin policy. El comentario original decía "managed by
--               migrations, not UI", pero /metodologias las edita desde la UI
--               desde que existe esa pantalla.
-- O sea: las server actions no se saltaban la RLS por necesidad, sino porque el
-- permiso que necesitaban no estaba escrito en ninguna parte.
--
-- QUÉ HACE ESTE FICHERO
-- Escribe ese permiso que faltaba, acotado a coach/admin, EN LA RLS — no en un
-- RPC SECURITY DEFINER. Son catálogos GLOBALES que el entrenador edita desde la
-- UI: el mismo caso que workouts/workout_blocks, ya resuelto exactamente así en
-- 20260603130000_catalog_rls_coach_only_writes.sql (profiles.role = 'coach').
-- Un RPC SECURITY DEFINER aquí sería estrictamente PEOR: saltaría la RLS entera
-- para reimplementar a mano, en SQL, el chequeo de rol que la propia RLS sabe
-- hacer. El RPC de 56b327a existía por otro motivo (propiedad por atleta +
-- statement_timeout de `authenticated` cancelando un upsert masivo), y ninguno
-- de los dos aplica aquí.
--
-- El predicado vive en fn_is_coach_or_admin() (SECURITY DEFINER) en vez de un
-- EXISTS inline contra profiles, siguiendo
-- 20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql: así el
-- chequeo no arrastra la RLS de profiles dentro del plan de cada policy, y el
-- permiso no depende de que profiles deje al usuario leer su propia fila.
--
-- Roles aceptados: 'coach' y 'admin' — exactamente los dos que ya exigen las
-- server actions en TS (getCurrentProfile().role), para que la BD y la app
-- digan lo mismo y no haya un permiso más ancho por debajo.
--
-- Reaplicable: create or replace + drop policy if exists + create policy (solo
-- catálogo, sin reescritura de tabla) -> seguro de aplicar en caliente.

-- ============================================================
-- 1. Predicado de rol (SECURITY DEFINER, como fn_microcycle_managed_by_coach)
-- ============================================================
create or replace function public.fn_is_coach_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('coach', 'admin')
  );
$$;

comment on function public.fn_is_coach_or_admin() is
  'true si el usuario autenticado tiene profiles.role coach o admin. SECURITY DEFINER para no arrastrar la RLS de profiles dentro del plan de cada policy que lo use (mismo patron y motivo que fn_microcycle_managed_by_coach, ver 20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql). Espeja el guard en TS de las server actions de /knowledge y /metodologias.';

grant execute on function public.fn_is_coach_or_admin() to authenticated;


-- ============================================================
-- 2. knowledge_documents / knowledge_chunks
--    El editor de /knowledge hace INSERT (doc nuevo), UPDATE (editar),
--    DELETE (borrar doc y borrar chunks viejos al reindexar) y la ingesta de
--    libros hace el mismo ciclo. -> for all.
--    Las policies de lectura de 20250623120000 se mantienen intactas; las
--    permisivas se suman (OR), no se pisan.
-- ============================================================
drop policy if exists "knowledge_documents_write_coach" on public.knowledge_documents;
create policy "knowledge_documents_write_coach"
  on public.knowledge_documents
  for all
  to authenticated
  using (public.fn_is_coach_or_admin())
  with check (public.fn_is_coach_or_admin());

comment on policy "knowledge_documents_write_coach" on public.knowledge_documents is
  'Coach/admin gestiona (CRUD) el catalogo global de documentos del RAG desde /knowledge. Sustituye al cliente service_role que las server actions usaban para saltarse la RLS; mismo patron que workouts_write_coach (20260603130000_catalog_rls_coach_only_writes.sql).';

drop policy if exists "knowledge_chunks_write_coach" on public.knowledge_chunks;
create policy "knowledge_chunks_write_coach"
  on public.knowledge_chunks
  for all
  to authenticated
  using (public.fn_is_coach_or_admin())
  with check (public.fn_is_coach_or_admin());

comment on policy "knowledge_chunks_write_coach" on public.knowledge_chunks is
  'Coach/admin indexa y reindexa los fragmentos del RAG (insert de chunks + embeddings, delete de los viejos al re-guardar un doc). Mismo alcance que knowledge_documents_write_coach.';


-- ============================================================
-- 3. training_methodologies / methodology_phase_guidance
--    /metodologias solo UPDATEA filas existentes (el catalogo se siembra por
--    migracion). No se abre insert ni delete: menos superficie.
-- ============================================================
drop policy if exists "training_methodologies_update_coach" on public.training_methodologies;
create policy "training_methodologies_update_coach"
  on public.training_methodologies
  for update
  to authenticated
  using (public.fn_is_coach_or_admin())
  with check (public.fn_is_coach_or_admin());

comment on policy "training_methodologies_update_coach" on public.training_methodologies is
  'Coach/admin edita la identidad y las instrucciones de IA de una metodologia desde /metodologias. Solo UPDATE: el alta/baja del catalogo sigue siendo cosa de migraciones. Deroga el "no write policy for authenticated users" de 20260603150000, que era cierto antes de que existiera esa pantalla.';

drop policy if exists "methodology_phase_guidance_update_coach" on public.methodology_phase_guidance;
create policy "methodology_phase_guidance_update_coach"
  on public.methodology_phase_guidance
  for update
  to authenticated
  using (public.fn_is_coach_or_admin())
  with check (public.fn_is_coach_or_admin());

comment on policy "methodology_phase_guidance_update_coach" on public.methodology_phase_guidance is
  'Coach/admin edita el guidance por fase (foco, guia de IA, patron semanal, avisos, rango TSS, taper) desde /metodologias. Solo UPDATE, por el mismo motivo que training_methodologies_update_coach.';


-- ============================================================
-- 4. methodology_zone_templates
--    updateZoneTemplatesAction hace UPSERT (insert ... on conflict do update)
--    -> necesita policy de INSERT (with check) Y de UPDATE (using + with
--    check). Se dejan separadas en vez de un `for all` para no abrir DELETE,
--    que la UI no usa.
-- ============================================================
drop policy if exists "methodology_zone_templates_insert_coach" on public.methodology_zone_templates;
create policy "methodology_zone_templates_insert_coach"
  on public.methodology_zone_templates
  for insert
  to authenticated
  with check (public.fn_is_coach_or_admin());

comment on policy "methodology_zone_templates_insert_coach" on public.methodology_zone_templates is
  'Rama INSERT del upsert de /metodologias: crea la fila (methodology_id, phase_code, zone_code) cuando esa combinacion aun no existe.';

drop policy if exists "methodology_zone_templates_update_coach" on public.methodology_zone_templates;
create policy "methodology_zone_templates_update_coach"
  on public.methodology_zone_templates
  for update
  to authenticated
  using (public.fn_is_coach_or_admin())
  with check (public.fn_is_coach_or_admin());

comment on policy "methodology_zone_templates_update_coach" on public.methodology_zone_templates is
  'Rama ON CONFLICT DO UPDATE del upsert de /metodologias: ajusta el target_pct de una zona ya existente. No se abre DELETE: la UI nunca borra filas de zona.';


-- ============================================================
-- 5. GRANTs de tabla
--    Supabase ya concede ALL a `authenticated` sobre las tablas de public por
--    default privileges, asi que esto normalmente es un no-op. Se explicita
--    para que el fichero se baste solo y no dependa de esa configuracion: la
--    RLS no sirve de nada si falta el GRANT por debajo (y al reves, el GRANT no
--    abre nada que las policies de arriba no permitan fila a fila).
-- ============================================================
grant insert, update, delete on public.knowledge_documents to authenticated;
grant insert, update, delete on public.knowledge_chunks to authenticated;
grant update on public.training_methodologies to authenticated;
grant update on public.methodology_phase_guidance to authenticated;
grant insert, update on public.methodology_zone_templates to authenticated;
