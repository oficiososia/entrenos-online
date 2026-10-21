-- =============================================================================
-- Zonas de Cejuela por deporte en `zone_definitions` (SIN APLICAR)
-- =============================================================================
--
-- ⚠ SIN APLICAR. La aplica el dueño en el editor SQL de Supabase. Solo hace
--   UPDATE de las 24 filas que ya existen: ni crea ni borra filas, ni toca
--   sesiones, bloques, peldaños ni asignaciones guardados.
--
-- QUÉ
--   Las 8 zonas pasan a ser las de Cejuela, DISTINTAS por deporte, con Z2, Z4 y
--   Z6 como hitos (Z2 = umbral aeróbico/VT1, Z4 = umbral anaeróbico/VT2,
--   Z6 = VO2max: VAM en carrera, PAM en bici, A3 en natación), sin huecos ni
--   solapes. Carrera y natación en fracción de la VELOCIDAD de umbral; bici en
--   fracción de la POTENCIA de umbral (FTP).
--
--     Zona  Nombre               Carrera     Bici        Natación (sobre la CSS)
--     Z1    Aeróbico extensivo   0,60-0,86   0,60-0,73   0,60-0,82
--     Z2    Umbral aeróbico      0,86-0,90   0,73-0,78   0,82-0,85
--     Z3    Entre umbrales       0,90-0,98   0,78-0,98   0,85-0,98
--     Z4    Umbral anaeróbico    0,98-1,02   0,98-1,02   0,98-1,02
--     Z5    Supraumbral          1,02-1,11   1,02-1,23   1,02-1,22
--     Z6    VO2max               1,11-1,16   1,23-1,29   1,22-1,28
--     Z7    Capacidad láctica    1,16-1,30   1,29-1,50   1,28-1,38
--     Z8    Potencia láctica     1,30-1,60   1,50-2,00   1,38-1,60
--
-- FUENTE
--   · Estructura (8 zonas, qué hito marca cada una): Cejuela-Anta &
--     Esteve-Lanao (2011), Tabla 2, «Zones and Zone Scores leading to rough
--     Objective Load Equivalents».
--   · Z4 = 0,98-1,02: cifra del entrenador (no publicada en abierto).
--   · Carrera y bici, Z2 y Z6: rodean la mediana MEDIDA de VT1 y de vVO2max/PAM
--     en % de VT2 de los atletas de su grupo (Cejuela & Sellés-Pérez 2022,
--     Tabla 3; Sellés-Pérez et al. 2024, Tabla 1; tesis de Sellés-Pérez 2017,
--     Tablas 26 y 28): carrera VT1 0,88 y vVO2max 1,135; bici VT1 0,755 y
--     PAM 1,26.
--   · Natación: su tabla publicada (tesis de Sellés-Pérez 2017, Tabla 21; y
--     Sellés-Pérez, Fernández-Sáez & Cejuela 2019, JSSM) pasada de % de TIEMPO
--     por 100 m a % de VELOCIDAD (v = 1/t): cada valor puntual cae dentro de su
--     banda (Z2 = 120 % de tiempo = 0,833 de velocidad).
--   Todo en `docs/investigacion/zonas-cejuela.md`.
--
-- DECISIÓN
--   Del entrenador, 21-oct-2026, las tres tablas tal cual. En natación el
--   umbral es la CSS que ya guarda la app, NO el ritmo del T800 de la tesis
--   (decisión suya).
--
-- EL ESPEJO EN CÓDIGO
--   `ZONAS_POR_DEPORTE` en `lib/zones.ts` lleva estos mismos números (lo usan
--   el texto de «Copiar a TrainingPeaks», el .zwo y el texto publicado en
--   intervals.icu, que no van a la base). `lib/zones.migracion.test.ts` LEE
--   ESTE FICHERO y falla si un borde o un nombre no coincide.
--
-- LO QUE CAMBIA AL APLICARLA
--   Las zonas guardan CÓDIGOS (Z1..Z8), no ritmos: ningún dato guardado cambia.
--   Cambia el ritmo/potencia que la app deriva de cada código. Medido el
--   21-oct-2026 (umbral de carrera 4:00/km): Z2 pasa de 4:42-5:20 a
--   4:27-4:39/km; Z4 de 3:49-4:15 a 3:55-4:05/km. La medida completa por
--   deporte está en el informe del cambio.
--
-- VUELTA ATRÁS (los valores de antes, iguales en los tres deportes)
--   update public.zone_definitions z set pct_low = v.lo, pct_high = v.hi, label = v.label
--   from (values
--     ('Z1', 0.600, 0.750, 'Recuperación'),
--     ('Z2', 0.750, 0.850, 'Aeróbico base'),
--     ('Z3', 0.850, 0.940, 'Tempo'),
--     ('Z4', 0.940, 1.050, 'Umbral'),
--     ('Z5', 1.050, 1.120, 'Sobre-umbral'),
--     ('Z6', 1.120, 1.200, 'VO2max'),
--     ('Z7', 1.200, 1.350, 'Anaeróbico'),
--     ('Z8', 1.350, 1.600, 'Neuromuscular')
--   ) v(code, lo, hi, label)
--   where z.zone_code = v.code and z.discipline_id in (1, 2, 3);
--   (y devolver `ZONAS_POR_DEPORTE` de `lib/zones.ts` a esos valores).
--
-- IDEMPOTENTE: UPDATE con valores fijos; aplicarla dos veces deja lo mismo.
-- discipline_id: 1 = natación, 2 = ciclismo, 3 = carrera.
-- =============================================================================

