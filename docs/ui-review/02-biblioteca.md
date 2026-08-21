# Revisión UI — Biblioteca / Catálogo + Copiloto de biblioteca

**Fecha:** 2026-08-09 · **Revisor:** ojo humano (código + piloto en vivo Playwright headless, sesión coach)
**Alcance:** `/library` (tabs Bloques/Calentamientos/Cooldowns/Sesiones × disciplina), Hoja del catálogo (rejilla zona×objetivo×nivel), popover de celda + notación, `+Nuevo`, `/library/new`, `/sessions/new`, copiloto anclado de biblioteca.
**Método:** piloto real contra `localhost:3000` con `tests/.auth/coach.json`, 1 instancia headless, viewport 1440×900 + móvil 390×844, cierre limpio (no se mató el server). Todas las rutas respondieron **200**. Pantallazos en `.qa-shots/ui-02-*.png`. Handlers verificados en código (fichero:línea).

> ⚠️ **AVISO (2026-08-18): esto es una FOTO del 2026-08-09, no una lista de
> trabajo pendiente.** Cuatro de los cinco hallazgos de abajo están arreglados y
> el alcance de la sección ha crecido. Comprobado contra el código de hoy:
>
> - **Hallazgo 1 (tarjetas callejón sin salida) — ARREGLADO.** Hoy la tarjeta va
>   envuelta en un `<Link href={/library/piezas/…}>`:
>   `components/library/library-sessions-grid.tsx`.
>   *(Corrección 2026-08-21: este aviso citaba también
>   `library-templates-grid.tsx`, que ya no existe — se borró en el commit
>   `3ce3149`. Calentamientos y vueltas a la calma los pinta ahora
>   `components/library/warmup-shelves-panel.tsx`.)*
> - **Hallazgo 3 (móvil roto) — ARREGLADO a propósito.** `min-w-[720px]` NO es
>   el bug, es el arreglo (commit `6ba0ed6`, razonado en
>   `catalog-sheet.tsx:906-912`): la tabla scrollea en horizontal. Y el pie de
>   atajos ya es `hidden … md:flex` (`catalog-sheet.tsx:1157-1159`), o sea no
>   sale en táctil.
> - **Hallazgo 4 (validación débil) — ARREGLADO.** Hoy exige una medida:
>   `new-piece-form.tsx:797-804` («Añade duración (min) o volumen a al menos una
>   fila»). La referencia `:434` ya no cae en esa validación.
> - **Hallazgo 5 (código muerto) — HECHO.** `floating-copilot.tsx`,
>   `floating-copilot-position.ts` y `library-sidebar.tsx` se borraron en
>   `f7dc5c6`, el mismo día de esta revisión. Y el copy de `/library/new` ya no
>   promete «o sesión completa» (`app/(app)/library/new/page.tsx:100-104`).
> - **Hallazgo 2 (hidratación)** — la causa citada se atacó en `f7dc5c6`
>   («hidratacion SSR…»); si el `console.error` persiste no se puede saber
>   leyendo código. **Sin verificar.**
>
> Además, **la §2 se equivoca de pantalla**: la tab «Bloques» ya NO abre la Hoja
> del catálogo. Con `type=block` se pinta `CatalogMap`
> (`app/(app)/library/page.tsx:83`, `:221-224`); la hoja de 400 casillas pide
> `&vista=hoja`. Y el alcance de la cabecera de este documento se ha quedado
> corto: hoy hay **5 tabs** (Bloques · Calentamientos · **Vueltas a la calma** ·
> Sesiones · **Transiciones**, `library-topbar.tsx:32-38`) y **4 disciplinas**
> (se añadió **Gimnasio**, `lib/library/types.ts:165`). No aparecen aquí
> `/library/celda/…`, `/library/piezas/…` ni `/library/reparto`, que son
> posteriores.
>
> Los números de línea de las tablas de inventario han derivado en casi todos
> los ficheros (p. ej. `new-piece-form.tsx` tiene 950 líneas, no 820). Tómalos
> como pista, no como coordenada.

---

## 0. Resumen ejecutivo (en vivo vs código)

**En vivo:** el núcleo de la sección funciona y se ve premium. La **Hoja del catálogo** es una hoja tipo Excel de verdad (rejilla Z1–Z8 × 5 objetivos × N1–N10, 40 filas, "162 / 400 celdas") con edición por notación, parse en vivo, atajos de teclado (Enter/flechas/Ctrl+D/Ctrl+C/V), tres modos de progresión (sin/compacta/completa) y generación IA por columna y por peldaños. El **copiloto anclado** a la derecha abre bien, trae chips de sugerencia, prompts rápidos contextuales, dictado por voz y **citas RAG reales** ("Fuentes" con enlaces). Los builders (`/library/new`, `/sessions/new`) son ricos y con drag-drop.

