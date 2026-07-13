# Auditoría de la interfaz del entrenador

Fecha: 2026-07-13. Alcance: `app/(app)/**` + `components/**` (periodización, biblioteca,
atletas, conocimiento, agentes, chat/copiloto, layout/navegación). Metodología:
lectura exhaustiva de código (4 sub-agentes especializados por área + verificación
directa propia), `npx tsc --noEmit`, `npx eslint app components`, `npx vitest run`,
y verificación en vivo con dev server + navegador (login bloqueó el acceso
autenticado — ver sección final). Ningún código fue modificado; esto es solo
diagnóstico.

Convención de prioridad: **P0** = roto/crashea/bloquea al coach · **P1** = mal, un
coach lo notaría · **P2** = pulido/mejora.

---

## 1. Resumen de chequeos automatizados

| Chequeo | Resultado |
|---|---|
| `npx tsc --noEmit` | **0 errores.** Limpio. |
| `npx vitest run` | **120 archivos, 2278 tests, todos en verde.** 0 fallos, 0 skipped/todo. |
| `npx eslint app components` | **82 problemas: 55 errores, 27 warnings.** Desglose abajo. |

Desglose eslint (regla → nº de ocurrencias):

- `@typescript-eslint/no-unused-vars` — 27 (variables/imports sin usar, cosmético)
- `react-hooks/set-state-in-effect` — 26 (patrón `setMounted(true)` en efecto; extendido por
  todo el código, mayormente inofensivo — no se detalla instancia por instancia)
- `react-hooks/rules-of-hooks` — **11, TODAS en `components/library/family-proposal-card.tsx`** → ver P0-1
- `react-hooks/static-components` — **6, TODAS en `components/dashboard/athlete-roster-table.tsx`** → ver P1-9
- `@typescript-eslint/no-explicit-any` — 5
- `react-hooks/purity` — 3 (`Date.now()` en Server Components bajo `cacheComponents: true`) → ver P2
- `react/no-unescaped-entities` — 2
- `react-hooks/refs` — 1 (`bulk-regenerate-client.tsx:152`, escritura de ref durante render)
- `react-hooks/exhaustive-deps` — 1
- `@typescript-eslint/prefer-as-const` — 1

Los dos primeros grupos (no-unused-vars, set-state-in-effect) son ruido de estilo
disperso por todo el repo — no se listan instancia por instancia porque no son
accionables individualmente y no son regresiones nuevas. Los grupos
`rules-of-hooks` y `static-components` sí son bugs reales y concentrados en un
único fichero cada uno — ver detalle en P0/P1.

---

## 2. Hallazgos priorizados — BUGS

### P0 — rompe / crashea / bloquea al coach

**P0-1. Crash de React garantizado al recibir una propuesta de familia del copiloto de biblioteca**
`components/library/family-proposal-card.tsx:74-141`.
El componente hace un *early return* (`return null`, líneas 74-81, validación
defensiva de `output`) **antes** de llamar a 8 hooks: `useState` ×6 (líneas
86-96), `useTransition` (línea 98) y `useMemo` ×3 (líneas 127, 136, 141). Esto
viola las Rules of Hooks (confirmado por 11 errores `react-hooks/rules-of-hooks`
de eslint + lectura directa). `output` es el resultado de un tool-call de IA en
streaming (`propose_family`): mientras el stream progresa es habitual que pase de
"inválido/parcial" (falla la validación → return null, 0 hooks) a "válido"
(pasa la validación → 8+ hooks) entre dos renders del mismo componente. React
lanza *"Rendered more/fewer hooks than during the previous render"* — la tarjeta
de propuesta revienta en pleno chat de biblioteca.
Por qué importa: reproducible con alta probabilidad en el flujo normal de "el
agente propone una familia nueva", justo la funcionalidad estrella reciente de
biblioteca.
Fix sugerido: mover los 8 hooks por encima del guard de validación (usar valores
por defecto cuando `output` no es válido todavía) y decidir el `return null` solo
en el JSX de salida, nunca antes de los hooks.

