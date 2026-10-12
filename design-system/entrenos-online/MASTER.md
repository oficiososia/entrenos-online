# Entrenos Online — Design System (MASTER)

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

Sobre los CSS vars de shadcn, añadimos **colores de dominio**. Los valores REALES
están en `app/globals.css` en `oklch()`; abajo se listan tal cual (con su
equivalente aproximado). **La marca es violeta-índigo (hue 286), no azul/slate.**

| Token | Light | Dark | Uso |
|---|---|---|---|
| `--background` | `oklch(1 0 0)` · `#FFFFFF` | `oklch(0.145 0 0)` · `#0A0A0A` | Fondo general |
| `--foreground` | `oklch(0.145 0 0)` · `#0A0A0A` | `oklch(0.985 0 0)` · `#FAFAFA` | Texto principal |
| `--muted-foreground` | `oklch(0.556 0 0)` (gris) | `oklch(0.708 0 0)` (gris) | Texto secundario |
| `--border` | `oklch(0.922 0 0)` | `oklch(1 0 0 / 18%)` | Separadores |
| `--card` | `oklch(1 0 0)` · `#FFFFFF` | `oklch(0.25 0 0)` · `#222222` | Cards y paneles |
| `--primary` / `--brand` | `oklch(0.53 0.15 286)` · violeta-índigo | `oklch(0.66 0.16 286)` · violeta-índigo | Botones primarios, acento de marca/IA |
| `--accent` | `oklch(0.945 0.014 286)` (levante de fondo, hue de marca, chroma mínima) | `oklch(0.32 0.035 286)` (superficie de hover/activo) | **Superficie** de hover/activo — NO es tinta de primer plano. Para tinta de marca usa `--primary` / `text-primary` |
| `--ring` | `oklch(0.53 0.15 286)` (= primary) | `oklch(0.66 0.16 286)` (= primary) | Foco |
| `--destructive` | `oklch(0.577 0.245 27.325)` · `#DC2626` | `oklch(0.704 0.191 22.216)` · `#EF4444` | Eliminar / errores |

> **`--brand` = alias de `--primary`.** Las utilidades `bg-brand` / `text-brand` / `border-brand` / `ring-brand` (tarjetas del copiloto, sugerencia de metodología) rinden el violeta-índigo de marca. Darle un hue propio sería una decisión de diseño pendiente.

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

Ya instalado: **Geist Sans** + **Geist Mono**.

| Uso | Familia | Tamaño | Peso | Notas |
|---|---|---|---|---|
| Display | Geist Sans | 24-28px | 600 | h1, títulos de pantalla |
| Section header | Geist Sans | 16-18px | 600 | h2 |
| Body | Geist Sans | 14px | 400 | default |
| Compact body | Geist Sans | 13px | 400 | tablas densas |
| Label/meta | Geist Sans | 12px | 500 | uppercase tracking-wider para tags |
| Workout notation | Geist Mono | 13px | 400 | `3x(5x50Z6 C/1’30)` se lee mejor mono |
| KPI big number | Geist Mono | 28-32px | 600 | tabular-nums |

- Line-height 1.5 body, 1.2 headings.
- `font-variant-numeric: tabular-nums` en TODOS los números (KPIs, tablas, paces).

## 5. Espaciado y radios

- Escala: `4 · 8 · 12 · 16 · 24 · 32 · 48` (Tailwind 1/2/3/4/6/8/12).
- Padding card: `12-16px`. Padding página: `24px` lateral, `16px` arriba/abajo.
- Radius base `8px`. Botones `6px`, cards `8px`, inputs `6px`, badges `999px`.

## 6. Interacción

| Elemento | Comportamiento |
|---|---|
| Filas de tabla | Hover `bg-muted/40`, click → panel lateral (Sheet) |
| Cards clickables | `cursor-pointer` + hover `bg-muted/30` + acento de borde |
| Botones | `transition-colors duration-150` |
| Focus | Ring 3px `ring-ring/50` (Nova preset cubre esto) |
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

- **Lucide** (ya instalado). Tamaño base `16px` (inline) y `20px` (botones grandes).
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
