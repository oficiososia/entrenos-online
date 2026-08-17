-- Siembra de PREPARACIONES y ACTIVACIONES — temporada 2025-26.
--
-- 46 piezas extraídas del histórico real del entrenador, no inventadas.
-- Fuente: `historico-tp\extraccion\y2526\calentamientos.json` (289 segmentos
-- con literal verificado carácter a carácter contra el CSV de TrainingPeaks).
--
-- CRITERIO DE CORTE: solo lo que escribió MÁS DE UNA VEZ. La repetición es su
-- firma; lo que sale una sola vez es una sesión concreta, no material de
-- catálogo. Cobertura de lo sembrado sobre el total de segmentos escritos:
--   preparación  nado 66% · bici 73% · carrera 90%
--   activación   nado 86% · bici 70% · carrera 89%
--
-- Solo 2025-26: la firma de 2024-25 está muerta (`4x40"` pasó a `6x40"`;
-- `50' Z1 + 4x1' Z5` de bici desapareció). Sembrar el promedio de dos años
-- sería una versión del entrenador que ya no existe.
--
-- SIN NIVEL (`level_id` null) y SIN eje de zona en la activación: 167 pares
-- zona↔calentamiento de tres análisis independientes demuestran que el
-- calentamiento no depende de la zona del día — depende de la plantilla
-- vigente 3-4 semanas, que es de la ASOCIACIÓN a la semana, no de la pieza.
--
-- `size_band` solo en las preparaciones, que es el único eje que los datos
-- sostienen. Las activaciones no lo llevan: su dosis es casi invariante.
--
-- LOS LITERALES VAN SIN NORMALIZAR. Solo se unifican variantes ortográficas
-- del mismo texto (`20'Z1` con `20' suaves`, `6x40"` con `6x40`), nunca dosis
-- distintas. `2x 6x20"Z7` y `6x20"Z7` son piezas separadas porque son 12 y 6
-- repeticiones.
--
-- Duración/volumen solo donde se deducen del literal sin inventar: los
-- descansos entre progresivos no los escribe, así que la mayoría de las
-- activaciones van sin duración total. Y el volumen en metros SOLO en nado —
-- en carrera el extractor mete los segundos de los progresivos en el campo de
-- metros y guardarlo diría que la activación son 240 m.

do $$
declare
  v_sesion uuid;
  r record;
