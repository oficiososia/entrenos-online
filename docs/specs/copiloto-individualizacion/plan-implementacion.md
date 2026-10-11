# Plan de implementacion: copiloto de individualizacion

> Revisado 2026-10-11: de sus anclas, `foundation.md` y `revision-mockup.md` están
> archivados en [`../../_archivo/specs/copiloto-individualizacion/`](../../_archivo/specs/copiloto-individualizacion/),
> y `objetivos-y-diales.md`, `consulta-ia.md` y `analisis-modelo.md` nunca se versionaron.
> Cayeron en `b4aa91a` (2026-08-21): `macro-quality-battery.ts`, `macro-structure.ts`,
> `profile-divergence.ts`, `lib/planning/plan-quality-score.ts` y
> `lib/orchestrator/llm-caller.ts`. Las migraciones reales son
> `20260701090000_athlete_profile_v2.sql` y
> `20260701120000_methodology_zone_templates_distance_band_column.sql`;
> `volume-adjust-card.tsx`, `load-adjust-card.tsx` y `zone-distance-specificity.test.ts` no
> existen. Lo construido lo cita `lib/periodization/zone-emphasis.ts`.

> Estado: **plan maestro, listo para ejecutar por fases**.
> Fecha: 2026-07-01. Ancla de lectura previa: `foundation.md`, `diseno.md`,
> `parametros-y-variables.md`, `revision-mockup.md`, `objetivos-y-diales.md`,
> `consulta-ia.md` y `analisis-modelo.md`.
> Este documento **integra y actualiza** el plan por fases de `diseno.md` seccion 5
> con: (A) el modelo de control redefinido (3 diales + objetivos por periodo +
> consulta IA), (B) la decision de modelo de IA y su migracion provider-agnostic,
> y (C) el motor de enfasis por fases. Donde haya conflicto con `diseno.md`, manda
> este documento y las decisiones LOCKED de `parametros-y-variables.md`.

> [!WARNING]
> **`npm run eval:macro-quality` ya no existe: el GATE entre fases de este plan
> apunta a un instrumento demolido.** La batería
> `scripts/eval/macro-quality-battery.ts` cayó el **2026-08-21** en `b4aa91a`
> (*«caen la batería vieja y los pipelines del wizard — 14.500 líneas, con luz
> verde del coach»*), y el alias de npm se retiró el **2026-08-29** en
> `c7b98fd`, cuando ya no quedaba fichero al que apuntar. Afecta a §0 («Estado
> real del repo», que aún lo da por existente), a la regla de §2 y a las nueve
> líneas **GATE:** de las fases: hoy **ninguna** se puede ejecutar.
>
> **No hay reemplazo decidido** — elegir el gate nuevo es decisión de producto,
> no de limpieza. Candidato *sin decidir*, anotado sólo para que quien retome
> esto no empiece de cero: `scripts/eval/build-plans-v2.ts` (viva y trackeada)
> corre los mismos 12 escenarios con los mismos gates, pero por el camino de
> producción; se lanza a mano, sin alias de npm — ver
> [`docs/specs/nucleo-rediseno/diff-baterias.md`](../nucleo-rediseno/diff-baterias.md).
> `plan-quality-battery.ts` sí sigue viva y con alias
> (`npm run eval:plan-quality-battery`), pero mide otra cosa: no es el gate macro.

---

## 0. Estado real del repo (lo que YA existe)

Antes de planificar, lo que esta hecho y cableado hoy (verificado contra el codigo, no supuesto):

**Motor de periodizacion (parcial, con correcciones ya en `main`):**
- `lib/periodization/seed-plan-volume-core.ts`, `foto-fill-core.ts`, `seed-target-tss-core.ts`, `target-tss.ts` existen y son deterministas.
- Correcciones **A2** (guardarrail global de deload) y **A3** (taper en franja 41-60%) ya estan en `main` (commit `e1816d5`).
- Migracion `20260630120000_zone_templates_distance_band.sql` presente sin aplicar (untracked) + test `zone-distance-specificity.test.ts` (untracked). Cubren parte de P0.3 (recalibrar zonas por distancia/banda).

**Bucle de calidad:**
- `npm run eval:macro-quality` existe (`scripts/eval/macro-quality-battery.ts`), con reporte en `_macro-quality-report.json`. Es el GATE entre fases.
- `plan-quality-battery.ts`, `plan-quality.ts` (archivo 2026-10-11-scripts-versionados), `integration.ts`, `macro-structure.ts` existen. Rubrica de 2 ejes (correccion + diversidad) operativa (commit `841d7fb`).
- **No existe** `scripts/eval/profile-divergence.ts` (hay que crearlo). El baseline de homogeneizacion (coseno 0,013) aun no esta medido en un test dedicado.

**Copiloto editor:**
- 3 tools cableadas en `lib/ai/tools.ts`: `shape_foto_distribution` (linea ~2097), `adjust_plan_volume` (~2467), `adjust_microcycle_load` (~2857). Registradas en el mapa de tools (~3068).
- Cards **ya creadas**: `components/periodization/adjust-plan-volume-card.tsx`, `adjust-microcycle-load-card.tsx`, `foto-proposal-card.tsx`. Ojo: `diseno.md` §3.4 las llamaba "nuevas" (`volume-adjust-card.tsx`, `load-adjust-card.tsx`); en realidad ya existen con otro nombre. **No re-crear, reutilizar.**
- `planning-copilot-panel.tsx` (solo texto) y `periodization-voice-drawer.tsx` (solo voz) coexisten sin fusionar. La unificacion de §3.2 de `diseno.md` sigue pendiente.
- Los tools nuevos de `consulta-ia.md` (`adjust_global_volume`, `set_period_objective`, `set_inverse`, y para V2 `shift_phase_boundary`, `set_dial_override`) **no existen**.

