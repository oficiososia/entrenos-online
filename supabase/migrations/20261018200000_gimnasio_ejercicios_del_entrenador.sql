-- PROPUESTA — NO APLICADA. Escrita el 2026-10-18 y sin correr.
--
-- GIMNASIO · LOS EJERCICIOS QUE EL ENTRENADOR MANDA, CON SU NOMBRE.
--
-- DE DÓNDE SALE: al importar un año suyo de TrainingPeaks (`corpus_sesiones`,
-- tipo Strength, 83 sesiones, oct-2024 → jun-2026) salió que sus sesiones son
-- 4-5 ejercicios de cuerpo entero — cargada / peso muerto / hip thrust +
-- press de banca + sentadilla / pasos profundos + press de hombro +
-- dominadas / remo dorsal — más cuatro complementos (gomas de hombro, circuito
-- de core, autocargas y una sesión de potencia). La tabla del corpus está en
-- docs/metodologias/fuerza-resistencia.md § «Cómo la manda el entrenador».
-- El código ya lo tiene (lib/strength/catalog.ts, session-plan.ts,
-- plantillas-complementarias.ts); esto lo lleva a la base.
--
-- QUÉ HACE:
--   1. AÑADE 11 ejercicios a `strength_exercises` (cargada, zancada trasera
--      con kettlebell sobre la cabeza, sentadilla sin carga, saltos de
--      longitud máxima, press de banca a máxima velocidad, dominadas
--      asistidas, remo en valla, plancha con rodilla a codo, circuito de core,
--      aperturas de hombro y gomas de prevención de hombro).
--      `on conflict (code) do nothing`: si alguno ya existe no se pisa.
--   2. RENOMBRA 6 a su vocabulario: «Sentadilla trasera» → «Sentadilla»,
--      «Zancada caminando» → «Pasos profundos», «Press banca» → «Press de
--      banca», «Press militar» → «Press de hombro», «Dominada» → «Dominadas»,
--      «Remo con barra» → «Remo dorsal». El `code` NO cambia.
--   3. AMPLÍA LAS FASES de 4 (pasos profundos a fuerza máxima y mantenimiento;
--      press de hombro, dominadas y remo dorsal a conversión): van en sus
--      sesiones de esas fases.
--   4. Pone aviso de ejecución a los pasos profundos (no tenía).
--
-- QUÉ PASA SIN APLICARLA (el código es FAIL-SOFT, ya lo era):
--   · `assignStrengthSessions` siembra igual: título y día salen del código.
--     Los ejercicios cuyo `code` no está en la base (la cargada, sobre todo)
--     se SALTAN al escribir `strength_session_items` y el resto se renumera
--     (`insertStrengthItems`). La sesión sale con 4 líneas donde tocaban 5.
--   · Biblioteca > Gimnasio cuenta la divergencia: 11 códigos solo en el
--     código, 6 nombres y 4 juegos de fases distintos.
--
-- IDEMPOTENTE: el INSERT no pisa nada; cada UPDATE lleva la guarda del valor
-- VIEJO, así que correrla dos veces no hace nada la segunda y si el
-- entrenador ya editó ese texto desde la pantalla no se le pisa.
--
-- SOBRE LA RESIEMBRA: 20260807065810 hace `on conflict (code) do update set
-- name, …, phases`. Un replay completo aplica primero ese seed y después
-- esta, y el resultado es el correcto. Reaplicar SOLO el seed revierte los
-- nombres y las fases de §2-§3.
--
-- SE PUEDE DESHACER: sí, con el bloque de VUELTA ATRÁS del final.

begin;

