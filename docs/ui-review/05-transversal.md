# Revisión UI 05 — Transversal (nav, layout, /usage, /ajustes, estados globales)

**Alcance:** navegación (sidebar + mobile), layout global (header, tema, shell,
copiloto flotante), `/usage` (Consumo IA), `/settings` (Ajustes) y los estados
globales (loading, error, 404, vacío, toasts). Más una pasada responsive a 390px.
**Fuera de alcance:** la feature de **Mensajería** en profundidad (trabajo aparte;
aquí solo se apunta que existe la entrada de nav `/mensajes`).

**Método:** lectura de código + **pilotaje en vivo** contra `:3000` con la sesión
`tests/.auth/coach.json` (1 instancia headless, cerrada limpio, server intacto).
Pantallazos en `.qa-shots/ui-05-*.png`.

> Nota de rutas: el prompt pedía `/ajustes`, pero la ruta real es **`/settings`**
> (label "Ajustes"). No existe `/ajustes` — un enlace directo a esa URL cae en el
> 404 global.

---

## 0. Resultado del pilotaje en vivo

Todo lo transversal responde y no crashea:

| Pantalla | HTTP | Notas en vivo |
|---|---|---|
| `/dashboard` | 200 | h1 con fecha ("Domingo, 9 de agosto de 2026") |
| `/usage` (30d) | 200 | KPIs + 4 tablas/cards; tarjeta "Ahorro" verde |
| `/usage?range=7d` | 200 | cambia rango vía link (server round-trip) |
| `/settings` | 200 | 3 tabs: Perfil / Preferencias / Cuenta |
| `/ruta-inexistente` | 404 | **renderiza el 404 global SIN shell** (ver P1-A) |
| Ctrl+K | — | paleta abre OK |
| Tema por defecto | — | `dark` (confirmado en `<html class="dark">`) |
| 390px dashboard/usage/settings | — | **sin overflow horizontal** (scrollW = clientW = 390) |
| Sidebar móvil | — | abre como sheet OK |

No hubo 500 ni errores de consola salvo el 404 esperado del recurso inexistente.

---

## 1. Inventario de controles (nav / layout / usage / ajustes) y qué hace cada uno

### 1.1 Sidebar / navegación
`components/layout/nav-items.ts`, `sidebar-content.tsx`, `sidebar-nav.tsx`

**Primaria (`PRIMARY_NAV_ITEMS`):**

| Item | href | Rol | Handler |
|---|---|---|---|
| Inicio | `/dashboard` | todos | `Link` |
| Atletas | `/athletes` | todos | `Link` |
| Mensajes | `/mensajes` | todos | `Link` (feature aparte, no auditada) |
| Biblioteca | `/library` | todos | `Link` |
| Periodización | `/periodization` | todos | `Link` |
| Base de Conocimiento | `/knowledge` | coach/admin | `Link` (oculto si rol no encaja) |
| Metodologías | `/metodologias` | coach/admin | `Link` |
| Agentes | `/agentes` | coach/admin | `Link` |
| Chat IA | `/chat` | todos | `Link` |

**Secundaria (`SECONDARY_NAV_ITEMS`):**

| Item | href | Handler |
|---|---|---|
| Consumo IA | `/usage` | `Link` |
| Ajustes | `/settings` | `Link` |

- **Activo:** `isActive = pathname === href || pathname.startsWith(href + "/")`
  (`sidebar-nav.tsx:18`). Pinta `bg-muted`, `border-l-accent`, `font-medium` y
  `aria-current="page"`.
- **Filtro por rol:** `filterNavItems` (`sidebar-content.tsx:30`). Si el item
  tiene `roles` y `role` es null/no incluido, se oculta. Con `role` indefinido,
  los items con `roles` desaparecen (correcto para atleta).
- **Logo** (`sidebar-content.tsx:45`): `Link` → `/dashboard`.
- **Colapso desktop:** botón en el header (`header.tsx:31`) alterna
  `SidebarCollapseProvider` (persistido en `localStorage`
  `app-sidebar-collapsed`). El aside hace `-translate-x-full` y el main quita el
  padding-left. Estado inicial siempre `false` en SSR (evita mismatch), se lee de
  localStorage tras montar (`sidebar-collapse-provider.tsx:38-42`).
- **Usuario (`sidebar-user.tsx`):** dropdown con "Mi perfil" (`/perfil`) y
  "Cerrar sesión" (POST a `/logout` vía form inyectado). Iniciales derivadas del
  displayName.