**P0-2. "Foto → Calendario por día" puede mostrar una semana distinta a la del Calendario real**
`components/periodization/plan-day-calendar.tsx:56-75` recalcula la colocación
día-a-día **en cliente**, con `buildWeekSchedule()`, a partir de
`foto.weeks[].zone_distribution` — nunca lee `workout_assignments`. La pestaña
"Calendario" real (`periodization-timeline.tsx` → `microcycle-grid.tsx:58-60` →
`day-cell.tsx`) sí lee `microcycle.assignments`, las filas reales de BD
(reasignables por drag&drop vía `assignWorkout`). Son dos cómputos
independientes montados en la misma página
(`app/(app)/periodization/[id]/page.tsx:471-507`, pestaña "Foto", bajo la
cabecera "📅 Calendario por día", sin ningún aviso de que es una previsualización).
Se desincronizan garantizado en:
- Editar una sola celda de la tabla foto (`upsertZoneDistribution`,
  `app/(app)/periodization/[id]/foto-actions.ts:283-338`) — no dispara la
  regeneración de asignaciones reales; el grid de la foto cambia ya, las
  asignaciones reales quedan viejas.
- Cualquier drag/mover/borrar asignación real en el Calendario
  (`assignWorkout`/`moveAssignment`/`deleteAssignment`,
  `app/(app)/periodization/actions.ts`) — `PlanDayCalendar` no depende de
  `assignments`, así que sigue mostrando su colocación simulada previa.
- Cambiar `available_days` del atleta después de generar: la generación real
  usó el valor de entonces; `PlanDayCalendar` recalcula con el valor ACTUAL en
  cada render (`page.tsx:314`).
Por qué importa: es exactamente la clase de contradicción Foto↔Calendario que el
commit `af03261` (P0, veredicto juez it11) se supone que cerró "a nivel de
datos" — pero ese fix parece cubrir los TOTALES agregados, no la colocación
día-a-día, que sigue siendo dos algoritmos distintos. Un coach que compara ambas
vistas puede ver información contradictoria de nuevo.
Fix sugerido: que el bloque "Calendario por día" pinte las asignaciones reales
agrupadas por `scheduled_date` cuando existan, cayendo al simulador solo si el
microciclo aún no tiene ninguna asignación; o, como mínimo, rotular la sección
como previsualización orientativa y avisar cuando difiera del Calendario real.

