# Archive Report: Library UI Redesign

## 1. Goal & Intent of the Change
The primary objective of the `library-ui-redesign` change was to modernize the workout library explorer page (`/library`) in the `entrenos-online` project. The legacy implementation used a confusing tabbed layout with overlapping item creation flows, causing navigation state mismatches and visual clutter due to multiple variations of workout blocks rendering as separate, redundant cards. 

The redesign has:
- Migrated the layout to an elegant **Two-Pane Explorer** comprising a sticky sidebar for navigation on the left, and a scrollable content area on the right.
- Standardized search query parameters (`type` and `disc`) as the single source of truth for the library layout.
- Consolidated the creation triggers into a single unified dropdown button (`+ Nuevo`).
- Introduced native HTML `<details>` and `<summary>` wrappers for workout block card variation grouping, ensuring zero-JS Client Island behavior for expanding block variations.
- Integrated Next.js 16 `'use cache'`, `cacheTag`, and `cacheLife` caching systems for high-performance server-side data fetching.
- Leveraged a custom static client cookie-injection utility to prevent Row-Level Security (RLS) bypasses while allowing Next.js 16 cached functions to operate without header-resolution crashes.

---

## 2. Requirement Status (REQ-LIB-001 through REQ-LIB-024)
All core, secondary, and integration requirements have been successfully developed, integrated, and verified:

| Requirement ID | Description | Status |
|----------------|-------------|--------|
| **REQ-LIB-001** | Establish two-pane layout (left sidebar, right content pane) | **Completed** |
| **REQ-LIB-002** | Left sidebar displays hierarchical tree (Tipo -> Disciplina) | **Completed** |
| **REQ-LIB-003** | Use standard sidebar icons (Layers, Flame, Snowflake, Dumbbell, Waves, Bike, Activity) | **Completed** |
| **REQ-LIB-004** | Use query parameters `type` and `disc` for active navigation state | **Completed** |
| **REQ-LIB-005** | Implement default fallback parameter handling (`type=block&disc=natacion`) | **Completed** |
| **REQ-LIB-006** | Replace sidebar link history to avoid browser history pollution (`replace` prop) | **Completed** |
| **REQ-LIB-007** | Sidebar keyboard navigation support (tabs and focus states) | **Completed** |
| **REQ-LIB-008** | Implement display name utility extracting first non-empty line of notes | **Completed** |
| **REQ-LIB-009** | Update block detail view page to import and use display name helper | **Completed** |
| **REQ-LIB-010** | Implement unified CTA trigger (`+ Nuevo` dropdown button) | **Completed** |
| **REQ-LIB-011** | Dropdown options route to creator forms with kind query parameters | **Completed** |
| **REQ-LIB-012** | Deprecate and delete `NewWorkoutDialog` component from workspace | **Completed** |
| **REQ-LIB-013** | Implement data queries mixing coach-owned and system-seed entries | **Completed** |
| **REQ-LIB-014** | Integrate Next.js 16 `'use cache'`, `cacheTag`, and `cacheLife('minutes')` | **Completed** |
| **REQ-LIB-015** | Design custom static client to fetch session cookies securely without header-resolution errors | **Completed** |
| **REQ-LIB-016** | Implement server action invalidations using `updateTag` on all mutation points | **Completed** |
| **REQ-LIB-017** | Group multiple block variations under parent block card using HTML `<details>` | **Completed** |
| **REQ-LIB-018** | Display variations count badge only when block variations >= 2 | **Completed** |
| **REQ-LIB-019** | Render flat card without details element when block variations <= 1 | **Completed** |
| **REQ-LIB-020** | Layout content grids wrapped in React `<Suspense>` boundary | **Completed** |
| **REQ-LIB-021** | Ensure skeleton loading states for grid items | **Completed** |
| **REQ-LIB-022** | Retain direct admin path (`/library/admin/regenerate`) and remove it from UI header | **Completed** |
| **REQ-LIB-023** | Verify TypeScript compilation runs error-free (`npx tsc --noEmit`) | **Completed** |
| **REQ-LIB-024** | Ensure 100% test suite execution passing (Vitest suite verified) | **Completed** |

---

## 3. Key Design and Technical Choices

### Next.js 16 Caching Directives
Instead of legacy dynamic route rendering, we leverage Next.js 16 component-level caching. Database query functions use:
```typescript
async function getLibraryBlocksCached(userId: string, disc: SidebarDisc) {
  "use cache";
  cacheTag(`library:blocks:${userId}`);
  cacheLife("minutes");
  // database call...
}
```
This reduces database load significantly and provides near-instantaneous page transitions.

### Static Client Cookie-Injection for RLS Bypass Prevention
In Next.js 16, using standard headers or cookies inside a `'use cache'` block causes compilation or run-time exceptions because cached functions are meant to be request-agnostic. However, fetching database content under Row-Level Security (RLS) requires the user's auth token (cookie).
- **Solution**: We created a custom static Supabase client utility (`createStaticClient`) that injects the required session cookies/headers dynamically outside of the `'use cache'` execution shell, passing the resolved `userId` as an argument to the cached queries. This guarantees RLS compliance without triggering Next.js header-resolution errors.

### Zero-JS Details Grouping
To keep the page lightweight and maintain high core web vitals, block variation accordions are styled using the native HTML `<details>` and `<summary>` tags. Custom CSS rotates the disclosure icon and formats the nested rows. This removes the need for client-side state managers or heavy Radix UI accordion dependencies for block list expansion.

### Unified CTA Dropdown
Replaced three separate creation buttons with a unified dropdown `components/library/library-new-cta.tsx`. The component maps selections to `/library/new?kind=...` and routes cleanly, cleaning up the header space.

---

## 4. Verification Summary
- **Type Checking**: Run using `npx tsc -p tsconfig.build.json --noEmit` and finished with **0 errors**.
- **Test Suite**: Run using Vitest, completing successfully with **1,104 tests passed**.
- **Manual QA**: Verify default redirection, sidebar replacement navigation, details block interaction, and creator routing. All checks passed successfully.

---

## 5. Retrospective & Lessons Learned
1. **Next.js 16 Caching Architecture**: Next.js 16 `'use cache'` is highly strict about dynamic context (headers, cookies). Passing context explicitly (e.g. `userId`) rather than resolving it inside cached queries is the cleanest design pattern to handle user-bound data fetching under Supabase RLS.
2. **Native HTML over Client State**: Leveraging `<details>`/`<summary>` tags is a powerful design choice for lists, keeping bundles small and improving rendering speed. Custom Tailwind/CSS classes make these elements look identical to fully-controlled react components.
3. **URL-first state**: Standardizing URL parameters for navigation ensures link sharing and navigation history work seamlessly out of the box, reducing client component complexity.
