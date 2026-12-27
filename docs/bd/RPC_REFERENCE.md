# Referencia de funciones SQL (RPCs)

> Firma, parámetros (con el JSONB esperado), retorno, errores conocidos y QUIÉN la llama hoy.
> Convención de errores del orquestador: `P0001 forbidden` (ownership), `P0002..P0005` según
> función. Las `SECURITY DEFINER` validan ownership a mano (saltan RLS); las
> `SECURITY INVOKER` dependen de la RLS del llamante.
>
> Lección PGRST203 (migración `20260627120001`): PostgREST NO resuelve overloads con
> parámetros DEFAULT — al evolucionar una firma, `DROP` de la vieja y una sola canónica
> (o `ALTER` de la existente), nunca un overload nuevo.

## 1. Orquestador de periodización (SECURITY DEFINER)

### `orchestrate_macro_commit(p_coach_id uuid, p_athlete_id uuid, p_name text, p_start_date date, p_end_date date, p_mesocycles jsonb) → jsonb`
Crea periodización + N mesociclos en una transacción.
`p_mesocycles`: `[{ "phase_id": 1, "start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD", "order_index": 1, "loading_pattern": "3+1" }]`.
Retorna `{ "periodization_id": uuid, "mesocycle_ids": uuid[] }`.
Errores: `P0001` si el atleta no es del coach.
Caller: `lib/orchestrator/db-helpers.ts:152` (flujo macro con `auto_apply`).

### `orchestrate_meso_commit(p_coach_id uuid, p_mesocycle_id uuid, p_microcycles jsonb) → jsonb`
Crea N microciclos de un mesociclo.
`p_microcycles`: `[{ "week_start": "YYYY-MM-DD", "microcycle_type": "CARGA"|"IMPACTO"|"REC", "target_tss": 430, "notes": null }]`.
Retorna `{ "microcycle_ids": uuid[] }`. Errores: `P0001`.
Caller: `lib/orchestrator/db-helpers.ts:180` (lo invoca `acceptAiProposal` con los
`week_slots` guardados en `ai_plan_proposals.proposed_assignments` — por eso llevan `week_start`).

### `orchestrate_micro_commit(p_coach_id uuid, p_microcycle_id uuid, p_assignments jsonb) → jsonb`
Crea `workout_assignments` de una semana. GUARDA: falla si la semana YA tiene asignaciones.
`p_assignments`: `[{ "scheduled_date": "YYYY-MM-DD", "workout_id": 1234, "planned_tss": 65 }]`
(versión vigente con `planned_tss`: migración `20260611130100`).
Retorna `{ "assignment_ids": uuid[] }`. Errores: `P0001`; `P0002 assignments_exist`.
Caller: `lib/orchestrator/db-helpers.ts:203`.

### `orchestrate_macro_materialize(p_proposal_id uuid, p_coach_id uuid) → jsonb`
Materializa la estructura de mesociclos de una `ai_plan_proposals` PENDING sobre la
periodización EXISTENTE: **BORRA los mesociclos actuales (CASCADE arrastra microciclos y
asignaciones)** e inserta los de `proposed_assignments->'mesocycles'`; marca la propuesta
`accepted`. Retorna `{ "mesocycle_ids": uuid[] }`.
Errores: `P0003` proposal not found · `P0004` no pending · `P0005` sin periodization_id · `P0001`.
Caller: `lib/orchestrator/db-helpers.ts:131` (desde `acceptAiProposal`, modo macro).

### `seed_microcycle_plan_volume(p_periodization_id uuid, p_coach_id uuid, p_rows jsonb, p_overwrite boolean = false) → integer`
Upsert de la dimensión HORAS de la foto (`microcycle_plan_volume.planned_duration_s` +
`planned_sessions_count`). `p_overwrite=false` = fill-empty (nunca pisa valores del coach);
`true` = regenera todo. NUNCA toca `planned_distance_m` ni `notes`. Ignora filas cuyo
microciclo no pertenezca al plan. Retorna nº de filas escritas.
`p_rows`: `[{ "microcycle_id": uuid, "discipline_id": 1, "planned_sessions_count": 3, "planned_duration_s": 10800 }]`.
Errores: `P0001`. Grant: authenticated + service_role.
Caller: `lib/periodization/seed-plan-volume-core.ts:550` (botón "Rellenar foto" y seed post-accept).

## 2. Propuestas del copiloto (SECURITY INVOKER — RLS del coach aplica)

### `accept_proposal_atomic(p_proposal_id uuid) → uuid`
Acepta una `ai_workout_proposals` pending del usuario: crea `workout_assignments`
(con `session_id` si la propuesta es de sesión compuesta, si no `workout_id`) y marca
`accepted` + `assignment_id` + `decided_at` en la misma transacción. Retorna el assignment_id.
Errores: `P0002 proposal_not_found_or_not_pending`.
Caller: `app/(app)/chat/proposals-actions.ts:228`. Versión vigente: `20260527100100`.

