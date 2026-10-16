# Cableado: la comprobación de cierre

Fecha: **2026-08-29**, después de los diez commits de la tarde
(`b786b42` … `ac0b556`). Alcance: las **tres superficies** —pantalla, IA y
scripts— cruzadas sobre el grafo de imports.

**Método.** Resolución del grafo de imports (`import`, `export … from`,
`import()` dinámico, `require`, `vi.mock`) sobre **1.688 ficheros** `.ts/.tsx`
(1.539 trackeados; el resto, andamios sin trackear). Tres juegos de raíces
independientes: **83 raíces de pantalla** (`page`/`layout`/`route`/`proxy` por
convención de fichero), **22 raíces de IA** (ficheros de definición de tools,
router de agentes, prompts de agente y `lib/mcp/`), y **las raíces de scripts**.
Cada afirmación de abajo lleva `fichero:línea` y se comprobó con `git grep -n`.

> **Trampa evitada.** El primer barrido dio 4.239 ficheros: estaba contando las
> copias viejas de dos worktrees de agente bajo `.claude/worktrees/`. Ahí siguen
> existiendo en disco `build-progression.ts` y `structure-shape-migration.ts` —
> un `find` sin filtrar hace parecer que no se retiraron. El grafo se rehízo
> excluyendo `.claude/` y **se corrió dos veces**, con resultado idéntico.

---

## 1. Veredicto — me niego a la premisa

**El cableado está mejor de lo que el encargo sugiere, y la mejora es de hoy.**

| Medida | Esta mañana | Ahora | |
|---|---|---|---|
| Módulos de `lib/` | 382 | **387** | |
| Huérfanas de verdad | 9 | **2** | y de esas 2, **ninguna es un fallo** |
| Exports sueltos | 6 | — | (ver §6.bis: la métrica no es fiable) |
| Tools de chat | 40, todos asignados | **40, todos asignados** | 0 rotos |
| Tools de MCP | 11 | **11** | 0 rotos |
| Componentes huérfanos | — | **0** | de 283 |
| Ficheros de `app/` no-ruta huérfanos | — | **0** | de 79 |

Las **2 huérfanas totales** que quedan son:

- `lib/ai/run/warmup-proposals.ts` — el reexport deliberado de `bike/`, documentado
  en su propia cabecera (`lib/ai/run/warmup-proposals.ts:1-20`). **No es cableado roto.**
- `lib/__stubs__/server-only.ts` — stub de entorno de test. **No es una capacidad.**

Es decir: **cero capacidades huérfanas de verdad en el sentido de "código muerto
que nadie puede alcanzar"**. Lo que queda son 7 módulos que solo alcanzan los
tests y 18 que solo alcanzan los scripts — y ahí sí hay valor sin camino (§6).

Lo que **no** ha cambiado es el patrón grande: **la IA sigue sin cruzar la
frontera del sistema.**

---

## 2. ¿Rompimos algo al retirar? — **No. Diez de diez limpias.**

| Baja de hoy | ¿Quedó algún camino cortado? | Prueba |
|---|---|---|
| `lib/library/build-progression.ts` | No | Fichero ausente. Única mención: `scripts/eval/_diseno-progresiones.md:396`, en pasado |
| `lib/workouts/structure-shape-migration.ts` | No | **0 hits** en todo el árbol |
| `components/periodization/ai-plan-trigger.tsx` | No | Fichero ausente. 3 menciones, las tres en comentarios que explican la retirada (`generate-week-button.tsx:113`, `generate-meso-weeks-button.tsx:20`) |
| `HorizonteEtiqueta` | No | **0 hits** |
| `createPlanTemplate` | No | **0 hits** |
| prop `methodologyName` de `generate-week-button` | No | La interfaz `GenerateWeekButtonProps` ya no la declara; el único llamante (`microcycle-grid.tsx:195`) no la pasa. Los `methodologyName` que quedan son **otros**, sin parentesco (`lib/ai/season-brief.ts:100`, `lib/methodologies/compliance.ts:104`) |
| prop `compact` de `generate-week-button` | No | Fuera de la interfaz; único llamante no la pasa |
| `warningsCount` | No | Única mención: el comentario que la despide, `plan-cockpit.tsx:48` |
| input oculto `event_type` | No | Ya no hay ningún `input` con ese nombre. Los 2 `event_type` vivos son lectura de prompt (`app/api/ai/refine-mesocycles/route.ts:255`, `suggest-methodology/route.ts:145`) |
| 3 scripts de `package.json` (`eval`, `eval:macro-quality`, `eval:profile-divergence`) | No | Los 3 ficheros borrados; `.github/workflows/salud.yml` solo invoca `salud:codigo:check`. Los 2 docs que los citaban ya llevan el aviso «ya no existe» **arriba del todo** (`copiloto-individualizacion/diseno.md:8`, `plan-implementacion.md:14`) |

