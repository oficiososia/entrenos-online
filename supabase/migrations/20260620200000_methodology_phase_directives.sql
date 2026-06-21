-- Migration: methodology_phase_directives
-- Date: 2026-06-20
--
-- PURPOSE
-- -------
-- 1. Aligns methodology_phase_guidance.phase_code with the 6 real training_phases
--    (base, especifico, pico, descarga, transicion, mantenimiento).
--    The original table used the legacy 4-value set (base, build, peak, race).
--
-- 2. Adds structured directive columns:
--      quality_sessions_per_week    smallint  — HIT sessions/week for this phase
--      deload_volume_reduction_pct  smallint  — % volume cut in taper/deload phases
--      taper_strategy               text      — how to taper ('volume_down_intensity_hold')
--      continuity_target_by_zone    jsonb     — {Z3:'mixto', Z4:'fragmentado', ...}
--
-- 3. Seeds the new rows (6 methodologies × 2 new phases: especifico, pico)
--    by copying the best-matching legacy rows (build→especifico, peak→pico)
--    then inserting the 3 remaining phases (descarga, transicion, mantenimiento)
--    with sport-science–derived defaults for all 6 methodologies.
--    Also seeds the new structured columns on ALL 6×6=36 rows.
--
-- MIGRATION STRATEGY
-- ------------------
-- Legacy rows (build, peak, race) are KEPT — they still pass the old path
-- in methodology-context.ts until the loader is updated to use the 6 real
-- phases. New rows (especifico, pico, descarga, transicion, mantenimiento)
-- are inserted. The CHECK constraint on phase_code is widened to accept all
-- 8 codes (4 legacy + 6 real). A follow-up migration will drop the legacy
-- rows once all consumers are confirmed using the new codes.
--
-- ZONE CONTINUITY MODEL (seeded defaults — coach may override)
-- Z3 (tempo/aerobico prolongado): base→'mixto', especifico→'continuo', pico→'continuo'
-- Z4 (umbral/FTP): base→'fragmentado', especifico→'mixto', pico→'continuo'
-- Z5 (umbral superior/sweetspot alto): base→'fragmentado', especifico→'mixto', pico→'continuo'
-- Z6 (VO2max): always 'fragmentado' (short intervals, never continuous)
-- Z7 (VO2max potencia): always 'fragmentado'
-- Z8 (anaeróbico / sprints): always 'fragmentado'
-- descarga inherits pico values; transicion/mantenimiento use base values.
--
-- STRICTLY ADDITIVE — no existing rows are dropped or renamed.


-- ===========================================================================
-- STEP 1: Widen the phase_code CHECK to accept all 8 codes
-- ===========================================================================

alter table public.methodology_phase_guidance
  drop constraint if exists methodology_phase_guidance_phase_code_check;

alter table public.methodology_phase_guidance
  add constraint methodology_phase_guidance_phase_code_check
  check (phase_code in (
    -- Legacy codes (kept for backward compat)
    'base', 'build', 'peak', 'race',
    -- Real training_phases codes
    'especifico', 'pico', 'descarga', 'transicion', 'mantenimiento'
  ));

comment on constraint methodology_phase_guidance_phase_code_check
  on public.methodology_phase_guidance is
  'Accepts both legacy (base/build/peak/race) and canonical 6-phase codes. '
  'Legacy codes remain for backward compat until all consumers migrate. '
  'Canonical set: base, especifico, pico, descarga, transicion, mantenimiento.';


-- ===========================================================================
-- STEP 2: Add structured directive columns
-- ===========================================================================

alter table public.methodology_phase_guidance
  add column if not exists quality_sessions_per_week   smallint default null,
  add column if not exists deload_volume_reduction_pct smallint default null,
  add column if not exists taper_strategy              text     not null default 'volume_down_intensity_hold',
  add column if not exists continuity_target_by_zone   jsonb    default null;

comment on column public.methodology_phase_guidance.quality_sessions_per_week is
  'Number of high-intensity (HIT/quality) sessions per week for this methodology+phase. '
  'Null = not specified (engine uses methodology default). Coach-editable.';

comment on column public.methodology_phase_guidance.deload_volume_reduction_pct is
  'Target volume reduction % in taper/deload phases (descarga, transicion). '
  'Null = not applicable (non-taper phases). Typically 40 for descarga, 60 for transicion.';

comment on column public.methodology_phase_guidance.taper_strategy is
  'How to taper: volume_down_intensity_hold (default), volume_and_intensity_down, intensity_first. '
  'Read by the periodization engine when generating the phase plan.';

comment on column public.methodology_phase_guidance.continuity_target_by_zone is
  'JSON map of zone_code → continuity target for THIS phase. '
  'Values: "fragmentado" (short intervals), "mixto" (medium blocks), "continuo" (sustained). '
  'Zone codes are the catalog codes Z3–Z8 (coach''s 6-zone model; Z1-Z2 unused/parked). '
  'Example: {"Z3":"continuo","Z4":"mixto","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}';


-- ===========================================================================
-- STEP 3: Insert real-phase rows for all 6 methodologies
--         especifico (copy of build), pico (copy of peak),
--         descarga, transicion, mantenimiento (new)
--
-- Using ON CONFLICT DO NOTHING — idempotent, safe to re-run.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Helper: build the continuity_target_by_zone JSON for each phase archetype
--
-- Archetype definitions used below:
--   BASE/MANTENIMIENTO archetype:
--     Z3:'mixto', Z4:'fragmentado', Z5:'fragmentado', Z6:'fragmentado', Z7:'fragmentado', Z8:'fragmentado'
--   ESPECIFICO archetype:
--     Z3:'continuo', Z4:'mixto',       Z5:'mixto',       Z6:'fragmentado', Z7:'fragmentado', Z8:'fragmentado'
--   PICO/DESCARGA archetype:
--     Z3:'continuo', Z4:'continuo',    Z5:'continuo',    Z6:'fragmentado', Z7:'fragmentado', Z8:'fragmentado'
--   TRANSICION archetype (very low intensity, focus on Z1-Z2 active recovery):
--     Z3:'mixto', Z4:'fragmentado', Z5:'fragmentado', Z6:'fragmentado', Z7:'fragmentado', Z8:'fragmentado'
-- ---------------------------------------------------------------------------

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

-- ============================================================
-- POLARIZADA 80/20
-- ============================================================

