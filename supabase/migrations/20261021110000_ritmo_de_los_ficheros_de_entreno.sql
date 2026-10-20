-- =============================================================================
-- Importador de TrainingPeaks · el RITMO de las carreras de los ficheros (SIN APLICAR)
-- =============================================================================
--
-- ⚠ SIN APLICAR. La aplica el dueño en el editor SQL de Supabase. Va DESPUÉS de
--   20261015150000 (`trainingpeaks_mmp`, en producción) y de 20261021100000
--   (`np_watts`, la misma tabla).
--
--   Sin ella, el código nuevo:
--     · la curva de picos de carrera (`fetchAthletePicos`,
--       `lib/strava/coach-queries.ts`) lee la tabla sin la columna `ritmo` y va
--       con lo que hay (streams de Strava e intervals.icu, best efforts): las
--       carreras que solo están en TrainingPeaks no salen en ella.
--
-- QUÉ
--   `trainingpeaks_mmp.ritmo`: el mejor tiempo por DISTANCIA de una carrera
--   (`{"400": 82, "1000": 221, "5000": 1210}`, metros → segundos), calculado
--   EN EL NAVEGADOR de la velocidad de su fichero .FIT con la misma cuenta que
--   la curva hace con los streams (`lib/strava/picos-de-carrera.ts`,
--   `ritmoDeRegistrosFit`). Es la «Peaks - Pace: Run» de TrainingPeaks.
--
--   Una carrera sin potenciómetro no tiene MMP: por eso `mmp` deja de ser
--   obligatoria, y cada fila tiene que traer al menos una de las dos.
--
-- POR QUÉ AQUÍ
--   Lo mismo que la MMP y la NP: es del FICHERO, lleva su sello y deshacer la
--   importación que lo guardó se la lleva. Ninguna tabla nueva: es lo agregado
--   del mismo fichero.
--
-- COMPLETAR LO QUE FALTA
--   Las filas guardadas antes no tienen ritmo. Como con `np_watts`, volver a
--   dar el ZIP de ficheros lo COMPLETA solo donde `ritmo` es null (lo guardado
--   no se pisa). Y la MMP de bici: las guardadas antes del 20-oct acaban en
--   1 h (les faltan 2, 30 y 90 min, 2 h y 3 h); el mismo ZIP las AMPLÍA con
--   esas duraciones sin cambiar las que ya tienen. Para eso el entrenador
--   puede actualizar las columnas `ritmo` y `mmp` y nada más
--   (`entrenos-core.ts`, `completarLoQueFalta`).
--
-- ⚠ LLEVA `alter column mmp drop not null`: el MCP de Supabase
--   (`apply_migration`) rechaza las sentencias con `drop`. Hay que PEGARLA
--   entera en el editor SQL. Ese `drop not null` no borra nada: solo deja de
--   exigir la MMP (una carrera sin potenciómetro trae solo su ritmo), y la
--   CHECK `trainingpeaks_mmp_algo` sigue exigiendo una de las dos.
--
-- CÓMO REVERTIR
--   alter table public.trainingpeaks_mmp drop constraint if exists trainingpeaks_mmp_algo;
--   alter table public.trainingpeaks_mmp drop constraint if exists trainingpeaks_mmp_ritmo_forma;
--   alter table public.trainingpeaks_mmp drop column if exists ritmo;
--   revoke update (ritmo, mmp) on table public.trainingpeaks_mmp from authenticated;
--   (y `alter column mmp set not null` si no hay filas sin MMP.)
--
-- IDEMPOTENTE: `add column if not exists`, las CHECK solo si no están
-- (pg_constraint), y `drop not null`/`grant` se pueden repetir.
-- =============================================================================

begin;

alter table public.trainingpeaks_mmp
  add column if not exists ritmo jsonb;

alter table public.trainingpeaks_mmp
  alter column mmp drop not null;

-- Las dos CHECK, solo si no están (sin `drop`: re-ejecutarla no las toca).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.trainingpeaks_mmp'::regclass and conname = 'trainingpeaks_mmp_ritmo_forma'
  ) then
    alter table public.trainingpeaks_mmp
      add constraint trainingpeaks_mmp_ritmo_forma
        check (
          ritmo is null
          or (
            jsonb_typeof(ritmo) = 'object'
            and ritmo <> '{}'::jsonb
            and not jsonb_path_exists(ritmo, '$.keyvalue() ? (!(@.key like_regex "^[1-9][0-9]{0,5}$"))')
            and not jsonb_path_exists(ritmo, '$.* ? (@.type() != "number" || @ <= 0)')
          )
        );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.trainingpeaks_mmp'::regclass and conname = 'trainingpeaks_mmp_algo'
  ) then
    alter table public.trainingpeaks_mmp
      add constraint trainingpeaks_mmp_algo
        check (mmp is not null or ritmo is not null);
  end if;
end
$$;

comment on column public.trainingpeaks_mmp.ritmo is
  'Mejor tiempo por distancia de una carrera (metros → segundos), de la velocidad de su .FIT (lib/strava/picos-de-carrera.ts). Lo lee la curva de picos de carrera. Null = no es carrera o fichero guardado antes de 20261021110000.';

-- Completar al volver a dar el ZIP: el ritmo donde es null, y la MMP AMPLIADA
-- con las duraciones que le faltan (las guardadas antes del 20-oct acaban en
-- 1 h; el código añade 2, 30 y 90 min, 2 h y 3 h sin cambiar las que hay:
-- `ampliarMmp`, lib/strava/mmp-guardada.ts).
grant update (ritmo, mmp) on table public.trainingpeaks_mmp to authenticated;

commit;
