# Nexo (app del entrenador) — Design System (MASTER)

> **LOGIC:** Cuando construyas una pantalla, primero comprueba `design-system/entrenos-online/pages/<page>.md`. Si existe, sus reglas **anulan** este archivo. Si no, aplica estas reglas globalmente.

---

## 1. Identidad

| | |
|---|---|
| **Producto** | Panel SaaS para entrenadores de triatlón |
| **Usuario** | Coach (alto conocimiento técnico, sesiones largas, principalmente escritorio) |
| **Tono** | Profesional, denso en datos, sin gimmicks. Sensación Linear / Notion / Vercel dashboard |
| **Densidad** | Alta. Mostrar mucha información sin agobiar |
| **Modo** | Soporte completo claro + oscuro, sistema operativo como default |

## 2. Patrón visual — Data-Dense Dashboard

Composición típica:

```
┌──────────────────────────────────────────────────────────────┐
│  Lateral      │  (sin barra superior: el título de la página │
│  (240px; 96px │   es lo primero)                             │
│  plegado)     │                                              │
│   · Buscar ⌘K │                                              │
│   · Inicio    │                                              │
│   · Atletas   │  Contenido (grid 12 cols, gap 8px)           │
│   · Biblioteca│   · KPI row                                  │
│   · Periodi.. │   · Filtros sticky                           │
│   · Chat IA   │   · Tabla/lista densa                        │
│   · Ajustes   │   · Panel lateral contextual (cuando aplica) │
│   · Tema      │                                              │
│   · Cuenta    │                                              │
└──────────────────────────────────────────────────────────────┘
```

Reglas:
- `--sidebar-width: 240px` · `--sidebar-rail-width: 6rem` (plegado a carril de
  iconos, con su nombre debajo) · `--mobile-bar-height: 3rem` (barrita móvil que
  abre el lateral; 0 en escritorio). No hay barra superior ni migas de pan: un
  título por página, y las pantallas de detalle llevan su «← Volver a …».
- `--grid-gap: 8px` · `--card-padding: 12px`
- `--table-row-height: 36px`
- Páginas a `max-w-screen-2xl` (`1536px`), evitar centrar contenido innecesariamente.

## 3. Paleta

**Sistema Nexo** (29-oct-2026), el mismo que la app del atleta: la guía y los
valores de origen están en `entrenos-atleta/docs/marca/HANDOFF.md`. Aquí van
puestos en los nombres de shadcn, sin renombrar ninguno; los valores reales
viven en `app/globals.css`. **La marca es la tinta (Noche), no un color.** El
latón es la firma: anillo de foco y diagonal del logo, NUNCA texto ni datos
(si tiene que ser texto, `--laton-ink`).

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--background` | `#F7F5F0` (Papel) | `#0B1018` | Fondo general |
| `--foreground` | `#121A26` (Noche) | `#F2EFE8` | Texto principal |
| `--card` / `--popover` | `#FFFFFF` | `#121A26` | Tarjetas y capas |
| `--muted` / `--secondary` | `#EFECE5` | `#1A2332` / `#222C3C` | Superficies |
| `--muted-foreground` | `#5B6270` | `#A3AAB6` | Texto secundario |
| `--accent` | `#ECE9E2` | `#222C3C` | Superficie de hover/activo, no tinta |
| `--border` | `#E2DED5` | `#2A3442` | Separadores |
| `--input` | `#CFCABF` | Papel al 35 % | Borde de control (3:1) |
| `--primary` / `--brand` | `#121A26` | `#F2EFE8` | Botón principal, marca |
| `--ring` / `--laton` | `#B08A4A` | `#C9A468` | Foco |
| `--destructive` | `oklch(0.577 0.245 27.325)` | `oklch(0.704 0.191 22.216)` | Eliminar / errores |

Zonas, disciplinas, fases, carga y agentes NO cambian con la marca: son datos.

**Colores de disciplina** (consistentes en chips, badges, charts, calendarios):

| Disciplina | Light | Dark | Tailwind | Icono Lucide |
|---|---|---|---|---|
| Natación | `#0891B2` | `#22D3EE` | `cyan-600` / `cyan-400` | `Waves` |
| Ciclismo | `#D97706` | `#FBBF24` | `amber-600` / `amber-400` | `Bike` |
| Carrera | `#16A34A` | `#4ADE80` | `green-600` / `green-400` | `Footprints` |

**Colores de zona** Z1→Z8 (gradación de intensidad):

| Zona | Color | Tailwind |
|---|---|---|
| Z1 | `#94A3B8` | slate-400 |
| Z2 | `#60A5FA` | blue-400 |
| Z3 | `#22D3EE` | cyan-400 |
| Z4 | `#34D399` | emerald-400 (umbral) |
| Z5 | `#FBBF24` | amber-400 |
| Z6 | `#FB923C` | orange-400 |
| Z7 | `#F87171` | red-400 |
| Z8 | `#E11D48` | rose-600 (anaeróbico) |

## 4. Tipografía

**Schibsted Grotesk** 400–700, local (`app/fonts/`), para todo. Las cifras de
datos y la notación de entrenos siguen en **Geist Mono**: en Schibsted el
`tabular-nums` da a los dos puntos y la coma el ancho de una cifra
(«1 : 08 /100m»), así que **nunca** `tabular-nums` sobre la fuente de texto.