begin
  for r in
    select * from (values
  ('natacion', 'preparation', 'Preparación natacion · 8x50/10" 1 Z1 - 1 25M25Z1', '8x50/10" 1 Z1 - 1 25M25Z1', null, 400, 'corto', 5),
  ('natacion', 'preparation', 'Preparación natacion · 4x100/10". 75Z1-25DESC', '4x100/10". 75Z1-25DESC', null, 400, 'corto', 5),
  ('natacion', 'preparation', 'Preparación natacion · 4x200/15" 50Z2-150Z1. saltando estimulo', '4x200/15" 50Z2-150Z1. saltando estimulo', null, 800, 'medio', 5),
  ('natacion', 'preparation', 'Preparación natacion · 12x50/10". 1 Z1 - 1 PROG Z2', '12x50/10". 1 Z1 - 1 PROG Z2', null, 600, 'medio', 3),
  ('natacion', 'preparation', 'Preparación natacion · 4x100/15" Z1', '4x100/15" Z1', null, 400, 'corto', 3),
  ('natacion', 'preparation', 'Preparación natacion · 400/20"AL 25PN ESP - 75 Z1', '400/20"AL 25PN ESP - 75 Z1', null, 400, 'corto', 3),
  ('natacion', 'preparation', 'Preparación natacion · 4x150/10" 50Z1-25 DESC-50Z1-25ESP', '4x150/10" 50Z1-25 DESC-50Z1-25ESP', null, 600, 'medio', 3),
  ('natacion', 'preparation', 'Preparación natacion · 800/20" AL PA Z1', '800/20" AL PA Z1', null, 800, 'medio', 3),
  ('natacion', 'preparation', 'Preparación natacion · 2x 200 5CLPROG-5CLZ1', '2x 200 5CLPROG-5CLZ1', null, 400, 'corto', 3),
  ('natacion', 'preparation', 'Preparación natacion · 4x200/10" TUBO BR pa 75Z1-25 MAX DESL.', '4x200/10" TUBO BR pa 75Z1-25 MAX DESL.', null, 800, 'medio', 3),
  ('natacion', 'preparation', 'Preparación natacion · 3x 4x75/10" 25PM LAT 25GAMBRILL 25ROCE AGUA', '3x 4x75/10" 25PM LAT 25GAMBRILL 25ROCE AGUA', null, 900, 'medio', 3),
  ('natacion', 'preparation', 'Preparación natacion · 600 AL VLM', '600 AL VLM', null, 600, 'medio', 2),
  ('natacion', 'preparation', 'Preparación natacion · 1000 variando entre pies y tecnica nado Z1.', '1000 variando entre pies y tecnica nado Z1.', null, 1000, 'largo', 2),
  ('natacion', 'preparation', 'Preparación natacion · 4x200/15" br tubo pa (25 rem - 25 prog)', '4x200/15" br tubo pa (25 rem - 25 prog)', null, 800, 'medio', 2),
  ('natacion', 'preparation', 'Preparación natacion · 12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa', '12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa', null, 900, 'medio', 2),
  ('natacion', 'preparation', 'Preparación natacion · 6x100/10" 1. Z1 1. puños-ok-manos-prog', '6x100/10" 1. Z1 1. puños-ok-manos-prog', null, 600, 'medio', 2),
  ('natacion', 'preparation', 'Preparación natacion · 4x150/10" 50Z1 - 25DESC', '4x150/10" 50Z1 - 25DESC', null, 600, 'medio', 2),
  ('natacion', 'preparation', 'Preparación natacion · 400/20" TUBO PA Z1', '400/20" TUBO PA Z1', null, 400, 'corto', 2),
  ('natacion', 'preparation', 'Preparación natacion · 8x100/10" AL 1º 75Z1 25 ESP 2º 75Z1 25 PN ESP', '8x100/10" AL 1º 75Z1 25 ESP 2º 75Z1 25 PN ESP', null, 800, 'medio', 2),
  ('ciclismo', 'preparation', 'Preparación ciclismo · 20'' Z1', '20'' Z1', 1200, null, 'medio', 7),
  ('ciclismo', 'preparation', 'Preparación ciclismo · 1º. 6''Z1', '1º. 6''Z1', 360, null, 'corto', 6),
  ('ciclismo', 'preparation', 'Preparación ciclismo · 2x(5''z2+1''z1)', '2x(5''z2+1''z1)', 720, null, 'corto', 3),
  ('carrera', 'preparation', 'Preparación carrera · 20''Z1', '20''Z1', 1200, null, 'medio', 19),
  ('carrera', 'preparation', 'Preparación carrera · 30'' suaves', '30'' suaves', 1800, null, 'medio', 7),
  ('carrera', 'preparation', 'Preparación carrera · 15''Z1', '15''Z1', 900, null, 'corto', 6),
  ('carrera', 'preparation', 'Preparación carrera · 10'' suaves', '10'' suaves', 600, null, 'corto', 3),
  ('carrera', 'preparation', 'Preparación carrera · rodaje en terreno roto', 'rodaje en terreno roto', null, null, null, 3),
  ('carrera', 'preparation', 'Preparación carrera · 40'' suaves', '40'' suaves', 2400, null, 'largo', 2),
  ('natacion', 'activation', 'Activación natacion · 8x50/10" prog 1-4', '8x50/10" prog 1-4', null, 400, null, 4),
  ('natacion', 'activation', 'Activación natacion · 12x50/10" PORG 1-4', '12x50/10" PORG 1-4', null, 600, null, 4),
  ('natacion', 'activation', 'Activación natacion · 4x50 PROG 1-4', '4x50 PROG 1-4', null, 200, null, 3),
  ('natacion', 'activation', 'Activación natacion · 6x50/20" prog 1-3', '6x50/20" prog 1-3', null, 300, null, 2),
  ('natacion', 'activation', 'Activación natacion · 6x50/10" prog 1-3', '6x50/10" prog 1-3', null, 300, null, 2),
  ('natacion', 'activation', 'Activación natacion · 8x25/10" PROG 1-4', '8x25/10" PROG 1-4', null, 200, null, 2),
  ('natacion', 'activation', 'Activación natacion · 6x25/30" Z8', '6x25/30" Z8', null, 150, null, 2),
  ('ciclismo', 'activation', 'Activación ciclismo · 2x 6x20"Z7/1''40suave"', '2x 6x20"Z7/1''40suave"', null, null, null, 3),
  ('ciclismo', 'activation', 'Activación ciclismo · 4 progresiones de 20"', '4 progresiones de 20"', null, null, null, 2),
  ('ciclismo', 'activation', 'Activación ciclismo · 6x20"Z7/1''40suave"', '6x20"Z7/1''40suave"', null, null, null, 2),
  ('carrera', 'activation', 'Activación carrera · 6x40" progresivos', '6x40" progresivos', null, null, null, 13),
  ('carrera', 'activation', 'Activación carrera · 8x40" progresivos', '8x40" progresivos', null, null, null, 4),
  ('carrera', 'activation', 'Activación carrera · 6x30" PROG /1''30"', '6x30" PROG /1''30"', null, null, null, 4),
  ('carrera', 'activation', 'Activación carrera · 6x60" en subida. rec bajada suave', '6x60" en subida. rec bajada suave', null, null, null, 3),
  ('carrera', 'activation', 'Activación carrera · 4x20" PROGR', '4x20" PROGR', null, null, null, 3),
  ('carrera', 'activation', 'Activación carrera · 10x40" en subida. rec bajada suave', '10x40" en subida. rec bajada suave', null, null, null, 2),
  ('carrera', 'activation', 'Activación carrera · 6x60" progresivos', '6x60" progresivos', null, null, null, 2),
  ('carrera', 'activation', 'Activación carrera · 4x40" progresivos', '4x40" progresivos', null, null, null, 2)
    ) as t(disc, rol, nombre, literal, dur_s, vol_m, banda, veces)
  loop
    -- Idempotente: si ya existe una pieza con ese nombre, no la duplica.
    if exists (select 1 from workout_sessions where name = r.nombre) then
      continue;
    end if;

    insert into workout_sessions (id, name, discipline_id, kind, piece_kind,
                                  size_band, total_duration_estimate_s, notes)
    values (
      gen_random_uuid(), r.nombre,
      (select id from disciplines where code = r.disc),
      'template', r.rol, r.banda, r.dur_s,
      format('Escrito %s veces en la temporada 2025-26. Literal del entrenador, sin normalizar.', r.veces)
    ) returning id into v_sesion;

    insert into session_segments (session_id, position, segment_kind,
                                  custom_description, duration_seconds, volume_meters)
    values (v_sesion, 1, 'warmup', r.literal, r.dur_s, r.vol_m);
  end loop;
end $$;