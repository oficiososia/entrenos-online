-- =============================================================================
-- 20261128130000 · «PREGÚNTALE A TU CARRERA» — LA PARTE QUE SE PEGA A MANO
-- (28-nov-2026)
--
-- SIN APLICAR. LA PEGA EL DUEÑO en el SQL Editor (el MCP de Supabase rechaza
-- `delete`, también dentro de funciones). Idempotente: se puede pegar dos
-- veces. Va DESPUÉS de 20261128120000_chat_carrera.sql (usa su tabla).
-- Copia idéntica: docs/entregables/aplicar-en-supabase/27b-chat-carrera-a-mano.sql.
-- Probada en PGlite junto a la primera: lib/preparacion-carrera/migracion-chat-carrera.test.ts.
--
-- QUÉ HACE
--   `chat_carrera_purgar(secreto, antes_de)`: el CRON RGPD (secreto
--   `rgpd_purga`, ya registrado; lib/rgpd/purga-chat-carrera.ts, en la misma
--   pasada que `preparar_carrera_purgar`) borra las preguntas y respuestas del
--   chat escritas antes del corte, que es `DIAS_CHAT_CARRERA` (30) días
--   (lib/rgpd/plazos.ts; decisión P1 del dueño). Un corte de menos de 7 días
--   atrás se rechaza: un fallo del reloj o del código no borra de más. Las de
--   un informe borrado ya se fueron con él (cascada).
--
-- SIN ELLA: el chat funciona igual, pero nada borra las conversaciones a los
-- 30 días (solo se van con su informe, 30 días después de la carrera) y el cron
-- RGPD registra «sin activar» para el chat.
--
-- CÓMO REVERTIR: quitar la función `chat_carrera_purgar`.
-- =============================================================================

begin;

create or replace function public.chat_carrera_purgar(p_secret text, p_antes_de timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mensajes integer;
begin
  perform private.assert_webhook_secret('rgpd_purga', p_secret);
  if p_antes_de is null or p_antes_de > now() - interval '7 days' then
    raise exception 'chat_carrera_purgar: corte fuera de rango' using errcode = '22023';
  end if;

  delete from public.chat_carrera_mensajes m where m.created_at < p_antes_de;
  get diagnostics v_mensajes = row_count;

  return jsonb_build_object('mensajes', v_mensajes);
end $$;

comment on function public.chat_carrera_purgar(text, timestamptz) is
  'Cron RGPD (secreto rgpd_purga): borra las preguntas y respuestas de «Pregúntale a tu carrera» de antes del corte (30 días, lib/rgpd/plazos.ts DIAS_CHAT_CARRERA).';

revoke all on function public.chat_carrera_purgar(text, timestamptz) from public, authenticated;
grant execute on function public.chat_carrera_purgar(text, timestamptz) to anon, service_role;

commit;
