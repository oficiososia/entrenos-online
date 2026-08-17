create table if not exists public.workout_week_steps (
  id           integer generated always as identity primary key,
  workout_id   integer not null references public.workouts(id) on delete cascade,
  week_in_meso smallint not null check (week_in_meso between 1 and 3),
  description  text not null check (btrim(description) <> ''),
  structure    jsonb,
  created_at   timestamptz not null default now(),
  unique (workout_id, week_in_meso)
);

comment on table public.workout_week_steps is
  'Eje PELDANO-SEMANA (doctrina-escalera.md 1): rampa semanal (semana 1..3) de UN peldano del catalogo (workouts.variation_index) hasta su entreno FINAL, que es el propio workouts.description ya existente. Cuelga de workouts (no columnas nuevas ahi) para que ninguna consulta existente que asuma una fila por (block_id, variation_index) cambie de forma. progression_rules NO puede derivar estas semanas (410/411 bloques NULL): es contenido a generar/guardar, igual que los peldanos. NO es workout_variations (esa tabla es el eje NIVEL via week_in_meso x level_n, huerfana, sin relacion con esto).';

comment on column public.workout_week_steps.week_in_meso is
  '1, 2 o 3. La semana final (columna FINAL del panel) NO vive aqui: es workouts.description del propio peldano.';

comment on column public.workout_week_steps.structure is
  'Estructura parseada opcional (mismo shape que workouts.structure). NULL permitido: hoy el panel solo guarda texto libre; parsear es trabajo futuro.';

create index if not exists workout_week_steps_workout_id_idx
  on public.workout_week_steps (workout_id);

alter table public.workout_week_steps enable row level security;

create or replace function public.fn_workout_week_step_writable(p_workout_id integer)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.workouts w
    join public.workout_blocks wb on wb.id = w.block_id
    where w.id = p_workout_id
      and exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'coach'
      )
  );
$$;

comment on function public.fn_workout_week_step_writable(integer) is
  'true si p_workout_id referencia un peldano real (workouts -> workout_blocks) Y el usuario autenticado es coach (profiles.role). SECURITY DEFINER para que el EXISTS sobre workouts/workout_blocks no reevalue sus propias policies RLS dentro de la policy de workout_week_steps (misma razon que los fn_* de 20260629110000 y 20260720120000 — evita la cascada que causo los timeouts 57014).';

revoke execute on function public.fn_workout_week_step_writable(integer) from anon, public;
grant execute on function public.fn_workout_week_step_writable(integer) to authenticated;

drop policy if exists "workout_week_steps_read_authenticated" on public.workout_week_steps;
create policy "workout_week_steps_read_authenticated"
  on public.workout_week_steps
  for select
  to authenticated
  using (true);

drop policy if exists "workout_week_steps_write_coach" on public.workout_week_steps;
create policy "workout_week_steps_write_coach"
  on public.workout_week_steps
  for all
  to authenticated
  using (public.fn_workout_week_step_writable(workout_id))
  with check (public.fn_workout_week_step_writable(workout_id));