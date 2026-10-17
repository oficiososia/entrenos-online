-- =============================================================================
-- EL MARCO EDITADO DE UNA SESIÓN PEDIDA (APLICADA el 17-oct-2026)
-- =============================================================================
--
-- Lo pidió el entrenador el 17-oct-2026: en «Pide un entreno» (el pop-up
-- «Nueva sesión» del atleta y del grupo), «lo que se copia» es un cuadro con
-- la sesión entera y quiere poder editarla TODA, no solo la principal:
--   30’ Z1-Z2 / 20’ progresivo / 3x6' PZ4 r=4' PZ1 / 30’ Z1-Z2 / 10’ Z1.
--
-- Lo que se guarda es el MARCO editado —lo de ANTES y lo de DESPUÉS de la
-- principal, una parte por línea—, nunca la sesión congelada: la principal es
-- el peldaño de la biblioteca de CADA nivel y en el grupo cada atleta recibe
-- la de su nivel. Forma (validada en el código con zod,
-- `lib/workouts/marco-editado.ts`):
--   { "antes": ["30’ Z1-Z2", "20’ progresivo"], "despues": ["30’ Z1-Z2", "10’ Z1"] }
-- NULL = el marco calculado, como hasta hoy (calentamiento del bloque escalado
-- + el resto hasta la duración pedida + vuelta; `componerSesionParaCopiar`).
-- Solo se escribe si difiere del calculado.
--
--   · `workout_assignments.marco_editado`: la fila del atleta. Lo escribe
--     «Poner» del pop-up del atleta y «Aplicar» del plan del grupo. Al copiar,
--     exportar y ver la sesión: `antes` + la principal de SU nivel + `despues`.
--   · `group_plan_slots.marco_editado`: el hueco del grupo. Lo escribe «Poner»
--     del pop-up del grupo y viaja a cada atleta al «Aplicar», igual que la
--     duración pedida (`duracion_pedida_s`).
--
-- Sin esta migración el código sigue funcionando: el 42703 de la columna se
-- detecta, la sesión se pone igual sin el marco y se avisa «falta aplicar un
-- cambio» (`MENSAJE_MARCO_PENDIENTE`, lib/workouts/marco-editado-queries.ts).
--
-- Solo añade columnas nulas: no cambia ninguna fila, ni políticas RLS (las de
-- las dos tablas ya cubren toda la fila), ni funciones.
--
-- Reversible:
--   alter table public.workout_assignments drop column if exists marco_editado;
--   alter table public.group_plan_slots drop column if exists marco_editado;
-- =============================================================================

alter table public.workout_assignments
  add column if not exists marco_editado jsonb null;

alter table public.group_plan_slots
  add column if not exists marco_editado jsonb null;

comment on column public.workout_assignments.marco_editado is
  'Marco editado por el entrenador en «Pide un entreno» (17-oct-2026): {"antes": [líneas], "despues": [líneas]} alrededor de la principal de SU nivel. NULL = el marco calculado.';

comment on column public.group_plan_slots.marco_editado is
  'Marco editado por el entrenador en «Pide un entreno» (17-oct-2026): {"antes": [líneas], "despues": [líneas]}; viaja a cada atleta al «Aplicar», alrededor de la principal de su nivel. NULL = el marco calculado.';
