# Revisión UI — Dashboard + Atletas (sección del coach)

> Revisión con ojo humano de las pantallas `/dashboard`, `/athletes`, `/athletes/[id]`.
> **Método**: pilotaje EN VIVO con Playwright headless (dev server :3000, auth `tests/.auth/coach.json`,
> viewport 1440×900 + 390×844 móvil) contrastado contra el código fuente para precisar cada handler.
> Rutas verificadas todas **HTTP 200**, **0 errores de consola**, sesión válida (token refrescado en carga).
> Screenshots en `.qa-shots/ui-01-*.png`.
> Fecha: 2026-08-09. Datos reales del coach: 2 atletas activos (+13 de prueba ocultos), 3 periodizaciones.

Ojo: la ruta canónica es **`/athletes`** (no `/atletas`). En la UI el rótulo español es "Atletas".

---

## 1. `/dashboard` — Inicio / panel del coach

Fichero: `app/(app)/dashboard/page.tsx`. Tres secciones en `<Suspense>` con skeletons: cabecera+stats, roster, biblioteca.

### 1.1 Inventario de controles

| Control | Tipo | Qué hace / handler real |
|---|---|---|
| Cabecera de fecha "Domingo, 9 de agosto de 2026" | texto | `formatLongDate(new Date())`. Sustituye al saludo por hora (decisión documentada, `page.tsx:72-90`). No interactivo. |
| Línea "2 atletas · 3 periodizaciones · 0 sesiones… próximos 7 días" | texto | Resumen de `countCoachAthletes` / `countCoachPeriodizations` + query de `workout_assignments` a +7d (`page.tsx:178-195`). |
| **Onboarding banner** (solo si 0 atletas o 0 periodizaciones) | card | `components/dashboard/onboarding-banner.tsx`. Con atletas y periodizaciones **no se renderiza**. Botones: "Crear atleta"→`/athletes`, "Ver biblioteca"→`/library`; o "Crear periodización"→`/periodization`. |
| **RiskRibbon** — pills de alerta | botones | `components/dashboard/risk-ribbon.tsx`. Hasta 4 pills: fatiga (TSB<-25), sin sync Strava (+7d), sesiones perdidas, mensajes sin leer. Click → **filtra la tabla del roster** vía `RosterSectionClient` (toggle: reclick limpia). En vivo aparecía "1 atleta con sesiones perdidas". |
| Toggle "Mostrar atletas de prueba (13)" | switch | `TestAthletesToggle`. Empuja `?testAthletes=1` a la URL → el server component reconsulta con `includeTest`. |
| Tabla "Mis atletas" | tabla | `components/dashboard/athlete-roster-table.tsx`. Columnas ordenables (ver 1.2). |
| Nombre de atleta (celda) | link | `→ /athletes/{id}`. |
| Cabeceras de columna | botones sort | `toggleSort(key)` — orden asc/desc por `name, riskScore, complianceWeek, tsbNow, ctlNow, daysSinceSync, missedThisWeek, unreadMessages`. Orden por defecto: `riskScore desc` ("quién necesita atención en 5s"). |
| Chips "Avisos" (TrendingDown/Up, Gauge, CalendarClock, WifiOff) | badge+tooltip | Señales de riesgo por atleta (`RiskSignal[]`); tooltip con detalle numérico. Máx 3 visibles + "+N". No navegan. |
| Menú "⋯" por fila | dropdown | `Ver análisis`→`/athletes/{id}/analysis`; `Ver periodización`→`/periodization?athlete={id}`; `Añadir entreno hoy`→`/periodization?athlete={id}&addToday=1`. |
| `<details>` "Biblioteca — resumen del catálogo" | acordeón | `page.tsx:367`. Abierto por defecto solo si 0 atletas. Dentro: 4 KPIs, barras por disciplina, heatmap de nivel 1-10, tabla "Estado del catálogo". **Todo es de solo lectura** — ningún control navega a la biblioteca. |
| Sidebar / topbar (Inicio, Atletas, Mensajes, Biblioteca, Periodización, Base de Conocimiento, Metodologías, Agentes, Chat IA, Consumo IA, Ajustes, buscador Ctrl+K, cambiar tema, menú usuario) | layout | `app/(app)/layout.tsx` (fuera del alcance de esta revisión, pero presente en todas las capturas). |

### 1.2 Columnas del roster (tabla desktop)

