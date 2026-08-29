-- Seed: distance_band ('long'/'short') para las 7 metodologias restantes en
-- methodology_zone_templates (block_issurin, daniels_vdot, friel,
-- linear_matveyev, pfitzinger, pyramidal, threshold_sweet_spot).
-- ─────────────────────────────────────────────────────────────────────────────
--
-- CONTINUA la migracion 20260701120000_methodology_zone_templates_distance_band_column.sql
-- (anadio la columna distance_band + PK ampliada + sembro cejuela y
-- polarized_80_20 como PATRON). Esta migracion completa las 9 metodologias
-- del catalogo con especificidad por distancia. NO redefine columna ni PK
-- (asume que 20260701120000 ya se aplico antes que esta).
--
-- NO se ha tocado el motor ni lib/ai/swim-tools.ts / proposals-actions.ts:
-- este cambio es 100% datos (seed), el fallback a 'all' en
-- fetchMethodologyZoneTargets sigue intacto para cualquier fila que falte.
--
-- DIRECCION (evidencia, ver docs/specs/copiloto-individualizacion/cejuela-doctrina.md
-- y R3 de veracidad-datos.md, mismo respaldo que la migracion anterior):
--   LARGA distancia (ironman/70.3/marathon/half_marathon/ultra): TID MAS
--   PIRAMIDAL, con Z2/tempo (zona "gris") sustancial. Munoz et al. 2014
--   (Ironman, n=9, DOI 10.1123/ijspp.2012-0352) y Selles-Perez et al. 2019
--   (Half-Ironman, PMC6873141: PIRAMIDAL > POLARIZADO en recreacionales).
--   CORTA distancia (sprint/olimpico): TID con MAS PESO EN BANDA ALTA
--   (Z5-Z8), Z2/tempo fina. Cejuela & Selles-Perez 2022 (PMC9065268) y
--   Gonzalez-Rave et al. 2021 (DOI 10.1123/ijspp.2020-0906).
--
-- REGLA DE DERIVACION (COMO se calculo cada numero -- NO se inventaron 448
-- valores a mano; se derivaron programaticamente de la plantilla 'all' real
-- de cada metodologia con un shift de distancia documentado y consistente):
--
--   1. Se leyo la plantilla 'all' EXISTENTE de las 7 metodologias via MCP de
--      Supabase (methodology_zone_templates, distance_band='all', 4 fases x
--      8 zonas cada una). Esa fila 'all' es el punto de partida: el shift
--      solo la INCLINA hacia long/short, nunca la reescribe desde cero.
--
--   2. Se definio "banda alta" = Z5+Z6+Z7+Z8 (VO2max/anaerobico/neuromuscular)
--      y "banda tempo" = Z3+Z4 (umbral/tempo, la zona "gris" pinamidal).
--
--   3. Shift escalonado por fase (Npp = puntos porcentuales movidos), igual
--      patron que cejuela/polarized_80_20: base pequeno (el enfoque de
--      distancia todavia no domina la sesion), build/peak mayor (maxima
--      especificidad de carrera), race alto pero no maximo (la plantilla
--      'all' ya tiene sesgo de carrera):
--        base=3pp, build=7pp, peak=8pp, race=7pp
--
--   4. LONG: se mueven N pp desde la banda alta (Z5-Z8, repartidos
--      proporcional al peso relativo de cada zona dentro de esa banda) hacia
--      la banda tempo (Z3/Z4, repartidos proporcional a su peso actual). Si
--      la banda alta de la plantilla 'all' tiene menos masa que N, el shift
--      se topa al maximo disponible (nunca genera negativos) -- por eso en
--      metodologias con banda alta ya minima en 'all' (ej. pfitzinger,
--      linear_matveyev) la version 'long' puede vaciar Z5-Z8 del todo en
--      fases donde el shift agota esa banda: es el comportamiento esperado
--      de "empujar lo maximo posible hacia piramidal", no un error.
--
--   5. SHORT: se mueven N pp desde Z2+Z3 (proporcional, tope: nunca mas de la
--      mitad de esa masa combinada) hacia la banda alta (Z5-Z8, repartidos
--      proporcional a su peso actual en 'all'; si la banda alta es 0 en
--      'all', el shift completo aterriza en Z5 como primer escalon de
--      intensidad alta, sin inventar Z8 de la nada).
--
--   6. Redondeo: cada fila se redondea a enteros con el metodo del mayor
--      resto (largest remainder) para que la suma sea EXACTAMENTE 100 en
--      todas las filas (no 98-102): floor de cada valor, reparto del resto
--      entre las zonas con mayor parte fraccional.
--
--   Ejemplo (friel build, ver detalle mas abajo): 'all' Z1=14/Z2=55/Z3=18/
--   Z4=9/Z5=3/Z6=1/Z7=0/Z8=0 (banda alta=4, shift build=7pp, topado a 4) ->
--   'long' saca los 4pp de banda alta y los reparte en Z3/Z4 (proporcional
--   18:9) -> Z3=21/Z4=10, banda alta a 0. 'short' saca 7pp de Z2+Z3
--   (proporcional 55:18) y los mete en banda alta (proporcional 3:1:0:0,
--   banda alta ya tenia algo de masa) -> Z2=50/Z3=16/Z5=8/Z6=3.
--
-- Los `target_pct` EXACTOS de este seed son [heuristica] de ingenieria (regla
-- de shift, no medida): la DIRECCION (larga=mas piramidal/tempo, corta=mas
-- banda alta) esta MEDIDA en las fuentes citadas arriba; las magnitudes
-- concretas de cada celda NO salen de ningun estudio. NUNCA citar los papers
-- de arriba como respaldo de un target_pct exacto, solo de la direccion.
--
-- CARACTER PRESERVADO: el shift inclina, no reescribe. daniels_vdot y
-- pfitzinger siguen dominados por Z1+Z2 (volumen aerobico alto, marca de la
-- casa) en long y short; threshold_sweet_spot sigue con Z3+Z4 (umbral/sweet
-- spot) como nucleo en ambas bandas; block_issurin conserva su Z1 alto en
-- peak/race (bloques de concentracion); linear_matveyev y pyramidal
-- conservan su progresion piramidal de fase a fase.
--
-- IDEMPOTENTE: ON CONFLICT DO UPDATE.
--
-- APLICADA (version 20260701130000 en supabase_migrations.schema_migrations).
-- Comprobado 2026-08-29 contra la base: 9 metodologias distintas tienen filas
-- con `distance_band <> 'all'` — las 7 de este seed mas cejuela y
-- polarized_80_20, que sembro la migracion anterior. La cabecera decia
-- "NO APLICADA TODAVIA" y era falso.

