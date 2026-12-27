# Esquema de la BD por dominios

> Para agentes MCP/LLM y devs. El vocabulario, los invariantes y la cascada de
> decisiones del núcleo están en [`../NUCLEO-PERIODIZACION.md`](../NUCLEO-PERIODIZACION.md).
> Columnas JSONB opacas → ver [`JSONB_SCHEMAS.md`](JSONB_SCHEMAS.md).
> Funciones SQL → ver [`RPC_REFERENCE.md`](RPC_REFERENCE.md).
>
> Verificado el 2026-08-02 contra: `supabase/migrations/` (149 ficheros a 2026-08-21),
> `lib/database.types.ts`, el código de `lib/` y los metadatos del esquema remoto
> (`information_schema`, sin leer datos).
>
> **2026-08-21** — esta cabecera avalaba `README-coaching-engine-schema.md` y
> `MINIMAL_PERIODIZATION_SCHEMA.md` como documentación complementaria. Los dos están
> ARCHIVADOS en `docs/_archivo/` tras la auditoría del núcleo: se sostenía el 10 % y el
> 20 % de lo que decían. Sus dos errores más caros eran que trabajaban en Z1–Z5 (el
> sistema tiene Z1–Z8 desde el 2026-05-28) y que declaraban `loading_pattern` como un
> enum de metodología, cuando en realidad vive en `mesocycles`/`template_blocks` y vale
> `4+1|3+1|2+1|1+1|custom` — un agente que leyera aquel documento interpretaba `"3+1"`
> como «piramidal».

## 0. Fuentes de verdad y divergencias detectadas (LEER PRIMERO)

1. **La BD remota es la fuente de verdad del estado actual.** Ni las migraciones ni
   `lib/database.types.ts` bastan por sí solos:
   - Varias tablas/funciones núcleo (`workouts`, `workout_blocks`, `disciplines`, `zones`,
     `objectives`, `profiles`, `strava_*`, `athlete_log_assignment`, `auto_tag_all_blocks`…)
     se crearon **directamente contra la BD remota** (vía MCP/dashboard) y algunas no tienen
     fichero de migración local (varias migraciones lo reconocen en comentarios y hay ficheros
     "backfill" que versionan a posteriori, p. ej. `20260606065418_rpc_create_workout_and_assign.sql`).
   - ~~`lib/database.types.ts` (regenerado 2026-08-02) está **incompleto**: le faltan las tablas
     `plan_warnings` y `athlete_threshold_proposals` y la columna `mesocycles.coach_block_adjusted`~~
     **CADUCADO (comprobado 2026-08-29)**: las tres están en remoto Y en `lib/database.types.ts`.
   - ~~Migraciones presentes en el repo pero **NO aplicadas en remoto** (a 2026-08-02):
     `20260626190000_ai_messages_agent.sql` y `20260724120000_workouts_execution_notes.sql`~~
     **CADUCADO (comprobado 2026-08-29 contra `information_schema.columns`)**: `ai_messages.agent_id`,
     `ai_messages.agent_name` y `workouts.execution_notes` **existen las tres en remoto**. Las dos
     migraciones están aplicadas.
2. **Columnas fantasma en specs**: `session_segments.drill_config` y `zone_definitions.thresholds`
   aparecen citadas en `docs/specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md` §4.2 pero
   **no existen** ni en migraciones, ni en tipos, ni en remoto. Los umbrales viven en
   `athlete_thresholds`/`athlete_physiology`; `zone_definitions` usa `pct_low/pct_high`.
3. Dos apps comparten esta BD: la del **coach** (este repo) y la del **atleta**
   (`entrenos-atleta`, repo aparte). Varias RPCs (`athlete_log_assignment`,
   `athlete_propose_threshold`, `strava_*`) se llaman solo desde la app del atleta.

### Roles de acceso (resumen RLS)

- **coach**: usuario `auth.users` con `profiles.role='coach'`. Dueño de sus atletas
  (`athletes.coach_id = auth.uid()`); toda la cadena de periodización hereda ese ownership vía
  JOINs (con helpers `fn_*` SECURITY DEFINER para no explotar el planner — ver §RPC).
- **atleta**: usuario vinculado por `athletes.user_id = auth.uid()`. Lee su plan; escribe solo
  por RPCs estrechas (`athlete_log_assignment`, `athlete_propose_threshold`).
- **service_role**: bypass RLS; lo usan la ingesta de knowledge y jobs server-side.
- Catálogos (`disciplines`, `zones`, `training_phases`, catálogo de entrenos): lectura para todo
  `authenticated`; escritura solo coach (`profiles.role='coach'`).

---

## 1. Identidad y catálogos base

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `profiles` | Perfil 1:1 con `auth.users`. Lo crea `handle_new_user` SOLO si `auth.users.raw_app_meta_data->>'entrenos_rol'` es `coach` o `prueba` (lo escribe la service role / el panel, nunca el usuario); un alta pública sin esa marca no tiene perfil ni permisos de entrenador (migración `20261024120000_rol_prueba_y_alta_cerrada`). | `id` (uuid=auth.users.id), `role` (CHECK `'coach'`\|`'admin'`\|`'prueba'`: `prueba` = la cuenta de entrenador de PRUEBA, `scripts/crear-entrenador-de-prueba.ts`, que trabaja como entrenador en lo aislado por `coach_id` y LEE la biblioteca compartida sin escribirla), `display_name`, `voice_provider`, `funciones_en_reserva_visibles` | dueño lee su fila; actualiza SOLO `display_name`, `voice_provider` y `funciones_en_reserva_visibles` (privilegio de columna: nadie se cambia el rol); sin INSERT para `anon`/`authenticated` |
| `disciplines` | Disciplinas deportivas. | `id` (smallint), `code` (`natacion`\|`ciclismo`\|`carrera`), `name`, `order_index` | lectura authenticated; escritura coach |
| `athlete_levels` | Niveles 1..10 (el "N" del catálogo). | `id`, `n` (1..10) | lectura authenticated |
| `zones` | Zonas del catálogo POR disciplina (para indexar workout_blocks). | `id`, `discipline_id` FK, `code` (`Z1`..`Z8`), `order_index` | lectura authenticated |
| `objectives` | Intención de la sesión dentro de la zona. | `id`, `code` (`mantenimiento`, `desarrollo_activar`, `desarrollo_habilidad`, `desarrollo_progresion`, `desarrollo_generico`), `parent_code`, `name` | lectura authenticated |
| `training_phases` | Catálogo de fases de periodización. | `id` 1..6, `code` (`base`, `especifico`, `pico`, `descarga`, `transicion`, `mantenimiento`), `color_hex`, `order_index` | lectura all |
| `level_thresholds` | Pace/W·kg de referencia que define Z4 y Z6 por (nivel × disciplina). | `level_id`, `discipline_id`, `z4_pace_seconds`, `z4_cycling_decimal`, `z6_*` | lectura authenticated |

