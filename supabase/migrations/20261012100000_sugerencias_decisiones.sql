-- =============================================================================
-- Planificador de semanas · REGISTRO DE DECISIONES del sugeridor (SIN APLICAR)
-- =============================================================================
--
-- QUÉ
--   Una fila por cada sugerencia que el sugeridor de huecos ENSEÑA al
--   entrenador (el «＋» de un día en la vista de semanas), con su desenlace:
--     · mostrada   — la vio y no hizo nada (todavía);
--     · puesta     — pulsó «Poner» (assignment_id = la sesión creada);
--     · descartada — pulsó «Descartar»;
--     · editada    — la puso y después cambió su estructura;
--     · quitada    — la puso y después la quitó.
--   Con el contexto mínimo para aprender: plan, atleta, semana, día,
--   disciplina, fase, entreno sugerido, familia y la REGLA que lo propuso.
--
-- PARA QUÉ
--   Es la semilla del aprendizaje: la regla (d) del sugeridor
--   (lib/periodization/sugeridor-de-huecos.ts) cuenta, por fase × disciplina ×
--   familia, cuántas veces la puso y cuántas la descartó, y sube o hunde (al
--   final, nunca oculta) esas sugerencias. Sin LLM: un recuento.
--
-- SIN APLICAR, EL CÓDIGO FUNCIONA IGUAL
--   lib/periodization/registro-de-sugerencias.ts comprueba si la tabla existe
--   (42P01 / PGRST205). Si no, el sugeridor sugiere igual, no registra nada y
--   la regla (d) no pesa. Nada se rompe.
--
-- RLS: el entrenador solo ve y escribe las decisiones de los planes de SUS
-- atletas (mismo patrón que `plan_warnings` y `lotes_automaticos`).
--
-- Reversible:  drop table public.sugerencias_decisiones;
-- =============================================================================

create table if not exists public.sugerencias_decisiones (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  coach_id uuid default auth.uid(),
  fecha date not null,
  -- 1 = lunes … 7 = domingo (ISO), para aprender por día de la semana.
  dia_semana smallint not null check (dia_semana between 1 and 7),
  disciplina text not null check (disciplina in ('natacion', 'carrera', 'ciclismo', 'fuerza')),
  -- `training_phases.code` del bloque de esa semana.
  fase text not null,
  regla text not null check (regla in ('semana_anterior', 'fase_y_semana', 'nivel')),
  workout_id integer references public.workouts(id) on delete set null,
  -- La escalera del catálogo (`fam:<family_id>`), el entreno (`w:<id>`) o `fuerza`.
  familia text,
  -- La sesión de la semana anterior que se proponía copiar (regla a). Sin FK:
  -- es contexto, y la sesión origen puede borrarse sin que esto deba cambiar.
  copiar_de uuid,
  porque text,
  desenlace text not null default 'mostrada'
    check (desenlace in ('mostrada', 'puesta', 'descartada', 'editada', 'quitada')),
  assignment_id uuid references public.workout_assignments(id) on delete set null,
  creado_en timestamptz not null default now(),
  decidido_en timestamptz
);

comment on table public.sugerencias_decisiones is
  'Cada sugerencia del sugeridor de huecos que vio el entrenador y qué hizo con ella (puesta / descartada / editada / quitada). Semilla del aprendizaje por reglas; ver lib/periodization/registro-de-sugerencias.ts.';

-- La regla (d) lee por entrenador y fase; el desenlace posterior se busca por sesión.
create index if not exists sugerencias_decisiones_coach_fase
  on public.sugerencias_decisiones (coach_id, fase, disciplina);
create index if not exists sugerencias_decisiones_plan_reciente
  on public.sugerencias_decisiones (periodization_id, creado_en desc);
create index if not exists sugerencias_decisiones_assignment
  on public.sugerencias_decisiones (assignment_id)
  where assignment_id is not null;

alter table public.sugerencias_decisiones enable row level security;

drop policy if exists sugerencias_decisiones_owner on public.sugerencias_decisiones;
create policy sugerencias_decisiones_owner on public.sugerencias_decisiones
  for all
  using (
    exists (
      select 1
      from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = sugerencias_decisiones.periodization_id
        and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = sugerencias_decisiones.periodization_id
        and a.coach_id = (select auth.uid())
    )
  );
