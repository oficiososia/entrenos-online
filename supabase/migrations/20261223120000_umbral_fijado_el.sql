-- El umbral con su fecha: cuándo lo fijó el entrenador (21-dic-2026). NO APLICADA.
--
-- Deshacer: REVERTIR_NO_APLICADA_umbral_fijado_el.sql.
-- Test: lib/athletes/migracion-umbral-fijado-el.test.ts (PGlite).
--
-- Para qué: la pantalla Zonas de la app del atleta dice «Fijado el 3 dic por
-- tu entrenador» debajo de cada umbral. `updated_at` no sirve para eso: lo
-- reescribe cualquier guardado de la fila (las notas, el mismo número otra
-- vez). Esta columna solo cambia cuando cambia EL NÚMERO.
--
-- Qué hace:
--   1. `athlete_thresholds.umbral_fijado_at` (timestamptz, nullable).
--   2. Un disparador BEFORE INSERT OR UPDATE que la pone a `now()` al crear la
--      fila y cada vez que cambia `threshold_pace_seconds` o
--      `threshold_cycling_decimal`; si no cambian, conserva la que había (nadie
--      la escribe a mano: lo que mande el cliente se ignora). El upsert de
--      `guardar-umbral-core.ts` (insert … on conflict do update) pasa por los
--      dos.
--   3. Sin relleno: las filas de antes se quedan en null, porque no sabemos
--      cuándo se fijó su número (su `updated_at` puede ser de otro guardado).
--      La app no enseña fecha si es null. Se irá llenando con cada cambio.
--
-- RLS: no cambia. El atleta ya lee su fila (`athlete_thresholds_athlete_read`,
-- 20261011110000) y con ella la columna nueva; escribir sigue siendo del
-- entrenador.

begin;

alter table public.athlete_thresholds
  add column if not exists umbral_fijado_at timestamptz;

comment on column public.athlete_thresholds.umbral_fijado_at is
  'Cuándo se fijó el número del umbral (ritmo o W/kg). La pone el disparador athlete_thresholds_umbral_fijado_at al crear la fila y al cambiar el número; null en las filas de antes del 21-dic-2026.';

create or replace function public.fn_athlete_thresholds_umbral_fijado_at()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if tg_op = 'INSERT' then
    new.umbral_fijado_at := now();
  elsif new.threshold_pace_seconds is distinct from old.threshold_pace_seconds
     or new.threshold_cycling_decimal is distinct from old.threshold_cycling_decimal then
    new.umbral_fijado_at := now();
  else
    new.umbral_fijado_at := old.umbral_fijado_at;
  end if;
  return new;
end;
$$;

comment on function public.fn_athlete_thresholds_umbral_fijado_at() is
  'Disparador de athlete_thresholds: umbral_fijado_at = now() al crear la fila o cambiar el número; si no, la de antes.';

drop trigger if exists athlete_thresholds_umbral_fijado_at on public.athlete_thresholds;
create trigger athlete_thresholds_umbral_fijado_at
  before insert or update on public.athlete_thresholds
  for each row execute function public.fn_athlete_thresholds_umbral_fijado_at();

commit;
