# Estructura del proyecto — canon a mantener siempre

> Convención canónica de organización de `entrenos-online` (Next.js App Router +
> Supabase, app del coach de triatlón). **Mantener esta estructura siempre**;
> cualquier fichero nuevo va donde dice este documento. El plan de migración
> hacia ella (con la lista de movimientos por lotes) está en
> [`docs/refactor/code-structure-proposal.md`](./refactor/code-structure-proposal.md).

## Principio rector

**Organizar por DOMINIO de producto, no por tipo técnico.** Tres reglas duras:

1. **`app/` = solo routing.** Páginas finas; las server actions locales de una
   ruta viven junto a ella (`*-actions.ts`) pero **delegan** en `lib/`. Cero
   lógica de negocio en `app/` ni en componentes.
2. **`lib/` = la lógica, agrupada por dominio.** Dentro de cada dominio, la
   **lógica pura** (testeable sin DB/LLM) va **separada** de los ficheros
   `"use server"` (un `"use server"` exige que TODO export sea async → los
   helpers puros NO pueden vivir ahí). Tests colocados (`*.test.ts` al lado).
3. **`components/` espeja los dominios de `lib/`** + `ui/` (primitivos) +
   `layout/` (shell).

## Árbol canónico

```
app/
  (app)/<ruta>/        page.tsx + actions.ts (finas, delegan a lib/)
  (auth)/              login · register · logout
  api/                 chat · voice · ai   (endpoints, sin lógica de negocio)

lib/
  ai/                  ── EL COPILOTO / motor de IA ──
    swim/              generator · tools · agent-prompt · workout-split · assemblers
    bike/  run/        (futuros: MISMO contrato que swim/)   ← aquí entra multideporte
    planning/          week-planner · workout-matcher · agent-prompt · context · conversation
    library/           agent-prompt · context · conversation · write-tools · catalog-generators
    methodology/       context · prompt
    voice/             voice · voice.types
    shared/            model-config · pricing · agent-router · agent-tools · tools · sessions-helper
  knowledge/           ── RAG ──  search · chunker · ingest · embeddings · citation · slug
  library/             ── CATÁLOGO / PIEZAS ──  catalog-cell-core · families · lineage · queries · save-actions
  workouts/            ── MODELO DE DATO COMPARTIDO ──  structure · parser · progression · trainingpeaks-format · reparse-laps
  planning/            ── PERIODIZACIÓN ──  ctl · pmc · tss · zonas · event-windows
  periodization/  orchestrator/  methodologies/  athletes/  strava/  sessions/
  shared/ (raíz lib/)  auth · logger · rate-limit · utils · format · zones · schemas · supabase/ · database.types

components/
  copilot/             chat-thread · chat-message · swim-session-card · floating-copilot · citations
  library/             catalog-sheet · block-* · dictate-piece · copy-to-trainingpeaks · version-panel
  voice/  periodization/  athletes/  sessions/  strava/  settings/  dashboard/
  ui/                  primitivos (wrappers de Base UI)
  layout/              sidebar · header · page-header

scripts/   sql/ · seed/ · eval/ · docs/      (no mezclar .ts/.sql/.md sueltos)
supabase/migrations/   (intocable — no mover)
docs/      arquitectura · specs/ · refactor/ · research/
tests/     e2e/ · helpers/
```

## Por qué esta y no otra

- **`lib/ai/{swim,bike,run}/`** es la clave de futuro: el motor de natación es la
  **plantilla por disciplina**; multideporte = añadir carpetas hermanas, no
  tocar las existentes. Hoy `lib/ai/` está plano y mezcla 6 sub-dominios (~39
  ficheros) → es el mayor punto de dolor.
- **`lib/workouts/` = el núcleo compartido** (estructura, parser, formateadores):
  lo usan todos, no depende de nadie. Regla: si algo del modelo de entreno lo
  usan ≥2 dominios, vive aquí.
- **`lib/ai/shared/`** deja explícito qué es infra transversal de IA
  (model-config, router, pricing) vs específico de un agente.
- **`components/copilot/`** unifica chat + card + popup + citas (hoy repartidos).

## Convenciones permanentes

- Ficheros **kebab-case**, **una responsabilidad** por fichero, **test colocado**.
- **Nada de lógica de negocio** en `app/` ni en componentes: componente → action
  → `lib/`.
- **Imports por alias `@/…`**; nunca rutas relativas profundas. (Esto hace barato
  reorganizar: un find-replace por ruta cubre todos los call-sites.)
- **Pura vs `"use server"`**: las funciones puras nunca dentro de un fichero
  `"use server"`.
- Un **dominio nuevo** (deporte, integración) = una carpeta en `lib/<dominio>` +
  `components/<dominio>`, espejadas. Para un deporte nuevo: `lib/ai/<deporte>/`
  siguiendo el contrato de `swim/`.

## NO mover (rompería Next o el pipeline de tipos)

- Rutas de `app/` (App Router resuelve por path) y sus server actions colocados.
- `supabase/migrations/`, `lib/database.types.ts` (generado), `lib/supabase/`.

## Estado de adopción

La estructura es el **objetivo**. Migración por lotes verificados (`tsc → eslint →
vitest → next build` entre lotes), empezando por limpiar la raíz/`scripts/` y
subdividir `lib/ai/` por dominio. Detalle y orden en
[`docs/refactor/code-structure-proposal.md`](./refactor/code-structure-proposal.md).
`components/` se deja como está (ya separado por feature). `lib/library/` y partir
`lib/ai/tools.ts` se posponen hasta después de multideporte (que reescribirá esa
superficie).