**P0-3. Los chips de "Alertas del equipo" en el dashboard no filtran nada — parecen vivos y están muertos**
`app/(app)/dashboard/page.tsx` (`RosterSection`) renderiza
`<RiskRibbon rows={rosterRows} />` sin la prop `onFilter`, y
`<AthleteRosterTable rows={rosterRows} />` sin `filterCondition`. Confirmado en
`components/dashboard/risk-ribbon.tsx:18,38,53,66`: los 3 botones ("N atletas
con fatiga elevada", "sin sync Strava", "con sesiones perdidas") llaman
`onFilter?.(...)` — un no-op silencioso si la prop no llega. Los botones tienen
`cursor-pointer` y `hover:` reales, indistinguibles a simple vista de un control
funcional. El filtrado por condición está 100% implementado en
`AthleteRosterTable` (incluye su propio empty state "Sin atletas en esta
categoría") pero nunca queda conectado porque `RosterSection` es un Server
Component async sin estado que pueda compartir entre ambos hijos.
Por qué importa: parece un control roto de cara al coach — clica una alerta de
"atletas con fatiga elevada" esperando ver solo esos atletas, y no pasa nada.
Fix sugerido: envolver `RiskRibbon` + `AthleteRosterTable` en un wrapper cliente
con `useState<RiskCondition | null>` compartido.

**P0-4. Guardar en Metodologías no refresca — el cambio parece haberse perdido**
`app/(app)/metodologias/methodology-rules-client.tsx`: `handleSaveIdentity`
(~líneas 1113-1135) y `PhaseEditCard.handleSave` (~líneas 621-668) llaman a
`onSaved()`, que en `MethodologyRulesClient` (~línea 1412) y
`MethodologyEditDetail` (~líneas 1295-1298) solo hace
`setEditingCode(null)`/`setEditingPhase(null)` — el componente no importa
`useRouter` ni vuelve a pedir `getMethodologyRulesAction()`; el prop
`methodologies` queda congelado desde el primer render. Tras guardar, la UI
vuelve a modo lectura mostrando los **valores antiguos**; el toast dice
"guardada" pero el coach ve lo de antes y cree que perdió el cambio (aunque en
BD sí se guardó). Contrastar con `knowledge-client.tsx`, que sí hace
`refreshDocs()` tras editar.
Fix sugerido: `router.refresh()` (o refetch explícito) dentro de `onSaved`.

**P0-5. Sesión caducada durante el chat se silencia por completo — la respuesta del copiloto desaparece sin explicación**
Cadena confirmada línea por línea:
- `proxy.ts:14` (el middleware de Next 16) excluye `api` de su matcher — las
  peticiones a `/api/chat` no pasan por `updateSession()`, así que una sesión a
  punto de caducar no se refresca antes de llegar a la ruta.
- `app/api/chat/route.ts:136` llama `await requireUser()`, que en
  `lib/auth.ts:58-62` hace `redirect("/login")` si no hay usuario.
- `components/chat/chat-thread.tsx:437-451`: el `fetch` a `/api/chat` sigue la
  redirección por defecto (`redirect: "follow"`); como `/login` responde 200
  HTML, `response.ok` es `true` y `response.body` existe — el chequeo
  `!response.ok || !response.body` no detecta nada anómalo. `readSseChunks` no
  encuentra ninguna línea `data:` dentro del HTML, así que no aplica ningún
  chunk al mensaje.
Resultado observable: el indicador "Pensando…" desaparece, la burbuja del
asistente queda vacía para siempre, sin toast de error ni redirección visible.
El coach no tiene ninguna pista de que su sesión caducó.
Fix sugerido: la ruta debe devolver un 401 JSON explícito en vez de dejar que
`requireUser()` redirija dentro de un Route Handler consumido por `fetch`; el
cliente debe tratar un 401 (o una respuesta no-JSON/no-SSE) como sesión
expirada y navegar duro a `/login`.

### P1 — importante, un coach lo notaría

- **P1-6.** `components/periodization/assignment-card.tsx:92-116` — Enter/Espacio
  sobre los botones internos ("Marcar completado", "Marcar saltado",
  "Eliminar") abre la ficha de detalle en vez de ejecutar la acción: el
  `onKeyDown` del `div` envolvente (`role="button" tabIndex={0}`) captura el
  evento antes que el `<button>` nativo interno. Un coach que navega solo con
  teclado no puede ejecutar esas 3 acciones — siempre se abre la ficha
  equivocada. Fix: `e.stopPropagation()` en cada botón interno.
- **P1-7.** `components/periodization/add-assignment-sheet.tsx:161-188` — un
  error de red al buscar workouts (`catch` con solo `console.error`) cae en el
  mismo mensaje que "sin resultados" ("No hay entrenamientos que coincidan."),
  sin botón de reintento — un fallo de red se confunde con catálogo vacío.
- **P1-8.** "Pulir con experto" sin control de concurrencia, contradice
  "propone-no-pisa" — `components/library/expert-review-button.tsx:220-245` +
  `app/(app)/library/swim-catalog-actions.ts:155-185`: `applySwimVariation`
  aplica la revisión sobre un snapshot capturado al abrir el diálogo, sin
  reverificar que el workout no cambiara mientras tanto. Si se edita el mismo
  entreno en otra pestaña, "Aceptar y guardar" pisa esa edición sin avisar. Fix:
  comparar `updated_at`/hash del `structure` actual contra el capturado antes
  de aplicar.
- **P1-9.** `components/dashboard/athlete-roster-table.tsx:197-215` —
  componente `Th` (cabecera de columna ordenable) **definido dentro del render**
  del padre, usado 6 veces como JSX (líneas 235+). Cada re-render (p. ej. al
  hacer clic para ordenar, que llama `setSort`) crea una nueva identidad de
  función `Th`, forzando a React a desmontar/remontar las cabeceras en vez de
  actualizarlas: se pierde el foco de teclado tras ordenar y el icono de orden
  no puede animar (siempre remonta). Confirmado por eslint
  (`react-hooks/static-components` ×6). Fix: mover `Th` fuera del componente,
  pasando `sort`/`onSort` como props.
- **P1-10.** Regeneración masiva miente en caso de fallo parcial —
  `components/library/bulk-regenerate-client.tsx:340-343`: `runBulk()` siempre
  muestra "Bulk completado: N propuestas generadas" contando intentos, no
  éxitos (cada `proposeOne` atrapa su propio fallo en `statesRef`). Con 3/10
  fallidos, el coach ve "10 generadas".
- **P1-11.** `setCatalogLadder`/`markPeldanoLocked` sin try/catch —
  `app/(app)/library/catalog-cell-actions.ts:204-216`: una excepción rompe el
  contrato `{ok,error}` del resto del fichero; en `catalog-sheet.tsx`
  (`PeldanosEditor.save`) el `if (!res.ok)` nunca se alcanza — sin toast de
  error, "Guardando…" puede quedar colgado.
- **P1-12.** Reglas de escalado de familia no comprueban error al tocar el
  bloque espejo — `app/(app)/library/families/[familyId]/actions.ts:238-248,
  316-327, 380-387`: las 3 acciones actualizan `workout_blocks` sin capturar
  `{error}` y aun así devuelven `ok:true`, desincronizando
  `workout_families.scaling_rule` sin aviso.
- **P1-13.** Fila de propuesta en batch atascada en "Cargando…" sin salida —
  `components/chat/proposal-batch-card.tsx:162-191,472-484`: si
  `getWorkoutSummary` falla, la fila queda en spinner indefinido, sin
  Aceptar/Rechazar ni reintento.
- **P1-14.** Errores de Supabase al listar conversaciones/mensajes se tratan
  como "vacío" — `app/(app)/chat/page.tsx:33-38` y
  `app/(app)/chat/[id]/page.tsx:30-41` desestructuran solo `{ data }`,
  descartando `error`: un fallo puntual dispara el empty-state con starters
  como si la conversación fuese nueva — parece que se perdió el historial.
- **P1-15.** Desincronización de estado entre `ProposalBatchCard` y cada
  `ProposalCard` hija tras "Aceptar/Rechazar todas" —
  `components/chat/proposal-batch-card.tsx:461-515` +
  `components/chat/proposal-card.tsx:240`: cada tarjeta guarda su propio
  `useState(initialStatus)` sin resincronizar; el callback `onAccept` pasado es
  un no-op explícito con un comentario que afirma incorrectamente que "se
  delega vía re-render". El contador `pendingCount` del footer queda obsoleto y
  aceptar una tarjeta ya resuelta por "todas" dispara un error de RPC sin
  contexto para el coach.
- **P1-16.** Recalcular TSS / Re-emparejar no refrescan la vista —
  `components/strava/activities-table.tsx:79-99` (`handleRepair`/
  `handleRecompute`) y `components/athletes/athlete-physiology-card.tsx:59-79`
  (`recompute`): hacen fetch a `/api/coach/repair/[id]` y
  `/api/coach/recompute-tss/[id]`, muestran "X actualizadas" pero nunca llaman
  `router.refresh()` — la tabla de actividades y el PMC siguen con datos viejos
  hasta recargar a mano.
- **P1-17.** "Cancelar" al editar una fase de metodología no cierra el editor
  — `methodology-rules-client.tsx` (`PhaseEditCard`): el botón Cancelar solo
  resetea el formulario (`setForm(...)`) pero no recibe ni llama ningún
  `onCancel`, así que `editingPhase` nunca vuelve a `null`. El coach queda
  atrapado en el formulario. (El Cancelar de la metodología completa, aparte,
  sí funciona.)

> **Patrón sistémico a vigilar**: P0-4, P1-16 y (en menor medida) P1-10
> comparten la misma raíz — una acción de servidor tiene éxito pero la vista no
> se refresca (falta `router.refresh()`/refetch). Vale la pena una pasada
> transversal por todas las server actions de mutación buscando este patrón,
> no solo los 3 sitios ya encontrados.

### P2 — pulido / menor

- Carrera en `plan_warnings` con `code` duplicado — `appendPlanWarning`
  (`lib/periodization/plan-warnings.ts:185-194`) es un INSERT plano, no upsert;
  doble clic en "Guardar diales" puede dejar dos filas con el mismo `code` →
  `plan-warnings.tsx:28` usa `key={w.code}`, key de React duplicada.
- `add-assignment-sheet.tsx`: buscadores solo con `placeholder`, sin
  `<label>` (a diferencia del textarea de descripción libre, que sí lo tiene);
  sub-tabs "Del catálogo"/"Libre" sin `role`/`aria-selected`.
- `nueva/` y `comparar/` (periodización) no tienen `loading.tsx` propio;
  heredan el esqueleto de tarjetas genérico, que no se parece a un wizard ni a
  una tabla comparativa.
- `mesocycle-bar.tsx:34` — TODO ya reconocido en código (edición inline de
  `weekly_hours_target` pendiente, no bloqueante).
- `periodization-proposals-panel.tsx:118-136` (`handleRejectAll`) — si falla
  el rechazo de alguna propuesta del lote, el toast no dice cuáles siguen
  pendientes.
- `catalog-sheet.tsx:543-544` — copiar celda muestra "Celda copiada" aunque
  falle `navigator.clipboard.writeText` (el `.catch(()=>{})` se ignora antes
  del toast de éxito); comparar con `copy-to-trainingpeaks.tsx:57-68`, que sí
  marca éxito solo tras el `await` real.
- `catalog-sheet.tsx` (`handleGridKeyDown`) — atajos de teclado
  (Enter/F2/Ctrl+D/Ctrl+C/Supr) mudos hasta pulsar una flecha una vez (no hay
  celda activa por defecto al enfocar con Tab).
- `new-piece-actions.ts:363-381` — propuesta de progresión IA fire-and-forget
  sin await; si falla solo hay `console.warn`, sin aviso al coach (mitigado:
  se puede pedir luego a mano).
- `copilot-suggestions-actions.ts:89-91` — el catch general devuelve `[]`
  igual ante un bug real que ante "sin huecos que cubrir", sin log.
- `bulk-regenerate-client.tsx`: `FilterChip` y cabeceras de grupo sin
  `aria-pressed`/`aria-expanded`.
- `bulk-regenerate-client.tsx:152` — `statesRef.current = states` escrito
  durante el render (debería ir en un efecto); es la causa raíz que alimenta
  P1-10.
- `/agentes`: `getScopeBadge` (`agentes/page.tsx:89-99`) solo puede mostrar
  metodología **o** deporte de un doc — si ambos campos están rellenos (el
  schema lo permite), el deporte queda oculto; `/knowledge` y `/metodologias`
  sí muestran ambos badges a la vez. Inconsistencia entre vistas del mismo
  dato.
- `knowledge/editor-client.tsx` — si un doc tiene `methodology_code` de una
  metodología ya `is_active=false`, el `<select>` no tiene `<option>` que la
  represente (se ve en blanco/"transversal") aunque el dato real siga scoped.
- Validación de banda ATP inconsistente atleta-vs-coach —
  `components/profile/profile-form.tsx` (`AtpSection`) guarda
  `weekly_hours_target`/min/max con 3 llamadas sueltas a `upsertAthleteField`
  (valida solo el campo individual), mientras `athletes/actions.ts#updateAthlete`
  exige `validateAtpVolumeBand` completo. Un atleta autoeditándose puede dejar
  min > target > max sin aviso en el momento (el server sí lo rechazaría en el
  flujo del coach, generando inconsistencia entre ambos caminos).
- `components/dashboard/yesterday-feed.tsx` — componente completo (fetch + UI
  + empty state) pero no está importado en ningún sitio (confirmado por grep);
  código muerto.
- `athlete-photo-uploader.tsx` (~línea 82) — cada subida crea
  `URL.createObjectURL(file)` sin revocar el anterior; fuga de memoria menor
  si se cambia la foto varias veces en la misma sesión.
- `components/layout/sidebar-user.tsx:80-83` — "Mi perfil" aparece
  permanentemente `disabled` en el nav, aunque `app/(app)/perfil/page.tsx`
  existe y funciona — página huérfana inalcanzable desde cualquier navegación.
- `components/layout/breadcrumbs.tsx:10-18` — sin caso especial para
  segmentos dinámicos (UUID/IDs): `/chat/<uuid>`, `/athletes/<id>`,
  `/periodization/<id>`, `/knowledge/<id>/edit`, `/library/blocks/<blockId>`
  muestran el ID crudo en vez del nombre/título real de la entidad.
- `app/(app)/chat/[id]/page.tsx` no tiene `loading.tsx` propio — hereda el
  skeleton de grid de `/chat`, puede parpadear el esqueleto equivocado al
  entrar directo a una conversación.
- Controles redundantes en `proposal-batch-card.tsx`: cada fila tiene
  Aceptar/Rechazar propios **y** existen "Aceptar todas/Rechazar todas"
  globales — confuso incluso arreglado el bug P1-15.
- `Date.now()`/`new Date()` llamados directamente dentro de computaciones que
  alimentan el render de 2 Server Components (`app/(app)/dashboard/page.tsx:159,
  257` y `app/(app)/usage/page.tsx:105`), bajo `cacheComponents: true`
  (`next.config.ts:7`, la nueva característica "Cache Components" de Next 16).
  El riesgo práctico hoy parece bajo — `createClient()` probablemente fuerza
  render dinámico vía `cookies()` — pero conviene alinearlo con la nueva regla
  `react-hooks/purity` antes de que un cambio de caching lo convierta en fechas
  congeladas. No se pudo confirmar en vivo si hay algún caso ya afectado.
- `app/error.tsx` muestra `error.message` crudo al coach (podría filtrar
  detalles técnicos internos de una excepción no controlada) y no registra el
  error en ningún sitio (sin `console.error` ni reporting) — dificulta
  detectar crashes reales en producción. Tampoco existe `app/global-error.tsx`
  (opcional, pero recomendado para errores lanzados desde el root layout, que
  el `error.tsx` normal no captura).
- **Fuera del alcance estricto `app/(app)`, pero verificado en vivo**: el
  enlace "Olvidé mi contraseña" del login
  (`components/auth/login-form.tsx:50-55`) apunta a `/forgot-password`, ruta
  que **no existe** — confirmado navegando: devuelve la página 404 "Página no
  encontrada". Un coach que olvide su contraseña no tiene autoservicio ni
  contacto visible (el texto de "invitación" de `/register` habla de activar
  cuenta, no de recuperar contraseña). Dado que bloquea el acceso por completo
  a quien lo sufre, se documenta aquí aunque la ruta viva en `app/(auth)/`.

---

## 3. MEJORAS-UX (no bugs)

- Confirmación de borrado inconsistente: `window.confirm` nativo en
  `athlete-goal-events-card.tsx` vs. `Dialog` estilizado en `athletes-table.tsx`
  para la misma familia de acción.
- `<select>` nativo (conocimiento/metodologías) vs. `Select` de shadcn (resto
  de la app) — inconsistencia visual de un mismo tipo de control.
- El editor de zonas (metodologías) permite guardar una distribución que no
  suma ~100% del tiempo — solo avisa en ámbar, no bloquea.
- `athletes-table.tsx`: `<TableRow role="button">` contiene un `<button>` de
  acciones real anidado dentro — interactivo-dentro-de-interactivo, mitigado
  con `stopPropagation` pero no ideal para lectores de pantalla.
- `athlete-form.tsx`: `bandError` se pinta en rojo pero no deshabilita el
  submit ni se expone al diálogo padre — el servidor lo rechaza igual, solo
  cuesta un viaje de red de más.
- `column-fill-dialog.tsx:144`: texto "Aplicar N+1 niveles" ambiguo (sube
  hasta N10 sin explicarlo) — aclarar a "N rellenados + N10".
- Nota positiva de contraste: `app/(app)/library/admin/regenerate/actions.ts`
  (`acceptStructure`, `UPDATE ... WHERE structure IS NULL`) ya implementa
  correctamente la defensa anti-carrera que falta en P1-11/P1-12 — es el
  patrón a replicar ahí.
- `components/chat/*`: doble-submit teórico en `chat-thread.tsx:406`
  (comprobación de `streaming` en closure, no en ref) — baja probabilidad, pero
  una `ref` sería más robusta que el estado de closure.

---

## 4. Lo que ya está bien (verificado, no solo asumido)

- `/agentes` ya no tiene el agente "Modificación" fantasma: exactamente 3
  agentes reales (Biblioteca/Planificación/Natación); `MODIFICATION_TOOLS` se
  reparte como toolset compartido sin duplicarse en el conteo
  ("Herramientas (N)"). Los 5 Sets de `lib/ai/agent-tools.ts` existen, son
  `Set` reales, y los 31 tools se reparten **sin solapamiento** entre agentes.
- Grep exhaustivo confirma **cero referencias vivas** en código a
  `/api/ai/generate-week` (v1, sin `-v2`) ni a un import de
  `lib/ai/system-prompt` — ambos ya borrados; solo aparecen en documentación
  histórica (`docs/specs/*.md`) y en un `console.log` de un test e2e
  (`tests/e2e/six-tests-guide.spec.ts:348`, cosmético: el `.includes()` del
  test sigue casando bien contra `generate-week-v2` por subcadena, no está
  roto).
- `generate-week-button.tsx` llama correctamente a `/api/ai/generate-week-v2`
  en runtime (línea ~71); solo su comentario JSDoc (línea ~27) quedó
  desactualizado.
- `sidebar-nav.tsx`: las 10 rutas de navegación (dashboard, athletes, library,
  periodization, knowledge, metodologias, agentes, chat, usage, settings)
  apuntan todas a páginas que existen — sin enlaces muertos en el nav
  principal.
- Auth/RLS de `proposals-actions.ts` (chat): validación zod + comprobación de
  ownership + RPCs atómicas — bien hecho.
- Modo oscuro sin FOUC (`next-themes` + `suppressHydrationWarning`); sidebar
  responsive con `Sheet` accesible en móvil.
- Primitivos compartidos `EmptyState`/`EmptySearch`
  (`components/empty-states/`) bien diseñados, con soporte de acción
  principal + secundaria — el problema de "empty state genérico sin CTA", si
  existe, sería en algún llamador puntual, no en el primitivo compartido.
- Formulario de login (`components/auth/login-form.tsx`): labels asociados
  correctamente (`htmlFor`/`id`), `aria-invalid`/`aria-describedby` en error,
  `role="alert"`, spinner + `disabled` durante el envío — bien construido.

---

## 5. Qué se pudo probar en vivo vs. qué bloqueó el login

**Sí se pudo probar en vivo** (dev server `next dev`, Next.js 16.2.6 Turbopack,
puerto 3000, sin errores de build ni en consola):
- Landing pública (`/`): carga correctamente, "Empezar" → `/login`, "Mi panel"
  → `/dashboard`.
- Gate de auth: navegar a `/dashboard` sin sesión redirige correctamente a
  `/login` (protección funcionando).
- `/login`: verificado visualmente y en el árbol de accesibilidad — bien
  construido (ver arriba).
- `/register`: página informativa de invitación, no es un bug.
- **Se reprodujo en vivo** el 404 de `/forgot-password` (P2 arriba).
- Sin errores de consola ni de red durante toda la navegación pública.

**No se pudo probar en vivo — bloqueado por login real:** todas las pantallas
autenticadas como coach (dashboard, periodización, biblioteca, atletas,
conocimiento, agentes, chat, metodologías, settings, usage, perfil). La app
exige una sesión Supabase real; no existe ningún bypass de desarrollo, flag de
entorno, ni script de seed que cree un usuario coach (`scripts/seed-*.ts` solo
siembra la base de conocimiento, no usuarios). Por diseño y por las reglas de
seguridad de esta auditoría, tampoco se intentó introducir ninguna credencial
(ni siquiera de prueba) en el formulario de login. Para completar la
verificación visual en vivo de las pantallas autenticadas haría falta que el
usuario, en su propia máquina: (a) proporcione credenciales de un coach de
prueba e inicie sesión él mismo, (b) siembre una sesión de Supabase válida en
el navegador de antemano, o (c) añada un bypass de auth solo-dev detrás de una
variable de entorno explícita.

En consecuencia, todos los hallazgos sobre las pantallas autenticadas de este
informe se obtuvieron por **lectura exhaustiva de código** (4 sub-auditorías
especializadas por área + verificación cruzada directa) y por los chequeos
automatizados (`tsc`, `eslint`, `vitest`) — no por interacción visual real. La
severidad relativa (P0/P1/P2) refleja el análisis estático; algunos podrían
tener matices no visibles sin una sesión real (p. ej. datos de producción que
enmascaren o agraven un caso límite).

---

## 6. Cobertura de esta auditoría

Se cubrieron todos los ficheros explícitamente nombrados en el encargo, más los
descubiertos por `Glob` dentro de cada área (biblioteca, atletas, conocimiento,
chat, layout). En `components/periodization/` quedan ~28 ficheros no revisados
en profundidad en esta pasada (p. ej. `periodization-foto.tsx` —la vista
"Foto" en sí—, `planning-copilot-panel.tsx`, `ai-phase-wizard.tsx`,
`conversational-periodization.tsx`, los `*-voice-*`, `adjust-*-card.tsx`,
`periodization-compare-*.tsx` de `/periodization/comparar`); se priorizó
profundidad en los ficheros que el propio encargo señaló como zona de
regresión (Calendario vs. Foto) sobre cobertura del 100% de componentes
secundarios. Recomendado como siguiente pasada si se quiere cerrar esa cobertura.
