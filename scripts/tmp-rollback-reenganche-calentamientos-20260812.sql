-- ROLLBACK del reenganche de los 92 bloques de natación a los calentamientos
-- ENTEROS (migración 20260812200000_reattach_swim_blocks_to_whole_warmups.sql).
--
-- SNAPSHOT REAL tomado de producción (nlxoxzvtykvjuzbwkubs) el 2026-08-12,
-- ANTES de aplicar nada: los 92 `workout_blocks.default_warmup_session_id` con
-- su valor previo, uno a uno, con la zona, el nivel y los metros que servía la
-- pieza vieja anotados al lado.
--
-- Estado previo — los 92 apuntaban a TRES piezas de UNA sola serie (restos del
-- troceado), sembradas por 20260806100000 y mapeadas por 20260811180000:
--   961a40aa-79ec-41a2-9e6a-fa24b3ab45a0  "4x200/15\" 50Z2-150Z1. saltando estimulo"   800 m  (50 bloques)
--   4308a429-2138-4531-93e7-3bda8bcba154  "4x100/10\". 75Z1-25DESC"                    400 m  (32 bloques)
--   5d50921c-462b-44bf-9610-e3327a05f3c6  "1000 variando entre pies y tecnica nado Z1." 1000 m (10 bloques)
--
-- Ejecutar ENTERO para volver exactamente al estado previo. No borra ni crea
-- piezas: la migración de reenganche solo hace UPDATE sobre estos 92 bloques,
-- así que deshacer los UPDATE es deshacerlo todo. Las 46 piezas recompuestas
-- (20260812190000) se quedan donde están — no son de este cambio.

begin;

-- ── Z3 · desarrollo_activar (10) — hoy 800 m ─────────────────────────────────
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 524; -- Z3 · N1 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 525; -- Z3 · N2 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 512; -- Z3 · N3 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 526; -- Z3 · N4 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 527; -- Z3 · N5 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 528; -- Z3 · N6 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 529; -- Z3 · N7 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 530; -- Z3 · N8 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 531; -- Z3 · N9 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 532; -- Z3 · N10 · hoy 800 m

-- ── Z5 · familia 11ef9279 (10) — hoy 800 m ───────────────────────────────────
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 73; -- Z5 · N1 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 74; -- Z5 · N2 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 75; -- Z5 · N3 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 76; -- Z5 · N4 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 77; -- Z5 · N5 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 78; -- Z5 · N6 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 79; -- Z5 · N7 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 80; -- Z5 · N8 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 81; -- Z5 · N9 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 82; -- Z5 · N10 · hoy 800 m

-- ── Z5 · familia 48deccb7 (10) — hoy 800 m ───────────────────────────────────
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 53; -- Z5 · N1 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 54; -- Z5 · N2 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 55; -- Z5 · N3 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 56; -- Z5 · N4 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 57; -- Z5 · N5 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 58; -- Z5 · N6 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 59; -- Z5 · N7 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 60; -- Z5 · N8 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 61; -- Z5 · N9 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 62; -- Z5 · N10 · hoy 800 m

-- ── Z6 · mantenimiento, familia 259a146a (10) — hoy 800 m ────────────────────
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 135; -- Z6 · N1 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 136; -- Z6 · N2 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 137; -- Z6 · N3 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 138; -- Z6 · N4 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 139; -- Z6 · N5 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 140; -- Z6 · N6 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 141; -- Z6 · N7 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 142; -- Z6 · N8 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 143; -- Z6 · N9 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 144; -- Z6 · N10 · hoy 800 m

-- ── Z6 · activar, familia 63f0567e (10) — hoy 1000 m ─────────────────────────
update workout_blocks set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6' where id = 105; -- Z6 · N1 · hoy 1000 m
update workout_blocks set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6' where id = 106; -- Z6 · N2 · hoy 1000 m
update workout_blocks set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6' where id = 107; -- Z6 · N3 · hoy 1000 m
update workout_blocks set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6' where id = 108; -- Z6 · N4 · hoy 1000 m
update workout_blocks set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6' where id = 109; -- Z6 · N5 · hoy 1000 m
update workout_blocks set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6' where id = 110; -- Z6 · N6 · hoy 1000 m
update workout_blocks set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6' where id = 111; -- Z6 · N7 · hoy 1000 m
update workout_blocks set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6' where id = 112; -- Z6 · N8 · hoy 1000 m
update workout_blocks set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6' where id = 113; -- Z6 · N9 · hoy 1000 m
update workout_blocks set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6' where id = 114; -- Z6 · N10 · hoy 1000 m

-- ── Z6 · progresión, familia e5054769 (10) — hoy 400 m ───────────────────────
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 125; -- Z6 · N1 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 126; -- Z6 · N2 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 127; -- Z6 · N3 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 128; -- Z6 · N4 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 129; -- Z6 · N5 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 130; -- Z6 · N6 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 131; -- Z6 · N7 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 132; -- Z6 · N8 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 133; -- Z6 · N9 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 134; -- Z6 · N10 · hoy 400 m

-- ── Z7 · mantenimiento, familia 59cb2428 (10) — hoy 400 m ────────────────────
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 205; -- Z7 · N1 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 206; -- Z7 · N2 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 207; -- Z7 · N3 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 208; -- Z7 · N4 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 209; -- Z7 · N5 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 210; -- Z7 · N6 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 211; -- Z7 · N7 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 212; -- Z7 · N8 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 213; -- Z7 · N9 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 214; -- Z7 · N10 · hoy 400 m

-- ── Z7 · genérico, familia a9b5af58 (10) — hoy 800 m ─────────────────────────
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 195; -- Z7 · N1 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 196; -- Z7 · N2 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 197; -- Z7 · N3 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 198; -- Z7 · N4 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 199; -- Z7 · N5 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 200; -- Z7 · N6 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 201; -- Z7 · N7 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 202; -- Z7 · N8 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 203; -- Z7 · N9 · hoy 800 m
update workout_blocks set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0' where id = 204; -- Z7 · N10 · hoy 800 m

-- ── Z8 · mantenimiento, familia 1bd2b274 (6) — hoy 400 m ─────────────────────
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 255; -- Z8 · N5 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 256; -- Z8 · N6 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 257; -- Z8 · N7 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 258; -- Z8 · N8 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 259; -- Z8 · N9 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 260; -- Z8 · N10 · hoy 400 m

-- ── Z8 · genérico, sin family_id (6) — hoy 400 m ─────────────────────────────
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 261; -- Z8 · N5 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 262; -- Z8 · N6 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 263; -- Z8 · N7 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 264; -- Z8 · N8 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 265; -- Z8 · N9 · hoy 400 m
update workout_blocks set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154' where id = 266; -- Z8 · N10 · hoy 400 m

-- Comprobación: los 92 vuelven a las 3 piezas de una serie, 50/32/10.
do $$
declare v50 int; v32 int; v10 int;
begin
  select count(*) into v50 from workout_blocks where default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0';
  select count(*) into v32 from workout_blocks where default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154';
  select count(*) into v10 from workout_blocks where default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6';
  if v50 <> 50 or v32 <> 32 or v10 <> 10 then
    raise exception 'Rollback incompleto: 961a40aa=% (esperado 50), 4308a429=% (32), 5d50921c=% (10)', v50, v32, v10;
  end if;
end $$;

commit;