### 1.2 Header (`components/layout/header.tsx`)
- Trigger menú móvil (`MobileSidebar`, sheet izquierdo, auto-cierra al navegar).
- Toggle colapso desktop (`aria-expanded`, `aria-controls="app-sidebar"`).
- Breadcrumbs (`breadcrumbs.tsx`): derivados del pathname; `[id]` se sustituye por
  label registrado vía `SetBreadcrumbLabel` o se humaniza (`-`→espacio).
- Botón de búsqueda → abre command palette (evento custom).
- `ThemeToggle` (dropdown Claro/Oscuro/Sistema, `next-themes`).
- `UserMenu` (perfil / logout).

### 1.3 Command palette (`components/layout/command-palette.tsx`)
- Abre con **Ctrl/⌘+K** o el botón del header.
- Grupos: contenido remoto (atletas/periodizaciones/entrenos vía `/api/search`,
  debounce 250ms + AbortController), Navegación, Acciones rápidas (nuevo atleta /
  workout / periodización / cerrar sesión), Cambiar tema.
- Filtrado manual sin tildes; contenido remoto primero (Enter cae en el atleta,
  no en "Ir a Atletas").

### 1.4 Layout global
- `app/layout.tsx`: `ThemeProvider` (`defaultTheme="dark"`, `enableSystem`),
  `Toaster` (sonner, `richColors`, `top-right`), fuentes Geist, preconnect a
  Supabase, `Analytics`.
- `app/(app)/layout.tsx`: guard de sesión (`redirect("/login")`), banner ámbar
  si la cuenta es de atleta, skip-link "Ir al contenido", `CommandPalette` global.
- `AppShell` (`app-shell.tsx`): `min-w-0 flex-1` en el main para que tablas anchas
  (>4300px del catálogo) no desborden el `<html>`.

### 1.5 Copiloto flotante
`components/library/floating-copilot.tsx` — **NO es global**. Solo se monta dentro
de la **Biblioteca** (`library-workspace`). No aparece en dashboard/usage/settings.
El "anclado a la derecha con chips plegables" (memoria `auditoria_ui`) es de la
biblioteca, no del shell transversal. (Correcto que no salga aquí, pero conviene
no confundirlo con un elemento de layout.)

### 1.6 `/usage` — Consumo IA (`app/(app)/usage/page.tsx`)
Server Component. Query a `ai_usage` (últimas 2000 filas del rango), degradación
defensiva si faltan columnas `task`/`tool` (patrón 42703).

- **Selector de rango** (7/30/90 días): 3 `Link` a `?range=...`, `role=tablist`.
- **3 KPI cards** (`UsageKpiCard`): Total del periodo · Hipotético Sonnet ·
  Ahorro/Sobre-coste (con `trailing` de %, tono verde/rojo).
- **"En qué se gasta"** (`UsageBreakdownTable`): por tarea, ordenado por coste,
  con barra de % del total y columna Δ.
- **"Por modelo"** (`UsageModelTable`): motor, tarifa, llamadas, tokens, coste.
- **"Coste diario"** (`UsageDailyChart`): barras div-based, marcador punteado =
  Sonnet hipotético.
- **"Últimas llamadas"**: tabla de las 12 más recientes.
- Estados: error (card destructiva), vacío (card centrada con CTA a `/chat`),
  loading (`loading.tsx` con skeletons).

### 1.7 `/settings` — Ajustes (`app/(app)/settings/page.tsx`)
Tabs (`defaultValue="profile"`):

- **Perfil** (`ProfileForm`): nombre (editable, guarda vía `updateProfile` server
  action → toast), email (readOnly/disabled). Botón deshabilitado si no hay
  cambios (`isDirty`).
- **Preferencias** (`PreferencesCard` + `VoiceProviderCard`):
  - Tema: 3 botones (Sistema/Claro/Oscuro), `aria-pressed`.
  - "Recibir resúmenes por email": **switch disabled + "Próximamente"**.
  - "Activar atajos de teclado": **switch disabled + "Próximamente"**.
  - Voz: radiogroup Servidor (Whisper) / Navegador (Web Speech); guarda vía
    `updateVoiceProvider` + espeja a localStorage `entrenos.voice.provider`.
- **Cuenta** (`AccountCard`): tipo de cuenta + email confirmado, botón "Cerrar
  sesión", nota "para eliminar contacta con el administrador".

---

## 2. Ojo humano — bugs, controles muertos, inconsistencias (fichero:línea)

### P1

