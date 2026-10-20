-- =============================================================================
-- EL CONOCIMIENTO DEL ENTRENADOR SOLO LO LEEN ENTRENADORES (19-oct-2026)
-- =============================================================================
--
-- POR QUÉ: `knowledge_documents` y `knowledge_chunks` se leían con
-- `auth.role() = 'authenticated'` (20250623120000_knowledge_base.sql). Las dos
-- apps (entrenador y atleta) comparten base, así que cualquier ATLETA con sesión
-- podía leer por la API todo el conocimiento —metodologías, documentos,
-- reglamentos—, aunque ninguna pantalla suya lo enseñara. Lo destapó el diseño
-- de reglamentos (docs/specs/reglamentos-carrera/propuesta.md) y se comprobó en
-- producción el 19-oct con `pg_policies`.
--
-- QUÉ HACE: la lectura pasa a `fn_is_coach_or_admin()`, la misma guarda que ya
-- tiene la escritura (`knowledge_*_write_coach`). `match_knowledge_chunks` es
-- SECURITY INVOKER (comprobado el 19-oct), así que hereda esta política y el
-- atleta deja de obtener fragmentos por la búsqueda también. El service_role
-- sigue igual.
--
-- QUIÉN LO NOTA: nadie que deba. La app del atleta no lee estas tablas (solo
-- aparecen en sus tipos generados); en la del entrenador las leen el copiloto,
-- los generadores y /knowledge, siempre con sesión de entrenador.
--
-- NO TOCA: que cualquier entrenador pueda editar el documento de otro
-- (`knowledge_documents_write_coach`); queda anotado en docs/PENDIENTES.md.
--
-- APLICADA el 19/20-oct-2026 por el MCP. Se escribe con `alter policy` (renombra
-- y cambia la condición de la política existente) y no con drop + create: el MCP
-- de Supabase rechaza cualquier `drop`.
--
-- VUELTA ATRÁS:
--   drop policy if exists knowledge_documents_read_coach on public.knowledge_documents;
--   drop policy if exists knowledge_chunks_read_coach on public.knowledge_chunks;
--   create policy "Authenticated read knowledge_documents" on public.knowledge_documents
--     for select using ((select auth.role()) = 'authenticated');
--   create policy "Authenticated read knowledge_chunks" on public.knowledge_chunks
--     for select using ((select auth.role()) = 'authenticated');
-- =============================================================================

alter policy "Authenticated read knowledge_documents" on public.knowledge_documents
  rename to knowledge_documents_read_coach;
alter policy knowledge_documents_read_coach on public.knowledge_documents
  to authenticated
  using (public.fn_is_coach_or_admin());

alter policy "Authenticated read knowledge_chunks" on public.knowledge_chunks
  rename to knowledge_chunks_read_coach;
alter policy knowledge_chunks_read_coach on public.knowledge_chunks
  to authenticated
  using (public.fn_is_coach_or_admin());
