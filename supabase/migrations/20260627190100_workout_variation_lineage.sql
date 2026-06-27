-- Linaje de variaciones de workout (parent_workout_id + source).
--
-- NOTA IMPORTANTE: la RPC `create_workout_and_assign` YA EXISTE en la BD desde
-- la migración 20260606065418_rpc_create_workout_and_assign con la firma
-- `create_workout_and_assign(uuid) returns table(workout_id int, assignment_id uuid)`,
-- y `proposals-actions.ts` ya la usa. La versión inicial de esta migración la
-- recreaba con otra firma `(uuid, text, int) returns json`, lo que habría
-- creado un OVERLOAD en conflicto y vuelto AMBIGUA la llamada de 1 argumento.
-- Por eso esta migración NO toca la función: solo añade el linaje (columnas),
-- que son aditivas e idempotentes y de momento las usa el código nuevo de forma
-- opcional. Si en el futuro se quiere que la RPC fije parent_workout_id/source,
-- hay que ALTERAR la función EXISTENTE (misma firma), no crear un overload.

alter table public.workouts
  add column if not exists parent_workout_id int
    references public.workouts(id) on delete set null;

alter table public.workouts
  add column if not exists source text;

-- Check suave (forgiving): permite NULL (catálogo histórico) y los 3 orígenes
-- conocidos.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'workouts_source_check'
  ) then
    alter table public.workouts
      add constraint workouts_source_check
      check (source is null or source in ('coach', 'llm_variation', 'voice'));
  end if;
end $$;

create index if not exists workouts_parent_workout_id_idx
  on public.workouts (parent_workout_id);

comment on column public.workouts.parent_workout_id is
  'Workout base del que deriva esta variación (LLM/voz). NULL = workout original de catálogo.';
comment on column public.workouts.source is
  'Origen del workout: coach | llm_variation | voice. NULL = histórico/catálogo.';
