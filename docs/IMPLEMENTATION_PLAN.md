# Plan de implementación — Interfaz del entrenador

Versión: 1.0 · Fecha: 2026-05-24 · Estado actual: scaffold + catálogo en Supabase listo

## 0. Resumen

Construir el panel SaaS del entrenador. 5 capacidades principales:

1. **Consultar** la biblioteca de entrenamientos (2374 workouts).
2. **Añadir / editar** workouts nuevos.
3. **Gestionar atletas** y sus niveles por disciplina.
4. **Planificar periodizaciones** (fases, mesociclos, microciclos).
5. **Chat IA** que sugiere entrenamientos al coach a partir de la biblioteca.

El diseño visual está fijado en `design-system/entrenos-online/MASTER.md`. Cualquier sub-agente que implemente UI **debe leer ese archivo antes** de escribir código.

---

## 1. Premisas técnicas

- Stack ya montado: Next 16 + TS + Tailwind v4 + shadcn/ui (Nova) + Supabase SSR.
- Rutas existentes: `/` (landing), `/(auth)/login`, `/(app)/dashboard` (protegida).
- DB: `disciplines`, `zones`, `objectives`, `athlete_levels`, `level_thresholds`, `workout_blocks`, `workouts`.
- **Falta crear**: tablas de `athletes`, `periodizations`, `microcycles`, `assignments`, `coaches/profiles`, `ai_conversations`, `ai_messages`. Se irán añadiendo por fase.
- Auth: Supabase Auth email+password de momento. OAuth en post-MVP.
- IA: Vercel AI Gateway → modelo Claude por defecto, fallback OpenAI. Streaming + tool use para consultar la biblioteca.

---

## 2. Fases (linealizadas pero algunas paralelizables)

| # | Fase | Bloquea a | Paralelizable con | Sub-agente |
|---|------|-----------|-------------------|------------|
| 0 | Sistema de diseño aplicado (CSS tokens, ThemeProvider, dark mode, components base) | 1, 2, 3, 4, 5, 6 | — | UI |
| 1 | Auth Supabase + protección de rutas | 2, 3 | 0 (tail) | Backend/Auth |
| 2 | App shell (sidebar + header + breadcrumbs + dashboard home) | 3, 4, 5, 6 | 1 | UI |
| 3 | Módulo Biblioteca (consultar/filtrar workouts) | 7 | — | Full-stack |
| 4 | Módulo Biblioteca CRUD (crear/editar/borrar workouts) | — | 3 | Full-stack |
| 5 | Módulo Atletas (CRUD + niveles por disciplina) | 6 | 3, 4 | Full-stack |
| 6 | Módulo Periodización (fases, mesociclos, microciclos, asignación de workouts) | 7 (asignación IA) | — | Full-stack (más pesado) |
| 7 | Módulo Chat IA (preguntar por entrenamientos, sugerencias en periodización) | — | — | AI/Full-stack |
| 8 | Pulido + analytics + onboarding | — | — | UI |

Total estimado: ~10-14 días de trabajo equivalente. Con sub-agentes en paralelo pueden bajar a 5-7 días reales.

---

## 3. Fase 0 — Design System aplicado

**Objetivo**: dejar el código listo para que cualquier pantalla siguiente use tokens consistentes y todos los componentes base.

**Tareas**:
1. **Tema / CSS vars de dominio**: extender `app/globals.css` con las CSS vars de disciplina y zona (`--discipline-natacion`, `--zone-z1`, etc.) en `:root` y `.dark`.
2. **ThemeProvider**: instalar `next-themes`. Wrap del `RootLayout` con `<ThemeProvider attribute="class" defaultTheme="system" enableSystem />`. Toggle de tema en el header.
3. **Componentes shadcn faltantes**: `npx shadcn add table dialog sheet dropdown-menu select tabs tooltip badge separator skeleton sonner popover command form textarea switch avatar`.
4. **`<Toaster />`** montado en `app/layout.tsx` (richColors, position top-right).
5. **Componentes de dominio en `components/domain/`**:
   - `DisciplineBadge.tsx`
   - `ZoneBadge.tsx`
   - `LevelBadge.tsx`
   - `WorkoutCard.tsx`
   - `AthleteAvatar.tsx`
