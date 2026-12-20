-- Lo HECHO en cada serie de una sesión de fuerza (20-dic-2026).
--
-- Deshacer: REVERTIR_NO_APLICADA_strength_set_logs.sql.
--
-- La prescripción ya existe: `strength_session_items` (una línea por ejercicio:
-- series, reps o segundos, % 1RM, descanso). Lo que el atleta hace hoy solo cabe
-- en la asignación (estado, RPE, sensación y comentario por
-- `athlete_log_assignment`). Con la fuerza guiada de la app del atleta apunta,
-- serie a serie, las repeticiones y el peso de verdad, y el entrenador lo lee.
--
-- Una fila = una serie hecha de una línea. `(item_id, set_no)` es única: volver a
-- marcar la serie 2 la corrige, no la duplica (el atleta hace upsert).
-- `assignment_id` va repetido a propósito: es por donde pasa la RLS (las mismas
-- funciones SECURITY DEFINER que `strength_session_items`) y por donde se lee la
-- sesión entera. Un disparador comprueba que la línea es de esa asignación.
--
-- La prescripción NO se copia aquí: se compara con su línea. Si el entrenador
-- borra la línea, sus series se van con ella (cascade), igual que si borra la
-- asignación.

begin;

create table public.strength_set_logs (
  id            bigint generated always as identity primary key,
  assignment_id uuid not null
                  references public.workout_assignments(id) on delete cascade,
  item_id       bigint not null
                  references public.strength_session_items(id) on delete cascade,
  -- Número de serie, 1-based, dentro de la línea.
  set_no        smallint not null check (set_no between 1 and 50),
  -- Lo hecho. Todo opcional: una plancha no tiene reps ni kg, una sentadilla con
  -- el propio cuerpo no tiene kg. `null` no es 0.
  reps_done     smallint check (reps_done between 0 and 500),
  load_kg       numeric(6,2) check (load_kg >= 0 and load_kg <= 1000),
  duration_s    integer check (duration_s between 0 and 7200),
  done_at       timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint strength_set_logs_item_set_key unique (item_id, set_no),
  constraint strength_set_logs_algo_hecho check (
    reps_done is not null or load_kg is not null or duration_s is not null
  )
);

comment on table public.strength_set_logs is
  'Series hechas por el atleta en la fuerza guiada. Una fila por (línea, nº de serie). La prescripción está en strength_session_items.';
comment on column public.strength_set_logs.load_kg is
  'Kilos de verdad levantados. null = sin carga (peso corporal) o no apuntada; nunca 0 por defecto.';

create index strength_set_logs_assignment_idx
  on public.strength_set_logs (assignment_id, item_id, set_no);

-- La línea tiene que ser de la asignación que dice la fila: si no, un atleta
-- podría colgar series de su asignación en la línea de otro.
create or replace function public.fn_strength_set_log_coherente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.strength_session_items i
    where i.id = new.item_id and i.assignment_id = new.assignment_id
  ) then
    raise exception 'la línea % no es de la asignación %', new.item_id, new.assignment_id
      using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.fn_strength_set_log_coherente() from public, anon, authenticated;

create trigger strength_set_logs_coherente
  before insert or update on public.strength_set_logs
  for each row execute function public.fn_strength_set_log_coherente();

alter table public.strength_set_logs enable row level security;

-- El atleta: lee y escribe las series de SUS asignaciones.
create policy strength_set_logs_athlete_select on public.strength_set_logs
  for select to authenticated
  using ((select public.fn_assignment_owned_by_athlete(assignment_id)));
create policy strength_set_logs_athlete_insert on public.strength_set_logs
  for insert to authenticated
  with check ((select public.fn_assignment_owned_by_athlete(assignment_id)));
create policy strength_set_logs_athlete_update on public.strength_set_logs
  for update to authenticated
  using ((select public.fn_assignment_owned_by_athlete(assignment_id)))
  with check ((select public.fn_assignment_owned_by_athlete(assignment_id)));
create policy strength_set_logs_athlete_delete on public.strength_set_logs
  for delete to authenticated
  using ((select public.fn_assignment_owned_by_athlete(assignment_id)));

-- El entrenador: solo lee las de sus atletas. Lo hecho lo escribe el atleta.
create policy strength_set_logs_coach_select on public.strength_set_logs
  for select to authenticated
  using ((select public.fn_assignment_managed_by_coach(assignment_id)));

-- Las tablas nuevas no heredan la del super admin (20261220100000_clubes.sql).
create policy super_admin_todo on public.strength_set_logs
  for all to authenticated
  using ((select public.fn_es_super_admin()))
  with check ((select public.fn_es_super_admin()));

revoke all on public.strength_set_logs from anon;
grant select, insert, update, delete on public.strength_set_logs to authenticated;

commit;
