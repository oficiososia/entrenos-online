-- Retirada quirúrgica de las 3 piezas "GENERADA" de calentamiento de
-- natación (decisión explícita del coach, 2026-08-11).
--
-- Las 3 piezas insertadas en el PASO 3 de
-- 20260811180000_map_swim_warmups_and_generate_largo.sql ("Preparación
-- natacion GENERADA · 1500/2000/3000 variando entre pies y tecnica nado Z1")
-- son un ÚNICO tramo continuo estirado — y medidas contra su catálogo real,
-- ESA NO ES SU FORMA. Cuando el entrenador necesita un calentamiento grande
-- (1500-3075m), su patrón real es AÑADIR SERIES distintas, no alargar una
-- sola serie de técnica a Z1: la sesión real de natación del 23-12-2025
-- ("4x150/10" 50Z1-25 DESC-50Z1-25ESP / 800/20" AL PA Z1 / 2x200
-- 5CLPROG-5CLZ1 / 4x50 PROG 1-4", 2000m) descompone en CUATRO piezas
-- distintas que YA existen en el catálogo por separado (3 'preparation' +
-- 1 'activation', las 4 con historical_uses=3 — ver engram entrenos-online,
-- topic_key `calentamientos/bloque-con-series-dentro`, sección de las 18
-- piezas de activación). Las 3 GENERADA nunca fueron un literal suyo
-- (sufijo GENERADA y sin historical_uses a propósito, ver la migración
-- origen) y el entrenador ha decidido retirarlas ya, en vez de esperar al
-- diseño del calentamiento compuesto (bloque con series dentro, doctrina
-- dictada el mismo día, mismo topic_key).
--
-- ALCANCE QUIRÚRGICO — SOLO estas 3 piezas y los ~50 bloques que apuntan a
-- ellas. NO TOCA los 92 bloques que esa misma migración mapeó en su PASO 2 a
-- piezas REALES del entrenador (p.ej. "4x200/15\" 50Z2-150Z1. saltando
-- estimulo", "4x100/10\". 75Z1-25DESC", "1000 variando entre pies y tecnica
-- nado Z1.") — esos siguen sirviendo bien y no se rozan.
--
-- Efecto: 50 bloques de natación (Z6·habilidad + las 2 familias Z4 que se
-- habían reenganchado a la generada de 1500m + Z5·habilidad + Z2·genérico)
-- vuelven a `default_warmup_session_id = NULL`. Sin calentamiento propuesto
-- hasta que exista una forma compuesta real que ofrecerles — mejor eso que
-- una pieza que finge ser suya y no lo es.
--
-- Reversible: scripts/tmp-rollback-retiro-calentamientos-generada-20260811.sql (archivo 2026-10-11-scripts-versionados)
-- (snapshot completo tomado antes de aplicar esta migración: recrea las 3
-- piezas con su id/contenido original y reengancha los 50 bloques).

do $$
declare
  v_ids uuid[] := array[
    '9e781677-295c-4951-a811-9a0cea1227c0', -- GENERADA 1500m
    '3bc75201-bed9-482b-a086-29ada51cddb3', -- GENERADA 2000m
    '08ea4601-27f1-41d4-91de-e728fc58b452'  -- GENERADA 3000m
  ];
  v_confirmadas int;
  v_bloques_antes int;
begin
  -- Guardia 1: confirma que los 3 ids son EXACTAMENTE las 3 piezas GENERADA
  -- esperadas (por id + piece_kind + banda + nombre) — si algo cambió desde
  -- el análisis previo, abortar en vez de borrar a ciegas.
  select count(*) into v_confirmadas
  from workout_sessions
  where id = any(v_ids)
    and piece_kind = 'preparation'
    and size_band = 'largo'
    and name like 'Preparación natacion GENERADA · %';
  if v_confirmadas <> 3 then
    raise exception 'Abortado: se esperaban 3 piezas GENERADA por id+nombre+banda, se encontraron %', v_confirmadas;
  end if;

  -- Guardia 2: confirma el nº de bloques enganchados ANTES de tocar nada
  -- (medido en el análisis: 30+10+10 = 50).
  select count(*) into v_bloques_antes
  from workout_blocks where default_warmup_session_id = any(v_ids);
  if v_bloques_antes <> 50 then
    raise exception 'Abortado: se esperaban 50 bloques enganchados a las 3 GENERADA, se encontraron %', v_bloques_antes;
  end if;

  -- PASO 1 — desenganchar los bloques (vuelven a NULL, no a otra pieza:
  -- todavía no existe una forma compuesta real que ofrecerles).
  update workout_blocks
  set default_warmup_session_id = null
  where default_warmup_session_id = any(v_ids);

  -- PASO 2 — borrar las 3 piezas GENERADA (cascada a session_segments vía
  -- session_segments_session_id_fkey ON DELETE CASCADE; ningún otro sitio
  -- las referenciaba — verificado: default_cooldown_session_id y los
  -- overrides/session_id de workout_assignments dieron 0 en los 4 casos).
  delete from workout_sessions where id = any(v_ids);
end $$;