6. **Tipos TypeScript** generados desde Supabase: `npx supabase gen types typescript --project-id nlxoxzvtykvjuzbwkubs --schema public > lib/database.types.ts`. Configurar los clientes Supabase para tiparlos.
7. **Storybook lite**: una página `/(app)/_dev/design` (gated en `process.env.NODE_ENV !== 'production'`) que renderiza todos los badges, cards, botones, inputs en ambos temas — sirve de smoke test visual.

**Salida**: tokens listos, componentes de dominio creados, dark mode funcional, tipos de DB en código. Build pasa.

**Sub-agente prompt (resumen)**: "Aplica el design system descrito en `design-system/entrenos-online/MASTER.md`. Genera CSS vars de dominio, instala componentes shadcn faltantes, crea los componentes custom listados (Discipline/Zone/Level/Workout/Athlete) usando solo tokens del tema y Lucide. Sin emojis. Modo claro+oscuro. Termina con `npm run build` verde."

---

## 4. Fase 1 — Auth Supabase

**Objetivo**: login funcional + protección del área privada + perfil de coach básico.

**Schema añadido**:
```sql
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'coach' check (role in ('coach', 'admin')),
  created_at timestamptz not null default now()
);
-- RLS: cada usuario lee/actualiza su propio profile
alter table public.profiles enable row level security;
create policy "profiles_select_own" on public.profiles for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id);

-- Trigger para crear profile al registrarse
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', new.email));
  return new;
end; $$;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();
```

**Tareas**:
1. Aplicar la migración via Supabase MCP (`apply_migration` con name `auth_profiles`).
2. Habilitar el provider **Email + Password** en Supabase Dashboard (Auth → Providers).
3. Actualizar `app/(auth)/login/page.tsx` con server action `signIn` (cliente server de Supabase + redirect a `/dashboard`).
4. Añadir `/(auth)/register/page.tsx` similar con `signUp`.
5. `/(auth)/logout` route handler que llama `supabase.auth.signOut()` y redirige a `/login`.
6. Confirmar que `app/(app)/layout.tsx` redirige correctamente si no hay user (ya implementado).
7. Crear `lib/auth.ts` con helpers `getCurrentUser()` (server-only) y `requireUser()`.

**Decisión pendiente**: ¿queremos email verification obligatoria? Por ahora **sí**, Supabase lo trae por defecto.

**Sub-agente prompt**: "Implementa Auth con Supabase: login + registro + logout con server actions, schema `profiles` con trigger automático en `auth.users`, RLS, y un helper `requireUser()` en `lib/auth.ts`. Lee `design-system/entrenos-online/MASTER.md` para las pantallas de login/registro. Termina con npm run build verde."

---

## 5. Fase 2 — App shell

**Objetivo**: layout privado completo (sidebar + header + área de contenido). Página de Inicio con KPIs reales.

**Tareas**:
1. **Sidebar** (`components/layout/sidebar.tsx`) con secciones:
   - Inicio (`/dashboard`)
   - Atletas (`/athletes`)
   - Biblioteca (`/library`)
   - Periodización (`/periodization`)
   - Chat IA (`/chat`)
   - Ajustes (`/settings`)
   - Cada item: icono Lucide, label, active state con `bg-muted` y borde acento.
   - Collapsible en mobile (Sheet trigger).
2. **Header** (`components/layout/header.tsx`): breadcrumbs derivados de la ruta, search global (placeholder por ahora), avatar dropdown con logout, **toggle de tema**.
3. **`app/(app)/layout.tsx`**: grid `[var(--sidebar-width)_1fr]` con header sticky. Sidebar fija desktop, drawer mobile.
4. **`/dashboard` (Inicio)**:
   - KPI row: nº atletas activos, nº workouts en biblioteca, nº periodizaciones activas, próximas sesiones.
   - Lista "Próximos 7 días": qué entrenamientos toca a cada atleta.
   - "Actividad reciente" (placeholder, fake data por ahora si no hay).
5. **Skip-link** "Ir al contenido" oculto pero focuseable.

**Sub-agente prompt**: "Implementa el app shell privado: Sidebar fija desktop / drawer mobile, Header con breadcrumbs + theme toggle + user menu, página `/dashboard` con KPI row + lista próximas sesiones. Lee `design-system/entrenos-online/MASTER.md`. Iconos Lucide. Modo claro+oscuro. Mobile responsive. Skip-link. Termina con build verde."

---

## 6. Fase 3 — Biblioteca: consultar

