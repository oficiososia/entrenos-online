-- =============================================================================
-- Lote 5 (BD) · 5/5 — Índices duplicados
-- =============================================================================
--
-- QUÉ
--   Borra la copia sobrante de 4 pares de índices idénticos (advisor de
--   rendimiento `duplicate_index`):
--
--   tabla                         se borra                                   se queda (definido en)
--   ----------------------------  -----------------------------------------  ---------------------------------------------------------------
--   athlete_goal_events           athlete_goal_events_athlete_date_idx2      athlete_goal_events_athlete_date_idx (20260603120000)
--   microcycle_zone_distribution  idx_mzd_microcycle                         microcycle_zone_distribution_microcycle_idx (20260718120000)
--   workout_blocks                idx_workout_blocks_default_cooldown        workout_blocks_default_cooldown_idx (20260824145527)
--   workout_blocks                idx_workout_blocks_default_warmup          workout_blocks_default_warmup_idx (20260824145527)
--
-- POR QUÉ ESTOS Y NO SUS GEMELOS
--   Los que se borran no aparecen en NINGUNA migración de ninguno de los dos
--   repos (se crearon fuera del registro); los que se quedan son los que
--   definen las migraciones versionadas. Así el repo y la base vuelven a decir
--   lo mismo. Ninguno respalda una constraint (comprobado en pg_constraint.conindid).
--   Definiciones idénticas, comprobadas con pg_indexes el 2026-10-11:
--     (athlete_id, event_date) · (microcycle_id) ·
--     (default_cooldown_session_id) WHERE NOT NULL · (default_warmup_session_id) WHERE NOT NULL
--
-- CANDADO
--   Tablas pequeñas (25, 2549 y 502 filas): `drop index` normal dentro de la
--   transacción; el ACCESS EXCLUSIVE dura milisegundos. No hace falta CONCURRENTLY.
--
-- NOTA (no se toca aquí)
--   microcycle_zone_distribution_microcycle_idx también es redundante con el
--   índice único (microcycle_id, zone_id, discipline_id), cuya primera columna
--   es microcycle_id. No lo marca el advisor; queda como recomendación.
--
-- CÓMO REVERTIR
--   create index athlete_goal_events_athlete_date_idx2 on public.athlete_goal_events using btree (athlete_id, event_date);
--   create index idx_mzd_microcycle on public.microcycle_zone_distribution using btree (microcycle_id);
--   create index idx_workout_blocks_default_cooldown on public.workout_blocks using btree (default_cooldown_session_id) where (default_cooldown_session_id is not null);
--   create index idx_workout_blocks_default_warmup on public.workout_blocks using btree (default_warmup_session_id) where (default_warmup_session_id is not null);
-- =============================================================================

begin;

drop index if exists public.athlete_goal_events_athlete_date_idx2;
drop index if exists public.idx_mzd_microcycle;
drop index if exists public.idx_workout_blocks_default_cooldown;
drop index if exists public.idx_workout_blocks_default_warmup;

commit;