OJO: hay DOS vocabularios de fase conviviendo. `training_phases.code` es el canónico (6 fases);
las tablas de metodología (`methodology_zone_templates.phase_code`,
`methodology_phase_guidance.phase_code`) aceptan además el legado `base/build/peak/race`
(CHECK documentado en `20260620200000_methodology_phase_directives.sql`).

## 2. Atletas y fisiología

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `athletes` | Atletas del coach (raíz del ownership). | `coach_id` FK profiles, `user_id` FK auth (vínculo app atleta, nullable), `first_name/last_name`, `modality` (`triathlon`\|`running_only`\|`cycling_only`\|`swimming_only`; NOT NULL DEFAULT `triathlon`, CHECK `athletes_modality_check` — **sin duatlón**, que sí existe en el motor: traducir SIEMPRE con `modalidadDeFicha`, `lib/periodization/modalidad.ts`), `available_days` int[] (1=lunes..7=domingo ISO), `weekly_hours_target`/`min`/`max`, `includes_gym`, `is_active`, `is_test`, `body_weight_kg`, `gender`, `menstrual_cycle_tracking`, `performance_limiter_swim/bike/run` (`vo2max`\|`economy`\|`strength`\|`none`), `recovery_cycle_weeks`, `photo_path`, `coach_notes` (EN RETIRADA: las notas del entrenador viven en `athlete_coach_notes`; 20261227110000 la vacía y le pone un CHECK a NULL; las lesiones, en `athlete_injuries`). **Email único** (índice parcial `athletes_email_unico` sobre `lower(email)` de las fichas con email, migración 20261014130000, aplicada): `handle_new_user` enlaza al atleta que se registra por su email y con dos fichas iguales el registro falla | coach dueño RW; atleta (user_id) lee su fila |
| `athlete_coach_notes` | (20261227100000, **SIN APLICAR**). Las notas PRIVADAS del entrenador. En su propia tabla porque el atleta lee su fila de `athletes` entera y la RLS no separa columnas. Sin nota no hay fila. Código: `lib/athletes/notas-privadas.ts` | PK `athlete_id` FK `athletes` (cascade), `notes`, `updated_at` | quien gestiona al atleta (su entrenador, responsable del club, super admin) RW; **el atleta, nada**: no añadirle política ni RPC |
| `athlete_injuries` | Lesiones del atleta. **Gestión de lesiones** (migración 20261022120000, aplicada 22-oct): el plan de gestión — `tejido`, `inicio`, `objetivo_gestion` («cómo la llevamos»; NULL = sin plan: lo que cambiaría sale como conflicto en «Aplicar»), `etapa_actual_id`, `alta_prevista`, `nota_para_atleta` (lo único de texto que verá el atleta). `status`/`resolved_on` DERIVADOS de la etapa (`estadoDesdeEtapas`, `lib/athletes/lesiones/etapas.ts`). `restrictions` retirada (20261022120100): vive en las etapas. El atleta la lee por `fn_mis_lesiones()` (20261024130000, aplicada 24-oct; el título, 20261024190000, **SIN APLICAR**), con su `title` (20261024190000) y sin `notes`; su SELECT directo se retira en 20261024130100 (**SIN APLICAR**, tras desplegar la app del atleta) | `athlete_id`, `body_zone`, `side`, `status`, `severity`, `title`, `notes` (privada), `started_on`, `resolved_on`, UNIQUE (`id`,`athlete_id`) | coach RW; atleta lee (hasta 20261024130100: también `notes`) |
| `injury_stages` | (20261022120000, aplicada 22-oct). Las ETAPAS de una lesión (aguda → controlada → vuelta → alta) con fechas previstas y reales, SUS restricciones (mismo vocabulario y CHECK `fn_injury_restrictions_valid`), las de solo aviso (`solo_aviso` ⊆ `restrictions`), sus excepciones a la matriz (`politica`, JSONB_SCHEMAS §6), su escalera de vuelta (`vuelta_family_id` → `workout_families`), umbral de dolor y criterio de paso. Lo que rige en una fecha: `etapaEnLaFecha` (nunca pasa sola) | `injury_id`+`athlete_id` FK compuesta (cascade), `orden` UNIQUE por lesión, `etapa`, `inicio/fin_previsto`, `inicio/fin_real`, `restrictions`, `solo_aviso`, `politica`, `vuelta_*`, `umbral_dolor`, `criterio_paso` | coach RW; atleta lee las suyas |
| `injury_race_decisions` | (20261022120000, **SIN APLICAR**). Qué decide con cada carrera dentro de la lesión: `mantener`·`sin_objetivo`·`no_va`·`pendiente`; el efecto va por SU participación (`athlete_goal_events`), aquí la decisión y lo de `antes` para devolverlo (`decidirCarrera`, `lesiones-escritura.ts`) | PK (`injury_id`,`carrera_id`), `athlete_id`, `decision`, `antes`, `nota` | coach RW |
| `injury_adjustments` | (20261022120000, aplicada 22-oct). Lo que ACEPTÓ «por lesión» en una vista previa (sustituir · reducir · vuelta · quitar · como_el_grupo) con antes/después y su porqué; enlaza el override del grupo y la aplicación (al deshacerla, `revertido_en`) | `injury_id`, `athlete_id`, `stage_id`, `assignment_id`, `slot_id`, `override_id`, `application_id`, `accion`, `antes`, `despues`, `porque` | coach RW |
| `injury_reports` | (20261024130000, aplicada 24-oct). El DOLOR que apunta el atleta mientras tiene una lesión: el 0-10 de la sesión (`sesion`) y «¿esta mañana, como siempre?» (`manana_siguiente`). Nunca cambia la etapa: la app del entrenador avisa con el umbral de su tejido (`lib/athletes/lesiones/dolor.ts`). Un trigger deja al atleta corregir solo su dolor y su nota, y al entrenador solo `visto_en` | `athlete_id`, `injury_id`+`athlete_id` FK compuesta (set null), `assignment_id` (UNIQUE con `tipo`), `fecha`, `tipo`, `dolor`, `como_siempre`, `nota`, `visto_en` | coach lee y marca visto; atleta inserta, lee y corrige los suyos en SUS sesiones |
| `athlete_discipline_levels` | Nivel N actual por disciplina (independientes entre sí). | (`athlete_id`,`discipline_id`) PK, `level_id` | coach RW; atleta lee |
| `athlete_physiology` | Fisiología para el TSS: `ftp_watts`/ritmo/CSS son el ESPEJO de un solo sentido de `athlete_thresholds` (`lib/athletes/threshold-sync.ts`; el atleta no puede cambiarlos, trigger de 20261011110000); la FC (`threshold_hr`, `max_hr`) es del atleta. | `athlete_id` PK, `ftp_watts`, `threshold_hr`, `max_hr`, `threshold_pace_s_per_km`, `css_swim_s_per_100m`, `updated_by` | tabla creada fuera de este repo (app atleta); policies no versionadas aquí (semántica no confirmada — revisar en remoto/`entrenos-atleta`) |
| `athlete_physiology_history` | FOTOS CON FECHA de los cinco valores del TSS de `athlete_physiology`: cada una vigente desde `valid_from` hasta la siguiente; el TSS de cada actividad usa la de su día (`getUmbralesPorFecha`, `lib/strava/metrics-sql.ts`). La escribe SOLO la base: trigger AFTER INSERT/UPDATE en `athlete_physiology` (una por día, la última; la primera de un atleta va al 1900-01-01 y vale hacia atrás) y la RPC `athlete_physiology_fechar` («vigente desde» un día pasado). Migración 20261016150000 (**sin aplicar** a 16-oct; sin ella el TSS usa el umbral actual para todo, como antes). | PK (`athlete_id`,`valid_from`), `ftp_watts`, `threshold_pace_s_per_km`, `css_swim_s_per_100m`, `threshold_hr`, `max_hr`, `created_at` | coach lee lo de sus atletas; atleta lee lo suyo; nadie escribe directo |
| `athlete_thresholds` | Umbral CANÓNICO por (atleta × disciplina) — FUENTE ÚNICA del umbral; lo escribe SOLO el coach (o lo adopta de una propuesta del atleta). Ancla de la traducción Z1–Z8 → ritmo/W·kg en las DOS apps (`zones-cascade.ts`, espejo). | (`athlete_id`,`discipline_id`) PK, `threshold_pace_seconds` (nat: s/100m; carrera: s/km), `threshold_cycling_decimal` (FTP W/kg). CHECK: al menos uno no nulo | coach RW; atleta lee lo suyo (20261011110000) |
| `athlete_threshold_proposals` | Propuesta de umbral del ATLETA → decide el coach (gana el entrenador; nunca pisa `athlete_thresholds`). 1 fila por (atleta, disciplina), upsert. | PK (`athlete_id`,`discipline_id`), `proposed_pace_seconds`, `proposed_cycling_decimal`, `status` (`pending`\|`adopted`\|`discarded`), `source` (`athlete_zones`\|`athlete_modeled_ftp`), `resolved_at/by` | coach lee+resuelve (solo cols status/resolved_*); atleta lee la suya; INSERT solo vía RPC `athlete_propose_threshold` |
| `zone_definitions` | % estándar de cada zona Z1–Z8 como fracción de la VELOCIDAD umbral (o del FTP). Umbral ≈ frontera Z4 (Z4 cruza el 1.0). | (`discipline_id`,`zone_code`) PK, `pct_low`, `pct_high`, `label`, `order_index` | lectura authenticated |
| `athlete_zone_overrides` | Override manual por zona concreta (nivel 3 de la cascada: nivel → umbral atleta → override). | (`athlete_id`,`discipline_id`,`zone_code`), `low_value`, `high_value` (nat/carrera en segundos, low=más lento; ciclismo W/kg low<high) | coach RW |
| `athlete_goal_events` | Eventos objetivo (carreras), de un atleta **o de un grupo** (`group_id`, migración 20261012400000: `athlete_id` es nullable con CHECK `num_nonnulls(athlete_id, group_id) = 1`; la de grupo nunca lleva `periodization_id`). Cada fila es la PARTICIPACIÓN en una carrera de `carreras` (`carrera_id` NOT NULL, `participa` = false es la baja de una del grupo; migración 20261014100000). Lo que cuenta para un atleta lo decide `lib/carreras/leer-carreras.ts::leerObjetivosEfectivos`. | `athlete_id`, `event_date`, `priority` (`A`=taper completo, `B`=taper 2-3 días, `C`=train-through), `distance` (`sprint`\|`olympic`\|`70.3`\|`ironman`\|`half_marathon`\|`marathon`\|`5k`\|`10k`\|`ultra`\|`custom`), `sport`, `target_ctl`, `tsb_target_race_day` (default +20), `periodization_id` FK nullable | coach RW; atleta lee |
| `athlete_groups` | **SIN APLICAR** (20261012400000). Grupo de atletas del coach y lo que decide: ciclo, días y horas de referencia (días y horas los resuelve `lib/periodization/horas-del-bloque.ts` para el motor: bloque → grupo → ficha). | `coach_id`, `name` (único por coach, sin mayúsculas), `color` (paleta fija), `recovery_cycle_weeks` (1..8), `available_days` int[], `weekly_hours_target` | coach RW; el atleta lee el suyo |
| `athlete_group_members` | (20261012400000). Pertenencia: un atleta, un grupo (PK `athlete_id`) + excepciones explícitas. | `athlete_id` PK, `group_id`, `ciclo_propio`, `objetivos_propios` (**sin uso desde 14-oct-2026**: las carreras del grupo se cambian una a una en `athlete_goal_events`; se borra con la migración que retire el espejo de la participación), `dias_horas_propios` | coach RW (atleta Y grupo suyos); atleta lee la suya |
| `tp_importaciones` | (20261014130100). Una importación del importador de TrainingPeaks: el sello de lo que escribió y lo que permite deshacerla (`lib/importacion-tp/aplicar-core.ts` / `deshacer-core.ts`). En F2/F4 las tablas de datos importados llevarán `importacion_id` aquí con ON DELETE CASCADE. Sin FK en los arrays de ids: la fila sobrevive a lo que borre el entrenador. | `coach_id`, `consentimiento_declarado_at` + `consentimiento_version` (el entrenador declara el de sus atletas), `atletas_creados` uuid[], `grupos_creados` uuid[], `pertenencias_antes` jsonb (filas de `athlete_group_members`), `resumen` jsonb, `deshecha_at` | coach RW (`coach_id = auth.uid()`); el atleta no la ve |
| `athlete_field_history` | Audit trail bidireccional de campos del perfil (quién cambió qué). | `athlete_id`, `field_name`, `old_value`/`new_value` (JSONB, valor del campo), `updated_by`, `updated_by_role` | coach lee; escribe la RPC `upsert_athlete_field_atomic` |
| `athlete_family_progress` | Peldaño actual del atleta en cada familia de entrenos (1..10, mismo rango que `workouts.variation_index`). | (`athlete_id`,`family_id`), `current_level`, `inferred` (true=heurística), `last_assigned_at`, `last_microcycle_id` | coach RW (vía RPC `upsert_athlete_family_progress`) |

