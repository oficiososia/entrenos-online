<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Estructura del código (canon)

Organiza por **dominio**, no por tipo. `app/` enruta: páginas y, junto a cada
ruta, sus actions, que **deberían** ser finas y delegar en `lib/` — **hoy no lo
son** (91 ficheros `*actions.ts`, 27.424 líneas; `periodization/actions.ts`,
1.478; medido el 13-dic-2026): es deuda conocida, no el ejemplo a copiar; lo
nuevo va a `lib/`.
`lib/` = lógica por dominio (pura separada de `"use server"`, test colocado,
cabecera de módulo que dice qué hace y quién lo llama); `components/` espeja
los dominios + `ui/` + `layout/`. El núcleo de periodización vive en
`lib/periodization/` + `lib/planning/`; el modelo de entreno compartido en
`lib/workouts/`. La IA vive en `lib/ai/`: por disciplina en `swim/` y `bike/`
(el trío `warmup-proposals` · `warmup-understanding` · `warmup-modification`;
no hay `run/`: carrera usa `bike/` con la disciplina como parámetro, el porqué
en la cabecera de `lib/ai/bike/warmup-proposals.ts`), y el copiloto, los
generadores y `model-config.ts` siguen planos en la raíz de `lib/ai/`.
Imports por alias `@/…`.

**Antes de crear un fichero nuevo, mira dónde va en
[`docs/ESTRUCTURA.md`](docs/ESTRUCTURA.md).** Arquitectura del copiloto en
[`docs/ARQUITECTURA-copiloto.md`](docs/ARQUITECTURA-copiloto.md); el núcleo de
periodización en [`docs/NUCLEO-PERIODIZACION.md`](docs/NUCLEO-PERIODIZACION.md).
