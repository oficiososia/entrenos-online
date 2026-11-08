-- N-02 (QA 8-nov): el atleta puede RETIRAR una propuesta de umbral que aún no
-- ha resuelto su entrenador. Hasta ahora solo el entrenador podía resolverla
-- (policy `athlete_threshold_proposals_coach_resolve`) y una propuesta mal
-- escrita no tenía salida. SECURITY DEFINER como `athlete_propose_threshold`:
-- comprueba que quien llama ES ese atleta y solo toca filas `pending`.
-- LA APLICA EL DUEÑO en Supabase (la app no la necesita para arrancar: el botón
-- «Retirar» da un error claro hasta que exista).

create or replace function public.athlete_retirar_propuesta_umbral(
  p_athlete_id uuid,
  p_discipline_id integer
) returns text
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  if not exists (
    select 1 from public.athletes a
    where a.id = p_athlete_id and a.user_id = auth.uid()
  ) then
    raise exception 'atleta no encontrado o sin permiso';
  end if;

  delete from public.athlete_threshold_proposals
   where athlete_id = p_athlete_id
     and discipline_id = p_discipline_id::smallint
     and status = 'pending';

  return 'retirada';
end;
$function$;

revoke all on function public.athlete_retirar_propuesta_umbral(uuid, integer) from public, anon;
grant execute on function public.athlete_retirar_propuesta_umbral(uuid, integer) to authenticated;
