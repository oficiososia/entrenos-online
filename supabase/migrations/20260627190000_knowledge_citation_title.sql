-- Título del documento padre en el RAG (para construir citas clicables).
-- Motivación: para pintar una cita verificable (frase verbatim + título de la
-- fuente + deep link) el front necesita el TÍTULO del documento del que sale
-- cada chunk, no solo su id. Hasta ahora match_knowledge_chunks devolvía
-- document_id pero no el title, así que la cita no podía mostrar el nombre de
-- la fuente sin una segunda consulta.
--
-- Cambio puramente ADITIVO: añade UNA columna devuelta `document_title` =
-- knowledge_documents.title del documento padre. Mismos parámetros, mismos
-- defaults, mismo order-by, mismos filtros y mismas demás columnas que la
-- versión anterior (ver 20260625100000_knowledge_sport_scope.sql).

-- DROP + CREATE: añadir document_title cambia el RETURNS TABLE, y
-- `create or replace` no puede cambiar el tipo de retorno de una función
-- existente ("cannot change return type"). Por eso la dropeamos primero.
drop function if exists public.match_knowledge_chunks(vector, double precision, integer, text, text, text);

create function match_knowledge_chunks(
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
  similarity        float,
  document_title    text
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
    1 - (kc.embedding <=> query_embedding) as similarity,
    kd.title as document_title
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
