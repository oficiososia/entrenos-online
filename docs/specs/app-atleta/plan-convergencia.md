# Plan de convergencia — poner la app del atleta a la par del motor del coach

> Análisis multi-agente (13 lectores + cruce + verificación adversarial + panel de
> arquitectura) del 2026-07-23. Repos: `entrenos-online` (coach) y `entrenos-atleta`
> (atleta), **una sola BD Supabase** `nlxoxzvtykvjuzbwkubs`.
>
> Sustituye/actualiza el diagnóstico de `mapa-y-divergencias.md` (2026-07-20).
> Las afirmaciones marcadas ✅ están verificadas a mano contra el código actual.

## Diagnóstico de fondo

La app del atleta **no está atrasada: está desacoplada.** Se congeló el 2026-06-04 con
un contrato de lectura estrecho (`workout_assignments` + `workouts.structure`) y desde
entonces el coach ha construido **tres capas nuevas ENCIMA** sin que el consumidor cambie
una línea: composición de sesiones (`session_segments`), calentamiento/vuelta-a-la-calma
por precedencia, duración/TSS planeados por el motor de horas, intención de mesociclo,
ECO, fuerza sin workout.

Resultado: el atleta recibe una **fotocopia recortada** de la prescripción y no lo sabe.
**La deuda es de CONTRATO, no de UI.** El arreglo mayoritario no es UI nueva — es *leer
los campos que ya existen* y *dejar de recalcular lo que ya viene resuelto*.

### Los tres cortes del contrato (verificados)
1. ✅ El SELECT de `entrenos-atleta/lib/athlete/queries.ts:195-208` trae solo el bloque
   principal: ni overrides (`override_warmup/cooldown_session_id`), ni `session_segments`,
   ni nombre/objetivo/zona de bloque. (RLS `session_segments_athlete_read` ya existe.)
2. ✅ El atleta **recalcula** lo que el coach ya persistió: `computePlannedTotals`
   (`lib/workouts/totals.ts`) ignora ramps y da `duration_s = 0` en natación (mide en
   metros), en vez de leer `planned_duration_s` / `planned_tss`.
3. El veredicto de cumplimiento indexa las zonas Z1–Z8 del coach sobre los 5 buckets de
   FC de Strava (`lib/strava/match.ts:112-120`) → un Z6 devuelve `false` siempre.
   **Matiz verificado:** hoy es LATENTE — `computeVerdict` se llama pero `VerdictBadge` no
   se renderiza en ninguna pantalla del atleta. La divergencia visible hoy es `/analitica`.

### Dos heridas independientes (no son deriva)
- ✅ **P0 seguridad:** el webhook Strava (`lib/strava/webhook.ts:301-314` y `284-296`)
  borra `strava_activities` por `id` y desconecta cuentas por `owner_id` **sin comprobar
  propietario ni firma**, con service role. IDs de Strava son enumerables.
- **Bucle de umbrales roto en silencio:** el commit `5d47687` cambió el espejo directo por
  la RPC `athlete_propose_threshold`, cuya migración `20260720120000` **no está en el repo
  atleta** y el cliente traga el error con `console.warn`. El atleta cambia su CSS/FTP y no
  pasa nada: el coach sigue con umbrales viejos.

## Estrategia firmada: **un contrato de lectura único**

El atleta lee lo que el coach ya resolvió y deja de recalcular. Ganó 3/3 veredictos
(riesgo, valor, durabilidad). Piezas:

- El contrato vive como **vista/RPC en las migraciones del COACH** que ambas apps leen.
- `lib/workouts/effective-segments.ts` (coach) sigue siendo el **hogar canónico TS** de la
  precedencia — ya existe, ya está testeado, ya lo consumen export/TP/ZWO/periodización.
  **No se extrae; se comparte** vía la vista, atada con un **test de paridad** en el repo
  coach que impide que la vista derive del TS (ese test es el guardarraíl anti-recurrencia).
