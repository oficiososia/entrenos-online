-- Superficie de la conversación: distingue a qué copiloto pertenece cada hilo
-- (chat general, biblioteca, planificación). Antes la biblioteca y la
-- planificación se distinguían SOLO por un título fijo/prefijado, lo que impedía
-- (a) tener varios hilos de biblioteca por usuario y (b) auto-titular el hilo
-- desde el primer mensaje (el título estaba "ocupado" por el discriminador).
--
-- Con esta columna el título queda libre para el contenido y el scope se filtra
-- por `surface`. Idempotente: se puede reaplicar sin efectos.
alter table public.ai_conversations
  add column if not exists surface text not null default 'chat';

comment on column public.ai_conversations.surface is
  'Superficie que posee el hilo: chat (general) | library (copiloto de biblioteca) | planning (copiloto de planificación). Permite listar los hilos de una superficie sin mezclar con las demás.';

-- Backfill de filas existentes creadas antes de la columna:
--  · Biblioteca: título canónico antiguo "Copiloto de biblioteca".
--  · Planificación: títulos con prefijo "Copiloto · ".
-- El resto se queda como 'chat' (default). Idempotente.
update public.ai_conversations
  set surface = 'library'
  where surface = 'chat' and title = 'Copiloto de biblioteca';

update public.ai_conversations
  set surface = 'planning'
  where surface = 'chat' and title like 'Copiloto · %';

-- Índice para listar/contar rápido los hilos de una superficie por usuario.
create index if not exists ai_conversations_user_surface_idx
  on public.ai_conversations(user_id, surface, updated_at desc);