with m as (
  select id, code from public.training_methodologies
  where code in (
    'block_issurin', 'daniels_vdot', 'friel', 'linear_matveyev',
    'pfitzinger', 'pyramidal', 'threshold_sweet_spot'
  )
),
vals(code, phase_code, zone_code, distance_band, target_pct) as (
  values
  ('block_issurin','base','Z1','long',22),
  ('block_issurin','base','Z2','long',63),
  ('block_issurin','base','Z3','long',10),
  ('block_issurin','base','Z4','long',5),
  ('block_issurin','base','Z5','long',0),
  ('block_issurin','base','Z6','long',0),
  ('block_issurin','base','Z7','long',0),
  ('block_issurin','base','Z8','long',0),
  ('block_issurin','build','Z1','long',28),
  ('block_issurin','build','Z2','long',46),
  ('block_issurin','build','Z3','long',11),
  ('block_issurin','build','Z4','long',14),
  ('block_issurin','build','Z5','long',1),
  ('block_issurin','build','Z6','long',0),
  ('block_issurin','build','Z7','long',0),
  ('block_issurin','build','Z8','long',0),
  ('block_issurin','peak','Z1','long',35),
  ('block_issurin','peak','Z2','long',35),
  ('block_issurin','peak','Z3','long',12),
  ('block_issurin','peak','Z4','long',14),
  ('block_issurin','peak','Z5','long',2),
  ('block_issurin','peak','Z6','long',1),
  ('block_issurin','peak','Z7','long',1),
  ('block_issurin','peak','Z8','long',0),
  ('block_issurin','race','Z1','long',28),
  ('block_issurin','race','Z2','long',38),
  ('block_issurin','race','Z3','long',11),
  ('block_issurin','race','Z4','long',16),
  ('block_issurin','race','Z5','long',4),
  ('block_issurin','race','Z6','long',2),
  ('block_issurin','race','Z7','long',1),
  ('block_issurin','race','Z8','long',0),
  ('block_issurin','base','Z1','short',22),
  ('block_issurin','base','Z2','short',60),
  ('block_issurin','base','Z3','short',8),
  ('block_issurin','base','Z4','short',4),
  ('block_issurin','base','Z5','short',4),
  ('block_issurin','base','Z6','short',2),
  ('block_issurin','base','Z7','short',0),
  ('block_issurin','base','Z8','short',0),
  ('block_issurin','build','Z1','short',28),
  ('block_issurin','build','Z2','short',40),
  ('block_issurin','build','Z3','short',7),
  ('block_issurin','build','Z4','short',10),
  ('block_issurin','build','Z5','short',9),
  ('block_issurin','build','Z6','short',4),
  ('block_issurin','build','Z7','short',2),
  ('block_issurin','build','Z8','short',0),
  ('block_issurin','peak','Z1','short',35),
  ('block_issurin','peak','Z2','short',28),
  ('block_issurin','peak','Z3','short',7),
  ('block_issurin','peak','Z4','short',10),
  ('block_issurin','peak','Z5','short',10),
  ('block_issurin','peak','Z6','short',7),
  ('block_issurin','peak','Z7','short',3),
  ('block_issurin','peak','Z8','short',0),
  ('block_issurin','race','Z1','short',28),
  ('block_issurin','race','Z2','short',32),
  ('block_issurin','race','Z3','short',7),
  ('block_issurin','race','Z4','short',12),
  ('block_issurin','race','Z5','short',12),
  ('block_issurin','race','Z6','short',6),
  ('block_issurin','race','Z7','short',3),
  ('block_issurin','race','Z8','short',0),
  ('daniels_vdot','base','Z1','long',35),
  ('daniels_vdot','base','Z2','long',60),
  ('daniels_vdot','base','Z3','long',3),
  ('daniels_vdot','base','Z4','long',2),
  ('daniels_vdot','base','Z5','long',0),
  ('daniels_vdot','base','Z6','long',0),
  ('daniels_vdot','base','Z7','long',0),
  ('daniels_vdot','base','Z8','long',0),
  ('daniels_vdot','build','Z1','long',30),
  ('daniels_vdot','build','Z2','long',52),
  ('daniels_vdot','build','Z3','long',7),
  ('daniels_vdot','build','Z4','long',11),
  ('daniels_vdot','build','Z5','long',0),
  ('daniels_vdot','build','Z6','long',0),
  ('daniels_vdot','build','Z7','long',0),
  ('daniels_vdot','build','Z8','long',0),
  ('daniels_vdot','peak','Z1','long',28),
  ('daniels_vdot','peak','Z2','long',54),
  ('daniels_vdot','peak','Z3','long',3),
  ('daniels_vdot','peak','Z4','long',15),
  ('daniels_vdot','peak','Z5','long',0),
  ('daniels_vdot','peak','Z6','long',0),
  ('daniels_vdot','peak','Z7','long',0),
  ('daniels_vdot','peak','Z8','long',0),
  ('daniels_vdot','race','Z1','long',30),
  ('daniels_vdot','race','Z2','long',55),
  ('daniels_vdot','race','Z3','long',3),
  ('daniels_vdot','race','Z4','long',12),
  ('daniels_vdot','race','Z5','long',0),
  ('daniels_vdot','race','Z6','long',0),
  ('daniels_vdot','race','Z7','long',0),
  ('daniels_vdot','race','Z8','long',0),
  ('daniels_vdot','base','Z1','short',35),
  ('daniels_vdot','base','Z2','short',57),
  ('daniels_vdot','base','Z3','short',2),
  ('daniels_vdot','base','Z4','short',1),
  ('daniels_vdot','base','Z5','short',3),
  ('daniels_vdot','base','Z6','short',0),
  ('daniels_vdot','base','Z7','short',2),
  ('daniels_vdot','base','Z8','short',0),
  ('daniels_vdot','build','Z1','short',30),
  ('daniels_vdot','build','Z2','short',46),
  ('daniels_vdot','build','Z3','short',4),
  ('daniels_vdot','build','Z4','short',8),
  ('daniels_vdot','build','Z5','short',0),
  ('daniels_vdot','build','Z6','short',7),
  ('daniels_vdot','build','Z7','short',5),
  ('daniels_vdot','build','Z8','short',0),
  ('daniels_vdot','peak','Z1','short',28),
  ('daniels_vdot','peak','Z2','short',46),
  ('daniels_vdot','peak','Z3','short',2),
  ('daniels_vdot','peak','Z4','short',9),
  ('daniels_vdot','peak','Z5','short',0),
  ('daniels_vdot','peak','Z6','short',11),
  ('daniels_vdot','peak','Z7','short',4),
  ('daniels_vdot','peak','Z8','short',0),
  ('daniels_vdot','race','Z1','short',30),
  ('daniels_vdot','race','Z2','short',48),
  ('daniels_vdot','race','Z3','short',2),
  ('daniels_vdot','race','Z4','short',10),
  ('daniels_vdot','race','Z5','short',0),
  ('daniels_vdot','race','Z6','short',7),
  ('daniels_vdot','race','Z7','short',3),
  ('daniels_vdot','race','Z8','short',0),
  ('friel','base','Z1','long',18),
  ('friel','base','Z2','long',62),
  ('friel','base','Z3','long',16),
  ('friel','base','Z4','long',4),
  ('friel','base','Z5','long',0),
  ('friel','base','Z6','long',0),
  ('friel','base','Z7','long',0),
  ('friel','base','Z8','long',0),
  ('friel','build','Z1','long',14),
  ('friel','build','Z2','long',55),
  ('friel','build','Z3','long',21),
  ('friel','build','Z4','long',10),
  ('friel','build','Z5','long',0),
  ('friel','build','Z6','long',0),
  ('friel','build','Z7','long',0),
  ('friel','build','Z8','long',0),
  ('friel','peak','Z1','long',15),
  ('friel','peak','Z2','long',50),
  ('friel','peak','Z3','long',22),
  ('friel','peak','Z4','long',13),
  ('friel','peak','Z5','long',0),
  ('friel','peak','Z6','long',0),
  ('friel','peak','Z7','long',0),
  ('friel','peak','Z8','long',0),
  ('friel','race','Z1','long',12),
  ('friel','race','Z2','long',45),
  ('friel','race','Z3','long',24),
  ('friel','race','Z4','long',17),
  ('friel','race','Z5','long',1),
  ('friel','race','Z6','long',1),
  ('friel','race','Z7','long',0),
  ('friel','race','Z8','long',0),
  ('friel','base','Z1','short',18),
  ('friel','base','Z2','short',60),
  ('friel','base','Z3','short',13),
  ('friel','base','Z4','short',4),
  ('friel','base','Z5','short',3),
  ('friel','base','Z6','short',2),
  ('friel','base','Z7','short',0),
  ('friel','base','Z8','short',0),
  ('friel','build','Z1','short',14),
  ('friel','build','Z2','short',50),
  ('friel','build','Z3','short',16),
  ('friel','build','Z4','short',9),
  ('friel','build','Z5','short',8),
  ('friel','build','Z6','short',3),
  ('friel','build','Z7','short',0),
  ('friel','build','Z8','short',0),
  ('friel','peak','Z1','short',15),
  ('friel','peak','Z2','short',44),
  ('friel','peak','Z3','short',16),
  ('friel','peak','Z4','short',11),
  ('friel','peak','Z5','short',9),
  ('friel','peak','Z6','short',5),
  ('friel','peak','Z7','short',0),
  ('friel','peak','Z8','short',0),
  ('friel','race','Z1','short',12),
  ('friel','race','Z2','short',40),
  ('friel','race','Z3','short',18),
  ('friel','race','Z4','short',14),
  ('friel','race','Z5','short',11),
  ('friel','race','Z6','short',3),
  ('friel','race','Z7','short',2),
  ('friel','race','Z8','short',0),
  ('linear_matveyev','base','Z1','long',32),
  ('linear_matveyev','base','Z2','long',55),
  ('linear_matveyev','base','Z3','long',9),
  ('linear_matveyev','base','Z4','long',4),
  ('linear_matveyev','base','Z5','long',0),
  ('linear_matveyev','base','Z6','long',0),
  ('linear_matveyev','base','Z7','long',0),
  ('linear_matveyev','base','Z8','long',0),
  ('linear_matveyev','build','Z1','long',28),
  ('linear_matveyev','build','Z2','long',50),
  ('linear_matveyev','build','Z3','long',15),
  ('linear_matveyev','build','Z4','long',7),
  ('linear_matveyev','build','Z5','long',0),
  ('linear_matveyev','build','Z6','long',0),
  ('linear_matveyev','build','Z7','long',0),
  ('linear_matveyev','build','Z8','long',0),
  ('linear_matveyev','peak','Z1','long',22),
  ('linear_matveyev','peak','Z2','long',48),
  ('linear_matveyev','peak','Z3','long',18),
  ('linear_matveyev','peak','Z4','long',12),
  ('linear_matveyev','peak','Z5','long',0),
  ('linear_matveyev','peak','Z6','long',0),
  ('linear_matveyev','peak','Z7','long',0),
  ('linear_matveyev','peak','Z8','long',0),
  ('linear_matveyev','race','Z1','long',20),
  ('linear_matveyev','race','Z2','long',45),
  ('linear_matveyev','race','Z3','long',19),
  ('linear_matveyev','race','Z4','long',15),
  ('linear_matveyev','race','Z5','long',1),
  ('linear_matveyev','race','Z6','long',0),
  ('linear_matveyev','race','Z7','long',0),
  ('linear_matveyev','race','Z8','long',0),
  ('linear_matveyev','base','Z1','short',32),
  ('linear_matveyev','base','Z2','short',52),
  ('linear_matveyev','base','Z3','short',8),
  ('linear_matveyev','base','Z4','short',3),
  ('linear_matveyev','base','Z5','short',3),
  ('linear_matveyev','base','Z6','short',2),
  ('linear_matveyev','base','Z7','short',0),
  ('linear_matveyev','base','Z8','short',0),
  ('linear_matveyev','build','Z1','short',28),
  ('linear_matveyev','build','Z2','short',44),
  ('linear_matveyev','build','Z3','short',12),
  ('linear_matveyev','build','Z4','short',6),
  ('linear_matveyev','build','Z5','short',7),
  ('linear_matveyev','build','Z6','short',3),
  ('linear_matveyev','build','Z7','short',0),
  ('linear_matveyev','build','Z8','short',0),
  ('linear_matveyev','peak','Z1','short',22),
  ('linear_matveyev','peak','Z2','short',42),
  ('linear_matveyev','peak','Z3','short',12),
  ('linear_matveyev','peak','Z4','short',10),
  ('linear_matveyev','peak','Z5','short',9),
  ('linear_matveyev','peak','Z6','short',5),
  ('linear_matveyev','peak','Z7','short',0),
  ('linear_matveyev','peak','Z8','short',0),
  ('linear_matveyev','race','Z1','short',20),
  ('linear_matveyev','race','Z2','short',40),
  ('linear_matveyev','race','Z3','short',13),
  ('linear_matveyev','race','Z4','short',12),
  ('linear_matveyev','race','Z5','short',9),
  ('linear_matveyev','race','Z6','short',4),
  ('linear_matveyev','race','Z7','short',2),
  ('linear_matveyev','race','Z8','short',0),
  ('pfitzinger','base','Z1','long',30),
  ('pfitzinger','base','Z2','long',54),
  ('pfitzinger','base','Z3','long',12),
  ('pfitzinger','base','Z4','long',4),
  ('pfitzinger','base','Z5','long',0),
  ('pfitzinger','base','Z6','long',0),
  ('pfitzinger','base','Z7','long',0),
  ('pfitzinger','base','Z8','long',0),
  ('pfitzinger','build','Z1','long',28),
  ('pfitzinger','build','Z2','long',52),
  ('pfitzinger','build','Z3','long',13),
  ('pfitzinger','build','Z4','long',7),
  ('pfitzinger','build','Z5','long',0),
  ('pfitzinger','build','Z6','long',0),
  ('pfitzinger','build','Z7','long',0),
  ('pfitzinger','build','Z8','long',0),
  ('pfitzinger','peak','Z1','long',25),
  ('pfitzinger','peak','Z2','long',52),
  ('pfitzinger','peak','Z3','long',15),
  ('pfitzinger','peak','Z4','long',8),
  ('pfitzinger','peak','Z5','long',0),
  ('pfitzinger','peak','Z6','long',0),
  ('pfitzinger','peak','Z7','long',0),
  ('pfitzinger','peak','Z8','long',0),
  ('pfitzinger','race','Z1','long',30),
  ('pfitzinger','race','Z2','long',52),
  ('pfitzinger','race','Z3','long',10),
  ('pfitzinger','race','Z4','long',8),
  ('pfitzinger','race','Z5','long',0),
  ('pfitzinger','race','Z6','long',0),
  ('pfitzinger','race','Z7','long',0),
  ('pfitzinger','race','Z8','long',0),
  ('pfitzinger','base','Z1','short',30),
  ('pfitzinger','base','Z2','short',52),
  ('pfitzinger','base','Z3','short',10),
  ('pfitzinger','base','Z4','short',4),
  ('pfitzinger','base','Z5','short',4),
  ('pfitzinger','base','Z6','short',0),
  ('pfitzinger','base','Z7','short',0),
  ('pfitzinger','base','Z8','short',0),
  ('pfitzinger','build','Z1','short',28),
  ('pfitzinger','build','Z2','short',46),
  ('pfitzinger','build','Z3','short',11),
  ('pfitzinger','build','Z4','short',6),
  ('pfitzinger','build','Z5','short',5),
  ('pfitzinger','build','Z6','short',4),
  ('pfitzinger','build','Z7','short',0),
  ('pfitzinger','build','Z8','short',0),
  ('pfitzinger','peak','Z1','short',25),
  ('pfitzinger','peak','Z2','short',46),
  ('pfitzinger','peak','Z3','short',10),
  ('pfitzinger','peak','Z4','short',6),
  ('pfitzinger','peak','Z5','short',2),
  ('pfitzinger','peak','Z6','short',9),
  ('pfitzinger','peak','Z7','short',2),
  ('pfitzinger','peak','Z8','short',0),
  ('pfitzinger','race','Z1','short',30),
  ('pfitzinger','race','Z2','short',46),
  ('pfitzinger','race','Z3','short',7),
  ('pfitzinger','race','Z4','short',6),
  ('pfitzinger','race','Z5','short',3),
  ('pfitzinger','race','Z6','short',5),
  ('pfitzinger','race','Z7','short',3),
  ('pfitzinger','race','Z8','short',0),
  ('pyramidal','base','Z1','long',30),
  ('pyramidal','base','Z2','long',57),
  ('pyramidal','base','Z3','long',9),
  ('pyramidal','base','Z4','long',4),
  ('pyramidal','base','Z5','long',0),
  ('pyramidal','base','Z6','long',0),
  ('pyramidal','base','Z7','long',0),
  ('pyramidal','base','Z8','long',0),
  ('pyramidal','build','Z1','long',25),
  ('pyramidal','build','Z2','long',53),
  ('pyramidal','build','Z3','long',15),
  ('pyramidal','build','Z4','long',7),
  ('pyramidal','build','Z5','long',0),
  ('pyramidal','build','Z6','long',0),
  ('pyramidal','build','Z7','long',0),
  ('pyramidal','build','Z8','long',0),
  ('pyramidal','peak','Z1','long',22),
  ('pyramidal','peak','Z2','long',51),
  ('pyramidal','peak','Z3','long',15),
  ('pyramidal','peak','Z4','long',12),
  ('pyramidal','peak','Z5','long',0),
  ('pyramidal','peak','Z6','long',0),
  ('pyramidal','peak','Z7','long',0),
  ('pyramidal','peak','Z8','long',0),
  ('pyramidal','race','Z1','long',20),
  ('pyramidal','race','Z2','long',50),
  ('pyramidal','race','Z3','long',16),
  ('pyramidal','race','Z4','long',13),
  ('pyramidal','race','Z5','long',1),
  ('pyramidal','race','Z6','long',0),
  ('pyramidal','race','Z7','long',0),
  ('pyramidal','race','Z8','long',0),
  ('pyramidal','base','Z1','short',30),
  ('pyramidal','base','Z2','short',54),
  ('pyramidal','base','Z3','short',8),
  ('pyramidal','base','Z4','short',3),
  ('pyramidal','base','Z5','short',3),
  ('pyramidal','base','Z6','short',2),
  ('pyramidal','base','Z7','short',0),
  ('pyramidal','base','Z8','short',0),
  ('pyramidal','build','Z1','short',25),
  ('pyramidal','build','Z2','short',47),
  ('pyramidal','build','Z3','short',12),
  ('pyramidal','build','Z4','short',6),
  ('pyramidal','build','Z5','short',7),
  ('pyramidal','build','Z6','short',3),
  ('pyramidal','build','Z7','short',0),
  ('pyramidal','build','Z8','short',0),
  ('pyramidal','peak','Z1','short',22),
  ('pyramidal','peak','Z2','short',44),
  ('pyramidal','peak','Z3','short',9),
  ('pyramidal','peak','Z4','short',8),
  ('pyramidal','peak','Z5','short',7),
  ('pyramidal','peak','Z6','short',6),
  ('pyramidal','peak','Z7','short',4),
  ('pyramidal','peak','Z8','short',0),
  ('pyramidal','race','Z1','short',20),
  ('pyramidal','race','Z2','short',44),
  ('pyramidal','race','Z3','short',11),
  ('pyramidal','race','Z4','short',10),
  ('pyramidal','race','Z5','short',9),
  ('pyramidal','race','Z6','short',4),
  ('pyramidal','race','Z7','short',2),
  ('pyramidal','race','Z8','short',0),
  ('threshold_sweet_spot','base','Z1','long',15),
  ('threshold_sweet_spot','base','Z2','long',40),
  ('threshold_sweet_spot','base','Z3','long',34),
  ('threshold_sweet_spot','base','Z4','long',11),
  ('threshold_sweet_spot','base','Z5','long',0),
  ('threshold_sweet_spot','base','Z6','long',0),
  ('threshold_sweet_spot','base','Z7','long',0),
  ('threshold_sweet_spot','base','Z8','long',0),
  ('threshold_sweet_spot','build','Z1','long',12),
  ('threshold_sweet_spot','build','Z2','long',33),
  ('threshold_sweet_spot','build','Z3','long',39),
  ('threshold_sweet_spot','build','Z4','long',16),
  ('threshold_sweet_spot','build','Z5','long',0),
  ('threshold_sweet_spot','build','Z6','long',0),
  ('threshold_sweet_spot','build','Z7','long',0),
  ('threshold_sweet_spot','build','Z8','long',0),
  ('threshold_sweet_spot','peak','Z1','long',10),
  ('threshold_sweet_spot','peak','Z2','long',28),
  ('threshold_sweet_spot','peak','Z3','long',40),
  ('threshold_sweet_spot','peak','Z4','long',20),
  ('threshold_sweet_spot','peak','Z5','long',1),
  ('threshold_sweet_spot','peak','Z6','long',1),
  ('threshold_sweet_spot','peak','Z7','long',0),
  ('threshold_sweet_spot','peak','Z8','long',0),
  ('threshold_sweet_spot','race','Z1','long',10),
  ('threshold_sweet_spot','race','Z2','long',25),
  ('threshold_sweet_spot','race','Z3','long',34),
  ('threshold_sweet_spot','race','Z4','long',25),
  ('threshold_sweet_spot','race','Z5','long',4),
  ('threshold_sweet_spot','race','Z6','long',1),
  ('threshold_sweet_spot','race','Z7','long',1),
  ('threshold_sweet_spot','race','Z8','long',0),
  ('threshold_sweet_spot','base','Z1','short',15),
  ('threshold_sweet_spot','base','Z2','short',38),
  ('threshold_sweet_spot','base','Z3','short',31),
  ('threshold_sweet_spot','base','Z4','short',10),
  ('threshold_sweet_spot','base','Z5','short',4),
  ('threshold_sweet_spot','base','Z6','short',2),
  ('threshold_sweet_spot','base','Z7','short',0),
  ('threshold_sweet_spot','base','Z8','short',0),
  ('threshold_sweet_spot','build','Z1','short',12),
  ('threshold_sweet_spot','build','Z2','short',30),
  ('threshold_sweet_spot','build','Z3','short',31),
  ('threshold_sweet_spot','build','Z4','short',15),
  ('threshold_sweet_spot','build','Z5','short',7),
  ('threshold_sweet_spot','build','Z6','short',5),
  ('threshold_sweet_spot','build','Z7','short',0),
  ('threshold_sweet_spot','build','Z8','short',0),
  ('threshold_sweet_spot','peak','Z1','short',10),
  ('threshold_sweet_spot','peak','Z2','short',24),
  ('threshold_sweet_spot','peak','Z3','short',31),
  ('threshold_sweet_spot','peak','Z4','short',17),
  ('threshold_sweet_spot','peak','Z5','short',9),
  ('threshold_sweet_spot','peak','Z6','short',7),
  ('threshold_sweet_spot','peak','Z7','short',2),
  ('threshold_sweet_spot','peak','Z8','short',0),
  ('threshold_sweet_spot','race','Z1','short',10),
  ('threshold_sweet_spot','race','Z2','short',22),
  ('threshold_sweet_spot','race','Z3','short',26),
  ('threshold_sweet_spot','race','Z4','short',22),
  ('threshold_sweet_spot','race','Z5','short',12),
  ('threshold_sweet_spot','race','Z6','short',5),
  ('threshold_sweet_spot','race','Z7','short',3),
  ('threshold_sweet_spot','race','Z8','short',0)
)
insert into public.methodology_zone_templates (methodology_id, phase_code, zone_code, distance_band, target_pct)
select m.id, v.phase_code, v.zone_code, v.distance_band, v.target_pct
from vals v join m on m.code = v.code
on conflict (methodology_id, phase_code, zone_code, distance_band) do update
  set target_pct = excluded.target_pct;