**Ningún tool apunta a nada retirado.** Verificado por tres vías: `git grep` de
cada símbolo (0 hits en los cuatro), resolución del `execute` de los 51 tools uno
a uno, y `npx tsc --noEmit` limpio.

---

## 3. ¿Lo cableado hoy llega de verdad? — **Los cinco, sí. Camino completo.**

### 3.1 PMC por disciplina + `upsertActualTss` — **LLEGA** ✅

Camino entero, sin eslabón supuesto:

```
app/(app)/athletes/[id]/page.tsx:284   ← enlace «Análisis» (y dashboard: athlete-roster-table.tsx:587,644)
  └─ app/(app)/athletes/[id]/analysis/page.tsx
       :100  fetchPmcRange({athleteId, fromDate: -90d, toDate})      ─┐ ambas dentro
       :101  fetchAssignmentsParaTss({athleteId, fromDate, toDate})  ─┘ del Promise.all
       :259  <PmcPorDisciplina pmc={pmcPorDisciplina} />
       :289  <PmcTssPanel athleteId fromDate toDate assignments={assignmentsTss} />
              └─ components/athletes/pmc-tss-panel.tsx
                   :52  recomputePmc({athleteId, fromDate, toDate})   ← botón «Recalcular» (:94)
                   :70  upsertActualTss({...})                        ← botón «Guardar» (:158)
                        └─ app/(app)/athletes/[id]/pmc-actions.ts:629
```

La ruta es alcanzable desde **dos** sitios, no solo por URL. Los dos botones
están cableados a las dos server actions. **Ninguna prop muerta.**

### 3.2 Interruptor «duplicar y progresar» — **LLEGA** ✅, y con previsualización

```
components/periodization/microcycle-grid.tsx:200  <DuplicateWeekDialog …>
  └─ components/periodization/duplicate-week-dialog.tsx
       :68   const [progresar, setProgresar] = useState(false)
       :277  <Switch checked={progresar} onCheckedChange={setProgresar} />   ← el interruptor
       :125  previewDuplicateWeekProgression(...)   ← preview EN VIVO al encenderlo (solo lee)
       :157  duplicateMicrocycleAssignments(source, target, { replace, progresar })
              └─ app/(app)/periodization/actions.ts:1673
                   :1779  if (opts?.progresar) { … }
                   :1796  progresados = plan.proyeccion.filter(p => p.cambia).length
                   :2009  redosificarFuerza(propios, weekInBlockDestino)
                          └─ lib/periodization/proyectar-semana.ts   (actions.ts:88)
       :172  el toast dice cuántos cambian de peldaño, incluido el cero
```

Y `previewDuplicateWeekProgression` (`actions.ts:2053`) existe y se llama de
verdad — el coach ve qué va a pasar **antes** de confirmar.

### 3.3 Descarte suave `rejectGeneratedAssignment` — **LLEGA** ✅

`components/periodization/validation-queue-panel.tsx:338` lo llama desde el botón
«Descartar»; el panel se monta en `app/(app)/periodization/[id]/page.tsx:905`
(pestaña «Por validar»).

### 3.4 Prop `escaleras` en la cola de validación — **LLEGA** ✅

Resuelta **una sola vez** en el Server Component (`page.tsx:94`
`fetchEscalerasDeCeldas`) y repartida a los **dos** consumidores con la misma
referencia: el timeline (`page.tsx:883`) y la cola de validación
(`page.tsx:916`). Recibida en `validation-queue-panel.tsx:218,263` y bajada al
sheet de detalle en `:456`.

### 3.5 `preferences_text` → prompt de `generate-week-v2` — **LLEGA** ✅

```
app/api/ai/generate-week-v2/route.ts
  :189  SELECT … preferences_text …
  :255  const coachPreferences = periodization.preferences_text?.trim() || null
  :563  if (coachPreferences) prompt += "=== PREFERENCIAS DEL ENTRENADOR PARA ESTE PLAN ==="
```

