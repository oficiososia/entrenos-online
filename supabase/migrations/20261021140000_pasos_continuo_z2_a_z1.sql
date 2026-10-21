-- =============================================================================
-- APLICADA el 21-oct-2026 (aprobada por el entrenador); el MCP la aplicó sin la tabla temporal (on commit drop), con la misma lógica en un bloque DO.
-- de máquina pasan de Z2 a Z1
-- =============================================================================
--
-- ⚠ PROPUESTA. Toca DATOS GUARDADOS del catálogo: no se aplica sin el visto
--   bueno del entrenador. Si se aprueba, se renombra con fecha y la aplica el
--   dueño en el editor SQL, DESPUÉS de 20261021120000 y 20261021130000.
--
-- QUÉ
--   Son las 40 celdas `machine_generated` de «continuo Z2» de bici y carrera,
--   con UN peldaño cada una: 4 familias (bici/carrera × «rodaje aeróbico»
--   objetivo 5 / «largo» objetivo 4) × 10 niveles. Duraciones:
--     bici rodaje   85-170'   (N1 85 … N10 170)
--     bici largo   135-270'   (N1 135 … N10 270)
--     carrera rodaje 43-85'   (N1 43 … N10 85)
--     carrera largo  68-135'  (N1 68 … N10 135)
--   Todas pasan a Z1:
--     · la celda (`workout_blocks.zone_id` Z2 → Z1 de su deporte; su
--       `structure` Z2 → Z1);
--     · el peldaño (`workouts.structure`: el paso «continuo» Z2 → Z1; y
--       `description` «NN' continuo Z2» → «NN' continuo Z1»).
--   Descripción y estructura cambian juntas, para que un guardado que vuelva a
--   leer la notación no deshaga el cambio.
--
-- POR QUÉ LAS 40
--   Desde 20261021120000, Z2 es el umbral aeróbico (VT1, carrera 0,86-0,90 de
--   la velocidad de umbral). Un «continuo Z2» de 4 h 30' en bici o de 2 h 15'
--   en carrera prescribe 135-270 minutos a VT1. En Cejuela el rodaje y el largo
--   son Z1 (decisión del entrenador, 21-oct-2026), y sus propios rodajes ya
--   están en Z1 («40' suaves + 6x40" progresivos»). Ninguna de las 40 tiene en
--   Z1 una celda gemela con su misma coordenada (deporte × nivel × objetivo),
--   así que no hay choque. Ninguna está asignada a un atleta. La vista
--   `workout_block_audit` se recalcula sola.
--
-- QUÉ SE QUEDA FUERA
--   Las 12 celdas Z2 de natación (10 `coach_imported` y 2 `coach_authored`,
--   series como «7x300/15" Z2 BR PA»). Son suyas, no de máquina, y en natación
--   su Z2 ya es trabajo de umbral aeróbico: no se tocan.
--
-- zones.id: bici Z1 = 2, Z2 = 5 · carrera Z1 = 3, Z2 = 6.
-- VUELTA ATRÁS: el mismo script cambiando Z1 por Z2 en las sustituciones y
--   2→5 y 3→6 en `zone_id`, restringido a los mismos 40 `block_id`.
-- =============================================================================

begin;

create temporary table _rodajes_z2 on commit drop as
select b.id as block_id,
       case b.discipline_id when 2 then 2 when 3 then 3 end as zone_z1
from public.workout_blocks b
join public.zones z on z.id = b.zone_id
where b.id in (407, 410, 435, 436, 444, 445, 453, 454, 408, 411, 471, 472, 480, 481, 409, 412, 498, 499, 507, 508,
               416, 419, 438, 439, 447, 448, 456, 457, 417, 420, 474, 475, 483, 484, 418, 421, 501, 502, 510, 511)
  and z.code = 'Z2'
  and b.discipline_id in (2, 3)
  and not exists (
    select 1 from public.workouts w
    where w.block_id = b.id and w.source <> 'machine_generated'
  );

do $$
begin
  if (select count(*) from _rodajes_z2) <> 40 then
    raise exception 'esperaba 40 celdas Z2 de máquina, hay %', (select count(*) from _rodajes_z2);
  end if;
end $$;

-- La celda: su zona y su estructura.
update public.workout_blocks b
set zone_id = r.zone_z1,
    structure = replace(b.structure::text, '"zone": "Z2"', '"zone": "Z1"')::jsonb
from _rodajes_z2 r
where b.id = r.block_id;

-- El peldaño: estructura y notación, a la vez.
update public.workouts w
set structure = replace(w.structure::text, '"zone": "Z2"', '"zone": "Z1"')::jsonb,
    description = regexp_replace(w.description, 'continuo Z2$', 'continuo Z1')
from _rodajes_z2 r
where w.block_id = r.block_id
  and w.source = 'machine_generated';

-- Comprobación: ni rastro de Z2 en las 40.
do $$
begin
  if exists (
    select 1 from public.workouts w join _rodajes_z2 r on r.block_id = w.block_id
    where w.structure::text like '%"Z2"%' or w.description like '%Z2%'
  ) or exists (
    select 1 from public.workout_blocks b join _rodajes_z2 r on r.block_id = b.id
    where b.structure::text like '%"Z2"%'
  ) then
    raise exception 'quedan pasos o notación en Z2';
  end if;
end $$;

commit;
