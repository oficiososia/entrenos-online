-- APLICADA 2026-08-24 (versión 20260824145527). Comprobado contra la base el
-- 2026-08-29: `workout_blocks.default_warmup_session_id` y
-- `default_cooldown_session_id` están las dos. Ojo con lo que eso NO prueba:
-- la migración es `if not exists` y las columnas ya estaban antes (esa era su
-- razón de ser), así que aquí la prueba de que se corrió es el registro de
-- versiones, no la presencia de las columnas. La cabecera decía «PROPUESTA —
-- NO APLICADA. La aplica él, no un agente» y era falso.
--
-- ============================================================================
-- LA DERIVA: tres columnas que existen en producción y no las crea nadie
-- ============================================================================
--
-- `workout_blocks.default_warmup_session_id`, `default_cooldown_session_id` y
-- `workout_assignments.override_warmup_session_id` se usan en 5 migraciones
-- (todas con UPDATE), se leen desde el código, están documentadas en
-- `docs/bd/DATABASE_SCHEMA.md`… y **ninguna migración las crea**. Se añadieron
-- fuera del repo, a mano.
--
-- Consecuencia: producción las tiene, pero un entorno reconstruido desde
-- `supabase/migrations/` NO. Las 5 migraciones que las actualizan fallarían, y
-- el código que las lee también. Hoy no duele porque nadie ha reconstruido; el
-- día que alguien lo haga, duele entero.
--
-- Esta migración cierra esa deriva. Es IDEMPOTENTE (`if not exists`): sobre
-- producción, donde las columnas ya están, no hace absolutamente nada. Sobre un
-- entorno nuevo, lo deja igual que producción.
--
-- Por qué hace falta AHORA: el pegado de TrainingPeaks pasa a guardar el
-- calentamiento y la vuelta a la calma como piezas propias enganchadas al
-- bloque, y el enganche son exactamente estas columnas. Apoyarse en una columna
-- que el repo no sabe crear es construir sobre arena.
--
-- ============================================================================
-- QUÉ HACE, EN UNA LÍNEA
-- ============================================================================
-- Declara las tres columnas de enganche a `workout_sessions`, con sus índices y
-- sus claves ajenas. NO toca ni una fila de datos.

begin;

-- ── El calentamiento por defecto de un bloque ──────────────────────────────
-- `on delete set null` a propósito: si se borra la pieza de calentamiento, el
-- bloque se queda SIN calentamiento, no desaparece el bloque. El contenido del
-- catálogo es suyo y no se borra en cascada por un accesorio.
alter table public.workout_blocks
  add column if not exists default_warmup_session_id uuid
    references public.workout_sessions(id) on delete set null;

alter table public.workout_blocks
  add column if not exists default_cooldown_session_id uuid
    references public.workout_sessions(id) on delete set null;

-- ── El calentamiento que sobreescribe una asignación concreta ──────────────
-- Un atleta concreto, un día concreto, puede llevar otro calentamiento que el
-- que trae su bloque. Mismo criterio de borrado.
alter table public.workout_assignments
  add column if not exists override_warmup_session_id uuid
    references public.workout_sessions(id) on delete set null;

-- ── Índices ────────────────────────────────────────────────────────────────
-- Parciales (`where … is not null`): la inmensa mayoría de los bloques no
-- tienen pieza enganchada, y un índice sobre miles de NULL no sirve de nada.
create index if not exists workout_blocks_default_warmup_idx
  on public.workout_blocks(default_warmup_session_id)
  where default_warmup_session_id is not null;

create index if not exists workout_blocks_default_cooldown_idx
  on public.workout_blocks(default_cooldown_session_id)
  where default_cooldown_session_id is not null;

create index if not exists workout_assignments_override_warmup_idx
  on public.workout_assignments(override_warmup_session_id)
  where override_warmup_session_id is not null;

-- ── Documentación en la propia base ────────────────────────────────────────
comment on column public.workout_blocks.default_warmup_session_id is
  'Pieza de calentamiento por defecto de este bloque. La casilla de la cuadrícula guarda SOLO el bloque principal (doctrina del entrenador): el calentamiento y la vuelta a la calma viven aparte y se enganchan por aquí.';

comment on column public.workout_blocks.default_cooldown_session_id is
  'Pieza de vuelta a la calma por defecto de este bloque. Ver default_warmup_session_id.';

comment on column public.workout_assignments.override_warmup_session_id is
  'Calentamiento que sustituye al del bloque para ESTA asignación concreta.';

commit;

-- ============================================================================
-- CÓMO COMPROBAR QUE NO HACE NADA EN PRODUCCIÓN
-- ============================================================================
--   select column_name, data_type
--     from information_schema.columns
--    where table_name = 'workout_blocks'
--      and column_name in ('default_warmup_session_id','default_cooldown_session_id');
--
-- Si devuelve las dos filas, esta migración es un no-op y se puede aplicar sin
-- riesgo: solo sirve para que el repo vuelva a describir la realidad.