-- ── especifico (≈ build) ─────────────────────────────────
(
  (select id from public.training_methodologies where code='polarized_80_20'),
  'especifico',
  $$Aumentar la capacidad de trabajo en alta intensidad manteniendo la base aeróbica; transición de Z5 corto a Z4 largo.$$,
  $$FASE ESPECÍFICA — POLARIZADA 80/20. El foco se desplaza hacia intervalos más largos en Z4 (umbral) y mayor densidad de los HIT. La distribución sube a 74 % Z1 / 19 % Z4-Z5 / 7 % Z2.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Largo aeróbico: 2.5-3.5 h en Z1 (fin de semana).
2. Sesión HIT de umbral: 3 × 10-12 min en Z4, recuperación 5 min Z1. Martes.
3. Sesión HIT de potencia: 6 × 3 min en Z5, recuperación 3 min Z1. Jueves.
4. Sesiones de relleno Z1: 60-75 min.

DISTRIBUCIÓN TSS: largo 110-140 TSS; HIT umbral 90-110 TSS; HIT potencia 70-90 TSS; relleno 35-45 TSS.
TOTAL OBJETIVO: 450-600 TSS semanal.

Progresión de volumen: aumentar TSS máximo 5 % semanal en semanas de carga; semana 4 de cada mes: reducir 30 %.$$,
  $$L:off | M:Z4 3×10min+Z1 50min | X:Z1 75min | J:Z5 6×3min+Z1 50min | V:Z1 60min | S:Z1 long 3h | D:Z1 75min$$,
  ARRAY[
    $$No agendar las dos sesiones HIT con menos de 48 h; si la semana tiene carrera B, eliminar uno de los HIT$$,
    $$Larga aeróbica el día siguiente a HIT compromete la adaptación: mantener al menos 1 día Z1 corto entre HIT y largo$$,
    $$Si el rendimiento en intervalos Z4 baja >5 % respecto a la sesión anterior, postponer la sesión HIT 24 h$$
  ]::text[],
  450, 600,
  2,    -- quality_sessions_per_week
  null, -- deload_volume_reduction_pct
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── pico (≈ peak) ────────────────────────────────────────
(
  (select id from public.training_methodologies where code='polarized_80_20'),
  'pico',
  $$Afinar la forma competitiva: acortar duración de intervalos, aumentar intensidad relativa, reducir volumen total.$$,
  $$FASE PICO — POLARIZADA 80/20. Reducción de volumen total (10-15 %) con aumento de la fracción Z4-Z5 al 25 %. Los intervalos se vuelven más cortos y rápidos.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Largo aeróbico más corto: 2-2.5 h en Z1.
2. Sesión HIT de potencia pico: 8-10 × 1-1.5 min en Z5+ con recuperación completa (3-4 min). Martes.
3. Sesión de ritmo de carrera: 20-30 min a intensidad de competición (Z4-Z5 según duración del evento). Jueves.
4. Activadores cortos: 2 sesiones Z1 de 45-60 min.

DISTRIBUCIÓN TSS: largo 90-110 TSS; HIT potencia 75-90 TSS; ritmo carrera 80-100 TSS.
TOTAL OBJETIVO: 500-650 TSS semanal (semana carga); 300-400 en semana precarrera.

Última semana antes del evento: reducir al 50 % del TSS pico, mantener solo 2 activadores cortos.$$,
  $$L:off | M:Z5 8×1.5min+Z1 45min | X:Z1 45min | J:ritmo carrera 25min+Z1 30min | V:off | S:Z1 2h | D:Z1 60min$$,
  ARRAY[
    $$No realizar sesión HIT intensa dentro de los 4 días previos al evento objetivo$$,
    $$Evitar el largo semanal >2.5 h en pico; el objetivo es agudeza, no volumen$$,
    $$Si el atleta se siente fatigado en la primera semana de pico, extender la recuperación 1 semana antes de entrar en modo agudo$$
  ]::text[],
  500, 650,
  2,    -- quality_sessions_per_week
  null, -- deload_volume_reduction_pct
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── descarga ────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='polarized_80_20'),
  'descarga',
  $$Reducción de volumen pre-carrera manteniendo la intensidad; activación neuromuscular sin acumular fatiga.$$,
  $$FASE DESCARGA — POLARIZADA 80/20. Taper pre-competición. Reducir volumen total 40 % respecto al peak de carga; mantener 1-2 activadores de calidad cortos para conservar la sensación neuromuscular.

SESIONES CLAVE:
1. Activador HIT corto: 4-6 × 1 min a Z5, recuperación 3 min. Una sola sesión en la semana.
2. Z1 fácil: 2-3 sesiones de 45-60 min sin estructura.
3. Día previo a carrera: 20-30 min Z1 muy suave.

DISTRIBUCIÓN TSS: activador 45-60 TSS; Z1 20-30 TSS c/u.
TOTAL OBJETIVO: 180-280 TSS semanal.

Priorizar sueño, nutrición e hidratación sobre entrenamiento. Ninguna sesión Z4 en los 4 días previos al evento.$$,
  $$L:Z1 45min | M:Z5 4×1min+Z1 30min | X:Z1 40min | J:off | V:Z1 25min | S:CARRERA o Z1 30min | D:off$$,
  ARRAY[
    $$Ninguna sesión Z4-Z5 con menos de 72 h del evento objetivo$$,
    $$La descarga empieza en la semana -2 o -3 del evento: planificar con tiempo suficiente$$,
    $$Si el atleta se siente "flojo" durante la descarga, es adaptación normal — no añadir carga$$
  ]::text[],
  180, 280,
  1,  -- quality_sessions_per_week
  40, -- deload_volume_reduction_pct (40% reduction from peak load)
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── transicion ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='polarized_80_20'),
  'transicion',
  $$Recuperación activa post-carrera A: reducir carga radicalmente y permitir la regeneración física y mental.$$,
  $$FASE TRANSICIÓN — POLARIZADA 80/20. Bloque de recuperación de 3-4 semanas post-evento principal. Eliminar toda estructura de intervalos. El objetivo es la regeneración total, no mantener la forma.

SESIONES CLAVE:
1. Actividad libre de baja intensidad: paseos, natación suave, ciclismo muy ligero — sin zonas objetivo.
2. 3-4 sesiones semanales de 30-60 min, todo en Z1 o por debajo.
3. No medir TSS, no planificar TSB; simplemente moverse si el cuerpo lo pide.

DISTRIBUCIÓN: 100 % Z1 o recuperación activa. Cero Z4-Z5.
TOTAL OBJETIVO: 100-200 TSS semanal (orientativo).

