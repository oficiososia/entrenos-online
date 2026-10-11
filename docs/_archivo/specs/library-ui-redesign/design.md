# Design Specification: Library UI Redesign

## Domain: `library/ui`
## Change Name: `library-ui-redesign`
## Document Version: 1.0.0

> ⚠️ **DOCUMENTO HISTÓRICO — la navegación que diseña ya NO es la de la app.**
> Comprobado fichero a fichero el 2026-08-18. Quien lo lea como descripción del
> presente construirá lo contrario de lo que hay. Lo que ha cambiado:
>
> | Lo que dice este doc | Lo que hay hoy |
> |---|---|
> | Barra lateral `<LibrarySidebar>` (§2, §7.4, y el listado de código de `library-sidebar.tsx`) | **No existe.** `components/library/library-sidebar.tsx` se borró en `f7dc5c6`. La navegación es horizontal: `app/(app)/library/layout.tsx` monta `components/library/library-topbar.tsx` |
> | Pestaña «Sesiones sueltas» | Se llama «Sesiones» (`library-topbar.tsx:36`) |
> | `SidebarTipo = block \| warmup \| cooldown \| session` | Hay una quinta, `transition` (`lib/library/types.ts:148-153`) |
> | `SidebarDisc` con 3 disciplinas | Hay 4: se añadió `gimnasio` (`lib/library/types.ts:165`) |
> | «Sesión» va a `/library/new?kind=full_session` | Va a `/sessions/new`, sin `kind` (`components/library/library-new-cta.tsx:43`) |
> | `WorkoutBlockCard` / `components/library/workout-block-card.tsx` (§7.5) | **No existe.** Con `type=block` se pinta `CatalogMap` (`app/(app)/library/page.tsx:83`, `:221-224`); la hoja de 400 casillas pide `&vista=hoja` |
>
> Y hay superficie de hoy que este doc no menciona porque es posterior:
> `/library/celda/[disc]/[zone]/[obj]`, `/library/piezas/[sessionId]`,
> `/library/reparto`, y `components/library/catalog-map.tsx`.
>
> **Sigue siendo cierto** (comprobado): el fallback `type=block&disc=natacion`
> (`lib/library/queries.ts:72`, `:90`), `extractDisplayName`
> (`lib/library/display-name.ts:12`), `parseLibraryNav` (`queries.ts:90`) y el
> uso de `'use cache'` + `cacheTag` + `cacheLife`.

---

## 1. Executive Summary

This design specification details the migration of the current `/library` page to a **Two-Pane Explorer** layout. The redesign addresses major usability paint points:
- Renaming confusing tab names like "Principal" and "Bloques propios".
- Restructuring navigation into a left-side hierarchical sticky sidebar (Tipo → Disciplina).
- Unifying three overlapping creation buttons into a single `+Nuevo ▼` dropdown menu.
- Eliminating the legacy `NewWorkoutDialog` in favor of the modern `createPiece` action.
- Grouping multiple variations of a workout block under its parent block card, eliminating card clutter.
- Showing human-readable titles on all cards instead of raw `notes` text.
- Standardizing search parameters (`type` and `disc`) as the single source of truth for navigation state.
- Integrating with Next.js 16 `'use cache'`, `cacheTag`, and `cacheLife` caching systems.

---

## 2. Architectural Overview

The page `/library/page.tsx` will remain an **async Server Component** that handles the layout shell, reads the URL query parameters from its `searchParams` prop, fetches data from the database, and hydrates the client islands.

### Two-Pane Layout
The page layout consists of:
1. **Left Sticky Sidebar (`<LibrarySidebar>`)**: A server component displaying the navigation tree.
2. **Right Scrollable Content Panel**: A section wrapping the main heading, the unified CTA dropdown, and the matching item grids. Grids will be lazily loaded via `<Suspense>` to stream results.

```mermaid
graph TD
  Page["app/(app)/library/page.tsx (Server Component)"] --> Sidebar["components/library/library-sidebar.tsx (Server Component)"]
  Page --> MainPanel["Content Panel (Server Component)"]
  MainPanel --> Header["Header (Title + Admin Badge)"]
  MainPanel --> CTA["components/library/library-new-cta.tsx (Client Component)"]
  MainPanel --> SuspenseZone["React.Suspense (Loading Skeleton)"]
  SuspenseZone --> Grid["Content Grid (Server Component)"]
  Grid --> BlockGrid["LibraryBlockGrid (For type=block)"]
  Grid --> SessionGrid["LibrarySessionsGrid (For type=session)"]
  Grid --> TemplateGrid["LibraryTemplatesGrid (For type=warmup/cooldown)"]
```

