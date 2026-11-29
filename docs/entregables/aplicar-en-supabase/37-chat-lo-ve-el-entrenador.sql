-- =============================================================================
-- 20261129130000 · «PREGÚNTALE A TU CARRERA»: EL ENTRENADOR LEE EL HILO DE SU
-- ATLETA y LA MARCA DE LO QUE REDACTA LA IA (29-nov-2026).
--
-- SIN APLICAR. SOLO CREA Y REEMPLAZA (ni un `drop` ni un `delete`, tampoco
-- dentro de funciones; el `alter table … add column if not exists` solo
-- añade): vale por el MCP de Supabase. Se puede pegar dos veces. VA DESPUÉS
-- DE LA 27 (20261128120000_chat_carrera.sql, la tabla) y de la de
-- consentimientos (20261110100000, ya en producción). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/37-chat-lo-ve-el-entrenador.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-chat-lo-ve-el-entrenador.test.ts.
--
-- POR QUÉ (decisión P-2 del dueño, 29-nov; validación legal sin abogado:
-- docs/legal/preparar-carrera/VALIDACION-DATOS.md §5, §7 y §9):
--   · el entrenador es el RESPONSABLE: leer el hilo no es una cesión. La base
--     es la relación de entrenamiento (RGPD art. 6.1.b), pero hay que
--     INFORMAR ANTES (arts. 5.1.a, 13.1.e y 13.3): con el diseño P5 el atleta
--     pudo escribir creyendo que solo lo leía la IA;
--   · así que el entrenador solo ve los mensajes POSTERIORES a que ESE atleta
--     aceptara la política nueva (la versión de términos y privacidad
--     `terminos-2026-11-29.1`, que añade «Preparar la carrera» y que el
--     entrenador puede leer el chat; Nexo se la pide al entrar). Lo anterior
--     sigue siendo solo del atleta y caduca a los 30 días (purga de la 27b).
--     Es más estricto que «desde la fecha de la versión»: cuenta cuándo lo
--     supo cada uno, no cuándo se publicó;
--   · RIA art. 50.2 (texto sintético marcado de forma legible por máquina):
--     cada fila dice si la redactó una IA.
--
-- QUÉ CREA
--   1. `chat_carrera_mensajes.generado_por_ia` (boolean, GENERADA y guardada):
--      true solo en una respuesta del asistente con modelo y sin rechazo, es
--      decir, el texto que escribió Claude y pasó el validador. Las de reglas
--      (`sin_ia`), la de salud (`salud`) y «eso no lo tengo» (cualquier
--      rechazo) son textos fijos o copiados del informe: false. Es la misma
--      regla que `redactadaPorIa` (chat-modelo.ts de Nexo) mira en el texto.
--      Columna generada a propósito: ninguna RPC cambia y nadie la puede
--      escribir mal.
--   2. La policy `chat_carrera_mensajes_entrenador_select`: el entrenador LEE
--      los mensajes de sus atletas (`fn_mis_atletas_gestionados_ids`, la misma
--      que `informes_carrera_coach_select`) cuyo `created_at` es igual o
--      posterior a una aceptación de `terminos` con versión
--      >= 'terminos-2026-11-29.1' de ESA ficha (`consentimientos`, sin
--      bloquear; el EXISTS va con la RLS del entrenador, que ya lee los
--      consentimientos de sus atletas). Solo lectura: sigue sin haber
--      policies de escritura.
--   3. El comentario de la tabla, al día.
--
-- LO QUE NO CAMBIA: lo que corta la puerta de salud ya no se guarda (Nexo
-- guarda «[pregunta de salud]» en su lugar, chat-turno.ts), así que el
-- entrenador nunca ve ese texto. Sin avisos por mensaje: lo lee cuando entra
-- al expediente (pestaña «Chat»).
--
-- QUÉ PASA SIN APLICARLA: el entrenador no ve nada (la pestaña «Chat» dice
-- que falta activarlo) y Nexo sigue igual.
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): quitar
-- la policy `chat_carrera_mensajes_entrenador_select` y la columna
-- `generado_por_ia`.
-- =============================================================================

begin;

-- ── 1. La marca de la IA ────────────────────────────────────────────────────

alter table public.chat_carrera_mensajes
  add column if not exists generado_por_ia boolean
  generated always as (rol = 'asistente' and modelo is not null and rechazo is null) stored;

comment on column public.chat_carrera_mensajes.generado_por_ia is
  'RIA art. 50.2: true = texto redactado por una IA (Claude, Anthropic) que pasó el validador. Generada: asistente con modelo y sin rechazo. Las respuestas por reglas, la de salud y «eso no lo tengo», false.';

-- ── 2. El entrenador lee lo posterior a que su atleta lo supiera ────────────

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'chat_carrera_mensajes'
                  and policyname = 'chat_carrera_mensajes_entrenador_select') then
    create policy chat_carrera_mensajes_entrenador_select on public.chat_carrera_mensajes
      for select to authenticated
      using (
        athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])
        and exists (
          select 1 from public.consentimientos c
           where c.athlete_id = chat_carrera_mensajes.athlete_id
             and c.tipo = 'terminos'
             and c.otorgado
             and c.bloqueada_en is null
             and c.version >= 'terminos-2026-11-29.1'
             and c.en <= chat_carrera_mensajes.created_at
        )
      );
  end if;
end $$;

-- ── 3. El comentario ────────────────────────────────────────────────────────

comment on table public.chat_carrera_mensajes is
  '«Pregúntale a tu carrera» (Nexo): preguntas del atleta y respuestas del asistente sobre UN informe suyo, con citas, herramientas, modelo, coste y la marca de IA (generado_por_ia). Lee: el atleta los suyos; su entrenador, los posteriores a que el atleta aceptara terminos-2026-11-29.1 (decisión P-2). Escribe: solo chat_carrera_preguntar (sesión) y chat_carrera_responder (secreto). Una pregunta de salud se guarda como «[pregunta de salud]». Se borra con el informe y a los 30 días (chat_carrera_purgar, lib/rgpd/plazos.ts).';

commit;
