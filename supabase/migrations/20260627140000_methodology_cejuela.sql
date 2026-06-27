-- Metodología CEJUELA: registro + plantillas de zona (TID) por fase.
--
-- Doctrina: docs/metodologias/cejuela.md + docs/metodologias/z1-base-clasificacion.md.
-- Hace que el planificador se adapte a Cejuela: el micro-pipeline siembra
-- microcycle_zone_targets desde methodology_zone_templates por (metodología, fase).
--
-- ANCLAJE DE ZONAS (coincide con zone_definitions, fuente de verdad):
--   VT1 (umbral aeróbico)   = techo de Z2 (0.850 del umbral)
--   VT2 (umbral anaeróbico) = techo de Z4 (Z4 cruza 1.0)
--   → 3 macro-zonas de Cejuela ↔ 8 bandas del catálogo:
--       Macro-Z1 (≤VT1)      = Z1 (recuperación) + Z2 (base aeróbica)   ← grueso del volumen
--       Macro-Z2 (VT1–VT2)   = Z3 (tempo) + Z4 (umbral)                 ← "zona gris" a controlar
--       Macro-Z3 (≥VT2)      = Z5 + Z6 (VO2) + Z7 + Z8 (neuromuscular)
--
-- Las distribuciones MACRO por fase vienen de los estudios publicados de Cejuela
-- (base piramidal populares 88/10/2; específico/pico polarizado tipo Tokio 2020
-- 82/7/11). El reparto INTRA-macro (cómo se divide la macro en sus 2-4 bandas) es
-- una asignación razonada (recuperación < base; en macro-Z1 domina Z2; en base la
-- alta intensidad es sobre todo Z5-Z6), documentada como tal. descarga/transicion/
-- mantenimiento son convención coherente con la doctrina (no cifras de sus papers).
-- Medido por TIEMPO-EN-ZONA (coherente con la batería C2 y la doctrina de Cejuela).

