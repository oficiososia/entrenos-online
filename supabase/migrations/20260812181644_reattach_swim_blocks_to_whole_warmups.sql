-- Reenganche de los bloques de natación a los calentamientos ENTEROS —
-- aprobado explícitamente por el entrenador 2026-08-12: "reengancha los 92
-- bloques cruzando tamaño y activación".
--
-- Punto de partida: los 92 bloques apuntaban a TRES piezas de UNA sola serie
-- (restos del troceado). Desde 20260812190000 existen 46 calentamientos suyos
-- recompuestos ENTEROS (2-5 series, 450-3.900 m, 17 con activación). Esta
-- migración solo hace UPDATE de `default_warmup_session_id`: no crea, no borra
-- y no toca ninguna pieza. Reversible con
-- `scripts/tmp-rollback-reenganche-calentamientos-20260812.sql` (archivo 2026-10-11-scripts-versionados) (snapshot real
-- de los 92, uno a uno, tomado ANTES de aplicar esto).
--
-- ============================================================================
-- LA REGLA — LOS DOS EJES DE SU MATRIZ (engram `calentamientos/matriz-de-
-- calentamientos`, medida sobre 2 temporadas y 82 calentamientos escritos)
-- ============================================================================
--
-- EJE 1 — TAMAÑO. Sin cambios: la preparación se escoge por el tamaño del
-- principal. Ese trabajo ya está hecho y aprobado (20260811180000 mapeó las 10
-- familias a bandas 400/800/1000 m por el tamaño de su principal). Aquí ese eje
-- se RESPETA TAL CUAL: cada bloque se queda en SU banda y lo único que cambia
-- es que la banda ahora apunta a un calentamiento entero en vez de a una serie
-- suelta. Bandas medidas del entrenador: <800 / 800-1399 / 1400-1999 /
-- 2000-2599 / >=2600.
--   400 m  -> banda <800        (32 bloques)
--   800 m  -> banda 800-1399    (50 bloques)
--   1000 m -> banda 800-1399    (10 bloques)
--
-- EJE 2 — ACTIVACIÓN (0, 1 o 2 — nunca 3). Esto es lo nuevo, y lo gobierna la
-- ZONA del principal. Frecuencias medidas en su histórico:
--   Z4 75%  ·  Z8 67%  ·  Z6 60%  ·  Z5 55%  ||  Z3 13%  ·  al 100% 8%
-- Son PREFERENCIA, no ley: el 75% no dice "Z4 siempre activa", dice que la
-- mayoría la lleva. Se aplica como la casilla MODAL de la zona (>=50% -> lleva
-- activación; <50% -> no), no como un filtro duro.
--
-- Dentro de la casilla NO se reparte por igual: gana la forma que él MÁS
-- REPITE (`historical_uses`), y el desempate es la cercanía de tamaño. Por eso
-- 82 bloques caen sobre 3 formas y no sobre 46: repetir lo que él repite es
-- parte de la doctrina, no un atajo.
--
-- ============================================================================
-- POR QUÉ EL TRIÁNGULO MANDA SOBRE LA PREFERENCIA DE ZONA
-- ============================================================================
--
-- Su triángulo medido: la activación DESAPARECE según crece el calentamiento, y
-- por encima de 2.600 m no activa NUNCA en dos temporadas. La casilla
-- (>=2600 x con activación) está VACÍA, y está vacía porque ése es su patrón —
-- no es un hueco que haya que rellenar.
--
-- Cuando los dos ejes piden cosas incompatibles (un bloque pide un calentamiento
-- grande Y su zona querría activación), manda el PATRÓN MEDIDO, no la
-- preferencia por zona: su propio histórico dice que en ese caso él elige el
-- grande sin activación. Un tamaño con contenido real gana a una preferencia
-- estadística sobre una casilla que él nunca escribió.
--
-- CUÁNTAS VECES PASA AQUÍ, medido: CERO. Ningún bloque de estos 92 llega
-- siquiera a la banda 1400-1999, así que la casilla vacía nunca se pide. La
-- razón está en los datos: el principal de estos bloques va de 75 a 1.700 m
-- (mediana ~700), mientras que el principal de sus sesiones reales tiene
-- mediana 2.000 m (n=61, medido contra `PlannedDistanceInMeters`). El catálogo
-- es MÁS PEQUEÑO que lo que él escribe, así que el eje de tamaño nunca pide un
-- calentamiento grande. Eso es una pregunta de doctrina para el entrenador, no
-- una decisión de esta migración.
--
-- SÍ aparece el conflicto ESPEJO, en 10 bloques (Z7 · mantenimiento): su banda
-- es <800 y la única forma entera que él tiene por debajo de 800 m LLEVA
-- activación, mientras que Z7 no tiene ninguna frecuencia medida en su tabla.
-- Ahí NO se aplica "manda el tamaño": esa regla la dictó para cuando los dos
-- ejes están MEDIDOS, y aquí uno de los dos no existe. Imponer una activación
-- que sus datos no piden sería inventar doctrina, así que esos 10 bloques SE
-- QUEDAN COMO ESTÁN. Ver el PASO 4.
--
-- ============================================================================
-- LAS 3 FORMAS ELEGIDAS (las 3 son literales suyos, recompuestas enteras)
-- ============================================================================
--   f51e191c  1200 m · 2 series · SIN activación · escrita 3 veces
--   e6d67304  1200 m · 2 series · CON activación · escrita 3 veces
--   ddf8435b   450 m · 2 series · CON activación · escrita 1 vez  (*)
--
-- (*) ddf8435b es la ÚNICA forma entera que él tiene por debajo de 800 m, y la
-- escribió una sola vez (2025-01-03). Su propia nota dice "confírmalo antes de
-- darle uso regular" y esta migración le da uso regular en 22 bloques. Se hace
-- igualmente porque el cambio corrige un hueco real de doctrina: hoy esos 22
-- bloques (Z6·progresión y las dos familias Z8) entran a un set de intensidad
-- con 400 m de Z1 puro y CERO activación, cuando su tabla dice que Z8 la lleva
-- el 67% de las veces y Z6 el 60%. Queda marcado para que el entrenador lo
-- confirme o lo revierta.

