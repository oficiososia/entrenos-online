-- CALENTAMIENTOS COMPUESTOS DE SUS PROPIAS SERIES
--
-- LA REGLA: COMPONER, NUNCA ESTIRAR
-- ---------------------------------------------------------------------------
-- El 2026-08-11 se generaron 3 piezas de banda larga ESTIRANDO una sola
-- preparación suya de 1.000 m a 1.500/2.000/3.000 m. El tamaño era correcto y
-- la FORMA estaba mal; el entrenador las mandó retirar (20260811210000).
--
-- La razón está MEDIDA, no supuesta: su manera de hacer un calentamiento
-- grande es AÑADIR SERIES, no alargar una. El nº de series y el volumen total
-- cargan igual en el mismo componente principal (r=0,532, cargas .55/.53 en
-- PC1 sobre n=77) — son la misma dimensión. Estirar una serie mueve el número
-- sin mover la forma; añadir una serie mueve las dos, que es lo que él hace.
--
-- Por eso esta migración NO ESCALA NI UN METRO de ninguna serie. Cada serie se
-- copia LITERAL — texto y metros — de sus 46 calentamientos recompuestos
-- (20260812190000). Lo único nuevo es la COMBINACIÓN. Si hiciera falta una
-- serie que él no ha escrito nunca, no se escribe: se deja el hueco.
--
-- SUS TRES LEYES, VERIFICADAS EN EL GENERADOR (aborta si alguna se rompe)
-- ---------------------------------------------------------------------------
--  1. GRAMÁTICA: continuo/técnica primero, ACTIVACIÓN SIEMPRE LA ÚLTIMA
--     (94,9% de sus calentamientos con activación acaban en ella). Además,
--     ninguna serie cambia de rol: la que él usó como activación entra como
--     activación, y la de preparación como preparación.
--  2. EL TRIÁNGULO: por encima de 2.600 m NO activa NUNCA — 0 casos en dos
--     temporadas. Esa casilla queda VACÍA A PROPÓSITO: está vacía porque él no
--     lo hace, no porque falte contenido. Aquí no se compone nada ≥1.400 m.
--  3. NUNCA 3 ACTIVACIONES. Su eje va 0, 1 o 2.
--
-- POR QUÉ ESTAS 5 Y NO MÁS
-- ---------------------------------------------------------------------------
-- De las 46 piezas recompuestas, 43 no las usa ningún bloque: hay reserva de
-- sobra en casi todas las casillas, y componer donde ya hay sería ruido. Se
-- compone SOLO en las dos casillas donde la reserva es cero o no tiene
-- recorrido, y las dos son las únicas que los bloques piden de verdad:
--
--   · (<800 m × con activación) — UNA sola pieza (450 m, que él escribió UNA
--     vez) sostiene 22 bloques × 10 niveles. Cero piezas de reserva.
--   · (800-1399 m × con activación) — DOS piezas, las dos de 1.200 m EXACTOS,
--     para 40 bloques × 10 niveles. La casilla no tiene ni un escalón.
--
-- Las demás casillas de su matriz o están llenas (act=0 tiene 9+8+7 formas) o
-- están vacías EN SUS DATOS y se dejan vacías (el triángulo, y <800×act=2).
--
-- ESTO NO ES UNA REGLA DE NIVEL
-- ---------------------------------------------------------------------------
-- Medido hoy: el calentamiento servido es EL MISMO en los 10 niveles de las 9
-- coordenadas de natación (0 cambian entre N1 y N10), y el ratio
-- calentamiento:principal se desploma por el camino (Z6·mantenimiento: 1600%
-- en N1 → 104% en N10). Esta migración pone el MATERIAL para que ese eje
-- pueda existir — una escalera de tamaños dentro de la casilla — pero NO fija
-- ninguna regla ni reengancha ningún bloque. Cuánto debe crecer el
-- calentamiento por nivel es doctrina suya.
--
-- LO QUE NO TOCA: nada. Solo INSERTA. Los 82 bloques reenganchados y las 46
-- piezas recompuestas se quedan exactamente como están.
--
-- UNA CORRECCIÓN DENTRO DE LA PROPIA SESIÓN, dicha para que conste
-- ---------------------------------------------------------------------------
-- La primera pasada compuso un 900 m para la casilla 800-1399 × activación.
-- Estaba mal elegido: esa casilla YA tenía una forma suya de 900 m (27378e04,
-- sin usar), así que duplicaba peldaño en vez de rellenar el salto 900 → 1200.
-- Se sustituyó por el de 1.100 m. En BD quedó como una migración de swap
-- (`compose_swim_warmups_swap_900_for_1100`); ESTE fichero ya describe el
-- estado final, así que replicarlo de cero da el resultado correcto de una vez.
-- Escalera resultante, sin repetidos: <800 → 350·450·550·700 ·
-- 800-1399 → 900·1000·1100·1200·1200.
--
-- IDEMPOTENTE: ids deterministas (sha256 de la composición) + `on conflict do
-- nothing`. Rollback exacto: `scripts/tmp-rollback-composicion-calentamientos-20260812.sql` (archivo 2026-10-11-scripts-versionados).