## 3. Periodización — macro (plan)

Cadena de ownership completa: `periodizations → athletes.coach_id = auth.uid()`;
cada nivel inferior la hereda vía JOIN (o helper `fn_*`).

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `periodizations` | Plan de un atleta para un periodo — **o de un grupo** (`group_id`, migración 20261013200100 **SIN APLICAR**: `athlete_id` pasa a nullable con CHECK de dueño único; el plan de un atleta que recibe el de su grupo lleva `group_plan_id`). Los listados usan `athletes!inner`, así que un plan de grupo no aparece en ellos. | `athlete_id` FK, `name`, `start_date`, `end_date`, `methodology_id` FK nullable, `recovery_cycle_weeks_override`, `notes` | coach dueño all; atleta lee |
| `group_plan_slots` | **SIN APLICAR** (20261013200100). Los HUECOS del plan del grupo: día, disciplina, familia + peldaño y entreno de referencia; cada atleta recibe el de su nivel (`lib/grupos/resolver-hueco.ts`). Borrado blando (`borrado_en`), `revision` sube en cada cambio. | `periodization_id`, `microcycle_id`, `day_of_week`, `discipline`, `family_id`, `peldano`, `workout_id`, `nivel_ref`, `titulo`, `fijado`, `revision`, `tipo_sesion` (suave·larga·series·tecnica·gym, guardado al ponerlo — 20261022120000; NULL = se deduce, `lib/athletes/lesiones/tipo-de-sesion.ts`) | coach RW |
| `group_plan_applications` | **SIN APLICAR** (20261013200100). Cada «Aplicar» del plan del grupo: versión, resumen de la vista previa y los lotes de deshacer de cada atleta. | `periodization_id`, `version`, `resumen`, `lotes`, `deshecho_en` | coach RW |
| `group_slot_overrides` | **SIN APLICAR** (20261013200100). Lo que el entrenador cambió a mano en UN atleta sobre un hueco del grupo (quitado/cambiado/movido) con lo que tenía el grupo; un conflicto es `revision_vista < revision` del hueco. | `athlete_id`, `slot_id` (único juntos), `tipo`, `assignment_id`, `revision_vista`, `antes`, `despues` | coach RW |
| `mesocycles` | Bloque de 3–6 semanas con fase asignada. | `periodization_id` FK, `phase_id` FK training_phases, `start_date/end_date`, `order_index`, `loading_pattern` (`4+1`\|`3+1`\|`2+1`\|`1+1`\|`custom` — patrón de semanas carga+descarga), `weekly_hours_target` (override del bloque; NULL = hereda las del grupo del atleta, salvo excepción `dias_horas_propios`, y si no `athletes.weekly_hours_target` — `horasDelBloque`, lib/periodization/horas-del-bloque.ts, la usa el sembrado de volumen), `coach_block_mode` (`base`\|`calidad`\|`descarga`\|`afinamiento`), `coach_limiter_discipline` (`natacion`\|`ciclismo`\|`carrera`; override del bloque, NULL = hereda `athletes.performance_limiter_*`), `coach_block_objective` (frase ≤500), `coach_block_adjusted` bool | coach dueño all; atleta lee |
| `mesocycle_discipline_intent` | Intención del coach POR DISCIPLINA en un bloque; la EXISTENCIA de la fila = "participa". Única capa donde `gimnasio` es disciplina de primera clase. | PK (`mesocycle_id`,`discipline_code` texto: `natacion`\|`ciclismo`\|`carrera`\|`gimnasio`), `intent_text` ≤500, `quality_emphasis` −2..+2, `quality_band` (`mid`\|`high`\|NULL); con 20261014163000 la casilla del mapa de temporada: `phase_code` (fase de resistencia o de fuerza), `focus_zone` Z1..Z8 (con 20261017120000, varias separadas por comas: `Z5,Z7`), `load_mode` (`normal`\|`sin_carga`); sin filas en un bloque = los 4 deportes en blanco | coach all (con 20261014163000, también el plan de un grupo vía `fn_mesocycle_managed_by_coach`); atleta lee |
| `plan_warnings` | Avisos PERSISTIDOS del motor de periodización (delete+insert idempotente por plan en cada generación de la foto). | `periodization_id` FK, `code` estable (`ventana_insuficiente`, `horas_asumidas`, `nivel_asumido`, `sin_evento`, `calendario_ajustado`…; UNIQUE por plan), `message` | coach dueño all |
| `coach_dial_overrides` | Diales del coach por plan. | `plan_id` FK periodizations, `dial_name` (`volume_vs_intensity`, `progresion_base_vs_especifico`, `limiter_emphasis`), `value` ∈ [−1,1] | coach dueño |
| `period_objectives` | Objetivos por periodo (Modo B), texto libre por disciplina + delta propuesto por el modelo. | `plan_id`, `discipline`, `week_from/to`, `free_text`, `zone_weight_delta` (JSONB, ver JSONB_SCHEMAS), `volume_delta_pct`, `status` (aplica solo si `accepted`), `confidence` (`[evidencia]`\|`[heuristica]`) | coach dueño |
| `periodization_day_preferences` | Día fijo semanal por (plan × disciplina × tipo de sesión); el scheduler lo obedece ANTES de sus heurísticas. **Multi-calidad** (migración `20260803150000`): `larga` única por disciplina (índice parcial, fijar otro día la MUEVE); `calidad` hasta 3 días por disciplina (UNIQUE incluye `day_of_week`; tope 3 en zod, no en SQL). | `periodization_id`, `discipline_id`, `slot_kind` (`larga`\|`calidad`), `day_of_week` 1..7 ISO | coach dueño all (atleta o, con la migración `20261018150000_day_preferences_del_grupo`, NO APLICADA, también el plan de un GRUPO: su semana tipo, `fn_periodization_managed_by_coach`) |
| `coach_week_pattern` | **Semana tipo del COACH** (default reutilizable, migración `20260803161009`, APLICADA — la tabla existe en remoto, comprobado 2026-08-29): mismo vocabulario que day_preferences pero por coach; al crear un plan se SIEMBRA en `periodization_day_preferences` (propone-no-pisa: nunca pisa preferencias explícitas; editar el default no toca planes existentes). Mismo modelo multi-calidad. | `coach_id` FK auth.users, `discipline_id`, `slot_kind`, `day_of_week` | coach directo (`coach_id = auth.uid()`) all |
| `plan_templates` | **Plantilla/esqueleto de periodización** (L1 de plantilla→adaptador, migración `20260803161058`, APLICADA — la tabla existe en remoto, comprobado 2026-08-29): SIN atleta y con tiempo RELATIVO; se instancia a plan real anclada por fecha de inicio o por evento-A-al-final. | `owner_user_id` FK profiles, `name` 1-80, `notes`, `methodology_id` FK nullable, `target_event_type` (vocabulario `GoalDistance`) | coach directo all |
| `template_blocks` | Bloques relativos de una plantilla (semanas, no fechas). | `template_id` FK cascade, `position` 0-based, `phase_id` FK training_phases, `weeks` >0, `loading_pattern`, `coach_block_mode`, `coach_block_objective` ≤500, `coach_limiter_discipline` | coach vía template (1 salto) |
| `template_week_pattern` | Semana tipo DE LA PLANTILLA (viaja con el esqueleto; espejo de day_preferences, mismo modelo multi-calidad). | `template_id` FK cascade, `discipline_id`, `slot_kind`, `day_of_week` | coach vía template (1 salto) |

