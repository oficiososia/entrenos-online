-- ============================================================
-- T-1.2 — applicable_sports en training_methodologies
-- Migration: 20260625110000_methodology_applicable_sports
-- Depends on: 20260603150000_training_methodologies (schema + seed)
-- ============================================================
--
-- SEMÁNTICA ELEGIDA:
--   applicable_sports = '{}' (vacío, el default) → TRANSVERSAL SIN RESTRICCIÓN
--   applicable_sports = '{running,cycling,...}' → EXCLUSIVO A ESOS DEPORTES
--
-- Query de filtrado (el código TypeScript debe usar esta forma):
--   WHERE applicable_sports = '{}'::text[]
--      OR applicable_sports @> ARRAY['cycling']::text[]
--
-- Con esta convención un array vacío nunca matchea "@>" (que exigiría que el atleta
-- sea un deporte vacío), por lo que la cláusula OR es imprescindible.
-- Una metodología con '{running}' NO se devuelve para sport='cycling':
--   '{running}' @> ARRAY['cycling'] → FALSE  ✓ cumple criterio de aceptación T-1.2
-- ============================================================

alter table public.training_methodologies
  add column if not exists applicable_sports text[] not null default '{}';

comment on column public.training_methodologies.applicable_sports is
  'Deportes a los que aplica la metodología. '
  'Array vacío = transversal sin restricción (aplica a cualquier deporte). '
  'Valores no vacíos = exclusivo a esos deportes (p.ej. ''{running}'' solo para corredores). '
  'Query de filtrado: applicable_sports = ''{}'' OR applicable_sports @> ARRAY[sport_activo]';

-- ============================================================
-- 1. polarized_80_20 → TRANSVERSAL: running, cycling, swimming, triathlon
-- ============================================================
-- Fuente: research/sport-methodologies.md §4 y §6.
--   "Polarized (80/20) | Transversal | Running, Cycling, Swimming, Triathlon"
--   La investigación Seiler (2009) cubre atletas de élite en remo, esquí,
--   ciclismo y running: el principio de distribución 80/20 es sport-agnostic.
--   Applicable a triatlón porque se aplica a cada disciplina independientemente.
-- design.md §1E también especifica este mismo conjunto.
-- ============================================================
update public.training_methodologies
  set applicable_sports = '{running,cycling,swimming,triathlon}'
  where code = 'polarized_80_20';

-- ============================================================
-- 2. threshold_sweet_spot → ciclismo y triatlón
-- ============================================================
-- Fuente: research/sport-methodologies.md §2:
--   "Sweet Spot zone: 88–93% FTP (cycling physiology)"
--   "Cycling's low eccentric load... sweet spot efficacy is predicated on
--    cycling biomechanics (seated, no impact)"
--   El sistema de zonas FTP es nativo de ciclismo; su traslado a triatlón es
--   directo (segmento ciclismo del TRI). Para running el equivalente sería
--   Daniels/Pfitzinger con pace — NO FTP, por lo que threshold_sweet_spot
--   NO es apropiado para runners puros.
-- La descripción interna del seed también cita: "popular en ciclismo de
--   carretera aficionado y triatlón de media distancia".
-- design.md §1E: '{cycling,triathlon}'
-- ============================================================
update public.training_methodologies
  set applicable_sports = '{cycling,triathlon}'
  where code = 'threshold_sweet_spot';

-- ============================================================
-- 3. pyramidal → TRANSVERSAL: running, cycling, swimming, triathlon
-- ============================================================
-- Fuente: research/sport-methodologies.md §4 (Classic Periodization):
--   "Transversal (all sports — sport-specific zone operationalization required)"
--   Neal et al. (2013) describieron la pirámide en atletas de élite de
--   deportes de resistencia en general, no solo ciclismo.
-- La distribución piramidal (más Z1, bastante Z2, menos Z3, poca Z4-Z5)
--   es observable empíricamente en atletas de running, ciclismo, natación
--   y triatlón que no siguen un plan estrictamente polarizado.
-- design.md §1E también usa el mismo conjunto que polarized.
-- ============================================================
update public.training_methodologies
  set applicable_sports = '{running,cycling,swimming,triathlon}'
  where code = 'pyramidal';

-- ============================================================
-- 4. friel → triatlón, running y ciclismo (excluye natación pura)
-- ============================================================
-- Fuente: research/sport-methodologies.md §6 — no listado explícitamente,
--   pero "Classic Periodization" (transversal, all sports).
-- Friel nació de "The Triathlete's Training Bible" + "The Cyclist's Training Bible":
--   el sistema de 7 fases está diseñado para triatlón y ciclismo primariamente.
--   La metodología es aplicable a running (su "Athlete's Training Bible" existe),
--   pero NO existe un "Swimmer's Training Bible" de Friel —  la natación pura
--   usa CSS y modelos específicos de tipo USRPT; incluirla en Friel crearía confusión.
-- design.md §1E: '{triathlon,running,cycling}'
-- ============================================================
update public.training_methodologies
  set applicable_sports = '{triathlon,running,cycling}'
  where code = 'friel';