-- ── 1. Registrar la metodología ───────────────────────────────────────────────
insert into public.training_methodologies (
  code, name, display_order,
  description_short, description_long,
  when_to_use, when_not_to_use,
  coach_tips, athlete_explanation,
  evidence_summary, ai_system_instructions, is_active
)
values (
  'cejuela',
  'Cejuela (ECO · piramidal→polarizada)',
  10,
  $$Base aeróbica amplia con control fino de la intensidad por umbrales reales, carga cuantificada en ECOs; la distribución evoluciona de PIRAMIDAL en base a POLARIZADA en específico.$$,
  $$Metodología de Roberto Cejuela (entrenador olímpico Tokio 2020, Universidad de Alicante), co-creador del sistema de carga ECO con Jonathan Esteve-Lanao. Dos rasgos la distinguen: (1) la carga se cuantifica en ECOs —tiempo en zona × valor de zona (exponencial) × factor de disciplina (carrera 1,0 / natación 0,75 / ciclismo 0,5)—, la única moneda que suma las tres disciplinas de forma fisiológicamente honesta; (2) la base es PIRAMIDAL, con la zona entre umbrales (macro-Z2) sustancial (~10 %), y solo EVOLUCIONA a polarizada en la fase específica, subiendo la alta intensidad y vaciando la zona gris. El grueso del volumen vive ≤VT1 (macro-Z1 = Z1+Z2), prescrito por volumen/frecuencia, no como objetivo que se "desarrolla". Minimiza la zona gris (macro-Z2 alta sin beneficio de macro-Z3): el tiempo en Z1 correlacionó con MEJOR rendimiento (r=-0,92, Muñoz et al. 2014).$$,
  ARRAY[
    $$Triatletas de cualquier distancia que quieran cuantificar la carga multidisciplina (ECO) en lugar de sumar horas o TSS sueltos$$,
    $$Atletas con acceso a test de umbrales (gases en bici/carrera; lactato 7×200 en natación)$$,
    $$Temporada estructurada donde tenga sentido la transición piramidal→polarizada$$,
    $$Cuando se prioriza una base aeróbica amplia con Z2 (entre umbrales) sustancial antes de polarizar$$
  ]::text[],
  ARRAY[
    $$Atleta sin ninguna referencia de umbrales (la prescripción por zonas pierde precisión)$$,
    $$Mono-disciplina pura donde la ventaja del ECO multidisciplina no aporta$$,
    $$Bloque muy corto donde no da tiempo a la transición piramidal→polarizada$$
  ]::text[],
  ARRAY[
    $$Cuantifica en ECO, no solo en horas: 1 h de carrera ≈ 2 h de bici en estrés$$,
    $$En BASE mantén la zona entre umbrales (Z3-Z4) sustancial (~10 % del tiempo); no polarices aún$$,
    $$Polariza en ESPECÍFICO: sube Z5-Z6, vacía la zona gris (Z3-Z4)$$,
    $$Coloca la natación a primera hora, con poca fatiga previa (interacción negativa con bici/carrera)$$,
    $$Mide la carrera en TIEMPO, la natación por pace/CSS anclado en lactato$$,
    $$Minimiza la zona gris: Z3-Z4 alto sin el beneficio de Z5+ es estrés sin retorno$$
  ]::text[],
  $$Vas a entrenar la mayoría del tiempo fácil, por debajo de tu primer umbral: es el motor que sostiene todo. En base haremos algo de ritmo medio (entre umbrales); cuando se acerque la competición, ese trabajo medio se transforma en series más duras y específicas. Medimos tu carga real con los ECOs, que comparan de forma justa nadar, pedalear y correr.$$,
  $$Cejuela & Esteve-Lanao (2011, modelo ECO); Muñoz et al. (2014, Ironman, r=-0,92 Z1↔rendimiento); Cejuela & Sellés-Pérez (2022, Tokio 2020); Sellés-Pérez et al. (2019, Half-Ironman polarizado vs piramidal). Ver docs/metodologias/cejuela.md para cifras y DOIs.$$,
  $$Eres el asistente de planificación de un entrenador que usa la metodología CEJUELA (ECO, base piramidal → polarizada). IMPERATIVO.

ANCLAJE DE ZONAS: VT1 = techo de Z2; VT2 = techo de Z4. Macro-Z1 (volumen)=Z1+Z2; Macro-Z2 (gris)=Z3+Z4; Macro-Z3 (alta)=Z5-Z8.

DISTRIBUCIÓN POR FASE (por TIEMPO):
- base: PIRAMIDAL — macro Z1 ~88 % / Z2 ~10 % / Z3 ~2 %. La base aeróbica (Z2 del catálogo) domina; Z3-Z4 sustancial; mínima alta intensidad.
- especifico/pico: POLARIZADO — sube macro-Z3 (Z5-Z6), vacía la zona gris (Z3-Z4).
- descarga/transicion: muy fácil, casi todo macro-Z1.

REGLAS:
1. Z1+Z2 (≤VT1) es el grueso del volumen; se prescribe por volumen/frecuencia, no como objetivo.
2. En base NO polarices: mantén Z3-Z4 (~10 %). Polariza solo en específico/pico.
3. Minimiza la zona gris (Z3-Z4 alto sin Z5+).
4. Cuantifica en ECO (carrera 1,0 / nat 0,75 / bici 0,5). Natación a primera hora.
5. Máximo 2 sesiones de alta intensidad (Z5+) por semana en fase de calidad, ≥48 h de separación.$$,
  true
)
on conflict (code) do update set
  name = excluded.name,
  display_order = excluded.display_order,
  description_short = excluded.description_short,
  description_long = excluded.description_long,
  when_to_use = excluded.when_to_use,
  when_not_to_use = excluded.when_not_to_use,
  coach_tips = excluded.coach_tips,
  athlete_explanation = excluded.athlete_explanation,
  evidence_summary = excluded.evidence_summary,
  ai_system_instructions = excluded.ai_system_instructions,
  is_active = excluded.is_active;

-- ── 2. Plantillas de zona (TID por tiempo) por fase ───────────────────────────
-- Derivación: macro publicada → reparto intra-macro razonado (suma 100 por fase).
insert into public.methodology_zone_templates (methodology_id, phase_code, zone_code, target_pct)
select (select id from public.training_methodologies where code = 'cejuela'),
       v.phase_code, v.zone_code, v.target_pct
