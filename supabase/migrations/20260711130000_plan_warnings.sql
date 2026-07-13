-- Canal PERSISTIDO de avisos del motor de periodización (P1 it01: los edges
-- degradaban en silencio absoluto — el IM-a-8-semanas recibía un plan pulido
-- sin mención a la ventana insuficiente, el atleta sin datos recibía 11h/N5
-- inventados sin marcarse, y el plan sin evento forzaba fases sin comunicarlo).
-- El motor (fillFotoGridCore) escribe aquí en cada generación (delete+insert
-- idempotente por periodización); la UI de /periodization/[id] lo muestra.
create table if not exists public.plan_warnings (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  -- código estable del aviso (ventana_insuficiente | horas_asumidas |
  -- nivel_asumido | sin_evento | ...): permite dedupe y estilado por tipo.
  code text not null,
  message text not null,
  created_at timestamptz not null default now(),
  unique (periodization_id, code)
);

create index if not exists plan_warnings_periodization_idx
  on public.plan_warnings (periodization_id);

alter table public.plan_warnings enable row level security;

-- El coach dueño del atleta de la periodización ve y gestiona sus avisos.
create policy plan_warnings_owner on public.plan_warnings
  for all
  using (exists (
    select 1
    from public.periodizations p
    join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1
    from public.periodizations p
    join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_id and a.coach_id = auth.uid()
  ));
