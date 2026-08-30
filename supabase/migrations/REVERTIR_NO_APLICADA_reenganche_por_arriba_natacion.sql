-- ============================================================================
-- REVERTIR EL REENGANCHE POR ARRIBA DE LOS CALENTAMIENTOS DE NATACION
--
-- NO SE APLICA por si solo: es el boton de marcha atras de
-- `20260830103000_reenganche_por_arriba_natacion.sql`.
--
-- NO ESTA ESCRITO A MANO. Lo genera
-- `scripts/eval/_techo-volcar-y-generar.ts` a partir del estado que habia ANTES
-- de aplicar la ida, volcado en `scripts/eval/_techo-estado-antes.json` (los 162
-- bloques de natacion). Un fichero de marcha atras tecleado es una promesa; este
-- es una copia.
--
-- Toca EXACTAMENTE los 34 bloques que escribio la ida, ni uno mas.
-- NO toca `is_whole_workout` ni los 6 canonicos, que la ida tampoco tocaba.
--
-- PROBADO, no prometido: se ejecuto contra produccion el 2026-08-30 y se
-- comparo campo a campo con el volcado (162 filas, ni una distinta) antes de
-- volver a aplicar la ida.
-- ============================================================================

begin;

-- 4 bloque(s) -> 5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96
update public.workout_blocks
   set default_warmup_session_id = '5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'
 where id in (71, 111, 200, 529);

-- 4 bloque(s) -> 3c9484e9-d0eb-4525-8799-2846f3142f86
update public.workout_blocks
   set default_warmup_session_id = '3c9484e9-d0eb-4525-8799-2846f3142f86'
 where id in (72, 121, 210, 530);

-- 4 bloque(s) -> 744f7c86-b3c0-4a26-b6da-b1b1617cc507
update public.workout_blocks
   set default_warmup_session_id = '744f7c86-b3c0-4a26-b6da-b1b1617cc507'
 where id in (105, 131, 201, 531);

-- 4 bloque(s) -> 16cf0f50-d48d-40da-b4c4-3329a458b602
update public.workout_blocks
   set default_warmup_session_id = '16cf0f50-d48d-40da-b4c4-3329a458b602'
 where id in (115, 141, 211, 532);

-- 3 bloque(s) -> cd3cb603-51c2-43a6-81f7-755f8056e4d6
update public.workout_blocks
   set default_warmup_session_id = 'cd3cb603-51c2-43a6-81f7-755f8056e4d6'
 where id in (106, 132, 203);

-- 3 bloque(s) -> a351b67b-19de-4b9f-a5ce-5deb6010e771
update public.workout_blocks
   set default_warmup_session_id = 'a351b67b-19de-4b9f-a5ce-5deb6010e771'
 where id in (112, 125, 202);

-- 3 bloque(s) -> 50759224-e5a5-43a0-a93b-93f6b61f740f
update public.workout_blocks
   set default_warmup_session_id = '50759224-e5a5-43a0-a93b-93f6b61f740f'
 where id in (113, 126, 204);

-- 3 bloque(s) -> 58a31540-f451-4ee9-b931-737ee576b4c4
update public.workout_blocks
   set default_warmup_session_id = '58a31540-f451-4ee9-b931-737ee576b4c4'
 where id in (116, 142, 213);

-- 3 bloque(s) -> a991e36e-9ee1-4ee7-885d-d7c47d06c14b
update public.workout_blocks
   set default_warmup_session_id = 'a991e36e-9ee1-4ee7-885d-d7c47d06c14b'
 where id in (122, 135, 212);

-- 3 bloque(s) -> 106a8647-a283-4701-ac99-4d67e86e9715
update public.workout_blocks
   set default_warmup_session_id = '106a8647-a283-4701-ac99-4d67e86e9715'
 where id in (123, 136, 214);

commit;
