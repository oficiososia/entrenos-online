-- FIX: el RAG del agente fallaba en runtime con PGRST203
-- ("Could not choose the best candidate function between ...").
--
-- Causa: las migraciones de scope (metodología y deporte) usaron
-- `create or replace function match_knowledge_chunks(...)` pero con DISTINTO
-- número de parámetros (4 → 5 → 6). `create or replace` solo reemplaza la
-- función con la MISMA firma, así que en vez de reemplazar quedaron TRES
-- overloads coexistiendo:
--   match_knowledge_chunks(vector, float, int, text)                       -- solo category
--   match_knowledge_chunks(vector, float, int, text, text)                 -- + methodology
--   match_knowledge_chunks(vector, float, int, text, text, text)           -- + sport  (CANÓNICA)
--
-- PostgREST no sabe elegir entre overloads cuando una llamada encaja con
-- varias (los parámetros extra tienen DEFAULT), así que devuelve PGRST203 y
-- search_knowledge cae al catch ("Continúa con tu mejor criterio"). El RAG
-- quedaba efectivamente muerto para el agente.
--
-- Solución: eliminar los dos overloads antiguos y dejar SOLO la versión
-- canónica de 6 parámetros (la que lib/knowledge/search.ts ya invoca con los
-- tres filtros). No se recrea nada: la firma de 6 parámetros sigue intacta
-- (definida en 20260625100000_knowledge_sport_scope.sql).

drop function if exists match_knowledge_chunks(
  vector(1536), float, int, text
);

drop function if exists match_knowledge_chunks(
  vector(1536), float, int, text, text
);

-- Verificación esperada tras aplicar:
--   select count(*) from pg_proc where proname = 'match_knowledge_chunks';  -- => 1
