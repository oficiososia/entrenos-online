# Diagnóstico de fricción — autoría directa del entrenador

> Fecha: 2026-07-17. Alcance: flujo "crear planificación" y flujo "asignar
> entreno a un día", más un inventario de paridad TrainingPeaks. Metodología:
> lectura exhaustiva de código (sin ejecución de dev server), contando
> pasos/clics de principio a fin para cada camino real que existe hoy. Ningún
> código fue modificado — este es el documento de diagnóstico que
> `esbozo.md` pedía como primer paso del arco "autoría directa por el
> entrenador — un TrainingPeaks a lo bestia" (memoria `product/autoria-directa-tp`).
>
> Este diagnóstico **no repite** hallazgos de bugs ya documentados en
> `docs/_archivo/specs/auditoria-interfaz-entrenador.md` (BUGS P0-P2) ni de huecos de
> funcionalidad ya documentados en `docs/specs/gaps-ui-objetivos.md`
> (objetivo × prioridad). Los cita cuando son relevantes a la fricción de
> estos dos flujos concretos. El eje aquí es **tiempo/clics**, no
> corrección.

---

## Resumen ejecutivo

1. **Crear el "esqueleto" de un plan ya es razonablemente rápido** (~9-11
   interacciones, sin diálogos anidados) — no es el cuello de botella.
2. **El cuello de botella real es POBLAR el plan con entrenos reales.** Un
   plan de temporada típico tiene 12-24 semanas; hoy no existe ningún camino
   que rellene más de **una semana a la vez**, ni manual ni con IA.
3. **El gap más TrainingPeaks-like que falta es mover una asignación ya
   colocada arrastrándola a otro día.** El backend ya existe
   (`moveAssignment`, `app/(app)/periodization/actions.ts:647-726`) pero
   **tiene cero puntos de entrada en la UI** — moverla hoy exige borrar +
   volver a crear (5-6 clics en vez de 1 arrastre).
4. **Hay 3 botones distintos que generan "la semana con IA"** en la misma
   pantalla (cabecera, wizard de fases, fila del microciclo), con mecánicas
   de revisión diferentes entre sí — fricción de descubribilidad/consistencia
   más que de clics.
5. **No existe duplicar/repetir semana, ni plantillas de semana, ni
   asignación múltiple** (mismo entreno a Lun+Mié+Vie de una vez) — todo lo
   que en TrainingPeaks es "arrastra y repite" aquí es "vuelve a hacerlo N
   veces".
6. **La búsqueda global (⌘K) es solo navegación estática** — no busca
   atletas, planes ni entrenos (`components/layout/command-palette.tsx:133`
   tiene un TODO literal sin resolver).
7. Nota de alcance: el propio equipo ya identificó (auditoría previa) que la
   pestaña "Foto" y la pestaña "Calendario" pueden mostrar semanas distintas
   entre sí (`auditoria-interfaz-entrenador.md` P0-2) — esto no se repite en
   detalle aquí, pero **es relevante para "crear plan"** porque Foto es a
   menudo lo primero que el coach toca (1 clic, "Rellenar foto") y hoy no
   garantiza reflejar lo que hay realmente en el Calendario.

---

## 1. Flujo "CREAR PLAN"

Existen **dos superficies** para dar de alta una periodización. La ruta
`/periodization/nueva` es hoy el camino **por defecto**; el diálogo clásico
es un "escape hatch" que sigue existiendo para otros puntos de entrada.

```
/periodization
  → botón "Nueva periodización" (new-periodization-launcher.tsx:66-69)
      → [DEFAULT] navega a /periodization/nueva (superficie conversacional, pantalla completa)
      → [escape hatch] enlace "Prefiero el formulario" → /periodization?form=1
          → auto-abre NewPeriodizationDialog (diálogo clásico, 3 pasos)
```

### 1A. Superficie conversacional (`/periodization/nueva`) — camino por defecto

Archivo: `app/(app)/periodization/nueva/page.tsx` (server component) →
`components/periodization/conversational-periodization.tsx` (client).

Es una pantalla partida: **izquierda** = chat (texto o voz), **derecha** =
"lienzo vivo" con los mismos campos como inputs controlados. Cualquiera de
las dos vías rellena el mismo `ConversationalDraft`
(`lib/periodization/conversational-draft.ts`) — no son caminos alternativos
excluyentes, son la misma estructura de datos vista desde dos ángulos.