Semanas 3-4: reintroducir gradualmente la estructura antes de iniciar el próximo ciclo base.$$,
  $$L:off/libre | M:Z1 45min libre | X:off | J:Z1 45min libre | V:off | S:actividad libre 60min | D:off$$,
  ARRAY[
    $$No reprogramar series ni cargas en transición; el "síndrome del atleta impaciente" arruina la recuperación$$,
    $$Mínimo 2 semanas de transición real post-evento A antes de retomar base; 3-4 semanas si el evento fue >5 h$$,
    $$Si aparece dolor articular o muscular persistente, parar completamente y consultar$$
  ]::text[],
  100, 200,
  0,  -- quality_sessions_per_week (zero HIT during transition)
  60, -- deload_volume_reduction_pct (60% reduction from training load)
  'volume_and_intensity_down',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── mantenimiento ───────────────────────────────────────
(
  (select id from public.training_methodologies where code='polarized_80_20'),
  'mantenimiento',
  $$Mantener la base aeróbica construida cuando el CTL objetivo es menor que el CTL actual; evitar desadaptación.$$,
  $$FASE MANTENIMIENTO — POLARIZADA 80/20. Se activa cuando el CTL objetivo del atleta no requiere construcción (CTL_obj ≤ CTL_act × 0.95). El objetivo es retener la capacidad aeróbica con carga reducida.

SESIONES CLAVE:
1. Largo aeróbico semanal: 2-2.5 h en Z1. Fin de semana.
2. 1 sesión HIT mantenimiento: 4 × 6 min Z4, recuperación 4 min Z1. A mitad de semana.
3. 2-3 sesiones de relleno Z1: 45-60 min.

DISTRIBUCIÓN TSS: largo 90-110 TSS; HIT 60-80 TSS; relleno 25-35 TSS.
TOTAL OBJETIVO: 250-400 TSS semanal.

No construir: si el volumen sube espontáneamente, es señal de que el atleta debería estar en fase base del próximo ciclo.$$,
  $$L:off | M:Z1 50min | X:Z4 4×6min+Z1 40min | J:Z1 50min | V:off | S:Z1 2h | D:Z1 60min$$,
  ARRAY[
    $$La fase mantenimiento NO es una fase de construcción; resistir la tentación de añadir carga$$,
    $$Si el atleta lleva >8 semanas en mantenimiento, evaluar si es momento de iniciar un nuevo ciclo base$$,
    $$Mantener el largo semanal aunque sea corto; es el ancla de la base aeróbica$$
  ]::text[],
  250, 400,
  1,    -- quality_sessions_per_week
  null, -- deload_volume_reduction_pct
  'volume_down_intensity_hold',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ============================================================
-- UMBRAL / SWEET SPOT
-- ============================================================

-- ── especifico ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='threshold_sweet_spot'),
  'especifico',
  $$Progresar de Sweet Spot a entrenamiento de umbral (Z4) e introducir intervalos VO2max (Z5) con moderación.$$,
  $$FASE ESPECÍFICA — SWEET SPOT. Transición de Z3 dominante a combinación Z3+Z4. Se introducen intervalos cortos Z5.

SESIONES CLAVE:
1. Sesión de umbral: 2 × 20 min Z4 o 4 × 8 min Z4, recuperación 5-8 min. Martes.
2. Sesión Sweet Spot larga: 1 × 40 min Z3 o 2 × 20 min Z3. Jueves.
3. Sesión VO2max opcional: 5 × 4 min Z5, recuperación 4 min (reemplaza SS en semanas altas).
4. Largo aeróbico Z1-Z2: 2-2.5 h. Fin de semana.

DISTRIBUCIÓN TSS: umbral 90-120 TSS; SS 80-100 TSS; largo 100-130 TSS; recovery 25-35 TSS.
TOTAL OBJETIVO: 500-700 TSS semanal.

Progresión: semana 1-2 con Z4; semana 3 introduce Z5 sustituyendo SS secundaria; semana 4 recuperación.$$,
  $$L:off | M:Z4 2×20min+Z1 30min | X:Z1 60min | J:SS 2×20min+Z1 20min | V:Z1 45min | S:Z1-Z2 2.5h | D:Z1 75min$$,
  ARRAY[
    $$Nunca programar sesión Z4 el día después de sesión Z5; la fatiga neuromuscular de Z5 compromete la calidad del umbral$$,
    $$Tres sesiones de calidad en la misma semana (Z4+Z5+SS largo) requieren verificar TSB: no programar si TSB < -30$$,
    $$No aumentar duración de los intervalos Z4 más de 20 % respecto a la semana anterior$$
  ]::text[],
  500, 700,
  2,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── pico ────────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='threshold_sweet_spot'),
  'pico',
  $$Reducir volumen, mantener estímulos de calidad y especificar al ritmo de competición.$$,
  $$FASE PICO — SWEET SPOT. Volumen total baja 15-20 %. Se mantiene el estímulo de calidad pero con sesiones más cortas y específicas al evento.

SESIONES CLAVE:
1. Sesión de ritmo de carrera: simulación de esfuerzo específico (ej. 2 × 15 min al ritmo del evento). Martes.
2. Sesión activadora Z4-Z5 corta: 4 × 4 min Z5 o 3 × 8 min Z4. Jueves.
3. Largo reducido Z1-Z2: 1.5-2 h.
4. Recuperación activa Z1: 45 min lunes y viernes.

DISTRIBUCIÓN TSS: ritmo carrera 80-100 TSS; activadora 60-80 TSS; largo 80-100 TSS.
TOTAL OBJETIVO: 350-500 TSS semanal.

Semana -1 al evento: reducir 40 % del TSS peak, solo activadores cortos de 45 min con algunos minutos en Z4.$$,
  $$L:Z1 45min | M:ritmo-carrera 2×15min+Z1 25min | X:Z1 45min | J:Z5 4×4min+Z1 30min | V:off | S:Z1-Z2 1.75h | D:Z1 60min$$,
  ARRAY[
    $$No realizar sesión larga >2 h en las 2 semanas previas al evento objetivo$$,
    $$Evitar introducir nuevos tipos de intervalos en pico; solo patrones conocidos y probados$$,
    $$Si el atleta reporta piernas pesadas en pico, alargar recovery 1-2 días antes de volver a calidad$$
  ]::text[],
  350, 500,
  2,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── descarga ────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='threshold_sweet_spot'),
  'descarga',
  $$Taper pre-competición: reducir volumen SS/umbral manteniendo 1 sesión de calidad corta como activador.$$,
  $$FASE DESCARGA — SWEET SPOT. Reducción del 40 % del TSS respecto al pico de carga. La sesión de Sweet Spot se recorta drásticamente; el activador mantiene la sensación de umbral.

