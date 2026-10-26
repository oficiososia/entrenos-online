-- =============================================================================
-- LA TÉCNICA DEL GRUPO PARA ALGUNOS ATLETAS — `group_plan_slots.tecnica_como_el_grupo`
-- =============================================================================
--
-- 26-oct-2026, encargo del usuario: «adaptar la técnica por persona». En un
-- nado del grupo, cada atleta recibe los ejercicios de técnica de SU carencia
-- (la de su ficha, o la del grupo si no tiene), con la misma estructura, metros
-- y zona (`lib/grupos/tecnica-por-atleta.ts`, determinista, sin IA). El
-- entrenador lo ve en la tabla «Niveles» del modal del hueco y lo puede
-- deshacer por atleta: esta columna guarda a QUIÉN le deja el nado del grupo
-- tal cual en ese hueco.
--
-- Forma: un array de ids de atleta (`athletes.id`); null o vacío = a todos su
-- técnica. «Aplicar», «Ver como» y el modal la leen. «Duplicar» NO la copia (es
-- una decisión de ese hueco).
--
-- La RLS NO cambia (la política de `group_plan_slots` no mira columnas).
-- Idempotente. Aditiva. NO APLICADA: la aplica el dueño. Sin ella la app adapta
-- la técnica a todos y, al deshacerlo para un atleta, dice que falta esta migración.
-- Reversible:
--   alter table public.group_plan_slots drop column tecnica_como_el_grupo;
-- =============================================================================

alter table public.group_plan_slots
  add column if not exists tecnica_como_el_grupo jsonb
  check (tecnica_como_el_grupo is null or jsonb_typeof(tecnica_como_el_grupo) = 'array');

comment on column public.group_plan_slots.tecnica_como_el_grupo is
  'Atletas (ids) a los que este hueco les deja la técnica del grupo tal cual, sin adaptar a su carencia. null = a todos su técnica. Lo lee lib/grupos/tecnica-por-atleta.ts (26-oct-2026).';