-- 1) Los 11 nuevos (generado desde lib/strength/catalog.ts)
insert into public.strength_exercises (code, name, pattern, priority, equipment, regimen, phases, note)
values
  ('cargada', 'Cargada', 'cadera_dominante', 1, 'barra', 'carga', array['aa','mxs','conversion','mantenimiento']::text[], 'Extensión explosiva de cadera y recepción en cuarto de sentadilla. La técnica manda sobre la carga.'),
  ('zancada_trasera_kb_cabeza', 'Zancada trasera con kettlebell sobre la cabeza', 'rodilla_dominante', 2, 'mancuernas', 'reps', array['conversion','mantenimiento']::text[], 'Kettlebell bloqueada con el brazo estirado: estabilidad de hombro y tronco en cada zancada.'),
  ('sentadilla_sin_carga', 'Sentadilla sin carga', 'rodilla_dominante', 3, 'ninguno', 'reps', array['aa','mxs','conversion','mantenimiento']::text[], 'La de las autocargas: sin material, a ritmo.'),
  ('saltos_longitud_max', 'Saltos de longitud máxima', 'pliometria', 2, 'ninguno', 'contactos', array['aa','conversion','mantenimiento']::text[], 'Máxima intención en cada salto, de 2 en 2 (4 × 2 por serie), con recuperación completa.'),
  ('press_banca_velocidad', 'Press de banca a máxima velocidad', 'empuje', 2, 'barra', 'carga', array['conversion','mantenimiento']::text[], 'Carga moderada (en su histórico, 50 kg): lo que manda es la velocidad de la subida.'),
  ('dominada_asistida', 'Dominadas asistidas', 'traccion', 2, 'barra_fija', 'reps', array['aa','mxs','mantenimiento']::text[], 'Con goma o máquina: el paso previo a la dominada completa.'),
  ('remo_valla', 'Remo en valla', 'traccion', 3, 'ninguno', 'reps', array['aa','mxs','conversion','mantenimiento']::text[], 'Agarrado a una valla horizontal, cuerpo en tabla: la tracción de las autocargas.'),
  ('plancha_rodilla_codo', 'Plancha con rodilla a codo', 'core', 2, 'ninguno', 'reps', array['aa','mxs','conversion','mantenimiento']::text[], 'Rodilla al codo contrario, alternando, sin que suba la cadera.'),
  ('circuito_core', 'Circuito de core', 'core', 2, 'ninguno', 'tiempo', array['aa','mxs','conversion','mantenimiento']::text[], null),
  ('aperturas_hombro', 'Aperturas de hombro', 'natacion_seco', 3, 'gomas', 'reps', array['aa','conversion','mantenimiento']::text[], null),
  ('gomas_prevencion_hombro', 'Gomas de prevención de hombro', 'natacion_seco', 3, 'gomas', 'tiempo', array['aa','mxs','conversion','mantenimiento']::text[], '10'' antes de nadar, con goma ligera.')
on conflict (code) do nothing;

-- 2) Sus nombres (guarda: el nombre viejo)
update public.strength_exercises set name = 'Sentadilla', updated_at = now()
  where code = 'sentadilla_trasera' and name = 'Sentadilla trasera';
update public.strength_exercises set name = 'Pasos profundos', updated_at = now()
  where code = 'zancada_caminando' and name = 'Zancada caminando';
update public.strength_exercises set name = 'Press de banca', updated_at = now()
  where code = 'press_banca' and name = 'Press banca';
update public.strength_exercises set name = 'Press de hombro', updated_at = now()
  where code = 'press_militar' and name = 'Press militar';
update public.strength_exercises set name = 'Dominadas', updated_at = now()
  where code = 'dominada' and name = 'Dominada';
update public.strength_exercises set name = 'Remo dorsal', updated_at = now()
  where code = 'remo_barra' and name = 'Remo con barra';

-- 3) Fases (guarda: las fases viejas)
update public.strength_exercises set phases = array['aa','mxs','conversion','mantenimiento']::text[], updated_at = now()
  where code = 'zancada_caminando' and phases = array['aa','conversion']::text[];
update public.strength_exercises set phases = array['aa','mxs','conversion','mantenimiento']::text[], updated_at = now()
  where code in ('press_militar', 'dominada', 'remo_barra') and phases = array['aa','mxs','mantenimiento']::text[];

-- 4) Aviso de los pasos profundos (guarda: sin aviso)
update public.strength_exercises set note = 'Caminando hacia delante, paso largo y rodilla de atrás casi al suelo.', updated_at = now()
  where code = 'zancada_caminando' and note is null;

commit;

-- ---------------------------------------------------------------------------
-- VUELTA ATRÁS (no se ejecuta). Borrar los nuevos falla si ya hay
-- `strength_session_items` que los usen (`on delete restrict`), a propósito.
-- ---------------------------------------------------------------------------
-- begin;
-- delete from public.strength_exercises where code in (
--   'cargada','zancada_trasera_kb_cabeza','sentadilla_sin_carga','saltos_longitud_max',
--   'press_banca_velocidad','dominada_asistida','remo_valla','plancha_rodilla_codo',
--   'circuito_core','aperturas_hombro','gomas_prevencion_hombro');
-- update public.strength_exercises set name = 'Sentadilla trasera' where code = 'sentadilla_trasera' and name = 'Sentadilla';
-- update public.strength_exercises set name = 'Zancada caminando' where code = 'zancada_caminando' and name = 'Pasos profundos';
-- update public.strength_exercises set name = 'Press banca' where code = 'press_banca' and name = 'Press de banca';
-- update public.strength_exercises set name = 'Press militar' where code = 'press_militar' and name = 'Press de hombro';
-- update public.strength_exercises set name = 'Dominada' where code = 'dominada' and name = 'Dominadas';
-- update public.strength_exercises set name = 'Remo con barra' where code = 'remo_barra' and name = 'Remo dorsal';
-- update public.strength_exercises set phases = array['aa','conversion']::text[] where code = 'zancada_caminando';
-- update public.strength_exercises set phases = array['aa','mxs','mantenimiento']::text[] where code in ('press_militar','dominada','remo_barra');
-- update public.strength_exercises set note = null where code = 'zancada_caminando' and note = 'Caminando hacia delante, paso largo y rodilla de atrás casi al suelo.';
-- commit;