**Top 5 hallazgos:**
1. **P1 — Las tarjetas de Calentamientos/Cooldowns/Sesiones son callejones sin salida.** Se renderizan como `<div>` puros: **no se pueden abrir, editar ni borrar** desde la rejilla. `library-templates-grid.tsx` / `library-sessions-grid.tsx` no tienen `Link`/`onClick`/menú. El coach ve el catálogo pero no puede gestionarlo.
2. **P1 — Mismatch de hidratación en `/library`** (`console.error` real en el piloto: *"A tree hydrated but some attributes… didn't match"*). Probable origen: estado inicial dependiente de `localStorage` / `useIsDesktop` desktop-first en `library-workspace.tsx`.
3. **P1 — Móvil roto en la Hoja del catálogo:** la rejilla N1–N10 queda ilegible (columnas ~20px, solo N1 visible) y el pie de atajos ("Enter guarda y baja", "Ctrl+D rellenar", "Shift+click") es **inaplicable en táctil**. La sección es de facto desktop-only sin decirlo.
4. **P1 — Validación de contenido débil al crear pieza:** un bloque principal en modo tabla pasa la validación con solo tener zona (Z4 por defecto) aunque no tenga duración ni volumen → se guarda un intervalo vacío (`new-piece-form.tsx:434`). En `/sessions/new`, la fecha de asignación no valida (acepta fechas pasadas / fuera de la semana del microciclo).
5. **P2 — Código muerto y copys inconsistentes:** `floating-copilot.tsx` (309 líneas, popup arrastrable obsoleto) y `library-sidebar.tsx` (nav lateral con "Sesiones sueltas") **no se importan en ningún sitio**; la tab real dice "Sesiones". El copy de `/library/new` promete "o sesión completa" que esa página no ofrece.

**Duplicidad conceptual a vigilar:** "Bloque" tiene DOS superficies — la tab **Bloques** abre la Hoja del catálogo (rejilla), pero `+Nuevo → Bloque` abre el builder de formulario (`/library/new?kind=main_block`). Son dos modelos mentales distintos para "bloque" sin puente visible entre ellos.

---

## 1. `/library` — chrome común (topbar, disciplina, +Nuevo)

### 1.1 Inventario de controles

| Control | Qué hace (handler real) | Fichero:línea |
|---|---|---|
| Tabs de tipo: Bloques / Calentamientos / Cooldowns / **Sesiones** | `<Link href="/library?type=…&disc=…" replace scroll={false}>`; marca `aria-current` | `library-topbar.tsx:76-97` |
| Separador vertical | decorativo | `library-topbar.tsx:100` |
| Pills de disciplina: Natación / Bici / Carrera | `<Link>` que cambia `disc` conservando `type` | `library-topbar.tsx:103-124` |
| Botón **+Nuevo** (dropdown) | `DropdownMenu`; items → `/library/new?kind=main_block\|warmup\|cooldown` y **Sesión → `/sessions/new`** | `library-new-cta.tsx:14-49` |
| Buscador (solo vistas de lista) | `<form method="GET" action="/library">` con hidden `type`/`disc`; submit recarga con `?q=` | `page.tsx:87-104` |
| **Dictar pieza** (solo Hoja + natación) | abre `DictatePieceDialog` | `page.tsx:60-69` |
| Cambiar tema / búsqueda global / avatar | chrome del app-shell (fuera de alcance) | — |

Verificado en vivo: el dropdown +Nuevo lista exactamente Bloque/Calentamiento/Cooldown/Sesión con los `href` correctos (`ui-02-06-new-dropdown.png`).

### 1.2 Ojo humano

