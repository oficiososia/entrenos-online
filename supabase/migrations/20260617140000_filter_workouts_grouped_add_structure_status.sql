-- Biblioteca: añade structure_status a filter_workouts_grouped (8-arg canónica) y filter_workouts.
--
-- RETURNS TABLE cambia (añade una columna), por lo que PostgreSQL requiere
-- DROP + CREATE para ambas funciones (create or replace no puede cambiar la
-- lista de columnas devueltas).
--
-- Para filter_workouts_grouped existían DOS overloads en producción:
--   • Obsoleta 7-arg (sin p_tags, level_n smallint, partition by group_key)
--   • Live 8-arg (con p_tags, level_n integer, partition by disc_code, group_key)
-- Ambas se eliminan y se recrea SÓLO la canónica 8-arg con structure_status.

-- ────────────────────────────────────────────────────────────────────────────
-- 1. filter_workouts_grouped  — drop ambos overloads, crear canónica 8-arg
-- ────────────────────────────────────────────────────────────────────────────

drop function if exists public.filter_workouts_grouped(
  text, text[], text[], text[], int[], text, int
);

drop function if exists public.filter_workouts_grouped(
  text, text[], text[], text[], int[], text, int, text[]
);

create function public.filter_workouts_grouped(
  p_group text default 'zone',
  p_disc text[] default null,
  p_zones text[] default null,
  p_obj text[] default null,
  p_lvl integer[] default null,
  p_q text default null,
  p_per_group_limit integer default 24,
  p_tags text[] default null
) returns table (
  id integer,
  variation_index smallint,
  description text,
  block_id integer,
  target_duration_seconds integer,
  target_volume_meters integer,
  notes text,
  disc_code text,
  disc_name text,
  disc_order smallint,
  zone_code text,
  zone_order smallint,
  obj_code text,
  obj_name text,
  obj_order smallint,
  level_n integer,
  group_key text,
  group_label text,
  group_order integer,
  group_count bigint,
  total_count bigint,
  structure_status text
) language sql stable as $$
  with filtered as (
    select
      w.id, w.variation_index, w.description,
      wb.id as block_id, wb.target_duration_seconds, wb.target_volume_meters, wb.notes,
      d.code as disc_code, d.name as disc_name, d.order_index as disc_order,
      z.code as zone_code, z.order_index as zone_order,
      o.code as obj_code, o.name as obj_name, o.order_index as obj_order,
      al.n as level_n,
      w.structure_status
    from public.workouts w
    join public.workout_blocks wb on wb.id = w.block_id
    join public.disciplines d on d.id = wb.discipline_id
    join public.zones z on z.id = wb.zone_id
    join public.objectives o on o.id = wb.objective_id
    join public.athlete_levels al on al.id = wb.level_id
    where (p_disc is null or d.code = any(p_disc))
      and (p_zones is null or z.code = any(p_zones))
      and (p_obj is null or o.code = any(p_obj))
      and (p_lvl is null or al.n = any(p_lvl))
      and (p_q is null or btrim(p_q) = '' or to_tsvector('spanish', w.description) @@ plainto_tsquery('spanish', p_q))
      and (
        p_tags is null
        or array_length(p_tags, 1) = 0
        or (
          select count(distinct wt.code)
          from workout_tag_assignments wta
          join workout_tags wt on wt.id = wta.tag_id
          where wta.block_id = wb.id and wt.code = any(p_tags)
        ) = array_length(p_tags, 1)
      )
  ),
  with_group as (
    select
      f.*,
      case p_group when 'level' then 'L' || lpad(f.level_n::text, 2, '0') when 'objective' then f.obj_code else f.zone_code end as group_key,
      case p_group when 'level' then 'Nivel ' || f.level_n::text when 'objective' then f.obj_name else f.zone_code end as group_label,
      case p_group when 'level' then f.level_n::int when 'objective' then f.obj_order::int else f.zone_order::int end as group_order
    from filtered f
  ),
  with_counts as (
    select
      g.*,
      count(*) over (partition by g.disc_code, g.group_key) as group_count,
      count(*) over () as total_count,
      row_number() over (partition by g.disc_code, g.group_key order by g.level_n, g.zone_order, g.obj_order, g.variation_index) as rn_in_group
    from with_group g
  )
  select
    c.id, c.variation_index, c.description, c.block_id,
    c.target_duration_seconds, c.target_volume_meters, c.notes,
    c.disc_code, c.disc_name, c.disc_order,
    c.zone_code, c.zone_order,
    c.obj_code, c.obj_name, c.obj_order,
    c.level_n, c.group_key, c.group_label, c.group_order,
    c.group_count, c.total_count,
    c.structure_status
  from with_counts c
  where p_per_group_limit <= 0 or c.rn_in_group <= p_per_group_limit
  order by c.disc_order asc, c.group_order asc, c.level_n, c.zone_order, c.obj_order, c.variation_index;
$$;

grant execute on function public.filter_workouts_grouped(
  text, text[], text[], text[], integer[], text, integer, text[]
) to anon, authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. filter_workouts  (single overload — unchanged shape except structure_status)
-- ────────────────────────────────────────────────────────────────────────────

drop function if exists public.filter_workouts(
  text[], text[], text[], int[], text, int, int
);

create function public.filter_workouts(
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
  total_count bigint,
  structure_status text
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
      al.n as level_n,
      w.structure_status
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
    count(*) over () as total_count,
    f.structure_status
  from filtered f
  order by f.disc_order, f.level_n, f.zone_order, f.obj_order, f.variation_index
  limit p_limit offset p_offset;
$$;

grant execute on function public.filter_workouts(
  text[], text[], text[], int[], text, int, int
) to anon, authenticated;
