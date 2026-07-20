# Mapa del lado atleta + divergencias con el coach

> **Fecha:** 2026-07-20. **Repos leídos:** `entrenos-online` (coach, este repo) y
> `entrenos-atleta` (`C:\Users\migue\Desktop\entrenos-atleta`, NO se ha tocado
> código de ninguno de los dos). **Producto real:** coach + atleta comparten UN
> único proyecto Supabase; este documento mapea el lado que la Review 2.0 no
> había mirado todavía y dónde ambos lados se pisan.

## Índice

1. [Riesgo prioritario: umbrales atleta→coach](#1-riesgo-prioritario-umbrales-atletacoach)
2. [Mapa por ruta del lado atleta](#2-mapa-por-ruta-del-lado-atleta)
3. [Quién escribe qué — tablas compartidas](#3-quién-escribe-qué--tablas-compartidas)
4. [Correcciones a supuestos previos](#4-correcciones-a-supuestos-previos)
5. [TOP hallazgos accionables](#5-top-hallazgos-accionables-rankeados)

---

## 1. Riesgo prioritario: umbrales atleta→coach

### Veredicto: **CONFIRMADO — divergencia real, ocurre en cada edición del atleta**

`/zonas` de `entrenos-atleta` escribe `athlete_physiology` con fila completa y
**sin ningún espejo hacia `athlete_thresholds`**. El aviso del brief es exacto:
si el atleta edita sus umbrales desde su propia app, el TSS/PMC queda al día
pero las zonas Z1-Z8 que ve y usa el coach para planificar se quedan
congeladas en el valor antiguo.

**Evidencia:**

- `entrenos-atleta/app/(app)/zonas/actions.ts:57-70` (`saveAthletePhysiology`) —
  hace `supabase.from("athlete_physiology").upsert({ athlete_id, ftp_watts,
  threshold_hr, max_hr, threshold_pace_s_per_km, css_swim_s_per_100m,
  updated_by }, { onConflict: "athlete_id" })`. Fila completa, cada guardado
  del formulario. Cero referencias a `athlete_thresholds`.
- `entrenos-atleta/app/(app)/zonas/actions.ts:103-160` (`applyModeledFtp`) —
  el botón "Aplicar {mFTP}W" del banner de sugerencia (power-duration curve)
  actualiza solo `ftp_watts` (preserva el resto leyendo la fila actual
  primero), pero tampoco toca `athlete_thresholds`.
- `entrenos-atleta/app/(app)/zonas/page.tsx:11-28` — la página **solo lee**
  `athlete_physiology`; no hay ningún import ni query de `athlete_thresholds`
  en toda la ruta.
- `entrenos-atleta/app/(app)/zonas/page.tsx:63-67` — el propio texto de la UI
  dice *"Estos valores los puede ver y editar tu entrenador"*, asumiendo una
  sincronización bidireccional que **no existe**.
- Grep dirigido en `entrenos-atleta` completo: `athlete_thresholds` aparece en
  exactamente 2 ficheros — `lib/database.types.ts` (tipos generados) y un
  comentario de la migración `20260602120000_pmc_autopair_coach_visibility.sql`
  que solo explica por qué se creó `athlete_physiology` como tabla hermana.
  **Cero uso funcional.** La app del atleta no ha leído ni escrito
  `athlete_thresholds` nunca.
- Contraste con el lado coach (ya arreglado ayer): `lib/athletes/threshold-sync.ts`
  + `upsertAthleteThreshold` (`app/(app)/athletes/actions.ts:455-524`) SÍ
  espejan `athlete_thresholds → athlete_physiology` en cada guardado del
  coach. La dirección que falta es la inversa, exactamente la que señala el
  brief.
- Matiz de alcance: `threshold_hr` y `max_hr` **no tienen contraparte** en
  `athlete_thresholds` (esa tabla no guarda campos de FC — confirmado por el
  comentario de `upsertAthleteHeartRates`,
  `app/(app)/athletes/[id]/physiology-actions.ts:20-22`: *"la FC no tiene otro
  alimentador en la app del coach"*). El espejo que falta solo aplica a 3 de
  los 5 campos: `ftp_watts` (→ ciclismo, necesita `body_weight_kg`),
  `threshold_pace_s_per_km` (→ carrera), `css_swim_s_per_100m` (→ natación).

### Fix recomendado

**Replicar en `entrenos-atleta` el mismo espejo inline que ya usa el coach**,
en vez de un trigger SQL bidireccional o una RPC compartida nueva.

Concretamente: en `entrenos-atleta/app/(app)/zonas/actions.ts`, tras el
`upsert` de `athlete_physiology` (en `saveAthletePhysiology` y en
`applyModeledFtp`), añadir un segundo `upsert` sobre `athlete_thresholds` para
las 3 disciplinas con contraparte, usando la misma matemática pura que ya
existe y está testeada en el coach (`deriveCyclingWkg` /
`lib/athletes/threshold-sync.ts:76-89`) — se copia esa función (pura, ~10
líneas, sin dependencias) al repo atleta.

**Por qué esta opción y no las otras dos:**

- **Trigger SQL bidireccional con `pg_trigger_depth()`** — viable, pero
  reintroduce una segunda fuente de verdad justo después de que el commit de
  ayer (`caa4169`, "panel de umbrales unificado — una fuente") consolidó
  `athlete_thresholds` como la única fuente para zonas. Un trigger en
  `athlete_physiology` que reescribe `athlete_thresholds` en cada UPDATE
  (incluidos los que ya vienen del propio espejo del coach) añade superficie
  de recursión/oscilación en una tabla que acaba de recibir atención sensible,
  y duplica la conversión W/kg↔W una tercera vez, ahora en PL/pgSQL.
- **RPC compartida nueva (`upsert_athlete_threshold_and_mirror`)** —
  arquitectónicamente más limpia a largo plazo, pero exige refactorizar los
  call-sites existentes en AMBOS repos hoy (el coach ya tiene su propio
  `upsertAthleteThreshold` funcionando y testeado). Sobre-alcance para cerrar
  un gap concreto.
- **Espejo inline en el repo atleta** — mismo patrón exacto que el coach ya
  validó ayer (simetría, fácil de revisar), un único fichero afectado
  (`zonas/actions.ts`), matemática reutilizada (no reinventada), y sigue la
  convención de duplicación cross-repo **ya establecida y documentada** en
  este mismo proyecto (ver `lib/strava/zones.ts:1-4` y
  `components/strava/pmc-chart.tsx:6-8`: *"Copied from
  entrenos-atleta/... — see note re: cross-repo duplication"* — el patrón
  inverso, atleta copiando del coach, es el mismo mecanismo aplicado en la
  otra dirección).

---

## 2. Mapa por ruta del lado atleta

Todas las rutas están bajo el grupo `entrenos-atleta/app/(app)/` y pasan por
`requireAthlete()`/`requireUser()` (`lib/auth.ts`), que exige sesión +
`athletes.user_id = auth.uid()`.

### `/zonas` — umbrales fisiológicos

- **Muestra:** FTP (W), FC umbral, FC máxima, ritmo umbral carrera (mm:ss/km),
  CSS natación (mm:ss/100m) — `zonas/page.tsx:11-28` lee `athlete_physiology`.
  Incluye `<FtpDriftSuggestion>`/`<FtpDriftBanner>` (banner que sugiere un FTP
  modelado desde la curva de potencia de los últimos 90 días, con acción
  "Aplicar"/"Mantener").
- **Escribe:** `athlete_physiology` — fila completa (`saveAthletePhysiology`,
  `zonas/actions.ts:57-70`) o solo `ftp_watts` preservando el resto
  (`applyModeledFtp`, `zonas/actions.ts:103-160`). **Nunca** escribe
  `athlete_thresholds` (ver Riesgo #1).
- **¿El coach ve el resultado?** Para TSS/PMC sí (mismo dato). Para zonas
  Z1-Z8, **no** — ese es exactamente el Riesgo #1.

### `/calendario` — mes + detalle de día

- **Vista mes:** `calendario/page.tsx:432-551`, datos vía
  `fetchCalendarMonth`/`buildMonthGrid`/`weekTotals`
  (`lib/athlete/calendar.ts`, no leído en detalle). Celdas coloreadas por
  `compliance` (`ok`/`partial`/`off`/`missed`/`pending`/`unplanned`,
  calculado en memoria comparando lo planeado contra el match de Strava, no
  persistido en BD) + actividades Strava sueltas (sin emparejar) + sparkline
  semanal.
- **Vista día:** `calendario/dia/[date]/page.tsx:32-116` — trae
  `fetchMyAssignments({from:date,to:date})`
  (`lib/athlete/queries.ts:184-337`) + actividades Strava sueltas de ese día,
  y renderiza `<AssignmentCard a={a}>` por cada asignación
  (`components/assignment-card.tsx`).
- **Acciones de escritura (desde `AssignmentCard`, vía
  `app/(app)/actions.ts`):**
  - **Marcar hecho / Saltar / Reabrir** (`assignment-card.tsx:379-424`) →
    `updateAssignmentStatus` (`app/(app)/actions.ts:33-45`) →
    `logAssignment(id,{status})` → RPC `athlete_log_assignment` → UPDATE
    `workout_assignments.status` (valores `planned`/`completed`/`skipped`).
  - **RPE (0-10) + "cómo te ha ido" (5 emojis) + nota libre**
    (`assignment-card.tsx:426-499`, un `<details>` colapsable "Añadir RPE /
    feeling / nota") → `saveAssignmentFeedback`
    (`app/(app)/actions.ts:47-69`) → misma RPC → UPDATE
    `workout_assignments.athlete_rpe`, `athlete_feeling`, `athlete_feedback`.
  - Ambas acciones pasan por la RPC `athlete_log_assignment` (definida en
    `entrenos-atleta/supabase/migrations/20260530193219_athlete_rpe_feeling.sql`),
    `security definer`, que verifica que la asignación pertenece al atleta
    autenticado vía la cadena `microcycles → mesocycles → periodizations →
    athletes.user_id = auth.uid()` antes de tocar la fila.
- **¿El coach ve el resultado?** `status` sí (misma columna que ya lee/usa el
  motor de planificación). `athlete_feedback` sí, pero de solo lectura
  (`components/periodization/assignment-detail-sheet.tsx:262-274` en el
  repo coach). `athlete_rpe`/`athlete_feeling` — **no, en ningún sitio** del
  repo coach (ver Hallazgo en §4.1).
- **Nota:** la home `/` (`app/(app)/page.tsx`, "Mis entrenos") reusa
  exactamente las mismas piezas — `fetchMyAssignments`, `logAssignment`,
  `AssignmentCard`/`CompactCard`/`HeroCard` — para la agenda semanal con foco
  en "hoy". Es probablemente donde el atleta marca hecho/saltado con más
  frecuencia (es la pantalla de aterrizaje tras login), aunque no estaba en
  la lista de rutas pedida.

### `/objetivos` — eventos objetivo (A/B/C)

- **Muestra:** próximos y pasados eventos objetivo (carrera/test, prioridad
  A/B/C) — `objetivos/page.tsx:49-137`, vía `fetchMyGoalEvents`
  (`lib/athlete/goal-events.ts`).
- **Escribe:** CRUD completo sobre `athlete_goal_events`
  (`objetivos/actions.ts:73-159` — `createGoalEvent`/`updateGoalEvent`/
  `deleteGoalEvent`), `athlete_id`/`created_by` = el propio atleta, protegido
  por RLS.
- **¿El coach ve el resultado?** **Sí** — a diferencia de lo que el nombre de
  la tabla podría sugerir, `athlete_goal_events` ya es tabla compartida de
  verdad: el motor de periodización del coach la lee y escribe también
  (`lib/periodization/goal-events-actions.ts`,
  `lib/periodization/goal-events-queries.ts`,
  `lib/planning/ctl-objetivo.ts`, `lib/planning/event-type-mapping.ts`,
  `components/periodization/periodization-compare-table.tsx`) para calcular
  objetivos de CTL/taper. Este es un ejemplo de tabla compartida que **sí
  funciona** bidireccionalmente hoy — sin gap detectado.

### `/analitica` — agregados de carga

- **Muestra:** tiempo en zonas (HR/potencia/ritmo) agregado por rango,
  curva de potencia (MMP) + modelo Monod-Scherrer con detección de drift de
  FTP, mejores marcas de carrera — `analitica/page.tsx:1-298`, 100%
  lectura (`getZonesAggregateForAthlete`, `getMmpForAthlete`,
  `getAthleteThresholds`, `getBestEffortsForAthlete`, todo en
  `lib/strava/cached-queries.ts`/`lib/strava/metrics-sql.ts`).
- **Escribe:** nada. Ruta de solo lectura.
- **¿El coach ve el resultado?** El coach tiene su propia vista equivalente
  (`app/(app)/athletes/[id]/analysis/page.tsx` en el repo coach) que lee las
  mismas tablas Strava — no hay escritura que divergir aquí.

### `/strava` — conexión + feed de actividades

- **Muestra:** estado de conexión (RPC `strava_status`), resumen semanal,
  PMC (90d histórico + 60d proyección), feed de actividades agrupado por día
  con filtro por deporte — `strava/page.tsx:131-384`.
- **Escribe:**
  - Conectar/desconectar/sincronizar/resincronizar streams — vía API routes
    (`/api/strava/authorize`, `/api/strava/disconnect`, `/api/strava/sync`,
    `/api/strava/resync-streams`), no revisadas en detalle (fuera del
    alcance de "escritura de datos de entreno").
  - **Emparejado manual** — `strava/pair-actions.ts:22-65`
    (`manuallyPairActivity`) escribe
    `strava_activities.matched_assignment_id` + `manual_pair=true/false`;
    `fetchPairingCandidates` (solo lectura) lista asignaciones ±3 días para
    el modal de emparejado.
- **¿El coach ve el resultado?** **Sí, de solo lectura.** La migración
  `20260602120000_pmc_autopair_coach_visibility.sql` (repo atleta) da al
  coach RLS de lectura sobre `strava_activities`, `strava_activity_details` y
  `strava_athlete_meta` (`*_coach_read`, `coach_id = auth.uid()`). El repo
  coach consume esto en `lib/strava/coach-queries.ts` y
  `components/strava/activities-table.tsx`
  (`app/(app)/athletes/[id]/analysis/page.tsx`), incluyendo el
  `matched_assignment_id` — el coach ve qué actividad Strava quedó
  emparejada con qué asignación, pero no puede re-emparejar manualmente (esa
  acción es solo del atleta, tiene sentido: es su cuenta Strava).

## 3. Quién escribe qué — tablas compartidas

| Tabla / columnas | Escribe coach | Escribe atleta | Divergencia |
|---|---|---|---|
| `athlete_thresholds` (Z1-Z8 por disciplina) | `upsertAthleteThreshold` (`app/(app)/athletes/actions.ts:455-524`), espeja a `athlete_physiology` | **Nunca** | — (pero alimenta el Riesgo #1: el atleta no puede escribir aquí ni indirectamente) |
| `athlete_physiology` (`ftp_watts`, `threshold_hr`, `max_hr`, `threshold_pace_s_per_km`, `css_swim_s_per_100m`) | `upsertAthleteThreshold` (espejo, 3 campos) + `upsertAthleteHeartRates` (`app/(app)/athletes/[id]/physiology-actions.ts:24-76`, solo `threshold_hr`/`max_hr`, upsert parcial) | `saveAthletePhysiology` (fila completa) + `applyModeledFtp` (solo `ftp_watts`) | **RIESGO #1** — escritura del atleta no se espeja de vuelta a `athlete_thresholds` |
| `workout_assignments.status` | Sí (propio `assignment-card.tsx` del coach + flujos de scheduling) | Sí (RPC `athlete_log_assignment`) | Sin gap — misma columna, ambos lados coherentes (último-en-escribir gana, esperado) |
| `workout_assignments.athlete_feedback/athlete_rpe/athlete_feeling` | **Solo lectura** (`assignment-detail-sheet.tsx:262-274` — y solo `athlete_feedback`; `rpe`/`feeling` no se muestran en ningún sitio) | Única escritura, vía RPC `athlete_log_assignment` | Ver Hallazgo §4.1 — dato vivo, coach ciego a 2 de los 3 campos |
| `athlete_goal_events` | Sí (`lib/periodization/goal-events-actions.ts`, alimenta CTL/taper) | Sí (`objetivos/actions.ts`, CRUD) | Sin gap detectado — tabla compartida que ya funciona en ambas direcciones |
| `strava_activities` / `strava_activity_details` / `strava_athlete_meta` | **Solo lectura** (RLS `*_coach_read`, `lib/strava/coach-queries.ts`) | Escritura completa (sync/webhook/emparejado manual) | Sin gap — el atleta es dueño de su cuenta Strava, el coach solo observa |
| `periodizations` / `mesocycles` / `microcycles` / `workout_sessions` / `session_segments` | Escritura completa (motor de planificación) | **Solo lectura** (RLS añadida en `20260529120000_athlete_self_service.sql`: `periodizations_athlete_read`, `mesocycles_athlete_read`, `microcycles_athlete_read`, `wa_athlete_read`, `workout_sessions_athlete_read`, `session_segments_athlete_read`) | Sin gap — es exactamente el sentido correcto (el atleta ve el detalle estructural completo de lo que el coach le asigna: sets/reps/ritmos vía `WorkoutProfile`/`stringifyStructure`, no solo un título) |
| `athletes.user_id` (vínculo auth↔atleta) | — | Trigger `handle_new_user` (repo atleta) al hacer signup con email que coincide con una ficha de atleta sin vincular | Sin gap — mecanismo de alta, no de datos de entreno |

**Respuesta directa a las preguntas del brief:** el atleta SÍ puede marcar un
entreno como completado/saltado (`status`), SÍ puede dejar feedback/RPE
(los tres campos, con formulario dedicado), y SÍ ve los entrenos que el coach
le asigna con detalle estructural completo (no solo fecha/título — ve el
`WorkoutProfile` visual y la descripción textual generada desde
`session_segments`/`workout_blocks`).

## 4. Correcciones a supuestos previos

### 4.1 `athlete_feedback`/`athlete_rpe` NO son schema muerto — la conclusión cambia

`docs/specs/comunicacion-coach-atleta/spec.md` §3.2 (líneas 9-12 y 83-100)
afirma: *"`workout_assignments.athlete_feedback` es en realidad **schema
muerto**: existe en BD, se lee en la UI del coach, pero **ningún componente lo
escribe**"* y *"Es exactamente la misma situación que `athlete_rpe`"*.
`docs/specs/autoria-directa-entrenador/review-2-backlog.md` §6 (líneas
332-347) repite la misma conclusión sobre `athlete_rpe`: *"cero referencias
fuera de los tipos generados **en todo el repo** — ni un formulario que lo
escriba, ni una vista que lo muestre"*.

Ambos documentos son correctos **sobre el repo coach en aislamiento** y
**incorrectos sobre el producto real**. `entrenos-atleta` escribe los tres
campos activamente desde:

- `components/assignment-card.tsx:426-499` (formulario RPE 0-10 + 5 feelings
  + nota libre, visible en `/calendario/dia/[date]` y en la home).
- `app/(app)/actions.ts:47-69` (`saveAssignmentFeedback`) → RPC
  `athlete_log_assignment`.
- La RPC y las columnas existen desde
  `supabase/migrations/20260529120000_athlete_self_service.sql` (status +
  feedback) y `20260530193219_athlete_rpe_feeling.sql` (rpe + feeling) — **de
  finales de mayo / principios de junio de 2026, antes de que se escribiera
  el spec de comunicación** (fechado 2026-07-19).

**Conclusión corregida:** no hay que "activar una columna muerta" ni
construir un formulario de captura desde cero (el backlog estima esfuerzo
**M** asumiendo eso). La captura, validación (`check` constraints 0-10 y
enum de feeling) y RPC ya están en producción y funcionando. El gap real —
mucho más barato — es que **el coach nunca renderiza `athlete_rpe` ni
`athlete_feeling`** en ningún componente (confirmado: cero referencias a esas
dos columnas fuera de `lib/database.types.ts` y documentos de planificación
en todo el repo coach). `athlete_feedback` sí se muestra, de solo lectura, en
`assignment-detail-sheet.tsx:262-274`. El trabajo pendiente es "leer y pintar
2 columnas que ya existen y ya se rellenan", no "diseñar una feature nueva de
captura subjetiva".

### 4.2 `/perfil` no es la superficie natural del atleta — el spec apunta al repo equivocado

El spec `docs/specs/comunicacion-coach-atleta/spec.md` (§1, §3.1, §4.10)
construye toda su propuesta sobre la premisa de que `/perfil`
(`app/(app)/perfil/page.tsx`, **en el repo coach**) es *"la superficie
autenticada del propio atleta"* y que solo le falta una lista compacta de
asignaciones (`self-assignments-list.tsx`) para poder anclar ahí un hilo de
comentarios.

Esa premisa ignora que el atleta real no usa el repo coach en absoluto: vive
en `entrenos-atleta`, una app Next.js separada (con su propio dominio/deploy
probablemente en Vercel), que ya tiene desde hace meses:

- Un calendario completo (`/calendario` + `/calendario/dia/[date]`).
- Una agenda semanal con foco en "hoy" (`/`, home).
- Tarjetas de asignación ricas (`AssignmentCard`/`CompactCard`/`HeroCard`) con
  estado, cumplimiento, feedback y acciones — el ancla natural para un hilo
  de comentarios ya existe y es mucho más rica que la *"ventana rodante de
  ±7 días sin calendario completo"* que el spec propone construir desde cero
  en `/perfil` (§4.10).

**Corrección:** el hilo de comentarios coach↔atleta (F-C del spec) debe vivir
en `entrenos-atleta` (probablemente colgando de `AssignmentCard`, junto al
`<details>` de feedback que ya existe), no en `/perfil` del repo coach.
`/perfil` en el repo coach parece ser una superficie residual — no se ha
podido confirmar en esta pasada si sigue teniendo tráfico real de atletas o
es efectivamente huérfana ahora que existe la app dedicada; **recomendado
verificar antes de invertir en ella**. Antes de mover ese spec a
implementación hace falta una revisión completa asumiendo dos apps/dos
despliegues (RLS `security definer`, revalidación de cache, badges de
no-leído — todo el diseño de F-A a F-D asume un único repo hoy).

### 4.3 Duplicación de lógica cross-repo — patrón ya existente, no improvisado

Contexto para el fix del Riesgo #1: este proyecto **ya tiene precedente**
documentado de copiar/adaptar código entre los dos repos cuando no se puede
compartir un paquete (dos apps Next.js independientes). Ejemplos confirmados:
`lib/strava/zones.ts:1-4` (*"Subset of entrenos-atleta/lib/strava/zones.ts"*),
`components/strava/pmc-chart.tsx:6-8` (*"Copied from
entrenos-atleta/components/strava/pmc-chart.tsx and adapted to shadcn..."*),
y análogos en `lib/strava/mmp.ts`, `best-efforts-aggregate.ts`,
`zones-aggregate.ts`, `power-duration.ts`. El puntero que estos comentarios
comparten (*"ver `lib/strava/discipline.ts` re: cross-repo duplication"*) está
ligeramente desactualizado — ese fichero ya no contiene la nota explicativa
(grep directo no encontró el texto) — señal menor de mantenimiento, no
bloqueante.

## 5. TOP hallazgos accionables (rankeados)

1. **[P0] Umbrales atleta→coach sin espejo (Riesgo #1).** Cada vez que un
   atleta edita `/zonas` o acepta la sugerencia de mFTP, `athlete_thresholds`
   (zonas Z1-Z8 del coach) queda desactualizado en silencio, sin error ni
   aviso a nadie. Fix propuesto: espejo inline en
   `entrenos-atleta/app/(app)/zonas/actions.ts` reutilizando
   `deriveCyclingWkg` (ver §1). Esfuerzo estimado: **S** (un fichero, lógica
   ya existente y testeada en el otro repo).
2. **[P1] `athlete_rpe`/`athlete_feeling` se capturan pero el coach nunca los
   ve.** El dato vivo ya existe (formulario, RPC, constraints) desde hace
   meses; falta únicamente pintarlo en
   `components/periodization/assignment-detail-sheet.tsx` (junto al bloque
   de `athlete_feedback` que ya se muestra, líneas 262-274). Esto invierte
   la estimación de esfuerzo de `review-2-backlog.md` §6 (de **M**,
   "construir captura", a **S**, "leer y pintar 2 columnas"). Alto valor:
   Foster 2001 / Saw et al. 2016 (citados en el propio backlog) respaldan el
   sRPE como señal más sensible que la carga objetiva — y aquí ya está
   fluyendo, solo que a un componente ciego.
3. **[P1] El spec `comunicacion-coach-atleta` apunta al repo/superficie
   equivocada.** Antes de mover ese spec a cola de implementación, redirigir
   F-C (superficie del atleta) de `/perfil` (repo coach) a
   `entrenos-atleta` (calendario/agenda, que ya tiene el ancla rica que el
   spec creía tener que construir) y re-auditar F-A/F-B/F-D asumiendo dos
   apps con despliegues independientes, no un monolito. Evita construir la
   pieza equivocada (ver §4.2).
4. **[P1] Gap de gobernanza de migraciones entre los dos repos.** Grep
   dirigido en `entrenos-online/supabase/migrations/` confirma **cero**
   migraciones que creen `athlete_physiology`, `strava_activities`,
   `strava_activity_details`, `strava_athlete_meta`, las políticas RLS de
   autoservicio del atleta, o la RPC `athlete_log_assignment` — todas viven
   solo en `entrenos-atleta/supabase/migrations/`, aplicadas al MISMO
   proyecto Supabase. El código del repo coach (`threshold-sync.ts`,
   `metrics-sql.ts`, `coach-queries.ts`, `physiology-actions.ts`,
   `activities-table.tsx`) depende en tiempo de ejecución de que esas tablas
   existan. Replay de las migraciones de un solo repo (p.ej. bootstrap de un
   entorno nuevo, disaster recovery) produciría un esquema incompleto que
   rompería el coach en runtime. No hay hoy un documento que diga "qué
   migraciones, de qué repo, en qué orden, reconstruyen el esquema real".
   Recomendado: al menos un README/nota en ambos repos que declare
   explícitamente el split y el orden de aplicación esperado.
5. **[P2 — a vigilar, no urgente] Compliance calculado dos veces,
   independientemente.** El atleta calcula su propio `ComplianceKind`
   (`ok`/`partial`/`off`/`missed`/`pending`/`unplanned`, bandas 80-120%
   verde / 50-80%·120-150% ámbar, `lib/athlete/queries.ts:135-182`) para
   colorear su calendario y sus tarjetas. El coach calcula por su lado
   `complianceWeek` en `lib/athletes/roster-queries.ts` para la columna del
   roster (`components/dashboard/athlete-roster-table.tsx`). No se ha
   verificado en esta pasada si ambas fórmulas coinciden — si no coinciden,
   coach y atleta podrían "discrepar" sobre si una sesión concreta se
   cumplió o no, sin que sea un bug de datos (es un bug de definición
   duplicada). Vale la pena una pasada de comparación puntual, no requiere
   acción inmediata.
6. **[Confirmado, sin acción] `athlete_goal_events` funciona bien.** A
   diferencia de lo que el nombre sugiere, ya es tabla verdaderamente
   compartida (coach la usa para CTL/taper, atleta hace CRUD desde
   `/objetivos`) — se incluye aquí solo para dejar constancia de que se
   verificó y no es un problema.