**Modelo de IA (audit de wiring):**
- `lib/ai/model-config.ts` tiene `MODEL_FOR_TASK` (tarea -> modelo) y `MODEL_KEY_FOR_TASK` (duplicado manual para pricing) acoplados a `openai(...)` de `@ai-sdk/openai` en el import. **No hay indireccion de provider.**
- 3 fugas hardcoded fuera de `model-config.ts`: `lib/ai/tools.ts:84` (`PLANNER_MODEL = openai("gpt-5")`), `app/api/chat/route.ts:315` (`openai("gpt-5")` inline), `app/(app)/periodization/conversational-actions.ts:325` (`openai("gpt-5-mini")` inline).
- `voice.ts` usa `whisper-1` por `fetch` HTTP crudo, fuera del AI SDK.
- `pricing.ts` YA es multi-provider (tiene claves `anthropic/claude-*`) aunque las llamadas reales no. `COMPARISON_MODEL` esta stale en `claude-sonnet-4-6`.

**Mockup:** `docs/specs/copiloto-individualizacion/mockup/index.html` existe (foto transpuesta enriquecida, commit `ba837cb`). Puntuacion de revision ~80/100 con P0 sin resolver (diales pisan ediciones, zonas de IM incoherentes, invariantes violados).

**Decisiones LOCKED del coach (`parametros-y-variables.md`, 2026-06-30):** D-A (sesgo proporcional a la brecha, `k=0.10`, dial escala 0-0.20), D-B (cap rampa hibrido `min(0.30*CTL,8)`, sub-cap 5 para impacto de carrera), D-C (taper: intensidad 0.95-1.0 siempre, volumen -41 a -60%), D-E (inversa OFF por defecto), D-F (genero + ciclo menstrual dato en V1, ajuste de zonas V2), D-G (frescura de umbrales aviso a 45 dias, no 90).

> **Correccion importante sobre `diseno.md`:** el `TAPER_BY_METHODOLOGY` de `diseno.md` §2.4 (con `intensity_pct: 0.85-0.90` variable por metodologia) queda **derogado** por D-C: intensidad 0.95-1.0 en todas las metodologias. Igual, los 4 diales de `diseno.md` §2.5 pasan a **3** (ver `objetivos-y-diales.md`): se elimina `frontload_vs_backload`, su funcion la cubren los objetivos por periodo.

---

## 1. Arquitectura del control del coach (marco unificado)

Todas las palancas del coach (tabla, diales, objetivos por periodo, voz/texto/Cmd+K) escriben contra los **mismos inputs de la funcion de enfasis** y respetan **una sola precedencia**. No hay sistemas paralelos.

### 1.1 Precedencia canonica (aplica en todo el sistema)

```
1. Edicion manual del coach (celda, o Modo A por voz/texto)  -> SIEMPRE gana, marca override, sobrevive a recalculos
2. Propuesta Modo B aceptada                                 -> se persiste como override del rango, con rationale adjunto
3. Objetivo de periodo (rango con objetivo asignado)          -> SUSTITUYE phase_sequence_factor de ese tramo
4. Dial global (3 diales)                                     -> multiplica sobre lo que resulte de (3) o del default
5. Default del motor (methodology_zone_templates x phase_sequence_factor) -> capa base
```

Regla dura que hereda todo tool y todo recalculo: **se escribe/recalcula contra `SAVED_WEEKS` (estado en BD, con overrides), nunca contra `ORIGINAL_WEEKS` (snapshot inicial del motor).** Esto es el contrato que resuelve P0.1/P0.2 de `revision-mockup.md` y es prerequisito de todo lo demas.

### 1.2 Funcion de enfasis (formula final integrada)

```
emphasis_weights[disciplina][zona] =
  base_template[zona]                         // methodology_zone_templates (determinista)
  x phase_sequence_factor[fase]               // piramide en base -> polarizar cerca de A (Filipas 2022)
  x recovery_factor[recovery_cycle_weeks]     // descarga flexible 4-8 sem (Bell 2022)
  x dial_modifier[dial]                        // 3 diales, aditivo: weight_base * (1 + dial*0.20), limite duro 0.40
  x period_objective_modifier[objetivo]        // SOLO si el tramo tiene objetivo; SUSTITUYE phase_sequence_factor (no multiplica ambos)
```

Invariantes que ningun paso viola nunca (compartidos por motor, diales, objetivos y consulta IA):
- suma de pesos de zona = 1 por disciplina por semana;
- tope `max_hit_sessions` de la metodologia respetado (P0.5: validar al subir intensidad);
- floor 2% por zona (no crear "plan sin Z1");
- overrides manuales preservados.

### 1.3 Modo A vs Modo B (clasificacion, aplica a los 8 tools de consulta)

- **Modo A (directo, `useOptimistic`):** numero puntual y acotado. `planned_duration_s`, `tss_target` o `zone_distribution` de 1-3 microciclos, sin mover fases ni metodologia. `adjust_microcycle_load` con `load_factor >= 0.7` es A.
- **Modo B (preview -> aceptar):** criterio, estructura o cascada multi-semana. Redistribuir zonas, volumen entre disciplinas, cambiar el ancla de rampa/taper, mover fases, o mover un dial. Preview obligatorio con: delta ECO por fase (antes/despues, color), % zonas afectadas (>2%), n microciclos tocados, 1 linea de rationale citado, botones **Aplicar / Aplicar desde semana X / Descartar**.
- **Comando mixto:** aplica el tramo A al instante y muestra el preview B sobre la tabla sin bloquear.

