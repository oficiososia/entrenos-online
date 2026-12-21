-- La cola del reloj se vacía también cuando cambia lo que viaja DENTRO de una
-- sesión sin tocar su asignación (errores-pro 2026-12, «sin arreglar»):
--
--   · el entreno de la biblioteca (`workouts`) o sus bloques (`workout_blocks`:
--     calentamiento y vuelta a la calma por defecto);
--   · las piezas de una sesión (`session_segments`: la sesión de varias partes,
--     los calentamientos y vueltas a la calma, los tramos de un brick);
--   · los umbrales del atleta (`athlete_thresholds`).
--
-- La 20261220170000 (aplicada el 21-dic) ya vacía la cola cuando cambia una
-- asignación (B9). Esto es lo mismo un paso más adentro: se borran de
-- `reloj_preparados` los eventos (`eo-<asignación>` y sus tramos
-- `eo-<asignación>-tN`) de las asignaciones que usan lo cambiado; en los
-- umbrales, todo lo preparado de los planes de ese atleta. Lo borrado se vuelve
-- a preparar al abrir la Temporada; hasta entonces el cron no lo manda (mejor
-- no mandar que mandar la versión vieja). Lo ya mandado a intervals.icu no se
-- toca.
--
-- APLICADA el 21-dic-2026 (con workouts.block_id; la primera versión leía un
-- workout_blocks.workout_id que no existe). Deshacer: REVERTIR_NO_APLICADA_reloj_invalidar_por_biblioteca_y_umbrales.sql.
-- Test: lib/temporada/reloj-invalidar-biblioteca-migracion.test.ts (PGlite).

begin;

-- Las asignaciones que usan un entreno: directa, por el hueco del grupo o como
-- parte de una sesión de varias piezas.
create or replace function public.reloj_asignaciones_del_entreno(p_workout_ids integer[])
returns uuid[]
language sql
stable
security definer
set search_path to 'public', 'pg_catalog'
as $function$
  select coalesce(array_agg(distinct a.id), '{}'::uuid[])
    from public.workout_assignments a
   where a.workout_id = any(p_workout_ids)
      or a.group_slot_id in (select s.id from public.group_plan_slots s where s.workout_id = any(p_workout_ids))
      or a.session_id in (select g.session_id from public.session_segments g where g.workout_id = any(p_workout_ids));
$function$;

-- Las asignaciones que usan una sesión (de piezas): como sesión, como
-- calentamiento o vuelta a la calma elegidos, o por defecto del bloque de su entreno.
create or replace function public.reloj_asignaciones_de_la_sesion(p_session_ids uuid[])
returns uuid[]
language sql
stable
security definer
set search_path to 'public', 'pg_catalog'
as $function$
  select coalesce(array_agg(distinct x), '{}'::uuid[]) from (
    select a.id as x
      from public.workout_assignments a
     where a.session_id = any(p_session_ids)
        or a.override_warmup_session_id = any(p_session_ids)
        or a.override_cooldown_session_id = any(p_session_ids)
    union all
    select unnest(public.reloj_asignaciones_del_entreno(array(
      select w.id
        from public.workouts w
        join public.workout_blocks b on b.id = w.block_id
       where b.default_warmup_session_id = any(p_session_ids)
          or b.default_cooldown_session_id = any(p_session_ids)
    )))
  ) t;
$function$;

-- Borra de la cola los eventos de esas asignaciones (y los tramos de un brick).
create or replace function public.reloj_quitar_de_la_cola(p_assignment_ids uuid[])
returns void
language sql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
  delete from public.reloj_preparados r
   where exists (
     select 1 from unnest(p_assignment_ids) as a(id)
      where r.external_id = 'eo-' || a.id::text
         or r.external_id like 'eo-' || a.id::text || '-t%'
   );
$function$;

-- OLD y NEW se leen como jsonb y solo cuando existen (INSERT no tiene OLD;
-- DELETE no tiene NEW), como hace `reloj_invalidar_por_asignacion`.
create or replace function public.reloj_invalidar_por_entreno()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  o jsonb;
  n jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then o := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then n := to_jsonb(new); end if;
  if tg_op = 'UPDATE' and o = n then
    return null;
  end if;
  if tg_table_name = 'workouts' then
    perform public.reloj_quitar_de_la_cola(public.reloj_asignaciones_del_entreno(
      array_remove(array[(o->>'id')::integer, (n->>'id')::integer], null)));
  elsif tg_table_name = 'workout_blocks' then
    -- El bloque es del entreno al revés: workouts.block_id → workout_blocks.id.
    perform public.reloj_quitar_de_la_cola(public.reloj_asignaciones_del_entreno(array(
      select w.id from public.workouts w
       where w.block_id = any(array_remove(array[(o->>'id')::integer, (n->>'id')::integer], null)))));
  elsif tg_table_name = 'session_segments' then
    perform public.reloj_quitar_de_la_cola(public.reloj_asignaciones_de_la_sesion(
      array_remove(array[(o->>'session_id')::uuid, (n->>'session_id')::uuid], null)));
  end if;
  return null;
end;
$function$;

create or replace function public.reloj_invalidar_por_umbrales()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  o jsonb;
  n jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then o := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then n := to_jsonb(new); end if;
  if tg_op = 'UPDATE' and o = n then
    return null;
  end if;
  delete from public.reloj_preparados r
   where r.periodization_id in (
     select p.id from public.periodizations p
      where p.athlete_id in ((o->>'athlete_id')::uuid, (n->>'athlete_id')::uuid)
   );
  return null;
end;
$function$;

revoke all on function public.reloj_asignaciones_del_entreno(integer[]) from public, anon, authenticated;
revoke all on function public.reloj_asignaciones_de_la_sesion(uuid[]) from public, anon, authenticated;
revoke all on function public.reloj_quitar_de_la_cola(uuid[]) from public, anon, authenticated;
revoke all on function public.reloj_invalidar_por_entreno() from public, anon, authenticated;
revoke all on function public.reloj_invalidar_por_umbrales() from public, anon, authenticated;

drop trigger if exists reloj_invalidar_por_entreno on public.workouts;
create trigger reloj_invalidar_por_entreno
  after update or delete on public.workouts
  for each row execute function public.reloj_invalidar_por_entreno();

drop trigger if exists reloj_invalidar_por_entreno on public.workout_blocks;
create trigger reloj_invalidar_por_entreno
  after insert or update or delete on public.workout_blocks
  for each row execute function public.reloj_invalidar_por_entreno();

drop trigger if exists reloj_invalidar_por_entreno on public.session_segments;
create trigger reloj_invalidar_por_entreno
  after insert or update or delete on public.session_segments
  for each row execute function public.reloj_invalidar_por_entreno();

drop trigger if exists reloj_invalidar_por_umbrales on public.athlete_thresholds;
create trigger reloj_invalidar_por_umbrales
  after insert or update or delete on public.athlete_thresholds
  for each row execute function public.reloj_invalidar_por_umbrales();

commit;