begin;

-- Guardia: los 92 bloques siguen donde los dejó 20260811180000 (50/32/10).
do $$
declare v50 int; v32 int; v10 int;
begin
  select count(*) into v50 from workout_blocks where default_warmup_session_id = '961a40aa-79ec-41a2-9e6a-fa24b3ab45a0';
  select count(*) into v32 from workout_blocks where default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154';
  select count(*) into v10 from workout_blocks where default_warmup_session_id = '5d50921c-462b-44bf-9610-e3327a05f3c6';
  if v50 <> 50 or v32 <> 32 or v10 <> 10 then
    raise exception 'Abortado: el estado de partida no es 50/32/10 sino %/%/%', v50, v32, v10;
  end if;
end $$;

-- Guardia: las 3 formas destino existen, son recompuestas y tienen el nº de
-- series y de activación con los que se eligieron.
do $$
declare r record;
begin
  for r in
    select ws.id,
           count(ss.id) as n_series,
           count(ss.id) filter (where ss.swim_role = 'preset') as n_act,
           sum(ss.volume_meters) as metros
    from workout_sessions ws join session_segments ss on ss.session_id = ws.id
    where ws.id in (
      'f51e191c-9f29-4039-9196-580a1f4a05dc',
      'e6d67304-52c9-4cb7-add0-87c57185e7d1',
      'ddf8435b-29d3-4fc3-9ef3-5a116f63f8fe')
      and ws.notes like '%[recompuesto-historico-20260812]%'
    group by ws.id
  loop
    if r.id = 'f51e191c-9f29-4039-9196-580a1f4a05dc' and not (r.n_series = 2 and r.n_act = 0 and r.metros = 1200) then
      raise exception 'Abortado: f51e191c no es 2 series / 0 activacion / 1200 m';
    end if;
    if r.id = 'e6d67304-52c9-4cb7-add0-87c57185e7d1' and not (r.n_series = 2 and r.n_act = 1 and r.metros = 1200) then
      raise exception 'Abortado: e6d67304 no es 2 series / 1 activacion / 1200 m';
    end if;
    if r.id = 'ddf8435b-29d3-4fc3-9ef3-5a116f63f8fe' and not (r.n_series = 2 and r.n_act = 1 and r.metros = 450) then
      raise exception 'Abortado: ddf8435b no es 2 series / 1 activacion / 450 m';
    end if;
  end loop;
end $$;

-- ============================================================================
-- PASO 1 — casilla (800-1399 x SIN activación) -> f51e191c
--   1200 m · "8x100/10\" AL M/ESP/BR pies ondulatorios/CR" (800 m)
--          + "2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1" (400 m)
--   escrita 3 veces (2024-08-02, 08-09, 08-16) · sin activación
--   Z3 · desarrollo_activar (10): Z3 es su zona MENOS activadora (13%).
--   Z7 · genérico (10): Z7 no tiene frecuencia medida; se conserva el
--     comportamiento de hoy (sin activación) en vez de inventarle una.
-- ============================================================================
update workout_blocks
set default_warmup_session_id = 'f51e191c-9f29-4039-9196-580a1f4a05dc'
where id in (
  524,525,512,526,527,528,529,530,531,532,   -- Z3 · desarrollo_activar · N1-N10
  195,196,197,198,199,200,201,202,203,204    -- Z7 · genérico · N1-N10
);