---

## 2. Decision de modelo de IA (resumen accionable)

Decision de fondo (detalle en `analisis-modelo.md`, guardada en memoria `architecture/model-provider-choice`):

- **V1: no migrar de proveedor.** El sistema corre sobre `@ai-sdk/openai` (gpt-5 / gpt-5-mini / gpt-5-nano) y funciona. Cambiar de proveedor ahora es riesgo sin retorno claro mientras el motor de individualizacion es el cuello de botella de valor.
- **V1: pagar la deuda de arquitectura que hace la migracion barata despues.** Introducir una indireccion de proveedor y eliminar las 3 fugas hardcoded, sin cambiar todavia que modelo se usa. Objetivo: que cambiar `chat` de gpt-5 a Claude Opus/Sonnet (o correr un A/B) sea un cambio de 1 linea de config, no un `grep` por todo el repo.
- **V2: habilitar A/B real y, si los evals lo justifican, migrar tareas concretas** (el planner con tools y el chat son los candidatos naturales; `whisper-1` de voz es caso aparte, sin equivalente Anthropic directo, se queda en OpenAI salvo que se migre a `experimental_transcribe`).

Ruta provider-agnostic (tareas concretas, ver Fase 0):
1. En `model-config.ts`, sustituir los `openai(...)` directos por un `resolveModel(provider, modelId)` que despache a `@ai-sdk/openai` (y deje el hueco para `@ai-sdk/anthropic`). El AI SDK expone `LanguageModel` con la misma interfaz, asi que los call sites que usan `modelFor(task)` no cambian.
2. Eliminar las 3 fugas: `tools.ts:84`, `chat/route.ts:315`, `conversational-actions.ts:325` -> pasar por `modelFor("chat")` / `modelFor(<tarea>)`.
3. Generar `MODEL_KEY_FOR_TASK` (pricing) a partir del **mismo** mapping que `MODEL_FOR_TASK` para que no diverjan al cambiar de proveedor. Refrescar `COMPARISON_MODEL` (hoy stale en `claude-sonnet-4-6`).
4. Formalizar el `opts.modelId` suelto (ya existe informal en `catalog-generators.ts`/`swim-generator.ts`) como `modelFor(task, { override })` tipado contra un catalogo de modelos candidatos. Esto es la base del A/B de V2.

No entra en V1: migrar `voice.ts` a un wrapper de transcripcion agnostico, ni generalizar la escalation de `llm-caller.ts` (mini->grande) a un segundo nivel configurable por tarea. Documentados como V2.

---

## 3. Fases de implementacion

`npm run eval:macro-quality` es el GATE de calidad entre cada fase. No se avanza sin correccion >= 90% (sin regresion) y con la diversidad subiendo hacia su umbral de fase. Cuando la fase toca UI, el GATE incluye **verificacion visual del mockup** contra los casos declarados (no basta tsc/eslint/tests).

> Convencion V1/V2 por fase: **[V1]** = entra en la primera version entregable; **[V2]** = documentado ahora, implementado despues.

### Fase 0 — Deuda de arquitectura de modelo (provider-agnostic) [V1]

**Objetivo:** dejar la eleccion de modelo detras de una sola indireccion, sin cambiar que modelo se usa. Pura refactor, riesgo bajo, desbloquea el A/B futuro.

Tareas y ficheros:
1. `lib/ai/model-config.ts` — anadir `resolveModel(provider, modelId)`; reexpresar `MODEL_FOR_TASK` en su terminos; anadir catalogo tipado de modelos candidatos (`ModelId` union). Mantener la firma de `modelFor(task)`.
2. `lib/ai/model-config.ts` — `modelFor(task, opts?: { override?: ModelId })` para formalizar el override hoy suelto.
3. Eliminar fugas: `lib/ai/tools.ts:84` (`PLANNER_MODEL`), `app/api/chat/route.ts:315`, `app/(app)/periodization/conversational-actions.ts:325` -> `modelFor("chat")` / `modelFor(<tarea>)`.
4. `lib/ai/pricing.ts` — derivar `MODEL_KEY_FOR_TASK` del mismo mapping; refrescar `COMPARISON_MODEL`.
5. Actualizar `catalog-generators.ts` y `swim-generator.ts` para consumir `modelFor(task, { override })` en vez de `opts.modelId` crudo.

**Dependencias:** ninguna. Es la primera por seguridad (toca infra transversal de IA; mejor antes de cablear tools nuevos).

**GATE:** `npm run eval:macro-quality` sin regresion (mismo modelo, mismo resultado esperado). `npm test` verde en `pricing.test.ts`, `agent-router.test.ts`.

### Fase 1 — Fundamentos: vector rico, migracion y baseline [V1]

**Objetivo:** capturar y persistir el vector v1 y las variables LOCKED, sin tocar aun la logica del motor. Medir el baseline de homogeneizacion.

