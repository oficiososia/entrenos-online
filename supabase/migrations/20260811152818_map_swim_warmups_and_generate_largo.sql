-- Fase 2 (generar) + Fase 3 (mapear) de calentamientos de natación — aprobado
-- por el coach 2026-08-11 sobre la propuesta presentada (engram
-- entrenos-online, topic_key `calentamientos/regla-mapeo-y-siembra`).
--
-- REGLA APROBADA (derivada de datos, no de doctrina): el eje es el TAMAÑO del
-- propio bloque, no la zona del principal — medido, r=0.097 entre tamaño de
-- preparación real y volumen de la sesión que la seguía (83 segmentos,
-- temporada 25-26). La zona solo decide el binario Z1=sin calentamiento /
-- Z2+=con preparación. Activación queda fuera de esta siembra: nunca aparece
-- sola en el histórico (18/18 sesiones con activación también tienen
-- preparación) y `workout_blocks` solo tiene un hueco
-- (`default_warmup_session_id`) para las dos cosas.
--
-- Orden de ejecución, de más seguro a más delicado (pedido explícito del coach):
--   1. Borra las 5 sintéticas de `scripts/eval/seed-z4-swim-decomposed.ts` (archivo 2026-10-11-scripts-versionados)
--      que no tienen ningún bloque enganchado.
--   2. Mapea 92 bloques (10 familias zona×objetivo) a piezas REALES ya
--      sembradas por `20260806100000_seed_piezas_calentamiento_2526.sql`,
--      por banda de tamaño (400/600/800/1000m — su firma medida, nunca
--      promediada a un valor intermedio).
--   3. Genera 3 piezas nuevas de banda 'largo' ESCALANDO (nunca inventando
--      estructura) la única preparación real por encima de 900m que existe:
--      "Preparación natacion · 1000 variando entre pies y tecnica nado Z1."
--      (real, escrita 2 veces en 25-26). Mismo texto exacto, solo cambia el
--      número declarado — 1500/2000/3000m. Es el hueco real: 5 familias
--      piden 1.350-3.075m y el prep más largo que el entrenador escribió en
--      toda la temporada son ~1.200m. Nombradas con el sufijo "GENERADA" y
--      SIN `historical_uses` a propósito, para que nunca se confundan con
--      una pieza literal suya en el desplegable — el problema exacto que
--      tenían las 7 sintéticas que este script retira (mismo badge, mismo
--      nombre sin marca, mezcladas con las reales).
--   4. Reengancha los 20 bloques de las familias Z4·habilidad y
--      Z4·progresión (hoy con las sintéticas de 1100m/850m) a la pieza
--      generada de 1500m, y SOLO ENTONCES borra esas 2 sintéticas — nunca al
--      revés, para que no exista un instante con esos 20 bloques sin
--      calentamiento.
--
-- Z7 (20 bloques) incluido por decisión explícita del coach pese a no tener
-- ni una sola sesión real como zona de un principal en dos temporadas — se
-- trata igual que cualquier otra zona Z2+, con la misma regla de tamaño.
--
-- NO toca: la 8ª pieza "Calentamiento progresivo con drills" (id
-- 6d918005-6129-440c-a8ca-fdf2435e42de, 1 bloque enganchado, no coincide con
-- el patrón de las 7) ni el bloque Z4·genérico·N10 (id 634) que la usa.
--
-- Reversible: `scripts/tmp-rollback-calentamientos-natacion-20260811.sql` (archivo 2026-10-11-scripts-versionados)
-- (no aplicado, snapshot completo del estado previo para deshacer a mano).

-- ============================================================
-- PASO 1 — borrar las 5 sintéticas sin bloques enganchados
-- ============================================================
do $$
declare
  v_enganchados int;
begin
  select count(*) into v_enganchados
  from workout_blocks
  where default_warmup_session_id in (
    '5f69521f-6a16-4ea9-af83-223cfd63f037', -- 450m
    '9a83fef5-99d5-46c6-add3-012e32a883fb', -- 550m
    '0e90c6bc-945e-4baa-b8ff-6170b9924efa', -- 650m
    'b4c6186e-9aca-46de-a45f-d38c86cfe5aa', -- 750m
    'de2c0808-28de-4822-9d75-550b65700394'  -- 800m
  );
  if v_enganchados > 0 then
    raise exception 'Abortado: % bloque(s) enganchado(s) a una sintetica que se creia huerfana', v_enganchados;
  end if;
end $$;

delete from workout_sessions
where id in (
  '5f69521f-6a16-4ea9-af83-223cfd63f037',
  '9a83fef5-99d5-46c6-add3-012e32a883fb',
  '0e90c6bc-945e-4baa-b8ff-6170b9924efa',
  'b4c6186e-9aca-46de-a45f-d38c86cfe5aa',
  'de2c0808-28de-4822-9d75-550b65700394'
);
-- cascada a session_segments via session_segments_session_id_fkey ON DELETE CASCADE

-- ============================================================
-- PASO 2 — mapear 92 bloques a piezas reales YA existentes
-- ============================================================

-- -> "4x200/15" 50Z2-150Z1. saltando estimulo" (800m, escrita 5x en 25-26)
-- Z3·activar, Z5·activar, Z5·mantenimiento, Z6·mantenimiento, Z7·genérico (50 bloques)
update workout_blocks
set default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0'
where id in (
  524,525,512,526,527,528,529,530,531,532,
  53,54,55,56,57,58,59,60,61,62,
  73,74,75,76,77,78,79,80,81,82,
  135,136,137,138,139,140,141,142,143,144,
  195,196,197,198,199,200,201,202,203,204
);