**P1-A · El 404 dentro del área autenticada pierde TODO el shell.**
`app/not-found.tsx` es el único `not-found`. No hay `app/(app)/not-found.tsx`, así
que una ruta mala estando logueado (verificado en vivo con
`/ruta-que-no-existe-xyz`) renderiza una card huérfana **sin sidebar ni header** —
el coach queda sin navegación salvo el botón "Volver al inicio". Además el prompt
pedía `/ajustes`, que no existe y cae justo en este 404 pelado.
→ Añadir `app/(app)/not-found.tsx` que herede el shell.
Ref: `.qa-shots/ui-05-notfound.png`.

**P1-B · Signo del "ahorro" incoherente entre la KPI y la tabla (mismo dato).**
En la KPI "Ahorro" el trailing se pinta con `formatPct(savingPct)` → **`+52.1%`**
(`usage/page.tsx:98-101`, `390`), en verde con `TrendingDown`. En la fila de la
tabla de desglose, el MISMO ahorro sale como **`−52.1%`** (`deltaPct`,
`usage-breakdown-table.tsx:63-68`, signo invertido a propósito). El coach ve el
mismo porcentaje con signo opuesto en dos sitios de la misma pantalla.
Además, un "**+**" sobre una cifra de *ahorro* se lee como "gasto de más" para el
ojo no entrenado (el "+" convencional = incremento). Elegir UNA convención (p.ej.
ahorro sin signo o con "−" de "cuesta menos") y aplicarla a KPI y tabla.
Ref: `.qa-shots/ui-05-usage-30d.png`.
(La lógica del ahorro en sí es CORRECTA: `saving = Sonnet_hipotético − real`,
`isSaving = saving>0` → GPT-5 más barato; labels y tono coherentes.)

**P1-C · Editar el perfil como cuenta de atleta "guarda" sin guardar.**
`updateProfile` (`settings/actions.ts:39-42`) hace `UPDATE profiles ... eq(id)`.
Según el propio layout, los atletas **no tienen fila en `profiles`**
(`app/(app)/layout.tsx:36-47`). Un UPDATE que matchea 0 filas no da error en
supabase → devuelve `ok:true` y muestra el toast "Perfil actualizado" sin haber
persistido nada. Mismo patrón en `updateVoiceProvider`. El banner ámbar avisa de
que "las acciones de coach no funcionarán", pero aquí el feedback es un falso
éxito. → comprobar filas afectadas o gate por rol.

### P2

**P2-A · "Cerrar sesión" duplicado en 3 sitios con el mismo hack de form.**
`sidebar-user.tsx:31`, `command-palette.tsx:189`, `account-card.tsx:22` repiten
el patrón de crear un `<form>` POST a `/logout` e inyectarlo en el body. Extraer a
un helper/componente único.

**P2-B · Nombre del modelo de comparación hardcodeado en la leyenda del chart.**
`usage-daily-chart.tsx:101` escribe literalmente "Hipotético Sonnet 4.7" mientras
el resto de la página usa `modelLabel(COMPARISON_MODEL)`
(`pricing.ts` → `anthropic/claude-sonnet-4-7`). Si mañana cambia el
`COMPARISON_MODEL`, la leyenda del gráfico mentirá. Pasar el label por prop.

**P2-C · Command palette no cubre toda la navegación real.**
`command-palette.tsx:53-64` lista 6 destinos (Inicio, Atletas, Biblioteca,
Periodización, Chat IA, Ajustes). Faltan **Mensajes, Base de Conocimiento,
Metodologías, Agentes y Consumo IA** — items que sí están en el sidebar. La paleta
es "el atajo de todo" y hoy no llega a la mitad de las secciones.

**P2-D · Skeleton de `/settings` con ancho distinto al de la página → flash de
salto.** `settings/loading.tsx:5` usa `max-w-screen-2xl` mientras la página real
es `max-w-3xl` (`settings/page.tsx:43`). Al cargar, el skeleton ocupa todo el
ancho y luego el contenido "salta" a una columna estrecha. Igualar a `max-w-3xl`.

**P2-E · Controles muertos por diseño (esperado, pero apuntar).** Los 2 switches
"Próximamente" de Preferencias (`preferences-card.tsx:85`, `103`) están
permanentemente `disabled`. Es intencional, pero un placeholder inerte en la
pantalla de ajustes envejece mal si "Próximamente" se eterniza.

**P2-F · El chart diario no es accesible ni tiene ejes de valor.**
`usage-daily-chart.tsx` es puramente `div` + `title` (tooltip solo hover, no
teclado, no lectores de pantalla), sin eje Y ni etiquetas de valor: no se puede
leer "cuánto" sin pasar el ratón. Sin alternativa en texto/tabla para SR.

### P3