## 4. Periodización — micro (semana y calendario)

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `microcycles` | Semana (`week_start` = lunes). | `mesocycle_id` FK, `week_start` (UNIQUE por meso), `microcycle_type` (`CARGA`\|`IMPACTO`\|`REC` — sin CHECK en BD, contrato del orquestador), `target_tss`, `notes` | coach all; atleta lee |
| `microcycle_plan_volume` | Plan semanal por disciplina ANTES de los entrenos individuales (dimensión HORAS de la "foto"). | (`microcycle_id`,`discipline_id`) UNIQUE, `planned_duration_s`, `planned_sessions_count`, `planned_distance_m`, `is_manual_override`, `notes` | coach all / atleta lee (helpers `fn_microcycle_*`) |
| `microcycle_zone_targets` | % objetivo por zona de la semana. Sembrado desde `methodology_zone_templates`; el coach puede pisar (`is_manual_override=true` = no re-sembrar). | (`microcycle_id`,`zone_code` `Z1`..`Z8`), `target_pct` | coach all; atleta lee |
| `microcycle_zone_distribution` | Matriz semanal: nº sesiones por (zona × disciplina) — reproduce las celdas "NN-B-CCC" del Excel. | `microcycle_id`, `discipline_id`, `zone_id` FK zones, `planned_sessions_count` | coach all; atleta lee |
| `microcycle_tests` | Tests programados de la semana (texto libre estructurable). | `microcycle_id` PK (1:1), `description` | coach all; atleta lee |
| `workout_assignments` | Sesión planificada en el calendario: un workout del catálogo O una sesión compuesta O descripción libre. | Vínculo con el plan del grupo (20261013200100, **SIN APLICAR**): `group_slot_id`, `group_slot_revision`, `group_application_id`, `grupo_aviso`. `microcycle_id` FK, `scheduled_date/time`, `workout_id` FK nullable, `session_id` FK workout_sessions nullable, `custom_description` (CHECK: workout_id o custom_description), `status` (`planned`\|`completed`\|`skipped`), `generated_status` (NULL=normal, `pending`\|`accepted`\|`rejected` para generadas por resolveOrGenerate), `planned_tss`, `planned_duration_s`, `actual_tss` + `actual_tss_source` (`coach`\|`strava`), `completed_at` + `completed_by` (`athlete`\|`coach`\|`strava`) — «hecho» = `status='completed'` ⇔ `completed_at` (trigger + CHECK; emparejar una actividad la completa, 20261011110100), `athlete_rpe` (0-10), `athlete_feeling`, `athlete_feedback`, `override_warmup_session_id`/`override_cooldown_session_id` | coach all (cadena); atleta lee y actualiza feedback SOLO vía RPC `athlete_log_assignment` |

