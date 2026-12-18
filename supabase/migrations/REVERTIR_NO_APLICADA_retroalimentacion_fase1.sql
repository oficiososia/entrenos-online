-- ============================================================================
-- REVERTIR_NO_APLICADA_retroalimentacion_fase1.sql
--
-- Deshace PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql:
--   1. vuelve a crear `sugerencias_decisiones` (VACÍA: sus filas eran todas
--      `mostrada`; lo decidido que se hubiera migrado vuelve a la tabla vieja
--      con la traducción inversa), con su RLS de 20261012100000;
--   2. devuelve `rgpd_mis_datos_privados` a su cuerpo de 20261110110000;
--   3. borra la función de purga y la tabla nueva.
-- El código de lib/ai/retroalimentacion/ es best-effort y sigue funcionando
-- sin la tabla (42P01/PGRST205 → no registra; el «＋» sugiere sin historial).
-- Para volver a ESCRIBIR en la tabla vieja hay que revertir también el código
-- (commit «absorber sugerencias_decisiones»).
-- ============================================================================

begin;

-- ── 1. La tabla vieja, tal como la creó 20261012100000 ─────────────────────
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

insert into public.sugerencias_decisiones
  (periodization_id, athlete_id, microcycle_id, coach_id, fecha, dia_semana, disciplina, fase, regla,
   workout_id, familia, copiar_de, porque, desenlace, assignment_id, creado_en, decidido_en)
select (d.entrada->>'periodization_id')::uuid, d.athlete_id, (d.entrada->>'microcycle_id')::uuid, d.coach_id,
       (d.entrada->>'fecha')::date, (d.entrada->>'dia_semana')::smallint, d.disciplina, d.entrada->>'fase',
       d.entrada->>'regla', (d.propuesto->>'workout_id')::integer, d.propuesto->>'familia',
       (d.propuesto->>'copiar_de')::uuid, d.propuesto->>'porque',
       case d.desenlace when 'aceptada' then 'puesta'
                        when 'deshecha' then case when (d.diferencia->>'quitada')::boolean then 'quitada' else 'mostrada' end
                        else d.desenlace end,
       case when d.fuente_tabla = 'workout_assignments' then d.fuente_id::uuid end,
       d.creado_en, case when d.desenlace = 'deshecha' and not coalesce((d.diferencia->>'quitada')::boolean, false) then null else d.decidido_en end
  from public.decisiones_del_entrenador d
 where d.punto = 'sugeridor_hueco'
   and d.desenlace <> 'mostrada'
   and d.athlete_id is not null
   and d.entrada ? 'periodization_id' and d.entrada ? 'microcycle_id'
   and exists (select 1 from public.periodizations p where p.id = (d.entrada->>'periodization_id')::uuid)
   and exists (select 1 from public.microcycles m where m.id = (d.entrada->>'microcycle_id')::uuid);

-- ── 2. La descarga, como estaba ─────────────────────────────────────────────
create or replace function public.rgpd_mis_datos_privados(p_tabla text, p_desde integer, p_cuantas integer)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_mias  uuid[] := public.fn_mis_atletas_ids();
  v_desde integer := greatest(coalesce(p_desde, 0), 0);
  v_n     integer := least(greatest(coalesce(p_cuantas, 1000), 1), 1000);
begin
  if (select auth.uid()) is null then
    raise exception 'sin sesión' using errcode = '42501';
  end if;

  case p_tabla
    when 'athlete_injuries' then
      return query select to_jsonb(t) from public.athlete_injuries t
        where t.athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'injury_adjustments' then
      return query select to_jsonb(t) from public.injury_adjustments t
        where t.athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'injury_race_decisions' then
      return query select to_jsonb(t) from public.injury_race_decisions t
        where t.athlete_id = any (v_mias) order by t.injury_id, t.carrera_id offset v_desde limit v_n;
    when 'athlete_family_progress' then
      return query select to_jsonb(t) from public.athlete_family_progress t
        where t.athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'group_slot_overrides' then
      return query select to_jsonb(t) from public.group_slot_overrides t
        where t.athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'sugerencias_decisiones' then
      return query select to_jsonb(t) from public.sugerencias_decisiones t
        where t.athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'corpus_identidad' then
      return query select to_jsonb(t) from public.corpus_identidad t
        where t.athlete_id = any (v_mias) order by t.perfil_id, t.athlete_id offset v_desde limit v_n;
    when 'grupo_avisos_enviados' then
      return query select to_jsonb(t) from public.grupo_avisos_enviados t
        where t.destinatario_athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'grupo_metas_referencias' then
      return query select to_jsonb(t) from private.grupo_metas_referencias t
        where t.athlete_id = any (v_mias) order by t.group_id, t.mes, t.clave, t.athlete_id offset v_desde limit v_n;
    else
      raise exception 'rgpd_mis_datos_privados: tabla no permitida' using errcode = '22023';
  end case;
end $$;

-- ── 3. Fuera lo nuevo ───────────────────────────────────────────────────────
drop function if exists public.decisiones_purgar(text, timestamptz, timestamptz);
drop table if exists public.decisiones_del_entrenador;

commit;