from (values
  -- BASE — piramidal 88/10/2 (Z2 base domina; Z3-Z4 sustancial; alta mínima)
  ('base','Z1',18),('base','Z2',70),('base','Z3',7),('base','Z4',3),
  ('base','Z5',1),('base','Z6',1),('base','Z7',0),('base','Z8',0),
  -- ESPECIFICO — polarizado ~83/6/11 (Tokio/Half-pol): sube Z5-Z6, baja zona gris
  ('especifico','Z1',15),('especifico','Z2',68),('especifico','Z3',3),('especifico','Z4',3),
  ('especifico','Z5',4),('especifico','Z6',4),('especifico','Z7',2),('especifico','Z8',1),
  -- PICO — polarizado afilado ~80/4/16
  ('pico','Z1',14),('pico','Z2',66),('pico','Z3',2),('pico','Z4',2),
  ('pico','Z5',5),('pico','Z6',6),('pico','Z7',3),('pico','Z8',2),
  -- DESCARGA — muy fácil ~92/6/2 (convención coherente)
  ('descarga','Z1',25),('descarga','Z2',67),('descarga','Z3',4),('descarga','Z4',2),
  ('descarga','Z5',1),('descarga','Z6',1),('descarga','Z7',0),('descarga','Z8',0),
  -- TRANSICION — regenerativo ~95/5/0 (convención)
  ('transicion','Z1',35),('transicion','Z2',60),('transicion','Z3',3),('transicion','Z4',2),
  ('transicion','Z5',0),('transicion','Z6',0),('transicion','Z7',0),('transicion','Z8',0),
  -- MANTENIMIENTO — ~85/9/6 (convención)
  ('mantenimiento','Z1',18),('mantenimiento','Z2',67),('mantenimiento','Z3',5),('mantenimiento','Z4',4),
  ('mantenimiento','Z5',2),('mantenimiento','Z6',2),('mantenimiento','Z7',1),('mantenimiento','Z8',1)
) as v(phase_code, zone_code, target_pct)
on conflict (methodology_id, phase_code, zone_code) do update set
  target_pct = excluded.target_pct;

-- ── 3. Guía por fase (directivas del planificador) ────────────────────────────
-- Doctrina de Cejuela (verificada en sus papers): base PIRAMIDAL → específico
-- POLARIZADO; taper EXPONENCIAL (baja volumen, mantiene intensidad); natación a
-- primera hora; minimizar la zona gris (Z3-Z4 alta sin Z5+). Lo NO publicado
-- (fichas de sesión, % exacto de descarga, sesiones de calidad/semana) va como
-- CONVENCIÓN razonada y editable desde /metodologias — marcado en los comentarios.
-- continuity_target_by_zone cubre solo Z3-Z8 (Z1-Z2 = sustrato de volumen, fuera
-- del modelo de continuidad).
insert into public.methodology_phase_guidance (
  methodology_id, phase_code,
  phase_focus, ai_guidance,
  weekly_pattern, warnings,
  tss_weekly_min, tss_weekly_max,
  quality_sessions_per_week,
  deload_volume_reduction_pct,
  taper_strategy,
  continuity_target_by_zone
)
values
-- ── base (PIRAMIDAL) ──────────────────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='cejuela'),
  'base',
  $$Base aeróbica amplia con distribución PIRAMIDAL: el grueso ≤VT1 (Z1+Z2) y una zona entre umbrales (Z3-Z4) sustancial (~10 %). Aún NO se polariza.$$,
  $$FASE BASE — CEJUELA (piramidal). El volumen vive bajo VT1 (Z1 recuperación + Z2 base aeróbica), que se prescribe por VOLUMEN/frecuencia, no como objetivo. La zona entre umbrales (Z3 tempo, Z4 umbral) es sustancial (~10 % del tiempo) — esto distingue a Cejuela del polarizado puro de Seiler. Mínima alta intensidad (Z5+).
