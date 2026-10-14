-- =============================================================================
-- ATLETAS · el email es único por ficha (SIN APLICAR)
-- =============================================================================
--
-- ⚠ APLICAR ANTES del primer alta en bloque del importador de TrainingPeaks
--   (docs/specs/importador-tp-atletas/propuesta.md §3.8, migración 1). El
--   código del alta en bloque funciona sin ella —el índice solo CIERRA la
--   puerta que el código ya cierra por su lado—, pero sin él dos altas
--   simultáneas podrían crear dos fichas con el mismo email.
--
-- QUÉ
--   Un índice único PARCIAL sobre `lower(email)` de `public.athletes`:
--   solo para las fichas que tienen email (no nulo y no vacío). Las fichas
--   sin email, que son la mayoría, no entran en el índice.
--
-- POR QUÉ
--   `public.handle_new_user()` (el alta del atleta en la app del atleta,
--   entrenos-atleta 20260529120000) enlaza al usuario que se registra con la
--   ficha que lleva su email:
--
--       update public.athletes set user_id = new.id
--        where lower(email) = lower(new.email) and user_id is null
--        returning id into matched_athlete;
--
--   Con dos fichas con el mismo email el `update ... returning into` ve más de
--   una fila (error «query returned more than one row»), y además
--   `athletes_user_id_key` (UNIQUE(user_id)) impediría enlazar las dos: el
--   registro de ese atleta FALLA. Hoy no pasa porque casi ninguna ficha lleva
--   email; el alta en bloque cambia eso (se pegan 20-90 atletas de golpe, con
--   email), y un padre con dos hijos —el mismo email en dos fichas— es el caso
--   realista. El email es la puerta del atleta a su app: una ficha, un email.
--
-- PRUEBA (14-oct-2026, SELECT de solo lectura contra producción, antes de
-- escribir esta migración)
--   · 6 fichas en `public.athletes`, 1 con email, 0 emails repetidos sin
--     distinguir mayúsculas:
--         select lower(email), count(*)
--           from public.athletes
--          where email is not null and btrim(email) <> ''
--          group by 1 having count(*) > 1;           -- 0 filas
--   · Índices actuales de `athletes`: pkey, coach_id, (coach_id, is_active),
--     user_id (y su UNIQUE), modality. Ninguno toca el email.
--   Si al aplicarla falla con 23505, ha entrado un duplicado entre la
--   medición y hoy: la misma SELECT lo enseña.
--
-- QUÉ NO HACE
--   No limpia ni normaliza los emails existentes (no se toca ninguna fila) y
--   no cuenta los espacios de los extremos: `handle_new_user` compara
--   `lower(email)` tal cual, así que el índice usa la misma expresión.
--
-- IDEMPOTENTE: `if not exists`.
--
-- Reversible:
--   drop index if exists public.athletes_email_unico;
-- =============================================================================

create unique index if not exists athletes_email_unico
  on public.athletes (lower(email))
  where email is not null and btrim(email) <> '';

comment on index public.athletes_email_unico is
  'Una ficha, un email (sin distinguir mayúsculas): handle_new_user enlaza al atleta que se registra por lower(email). Solo fichas con email.';