| Uso | Tamaño | Peso | Tracking |
|---|---|---|---|
| Titular de pantalla (h1) | 28px | 700 | -0.025em |
| Titular de sección | 20-24px | 700 | -0.015 / -0.02em |
| Rótulo de grupo | 14px | 600 | — (sin mayúsculas) |
| Cuerpo | 14px | 400 | line-height 1.45-1.55 |
| Meta | 12px | 400-500 | — |
| Suelo | 11px | — | solo pestañas densas y ejes |

Campos de formulario a 16px en táctil (evita el zoom de iOS).

## 5. Espaciado y radios

- Escala: `4 · 8 · 12 · 16 · 20 · 24 · 32 · 48 · 64`.
- Radios: chip 4 · campo 6 · botón 8 · tarjeta 10 · hoja 20 (`--radius-sheet`) · píldora 999.
- Sin sombra en reposo (borde 1px). Capa (hojas, menús): `0 8px 24px rgb(18 26 38 / .12)`.
- Objetivo táctil 44px: el entrenador trabaja en iPad Pro 13".

## 6. Interacción

| Elemento | Comportamiento |
|---|---|
| Filas de tabla | Hover `bg-muted/40`, click → panel lateral (Sheet) |
| Cards clickables | `cursor-pointer` + hover `bg-muted/30` + acento de borde |
| Botones | `transition-colors duration-150` |
| Focus | Anillo de latón 2px, separado del control (`*:focus-visible` en globals.css) |
| Inputs con error | Borde `destructive`, ring `destructive/20`, mensaje debajo |
| Loading | Skeletons en tablas. Spinners pequeños SOLO en botones async |
| Toasts | `<Toaster richColors />` en root layout (Sonner) |
| Atajos | `⌘K` command palette (post-MVP). `n` nuevo. `g a` ir a atletas. |

Animaciones:
- 150-200ms para hover/colors, 200-300ms para Sheet/Dialog deslizantes.
- `prefers-reduced-motion: reduce` → mantener solo opacidad, sin transforms.

## 7. Componentes shadcn requeridos

Ya instalados: `button`, `card`, `input`, `label`.

Añadir en Fase 0:
`table`, `dialog`, `sheet`, `dropdown-menu`, `select`, `combobox`, `tabs`, `tooltip`, `badge`, `separator`, `skeleton`, `sonner`, `popover`, `command`, `form`, `textarea`, `switch`, `avatar`.

Custom (a construir en `components/domain/`):
- `<DisciplineBadge code="natacion|ciclismo|carrera" />`
- `<ZoneBadge code="Z1..Z8" />`
- `<LevelBadge n={1..10} />`
- `<WorkoutCard workout={...} />`
- `<MicrocycleGrid week={...} />` — grid L→D drop targets
- `<AthleteAvatar name={...} />`
- `<ChatMessage role="user|assistant" />`

## 8. Iconografía

- **Lucide**, trazo 1.75 por defecto (`LucideProvider` en `app/layout.tsx`). Tamaños 16 (chips), 20 y 24.
- Mapping fijo:
  - Disciplinas: `Waves`, `Bike`, `Footprints`
  - Acciones: `Plus`, `Search`, `Filter`, `MoreHorizontal`, `Trash2`, `Pencil`
  - Nav: `LayoutDashboard`, `Users`, `Library`, `CalendarRange`, `MessagesSquare`, `Settings`
- **NUNCA emojis como iconos**.

## 9. Accesibilidad (mandatory)

- Contraste 4.5:1 mínimo (3:1 para texto grande).
- Tab order = orden visual. Skip-link "Ir al contenido" en cada layout.
- Inputs con `<Label htmlFor=...>` real (no solo placeholder).
- Botones solo-icono → `aria-label`.
- Estados de error: `aria-invalid` + `aria-describedby`.
- Color nunca es el único indicador.

## 10. Anti-patterns (NO hacer)

- ❌ Iconos como emojis (🏊 🚴 🏃)
- ❌ Hover con `scale-105` que salta layout
- ❌ Colores hardcodeados `bg-blue-500` — usar tokens del tema
- ❌ Tablas hechas con divs grid — usar `<Table>` semántica
- ❌ Glass cards `bg-white/10` en modo claro (invisibles)
- ❌ `text-gray-400` para body en claro — slate-600 mínimo
- ❌ Spinners de página — preferir skeletons
- ❌ Modal anidado dentro de modal
- ❌ Centrado `max-w-3xl` — esta app es ancha
- ❌ `placeholder` como sustituto de label
- ❌ Saltarse las CSS vars (no `text-blue-500`; para tinta de marca `text-primary`, para superficie de hover `bg-accent`)

## 11. Pre-delivery checklist (por pantalla)

- [ ] Funciona en `375 · 768 · 1024 · 1440 · 1920px`
- [ ] Light + dark probados
- [ ] Sin layout shift en carga
- [ ] Skeletons en async (no spinners de página)
- [ ] Keyboard nav completo (tab, enter, esc, flechas en tablas)
- [ ] Estados: empty, loading, error, success
- [ ] Foco visible al tabular
- [ ] Todos los iconos con tooltip o aria-label
- [ ] Tablas semánticas (`<Table>`, etc.)
- [ ] Toasts para feedback de acciones

## 12. Stack confirmado

- Next.js 16 App Router (Turbopack) · React 19 · TypeScript
- Tailwind v4 + shadcn/ui preset **Nova** (base-ui + Lucide + Geist)
- Supabase (Postgres + Auth) — schema actual: `disciplines`, `zones`, `objectives`, `athlete_levels`, `level_thresholds`, `workout_blocks`, `workouts`
- Vercel AI Gateway (módulo IA, fase posterior)
- Hosting: Vercel