Y solo las preferencias: `notes` sigue sin viajar a ningún modelo, que es
exactamente lo que promete su rótulo en pantalla.

### 3.bis `lib/periodization/modalidad.ts` — **la fuente única MANDA en las dos superficies**

No es huérfana ni por asomo: la consumen 5 ficheros de producción, y **cruzan la
frontera** —`app/(app)/periodization/actions.ts:53` (pantalla) y
`lib/ai/tools.ts:67` (IA)—, más `lib/athletes/field-actions.ts:9`,
`lib/planning/workout-selector.ts:35` y `lib/schemas.ts:3`. Es el mejor cableado
de los diez commits.

---

## 4. El cruce de las tres superficies

Leyenda: **COMPLETO** = pantalla + tool · **SOLO-UI** = solo pantalla ·
**SOLO-IA** = solo tool · **HUÉRFANA** = ni una ni otra.

### 4.1 Planificar la temporada

| Capacidad (en sus palabras) | Dónde vive | ¿UI? | ¿IA (tool)? | Veredicto |
|---|---|---|---|---|
| Ver el plan que manda hoy | `periodization/[id]/page.tsx` | Sí | `get_active_periodization` | COMPLETO |
| Resumir una semana | Foto + Calendario | Sí | `summarize_microcycle` | COMPLETO |
| Proponer un entreno para un día | `add-assignment-sheet.tsx` | Sí | `propose_assignment` | COMPLETO |
| Proponer la sesión entera del día | picker cal./vuelta | Sí | `propose_session` | COMPLETO |
| Planificar la semana entera | `microcycle-grid.tsx:195` | Sí | `propose_microcycle_plan` | COMPLETO |
| Componer el bloque desde un brief | `objetivos/page.tsx:271` · `mesocycle-mode-panel.tsx:292` | Sí | `compose_mesocycle` | COMPLETO |
| Redibujar el reparto de zonas | `plan-tuning-toolbar.tsx` (en `periodization-foto.tsx:1376`) | Sí | `shape_foto_distribution` | COMPLETO |
| Subir/bajar el volumen del plan entero | `plan-tuning-toolbar.tsx` | Sí | `adjust_global_volume` | COMPLETO |
| Encender/apagar la periodización inversa | `plan-tuning-toolbar.tsx:516` | Sí | `set_inverse` | COMPLETO |
| Cambiar el carácter de la semana | `MicrocycleTypeCell`, `periodization-foto.tsx:1992` | Sí | `adjust_microcycle_load` | COMPLETO |
| Fijar el objetivo de un tramo por disciplina | `coach-dials-panel.tsx` | Sí | `set_period_objective` | COMPLETO |
| **Mover el volumen de UNA disciplina en semanas concretas** | `adjust-plan-volume-card.tsx` | **No** | `adjust_plan_volume` | **SOLO-IA** |
| Ver quién es el atleta / su ficha | `athletes/[id]` | Sí | `list_my_athletes`, `get_athlete_profile` | COMPLETO |
| Qué le he puesto estos días | Calendario | Sí | `list_recent_assignments` | COMPLETO |
| Objetivos del bloque | `mesocycle-bar.tsx` | Sí | `get_mesocycle_targets` | COMPLETO |
| Tirar las propuestas pendientes de una tanda | cola de validación | Sí | `cancel_proposals_in_batch` | COMPLETO |
| Qué metodología rige hoy | `/metodologias` | Sí | `get_active_methodology` | COMPLETO |
| **Duplicar una semana y PROGRESARLA** | `duplicate-week-dialog.tsx:277` | Sí | — | **SOLO-UI** ⟵ nuevo HOY |
| **Descartar suave una propuesta** | `validation-queue-panel.tsx:338` | Sí | — | **SOLO-UI** ⟵ nuevo HOY |
| **PMC por disciplina + corregir el TSS a mano** | `analysis/page.tsx:259,289` | Sí | — | **SOLO-UI** ⟵ nuevo HOY |

### 4.2 La biblioteca

