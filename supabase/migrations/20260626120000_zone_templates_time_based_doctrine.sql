-- Migración: Re-deriva methodology_zone_templates a valores por TIEMPO-EN-ZONA
-- coherentes con la doctrina citada en los docs de metodología.
--
-- Fundamento: C2 de la batería ahora mide distribución por TIEMPO (no por nº sesiones).
-- Sesiones fáciles son largas (~90-120 min) vs sesiones de calidad cortas (~30-60 min),
-- por lo que el tiempo en Z1+Z2 domina mucho más que el recuento de sesiones.
--
-- Referencias doctrinales:
--   polarized_80_20: Seiler "80/20 por sesiones ≈ 90-95% LIT por tiempo" (enrich-docs);
--                    meta-análisis 2024 = 81% LIT / 3% MIT / 15% HIT (por sesiones → ~90%+ por tiempo)
--   pyramidal:       Cejuela base piramidal Z1=88%/Z2=10%/Z3=2% por tiempo (cejuela-doc)
--                    Frontiers 2023: "el piramidal es más prevalente; Z2 ≤ 10-20% del volumen"
--   threshold_sweet_spot: SST = 88-94% FTP (Z3-Z4); ~30-45 min bloques; más Z3-Z4 por tiempo
--   friel:           "Base = 80-90% del tiempo en Z1-Z2"; Z2 gran volumen de rodajes aeróbicos
--   block_issurin:   Acumulación 80-90% Z1-Z2; Transmutación 74% LIT / 26% HIT por tiempo (issurin-doc)
--   linear_matveyev: GPP 85-90% Z1; SPP 75-82% Z1; Comp 65-75% Z1 (matveyev-doc)
--   daniels_vdot:    E ≥ 80% del volumen invariante; base ~95% E; build ~82% E + T≤10% + I≤8% + R≤5%
--   pfitzinger:      ~80-85% Z1-Z2; 10-15% Z3 (medium-long/long); 5-8% Z4 (LT) (pfitzinger-doc)
--
-- Idempotente: ON CONFLICT (methodology_id, phase_code, zone_code) DO UPDATE.