SESIONES CLAVE (estructura editable; las fichas exactas de Cejuela son privadas):
1. Sesión larga aeróbica en Z2 (la "reina"), por disciplina.
2. 1 sesión de tempo/umbral continuo (Z3-Z4) por semana — el trabajo "piramidal".
3. Resto: volumen fácil Z1-Z2 + técnica de natación a primera hora.
CARGA: cuantificar en ECO (carrera 1,0 / nat 0,75 / bici 0,5), no solo en horas. Reparto base populares: nat ~26-28 % / bici ~31-38 % / carrera ~34-43 % del volumen.$$,
  $$L:Z1 nado técnica AM + bici Z2 | M:Z2 carrera larga | X:nado Z2 + bici Z2 | J:Z3-Z4 tempo continuo + nado | V:descanso o Z1 | S:bici larga Z2 (reina) | D:carrera Z2$$,
  ARRAY[
    $$NO polarizar en base: mantener la zona entre umbrales (Z3-Z4) sustancial (~10 %), no vaciarla$$,
    $$Natación a primera hora y con poca fatiga previa (interacción negativa con bici/carrera)$$,
    $$Z1-Z2 es el sustrato de volumen: no rellenarlo con Z3 "para ir más rápido" (zona gris = estrés sin retorno)$$
  ]::text[],
  400, 550,
  1,    -- quality_sessions_per_week (convención: base apenas tiene HIT)
  null, -- deload_volume_reduction_pct
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),
-- ── especifico (POLARIZADO) ───────────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='cejuela'),
  'especifico',
  $$La distribución EVOLUCIONA a polarizada: sube la alta intensidad (Z5-Z6), se vacía la zona gris (Z3-Z4). Especificidad de competición; en élite, bloques de altitud.$$,
  $$FASE ESPECÍFICA — CEJUELA (polarizada). Aquí emerge la polaridad: la zona entre umbrales (Z3-Z4) se recorta y aparece la alta intensidad real (≥VT2 = Z5-Z6). El volumen Z1-Z2 sigue siendo el grueso. Trabajo específico de ritmo de competición por disciplina y, en atletas de nivel, bloques de altitud.
SESIONES CLAVE (editable):
1. Largo aeróbico (algo más corto que en base).
2. 1-2 sesiones de calidad Z5-Z6 (VO2/sobre-umbral) en formato intervalos.
3. Trabajo de ritmo específico de la distancia objetivo.
CARGA en ECO. Natación a primera hora.$$,
  $$L:Z1 nado técnica + bici Z1 | M:Z5-Z6 intervalos (bici o carrera) + nado | X:Z2 fácil | J:ritmo específico Z4-Z5 + nado | V:descanso o Z1 | S:bici Z2 larga + transición | D:carrera Z2$$,
  ARRAY[
    $$Máximo 2 sesiones de alta intensidad (Z5+) por semana, ≥48 h de separación$$,
    $$Vaciar la zona gris (Z3-Z4): en específico el trabajo medio cede ante los extremos$$,
    $$Si se insertan bloques de altitud, ajustar volumen e intensidad a la aclimatación$$
  ]::text[],
  500, 650,
  2,    -- quality_sessions_per_week
  null, -- deload_volume_reduction_pct
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),
-- ── pico (POLARIZADO afilado) ─────────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='cejuela'),
  'pico',
  $$Afinar la forma: reducir volumen, mantener/elevar la intensidad relativa; intervalos más cortos y específicos del evento.$$,
  $$FASE PICO — CEJUELA. Polarización máxima y reducción de volumen total. La alta intensidad (Z5-Z6) se vuelve corta y específica; la zona gris queda al mínimo. El objetivo es agudeza, no volumen.
