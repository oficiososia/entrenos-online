-- =============================================================================
-- ENSAYO de 20261016180000_segundo_bloque_por_celda.sql — NO deja nada escrito
-- =============================================================================
--
-- Pégalo ENTERO en el editor SQL de Supabase y ejecútalo. Va todo dentro de un
-- bloque DO que TERMINA EN ERROR a propósito: el error deshace la migración y
-- la prueba. El mensaje del error ES el resultado. Debe decir exactamente:
--
--   ENSAYO (nada se ha guardado): columna=1 unico_viejo=0 unico_nuevo=1 sin_bloque_n=1 segundo_bloque=permitido repetido=bloqueado
--
-- (columna: existe `bloque_n`; unico_viejo: el UNIQUE de las cuatro columnas
-- ya no está; unico_nuevo: el de las cinco, sí; sin_bloque_n: todos los
-- bloques que había son el 1 (1 = sí); segundo_bloque: un segundo bloque en la
-- coordenada del primero entra; repetido: un tercero con el MISMO número, no.)
-- Si dice otra cosa, NO apliques la migración y avísame.
--
-- El bloque entre $mig$ es COPIA LITERAL del cuerpo de la migración (lo
-- comprueba lib/library/segundo-bloque-migracion.test.ts, que además ejecuta
-- este ensayo sobre un Postgres en memoria).
-- =============================================================================

do $ensayo$
declare
  v_b record;
  v_columna int;
  v_viejo int;
  v_nuevo int;
  v_sin_bloque_n int;
  v_segundo text := 'bloqueado';
  v_repetido text := 'permitido';
begin
  select discipline_id, zone_id, objective_id, level_id, owner_user_id into v_b
  from public.workout_blocks order by id limit 1;

  execute $mig$
alter table public.workout_blocks
  add column if not exists bloque_n smallint not null default 1;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'workout_blocks_bloque_n_check') then
    alter table public.workout_blocks
      add constraint workout_blocks_bloque_n_check check (bloque_n between 1 and 9);
  end if;
end $$;

alter table public.workout_blocks
  drop constraint if exists workout_blocks_discipline_id_zone_id_objective_id_level_id_key;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'workout_blocks_coordenada_bloque_key') then
    alter table public.workout_blocks
      add constraint workout_blocks_coordenada_bloque_key
      unique (discipline_id, zone_id, objective_id, level_id, bloque_n);
  end if;
end $$;

comment on column public.workout_blocks.bloque_n is
  'Número de bloque de la celda en ese nivel (1 = el de siempre). Un nivel con sus diez llenos abre el 2 (Pide un entreno, 16-oct-2026).';
$mig$;

  select count(*) into v_columna from information_schema.columns
  where table_schema = 'public' and table_name = 'workout_blocks' and column_name = 'bloque_n';
  select count(*) into v_viejo from pg_constraint
  where conname = 'workout_blocks_discipline_id_zone_id_objective_id_level_id_key';
  select count(*) into v_nuevo from pg_constraint where conname = 'workout_blocks_coordenada_bloque_key';
  execute 'select (count(*) filter (where bloque_n <> 1) = 0)::int from public.workout_blocks' into v_sin_bloque_n;

  begin
    execute 'insert into public.workout_blocks (discipline_id, zone_id, objective_id, level_id, owner_user_id, bloque_n) values ($1, $2, $3, $4, $5, 2)'
      using v_b.discipline_id, v_b.zone_id, v_b.objective_id, v_b.level_id, v_b.owner_user_id;
    v_segundo := 'permitido';
  exception when unique_violation then
    v_segundo := 'bloqueado';
  end;
  begin
    execute 'insert into public.workout_blocks (discipline_id, zone_id, objective_id, level_id, owner_user_id, bloque_n) values ($1, $2, $3, $4, $5, 2)'
      using v_b.discipline_id, v_b.zone_id, v_b.objective_id, v_b.level_id, v_b.owner_user_id;
  exception when unique_violation then
    v_repetido := 'bloqueado';
  end;

  raise exception 'ENSAYO (nada se ha guardado): columna=% unico_viejo=% unico_nuevo=% sin_bloque_n=% segundo_bloque=% repetido=%',
    v_columna, v_viejo, v_nuevo, v_sin_bloque_n, v_segundo, v_repetido;
end $ensayo$;
