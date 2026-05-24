-- Fase 3 — Biblioteca: RPC para filtrar workouts con paginación + búsqueda fulltext.
-- Aplicar con Supabase MCP `apply_migration` (o psql).
-- Sin esta función la página /library no devuelve resultados.

create or replace function public.filter_workouts(
  p_disc text[] default null,
  p_zone text[] default null,
  p_obj text[] default null,
  p_lvl int[] default null,
  p_q text default null,
  p_limit int default 50,
  p_offset int default 0
) returns table (
  id int,
  variation_index smallint,
  description text,
  block_id int,
  target_duration_seconds int,
  target_volume_meters int,
  notes text,
  disc_code text,
  disc_name text,
  disc_order smallint,
  zone_code text,
  zone_order smallint,
  obj_code text,
  obj_name text,
  obj_order smallint,
  level_n smallint,
  total_count bigint
) language sql stable as $$
  with filtered as (
    select
      w.id,
      w.variation_index,
      w.description,
      wb.id as block_id,
      wb.target_duration_seconds,
      wb.target_volume_meters,
      wb.notes,
      d.code as disc_code,
      d.name as disc_name,
      d.order_index as disc_order,
      z.code as zone_code,
      z.order_index as zone_order,
      o.code as obj_code,
      o.name as obj_name,
      o.order_index as obj_order,
      al.n as level_n
    from public.workouts w
    join public.workout_blocks wb on wb.id = w.block_id
    join public.disciplines d on d.id = wb.discipline_id
    join public.zones z on z.id = wb.zone_id
    join public.objectives o on o.id = wb.objective_id
    join public.athlete_levels al on al.id = wb.level_id
    where (p_disc is null or d.code = any(p_disc))
      and (p_zone is null or z.code = any(p_zone))
      and (p_obj is null or o.code = any(p_obj))
      and (p_lvl is null or al.n = any(p_lvl))
      and (
        p_q is null
        or btrim(p_q) = ''
        or to_tsvector('spanish', w.description) @@ plainto_tsquery('spanish', p_q)
      )
  )
  select
    f.id,
    f.variation_index,
    f.description,
    f.block_id,
    f.target_duration_seconds,
    f.target_volume_meters,
    f.notes,
    f.disc_code,
    f.disc_name,
    f.disc_order,
    f.zone_code,
    f.zone_order,
    f.obj_code,
    f.obj_name,
    f.obj_order,
    f.level_n,
    count(*) over () as total_count
  from filtered f
  order by f.disc_order, f.level_n, f.zone_order, f.obj_order, f.variation_index
  limit p_limit offset p_offset;
$$;

grant execute on function public.filter_workouts(
  text[], text[], text[], int[], text, int, int
) to anon, authenticated;

-- Variación count por bloque, útil para mostrar "Variación #N de M" en el detalle.
create or replace function public.workout_block_variation_count(p_block_id int)
returns int
language sql stable as $$
  select count(*)::int from public.workouts where block_id = p_block_id;
$$;

grant execute on function public.workout_block_variation_count(int) to anon, authenticated;
