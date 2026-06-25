-- Familias + 10 niveles para la base aeróbica Z1/Z2 (marco Cejuela).
-- 9 familias (3 disciplinas × 3 roles), cada una materializa N1..N10.
-- N10 = canónico (élite). N1..N9 derivados por la curva aeróbica del motor de familias:
--   factores NL/N10 = [.50 .56 .62 .67 .72 .77 .83 .89 .94 1.00]  (lib/library/default-scaling-rule.ts)
-- Replicado en SQL (estructuras = intervalo continuo simple → escalado trivial), y se guarda
-- la scaling_rule en la familia para que un futuro edit de N10 en la UI re-derive igual.
-- Reutiliza los bloques n1/n5/n8 ya sembrados (ON CONFLICT DO UPDATE), no duplica.
-- Idempotente.

-- ── 1. Upsert de los 90 bloques (10 niveles × 9 familias) ───────────────────
with factors(n, f) as (
  values (1,0.50),(2,0.56),(3,0.62),(4,0.67),(5,0.72),(6,0.77),(7,0.83),(8,0.89),(9,0.94),(10,1.00)
),
fam(discipline_id, zone_id, zone_code, objective_id, dim, ref, base_name) as (
  values
    (1,1,'Z1',2,'distance_m',3000,'Natación suave (recuperación)'),
    (1,4,'Z2',5,'distance_m',4000,'Natación aeróbica base'),
    (1,1,'Z1',4,'distance_m',4800,'Natación largo continuo'),
    (2,2,'Z1',2,'duration_s',5100,'Ciclismo recuperación'),
    (2,5,'Z2',5,'duration_s',10200,'Ciclismo rodaje aeróbico'),
    (2,5,'Z2',4,'duration_s',16200,'Ciclismo largo'),
    (3,3,'Z1',2,'duration_s',3600,'Carrera recuperación'),
    (3,6,'Z2',5,'duration_s',5100,'Carrera rodaje aeróbico'),
    (3,6,'Z2',4,'duration_s',8100,'Carrera largo')
),
rows as (
  select f.discipline_id, f.zone_id, f.zone_code, f.objective_id, f.dim, f.base_name,
         fac.n as level_n, al.id as level_id,
         case when f.dim = 'distance_m' then (round(f.ref * fac.f / 25) * 25)::int
              else (round(f.ref * fac.f / 60) * 60)::int end as val
  from fam f
  cross join factors fac
  join athlete_levels al on al.n = fac.n
)
insert into workout_blocks (
  discipline_id, zone_id, objective_id, level_id,
  target_duration_seconds, target_volume_meters,
  zone_volume_seconds, zone_volume_meters,
  name, notes, structure
)
select r.discipline_id, r.zone_id, r.objective_id, r.level_id,
       case when r.dim = 'duration_s' then r.val end,
       case when r.dim = 'distance_m' then r.val end,
       case when r.dim = 'duration_s' then r.val end,
       case when r.dim = 'distance_m' then r.val end,
       r.base_name || ' N' || r.level_n,
       'Familia base aeróbica (marco Cejuela). N10 canónico; N1-N9 por curva aeróbica.',
       case when r.dim = 'distance_m'
         then jsonb_build_object('version',1,'steps',jsonb_build_array(
                jsonb_build_object('type','interval','target',jsonb_build_object('zone',r.zone_code),'distance_m',r.val)))
         else jsonb_build_object('version',1,'steps',jsonb_build_array(
                jsonb_build_object('type','interval','target',jsonb_build_object('zone',r.zone_code),'duration_s',r.val)))
       end
from rows r
on conflict (discipline_id, zone_id, objective_id, level_id) do update set
  target_duration_seconds = excluded.target_duration_seconds,
  target_volume_meters    = excluded.target_volume_meters,
  zone_volume_seconds     = excluded.zone_volume_seconds,
  zone_volume_meters      = excluded.zone_volume_meters,
  name                    = excluded.name,
  structure               = excluded.structure;

