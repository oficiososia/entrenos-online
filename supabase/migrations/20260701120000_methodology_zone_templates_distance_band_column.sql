-- Migracion: columna distance_band en methodology_zone_templates (FUENTE UNICA)
-- ─────────────────────────────────────────────────────────────────────────────
--
-- REEMPLAZA a la migracion 20260630120000_zone_templates_distance_band.sql
-- (creaba una TABLA SEPARADA methodology_zone_templates_distance con fallback
-- COALESCE a la generica). Esa migracion NUNCA se aplico y se elimina del repo
-- en el mismo cambio (ver lib/methodologies/zone-distance-specificity.test.ts,
-- tambien eliminado: sus fixtures se migran a este test).
--
-- Por que single-table y no tabla separada (R7 del pre-implementacion-gate.md,
-- regla del coach de no-legacy): una tabla separada + COALESCE crea DOS
-- fuentes de verdad para el mismo dato (% de zona por metodologia/fase). Con
-- eso, cualquier lector nuevo puede olvidarse de aplicar el fallback y leer la
-- generica sin darse cuenta, o peor: los dos caminos divergen con el tiempo
-- (uno se actualiza, el otro no). Anadir `distance_band` como COLUMNA de la
-- tabla EXISTENTE methodology_zone_templates evita esa bifurcacion: hay una
-- unica tabla, una unica query, y 'all' es simplemente la fila generica de
-- siempre (no un caso especial).
--
-- PROBLEMA que resuelve (C6 del backlog, P0 de plan-implementacion.md Fase 3):
--   methodology_zone_templates no distinguia distancia. Un Ironman/70.3 y un
--   Sprint/Olimpico con la MISMA metodologia recibian el mismo % de zona por
--   fase. Eso homogeneiza el plan entre distancias (D1 del gate de calidad:
--   par minimo de divergencia entre metodologias/perfiles ~0.000).
--
-- DIRECCION (evidencia, ver docs/specs/copiloto-individualizacion/cejuela-doctrina.md
-- y R3 de veracidad-datos.md - "Laursen 2002" queda RETIRADO como fuente, era
-- una cita de HIIT mal atribuida a distribucion de intensidad en Ironman):
--   Larga distancia (ironman/70.3/marathon/half_marathon/ultra): la TID es MAS
--   PIRAMIDAL, con Z2/tempo (zona "gris" entre umbrales) SUSTANCIAL. Medido en
--   Munoz et al. 2014 (Ironman, n=9, DOI 10.1123/ijspp.2012-0352: Z2=28% de
--   temporada, mas Z1 -> mejor rendimiento r=-0.92, mas %Z2 -> peor r=+0.94) y
--   en Selles-Perez et al. 2019 (Half-Ironman, PMC6873141: grupo PIRAMIDAL con
--   Z2=18.8% rindio mejor que el POLARIZADO con Z2=4.2% en recreacionales).
--   Corta distancia (sprint/olimpico): la TID tiene MAS PESO EN LA BANDA ALTA
--   (Z5-Z8) y Z2/tempo se mantiene fina. Medido en Cejuela & Selles-Perez 2022
--   (world-class Tokio 2020, PMC9065268: Z1=82%/Z2=7%/Z3=11% por tiempo en
--   temporada corta) y consistente con Gonzalez-Rave et al. 2021 (natacion,
--   DOI 10.1123/ijspp.2020-0906: sprint -> polarizado/umbral, larga -> piramidal).
--
-- Los `target_pct` EXACTOS de este seed son [heuristica] de ingenieria: la
-- DIRECCION (larga=mas Z2/Z3 tempo, corta=mas Z5-Z8) esta MEDIDA en las
-- fuentes de arriba; las magnitudes concretas no salen de ningun estudio (R3,
-- regla de oro del gate). NUNCA citar "Laursen 2002" como respaldo de estos
-- numeros: ese paper es una revision de HIIT, no de distribucion de
-- intensidad en Ironman/triatlon.
--
-- Alcance de este seed (empieza por cejuela y polarized_80_20, plan-implementacion.md
-- Fase 3 punto 2): otras metodologias quedan en 'all' (generico) hasta que se
-- extienda el seed; el codigo (fetchMethodologyZoneTargets) hace fallback a
-- 'all' cuando no hay fila para la banda pedida, asi que no romper metodologias
-- sin seed de banda.
--
-- IDEMPOTENTE: ON CONFLICT DO UPDATE.
--
-- APLICADA (version 20260701120000 en supabase_migrations.schema_migrations).
-- Comprobado 2026-08-29 contra la base: information_schema.columns tiene
-- `methodology_zone_templates.distance_band`. La cabecera decia "NO APLICADA
-- TODAVIA" y era falso.

