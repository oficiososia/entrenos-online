-- ROLLBACK de `supabase/migrations/20260812210000_compose_swim_warmups_from_his_series.sql`
--
-- Borra SOLO los 5 calentamientos COMPUESTOS del 2026-08-12 y, por CASCADE,
-- sus 12 series. Generado contra el estado REAL de la BD ANTES de aplicar nada.
--
-- NO CONFUNDIR con los otros rollbacks de calentamientos en `scripts/`:
--   · tmp-rollback-recomposicion-calentamientos-20260812.sql → las 46 piezas RECOMPUESTAS (suyas, literales).
--   · tmp-rollback-reenganche-calentamientos-20260812.sql    → los 92 bloques reenganchados.
--   · tmp-rollback-calentamientos-natacion-20260811.sql      → la migración origen entera.
-- Este NO toca ninguna de esas tres cosas: la migración que deshace SOLO INSERTA.
--
-- SEGURO POR CONSTRUCCIÓN:
--   · Los 5 ids van listados uno a uno (deterministas, sha256 de la composición).
--   · `session_segments.session_id` es ON DELETE CASCADE → las series se van solas.
--   · `workout_blocks.default_warmup_session_id` es ON DELETE SET NULL, pero el aviso de
--     abajo ABORTA si alguien enganchó una: nadie debe quedarse sin calentamiento por deshacer.
--
--   psql "$DATABASE_URL" -f scripts/tmp-rollback-composicion-calentamientos-20260812.sql

begin;

create temporary table _compuestas_20260812 (id uuid primary key);
insert into _compuestas_20260812 (id) values
  ('2461e92c-f290-4b2a-81a6-1ce7663e263b'),  -- 350 m · 2 series · act=1
  ('dbf2c84b-dbe4-48d1-8ef1-7d1d6a415ef5'),  -- 550 m · 2 series · act=1
  ('fe58a4ed-a969-485c-8177-3af4e9aa4835'),  -- 700 m · 2 series · act=1
  ('a53ed94a-018d-4dbf-8d41-c8e88432517a'),  -- 1000 m · 3 series · act=1
  ('123d0ea0-cd32-4652-83c1-205bf3dc6dae');  -- 1100 m · 3 series · act=1

do $$
declare v_enganchados int; v_overrides int;
begin
  select count(*) into v_enganchados from public.workout_blocks b
    join _compuestas_20260812 c on c.id = b.default_warmup_session_id;
  select count(*) into v_overrides from public.workout_assignments a
    join _compuestas_20260812 c on c.id = a.override_warmup_session_id;
  if v_enganchados > 0 or v_overrides > 0 then
    raise exception 'Abortado: % bloque(s) y % asignacion(es) usan una pieza compuesta. Reengancha antes de borrarlas.', v_enganchados, v_overrides;
  end if;
end $$;

delete from public.workout_sessions ws using _compuestas_20260812 c where ws.id = c.id;

do $$
declare v int;
begin
  select count(*) into v from public.workout_sessions where notes like '%[compuesto-de-sus-series-20260812]%';
  if v <> 0 then raise exception 'Quedan % piezas compuestas sin borrar', v; end if;
end $$;

commit;
