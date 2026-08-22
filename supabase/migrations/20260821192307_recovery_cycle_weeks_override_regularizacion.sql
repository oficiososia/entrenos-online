-- Regularización de periodizations.recovery_cycle_weeks_override (hallazgos
-- C-5 y R-10 del diseño D3, 2026-08-21): la columna existía en el proyecto
-- remoto (lib/database.types.ts la trae y fetch-foto-core.ts la lee) pero se
-- creó FUERA del control de migraciones — un `db reset` la perdería y la
-- cabecera del plan rompería — y nunca tuvo escritor. Este fichero la vuelve
-- reproducible ahora que ESTRENA escritor (upsertRecoveryCycleOverride,
-- app/(app)/periodization/[id]/foto-actions.ts).
--
-- SEMÁNTICA (decisión del entrenador, 2026-08-21): N = semanas de CARGA antes
-- de la descarga («3» = patrón 3+1, ciclo de 4). Cascada de resolución
-- plan → atleta → doctrina por fase: lib/periodization/ciclo-de-recuperacion.ts.
--
-- El CHECK original (creado a mano) solo admitía {3,4}; se ENSANCHA a 2-8 para
-- casar con el rango que la ficha del atleta valida desde siempre
-- (lib/athletes/field-actions.ts: recovery_cycle_weeks 2-8) — un override por
-- plan más estrecho que el campo del atleta era incoherente. Seguro: 0 filas
-- con valor en el momento de aplicar (verificado).

alter table public.periodizations
  add column if not exists recovery_cycle_weeks_override integer;

alter table public.periodizations
  drop constraint if exists periodizations_recovery_cycle_weeks_override_check;

alter table public.periodizations
  add constraint periodizations_recovery_cycle_weeks_override_check
  check (
    recovery_cycle_weeks_override is null
    or recovery_cycle_weeks_override between 2 and 8
  );

comment on column public.periodizations.recovery_cycle_weeks_override is
  'Override POR PLAN del ciclo de recuperación: N semanas de carga por 1 de descarga (3 = patrón 3+1). NULL = hereda de athletes.recovery_cycle_weeks; sin ninguno, la cadencia la decide la fase (doctrina). Escritor: upsertRecoveryCycleOverride (foto-actions.ts). Resolutor: lib/periodization/ciclo-de-recuperacion.ts.';