| Capacidad | Dónde vive | ¿UI? | ¿IA (tool)? | Veredicto |
|---|---|---|---|---|
| Buscar entrenos suyos | `/library` | Sí | `search_workouts` | COMPLETO |
| Explicar un entreno | ficha de bloque | Sí | `explain_workout` | COMPLETO |
| Progresar un entreno | escalera | Sí | `progress_workout` | COMPLETO |
| Variar / modificar un entreno | `tres-variantes-dialog.tsx` | Sí | `generate_variation`, `modify_workout` | COMPLETO |
| Crear pieza / sesión | `/library/new`, `/sessions/new` | Sí | `create_library_piece`, `create_library_session` | COMPLETO |
| Editar la escalera de una celda | `catalog-sheet.tsx` | Sí | `edit_ladder` | COMPLETO |
| Crecer la rejilla de la celda | `cell-matrix-panel.tsx` | Sí | `grow_cell_matrix` | COMPLETO |
| Proponer una familia de 10 niveles | `family-levels-modal.tsx` | Sí | `propose_family` | COMPLETO |
| Otra forma de hacer el mismo trabajo | escalera | Sí | `generate_workout_alternative` | COMPLETO |
| Subir el volumen manteniendo la forma | escalera | Sí | `raise_workout_volume` | COMPLETO |
| Buscar en su conocimiento (con citas) | `/knowledge` | Sí | `search_knowledge` | COMPLETO |
| **Calentamientos de NADO** | `warmup-agent-panel.tsx` | Sí | `propose_swim_warmups` | COMPLETO |
| **Calentamientos de BICI y CARRERA** | `warmup-proposal-actions.ts:65` → `lib/ai/bike/warmup-proposals.ts:311` | Sí (`blocks/[blockId]/page.tsx:1092`) | **—** | **SOLO-UI** ⟵ **sin cambio** |
| Reparto de calentamientos por el catálogo | `/library/reparto` | Sí | — | SOLO-UI |
| **Un bloque puede SER el entreno completo** | `is_whole_workout`, `block-warmup-cooldown-picker.tsx:571` | Sí | — | **SOLO-UI** ⟵ nuevo HOY |
| Pegar un entreno de TrainingPeaks | `import-tp-grid.tsx` (en `new-piece-form.tsx:313`) | Sí | — | SOLO-UI |
| Todo el motor de nado (9 tools) | `swim-catalog-actions.ts`, `expert-review-button.tsx` | Sí | `generate_swim_session` … `edit_swim_part` | COMPLETO |

### 4.3 La frontera del sistema — **el patrón AGUANTA ENTERO**

Ninguno de los 40 tools de chat cruza hacia fuera. Los cuatro caminos existen y
están vivos, y los cuatro son **solo de pantalla**:

| Capacidad | Dónde vive | ¿UI? | ¿IA? | Veredicto |
|---|---|---|---|---|
| Publicar la semana al reloj (intervals.icu) | `publish-week-button.tsx:18` → `publish-icu-actions.ts`, montado en `microcycle-grid.tsx:208` | Sí | — | **SOLO-UI** |
| Exportar a TrainingPeaks (CSV) / Zwift (ZWO) | `export-buttons.tsx:49,108`, montados en `microcycle-grid.tsx:18`, `assignment-detail-sheet.tsx:44`, `periodization/[id]/page.tsx:61` | Sí | — | **SOLO-UI** |
| Importar de TrainingPeaks (ZIP/rejilla) | `lib/workouts/tp-zip.ts`, `import-tp-celda.tsx` | Sí | — | **SOLO-UI** |
| Mensajería coach↔atleta | `/mensajes` → `messages-inbox.tsx` | Sí | — | **SOLO-UI** |
| Dictar un entreno por voz | `app/api/voice/transcribe` | Sí | — | SOLO-UI |
| Motor de salud (13 medidas) | `lib/salud/**` (17 módulos) | **No** | — | SOLO-SCRIPTS (por diseño: `npm run salud`, CI) |

**Las 11 tools de MCP** (`lib/mcp/server.ts:121-312`) son la excepción parcial:
10 de lectura + `propose_assignment`, la única escritura. Pero son para un modelo
**externo** autenticado con `MCP_API_TOKEN` — no las alcanza ningún agente del
chat, y tampoco cruzan al reloj ni a TrainingPeaks.

---

## 5. Catálogo de tools de IA — 51, ninguno roto

**40 de chat** (23 `lib/ai/tools.ts` · 9 `swim-tools.ts` · 5
`library-write-tools.ts` · 2 `alternative-tools.ts` · 1 `knowledge-tools.ts`) +
**11 de MCP** (`lib/mcp/server.ts`).