---

## 3. URL and Navigation Contract

The URL query parameters act as the single source of truth for the active library section.

### Parameters
- **`type`**: The kind of workout library content.
  - Value mappings: `"block"` (Bloques), `"warmup"` (Calentamientos), `"cooldown"` (Cooldowns), `"session"` (Sesiones sueltas).
- **`disc`**: The sports discipline.
  - Value mappings: `"natacion"`, `"ciclismo"`, `"carrera"`.

### Navigation Rules
- **Default State**: If `type` or `disc` are missing, invalid, or unrecognized, the URL falls back to `type=block` and `disc=natacion`.
- **Replacing State**: Sidebar links must use Next.js `replace` attribute on `<Link>` elements. This prevents browser history pollution when clicking between items in the sidebar.
- **State Parsing Helper**: A helper `parseLibraryNav(searchParams)` will map searchParams to standard TypeScript types.

---

## 4. Data Fetching and Caching Strategy

The data querying is split by the selected `type`. The queries will run on the server side and mix coach-owned entries and system catalog/seed entries in a single list.

### 4.1. Bloques (`type=block`)
- **Table**: `workout_blocks` joined with `workouts` (variations) and `disciplines`.
- **Query Logic**:
  - Filter `workout_blocks` by the selected discipline code (`disciplines.code = disc`).
  - Retrieve entries matching `owner_user_id IS NULL` (system seed) OR `owner_user_id = auth.uid()` (coach-owned).
  - Embed related `workouts (id, description, variation_index)` to group variations.
  - Sort blocks by `id DESC` (newer first).
- **Cache Directives**:
  - Directives: `'use cache'`
  - Tag: `library:blocks:${userId}`
  - Lifetime: `cacheLife('minutes')`

### 4.2. Calentamientos / Cooldowns (`type=warmup` | `type=cooldown`)
- **Table**: `session_segments` joined with `workout_sessions` and `disciplines`.
- **Query Logic**:
  - Filter segments by `segment_kind = warmup | cooldown`.
  - Filter sessions where `owner_user_id IS NULL` OR `owner_user_id = auth.uid()`.
  - Filter by discipline code.
- **Cache Directives**:
  - Directives: `'use cache'`
  - Tag: `library:templates:${userId}`
  - Lifetime: `cacheLife('minutes')`

### 4.3. Sesiones sueltas (`type=session`)
- **Table**: `workout_sessions` where `kind = 'session'` and `piece_kind IS NULL`.
- **Query Logic**:
  - Filter where `owner_user_id IS NULL` OR `owner_user_id = auth.uid()`.
  - Filter by discipline code.
- **Cache Directives**:
  - Directives: `'use cache'`
  - Tag: `library:sessions:${userId}`
  - Lifetime: `cacheLife('minutes')`

### 4.4. Cache Invalidation
Whenever a new piece (block, warmup, cooldown, or session) is created or modified (via server actions like `createPiece`), the caches must be invalidated using `updateTag` (for Server Actions) or `revalidateTag` (for generic execution):
```typescript
import { updateTag } from "next/cache"; // In Server Actions
// or revalidateTag in Route Handlers
```

---

## 5. Detailed Component Specifications

### 5.1. `LibrarySidebar`
- **Location**: `components/library/library-sidebar.tsx`
- **Type**: Server Component
- **Props**:
  - `activeType: string`
  - `activeDisc: string`
- **Structure**:
  - A `<nav>` block with container class styling.
  - 4 parent item groupings:
    - **Bloques** (Icon: `Layers`)
    - **Calentamientos** (Icon: `Flame`)
    - **Cooldowns** (Icon: `Snowflake`)
    - **Sesiones sueltas** (Icon: `Dumbbell`)
  - Each parent item expands list containing 3 children sub-items:
    - **Natación** (Icon: `Waves`)
    - **Bici** (Icon: `Bike`)
    - **Carrera** (Icon: `Activity` or `Footprints`)
  - Active node matched via `type` and `disc`. Renders with:
    - Background utility styling (e.g. `bg-primary/10 text-primary font-semibold`).
    - `aria-current="page"` for accessibility.
  - Links: `<Link href={`/library?type=${t}&disc=${d}`} replace className="...">`