- **P1 — Hidratación:** `console.error` de mismatch en cada carga de `/library` (log del piloto). `library-workspace.tsx:38` arranca `isDesktop=true` en SSR y corrige al montar; combinado con lectura de `localStorage` (open/ladder-mode) es el sospechoso. No rompe funcionalidad pero es una señal de fragilidad SSR y ensucia la consola.
- **P2 — "Dictar pieza" solo existe para natación** (`page.tsx:60`, condición `nav.disc === "natacion"`). Para bici/carrera el botón desaparece sin explicación; el coach no sabe si es que no aplica o falta.
- **P2 — El buscador no aparece en la Hoja del catálogo** (solo en vistas de lista). En una rejilla de 400 celdas no hay forma de buscar/filtrar una zona u objetivo; se navega solo plegando bandas.
- **P2 — Doble filtro de disciplina redundante en vistas de lista:** las pills de disciplina del topbar YA filtran, pero cada tarjeta y cada sección repiten el `DisciplineBadge`, y en Cooldowns aparece un grupo "Multidisciplina" además del de "Ciclismo" (`ui-02-03`). Ruido visual cuando ya has fijado la disciplina.

### 1.3 Diseño mejorable

- **Topbar con `flex-wrap`** (`library-topbar.tsx:70`): en anchos intermedios las 4 tabs + 3 pills + CTA saltan a segunda línea de forma poco elegante. Jerarquía: las tabs (tipo de contenido) y las pills (disciplina) tienen pesos visuales parecidos; conviene separar más los dos ejes (p. ej. tabs con subrayado grande, disciplina como segmented control secundario).
- El botón **+Nuevo** morado sólido compite en peso con las tabs activas (también moradas). Un único acento primario por zona ayudaría.

---

## 2. Hoja del catálogo (`type=block`) — `catalog-sheet.tsx` (2473 líneas)

La joya de la sección. Rejilla editable estilo Excel: cada coordenada (zona × objetivo × nivel) es una celda, exista o no el bloque.

### 2.1 Inventario de controles

| Control | Qué hace (handler real) | Fichero:línea |
|---|---|---|
| Toggle de modo: **Sin progresiones / Progresión compacta / Progresión completa** | `setLadderMode(m)`; persiste en `localStorage` `catalog-sheet:show-ladders` vía `useSyncExternalStore` | `catalog-sheet.tsx:859-875`, `224-235` |
| Contador "N / 400 celdas" | derivado `filledCount / totalCells` | `catalog-sheet.tsx:876-880` |
| Banda de zona (Z1…Z8) clic | `toggleZone(zone)` — pliega/despliega; vacías plegadas por defecto | `catalog-sheet.tsx:988-1027`, `315-329` |
| Celda: **clic** | `selectSingle` + `setEditing(coord)` → abre popover de notación | `catalog-sheet.tsx:1104-1112` |
| Celda: **Shift+clic** | extiende selección rectangular (anchor..active) | `catalog-sheet.tsx:1104-1108` |
| Teclado rejilla: flechas | `move(dx,dy,extend)` mueve celda activa | `catalog-sheet.tsx:757-776` |
| Enter / F2 | edita celda activa | `catalog-sheet.tsx:781-785` |
| **Ctrl/Cmd+D** | `fillDown` (una celda) o `fillSelectionDown` (rango) | `catalog-sheet.tsx:786-791`, `619-641`, `708-729` |
| **Ctrl/Cmd+C** | `copySelection` → TSV al portapapeles (toast solo tras await real) | `catalog-sheet.tsx:792-796`, `644-673` |
| **Del/Backspace** | `clearSelection` con `window.confirm` | `catalog-sheet.tsx:797-801`, `676-705` |
| **Pegar (Ctrl+V / desde Excel)** | `handleGridPaste` → TSV a celdas (tab=nivel, salto=fila) | `catalog-sheet.tsx:806-840` |
| Popover — textarea notación | `NotationInput` con parse en vivo (parsed/partial/unparsed) | `notation-input.tsx:46-87` |
| Popover — **Nivel automático / Fijar** (candado) | `toggleLevelLock` (celda sigue a N10 vs valor fijo) | `catalog-cell-actions` / `catalog-sheet.tsx:96` |
| Popover — **Guardar** | `upsertCatalogCell`; Enter guarda y baja (`onSavedAdvance`) | `catalog-cell-actions`, `catalog-sheet.tsx:1117` |
| Popover — **papelera** | `clearCatalogCell` | `catalog-cell-actions:93` |
| Popover — **Hablar de este entreno** | `talkAbout(workoutId)` → `?about=` abre copiloto con chip | `catalog-sheet.tsx:470-480` |
| Popover — **Generar peldaños con IA** | `generateLadder` → `proposeCatalogLadder` → `LadderFillDialog` | `catalog-sheet.tsx:555-590` |
| **Detalle ↗** (celda llena) | `<Link>` a la ficha del bloque (escalera/progresión) | `catalog-sheet.tsx:27` |
| (columna) **Generar columna con IA** desde N10 | `generateColumn` → `proposeCatalogColumn` → `ColumnFillDialog` | `catalog-sheet.tsx:484-517` |
| Alternativas colgadas: promover / descartar / mover nivel | `promoteAlternative` / `discardAlternative` / `moveAlternativeToLevel` | `catalog-sheet.tsx:102-106` |

