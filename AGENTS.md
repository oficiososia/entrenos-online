<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Estructura del código (canon)

Organiza por **dominio**, no por tipo. `app/` = solo routing (actions finas que
delegan en `lib/`); `lib/` = lógica por dominio (pura separada de `"use server"`,
test colocado); `components/` espeja los dominios + `ui/` + `layout/`. La IA vive
en `lib/ai/<dominio>/` (`swim/`, `bike/`, `run/` — los tres con el MISMO
contrato: `warmup-proposals` · `warmup-understanding` · `warmup-modification`);
el modelo de entreno compartido en `lib/workouts/`. Imports por alias `@/…`.

**Antes de crear un fichero nuevo, mira dónde va en
[`docs/ESTRUCTURA.md`](docs/ESTRUCTURA.md).** Arquitectura del copiloto en
[`docs/ARQUITECTURA-copiloto.md`](docs/ARQUITECTURA-copiloto.md).
