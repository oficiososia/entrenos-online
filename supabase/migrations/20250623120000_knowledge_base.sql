-- Enable pgvector extension
create extension if not exists vector;

-- Source documents table
create table if not exists knowledge_documents (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  category    text not null,
  description text,
  source      text,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

-- Chunks table with vector embedding
create table if not exists knowledge_chunks (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid references knowledge_documents(id) on delete cascade,
  chunk_index  int not null,
  content      text not null,
  heading      text,
  embedding    vector(1536),
  metadata     jsonb default '{}',
  created_at   timestamptz default now()
);

-- HNSW index for fast approximate cosine similarity search
create index if not exists knowledge_chunks_embedding_idx
  on knowledge_chunks
  using hnsw (embedding vector_cosine_ops)
  with (m = 16, ef_construction = 64);

-- RPC function for semantic search
create or replace function match_knowledge_chunks(
  query_embedding vector(1536),
  match_threshold float default 0.7,
  match_count     int default 5,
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

-- RLS
alter table knowledge_documents enable row level security;
alter table knowledge_chunks enable row level security;

create policy "Authenticated read knowledge_documents"
  on knowledge_documents for select
  using (auth.role() = 'authenticated');

create policy "Authenticated read knowledge_chunks"
  on knowledge_chunks for select
  using (auth.role() = 'authenticated');

create policy "Service role manage knowledge_documents"
  on knowledge_documents for all
  using (auth.role() = 'service_role');

create policy "Service role manage knowledge_chunks"
  on knowledge_chunks for all
  using (auth.role() = 'service_role');
