# Auditoría — ¿puede el entrenador crear/guardar periodizaciones SIN atleta, asignarlas después, y se modifican de verdad?

> Fecha: 2026-08-01. Alcance: investigación pura (sin tocar código de
> producción), en respuesta a la pregunta literal del entrenador: *"revisar la
> interfaz para ver si realmente puede el entrenador crear y guardar
> periodizaciones SIN atleta y luego asociarlas, y que estas se modifiquen
> realmente; hasta qué punto se puede hacer para que luego el sistema adapte
> los entrenos a cada atleta"*. Diseño de referencia:
> [`diseno-plantilla-adaptador.md`](./diseno-plantilla-adaptador.md) (§L1
> plantilla, §L2 adaptador, §L3 guardarraíles). Metodología: recorrido real de
> la UI con dev server + sesión autenticada, cruzado línea a línea contra el
> código fuente, las migraciones SQL y dos auditorías previas ya existentes en
> este mismo directorio (`diagnostico.md` 2026-07-17, `review-2-backlog.md`
> 2026-07-18) — se corrige explícitamente lo que esas dos ya han dejado
> obsoleto por el ritmo del repo (ver §2.c).

---

## 0. Resumen ejecutivo (15 líneas)

**2a — ¿Crear sin atleta?** NO, y no por descuido sino por diseño en
**cinco capas independientes**: `periodizations.athlete_id uuid not null`
(BD), la propia política RLS `periodizations_owner` (exige `athletes.coach_id
= auth.uid()` vía el `athlete_id`), `periodizationCreateSchema` (Zod,
`lib/schemas.ts:744`), y los DOS puntos de entrada de UI —conversacional
(`requiredComplete`, `lib/periodization/conversational-draft.ts:224-230`) y
diálogo clásico (`canAdvanceFromBasics`, `new-periodization-dialog.tsx:328-336`)—
bloquean avanzar sin atleta. **2b — ¿Duplicar/clonar a otro atleta?** NO.
Solo existe `duplicateMicrocycleAssignments` (semana→semana, **mismo plan**,
rechaza explícitamente periodizaciones distintas, `actions.ts:1060-1071`); cero
funciones `clone`/`duplicatePeriodization` en todo el árbol. **2c — ¿Qué se
edita?** Muchísimo más de lo que un vistazo rápido sugeriría: plan, mesociclo
(fase/fechas/**horas·semana ya inline**, modo de bloque, intención por
disciplina, objetivo), microciclo (tipo de semana, TSS, horas/sesiones por
disciplina, % de zona, semana de test), día (crear/mover/editar/duplicar
semana) y, lo más nuevo, el **patrón semanal declarativo** de `/objetivos`
(`weekly-pattern-grid.tsx`) que el scheduler obedece de verdad
(`session-scheduler.ts:225`, no es aspiracional). **2d — ¿Se modifican de
verdad?** SÍ: hay un modelo de propiedad del dato en tres capas
(`is_manual_override` en zona-objetivo y en horas/sesiones, más
`isEngineSeededAssignment` en el calendario día-a-día) impuesto en SQL, no solo
en UI — el motor tiene **prohibido en el propio RPC** pisar una fila marcada
como editada a mano, incluso en modo "overwrite". **Recomendación (punto 4):**
NO crear tablas nuevas todavía — usar un **atleta-plantilla ficticio** (mismo
patrón que `athletes.is_test`, ya construido y probado) y una periodización
real colgada de él; reutiliza el 100% del motor/UI existentes y su único
riesgo (fuga de atleta ficticio en listados reales) ya se gestiona hoy con el
mismo mecanismo. Migrar a tablas propias (`plan_templates`) solo si el volumen
de plantillas crece o se quieren compartir entre coaches.

---

## 1. Recorrido real de la UI

### 1.1 Cómo se hizo

- Dev server levantado con `.claude/launch.json` (la entrada `"nextjs-dev"`
  **ya existía**, `npm run dev`, puerto 3000) vía `preview_start`. Arrancó
  limpio (`Ready in 641ms`, Next.js 16.2.6 Turbopack) — sin errores de build.
- **Autenticación:** no tuve que hacer login manual — la sesión de navegador
  del entorno ya traía cookie válida de coach (`atleta.demo@entrenos.test`,
  visible en el menú de cuenta de la barra lateral). Es decir, **sí pude
  entrar**, cosa que la consigna pedía intentar antes de caer a "solo código".
- **Limitación real encontrada y por qué el recorrido se apoya en código para
  el detalle fino:** el pane del navegador de este entorno **no composita
  frames** — `computer{action:"screenshot"}` devolvía siempre `"the Browser
  pane is not displayed, so the page is not compositing frames"`, y confirmé
  que el problema no era solo de captura de imagen: un `left_click` sobre
  botones/pestañas/enlaces (incluido un `<Link>` de navegación plano de la
  barra lateral, sin ningún diálogo de por medio) **no cambiaba el estado de
  la página** en ningún caso probado. La navegación por **URL directa** sí
  funcionó siempre (confirmada con el árbol de accesibilidad real después de
  cada navegación, con datos reales de BD). Por tanto:
  - Lo que describo como "visto en vivo" en §1.2 es el árbol de accesibilidad
    real (`read_page`) de una pantalla alcanzada por URL, con datos reales.
  - Lo que hay **dentro** de una misma ruta pero detrás de un clic (pestañas
    `Foto`/`Calendario`/`Por validar`/`Cumplimiento` del detalle de plan,
    diálogos como `NewPeriodizationDialog` o `DuplicateWeekDialog`) no pude
    interactuar con ello en vivo — está verificado leyendo el componente
    fuente exacto y su server action, no "se supone que funciona así".
  - No se pudo capturar una imagen (`screenshot`) por la misma razón; las
    "capturas" de este informe son transcripciones fieles del árbol de
    accesibilidad real, citadas tal cual las devolvió el navegador.

### 1.2 Pantallas visitadas con datos reales

**`/periodization`** (listado) — coach con **1 atleta con plan**: fila
"Miguel Benito Castellanos" → plan "Ironman Vitoria 2027", fase "Base",
ventana `1 sep 2026 – 30 may 2027`, evento A "Ironman de Vitoria" 30 may,
estado "Por empezar". Botón primario `Nueva periodización` (href
`/periodization/nueva`) + enlace secundario `Prefiero el formulario` — exactamente
la jerarquía que documenta `new-periodization-launcher.tsx:6-14` ("convivencia,
no sustitución").

**`/periodization/2a7c6307-…`** (detalle del plan real) — confirmado en vivo:
cabecera con `Generar semana con IA` / `Exportar (.zwo)` / `Exportar (CSV)` /
`Editar`; banner de **avisos del motor** ("falta el CTL de partida del
atleta"); tarjeta "Objetivos de los bloques" con botón `Abrir`; pestañas
`Resumen · Foto · Calendario · Por validar · Cumplimiento`
(`periodization-detail-tabs.tsx:14-20`); panel "Estado del plan" con horas de
la semana (10,5h, -29,9% vs. objetivo de 15h), carga semanal (ECO 1597), 4
bloques del plan con su modo (`Base`, `Calidad`, `Calidad`, `Afinamiento`) y
fechas reales; metodología "Cejuela (ECO · piramidal→polarizada)"; copiloto
lateral con 5 acciones rápidas; panel de **3 diales** ("Volumen vs.
intensidad", "Progresión base vs. específico", "Énfasis en el limitador",
todos en "Neutro· 0") + toggle "Periodización inversa".

**`/periodization/2a7c6307-…/objetivos`** — confirmado en vivo con datos
reales: la rejilla **Patrón semanal** (`weekly-pattern-grid.tsx`) con 3
disciplinas × 7 días × 2 slots (Larga/Calidad) = 42 botones, **todos vacíos**
en este plan (el coach todavía no ha fijado ningún día); debajo, 4 tarjetas de
bloque (`Bloque 1: Base`, `07/09–27/12`, "Propuesta del plan") con combobox
`Modo` = "Base", combobox de limitador = "El del perfil del atleta", textarea
de objetivo libre, y selector de disciplinas activas con 5 niveles de
"Énfasis de calidad" — todo ya propuesto por el copiloto determinista al
crear (`proposeBlockObjectives`, `actions.ts:220-229`), no en blanco.

No se intentó (por la limitación de clic) rellenar el formulario clásico en
vivo pulsando "Prefiero el formulario", pero su gate de avance está verificado
línea a línea en §2.a — no depende de la interacción fallida para ser cierto.

---

## 2. Qué se puede hoy, punto por punto

### 2.a ¿Se puede crear una periodización SIN elegir atleta?

**NO. Evidencia en cinco capas independientes, ninguna opcional:**

| Capa | Fichero:línea | Qué dice |
|---|---|---|
| Base de datos | `supabase/migrations/20260524190000_periodization_schema.sql:22` | `athlete_id uuid not null references public.athletes(id) on delete cascade` — constraint física, confirmado que **ninguna migración posterior la toca** (grep de `alter table.*periodizations` en las 4 migraciones que existen sobre esta tabla: ninguna es sobre `athlete_id`) |
| RLS | `20260524190000_periodization_schema.sql:74-77` | La política `periodizations_owner` exige `exists (select 1 from athletes a where a.id = athlete_id and a.coach_id = auth.uid())` — con `athlete_id` nulo el `EXISTS` nunca es cierto: **ni saltándose la app** se podría leer/escribir una fila sin atleta |
| Validación (Zod) | `lib/schemas.ts:744` | `athlete_id: z.string().uuid("Selecciona un atleta")` — obligatorio, sin `.optional()`/`.nullable()` |
| Server action | `app/(app)/periodization/actions.ts:104-108` | `createPeriodization` corta en seco si `periodizationCreateSchema.safeParse` falla, antes de tocar la BD |
| UI — entrada por defecto (`/periodization/nueva`, conversacional) | `lib/periodization/conversational-draft.ts:224-230` (`requiredComplete`) + `components/periodization/conversational-periodization.tsx:898,1634` (`canCreate`, botón `disabled={!canCreate}`) | `d.athlete_id.length > 0` es la PRIMERA condición del gate — verificado yo mismo, no citado de memoria |
| UI — escape hatch (diálogo clásico) | `components/periodization/new-periodization-dialog.tsx:328-336` (`canAdvanceFromBasics`) | `athleteId.length > 0` bloquea el botón "Siguiente" (línea ~797-802); el único input de atleta es un `<Select>` poblado por `fetchCoachAthletes()` (líneas 567-594) — no hay opción "sin atleta" en la lista |

Las cinco capas coinciden. No es un bug corregible con un flag: es una
decisión estructural repetida a propósito en cada nivel.

### 2.b ¿Se puede duplicar/clonar un plan existente a otro atleta?

**NO.** Lo único que existe es duplicar **una semana dentro del MISMO plan**:

- `duplicateMicrocycleAssignments(sourceMicrocycleId, targetMicrocycleId, opts)`
  — `app/(app)/periodization/actions.ts:1022-1143`. Comprueba explícitamente
  (líneas 1060-1071) que origen y destino resuelven al **mismo**
  `periodization_id`; si no, devuelve `"Origen y destino deben pertenecer a la
  misma periodización."` — no es un olvido, es un rechazo deliberado, documentado
  en el propio comentario (líneas 985-992: *"dos periodizaciones del mismo
  coach son ambas 'suyas', pero duplicar de una a otra no tiene sentido de
  producto"*, escrito ANTES de que existiera el caso de uso "plantilla" que
  este informe investiga).
- Lógica pura: `lib/periodization/duplicate-week.ts` — `dayOffsetInWeek`
  (líneas 71-76) calcula el offset **módulo 7** (lunes→lunes, martes→martes…);
  es inherentemente de una sola semana, no de un plan completo.
- UI: `components/periodization/duplicate-week-dialog.tsx` — el selector
  "Semana destino" (líneas 67-70, `targets`) se construye solo a partir de la
  prop `allMicrocycles`, que el caller llena con las semanas **del mismo
  plan**. No hay selector de atleta ni de plan en ningún punto del diálogo.
- Cero resultados de `clone`/`duplicatePeriodization`/`duplicatePlan` en
  `app/`, `components/` o `lib/` fuera de usos no relacionados
  (`structuredClone`, `React.cloneElement`, comentario sobre el "clone" visual
  del `DragOverlay`).
- **Corroborado por dos auditorías previas ya en este repo**, escritas sin
  que yo las guiara: `diagnostico.md` (2026-07-17, tabla de paridad
  TrainingPeaks: *"Plantillas de semana reutilizables: Ausente"*) y
  `review-2-backlog.md` (2026-07-18, candidato #9, título literal *"Plantillas
  de semana/plan reutilizables entre atletas"*, con la MISMA conclusión de
  mecanismo: generalizar `duplicate-week.ts`).

### 2.c ¿Qué se puede editar de un plan ya creado, y con qué granularidad?

La superficie editable es bastante más rica de lo que la pregunta del
entrenador podría sugerir. Por nivel, con fichero y acción exacta:

**Plan**
| Qué | Acción | Fichero |
|---|---|---|
| Nombre / fechas / notas / metodología / evento A-B-C | `updatePeriodization` | `actions.ts:425-461`, UI `edit-periodization-dialog.tsx` |
| Borrar plan | `deletePeriodization` | `actions.ts:467-478` |
| 3 diales (volumen↔intensidad, base↔específico, énfasis del limitador) | `saveCoachDials` / `previewCoachDials` / `revertCoachDials` | `[id]/dial-actions.ts`, UI `coach-dials-panel.tsx` (visto en vivo) |
| Periodización inversa (toggle) | `setPeriodizationInverse` | `[id]/foto-actions.ts:546` |
| Aceptar/editar/rechazar macro propuesto por IA (recrea TODOS los mesociclos) | `acceptAiProposal` / `editAndAcceptAiProposal` / `rejectAiProposal` | `[id]/ai-proposal-actions.ts`, RPC `orchestrate_macro_materialize` |

**Mesociclo**
| Qué | Acción | Fichero |
|---|---|---|
| Fase / fechas / notas / **horas·semana objetivo** | `updateMesocycle` | `actions.ts:484-520` |
| Horas·semana — **control inline ya cableado** (clic-para-editar sobre la propia barra del mesociclo, con "vacío = volver a heredar del atleta") | `MesoInlineField` → `persist()` → `updateMesocycle` | `components/periodization/mesocycle-bar.tsx:415-436` |
| Modo de bloque (base/calidad/descarga/afinamiento) + limitador | `saveMesocycleBlockMode` | `[id]/mesocycle-mode-actions.ts:311` |
| Intención por disciplina (qué disciplinas trabajan, énfasis de calidad 5 niveles, tipo de calidad) | `saveBlockIntents` | `[id]/mesocycle-mode-actions.ts:617` |
| Objetivo del bloque (frase libre / propuesta IA) | `acceptPeriodObjective` / `discardPeriodObjective` | `[id]/period-objective-actions.ts` |

> **Corrección a `review-2-backlog.md` (2026-07-18):** ese documento listaba
> la edición de horas/semana del mesociclo como su candidato **#1** del
> backlog, con el backend listo pero **"sin UI"** (`mesocycle-bar.tsx:98`,
> TODO). Verificado ahora en código real: **ya está resuelto** —
> `mesocycle-bar.tsx:415-436` tiene el campo inline funcionando end-to-end.
> Es exactamente el tipo de deriva que esos mismos documentos avisan que
> puede pasar en dos semanas en este repo (`mapa-procesos-entrenador.md`
> línea 14: *"cualquier fila marcada aquí como 'No'/'Parcial' debe
> reconfirmarse en vivo"*) — y así ha sido.

**Microciclo (la "Foto")**
| Qué | Acción | Fichero |
|---|---|---|
| TSS objetivo (único campo inline "clásico") | `updateMicrocycleTargetTss` | `actions.ts:535-579` |
| Tipo de semana (AJUSTE/CARGA/REC/IMPACTO/RECU) | `upsertMicrocycleType` | `[id]/foto-actions.ts:124` |
| Horas/sesiones planificadas por disciplina | `upsertPlanVolume` | `foto-actions.ts:157` — protegido por `is_manual_override` (§2.d) |
| Ajuste global de volumen (bulk) | `applyGlobalVolumeAdjustment` | `foto-actions.ts:236` |
| % de zona (celda-pivote real) | `upsertZoneDistribution` | `foto-actions.ts:287` |
| % objetivo de zona por metodología | `upsertMicrocycleZoneTargets` | `foto-actions.ts:448` — protegido por `is_manual_override` (§2.d) |
| Marcar/desmarcar semana de test | `upsertMicrocycleTest` / `deleteMicrocycleTest` | `foto-actions.ts:350,383` |
| Disparar materialización (Rellenar/Regenerar) | `fillFotoGrid` | `foto-actions.ts:611` |
| Ver/resincronizar desfase Foto↔Calendario | `fetchCalendarDrift` / `resyncCalendarWithFoto` | `foto-actions.ts:652,683` |

**Día / asignación**
| Qué | Acción | Fichero |
|---|---|---|
| Crear (catálogo / sesión completa / texto libre) | `assignWorkout` / `assignSession` | `actions.ts:590-699` |
| **Mover por drag&drop** — el backend lleva tiempo listo; `diagnostico.md` (2026-07-17) lo marcaba como el gap #1 por NO tener UI cableada, pero `mapa-procesos-entrenador.md` (2026-07-18) confirma que se cableó **ese mismo día** (commit `444bba8`) | `moveAssignment` | `actions.ts:892-971` |
| Editar (estado/feedback/hora/overrides calentamiento-vuelta a la calma) | `updateAssignment` | `actions.ts:705-758` |
| Eliminar | `deleteAssignment` | `actions.ts:764-794` |
| Aceptar/rechazar lo generado por el motor ("Por validar") | `acceptGeneratedAssignment` / `rejectGeneratedAssignment` | `actions.ts:869-881` |
| Duplicar semana completa (mismo plan) | `duplicateMicrocycleAssignments` | `actions.ts:1022-1143` |
| Quick-add ligero (popover, sin sheet completo) | — | `quick-add-popover.tsx` |

**Patrón declarativo de plan (lo más nuevo — F1 autoría-directa, visto en vivo)**
| Qué | Acción | Fichero |
|---|---|---|
| Fijar el día de la larga/calidad por disciplina | `upsertDayPreference` / `deleteDayPreference` | `[id]/day-preferences-actions.ts`, UI `weekly-pattern-grid.tsx` |
| Consumo real (no aspiracional) por el scheduler | `pinnedDays` en `ScheduleConstraints` | `lib/periodization/session-scheduler.ts:41-73` (interfaz), `:211-228` (lógica: los pines reclaman día **antes** que cualquier heurística) |

Conclusión de 2.c: la superficie de edición manual ya es amplia y granular en
casi todos los niveles — el hueco real no es "no se puede editar nada", es
específicamente "no existe una PLANTILLA sin atleta que editar de esta misma
forma" (2.a/2.b).

### 2.d Al cambiar algo, ¿qué se re-materializa y qué queda obsoleto? ¿"Se modifican de verdad"?

**Sí, de verdad** — hay un modelo de propiedad del dato en tres capas,
impuesto en SQL además de en TypeScript, que decide qué puede tocar la
regeneración automática y qué no:

1. **% de zona por metodología** — `microcycle_zone_targets.is_manual_override`
   (migración `20260603150000_training_methodologies.sql`). Si el coach edita
   una zona a mano, la fila queda marcada y el modulador de tipo de semana la
   respeta sin tocarla: `lib/periodization/zone-emphasis.ts:330`
   (`if (rows.some((r) => r.is_manual_override)) return rows;`).
2. **Horas/sesiones por disciplina** — `microcycle_plan_volume.is_manual_override`
   (migración `20260701150000_plan_volume_manual_override.sql`). La garantía
   está en el propio **RPC** `seed_microcycle_plan_volume`, no solo en la app:
   `where not t.is_manual_override` (línea 102 de la migración) excluye esas
   filas del `UPDATE` **incluso en modo `overwrite`** — un bypass de la UI no
   podría saltárselo porque vive en la función de base de datos.
3. **Asignación día a día** — `isEngineSeededAssignment`
   (`lib/periodization/assign-catalog-workouts.ts:202-212`) exige **las seis
   condiciones a la vez** (`workout_id` no nulo, sin `session_id`, sin
   `scheduled_time` manual, sin overrides de calentamiento/vuelta a la calma,
   `custom_description` vacío o con el marcador `⚙ GENERADO:`,
   `generated_status` en `null`/`pending`) para que una fila se considere "del
   motor" y por tanto regenerable. Cualquier edición humana la saca de esa
   categoría **para siempre**.
4. **Detección de desfase Foto↔Calendario** —
   `lib/periodization/calendar-drift.ts`. Compara
   `max(microcycle_zone_distribution.updated_at)` contra el `created_at` más
   reciente de las filas del motor, con una tolerancia de 5s
   (`CALENDAR_DRIFT_TOLERANCE_MS`, línea 92) para no confundir el desfase de
   dos relojes (app vs. BD) con una edición real. Si detecta desfase, **avisa
   y no toca nada** hasta que el coach acepta; solo entonces
   `resyncCalendarWithFotoCore` (líneas 342-399) re-deriva **únicamente las
   semanas desfasadas**, reutilizando `isEngineSeededAssignment` para
   preservar de nuevo cualquier fila ajena al motor.

**Caveat conocido (no nuevo, heredado y ya documentado):**
`diagnostico.md` (punto 7, y `auditoria-interfaz-entrenador.md` P0-2) señala
que editar UNA celda de la Foto no re-dispara el calendario automáticamente
(`upsertZoneDistribution` solo escribe y revalida, no llama a
`resyncCalendarWithFotoCore`), y que el paso de asignación de
`fillFotoGridCore` corre dentro de un `try/catch` mudo cuyo resultado no llega
al toast. El propio `calendar-drift.ts` es la respuesta a ese hueco (detecta y
avisa), pero el resync sigue siendo **opt-in** — existe una ventana en la que
el coach podría no reparar en el banner. No es un hallazgo nuevo de este
informe; se cita porque es relevante para "hasta qué punto se modifica de
verdad": la respuesta correcta es *"sí, con una arquitectura real de
propiedad del dato — con un aviso, no un silencio, en el único punto donde
hoy puede quedar atrás"*.

---

## 3. Hueco exacto hasta "plantilla sin atleta → asignar → adaptar"

Orden de entrega, con tamaño (S/M/L) y qué pieza ya existente se reutiliza:

| # | Pieza | Tamaño | Reutiliza |
|---|---|---|---|
| 1 | Flag/tabla para marcar un plan (o su atleta-contenedor) como "plantilla" y excluirlo de listados reales | **S** | `athletes.is_test` + `hideTestAthletes()`/`?testAthletes=1` (`lib/athletes/test-visibility.ts`, migración `20260717120000_athletes_is_test.sql`) — patrón idéntico ya construido y probado, si se elige la Alternativa A de §4 |
| 2 | Generalizar el mapeo de fechas de `duplicate-week.ts` de "módulo 7 (día de semana)" a "offset desde el día 0 del plan" | **S-M** | `dayOffsetInWeek`/`mapDateToTargetWeek` (`lib/periodization/duplicate-week.ts:71-94`) — la lógica pura es casi directamente extensible; cambia el módulo y el bucle pasa de "una semana" a "todos los mesociclos/microciclos/asignaciones/day-preferences" |
| 3 | Server action `clonePeriodizationToAthlete(sourceId, targetAthleteId, newStartDate)` | **S** | Mismos SELECT/INSERT que ya usan `createPeriodization` (`actions.ts:126-146`, alta de mesociclos/microciclos) y `duplicateMicrocycleAssignments` (asignaciones) — ningún modelo de datos nuevo, solo una nueva combinación de inserts ya conocidos + el mapeador de (2) |
| 4 | "Instantiate" determinista tras clonar (recrear mesociclos/microciclos desde una estructura sin fechas absolutas) | **S** | Patrón hermano de `orchestrate_macro_materialize` (`supabase/migrations/20260613140000_macro_materialize_rpc.sql`) — ya borra-e-inserta mesociclos desde un JSON de propuesta; una plantilla es el mismo shape sin fechas ISO, solo offsets |
| 5 | Reescalado por nivel del atleta DESTINO al clonar | **M** | `resolveDisciplineLevels` + `resolveDeclaredLimiter` (`lib/periodization/seed-plan-volume-core.ts`) + `seedPlanVolumeCore(..., "overwrite")` — es exactamente lo que `createPeriodization` ya hace al crear (líneas 205-206, 402-409) y lo que `resyncCalendarWithFotoCore` hace al resincronizar; solo hay que decidir cuándo dispararlo (al clonar) |
| 6 | UI: listado de plantillas + editor de plantilla | **M** | Si la plantilla ES una periodización real (Alternativa A), el editor se reutiliza casi 1:1: `periodization-list-table.tsx`, `microcycle-grid.tsx`, `weekly-pattern-grid.tsx`, `block-objective-editor.tsx` — solo cambia copy/breadcrumbs y se ocultan pestañas sin sentido (Cumplimiento, Por validar) |
| 7 | Diálogo "Asignar/clonar a atleta X" con opciones de adaptación | **M** | No hay precedente de selector "atleta destino" fuera del alta de plan — superficie de producto nueva (qué pasa si el destino ya tiene un plan solapado, qué opciones de adaptación mostrar) aunque la mecánica de fechas (2/3) ya esté resuelta |
| 8 | Adaptador L2 (la llamada IA grande "adaptar plantilla a atleta", contexto completo) | **L** | Sin código hoy — es la pieza genuinamente nueva del diseño. Reutiliza el ESQUELETO de flujo `ai_plan_proposals`/`acceptAiProposal` (propone-diff-revisable-acepta), pero el contrato structured-output y el prompt son trabajo nuevo real |
| 9 | Vista de diff de la adaptación | **S** | Reusa el patrón visual de `MesocycleRefineCard` (ya existe para "Refinar con IA" en el alta de plan: propuesta vs. actual, aceptar/descartar) en vez de construir un diff desde cero |
| 10 | Guardarraíles L3 generalizados (topes de zona/disciplina fuera de natación; `session-scheduler.ts` de heurística a validador duro) | **M** | Trabajo paralelo ya identificado en el diseño (F0) — no es específico de plantillas, pero condiciona que el Adaptador (L2) sea seguro sin supervisión exhaustiva del coach |

---

## 4. Recomendación de camino mínimo

### Alternativa A — Atleta-plantilla ficticio (la que propone la pregunta del entrenador)

Mecanismo: un atleta con flag (`is_template`, hermano exacto de `is_test`,
que **ya existe** y ya resuelve el mismo problema conceptual — "ocultar del
listado real del coach entidades ficticias suyas"). La plantilla es una
periodización real y corriente, colgada de ese atleta.

| Riesgo (pedido explícitamente) | Evaluación |
|---|---|
| **RLS** | Cero riesgo nuevo. La política `periodizations_owner` (`20260524190000:74-77`) solo exige `athletes.coach_id = auth.uid()` — un atleta ficticio del mismo coach la cumple sin tocar ni una línea de RLS. |
| **`athlete_id NOT NULL`** | Se cumple trivialmente — el atleta ficticio tiene un `id` real como cualquier otro. |
| **Fechas absolutas** | Sigue habiendo fechas placeholder en la plantilla, pero esto NO es un riesgo exclusivo de esta alternativa: cualquier diseño necesita re-anclar fechas al clonar (pieza #2/#3 de §3) — es trabajo que hay que hacer sí o sí. |
| **Ediciones manuales** | El modelo de `is_manual_override`/`isEngineSeededAssignment` (§2.d) funciona sin ningún cambio sobre la plantilla — no distingue "atleta real" de "ficticio", es una ventaja, no un riesgo. |
| **Riesgo real único** | Hay que excluir a los atletas-plantilla de dashboard/roster/`/comparar`/cualquier agregado — pero el patrón para hacerlo (`is_test` + `hideTestAthletes()`) **ya está construido y ya se aplica de forma consistente** en varios puntos del código; es repetir un patrón resuelto, no inventar uno. |
| **Riesgo secundario** | Un atleta-plantilla no debería tener umbrales/niveles reales propios que "contaminen" el reescalado — pero esto es automático: al clonar, el reescalado (pieza #5) debe leer los niveles del atleta DESTINO, exactamente el mismo patrón que ya usa `seedPlanVolumeCore` siempre (recibe un `athlete_id` y resuelve SUS niveles). |

### Alternativa B — Tablas nuevas paralelas (§L1 del diseño: `plan_templates`, `template_blocks`, `template_slots`, `template_week_pattern`)

- **Ventaja real:** fechas relativas nativas (`week_offset`) desde el
  modelo de datos — evita tener que re-fechar al clonar (aunque ese trabajo,
  visto arriba, tampoco es grande) y hace estructuralmente imposible que una
  plantilla "cuente" por accidente en un agregado real (no comparte tabla).
- **Coste real:** el editor de plantilla es UI **nueva** — `microcycle-grid.tsx`,
  `periodization-foto.tsx` y compañía esperan el modelo real (fechas
  absolutas, BD real) y no son reutilizables tal cual. El propio diseño lo
  reconoce implícitamente al poner "F1 (esqueleto usable)" como una fase
  propia de entrega, después de F0. El "instantiate" también es una función
  nueva (aunque hermana de `orchestrate_macro_materialize`, no la misma).

### Recomendación: **Alternativa A** como camino mínimo a algo usable ya

Razones:
1. Reutiliza prácticamente todo el motor y la UI existentes sin tocarlos —
   el editor de plantilla ES `/periodization/[id]` + `/objetivos` tal cual,
   porque una plantilla ES una periodización real.
2. El mecanismo de ocultación (`is_test`) ya existe, ya está probado en
   producción, y ya resuelve exactamente este problema conceptual.
3. Es no-destructivo: no toca RLS, no añade tablas, no arriesga migraciones
   complejas ni backfills.
4. Coincide con lo que el propio diseño ya insinúa (§L1: *"el remapeo
   fecha→offset ya existe en duplicate-week.ts"*) y con la conclusión
   independiente de `review-2-backlog.md` (candidato #9, escrito el 18 de
   julio sin conocer este encargo): mismo mecanismo (generalizar
   `duplicate-week.ts`), tamaño **M** compatible.
5. El riesgo de "fuga de atleta ficticio" no es una superficie de riesgo
   nueva para el equipo — es la misma que ya se acepta y gestiona con
   `is_test` desde julio.

**Cuándo preferir B en su lugar:** si el número de plantillas por coach crece
mucho (decenas), o si en algún momento se quiere que las plantillas sean
compartibles ENTRE coaches (un "catálogo" de plantillas de metodología) — ahí
sí conviene el modelo de tablas propio con fechas relativas nativas, porque la
Alternativa A empieza a acumular fricción de "atletas fantasma" sin
correspondencia real. Para el objetivo inmediato del entrenador ("que ya se
pueda hacer"), A es la ruta más corta y de menor riesgo.

---

## 5. Pantallas que harían falta (wireframe textual)

### 5.1 Listado de plantillas

```
┌──────────────────────────────────────────────────────────────────────┐
│ Plantillas                                       [+ Nueva plantilla] │
├──────────────────────────────────────────────────────────────────────┤
│ Nombre              Metodología          Distancia   Semanas         │
│ ────────────────────────────────────────────────────────────────────  │
│ IM base 24 sem       Cejuela              Ironman      24             │
│                              [Editar] [Asignar a atleta ▾] [Borrar]   │
│ Sprint 12 sem        Polarizada 80/20     Sprint       12             │
│                              [Editar] [Asignar a atleta ▾] [Borrar]   │
└──────────────────────────────────────────────────────────────────────┘
```
Mismo patrón visual que `periodization-list-table.tsx`, cambiando la columna
"Atleta" por "Metodología/Distancia" (una plantilla no tiene atleta que
mostrar).

### 5.2 Editor de plantilla

La MISMA pantalla que hoy `/periodization/[id]` + `/periodization/[id]/objetivos`,
con tres diferencias de superficie (nada de motor nuevo):
- Cabecera sin nombre de atleta ("Plantilla — sin asignar").
- Fechas mostradas como "Semana 1 … Semana 24" en vez de fechas de calendario.
- Pestañas `Por validar` y `Cumplimiento` ocultas (no tienen sentido sin
  ejecución real de un atleta). El resto —mesociclos, modos de bloque, patrón
  semanal de `/objetivos`, Foto de zonas/horas— idéntico a hoy.

### 5.3 Diálogo de asignación con opciones de adaptación

```
┌─────────────────────────────────────────────┐
│ Asignar plantilla "IM base 24 sem"           │
├─────────────────────────────────────────────┤
│ Atleta destino:        [Selector ▾]          │
│ Fecha de inicio:       [date picker]         │
│                                               │
│ Adaptación:                                  │
│  ( ) Copiar tal cual (solo re-anclar fechas) │
│  (•) Reescalar por nivel del atleta          │
│      (natación N4 · bici N6 · carrera N5)    │
│  ( ) Adaptar con IA (L2 — umbrales,          │
│      historial 28d, días disponibles)        │
│                                               │
│ [Cancelar]                     [Vista previa]│
└─────────────────────────────────────────────┘
```

### 5.4 Vista de diff de la adaptación

```
┌───────────────────────────────────────────────────────────┐
│ Revisión — IM base 24 sem → Ana García                     │
├───────────────────────────────────────────────────────────┤
│ Semana 3 · Bici Z4                                         │
│   Plantilla: 4x8' Z4         → Propuesto: 4x6' Z4          │
│   Motivo: nivel bici N4 (plantilla calibrada a N6)          │
│                                                    [✓] [✗]  │
│ Semana 7 · Carrera calidad (martes, según patrón)          │
│   ⚠ Martes no disponible para este atleta                  │
│   Propuesto: mover a miércoles                              │
│                                                    [✓] [✗]  │
│ ...                                                          │
│                      [Aceptar todo]  [Aceptar seleccionados]│
└───────────────────────────────────────────────────────────┘
```
Reutiliza el patrón ya existente de `MesocycleRefineCard` (propuesta vs.
actual, aceptar/descartar) en vez de un componente de diff nuevo desde cero.

---

## Fuentes cruzadas (no repetidas en detalle, ya cubren terreno adyacente)

- `docs/specs/autoria-directa-entrenador/diagnostico.md` (2026-07-17) —
  fricción de "crear plan"/"asignar entreno", con conteo de clics.
- `docs/_archivo/specs/autoria-directa-entrenador/mapa-procesos-entrenador.md`
  (2026-07-18) — 38 procesos del entrenador real, TP como vara de medir.
- `docs/specs/autoria-directa-entrenador/review-2-backlog.md` (2026-07-18) —
  backlog rankeado; candidato #9 es el precedente independiente más cercano a
  este encargo.
- `docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md` —
  diseño acordado (L1/L2/L3) que este informe audita contra el código real.
