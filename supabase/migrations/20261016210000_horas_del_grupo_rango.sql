-- =============================================================================
-- 20261016210000_horas_del_grupo_rango.sql — El grupo decide las horas con la
-- MISMA forma que la ficha del atleta: referencia, mínimo y máximo.
-- =============================================================================
--
-- POR QUÉ (dueño, 16-oct-2026): «en el grupo me sale solo las horas de
-- referencia pero en el perfil de un atleta salen las mínimas y máximas; ¿por
-- qué en uno solo un valor y en el otro tres?». Las horas/semana son UN
-- concepto con tres números (`athletes.weekly_hours_target`,
-- `.min_weekly_hours`, `.max_weekly_hours`); el grupo solo guardaba el primero
-- y el motor mezclaba la referencia del grupo con el máximo de la ficha
-- («15 h/sem, máximo 13 h»).
--
-- QUÉ HACE
--   · `athlete_groups.min_weekly_hours` y `.max_weekly_hours`, numeric(4,1),
--     nulos (null = el grupo no lo fija), 0–40 como la referencia.
--   · Un CHECK de la curva por pares, cuando los dos lados están:
--     mínimo ≤ referencia ≤ máximo y mínimo ≤ máximo.
--   · RLS sin cambios: son columnas de una tabla que ya la tiene.
--
-- QUIÉN LO RESUELVE: `horasDelAtleta` (lib/periodization/horas-del-bloque.ts)
-- con `quienManda` (lib/grupos/quien-manda.ts): excepción del atleta → grupo →
-- ficha, los TRES números juntos (nunca la referencia de uno y el máximo de
-- otro).
--
-- SIN APLICAR, EL CÓDIGO FUNCIONA IGUAL: las lecturas piden las columnas y, si
-- la base responde 42703, lo recuerdan y leen sin ellas
-- (`conRangoDelGrupo`, lib/grupos/pertenencia.ts); guardar un mínimo o un
-- máximo del grupo sin ella se niega diciendo que falta esta migración.
--
-- Idempotente. Ensayo sin escribir nada:
-- `ENSAYO_20261016210000_horas_del_grupo_rango.sql`.
--
-- REVERTIR
--   alter table public.athlete_groups drop constraint if exists athlete_groups_horas_curva_check;
--   alter table public.athlete_groups drop column if exists min_weekly_hours;
--   alter table public.athlete_groups drop column if exists max_weekly_hours;
-- =============================================================================

alter table public.athlete_groups
  add column if not exists min_weekly_hours numeric(4, 1)
    check (min_weekly_hours is null or min_weekly_hours between 0 and 40);

alter table public.athlete_groups
  add column if not exists max_weekly_hours numeric(4, 1)
    check (max_weekly_hours is null or max_weekly_hours between 0 and 40);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'athlete_groups_horas_curva_check') then
    alter table public.athlete_groups
      add constraint athlete_groups_horas_curva_check check (
        (min_weekly_hours is null or weekly_hours_target is null or min_weekly_hours <= weekly_hours_target)
        and (weekly_hours_target is null or max_weekly_hours is null or weekly_hours_target <= max_weekly_hours)
        and (min_weekly_hours is null or max_weekly_hours is null or min_weekly_hours <= max_weekly_hours)
      );
  end if;
end $$;

comment on column public.athlete_groups.weekly_hours_target is
  'Horas/semana de referencia del grupo (null = no las fija). Con min/max_weekly_hours, la misma forma que la ficha; las resuelve horasDelAtleta.';
comment on column public.athlete_groups.min_weekly_hours is
  'Mínimo de horas/semana del grupo (null = no lo fija). Se hereda JUNTO a la referencia y el máximo (16-oct-2026).';
comment on column public.athlete_groups.max_weekly_hours is
  'Máximo de horas/semana del grupo (null = no lo fija): el techo del volumen y del aviso del mapa para sus atletas sin excepción (16-oct-2026).';
