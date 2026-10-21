-- =============================================================================
-- El rodaje fácil va en Z1: Z1 y Z2 cambian su sitio en las plantillas de reparto (SIN APLICAR)
-- =============================================================================
--
-- ⚠ SIN APLICAR. La aplica el dueño en el editor SQL de Supabase, DESPUÉS de
--   20261021120000_zonas_cejuela_por_deporte.sql (la que deja Z2 = umbral
--   aeróbico). Solo hace UPDATE de `methodology_zone_templates`: no crea ni
--   borra filas y no toca ningún plan, microciclo ni asignación guardados
--   (`microcycle_zone_targets` está vacía el 21-oct-2026).
--
-- QUÉ
--   En cada plantilla (metodología × fase × banda de distancia) donde Z2 tiene
--   MÁS tiempo que Z1, los dos valores se intercambian. El grueso del tiempo
--   fácil pasa a Z1 y Z2 se queda con lo que antes tenía Z1.
--   Cejuela base «all»: Z1 18 · Z2 70  →  Z1 70 · Z2 18.
--   Afecta a 105 de las 108 plantillas. Las otras 3 no cambian:
--     · block_issurin peak all y peak long (Z1 = Z2 = 35);
--     · block_issurin peak short (Z1 35 > Z2 28: ya tenía el fácil en Z1).
--   Intercambiar esa última haría lo contrario de la decisión (más Z2), por
--   eso la condición es «Z2 > Z1» y no un intercambio ciego.
--
-- POR QUÉ
--   Desde 20261021120000 las zonas son las de Cejuela: Z2 ES el umbral
--   aeróbico (VT1), una banda estrecha (carrera 0,86-0,90, bici 0,73-0,78,
--   natación 0,82-0,85 del umbral). Antes las plantillas ponían el 50-70 % del
--   tiempo en Z2, o sea el grueso del volumen a VT1. En Cejuela el rodaje fácil
--   es Z1 («< umbral aeróbico», Cejuela-Anta & Esteve-Lanao 2011, Tabla 2), y el
--   catálogo del entrenador ya lo escribía así: sus rodajes «suaves» están en Z1.
--   Ya lo apuntaba `lib/periodization/doctrina-z1.ts`: el reparto de TIEMPO
--   (Z1 18 · Z2 70) era lo que no encajaba con su práctica (14,4 sesiones de Z1
--   por cada una de Z2).
--
-- DECISIÓN: del entrenador, 21-oct-2026.
--
-- MEDIDO ANTES (21-oct-2026, media de las 12 plantillas de cada metodología,
-- % de tiempo):
--     metodología            Z1    Z2      después: Z1    Z2
--     block_issurin          28,3  43,7             44,3*  27,7*
--     cejuela                19,2  57,3             57,3   19,2
--     daniels_vdot           30,8  53,3             53,3   30,8
--     friel                  14,8  51,5             51,5   14,8
--     linear_matveyev        25,5  47,8             47,8   25,5
--     pfitzinger             28,3  50,8             50,8   28,3
--     polarized_80_20        16,8  59,6             59,6   16,8
--     pyramidal              24,3  50,9             50,9   24,3
--     threshold_sweet_spot   11,8  30,5             30,5   11,8
--   (*) block_issurin: cambian 9 de sus 12 plantillas (las 3 de pico se
--   quedan). Medido con un SELECT que simula el UPDATE. Z3..Z8 no cambian:
--   cada plantilla sigue sumando lo mismo.
--
-- VUELTA ATRÁS
--   El mismo UPDATE con la condición al revés («Z1 > Z2»), excluyendo la única
--   plantilla que ya tenía Z1 > Z2 antes de esta migración:
--     with pares as (
--       select z1.methodology_id, z1.phase_code, z1.distance_band,
--              z1.target_pct as pct_z1, z2.target_pct as pct_z2
--       from public.methodology_zone_templates z1
--       join public.methodology_zone_templates z2
--         on z2.methodology_id = z1.methodology_id and z2.phase_code = z1.phase_code
--        and z2.distance_band = z1.distance_band and z2.zone_code = 'Z2'
--       join public.training_methodologies m on m.id = z1.methodology_id
--       where z1.zone_code = 'Z1' and z1.target_pct > z2.target_pct
--         and not (m.code = 'block_issurin' and z1.phase_code = 'peak' and z1.distance_band = 'short')
--     )
--     update public.methodology_zone_templates t
--     set target_pct = case t.zone_code when 'Z1' then p.pct_z2 else p.pct_z1 end
--     from pares p
--     where t.methodology_id = p.methodology_id and t.phase_code = p.phase_code
--       and t.distance_band = p.distance_band and t.zone_code in ('Z1', 'Z2');
--
-- IDEMPOTENTE: después de aplicarla ninguna plantilla tiene Z2 > Z1, así que
-- aplicarla otra vez no cambia nada.
-- =============================================================================

begin;

with pares as (
  select z1.methodology_id, z1.phase_code, z1.distance_band,
         z1.target_pct as pct_z1, z2.target_pct as pct_z2
  from public.methodology_zone_templates z1
  join public.methodology_zone_templates z2
    on z2.methodology_id = z1.methodology_id
   and z2.phase_code = z1.phase_code
   and z2.distance_band = z1.distance_band
   and z2.zone_code = 'Z2'
  where z1.zone_code = 'Z1'
    and z2.target_pct > z1.target_pct
)
update public.methodology_zone_templates t
set target_pct = case t.zone_code when 'Z1' then p.pct_z2 else p.pct_z1 end
from pares p
where t.methodology_id = p.methodology_id
  and t.phase_code = p.phase_code
  and t.distance_band = p.distance_band
  and t.zone_code in ('Z1', 'Z2');

-- Comprobación: ninguna plantilla con más Z2 que Z1.
do $$
declare
  quedan int;
begin
  select count(*) into quedan
  from public.methodology_zone_templates z1
  join public.methodology_zone_templates z2
    on z2.methodology_id = z1.methodology_id and z2.phase_code = z1.phase_code
   and z2.distance_band = z1.distance_band and z2.zone_code = 'Z2'
  where z1.zone_code = 'Z1' and z2.target_pct > z1.target_pct;
  if quedan > 0 then
    raise exception 'methodology_zone_templates: quedan % plantillas con Z2 > Z1', quedan;
  end if;
end $$;

commit;