Verificado en vivo: cabeceras `Zona/Objetivo, N1…N10`; 48 filas renderizadas (bandas + objetivos); popover de celda muestra el editor con parse ("Reconocido parcialmente / No reconocido: 1500m continuo Z1"), candado "Nivel automático (sigue a N10)", y las 3 acciones (`ui-02-01`, `ui-02-10`).

### 2.2 Ojo humano

- **P1 — Móvil inservible** (`ui-02-11`): con `min-w-[720px]` la tabla scrollea horizontal, pero en 390px solo se ve la etiqueta + N1; N2–N10 quedan fuera. El pie fijo de atajos de teclado ("Enter guarda y baja", "moverse", "Shift+click flechas seleccionar rango", "Ctrl+D rellenar selección", "Ctrl+C copiar/pegar", "Supr vaciar") **no tiene sentido en táctil** y ocupa 2 líneas robando altura. La Hoja es desktop-only de facto; falta o un modo móvil (lista por zona) o un aviso.
- **P1/P2 — Parser no reconoce natación continua simple:** el piloto mostró "1500m continuo Z1" marcado *"No reconocido / Fragmento no parseable"* aunque es notación trivial (`ui-02-10`). El texto se guarda como libre, pero el badge rojo asusta al coach en un caso que debería parsear. (Gap de parser, no de UI, pero se percibe en la UI.)
- **P2 — El pie de atajos vive en el layout global** y aparece incluso cuando el foco no está en la rejilla; no es descubrible que hay que hacer clic en la rejilla para que las teclas funcionen (`handleGridKeyDown` requiere foco en el contenedor `role="grid"`).
- **Estado vacío bien resuelto:** con disciplina vacía se antepone guía "Empieza por el nivel N10 de una zona" (`catalog-sheet.tsx:901-919`) y las zonas vacías se pliegan solas — no hay muro de 400 "+".

### 2.3 Diseño

#### La rampa tipográfica (2026-08-17)

Su queja, literal: *«letras no legibles, tamaños, y mucha info»*. Había **16
tamaños distintos** en `components/library/` + `components/periodization/`
(1.299 usos), y **664 de ellos por debajo de 12 px** — más de la mitad del texto
de la biblioteca. No era una escala: eran tamaños puestos uno a uno para que
cupiera más.

Quedan **5 escalones**, y ninguno baja de 12 px:

| Papel | Clase | px | Para qué |
|---|---|---|---|
| Cifra | `text-2xl` | 24 | El número grande de un cockpit o un cronómetro. Excepción. |
| Título | `text-xl` | 20 | El `h1` de la pantalla. Uno por pantalla. |
| Titular | `text-base` | 16 | Cabecera de tarjeta o de sección. |
| Contenido | `text-sm` | 14 | El texto del entreno y todo lo que se lee de verdad. **Por defecto.** |
| Apoyo | `text-xs` | 12 | Etiquetas, metadatos, leyendas. **Suelo: nada baja de aquí.** |

Dos reglas que van con la rampa:

1. **Entre «dato secundario» y «apoyo» no cambia el tamaño, cambia el color y el
   peso** (`text-foreground` vs `text-muted-foreground`, `font-medium` vs
   normal). No caben cuatro tamaños legibles entre 12 y 16 px; intentarlo es lo
   que produjo los 10 px.
2. **Si algo no cabe a 12 px, sobra información — no hace falta bajar a 10.**
3. **Nada de opacidad sobre `text-muted-foreground`.** Ese token ya está
   calibrado a contraste (5,83:1 sobre `muted` en oscuro); un `/50` encima lo
   hunde por debajo de AA. Se quitaron 56 modificadores de ese tipo.

Verificado en vivo con `tests/e2e/tmp-tipografia.spec.ts`, que mide el
`font-size` computado de cada nodo con texto: **0 nodos por debajo de 12 px** en
`/library`, `/library/celda/natacion/Z4/desarrollo_habilidad`,
`/library/blocks/512`, `/library/blocks/21` y `/periodization`.

