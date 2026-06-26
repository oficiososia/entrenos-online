-- pyramidal/pico: el zone-template pedía una distribución de base (Z2:50/Z3:18)
-- que su patrón de pico (más intensidad: Z4 umbral + Z6 VO2max) no genera.
-- Se re-alinea el template al patrón real de pico (cierra el WARN de C2 en M13).
delete from public.methodology_zone_templates
where methodology_id = (select id from public.training_methodologies where code='pyramidal')
  and phase_code = 'peak';

insert into public.methodology_zone_templates (methodology_id, phase_code, zone_code, target_pct)
select (select id from public.training_methodologies where code='pyramidal'), 'peak', z, p
from (values ('Z1',40),('Z2',20),('Z4',20),('Z6',20)) as v(z,p);
