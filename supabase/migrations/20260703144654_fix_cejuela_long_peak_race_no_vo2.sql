-- Cejuela · larga distancia (IM/70.3) · fases PICO y CARRERA: la plantilla
-- sembrada (20260701130000) conservaba trabajo de alta intensidad (Z5/Z6/Z7) en
-- pico/race. En un objetivo de FONDO ese trabajo NO es específico: la
-- "polarización" de larga distancia va al RITMO DE COMPETICIÓN (Z2-Z4
-- umbral/tempo), no al VO2/anaeróbico. Sin este fix, la foto de un Ironman
-- mostraba Z5/Z6 en la semana 20+ (un sinsentido para un coach).
--
-- Se re-alinea pico/race a Z1-Z4 (Z5-Z8 = 0), reforzando Z3/Z4 (ritmo objetivo).
-- Complementa (capa de plantilla) al phase_sequence_factor específico por
-- distancia de lib/periodization/zone-emphasis.ts (capa de énfasis), que ya
-- empuja la banda media en larga distancia en vez de la alta.
-- [evidencia] especificidad por distancia (Cejuela: larga -> Z2-Z4 ritmo de
-- competición). [heuristica] los porcentajes exactos son de ingeniería.
delete from public.methodology_zone_templates
where methodology_id = (select id from public.training_methodologies where code = 'cejuela')
  and distance_band = 'long'
  and phase_code in ('peak', 'race');

insert into public.methodology_zone_templates (methodology_id, phase_code, zone_code, target_pct, distance_band)
select (select id from public.training_methodologies where code = 'cejuela'), phase, z, p, 'long'
from (values
  ('peak', 'Z1', 16), ('peak', 'Z2', 47), ('peak', 'Z3', 22), ('peak', 'Z4', 15),
  ('race', 'Z1', 15), ('race', 'Z2', 48), ('race', 'Z3', 22), ('race', 'Z4', 15)
) as v(phase, z, p);