`Atleta · Avisos · Compliance sem. · TSB · CTL · Último sync · Próximo A · Perdidas · Sin leer · ⋯`
Badges con color-código: compliance (verde ≥75 / ámbar ≥50 / rojo), TSB (verde >5 / ámbar ≥-10 / rojo), sync (verde ≤2d / ámbar ≤7d / rojo), perdidas (rojo si >0), sin leer (ámbar si >0). "Próximo A" = chip truncado con semanas restantes.

### 1.3 Ojo humano — bugs / UX

- **P1 — El chip "Umbral antiguo" del roster no es accionable y no coincide con las columnas.** En vivo, la fila de Miguel muestra el aviso "Umbral antiguo" pero la única acción para resolverlo (editar umbral) está a 2 clics de distancia (perfil → tab Zonas). El chip de señal (`athlete-roster-table.tsx:205-251`) es un `<button>` **puramente decorativo**: abre tooltip, no navega. Un coach esperaría click→ir al umbral. Considérese enlazar a `/athletes/{id}?tab=zones` (hoy el tab no es deep-linkable, ver P1 de la ficha).
- **P1 — El resumen de biblioteca es un callejón sin salida.** Toda la sección `<details>` (KPIs, barras, heatmap, tabla) es informativa; ni el KPI "Workouts en biblioteca" ni la tabla "Estado del catálogo" enlazan a `/library`. El coach lee "natación tiene N workouts" y no tiene forma de saltar allí. `dashboard/page.tsx:366-561`.
- **P2 — KPI "Atletas … en tu lista" duplica el dato de la cabecera.** La línea de estado ya dice "2 atletas"; el primer KPI del acordeón repite el mismo número. Ruido.
- **P2 — RiskRibbon usa `role="alert"`** (`risk-ribbon.tsx:48`) para un contenido persistente y clicable. `alert` es para anuncios efímeros; los lectores de pantalla lo leerán en cada render. Debería ser `role="region"` con `aria-label`.
- **P2 — Filtro del ribbon sin indicación de "filtro activo" fuera del propio pill.** Al clicar "1 atleta con sesiones perdidas" la tabla se reduce, pero no hay un "mostrando 1 de 2 · limpiar filtro" cerca de la tabla; solo el color del pill cambia. Fácil de olvidar que está filtrado.

### 1.4 Diseño mejorable

- La cabecera con fecha en `text-2xl` y una línea de metadatos es sobria y correcta, coherente con `/athletes`. Se siente de herramienta seria, no genérico.
- El heatmap de "Cobertura por nivel" con opacidad proporcional es un detalle premium; bien.
- **Densidad**: con solo 2 atletas la página queda con mucho vacío bajo la tabla. No es un bug, pero un dashboard "vivo" ganaría con un bloque de "próximas sesiones de la semana" o accesos rápidos en ese espacio.
- **Móvil**: el roster cae a cards (`athlete-roster-table.tsx:560-665`) con grid de 3 métricas; correcto.

---

## 2. `/athletes` — Lista de atletas

Fichero: `app/(app)/athletes/page.tsx`. Server component; VM en `rowsVM`.

### 2.1 Inventario de controles

| Control | Tipo | Qué hace / handler |
|---|---|---|
| H1 "Atletas" + "N activos · M total" | texto | `totalActive`/`totalAll` de `fetchAthletesList`. |
| **"Nuevo atleta"** (botón morado, arriba dcha) | dialog trigger | `NewAthleteDialog` → abre modal con `AthleteForm` (mode create). Submit → server action `createAthlete(formData)` (`athletes/actions.ts:63`), que valida con `athleteCreateSchema` + `validateAtpVolumeBand`, inserta y **redirige a `/athletes/{id}`**. Toast de error si falla. |
| Input "Buscar por nombre o email…" | search input | `AthletesFilters`. Debounced 300ms → escribe `?q=` en la URL (`athletes-filters.tsx:49-61`). |
| Switch "Solo activos" | switch | `handleToggleActive` → añade/quita `?active=0`. Por defecto solo activos. |
| Toggle "Mostrar atletas de prueba (13)" | switch | `TestAthletesToggle` → `?testAthletes=1`. |
| Fila de la tabla (desktop) | row-button | `onClick`/Enter/Space → `router.push('/athletes/{id}')` (`athletes-table.tsx:303-317`). Toda la fila es clicable y accesible por teclado. |
| Celda "Niveles" | badges | 3 discipline badges + LevelBadge (o "—" si sin nivel). No interactiva. |
| Menú "⋯" por fila | dropdown | `Ver detalle`→push a perfil; `Marcar activo/inactivo`→`setAthleteActive(id, next)` + toast + `router.refresh()`; `Eliminar`→abre diálogo de confirmación. |
| Diálogo "Eliminar atleta" | dialog | `handleConfirmDelete` → `deleteAthlete(id)` (`actions.ts:931`, con guard de sesión + `.select("id")` para no dar falso positivo por RLS). Redirige a `/athletes`. Botón con spinner "Eliminando…". |
| Cards móvil (<md) | cards | Mismo contenido que la tabla; `role="button"` + `stopPropagation` en el menú. |

