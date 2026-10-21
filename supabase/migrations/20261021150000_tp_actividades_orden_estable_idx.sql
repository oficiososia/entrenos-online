-- =============================================================================
-- Índice del ORDEN ESTABLE de lectura de `trainingpeaks_activities` (SIN APLICAR)
-- =============================================================================
--
-- ⚠ SIN APLICAR. La aplica el dueño en el editor SQL de Supabase. Solo AÑADE un
-- índice: no borra nada ni cambia ningún dato ni ningún resultado.
--
-- POR QUÉ (medido el 21-oct-2026 con EXPLAIN ANALYZE, como el entrenador y con
-- su RLS): `lib/actividades/leer.ts` lee las sesiones de un atleta en el orden
-- `start_date_local, id` (el desempate por `id` es obligatorio para paginar sin
-- repetir ni perder filas) en páginas de 1.000. El índice que hay,
-- `(athlete_id, start_date_local)`, no lleva el `id`, así que Postgres lee las
-- 1.388 sesiones de Gonzalo y las ORDENA en cada página — y como cada fila
-- arrastra `datos` (jsonb), el orden no cabe en memoria y va a disco:
--
--   Sort Method: external merge  Disk: 1624kB   ·   Execution Time: 74 ms
--
-- (de una consulta que en total tarda ~150-270 ms desde el servidor). Con el
-- `id` en el índice el orden sale del propio índice, sin ordenar y sin disco, y
-- la segunda página no rehace el orden de la primera.
--
-- `strava_activities` e `intervals_activities` ya tienen el suyo
-- (`athlete_id, start_date_local DESC`) y apenas tienen filas: no se tocan.
-- El índice viejo `trainingpeaks_activities_athlete_date_idx` queda redundante,
-- pero NO se borra aquí (sin `drop`); se puede retirar más adelante si
-- `pg_stat_user_indexes` confirma que ya nadie lo usa.

create index if not exists trainingpeaks_activities_athlete_fecha_id_idx
  on public.trainingpeaks_activities (athlete_id, start_date_local, id);
