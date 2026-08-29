-- ============================================================================
-- BARRIDO «EL BLOQUE ES EL ENTRENO COMPLETO» — TRAMO C · BICI Y CARRERA Z1 · ACTIVAR
--
-- Aprobado por el entrenador el 2026-08-29. Tercero y último de los tramos.
--
-- Procedencia y evidencia: `PROPUESTA_NO_APLICADA_barrido_entreno_completo.sql`.
-- Estado anterior:         `scripts/eval/_barrido-estado-antes.json`.
-- Revertir:                `REVERTIR_NO_APLICADA_barrido_entreno_completo.sql`.
--
-- ── EL `WHERE`, COMPROBADO ANTES DE APLICAR ─────────────────────────────────
-- Dos vías independientes: **20 bloques** (10 de bici + 10 de carrera), los 20
-- con calentamiento y con vuelta a la calma, y los 20 con la MISMA rampa.
--
-- Evidencia: 87 de 87 de sus Z1 puras de bici y 74 de 79 de carrera se
-- prescriben SIN ESCRIBIR MONTAJE — el entreno es un número de minutos.
--
-- ── ES EL TRAMO CON MENOS APOYO DOCTRINAL DIRECTO, Y SE DICE ────────────────
-- El contenido de estos 20 bloques no lo escribió él: es `machine_generated`,
-- la interpolación de `20260625180000_families_z1_z2_aerobic_base.sql`. Si la
-- Fase 2 del diseño de la Z1 rehace ese contenido, este tramo se revisa
-- entonces. Se aplica porque él lo aprobó sabiéndolo, y se deshace con el mismo
-- interruptor de la ficha del bloque.
--
-- NO se borra ninguna pieza: sólo se sueltan los punteros.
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
   and d.code in ('ciclismo', 'carrera')
   and o.code = 'desarrollo_activar';

commit;