### 2.2 Estados vacíos

- 0 atletas y 0 de prueba → `AthletesEmptyTrigger` (`empty-states/empty-athletes`) con CTA que abre el `NewAthleteDialog` controlado.
- Búsqueda sin resultados → `EmptySearch` con "Limpiar filtros" → `router.push('/athletes')`.
- Todo oculto por ser de prueba → mensaje textual "Todos tus atletas están marcados como de prueba…" (`page.tsx:99-106`). **Bien manejado.**

### 2.3 Ojo humano — bugs / UX

- **P1 — Columna "Niveles" con encabezado desalineado / difícil de leer.** En la captura, para el atleta "DEMO-QA" aparece `natación — ciclismo — carrera —` con guiones entre badges (sin nivel), y para Miguel `N8 N8 N8`. A ancho de columna 260px, tres pares icono+badge se aprietan; sin etiqueta de disciplina visible (`showLabel={false}`) un coach nuevo no sabe qué badge es qué sin memorizar los iconos. Considérese tooltip o iniciales.
- **P2 — La fila entera es clicable pero el email tiene aspecto de link** (color muted, pero no subrayado ni handler propio). No es un bug, pero puede confundir: el email no es `mailto:` ni copiable, solo abre el perfil como el resto de la fila.
- **P2 — "Disponibilidad" muestra `4d · 15h` / `7d`** sin explicación. `Nd` = días disponibles, `h` = horas/semana objetivo. Aceptable por densidad, pero un `title`/tooltip ayudaría (existe en la card móvil el prefijo "Disp." pero no en desktop más allá de la cabecera).
- **P2 — No hay ordenación en esta tabla** (a diferencia del roster del dashboard, que sí ordena). Con muchos atletas el coach no puede ordenar por edad o estado aquí.

### 2.4 Diseño mejorable

- Consistente con el dashboard: mismo ancho `max-w-screen-2xl`, misma tipografía. Se ve pulido.
- El botón "Nuevo atleta" morado (accent) destaca bien como acción primaria.
- **Móvil verificado**: cards limpias, badges de nivel legibles, "Nuevo atleta" no se corta. Bien.

---

## 3. `/athletes/[id]` — Ficha completa del atleta

Fichero: `app/(app)/athletes/[id]/page.tsx`. Carga en un `Promise.all` de ~11 queries fail-soft. Cabecera + 4 tabs.

### 3.1 Inventario de controles — cabecera

| Control | Tipo | Qué hace |
|---|---|---|
| "Volver a atletas" | link | `→ /athletes`. |
| Avatar + nombre + badge Activo/Inactivo + edad + email | display | `computeAgeYears`. No interactivo. |
| **"Análisis y carga"** | link | `→ /athletes/{id}/analysis` (página real con PMC/TSS, existe). |
| Migaja del breadcrumb | efecto | `SetBreadcrumbLabel` pone el nombre en la topbar en vez del uuid. |
| Tabs: Resumen · Zonas · Periodizaciones · Próximas sesiones | tablist | `Tabs` de Base UI; cambio client-side (verificado en vivo, los 4 clican). |

### 3.2 Tab **Resumen**