**Objetivo**: pantalla `/library` para explorar los 2374 workouts. Es la pantalla más usada por el coach.

**Tareas**:
1. **Filtros sticky** arriba (top bar de filtros):
   - Disciplina (3 chips toggleables, multi-select)
   - Zona (Z1-Z8 chips)
   - Objetivo (5 combobox)
   - Nivel (slider o multi-select 1-10)
   - Búsqueda fulltext en `description`
2. **Vista tabla** (`<Table>` shadcn):
   - Columnas: Disciplina (badge), Zona, Objetivo, Nivel, Variación, Descripción (mono), Target (formateado: `12'` o `+-200m`).
   - Filas clickables → abren `<Sheet>` lateral con el detalle completo del workout block (incluyendo target_duration y notes).
   - Server-side pagination (50 por página). Order by inserción.
3. **Vista alternativa "Por celda"** (tab): muestra como grid `Discipline × Zone × Objective` para un nivel concreto, cada celda con las 10 variaciones colapsadas. Útil para revisar coverage de la biblioteca.
4. **Atajos de teclado**: `/` enfoca búsqueda, `f` abre filtros, `Esc` cierra Sheet.
5. **Loading state**: skeleton de 10 filas mientras carga.
6. **Server Component** para la query inicial (más rápido), client component para los filtros que actualizan URL searchParams.

**Performance**: añadir índice fulltext en `workouts.description`:
```sql
create index workouts_description_fts_idx on public.workouts using gin (to_tsvector('spanish', description));
```

**Sub-agente prompt**: "Implementa `/library` con filtros sticky (disciplina/zona/objetivo/nivel/búsqueda) y vista de tabla densa (50 filas/página, skeleton loading, click → Sheet lateral con detalle). Server component para la query inicial, filtros como searchParams. Añade índice GIN fulltext en `workouts.description` vía Supabase migration. Lee `design-system/entrenos-online/MASTER.md`. Termina build verde."

---

## 7. Fase 4 — Biblioteca: CRUD

**Objetivo**: crear, editar y borrar workouts y bloques.

**Tareas**:
1. **Botón "Nuevo workout"** en `/library` → abre `<Dialog>` con un formulario:
   - Select disciplina → zona (filtra por disciplina) → objetivo → nivel.
   - Si el `workout_block` (disciplina, zona, obj, nivel) no existe, ofrecer crearlo con su target.
   - `variation_index` se sugiere automáticamente como `MAX+1` del bloque.
   - Textarea `description` (mono font).
   - Submit → server action `createWorkout()` → revalidatePath + toast.
2. **Editar workout**: en el Sheet de detalle, botón "Editar" que muta a modo edición inline.
3. **Borrar**: dropdown menu en cada fila → "Eliminar" → confirm dialog → server action.
4. **Editar workout_block** (target_duration / target_volume / notes): pantalla aparte `/library/blocks/[id]` o panel en el Sheet.
5. **Validación**: zod schema para todo. Tipos compartidos en `lib/schemas.ts`.
6. **RLS**: por ahora todos los coaches pueden CRUD toda la biblioteca (global). Si más adelante se separa por coach, añadir `owner_id`.

**Sub-agente prompt**: "Implementa CRUD de workouts y blocks: Dialog `Nuevo workout` con cascade selects, Sheet de edición, eliminación con confirm. Server actions tipadas con zod. Toasts. Lee MASTER.md. Build verde."

---

## 8. Fase 5 — Atletas

**Schema nuevo**:
```sql
create table public.athletes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  email text,
  birthdate date,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index athletes_coach_idx on public.athletes(coach_id);

create table public.athlete_discipline_levels (
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  discipline_id smallint not null references public.disciplines(id) on delete cascade,
  level_id smallint not null references public.athlete_levels(id),
  updated_at timestamptz not null default now(),
  primary key (athlete_id, discipline_id)
);

alter table public.athletes enable row level security;
create policy "athletes_owner" on public.athletes for all using (coach_id = auth.uid());

alter table public.athlete_discipline_levels enable row level security;
create policy "adl_owner" on public.athlete_discipline_levels
  for all using (exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));
```

**Pantallas**:
- `/athletes` — tabla densa con nombre, email, edad, niveles (3 badges con N1-N10), estado.
- `/athletes/[id]` — perfil del atleta: niveles editables por disciplina, notas, próximas sesiones asignadas (preview Fase 6).
- "Nuevo atleta" botón → Dialog con form.

