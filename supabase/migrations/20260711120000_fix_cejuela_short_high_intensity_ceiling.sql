-- Cejuela · distancia CORTA (sprint/olímpico) · TODAS las fases: la plantilla
-- sembrada prescribía 9/22/29/32% del TIEMPO semanal en Z5-Z8 (base/build/peak/
-- race), que tras el phase_sequence_factor de corta (high ×1.1-1.3) llegaba al
-- 34-47% en los planes generados. El techo doctrinal del propio proyecto
-- (docs/metodologias/cejuela.md: máximo tiempo ≥VT2 medido = 11.3% élite
-- Half-IM polarizado; Tokio 2020 world-class = 10.9%; populares en base ≈ 2%)
-- se violaba por un factor de 3-15×: planes inentrenables y lesivos para un
-- novato (46 min/semana en Z7-Z8 a 6h/sem). [P0 del veredicto it01 del bucle
-- de mejora continua — misma cirugía que 20260703 fix_cejuela_long para long.]
--
-- Nueva plantilla (suma 100 por fase; % de TIEMPO, no de sesiones):
--   la banda alta queda en Z5/Z6 (especificidad de corta) + pizca de Z7,
--   Z8 fuera (nadie prescribe Z8 como % semanal de tiempo a un age-grouper),
--   y el techo se fija PRE-énfasis para que POST-énfasis quede ≤ ~11%:
--     base  Z5+ = 2  (→ ~1.7% post-énfasis; populares ≈ 2%)
--     build Z5+ = 6  (→ ~6.7%)
--     peak  Z5+ = 7  (→ ~8.7%)
--     race  Z5+ = 8  (→ ~11.0%, bajo el máximo élite 11.3%)
-- [evidencia] techo y dirección (cejuela.md); [heuristica] los % exactos.
delete from public.methodology_zone_templates
where methodology_id = (select id from public.training_methodologies where code = 'cejuela')
  and distance_band = 'short';

insert into public.methodology_zone_templates (methodology_id, phase_code, zone_code, target_pct, distance_band)
select (select id from public.training_methodologies where code = 'cejuela'), phase, z, p, 'short'
from (values
  ('base',  'Z1', 26), ('base',  'Z2', 58), ('base',  'Z3', 8), ('base',  'Z4', 6),  ('base',  'Z5', 1), ('base',  'Z6', 1),
  ('build', 'Z1', 24), ('build', 'Z2', 55), ('build', 'Z3', 7), ('build', 'Z4', 8),  ('build', 'Z5', 3), ('build', 'Z6', 2), ('build', 'Z7', 1),
  ('peak',  'Z1', 23), ('peak',  'Z2', 53), ('peak',  'Z3', 7), ('peak',  'Z4', 10), ('peak',  'Z5', 3), ('peak',  'Z6', 3), ('peak',  'Z7', 1),
  ('race',  'Z1', 23), ('race',  'Z2', 52), ('race',  'Z3', 7), ('race',  'Z4', 10), ('race',  'Z5', 3), ('race',  'Z6', 4), ('race',  'Z7', 1)
) as v(phase, z, p);