## 5. Catálogo de entrenos (biblioteca)

Jerarquía: `workout_families` (entreno lógico, ata 10 niveles) → `workout_blocks` (celda del
Excel: disciplina × zona × objetivo × nivel) → `workouts` (peldaños/variaciones del bloque).

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `workout_families` | Familia = identidad del entreno lógico; ancla canónica el block N10. | `discipline_id`+`zone_id`+`objective_id`+`owner_user_id` (UNIQUE; owner NULL = seed canónico), `canonical_block_id` FK, `name`, `scaling_rule` **JSONB** (regla de escalado canónica; NULL → default del motor) | lectura authenticated; escritura coach |
| `workout_blocks` | Celda del catálogo con su dosis objetivo. | `discipline_id`, `zone_id`, `objective_id`, `level_id`, `name` (canónico; `notes` legado), `target_duration_seconds` XOR `target_volume_meters` (nat en metros), `zone_volume_seconds/meters`, `estimated_tss`, `structure` **JSONB** (semilla; mismo esquema que workouts.structure), `progression_rules` **JSONB** (legado, fuente canónica ahora en family.scaling_rule), `progression_proposal_source`, `progression_rules_accepted_at`, `family_id` FK, `level_locked`, `derived_from_canonical_at`, `default_warmup/cooldown_session_id`, **`is_whole_workout`** (bool: el bloque ES la sesión entera — exige las dos piezas en NULL, restricción `workout_blocks_entreno_completo_sin_piezas`; `false` + piezas NULL significa «todavía no se le han puesto»), `owner_user_id`, `progression_mechanic` (`densidad`\|`consolidacion`\|`mixta`\|`plana`, DERIVADA), `hardness_span` (DERIVADA) | lectura authenticated; escritura coach |
| `workouts` | Peldaño concreto (variación del bloque). ~2.672 filas. | `block_id` FK, `variation_index` (1..10, peldaño), `description` (notación del entrenador; ESCALA por nivel), `structure` **JSONB** + `structure_status` (`parsed`\|`partial`\|`manual`\|`unparsed`), `peldano_locked`, `parent_workout_id` FK self + `source` (`coach`\|`llm_variation`\|`voice`; NULL=catálogo histórico), y las 9 columnas de dureza DERIVADAS de structure (`measure_unit` `'s'`\|`'m'`, `zone_amount`, `recovery_amount`, `longest_bout`, `pieces`, `density`, `continuity`, `hardness` ∈[0,1], `metrics_computed_at`) — NUNCA editarlas a mano (ver migración 20260802130000) | lectura authenticated; escritura coach |
| `workout_variations` | CACHÉ de variaciones resueltas (nivel × semana) de cada block; la genera `generateAllVariations` (lib/library/variation-cache.ts). | `block_id`, `level_n`, `week_in_meso`, `structure` **JSONB**, `computed_*` | lectura authenticated; escritura coach |
| `workout_sessions` | Sesión compuesta multi-segmento (p. ej. bricks) o plantilla de calentamiento/vuelta a la calma. | `name`, `discipline_id` (disciplina líder), `level_id`, `kind` (`session`\|`template`), `piece_kind` (creada directo en remoto, sin migración local — distingue tipo de pieza de biblioteca; valores no confirmados en SQL, ver lib), `total_duration_estimate_s`, `owner_user_id` (NULL = seed) | lee: seed o dueño; atleta ve las visibles vía `fn_session_visible_to_athlete`; escribe dueño |
| `session_segments` | Segmento ordenado de una sesión. | `session_id` FK, `position` (UNIQUE por sesión), `segment_kind` (`warmup`\|`main`\|`cooldown`\|`transition`\|`free`), `workout_id` FK nullable XOR `custom_description`, `duration_seconds`, `volume_meters`, `notes`. **NO existe `drill_config`** | hereda de la sesión |
| `workout_tags` | Catálogo de tags por dimensión. | `code`, `dimension`, `label` | lectura authenticated |
| `workout_tag_assignments` | Tags por block. | (`block_id`,`tag_id`), `source` (`manual`\|`ai_suggested`…) | lectura authenticated; escritura coach |
| `workout_session_tags` | Tags por sesión. | (`session_id`,`tag_id`) | ídem |
| `workout_block_audit` (VIEW) | Auditoría del catálogo: shape/bucket/placeholder/progresión por block. | `block_id`, `discipline_code`, `zone_code`, `objective_code`, `level_n`, `shape`, `bucket`, `has_placeholder`, `has_progression` | hereda de tablas base |
| `_migrate_7c_backup` | Backup temporal de una migración de estructuras (histórico). No usar. | `block_id`, `original_structure` | — |