**Sub-agente prompt**: "Migra schema `athletes` + `athlete_discipline_levels` con RLS por coach. Implementa `/athletes` (tabla densa) y `/athletes/[id]` (perfil con niveles editables). CRUD completo. Lee MASTER.md."

---

## 9. Fase 6 — Periodización

**Schema nuevo**:
```sql
-- Tipos de fase (catálogo)
create table public.training_phases (
  id smallint primary key generated always as identity,
  code text not null unique,         -- 'base', 'especifico', 'pico', 'descarga', 'transicion'
  name text not null,
  order_index smallint not null
);
insert into public.training_phases (code, name, order_index) values
  ('base','Base',1),('especifico','Específico',2),('pico','Pico',3),
  ('descarga','Descarga',4),('transicion','Transición',5);

-- Periodización = un plan asociado a un atleta
create table public.periodizations (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  name text not null,
  start_date date not null,
  end_date date not null,
  target_event text,                 -- p. ej. "Triatlón Madrid 2026-09-15"
  notes text,
  created_at timestamptz not null default now()
);
create index periodizations_athlete_idx on public.periodizations(athlete_id);

-- Mesociclos: tramos de 3-6 semanas con una fase asignada
create table public.mesocycles (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  phase_id smallint not null references public.training_phases(id),
  start_date date not null,
  end_date date not null,
  order_index smallint not null,
  notes text
);

-- Microciclos: semanas individuales (lunes-domingo)
create table public.microcycles (
  id uuid primary key default gen_random_uuid(),
  mesocycle_id uuid not null references public.mesocycles(id) on delete cascade,
  week_start date not null,
  intensity_target text,             -- 'baja','media','alta','recup'
  notes text,
  unique(mesocycle_id, week_start)
);

-- Asignación concreta de workouts a un día del microciclo
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  scheduled_time time,
  workout_id integer references public.workouts(id),   -- de la biblioteca
  custom_description text,                              -- alternativa libre
  status text not null default 'planned' check (status in ('planned','completed','skipped')),
  athlete_feedback text,
  created_at timestamptz not null default now()
);
create index wa_microcycle_idx on public.workout_assignments(microcycle_id);
create index wa_date_idx on public.workout_assignments(scheduled_date);

-- RLS: el coach ve solo lo de sus atletas
alter table public.periodizations enable row level security;
alter table public.mesocycles enable row level security;
alter table public.microcycles enable row level security;
alter table public.workout_assignments enable row level security;
-- (políticas similares a athletes: chain athletes.coach_id)
```

**Pantallas**:
1. `/periodization` — lista de periodizaciones activas por atleta. Botón "Nueva periodización".
2. `/periodization/[id]` — vista timeline:
   - Header: atleta, evento objetivo, fechas, fase actual.
   - **Mesociclos** como barras horizontales (Gantt-like) coloreadas por fase.
   - **Microciclos** dentro de cada mesociclo (filas de 7 columnas L→D).
   - Cada celda de día es drop target: arrastrar workout de la biblioteca o pinchar para abrir picker.
   - Total semanal por disciplina (sumando target_duration de los workouts asignados).
3. Crear periodización → wizard 3 pasos: básicos (nombre/atleta/evento/fechas), definir mesociclos (auto-divide por defecto), preview.
4. Atributos editables inline en el timeline.

**Notas técnicas**:
- DnD: `@dnd-kit/core` (ligero, accesible, soporta teclado).
- Timeline renderizado con `<div>` con `grid-template-columns: repeat(7, 1fr)` por semana — no requiere lib.
- Persistir cada drop con optimistic update + server action.

**Sub-agente prompt**: "Migra schema periodización (training_phases, periodizations, mesocycles, microcycles, workout_assignments) con RLS. Implementa `/periodization` y `/periodization/[id]` con vista timeline (mesociclos como barras + microciclos como grid 7 cols con drop targets usando @dnd-kit/core). Wizard de creación. Lee MASTER.md. Build verde."

---

## 10. Fase 7 — Chat IA

**Schema nuevo**:
```sql
create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  created_at timestamptz not null default now()
);
create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant','tool')),
  content text not null,
  tool_calls jsonb,
  created_at timestamptz not null default now()
);
```