begin;

-- ── Las 5 piezas compuestas ──────────────────────────────────────────────
insert into public.workout_sessions
  (id, kind, piece_kind, discipline_id, owner_user_id, name, notes, size_band, historical_uses)
select
  p.id, 'template', 'warmup',
  (select id from public.disciplines where code = 'natacion'),
  null, p.nombre, p.notas, p.banda,
  null  -- historical_uses NULL A PROPÓSITO: él nunca escribió ESTE calentamiento entero.
from (values
  ('2461e92c-f290-4b2a-81a6-1ce7663e263b'::uuid, 'Calentamiento natacion · COMPUESTO · 350 m en 2 series · 4x50/10" 25X-25Z1', '[compuesto-de-sus-series-20260812] COMPUESTO — él NO escribió este calentamiento. Es una combinación de 2 series REALES suyas, copiadas literales (texto y metros) de sus calentamientos recompuestos: ni una se ha estirado, acortado ni reescrito. Serie 1: «4x50/10" 25X-25Z1» (200 m, de su calentamiento de 1000 m en 2 series · 2x 400 AL. 25 PN ESP - 75 Z1). Serie 2 (ACTIVACIÓN): «6x25/5" prog 1-3» (150 m, de su calentamiento de 450 m en 2 series · 2X 6x25/10" PN tabla). Respeta su gramática (activación la última) y su triángulo (nada con activación por encima de 2.600 m). Existe para dar escalón a la casilla <800 m × con activación (escalón bajo de la banda <800 con activación); qué nivel usa qué escalón es decisión del entrenador.', 'corto'),
  ('dbf2c84b-dbe4-48d1-8ef1-7d1d6a415ef5'::uuid, 'Calentamiento natacion · COMPUESTO · 550 m en 2 series · 4x100/15" Z1', '[compuesto-de-sus-series-20260812] COMPUESTO — él NO escribió este calentamiento. Es una combinación de 2 series REALES suyas, copiadas literales (texto y metros) de sus calentamientos recompuestos: ni una se ha estirado, acortado ni reescrito. Serie 1: «4x100/15" Z1» (400 m, de su calentamiento de 2110 m en 5 series · 4x100/15" Z1). Serie 2 (ACTIVACIÓN): «6x25/5" prog 1-3» (150 m, de su calentamiento de 450 m en 2 series · 2X 6x25/10" PN tabla). Respeta su gramática (activación la última) y su triángulo (nada con activación por encima de 2.600 m). Existe para dar escalón a la casilla <800 m × con activación (escalón medio-bajo de la banda <800 con activación); qué nivel usa qué escalón es decisión del entrenador.', 'corto'),
  ('fe58a4ed-a969-485c-8177-3af4e9aa4835'::uuid, 'Calentamiento natacion · COMPUESTO · 700 m en 2 series · 8x50/10" 1 Z1 1 ESP', '[compuesto-de-sus-series-20260812] COMPUESTO — él NO escribió este calentamiento. Es una combinación de 2 series REALES suyas, copiadas literales (texto y metros) de sus calentamientos recompuestos: ni una se ha estirado, acortado ni reescrito. Serie 1: «8x50/10" 1 Z1 1 ESP» (400 m, de su calentamiento de 2800 m en 3 series · 8x50/10" 1 Z1 1 ESP). Serie 2 (ACTIVACIÓN): «6x50/20" prog 1-3» (300 m, de su calentamiento de 1100 m en 3 series · 8x75/10" 4/Z1 4/25Z1-25Z2-25Z1 pa). Respeta su gramática (activación la última) y su triángulo (nada con activación por encima de 2.600 m). Existe para dar escalón a la casilla <800 m × con activación (escalón alto de la banda <800 con activación); qué nivel usa qué escalón es decisión del entrenador.', 'corto'),
  ('a53ed94a-018d-4dbf-8d41-c8e88432517a'::uuid, 'Calentamiento natacion · COMPUESTO · 1000 m en 3 series · 2x 200 AL.', '[compuesto-de-sus-series-20260812] COMPUESTO — él NO escribió este calentamiento. Es una combinación de 3 series REALES suyas, copiadas literales (texto y metros) de sus calentamientos recompuestos: ni una se ha estirado, acortado ni reescrito. Serie 1: «2x 200 AL.» (400 m, de su calentamiento de 1100 m en 3 series · 2x 200 AL.). Serie 2: «8x50/10" 1 Z1 - 1 25M25Z1» (400 m, de su calentamiento de 2400 m en 4 series · 8x50/10" 1 Z1 - 1 25M25Z1). Serie 3 (ACTIVACIÓN): «4x50 PROG 1-4» (200 m, de su calentamiento de 2000 m en 4 series · 4x150/10" 50Z1-25 DESC-50Z1-25ESP). Respeta su gramática (activación la última) y su triángulo (nada con activación por encima de 2.600 m). Existe para dar escalón a la casilla 800-1399 m × con activación (peldaño que faltaba entre sus 900 y sus 1200); qué nivel usa qué escalón es decisión del entrenador.', 'medio'),
  ('123d0ea0-cd32-4652-83c1-205bf3dc6dae'::uuid, 'Calentamiento natacion · COMPUESTO · 1100 m en 3 series · 4x100/15" Z1', '[compuesto-de-sus-series-20260812] COMPUESTO — él NO escribió este calentamiento. Es una combinación de 3 series REALES suyas, copiadas literales (texto y metros) de sus calentamientos recompuestos: ni una se ha estirado, acortado ni reescrito. Serie 1: «4x100/15" Z1» (400 m, de su calentamiento de 2110 m en 5 series · 4x100/15" Z1). Serie 2: «8x50/10" 1 Z1 - 1 25M25Z1» (400 m, de su calentamiento de 2400 m en 4 series · 8x50/10" 1 Z1 - 1 25M25Z1). Serie 3 (ACTIVACIÓN): «6x50/20" prog 1-3» (300 m, de su calentamiento de 1100 m en 3 series · 8x75/10" 4/Z1 4/25Z1-25Z2-25Z1 pa). Respeta su gramática (activación la última) y su triángulo (nada con activación por encima de 2.600 m). Existe para dar escalón a la casilla 800-1399 m × con activación (peldaño que faltaba entre sus 900 y sus 1200); qué nivel usa qué escalón es decisión del entrenador.', 'medio')
) as p(id, nombre, notas, banda)
on conflict (id) do nothing;