## 6. Metodologías de entrenamiento

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `training_methodologies` | Catálogo de metodologías seleccionables en el plan; la IA lee `ai_system_instructions`. | `code` (`polarized_80_20`, `threshold_sweet_spot`, `pyramidal`, `friel`, `block_issurin`, `linear_matveyev`, `cejuela` — ancla del proyecto), `name`, `description_*`, `when_(not_)to_use`, `coach_tips`, `evidence_summary`, `ai_system_instructions`, `applicable_sports`, `applicable_modalities`, `is_active` | lectura authenticated; escritura coach |
| `methodology_zone_templates` | % objetivo de tiempo semanal por zona para (metodología × fase × banda de distancia). Suma ≈100 por grupo. | (`methodology_id`,`phase_code`,`zone_code`,`distance_band`), `target_pct`, `distance_band` (`long`\|`short`\|`all`) | lectura authenticated; escritura coach |
| `methodology_phase_guidance` | Directrices por (metodología × fase): guía para la IA + directivas estructuradas. | `methodology_id`, `phase_code` (acepta legado `base/build/peak/race` y canónico), `ai_guidance`, `weekly_pattern`, `phase_focus`, `warnings[]`, `tss_weekly_min/max`, `quality_sessions_per_week`, `deload_volume_reduction_pct`, `taper_strategy` (`volume_down_intensity_hold`\|`volume_and_intensity_down`\|`intensity_first`), `continuity_target_by_zone` **JSONB** (zona → `fragmentado`\|`mixto`\|`continuo`) | lectura authenticated; escritura coach |

## 7. IA — conversaciones y propuestas

Doctrina "propone-no-pisa": la IA escribe PROPUESTAS (`pending`); solo la aceptación del coach
materializa (RPCs atómicas).

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `ai_conversations` | Hilo de chat por usuario y superficie. | `user_id`, `surface` (`chat`\|`library`\|`planning`), `title`, `updated_at` | dueño (user_id) all |
| `ai_messages` | Mensaje del hilo. | `conversation_id` FK, `role` (`user`\|`assistant`\|`tool` — convención OpenAI), `content`, `tool_calls` JSONB (el nombre de cada tool va dentro), `citations` **JSONB** (Citation[], ver JSONB_SCHEMAS), `agent_id`/`agent_name` (migración 20260626190000, APLICADA — las dos columnas existen en remoto, comprobado 2026-08-29) | dueño del hilo |
| `ai_plan_proposals` | Propuesta del ORQUESTADOR (macro/meso/micro). 1 propuesta por generación; el macro guarda aquí la estructura ANTES de materializar. | `athlete_id`, `periodization_id`, `mesocycle_id` nullable, `input_snapshot` **JSONB**, `proposed_assignments` **JSONB** (forma según modo, ver JSONB_SCHEMAS), `quality_score` 0-100, `score_breakdown` **JSONB**, `score_warnings[]`, `coach_decision` (`pending`\|`accepted`\|`accepted_auto`\|`rejected`), `coach_decision_at`, `coach_feedback`, `is_gold_standard` (solo accepted sin edits + score ≥80), `ai_model/ai_cost_usd/ai_duration_ms/ai_rationale` | coach dueño (vía athlete) |
| `ai_assignment_decisions` | Tracking granular por entreno propuesto dentro de un ai_plan_proposals (accept/swap/move/reject) para mejorar la IA. | `proposal_id` FK, `proposed_block_id/date/discipline_id`, `decision`, `final_block_id/date`, `feedback` | coach dueño |
| `ai_workout_proposals` | Propuesta de ENTRENO individual del copiloto de chat (para un día concreto). | `user_id`, `microcycle_id` FK, `scheduled_date/time`, `workout_id` nullable (existente) O `session_id` O `proposed_workout_structure` + `proposed_workout_meta` **JSONB** (workout nuevo; ver JSONB_SCHEMAS), `batch_id` (aceptar semana entera), `status` (`pending`\|`accepted`\|`rejected`), `assignment_id` FK (tras aceptar), `decided_at`, `rationale`, `conversation_id` | dueño (user_id=coach) |
| `ai_usage` | Coste por llamada IA. | `user_id`, `kind` (`chat`\|`voice`\|`variation`\|`modify`\|… abierto), `model`, tokens, `cost_usd`, `cost_sonnet_usd` (coste hipotético comparativo), `metadata` JSONB | dueño |
| `ai_voice_transcripts` | Log de transcripciones de voz (QA). | `user_id`, `conversation_id`, `text`, `duration_ms` | dueño |