Tareas y ficheros:
1. Migracion `supabase/migrations/2026XXXX_athlete_profile_v2.sql` (base en `diseno.md` §2.8, ajustada a LOCKED):
   - `athlete_profiles`: `years_training smallint`, `body_weight_kg numeric(5,2)`, `performance_limiter_{swim,bike,run}` (CHECK vo2max/economy/strength/none), `gender` enum, `menstrual_cycle_tracking bool` (D-F), `recovery_cycle_weeks smallint`.
   - `athlete_goal_events`: `target_ctl numeric(6,2)`, `priority text CHECK (priority IN ('A','B','C'))`, `tsb_target_race_day numeric` (default +20).
   - Indice `athlete_thresholds (athlete_id, discipline, tested_at DESC)`.
   - Tabla `coach_dial_overrides(id, plan_id, dial_name, value CHECK -1..1, updated_at, UNIQUE(plan_id,dial_name))`.
   - Tabla `period_objectives(id, plan_id, from_microcycle_id, to_microcycle_id, objective text, created_at)` (NUEVO respecto a `diseno.md`; soporta objetivos por periodo).
   - Confirmar/absorber la migracion untracked `20260630120000_zone_templates_distance_band.sql` (banda de distancia para P0.3).
2. `AthleteForm` y `AthletePhysiologyCard` — capturar los campos nuevos (limitador declarado por coach, D2; genero/ciclo con aviso; anos, peso, target_ctl, prioridad).
3. Ruta `/periodizacion/[id]/atleta` — historial de tests + aviso de umbral desactualizado a **45 dias** (D-G, no 90).
4. **Crear `scripts/eval/profile-divergence.ts`** (§2.6 de `diseno.md`) con los dos perfiles opuestos; registrar baseline (esperado ~0,013) ANTES de tocar el motor.
5. Regenerar tipos: `mcp supabase generate_typescript_types` o `npm`-equivalente tras aplicar migracion.

**Dependencias:** Fase 0 (opcional, no bloqueante).

**GATE:** `npm run eval:macro-quality` sin regresion. `profile-divergence.ts` imprime y fija el baseline. Migracion aplicada en Supabase (ref `nlxoxzvtykvjuzbwkubs`) via MCP.

### Fase 2 — Motor de enfasis I: limitador, rampa y taper [V1]

**Objetivo:** romper la homogeneizacion de volumen y taper. Primera subida medible de diversidad.

Tareas y ficheros:
1. `lib/periodization/seed-plan-volume-core.ts` — sesgo por limitador **proporcional a la brecha** (D-A): `bonus = k * gap_normalizado`, `k=0.10` default; sin datos de nivel, `bonus=0` y el rationale lo dice. Sustituye la constante fija `LIMITER_BONUS` de `diseno.md` §2.3.
2. Rampa individual: sustituir `ctl_objetivo * 1.15` por `computeRampRate` con cap **hibrido por disciplina** (D-B): `min(0.30*CTL_actual, 8)`, sub-cap `5` para carga de impacto de CARRERA. Fallback conservador si no hay `target_ctl`. Ficheros: `seed-target-tss-core.ts` / `target-tss.ts` (donde vive hoy el `*1.15`).
3. Taper (D-C): intensidad 0.95-1.0 constante en todas las metodologias, volumen -41 a -60%. **Deroga** `TAPER_BY_METHODOLOGY` variable de `diseno.md`. Verificar coherencia con la correccion A3 ya en `main` (franja 41-60%).
4. `lib/ai/planning-agent-prompt.ts` — pasar el vector rico (limitador, target_ctl, prioridad, genero) al contexto del agente, con marcador de confianza en el rationale.

**Dependencias:** Fase 1 (campos persistidos).

**GATE:** `npm run eval:macro-quality`: correccion >= 90%, diversidad > baseline (distancia coseno entre perfiles distintos > 0,05). `profile-divergence.ts` sube respecto al baseline de Fase 1.

### Fase 3 — Motor de enfasis II: pesos de zona por fase + score de distribucion [V1]

**Objetivo:** que el score mida distribucion de zonas y la bateria pueda juzgar si el plan es correcto por metodologia. Es la palanca que rompe la homogeneizacion (D4).

Tareas y ficheros:
1. `lib/periodization/foto-fill-core.ts` — `emphasis_weights` con `phase_sequence_factor` (§2.2). Recalibrar plantillas de IM a ~75-80% aerobico (P0.3), apoyandose en la banda de distancia de la migracion untracked. Respetar los 4 invariantes de §1.2.
2. `scripts/eval/plan-quality-score.ts` (o `plan-quality.ts` (archivo 2026-10-11-scripts-versionados)) — anadir `zone_distribution_score` (coseno actual vs esperado). Score compuesto: `0.30*zone_distribution + 0.25*ramp_rate + 0.25*taper + 0.20*coverage`.
3. **Re-baselinar** `plan-quality-battery.ts` con el componente nuevo; documentar la diferencia en el commit.
4. `profile-divergence.ts` — verificar que supera **0,15** (umbral V1).
5. `lib/knowledge/citation.ts` — rationale citado por decision de enfasis (§2.7), con marcadores `[evidencia solida]` / `[heuristica]`.

**Dependencias:** Fase 2.

**GATE:** `npm run eval:macro-quality`: correccion >= 90% con el componente nuevo, diversidad >= 0,15.

### Fase 4 — Copiloto editor: superficie unificada + cards + contrato SAVED_WEEKS [V1]

**Objetivo:** una sola superficie voz+texto+Cmd+K; que las ediciones sobrevivan a diales (P0.1/P0.2); mostrar estados de celda.