-- Verificacion de suma ~100 por (methodology, phase, distance_band) para las
-- filas sembradas aqui. No es una constraint SQL (redondeo de enteros puede
-- dar 99-101 en teoria, aunque el largest-remainder usado en la derivacion
-- deberia dar exactamente 100 en todas), sirve de smoke-check manual post-apply:
--
--   select tm.code, t.phase_code, t.distance_band, sum(t.target_pct)
--   from public.methodology_zone_templates t
--   join public.training_methodologies tm on tm.id = t.methodology_id
--   where tm.code in (
--     'block_issurin', 'daniels_vdot', 'friel', 'linear_matveyev',
--     'pfitzinger', 'pyramidal', 'threshold_sweet_spot'
--   )
--   and t.distance_band in ('long','short')
--   group by 1,2,3
--   having sum(t.target_pct) not between 98 and 102;
--
--   (deberia devolver 0 filas tras aplicar este seed)
--
-- Y cobertura total de las 9 metodologias (cejuela/polarized_80_20 de la
-- migracion anterior + estas 7) con banda long/short sembrada:
--
--   select tm.code, count(distinct t.distance_band) as bandas
--   from public.methodology_zone_templates t
--   join public.training_methodologies tm on tm.id = t.methodology_id
--   where t.distance_band in ('long','short')
--   group by 1
--   having count(distinct t.distance_band) < 2;
--
--   (deberia devolver 0 filas: las 9 metodologias con 'long' Y 'short')
