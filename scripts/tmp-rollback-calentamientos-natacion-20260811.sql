-- ROLLBACK de referencia para 20260811180000_map_swim_warmups_and_generate_largo.sql
-- NO SE APLICA AUTOMATICAMENTE. Guardado solo como registro del estado previo,
-- por si hay que deshacer el cambio. Ejecutar manualmente y en orden si hace falta.
--
-- Snapshot tomado 2026-08-11 antes de escribir nada, contra Supabase nlxoxzvtykvjuzbwkubs.

-- ============================================================
-- 1) Re-inserta las 7 piezas sintéticas originales (con su id original,
--    para que las referencias de workout_blocks vuelvan a resolver igual)
-- ============================================================
insert into workout_sessions (id, name, discipline_id, level_id, owner_user_id, notes, total_duration_estimate_s, kind, piece_kind, size_band, historical_uses, level_min, level_max)
values
  ('0d895fab-5200-4011-a03c-8e782219cb92', 'Calentamiento natación 1100m (soltar+técnica+activación Z4)', 1, null, null, 'Semilla Z4 natación (pool warmup). Usado por: Umbral · habilidad · N7 · 25m.', null, 'template', 'warmup', null, null, null, null),
  ('5f69521f-6a16-4ea9-af83-223cfd63f037', 'Calentamiento natación 450m (soltar+técnica+activación Z4)', 1, null, null, 'Semilla Z4 natación (pool warmup). Usado por: Umbral · habilidad · N3 · 25m.', null, 'template', 'warmup', null, null, null, null),
  ('9a83fef5-99d5-46c6-add3-012e32a883fb', 'Calentamiento natación 550m (soltar+técnica+activación Z4)', 1, null, null, 'Semilla Z4 natación (pool warmup). Usado por: Umbral · progresión · N5 · 25m.', null, 'template', 'warmup', null, null, null, null),
  ('0e90c6bc-945e-4baa-b8ff-6170b9924efa', 'Calentamiento natación 650m (soltar+técnica+activación Z4)', 1, null, null, 'Semilla Z4 natación (pool warmup). Usado por: Umbral · progresión · N3 · 25m.', null, 'template', 'warmup', null, null, null, null),
  ('b4c6186e-9aca-46de-a45f-d38c86cfe5aa', 'Calentamiento natación 750m (soltar+técnica+activación Z4)', 1, null, null, 'Semilla Z4 natación (pool warmup). Usado por: Umbral · habilidad · N5 · 25m.', null, 'template', 'warmup', null, null, null, null),
  ('de2c0808-28de-4822-9d75-550b65700394', 'Calentamiento natación 800m (soltar+técnica+activación Z4)', 1, null, null, 'Semilla Z4 natación (pool warmup). Usado por: Umbral · progresión · N5 · 50m.', null, 'template', 'warmup', null, null, null, null),
  ('8bfb113e-51d4-4826-bba6-f1ce07f1998c', 'Calentamiento natación 850m (soltar+técnica+activación Z4)', 1, null, null, 'Semilla Z4 natación (pool warmup). Usado por: Umbral · progresión · N7 · 25m.', null, 'template', 'warmup', null, null, null, null)
on conflict (id) do nothing;