-- ============================================================
-- 5. block_issurin → TRANSVERSAL: running, cycling, swimming, triathlon
-- ============================================================
-- Fuente: research/sport-methodologies.md §4 (Classic Periodization / Block):
--   "Transversal (all sports)"
--   Issurin (2008) documentó bloques de periodización en deportes de potencia,
--   resistencia y combate. En deportes de resistencia aeróbica se aplica
--   explícitamente a natación (escuela soviética / búlgara), ciclismo y
--   athletics (running). Para triatlón es el marco usado por entrenadores
--   de alto rendimiento (periodización inversa de invierno).
-- El seed describe: "atleta con 3+ años de entrenamiento estructurado" —
--   condición sport-agnostic.
-- Array vacío sería igualmente válido (transversal sin restricción), pero se
--   opta por listar explícitamente los 4 deportes para que la UI pueda
--   mostrar el badge "Running / Cycling / Swimming / Triathlon" con claridad.
-- ============================================================
update public.training_methodologies
  set applicable_sports = '{running,cycling,swimming,triathlon}'
  where code = 'block_issurin';

-- ============================================================
-- 6. linear_matveyev → TRANSVERSAL: running, cycling, swimming, triathlon
-- ============================================================
-- Fuente: research/sport-methodologies.md §4:
--   "Classic Periodization | Transversal | All sports"
--   Matveyev (1977) sistematizó el modelo lineal para el deporte soviético
--   en general: atletismo, natación, ciclismo, deportes de combate.
--   El seed describe: "ciclismo de carretera, atletismo pista" y
--   "Ironman" como casos de uso — cubre los 4 deportes target.
-- ============================================================
update public.training_methodologies
  set applicable_sports = '{running,cycling,swimming,triathlon}'
  where code = 'linear_matveyev';

-- ============================================================
-- No-op UPDATEs para metodologías futuras (idempotentes)
-- Estos códigos NO existen en el seed actual. Si se añaden en el futuro
-- este UPDATE será no-op (0 rows affected) — no rompe la migración.
-- ============================================================

-- daniels_vdot: mono-sport running (Daniels VDOT es pace-based, running only)
-- research §1 "Verdict: MONO-SPORT (Running only)"
update public.training_methodologies
  set applicable_sports = '{running}'
  where code = 'daniels_vdot';

-- pfitzinger: mono-sport running (Advanced Marathoning, LT runs, pace-based)
-- research §1 "Verdict: MONO-SPORT (Running only)"
update public.training_methodologies
  set applicable_sports = '{running}'
  where code = 'pfitzinger';

-- coggan_ftp: mono-sport cycling (FTP power-based, cycling only)
-- research §2 "Verdict: MONO-SPORT (Cycling only)"
update public.training_methodologies
  set applicable_sports = '{cycling}'
  where code = 'coggan_ftp';

-- css_swimming: mono-sport swimming (Critical Swim Speed, swimming only)
-- research §3 "Verdict: MONO-SPORT (Swimming only)"
update public.training_methodologies
  set applicable_sports = '{swimming}'
  where code = 'css_swimming';

-- ============================================================
-- Duatlón (bike+run): toda metodología aplicable a TRIATLÓN (multideporte
-- bike+run±swim) es también aplicable a DUATLÓN. Las mono-deporte de running
-- (daniels_vdot, pfitzinger) NO se incluyen porque no cubren el segmento de
-- ciclismo. Idempotente: solo añade duathlon si no estaba ya.
-- ============================================================
update public.training_methodologies
  set applicable_sports = array_append(applicable_sports, 'duathlon')
  where 'triathlon' = any(applicable_sports)
    and not ('duathlon' = any(applicable_sports));

-- ============================================================
-- VERIFICACIÓN (para ejecutar manualmente post-migración):
--
--   SELECT code, applicable_sports
--   FROM public.training_methodologies
--   ORDER BY code;
--
-- Resultado esperado con los 6 códigos actuales:
--   block_issurin        | {running,cycling,swimming,triathlon}
--   friel                | {triathlon,running,cycling}
--   linear_matveyev      | {running,cycling,swimming,triathlon}
--   polarized_80_20      | {running,cycling,swimming,triathlon}
--   pyramidal            | {running,cycling,swimming,triathlon}
--   threshold_sweet_spot | {cycling,triathlon}
--
-- Query de aceptación T-1.2 — debe devolver las 5 metodologías transversales
-- más threshold_sweet_spot (que incluye cycling), pero NO daniels_vdot si existiera:
--
--   SELECT code FROM public.training_methodologies
--   WHERE applicable_sports = '{}'::text[]
--      OR applicable_sports @> ARRAY['cycling']::text[]
--   ORDER BY code;
-- → devuelve: block_issurin, friel, linear_matveyev, polarized_80_20,
--             pyramidal, threshold_sweet_spot
--
-- daniels_vdot con '{running}' NO aparece para sport='cycling':
--   '{running}'::text[] @> ARRAY['cycling']::text[]  →  FALSE  ✓
-- ============================================================
