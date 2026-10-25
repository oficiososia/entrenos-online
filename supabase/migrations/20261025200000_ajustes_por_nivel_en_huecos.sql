-- =============================================================================
-- LOS AJUSTES POR NIVEL DE UN HUECO DEL GRUPO — `group_plan_slots.ajustes_por_nivel`
-- =============================================================================
--
-- 25-oct-2026, petición del usuario: «que pueda editar fácil los niveles; no
-- solo verlo sino editarlo». Un hueco del grupo se resuelve por nivel con su
-- escalera (cada atleta, el peldaño de la misma posición en SU nivel) y hasta
-- hoy cualquier cambio movía a TODOS los niveles. Esta columna guarda la
-- excepción de un nivel concreto, editada en la tabla «Niveles» del modal del
-- hueco: otro peldaño, un texto propio, o la duración / distancia de ese nivel.
--
-- Forma (la valida y la lee `lib/grupos/ajustes-por-nivel.ts`):
--   { "4": { "workoutId": 1234 }, "3": { "duracionS": 2400, "distanciaM": 7000 },
--     "2": { "titulo": "40' Z1" } }
-- La clave es el N del nivel (1-10); null = ningún ajuste. «Aplicar» y «Ver
-- como» le dan a cada atleta lo de su nivel (`resolverHueco`). «Duplicar» lo
-- copia con el hueco.
--
-- La RLS NO cambia (la política de `group_plan_slots` no mira columnas).
-- Idempotente. Aditiva. NO APLICADA: la aplica el dueño. Sin ella la app lee
-- los huecos como siempre y, al guardar un ajuste, dice que falta esta migración.
-- Reversible:
--   alter table public.group_plan_slots drop column ajustes_por_nivel;
-- =============================================================================

alter table public.group_plan_slots
  add column if not exists ajustes_por_nivel jsonb
  check (ajustes_por_nivel is null or jsonb_typeof(ajustes_por_nivel) = 'object');

comment on column public.group_plan_slots.ajustes_por_nivel is
  'Lo que el entrenador corrigió para un NIVEL concreto del hueco (clave = N del nivel): workoutId, titulo, duracionS, distanciaM. null = ninguno. Lo lee lib/grupos/ajustes-por-nivel.ts (25-oct-2026).';