-- ── Las 12 series, en su orden ─────────────────────────────────────────────
-- Cada texto y cada metro salen TAL CUAL de `session_segments` de sus 46
-- piezas recompuestas. `swim_role`: 'warmup' = preparación · 'preset' = activación.
insert into public.session_segments
  (session_id, position, segment_kind, workout_id, custom_description, volume_meters, swim_role)
select s.session_id, s.pos, 'warmup', null, s.txt, s.m, s.role
from (values
  ('2461e92c-f290-4b2a-81a6-1ce7663e263b'::uuid, 1, '4x50/10" 25X-25Z1', 200, 'warmup'),
  ('2461e92c-f290-4b2a-81a6-1ce7663e263b'::uuid, 2, '6x25/5" prog 1-3', 150, 'preset'),
  ('dbf2c84b-dbe4-48d1-8ef1-7d1d6a415ef5'::uuid, 1, '4x100/15" Z1', 400, 'warmup'),
  ('dbf2c84b-dbe4-48d1-8ef1-7d1d6a415ef5'::uuid, 2, '6x25/5" prog 1-3', 150, 'preset'),
  ('fe58a4ed-a969-485c-8177-3af4e9aa4835'::uuid, 1, '8x50/10" 1 Z1 1 ESP', 400, 'warmup'),
  ('fe58a4ed-a969-485c-8177-3af4e9aa4835'::uuid, 2, '6x50/20" prog 1-3', 300, 'preset'),
  ('a53ed94a-018d-4dbf-8d41-c8e88432517a'::uuid, 1, '2x 200 AL.', 400, 'warmup'),
  ('a53ed94a-018d-4dbf-8d41-c8e88432517a'::uuid, 2, '8x50/10" 1 Z1 - 1 25M25Z1', 400, 'warmup'),
  ('a53ed94a-018d-4dbf-8d41-c8e88432517a'::uuid, 3, '4x50 PROG 1-4', 200, 'preset'),
  ('123d0ea0-cd32-4652-83c1-205bf3dc6dae'::uuid, 1, '4x100/15" Z1', 400, 'warmup'),
  ('123d0ea0-cd32-4652-83c1-205bf3dc6dae'::uuid, 2, '8x50/10" 1 Z1 - 1 25M25Z1', 400, 'warmup'),
  ('123d0ea0-cd32-4652-83c1-205bf3dc6dae'::uuid, 3, '6x50/20" prog 1-3', 300, 'preset')
) as s(session_id, pos, txt, m, role)
where not exists (
  select 1 from public.session_segments ss
  where ss.session_id = s.session_id and ss.position = s.pos
);

