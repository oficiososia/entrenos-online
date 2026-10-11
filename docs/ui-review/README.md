# Revisión de UI — índice y backlog consolidado

> Revisado 2026-10-11: las cinco revisiones por pantalla (01-05) se archivaron en
> [`../_archivo/ui-review/`](../_archivo/ui-review/); aquí quedan este índice y los tres
> mapas (06-08) que regeneran `scripts/mapa-parser-catalogo.ts`,
> `scripts/mapa-prosa-esqueleto.ts` (archivo 2026-10-11-scripts-versionados) y `scripts/detector-drift-semantica.ts`.

Revisión completa de la app del coach (2026-08-09), pilotada **en vivo** (Playwright
autenticado) + contraste de código. Cada doc de sección tiene el **inventario de
controles** (qué hace cada botón, con `handler:línea`) + hallazgos priorizados.
Este índice consolida el backlog y su estado.

## Secciones (referencia de controles)
- [`01-dashboard-atletas.md`](../_archivo/ui-review/01-dashboard-atletas.md) — Dashboard, /athletes (lista), ficha del atleta (tabs, niveles, lesiones, material, feedback)
- [`02-biblioteca.md`](../_archivo/ui-review/02-biblioteca.md) — Biblioteca/Catálogo (hoja, tabs, builders, copiloto de biblioteca)
- [`03-periodizacion.md`](../_archivo/ui-review/03-periodizacion.md) — /periodization (lista, nueva, [id]: calendario, foto, mesociclo, sheet, copiloto)
- [`04-chat-agentes-metodologias.md`](../_archivo/ui-review/04-chat-agentes-metodologias.md) — /chat (cards, RAG), /agentes, /metodologias, base de conocimiento
- [`05-transversal.md`](../_archivo/ui-review/05-transversal.md) — navegación, layout, /usage, /settings, estados globales

**Veredicto general:** UI sólida y **no genérica** — carga sin 5xx, se ve premium en el
núcleo (hoja del catálogo tipo Excel, copiloto anclado con RAG citado, la escalera y la
foto). Lo que falla son **cabos sueltos**: controles muertos, refrescos que no ocurren,
fallos silenciosos que fingen éxito, y responsive de tablas/hoja en móvil.

## Backlog consolidado

### P0 — bugs que rompen función (todos en Periodización)
| # | Hallazgo | Dónde | Estado |
|---|---|---|---|
| P0-1 | Tarjetas-propuesta no hacen `router.refresh()` tras "Aceptar" → vista stale, toast miente | FotoProposalCard, ComposeMesocycleProposalCard, MesocycleModeEditor, CoachDialsPanel | 🔧 arreglando |
| P0-2 | CRUD de fuerza muerto — `strength-actions.ts` sin cablear; StrengthBody solo-lectura | assignment-detail-sheet.tsx | 🔧 arreglando |
| P0-3 | Fallo del evento-objetivo tragado → riesgo de plan duplicado | createPeriodization + 2ª vía | 🔧 arreglando |

### P1 — funcionan mal / cabos sueltos
| Hallazgo | Sección | Estado |
|---|---|---|
| Signo del ahorro incoherente (KPI +52% vs tabla −52%) | Transversal `usage-breakdown-table.tsx:63` | 🔧 |
| Guardar perfil como cuenta de atleta = falso éxito (0 filas, toast verde) | Transversal `settings/actions.ts:39` | 🔧 |
| 404 sin shell (sin sidebar/header estando logueado) | Transversal | 🔧 |
| Tabs de la ficha no deep-linkables (vuelves de Análisis → Resumen) | Atletas `[id]/page.tsx:289` | 🔧 |
| Tab "Próximas sesiones" placeholder muerto ("Fase 6") | Atletas `[id]/page.tsx:612` | 🔧 |
| Chips de aviso del roster no navegan | Atletas `athlete-roster-table.tsx:205` | 🔧 |
| Calentamiento se guarda SIN asociar + `toast.warning("")` vacío | Chat `swim-warmups-card.tsx:138` | 🔧 |
| "Entreno no encontrado." rojo suelto en el hilo | Chat `swim-tools.ts:212` | 🔧 |
| SwimEditPartCard sin botón aceptar/rechazar | Chat `swim-edit-part-card.tsx` | 🔧 |
| Borrado de documento silencioso (`res.ok===false`) | Chat `knowledge-client.tsx:83` | 🔧 |
| Mismatch de hidratación en /library (`useIsDesktop`+localStorage SSR) | Biblioteca `library-workspace.tsx` | 🔧 |
| Hoja del catálogo rota en móvil (solo N1) | Biblioteca | 🔧 |
| Validación débil (pieza sin duración/volumen; fecha en pasado) | Biblioteca `new-piece-form.tsx:434` | 🔧 |
| Switch "Periodización inversa" ignora su clic | Periodización | 🔧 |
| Doble render: sesión en prosa + repetida como card → hilos larguísimos | Chat | ⏳ pendiente |
| Tarjetas Calentamientos/Cooldowns/Sesiones = dead-end (sin abrir/editar/borrar) | Biblioteca | ⏳ feature |
| Foto arranca vacía sin metodología/CTL; fila "PERSONAL" sin notas | Periodización | ⏳ pendiente |

> **AVISO (2026-08-17): este backlog está RANCIO y no se puede usar para
> priorizar.** Una auditoría lo comprobó punto por punto: los cuatro P0-1 sí
> llaman a `router.refresh()`, el P0-2 de fuerza está cableado, las tarjetas de
> la biblioteca sí se abren, y los dos ficheros que lista como «código muerto»
> se borraron el mismo día de esta revisión. Lo que sigue vale como FOTO de lo
> que se vio el 2026-08-09, no como lista de trabajo pendiente.

### P2/P3 — pulido (no bloquean)
Logout duplicado ×3 · "Sonnet 4.7" hardcodeado en leyenda · command palette 6/11 secciones ·
~~código muerto (`floating-copilot.tsx`, `library-sidebar.tsx`)~~ **hecho: borrados en `f7dc5c6`** ·
window.confirm vs Dialog ·
skeleton width mismatch · a11y del chart · typo "39herramientas" · starters "Miguel" ·
densidad de /metodologias · "1500m continuo Z1" saca badge rojo (gap de parser).

## Positivos a preservar
Máquina de estados `idle→saving→saved/error` con confirmaciones persistentes y deep-links;
estados honestos (`faltan_metros`, `achieved:false`); /agentes y /metodologias derivan de la
fuente de verdad (no pueden mentir); hoja del catálogo con parse en vivo + atajos reales;
copiloto anclado con citas RAG; la rampa/StrengthBody/brick se renderizan bien.
