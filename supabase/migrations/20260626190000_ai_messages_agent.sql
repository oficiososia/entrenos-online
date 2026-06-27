-- Firma de agente por mensaje: permite que un mismo hilo tenga respuestas de
-- varios agentes especializados (orquestador → subagentes con nombre) y que la
-- etiqueta sobreviva al recargar la conversación.
alter table public.ai_messages
  add column if not exists agent_id text,
  add column if not exists agent_name text;

comment on column public.ai_messages.agent_id is
  'Id del agente que generó el mensaje (biblioteca|natacion|planificacion). Null en mensajes antiguos o de usuario.';
comment on column public.ai_messages.agent_name is
  'Nombre legible del agente que generó el mensaje (para mostrar en el hilo).';
