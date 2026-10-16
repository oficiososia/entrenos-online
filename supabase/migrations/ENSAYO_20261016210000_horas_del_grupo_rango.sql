-- =============================================================================
-- ENSAYO de 20261016210000_horas_del_grupo_rango.sql — NO deja nada escrito
-- =============================================================================
--
-- Pégalo ENTERO en el editor SQL de Supabase y ejecútalo. Va todo dentro de un
-- bloque DO que TERMINA EN ERROR a propósito: el error deshace la migración y
-- la prueba. El mensaje del error ES el resultado. Debe decir exactamente:
--
--   ENSAYO (nada se ha guardado): columnas=2 curva=1 grupos_intactos=1 rango_valido=permitido minimo_sobre_ref=bloqueado ref_sobre_maximo=bloqueado
--
-- (columnas: existen `min_weekly_hours` y `max_weekly_hours`; curva: el CHECK
-- `athlete_groups_horas_curva_check` está; grupos_intactos: ningún grupo que
-- había gana mínimo ni máximo (1 = sí); rango_valido: 6 ≤ 10 ≤ 13 entra;
-- minimo_sobre_ref: un mínimo por encima de la referencia no; ref_sobre_maximo:
-- una referencia por encima del máximo tampoco.)
-- Si dice otra cosa, NO apliques la migración y avísame.
--
-- El bloque entre $mig$ es COPIA LITERAL del cuerpo de la migración (lo
-- comprueba lib/grupos/horas-del-grupo-migracion.test.ts, que además ejecuta
-- este ensayo sobre un Postgres en memoria).
-- =============================================================================

do $ensayo$
declare
  v_coach uuid;
  v_columnas int;
  v_curva int;
  v_intactos int;
  v_valido text := 'bloqueado';
  v_min text := 'permitido';
  v_max text := 'permitido';
begin
  select coach_id into v_coach from public.athlete_groups order by created_at limit 1;

  execute $mig$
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
$mig$;

  select count(*) into v_columnas from information_schema.columns
  where table_schema = 'public' and table_name = 'athlete_groups'
    and column_name in ('min_weekly_hours', 'max_weekly_hours');
  select count(*) into v_curva from pg_constraint where conname = 'athlete_groups_horas_curva_check';
  execute 'select (count(*) filter (where min_weekly_hours is not null or max_weekly_hours is not null) = 0)::int from public.athlete_groups'
    into v_intactos;

  begin
    execute 'insert into public.athlete_groups (coach_id, name, weekly_hours_target, min_weekly_hours, max_weekly_hours) values ($1, $2, 10, 6, 13)'
      using v_coach, 'ENSAYO rango válido';
    v_valido := 'permitido';
  exception when check_violation then
    v_valido := 'bloqueado';
  end;
  begin
    execute 'insert into public.athlete_groups (coach_id, name, weekly_hours_target, min_weekly_hours) values ($1, $2, 10, 11)'
      using v_coach, 'ENSAYO mínimo sobre la referencia';
  exception when check_violation then
    v_min := 'bloqueado';
  end;
  begin
    execute 'insert into public.athlete_groups (coach_id, name, weekly_hours_target, max_weekly_hours) values ($1, $2, 15, 13)'
      using v_coach, 'ENSAYO referencia sobre el máximo';
  exception when check_violation then
    v_max := 'bloqueado';
  end;

  raise exception 'ENSAYO (nada se ha guardado): columnas=% curva=% grupos_intactos=% rango_valido=% minimo_sobre_ref=% ref_sobre_maximo=%',
    v_columnas, v_curva, v_intactos, v_valido, v_min, v_max;
end $ensayo$;
