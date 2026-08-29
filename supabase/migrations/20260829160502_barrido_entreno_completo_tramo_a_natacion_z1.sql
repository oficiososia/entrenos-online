-- ============================================================================
-- BARRIDO «EL BLOQUE ES EL ENTRENO COMPLETO» — TRAMO A · NATACIÓN Z1
--
-- Aprobado por el entrenador el 2026-08-29. Se aplica TRAMO A TRAMO, no de
-- golpe: los tres UPDATE de la propuesta son independientes y no comparten
-- estado, así que cada uno entra y se comprueba por separado.
--
-- Procedencia y evidencia: `PROPUESTA_NO_APLICADA_barrido_entreno_completo.sql`.
-- Capacidad:               `20260829140000_bloque_es_el_entreno_completo.sql`.
-- Estado anterior:         `scripts/eval/_barrido-estado-antes.json`.
-- Revertir:                `REVERTIR_NO_APLICADA_barrido_entreno_completo.sql`.
--
-- ── EL `WHERE`, COMPROBADO ANTES DE APLICAR ─────────────────────────────────
-- Por DOS vías independientes que dan lo mismo — PostgREST paginado con
-- `.range()` contrastado contra `count: exact`, y SQL directo:
-- **20 bloques**, los 20 con las dos piezas ya en NULL.
--
-- Este tramo NO SUELTA NADA. Lo único que cambia es que dejan de ser un hueco
-- indistinguible de los 20 bloques de natación Z4 que también están vacíos y
-- que sí necesitan calentamiento. Es el tramo sin coste.
--
-- Y es el que tiene que ir PRIMERO: el reparto ya sabe no proponerle pieza a un
-- bloque marcado (`reparto-calentamientos.ts`, `sinPropuesta: "entreno_completo"`),
-- pero sólo si está marcado ANTES de correrlo. Al revés, el reenganche les
-- colgaría una pieza que luego habría que quitarles.
-- ============================================================================

begin;

update public.workout_blocks b
   set is_whole_workout = true
  from public.zones z, public.disciplines d, public.objectives o
 where b.zone_id = z.id
   and b.discipline_id = d.id
   and b.objective_id = o.id
   and z.code = 'Z1'
   and d.code = 'natacion'
   and o.code in ('desarrollo_activar', 'desarrollo_progresion')
   and b.default_warmup_session_id is null
   and b.default_cooldown_session_id is null;   -- guarda: si alguien les puso
                                                -- pieza entre medias, no se le
                                                -- quita por sorpresa.

commit;