- ~~**Densidad muy alta** (texto `text-[10px]`/`text-[11px]` en badges y contadores). Legible en desktop grande, al límite en portátil. La rampa tipográfica es casi plana: cabeceras de zona, objetivos y contenido de celda comparten tamaños diminutos.~~ **CERRADO 2026-08-17** — ver «La rampa tipográfica» más abajo.
- El **modo "Progresión compacta"** (por defecto) muestra "1 peldaño · sin progresión · auto" en gris muy tenue sobre banda de zona teñida — contraste bajo (`ui-02-01`). En N10 el tinte `bg-primary/5` apenas se distingue del resto de columnas; la columna canónica N10 debería leerse de un vistazo.
- El overlay rojo **"1 Issue"** de React DevTools (esquina inferior izquierda, tapando el email del avatar) aparece en todos los pantallazos por el mismo mismatch de hidratación — cosmético pero delata el P1.

---

## 3. Vistas de lista — Calentamientos / Cooldowns / Sesiones

### 3.1 Inventario

| Control | Qué hace | Fichero:línea |
|---|---|---|
| Sección por disciplina (colapsable) | `setExpanded(v=>!v)`, `aria-expanded` | `library-templates-grid.tsx:165-194`, `library-sessions-grid.tsx:105-134` |
| **Tarjeta de plantilla / sesión** | **NADA** — `<div>` sin `Link`/`onClick`/menú | `library-templates-grid.tsx:75-146`, `library-sessions-grid.tsx:46-89` |
| Empty state con filtro | `EmptySearch` + `clearHref` | `library-templates-grid.tsx:218` |
| Empty state sin contenido (Sesiones) | `EmptyState` con CTA **"Crear sesión" → `/sessions/new`** | `library-sessions-grid.tsx:164-171` |

### 3.2 Ojo humano

- **P1 — Tarjetas muertas (el hallazgo más importante de la sección de listas):** ni calentamientos, ni cooldowns, ni sesiones son clicables. No hay abrir, editar, duplicar, borrar ni asignar desde la tarjeta. El coach puede *crear* (via +Nuevo / builders) pero no *gestionar* lo creado desde aquí. `SessionCard` sí lleva `id="session-<id>"` como ancla de scroll (para confirmaciones de guardado, `library-sessions-grid.tsx:52`) pero eso no da acción. Falta al menos un menú "⋯" por tarjeta o hacer la tarjeta un `Link` a su ficha.
- **P2 — El buscador de listas no persiste el foco ni muestra el término activo como chip;** al buscar recarga la página entera (GET), perdiendo scroll.

### 3.3 Diseño

- Buenas tarjetas: acento lateral por disciplina (`border-l-[3px]`), badges de tipo (Calentamiento/Suave/Plantilla/Personalizado), métricas (duración/volumen) en `mono tabular-nums`, hover con `-translate-y-0.5` (`ui-02-02`). Nivel premium correcto — **pero el hover sugiere interactividad que no existe** (no pasa nada al clicar), lo que agrava el P1.
- El empty state de Sesiones (`ui-02-04`) es limpio y con CTA claro — buen patrón, replicarlo con acción también en warmups/cooldowns si algún día se vacían.

---

## 4. `+Nuevo → /library/new` (builder de pieza) — `new-piece-form.tsx` (820 líneas)

### 4.1 Inventario

| Control | Handler | Fichero:línea |
|---|---|---|
| Tabs **Calentamiento / Bloque principal / Vuelta a la calma** | `setActiveTab(tab)`; `useEffect` **resetea todo el formulario** al cambiar | `new-piece-form.tsx:499-504`, `311-323` |
| Pills de disciplina (Natación/Ciclismo/Carrera/Gimnasio) | `setDisciplineCode(d.code)`, `role="radio"` | `new-piece-form.tsx:552-557` |
| Toggle **Tabla de intervalos / Notación de texto** (solo bloque) | `setMainBlockInputMode("table"\|"text")` | `new-piece-form.tsx:637-655` |
| Fila de intervalo: reps/dur/vol/zona | `onUpdate(...)`; zona `Select` | `new-piece-form.tsx:164-213` |
| Quitar fila (solo si >1) | `onRemove(block.id)` | `new-piece-form.tsx:232`, `680` |
| **Añadir bloque** | `addBlock()` (default reps 1, Z4) | `new-piece-form.tsx:689`, `391` |
| Notación de texto | `NotationInput` (fallback disciplina→natación) | `new-piece-form.tsx:731-735` |
| Acordeón **Progresión semanal** | `setProgressionOpen`; `ProgressionEditor` | `new-piece-form.tsx:746-761` |
| Acordeón **Notas internas** | `setNotesOpen`; textarea | `new-piece-form.tsx:775-790` |
| **Cancelar** | `router.back()` | `new-piece-form.tsx:803` |
| **Crear {label}** (submit) | `createPiece` → toast → `router.push("/library")` | `new-piece-form.tsx:450-467`, `538` |