### `accept_batch_atomic(p_batch_id uuid) → table(proposal_id uuid, assignment_id uuid)`
Igual que la anterior para TODAS las pending de un `batch_id` (semana completa), en orden de
fecha. Caller: `app/(app)/chat/proposals-actions.ts:379`.

### `undo_accept_proposal(p_proposal_id uuid) → boolean`
Deshace una aceptación si `decided_at` < 60 segundos: borra el assignment y devuelve la
propuesta a `pending`. Errores: `P0002` no accepted/not found · `P0003 undo_window_expired`.
Caller: `app/(app)/chat/proposals-actions.ts:487`.

### `create_workout_and_assign(p_proposal_id uuid) → table(workout_id integer, assignment_id uuid)`
Para propuestas que traen un workout NUEVO (`proposed_workout_structure` + `_meta`, ver
JSONB_SCHEMAS §4): crea `workout_blocks` (celda) + `workouts` (variación 0,
`structure_status='parsed'`) + tags sugeridos (`source='ai_suggested'`) + el assignment, y
marca la propuesta accepted. Resuelve catálogos por código (`meta.discipline_code`,
`meta.primary_zone`, `meta.objective_code`→default `mantenimiento`, `meta.level_n`→default 5).
Errores (texto): `Proposal not found or access denied` · `Proposal has no proposed workout
structure` · `Invalid discipline code: %` · `Invalid zone code: % for discipline: %`.
Caller: `app/(app)/chat/proposals-actions.ts:567`. Definición versionada en
`20260606065418` (backfill de la función que vivía solo en remoto).

## 3. Catálogo / biblioteca

### `filter_workouts(p_disc text[], p_zone text[], p_obj text[], p_lvl int[], p_q text, p_limit int = 50, p_offset int = 0) → table(…)`
Búsqueda paginada del catálogo (JOIN workouts×blocks×catálogos). `p_q` = full-text español
sobre `description`. Devuelve por fila: ids, `description`, códigos y órdenes de disciplina/
zona/objetivo, `level_n`, `notes` (= `coalesce(blocks.name, blocks.notes)`), dosis objetivo,
`structure_status`, `total_count` (ventana). NULL en un filtro = sin filtrar.
Callers: `lib/ai/tools.ts:150` y `:1764` (tools del copiloto). Versión vigente: `20260619130000`.

### `filter_workouts_grouped(p_group text = 'zone', p_disc text[], p_zones text[], p_obj text[], p_lvl int[], p_q text, p_per_group_limit int = 24, p_tags text[]) → table(…)`
Igual, agrupada para la UI de biblioteca: `p_group` ∈ `zone`|`level`|`objective`; añade
`group_key/label/order`, `group_count`, `total_count` y limita filas POR GRUPO. `p_tags` exige
que el block tenga TODOS los tags (AND). Caller: `lib/periodization/queries.ts:1033`.

### `workout_block_variation_count(p_block_id integer) → integer`
Nº de variaciones (peldaños) de un block. Sin caller `.rpc()` en este repo detectado —
(uso no confirmado — revisar antes de eliminar).

### `get_blocks_with_all_tags(p_tags text[]) → table(block_id integer)` · `auto_tag_all_blocks() → table(…)`
Utilidades de tagging. Definidas DIRECTAMENTE en remoto (sin fichero de migración local);
firmas en `lib/database.types.ts:2835-2935`. `auto_tag_all_blocks` es mantenimiento
(recorre todo el catálogo). Sin callers en este repo.

### Las DOS puertas del catálogo compartido (SECURITY DEFINER — una habitación cada una)

RLS es por **FILA**, no por columna: ninguna política de UPDATE puede mirar QUÉ columna
cambia. Por eso lo compartido (`owner_user_id IS NULL`) no se abre con políticas —
abrirlas dejaría escribir también el CONTENIDO— sino con funciones que solo saben
escribir un campo concreto. Las dos comprueban `profiles.role = 'coach'` por dentro,
llevan `set search_path = public, pg_temp`, y **no tocan ninguna policy ni ningún GRANT
de tabla**: `workout_sessions_owner_update` y `workout_blocks_update_own` siguen exactamente
igual de cerradas, y un UPDATE directo del entrenador sobre una fila canónica sigue dando
cero filas.

#### `renombrar_pieza_de_calentamiento(p_session_id uuid, p_nombre text) → uuid`
Escribe **solo `workout_sessions.name`**, solo en piezas del catálogo compartido
(`owner_user_id IS NULL` y `piece_kind IN ('warmup','preparation','activation','cooldown')`).
`null` = esa fila no es una pieza compartida (NO es un éxito: el llamante lo cuenta como
fallo). Migración `20260829082524`. Caller: `app/(app)/library/warmup-titles-actions.ts`
(`guardarTitulos`, segundo camino).