- **Tools rotos: 0.** Cada `execute` resuelve a una función que existe hoy.
- **Tools sin agente: 0.** La unión de `agent-tools.ts` coincide exactamente con
  las claves de `chatTools`; también lo cubre `lib/ai/agent-router.test.ts:342`.
- **Agentes fantasma (nombre en un agente sin tool detrás): 0.**
- Reparto: **planificación 24 · Swim Pro 17 · biblioteca 13.**
- `propose_family` es el único tool **puro** (sin efectos): devuelve la propuesta
  para que la pantalla abra el modal. No puede romperse por una retirada.

**Dos observaciones de arquitectura** (no son fallos de cableado, son deuda de
dirección):

1. **Cuatro tools de escritura de biblioteca llaman hacia `app/`, no hacia
   `lib/`**: `create_library_piece`, `create_library_session`, `edit_ladder` y
   `grow_cell_matrix` importan server actions de `app/(app)/library/*` y
   `app/(app)/sessions/actions.ts`. Va contra la dirección que fija `AGENTS.md`
   (`app/` = routing con actions finas que delegan en `lib/`). En
   `grow_cell_matrix` está **razonado a propósito** en el comentario
   (`library-write-tools.ts:610…`): reusa las MISMAS tres funciones que el cartel
   de «crecer la rejilla» para no tener dos motores. En las otras tres **no hay
   justificación escrita**.
2. `propose_assignment` existe con el mismo nombre en los dos mundos
   (`lib/ai/tools.ts:921` para el chat, `lib/mcp/proposals.ts` para MCP) y son
   **dos implementaciones distintas**.

---

## 6. Las huérfanas que quedan, por valor

Ninguna es «código muerto que nadie puede alcanzar»: todas tienen test o script.
Son **capacidades sin pantalla**. Ordenadas por lo que le darían al entrenador.

### 🥇 1. Motor ATP — el TSS inverso · **PENDIENTE**

`lib/planning/tss-inverse.ts:92` `computeTssInverse`. Dado el CTL de hoy y el CTL
objetivo a N semanas, devuelve el TSS semanal/diario necesario **y dice si la
rampa es segura**. Es el modelo Friel/TrainingPeaks completo. Hoy: **solo tests**.

Su hermano `lib/planning/ctl-objetivo.ts` (el cap de rampa `min(30%·CTL, 8)`) SÍ
está cableado y lo consumen `lib/periodization/coach-metrics.ts:19` y
`risk-signals.ts:65`. Está cableada la mitad que **avisa**, y sin cablear la que
**responde**: «para llegar a ese CTL en 12 semanas necesitas X TSS/semana».

**PROPUESTA — dónde debería salir:** `/athletes/[id]/analysis`, en la misma
tarjeta que hoy monta `<PmcPorDisciplina>` (`analysis/page.tsx:259`). El PMC ya
está ahí desde esta tarde; el TSS inverso es la pregunta que el coach se hace
justo mirando esa curva. Es la continuación natural de lo cableado hoy, no una
capacidad nueva.

### 🥈 2. Control de calidad de las sesiones de nado · **PENDIENTE**

`lib/ai/swim/swim-quality-battery.ts` — rúbrica de dos ejes, **pura** (sin LLM,
sin I/O), sobre `expert-checks.ts`. No da nota ni pasa/no-pasa **a propósito**:
produce un informe por sesión para que el juez cualitativo lo lea. Hoy: **solo
tests**. `lib/ai/swim/expert-checks.ts` sí está cableado.

**PROPUESTA:** junto a «Pulir con experto» (`expert-review-button.tsx`) en la
ficha del entreno de nado, o como columna del panel de la celda. El instrumento
existe y está probado; lo que falta es la pantalla que lo enseñe.

### 🥉 3. Drift semántico de las escaleras · **PENDIENTE**

`lib/periodization/semantics-drift.ts` — comprueba que las escaleras cuya medida
contradice su semántica lleven el flag puesto (`mecanica_contradice`,
`dureza_ciega`, `senal_contradice_lectura`; 35 celdas los llevan a mano). Una
escalera que se contradice y no lo declara **degrada al copiloto en silencio**.
Hoy: solo `scripts/detector-drift-semantica.ts`. Su propia cabecera lo dice:
*«puede consumirlo la UI cuando se decida enseñarlo»*.