SESIONES CLAVE:
1. Activador SS corto: 2 × 10 min Z3, recuperación 5 min. Una sola sesión.
2. Z1-Z2 suaves: 2-3 sesiones de 45 min.
3. Día previo al evento: 20-30 min Z1.

TOTAL OBJETIVO: 200-320 TSS semanal.$$,
  $$L:Z1 40min | M:SS 2×10min+Z1 20min | X:Z1 40min | J:off | V:Z1 25min | S:CARRERA o Z1 30min | D:off$$,
  ARRAY[
    $$Eliminar sesiones de umbral Z4 en los 5 días previos al evento; solo SS moderado$$,
    $$El atleta puede sentir las piernas "blandas" en descarga; es normal y señal de recuperación correcta$$
  ]::text[],
  200, 320,
  1,
  40,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── transicion ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='threshold_sweet_spot'),
  'transicion',
  $$Recuperación activa post-carrera A: eliminar carga de umbral y Sweet Spot, dejar que el cuerpo se regenere.$$,
  $$FASE TRANSICIÓN — SWEET SPOT. 2-4 semanas de recuperación post-evento principal. Cero sesiones de umbral ni Sweet Spot. Actividad libre de baja intensidad.

SESIONES CLAVE:
1. Movimiento libre: caminar, nadar suave, rodar muy fácil. Sin potenciómetro, sin FC objetivo.
2. 3-4 sesiones semanales de 30-50 min puramente recreativas.

TOTAL OBJETIVO: 100-180 TSS semanal (orientativo).$$,
  $$L:off | M:libre 40min | X:off | J:libre 40min | V:off | S:libre 50min | D:off$$,
  ARRAY[
    $$Cero sesiones de Sweet Spot o umbral durante la transición; el sistema aeróbico necesita recuperar$$,
    $$Permitir al atleta hacer actividades alternativas (senderismo, yoga, juegos); la transición mental también importa$$
  ]::text[],
  100, 180,
  0,
  60,
  'volume_and_intensity_down',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── mantenimiento ───────────────────────────────────────
(
  (select id from public.training_methodologies where code='threshold_sweet_spot'),
  'mantenimiento',
  $$Retener las ganancias de umbral con carga reducida cuando el atleta no está en construcción activa.$$,
  $$FASE MANTENIMIENTO — SWEET SPOT. Carga reducida que retiene el umbral aeróbico. 1 sesión SS semanal de calidad, resto aeróbico Z1-Z2.

SESIONES CLAVE:
1. SS de mantenimiento: 2 × 15 min Z3, recuperación 5 min. Una sesión semanal.
2. Largo aeróbico: 1.5-2 h Z1-Z2.
3. 2 sesiones Z1 de relleno: 45-60 min.

TOTAL OBJETIVO: 280-420 TSS semanal.$$,
  $$L:off | M:Z1 50min | X:SS 2×15min+Z1 20min | J:Z1 50min | V:off | S:Z1-Z2 1.75h | D:Z1 60min$$,
  ARRAY[
    $$No construir en mantenimiento; una sola sesión SS por semana es suficiente para retener el umbral$$,
    $$Si el rendimiento en SS cae >8 % en 4 semanas, evaluar vuelta a una fase base corta$$
  ]::text[],
  280, 420,
  1,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ============================================================
-- PIRAMIDAL
-- ============================================================

-- ── especifico ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='pyramidal'),
  'especifico',
  $$Aumentar la densidad en Z2-Z3 con introducción de Z4 y primeros Z5; mantener el pico de volumen total.$$,
  $$FASE ESPECÍFICA — PIRAMIDAL. El volumen total se mantiene alto pero la distribución sube hacia la cima de la pirámide: más Z2-Z3 y primera aparición de Z4.

SESIONES CLAVE:
1. Largo con fartlek moderado: 2.5-3.5 h con 3-4 segmentos de 10 min en Z3. Fin de semana.
2. Sesión de umbral (Z4): 3 × 8 min Z4 con recuperación 5 min. Martes.
3. Sesión Z2-Z3 media: 75-90 min con 20 min en Z3 central. Jueves.
4. Sesiones Z1-Z2: 2-3 sesiones de 60-75 min.

TOTAL OBJETIVO: 500-700 TSS semanal.$$,
  $$L:off | M:Z4 3×8min+Z1 50min | X:Z1-Z2 75min | J:Z3 20min en bloque+Z1 50min | V:Z1 60min | S:largo Z1-Z3 3h | D:Z1 75min$$,
  ARRAY[
    $$Verificar que Z3 no supera el 18 % del tiempo total semanal en piramidal; más Z3 = desviación a sweet spot$$,
    $$En piramidal, Z4 se introduce solo en específico; resistir la tentación de añadirlo antes en base$$
  ]::text[],
  500, 700,
  3, -- pyramidal pushes up to 3 quality in especifico
  null,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── pico ────────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='pyramidal'),
  'pico',
  $$Reducir volumen, agudizar la intensidad pico de la pirámide; sesiones específicas al evento.$$,
  $$FASE PICO — PIRAMIDAL. Volumen baja 20-25 %, intensidad de la punta de la pirámide sube (más Z4-Z5 en sesiones más cortas).

SESIONES CLAVE:
1. Sesión específica al evento (ritmo de carrera): 20-30 min en Z4-Z5. Martes.
2. HIT de potencia: 6 × 2 min Z5+, recuperación 3 min. Jueves.
3. Largo reducido: 2-2.5 h con pequeños segmentos en Z3.
4. Activadores cortos: 2 sesiones Z1 de 45 min.

TOTAL OBJETIVO: 400-550 TSS semanal.$$,
  $$L:off | M:específico 25min+Z1 30min | X:Z1 45min | J:Z5 6×2min+Z1 40min | V:off | S:largo ligero 2h | D:Z1 45min$$,
  ARRAY[
    $$Últimas 2 semanas antes del evento: reducir volumen total 35 %, mantener 1 sesión de calidad corta$$,
    $$No añadir nuevos tipos de intervalos en pico; solo formatos probados en específico$$
  ]::text[],
  400, 550,
  2,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── descarga ────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='pyramidal'),
  'descarga',
  $$Taper piramidal: reducir volumen 40 %, conservar 1-2 activadores en la punta de la pirámide.$$,
  $$FASE DESCARGA — PIRAMIDAL. Reducción del 40 % del TSS pico. Un activador corto en Z4-Z5 por semana mantiene la sensación de alta intensidad sin acumular fatiga.

