-- ============================================================================
-- APLICADA 2026-08-27. CUATRO títulos de familia, de los 44 que proponía
-- PROPUESTA_NO_APLICADA_titulos_por_familia.sql. Los otros 40 se DESCARTAN.
--
-- POR QUÉ SOLO CUATRO — el chequeo del 2026-08-27 tumbó la propuesta entera.
-- Su premisa estaba mal: una familia no son diez peldaños, son diez niveles ×
-- ~diez ≈ cien, con entre 3 y 45 formas distintas dentro. Los títulos se
-- escribieron mirando UN peldaño de N10 y se colgaban de los otros noventa y
-- nueve. Pasan 13 de 40, y nueve de esos ya eran el nombre de hoy.
--
-- El peor afirma lo CONTRARIO de lo que hay:
--   ciclismo·Z6·mantenimiento decía «…en llano» — 20 de sus 100 peldaños dicen
--   llano; los otros 80 dicen `cuesta 3-4%` o `cuesta 5-7%`.
-- Y hay dos que fallan en direcciones opuestas: carrera·Z3 dice «Minutos» y
-- N1-N9 van en METROS; carrera·Z4·mantenimiento vale en N1 y falla en N10.
-- La lista de los 27 con su notación al lado: scripts/eval/_titulos-propuestos.md §8.
--
-- ── LO QUE NO SE APLICA DE LA PROPUESTA, Y POR QUÉ IMPORTA ──────────────────
--
-- · El `update workout_blocks set name = null` VACÍA LOS 166, todos, no «los
--   que no son títulos» (medido con sus propias regex en Postgres: sobreviven
--   0). Y `lib/search/global-search.ts:251` filtra con `.ilike("name", …)`, que
--   nunca casa contra NULL: el buscador global habría pasado de encontrar 166
--   bloques a ninguno.
--
-- · El cambio de lectura en la app. Desde e7013bc (2026-08-18)
--   `rasgoDeLaEscalera` ya calcula el título por nivel y solo nombra el rasgo
--   cuando TODOS los peldaños coinciden; si no, calla y deja la coordenada.
--   Colgar `family.name` por delante sustituiría un título correcto y calculado
--   por uno fijo y equivocado en 27 de 40 familias.
--   La avería que motivó la propuesta —el bloque 512 enseñando 1.294 caracteres
--   que empezaban por «CORREGIDO 2026-08-12 --»— YA ESTÁ ARREGLADA: hoy titula
--   «Natación series de 100 en Z3 para activar y recuperar», 53 caracteres.
--   Verificado en pantalla.
--
-- ── ESTAS CUATRO SÍ ─────────────────────────────────────────────────────────
-- Porque su afirmación es UNÁNIME en la familia entera. Verificado contra la
-- notación el 2026-08-27, 10 de 10 peldaños en cada una:
--   ciclismo·Z4·desarrollo_activar ... 10/10 dicen «subiendo puerto»
--   ciclismo·Z4·mantenimiento ........ 10/10 dicen «llano»
--   natacion·Z1·desarrollo_activar ... 10/10 dicen «continuo»
--   natacion·Z3·desarrollo_activar ... 10/10 llevan «100 Z3»
--
-- Cada update va guardado por el nombre de hoy: idempotente, y no pisa nada que
-- alguien haya cambiado entretanto. Y se comprueba al final que
-- `workout_blocks.name` sigue en sus 166.
-- ============================================================================
do $$
declare
  v_tocadas int := 0;
  v_n int;
begin
  with f as (
    select fam.id from public.workout_families fam
    join public.disciplines d on d.id = fam.discipline_id
    join public.zones z       on z.id = fam.zone_id
    join public.objectives o  on o.id = fam.objective_id
    where d.code = 'ciclismo' and z.code = 'Z4' and o.code = 'desarrollo_activar'
  )
  update public.workout_families set name = 'Umbral subiendo puerto', updated_at = now()
   where id in (select id from f) and name = 'Activar y recuperar · Ciclismo Z4';
  get diagnostics v_n = row_count; v_tocadas := v_tocadas + v_n;

  with f as (
    select fam.id from public.workout_families fam
    join public.disciplines d on d.id = fam.discipline_id
    join public.zones z       on z.id = fam.zone_id
    join public.objectives o  on o.id = fam.objective_id
    where d.code = 'ciclismo' and z.code = 'Z4' and o.code = 'mantenimiento'
  )
  update public.workout_families set name = 'Minutos de umbral en llano', updated_at = now()
   where id in (select id from f) and name = 'Mantenimiento · Ciclismo Z4';
  get diagnostics v_n = row_count; v_tocadas := v_tocadas + v_n;

  with f as (
    select fam.id from public.workout_families fam
    join public.disciplines d on d.id = fam.discipline_id
    join public.zones z       on z.id = fam.zone_id
    join public.objectives o  on o.id = fam.objective_id
    where d.code = 'natacion' and z.code = 'Z1' and o.code = 'desarrollo_activar'
  )
  update public.workout_families set name = 'Natación suave continua', updated_at = now()
   where id in (select id from f) and name = 'Natación suave (recuperación)';
  get diagnostics v_n = row_count; v_tocadas := v_tocadas + v_n;

  with f as (
    select fam.id from public.workout_families fam
    join public.disciplines d on d.id = fam.discipline_id
    join public.zones z       on z.id = fam.zone_id
    join public.objectives o  on o.id = fam.objective_id
    where d.code = 'natacion' and z.code = 'Z3' and o.code = 'desarrollo_activar'
  )
  update public.workout_families set name = 'Series de 100 en Z3', updated_at = now()
   where id in (select id from f) and name = 'Activar y recuperar · Natación Z3';
  get diagnostics v_n = row_count; v_tocadas := v_tocadas + v_n;

  if v_tocadas <> 4 then
    raise exception 'ABORTA: se esperaban 4 familias renombradas, fueron %', v_tocadas;
  end if;

  select count(*) into v_n from public.workout_blocks where name is not null;
  if v_n <> 166 then
    raise exception 'ABORTA: workout_blocks.name debía quedarse en 166, hay %', v_n;
  end if;
end $$;