-- ── 2. Crear las 9 familias con su scaling_rule (canónico = N10) ─────────────
with factors(n, f) as (
  values (1,0.50),(2,0.56),(3,0.62),(4,0.67),(5,0.72),(6,0.77),(7,0.83),(8,0.89),(9,0.94),(10,1.00)
),
fam(discipline_id, zone_id, objective_id, dim, ref, base_name) as (
  values
    (1,1,2,'distance_m',3000,'Natación suave (recuperación)'),
    (1,4,5,'distance_m',4000,'Natación aeróbica base'),
    (1,1,4,'distance_m',4800,'Natación largo continuo'),
    (2,2,2,'duration_s',5100,'Ciclismo recuperación'),
    (2,5,5,'duration_s',10200,'Ciclismo rodaje aeróbico'),
    (2,5,4,'duration_s',16200,'Ciclismo largo'),
    (3,3,2,'duration_s',3600,'Carrera recuperación'),
    (3,6,5,'duration_s',5100,'Carrera rodaje aeróbico'),
    (3,6,4,'duration_s',8100,'Carrera largo')
),
calc as (
  select f.discipline_id, f.zone_id, f.objective_id, f.dim, f.base_name, fac.n as level_n,
         case when f.dim = 'distance_m' then (round(f.ref * fac.f / 25) * 25)::int
              else (round(f.ref * fac.f / 60) * 60)::int end as val
  from fam f cross join factors fac
),
bylevel as (
  select discipline_id, zone_id, objective_id, dim, max(base_name) as base_name,
         jsonb_object_agg('N' || level_n,
           jsonb_build_object('base', val, 'increment', greatest(0, round(val * 0.08))::int)
         ) as by_level
  from calc
  group by discipline_id, zone_id, objective_id, dim
)
insert into workout_families (
  discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name, scaling_rule
)
select bl.discipline_id, bl.zone_id, bl.objective_id, null,
       (select wb.id from workout_blocks wb
          join athlete_levels al on al.id = wb.level_id
         where wb.discipline_id = bl.discipline_id and wb.zone_id = bl.zone_id
           and wb.objective_id = bl.objective_id and al.n = 10),
       bl.base_name,
       jsonb_build_object('weeks',4,'deload_week',4,'deload_pct',0.6,'dimension',bl.dim,'by_level',bl.by_level)
from bylevel bl
where not exists (
  select 1 from workout_families wf
  where wf.discipline_id = bl.discipline_id and wf.zone_id = bl.zone_id
    and wf.objective_id = bl.objective_id and wf.owner_user_id is null
);

-- ── 3. Vincular family_id a los 10 niveles de cada familia ───────────────────
update workout_blocks wb set family_id = wf.id
from workout_families wf
where wf.owner_user_id is null
  and wb.discipline_id = wf.discipline_id
  and wb.zone_id      = wf.zone_id
  and wb.objective_id = wf.objective_id
  and wb.family_id is null;

-- ── 4. Upsert de 1 peldaño (variation_index=1) por bloque ────────────────────
with factors(n, f) as (
  values (1,0.50),(2,0.56),(3,0.62),(4,0.67),(5,0.72),(6,0.77),(7,0.83),(8,0.89),(9,0.94),(10,1.00)
),
fam(discipline_id, zone_id, zone_code, objective_id, dim, ref, base_name) as (
  values
    (1,1,'Z1',2,'distance_m',3000,'Natación suave (recuperación)'),
    (1,4,'Z2',5,'distance_m',4000,'Natación aeróbica base'),
    (1,1,'Z1',4,'distance_m',4800,'Natación largo continuo'),
    (2,2,'Z1',2,'duration_s',5100,'Ciclismo recuperación'),
    (2,5,'Z2',5,'duration_s',10200,'Ciclismo rodaje aeróbico'),
    (2,5,'Z2',4,'duration_s',16200,'Ciclismo largo'),
    (3,3,'Z1',2,'duration_s',3600,'Carrera recuperación'),
    (3,6,'Z2',5,'duration_s',5100,'Carrera rodaje aeróbico'),
    (3,6,'Z2',4,'duration_s',8100,'Carrera largo')
),
rows as (
  select f.discipline_id, f.zone_id, f.zone_code, f.objective_id, f.dim, fac.n as level_n,
         case when f.dim = 'distance_m' then (round(f.ref * fac.f / 25) * 25)::int
              else (round(f.ref * fac.f / 60) * 60)::int end as val
  from fam f cross join factors fac
)
insert into workouts (block_id, variation_index, description, structure, structure_status)
select wb.id, 1,
       case when r.dim = 'distance_m' then r.val || 'm continuo ' || r.zone_code
            else (r.val/60) || ''' continuo ' || r.zone_code end,
       case when r.dim = 'distance_m'
         then jsonb_build_object('version',1,'steps',jsonb_build_array(
                jsonb_build_object('type','interval','target',jsonb_build_object('zone',r.zone_code),'distance_m',r.val)))
         else jsonb_build_object('version',1,'steps',jsonb_build_array(
                jsonb_build_object('type','interval','target',jsonb_build_object('zone',r.zone_code),'duration_s',r.val)))
       end,
       'manual'
from rows r
join athlete_levels al on al.n = r.level_n
join workout_blocks wb on wb.discipline_id = r.discipline_id and wb.zone_id = r.zone_id
                       and wb.objective_id = r.objective_id and wb.level_id = al.id
on conflict (block_id, variation_index) do update set
  description = excluded.description,
  structure  = excluded.structure,
  structure_status = 'manual';
