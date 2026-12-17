-- ============================================================================
-- PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql
--
-- LA RETROALIMENTACIÓN DEL ENTRENADOR, FASE 1 (diseño:
-- docs/ia/retroalimentacion-fase1.md). SIN APLICAR: la aplica el dueño. Al
-- aplicarla se renombra con su sello (AAAAMMDDhhmmss_retroalimentacion_fase1.sql)
-- y se regeneran lib/database.types.ts y docs/bd/.
--
-- UNA tabla, `decisiones_del_entrenador`: por cada propuesta que se le enseña
-- (de la IA o, si el dueño lo decide, del sugeridor por reglas), qué hizo él:
-- la aceptó tal cual, la editó antes de guardarla (con la diferencia
-- estructurada), la descartó (con motivo opcional) o la deshizo.
--
-- Lo que NO está aquí, a propósito (UN concepto, UN sitio):
--   · el coste, el modelo servido y los tokens: siguen en `ai_usage`; se casan
--     por `llamada_id` (= ai_usage.metadata->>'llamada_id', sin migrar ai_usage).
--   · las propuestas de «Preparar carrera» (`informes_carrera_versiones`:
--     entradas_ia → final, aprobada/descartada) y el veredicto del resumen
--     histórico (`corpus_temporadas.veredicto`): ya guardan la decisión; el
--     exportador del banco las lee con un adaptador, no se copian aquí.
--
-- Salud: lo que viaje de salud va SOLO bajo entrada->'salud' y solo si el
-- atleta tenía el consentimiento `ia_salud` al capturar (`con_salud`). El cron
-- RGPD lo quita si el consentimiento ya no está vigente.
-- ============================================================================

begin;

create table public.decisiones_del_entrenador (
  id              uuid primary key default gen_random_uuid(),
  coach_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- De quién es la propuesta. Los dos nulos = una propuesta de biblioteca
  -- sin atleta (Pide un entreno desde el catálogo, el copiloto de biblioteca).
  athlete_id      uuid references public.athletes(id) on delete cascade,
  grupo_id        uuid references public.athlete_groups(id) on delete cascade,

  -- DÓNDE se propuso: la clave del censo (docs/ia/retroalimentacion-fase1.md §1).
  -- Un punto nuevo = ampliar este CHECK en su migración.
  punto           text not null check (punto in (
                    'pedido_entreno',          -- «Pide un entreno»
                    'revision_semana',         -- «Revisar con IA» de Duplicar semana del grupo
                    'alternativa_hueco',       -- Alternativas del hueco (swim-pro)
                    'copiloto_biblioteca',     -- tarjeta create_library_piece/session · edit_ladder
                    'copiloto_natacion',       -- tarjetas de sesión/bloque/variación de natación
                    'copiloto_calentamientos', -- propose_swim_warmups y el agente de calentamientos
                    'copiloto_plan',           -- propose_session/assignment, generate-week-v2
                    'objetivo_periodo',        -- set_period_objective
                    'componer_mesociclo',      -- compose_mesocycle
                    'relato_temporada',        -- «Cuéntame la temporada»
                    'lectura_ia',              -- «Que lo lea la IA» (texto → entreno)
                    'borrador_mensaje',        -- borrador de respuesta al atleta (solo métricas)
                    'sugeridor_hueco'          -- reglas del «＋» (si se absorbe sugerencias_decisiones)
                  )),
  origen          text not null default 'ia' check (origen in ('ia', 'regla')),

  -- Con qué se generó (para comparar versiones de prompt/modelo).
  tarea           text,                 -- AiTask de lib/ai/model-config.ts
  modelo          text,                 -- el PEDIDO; el servido está en ai_usage
  version_prompt  text,                 -- huella corta del prompt de sistema
  llamada_id      uuid,                 -- = ai_usage.metadata->>'llamada_id'
  disciplina      text,

  -- Enlace a la fila de dominio que ya guarda la propuesta (si la hay):
  -- p. ej. ('ai_workout_proposals', id) o ('group_plan_slots', id del hueco).
  fuente_tabla    text,
  fuente_id       text,

  -- Lo que hace falta para VOLVER A PREGUNTAR (el banco): la entrada
  -- estructurada de la llamada, no el prompt renderizado. Salud solo en
  -- entrada->'salud'.
  entrada         jsonb,
  con_salud       boolean not null default false,
  propuesto       jsonb not null,
  guardado        jsonb,

  desenlace       text not null default 'mostrada' check (desenlace in (
                    'mostrada', 'aceptada', 'editada', 'descartada', 'deshecha')),
  diferencia      jsonb,
  distancia       real check (distancia is null or (distancia >= 0 and distancia <= 1)),
  motivo_codigo   text check (motivo_codigo is null or motivo_codigo in (
                    'muy_duro', 'muy_suave', 'no_encaja', 'formato', 'otro')),
  motivo          text check (motivo is null or char_length(motivo) <= 280),
  -- «No usar para aprender» por fila; 'pendiente' = lo decide el exportador.
  al_banco        text not null default 'pendiente' check (al_banco in ('pendiente', 'incluido', 'excluido')),

  creado_en       timestamptz not null default now(),
  decidido_en     timestamptz,

  -- Coste de almacenamiento acotado (plan gratuito): 16 KB por columna.
  constraint decisiones_entrada_tope   check (entrada   is null or pg_column_size(entrada)   <= 16384),
  constraint decisiones_propuesto_tope check (pg_column_size(propuesto) <= 16384),
  constraint decisiones_guardado_tope  check (guardado  is null or pg_column_size(guardado)  <= 16384),
  -- Sin consentimiento no puede haber salud guardada.
  constraint decisiones_salud_coherente check (con_salud or entrada is null or not (entrada ? 'salud')),
  -- Una decisión con desenlace lleva su fecha.
  constraint decisiones_fecha_coherente check ((desenlace = 'mostrada') = (decidido_en is null))
);