**PROPUESTA:** pestaña «Progresiones» del plan (`TrayectoriaDelPlanView`), donde
ya se cuentan avisos (`progresionesAvisoCount`, `periodization/[id]/page.tsx`).

### 4. Los huecos con pinta de entreno · **PENDIENTE**

`lib/library/hueco-sin-rellenar.ts:44` `esHuecoSinRellenar`, más
`ETIQUETA_HUECO` (:59) y `EXPLICACION_HUECO` (:66) — **las palabras ya escritas
para la pantalla**, y nadie las pinta. Detecta las celdas que la siembra dejó
como `«<volumen>m continuo <zona>»`: cuentan como cobertura falsa (la celda dice
«10/10 niveles» con siete vacíos) y **1.900 m continuos en Z4 no se pueden
nadar** — publicado al reloj sale un entreno imposible.

**PROPUESTA:** la rejilla de la celda (`cell-matrix-panel.tsx`) y la escalera
(`block-ladder-view.tsx`). Que ese peldaño no cuente como cobertura y diga
«Aquí no hay entreno todavía. Pincha para escribirlo.» — el texto ya existe.

### 5. Vocabulario del montaje del bloque · **NACIDA HOY** ⚠

`lib/library/entreno-completo.ts` — `estadoDeMontaje` (:67), `admitePieza` (:74),
`TEXTO_DEL_MONTAJE` (:85). **Creado hoy en `bc9bd27` y no lo importa nadie**:
el único `from "./entreno-completo"` del árbol está en su propio test (:8).
Confirmado dos veces, con el árbol en movimiento.

**Matiz importante: la capacidad SÍ funciona.** `is_whole_workout` está cableada
de punta a punta —columna → `page.tsx:205` → picker `:571` → action
`actions.ts:441,466` → `warmup-cooldown-resolver.ts:105` → `reparto-queries.ts:296`
→ `copiar-sesion-actions.ts:220`—. Lo huérfano es **el módulo que nombra los tres
estados**: cada consumidor vuelve a derivar el estado por su cuenta.

Es exactamente el fallo contra el que avisa la cabecera del propio módulo: dos
versiones de una regla que divergen en el primer arreglo que se aplique a una
sola. Y es la clase de deuda que aquí ya salió cara — «sus siglas estaban
traducidas CUATRO veces, y dos decían lo contrario» (`4239059`).

**PROPUESTA (barata, es la más rentable de la lista):** que
`lib/library/reparto-queries.ts:296` y `lib/library/warmup-cooldown-resolver.ts`
llamen a `estadoDeMontaje`/`admitePieza` en vez de rederivar, y que el picker use
`TEXTO_DEL_MONTAJE` para su rótulo. Cero capacidad nueva; una sola fuente.

### 6. La columna de nado Z6 N1–N7 · **PENDIENTE (contenido, no UI)**

`lib/library/columna-nado-z6-mantenimiento.ts` (los 70 peldaños propuestos,
calcados del molde N8/N9/N10) + `lib/library/nado-z6-ladder-law.ts` (la ley dura
verificable en cada `npm test`). Solo scripts. **Es un hueco de contenido**: la
propuesta está escrita y sin sembrar. No necesita pantalla, necesita su visto bueno.

### 7. Mis bloques propios · **YA NO — retirar**

`lib/library/fetch-my-blocks.ts:182` `fetchMyBlocks`. Solo tests. Pero el filtro
por autoría **ya se resolvió por otro camino**, cableado hoy en `29356f0` («en
150 de 475 rejillas le decíamos "tus entrenos" sobre material que no escribió»):

- `lib/library/filtro-de-origen.ts` → `app/(app)/library/page.tsx:23` y
  `components/library/catalog-map.tsx:41`.
- `lib/library/procedencia-de-celda.ts` → `lib/library/matriz-celda.ts:112` y
  `lib/library/crecer-rejilla.ts:42`.

Este fetcher es el intento **anterior** de la misma idea.
**Recomendación: retirarlo**, con la norma de limpieza —y con prueba, que es esta.
(Detalle menor del mismo módulo: `suyosDe` sí es solo de test; los exports vivos
de `filtro-de-origen.ts` son `parseFiltroDeOrigen` y `propuestosDe`.)