SESIONES CLAVE:
1. Activador: 4 × 2 min Z5, recuperación 3 min. Una sola sesión.
2. Sesiones Z1-Z2: 2-3 × 45-50 min.
3. Día previo: 25 min Z1 suave.

TOTAL OBJETIVO: 180-280 TSS semanal.$$,
  $$L:Z1 40min | M:Z5 4×2min+Z1 30min | X:Z1 40min | J:off | V:Z1 25min | S:CARRERA o Z1 30min | D:off$$,
  ARRAY[
    $$Ninguna sesión larga (>90 min) en la semana de descarga$$,
    $$El activador va como máximo 48 h antes de la carrera; más cerca compromete la recuperación$$
  ]::text[],
  180, 280,
  1,
  40,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── transicion ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='pyramidal'),
  'transicion',
  $$Recuperación activa post-carrera: eliminar la pirámide de intensidad y recuperar con actividad libre.$$,
  $$FASE TRANSICIÓN — PIRAMIDAL. 2-4 semanas de actividad libre post-evento principal. Sin estructura de zonas. Movimiento agradable de baja intensidad.

SESIONES CLAVE:
1. Actividad libre 3-4 × semana: 30-50 min de movimiento suave sin objetivo de zona.
2. Sin sesiones Z3-Z5 durante toda la transición.

TOTAL OBJETIVO: 100-200 TSS semanal (orientativo).$$,
  $$L:off | M:libre 40min | X:off | J:libre 45min | V:off | S:libre 50min | D:off$$,
  ARRAY[
    $$Resistir añadir sesiones de tempo o fartlek aunque el atleta se sienta bien; la supercompensación requiere tiempo$$,
    $$Mínimo 2 semanas antes de retomar cualquier estructura de zonas$$
  ]::text[],
  100, 200,
  0,
  60,
  'volume_and_intensity_down',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── mantenimiento ───────────────────────────────────────
(
  (select id from public.training_methodologies where code='pyramidal'),
  'mantenimiento',
  $$Retener la base piramidal con volumen reducido; 1 sesión Z3 semanal de calidad como ancla.$$,
  $$FASE MANTENIMIENTO — PIRAMIDAL. Versión reducida de la base piramidal. 1 sesión en Z3 por semana para retener el estímulo central del método.

SESIONES CLAVE:
1. Sesión Z3 de mantenimiento: 2 × 15 min Z3. Jueves.
2. Largo Z1-Z2: 1.5-2 h. Sábado o domingo.
3. 2 sesiones Z1: 50 min.

TOTAL OBJETIVO: 260-400 TSS semanal.$$,
  $$L:off | M:Z1 50min | X:Z1 55min | J:Z3 2×15min+Z1 25min | V:off | S:Z1-Z2 1.75h | D:Z1 60min$$,
  ARRAY[
    $$No superar el 12 % de Z3 en mantenimiento; el pico de la pirámide se mantiene pequeño$$,
    $$Si el atleta lleva >10 semanas en mantenimiento, planificar un nuevo ciclo con base más amplia$$
  ]::text[],
  260, 400,
  1,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ============================================================
-- BLOQUES ISSURIN
-- ============================================================

-- ── especifico ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='block_issurin'),
  'especifico',
  $$Bloque de transmutación: concentrar la carga de umbral y VO2max para convertir la base en capacidad de competición.$$,
  $$FASE ESPECÍFICA (TRANSMUTACIÓN) — BLOQUES ISSURIN. Bloque concentrado de 3-4 semanas con foco en Z4-Z5. Volumen baja, intensidad sube marcadamente.

SESIONES CLAVE:
1. HIT de umbral: 3 × 12 min Z4, recuperación 5 min. Martes.
2. HIT de VO2max: 6 × 3 min Z5, recuperación 3 min. Jueves.
3. Largo Z1: 2-2.5 h sin estructura. Fin de semana.
4. Recovery Z1: 2 × 45 min.

TOTAL OBJETIVO: 450-600 TSS semanal.

En bloques Issurin, la concentración de estímulo es intencional: 3 semanas de carga alta + 1 semana de recovery completo.$$,
  $$L:off | M:Z4 3×12min+Z1 45min | X:Z1 45min | J:Z5 6×3min+Z1 45min | V:Z1 40min | S:Z1 2.5h | D:Z1 60min$$,
  ARRAY[
    $$El bloque de transmutación NO puede durar más de 4 semanas; después el estímulo pierde efectividad$$,
    $$La semana de recovery post-bloque es obligatoria: bajar al 50 % del TSS del bloque$$,
    $$No combinar transmutación con eventos B; los bloques Issurin no permiten picos intermedios$$
  ]::text[],
  450, 600,
  2,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── pico ────────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='block_issurin'),
  'pico',
  $$Bloque de realización: transformar la capacidad específica en rendimiento de competición puro.$$,
  $$FASE PICO (REALIZACIÓN) — BLOQUES ISSURIN. Bloque final de 2-3 semanas de alta intensidad muy específica al evento. Volumen mínimo, intensidad máxima específica.

SESIONES CLAVE:
1. Ritmo de carrera: 2-3 bloques de 10-15 min al ritmo exacto del evento. Martes.
2. Activador neuromuscular: 6 × 1 min Z5+, recuperación 4 min. Jueves.
3. Largo muy corto: 1.5-2 h Z1.

TOTAL OBJETIVO: 350-500 TSS semanal.

Última semana: eliminar el activador, solo 2 sesiones de 45 min Z1 + sesión de ritmo de 15-20 min.$$,
  $$L:off | M:ritmo-evento 3×12min+Z1 25min | X:Z1 40min | J:Z5 6×1min+Z1 35min | V:off | S:Z1 1.75h | D:Z1 40min$$,
  ARRAY[
    $$El bloque de realización dura máximo 3 semanas; más tiempo sin base de bloque previo provoca regresión$$,
    $$Cada sesión de calidad en realización debe ser al ritmo EXACTO del evento, no más duro ni más fácil$$
  ]::text[],
  350, 500,
  2,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── descarga ────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='block_issurin'),
  'descarga',
  $$Mini-descarga post-bloque de realización: 1 semana de activación muy suave antes del evento.$$,
  $$FASE DESCARGA — BLOQUES ISSURIN. Una o dos semanas de descarga después del bloque de realización. Cero sesiones de calidad prolongadas; solo activadores muy cortos.