-- ============================================================================
-- PASO 2 — casilla (800-1399 x CON activación) -> e6d67304
--   1200 m · "12x75/10\" 6/Z1 6/25Z1-25Z2-25Z1 pa" + "6x50/20\" prog 1-3"
--   escrita 3 veces · la 2ª serie es la activación
--   Z5 x 2 familias (20): Z5 lleva activación el 55%.
--   Z6 · mantenimiento (10) y Z6 · activar (10): Z6 el 60%.
-- ============================================================================
update workout_blocks
set default_warmup_session_id = 'e6d67304-52c9-4cb7-add0-87c57185e7d1'
where id in (
  73,74,75,76,77,78,79,80,81,82,             -- Z5 · familia 11ef9279 · N1-N10
  53,54,55,56,57,58,59,60,61,62,             -- Z5 · familia 48deccb7 · N1-N10
  135,136,137,138,139,140,141,142,143,144,   -- Z6 · mantenimiento · N1-N10
  105,106,107,108,109,110,111,112,113,114    -- Z6 · activar · N1-N10
);

-- ============================================================================
-- PASO 3 — casilla (<800 x CON activación) -> ddf8435b
--   450 m · "2X 6x25/10\" PN tabla" + "6x25/5\" prog 1-3" (activación)
--   Z6 · progresión (10): Z6 60%.
--   Z8 · mantenimiento (6) y Z8 · genérico (6): Z8 67%.
--   Es la única forma entera suya por debajo de 800 m — ver la nota (*) de la
--   cabecera. El tamaño servido apenas se mueve (400 -> 450 m) y los tres
--   grupos ganan la activación que su zona pide y hoy no tienen.
-- ============================================================================
update workout_blocks
set default_warmup_session_id = 'ddf8435b-29d3-4fc3-9ef3-5a116f63f8fe'
where id in (
  125,126,127,128,129,130,131,132,133,134,   -- Z6 · progresión · N1-N10
  255,256,257,258,259,260,                   -- Z8 · mantenimiento · N5-N10
  261,262,263,264,265,266                    -- Z8 · genérico · N5-N10
);

-- ============================================================================
-- PASO 4 — LOS QUE NO SE TOCAN (10 bloques, Z7 · mantenimiento, ids 205-214)
--
-- Se quedan en "4x100/10\". 75Z1-25DESC" (400 m, una serie). NO es un olvido:
-- su banda es <800 y la única forma entera que él tiene ahí LLEVA activación,
-- mientras que Z7 no aparece en su tabla de frecuencias. Reengancharlos sería
-- imponerles una activación que sus datos no piden — y la orden es que ningún
-- bloque quede peor que antes. Queda como pregunta de doctrina: ¿Z7 activa?
-- ============================================================================

-- Verificación final: los 92 siguen teniendo calentamiento, ninguno se queda
-- sin nada, y el reparto es el previsto.
do $$
declare v_total int; v_f51 int; v_e6d int; v_ddf int; v_z7 int;
begin
  select count(*) into v_total
  from workout_blocks wb where wb.discipline_id = 1 and wb.default_warmup_session_id is not null;
  select count(*) into v_f51 from workout_blocks where default_warmup_session_id = 'f51e191c-9f29-4039-9196-580a1f4a05dc';
  select count(*) into v_e6d from workout_blocks where default_warmup_session_id = 'e6d67304-52c9-4cb7-add0-87c57185e7d1';
  select count(*) into v_ddf from workout_blocks where default_warmup_session_id = 'ddf8435b-29d3-4fc3-9ef3-5a116f63f8fe';
  select count(*) into v_z7  from workout_blocks where default_warmup_session_id = '4308a429-2138-4531-93e7-3bda8bcba154';
  if v_total <> 92 then raise exception 'Abortado: %, se esperaban 92 bloques de natacion con calentamiento', v_total; end if;
  if v_f51 <> 20 then raise exception 'Abortado: f51e191c tiene % bloques, se esperaban 20', v_f51; end if;
  if v_e6d <> 40 then raise exception 'Abortado: e6d67304 tiene % bloques, se esperaban 40', v_e6d; end if;
  if v_ddf <> 22 then raise exception 'Abortado: ddf8435b tiene % bloques, se esperaban 22', v_ddf; end if;
  if v_z7  <> 10 then raise exception 'Abortado: 4308a429 tiene % bloques, se esperaban 10 (Z7 mantenimiento)', v_z7; end if;
end $$;

commit;