-- 1. Anadir distance_band con default 'all' (generico = comportamiento actual
--    para TODAS las filas existentes; ninguna fila pierde su significado).
alter table public.methodology_zone_templates
  add column if not exists distance_band text not null default 'all'
  check (distance_band in ('long', 'short', 'all'));

comment on column public.methodology_zone_templates.distance_band is
  'Especificidad por distancia del evento objetivo: long (ironman/70.3/marathon/half_marathon/ultra), short (sprint/olympic/5k/10k), all (generico, sin especificidad -- default y fallback). Direccion anclada a Cejuela/Esteve-Lanao + Munoz 2014 + Selles-Perez 2019 (ver cejuela-doctrina.md); target_pct exactos son heuristica de ingenieria.';

-- 2. Ampliar la PK para incluir distance_band (antes: methodology_id,
--    phase_code, zone_code). Sin esto, sembrar 'long'/'short' junto al 'all'
--    existente violaria la PK original (mismo methodology_id+phase_code+zone_code).
alter table public.methodology_zone_templates
  drop constraint if exists methodology_zone_templates_pkey;

alter table public.methodology_zone_templates
  add constraint methodology_zone_templates_pkey
  primary key (methodology_id, phase_code, zone_code, distance_band);

-- 3. Seed: cejuela y polarized_80_20 por banda de distancia (empezando aqui,
--    conforme al plan de Fase 3; el resto de metodologias se sirven de la fila
--    'all' generica ya existente via fallback).
--
--    Cada fila de banda ('long'/'short') REEMPLAZA la fila 'all' equivalente
--    para las metodologias/fases sembradas aqui -- el fallback en TypeScript
--    (fetchMethodologyZoneTargets) solo se dispara cuando NO hay fila para la
--    banda pedida (p.ej. metodologia sin seed de banda, o distance_band='all'
--    explicito en la consulta).