### 4.2 Ojo humano

- **P1 — Validación de bloque vacío:** modo tabla valida solo `blocks.some(b => b.zone)` (`:434`) y toda fila nace con `zone:"Z4"`, así que un bloque **sin duración ni volumen** pasa y se guarda como intervalo hueco. Falta exigir al menos duración o volumen por fila.
- **P2 — Cambiar de tab resetea TODO** (`:311-323`): si el coach empieza un calentamiento, se pasa a bloque y vuelve, pierde lo escrito sin aviso. Esperable en algunos flujos, sorpresa en otros.
- **P2 — Notación asume natación** cuando la disciplina no es de notación (`:731`): el parse de metros/segundos puede equivocarse hasta elegir disciplina.
- **P2 — Copy engañoso:** el subtítulo dice "…o sesión completa" (`new/page.tsx:58`) pero esta página no crea sesiones (van a `/sessions/new`).

### 4.3 Diseño

- Builder bien jerarquizado con selector de tipo en tarjetas grandes + descripción contextual (`ui-02-08`), y el copiloto anclado a la derecha con **Fuentes RAG** visibles junto al formulario — muy buen contexto lado a lado. La columna del copiloto (~380–420px) come bastante ancho al formulario (`max-w-2xl`) en 1440; en portátiles el form queda estrecho.

### 4.4 `ProgressionEditor` (`progression-editor.tsx`)

- Switch maestro + inputs (semanas 2–8, semana descarga, % descarga, dimensión) + tabla N1–N10 base/+semana + preview nivel×semana. Bien construido.
- **P2 — bounds de "% descarga" inconsistentes:** `min=20 max=90` en el input pero el guard JS acepta 10–100 (`:239`). Las flechas y el tecleo discrepan.
- **P2 — cambiar "Dimensión" regenera `by_level` desde defaults**, descartando ediciones manuales sin confirmar (`:164`). Pérdida de datos silenciosa.
- **P2 — inputs base/+semana no se pueden vaciar** para reteclear: `setLevelRule` rechaza `NaN`/negativos con `return` temprano (`:151`).

---

## 5. `+Nuevo → /sessions/new` (builder de sesión) — `session-builder.tsx` (928 líneas)

### 5.1 Inventario

| Control | Handler | Fichero:línea |
|---|---|---|
| Nombre de sesión | `setName`, `maxLength=120` | `session-builder.tsx:452-458` |
| Pills disciplina (hardcode 3) | `setDiscipline(code)`, `aria-pressed` | `session-builder.tsx:469-472` |
| Nivel `Select` | `setLevelN` (int o null) | `session-builder.tsx:493-500` |
| Panel izq: **Todas/Nat/Cic/Car** + buscador + filtros por tags | filtra workouts (fetch `/api/library/workouts`) | `sessions/new/page.tsx:16` |
| Slot: kind `Select` (warmup/main/cooldown) | `changeSegmentKind` | `session-builder.tsx:254`, `528` |
| Slot: **Arrastrar workout / Escribir notación** | `toggleFreeText` / drag-drop | `session-builder.tsx:216` |
| **Drop de workout en slot** | `applyWorkoutToSegment` (adopta disc/nivel del 1º main) | `session-builder.tsx:172-202`, `298` |
| Reordenar slots (drag) | `arrayMove` / `moveSegment` | `session-builder.tsx:275`, `298` |
| Subir/bajar/eliminar slot | `moveSegment`/`removeSegment` | `session-builder.tsx:275` |
| **Añadir bloque** | `addSegment()` | `session-builder.tsx:264`, `560` |
| **Guardar sesión** | `validate()` → `createSession` → `/library` | `session-builder.tsx:389-403`, `597` |
| **Guardar y asignar…** | abre `AssignSheet` (atleta→periodización→semana→fecha) → `createAndAssignSession` | `session-builder.tsx:588`, `640`, `697+` |

### 5.2 Ojo humano

