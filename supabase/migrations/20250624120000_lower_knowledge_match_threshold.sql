-- Lower default match_threshold in match_knowledge_chunks from 0.7 to 0.35
-- Motivation: text-embedding-3-small in Spanish triathlon methodology docs
-- produces cosine similarities in the 0.35-0.70 range; the old 0.7 default
-- blocked all but the strongest matches (observed in eval: 5/8 queries missed).
-- Threshold 0.35 recovers all tested queries while preserving result quality.
-- NOTE: the application layer (lib/knowledge/search.ts) always passes an
-- explicit threshold, so this only affects direct RPC calls without override.

create or replace function match_knowledge_chunks(
  query_embedding vector(1536),
  match_threshold float default 0.35,
  match_count     int default 6,
  filter_category text default null
)
returns table (
  id          uuid,
  document_id uuid,
  content     text,
  heading     text,
  category    text,
  similarity  float
)
language sql stable as $$
  select
    kc.id,
    kc.document_id,
    kc.content,
    kc.heading,
    kd.category,
    1 - (kc.embedding <=> query_embedding) as similarity
  from knowledge_chunks kc
  join knowledge_documents kd on kd.id = kc.document_id
  where
    (filter_category is null or kd.category = filter_category)
    and 1 - (kc.embedding <=> query_embedding) > match_threshold
  order by kc.embedding <=> query_embedding
  limit match_count;
$$;