Paso a paso (camino manual por el lienzo, sin usar el chat):

| # | Acción | Archivo:línea |
|---|---|---|
| 1 | Clic "Nueva periodización" | `new-periodization-launcher.tsx:66-69` |
| 2 | Seleccionar atleta (clic + clic opción) | `conversational-periodization.tsx:862-889` |
| 3 | Escribir nombre del plan | `:894-904` |
| 4 | Fecha inicio (input date) | `:952-959` |
| 5 | Fecha fin (input date) | `:961-968` |
| 6 | Seleccionar metodología (clic + clic opción, opcional pero típico) | `:911-939` |
| 7 | *(mesociclos se auto-generan solos — 0 clics)* | `:481-488` (`computeMesos` effect) |
| 8 | Clic "Crear periodización" | `:1338-1343` |

**≈ 9 interacciones** (clics + campos) para aterrizar en
`/periodization/[id]` con mesociclos + microciclos ya creados en BD
(`createPeriodization`, `app/(app)/periodization/actions.ts:58-261`) — pero
**cero entrenos reales asignados todavía** (eso es el Flujo 2).

Alternativa por voz/texto libre: el coach escribe/dicta una frase
("Ironman Vitoria en octubre, entrena 8h/semana, prioriza el ciclismo") y
`extractDraftPatch` (`app/(app)/periodization/conversational-actions.ts`)
la traduce a un patch sobre el draft, resaltando (`flashHighlight`,
`conversational-periodization.tsx:281-285`) los campos que cambió. Es más
rápido en número de "acciones" pero depende de que el LLM interprete bien —
sin medición de tasa de acierto en este diagnóstico.

**Refinar con IA** (opcional): botón "Refinar con IA"
(`:1161-1188`) → llama `/api/ai/refine-mesocycles` → tarjeta de resultado
(`MesocycleRefineCard`) → clic "Aplicar" — +2 interacciones si se usa.

### 1B. Diálogo clásico (`new-periodization-dialog.tsx`) — escape hatch

3 pestañas con gate explícito (`disabled` hasta completar la anterior):
`Básicos` → `Mesociclos` → `Revisión`.

| # | Acción | Archivo:línea |
|---|---|---|
| 1 | Clic "Prefiero el formulario" (o ya en `?form=1`) | `new-periodization-launcher.tsx:73-82` |
| 2 | Paso 1: atleta, nombre, metodología (opc.), fechas | `new-periodization-dialog.tsx:501-729` |
| 3 | Clic "Siguiente" (gate: `canAdvanceFromBasics`) | `:722-727` |
| 4 | Paso 2: mesociclos auto-propuestos o editados a mano | `:732-884` |
| 5 | Clic "Siguiente" (gate: `canAdvanceFromMesos`) | `:877-882` |
| 6 | Paso 3: revisión, clic "Crear periodización" | `:927-935` |