- **P1 — Fecha de asignación sin validar** (`AssignSheet`): `type="date"` sin `min`, acepta **fechas pasadas** y fechas fuera de la semana del microciclo elegido; el cliente no lo detecta (`:891`). Riesgo de asignar a una fecha incoherente con el `microcycle`.
- **P2 — Sin disciplina, "Guardar" bloquea con toast** ("Selecciona una disciplina") pero no hay pista inline junto al flujo; el error solo aparece al pulsar.
- **P2 — Discipline pills hardcodeadas a 3** (`:469`): si el catálogo añade disciplinas no aparecen. Consistente por diseño hoy, límite de escalado.
- **P2 (código) — `applyWorkoutToSegment` llama `setSegments` dos veces** y lee `segments` de la clausura previa (`:195-202`): funciona pero es patrón frágil de doble render / lectura obsoleta.

### 5.3 Diseño

- Composición excelente (`ui-02-09`): panel de workouts con filtros por tags a la izquierda, timeline de slots (warmup/main/cooldown con iconos) al centro, acciones fijas abajo. Estados vacíos por slot claros ("Arrastra un workout desde la biblioteca"). Es el builder más pulido de la sección.
- Los dos botones de guardado ("Guardar y asignar…" outline + "Guardar sesión" primario) están bien diferenciados. Bien.

---

## 6. Copiloto de biblioteca — `library-workspace.tsx` + `library-copilot-panel.tsx`

### 6.1 Inventario

| Control | Handler | Fichero:línea |
|---|---|---|
| **FAB Copiloto** (abre/cierra columna anclada) | `setDesktopOpen(o=>!o)`; persiste en `localStorage`; Escape cierra | `library-workspace.tsx:255-269`, `122-129` |
| Panel: **Cambiar de conversación** (dropdown) | `onOpenChange`→`onThreadsChanged`; items→`onSelectThread`; "Nueva conversación"→`onNewThread` | `library-copilot-panel.tsx:308-352` |
| **Ocultar copiloto** | `onCollapse` | `library-copilot-panel.tsx:365-374` |
| Chips **prompts rápidos** (Resumir lo que veo / Recomendar workouts / Sugerir mejoras) | `apiRef.current?.send(prompt)` (contextual a view+disciplina) | `library-copilot-panel.tsx:509-519` |
| Chips **sugerencias de catálogo** (Estructurar N / Cubrir hueco Zx) | `getCatalogSuggestions` → `send(prompt)` | `library-copilot-panel.tsx:531-541` |
| Toggle **Sugerencias** | `setShowSuggestions(v=>!v)` | `library-copilot-panel.tsx:483-498` |
| Chip **about** (venido de "Hablar de este entreno") + cerrar | `clearAbout` (quita `?about=`); prompts Variación suave/dura/¿Por qué? | `library-copilot-panel.tsx:390-435` |
| Prompts **improve** (Con pull+palas / aletas / técnica / snorkel) | `send(prompt)` | `library-copilot-panel.tsx:463-474` |
| **Copiar bloques / Copiar descripción** | acciones sobre la respuesta (chips del ChatThread) | (en `chat-thread`) |
| **Guardar en Biblioteca · Sesiones** | guarda la propuesta generada | (en `chat-thread` / swim card) |
| **Dictar mensaje** (mic) + **Enviar** | voz→texto; envío | (ChatThread) |
| **Fuentes** (citas RAG) | `<a href={citationHref(c)}>` con `title={quote}`; solo si `citations?.length` | `chat-message.tsx:1210-1223`, `1295` |
| Móvil: FAB "Copiloto" + `Sheet` lateral | `setMobileOpen` | `library-workspace.tsx:220-239` |

### 6.2 Ojo humano

- Verificado en vivo (`ui-02-07`): abre columna anclada a la derecha a alto completo, con dropdown "Genera ahora mismo…", chip de contexto "Natación · el catálogo", sugerencias expandidas, chat del "Agente Natación" respondiendo, y campo de voz. **Citas RAG reales** con enlaces y tarjetas de "Fuentes" (verificado en `ui-02-08`/`ui-02-10`). Este es el punto más fuerte de toda la sección.
- **P2 — Click fantasma en chips:** `apiRef.current?.send()` está opcional-encadenado en todos los chips; si el ChatThread aún no montó su API (p. ej. justo tras cambiar de hilo, que remonta por `key=conversationId`), clicar un chip es **no-op silencioso** sin feedback ni estado disabled.
- **P2 — `?about=` huérfano:** si `getWorkoutAbout` devuelve `null` (workout no visible / texto vacío / error), el chip about no se pinta pero el `?about=` se queda en la URL sin rastro visible (`copilot-about-actions.ts`).
- **P2 — El popover de celda de la Hoja y la columna del copiloto pueden solaparse:** con el copiloto abierto y ancho, al editar una celda de la parte derecha de la rejilla el popover queda muy pegado/parcialmente bajo el aside (visible en `ui-02-10`). El comentario del código promete que "nunca tapa la celda"; en la práctica compite por el espacio derecho.

