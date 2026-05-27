-- Library redesign: RPC que devuelve workouts agrupados por zona / nivel / objetivo.
-- Aplicar con `supabase db push` o vía Supabase Studio.
--
-- Devuelve UNA fila por workout, pero con metadatos que permiten al cliente
-- agrupar y mostrar headers (group_key, group_label, group_order) sin viajar
-- los datos del catálogo.
--
-- Diseño:
--   - p_group ∈ {'zone', 'level', 'objective'} indica el eje primario.
--   - Cada fila incluye los códigos crudos (zone_code/level_n/obj_code) más:
--       * group_key   — clave estable para agrupar en el cliente.
--       * group_label — etiqueta legible (e.g. "Z4", "Nivel 5", "Umbral").
--       * group_order — entero para ordenar grupos de forma estable.
--       * group_count — count total de workouts en ese grupo (incluyendo los
--                       que no entran en p_per_group_limit).
--   - El cliente solo recibe los primeros p_per_group_limit workouts por grupo;
--     el resto puede pedirse con un "Ver más" futuro. Si p_per_group_limit ≤ 0,
--     no aplica límite (útil para exports / debug).
--   - Sort estable: group_order → variation_index del workout.

create or replace function public.filter_workouts_grouped(
  p_group text default 'zone',
  p_disc text[] default null,
  p_zones text[] default null,
  p_obj text[] default null,
  p_lvl int[] default null,
  p_q text default null,
  p_per_group_limit int default 24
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
  group_key text,
  group_label text,
  group_order int,
  group_count bigint,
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
      and (p_zones is null or z.code = any(p_zones))
      and (p_obj is null or o.code = any(p_obj))
      and (p_lvl is null or al.n = any(p_lvl))
      and (
        p_q is null
        or btrim(p_q) = ''
        or to_tsvector('spanish', w.description) @@ plainto_tsquery('spanish', p_q)
      )
  ),
  with_group as (
    select
      f.*,
      case p_group
        when 'level'     then 'L' || lpad(f.level_n::text, 2, '0')
        when 'objective' then f.obj_code
        else                  f.zone_code
      end as group_key,
      case p_group
        when 'level'     then 'Nivel ' || f.level_n::text
        when 'objective' then f.obj_name
        else                  f.zone_code
      end as group_label,
      case p_group
        when 'level'     then f.level_n::int
        when 'objective' then f.obj_order::int
        else                  f.zone_order::int
      end as group_order
    from filtered f
  ),
  with_counts as (
    select
      g.*,
      count(*) over (partition by g.group_key) as group_count,
      count(*) over () as total_count,
      row_number() over (
        partition by g.group_key
        order by g.disc_order, g.level_n, g.zone_order, g.obj_order, g.variation_index
      ) as rn_in_group
    from with_group g
  )
  select
    c.id,
    c.variation_index,
    c.description,
    c.block_id,
    c.target_duration_seconds,
    c.target_volume_meters,
    c.notes,
    c.disc_code,
    c.disc_name,
    c.disc_order,
    c.zone_code,
    c.zone_order,
    c.obj_code,
    c.obj_name,
    c.obj_order,
    c.level_n,
    c.group_key,
    c.group_label,
    c.group_order,
    c.group_count,
    c.total_count
  from with_counts c
  where p_per_group_limit <= 0 or c.rn_in_group <= p_per_group_limit
  order by c.group_order asc, c.disc_order, c.level_n, c.zone_order, c.obj_order, c.variation_index;
$$;

grant execute on function public.filter_workouts_grouped(
  text, text[], text[], text[], int[], text, int
) to anon, authenticated;