with m as (
  select code, id from public.training_methodologies
  where code in (
    'polarized_80_20','pyramidal','threshold_sweet_spot','friel',
    'block_issurin','linear_matveyev','daniels_vdot','pfitzinger'
  )
),
vals(code, phase_code, zone_code, target_pct) as (
  values
  -- ── POLARIZED 80/20 ────────────────────────────────────────────────────────
  -- Por TIEMPO: sesiones fáciles largas (~90min) vs calidad cortas (~30min).
  -- 80/20 por sesiones ≈ 90-95% LIT por tiempo (Seiler, enrich-docs).
  -- Base: dominio absoluto Z2 (aeróbico fácil largo), mínimo Z3-Z5, algo Z6-Z8.
  ('polarized_80_20','base','Z1',20),
  ('polarized_80_20','base','Z2',70),
  ('polarized_80_20','base','Z3',2),
  ('polarized_80_20','base','Z4',1),
  ('polarized_80_20','base','Z5',1),
  ('polarized_80_20','base','Z6',4),
  ('polarized_80_20','base','Z7',2),
  ('polarized_80_20','base','Z8',0),
  -- Build: más Z6-Z8 (VO2max), sigue minimizando zona gris (Z3-Z5)
  ('polarized_80_20','build','Z1',18),
  ('polarized_80_20','build','Z2',65),
  ('polarized_80_20','build','Z3',2),
  ('polarized_80_20','build','Z4',2),
  ('polarized_80_20','build','Z5',2),
  ('polarized_80_20','build','Z6',7),
  ('polarized_80_20','build','Z7',3),
  ('polarized_80_20','build','Z8',1),
  -- Peak: más HIT, aún Z1+Z2 domina por tiempo (~75%)
  ('polarized_80_20','peak','Z1',15),
  ('polarized_80_20','peak','Z2',60),
  ('polarized_80_20','peak','Z3',2),
  ('polarized_80_20','peak','Z4',3),
  ('polarized_80_20','peak','Z5',3),
  ('polarized_80_20','peak','Z6',10),
  ('polarized_80_20','peak','Z7',5),
  ('polarized_80_20','peak','Z8',2),
  -- Race: algo más de Z3-Z4 (race-pace), pero Z1+Z2 sigue dominando
  ('polarized_80_20','race','Z1',15),
  ('polarized_80_20','race','Z2',55),
  ('polarized_80_20','race','Z3',5),
  ('polarized_80_20','race','Z4',5),
  ('polarized_80_20','race','Z5',5),
  ('polarized_80_20','race','Z6',8),
  ('polarized_80_20','race','Z7',5),
  ('polarized_80_20','race','Z8',2),

  -- ── PYRAMIDAL ──────────────────────────────────────────────────────────────
  -- Cejuela (2019): base piramidal triatlón Z1=88%/Z2=10%/Z3=2% por tiempo.
  -- En modelo 8 zonas: Z1+Z2 ≈ 85-90%, Z3=umbral aeróbico-medio, Z4=umbral.
  ('pyramidal','base','Z1',30),
  ('pyramidal','base','Z2',57),
  ('pyramidal','base','Z3',8),
  ('pyramidal','base','Z4',3),
  ('pyramidal','base','Z5',1),
  ('pyramidal','base','Z6',1),
  ('pyramidal','base','Z7',0),
  ('pyramidal','base','Z8',0),
  ('pyramidal','build','Z1',25),
  ('pyramidal','build','Z2',53),
  ('pyramidal','build','Z3',13),
  ('pyramidal','build','Z4',6),
  ('pyramidal','build','Z5',2),
  ('pyramidal','build','Z6',1),
  ('pyramidal','build','Z7',0),
  ('pyramidal','build','Z8',0),
  -- Peak: shift a polarizado (Filipas 2022)
  ('pyramidal','peak','Z1',22),
  ('pyramidal','peak','Z2',51),
  ('pyramidal','peak','Z3',10),
  ('pyramidal','peak','Z4',8),
  ('pyramidal','peak','Z5',4),
  ('pyramidal','peak','Z6',3),
  ('pyramidal','peak','Z7',2),
  ('pyramidal','peak','Z8',0),
  ('pyramidal','race','Z1',20),
  ('pyramidal','race','Z2',50),
  ('pyramidal','race','Z3',12),
  ('pyramidal','race','Z4',10),
  ('pyramidal','race','Z5',5),
  ('pyramidal','race','Z6',2),
  ('pyramidal','race','Z7',1),
  ('pyramidal','race','Z8',0),

  -- ── THRESHOLD / SWEET SPOT ────────────────────────────────────────────────
  -- SST = 88-94% FTP → Z3-Z4; bloques 3×10→2×20→1×60 min.
  -- Por tiempo: Z3+Z4 sustancial; calentamientos en Z1-Z2 también.
  ('threshold_sweet_spot','base','Z1',15),
  ('threshold_sweet_spot','base','Z2',40),
  ('threshold_sweet_spot','base','Z3',32),
  ('threshold_sweet_spot','base','Z4',10),
  ('threshold_sweet_spot','base','Z5',2),
  ('threshold_sweet_spot','base','Z6',1),
  ('threshold_sweet_spot','base','Z7',0),
  ('threshold_sweet_spot','base','Z8',0),
  ('threshold_sweet_spot','build','Z1',12),
  ('threshold_sweet_spot','build','Z2',33),
  ('threshold_sweet_spot','build','Z3',35),
  ('threshold_sweet_spot','build','Z4',15),
  ('threshold_sweet_spot','build','Z5',3),
  ('threshold_sweet_spot','build','Z6',2),
  ('threshold_sweet_spot','build','Z7',0),
  ('threshold_sweet_spot','build','Z8',0),
  ('threshold_sweet_spot','peak','Z1',10),
  ('threshold_sweet_spot','peak','Z2',28),
  ('threshold_sweet_spot','peak','Z3',35),
  ('threshold_sweet_spot','peak','Z4',17),
  ('threshold_sweet_spot','peak','Z5',5),
  ('threshold_sweet_spot','peak','Z6',4),
  ('threshold_sweet_spot','peak','Z7',1),
  ('threshold_sweet_spot','peak','Z8',0),
  ('threshold_sweet_spot','race','Z1',10),
  ('threshold_sweet_spot','race','Z2',25),
  ('threshold_sweet_spot','race','Z3',30),
  ('threshold_sweet_spot','race','Z4',22),
  ('threshold_sweet_spot','race','Z5',8),
  ('threshold_sweet_spot','race','Z6',3),
  ('threshold_sweet_spot','race','Z7',2),
  ('threshold_sweet_spot','race','Z8',0),

  -- ── FRIEL ─────────────────────────────────────────────────────────────────
  -- "Base = 80-90% del tiempo en Z1-Z2"; Z2 rodajes aeróbicos largos (enrich-docs).
  ('friel','base','Z1',18),
  ('friel','base','Z2',62),
  ('friel','base','Z3',14),
  ('friel','base','Z4',4),
  ('friel','base','Z5',1),
  ('friel','base','Z6',1),
  ('friel','base','Z7',0),
  ('friel','base','Z8',0),
  ('friel','build','Z1',14),
  ('friel','build','Z2',55),
  ('friel','build','Z3',18),
  ('friel','build','Z4',9),
  ('friel','build','Z5',3),
  ('friel','build','Z6',1),
  ('friel','build','Z7',0),
  ('friel','build','Z8',0),
  ('friel','peak','Z1',15),
  ('friel','peak','Z2',50),
  ('friel','peak','Z3',18),
  ('friel','peak','Z4',11),
  ('friel','peak','Z5',4),
  ('friel','peak','Z6',2),
  ('friel','peak','Z7',0),
  ('friel','peak','Z8',0),
  ('friel','race','Z1',12),
  ('friel','race','Z2',45),
  ('friel','race','Z3',20),
  ('friel','race','Z4',14),
  ('friel','race','Z5',6),
  ('friel','race','Z6',2),
  ('friel','race','Z7',1),
  ('friel','race','Z8',0),

  -- ── BLOCK ISSURIN (ATR) ──────────────────────────────────────────────────
  -- Acumulación (=base): 80-90% Z1-Z2 (issurin-doc).
  -- Transmutación (=build): 74% LIT / 26% HIT por TIEMPO (issurin-doc; Rønnestad).
  -- Realización (=peak): recuperación + ritmo competición; 30-50% del volumen.
  ('block_issurin','base','Z1',22),
  ('block_issurin','base','Z2',63),
  ('block_issurin','base','Z3',8),
  ('block_issurin','base','Z4',4),
  ('block_issurin','base','Z5',2),
  ('block_issurin','base','Z6',1),
  ('block_issurin','base','Z7',0),
  ('block_issurin','base','Z8',0),
  ('block_issurin','build','Z1',28),
  ('block_issurin','build','Z2',46),
  ('block_issurin','build','Z3',8),
  ('block_issurin','build','Z4',10),
  ('block_issurin','build','Z5',5),
  ('block_issurin','build','Z6',2),
  ('block_issurin','build','Z7',1),
  ('block_issurin','build','Z8',0),
  ('block_issurin','peak','Z1',35),
  ('block_issurin','peak','Z2',35),
  ('block_issurin','peak','Z3',8),
  ('block_issurin','peak','Z4',10),
  ('block_issurin','peak','Z5',6),
  ('block_issurin','peak','Z6',4),
  ('block_issurin','peak','Z7',2),
  ('block_issurin','peak','Z8',0),
  ('block_issurin','race','Z1',28),
  ('block_issurin','race','Z2',38),
  ('block_issurin','race','Z3',8),
  ('block_issurin','race','Z4',12),
  ('block_issurin','race','Z5',8),
  ('block_issurin','race','Z6',4),
  ('block_issurin','race','Z7',2),
  ('block_issurin','race','Z8',0),

  -- ── LINEAR MATVEYEV ──────────────────────────────────────────────────────
  -- GPP (=base): Z1 85-90% / Z2 5-10% / Z3 2-5% (matveyev-doc).
  -- SPP (=build): Z1 75-82% / Z2 12-18% / Z3 5-10%.
  -- Competitivo (=peak): Z1 65-75% / Z2 10-15% / Z3 10-15%.
  ('linear_matveyev','base','Z1',32),
  ('linear_matveyev','base','Z2',55),
  ('linear_matveyev','base','Z3',8),
  ('linear_matveyev','base','Z4',3),
  ('linear_matveyev','base','Z5',1),
  ('linear_matveyev','base','Z6',1),
  ('linear_matveyev','base','Z7',0),
  ('linear_matveyev','base','Z8',0),
  ('linear_matveyev','build','Z1',28),
  ('linear_matveyev','build','Z2',50),
  ('linear_matveyev','build','Z3',13),
  ('linear_matveyev','build','Z4',6),
  ('linear_matveyev','build','Z5',2),
  ('linear_matveyev','build','Z6',1),
  ('linear_matveyev','build','Z7',0),
  ('linear_matveyev','build','Z8',0),
  ('linear_matveyev','peak','Z1',22),
  ('linear_matveyev','peak','Z2',48),
  ('linear_matveyev','peak','Z3',14),
  ('linear_matveyev','peak','Z4',10),
  ('linear_matveyev','peak','Z5',4),
  ('linear_matveyev','peak','Z6',2),
  ('linear_matveyev','peak','Z7',0),
  ('linear_matveyev','peak','Z8',0),
  ('linear_matveyev','race','Z1',20),
  ('linear_matveyev','race','Z2',45),
  ('linear_matveyev','race','Z3',15),
  ('linear_matveyev','race','Z4',12),
  ('linear_matveyev','race','Z5',5),
  ('linear_matveyev','race','Z6',2),
  ('linear_matveyev','race','Z7',1),
  ('linear_matveyev','race','Z8',0),

  -- ── DANIELS VDOT ─────────────────────────────────────────────────────────
  -- Invariante: E (Z1+Z2) ≥ 80% del volumen en TODA fase (daniels-doc).
  -- Base (Fase I): ~95% E + strides; 0 sesiones de calidad formal.
  -- Build (Fase II): 80-85% E; T≤10%, I≤8%, R≤5%.
  -- Peak (Fase III): 78-82% E; I≤8%, T≤10%.
  -- Race (Fase IV): 82-87% E; T predomina; volumen -25%.
  ('daniels_vdot','base','Z1',35),
  ('daniels_vdot','base','Z2',60),
  ('daniels_vdot','base','Z3',2),
  ('daniels_vdot','base','Z4',1),
  ('daniels_vdot','base','Z5',1),
  ('daniels_vdot','base','Z6',0),
  ('daniels_vdot','base','Z7',1),
  ('daniels_vdot','base','Z8',0),
  ('daniels_vdot','build','Z1',30),
  ('daniels_vdot','build','Z2',52),
  ('daniels_vdot','build','Z3',5),
  ('daniels_vdot','build','Z4',8),
  ('daniels_vdot','build','Z5',0),
  ('daniels_vdot','build','Z6',3),
  ('daniels_vdot','build','Z7',2),
  ('daniels_vdot','build','Z8',0),
  ('daniels_vdot','peak','Z1',28),
  ('daniels_vdot','peak','Z2',54),
  ('daniels_vdot','peak','Z3',2),
  ('daniels_vdot','peak','Z4',9),
  ('daniels_vdot','peak','Z5',0),
  ('daniels_vdot','peak','Z6',5),
  ('daniels_vdot','peak','Z7',2),
  ('daniels_vdot','peak','Z8',0),
  ('daniels_vdot','race','Z1',30),
  ('daniels_vdot','race','Z2',55),
  ('daniels_vdot','race','Z3',2),
  ('daniels_vdot','race','Z4',10),
  ('daniels_vdot','race','Z5',0),
  ('daniels_vdot','race','Z6',2),
  ('daniels_vdot','race','Z7',1),
  ('daniels_vdot','race','Z8',0),

  -- ── PFITZINGER ───────────────────────────────────────────────────────────
  -- Piramidal: ~80-85% Z1-Z2; 10-15% Z3 (medium-long/MP); 5-8% Z4 (LT); 2-4% Z6+ (pfitzinger-doc).
  -- Long + medium-long ≈ 45-55% del volumen → Z2 domina por tiempo.
  ('pfitzinger','base','Z1',30),
  ('pfitzinger','base','Z2',54),
  ('pfitzinger','base','Z3',11),
  ('pfitzinger','base','Z4',4),
  ('pfitzinger','base','Z5',1),
  ('pfitzinger','base','Z6',0),
  ('pfitzinger','base','Z7',0),
  ('pfitzinger','base','Z8',0),
  ('pfitzinger','build','Z1',28),
  ('pfitzinger','build','Z2',52),
  ('pfitzinger','build','Z3',12),
  ('pfitzinger','build','Z4',6),
  ('pfitzinger','build','Z5',1),
  ('pfitzinger','build','Z6',1),
  ('pfitzinger','build','Z7',0),
  ('pfitzinger','build','Z8',0),
  ('pfitzinger','peak','Z1',25),
  ('pfitzinger','peak','Z2',52),
  ('pfitzinger','peak','Z3',11),
  ('pfitzinger','peak','Z4',6),
  ('pfitzinger','peak','Z5',1),
  ('pfitzinger','peak','Z6',4),
  ('pfitzinger','peak','Z7',1),
  ('pfitzinger','peak','Z8',0),
  ('pfitzinger','race','Z1',30),
  ('pfitzinger','race','Z2',52),
  ('pfitzinger','race','Z3',8),
  ('pfitzinger','race','Z4',6),
  ('pfitzinger','race','Z5',1),
  ('pfitzinger','race','Z6',2),
  ('pfitzinger','race','Z7',1),
  ('pfitzinger','race','Z8',0)
)
insert into public.methodology_zone_templates (methodology_id, phase_code, zone_code, target_pct)
select m.id, v.phase_code, v.zone_code, v.target_pct
from vals v join m on m.code = v.code
on conflict (methodology_id, phase_code, zone_code) do update
  set target_pct = excluded.target_pct;