SESIONES CLAVE:
1. Activador: 3 × 1 min Z5 + 20 min Z1. Una sesión.
2. Z1 suave: 2-3 × 40 min.
3. Día previo: 20 min Z1 muy suave.

TOTAL OBJETIVO: 150-250 TSS semanal.$$,
  $$L:Z1 35min | M:Z5 3×1min+Z1 25min | X:Z1 35min | J:off | V:Z1 20min | S:CARRERA o Z1 25min | D:off$$,
  ARRAY[
    $$La descarga post-bloque Issurin debe ser más corta que en metodologías continuas; el estímulo concentrado se asimila más rápido$$,
    $$No añadir ningún bloque de estímulo en la semana de descarga, aunque el atleta se sienta bien$$
  ]::text[],
  150, 250,
  1,
  40,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── transicion ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='block_issurin'),
  'transicion',
  $$Recuperación entre bloques o post-evento: actividad libre para regenerar antes del próximo bloque acumulativo.$$,
  $$FASE TRANSICIÓN — BLOQUES ISSURIN. Recuperación activa de 1-3 semanas. En bloques Issurin, la transición puede ser más corta que en otros métodos gracias a la concentración del estímulo.

SESIONES CLAVE:
1. Actividad libre Z1: 3 × 40-50 min sin estructura.
2. Sin sesiones de calidad en toda la transición.

TOTAL OBJETIVO: 100-200 TSS semanal.$$,
  $$L:off | M:libre 40min | X:off | J:libre 40min | V:off | S:libre 50min | D:off$$,
  ARRAY[
    $$La transición Issurin puede ser de solo 1-2 semanas entre bloques, pero post-evento A mínimo 3 semanas$$,
    $$Usar la transición para planificar el próximo ciclo de bloques (acumulativo → transmutación → realización)$$
  ]::text[],
  100, 200,
  0,
  60,
  'volume_and_intensity_down',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── mantenimiento ───────────────────────────────────────
(
  (select id from public.training_methodologies where code='block_issurin'),
  'mantenimiento',
  $$Bloque de mantenimiento: carga reducida entre ciclos para retener la capacidad construida.$$,
  $$FASE MANTENIMIENTO — BLOQUES ISSURIN. Mini-bloque acumulativo de baja carga. Se mantiene el estímulo aeróbico base sin construir activamente.

SESIONES CLAVE:
1. Sesión aeróbica larga: 1.5-2 h Z1-Z2. Fin de semana.
2. Sesión Z3 corta: 2 × 12 min Z3, recuperación 5 min.
3. 2 sesiones Z1 relleno: 45 min.

TOTAL OBJETIVO: 250-380 TSS semanal.$$,
  $$L:off | M:Z1 50min | X:Z3 2×12min+Z1 30min | J:Z1 50min | V:off | S:Z1-Z2 1.75h | D:Z1 55min$$,
  ARRAY[
    $$El mantenimiento Issurin es un bloque acumulativo de muy baja carga; si supera 8 semanas, iniciar nuevo ciclo$$,
    $$Resistir la concentración de estímulo en mantenimiento; ese es el carácter de transmutación, no de esta fase$$
  ]::text[],
  250, 380,
  1,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ============================================================
-- LINEAL MATVEYEV
-- ============================================================

-- ── especifico ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='linear_matveyev'),
  'especifico',
  $$Progresión lineal: introducir Z3-Z4 con volumen moderado; el umbral empieza a ser protagonista.$$,
  $$FASE ESPECÍFICA — LINEAL MATVEYEV. Volumen baja 15-20 % respecto al pico de base, intensidad sube gradualmente a Z3-Z4.

SESIONES CLAVE:
1. Umbral progresivo: semana 1 = 2×15 min Z3; semana 3 = 2×20 min Z4. Martes.
2. Largo Z1-Z2 reducido: 2-2.5 h. Fin de semana.
3. Sesión Z2-Z3 media: 75-90 min con 20 min en Z3. Jueves.
4. Recovery Z1: 2 sesiones de 60 min.

TOTAL OBJETIVO: 450-650 TSS semanal.

Regla del 10 % Matveyev: nunca aumentar TSS más de 10 % semanal.$$,
  $$L:off | M:Z3-Z4 progresivo+Z1 40min | X:Z1 60min | J:Z2-Z3 75min | V:Z1 60min | S:Z1-Z2 2.5h | D:Z1 60min$$,
  ARRAY[
    $$Aumentar volumen Y intensidad simultáneamente en la misma semana está prohibido en Matveyev$$,
    $$Cada 3-4 semanas de carga, insertar 1 semana de recuperación antes de continuar la progresión$$
  ]::text[],
  450, 650,
  2,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── pico ────────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='linear_matveyev'),
  'pico',
  $$Pico de forma Matveyev: volumen en mínimo, intensidad específica alta; sesiones de simulación de competición.$$,
  $$FASE PICO — LINEAL MATVEYEV. El volumen alcanza su mínimo de la temporada (60-70 % del pico de base) mientras la intensidad llega a Z4-Z5.

SESIONES CLAVE:
1. Simulación de competición: 20-30 min a ritmo exacto del evento. Martes.
2. Intervalos Z4-Z5 cortos: 2 × 8 min Z4 o 6 × 2 min Z5. Jueves.
3. Largo reducido: 1.5-2 h Z1-Z2.
4. 2 activadores Z1: 45 min.

TOTAL OBJETIVO: 350-500 TSS semanal.

Tapering obligatorio: semanas -3 y -2 al evento, reducir TSS 40 % y 25 % respectivamente.$$,
  $$L:off | M:simulación 25min+Z1 25min | X:Z1 45min | J:Z4-Z5 intervalos+Z1 35min | V:off | S:Z1-Z2 1.75h | D:Z1 40min$$,
  ARRAY[
    $$El tapering Matveyev empieza 3 semanas antes del evento, no 1; es gradual, no abrupto$$,
    $$Mantener 1-2 sesiones de activación por semana incluso en tapering; no eliminar toda la intensidad$$
  ]::text[],
  350, 500,
  2,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── descarga ────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='linear_matveyev'),
  'descarga',
  $$Semana final de tapering Matveyev: volumen mínimo, 1-2 activadores cortos manteniendo el estímulo muscular.$$,
  $$FASE DESCARGA — LINEAL MATVEYEV. Última semana antes del evento. TSS total muy bajo. Solo activadores neuromusculares.

SESIONES CLAVE:
1. Activador corto: 4 × 1.5 min Z5, recuperación 3 min. Solo 1 sesión.
2. Z1 suave: 2 × 35-40 min.
3. Día previo: 20-25 min Z1.