#### `colgar_piezas_en_bloque_canonico(p_block_id int, p_tocar_calentamiento bool, p_calentamiento_id uuid, p_tocar_vuelta bool, p_vuelta_id uuid) → integer`
Escribe **solo `workout_blocks.default_warmup_session_id` y `default_cooldown_session_id`**
—los dos punteros—, solo en bloques canónicos. Ni el nombre, ni la zona, ni el nivel, ni
`structure`, ni `is_whole_workout`. Los dos booleanos distinguen «no toques esto» de «pónlo
a NULL». Guardas: la pieza tiene que ser del acto correcto (calentamiento vs vuelta a la
calma) y compartida o del propio coach; un bloque marcado como entreno completo se rechaza
en vez de desmarcarlo. `null` = esa fila no es canónica (tampoco es un éxito).
Migración `20260829180205`. Caller: `app/(app)/library/blocks/[blockId]/actions.ts`
(`updateBlockWarmupCooldown`, rama canónica) — y por él, el reparto de `/library/reparto`.

## 4. Knowledge / RAG

### `match_knowledge_chunks(query_embedding vector(1536), match_threshold float = 0.35, match_count int = 6, filter_category text, filter_methodology text, filter_sport text) → table(id, document_id, content, heading, category, methodology_code, sport_code, similarity, document_title, document_edition, document_effective_on)`
Búsqueda semántica (coseno, índice HNSW). Filtros NULL = sin filtrar; la semántica de scope:
devuelve chunks transversales (`methodology_code IS NULL` / `sport_code IS NULL`) MÁS los del
filtro — nunca los de OTRA metodología/deporte. `document_title` añadido en `20260627190000`;
`document_edition`/`document_effective_on` añadidos en `20260829161404` para que la cita pueda
decir de qué edición del reglamento habla, no solo de qué documento. ÚNICA firma canónica de 6
parámetros de entrada (las de 4 y 5 se eliminaron por PGRST203).
Caller: `lib/knowledge/search.ts:91`. Embeddings: OpenAI `text-embedding-3-small`.

## 5. Autoservicio del ATLETA (SECURITY DEFINER; validan `athletes.user_id = auth.uid()`)

### `athlete_propose_threshold(p_athlete_id uuid, p_discipline_id int, p_pace_seconds int = null, p_cycling_decimal numeric = null, p_source text = 'athlete_zones') → text`
ÚNICA superficie de escritura del atleta sobre `athlete_threshold_proposals` (upsert: la nueva
sustituye a la pendiente). Retorna `'pending'` o `'noop'` (el coach ya tiene ese valor exacto;
limpia el pendiente). Errores (texto): sin permiso / disciplina requerida / propuesta vacía /
ritmo o w/kg inválido. Caller: app del atleta (`entrenos-atleta`, pantalla /zonas).
Migración: `20260720120000`.

### `athlete_log_assignment(p_assignment_id uuid, p_feedback text, p_status text, p_feeling? text, p_rpe? number) → void`
El atleta registra estado (`completed`/`skipped`), RPE, sensación y feedback de SU asignación.
Definida en el repo `entrenos-atleta` (`20260529120000_athlete_self_service.sql`); aquí solo
se lee su efecto (`lib/periodization/queries.ts:127`).

### ~~`athlete_can_register(p_email text) → boolean`~~ — RETIRADA
La usaba el registro público de la app del atleta, retirado el 24-oct-2026 (la cuenta se crea
por invitación al verificar el alta: `entrenos-atleta/lib/altas/acceso.ts`). Se borra en
`20261024140000_fuera_athlete_can_register.sql`; mientras no se aplique es un oráculo de
correos de atletas concedido a `anon`.

## 6. Ficha de atleta / familias

### `upsert_athlete_field_atomic(p_athlete_id uuid, p_field_name text, p_new_value jsonb, p_updated_by uuid, p_updated_by_role text) → jsonb`
Escribe un campo del perfil Y su fila de auditoría (`athlete_field_history`) en una
transacción. Caller: `lib/athletes/field-actions.ts`.

**SECURITY DEFINER** desde `20260815120000_athlete_self_write_upsert_field.sql` (aplicada
en producción el 2026-08-15). Antes era INVOKER y **el atleta no podía guardar su propia
ficha**: sin policy de UPDATE para él, el UPDATE afectaba a 0 filas sin dar error, el
INSERT de historial sí pasaba, y la función devolvía `old_value` → la app mostraba un
toast verde sobre un cambio descartado, con el historial afirmando que había ocurrido.
Afectaba a `weekly_hours_target` y `available_days`, los dos que el motor de
periodización asume cuando faltan.