begin;

update public.zone_definitions z
set pct_low = v.lo, pct_high = v.hi, label = v.label
from (values
  -- Carrera (fracción de la velocidad de umbral)
  (3, 'Z1', 0.600, 0.860, 'Aeróbico extensivo'),
  (3, 'Z2', 0.860, 0.900, 'Umbral aeróbico'),
  (3, 'Z3', 0.900, 0.980, 'Entre umbrales'),
  (3, 'Z4', 0.980, 1.020, 'Umbral anaeróbico'),
  (3, 'Z5', 1.020, 1.110, 'Supraumbral'),
  (3, 'Z6', 1.110, 1.160, 'VO2max'),
  (3, 'Z7', 1.160, 1.300, 'Capacidad láctica'),
  (3, 'Z8', 1.300, 1.600, 'Potencia láctica'),
  -- Bici (fracción de la potencia de umbral, FTP)
  (2, 'Z1', 0.600, 0.730, 'Aeróbico extensivo'),
  (2, 'Z2', 0.730, 0.780, 'Umbral aeróbico'),
  (2, 'Z3', 0.780, 0.980, 'Entre umbrales'),
  (2, 'Z4', 0.980, 1.020, 'Umbral anaeróbico'),
  (2, 'Z5', 1.020, 1.230, 'Supraumbral'),
  (2, 'Z6', 1.230, 1.290, 'VO2max'),
  (2, 'Z7', 1.290, 1.500, 'Capacidad láctica'),
  (2, 'Z8', 1.500, 2.000, 'Potencia láctica'),
  -- Natación (fracción de la velocidad de la CSS)
  (1, 'Z1', 0.600, 0.820, 'Aeróbico extensivo'),
  (1, 'Z2', 0.820, 0.850, 'Umbral aeróbico'),
  (1, 'Z3', 0.850, 0.980, 'Entre umbrales'),
  (1, 'Z4', 0.980, 1.020, 'Umbral anaeróbico'),
  (1, 'Z5', 1.020, 1.220, 'Supraumbral'),
  (1, 'Z6', 1.220, 1.280, 'VO2max'),
  (1, 'Z7', 1.280, 1.380, 'Capacidad láctica'),
  (1, 'Z8', 1.380, 1.600, 'Potencia láctica')
) v(discipline_id, code, lo, hi, label)
where z.discipline_id = v.discipline_id and z.zone_code = v.code;

-- Comprobación: 24 filas, sin huecos ni solapes dentro de cada deporte.
do $$
declare
  n int;
  rotas int;
begin
  select count(*) into n from public.zone_definitions where discipline_id in (1, 2, 3);
  if n <> 24 then
    raise exception 'zone_definitions: esperaba 24 filas, hay %', n;
  end if;
  select count(*) into rotas
  from public.zone_definitions a
  join public.zone_definitions b
    on b.discipline_id = a.discipline_id and b.order_index = a.order_index + 1
  where a.pct_high <> b.pct_low or a.pct_low >= a.pct_high;
  if rotas > 0 then
    raise exception 'zone_definitions: % bordes con hueco o solape', rotas;
  end if;
end $$;

commit;