- Injertos: (a) regenerar `database.types.ts` del atleta ANTES de tocar queries, para que
  los P0 salgan como errores de compilación; (b) cerrar los 2 P0 de horas en un PR pequeño
  e independiente primero; (c) harness mínimo de tests antes de reescribir `fetchMyAssignments`;
  (d) fallback honesto: `planned_*` null → `—`, nunca 0 ni otra mentira.
- Descartado por ahora: monorepo y gate de tipos cross-repo en CI (prematuros con dos repos
  git independientes; test de paridad + regeneración manual bastan).

## Gaps confirmados (21)

| ID | Título | Sev | Esf | Tipo | Fase |
|----|--------|-----|-----|------|------|
| G07 | Webhook Strava borra/desconecta sin autenticar | **P0** | S | seguridad | F0 |
| G05 | Canal de umbrales atleta→coach muerto y silencioso | **P0** | S | bucle-roto | F0/F4 |
| G06 | El atleta recalcula duración/TSS y no cuadran (0 en nado) | **P0** | S | divergencia | F1 |
| G01 | El entreno llega sin calentamiento ni vuelta a la calma | P0→P1 | M | fidelidad | F1/F2 |
| G02 | Sesiones compuestas llegan como título vacío | P0→P1 | M | fidelidad | F1/F2 |
| G04 | El atleta lee "Z4" y la app nunca dice qué es Z4 | **P0** | M | fidelidad | F2 |
| G16 | Falta policy RLS para leer sesiones de override | P2 | S | deuda | F1 |
| G08 | La fuerza llega como un "Entreno" en blanco | P1 | S | fidelidad | F2 |
| G09 | Nombre/objetivo/zona del bloque no llegan | P1 | S | fidelidad | F2 |
| G03 | Veredicto compara dos monedas de zona (latente) | P0→P2 | M | divergencia | F3 |
| G14 | El veredicto ignora la potencia (bici sin pulso) | P1 | M | divergencia | F3 |
| G19 | Fallos de sync con Strava se tragan sin rastro | P1 | M | bucle-roto | F3 |
| G10 | La intención del bloque (modo/objetivo) no la ve nadie | P1 | M | datos-no-consumidos | F4 |
| G11 | Bucle de una sola dirección: coach no puede contestar | P1 | L | bucle-roto | F4 |
| G20 | El spec de comunicación apunta a pantalla huérfana del repo coach | P1 | S | deuda | F4 |
| G12 | Dos repos, una BD, ningún contrato (tipos de junio) | P1 | M | deuda | F0 |
| G13 | Cero tests + 13 errores de lint (hooks condicionales) | P1 | L | deuda | F0 |
| G15 | Reparto de zonas de la semana publicado y sin leer | P2 | M | datos-no-consumidos | diferido |
| G17 | ECO, la moneda del coach, no existe para el atleta | P2 | M | datos-no-consumidos | diferido |
| G18 | Objetivos del atleta y periodización del coach son silos | P2 | M | bucle-roto | diferido |
| G21 | Dos design systems sin una línea compartida | P1 | XL | deuda | fuera de alcance |

## Plan por fases

### F0 — Red de seguridad + tipos honestos + de-riesgo P0 (desbloquea todo)
Cierra G07, G05 (parcial), G12, G13.
- **[S]** Webhook: filtrar `delete` por propietario (`.eq athlete_id`) y validar que
  `owner_id` tiene conexión antes de actuar; dejar de responder 200 tragándose todo.
  `entrenos-atleta/lib/strava/webhook.ts:284-314`, `app/api/strava/webhook/route.ts:36-52`.
- **[S]** Verificar con `list_migrations` si `20260720120000_athlete_threshold_proposals`
  está aplicada; versionarla en el repo atleta; quitar el `console.warn` silencioso.
- **[M]** Regenerar `entrenos-atleta/lib/database.types.ts` (congelado 2026-06-02, ~66
  migraciones detrás). Arreglar los errores de compilación (son los P0 saliendo a la luz).
