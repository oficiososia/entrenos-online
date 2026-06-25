-- Zone-templates para daniels_vdot y pfitzinger (faltaban → C2 desviaba contra
-- un fallback genérico). Derivados del RECUENTO de zonas por fase de sus patrones
-- en lib/ai/week-planner.ts (C2 mide distribución por nº de sesiones).
-- Idempotente: ON CONFLICT (methodology_id, phase_code, zone_code) DO UPDATE.

with m as (
  select code, id from public.training_methodologies where code in ('daniels_vdot','pfitzinger')
),
vals(code, phase_code, zone_code, target_pct) as (
  values
    -- DANIELS (E=Z2, recovery=Z1, T=Z4, I=Z6, R=Z7)
    ('daniels_vdot','base','Z1',33),('daniels_vdot','base','Z2',67),
    ('daniels_vdot','build','Z1',29),('daniels_vdot','build','Z2',43),('daniels_vdot','build','Z4',14),('daniels_vdot','build','Z7',14),
    ('daniels_vdot','peak','Z1',29),('daniels_vdot','peak','Z2',43),('daniels_vdot','peak','Z4',14),('daniels_vdot','peak','Z6',14),
    ('daniels_vdot','race','Z1',43),('daniels_vdot','race','Z2',43),('daniels_vdot','race','Z4',14),
    -- PFITZINGER (piramidal; recovery=Z1, GA/long=Z2, long+MP=Z3, LT=Z4, VO2max=Z6, strides=Z7)
    ('pfitzinger','base','Z1',43),('pfitzinger','base','Z2',43),('pfitzinger','base','Z4',14),
    ('pfitzinger','build','Z1',43),('pfitzinger','build','Z2',29),('pfitzinger','build','Z3',14),('pfitzinger','build','Z4',14),
    ('pfitzinger','peak','Z1',43),('pfitzinger','peak','Z2',29),('pfitzinger','peak','Z4',14),('pfitzinger','peak','Z6',14),
    ('pfitzinger','race','Z1',34),('pfitzinger','race','Z2',33),('pfitzinger','race','Z4',17),('pfitzinger','race','Z7',16)
)
insert into public.methodology_zone_templates (methodology_id, phase_code, zone_code, target_pct)
select m.id, v.phase_code, v.zone_code, v.target_pct
from vals v join m on m.code = v.code
on conflict (methodology_id, phase_code, zone_code) do update set target_pct = excluded.target_pct;