La autorización la hace ahora la función: coach dueño o el propio atleta, con el rol
declarado atado a `auth.uid()` real (si no, un atleta podría declararse `coach` y ampliar
su lista blanca) y lista blanca de campos por rol. `coach_notes` no se
acepta ni del entrenador desde 20261227100000 (el historial lo lee el atleta). Y **si el UPDATE no toca ninguna fila,
lanza excepción**: un guardado que no guarda no puede reportarse como éxito.

### `athlete_physiology_fechar(p_athlete_id uuid, p_desde date, p_columnas text[]) → void`
«Vigente desde» un día pasado: lleva el valor ACTUAL de `athlete_physiology` en esas
columnas (`ftp_watts`, `threshold_pace_s_per_km`, `css_swim_s_per_100m`,
`threshold_hr`, `max_hr`) a todas las fotos de `athlete_physiology_history` desde
`p_desde`, creando la de ese día como copia de la vigente; las demás columnas no se
mueven y las fotos repetidas se quitan. Fecha futura (más de un día por delante de UTC):
error; hoy: nada (la foto de hoy la hace el trigger). SECURITY DEFINER: el entrenador
del atleta, cualquier columna; el propio atleta, solo su FC. Caller: `fecharUmbral`
(`lib/athletes/umbrales-con-fecha-core.ts`), desde `upsertAthleteThreshold`,
`discardThresholdProposal` y `guardarFc`. Migración: `20261016150000` (sin aplicar a
16-oct; sin ella `fecharUmbral` no hace nada).

### `upsert_athlete_family_progress(p_athlete_id uuid, p_family_id uuid, p_new_level integer, p_inferred boolean, p_microcycle_id? uuid) → void`
Upsert del peldaño actual del atleta en una familia (regla: un valor explícito no se
degrada a inferido). Caller: `lib/planning/family-progress.ts:300`.
Migración: `20260624130000`.

## 7. Strava (SECURITY DEFINER; el atleta conectado opera sobre SU fila)

Definidas directamente en remoto (sin fichero de migración local en este repo); firmas
completas en `lib/database.types.ts:2997-3141`. Se llaman desde la app del atleta
(OAuth + sync); en este repo solo:

### `auto_match_activity_to_assignment(p_activity_id bigint) → void`
Empareja una actividad importada con la `workout_assignments` del día/disciplina
correspondiente (rellena `matched_assignment_id`).
Caller en este repo: `app/api/coach/repair/[athleteId]/route.ts:57` (re-emparejado manual).

- `strava_save_connection(p_access_token, p_expires_at, p_refresh_token, p_scope, p_strava_athlete_id)` — guarda la conexión OAuth del atleta autenticado.
- `strava_update_tokens(p_access_token, p_expires_at, p_refresh_token)` — refresh de tokens.
- `strava_get_tokens() → {access_token, refresh_token, expires_at}` — tokens del atleta autenticado (NO exponer a agentes).
- `strava_status() → {connected, connected_at, scope, strava_athlete_id}`.
- `strava_disconnect() → void`.
- `strava_upsert_activity(…)` — **3 overloads** (histórico creciente de campos). Llamar SIEMPRE con parámetros nombrados; la más completa incluye cadencia, natación (`p_pool_length`, `p_average_swim_cadence`), potencia y `p_max_speed`.
- `strava_upsert_activity_details(…)` — **2 overloads** (la vigente añade `p_laps`). Sube los JSONB crudos (laps/streams/splits/best_efforts/zone buckets).
- `strava_upsert_athlete_meta(p_hr_zones jsonb, p_power_zones jsonb, p_stats jsonb)`.

## 8. Helpers de RLS (SECURITY DEFINER; NO llamarlos como API de negocio)

Existen para que las policies evalúen el ownership con UN solo plan (evitan la expansión en
cascada de RLS que causaba timeouts 57014):

| Función | true si… | Definida en |
| --- | --- | --- |
| `fn_microcycle_managed_by_coach(p_mc_id uuid)` | el microciclo pertenece a un atleta del coach autenticado | `20260629110000` |
| `fn_microcycle_owned_by_athlete(p_mc_id uuid)` | el microciclo es del plan del atleta autenticado | `20260629110000` |
| `fn_session_visible_to_athlete(p_session_id uuid)` | la sesión está asignada en algún plan del atleta autenticado | `20260629110000` |
| `fn_athlete_managed_by_coach(p_athlete_id uuid)` | el atleta pertenece al coach autenticado | `20260720120000` |
| `fn_athlete_is_self(p_athlete_id uuid)` | el atleta ES el usuario autenticado | `20260720120000` |
| `fn_is_coach_or_admin()` | el usuario autenticado tiene `profiles.role='coach'` (escrituras de knowledge) | `20260723120000` |

Triggers de mantenimiento: `touch_updated_at()` / `set_updated_at()` (BEFORE UPDATE en tablas
con `updated_at`).