- **[M]** Instalar vitest + harness de contrato sobre `fetchMyAssignments`,
  `computePlannedTotals`, `computeVerdict` con fixtures (nado en metros, Z6, sesión compuesta).
- **[S]** Arreglar los 13 errores de lint (`useFormStatus` condicional en `button.tsx:87`).

**Criterio de hecho:** `npm run lint` = 0 errores; `npm run test` pasa; migración de
umbrales versionada; POST falso al webhook NO borra actividad ajena; `tsc` compila.

### F1 — El contrato de lectura resuelto
Cierra G06, G16; deja datos disponibles para G01/G02.
- **[L]** Migración en el repo COACH: vista/RPC `athlete_prescription` que resuelve
  warmup/cooldown por precedencia (espejando `effective-segments.ts`), expone
  `session_segments` y hace COALESCE de `planned_duration_s`/`planned_tss` (nunca recalcula).
  **+ test de paridad** vista↔`effective-segments.ts` en el repo coach.
- **[M]** Auditar el `USING` de las policies sobre `session_segments`/`workout_sessions` y
  cubrir las sesiones referenciadas por overrides y `default_warmup/cooldown_session_id`.
- **[M]** Reescribir `fetchMyAssignments` para leer la vista; **borrar** `computePlannedTotals`
  del path de lectura; fallback a `—` cuando `planned_*` venga null.
- **[M]** Misma reescritura en `lib/athlete/calendar.ts:180-184` y `:305`.

**Criterio de hecho:** la duración de un nado real ya no es 0 y el TSS coincide con
`planned_tss`; test de paridad pasa; una asignación con override devuelve el calentamiento
correcto por la vista.

### F2 — Fidelidad del entreno visible
Cierra G01, G02, G04, G08, G09.
- **[M]** Renderizar calentamiento + principal + vuelta a la calma y sesiones de N bloques
  en `components/agenda/hero-card.tsx` (hoy asume un solo bloque). *Único render nuevo real.*
- **[M]** `/zonas`: tabla de zonas real (`zone_definitions` + `athlete_zone_overrides`);
  `stringify` pinta `Z4 · 155-168 bpm`. Fallback "sin zonas configuradas".
- **[S]** Fuerza: pintar `custom_description` como contenido y deducir disciplina "fuerza".
- **[S]** Usar `workout_blocks.name/objective_id/zone_id` como título en vez de la disciplina.

**Criterio de hecho:** una sesión compuesta se ve completa en el móvil; `8x100 @ Z4`
muestra el ritmo asociado; la fuerza muestra la dosis; dos nados distintos tienen títulos distintos.

### F3 — Cumplimiento honesto
Cierra G03, G14, G19.
- **[M]** Dejar de indexar Z1–Z8 sobre los 5 buckets de Strava; comparar contra las
  fronteras del propio coach (ya disponibles tras F2) o degradar a cumplimiento honesto
  por distancia/tiempo. Nunca mantener un juicio imposible.
- **[M]** Usar buckets de potencia para el veredicto cuando no hay FC (bici con potenciómetro).
- **[M]** Distinguir "sin zonas" de "Strava falló (429)": quitar el `.catch(()=>[])`,
  persistir estado de error, permitir reintento.

**Criterio de hecho:** un Z6 ejecutado bien ya no se marca incumplido; una bici con potencia
recibe veredicto; un 429 deja rastro reintentable.

### F4 — El bucle de vuelta (candidata a diferir si la demo aprieta)
Cierra G10, G11, G20, G05 (cierre).
- **[M]** Consumir `coach_block_mode`, `coach_block_objective`, `mesocycle_discipline_intent`
  (policy `athlete_read` ya prevista) + `intensity_target` para el contexto de la semana.