## 8. Knowledge / RAG

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `knowledge_documents` | Documento fuente de doctrina. | `title`, `category`, `description`, `source`, `methodology_code` (NULL=transversal; si no, SOLO se recupera con esa metodología activa), `sport_code` (NULL=transversal; aísla doctrina por deporte), `edition` (etiqueta libre "Edición 2026", NULL=sin dato), `effective_on` (fecha desde la que el CONTENIDO rige — no la de impresión del PDF, NULL=sin dato; migración `20260829161404`) | lectura authenticated; escritura service_role + coach (migración 20260723120000) |
| `knowledge_chunks` | Chunk embebido (pgvector 1536, índice HNSW coseno). | `document_id` FK, `chunk_index`, `content`, `heading` (ancla del deep-link de citas), `embedding` vector(1536) — modelo `text-embedding-3-small`, `metadata` JSONB (hoy siempre `{}`, reservado) | ídem |

## 9. Actividades: Strava, intervals.icu y TrainingPeaks

**Una actividad = una sesión hecha, con N filas de fuente** (`strava_activities`,
`intervals_activities` y `trainingpeaks_activities`). NADIE lee una tabla de fuente directamente: todo pasa por
`lib/actividades/leer.ts` (las dos apps), que detecta la misma sesión y la funde campo a
campo. Regla de la base: una fila de `intervals_activities` con `matched_strava_id` NO es
una actividad (es una fuente más de la de Strava). Diseño:
[`specs/actividades-multifuente/diseno.md`](../specs/actividades-multifuente/diseno.md).

Las de Strava las pobla la app del ATLETA vía RPCs `strava_*` (SECURITY DEFINER, definidas
directamente en remoto; ver RPC_REFERENCE); las de intervals.icu, su traída
(`/api/intervals-icu/sync`, con la sesión del atleta).

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `strava_connections` | Tokens OAuth por atleta (1:1). SENSIBLE: no exponer a agentes. | `athlete_id` PK, `strava_athlete_id`, `access_token`, `refresh_token`, `expires_at`, `scope` | sin policies de cliente conocidas en este repo; acceso vía RPCs (semántica no confirmada — revisar) |
| `strava_activities` | Actividad importada (resumen). | `id` (id de Strava), `athlete_id`, `sport_type`, `start_date(_local)`, `distance_m`, `moving_time_s`, `elapsed_time_s`, `average_*`/`max_*` (hr, watts, speed, cadence), `weighted_average_watts`, `kilojoules`, `suffer_score`, `pool_length`, `tss` + `if_factor` (calculados por `lib/strava/metrics-backfill.ts`), `matched_assignment_id` FK + `manual_pair` (emparejado con el plan) | atleta dueño escribe (vía RPC); coach lee |
| `strava_activity_details` | Detalle 1:1 (JSONB crudos de la API de Strava). | `activity_id` PK, `laps`, `splits_metric`, `streams`, `best_efforts`, `hr_zone_buckets`, `power_zone_buckets` (ver JSONB_SCHEMAS §7) | ídem |
| `strava_athlete_meta` | Zonas y stats del atleta en Strava (1:1). | `athlete_id` PK, `hr_zones`, `power_zones`, `stats` JSONB | ídem |
| `intervals_activities` | Actividad traída de intervals.icu (que la recibe del reloj: Garmin, COROS…). | `id` TEXT (`i…`), `athlete_id`, `source` (plataforma de origen), `external_id`, `strava_id`¹, resúmenes (`average_*`, `max_*`, `training_load` = su carga, `intensity`), `tss` + `if_factor`¹ (NUESTRO, si es la representante), `matched_strava_id` FK (gemela de Strava), `matched_assignment_id` FK + `manual_pair`¹, `datos`¹ JSONB (la actividad entera de su API) | atleta y su coach: todo (el atleta escribe la traída) |
| `intervals_activity_details`¹ | Detalle 1:1 de la de intervals.icu, con la forma del de Strava. | `activity_id` PK FK, `hr_zone_buckets`, `power_zone_buckets`, `pace_zone_times`, `streams` (compactados a 1 s), `laps` | ídem |
| `trainingpeaks_activities`² | Lo hecho que el entrenador importa de TrainingPeaks (histórico, SIN HORA: solo `workout_day`). Sin triggers: nunca marca hecha una asignación. Se borra por sello al deshacer la importación. | `id` TEXT (`tp-<uuid>`), `athlete_id` FK, `importacion_id` FK → `tp_importaciones` (cascada), `huella` (único por atleta), `workout_day`, `start_date_local` (GENERADA: medianoche UTC del día), `sport_type` (estilo Strava), medidos con los nombres de `strava_activities` (`moving_time_s`, `distance_m`, `average_*`/`max_*`, `kilojoules`, `average_speed_ms`, `max_cadence`), `rpe`, `sensacion`, `comentario_atleta`, `comentario_entrenador`, `tss` + `if_factor` (NUESTROS, solo si va sola), `tss_tp` + `if_tp` (referencia, nunca carga), `datos` JSONB (la fila del CSV) | coach: todo (permisos: `select, insert, delete` + `update (tss, if_factor)`); atleta: leer y actualizar solo `tss`/`if_factor`; nada a `anon` |
| `trainingpeaks_mmp`³ | La potencia máxima por duración (MMP) de una sesión de TrainingPeaks, calculada EN EL NAVEGADOR del entrenador de la serie de vatios de su fichero .FIT. Solo lo agregado, nunca la serie. La lee la curva de potencia para las salidas sin streams. | `actividad_id` PK FK → `trainingpeaks_activities` (cascada), `importacion_id` FK → `tp_importaciones` (cascada; SU sello, que puede no ser el de la sesión), `mmp` JSONB (`{"<segundos>": vatios}`, forma en `lib/strava/mmp-guardada.ts`; CHECK: objeto no vacío, claves en segundos, vatios > 0) | coach de la sesión: `select, insert, delete` (el sello, una importación suya); atleta: leer lo suyo; sin UPDATE; nada a `anon` |

³ Migración `20261015150000` (**sin aplicar**, F5 del importador). Sin ella la curva y deshacer no la echan de menos (no puede haber nada guardado); el importador con ficheros de entreno da el error por el camino normal. Por qué tabla aparte y no columna: su cabecera.

² Migración `20261014140000` (aplicada el 2026-10-14). Reglas de fusión: `lib/actividades/reglas.ts`
(`TP_RELLENA_MEDIDO`, `TSS_RESPALDO_TP`) y propuesta §3.1 de `specs/importador-tp-atletas/`.

