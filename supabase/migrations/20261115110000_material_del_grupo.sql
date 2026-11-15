-- =============================================================================
-- EL MATERIAL DEL GRUPO: `athlete_groups.equipment_profile`
-- =============================================================================
--
-- QUÉ. El grupo guarda su «Material y entorno» con la MISMA forma que el
-- atleta (`athletes.equipment_profile`, JSONB; claves en
-- `lib/athletes/injuries.ts` → `EquipmentProfile`, documentadas en
-- `docs/bd/JSONB_SCHEMAS.md`). NULL = el grupo no lo decide.
--
-- POR QUÉ. Encargo del entrenador (15-nov-2026): lo que el atleta no ponga en
-- su ficha lo marca el grupo. La herencia va por apartado y la resuelve el
-- código (`materialQueRige`, lib/grupos/material-del-grupo.ts).
--
-- SEGURIDAD. Es una columna más de `athlete_groups`: la cubren las políticas
-- RLS que ya tiene la fila (el entrenador dueño del grupo). Sin políticas
-- nuevas.
--
-- SIN APLICARLA. El código la lee fail-soft: sin la columna, el grupo no
-- aporta material (como hasta hoy) y su tarjeta avisa de la migración.
-- =============================================================================

alter table public.athlete_groups
  add column if not exists equipment_profile jsonb;

comment on column public.athlete_groups.equipment_profile is
  'Material y entorno del grupo (misma forma que athletes.equipment_profile). Lo hereda por apartado el atleta que no puso nada en ese apartado (lib/grupos/material-del-grupo.ts). NULL = el grupo no lo decide.';