- **[M]** Mostrar al atleta el estado de su propuesta de umbral (adoptada/descartada).
- **[L]** Hilo de comentarios coach↔atleta: **redirigir** el spec (hoy anclado en `/perfil`
  del repo coach, ruta huérfana) a la app del atleta. Tabla `assignment_comments` + RLS
  bidireccional, asumiendo dos apps con deploys independientes.

## Fuera de alcance (deliberado)
- **G21** design system compartido / monorepo (XL). Mitigación barata: alinear a mano las
  variables `--zone-*` del atleta con el `MASTER.md` del coach.
- **Gate de tipos cross-repo en CI** — frágil con dos repos independientes.
- **G17** ECO en el atleta — asimetría de vocabulario, no mentira. Diferir tras F1-F3.
- **G18** reconciliación objetivos↔periodización — divergencia molesta, no P0 de la sesión diaria.
- **G15** reparto de zonas semanal como gráfico — entra solo si la decisión 3 elige "Medio".

## Decisiones cerradas (2026-07-23)

Visión del producto (palabras del usuario): *"la parte del atleta es para ver la
planificación que le manda el entrenador; es como unir Strava y TrainingPeaks."* → La app
del atleta es un **lector/ejecutor puro**: fusiona el entreno prescrito (TrainingPeaks) con
lo ejecutado (Strava) y **no define ni recalcula lógica de dominio propia**.

1. ✅ **Contrato = la BD entrega el entreno resuelto, el atleta solo lee.** Vista/RPC en el
   repo coach + test de paridad con `effective-segments.ts`. No monorepo, no fork — meter
   lógica en el atleta contradice la visión "solo muestra" y es la causa de la deriva.

   > **Aclaración del usuario (2026-07-23) sobre el calentamiento (G01):** *"los calentamientos
   > los tiene que fijar el entrenador desde la app; esta parte solo ve cosas."* → El atleta NO
   > decide de dónde sale el calentamiento; espeja el resolutor canónico (`effective-segments.ts`)
   > y muestra exactamente lo que el entrenador fija (hoy: override por asignación). NO se enseña
   > al atleta a inyectar el `default_warmup_session_id` del bloque. Si en el futuro el entrenador
   > quiere que ese default se aplique solo, es un cambio en SU motor (effective-segments.ts + su
   > test); el atleta lo heredará gratis por espejar la fuente. → El `athlete_prescription.draft.sql`
   > ya está correcto en esto (expone el block-default como dato informativo, no lo inyecta).
   >
   > **Hallazgo separado, del lado del ENTRENADOR (fuera de este plan):** el mecanismo
   > "calentamiento por defecto del bloque" está a medias en la app del coach: se puede elegir en
   > el selector (`assignment-detail-sheet.tsx:289`) pero `resolveWarmupCooldown`
   > (`lib/library/warmup-cooldown-resolver.ts`) tiene 0 usos en render/export, así que nunca se
   > aplica. Decidir si debe auto-resolverse o si el override por asignación es la única palanca.
2. ✅ **Migración de umbrales:** verificar con `list_migrations` si está aplicada ANTES de
   tocar la BD compartida de prod. (Requiere auth de Supabase MCP — pendiente en esta sesión.)
3. ✅ **Periodización mostrada al atleta = Mínimo:** modo de bloque + objetivo del coach
   como contexto de la semana. Reparto de zonas (G15) y ECO (G17) diferidos.
4. ✅ **Secuencia = bases primero:** F0 + F1 antes de nada visible.

### Bloqueo conocido
F0 (verificar/versionar la migración de umbrales) y F1 (crear la vista en el repo coach)
**tocan la BD Supabase compartida de producción**. Necesitan auth del MCP de Supabase, que
esta sesión no tiene. Antes de ejecutar esas partes hay que autenticar Supabase (o aplicar
las migraciones vía `supabase` CLI / branch). Las tareas de solo-código del atleta
(webhook, tipos regenerados, lint, tests, reescritura de queries) no están bloqueadas.