comment on table public.decisiones_del_entrenador is
  'Retroalimentación del entrenador (fase 1, docs/ia/retroalimentacion-fase1.md): por cada propuesta enseñada, si la aceptó, la editó (diferencia estructurada), la descartó (motivo opcional) o la deshizo. Escribe: lib/ai/retroalimentacion/registro-queries.ts (best-effort, nunca bloquea). Lee: el exportador del banco (scripts/eval/banco-del-entrenador.ts). Coste y modelo servido en ai_usage (llamada_id). Se borra con el atleta (cascada), a los 24 meses y lo no decidido a los 30 días (decisiones_purgar, lib/rgpd/plazos.ts).';

-- Índices: el listado del entrenador, el banco por punto, las cascadas y el casado.
create index decisiones_coach_creado_idx  on public.decisiones_del_entrenador (coach_id, creado_en desc);
create index decisiones_punto_decididas_idx on public.decisiones_del_entrenador (punto, decidido_en desc)
  where desenlace <> 'mostrada';
create index decisiones_athlete_idx       on public.decisiones_del_entrenador (athlete_id) where athlete_id is not null;
create index decisiones_grupo_idx         on public.decisiones_del_entrenador (grupo_id)   where grupo_id   is not null;
create index decisiones_llamada_idx       on public.decisiones_del_entrenador (llamada_id) where llamada_id is not null;
create unique index decisiones_fuente_uidx on public.decisiones_del_entrenador (punto, fuente_tabla, fuente_id)
  where fuente_tabla is not null and fuente_id is not null;

-- ── RLS: el entrenador solo ve y toca lo suyo; el atleta, nada ──────────────
alter table public.decisiones_del_entrenador enable row level security;

create policy decisiones_select on public.decisiones_del_entrenador
  for select to authenticated
  using (coach_id = (select auth.uid()));

create policy decisiones_insert on public.decisiones_del_entrenador
  for insert to authenticated
  with check (
    coach_id = (select auth.uid())
    and (select public.fn_es_entrenador())
    and (athlete_id is null or exists (
          select 1 from public.athletes a where a.id = athlete_id and a.coach_id = (select auth.uid())))
    and (grupo_id is null or exists (
          select 1 from public.athlete_groups g where g.id = grupo_id and g.coach_id = (select auth.uid())))
  );

create policy decisiones_update on public.decisiones_del_entrenador
  for update to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

create policy decisiones_delete on public.decisiones_del_entrenador
  for delete to authenticated
  using (coach_id = (select auth.uid()));

-- Lo que se puede CAMBIAR después de mostrar: solo la decisión. La propuesta,
-- la entrada y el enlace a ai_usage no se reescriben.
revoke update on public.decisiones_del_entrenador from authenticated;
grant update (desenlace, guardado, diferencia, distancia, motivo_codigo, motivo, al_banco, decidido_en)
  on public.decisiones_del_entrenador to authenticated;
revoke all on public.decisiones_del_entrenador from anon;

-- ── Cron RGPD (secreto rgpd_purga, el mismo patrón que chat_carrera_purgar) ─
-- p_antes_de: corte de conservación (24 meses, MESES_DECISIONES_DEL_ENTRENADOR).
-- p_mostradas_antes_de: lo enseñado y nunca decidido (30 días, DIAS_DECISION_SIN_DESENLACE).
-- Además quita la salud de las filas cuyo atleta ya no tiene `ia_salud` vigente.
create or replace function public.decisiones_purgar(
  p_secret text,
  p_antes_de timestamptz,
  p_mostradas_antes_de timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_viejas int;
  v_mostradas int;
  v_salud int;
begin
  perform private.assert_webhook_secret('rgpd_purga', p_secret);

  delete from public.decisiones_del_entrenador where creado_en < p_antes_de;
  get diagnostics v_viejas = row_count;

  delete from public.decisiones_del_entrenador
   where desenlace = 'mostrada' and creado_en < p_mostradas_antes_de;
  get diagnostics v_mostradas = row_count;

  update public.decisiones_del_entrenador d
     set entrada = d.entrada - 'salud', con_salud = false
   where d.con_salud
     and d.athlete_id is not null
     and not exists (
       select 1 from public.consentimientos_vigentes c
        where c.athlete_id = d.athlete_id and c.tipo = 'ia_salud' and c.otorgado);
  get diagnostics v_salud = row_count;

  return jsonb_build_object('viejas', v_viejas, 'mostradas', v_mostradas, 'salud_quitada', v_salud);
end;
$$;

revoke all on function public.decisiones_purgar(text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.decisiones_purgar(text, timestamptz, timestamptz) to service_role;

comment on function public.decisiones_purgar(text, timestamptz, timestamptz) is
  'Cron RGPD (secreto rgpd_purga): borra decisiones del entrenador anteriores al corte (24 meses), las nunca decididas (30 días) y quita entrada->salud si el atleta ya no tiene ia_salud vigente. Plazos en lib/rgpd/plazos.ts.';

commit;