### 5.2. `LibraryNewCta`
- **Location**: `components/library/library-new-cta.tsx`
- **Type**: Client Component (Client Island)
- **Structure**:
  - Uses shadcn/ui DropdownMenu.
  - Trigger Button: `+ Nuevo` (with a chevron icon). Styling: `bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-4 py-2 font-medium flex items-center gap-1.5`.
  - Dropdown options:
    - **Bloque**: Navigates to `/library/new?kind=main_block`
    - **Calentamiento**: Navigates to `/library/new?kind=warmup`
    - **Cooldown**: Navigates to `/library/new?kind=cooldown`
    - **Sesión**: Navigates to `/library/new?kind=full_session`

### 5.3. Block Grouping and Card (`OwnBlockCard` / `WorkoutBlockCard`)
- **Location**: `components/library/workout-block-card.tsx`
- **Type**: Client Component (for interactive toggle) or Server component with native HTML `<details>`. Using `<details class="group">` is preferred to minimize client JS.
- **Properties**:
  - Display Name: Extracted via `extractDisplayName(notes, "Bloque sin nombre")`.
  - Description: Displays structural overview (total duration, volume) and the first few lines of non-title notes.
  - **Variations count badge**:
    - If `workouts` array length $\ge 2$, render a badge: `N variaciones` (e.g. `bg-secondary text-secondary-foreground`).
    - If $0$ or $1$ variations, **do not** render any badge.
  - **Expandable variation list**:
    - Inside `<details>` block:
      - `<summary>` renders the parent block card.
      - Body contains a vertical list of variation sub-rows.
      - Each variation sub-row shows:
        - `variation_index` (e.g. `V1`, `V2`).
        - Variation description.
        - A small link to edit or view the details page (`/library/blocks/[blockId]`).

---

## 6. Implementation File Plan

```
entrenos-online/
├── lib/
│   └── library/
│       ├── display-name.ts       <-- NEW: extractDisplayName helper
│       ├── types.ts              <-- MODIFIED: Add nav types & parameters
│       └── queries.ts            <-- MODIFIED: Add parseLibraryNav, blocks fetching
├── components/
│   └── library/
│       ├── library-sidebar.tsx   <-- NEW: Sidebar tree component
│       ├── library-new-cta.tsx   <-- NEW: Unified create dropdown
│       ├── workout-block-card.tsx <-- NEW: Grouped block card component
│       └── new-workout-dialog.tsx <-- DEPRECATED: Move to _deprecated/ or remove
├── app/
│   └── (app)/
│       └── library/
│           ├── page.tsx          <-- MODIFIED: Two-pane layout, wire sidebar & CTA
│           └── blocks/
│               └── [blockId]/
│                   └── page.tsx  <-- MODIFIED: Use extracted extractDisplayName
```

---

## 7. Implementation Details and Code Skeletons

### 7.1. `lib/library/display-name.ts`
```typescript
/**
 * Extracts a display name from the notes field.
 * The first line of notes is treated as the name if present.
 */
export function extractDisplayName(notes: string | null, fallback: string): string {
  if (!notes) return fallback;
  const firstLine = notes.split("\n")[0]?.trim();
  return firstLine && firstLine.length > 0 ? firstLine : fallback;
}
```

### 7.2. `lib/library/types.ts`
```typescript
// Add new type definitions
export type SidebarTipo = "block" | "warmup" | "cooldown" | "session";
export type SidebarDisc = "natacion" | "ciclismo" | "carrera";

export interface LibraryNav {
  type: SidebarTipo;
  disc: SidebarDisc;
}
```