Tareas y ficheros:
1. Contrato de fuente de verdad (prerequisito de todo lo demas): definir `SAVED_WEEKS` (BD + overrides) vs snapshot del motor. Todo recalculo (dial, objetivo, tool) escribe contra `SAVED_WEEKS`. Marca visual de tres estados de celda: motor / editado a mano (override) / real registrado. Fichero: `components/periodization/periodization-foto.tsx` + CSS de celda.
2. Fusionar `planning-copilot-panel.tsx` + `periodization-voice-drawer.tsx`: micro push-to-talk en el panel, campo de texto siempre visible, `IntersectionObserver` en filas de microciclo -> `activeMicrocycleId`. El drawer queda como alias que abre el panel (D5).
3. Reducer `applyStreamEvent` — parsers para `shape_foto_distribution`, `adjust_plan_volume`, `adjust_microcycle_load` (hoy ciegos a voz).
4. **Reutilizar** `adjust-plan-volume-card.tsx` y `adjust-microcycle-load-card.tsx` (ya existen; NO re-crear). Anadir `rationale` a `foto-proposal-card.tsx` y `athleteZones` desde `chat-message.tsx`.
5. Delta de impacto en edicion inline de zona (>5% ECO o >3 zonas -> estado "pendiente" con confirmacion inline).
6. Comandos de planificacion en el registry de `command-palette.tsx`.

**Dependencias:** Fase 3 (para que el preview muestre pesos reales) y Fase 1 (contrato de datos).

**GATE:** `npm run eval:macro-quality` sin regresion + **verificacion visual del mockup** contra los 3 casos de uso (`diseno.md` §3.3): Modo A directo, Modo B con preview, comando por voz. Confirmar que mover un dial NO pisa una edicion manual.

### Fase 5 — Control del coach: 3 diales + objetivos por periodo + panel [V1]

**Objetivo:** el coach modela el plan por diales redefinidos y objetivos por periodo; el panel de individualizacion queda completo. Aqui aterriza `objetivos-y-diales.md`.

Tareas y ficheros:
1. `dial_modifier` en la funcion de enfasis (§1.2) con los **3 diales** (`objetivos-y-diales.md` §1): `volume_vs_intensity`, `progresion_base_vs_especifico` (renombrado desde `long_base_vs_long_build`), `limiter_emphasis` (escala `k` de D-A entre 0 y 0.20). **Eliminar** `frontload_vs_backload`. Persistir en `coach_dial_overrides`. Respetar invariantes (P0.5: validar tope HIT al subir intensidad; nunca volcar sobrante a Z2).
2. Objetivos por periodo (`objetivos-y-diales.md` §2): tabla `period_objective_modifier` con los 7 objetivos (Desarrollo Z2, Umbral/FTP, Durabilidad, Tecnica nado, VO2max, Fuerza especifica, Taper). El objetivo **sustituye** `phase_sequence_factor` en su tramo (no se multiplican). Persistencia en `period_objectives`. Campos de apoyo: `late_session_intensity_flag` (durabilidad), `session_focus="technique"` (nado).
3. Panel de individualizacion (`diseno.md` §4.2 con correcciones): perfil, umbrales con frescura a 45 dias (D-G), los 3 sliders (no 4), toggle "Periodizacion inversa" OFF por defecto (D-E), rationale activo. Seccion "Objetivos activos" (lista de chips con rango). Fichero: panel dentro de `planning-page-shell.tsx` / componente nuevo del panel.
4. UI de objetivos en la foto (`objetivos-y-diales.md` §3-4): seleccion de rango por click+shift-click en celdas de Fase, barra flotante contextual con dropdown de 7 objetivos; chip `.obj-chip` en celda Tipo; franja de color 2px sobre la fila; tooltip de rationale que antepone el objetivo asignado.
5. Cambio de dial y asignacion de objetivo generan **Modo B** (preview), no aplicacion directa. Recalculan sobre `SAVED_WEEKS` (heredan P0.1). "Revertir diales" separado de "Descartar ediciones manuales" (P1.1).

**Dependencias:** Fase 4 (contrato SAVED_WEEKS + panel) y Fase 3 (pesos de zona reales para el preview).

**GATE:** `npm run eval:macro-quality`: diversidad >= **0,30** (objetivo V2 del test, alcanzable aqui porque los diales+objetivos anaden varianza real). Verificacion visual: dial no pisa edicion; objetivo pinta franja+chip; preview correcto. Actualizar `mockup/index.html` con: 3 sliders, seccion "Objetivos activos", ejemplo semanas 9-12 objetivo "Umbral/FTP" con franja ambar y chip `UMBRAL`.

### Fase 6 — Consulta IA: tools nuevos de edicion por texto/voz [V1 parcial]

**Objetivo:** que la consulta por texto/voz cubra las capacidades de edicion global que faltaban
sobre `SAVED_WEEKS`, sin duplicar lo que Fase 5 ya dejo hecho.

**Correccion sobre este plan:** `set_period_objective` NO se implemento en Fase 6 como ancla PMC
(target_ctl/event_priority/tsb_target). Fase 5 (`objetivos-v2-freetext.md`, que sustituye al
`consulta-ia.md` referenciado originalmente aqui, documento no localizado en el repo) ya la
implemento en su forma de texto libre por disciplina (`discipline`, `week_from/week_to`,
`free_text` -> delta de zona + volumen interpretado por LLM), registrada en `PLANNING_ONLY_TOOLS` y
con su propia tabla `period_objectives`. No se re-implementa ni se anade una segunda tool con el
mismo nombre para el ancla PMC; si el coach necesita mover `target_ctl`/`tsb_target_race_day`
directamente, eso queda pendiente como gap de V2 (hoy solo se edita desde `AthleteForm`).