| Card / control | Qué hace |
|---|---|
| **Ficha del atleta** (`AthleteEditCard`) | Formulario enorme editable: foto (subir/quitar → `uploadAthletePhoto`/`removeAthletePhoto`, JPG/PNG/WEBP/AVIF, máx 5MB), nombre, apellidos, email, fecha nacimiento, notas, **modalidad** (triatlón / solo running / ciclismo / natación), checkbox "incluye gym", **días disponibles** (L-D toggles), horas/semana objetivo, **Id de intervals.icu**, restricciones, curva ATP (nivel de forma, ciclo de recuperación, semana fácil/difícil h), perfil individualización (años, peso, limitador por disciplina, género). Botón "Guardar cambios" → `updateAthlete` (solo re-guarda campos cambiados vía `upsertAthleteField`, registra history). Varios campos con enlace "Historial". |
| **Niveles por disciplina** (`AthleteLevelsEditor`) | Un select N1-N10 por disciplina (natación/ciclismo/carrera; gym "Sin nivel", deshabilitado). `updateAthleteLevel(id, disciplineId, n\|null)`; null borra la fila. |
| **Lesiones y restricciones** (`AthleteInjuriesCard`) | "Añadir lesión" → diálogo con zona/lado/gravedad/estado (radiogroup activa/recuperándose/histórica)/diagnóstico/fechas/**restricciones** (aliases del coach + constructor de topes por zona/duración/bloque + "evitar" texto libre)/notas. Acciones por fila: Resolver, Editar, Borrar (`window.confirm`). Actions: `createAthleteInjury`/`updateAthleteInjury`/`resolveAthleteInjury`/`deleteAthleteInjury`. Fail-soft si falta migración. |
| **Material, entorno y experiencia** (`AthleteEquipmentCard`) | Checkboxes de material de resistencia (rodillo, potenciómetro, cinta, bici carretera, pulsómetro, cuestas) y de gimnasio (barra+discos, mancuernas, máquinas, poleas, gomas, cajón, comba, barra dominadas, rueda abdominal); días con piscina (L-D), largo de piscina (select), días de gimnasio (L-D); años de experiencia por disciplina. Botón "Guardar material" (deshabilitado si no hay cambios, `!dirty`). |
| **Notas privadas** (`CoachNotesCard`) | Textarea + "Guardar notas" (`saveCoachNotes`); muestra "Guardado." 2s. Nunca visible al atleta. |
| **Niveles fisiológicos** | Tabla read-only Disciplina/Nivel/Z4/Z6 (paces de referencia del nivel actual). |

### 3.3 Tab **Zonas** (verificado en vivo, screenshot `ui-01-tab-Zonas.png`)

| Card / control | Qué hace |
|---|---|
| **Propuestas de umbral** (`AthleteThresholdProposalsCard`) | Avisos atleta→coach; Adoptar (`adoptThresholdProposal`) / Descartar (`discardThresholdProposal`). Solo aparece si hay pendientes. |
| **Umbrales** (`AthleteThresholdsCard`) | Inputs CSS natación (min:seg/100m), FTP W/kg + FTP W, ritmo umbral carrera, FC umbral, FC máx. Botón "Guardar" por disciplina → `upsertAthleteThreshold` (espeja a `athlete_physiology` para TSS/PMC). Aviso ámbar "Sin estos valores no podemos calcular el TSS…" + botón "Recalcular TSS". Etiqueta "Actualizado hace X · revisa si sigue vigente". |
| **Zonas calculadas** (`AthleteZonesTable`) | Tabla Z1-Z8 por disciplina con rango real y unidad; lápiz por fila = override manual (`upsertZoneOverride`/`resetZoneOverride`). Badge "Umbral"/"Nivel" indica el origen del cálculo. |

### 3.4 Tab **Periodizaciones**

| Control | Qué hace |
|---|---|
| **Próximos eventos** (`AthleteGoalEventsCard`) | "Añadir evento" (A/B/C) → diálogo; editar/borrar (`deleteCoachGoalEvent`). |
| "N periodizaciones para este atleta" + **"Nueva periodización"** | link → `/periodization/nueva?athlete={id}`. |
| Lista de periodizaciones | `PeriodizationListCard` por plan; empty state con icono si 0. |

### 3.5 Tab **Próximas sesiones**

- **P1 — Placeholder muerto.** Muestra únicamente "Próximamente en Fase 6" (`page.tsx:612-624`). Un tab de primer nivel siempre visible que nunca tiene contenido. Un coach lo clicará esperando ver el calendario del atleta y encontrará una promesa vacía. Debería ocultarse hasta que exista, o linkar a la periodización activa.

### 3.6 Ojo humano — bugs / UX (ficha)

- **P1 — Los tabs no son deep-linkables.** `defaultValue="overview"` sin sincronía con la URL (`page.tsx:289`). Recargar, o volver desde "Análisis", siempre cae en Resumen. Los chips del dashboard tampoco pueden apuntar a "Zonas" (relacionado con P1 del roster). Añadir `?tab=` haría el enlace directo posible.
- **P1 — "Próximas sesiones" vacío permanente** (ver 3.5).
- **P2 — La ficha de Resumen es un muro muy largo.** El `AthleteEditCard` sólo tiene una única acción "Guardar cambios" al final de un formulario de ~30 campos repartidos en 5 subsecciones (modalidad, disponibilidad, ATP, individualización…). En pantalla ocupa >2000px. Riesgo de que el coach edite algo arriba, no vea el botón y crea que no se guardó. Considérese botón sticky o guardado por subsección.
- **P2 — Doble "Historial" contiguo** en varias filas (Modalidad, ATP, individualización) — dos enlaces "Historial" pegados sin distinguir a qué campo aplica cada uno. Confuso.
- **P2 — Borrado de lesión usa `window.confirm` nativo** (`athlete-injuries-card.tsx:152`) mientras que el borrado de atleta usa un `Dialog` bonito. Inconsistencia de patrón de confirmación dentro de la misma app.
- **P2 — Aviso de TSS en el tab Zonas es informativo pero el botón "Recalcular TSS"** puede confundir: si faltan datos, recalcular no los inventa. Verificar que el copy deja claro que primero hay que rellenar FC umbral / ritmo.
- **P2 — Card "Niveles fisiológicos" (Resumen) y "Zonas calculadas" (Zonas) muestran datos solapados** (Z4/Z6 aparecen en ambos sitios en unidades ligeramente distintas). Puede duplicar/confundir.

### 3.7 Diseño mejorable (ficha)

- Layout de 2 columnas en desktop (`lg:grid-cols-2`) con cards a ancho completo para lo largo (lesiones, material, notas). Coherente y legible.
- Las zonas con badges Z1-Z8 color-codeadas y el badge de origen "Umbral"/"Nivel" es un detalle premium y honesto sobre la procedencia del dato.
- La cabecera con avatar grande + estado + "Análisis y carga" bien jerarquizada.
- El formulario, siendo funcional, es donde más se nota densidad de "formulario administrativo" frente al pulido del resto; ahí es donde subir el listón visual (agrupar en tarjetas/acordeones, sticky save) tendría más impacto.

---

## 4. Hallazgos priorizados (consolidado)

### P0 — roto
_(Ninguno.)_ Todas las rutas 200, sin errores de consola, acciones cableadas a server actions reales.

### P1 — importa
1. **`/athletes/[id]` tab "Próximas sesiones" es un placeholder permanente** ("Próximamente en Fase 6"). Tab de primer nivel sin contenido — `[id]/page.tsx:612-624`.
2. **Tabs de la ficha no deep-linkables** (`defaultValue` sin URL sync) — recargar/volver siempre cae en Resumen — `[id]/page.tsx:289`.
3. **Chip "Umbral antiguo" (y demás señales) del roster no navegan** — decorativos, sin ruta a la acción que los resuelve — `athlete-roster-table.tsx:205-251`.
4. **Resumen de biblioteca del dashboard es un callejón sin salida** — ningún control salta a `/library` — `dashboard/page.tsx:366-561`.
5. **Columna "Niveles" apretada / iconos sin etiqueta** en `/athletes` a 260px — difícil de descifrar para coach nuevo — `athletes-table.tsx:180-204`.

### P2 — pulido
- KPI "Atletas" duplica la cabecera del dashboard.
- `RiskRibbon` con `role="alert"` incorrecto para contenido persistente clicable.
- Filtro del ribbon sin indicador "mostrando X de Y · limpiar" junto a la tabla.
- `/athletes` sin ordenación de columnas (el roster del dashboard sí ordena → inconsistencia).
- Ficha Resumen: muro de ~30 campos con un único "Guardar" al fondo; sin sticky save.
- Doble enlace "Historial" contiguo sin distinguir campo.
- Confirmación de borrado inconsistente: `window.confirm` (lesión) vs `Dialog` (atleta).
- Solape Z4/Z6 entre "Niveles fisiológicos" y "Zonas calculadas".
- Disponibilidad `Nd · Xh` sin tooltip explicativo en desktop.

---

## Apéndice — evidencia del pilotaje

- `.qa-shots/ui-01-dashboard.png` — dashboard con roster (2 atletas, pill "1 atleta con sesiones perdidas").
- `.qa-shots/ui-01-athletes-list.png` — lista con filtros y tabla.
- `.qa-shots/ui-01-athlete-detail.png` — ficha completa (tab Resumen, full-page ~4000px).
- `.qa-shots/ui-01-tab-Zonas.png` — umbrales + zonas calculadas Z1-Z8.
- `.qa-shots/ui-01-tab-Periodizaciones.png`, `ui-01-tab-Próximas-sesiones.png` — tabs restantes.
- `.qa-shots/ui-01-athletes-mobile.png` — lista responsive (cards, 390px).
- Consola: **0 errores** en todas las rutas. Sesión Supabase válida (refresh en carga).