### 7.3. `lib/library/queries.ts`
```typescript
import { createClient } from "@/lib/supabase/server";
import { SidebarTipo, SidebarDisc, LibraryNav } from "./types";

export const DEFAULT_TIPO: SidebarTipo = "block";
export const DEFAULT_DISC: SidebarDisc = "natacion";

export function parseLibraryNav(
  raw: Record<string, string | string[] | undefined>
): LibraryNav {
  const get = (key: string): string => {
    const v = raw[key];
    if (Array.isArray(v)) return v[0] ?? "";
    return v ?? "";
  };

  const typeVal = get("type");
  const discVal = get("disc");

  const validTypes: SidebarTipo[] = ["block", "warmup", "cooldown", "session"];
  const validDiscs: SidebarDisc[] = ["natacion", "ciclismo", "carrera"];

  const type = validTypes.includes(typeVal as SidebarTipo)
    ? (typeVal as SidebarTipo)
    : DEFAULT_TIPO;

  const disc = validDiscs.includes(discVal as SidebarDisc)
    ? (discVal as SidebarDisc)
    : DEFAULT_DISC;

  return { type, disc };
}

// Fetch blocks mixing coach own and system seed
export async function getLibraryBlocks(userId: string, disc: SidebarDisc) {
  // Convert Spanish discipline code to ID or fetch using inner join on code
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("workout_blocks")
    .select(`
      id,
      notes,
      structure,
      target_duration_seconds,
      target_volume_meters,
      discipline_id,
      disciplines!inner(code, name),
      owner_user_id,
      workouts(id, description, variation_index)
    `)
    .or(`owner_user_id.is.null,owner_user_id.eq.${userId}`)
    .eq("disciplines.code", disc)
    .order("id", { ascending: false });

  if (error) {
    console.error("[getLibraryBlocks] error:", error);
    return [];
  }

  return data ?? [];
}
```

### 7.4. `components/library/library-sidebar.tsx`
```typescript
import * as React from "react";
import Link from "next/link";
import { Layers, Flame, Snowflake, Dumbbell, Waves, Bike, Activity } from "lucide-react";
import { SidebarTipo, SidebarDisc } from "@/lib/library/types";

interface SidebarNode {
  type: SidebarTipo;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SIDEBAR_NODES: SidebarNode[] = [
  { type: "block", label: "Bloques", icon: Layers },
  { type: "warmup", label: "Calentamientos", icon: Flame },
  { type: "cooldown", label: "Cooldowns", icon: Snowflake },
  { type: "session", label: "Sesiones sueltas", icon: Dumbbell },
];

const DISCIPLINES: { code: SidebarDisc; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { code: "natacion", label: "Natación", icon: Waves },
  { code: "ciclismo", label: "Bici", icon: Bike },
  { code: "carrera", label: "Carrera", icon: Activity },
];

interface LibrarySidebarProps {
  activeType: SidebarTipo;
  activeDisc: SidebarDisc;
}

export function LibrarySidebar({ activeType, activeDisc }: LibrarySidebarProps) {
  return (
    <nav className="w-64 border-r pr-4 flex flex-col gap-6" data-testid="library-sidebar">
      <div className="px-3 py-2">
        <h2 className="mb-4 px-4 text-lg font-semibold tracking-tight">Biblioteca</h2>
        <div className="space-y-4">
          {SIDEBAR_NODES.map((node) => {
            const Icon = node.icon;
            const isTypeActive = activeType === node.type;
            
            return (
              <div key={node.type} className="space-y-1">
                <div className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium text-muted-foreground">
                  <Icon className="h-4 w-4" />
                  <span>{node.label}</span>
                </div>
                <div className="pl-6 space-y-1">
                  {DISCIPLINES.map((disc) => {
                    const DiscIcon = disc.icon;
                    const isActive = isTypeActive && activeDisc === disc.code;
                    return (
                      <Link
                        key={disc.code}
                        href={`/library?type=${node.type}&disc=${disc.code}`}
                        replace
                        aria-current={isActive ? "page" : undefined}
                        className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors ${
                          isActive
                            ? "bg-primary text-primary-foreground font-medium"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        <DiscIcon className="h-3.5 w-3.5" />
                        <span>{disc.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
```

### 7.5. `components/library/library-new-cta.tsx`
```typescript
"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

export function LibraryNewCta() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="flex items-center gap-1.5">
          <Plus className="h-4 w-4" />
          <span>Nuevo</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem asChild>
          <Link href="/library/new?kind=main_block">Bloque</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/library/new?kind=warmup">Calentamiento</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/library/new?kind=cooldown">Cooldown</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/library/new?kind=full_session">Sesión</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
```

