-- Vigencia del documento normativo: EDICIÓN + FECHA DE ENTRADA EN VIGOR.
--
-- Motivación (diagnóstico verificado antes de tocar nada): knowledge_documents
-- no tiene ninguna columna de vigencia. created_at es CUÁNDO SE INGIRIÓ el
-- documento, no desde cuándo RIGE su contenido -- son cosas distintas y hoy se
-- confunden. Para un reglamento deportivo (sanciones por bloqueo, neopreno,
-- drafting...) citar una edición caducada con la misma autoridad que la
-- vigente puede llevar a sancionar mal a un atleta.
--
-- DOS COLUMNAS, no una fecha libre en `description`:
--   edition      text -- la etiqueta que reconoce un humano ("Edición 2026",
--                 "Competition Rules 2026", "v3.2"). Comparar ediciones es
--                 tarea del coach leyendo, no de una consulta SQL -- por eso
--                 es texto libre y no un entero de versión.
--   effective_on date -- la fecha desde la que el CONTENIDO rige. OJO: NO es
--                 "la fecha que trae el documento". Verificado con los dos
--                 reglamentos reales de esta ingesta antes de nombrar la
--                 columna:
--                   · FETRI 2026: la portada dice "Autorizada CSD junio de
--                     2026", el CSD lo ratifica el 18/06/2026, pero la
--                     circular que lo distribuye es del 22/07/2026 -- tres
--                     fechas candidatas, ninguna es literalmente "la fecha
--                     del PDF".
--                   · World Triathlon 2026: el PIE DE PÁGINA dice "13
--                     December 2025", pero la propia portada declara
--                     enmiendas incorporadas "as of 31st March and 29th
--                     April 2026". La fecha del pie de página -- la que uno
--                     mira primero -- ENGAÑA por cinco meses: el contenido
--                     real es de abril.
--                 effective_on debe llevar SIEMPRE la fecha hasta la que el
--                 CONTENIDO está actualizado (la de la última enmienda
--                 reflejada), nunca la fecha de impresión/pie de página si
--                 difiere -- así lo advierte también el formulario de
--                 ingesta (editor-client.tsx / import-book-dialog.tsx).
--
-- Ambas NULLABLE a propósito: no rompen los 16 documentos existentes (ninguno
-- es un reglamento con edición datada) y permiten ingerir sin este dato si
-- aún no se conoce, sin bloquear el resto del flujo.
--
-- Cambio ADITIVO en match_knowledge_chunks (mismo patrón que
-- 20260627190000_knowledge_citation_title.sql para document_title): añade
-- document_edition y document_effective_on para que la CITA pueda decir de
-- qué edición habla, no solo de qué documento. DROP + CREATE porque
-- `create or replace` no admite cambiar el RETURNS TABLE de una función
-- existente. Firma de entrada (6 parámetros) verificada en vivo contra
-- pg_proc antes de escribir este DROP -- no se asume desde el historial de
-- migraciones.

alter table knowledge_documents
  add column if not exists edition text;

alter table knowledge_documents
  add column if not exists effective_on date;

comment on column public.knowledge_documents.edition is
  'Etiqueta de edicion/version que reconoce un humano ("Edicion 2026", "Competition Rules 2026", "v3.2"). Texto libre a proposito: comparar ediciones es lectura del coach, no una clave que el motor interprete. NULL = sin dato (documentos no normativos, o normativos aun sin catalogar).';

comment on column public.knowledge_documents.effective_on is
  'Fecha desde la que el CONTENIDO de este documento esta en vigor -- NO la fecha de impresion ni la del pie de pagina del PDF, que puede diferir (verificado: World Triathlon 2026 trae "13 December 2025" en el pie pero declara enmiendas incorporadas "as of... 29th April 2026" en portada; FETRI 2026 tiene tres fechas candidatas -- ratificacion CSD, circular de distribucion, portada -- y ninguna es "la fecha del PDF"). Usar la fecha hasta la que el contenido esta actualizado, no la de impresion. NULL = sin dato.';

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
  id                     uuid,
  document_id            uuid,
  content                text,
  heading                text,
  category               text,
  methodology_code       text,
  sport_code             text,
  similarity             float,
  document_title         text,
  document_edition       text,
  document_effective_on  date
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
    kd.title as document_title,
    kd.edition as document_edition,
    kd.effective_on as document_effective_on
  from knowledge_chunks kc
  join knowledge_documents kd on kd.id = kc.document_id
  where
    (filter_category is null or kd.category = filter_category)
    -- Aislamiento estricto de metodología: el conocimiento agnóstico
    -- (methodology_code IS NULL) siempre está disponible; la doctrina de una
    -- metodología SOLO aflora cuando se pasa filter_methodology con su código.
    and (
      kd.methodology_code is null
      or kd.methodology_code = filter_methodology
    )
    -- Aislamiento estricto de deporte: el conocimiento transversal
    -- (sport_code IS NULL) siempre está disponible; la doctrina de un deporte
    -- SOLO aflora cuando se pasa filter_sport con su código.
    and (
      kd.sport_code is null
      or kd.sport_code = filter_sport
    )
    and 1 - (kc.embedding <=> query_embedding) > match_threshold
  order by kc.embedding <=> query_embedding
  limit match_count;
$$;
