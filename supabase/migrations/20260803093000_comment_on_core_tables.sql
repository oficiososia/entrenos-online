-- F0 capa semántica (docs/specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md §4.3.4):
-- COMMENT ON para que el MCP oficial de Supabase (que expone comentarios en list_tables)
-- transmita la semántica de la BD a cualquier modelo conectado.
--
-- Alcance: tablas núcleo SIN comentario en remoto + actualización de los comentarios que se
-- habían quedado obsoletos + columnas opacas (JSONB / enums de texto) sin COMMENT propio.
-- NO se tocan los comentarios ricos que ya existen (dureza en workouts.*, intención de
-- mesociclo, umbrales propuestos, generated_status, etc.).
--
-- Idempotente por naturaleza: COMMENT ON sobreescribe. Fuente: docs/bd/*.md (misma autoría).
--
-- APLICADA. No figura en `supabase_migrations.schema_migrations` —se corrió fuera
-- de la herramienta de migraciones, como otras de este repo— pero el efecto ESTÁ:
-- comprobado 2026-08-29, `obj_description` devuelve estos comentarios palabra por
-- palabra en `ai_conversations`, `workout_sessions`, `session_segments` y
-- `workout_families`, y este fichero es el ÚNICO del repo que los escribe
-- (`git grep "comment on table public.ai_conversations" supabase/migrations`).
-- La cabecera decía «NO APLICADA desde el asistente» y era falso.

-- ---------------------------------------------------------------------------
-- 1) Tablas sin comentario en remoto (verificado 2026-08-02 vía list_tables)
-- ---------------------------------------------------------------------------

comment on table public.ai_conversations is
  'Hilo de chat del copiloto por usuario y superficie (surface: chat | library | planning). El titulo queda libre para el contenido; el scope se filtra por surface.';

comment on table public.ai_messages is
  'Mensaje de un hilo del copiloto (role: user | assistant | tool). tool_calls/citations en JSONB — ver docs/bd/JSONB_SCHEMAS.md §5.';

comment on table public.workout_sessions is
  'Sesion compuesta multi-segmento (bricks, sesiones de N bloques) o pieza reutilizable de calentamiento/vuelta a la calma (piece_kind). kind: session | template. owner_user_id NULL = seed del catalogo.';

comment on table public.session_segments is
  'Segmento ordenado de una workout_session: workout del catalogo (workout_id) XOR descripcion libre (custom_description), con segment_kind warmup|main|cooldown|transition|free. NO existe drill_config.';

comment on table public.workout_families is
  'Familia = identidad del entreno logico que ata los 10 niveles (ancla canonica = block N10 en canonical_block_id). Una por (disciplina x zona x objetivo x owner). scaling_rule JSONB = regla de escalado canonica (docs/bd/JSONB_SCHEMAS.md §2).';

comment on table public.plan_warnings is
  'Avisos PERSISTIDOS del motor de periodizacion por plan (delete+insert idempotente en cada generacion de la foto). code estable para dedupe/estilado: ventana_insuficiente | horas_asumidas | nivel_asumido | sin_evento | calendario_ajustado | ...';

comment on table public.knowledge_documents is
  'Documento fuente de doctrina para el RAG. methodology_code/sport_code NULL = transversal (siempre recuperable); con valor, SOLO se recupera cuando esa metodologia/deporte esta activo.';

comment on table public.knowledge_chunks is
  'Chunk embebido de un knowledge_document (pgvector 1536, text-embedding-3-small, indice HNSW coseno). heading = ancla del deep-link de las citas. Buscar via RPC match_knowledge_chunks.';

comment on table public.athlete_physiology is
  'Fisiologia editable tambien por el ATLETA desde su app (FTP W, umbral HR, CSS, ritmo umbral). Espejo informativo: el umbral CANONICO para zonas sigue siendo athlete_thresholds (solo coach).';

comment on table public.athlete_goal_events is
  'Eventos objetivo del atleta. priority A = taper completo, B = taper 2-3 dias, C = train-through. target_ctl y tsb_target_race_day alimentan la rampa del motor de periodizacion.';

comment on table public.workout_tags is
  'Catalogo de tags del catalogo de entrenos, agrupados por dimension. Se asignan a blocks (workout_tag_assignments) y a sesiones (workout_session_tags).';

comment on table public.workout_tag_assignments is
  'Tags por workout_block. source: manual | ai_suggested (los crea create_workout_and_assign al aceptar propuestas).';

comment on table public.workout_session_tags is
  'Tags por workout_session.';

comment on table public.strava_connections is
  'Conexion OAuth de Strava por atleta (1:1). SENSIBLE: guarda access/refresh tokens — acceso solo via RPCs strava_* (SECURITY DEFINER); no exponer a agentes.';

comment on table public.strava_activities is
  'Actividad importada de Strava (resumen). id = id nativo de Strava. tss/if_factor los calcula lib/strava/metrics-backfill.ts; matched_assignment_id + manual_pair = emparejado real-vs-plan.';

comment on table public.strava_activity_details is
  'Detalle 1:1 de una actividad: JSONB crudos de la API de Strava (laps, splits_metric, streams, best_efforts, hr/power_zone_buckets). Ver docs/bd/JSONB_SCHEMAS.md §7.';

comment on table public.strava_athlete_meta is
  'Zonas (HR/potencia) y estadisticas del atleta tal cual las reporta Strava (JSONB crudos, 1:1 por atleta).';

comment on table public._migrate_7c_backup is
  'Backup temporal de una migracion historica de estructuras del catalogo. No usar en codigo nuevo.';

-- ---------------------------------------------------------------------------
-- 2) Comentarios de tabla que se habian quedado obsoletos
-- ---------------------------------------------------------------------------

comment on table public.workouts is
  'Peldano concreto de un workout_block (variation_index 1..10). description = notacion del entrenador (ESCALA por nivel); structure JSONB = arbol de pasos parseado (docs/bd/JSONB_SCHEMAS.md §1) calificado por structure_status; las 9 columnas de dureza son DERIVADAS de structure (no editar a mano).';

comment on table public.workout_blocks is
  'Celda del catalogo (disciplina x zona x objetivo x nivel) con su dosis objetivo (duracion XOR metros) y su semilla structure. family_id la ata a su familia (propagacion de niveles); progression_rules es legado — la regla canonica vive en workout_families.scaling_rule.';

comment on table public.mesocycles is
  'Bloque de 3-6 semanas del plan con fase (phase_id), patron de carga loading_pattern (4+1|3+1|2+1|1+1|custom) e intencion del coach (coach_block_mode base|calidad|descarga|afinamiento, coach_limiter_discipline, coach_block_objective, coach_block_adjusted).';

comment on table public.microcycles is
  'Semana del plan (week_start = lunes, UNIQUE por mesociclo). microcycle_type CARGA|IMPACTO|REC (contrato del orquestador, sin CHECK en BD); target_tss = dosis semanal; intensity_target (baja|media|alta|recup) es legado.';

comment on table public.workout_assignments is
  'Sesion planificada en el calendario: workout del catalogo (workout_id) O sesion compuesta (session_id) O descripcion libre (custom_description). status planned|completed|skipped; el atleta solo escribe feedback via RPC athlete_log_assignment; generated_status gestiona la cola "Por validar" de contenido generado.';

-- ---------------------------------------------------------------------------
-- 3) Columnas opacas (JSONB / enums de texto) sin comentario propio
-- ---------------------------------------------------------------------------

-- workouts / catalogo
comment on column public.workouts.structure is
  'Arbol de pasos WorkoutStructure v1 (repeat/interval/rest/ramp; zod estricto en lib/workouts/structure.ts). Esquema y ejemplo: docs/bd/JSONB_SCHEMAS.md §1. Al escribirla hay que recalcular las columnas de dureza (lib/workouts/hardness-metrics.ts).';

comment on column public.workouts.structure_status is
  'Estado del parseo de structure: parsed (completo) | partial (quedan notes) | manual (editor de pasos) | unparsed (structure IS NULL).';

comment on column public.workouts.variation_index is
  'Indice del peldano dentro del block (1..10). Es el mismo rango que athlete_family_progress.current_level.';

comment on column public.workouts.peldano_locked is
  'true = el coach fijo este peldano a mano; la propagacion de familia no lo regenera.';

comment on column public.workout_blocks.structure is
  'Semilla WorkoutStructure v1 de la celda (mismo esquema que workouts.structure). El escalado relativo multiplica la MEDIDA de esta semilla.';

comment on column public.workout_blocks.progression_rules is
  'LEGADO ProgressionRules (docs/bd/JSONB_SCHEMAS.md §2). La fuente canonica de la regla es workout_families.scaling_rule; esta columna se conserva fisicamente y nada nuevo la lee.';

comment on column public.workout_blocks.zone_volume_seconds is
  'Trabajo EN ZONA objetivo del block en segundos (disciplinas por tiempo). Complementa target_duration_seconds (duracion total).';

comment on column public.workout_blocks.zone_volume_meters is
  'Trabajo EN ZONA objetivo del block en metros (natacion / series por distancia). Complementa target_volume_meters (volumen total).';

comment on column public.workout_blocks.level_locked is
  'true = este nivel esta fijado a mano; la propagacion desde el canonico N10 no lo pisa.';

comment on column public.workout_families.scaling_rule is
  'Regla de escalado canonica de la familia (ProgressionRules; mode absolute|relative — docs/bd/JSONB_SCHEMAS.md §2). NULL = el motor usa defaultScalingRule(zona, metodologia, fase).';

comment on column public.workout_families.canonical_block_id is
  'Block ancla de la familia (nivel N10). ON DELETE SET NULL: si se borra, la familia queda sin ancla.';

comment on column public.workout_variations.structure is
  'WorkoutStructure v1 resuelta para (level_n x week_in_meso) — CACHE derivada del block; se regenera con generateAllVariations (lib/library/variation-cache.ts).';

comment on column public.workout_sessions.kind is
  'session = sesion compuesta asignable; template = plantilla de la biblioteca.';

comment on column public.workout_sessions.piece_kind is
  'warmup | cooldown | NULL. Marca la sesion como PIEZA reutilizable de calentamiento/vuelta a la calma (la referencian workout_blocks.default_*_session_id y workout_assignments.override_*_session_id). NULL = sesion normal.';

comment on column public.session_segments.segment_kind is
  'warmup | main | cooldown | transition | free. La posicion ordena los segmentos dentro de la sesion.';

-- plan / semana
comment on column public.mesocycles.loading_pattern is
  'Patron de semanas del bloque: 4+1 | 3+1 | 2+1 | 1+1 | custom (semanas de carga + descarga). NULL = sin declarar.';

comment on column public.microcycles.microcycle_type is
  'CARGA (progresion) | IMPACTO (semana de mas dosis) | REC (descarga). Lo escribe orchestrate_meso_commit; sin CHECK en BD.';

comment on column public.microcycles.target_tss is
  'TSS objetivo de la semana (lo siembra el orquestador: tss_semanal_promedio x intensity_multiplier del week_slot).';

comment on column public.workout_assignments.status is
  'planned | completed | skipped. Lo cambia el atleta via RPC athlete_log_assignment (con RPE/feeling/feedback) o el coach.';

comment on column public.workout_assignments.custom_description is
  'Descripcion libre de la sesion cuando no hay workout_id/session_id (CHECK: al menos uno). Historico: el prefijo "⚙ GENERADO:" marcaba contenido generado antes de existir generated_status.';

comment on column public.plan_warnings.code is
  'Codigo estable del aviso (UNIQUE por plan, permite dedupe y estilado): ventana_insuficiente | horas_asumidas | nivel_asumido | sin_evento | calendario_ajustado | ...';

comment on column public.coach_dial_overrides.dial_name is
  'volume_vs_intensity | progresion_base_vs_especifico | limiter_emphasis. value en [-1,1]; 0 = doctrina por defecto.';

-- IA / propuestas
comment on column public.ai_plan_proposals.proposed_assignments is
  'Payload de la propuesta; SU FORMA DEPENDE DEL MODO (input_snapshot.mode): macro = {mesocycles[...]} (lo materializa orchestrate_macro_materialize), meso = {week_slots[...]} (lo consume orchestrate_meso_commit), micro = array de {scheduled_date, workout_id, planned_tss, discipline_code, zone_code}. Esquemas y ejemplos: docs/bd/JSONB_SCHEMAS.md §3.';

comment on column public.ai_plan_proposals.input_snapshot is
  'Snapshot minimo del input de la generacion (mode + ids + contexto). Sirve para reproducir/auditar la propuesta.';

comment on column public.ai_plan_proposals.score_breakdown is
  'Desglose por dimension del quality_score (Record<string, number>). Las advertencias van en score_warnings (text[], prefijos [quality:...]).';

comment on column public.ai_plan_proposals.coach_decision is
  'pending | accepted | accepted_auto (auto_apply) | rejected. Solo pending es materializable.';

comment on column public.ai_workout_proposals.proposed_workout_structure is
  'Workout NUEVO propuesto por el copiloto en formato PLANO {name, description, blocks[{duration_s, zone_code, discipline_code, repeats, notes}]} — NO es el arbol de workouts.structure. Ver docs/bd/JSONB_SCHEMAS.md §4.';

comment on column public.ai_workout_proposals.proposed_workout_meta is
  'Coordenada de catalogo del workout propuesto: {discipline_code, primary_zone, objective_code, level_n, tags[], total_duration_s}. La resuelve create_workout_and_assign contra disciplines/zones/objectives/athlete_levels.';

comment on column public.ai_workout_proposals.status is
  'pending | accepted | rejected. Aceptar (accept_proposal_atomic / accept_batch_atomic / create_workout_and_assign) crea el workout_assignment y fija assignment_id + decided_at; undo_accept_proposal revierte dentro de 60s.';

comment on column public.ai_workout_proposals.batch_id is
  'Agrupa las propuestas de una misma tanda (p.ej. semana completa) para aceptarlas de golpe con accept_batch_atomic.';

comment on column public.ai_messages.tool_calls is
  'Llamadas a tools serializadas del runtime del copiloto (convencion OpenAI). Semantica interna: lib/ai/*-conversation.ts.';

-- knowledge
comment on column public.knowledge_documents.methodology_code is
  'NULL = doctrina transversal (siempre recuperable). Con valor (codes de training_methodologies), el RAG solo lo devuelve cuando esa metodologia esta activa.';

comment on column public.knowledge_documents.sport_code is
  'NULL = transversal. Con valor, el RAG solo lo devuelve para ese deporte activo — nunca mezcla doctrina de otros deportes.';

comment on column public.knowledge_chunks.embedding is
  'Vector 1536 de OpenAI text-embedding-3-small; indice HNSW coseno. Buscar SIEMPRE via match_knowledge_chunks (threshold default 0.35).';

comment on column public.knowledge_chunks.metadata is
  'Reservado. Hoy la ingesta (lib/knowledge/ingest.ts) lo deja siempre en {}.';

-- atletas
comment on column public.athletes.available_days is
  'Dias disponibles del atleta, ISO: 1=lunes .. 7=domingo. Mismo convenio en periodization_day_preferences.day_of_week.';

comment on column public.athletes.modality is
  'Modalidad del atleta: triatlon | running_only. Condiciona que disciplinas planifica el motor y que metodologias aplican (training_methodologies.applicable_modalities).';

comment on column public.athletes.current_ctl is
  'CTL actual del atleta (fitness cronico). Input del orquestador macro (ctl_actual) y del PMC (athlete_performance_history).';

comment on column public.athletes.user_id is
  'Vinculo con auth.users cuando el atleta usa SU app (entrenos-atleta). NULL = atleta sin cuenta; las RPC athlete_* validan contra esta columna.';

-- strava
comment on column public.strava_activities.tss is
  'TSS calculado por el backfill propio (lib/strava/metrics-backfill.ts), no por Strava. NULL = aun sin calcular.';

comment on column public.strava_activities.matched_assignment_id is
  'workout_assignments emparejada con esta actividad (auto_match_activity_to_assignment o manual_pair=true si la fijo el coach).';