### 7.6. `components/library/workout-block-card.tsx`
```typescript
import * as React from "react";
import Link from "next/link";
import { extractDisplayName } from "@/lib/library/display-name";
import { Badge } from "@/components/ui/badge";
import { formatDuration, formatVolume } from "@/lib/format";
import { Clock, Ruler, ChevronRight, Eye } from "lucide-react";

interface VariationRow {
  id: number;
  description: string;
  variation_index: number;
}

interface WorkoutBlockCardProps {
  block: {
    id: number;
    notes: string | null;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
    workouts: VariationRow[];
  };
}

export function WorkoutBlockCard({ block }: WorkoutBlockCardProps) {
  const title = extractDisplayName(block.notes, `Bloque #${block.id}`);
  const variations = block.workouts ?? [];
  const hasMultipleVariations = variations.length >= 2;

  const cardContent = (
    <div className="border rounded-lg p-4 bg-card text-card-foreground shadow-sm hover:border-accent transition-colors flex flex-col gap-3">
      <div className="flex items-start justify-between gap-4">
        <h3 className="font-semibold text-base leading-none tracking-tight">{title}</h3>
        {hasMultipleVariations && (
          <Badge variant="secondary" className="shrink-0">
            {variations.length} variaciones
          </Badge>
        )}
      </div>
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        {block.target_duration_seconds && (
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {formatDuration(block.target_duration_seconds)}
          </span>
        )}
        {block.target_volume_meters && (
          <span className="flex items-center gap-1">
            <Ruler className="h-3 w-3" />
            {formatVolume(block.target_volume_meters)}
          </span>
        )}
      </div>
      <div className="flex justify-end pt-2 border-t text-xs">
        <Link
          href={`/library/blocks/${block.id}`}
          className="flex items-center gap-1 text-primary hover:underline"
        >
          <Eye className="h-3.5 w-3.5" />
          Ver detalle
        </Link>
      </div>
    </div>
  );

  if (!hasMultipleVariations) {
    return cardContent;
  }

  return (
    <details className="group [&_summary::-webkit-details-marker]:hidden border rounded-lg overflow-hidden bg-card shadow-sm">
      <summary className="flex items-center justify-between cursor-pointer list-none focus:outline-none">
        <div className="flex-1">
          {/* Card header acts as summary but without borders */}
          <div className="p-4 flex flex-col gap-3 hover:bg-muted/40 transition-colors">
            <div className="flex items-start justify-between gap-4">
              <h3 className="font-semibold text-base leading-none tracking-tight flex items-center gap-2">
                <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90 text-muted-foreground" />
                {title}
              </h3>
              <Badge variant="secondary" className="shrink-0">
                {variations.length} variaciones
              </Badge>
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground pl-6">
              {block.target_duration_seconds && (
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatDuration(block.target_duration_seconds)}
                </span>
              )}
              {block.target_volume_meters && (
                <span className="flex items-center gap-1">
                  <Ruler className="h-3 w-3" />
                  {formatVolume(block.target_volume_meters)}
                </span>
              )}
            </div>
          </div>
        </div>
      </summary>
      <div className="border-t bg-muted/20 px-4 py-3 space-y-2 text-sm">
        <div className="text-xs font-semibold text-muted-foreground mb-1">VARIACIONES</div>
        {variations.map((v) => (
          <div key={v.id} className="flex justify-between items-start gap-4 py-1.5 border-b last:border-b-0">
            <div className="flex flex-col gap-1">
              <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded w-max text-muted-foreground">
                Var {v.variation_index}
              </span>
              <p className="text-xs text-foreground/80">{v.description || "Sin descripción"}</p>
            </div>
          </div>
        ))}
        <div className="flex justify-end pt-2 text-xs">
          <Link
            href={`/library/blocks/${block.id}`}
            className="flex items-center gap-1 text-primary hover:underline"
          >
            <Eye className="h-3.5 w-3.5" />
            Gestionar variaciones
          </Link>
        </div>
      </div>
    </details>
  );
}
```

---

## 8. Verification and Tests Plan

### Automated Verification
Run compile check to confirm no TypeScript regressions:
```powershell
npx tsc --noEmit
```

### Manual Verification Scenarios
1. **Cold Navigation**: Open `/library` and verify navigation redirects or defaults to `type=block&disc=natacion`.
2. **Sidebar Clicks**: Select different combination nodes, verify query parameters change in URL, page does not fully reload, and grid updates correctly.
3. **Dropdown menu**: Click `+Nuevo ▼` and select different items, verifying correct path redirects with URL parameters.
4. **Card rendering**: Inspect card headers and verify they show friendly names extracted from `notes` first-line.
5. **Grouping**: Ensure blocks with $\ge 2$ variations display the disclosure arrow and list variations when clicked, and blocks with 1 variation display as a flat card without the chevron or variations count badge.
6. **Admin link**: Verify `/library/admin/regenerate` works as expected when typing URL directly but is no longer present in `/library` main header.