TOTAL OBJETIVO: 150-240 TSS semanal.$$,
  $$L:Z1 35min | M:Z5 4×1.5min+Z1 25min | X:Z1 35min | J:off | V:Z1 20min | S:CARRERA o Z1 25min | D:off$$,
  ARRAY[
    $$El tapering Matveyev final no es una semana de descanso total: los activadores mantienen la preparación neuromuscular$$,
    $$Si la descarga va en la semana -3 o -2, el volumen reducido es del 40 %; en semana -1 baja al 60-65 %$$
  ]::text[],
  150, 240,
  1,
  40,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── transicion ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='linear_matveyev'),
  'transicion',
  $$Off-season Matveyev: recuperación completa antes de iniciar el próximo ciclo lineal desde cero.$$,
  $$FASE TRANSICIÓN — LINEAL MATVEYEV. El modelo Matveyev clásico incluye un off-season definido. 3-6 semanas de actividad libre o deporte alternativo.

SESIONES CLAVE:
1. Actividad cruzada o recreativa: ciclismo de paseo, senderismo, natación libre. 3-4 × semana.
2. Sin estructura de zonas ni TSS objetivo.

TOTAL OBJETIVO: 100-180 TSS semanal (orientativo).

Matveyev diseñó la periodización asumiendo que el atleta empieza de cero cada ciclo; esta fase es esencial para ese reinicio.$$,
  $$L:off | M:libre 40min | X:off | J:libre 45min | V:off | S:libre 50min | D:off$$,
  ARRAY[
    $$La transición Matveyev puede durar hasta 6 semanas: la progresión lineal requiere partir de una base baja$$,
    $$Usar este período para evaluar la temporada y planificar el próximo ciclo; no para seguir entrenando$$
  ]::text[],
  100, 180,
  0,
  60,
  'volume_and_intensity_down',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── mantenimiento ───────────────────────────────────────
(
  (select id from public.training_methodologies where code='linear_matveyev'),
  'mantenimiento',
  $$Mantenimiento Matveyev: carga de base baja cuando el atleta no está en construcción activa de temporada.$$,
  $$FASE MANTENIMIENTO — LINEAL MATVEYEV. Volumen moderado a baja intensidad para no perder la base construida. Apropiado entre temporadas o cuando el calendario no permite un ciclo completo.

SESIONES CLAVE:
1. Largo Z1: 1.5-2 h. Sábado.
2. Sesión Z2 de umbral aeróbico: 60-75 min en Z2.
3. 2 sesiones Z1: 50 min.

TOTAL OBJETIVO: 250-380 TSS semanal.$$,
  $$L:off | M:Z1 50min | X:Z2 65min | J:Z1 55min | V:off | S:Z1 1.75h | D:Z1 60min$$,
  ARRAY[
    $$En mantenimiento Matveyev no hay sesiones Z3-Z5; reservar el umbral para las fases activas de la lineal$$,
    $$Si el CTL cae más de 15 % en 4 semanas de mantenimiento, valorar iniciar la base de la próxima temporada antes$$
  ]::text[],
  250, 380,
  1,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ============================================================
-- FRIEL (Training Bible)
-- ============================================================

-- ── especifico ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='friel'),
  'especifico',
  $$Fase Build Friel: semanas de carga con trabajo muscular resistencia, potencia muscular y capacidad anaeróbica.$$,
  $$FASE ESPECÍFICA — FRIEL. Corresponde a las semanas de Build del Training Bible. Progresión desde habilidades de base hacia habilidades avanzadas: resistencia muscular (Z3-Z4) y capacidad anaeróbica (Z5).

SESIONES CLAVE:
1. Resistencia muscular: 3 × 10 min Z4, recuperación 5 min. Martes (o equivalente en natación/carrera).
2. Potencia muscular: series cortas a >Z5 con recuperación completa. Jueves.
3. Largo: 2.5-3 h con últimos 30 min en Z3. Fin de semana.
4. Recovery: 2 sesiones Z1-Z2.

TOTAL OBJETIVO: 450-650 TSS semanal.

Ciclo 3:1 (3 semanas carga + 1 recovery completo). En recovery, eliminar las sesiones de calidad.$$,
  $$L:off | M:Z4 3×10min+Z1 40min | X:Z1-Z2 75min | J:Z5+ series cortas+Z1 40min | V:Z1 55min | S:Z1+Z3 final 3h | D:Z1 75min$$,
  ARRAY[
    $$La semana de recovery en Friel es obligatoria cada 4 semanas; sin ella, la progresión falla$$,
    $$En triatlón: respetar el balance natación/ciclismo/carrera según la distancia del evento objetivo$$,
    $$No mezclar capacidad anaeróbica y resistencia muscular el mismo día: demasiado estrés$$
  ]::text[],
  450, 650,
  2,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── pico ────────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='friel'),
  'pico',
  $$Fase Peak Friel: 2-3 semanas de agudeza con sesiones de carrera específicas y reducción progresiva de carga.$$,
  $$FASE PICO — FRIEL. Corresponde a las semanas Peak del Training Bible. Reducción gradual de volumen con mantenimiento de la intensidad específica.

SESIONES CLAVE:
1. Sesión de carrera específica: simulación exacta del evento (duración y ritmo). Martes.
2. Activador: 4 × 4 min en Z5, recuperación 4 min. Jueves.
3. Largo corto: 1.5-2 h Z1-Z2.
4. 2 sesiones fáciles: 45 min Z1.

TOTAL OBJETIVO: 300-450 TSS semanal.

Friel recomienda 2-3 semanas de peak; más tiempo provoca pérdida de base.$$,
  $$L:Z1 45min | M:carrera-específica 30min+Z1 20min | X:Z1 40min | J:Z5 4×4min+Z1 30min | V:off | S:Z1-Z2 1.75h | D:Z1 45min$$,
  ARRAY[
    $$Máximo 3 semanas en fase peak Friel; más tiempo deteriora la condición$$,
    $$Reducir volumen progresivamente: -15 % en peak semana 1, -30 % semana 2, -50 % semana 3 (pre-evento)$$
  ]::text[],
  300, 450,
  2,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── descarga ────────────────────────────────────────────