¹ Migración `20261013100000` (sin aplicar a 2026-10-13). El «hecho» de una asignación
(`completed_by`/`actual_tss_source = 'actividad'`) sale de sus actividades de las DOS
tablas desde `20261013100100`; antes, solo de Strava (valor `'strava'`).

## 10. Corpus histórico (lo planificado de TrainingPeaks y el resumen de temporada)

**Aplicada en producción el 15-oct** (migración `20261015090000_corpus_temporadas.sql`, F4 del importador). Tablas
`corpus_*` **sin clave ajena al plan vivo**: la única unión con lo vivo es `corpus_identidad`.
RLS: solo el entrenador que lo importó (`corpus_perfiles.coach_id = auth.uid()`; las otras tres
heredan por su perfil); **la app del atleta no lee nada** y nada a `anon`. Diseño y esquema
exacto: [`specs/importador-tp-atletas/propuesta.md`](../specs/importador-tp-atletas/propuesta.md)
§3.2; probada sobre Postgres en memoria en `lib/corpus/migracion-corpus.test.ts`.

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `corpus_perfiles` | Un SEUDÓNIMO por atleta, del entrenador que importó su histórico. | `id`, `coach_id` (default `auth.uid()`) | coach dueño: `select, insert, delete` |
| `corpus_identidad` | La ÚNICA unión seudónimo ↔ `athletes.id` (1:1 en los dos sentidos). Trigger de OLVIDO `corpus_identidad_olvido` (`private.corpus_olvidar_perfil`, SECURITY DEFINER): al borrarse —a mano o en cascada con la ficha— borra el perfil y, en cascada, todo lo suyo. | `perfil_id` PK FK, `athlete_id` UNIQUE FK (cascada) | dueño del perfil: `select, insert, delete`; al crearla, además `fn_athlete_managed_by_coach(athlete_id)` |
| `corpus_sesiones` | Lo PLANIFICADO de cada fila de `workouts.csv` (las 6 columnas de TP). Nada ejecutado: CHECK `corpus_sesiones_es_planificada` (la frontera de `filaDeCrudo`). Se borra por sello al deshacer. | `perfil_id`, `importacion_id` FK → `tp_importaciones` (cascada), `huella` (UNIQUE por perfil; CHECK: empieza por `perfil_id\|`, nunca por el id del atleta), `workout_day`, `tipo`, `titulo`, `descripcion`, `duracion_planificada_h`, `distancia_planificada_m` | dueño del perfil: `select, insert, delete`; al insertar, el sello tiene que ser una importación suya |
| `corpus_temporadas` | Una por perfil y temporada (corte del 1-jul, calculado por `temporadaDe`): el perfil anónimo de entonces, el RESUMEN del modelo con procedencia y el VEREDICTO del entrenador encima. Sin sello. | UNIQUE (`perfil_id`, `desde`), `hasta` (≤ 365 días), `perfil_entonces` jsonb, `resumen` jsonb, `estado` (`pendiente`\|`generado`\|`error`), `modelo`, `coste_usd` numeric(10,6), `error_mensaje`, `generado_at`, `veredicto` (`pendiente`\|`confirmado`\|`corregido`), `veredicto_texto`, `veredicto_at` | dueño del perfil: `select, insert, delete` + UPDATE solo de las columnas que cambian tras crearla (no `perfil_id`/`desde`/`hasta`) |

## 11. Preparar carrera (catálogo común, peticiones públicas, informes)

Migraciones `20261127100000_preparar_carrera.sql` (solo crea; por el MCP) y
`20261127110000_preparar_carrera_a_mano.sql` (amplía los CHECK de `consentimientos` y las
funciones que borran; la pega el dueño). **Sin aplicar a 27-nov-2026.** Diseño:
[`specs/preparar-carrera/DISENO.md`](../specs/preparar-carrera/DISENO.md); forma de los
jsonb: `lib/preparacion-carrera/modelo.ts`; prueba: `lib/preparacion-carrera/migracion-preparar-carrera.test.ts`.

| Tabla | Propósito | Columnas clave | RLS |
| --- | --- | --- | --- |
| `carreras_catalogo` | El catálogo COMÚN y público: una fila por carrera y edición. | `clave`+`edicion` (único), `deporte`/`distancia` (vocabulario de `carreras`), `fecha`, `fecha_estado`, `lat`/`lon`, `recorrido`/`avituallamientos`/`cortes`/`clima_tipico` jsonb, `normativa_*`, `fuentes` jsonb (URL por dato), `visible`, `verificado_at` | `anon` y `authenticated` leen lo `visible`; entrenador/admin lee todo y escribe; borrar, solo `service_role` |
| `carreras.catalogo_id` | La carrera del calendario apunta a su ficha (opcional, `on delete set null`). | — | la de `carreras` |
| `peticiones_informe` | La petición pública sin cuenta (doble confirmación). | `coach_id`, `email`, `catalogo_id`, `fecha_carrera`, `tramo_edad`, `actualizar_d7`, `respuestas` (tramos, sin salud), `confirmacion_hash`/`_caduca_at`, `confirmado_at`, `derechos_hash` | entrenador: las suyas confirmadas, solo columnas sin fichas ni respuestas; nada a `anon`; escribe solo RPC |
| `destinatarios_comerciales` | La lista comercial del entrenador (LSSI 21), sin enlace a la petición. | `coach_id`+`email` (único), `carrera_nombre`, `consentido_en`, `confirmado_en`, `baja_hash` | entrenador: la suya, sin `baja_hash`; escribe solo RPC |
| `informes_carrera` | El informe de un atleta o de una petición. | `athlete_id` XOR `peticion_id`, `catalogo_id`, `carrera_id`, `version`, `estado`, `entradas`, `entradas_ia` (CHECK: sin identidad), `cifras`, `secciones`, `clima_origen`, `regenerar_at`, `cambios`, `notificado_at` | atleta: los suyos; entrenador: los de sus atletas; los de peticiones, nadie con sesión |
| `consentimientos` (+`peticion_id`, `destinatario_id`, `confirmado_en`) | La prueba de las casillas públicas, por petición; bloqueada al borrarse. | tipos `informe_carrera`, `comunicaciones_entrenador`; origen `formulario_publico` (CHECK de la 2.ª) | como antes |
| `private.informes_peticiones` · `informes_parametros` · `exclusiones_comerciales` · `preparar_envios` | Contadores del límite, interruptor y topes, lista de exclusión (huella del correo), registro de envíos. | — | sin acceso por la API |