-- ── Verificación dentro de la propia transacción ───────────────────────────
do $$
declare
  n_piezas int; n_segmentos int; n_mal_orden int; n_tres_act int; n_grande_con_act int;
  n_texto_inventado int; n_recompuestas int; n_bloques_con_calent int;
begin
  select count(*) into n_piezas from public.workout_sessions where notes like '%[compuesto-de-sus-series-20260812]%';
  if n_piezas <> 5 then raise exception 'Esperadas 5 piezas compuestas, hay %', n_piezas; end if;

  select count(*) into n_segmentos from public.session_segments ss
    join public.workout_sessions ws on ws.id = ss.session_id where ws.notes like '%[compuesto-de-sus-series-20260812]%';
  if n_segmentos <> 12 then raise exception 'Esperados 12 segmentos, hay %', n_segmentos; end if;

  -- Ley 1: la activación es SIEMPRE la última serie.
  select count(*) into n_mal_orden from (
    select ss.session_id from public.session_segments ss
      join public.workout_sessions ws on ws.id = ss.session_id
    where ws.notes like '%[compuesto-de-sus-series-20260812]%'
    group by ss.session_id
    having max(case when ss.swim_role = 'warmup' then ss.position end)
         > min(case when ss.swim_role = 'preset'  then ss.position end)
  ) t;
  if n_mal_orden <> 0 then raise exception '% pieza(s) con una preparacion DESPUES de la activacion', n_mal_orden; end if;

  -- Ley 3: nunca 3 activaciones.
  select count(*) into n_tres_act from (
    select ss.session_id from public.session_segments ss
      join public.workout_sessions ws on ws.id = ss.session_id
    where ws.notes like '%[compuesto-de-sus-series-20260812]%' and ss.swim_role = 'preset'
    group by ss.session_id having count(*) > 2
  ) t;
  if n_tres_act <> 0 then raise exception '% pieza(s) con 3 o mas activaciones', n_tres_act; end if;

  -- Ley 2: el triangulo — nada con activacion por encima de 2.600 m.
  select count(*) into n_grande_con_act from (
    select ss.session_id from public.session_segments ss
      join public.workout_sessions ws on ws.id = ss.session_id
    where ws.notes like '%[compuesto-de-sus-series-20260812]%'
    group by ss.session_id
    having sum(ss.volume_meters) >= 2600 and count(*) filter (where ss.swim_role = 'preset') > 0
  ) t;
  if n_grande_con_act <> 0 then raise exception '% pieza(s) de 2600m+ CON activacion — su triangulo dice 0', n_grande_con_act; end if;

  -- CERO TEXTO NUEVO: cada serie compuesta existe literal en otra pieza suya.
  select count(*) into n_texto_inventado from public.session_segments ss
    join public.workout_sessions ws on ws.id = ss.session_id
  where ws.notes like '%[compuesto-de-sus-series-20260812]%'
    and not exists (
      select 1 from public.session_segments o
        join public.workout_sessions ow on ow.id = o.session_id
      where ow.notes like '%[recompuesto-historico-20260812]%'
        and o.custom_description = ss.custom_description
        and o.volume_meters = ss.volume_meters
        and o.swim_role = ss.swim_role
    );
  if n_texto_inventado <> 0 then raise exception '% serie(s) compuestas NO existen literales en sus calentamientos — se ha inventado texto', n_texto_inventado; end if;

  -- NO TOCA NADA DE LO ANTERIOR: las 46 recompuestas y los 92 bloques con calentamiento siguen ahi.
  select count(*) into n_recompuestas from public.workout_sessions where notes like '%[recompuesto-historico-20260812]%';
  if n_recompuestas <> 46 then raise exception 'Las 46 piezas recompuestas ya no son 46, son %', n_recompuestas; end if;

  select count(*) into n_bloques_con_calent from public.workout_blocks b
    join public.disciplines d on d.id = b.discipline_id and d.code = 'natacion'
  where b.default_warmup_session_id is not null;
  if n_bloques_con_calent <> 92 then raise exception 'Los bloques de natacion con calentamiento ya no son 92, son %', n_bloques_con_calent; end if;
end $$;

commit;
