-- Transiciones multitransición (20-dic-2026, fase 9 del rediseño de la
-- biblioteca). NO APLICADA.
--
-- Plan: docs/biblioteca-plan.md (fase 9). Deshacer: REVERTIR_NO_APLICADA_transiciones_multitransicion.sql.
-- Tests: lib/library/transiciones/migracion-transiciones.test.ts (PGlite).
--
-- Una transición se guarda como UNA sesión (`workout_sessions`) con sus tramos
-- en `session_segments`, cada uno con su disciplina (`discipline_id`, ya
-- existe). Lo que falta es repetir los bricks: «3 × (20' bici T 3 km carrera)
-- con 3' entre bricks». Tres columnas, en los tramos que se repiten:
--   · `brick_grupo`       — los tramos con el mismo número forman UN brick;
--   · `brick_vueltas`     — cuántas veces se repite ese brick (igual en todo el grupo);
--   · `brick_descanso_s`  — el descanso propio entre vuelta y vuelta.
-- Lo que no es brick (calentamiento, vuelta a la calma) las deja a NULL.
-- No se toca ninguna política: van con las de `session_segments` de siempre.

begin;

alter table public.session_segments
  add column brick_grupo smallint
    constraint session_segments_brick_grupo_rango check (brick_grupo is null or brick_grupo between 1 and 20),
  add column brick_vueltas smallint
    constraint session_segments_brick_vueltas_rango check (brick_vueltas is null or brick_vueltas between 1 and 30),
  add column brick_descanso_s integer
    constraint session_segments_brick_descanso_rango check (brick_descanso_s is null or brick_descanso_s between 0 and 3600);

-- Las vueltas y el descanso solo tienen sentido dentro de un brick.
alter table public.session_segments
  add constraint session_segments_brick_completo
    check (brick_grupo is not null or (brick_vueltas is null and brick_descanso_s is null));

comment on column public.session_segments.brick_grupo is
  'Transiciones: los tramos con el mismo número forman un brick que se repite brick_vueltas veces.';

commit;
