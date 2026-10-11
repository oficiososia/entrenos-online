-- ============================================================================
-- ACOTAR LA BANDA POR ARRIBA — reenganchar los calentamientos de natacion que
-- se pasan del techo (2.100 m).
--
-- Decision suya del 2026-08-30, literal: *«Tu banda es una banda: si 1.300 es el
-- suelo, 2.100 es el techo. Los 34 se reenganchan a piezas que quepan, con el
-- mismo criterio que use por abajo.»*
--
-- ── EL RECUENTO, COMPROBADO ANTES DE APLICAR ────────────────────────────────
-- Paginado con `.range()` y contrastado contra `count: exact`
-- (`scripts/eval/_techo-censo.ts`), sobre los 502 bloques:
--   · 80 bloques cuelgan hoy de una pieza POR ENCIMA de su banda;
--   · 40 son de NATACION (piezas de 2.110 a 3.900 m contra [1.300, 2.100]);
--   · 40 son de bici/carrera Z2 (la rampa compartida de 15' contra [0, 600] s)
--     y NO se tocan aqui: su banda Z1-Z2 esta declarada `opcional` en la
--     doctrina y su suelo heredado sigue pendiente de que el lo decida.
-- De los 40 de natacion, **34 no son canonicos** — que es exactamente la cifra
-- que el nombro— y son los que escribe esta migracion. Los 6 canonicos
-- (604, 605, 606, 614, 615, 616) quedan FUERA: escribirlos cambia lo que ve toda
-- la familia y para eso hay una puerta suya
-- (`colgar_piezas_en_bloque_canonico`), no un update a secas.
--
-- ── DE DONDE SALE CADA DESTINO ──────────────────────────────────────────────
-- NO se ha escrito otro criterio: la pieza de destino es la que propone
-- `cargarReparto` -> `proponerReparto`, el MISMO camino que pinta
-- `/library/reparto`, con su desempate ya dentro («gana la forma que MAS
-- REPITE», luego el n.º de series, luego el id) y con el techo ya puesto en
-- `valorarPiezas`. Las 34 piezas de destino caen todas dentro de [1.300, 2.100]:
-- 1.400 / 1.500 / 1.600 / 1.750 / 1.800 / 2.000 m, 16 formas distintas.
--
-- Estado anterior: `scripts/eval/_techo-estado-antes.json` (los 162 de natacion).
-- Revertir:        `REVERTIR_NO_APLICADA_reenganche_por_arriba_natacion.sql`.
--
-- Cada `update` lleva su guarda en el `where`: solo entra si el bloque sigue
-- colgando de la pieza que se midio. Si alguien la cambio entre medias, esa fila
-- se queda fuera en vez de pisarse.
-- ============================================================================

begin;

update public.workout_blocks b
   set default_warmup_session_id = r.destino
  from (values
    (71, '5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'::uuid, 'dcdbd370-e782-44ce-a5d0-51a59fc1ddb4'::uuid),  -- 2110 m -> 1400 m  (Z5/N9)
    (72, '3c9484e9-d0eb-4525-8799-2846f3142f86'::uuid, '1186a868-9492-4254-ba56-83565ce92f89'::uuid),  -- 2200 m -> 1400 m  (Z5/N10)
    (105, '744f7c86-b3c0-4a26-b6da-b1b1617cc507'::uuid, '6fc55761-ae14-4aa7-98de-fef6eea710a8'::uuid),  -- 2200 m -> 1400 m  (Z6/N1)
    (106, 'cd3cb603-51c2-43a6-81f7-755f8056e4d6'::uuid, '510bd620-9f74-40e6-b9c7-7a07ccec02a6'::uuid),  -- 3000 m -> 1600 m  (Z6/N2)
    (111, '5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'::uuid, '9804e48d-9e1f-48fb-b6f5-035c4c0be9b9'::uuid),  -- 2110 m -> 1600 m  (Z6/N7)
    (112, 'a351b67b-19de-4b9f-a5ce-5deb6010e771'::uuid, '353e24d3-5235-49a7-b868-20a79ec2dd13'::uuid),  -- 2800 m -> 1800 m  (Z6/N8)
    (113, '50759224-e5a5-43a0-a93b-93f6b61f740f'::uuid, '6fc55761-ae14-4aa7-98de-fef6eea710a8'::uuid),  -- 3500 m -> 1400 m  (Z6/N9)
    (115, '16cf0f50-d48d-40da-b4c4-3329a458b602'::uuid, 'fefddece-7ecc-471a-af04-1990e493a0df'::uuid),  -- 2400 m -> 2000 m  (Z6/N1)
    (116, '58a31540-f451-4ee9-b931-737ee576b4c4'::uuid, '0aa757ee-1b2d-4685-a4fa-56d76e25df4a'::uuid),  -- 3400 m -> 1600 m  (Z6/N2)
    (121, '3c9484e9-d0eb-4525-8799-2846f3142f86'::uuid, 'ea92e7f3-1bee-42cb-98e0-a41f9fa2893d'::uuid),  -- 2200 m -> 1500 m  (Z6/N7)
    (122, 'a991e36e-9ee1-4ee7-885d-d7c47d06c14b'::uuid, 'db03cbc9-90b1-442b-9a00-8e7a100f8d9a'::uuid),  -- 3000 m -> 1800 m  (Z6/N8)
    (123, '106a8647-a283-4701-ac99-4d67e86e9715'::uuid, 'fefddece-7ecc-471a-af04-1990e493a0df'::uuid),  -- 3900 m -> 2000 m  (Z6/N9)
    (125, 'a351b67b-19de-4b9f-a5ce-5deb6010e771'::uuid, '85b33fff-591c-4bd9-a80a-17b6804fb5c7'::uuid),  -- 2800 m -> 2000 m  (Z6/N1)
    (126, '50759224-e5a5-43a0-a93b-93f6b61f740f'::uuid, '56463fb7-1f31-446b-a86f-5901dd737a68'::uuid),  -- 3500 m -> 1600 m  (Z6/N2)
    (131, '744f7c86-b3c0-4a26-b6da-b1b1617cc507'::uuid, '1299a8db-c260-4227-a3bd-75c0350b8834'::uuid),  -- 2200 m -> 1750 m  (Z6/N7)
    (132, 'cd3cb603-51c2-43a6-81f7-755f8056e4d6'::uuid, 'dcdbd370-e782-44ce-a5d0-51a59fc1ddb4'::uuid),  -- 3000 m -> 1400 m  (Z6/N8)
    (135, 'a991e36e-9ee1-4ee7-885d-d7c47d06c14b'::uuid, 'dace5969-f900-4f2d-8d57-d2bbec9de048'::uuid),  -- 3000 m -> 2000 m  (Z6/N1)
    (136, '106a8647-a283-4701-ac99-4d67e86e9715'::uuid, '7c4996d1-4ba6-414e-bf5a-0a49e4b83cda'::uuid),  -- 3900 m -> 1600 m  (Z6/N2)
    (141, '16cf0f50-d48d-40da-b4c4-3329a458b602'::uuid, '8f6bddf6-da0f-4555-b0e6-70d80ca86df6'::uuid),  -- 2400 m -> 1800 m  (Z6/N7)
    (142, '58a31540-f451-4ee9-b931-737ee576b4c4'::uuid, '1186a868-9492-4254-ba56-83565ce92f89'::uuid),  -- 3400 m -> 1400 m  (Z6/N8)
    (200, '5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'::uuid, '85b33fff-591c-4bd9-a80a-17b6804fb5c7'::uuid),  -- 2110 m -> 2000 m  (Z7/N6)
    (201, '744f7c86-b3c0-4a26-b6da-b1b1617cc507'::uuid, '510bd620-9f74-40e6-b9c7-7a07ccec02a6'::uuid),  -- 2200 m -> 1600 m  (Z7/N7)
    (202, 'a351b67b-19de-4b9f-a5ce-5deb6010e771'::uuid, '56463fb7-1f31-446b-a86f-5901dd737a68'::uuid),  -- 2800 m -> 1600 m  (Z7/N8)
    (203, 'cd3cb603-51c2-43a6-81f7-755f8056e4d6'::uuid, '9804e48d-9e1f-48fb-b6f5-035c4c0be9b9'::uuid),  -- 3000 m -> 1600 m  (Z7/N9)
    (204, '50759224-e5a5-43a0-a93b-93f6b61f740f'::uuid, '1299a8db-c260-4227-a3bd-75c0350b8834'::uuid),  -- 3500 m -> 1750 m  (Z7/N10)
    (210, '3c9484e9-d0eb-4525-8799-2846f3142f86'::uuid, 'dace5969-f900-4f2d-8d57-d2bbec9de048'::uuid),  -- 2200 m -> 2000 m  (Z7/N6)
    (211, '16cf0f50-d48d-40da-b4c4-3329a458b602'::uuid, '0aa757ee-1b2d-4685-a4fa-56d76e25df4a'::uuid),  -- 2400 m -> 1600 m  (Z7/N7)
    (212, 'a991e36e-9ee1-4ee7-885d-d7c47d06c14b'::uuid, '7c4996d1-4ba6-414e-bf5a-0a49e4b83cda'::uuid),  -- 3000 m -> 1600 m  (Z7/N8)
    (213, '58a31540-f451-4ee9-b931-737ee576b4c4'::uuid, 'ea92e7f3-1bee-42cb-98e0-a41f9fa2893d'::uuid),  -- 3400 m -> 1500 m  (Z7/N9)
    (214, '106a8647-a283-4701-ac99-4d67e86e9715'::uuid, '8f6bddf6-da0f-4555-b0e6-70d80ca86df6'::uuid),  -- 3900 m -> 1800 m  (Z7/N10)
    (529, '5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'::uuid, '510bd620-9f74-40e6-b9c7-7a07ccec02a6'::uuid),  -- 2110 m -> 1600 m  (Z3/N7)
    (530, '3c9484e9-d0eb-4525-8799-2846f3142f86'::uuid, '0aa757ee-1b2d-4685-a4fa-56d76e25df4a'::uuid),  -- 2200 m -> 1600 m  (Z3/N8)
    (531, '744f7c86-b3c0-4a26-b6da-b1b1617cc507'::uuid, '56463fb7-1f31-446b-a86f-5901dd737a68'::uuid),  -- 2200 m -> 1600 m  (Z3/N9)
    (532, '16cf0f50-d48d-40da-b4c4-3329a458b602'::uuid, '7c4996d1-4ba6-414e-bf5a-0a49e4b83cda'::uuid)   -- 2400 m -> 1600 m  (Z3/N10)
) as r(block_id, origen, destino)
 where b.id = r.block_id
   and b.default_warmup_session_id = r.origen   -- guarda: si ya la cambiaron, no se pisa
   and b.owner_user_id is not null              -- los canonicos NO entran aqui
   and b.is_whole_workout = false;              -- ni los que son el entreno completo

commit;