**Capacidades de la IA (tools)**:
1. `search_workouts(discipline, zone, objective, level, query?)` → devuelve top N workouts del catálogo.
2. `get_athlete_profile(athlete_id)` → niveles, periodización activa.
3. `propose_assignment(athlete_id, date, workout_id)` → crea una asignación (pide confirmación).
4. `summarize_microcycle(microcycle_id)` → totales por disciplina y fase.

**Implementación**:
1. **Vercel AI Gateway** — provider/model strings (`anthropic/claude-sonnet-4-7` default, fallback `openai/gpt-5`).
2. `app/api/chat/route.ts` con `streamText` (AI SDK v6) + tool definitions.
3. `/chat` pantalla con:
   - Sidebar de conversaciones (historial).
   - Stream del assistant en tiempo real.
   - Cuando el modelo llame a `search_workouts`, renderizar resultados como `<WorkoutCard>` inline en el chat.
   - Cuando llame a `propose_assignment`, renderizar botones "Aceptar / Modificar".
4. **System prompt** corto en español: "Eres asistente del entrenador. Usa las tools antes de inventar entrenos. Respuestas concisas. Cita siempre el workout_id si recomiendas uno."

**Sub-agente prompt**: "Implementa módulo Chat IA con Vercel AI Gateway (Claude por defecto). Define tools: search_workouts, get_athlete_profile, propose_assignment, summarize_microcycle, conectadas a las tablas existentes. Pantalla `/chat` con streaming, historial de conversaciones, render inline de workout cards cuando hay tool results. Schema ai_conversations + ai_messages con RLS. Lee MASTER.md."

---

## 11. Fase 8 — Pulido

- Onboarding del coach (empty states + tooltips primera vez).
- Atajos teclado globales (`⌘K` command palette con `cmdk`).
- Página `/settings` (preferencias, perfil, integración con Strava más adelante).
- Telemetría básica (Vercel Analytics).
- Tests E2E happy-path con Playwright (crear atleta → crear periodización → asignar workout → completar).

---

## 12. Dependencias a instalar

```bash
# Fase 0
npm i next-themes
npx shadcn@latest add table dialog sheet dropdown-menu select tabs tooltip badge separator skeleton sonner popover command form textarea switch avatar

# Fase 5+
npm i zod react-hook-form @hookform/resolvers

# Fase 6
npm i @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities

# Fase 7
npm i ai @ai-sdk/anthropic  # o usar gateway strings sin paquete provider

# Fase 8
npm i cmdk
npm i -D @playwright/test
```

---

## 13. Convenciones que deben respetar TODOS los sub-agentes

1. **Antes de codear UI, leer `design-system/entrenos-online/MASTER.md` y la página específica si existe**.
2. Usar tokens del tema (`bg-card`, `text-foreground`, `border-border`) — no colores hardcodeados Tailwind tipo `bg-blue-500`.
3. Solo iconos Lucide. Nunca emojis.
4. Solo componentes shadcn y los de `components/domain/`. No crear botones/cards desde cero.
5. Server actions tipadas con zod para mutaciones. `revalidatePath` después.
6. Tablas siempre con `<Table>` semántica (shadcn).
7. Toda mutación → toast (`sonner`).
8. Acabar siempre con `npm run build` verde antes de declarar la fase terminada.
9. Commit por fase, mensaje conventional commits (`feat(library): ...`).
10. Si una decisión bloquea avance, **parar y preguntar** en lugar de inventar.

---

## 14. Riesgos / decisiones abiertas

| Riesgo | Mitigación |
|---|---|
| Coste API IA (Fase 7) | Vercel AI Gateway con fallbacks + cache de tool results |
| RLS mal configurada → coach ve datos de otros coaches | Tests E2E que crean 2 coaches y verifican aislamiento |
| Drag & drop pesado en mobile | Soporte click-to-assign como alternativa al DnD |
| Periodización: ¿quién genera el plan inicial? | MVP: el coach define mesociclos a mano. Post-MVP: la IA propone un esqueleto basado en evento |
| Niveles del atleta cambian con el tiempo | Snapshot por periodización (post-MVP). Por ahora: nivel actual basta |

---

## 15. Próximo paso

Cuando confirmes, lanzo la **Fase 0** con un sub-agente especializado. Esa fase es bloqueante para todas las pantallas — sin tokens y componentes base, lo demás va a contracorriente.

Después, las fases 3-7 son razonablemente paralelizables con 2-3 sub-agentes a la vez (cada uno su rama).