(
  (select id from public.training_methodologies where code='friel'),
  'descarga',
  $$Race week Friel: semana de competición con activación mínima y foco en recuperación.$$,
  $$FASE DESCARGA — FRIEL. La semana Race del Training Bible. TSS total muy bajo, solo activación neuromuscular.

SESIONES CLAVE:
1. Activador: 4 × 30 seg a sprint máximo, recuperación 4 min. Una sesión.
2. Z1-Z2 fácil: 2 × 35 min.
3. Día previo: 20 min Z1 muy suave.

TOTAL OBJETIVO: 130-220 TSS semanal.

Friel enfatiza que la semana de carrera no es para mejorar la forma sino para mantener la frescura y activar el sistema nervioso.$$,
  $$L:Z1 35min | M:sprints 4×30seg+Z1 25min | X:Z1 30min | J:off | V:Z1 20min | S:CARRERA | D:off$$,
  ARRAY[
    $$Friel: no hacer nada nuevo la semana de carrera. Solo rutinas conocidas y breves$$,
    $$El activador Friel (sprints cortos) es más corto que en otras metodologías: la intensidad es máxima pero la duración mínima$$
  ]::text[],
  130, 220,
  1,
  40,
  'volume_down_intensity_hold',
  '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── transicion ──────────────────────────────────────────
(
  (select id from public.training_methodologies where code='friel'),
  'transicion',
  $$Fase Transition Friel: recuperación física y mental de 3-6 semanas post-temporada o post-evento A.$$,
  $$FASE TRANSICIÓN — FRIEL. El Training Bible reserva 4-6 semanas para transición post-temporada. Actividad física no estructurada, disfrute del movimiento sin objetivos.

SESIONES CLAVE:
1. Actividad alternativa o libre: senderismo, esquí de fondo, deporte recreativo. 3-4 × semana.
2. Sin análisis de potencia, FC ni zonas.

TOTAL OBJETIVO: 100-180 TSS semanal (estimado).

Friel insiste en que esta fase es esencial para la longevidad del atleta: quienes la saltan terminan sobreentrenados en 2-3 temporadas.$$,
  $$L:off | M:libre 45min | X:off | J:libre 45min | V:off | S:libre 60min | D:off$$,
  ARRAY[
    $$La transición Friel es tan importante como cualquier fase de carga; no hay progresión sin recuperación$$,
    $$Friel recomienda actividades no relacionadas con el deporte principal para la recuperación mental$$
  ]::text[],
  100, 180,
  0,
  60,
  'volume_and_intensity_down',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
),

-- ── mantenimiento ───────────────────────────────────────
(
  (select id from public.training_methodologies where code='friel'),
  'mantenimiento',
  $$Fase Prep baja (Friel): entrenamiento de fondo muy general para mantener la base antes del próximo año.$$,
  $$FASE MANTENIMIENTO — FRIEL. Equivalente a la fase Prep inicial del Training Bible pero sin el objetivo de construir. Mantiene la base aeróbica y las habilidades generales.

SESIONES CLAVE:
1. Largo Z1-Z2: 1.5-2 h. Fin de semana.
2. Fuerza general: 1-2 sesiones gym (core, piernas). No cardio de calidad.
3. 2-3 sesiones Z1: 45-60 min.

TOTAL OBJETIVO: 250-380 TSS semanal.$$,
  $$L:off | M:Z1 50min | X:gym/fuerza | J:Z1 55min | V:off | S:Z1-Z2 1.75h | D:Z1 60min$$,
  ARRAY[
    $$La fase Prep/mantenimiento Friel incluye trabajo de fuerza general; no descuidarlo$$,
    $$Si el atleta lleva >12 semanas en mantenimiento, es señal de que necesita un plan anual formal$$
  ]::text[],
  250, 380,
  1,
  null,
  'volume_down_intensity_hold',
  '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
)

on conflict (methodology_id, phase_code) do nothing;


-- ===========================================================================
-- STEP 4: Back-fill quality_sessions_per_week + deload_volume_reduction_pct
--         + continuity_target_by_zone on the EXISTING legacy rows
--         (base, build, peak, race — all 6 methodologies × 4 rows = 24 rows)
--         Using UPDATE, not INSERT, since the rows already exist.
-- ===========================================================================

-- ── Polarizada 80/20 — legacy rows ──────────────────────
update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 1,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='polarized_80_20')
  and phase_code = 'base';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='polarized_80_20')
  and phase_code = 'build';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='polarized_80_20')
  and phase_code = 'peak';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 0,
  deload_volume_reduction_pct = 40,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='polarized_80_20')
  and phase_code = 'race';

-- ── Sweet Spot — legacy rows ─────────────────────────────
update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='threshold_sweet_spot')
  and phase_code = 'base';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='threshold_sweet_spot')
  and phase_code = 'build';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='threshold_sweet_spot')
  and phase_code = 'peak';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 0,
  deload_volume_reduction_pct = 40,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='threshold_sweet_spot')
  and phase_code = 'race';

-- ── Piramidal — legacy rows ──────────────────────────────
update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='pyramidal')
  and phase_code = 'base';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 3,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='pyramidal')
  and phase_code = 'build';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='pyramidal')
  and phase_code = 'peak';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 0,
  deload_volume_reduction_pct = 40,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='pyramidal')
  and phase_code = 'race';

-- ── Bloques Issurin — legacy rows ───────────────────────
update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 1,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='block_issurin')
  and phase_code = 'base';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='block_issurin')
  and phase_code = 'build';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='block_issurin')
  and phase_code = 'peak';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 0,
  deload_volume_reduction_pct = 40,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='block_issurin')
  and phase_code = 'race';

-- ── Lineal Matveyev — legacy rows ───────────────────────
update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 1,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='linear_matveyev')
  and phase_code = 'base';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='linear_matveyev')
  and phase_code = 'build';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='linear_matveyev')
  and phase_code = 'peak';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 0,
  deload_volume_reduction_pct = 40,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='linear_matveyev')
  and phase_code = 'race';

-- ── Friel — legacy rows ──────────────────────────────────
update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 1,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"mixto","Z4":"fragmentado","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='friel')
  and phase_code = 'base';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"mixto","Z5":"mixto","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='friel')
  and phase_code = 'build';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 2,
  deload_volume_reduction_pct = null,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='friel')
  and phase_code = 'peak';

update public.methodology_phase_guidance
set
  quality_sessions_per_week   = 0,
  deload_volume_reduction_pct = 40,
  taper_strategy              = 'volume_down_intensity_hold',
  continuity_target_by_zone   = '{"Z3":"continuo","Z4":"continuo","Z5":"continuo","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}'::jsonb
where methodology_id = (select id from public.training_methodologies where code='friel')
  and phase_code = 'race';
