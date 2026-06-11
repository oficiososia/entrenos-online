-- workout_blocks.progression_rules — reglas de progresión semanal por nivel.
--
-- Hasta ahora el JSON con las reglas se incrustaba "hackily" en
-- workout_sessions.notes con un marcador `[progression_rules:{...}]`. Esta
-- migración añade la columna de primera clase en `workout_blocks`, que es
-- donde semánticamente pertenece: cada block del catálogo describe (a)
-- una estructura base y (b) cómo escalar esa estructura por nivel y semana.
--
-- Forma del JSON (validada estrictamente en el servidor por `ProgressionRules`
-- en lib/library/block-resolver.ts). El CHECK aquí es deliberadamente
-- permisivo: solo verifica que existan las claves de primer nivel
-- `dimension`, `by_level`, `weeks`, para no rechazar variantes válidas que
-- la app sí acepta (`deload_week` y `deload_pct` son opcionales en la práctica
-- — el resolver tiene defaults).
--
-- Indexa además los blocks que YA tienen reglas, particionado por
-- (zone_id, discipline_id). Esa combinación es el predicado del paso RAG
-- (`findSimilarBlocks` en lib/library/find-similar-blocks.ts) que recupera
-- 2-3 ejemplos few-shot para que el LLM proponga reglas en blocks nuevos.

alter table public.workout_blocks
  add column progression_rules jsonb;

comment on column public.workout_blocks.progression_rules is
  'Reglas de progresión semanal por nivel del atleta. JSON con forma '
  '{ weeks, deload_week, deload_pct, dimension, by_level: { N1..N10: {base, increment} } }. '
  'NULL = sin progresión (el block se aplica tal cual cada semana). '
  'Validación estricta en lib/library/block-resolver.ts (tipo ProgressionRules).';

-- CHECK lenient — solo estructura de primer nivel. La validación fina ocurre
-- en la app antes de escribir. `jsonb_typeof` evita rechazar NULL.
alter table public.workout_blocks
  add constraint workout_blocks_progression_rules_shape_chk
  check (
    progression_rules is null
    or (
      jsonb_typeof(progression_rules) = 'object'
      and progression_rules ? 'dimension'
      and progression_rules ? 'by_level'
      and progression_rules ? 'weeks'
    )
  );

-- Índice parcial: el RAG retrieval filtra siempre por
-- progression_rules IS NOT NULL + same discipline + (same zone OR shared tag).
-- Mantenerlo parcial mantiene el tamaño bajo y acelera el WHERE.
create index if not exists idx_workout_blocks_with_progression
  on public.workout_blocks (zone_id, discipline_id)
  where progression_rules is not null;
