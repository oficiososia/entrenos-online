-- Deshace 20261223110000_reloj_invalidar_por_biblioteca_y_umbrales.sql. La cola
-- vuelve a vaciarse solo cuando cambia una asignación (B9, la 170000).
begin;
drop trigger if exists reloj_invalidar_por_umbrales on public.athlete_thresholds;
drop trigger if exists reloj_invalidar_por_entreno on public.session_segments;
drop trigger if exists reloj_invalidar_por_entreno on public.workout_blocks;
drop trigger if exists reloj_invalidar_por_entreno on public.workouts;
drop function if exists public.reloj_invalidar_por_umbrales();
drop function if exists public.reloj_invalidar_por_entreno();
drop function if exists public.reloj_quitar_de_la_cola(uuid[]);
drop function if exists public.reloj_asignaciones_de_la_sesion(uuid[]);
drop function if exists public.reloj_asignaciones_del_entreno(integer[]);
commit;
