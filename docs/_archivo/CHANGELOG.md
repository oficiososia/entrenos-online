# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). El proyecto no usa SemVer formal: los hitos se agrupan por fecha y fase.

## [Unreleased] — 2026-05-27

### Added

- **Sesiones compuestas** (warm-up + main + cool-down) con editor DnD en `/sessions/new`.
- Tool IA `propose_session` con `wrap_in_session=true` por defecto.
- Visor `/usage` con coste real GPT-5 vs hipotético Sonnet, por mensaje y agregado.
- FAB de voz inline en `/periodization/[id]` (drawer, no navega a `/chat`).
- Toggle de tipo en `/library` (Principal / Calentamiento / Suave / Sesiones) + dialog wizard para creación.
- Batería de tests automáticos (Vitest unit + Playwright E2E).
- `docs/DEPLOY.md` y `docs/SESSIONS_KPIS.md`.
- `.env.example` con todas las variables requeridas.

### Changed

- Modelo IA: Claude Sonnet 4.7 → **OpenAI GPT-5 directo** (sin Vercel AI Gateway).
- Biblioteca: tabla densa → **cards de dos niveles** (disciplina → zona/nivel/objetivo) con acordeón y RPC server-side.
- Periodización: assignments ahora soportan `session_id` además de `workout_id`.
- Chat conversacional: `reasoningEffort: low` para reducir latencia y coste.

### Fixed

- DnD overlay en periodización (ghost se ocultaba bajo el grid).
- Dashboard "carrera = 2" — PostgREST 1000-row cap, resuelto con pivot por `workout_blocks`.
- Server-only leak: tipos puros separados a `lib/<feature>/types.ts`.
- Pace 60x mostraba número gigante en thresholds — unidades explícitas.
- Bug del select de atleta tras subir foto.

## 2026-05-25 — Pre-compaction milestone

### Added

- **MVP v1 completo**: Auth + App shell + Library + Athletes + Periodization + Chat IA + Settings.
- Feature IA + voz F1–F6:
  - F1 — Schema `ai_proposals` + tools backend.
  - F2 — Endpoint `/api/voice/transcribe` con Whisper.
  - F3 — Server actions de propuestas (accept / reject / undo).
  - F4 — UI de voz (VoiceButton + Overlay + FAB).
  - F5 — UI de propuestas (ProposalCard + BatchCard).
  - F6 — Polish, rate-limit y observabilidad.
- Schema completo en Supabase (22 tablas, RLS).
- Subida y render de fotos de perfil de atletas.
- v1: disponibilidad del atleta + `event_type` en periodización.

### Notes

- Excel "Biblioteca de entrenamientos" cargado (**2374 workouts**, 1016 de carrera).
- 15 plantillas de calentamiento/suave seed.
- Periodización de prueba para Miguel creada.

## 2026-05 — Fases 1–8

### Added

- **Fase 0** — Design system aplicado (tokens, theme, componentes Base UI).
- **Fase 1** — Supabase Auth (login / register / logout); registro cerrado por invitación.
- **Fase 2** — App shell: sidebar + header + dashboard home.
- **Fase 3** — Biblioteca: consultar y filtrar workouts.
- **Fase 4** — Biblioteca CRUD.
- **Fase 5** — Módulo de atletas + niveles por disciplina.
- **Fase 6** — Periodización: timeline mesociclos/microciclos + DnD de assignments.
- **Fase 7** — Chat IA con tools.
- **Fase 8** — Pulido, ⌘K, settings y E2E.

### Fixed

- RLS: políticas para `authenticated` desbloquean lecturas de catálogo.
- Next 16 client/server boundary + warnings de Base UI button.
- Base UI Select: usar `""` en vez de `undefined` como valor vacío.

## 2026-04 — Scaffold inicial

### Added

- Scaffold de Next.js 16 + Tailwind v4 + shadcn/ui + Supabase.
- Clientes Supabase (`@supabase/ssr`).
- Estructura de carpetas inicial.
- Migración de catálogo de entrenamientos + seed desde Excel.
- Conexión a Vercel y MCP de Supabase.
