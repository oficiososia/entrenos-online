-- Citas verificables (RAG) por mensaje: cuando una respuesta del copiloto se
-- apoya en la biblioteca, guardamos las fuentes (documento + heading + frase
-- verbatim + deep link) para poder pintarlas bajo el mensaje y que sobrevivan
-- al recargar la conversación.
alter table public.ai_messages
  add column if not exists citations jsonb null;

comment on column public.ai_messages.citations is
  'Citas RAG que respaldan la respuesta (Citation[] de lib/knowledge/citation). Null cuando la respuesta no se apoya en la biblioteca.';
