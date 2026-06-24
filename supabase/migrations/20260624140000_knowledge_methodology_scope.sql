-- Aislamiento de metodologías en el RAG.
-- Motivación: el motor de búsqueda no debe mezclar doctrina de metodologías
-- distintas (polarizado, piramidal, Friel, etc.) cuando el coach busca
-- información de planificación para un atleta con metodología activa concreta.
--
-- Principio de dos tipos de conocimiento:
--   AGNÓSTICO (fisiología pura: zonas, material técnico, escaleras, objetivos)
--     → methodology_code = NULL → siempre disponible para cualquier búsqueda.
--   ESPECÍFICO de metodología (reglas de fases/zonas/carga/taper de una
--   metodología concreta)
--     → methodology_code = '<codigo>' → SOLO se recupera cuando esa metodología
--       está activa.
--
-- La búsqueda devuelve chunks WHERE methodology_code IS NULL
--   OR methodology_code = <metodología activa del atleta>.
-- NUNCA devuelve chunks de OTRAS metodologías.

-- 1. Añadir columna methodology_code a knowledge_documents.
--    nullable = agnóstico (la gran mayoría de los docs existentes).
alter table knowledge_documents
  add column if not exists methodology_code text;

-- 2. Reemplazar match_knowledge_chunks con versión que acepta filter_methodology.
--    Mantiene: threshold default 0.35, count 6, filter_category, similarity, order, limit.
--    Añade: filter_methodology (null = no filtrar por metodología, es decir devuelve
--           tanto agnósticos como el específico de la metodología activa).
create or replace function match_knowledge_chunks(
  query_embedding    vector(1536),
  match_threshold    float   default 0.35,
  match_count        int     default 6,
  filter_category    text    default null,
  filter_methodology text    default null
)
returns table (
  id                uuid,
  document_id       uuid,
  content           text,
  heading           text,
  category          text,
  methodology_code  text,
  similarity        float
)
language sql stable as $$
  select
    kc.id,
    kc.document_id,
    kc.content,
    kc.heading,
    kd.category,
    kd.methodology_code,
    1 - (kc.embedding <=> query_embedding) as similarity
  from knowledge_chunks kc
  join knowledge_documents kd on kd.id = kc.document_id
  where
    (filter_category is null or kd.category = filter_category)
    -- Aislamiento estricto: el conocimiento agnóstico (methodology_code IS NULL)
    -- siempre está disponible; la doctrina de una metodología SOLO aflora cuando
    -- se pasa filter_methodology con su código. Sin metodología activa → solo
    -- agnóstico (cero mezcla de metodologías por defecto).
    and (
      kd.methodology_code is null
      or kd.methodology_code = filter_methodology
    )
    and 1 - (kc.embedding <=> query_embedding) > match_threshold
  order by kc.embedding <=> query_embedding
  limit match_count;
$$;
