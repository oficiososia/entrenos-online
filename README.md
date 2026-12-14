# Entrenos Online

Panel SaaS para entrenadores de triatlón. Gestiona atletas, construye sesiones, planifica periodizaciones y deja que la IA proponga entrenos por voz.

Registro **cerrado por invitación** — esta app es de uso privado para el equipo del entrenador.

## Stack

- **Next.js 16.2.6** App Router (Turbopack) — APIs y convenciones distintas a versiones anteriores; ver `AGENTS.md`.
- **React 19** + **TypeScript** estricto.
- **Tailwind v4** + **shadcn/ui** (preset Nova, Base UI primitives).
- **Supabase** — Postgres + Auth + Storage + RLS.
- **AI SDK v6** + `@ai-sdk/anthropic` — Claude (Opus/Sonnet/Haiku 5.5) para chat/tools y generadores; `@ai-sdk/openai` solo para embeddings, y Whisper para dictado.
- **@dnd-kit** — drag & drop en periodización y editor de sesiones.
- **Vitest** (unit) + **Playwright** (E2E).
- **Vercel Analytics**.

## Features

- **Auth** — login/registro por invitación con Supabase Auth.
- **Biblioteca** — catálogo por **disciplina** (natación / bici / carrera / gimnasio) × **tipo** (bloques / calentamientos / vueltas a la calma / sesiones / transiciones), sobre la coordenada zona × objetivo × nivel. La vista por defecto de «Bloques» es el **mapa** (`vista=mapa`); la **hoja** tipo Excel de 400 casillas está en `&vista=hoja`. Rutas: `/library`, `/library/celda/[disc]/[zone]/[obj]`, `/library/piezas/[sessionId]`, `/library/blocks/[blockId]`, `/library/reparto` (colgar calentamientos a los bloques), `/library/new`. *(Las cifras «2374 workouts + 15 plantillas» que ponía aquí eran de una foto sin fecha y no se han vuelto a contar — no las uses como dato.)*
- **Sesiones compuestas** — editor `/sessions/new` con DnD: warm-up + main + cool-down.
- **Atletas** — perfiles con foto, niveles por disciplina (natación / ciclismo / carrera), disponibilidad y umbrales (pace, FTP, FCmax).
- **Periodización** — timeline mesociclos/microciclos, assignments por día (workout o sesión), DnD para mover/copiar, panel lateral con biblioteca filtrada.
- **Chat IA** — con tools (`propose_session`, `propose_assignment`, lecturas de catálogo, periodización y atletas). Propuestas se aceptan/rechazan desde el hilo. (`propose_workout`, que ponía aquí, **no ha existido nunca** en ningún commit; el modelo por tarea lo fija `lib/ai/model-config.ts`, no este README.)
- **Voz** — Whisper transcribe dictado, GPT-5 propone sesiones. FAB inline en periodización (drawer, no navega).
- **Visor `/usage`** — coste real de GPT-5 vs hipotético Sonnet, por mensaje y agregado.
- **Settings + ⌘K** — paleta de comandos, atajos y configuración de cuenta.

## Quick start

1. Clonar el repo.
2. Copiar y completar variables de entorno:

   ```bash
   cp .env.example .env.local
   ```

   Variables necesarias para arrancar la app: `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `ANTHROPIC_API_KEY` (chat y generadores) y
   `OPENAI_API_KEY` (solo embeddings del RAG y voz).

   `SUPABASE_SERVICE_ROLE_KEY` va aparte: la usan **solo los scripts locales**
   (seeds/evals), **jamás la app**. Está prohibida en runtime por el test guardián
   [`lib/supabase/no-service-role-in-runtime.test.ts`](./lib/supabase/no-service-role-in-runtime.test.ts)
   — se retiró del runtime en `56b327a` y en Vercel no está configurada a propósito.

3. Instalar dependencias:

   ```bash
   npm install
   ```

4. Levantar dev server:

   ```bash
   npm run dev
   ```

5. Abrir [http://localhost:3000](http://localhost:3000).

## Tests

- `npm run test` — unit tests con Vitest.
- `npm run test:watch` — Vitest en modo watch.
- `npm run test:e2e` — Playwright E2E (requiere dev server vivo y variables E2E configuradas).
- `npm run test:e2e:ui` — Playwright UI mode.

## Estructura del repo

```
app/                  # App Router (rutas + server actions)
  (app)/              # Rutas protegidas: dashboard, library, athletes, periodization, chat,
                      #   sessions, usage, settings, agentes, knowledge, mensajes,
                      #   metodologias, perfil, dev
  api/                # Route handlers: ai, chat, coach, export, library, mcp, search, voice
components/           # UI: chat, library, periodization, sessions, layout, etc.
lib/                  # Lógica server por dominio (ver docs/ESTRUCTURA.md)
docs/                 # Documentación — empieza por docs/README.md
tests/                # Vitest + Playwright
```

> El canon de dónde va cada fichero está en [`docs/ESTRUCTURA.md`](./docs/ESTRUCTURA.md),
> que incluye una tabla de **estado de adopción** (qué parte del árbol es real hoy).

## Documentación

**Empieza por [`docs/README.md`](./docs/README.md)** — el índice de toda la
documentación, por dónde entrar y qué está archivado.

Los cuatro que más se consultan:

- [`docs/NUCLEO-PERIODIZACION.md`](./docs/NUCLEO-PERIODIZACION.md) — la referencia del núcleo: vocabulario, invariantes y la cascada que va del atleta al entreno colocado en un día.
- [`docs/ESTRUCTURA.md`](./docs/ESTRUCTURA.md) — dónde va cada fichero, y qué parte del árbol es real hoy.
- [`AGENTS.md`](./AGENTS.md) — reglas para agentes de IA que trabajan en este repo.
- [`docs/DEPLOY.md`](./docs/DEPLOY.md) — despliegue a Vercel.

Y dos que conviene leer sabiendo lo que son:

- [`docs/_archivo/SESSIONS_KPIS.md`](./docs/_archivo/SESSIONS_KPIS.md) — KPIs de la feature de sesiones (mayo 2026, sin tocar desde entonces).
- [`docs/IMPLEMENTATION_PLAN.md`](./docs/IMPLEMENTATION_PLAN.md) — plan por fases de mayo 2026. **Histórico**: describe un plan ya ejecutado, no el estado actual.

El `CHANGELOG.md` se abandonó en mayo de 2026 y está archivado en
[`docs/_archivo/CHANGELOG.md`](./docs/_archivo/CHANGELOG.md). El historial real
está en `git log`, donde los mensajes de commit explican el porqué de cada cambio.

## Licencia

Privado — uso interno.
