-- =============================================================================
-- Funciona-3 · DESHACER la última pasada automática (SIN APLICAR)
-- =============================================================================
--
-- QUÉ
--   Una fila por cada pasada automática que escribe en el calendario de un plan
--   («Rellenar», «Regenerar», «Completar semana», «Duplicar semana» y
--   «Rellenar» del horizonte). Guarda lo justo para deshacerla con un clic:
--     · creadas            — ids de `workout_assignments` que la pasada creó
--                            (se borran al deshacer);
--     · borradas           — filas completas que la pasada borró, con sus
--                            `strength_session_items` (se reinsertan con su id);
--     · rejilla_creada     — celdas de `microcycle_zone_distribution` que la
--                            pasada creó (se borran);
--     · rejilla_antes      — celdas que la pasada cambió o borró, con su valor
--                            de antes (se restauran);
--     · sellos_antes       — `microcycles.materialized_at` que la pasada puso
--                            (se vuelven a dejar como estaban, para que el
--                            horizonte pueda volver a proponer esas semanas).
--
-- POR QUÉ ASÍ Y NO CON UN `batch_id` EN workout_assignments
--   El código hace una FOTO del plan antes y después de la pasada y guarda la
--   diferencia (lib/periodization/lotes-deshacer.ts). No hace falta tocar el
--   motor (2.500 líneas, cinco caminos de INSERT) ni añadir columnas a la
--   tabla más escrita de la app, y la diferencia captura TAMBIÉN lo que la
--   pasada borró, que un `batch_id` no ve.
--
-- SIN APLICAR, EL CÓDIGO FUNCIONA IGUAL
--   Antes de cada pasada se comprueba si la tabla existe; si no (42P01 /
--   PGRST205), la pasada corre como siempre y la pantalla no ofrece
--   «Deshacer». Nada se rompe.
--
-- RLS: el entrenador solo ve y escribe los lotes de los planes de SUS atletas
-- (mismo patrón que `plan_warnings`).
--
-- Reversible:  drop table public.lotes_automaticos;
-- =============================================================================

create table if not exists public.lotes_automaticos (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  tipo text not null
    check (tipo in ('rellenar', 'regenerar', 'completar_semana', 'duplicar', 'horizonte')),
  resumen text,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  creadas uuid[] not null default '{}',
  borradas jsonb not null default '[]'::jsonb,
  rejilla_creada jsonb not null default '[]'::jsonb,
  rejilla_antes jsonb not null default '[]'::jsonb,
  sellos_antes jsonb not null default '[]'::jsonb,
  deshecho_en timestamptz
);

comment on table public.lotes_automaticos is
  'Una fila por pasada automática sobre el calendario de un plan, con lo necesario para deshacerla (Funciona-3). Ver lib/periodization/lotes-deshacer.ts.';

create index if not exists lotes_automaticos_plan_reciente
  on public.lotes_automaticos (periodization_id, creado_en desc);

alter table public.lotes_automaticos enable row level security;

drop policy if exists lotes_automaticos_owner on public.lotes_automaticos;
create policy lotes_automaticos_owner on public.lotes_automaticos
  for all
  using (
    exists (
      select 1
      from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = lotes_automaticos.periodization_id
        and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = lotes_automaticos.periodization_id
        and a.coach_id = (select auth.uid())
    )
  );