### 6.3 Diseño

- Columna `clamp(380px,26vw,420px)` bien dimensionada. En portátil resta ancho a la rejilla/formulario (ver §2.3, §4.3). Considerar un modo "compacto" o recordar cerrado por defecto en <1280px.
- Buen uso de chips plegables (petición previa del coach, ver MEMORY). Coherente.

---

## 7. Código muerto y consistencia

- **P2 — `components/library/floating-copilot.tsx` (309 líneas):** popup arrastrable con persistencia de posición; **sin imports en código de app** (solo tests/docs). Sustituido por `LibraryWorkspace` anclado. Candidato a borrar (junto a `floating-copilot-position.ts` si solo lo usa él).
- **P2 — `components/library/library-sidebar.tsx`:** nav lateral jerárquica con la etiqueta **"Sesiones sueltas"** y un ítem "Migrar familias"; **no se importa en ningún sitio** (el layout usa `LibraryTopbar`). Es la fuente de la inconsistencia de copy: sidebar dice "Sesiones sueltas", topbar dice "Sesiones". Borrar o unificar.
- **P2 — "Migrar familias"** solo existía en el sidebar muerto → hoy solo alcanzable escribiendo `/library/admin/migrate-families` a mano (el propio código lo comenta). Herramienta huérfana en la UI real.

---

## 8. Backlog priorizado

### P0 (bloqueante)
_Ninguno._ Todas las rutas cargan 200 y los flujos núcleo funcionan.

### P1 (arreglar pronto)
1. **Tarjetas de listas sin acción** — abrir/editar/borrar/duplicar/asignar desde warmup/cooldown/session cards (`library-templates-grid.tsx`, `library-sessions-grid.tsx`). Hoy son callejones sin salida con hover que miente.
2. **Mismatch de hidratación en `/library`** — resolver el `console.error`; revisar `useIsDesktop` desktop-first + lecturas de `localStorage` en `library-workspace.tsx`.
3. **Hoja del catálogo en móvil** — modo alternativo (lista por zona) u ocultar/avisar; el pie de atajos de teclado no aplica en táctil (`catalog-sheet.tsx` + layout del pie).
4. **Validación de contenido al crear** — bloque tabla sin duración/volumen no debe pasar (`new-piece-form.tsx:434`); fecha de asignación con `min` y coherencia con la semana del microciclo (`session-builder.tsx` AssignSheet).

### P2 (pulido)
5. Borrar código muerto: `floating-copilot.tsx`, `library-sidebar.tsx`; unificar copy "Sesiones" y exponer "Migrar familias" (o retirarla).
6. Contraste/densidad de la Hoja: resaltar N10 canónico, subir contraste del texto "sin progresión · auto", rampa tipográfica.
7. Copiloto: feedback cuando el chip se pulsa antes de montar la API; limpiar `?about=` huérfano; evitar solape popover-de-celda ↔ columna copiloto.
8. `ProgressionEditor`: alinear bounds de "% descarga" (10/100 vs 20/90); confirmar antes de regenerar `by_level` al cambiar dimensión; permitir vaciar inputs base/+semana.
9. Buscador: mostrar término activo como chip, conservar scroll (hoy GET recarga entero); añadir búsqueda/filtro en la Hoja del catálogo.
10. Topbar: mejorar el wrap responsive y separar los dos ejes (tipo vs disciplina) visualmente; reducir competencia de acento del botón +Nuevo.
11. "Dictar pieza" solo-natación: explicar por qué no aparece en bici/carrera o habilitarlo.

---

## Anexo — Pantallazos (`.qa-shots/`)
`ui-02-01-block-natacion` (Hoja) · `ui-02-02-warmup-natacion` · `ui-02-03-cooldown-ciclismo` · `ui-02-04-session-carrera` (empty state) · `ui-02-05-sheet-ciclismo` · `ui-02-06-new-dropdown` · `ui-02-07-copilot-open` · `ui-02-08-library-new-block` · `ui-02-09-sessions-new` · `ui-02-10-cell-popover` · `ui-02-11-mobile-block`. Log del piloto: `.qa-shots/_ui-02-pilot.log`.
