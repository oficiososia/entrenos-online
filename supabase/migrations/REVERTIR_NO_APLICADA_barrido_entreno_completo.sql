-- ============================================================================
-- REVERTIR EL BARRIDO «EL BLOQUE ES EL ENTRENO COMPLETO» — LOS TRES TRAMOS
--
-- NO SE APLICA por sí solo: es el botón de marcha atrás de
-- `20260829160000` / `20260829160100` / `20260829160200`.
--
-- ── PROBADO, NO PROMETIDO ───────────────────────────────────────────────────
-- Se ejecutó contra producción tramo a tramo el 2026-08-29: tras cada tramo se
-- revirtió, se comprobó que el estado volvía EXACTAMENTE al volcado de
-- `scripts/eval/_barrido-estado-antes.json` (50 filas, comparación campo a
-- campo), y sólo entonces se volvió a aplicar.
--
-- ── EL ORDEN DENTRO DE CADA UPDATE NO ES DECORATIVO ─────────────────────────
-- La marca se quita Y las piezas se devuelven en la MISMA sentencia. Hacerlo en
-- dos pasos, devolviendo las piezas antes de quitar la marca, lo tumba la
-- restricción `workout_blocks_entreno_completo_sin_piezas`, que prohíbe una
-- fila marcada con pieza colgada. Un `update` es atómico: los dos campos
-- cambian a la vez y la restricción sólo mira el resultado.
--
-- ── LAS DOS PIEZAS QUE SE DEVUELVEN ─────────────────────────────────────────
-- Son las mismas para los 30 bloques de B y C — comprobado antes de soltarlas:
-- un solo id de calentamiento y uno de vuelta a la calma en las 30 filas.
--   3831efdf-9e28-4c6c-bb82-8e735f9db4e0
--       Calentamiento bici/carrera · rampa progresiva 15' (Z1→Z2→Z3)
--   eef5e5e3-7d35-40cf-8f10-6ad6725d542b
--       Vuelta a la calma bici/carrera · 10' Z1 suave
-- Ninguna se borró nunca: siguen en el catálogo colgando de otros 309 y 310
-- bloques. Marcar un bloque suelta su puntero, no la pieza.
--
-- El tramo A no devuelve piezas porque nunca las tuvo: sus 20 bloques estaban
-- con las dos en NULL antes del barrido.
--
-- SIN PREFIJO DE FECHA A PROPOSITO: asi `supabase db push` NO lo recoge.
--   Un fichero que DESHACE lo aplicado, con nombre de migracion, se ejecutaria
--   en el siguiente empuje y borraria el trabajo. Misma convencion que
--   `PROPUESTA_NO_APLICADA_*.sql`. Se corre A MANO y solo si el entrenador lo pide.
-- ============================================================================

begin;

-- ── TRAMO A · natación Z1 — no tenía piezas: sólo se quita la marca ─────────
update public.workout_blocks b
   set is_whole_workout = false
  from public.zones z, public.disciplines d, public.objectives o
 where b.zone_id = z.id
   and b.discipline_id = d.id
   and b.objective_id = o.id
   and z.code = 'Z1'
   and d.code = 'natacion'
   and o.code in ('desarrollo_activar', 'desarrollo_progresion');

-- ── TRAMO B · carrera Z1 mantenimiento — marca fuera y piezas de vuelta ─────
update public.workout_blocks b
   set is_whole_workout = false,
       default_warmup_session_id = '3831efdf-9e28-4c6c-bb82-8e735f9db4e0',
       default_cooldown_session_id = 'eef5e5e3-7d35-40cf-8f10-6ad6725d542b'
  from public.zones z, public.disciplines d, public.objectives o
 where b.zone_id = z.id
   and b.discipline_id = d.id
   and b.objective_id = o.id
   and z.code = 'Z1'
   and d.code = 'carrera'
   and o.code = 'mantenimiento';

-- ── TRAMO C · bici y carrera Z1 activar ────────────────────────────────────
update public.workout_blocks b
   set is_whole_workout = false,
       default_warmup_session_id = '3831efdf-9e28-4c6c-bb82-8e735f9db4e0',
       default_cooldown_session_id = 'eef5e5e3-7d35-40cf-8f10-6ad6725d542b'
  from public.zones z, public.disciplines d, public.objectives o
 where b.zone_id = z.id
   and b.discipline_id = d.id
   and b.objective_id = o.id
   and z.code = 'Z1'
   and d.code in ('ciclismo', 'carrera')
   and o.code = 'desarrollo_activar';

commit;

-- ============================================================================
-- COMPROBACIÓN DE QUE LA MARCHA ATRÁS LLEGÓ ENTERA
-- ============================================================================
--   select z.code, d.code, o.code, count(*) as bloques,
--          count(b.default_warmup_session_id) as con_calentamiento,
--          count(*) filter (where b.is_whole_workout) as marcados
--     from public.workout_blocks b
--     join public.zones z       on z.id = b.zone_id
--     join public.disciplines d on d.id = b.discipline_id
--     join public.objectives o  on o.id = b.objective_id
--    where z.code = 'Z1'
--    group by 1,2,3 order by 1,2,3;
--
--   → Z1 natación activar/progresión: 10 + 10 bloques,  0 con calentamiento, 0 marcados
--     Z1 carrera mantenimiento:       10 bloques,      10 con calentamiento, 0 marcados
--     Z1 bici/carrera activar:        10 + 10 bloques, 10 + 10 con calent.,  0 marcados
