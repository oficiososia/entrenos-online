-- Aislamiento de deporte en el RAG.
-- Motivación: el motor de búsqueda no debe mezclar doctrina de deportes
-- distintos (triatlón, running, ciclismo, natación, duatlón) cuando el coach
-- busca información de planificación para un atleta con un deporte activo
-- concreto.
--
-- Principio de dos tipos de conocimiento:
--   TRANSVERSAL (fisiología pura: zonas, material técnico, escaleras,
--   objetivos, metodologías)
--     → sport_code = NULL → siempre disponible para cualquier búsqueda.
--   ESPECÍFICO de deporte (doctrina, reglas, materiales, fases concretas de
--   un deporte en particular)
--     → sport_code = '<codigo>' → SOLO se recupera cuando ese deporte
--       está activo.
--
-- La búsqueda devuelve chunks WHERE sport_code IS NULL
--   OR sport_code = <deporte activo del atleta>.
-- NUNCA devuelve chunks de OTROS deportes.

-- 1. Añadir columna sport_code a knowledge_documents.
--    nullable = transversal (la gran mayoría de los docs existentes).
alter table knowledge_documents
  add column if not exists sport_code text;

-- 2. Reemplazar match_knowledge_chunks con versión que acepta filter_sport.
--    Mantiene: threshold default 0.35, count 6, filter_category,
--              filter_methodology, similarity, order, limit.
--    Añade: filter_sport (null = no filtrar por deporte, es decir devuelve
--           tanto transversales como el específico del deporte activo).
create or replace function match_knowledge_chunks(
  query_embedding    vector(1536),
  match_threshold    float   default 0.35,
  match_count        int     default 6,
  filter_category    text    default null,
  filter_methodology text    default null,
  filter_sport       text    default null
)
returns table (
  id                uuid,
  document_id       uuid,
  content           text,
  heading           text,
  category          text,
  methodology_code  text,
  sport_code        text,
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
    kd.sport_code,
    1 - (kc.embedding <=> query_embedding) as similarity
  from knowledge_chunks kc
  join knowledge_documents kd on kd.id = kc.document_id
  where
    (filter_category is null or kd.category = filter_category)
    -- Aislamiento estricto de metodología: el conocimiento agnóstico
    -- (methodology_code IS NULL) siempre está disponible; la doctrina de una
    -- metodología SOLO aflora cuando se pasa filter_methodology con su código.
    -- Sin metodología activa → solo agnóstico (cero mezcla por defecto).
    and (
      kd.methodology_code is null
      or kd.methodology_code = filter_methodology
    )
    -- Aislamiento estricto de deporte: el conocimiento transversal
    -- (sport_code IS NULL) siempre está disponible; la doctrina de un deporte
    -- SOLO aflora cuando se pasa filter_sport con su código. Sin deporte
    -- activo → solo transversal (cero mezcla de deportes por defecto).
    and (
      kd.sport_code is null
      or kd.sport_code = filter_sport
    )
    and 1 - (kc.embedding <=> query_embedding) > match_threshold
  order by kc.embedding <=> query_embedding
  limit match_count;
$$;
