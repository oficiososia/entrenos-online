-- =============================================================================
-- LOS PROBLEMAS DE TÉCNICA DE NATACIÓN DEL ATLETA Y DEL GRUPO (APLICADA el 17-oct-2026)
-- =============================================================================
--
-- Lo pidió el entrenador el 17-oct-2026: guardar los problemas de técnica de
-- natación de cada atleta («se le cae el codo en el agarre», «patada floja»,
-- «respiración bilateral», «se le va la cadera») y, en el GRUPO, lo que se
-- trabaja en técnica, para que Swim Pro meta los ejercicios adecuados.
--
-- Vocabulario REUTILIZADO, no nuevo: las claves de carencia del repertorio
-- (`SWIM_CARENCIA_CODES`, lib/ai/swim/technique-drills.ts). Forma (validada en
-- el código, `lib/athletes/tecnica-natacion.ts`):
--   { "carencias": ["agarre_codo_caido", "patada"], "nota": "texto libre" }
-- NULL = nada guardado. `performance_limiter_swim` no sirve: es un enum
-- fisiológico (vo2max · economy · strength · none).
--
--   · `athletes.tecnica_natacion`: las del atleta (su ficha, «Técnica de natación»).
--   · `athlete_groups.tecnica_natacion`: lo que se trabaja en el grupo
--     (pestaña Grupo). No se hereda a los atletas: en un turno del grupo
--     Swim Pro usa las del grupo; si no hay, ninguna.
--
-- Sin esta migración el código sigue funcionando: el 42703 de la columna se
-- detecta, la ficha se pinta con el aviso y guardar dice «falta aplicar un
-- cambio» (`MENSAJE_TECNICA_PENDIENTE`, lib/athletes/tecnica-natacion-queries.ts).
--
-- Solo añade columnas nulas: no cambia ninguna fila, ni políticas RLS (las de
-- las dos tablas ya cubren toda la fila), ni funciones.
--
-- Reversible:
--   alter table public.athletes drop column if exists tecnica_natacion;
--   alter table public.athlete_groups drop column if exists tecnica_natacion;
-- =============================================================================

alter table public.athletes
  add column if not exists tecnica_natacion jsonb null;

alter table public.athlete_groups
  add column if not exists tecnica_natacion jsonb null;

comment on column public.athletes.tecnica_natacion is
  'Problemas de técnica de natación del atleta (17-oct-2026): {"carencias": [claves de technique-drills.ts], "nota": texto}. NULL = nada guardado.';

comment on column public.athlete_groups.tecnica_natacion is
  'Lo que se trabaja en técnica de natación en el grupo (17-oct-2026): {"carencias": [claves de technique-drills.ts], "nota": texto}. NULL = nada guardado.';
