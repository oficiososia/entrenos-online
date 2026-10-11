# Estructura del proyecto — canon a mantener siempre

> Convención canónica de organización de `entrenos-online` (Next.js App Router +
> Supabase, app del coach de triatlón). **Mantener esta estructura siempre**;
> cualquier fichero nuevo va donde dice este documento.
>
> ⚠️ **El árbol de abajo es el OBJETIVO, no el mapa de lo que hay hoy.**
> `AGENTS.md` manda leer este fichero antes de crear nada, así que conviene
> saber qué parte es real: ver [Estado de adopción](#estado-de-adopción) al
> final, que lista carpeta por carpeta lo que existe y lo que no. El plan de
> migración por lotes que se citaba aquí (`docs/refactor/code-structure-proposal.md`)
> **nunca llegó a existir en el repo** — el enlace llevaba roto desde el
> principio.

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
    bike/              MISMO contrato que swim/ (el trío de calentamiento)
                       (carrera NO tiene carpeta: usa bike/ con la disciplina como parámetro)   ← multideporte
    planning/          week-planner · workout-matcher · agent-prompt · context · conversation
    library/           agent-prompt · context · conversation · write-tools · catalog-generators
    methodology/       context · prompt
    voice/             voice · voice.types
    shared/            model-config · pricing · agent-router · agent-tools · tools · sessions-helper
  knowledge/           ── RAG ──  search · chunker · ingest · embeddings · citation · slug
  library/             ── CATÁLOGO / PIEZAS ──  catalog-cell-core · catalog-scaffold · propagate-family · version-lineage · queries · matriz-celda · warmup-*
  workouts/            ── MODELO DE DATO COMPARTIDO ──  structure · parser · progression · trainingpeaks-format · reparse-laps
  planning/            ── PERIODIZACIÓN ──  ctl · pmc · tss · zonas · event-windows
  periodization/  orchestrator/  methodologies/  athletes/  strava/  sessions/
  shared/ (raíz lib/)  auth · logger · rate-limit · utils · format · zones · schemas · supabase/ · database.types

components/
  copilot/             chat-thread · chat-message · swim-session-card · citations
  library/             catalog-sheet · block-* · dictate-piece · copy-to-trainingpeaks
                       (censo completo y al día: docs/biblioteca/INVENTARIO.md)
  voice/  periodization/  athletes/  sessions/  strava/  settings/  dashboard/
  ui/                  primitivos (wrappers de Base UI)
  layout/              sidebar · header · page-header

scripts/   ci/ · docs/ · eval/ · seed-*/verify-*/backfill-* sueltos — solo HERRAMIENTAS
           con su `npm run`; lo puntual no se versiona, se archiva (scripts/README.md)
supabase/migrations/   (intocable — no mover)
docs/      arquitectura · specs/ · refactor/ · research/
tests/     e2e/ · helpers/
```

## Por qué esta y no otra

- **`lib/ai/{swim,bike}/`** es la clave de futuro: el motor de natación es la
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
subdividir `lib/ai/` por dominio. `components/` se deja como está (ya separado por
feature). `lib/library/` y partir `lib/ai/tools.ts` se posponen hasta después de
multideporte (que reescribirá esa superficie).

**Qué es real hoy** (medido 2026-08-15 — comprobar antes de fiarse del árbol):

| Prometido arriba | Estado |
|---|---|
| `lib/ai/swim/` | ✅ existe |
| `lib/ai/messages/` | ✅ existe (no está en el árbol de arriba) |
| `lib/ai/planning/`, `lib/ai/library/`, `lib/ai/shared/`, `lib/ai/voice/`, `lib/ai/methodology/` | ❌ **no existen** — `lib/ai/` sigue plano |
| `lib/ai/bike/` | ✅ **existe** desde el 16-17 ago (esta fila decía lo contrario y era falsa). `bike/` tiene el trío completo —`warmup-proposals` · `warmup-understanding` · `warmup-modification`— y es la plantilla por disciplina: mismo contrato que `swim/`, con la unidad cambiada a segundos. Los importan `warmup-agent-actions.ts`, `warmup-agent-panel.tsx`, `warmup-proposal-for-block.ts`, `matriz-celda.ts` y `lib/mcp/workouts.ts`. **`lib/ai/run/` NO existe**: carrera importa `bike/` directamente y la disciplina entra como parámetro (`DisciplinaTiempo = "ciclismo" | "carrera"`). Hubo un `run/warmup-proposals.ts` que solo reexportaba `bike/` y no lo importaba nadie; se retiró el 2026-10-11. No es un descuido — la cabecera de `lib/ai/bike/warmup-proposals.ts` razona que la doctrina de bici y carrera es la misma medida y que duplicar el generador crearía dos versiones de una regla que divergirían |
| `lib/knowledge/`, `lib/library/`, `lib/workouts/`, `lib/planning/`, `lib/periodization/`, `lib/orchestrator/`, `lib/methodologies/`, `lib/athletes/`, `lib/strava/`, `lib/sessions/` | ✅ existen |
| `lib/coaching/`, `lib/mcp/`, `lib/messages/`, `lib/publish/`, `lib/search/`, `lib/strength/`, `lib/schemas/`, `lib/auth/`, `lib/chat/`, `lib/export/` | ✅ existen (no están en el árbol de arriba) |
| `lib/intervals/` + `components/intervals/` | ✅ existen desde el 21-ago (integración con intervals.icu, el puente al reloj). Convive con `lib/publish/icu-*`, que es lo que TRADUCE el plan a su formato: aquí vive la CONEXIÓN (credenciales, plataformas enlazadas, estado), allí la publicación. El OAuth **no** está aquí sino en la app del atleta — el porqué, en [`docs/specs/apis-integracion/conexion-nativa-icu.md`](specs/apis-integracion/conexion-nativa-icu.md) |
| `components/copilot/` | ❌ **no existe** — hoy es `components/chat/` (+ `components/library/`, `components/messages/`). `floating-copilot` salió de esa fila del árbol: el componente se borró en `f7dc5c6` («codigo muerto fuera», junto a `floating-copilot-position.ts` y `library-sidebar.tsx`) |
| `docs/refactor/` | ❌ **no existe**; el plan de migración por lotes nunca se escribió |

Es decir: de las **7** sub-carpetas de dominio que el árbol promete bajo
`lib/ai/` (`swim` · `bike` · `planning` · `library` · `methodology` ·
`voice` · `shared`), **hay 2** —carrera no tiene carpeta propia: usa
`bike/`—, más `messages/` que el árbol no promete. Y `lib/` tiene
10 dominios reales que el árbol no menciona. Quien venga a colocar un fichero
nuevo debe mirar esta tabla, no solo el dibujo.

> Esta cuenta decía «de las 6 … hay 1» y era falsa: se quedó sin actualizar
> cuando la fila de `bike/`/`run/` sí se corrigió. Recontada a mano contra
> `ls lib/ai/*/` el 2026-08-18, y otra vez el 2026-10-11 al retirar `run/`.