SESIONES CLAVE (editable):
1. Largo aeróbico reducido.
2. Intervalos cortos Z5-Z6 a ritmo de competición / sobre él.
3. Simulaciones específicas de la prueba (transiciones en triatlón).
CARGA en ECO; bajar el volumen total ~10-15 %.$$,
  $$L:Z1 suave | M:Z5-Z6 intervalos cortos + nado | X:Z1 fácil | J:simulación/ritmo evento + nado | V:descanso | S:bici Z2 corta + activadores | D:Z1 o test$$,
  ARRAY[
    $$Sin alta intensidad dura dentro de los 4 días previos al evento objetivo$$,
    $$En pico el largo no crece: prioridad a la agudeza y la especificidad$$
  ]::text[],
  450, 600,
  2,    -- quality_sessions_per_week
  null, -- deload_volume_reduction_pct
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),
-- ── descarga (TAPER exponencial) ──────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='cejuela'),
  'descarga',
  $$Taper EXPONENCIAL pre-competición: el volumen cae rápido (no lineal) preservando intensidad y frecuencia de estímulos.$$,
  $$FASE DESCARGA — CEJUELA. Taper exponencial: reducción no lineal del volumen (cae fuerte al principio, se aplana cerca del evento), MANTENIENDO la intensidad y la frecuencia de sesiones. Conservar 1-2 activadores cortos de calidad para no perder la sensación.
% de reducción (convención, editable): ~40 % del volumen pico.$$,
  $$L:Z1 suave | M:activador Z5 corto + nado suave | X:Z1 fácil | J:descanso | V:Z1 muy suave | S:CARRERA o activación | D:descanso$$,
  ARRAY[
    $$Mantener la INTENSIDAD durante el taper: bajar solo volumen (taper exponencial de Cejuela)$$,
    $$Priorizar sueño, nutrición e hidratación sobre el entrenamiento$$
  ]::text[],
  200, 320,
  1,    -- quality_sessions_per_week (1 activador)
  40,   -- deload_volume_reduction_pct (convención)
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),
-- ── transicion (regenerativo) ─────────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='cejuela'),
  'transicion',
  $$Recuperación post-temporada: casi todo en macro-Z1 (Z1-Z2), descarga mental y física, mantenimiento mínimo.$$,
  $$FASE TRANSICIÓN — CEJUELA. Regeneración tras la competición. Volumen muy reducido, casi todo bajo VT1 (Z1-Z2), sin estructura de calidad. Recuperación física y mental; readecuación antes del siguiente ciclo.
% de reducción (convención, editable): ~60 % del volumen.$$,
  $$L:Z1 suave opcional | M:descanso | X:Z1 técnica nado | J:descanso | V:Z1 suave | S:actividad cruzada Z1 | D:descanso$$,
  ARRAY[
    $$No introducir calidad: la transición es regenerativa, no de mantenimiento de forma$$
  ]::text[],
  150, 280,
  0,    -- quality_sessions_per_week
  60,   -- deload_volume_reduction_pct (convención)
  'volume_down_intensity_hold',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),
-- ── mantenimiento ─────────────────────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='cejuela'),
  'mantenimiento',
  $$Sostener la forma con volumen reducido y un toque de calidad: base piramidal ligera entre objetivos.$$,
  $$FASE MANTENIMIENTO — CEJUELA. Mantener las adaptaciones con menos volumen. Distribución piramidal ligera: grueso Z1-Z2, algo de zona entre umbrales (Z3-Z4) y un toque de alta intensidad para no perder agudeza.
CARGA en ECO; volumen y frecuencia por debajo de la fase base.$$,
  $$L:Z1 nado | M:Z3-Z4 tempo + nado | X:Z2 fácil | J:Z5 intervalos cortos opcional | V:descanso | S:bici Z2 media | D:carrera Z2$$,
  ARRAY[
    $$Mantener al menos 1 estímulo de calidad/semana para no perder forma$$,
    $$Natación a primera hora, igual que en el resto de fases$$
  ]::text[],
  350, 480,
  1,    -- quality_sessions_per_week
  null, -- deload_volume_reduction_pct
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
)
on conflict (methodology_id, phase_code) do update set
  phase_focus = excluded.phase_focus,
  ai_guidance = excluded.ai_guidance,
  weekly_pattern = excluded.weekly_pattern,
  warnings = excluded.warnings,
  tss_weekly_min = excluded.tss_weekly_min,
  tss_weekly_max = excluded.tss_weekly_max,
  quality_sessions_per_week = excluded.quality_sessions_per_week,
  deload_volume_reduction_pct = excluded.deload_volume_reduction_pct,
  taper_strategy = excluded.taper_strategy,
  continuity_target_by_zone = excluded.continuity_target_by_zone;
