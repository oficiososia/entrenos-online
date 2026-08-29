-- ============================================================================
-- BARRIDO «EL BLOQUE ES EL ENTRENO COMPLETO» — TRAMO B · CARRERA Z1 · MANTENIMIENTO
--
-- Aprobado por el entrenador el 2026-08-29. Segundo de los tres tramos.
--
-- Procedencia y evidencia: `PROPUESTA_NO_APLICADA_barrido_entreno_completo.sql`.
-- Estado anterior:         `scripts/eval/_barrido-estado-antes.json`.
-- Revertir:                `REVERTIR_NO_APLICADA_barrido_entreno_completo.sql`.
--
-- ── EL `WHERE`, COMPROBADO ANTES DE APLICAR ─────────────────────────────────
-- Dos vías independientes: **10 bloques**, los 10 con calentamiento y con
-- vuelta a la calma, y los 10 material SUYO (`workouts.source =
-- 'coach_imported'`). Es el único material suyo de todo el catálogo de Z1.
--
-- ── LA CIFRA DE LA PROPUESTA ERA CORTA ──────────────────────────────────────
-- La propuesta decía «una rampa de 7' delante — el 28 % de la sesión en el N1».
-- Verificado EN PANTALLA en la ficha del bloque #594 antes de aplicar, la
-- rampa se sirve como **10'**, no 7':
--
--     «Se sirve como 10' para este nivel (pieza asociada: 15').»
--     1 · 7' Z1 · 2' Z2 · 1' Z3 → 10'
--
-- Sobre un principal de 17'40" eso es el **36 %** de la sesión, no el 28 %. El
-- argumento no cambia de signo: cambia de tamaño, y a peor. Y lo que lo motiva
-- sigue igual — su texto YA lleva las tres partes
-- (`10' suaves + 4x40" progresivos + 5' suaves`), así que lo de delante es un
-- calentamiento delante de un calentamiento que él ya escribió, y encima sube a
-- Z3 antes de un rodaje de recuperación.
--
-- NO se borra ninguna pieza: los punteros se sueltan y las dos piezas siguen en
-- el catálogo colgando de otros 309 y 310 bloques.
-- ============================================================================

begin;

update public.workout_blocks b
   set is_whole_workout = true,
       default_warmup_session_id = null,
       default_cooldown_session_id = null
  from public.zones z, public.disciplines d, public.objectives o
 where b.zone_id = z.id
   and b.discipline_id = d.id
   and b.objective_id = o.id
   and z.code = 'Z1'
   and d.code = 'carrera'
   and o.code = 'mantenimiento';

commit;