insert into session_segments (id, session_id, position, segment_kind, custom_description, duration_seconds, volume_meters)
values
  ('04757c60-b380-4bef-b43f-fa3f18d2925f', '0d895fab-5200-4011-a03c-8e782219cb92', 1, 'warmup', '300Z1 · 4x50Z2 r=15" · 2x50Z2 r=15" · 4x50Z3 r=10" · 6x(25Z3+25Z4) r=20"', null, 1100),
  ('19eb895f-bc1b-49e1-83bd-0b9f77c02d9c', '5f69521f-6a16-4ea9-af83-223cfd63f037', 1, 'warmup', '200Z1 · 4x25Z2 r=15" · 3x(25Z3+25Z4) r=20"', null, 450),
  ('43ef4782-15ac-484f-9418-eeeb41428c27', '9a83fef5-99d5-46c6-add3-012e32a883fb', 1, 'warmup', '200Z1 · 2x25Z2 r=10" · 2x25Z2 r=10" · 2x(25Z2+25Z3) r=15" · 3x(25Z3+25Z4) r=20"', null, 550),
  ('fc78a66e-7abe-4369-8d6d-a52d07f520c6', '0e90c6bc-945e-4baa-b8ff-6170b9924efa', 1, 'warmup', '200Z1 · 100Z2 · 3x50Z2 r=15" · 4x(25Z3+25Z4) r=20"', null, 650),
  ('6a1b1c9c-3671-4c3f-b9ec-e7c4b093a5dc', 'b4c6186e-9aca-46de-a45f-d38c86cfe5aa', 1, 'warmup', '250Z1 · 4x25Z2 r=20" · 4x(25Z2+25Z3) r=15" · 4x(25Z3+25Z4) r=20"', null, 750),
  ('aeec511d-3c59-415e-a557-f030b8545750', 'de2c0808-28de-4822-9d75-550b65700394', 1, 'warmup', '200Z1 · 4x50Z2 r=15" · 2x(25Z2+25Z3) r=15" · 6x(25Z3+25Z4) r=20"', null, 800),
  ('3b21c469-b4e5-41f7-a699-993fd842026c', '8bfb113e-51d4-4826-bba6-f1ce07f1998c', 1, 'warmup', '300Z1 · 4x50Z2 r=15" · 4x(25Z2+25Z3) r=10" · 3x(25Z3+25Z4) r=20"', null, 850)
on conflict (id) do nothing;

-- ============================================================
-- 2) Devuelve los 20 bloques Z4 a las sintéticas originales
-- ============================================================
update workout_blocks set default_warmup_session_id = '0d895fab-5200-4011-a03c-8e782219cb92'
where id in (614,615,616,617,618,619,620,621,622,623);

update workout_blocks set default_warmup_session_id = '8bfb113e-51d4-4826-bba6-f1ce07f1998c'
where id in (604,605,606,607,608,609,610,611,612,613);

-- ============================================================
-- 3) Vuelve a dejar en NULL los 122 bloques que estaban sin calentamiento
--    (92 del PASO 2 + 30 del PASO 3, todos partían de NULL)
-- ============================================================
update workout_blocks set default_warmup_session_id = null
where id in (
  -- PASO 2 (92)
  524,525,512,526,527,528,529,530,531,532,
  53,54,55,56,57,58,59,60,61,62,
  73,74,75,76,77,78,79,80,81,82,
  135,136,137,138,139,140,141,142,143,144,
  195,196,197,198,199,200,201,202,203,204,
  125,126,127,128,129,130,131,132,133,134,
  205,206,207,208,209,210,211,212,213,214,
  261,262,263,264,265,266,
  255,256,257,258,259,260,
  105,106,107,108,109,110,111,112,113,114,
  -- PASO 3, familias nuevas (30) — Z6·habilidad, Z5·habilidad, Z2·genérico
  115,116,117,118,119,120,121,122,123,124,
  63,64,65,66,67,68,69,70,71,72,
  398,432,441,450,399,468,477,400,495,504
);

-- ============================================================
-- 4) Borra las 3 piezas GENERADAS (1500/2000/3000m) — por nombre, porque su
--    id se generó con gen_random_uuid() y no se conoce de antemano.
--    Solo tiene efecto una vez el paso 3 ya dejó a los bloques sin referenciarlas (arriba).
-- ============================================================
delete from workout_sessions
where discipline_id = 1
  and piece_kind = 'preparation'
  and name like 'Preparación natacion GENERADA · %';
-- cascada a session_segments

-- Tras este rollback, el catálogo natación vuelve exactamente al estado
-- previo a 20260811180000: 142 bloques sin calentamiento, 21 con (20 a las
-- sintéticas 1100m/850m, 1 a "Calentamiento progresivo con drills").
