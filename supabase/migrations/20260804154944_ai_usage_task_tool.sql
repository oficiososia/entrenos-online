-- Desglose REAL del gasto en IA: `ai_usage.task` (+ `tool`).
--
-- El problema que resuelve: el coach abría /usage y solo veía "chat". La tabla
-- clasificaba con `kind`, un eje grosero de tres valores (chat/plan/voice),
-- mientras el código ya tenía un mapa FINO de tareas — el `AiTask` de
-- `lib/ai/model-config.ts` (chat, swim_session, week_generation,
-- workout_variation, workout_ladder, workout_parse…) — que TODOS los call
-- sites usan vía `modelFor(task)` pero que nunca llegaba al registro. Encima,
-- de ~24 llamadas al LLM del repo solo tres escribían aquí; el resto (natación,
-- escaleras, catálogo, semanas, embeddings) gastaba dinero de forma invisible.
--
-- Esta migración añade el eje que faltaba:
--
--   - `task`: la `AiTask` que originó la llamada, más `embedding` (RAG,
--     lib/knowledge/embedder.ts) y `voice_transcription` (Whisper), que
--     cuestan dinero pero no pasan por `modelFor`. Es la columna con la que
--     /usage responde "¿en qué se me va el dinero?".
--   - `tool`: nombre de la tool del copiloto cuando la llamada nació de una
--     (`generate_swim_session`, `transform_swim_workout`, `modify_workout`…).
--     Nullable a propósito: las llamadas de endpoints y acciones de servidor no
--     vienen de ninguna tool.
--
-- `kind` SE CONSERVA tal cual por compatibilidad (filas históricas y consultas
-- viejas). Pasa a ser un valor derivado de `task` en el registro nuevo, ver
-- `kindForUsageTask` en lib/ai/usage-recorder.ts.
--
-- Idempotente: `add column if not exists` + `create index if not exists` +
-- backfill acotado a `task is null`. Se puede aplicar dos veces sin efecto.
-- El código funciona ANTES de aplicarla: `recordAiUsage` detecta el 42703 y
-- reintenta el INSERT sin estas dos columnas (mismo patrón defensivo que
-- lib/periodization/assign-catalog-workouts.ts con `generated_status`).

alter table public.ai_usage
  add column if not exists task text;

alter table public.ai_usage
  add column if not exists tool text;

comment on column public.ai_usage.task is
  'Qué se estaba haciendo: la AiTask de lib/ai/model-config.ts (chat, swim_session, week_generation, workout_variation, workout_ladder, workout_parse, …) más "embedding" y "voice_transcription". Eje de desglose de /usage. NULL = fila anterior a 20260804 (se muestra como "Sin desglose (histórico)").';

comment on column public.ai_usage.tool is
  'Nombre de la tool del copiloto que originó la llamada (generate_swim_session, transform_swim_workout, modify_workout, …). NULL cuando la llamada no viene de una tool.';

comment on column public.ai_usage.kind is
  'LEGACY, eje grosero (chat/plan/voice/variation/modify/generation/embedding). Se conserva por compatibilidad; el desglose bueno es "task".';

-- `kind` dejó de ser un enum de tres valores en cuanto el registro empezó a
-- derivarlo de `task`. Si la tabla arrastra un CHECK que solo admite
-- chat/plan/voice, los INSERT nuevos fallarían en silencio (el registro de
-- coste es best-effort: se traga el error y solo deja un warning), que es
-- justo el fallo que hace invisible el gasto. Lo quitamos si existe; el
-- dominio de valores lo impone ahora el tipo AiUsageKind en TypeScript.
alter table public.ai_usage
  drop constraint if exists ai_usage_kind_check;

-- El desglose de /usage agrupa por (user_id, task) sobre una ventana de fechas.
create index if not exists ai_usage_user_task_created_idx
  on public.ai_usage (user_id, task, created_at desc);

-- Backfill CONSERVADOR: solo los `kind` cuyo origen es inequívoco porque solo
-- había un call site escribiéndolos. El resto se queda en NULL y la UI lo
-- muestra honestamente como "Sin desglose (histórico)" en vez de inventarse
-- una procedencia.
--   chat      → app/api/chat/route.ts            → task "chat"
--   voice     → app/api/voice/transcribe/route.ts → task "voice_transcription"
--   variation → lib/ai/tools.ts structureFromModel (tool generate_variation)
--   modify    → lib/ai/tools.ts structureFromModel (tool modify_workout)
update public.ai_usage
   set task = case kind
                when 'chat'      then 'chat'
                when 'voice'     then 'voice_transcription'
                when 'variation' then 'workout_variation'
                when 'modify'    then 'workout_modify'
              end,
       tool = case kind
                when 'variation' then 'generate_variation'
                when 'modify'    then 'modify_workout'
                else tool
              end
 where task is null
   and kind in ('chat', 'voice', 'variation', 'modify');