### 8. Descanso derivado · **PENDIENTE (bajo)**

`lib/workouts/descanso-derivado.ts` — despeja la duración de los descansos que él
escribe sin número (`r':bajada`). Solo scripts, pero **cuatro módulos cableados
lo citan en comentarios** (`hardness.ts:944,1221`, `level-volume.ts:350,490`,
`hardness-metrics.ts:77`) sin importarlo. Merece una mirada: o se cablea, o esos
comentarios apuntan a algo que no pasa.

### 6.bis Sobre los «exports sueltos»

**No doy un número.** Medí exports de `lib/` sin uso fuera de su propio fichero y
salieron 1.350 — cifra sin valor: incluye constantes de prompt usadas dentro del
mismo módulo, tipos consumidos por inferencia y símbolos exportados sólo para su
test. Distinguir un export suelto de verdad exige análisis con tipos
(`ts-morph`/`knip`), no texto. Los 6 de esta mañana no los puedo ni confirmar ni
desmentir con el instrumento que tengo, y prefiero decirlo a inventar el número.

---

## 7. El hueco que sigue abierto: bici y carrera no tienen tool de calentamiento

Es el único punto del diagnóstico de esta mañana que **no ha cambiado**, y no es
por falta de motor:

- **Nado:** `propose_swim_warmups` (`lib/ai/swim-tools.ts:903`) →
  `proposeSwimWarmups` (`lib/ai/swim/warmup-proposals.ts`). Agente Swim Pro.
- **Bici/carrera:** el motor existe y está sano —`proposeBikeRunWarmups`
  (`lib/ai/bike/warmup-proposals.ts:311`)— y está **en pantalla**
  (`app/(app)/library/warmup-proposal-actions.ts:65` →
  `lib/library/warmup-proposal-for-block.ts:256`, montado en
  `blocks/[blockId]/page.tsx:1092`). Pero **no hay tool de chat**.

Resultado para el entrenador: en nado puede pedir calentamientos hablando; en
bici y carrera **solo** pulsando en el panel.

**PROPUESTA:** un tool `propose_bike_run_warmups` en `lib/ai/tools.ts` (no en
`swim-tools.ts`) asignado al agente de **biblioteca**, envolviendo
`proposeBikeRunWarmups` con `discipline` como parámetro —que es justo como el
motor ya está diseñado (`lib/ai/run/warmup-proposals.ts:15-18`)—. Es el cableado
de menor coste y mayor simetría que queda en el repo.

---

## 8. Resumen para decidir

| # | Qué | Estado | Esfuerzo |
|---|---|---|---|
| 1 | Usar `entreno-completo.ts` desde sus 3 consumidores | **PROPUESTA** | Muy bajo — evita la cuarta traducción divergente |
| 2 | Tool de calentamientos de bici/carrera | **PROPUESTA** | Bajo — el motor está hecho y probado |
| 3 | Retirar `fetch-my-blocks.ts` | **PROPUESTA** | Muy bajo — sustituido por `filtro-de-origen.ts` |
| 4 | TSS inverso (motor ATP) en `/analysis` | **PROPUESTA** | Medio — pantalla nueva sobre motor hecho |
| 5 | `esHuecoSinRellenar` en rejilla y escalera | **PROPUESTA** | Bajo — los textos ya están escritos |
| 6 | Batería de calidad de nado en pantalla | **PROPUESTA** | Medio |
| 7 | Drift semántico en «Progresiones» | **PROPUESTA** | Medio |
| 8 | Tool de `adjust_plan_volume` con control directo | **PROPUESTA** | Medio — es el único SOLO-IA que queda |
| 9 | Columna nado Z6 N1–N7 | **PENDIENTE de él** | Contenido, no código |
| — | PMC por disciplina | **HOY** ✅ | `analysis/page.tsx:259,289` |
| — | Duplicar y progresar | **HOY** ✅ | `duplicate-week-dialog.tsx:277` |
| — | Descarte suave | **HOY** ✅ | `validation-queue-panel.tsx:338` |
| — | `escaleras` en la cola | **HOY** ✅ | `periodization/[id]/page.tsx:916` |
| — | `preferences_text` al prompt | **HOY** ✅ | `generate-week-v2/route.ts:563` |
| — | `modalidad.ts` fuente única | **HOY** ✅ | cruza pantalla e IA |
