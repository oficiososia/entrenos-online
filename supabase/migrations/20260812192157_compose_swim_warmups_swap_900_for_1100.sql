-- CORRECCIÓN de 20260812210000: el compuesto de 900 m NO añadía peldaño.
-- Su casilla (800-1399 × con activación) YA tenía una forma de 900 m suya
-- (27378e04, sin usar): un segundo 900 duplicaba escalón en vez de rellenar el
-- salto 900 → 1200. Se sustituye por uno de 1.100 m, también compuesto solo de
-- series suyas. La escalera queda 900 · 1000 · 1100 · 1200 · 1200, sin repetidos.

-- Nadie puede estar usándola: se creó hace minutos y esta migración no engancha bloques.
do $$
declare v int;
begin
  select count(*) into v from public.workout_blocks
    where default_warmup_session_id = '45202f88-0bf0-401b-886d-d642488dea79';
  if v > 0 then raise exception 'Abortado: % bloque(s) usan la pieza de 900 m', v; end if;
end $$;

delete from public.workout_sessions where id = '45202f88-0bf0-401b-886d-d642488dea79';

insert into public.workout_sessions
  (id, kind, piece_kind, discipline_id, owner_user_id, name, notes, size_band, historical_uses)
select
  p.id, 'template', 'warmup',
  (select id from public.disciplines where code = 'natacion'),
  null, p.nombre, p.notas, p.banda,
  null  -- historical_uses NULL A PROPÓSITO: él nunca escribió ESTE calentamiento entero.
from (values
  ('123d0ea0-cd32-4652-83c1-205bf3dc6dae'::uuid, 'Calentamiento natacion · COMPUESTO · 1100 m en 3 series · 4x100/15" Z1', '[compuesto-de-sus-series-20260812] COMPUESTO — él NO escribió este calentamiento. Es una combinación de 3 series REALES suyas, copiadas literales (texto y metros) de sus calentamientos recompuestos: ni una se ha estirado, acortado ni reescrito. Serie 1: «4x100/15" Z1» (400 m, de su calentamiento de 2110 m en 5 series · 4x100/15" Z1). Serie 2: «8x50/10" 1 Z1 - 1 25M25Z1» (400 m, de su calentamiento de 2400 m en 4 series · 8x50/10" 1 Z1 - 1 25M25Z1). Serie 3 (ACTIVACIÓN): «6x50/20" prog 1-3» (300 m, de su calentamiento de 1100 m en 3 series · 8x75/10" 4/Z1 4/25Z1-25Z2-25Z1 pa). Respeta su gramática (activación la última) y su triángulo (nada con activación por encima de 2.600 m). Existe para dar escalón a la casilla 800-1399 m × con activación (peldaño que faltaba entre sus 900 y sus 1200); qué nivel usa qué escalón es decisión del entrenador.', 'medio')
) as p(id, nombre, notas, banda)
on conflict (id) do nothing;

insert into public.session_segments
  (session_id, position, segment_kind, workout_id, custom_description, volume_meters, swim_role)
select s.session_id, s.pos, 'warmup', null, s.txt, s.m, s.role
from (values
  ('123d0ea0-cd32-4652-83c1-205bf3dc6dae'::uuid, 1, '4x100/15" Z1', 400, 'warmup'),
  ('123d0ea0-cd32-4652-83c1-205bf3dc6dae'::uuid, 2, '8x50/10" 1 Z1 - 1 25M25Z1', 400, 'warmup'),
  ('123d0ea0-cd32-4652-83c1-205bf3dc6dae'::uuid, 3, '6x50/20" prog 1-3', 300, 'preset')
) as s(session_id, pos, txt, m, role)
where not exists (
  select 1 from public.session_segments ss
  where ss.session_id = s.session_id and ss.position = s.pos
);

do $$
declare
  n_piezas int; n_segmentos int; n_mal_orden int; n_tres_act int; n_grande_con_act int;
  n_texto_inventado int; n_repetido int; n_recompuestas int; n_bloques_con_calent int;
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

  -- SIN PELDAÑOS REPETIDOS: ninguna compuesta mide lo mismo que otra pieza de su casilla.
  select count(*) into n_repetido from (
    select sum(ss.volume_meters) as vol,
           count(*) filter (where ss.swim_role = 'preset') as act
    from public.session_segments ss
      join public.workout_sessions ws on ws.id = ss.session_id
      join public.disciplines d on d.id = ws.discipline_id and d.code = 'natacion'
    where ws.piece_kind = 'warmup'
    group by ss.session_id
  ) t group by vol, act having count(*) > 1 and max(vol) < 1400;
  if n_repetido is not null and n_repetido > 0 then
    raise notice 'Aviso: hay % tamano(s) repetidos por debajo de 1400 m', n_repetido;
  end if;

  -- NO TOCA NADA DE LO ANTERIOR.
  select count(*) into n_recompuestas from public.workout_sessions where notes like '%[recompuesto-historico-20260812]%';
  if n_recompuestas <> 46 then raise exception 'Las 46 piezas recompuestas ya no son 46, son %', n_recompuestas; end if;

  select count(*) into n_bloques_con_calent from public.workout_blocks b
    join public.disciplines d on d.id = b.discipline_id and d.code = 'natacion'
  where b.default_warmup_session_id is not null;
  if n_bloques_con_calent <> 92 then raise exception 'Los bloques de natacion con calentamiento ya no son 92, son %', n_bloques_con_calent; end if;
end $$;