with m as (
  select id, code from public.training_methodologies
  where code in ('cejuela', 'polarized_80_20')
),
vals(code, phase_code, zone_code, distance_band, target_pct) as (
  values
  -- ═══════════════════════════════════════════════════════════════════════
  -- CEJUELA - largo (ironman/70.3): piramidal con Z2/tempo sustancial
  -- (Munoz 2014 Ironman Z2=28%; Selles-Perez 2019 Half PYR Z2=18.8%).
  -- ═══════════════════════════════════════════════════════════════════════
  ('cejuela','base','Z1','long',22),
  ('cejuela','base','Z2','long',60),
  ('cejuela','base','Z3','long',8),
  ('cejuela','base','Z4','long',5),
  ('cejuela','base','Z5','long',2),
  ('cejuela','base','Z6','long',2),
  ('cejuela','base','Z7','long',1),
  ('cejuela','base','Z8','long',0),
  -- Build larga: sube Z3-Z4 (tempo/ritmo IM), Z2 sigue sustancial (no se vacia
  -- del todo como en corta), banda alta se mantiene contenida.
  ('cejuela','build','Z1','long',18),
  ('cejuela','build','Z2','long',50),
  ('cejuela','build','Z3','long',14),
  ('cejuela','build','Z4','long',10),
  ('cejuela','build','Z5','long',4),
  ('cejuela','build','Z6','long',3),
  ('cejuela','build','Z7','long',1),
  ('cejuela','build','Z8','long',0),
  ('cejuela','peak','Z1','long',16),
  ('cejuela','peak','Z2','long',46),
  ('cejuela','peak','Z3','long',16),
  ('cejuela','peak','Z4','long',12),
  ('cejuela','peak','Z5','long',5),
  ('cejuela','peak','Z6','long',3),
  ('cejuela','peak','Z7','long',2),
  ('cejuela','peak','Z8','long',0),
  ('cejuela','race','Z1','long',15),
  ('cejuela','race','Z2','long',42),
  ('cejuela','race','Z3','long',18),
  ('cejuela','race','Z4','long',14),
  ('cejuela','race','Z5','long',6),
  ('cejuela','race','Z6','long',3),
  ('cejuela','race','Z7','long',2),
  ('cejuela','race','Z8','long',0),

  -- ═══════════════════════════════════════════════════════════════════════
  -- CEJUELA - corto (sprint/olimpico): mas peso en banda alta (Z5-Z8),
  -- Z2/tempo fina (Cejuela & Selles-Perez 2022 world-class corta: Z1=82/Z2=7/Z3=11).
  -- ═══════════════════════════════════════════════════════════════════════
  ('cejuela','base','Z1','short',24),
  ('cejuela','base','Z2','short',58),
  ('cejuela','base','Z3','short',6),
  ('cejuela','base','Z4','short',3),
  ('cejuela','base','Z5','short',2),
  ('cejuela','base','Z6','short',5),
  ('cejuela','base','Z7','short',2),
  ('cejuela','base','Z8','short',0),
  ('cejuela','build','Z1','short',20),
  ('cejuela','build','Z2','short',48),
  ('cejuela','build','Z3','short',6),
  ('cejuela','build','Z4','short',4),
  ('cejuela','build','Z5','short',6),
  ('cejuela','build','Z6','short',9),
  ('cejuela','build','Z7','short',6),
  ('cejuela','build','Z8','short',1),
  ('cejuela','peak','Z1','short',18),
  ('cejuela','peak','Z2','short',44),
  ('cejuela','peak','Z3','short',5),
  ('cejuela','peak','Z4','short',4),
  ('cejuela','peak','Z5','short',7),
  ('cejuela','peak','Z6','short',11),
  ('cejuela','peak','Z7','short',8),
  ('cejuela','peak','Z8','short',3),
  ('cejuela','race','Z1','short',17),
  ('cejuela','race','Z2','short',41),
  ('cejuela','race','Z3','short',5),
  ('cejuela','race','Z4','short',5),
  ('cejuela','race','Z5','short',8),
  ('cejuela','race','Z6','short',12),
  ('cejuela','race','Z7','short',9),
  ('cejuela','race','Z8','short',3),

  -- ═══════════════════════════════════════════════════════════════════════
  -- POLARIZED_80_20 - largo: sigue siendo polarizado (Z1+Z2 domina), pero
  -- desplaza algo de peso de la banda alta hacia Z3/tempo respecto al generico.
  -- ═══════════════════════════════════════════════════════════════════════
  ('polarized_80_20','base','Z1','long',20),
  ('polarized_80_20','base','Z2','long',68),
  ('polarized_80_20','base','Z3','long',6),
  ('polarized_80_20','base','Z4','long',2),
  ('polarized_80_20','base','Z5','long',1),
  ('polarized_80_20','base','Z6','long',2),
  ('polarized_80_20','base','Z7','long',1),
  ('polarized_80_20','base','Z8','long',0),
  ('polarized_80_20','build','Z1','long',17),
  ('polarized_80_20','build','Z2','long',58),
  ('polarized_80_20','build','Z3','long',13),
  ('polarized_80_20','build','Z4','long',6),
  ('polarized_80_20','build','Z5','long',2),
  ('polarized_80_20','build','Z6','long',3),
  ('polarized_80_20','build','Z7','long',1),
  ('polarized_80_20','build','Z8','long',0),
  ('polarized_80_20','peak','Z1','long',15),
  ('polarized_80_20','peak','Z2','long',54),
  ('polarized_80_20','peak','Z3','long',15),
  ('polarized_80_20','peak','Z4','long',9),
  ('polarized_80_20','peak','Z5','long',3),
  ('polarized_80_20','peak','Z6','long',3),
  ('polarized_80_20','peak','Z7','long',1),
  ('polarized_80_20','peak','Z8','long',0),
  ('polarized_80_20','race','Z1','long',14),
  ('polarized_80_20','race','Z2','long',50),
  ('polarized_80_20','race','Z3','long',17),
  ('polarized_80_20','race','Z4','long',11),
  ('polarized_80_20','race','Z5','long',4),
  ('polarized_80_20','race','Z6','long',3),
  ('polarized_80_20','race','Z7','long',1),
  ('polarized_80_20','race','Z8','long',0),

  -- ═══════════════════════════════════════════════════════════════════════
  -- POLARIZED_80_20 - corto: banda alta explicita (VO2max/ritmo carrera),
  -- Z3-Z4 (zona gris) se mantiene minima (coherente con la doctrina polarizada).
  -- ═══════════════════════════════════════════════════════════════════════
  ('polarized_80_20','base','Z1','short',20),
  ('polarized_80_20','base','Z2','short',70),
  ('polarized_80_20','base','Z3','short',2),
  ('polarized_80_20','base','Z4','short',1),
  ('polarized_80_20','base','Z5','short',1),
  ('polarized_80_20','base','Z6','short',4),
  ('polarized_80_20','base','Z7','short',2),
  ('polarized_80_20','base','Z8','short',0),
  ('polarized_80_20','build','Z1','short',17),
  ('polarized_80_20','build','Z2','short',60),
  ('polarized_80_20','build','Z3','short',2),
  ('polarized_80_20','build','Z4','short',2),
  ('polarized_80_20','build','Z5','short',4),
  ('polarized_80_20','build','Z6','short',8),
  ('polarized_80_20','build','Z7','short',5),
  ('polarized_80_20','build','Z8','short',2),
  ('polarized_80_20','peak','Z1','short',15),
  ('polarized_80_20','peak','Z2','short',55),
  ('polarized_80_20','peak','Z3','short',2),
  ('polarized_80_20','peak','Z4','short',3),
  ('polarized_80_20','peak','Z5','short',5),
  ('polarized_80_20','peak','Z6','short',11),
  ('polarized_80_20','peak','Z7','short',6),
  ('polarized_80_20','peak','Z8','short',3),
  ('polarized_80_20','race','Z1','short',15),
  ('polarized_80_20','race','Z2','short',50),
  ('polarized_80_20','race','Z3','short',5),
  ('polarized_80_20','race','Z4','short',5),
  ('polarized_80_20','race','Z5','short',6),
  ('polarized_80_20','race','Z6','short',10),
  ('polarized_80_20','race','Z7','short',7),
  ('polarized_80_20','race','Z8','short',2)
)
insert into public.methodology_zone_templates (methodology_id, phase_code, zone_code, distance_band, target_pct)
select m.id, v.phase_code, v.zone_code, v.distance_band, v.target_pct
from vals v join m on m.code = v.code
on conflict (methodology_id, phase_code, zone_code, distance_band) do update
  set target_pct = excluded.target_pct;

-- 4. Verificacion de suma ~100 por (methodology, phase, distance_band) para
--    las filas sembradas aqui. No es una constraint SQL (redondeo de enteros
--    puede dar 99-101), pero sirve de smoke-check manual post-apply:
--
--   select methodology_id, phase_code, distance_band, sum(target_pct)
--   from public.methodology_zone_templates
--   where distance_band in ('long','short')
--   group by 1,2,3
--   having sum(target_pct) not between 98 and 102;
--
--   (deberia devolver 0 filas tras aplicar este seed)