Tareas y ficheros (lo que SI se implemento en Fase 6):
1. **[V1]** `adjust_global_volume` en `lib/ai/tools.ts`, registrada en `chatTools` y en
   `PLANNING_ONLY_TOOLS` (`lib/ai/agent-tools.ts`). Scope `remaining_weeks` (desde hoy)
   `/phase` (meta-fase base|build|peak|race) `/date_range` (from/to); `deltaPct` (-60..60,
   clip a +30% en subidas: cap de rampa D-B trasladado a volumen, heuristica, no evidencia);
   `disciplineCode` opcional. Modo B siempre (multi-semana). Reusa `plannedEcoFromZonePct` para
   el delta ECO igual que `adjust_plan_volume`; excluye microciclos con
   `microcycle_plan_volume.is_manual_override=true` (SAVED_WEEKS, P0.2). Card
   `GlobalVolumeAdjustCard` (`components/periodization/global-volume-adjust-card.tsx`), acepta via
   la server action nueva `applyGlobalVolumeAdjustment` (`foto-actions.ts`, batch upsert marcando
   `is_manual_override=true` al aceptar, mismo criterio que `upsertPlanVolume`).
2. **[V1]** `set_inverse` en `lib/ai/tools.ts`, Modo B + confirmacion explicita. NO reimplementa la
   inversion de arco: reusa `invertIntensityArc`/`renormalizeTo100` (los mismos helpers que
   `shape_foto_distribution(operation="invert")`) para calcular el preview. Persiste un flag NUEVO
   `periodizations.is_inverse_active` (migracion `20260702090000_periodization_inverse_flag.sql`,
   sin aplicar) al aceptar, via la server action nueva `setPeriodizationInverse` (escribe los
   targets invertidos por la misma ruta que `upsertMicrocycleZoneTargets` + el flag). Card
   `InverseToggleCard` (`components/periodization/inverse-toggle-card.tsx`). Default OFF (D-E).
   **Hallazgo corregido en el mismo cambio:** el toggle "Periodizacion inversa" que Fase 5 dejo en
   `coach-dials-panel.tsx` (`components/periodization/coach-dials-panel.tsx`) SOLO tenia un
   `useState(false)` efimero (se perdia al recargar) y mandaba un mensaje de texto libre asumiendo
   que el modelo llamaria `shape_foto_distribution(operation=invert)` directamente, sin preview de
   confirmacion propio ni estado persistido. Se corrigio: el panel ahora lee
   `fetchPeriodizationInverse` al montar y tras recuperar el foco de la pestana, y el toggle envia
   un mensaje que invoca `set_inverse` explicitamente (que si genera la card Modo B). Ver tambien el
   riesgo de interaccion con los diales documentado abajo.
3. **[V1] Interaccion inversa x diales (riesgo cerrado en el mismo cambio):**
   `recomputeZoneTargetsForDials` (`lib/periodization/coach-dial-recompute.ts`) reconstruye el % de
   zona desde `methodology_zone_templates x phase_sequence_factor`: exactamente el gradiente que
   `invertIntensityArc` invierte. Sin cambios, mover cualquier dial con la inversa activa habria
   deshecho la inversion en silencio (los targets de `set_inverse` no llevan
   `is_manual_override=true`, para seguir siendo recomputables por objetivos de periodo, igual que
   el resto del motor). Se cerro anadiendo `periodizations.is_inverse_active` a la query de
   `recomputeZoneTargetsForDials` y saltando el recompute ENTERO (nuevo `skippedReason:
   "inverse_active"`) mientras el flag este activo; `saveCoachDials` devuelve error explicito
   temprano en ese caso, y el panel deshabilita los 3 sliders con un aviso visible en vez de dejar
   que el coach mueva un dial que no tendria efecto. **Limitacion declarada (no invariante rota):**
   en V1 diales e inversa son mutuamente excluyentes (el coach debe desactivar la inversa para
   volver a usar diales); combinar ambos en la misma formula de enfasis queda para V2.
4. Ambas cards siguen el patron visual de `foto-proposal-card.tsx` / `adjust-plan-volume-card.tsx`
   (parseo de `summary` "fase: Z1 x->y" reutilizado literalmente en `InverseToggleCard`).
5. Ambos tools escriben contra `SAVED_WEEKS`/BD (heredan P0.1), nunca contra el snapshot del motor.
6. **[V2]** Documentar (no implementar), sin cambios respecto al plan original:
   - `shift_phase_boundary` (mover limites de fase/mesociclo): requiere decidir que pasa con
     microciclos ya con `is_manual_override` dentro del rango que se mueve, y si dispara
     re-siembra de `microcycle_plan_volume`/`microcycle_zone_targets` para las semanas que cambian
     de fase. Depende de que el contrato de fases este estable (no se toca en V1).
   - `set_dial_override` (persistir un dial via consulta de texto/voz, sin pasar por el slider del
     panel): hoy los diales solo se escriben desde `coach-dials-panel.tsx`
     (`saveCoachDials`/`dial-actions.ts`); exponerlo como tool implica el mismo contrato Modo B
     (preview con `previewCoachDials` antes de aceptar) pero enrutado desde el chat. Bloqueado por
     la misma exclusion mutua con `is_inverse_active` que los sliders (punto 3): la tool deberia
     heredar el mismo bloqueo. Se difiere a V2 junto con la combinacion dial+inversa.
   - Ancla PMC de `set_period_objective` (`target_ctl`/`event_priority`/`tsb_target_race_day` desde
     el chat, no solo desde `AthleteForm`): gap detectado en este mismo repaso, no estaba en el plan
     original con este detalle. Documentado aqui para no perderlo.

**Dependencias:** Fase 5 (diales/objetivos existen) y Fase 4 (superficie unificada).

