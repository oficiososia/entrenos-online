-- Cejuela · banda GENÉRICA ('all', eventos custom/sin banda): misma cirugía
-- que short (20260711120000). La plantilla 'all' prescribía 11/16/16% del
-- TIEMPO en Z5-Z8 (build/peak/race) — sobre el techo doctrinal (11.3% élite,
-- cejuela.md) tras el phase_sequence_factor, y con Z8=2% para un evento
-- genérico. Cazado por el gate z5TimeCeilingWeeks en it01b (bici-fondo,
-- banda 'all': 4 semanas > 13%).
--
-- Se modera la banda alta PRE-énfasis (build 8 / peak 8 / race 8, Z8 fuera)
-- manteniendo el perfil Z2-dominante del genérico; base ya cumplía (2%).
-- [evidencia] techo (cejuela.md); [heuristica] % exactos.
delete from public.methodology_zone_templates
where methodology_id = (select id from public.training_methodologies where code = 'cejuela')
  and coalesce(distance_band, 'all') = 'all'
  and phase_code in ('build', 'peak', 'race');

insert into public.methodology_zone_templates (methodology_id, phase_code, zone_code, target_pct, distance_band)
select (select id from public.training_methodologies where code = 'cejuela'), phase, z, p, 'all'
from (values
  ('build', 'Z1', 15), ('build', 'Z2', 68), ('build', 'Z3', 4), ('build', 'Z4', 5), ('build', 'Z5', 4), ('build', 'Z6', 3), ('build', 'Z7', 1),
  ('peak',  'Z1', 15), ('peak',  'Z2', 63), ('peak',  'Z3', 6), ('peak',  'Z4', 8), ('peak',  'Z5', 4), ('peak',  'Z6', 3), ('peak',  'Z7', 1),
  ('race',  'Z1', 15), ('race',  'Z2', 63), ('race',  'Z3', 6), ('race',  'Z4', 8), ('race',  'Z5', 4), ('race',  'Z6', 3), ('race',  'Z7', 1)
) as v(phase, z, p);