**P3-A · `error.tsx` es un GlobalError sin `<html>/<body>`.**
`app/error.tsx` está declarado como `GlobalError` (nombre) pero no renderiza
`<html><body>` como exige un `global-error.tsx` de Next. Como está en la raíz como
`error.tsx` (boundary normal), funciona; conviene verificar que no se esperaba que
fuese el global-error (el fallback de layout roto no lo cubriría).

**P3-B · Indicador flotante "N" abajo-izquierda.** Visible en los pantallazos
(incluido el 404 y settings). Es el dev-indicator de Next/toolbar, no un control
de la app — inofensivo en prod, pero se cuela en las capturas de QA.

**P3-C · Email input disabled muestra el valor como placeholder tenue** en móvil
(`profile-form.tsx:63-71`): a 390px el email atenuado + `cursor-not-allowed` puede
leerse como "campo vacío/pendiente". Menor.

---

## 3. Diseño mejorable (coherencia, tema, tipografía, densidad, móvil)

- **Coherencia de signo/semántica en /usage (ver P1-B):** es el punto que más
  "canta" al ojo. Unificar la convención de ahorro es tanto UX como confianza en
  los números.
- **Sistema de color de estado:** verde/rojo se usan bien (emerald/rose con
  variantes dark en `usage-kpi-card.tsx:18-22` y la tabla). Coherente. El acento
  morado del tema se ve en botones activos y en la barra lateral (`border-l-accent`).
- **Tipografía:** los `h1` de página son homogéneos (`text-2xl font-semibold
  tracking-tight`). Bien. Números en `font-mono tabular-nums` en toda la sección de
  usage — consistente y legible.
- **Densidad /usage:** 4 cards apiladas + KPIs es correcto en desktop; en móvil se
  vuelve una columna muy larga (las tablas hacen `overflow-x-auto`, que a 390px
  obliga a scroll horizontal dentro de cada tabla — aceptable pero denso). El chart
  diario a 390px queda con barras muy finas.
- **Tema claro:** el toggle existe en 2 sitios (header dropdown + botones de
  Preferencias) y el default es oscuro. No se auditó el claro a fondo aquí, pero el
  sistema usa tokens (`bg-background`, `text-muted-foreground`) que deberían
  adaptarse; conviene una pasada dedicada al tema claro en /usage (verdes/rojos
  emerald/rose ya traen variante light).
- **Móvil (390px):** el shell aguanta sin overflow global en las 3 pantallas; el
  sidebar-sheet funciona. La página de settings se ve limpia. El único roce es el
  scroll horizontal DENTRO de las tablas de usage.
- **Command palette:** buen patrón (contenido primero, sin tildes), pero
  incompleta en navegación (P2-C). Añadir los 5 destinos que faltan la haría el
  atajo canónico que pretende ser.

---

## 4. Prioridad (resumen accionable)

| ID | Sev | Qué | Dónde |
|---|---|---|---|
| P1-A | P1 | 404 dentro de `(app)` sin shell | falta `app/(app)/not-found.tsx` |
| P1-B | P1 | Signo del ahorro `+52.1%` (KPI) vs `−52.1%` (tabla) | `usage/page.tsx:98`, `usage-breakdown-table.tsx:63` |
| P1-C | P1 | Guardar perfil como atleta = falso éxito | `settings/actions.ts:39` |
| P2-A | P2 | Logout duplicado ×3 (hack de form) | `sidebar-user.tsx:31`, `command-palette.tsx:189`, `account-card.tsx:22` |
| P2-B | P2 | Label "Sonnet 4.7" hardcodeado en el chart | `usage-daily-chart.tsx:101` |
| P2-C | P2 | Palette no cubre Mensajes/Knowledge/Metod./Agentes/Usage | `command-palette.tsx:53` |
| P2-D | P2 | Skeleton de settings con ancho ≠ página (flash) | `settings/loading.tsx:5` |
| P2-E | P2 | 2 switches "Próximamente" muertos | `preferences-card.tsx:85,103` |
| P2-F | P2 | Chart diario sin a11y ni eje de valor | `usage-daily-chart.tsx` |
| P3-A | P3 | `error.tsx` GlobalError sin `<html>/<body>` | `app/error.tsx` |
| P3-B | P3 | Indicador "N" dev en capturas | (dev tools) |
| P3-C | P3 | Email disabled parece vacío en móvil | `profile-form.tsx:63` |

**Veredicto:** el transversal está sólido y no crashea; la navegación, el shell y
los estados (loading/vacío/error/404) existen y son coherentes. Los tres P1 son
acotados y de bajo esfuerzo. El que más importa por confianza es **P1-B** (el mismo
número con signo opuesto en la misma pantalla) y por robustez **P1-A** (404 sin
chrome dentro del área logueada).