**GATE:** `npm run eval:macro-quality` sin regresion. `npx tsc --noEmit` limpio, `npm run lint` sin
errores nuevos. Migracion `20260702090000_periodization_inverse_flag.sql` pendiente de aplicar por
el coach/owner del proyecto (Supabase ref `nlxoxzvtykvjuzbwkubs`).

### Fase 7 — Vista de varianza multi-atleta + columnas del coach + cierre v1 [V1]

**Objetivo:** materializar el diferenciador (`diseno.md` §4.4) y cerrar los P1 del coach que faltan.

Tareas y ficheros:
1. Ruta `/periodizacion/comparar?ids=a,b,c` — tabla comparativa (fila = atleta), color diverging por desviacion, tooltip con rationale individual.
2. Columnas del coach en la foto (P1.2 de `revision-mockup.md`): TSB/forma proyectada por semana, long ride/long run explicitos, ramp rate por fila con alerta, ACWR con semaforo separado del cumplimiento (P0.4), sesiones totales por fila.
3. `v2-fields.md` — documentar campos reservados (durability_decoupling_pct, recovery_speed, limitador inferido).
4. Archivar la spec con `sdd-archive` en engram.

**Dependencias:** Fases 2-3 (el motor produce TSB/ramp reales que exponer).

**GATE:** `npm run eval:macro-quality` con todos los umbrales anteriores mantenidos. Verificacion visual de la vista comparar y de las columnas nuevas.

---

## 4. Que entra en V1 vs V2 (resumen)

| Bloque | V1 | V2 |
|---|---|---|
| Indireccion de proveedor de modelo | Si (Fase 0) | — |
| A/B real de modelo entre providers | Formalizar `override` (Fase 0) | Correr A/B y migrar tareas concretas |
| `voice.ts` provider-agnostic | No (whisper-1 se queda) | Wrapper de transcripcion |
| Escalation `llm-caller.ts` por tarea | No (queda mini->grande fijo) | Segundo nivel configurable |
| Vector rico (5 senales + genero/ciclo) | Si (Fase 1) | durabilidad, recovery_speed, limitador inferido |
| Sesgo limitador proporcional (D-A) | Si (Fase 2) | Inferir limitador desde historico (N>=8 sem) |
| Rampa individual + cap hibrido (D-B) | Si (Fase 2) | Derivar tolerancia del historico de carga |
| Taper D-C | Si (Fase 2) | — |
| Pesos de zona + zone_distribution_score | Si (Fase 3) | — |
| Superficie unificada voz+texto+Cmd+K | Si (Fase 4) | — |
| 3 diales redefinidos | Si (Fase 5) | — |
| Objetivos por periodo (7 del catalogo) | Si (Fase 5) | Metrica de decoupling para durabilidad (medir, no solo programar) |
| Panel individualizacion completo | Si (Fase 5) | Ajuste fino de zonas por genero/ciclo |
| Tools consulta `adjust_global_volume` / `set_period_objective` / `set_inverse` | Si (Fase 6) | `shift_phase_boundary`, `set_dial_override` |
| Vista varianza multi-atleta | Si (Fase 7) | — |
| Genero/ciclo: dato + aviso | Si (Fase 1) | Modulacion de zonas (D-F) |

---

## 5. Decisiones abiertas para el coach (con recomendacion)

**DA-1: Orden Fase 0 vs Fase 1.** ¿Pagar la deuda de arquitectura de modelo antes o despues de capturar el vector rico?
- **Recomendacion: Fase 0 primero.** Es refactor transversal de IA de bajo riesgo; hacerla antes evita rehacer cableado cuando lleguen los tools nuevos de Fase 6. Si el coach prefiere ver valor de producto cuanto antes, se puede diferir Fase 0 a despues de Fase 3 sin bloqueo (no depende de nada).

**DA-2: `set_period_objective` (ancla PMC) vs catalogo de 7 objetivos de zona.** `consulta-ia.md` define `set_period_objective` sobre CTL/prioridad/TSB; `objetivos-y-diales.md` define 7 objetivos que mueven pesos de zona via `shape_foto_distribution`. Son dos cosas distintas con nombre parecido.
- **Recomendacion: mantener ambos, nombres distintos.** `set_period_objective` = ancla de rampa/taper (numeros PMC). El catalogo de 7 = enfasis de zona por tramo, con su propia tabla `period_objectives` y su modificador. La consulta "esta fase es de umbral" va al catalogo (Fase 5); "el CTL objetivo de la A es 105" va a `set_period_objective` (Fase 6). Documentar la diferencia en el system prompt del agente para que enrute bien.

**DA-3: Umbral de diversidad de cierre.** `diseno.md` pedia 0,30 en Fase 5 (V2). ¿Es aceptable cerrar V1 en 0,15 si 0,30 no se alcanza tras diales+objetivos?
- **Recomendacion: V1 exige >= 0,15 (bloqueante); 0,30 es objetivo, no gate de cierre.** Si tras Fase 5 no se llega a 0,30, se cierra V1 en el valor alcanzado (>=0,15) y 0,30 pasa a ser objetivo de afinado post-V1, no un bloqueo de entrega.

**DA-4: Recalibracion de zonas de IM (P0.3) — ¿75% u 80% aerobico?** `revision-mockup.md` da rango 75-80%.
- **Recomendacion: 80/20 real para IM en base, deslizando hacia mas especifico en build/peak via `phase_sequence_factor`.** El coach fija el numero exacto por distancia/banda en la tabla canonica; el motor lo respeta. Validar contra la migracion `zone_templates_distance_band`.