-- -> "4x100/10". 75Z1-25DESC" (400m, escrita 5x en 25-26)
-- Z6·progresión, Z7·mantenimiento, Z8·mantenimiento, Z8·genérico (32 bloques)
update workout_blocks
set default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154'
where id in (
  125,126,127,128,129,130,131,132,133,134,
  205,206,207,208,209,210,211,212,213,214,
  261,262,263,264,265,266,
  255,256,257,258,259,260
);

-- -> "1000 variando entre pies y tecnica nado Z1." (1000m, escrita 2x en 25-26)
-- Z6·activar (10 bloques)
update workout_blocks
set default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6'
where id in (105,106,107,108,109,110,111,112,113,114);

-- ============================================================
-- PASO 3 — generar 3 piezas 'largo' y mapear las 3 familias sin cobertura
-- real + las 2 sustituciones Z4 (que se completan aquí, y se limpian en el
-- PASO 4)
-- ============================================================
do $$
declare
  v_gen_1500 uuid;
  v_gen_2000 uuid;
  v_gen_3000 uuid;
  v_disc_natacion smallint := (select id from disciplines where code = 'natacion');
  v_nota text := 'GENERADO 2026-08-11 -- NO es un literal historico del entrenador. '
    || 'Escalado directo de "Preparacion natacion . 1000 variando entre pies y tecnica nado Z1." '
    || '(real, escrita 2 veces en 25-26): misma forma exacta (tramo continuo variando pies/tecnica '
    || 'a Z1, sin reps ni material), solo cambia el volumen re-declarado. Cubre el hueco de bandas '
    || 'grandes -- el prep real mas largo escrito en toda 25-26 es ~1200m, y estas familias piden '
    || '1500-3075m. Ver engram entrenos-online, topic_key calentamientos/regla-mapeo-y-siembra.';
begin
  insert into workout_sessions (id, name, discipline_id, kind, piece_kind, size_band, total_duration_estimate_s, historical_uses, notes)
  values (gen_random_uuid(), 'Preparación natacion GENERADA · 1500 variando entre pies y tecnica nado Z1.',
          v_disc_natacion, 'template', 'preparation', 'largo', null, null, v_nota)
  returning id into v_gen_1500;
  insert into session_segments (session_id, position, segment_kind, custom_description, duration_seconds, volume_meters)
  values (v_gen_1500, 1, 'warmup', '1500 variando entre pies y tecnica nado Z1.', null, 1500);

  insert into workout_sessions (id, name, discipline_id, kind, piece_kind, size_band, total_duration_estimate_s, historical_uses, notes)
  values (gen_random_uuid(), 'Preparación natacion GENERADA · 2000 variando entre pies y tecnica nado Z1.',
          v_disc_natacion, 'template', 'preparation', 'largo', null, null, v_nota)
  returning id into v_gen_2000;
  insert into session_segments (session_id, position, segment_kind, custom_description, duration_seconds, volume_meters)
  values (v_gen_2000, 1, 'warmup', '2000 variando entre pies y tecnica nado Z1.', null, 2000);

  insert into workout_sessions (id, name, discipline_id, kind, piece_kind, size_band, total_duration_estimate_s, historical_uses, notes)
  values (gen_random_uuid(), 'Preparación natacion GENERADA · 3000 variando entre pies y tecnica nado Z1.',
          v_disc_natacion, 'template', 'preparation', 'largo', null, null, v_nota)
  returning id into v_gen_3000;
  insert into session_segments (session_id, position, segment_kind, custom_description, duration_seconds, volume_meters)
  values (v_gen_3000, 1, 'warmup', '3000 variando entre pies y tecnica nado Z1.', null, 3000);

  -- Z6·habilidad (huérfana, sin family_id) + las 2 familias Z4 que hoy usan
  -- las sintéticas de 1100m/850m (repVol ~1350m cada una) -- 30 bloques
  update workout_blocks set default_warmup_session_id = v_gen_1500
  where id in (
    115,116,117,118,119,120,121,122,123,124,
    614,615,616,617,618,619,620,621,622,623,
    604,605,606,607,608,609,610,611,612,613
  );

  -- Z5·habilidad (repVol 2001m) -- 10 bloques
  update workout_blocks set default_warmup_session_id = v_gen_2000
  where id in (63,64,65,66,67,68,69,70,71,72);

  -- Z2·genérico (repVol 3075m) -- 10 bloques
  update workout_blocks set default_warmup_session_id = v_gen_3000
  where id in (398,432,441,450,399,468,477,400,495,504);
end $$;

-- ============================================================
-- PASO 4 — con los 20 bloques Z4 ya reenganchados a la pieza generada de
-- 1500m en el PASO 3, ahora sí borrar las 2 sintéticas de 1100m/850m
-- (guardia: aborta si queda alguna referencia viva)
-- ============================================================
do $$
declare
  v_enganchados int;
begin
  select count(*) into v_enganchados
  from workout_blocks
  where default_warmup_session_id in (
    '0d895fab-5200-4011-a03c-8e782219cb92', -- 1100m
    '8bfb113e-51d4-4826-bba6-f1ce07f1998c'  -- 850m
  );
  if v_enganchados > 0 then
    raise exception 'Abortado: todavia quedan % bloque(s) enganchados a las sinteticas 1100m/850m', v_enganchados;
  end if;
end $$;

delete from workout_sessions
where id in (
  '0d895fab-5200-4011-a03c-8e782219cb92',
  '8bfb113e-51d4-4826-bba6-f1ce07f1998c'
);
