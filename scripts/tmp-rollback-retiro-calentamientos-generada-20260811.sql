-- ROLLBACK de referencia para
-- 20260811210000_retire_swim_warmup_generada_pieces.sql
-- NO SE APLICA AUTOMÁTICAMENTE. Guardado solo como registro del estado
-- previo, por si hace falta deshacer la retirada. Ejecutar manualmente y en
-- orden si hace falta.
--
-- Snapshot tomado 2026-08-11 antes de aplicar la retirada, contra Supabase
-- nlxoxzvtykvjuzbwkubs. NO confundir con
-- scripts/tmp-rollback-calentamientos-natacion-20260811.sql (ese deshace TODA
-- la migración 20260811180000, incluidos los 92 bloques mapeados a piezas
-- reales; este SOLO deshace la retirada quirúrgica de las 3 GENERADA).

-- ============================================================
-- 1) Re-inserta las 3 piezas GENERADA originales (con su id original, para
--    que las referencias de workout_blocks vuelvan a resolver igual)
-- ============================================================
do $$
declare
  v_disc_natacion smallint := (select id from disciplines where code = 'natacion');
  v_nota text := 'GENERADO 2026-08-11 -- NO es un literal historico del entrenador. '
    || 'Escalado directo de "Preparacion natacion . 1000 variando entre pies y tecnica nado Z1." '
    || '(real, escrita 2 veces en 25-26): misma forma exacta (tramo continuo variando pies/tecnica '
    || 'a Z1, sin reps ni material), solo cambia el volumen re-declarado. Cubre el hueco de bandas '
    || 'grandes -- el prep real mas largo escrito en toda 25-26 es ~1200m, y estas familias piden '
    || '1500-3075m. Ver engram entrenos-online, topic_key calentamientos/regla-mapeo-y-siembra.';
begin
  insert into workout_sessions (id, name, discipline_id, kind, piece_kind, size_band, total_duration_estimate_s, historical_uses, notes)
  values
    ('9e781677-295c-4951-a811-9a0cea1227c0', 'Preparación natacion GENERADA · 1500 variando entre pies y tecnica nado Z1.', v_disc_natacion, 'template', 'preparation', 'largo', null, null, v_nota),
    ('3bc75201-bed9-482b-a086-29ada51cddb3', 'Preparación natacion GENERADA · 2000 variando entre pies y tecnica nado Z1.', v_disc_natacion, 'template', 'preparation', 'largo', null, null, v_nota),
    ('08ea4601-27f1-41d4-91de-e728fc58b452', 'Preparación natacion GENERADA · 3000 variando entre pies y tecnica nado Z1.', v_disc_natacion, 'template', 'preparation', 'largo', null, null, v_nota)
  on conflict (id) do nothing;

  insert into session_segments (session_id, position, segment_kind, custom_description, duration_seconds, volume_meters)
  values
    ('9e781677-295c-4951-a811-9a0cea1227c0', 1, 'warmup', '1500 variando entre pies y tecnica nado Z1.', null, 1500),
    ('3bc75201-bed9-482b-a086-29ada51cddb3', 1, 'warmup', '2000 variando entre pies y tecnica nado Z1.', null, 2000),
    ('08ea4601-27f1-41d4-91de-e728fc58b452', 1, 'warmup', '3000 variando entre pies y tecnica nado Z1.', null, 3000);
end $$;

-- ============================================================
-- 2) Reengancha los 50 bloques a sus piezas GENERADA originales
-- ============================================================

-- GENERADA 1500m (30 bloques: Z6·habilidad huérfana + las 2 familias Z4 que
-- venían de las sintéticas 1100m/850m)
update workout_blocks set default_warmup_session_id = '9e781677-295c-4951-a811-9a0cea1227c0'
where id in (
  115,116,117,118,119,120,121,122,123,124,
  604,605,606,607,608,609,610,611,612,613,
  614,615,616,617,618,619,620,621,622,623
);

-- GENERADA 2000m (10 bloques: Z5·habilidad)
update workout_blocks set default_warmup_session_id = '3bc75201-bed9-482b-a086-29ada51cddb3'
where id in (63,64,65,66,67,68,69,70,71,72);

-- GENERADA 3000m (10 bloques: Z2·genérico)
update workout_blocks set default_warmup_session_id = '08ea4601-27f1-41d4-91de-e728fc58b452'
where id in (398,399,400,432,441,450,468,477,495,504);

-- Tras este rollback, el catálogo natación vuelve exactamente al estado
-- previo a 20260811210000: 143 bloques con calentamiento / 20 sin, de los
-- 163 bloques de natación totales.