**DA-5: `frontload_vs_backload` eliminado — ¿el coach lo echa en falta?** Se sustituye por objetivos por periodo.
- **Recomendacion: eliminarlo (ya decidido en `objetivos-y-diales.md`).** Era una palanca de ingenieria disfrazada de dial. Si el coach quiere "cargar mas al principio", asigna un objetivo de Umbral/FTP o Z2 al primer tramo. Reevaluar solo si en pruebas reales el coach pide un gradiente continuo que los objetivos discretos no cubran.

**DA-6: Migrar `chat`/planner a Claude en V2 — ¿que criterio?**
- **Recomendacion: decidir por eval, no por preferencia.** Cuando Fase 0 habilite el `override` tipado, correr `plan-quality-battery` y `macro-quality` con gpt-5 vs Claude Opus/Sonnet en el planner. Migrar solo si Claude gana en correccion/diversidad a coste comparable. `whisper-1` se queda en OpenAI salvo necesidad.

---

## 6. Riesgos

**R-1: Re-baseline del score rompe el gate (Fase 3).** Introducir `zone_distribution_score` cambia el `total_score` de todos los planes. Mitigacion: re-correr `plan-quality-battery` y documentar la diferencia en el mismo commit; el gate compara contra el nuevo baseline, no el viejo. No mezclar el cambio de score con cambios de motor en el mismo commit.

**R-2: `SAVED_WEEKS` vs `ORIGINAL_WEEKS` mal implementado destruye trabajo del coach (P0.1).** Es el riesgo de producto mas grave. Mitigacion: contrato de tres estados de celda cerrado en Fase 4 ANTES de cablear diales/objetivos (Fase 5); test explicito "mover dial no pisa override manual" en el gate de Fase 4 y 5.

**R-3: Doble conteo objetivo x phase_sequence_factor.** Si un tramo con objetivo tambien aplica el factor de fase, los pesos se distorsionan. Mitigacion: el objetivo **sustituye** el factor (no multiplica), enforced en la funcion de enfasis con un test unitario.

**R-4: Invariantes violados por diales (P0.5).** El dial de intensidad puede crear 3-4 sesiones HIT en una semana de IM. Mitigacion: validar `max_hit_sessions` en el recalculo; floor 2% y suma=1 como asserts en el motor y en el mockup. No volcar sobrante a Z2.

**R-5: Migracion `zone_templates_distance_band` colisiona o esta a medias.** Esta untracked, con un test tambien untracked. Mitigacion: revisar y aplicar/absorber en Fase 1 antes de tocar `foto-fill-core.ts`; confirmar que no choca con trabajo de la otra persona (gotcha ya conocida de `_llm_structures.json`).

**R-6: Refactor provider-agnostic introduce regresion silenciosa (Fase 0).** Cambiar como se resuelve el modelo puede alterar params por defecto. Mitigacion: la Fase 0 no cambia QUE modelo se usa, solo COMO se resuelve; gate = macro-quality identico al previo. `pricing.test.ts` y `agent-router.test.ts` verdes.

**R-7: Alcance V1 demasiado grande.** 8 fases es mucho para "V1". Mitigacion: Fases 0-5 son el nucleo entregable (motor individualizado + control del coach). Fases 6-7 (tools de consulta ampliados, vista comparar) pueden solaparse o diferirse sin romper el nucleo si el calendario aprieta.

**R-8: Coste de tokens al mover `chat`/planner a un modelo mas caro (V2).** Mitigacion: `pricing.ts` ya rastrea coste por tarea; decidir migracion con datos de coste reales del A/B, no a ciegas.

---

## 7. Mapa de ficheros (indice rapido)

| Area | Ficheros clave |
|---|---|
| Modelo IA | `lib/ai/model-config.ts`, `lib/ai/pricing.ts`, `lib/ai/tools.ts`, `app/api/chat/route.ts`, `app/(app)/periodization/conversational-actions.ts` |
| Motor enfasis | `lib/periodization/seed-plan-volume-core.ts`, `foto-fill-core.ts`, `seed-target-tss-core.ts`, `target-tss.ts` |
| Score/eval | `scripts/eval/plan-quality.ts` (archivo 2026-10-11-scripts-versionados), `plan-quality-battery.ts`, `macro-quality-battery.ts`, `integration.ts`, `scripts/eval/profile-divergence.ts` (nuevo) |
| Copiloto | `components/periodization/planning-copilot-panel.tsx`, `periodization-voice-drawer.tsx`, `periodization-foto.tsx`, `foto-proposal-card.tsx`, `adjust-plan-volume-card.tsx`, `adjust-microcycle-load-card.tsx`, `components/layout/command-palette.tsx`, `components/chat/chat-message.tsx` |
| Prompt/agente | `lib/ai/planning-agent-prompt.ts`, `lib/ai/agent-tools.ts` |
| Rationale | `lib/knowledge/citation.ts` |
| Migraciones | `supabase/migrations/2026XXXX_athlete_profile_v2.sql` (nueva), `20260630120000_zone_templates_distance_band.sql` (untracked, absorber) |
| Mockup | `docs/specs/copiloto-individualizacion/mockup/index.html` |

---

Ficheros leidos para redactar este plan (sin ediciones fuera del plan): `diseno.md`, `revision-mockup.md`, `parametros-y-variables.md`, `foundation.md`, `mockup/index.html`, `lib/ai/tools.ts`, `lib/ai/model-config.ts`, `lib/ai/pricing.ts`, `package.json`, listados de `lib/periodization/`, `components/periodization/`, `scripts/eval/`, `app/(app)/periodization/`, y los tres disenos adjuntos (objetivos-y-diales, consulta-ia, analisis-modelo, audit de wiring).
