-- PROPUESTA NO APLICADA — relleno de `workouts.parent_workout_id` en las
-- derivadas de máquina de N1–N9 escritas antes de que la cadena de los diez
-- niveles guardase su semilla (25-oct-2026).
--
-- POR QUÉ: su decisión del 25-oct («también por los derivados»): en N1–N9 la
-- progresión avanza por lo derivado de SU escalera de N10
-- (`cuentaParaProgresar`, lib/periodization/siguiente-peldano.ts). Lo sabe por
-- `parent_workout_id` → un peldaño SUYO de N10 de la misma celda. Desde el
-- 25-oct lo escribe `generarParaDiezNiveles` (`derivaDe`); las de antes no lo
-- llevan (medido el 25-oct: 0 de 368 derivadas de N1–N9).
--
-- QUÉ ASIGNA (solo lo inequívoco). Una derivada de N1–N9 (`machine_generated`
-- o el viejo `llm_variation`, en la espina, sin padre) recibe como padre el
-- peldaño SUYO de N10 que:
--   · está en la MISMA celda (disciplina × zona × objetivo × dueño) y en el
--     MISMO bloque del nivel (`bloque_n`);
--   · ocupa su MISMO sitio (`variation_index`): la cadena escribe cada derivada
--     en el sitio de su semilla;
--   · es el ÚNICO suyo de N10 en ese sitio;
--   · se mide en la MISMA unidad (`measure_unit`): una derivada en metros de un
--     peldaño suyo en tiempo no salió de él;
--   · existía ya cuando se escribió la derivada.
--
-- MEDIDO EN SOLO LECTURA el 25-oct-2026 (368 derivadas en N1–N9, 0 con padre):
--   ·  58 asignables: natación · Z6 · mantenimiento, N1–N7 (sus N8-N10 son
--         suyos; la forma es la de su peldaño de N10 con los números bajados).
--   ·  90 descartadas por la UNIDAD: carrera · Z3 · desarrollo_activar y
--         mantenimiento, N1–N9, sitios 5-9. Comparten sitio con un suyo de N10
--         en tiempo («10+8+6+4+2’Z3») pero son series en metros a volumen
--         clavado («6x1000Z3») que salieron de su peldaño del MISMO nivel (el
--         sitio 10, «6000Z3»), no de su escalera de N10.
--   ·   4 con un suyo en el mismo sitio de otro nivel pero no en N10.
--   · 216 sin ningún suyo en su sitio: su N10 en ese sitio es de máquina (o la
--         celda no tiene nada suyo en N10). No son de su escalera.
--
-- CÓMO APLICARLO: lo pega el dueño en el editor SQL de Supabase (yo no escribo
-- en producción). Primero el bloque 1 (vista previa, no escribe) y, si cuadra
-- con lo de arriba, el 2 (en una transacción; idempotente: solo toca filas con
-- `parent_workout_id` nulo). Para deshacerlo, el bloque 3 con los ids que
-- devolvió el 2.

-- ── 1. Vista previa (solo lectura) ──────────────────────────────────────────
with w as (
  select w.id, w.source, w.variation_index as vi, w.measure_unit as mu, w.created_at,
         w.parent_workout_id, b.discipline_id as d, b.zone_id as z, b.objective_id as o,
         b.owner_user_id as u, coalesce(b.bloque_n, 1) as bn, l.n as nivel
  from public.workouts w
  join public.workout_blocks b on b.id = w.block_id
  join public.athlete_levels l on l.id = b.level_id
  where w.variation_index is not null
),
derivadas as (
  select * from w
  where source in ('machine_generated', 'llm_variation') and nivel between 1 and 9 and parent_workout_id is null
),
semillas as (
  select d.id as derivada_id, s.id as semilla_id, s.mu as semilla_mu, s.created_at as semilla_creada,
         d.mu as derivada_mu, d.created_at as derivada_creada
  from derivadas d
  join w s on s.d = d.d and s.z = d.z and s.o = d.o and s.u is not distinct from d.u
          and s.bn = d.bn and s.vi = d.vi and s.nivel = 10
          and s.source in ('coach_authored', 'coach_dictated', 'coach_imported', 'coach_approved', 'coach')
),
unicas as (
  select derivada_id, min(semilla_id) as semilla_id
  from semillas
  where semilla_mu is not distinct from derivada_mu and semilla_creada <= derivada_creada
  group by derivada_id
  having count(*) = 1
)
select dd.code as disciplina, zz.code as zona, ob.code as objetivo, l.n as nivel, count(*) as derivadas
from unicas x
join public.workouts dw on dw.id = x.derivada_id
join public.workout_blocks b on b.id = dw.block_id
join public.athlete_levels l on l.id = b.level_id
join public.disciplines dd on dd.id = b.discipline_id
join public.zones zz on zz.id = b.zone_id
join public.objectives ob on ob.id = b.objective_id
group by 1, 2, 3, 4
order by 1, 2, 3, 4;
-- Esperado el 25-oct: natación · Z6 · mantenimiento, N1 3 · N2 5 · N3-N7 10 cada uno = 58.

-- ── 2. El relleno ───────────────────────────────────────────────────────────
begin;

with w as (
  select w.id, w.source, w.variation_index as vi, w.measure_unit as mu, w.created_at,
         w.parent_workout_id, b.discipline_id as d, b.zone_id as z, b.objective_id as o,
         b.owner_user_id as u, coalesce(b.bloque_n, 1) as bn, l.n as nivel
  from public.workouts w
  join public.workout_blocks b on b.id = w.block_id
  join public.athlete_levels l on l.id = b.level_id
  where w.variation_index is not null
),
derivadas as (
  select * from w
  where source in ('machine_generated', 'llm_variation') and nivel between 1 and 9 and parent_workout_id is null
),
semillas as (
  select d.id as derivada_id, s.id as semilla_id, s.mu as semilla_mu, s.created_at as semilla_creada,
         d.mu as derivada_mu, d.created_at as derivada_creada
  from derivadas d
  join w s on s.d = d.d and s.z = d.z and s.o = d.o and s.u is not distinct from d.u
          and s.bn = d.bn and s.vi = d.vi and s.nivel = 10
          and s.source in ('coach_authored', 'coach_dictated', 'coach_imported', 'coach_approved', 'coach')
),
unicas as (
  select derivada_id, min(semilla_id) as semilla_id
  from semillas
  where semilla_mu is not distinct from derivada_mu and semilla_creada <= derivada_creada
  group by derivada_id
  having count(*) = 1
)
update public.workouts t
set parent_workout_id = u.semilla_id
from unicas u
where t.id = u.derivada_id and t.parent_workout_id is null
returning t.id, t.parent_workout_id;
-- Esperado: 58 filas. Si sale otra cifra, `rollback;` y mirar la vista previa.

commit;

-- ── 3. Deshacer (con los ids que devolvió el 2) ─────────────────────────────
-- update public.workouts set parent_workout_id = null
-- where id in (/* ids devueltos por el 2 */) and source in ('machine_generated', 'llm_variation');
