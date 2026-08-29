-- ============================================================================
-- REVERTIR EL REENGANCHE DE CALENTAMIENTOS DE NATACION
--
-- NO SE APLICA por si solo: es el boton de marcha atras del reparto que se
-- aplico desde /library/reparto el 2026-08-29.
--
-- NO ESTA ESCRITO A MANO. Lo genera
-- `scripts/eval/_reenganche-volcar-y-generar-revertir.ts` a partir del estado
-- que habia ANTES de pulsar el boton, volcado en
-- `scripts/eval/_reenganche-estado-antes.json` (162 filas, los 162 bloques de
-- natacion). Un fichero de marcha atras tecleado es una promesa; este es una
-- copia.
--
-- Va agrupado por pieza y no fila a fila porque antes del reenganche solo
-- colgaban 4 piezas de los 162 bloques: cabe en cinco sentencias.
--
-- NO toca `is_whole_workout`: el barrido tiene su propio revertir
-- (`REVERTIR_NO_APLICADA_barrido_entreno_completo.sql`) y mezclarlos haria
-- que deshacer una cosa deshiciera la otra.
--
-- SIN PREFIJO DE FECHA A PROPOSITO: asi `supabase db push` NO lo recoge.
--   Un fichero que DESHACE lo aplicado, con nombre de migracion, se ejecutaria
--   en el siguiente empuje y borraria el trabajo. Misma convencion que
--   `PROPUESTA_NO_APLICADA_*.sql`. Se corre A MANO y solo si el entrenador lo pide.
-- ============================================================================

begin;

-- 70 bloques -> sin calentamiento
update public.workout_blocks
   set default_warmup_session_id = null
 where id in (63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 395, 396, 397, 398, 399, 400, 401, 402, 403, 431, 432, 433, 440, 441, 442, 449, 450, 451, 467, 468, 469, 476, 477, 478, 494, 495, 496, 503, 504, 505, 604, 605, 606, 607, 608, 609, 610, 611, 612, 613, 614, 615, 616, 617, 618, 619, 620, 621, 622, 623);

-- 40 bloques -> e6d67304-52c9-4cb7-add0-87c57185e7d1
update public.workout_blocks
   set default_warmup_session_id = 'e6d67304-52c9-4cb7-add0-87c57185e7d1'
 where id in (53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144);

-- 22 bloques -> ddf8435b-29d3-4fc3-9ef3-5a116f63f8fe
update public.workout_blocks
   set default_warmup_session_id = 'ddf8435b-29d3-4fc3-9ef3-5a116f63f8fe'
 where id in (125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 255, 256, 257, 258, 259, 260, 261, 262, 263, 264, 265, 266);

-- 20 bloques -> f51e191c-9f29-4039-9196-580a1f4a05dc
update public.workout_blocks
   set default_warmup_session_id = 'f51e191c-9f29-4039-9196-580a1f4a05dc'
 where id in (195, 196, 197, 198, 199, 200, 201, 202, 203, 204, 512, 524, 525, 526, 527, 528, 529, 530, 531, 532);

-- 10 bloques -> 4308a429-2138-4531-93e7-3bda8bcba154
update public.workout_blocks
   set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154'
 where id in (205, 206, 207, 208, 209, 210, 211, 212, 213, 214);

commit;