**≈ 11 interacciones + 2 transiciones de pantalla gateadas** (vs. 0 en la
superficie conversacional, que es un lienzo continuo sin tabs bloqueadas).
Es la variante más lenta de las dos, y es la que NO es el camino por
defecto — coherente con la decisión de producto documentada en el propio
componente (`new-periodization-launcher.tsx:6-14`, "convivencia, no
sustitución").

### Lo que viene DESPUÉS de crear el esqueleto (y que de verdad domina el tiempo)

Un plan recién creado tiene mesociclos + microciclos (filas vacías) pero
**ninguna sesión real todavía**. El coach tiene, sin salir de
`/periodization/[id]`, al menos 4 caminos no excluyentes para poblarlo — ver
Flujo 2 para el detalle de cada uno, pero merece mención aquí porque forma
parte de "crear un plan usable":

- Pestaña **Foto**: botón "Rellenar foto" (1 clic,
  `periodization-foto.tsx:701-709`) reparte % de tiempo por zona/semana en
  la tabla agregada — **rápido, pero no crea `workout_assignments` reales**,
  solo la fotografía agregada (ver relación con P0-2 más abajo).
- Pestaña **Calendario**: wizard "Plan IA — fases"
  (`ai-phase-wizard.tsx`) — genera macro → meso → micro **paso a paso**, con
  revisión/aceptación obligatoria en cada paso, pero el paso "micro" **solo
  rellena la semana activa**, no el resto del plan (detalle en §2).

---

## 2. Flujo "ASIGNAR ENTRENO A UN DÍA"

Existen **cuatro vías** para poner un entreno en un día concreto del
calendario. Las cuatro conviven en la misma pantalla
(`app/(app)/periodization/[id]/page.tsx`, pestaña "Calendario").

### 2A. Sheet manual por día (clic "+" → buscar → elegir)

```
DayCell ("+ Añadir", visible solo al hover/focus)
  → day-cell.tsx:67-75  (button, "md:opacity-0 md:group-hover/day:opacity-100")
  → openAddSheet(microcycleId, date)  (timeline-context.tsx:8, cableado en periodization-timeline.tsx:164-165)
  → <AddAssignmentSheet>  (periodization-timeline.tsx:369-381)
      → tab "Workout suelto" > "Del catálogo" (default: add-assignment-sheet.tsx:127-128)
      → fetch GET /api/library/workouts  (:167-197, con spinner)
      → [opcional] filtrar disciplina / zona / texto
      → clic en una tarjeta de workout → assignWorkout()  (:237-256 → actions.ts:432-483)
      → toast + router.refresh() + sheet se cierra sola
```

**Mínimo 2 clics** (Añadir, elegir workout) **+ 1 hover obligatorio**
(el botón "+" tiene opacidad 0 hasta `group-hover`/`focus-visible` en
desktop — en pantallas táctiles sin hover real, la única vía es el foco por
teclado, no descubrible a simple vista). Con filtros, 3-4 clics.

Por **cada entreno adicional el mismo día o distinto día**, se repite el
ciclo completo (abrir sheet → fetch → elegir → cerrar) — no hay forma de
dejar el sheet abierto y asignar varios seguidos a distintos días.

### 2B. Arrastrar desde el panel lateral (dnd-kit) — solo para entrenos NUEVOS

```
WorkoutsSidePanel (panel lateral, colapsable, components/periodization/workouts-side-panel.tsx)
  → DraggableWorkoutItem usa useDraggable  (:293-314)
  → arrastrar sobre un DayCell → useDroppable  (day-cell.tsx:26-31)
  → handleDragEnd → assignWorkout()  (periodization-timeline.tsx:191-217)
```

**1 gesto de arrastre** una vez que el panel está abierto y el workout
localizado — el camino más rápido que existe hoy para asignar un entreno
NUEVO del catálogo. Buen patrón, ya construido.

### 2C. GAP CRÍTICO — mover una asignación YA COLOCADA no tiene UI

Esto es la fricción más grande encontrada en este diagnóstico, porque es
exactamente el gesto insignia de TrainingPeaks (arrastrar un entreno ya
puesto de un día a otro) y aquí **el backend existe pero no está cableado a
ningún control**:

- `moveAssignment(id, newDate)` — server action completa, con lógica de
  encontrar el microciclo correcto si la nueva fecha cae en otra semana —
  `app/(app)/periodization/actions.ts:647-726`. Su propio comentario dice
  literalmente `// moveAssignment — drag-drop between days` (línea 639).
- **Cero call-sites** de `moveAssignment` fuera de su propia definición
  (confirmado por grep en todo el árbol de componentes).
- `AssignmentCard` acepta una prop `draggable?: boolean`
  (`components/periodization/assignment-card.tsx:23,30`) pero **nunca llama
  a `useDraggable` de dnd-kit** — la prop no hace nada funcional, solo
  cambiaría una clase CSS (`cursor-grab`) si alguien la pasara en `true`.
- `DayCell` renderiza `<AssignmentCard key={a.id} assignment={a} />` **sin
  pasar `draggable`** (`day-cell.tsx:63`) — confirmado que ningún caller en
  el repo pasa esa prop.

**Workaround actual para "mover" un entreno ya asignado** (5-6 clics en vez
de 1 arrastre):

1. Clic en la tarjeta → abre `AssignmentDetailSheet` (`assignment-card.tsx:79-81,94-99`)
2. Clic "Eliminar" (`assignment-detail-sheet.tsx:337-346`)
3. Clic "Eliminar" en el `AlertDialog` de confirmación (`:354-378`)
4. Ir al día destino, clic "+ Añadir" (día distinto, `day-cell.tsx:67-75`)
5. Buscar y volver a elegir el **mismo** workout en el catálogo (`add-assignment-sheet.tsx`)
6. *(si el original tenía override de warmup/cooldown o feedback del
   atleta, se pierde — no hay forma de "llevárselo" al mover)*

### 2D. Generación con IA — una semana a la vez, por TRES caminos distintos

**Camino 1 — botón por fila de microciclo** (el más usado, dentro de la
rejilla semanal):
```
MicrocycleGrid → "Generar semana"  (generate-week-button.tsx, botón en microcycle-grid.tsx:82-86)
  → POST /api/ai/generate-week-v2  (generate-week-button.tsx:71)
  → crea un LOTE de propuestas (pending), NO asignaciones reales
  → PeriodizationProposalsPanel  (rendered en page.tsx:585, ARRIBA del timeline)
  → clic "Aceptar todo" del batch  (periodization-proposals-panel.tsx:103-116)
```
**2 clics para llenar una semana entera** (Generar, Aceptar todo) SI el
coach confía en el lote sin revisar cada propuesta — pero exige un salto de
atención: el botón está dentro de la fila del microciclo (que puede estar
muy abajo en una periodización larga) y el panel de aceptación está fijo
arriba de todo el timeline. Repetir esto N veces para N semanas implica N
saltos de scroll arriba/abajo.

**Camino 2 — wizard "Plan IA — fases", paso 3 "Microciclo"**
(`ai-phase-wizard.tsx:911-919`): genera vía `/api/ai/orchestrate`
(`mode: "micro"`, `persist: true`) pero **solo apunta al microciclo activo**
(`microcycleId` prop = semana actual, `page.tsx:548`) — no hay forma de
apuntarlo a una semana futura desde este wizard. Abre un `ReviewSheet`
propio (`:234-571`, distinto del panel de lotes) con desglose de
sub-scores y clic único "Aceptar" (`:540-556`).

**Camino 3 — botón en la cabecera de la página** (`AiPlanTrigger`,
`components/periodization/ai-plan-trigger.tsx`, visible en
`page.tsx:420-425` junto a "Exportar"/"Editar"): llama al **mismo**
`/api/ai/orchestrate` `mode: "micro"` que el Camino 2
(`generate-ai-plan-button.tsx:44-53`), pero con `auto_apply: false` y abre
`AiProposalReviewSheet` (fichero hermano, no el mismo componente que el
`ReviewSheet` del wizard, aunque visualmente casi idéntico —
`ai-proposal-review-sheet.tsx`).

Los 3 caminos generan contenido para **la semana activa (o la fila donde se
pulsa), nunca el plan completo de una vez** — para una periodización de 16
semanas, poblarla con IA son **como mínimo 16 repeticiones** de uno de estos
3 ciclos generar→revisar→aceptar, sin ningún botón "generar todo el plan" ni
"aceptar todas las propuestas pendientes del plan" (el "Aceptar todo" del
panel de lotes opera **por `batch_id`**, es decir por semana —
`periodization-proposals-panel.tsx:103-104` — no globalmente).

### 2E. Vía copiloto (chat)

El copiloto (`components/periodization/planning-copilot-panel.tsx`, panel
lateral fijo de la página, no flotante) tiene el tool `propose_assignment`
(`lib/ai/tools.ts:821-843`, parte de `chatTools` en `:4067`): el coach
escribe/dicta "asigna un rodaje suave Z2 el jueves" → el LLM llama al tool →
aparece una tarjeta de propuesta en el hilo (`ProposalDispatcher`,
reutilizado de `components/chat/proposal-card.tsx`) → clic "Aceptar".
**Nunca asigna directo** (coherente con el patrón "propone-no-pisa" del
proyecto) — siempre exige el clic final de aceptación.

Ninguna de las 5 `quickActions` del panel (`planning-copilot-panel.tsx:169-`)
es "asignar un entreno a un día" explícitamente (son: planificar la semana,
analizar el microciclo, qué falta en la fase, ajustar volumen, cambiar tipo
de semana) — llegar a `propose_assignment` exige **escribir una frase libre**
cada vez, no hay atajo/plantilla de comando para el caso más común
("pon X el día Y").

---

## 3. Puntos de fricción — rankeados

Ranking por impacto agregado (frecuencia de uso real × coste por ocurrencia),
no solo por clics de una única acción.

| # | Fricción | Dónde se pierde el tiempo | Evidencia |
|---|---|---|---|
| **1** | **Mover una asignación ya colocada no es un arrastre** — hay que borrar y re-crear | Cada reprogramación (muy frecuente: el coach ajusta el calendario según feedback/clima/lesión) cuesta 5-6 clics + pérdida de overrides/feedback, en vez de 1 arrastre | `actions.ts:647-726` (0 call-sites), `assignment-card.tsx:23,30`, `day-cell.tsx:63` |
| **2** | **Ningún camino rellena más de UNA semana a la vez** (ni manual ni IA) | Un plan de 12-24 semanas exige 12-24 repeticiones del ciclo generar/revisar/aceptar o del ciclo añadir/buscar/elegir por día — este es el coste dominante de "poblar un plan", muy por encima del coste de "crear el esqueleto" | §1 (después de crear), §2D (3 caminos IA, todos semana-a-semana) |
| **3** | **3 botones distintos "generar semana con IA"** en la misma pantalla, con mecánicas de revisión distintas (panel de lotes vs. 2 review-sheets casi-gemelos) | Fricción de descubribilidad/consistencia — el coach debe aprender 3 patrones para la misma intención, y no es obvio cuál usar ni por qué difieren | `generate-week-button.tsx`, `ai-phase-wizard.tsx:911-919`, `ai-plan-trigger.tsx` — los 3 conviven en `page.tsx:420-425` y `:544-551` |
| **4** | **Sin duplicar/repetir semana ni plantillas de semana** | Bloques con semanas similares (p. ej. base: 3 semanas de carga + 1 descarga) se rehacen desde cero cada vez; lo más cercano a "plantilla" son solo warmup/cooldown (`library-templates-grid.tsx`), no semanas completas | grep sin resultados en `app/(app)/periodization` y `components/periodization` para duplicar/clonar/repetir semana |
| **5** | **Añadir SIEMPRE abre un Sheet completo** (con fetch async) en vez de un quick-add ligero | Es el camino más repetido de toda la app (cientos de veces por temporada por atleta) y cada vez paga apertura de panel + fetch + cierre, incluso para el caso trivial "un entreno libre de texto" | `add-assignment-sheet.tsx` (Sheet de ancho completo, sin variante ligera) |
| **6** | **"Aceptar todo" es por lote/semana, no global del plan** | Tras generar varias semanas con IA, aceptarlas exige repetir el "Aceptar todo" una vez por cada `batch_id`, sin un botón "aceptar todas las propuestas pendientes del plan" | `periodization-proposals-panel.tsx:103-116` (opera sobre `batchId` individual) |
| **7** | **Búsqueda global (⌘K) no busca contenido**, solo navega a rutas fijas + acciones estáticas | El coach no puede saltar directo a "el plan de Ana" o "ese bloque Z4" desde cualquier pantalla — tiene que navegar manualmente por listas | `command-palette.tsx:133` TODO explícito: "cargar atletas dinámicamente cuando tengamos endpoint" |
| **8** | **El botón "+ Añadir" solo aparece con hover** en desktop | En touch/trackpad sin hover real, la única vía es tabular con teclado hasta esa celda (foco visible sí lo revela, pero no es descubrible a simple vista) | `day-cell.tsx:70` — `"...md:opacity-0 md:group-hover/day:opacity-100"` |
| **9** | **Sin atajos de teclado propios del calendario** (añadir/eliminar/mover por teclado) | Todo salvo el drag-and-drop del panel lateral (que sí hereda el `KeyboardSensor` de dnd-kit por accesibilidad) exige ratón | `periodization-timeline.tsx:176` (`KeyboardSensor` solo cubre ese drag) |
| **10** | *(heredado, no bug nuevo)* La pestaña Foto puede no reflejar el Calendario real | El coach puede creer que ya pobló una semana (vía Foto) cuando el Calendario real sigue vacío/distinto — genera doble-check manual | Ya documentado en `auditoria-interfaz-entrenador.md` P0-2 — se referencia, no se repite |

---

## 4. Inventario de paridad TrainingPeaks

| Capacidad TP-like | Estado | Evidencia |
|---|---|---|
| Arrastrar un workout **nuevo** del catálogo/panel a un día | **Existe** | `workouts-side-panel.tsx:293-314` (`useDraggable`) + `periodization-timeline.tsx:191-217` (`handleDragEnd` → `assignWorkout`) |
| Arrastrar una asignación **ya colocada** a otro día | **Ausente** (backend listo, sin UI) | `actions.ts:647` `moveAssignment` sin call-sites; ver §2C |
| Quick-add sin diálogo completo | **Ausente** | `add-assignment-sheet.tsx` siempre es un Sheet completo con fetch |
| Duplicar / repetir semana | **Ausente** | Sin resultados en grep del dominio periodización |
| Plantillas de semana reutilizables | **Ausente** | Plantillas existentes son solo warmup/cooldown (`library-templates-grid.tsx`), no semanas |
| Asignar el mismo entreno a varios días de una vez | **Ausente** | `assignWorkout`/`propose_assignment` siempre reciben 1 fecha |
| Selección múltiple / acciones en lote sobre asignaciones | **Ausente** | `AssignmentCard` es 1:1, sin checkbox ni multi-selección |
| Generación IA de una semana | **Existe, triplicado** | Ver §2D (3 caminos con mecánicas distintas) |
| Generación IA del plan completo (todas las semanas) | **Ausente** | El paso "micro" del wizard solo apunta a `microcycleId` activo (`ai-phase-wizard.tsx:745`) |
| Aceptar en bloque TODO lo pendiente del plan (no por semana) | **Ausente** (solo por lote) | `periodization-proposals-panel.tsx:103-116` opera por `batchId` |
| Edición en línea sin diálogo | **Parcial** | Target TSS semanal SÍ (`microcycle-grid.tsx:119-202`, inline); horas/semana del mesociclo NO (`mesocycle-bar.tsx:34`, TODO reconocido); volumen total del plan solo vía copiloto (`gaps-ui-objetivos.md` Objetivo 1) |
| Búsqueda global de contenido (atletas/planes/entrenos) | **Ausente** (solo nav+tema) | `command-palette.tsx:133`, TODO sin resolver |
| Atajos de teclado en calendario | **Parcial** | Solo el `KeyboardSensor` de dnd-kit (accesibilidad del drag existente); nada propio de asignar/mover/eliminar |
| Deshacer tras eliminar/mover | **Ausente** | `deleteAssignment` (`actions.ts:606`) es DELETE físico inmediato (con confirmación previa, no undo posterior) |
| Copiar/exportar a TrainingPeaks | **Existe, bien cubierto** | `copy-to-trainingpeaks.tsx`, `CsvExportButton`, `sessionToPlainText` — exportación por sesión/semana/plan ya funciona |
| Asignar una sesión completa (no solo un bloque suelto) | **Existe** | `assignSession` (`actions.ts:489-541`), tab "Sesión completa" en `add-assignment-sheet.tsx:610-724` |
| Entreno libre (texto sin catálogo) | **Existe** | Tab "Libre" en `add-assignment-sheet.tsx:563-608` |
| Marcar completado/saltado sin abrir detalle | **Existe** | Botones hover en `assignment-card.tsx:119-160` |

---

## 5. Plan por fases propuesto

Ordenado por relación coste/impacto sobre la métrica-norte (mínimo
tiempo a crear plan + asignar entrenos), no por dependencia técnica estricta
— cada fase es entregable de forma independiente.

### Fase 0 — Arreglos de alto apalancamiento y bajo coste

- **Cablear `moveAssignment` a un drag real en `AssignmentCard`.** El
  backend ya existe, probado, con la lógica de cambio de semana incluida
  (`actions.ts:647-726`) — es trabajo de UI puro: envolver `AssignmentCard`
  con `useDraggable` (mismo patrón que `DraggableWorkoutItem`,
  `workouts-side-panel.tsx:293-314`) y registrar su `id`/`data` en el
  `handleDragEnd` ya existente de `periodization-timeline.tsx:191-217`
  para distinguir "vengo del panel" (assign nuevo) de "vengo de otra celda"
  (move). Es el fix de mayor impacto por esfuerzo de todo este diagnóstico.
- **Unificar los 3 botones "Generar semana con IA"** en un único patrón (se
  recomienda el de lotes con "Aceptar todo",
  `periodization-proposals-panel.tsx`, porque es el único que soporta
  aceptación masiva) y retirar o re-etiquetar los otros dos
  (`ai-phase-wizard.tsx` paso 3, `ai-plan-trigger.tsx`) para que no compitan
  por la misma intención.
- **Quitar el gate de hover del botón "+ Añadir"** en pantallas sin hover
  real (o mostrarlo siempre en viewports táctiles) — `day-cell.tsx:70`.

### Fase 1 — Operaciones en bloque (el mayor coste agregado de tiempo)

- **"Aceptar todo" a nivel de PLAN**, no solo por `batch_id` — botón en
  `PeriodizationProposalsPanel` que recorra todos los lotes visibles.
- **Generación IA multi-semana**: extender el modo "micro" (o crear un modo
  nuevo) para aceptar un rango de microciclos, no solo el activo — reutiliza
  `/api/ai/orchestrate` con un bucle server-side en vez de N llamadas
  cliente.
- **Duplicar/repetir semana**: nueva acción que copie las asignaciones de un
  microciclo a otro (mismo patrón relativo de días), con opción de
  desplazar fechas automáticamente.

### Fase 2 — Quick-add y plantillas

- **Quick-add ligero** (popover inline en la celda, no Sheet completo) para
  el caso más común: buscar y asignar un workout suelto sin abrir un panel
  de ancho completo.
- **Plantillas de semana** reutilizables (guardar el patrón de un
  microciclo como plantilla, aplicarla a otra semana).
- **Asignación múltiple**: elegir un workout y marcar varios días de una vez
  (p. ej. checkboxes de días de la semana) en el mismo flujo del Sheet.

### Fase 3 — Búsqueda global y teclado

- **Cablear ⌘K a búsqueda real** de atletas/periodizaciones/catálogo — el
  propio código ya deja el hueco marcado (`command-palette.tsx:133`).
- **Atajos de teclado del calendario**: navegación entre días con flechas,
  tecla rápida para añadir/eliminar sobre la celda con foco.
- **Deshacer** (al menos para eliminar/mover) con una ventana corta tipo
  toast-con-acción, en vez de solo el `AlertDialog` de confirmación previa.

### Fase 4 — Consolidación estructural (más largo plazo)

- **Reconciliar Foto vs. Calendario** para que "editar el plan" tenga una
  única fuente de verdad — ya identificado como P0-2 en
  `auditoria-interfaz-entrenador.md`, pero cobra más peso ahora porque toda
  autoría directa depende de que el coach confíe en lo que ve.
- Revisar si conviene colapsar los 3 mecanismos de generación IA
  (`generate-week-v2` vs. `orchestrate mode=micro` con dos review-sheets) en
  un único pipeline server-side antes de construir más funcionalidad encima.

---

## 6. Relación con auditorías y specs previas (no duplicado aquí)

- `docs/_archivo/specs/auditoria-interfaz-entrenador.md` — bugs P0-P2 de toda la app
  (incluye P0-2, la desincronización Foto↔Calendario, y P1-6, un bug de
  teclado en los botones hover de `assignment-card.tsx` que puede ya estar
  corregido — el código actual sí llama `e.stopPropagation()` en esos
  botones; se recomienda una repasada rápida para confirmar y cerrar ese
  ítem).
- `docs/specs/gaps-ui-objetivos.md` — huecos de funcionalidad por objetivo
  de producto (Objetivo 1, edición directa de volumen, es el más
  relacionado con este diagnóstico: confirma que `mesocycle-bar.tsx:34`
  sigue siendo un TODO de edición inline).
- `docs/specs/autoria-directa-entrenador/esbozo.md` — el esbozo que originó
  este diagnóstico; este documento resuelve su primer punto pendiente
  ("Inventario de fricción actual").
- Memoria `research_trainingpeaks_comparison`,
  `reference_trainingpeaks_atp_periodization`,
  `project_diales_modos_plan_editable` — contexto previo de comparación con
  TrainingPeaks no repetido aquí.
