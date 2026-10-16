-- =============================================================================
-- ENSAYO de 20261016120000_bloques_sin_dueno_cabecera.sql — NO deja nada escrito
-- =============================================================================
--
-- Pégalo ENTERO en el editor SQL de Supabase y ejecútalo. Va todo dentro de un
-- bloque DO que TERMINA EN ERROR a propósito: el error deshace la migración y
-- la prueba. El mensaje del error ES el resultado. Debe decir exactamente:
--
--   ENSAYO (nada se ha guardado): politica=1 sin_dueno_antes=0 sin_dueno_despues=1 reclamar=bloqueado
--
-- (sin_dueno_antes: como entrenador, tocar la cabecera de un nivel sin dueño
-- cambia 0 filas sin la política; sin_dueno_despues: con ella, 1; reclamar:
-- ponerle dueño sigue sin poderse.)
-- Si dice otra cosa, NO apliques la migración y avísame.
--
-- El bloque entre $mig$ es COPIA LITERAL del cuerpo de la migración (lo
-- comprueba lib/library/bloques-sin-dueno-migracion.test.ts, que además
-- ejecuta este ensayo sobre un Postgres en memoria).
-- =============================================================================

do $ensayo$
declare
  v_coach uuid;
  v_bloque int;
  v_antes int;
  v_despues int;
  v_politica int;
  v_reclamar text := 'permitido';
begin
  select b.id into v_bloque from public.workout_blocks b where b.owner_user_id is null order by b.id limit 1;
  select p.id into v_coach from public.profiles p where p.role = 'coach' order by p.id limit 1;

  perform set_config('request.jwt.claim.sub', v_coach::text, true);
  execute 'set local role authenticated';
  update public.workout_blocks set notes = notes where id = v_bloque;
  get diagnostics v_antes = row_count;
  execute 'reset role';

  execute $mig$
drop policy if exists workout_blocks_update_sin_dueno on public.workout_blocks;
create policy workout_blocks_update_sin_dueno on public.workout_blocks
  for update to authenticated
  using (
    owner_user_id is null
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach')
  )
  with check (
    owner_user_id is null
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'coach')
  );

-- Las políticas de UPDATE se combinan con OR también en su WITH CHECK: sin
-- esto, el de `update_own` (dueño = auth.uid()) dejaría a un entrenador
-- ponerse de dueño de un nivel sin dueño. Con la sesión de la app, no se puede.
create or replace function public.workout_blocks_sin_reclamo()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.owner_user_id is null and new.owner_user_id is not null and current_user in ('authenticated', 'anon') then
    raise exception 'Un nivel sin dueño no se reclama al escribirlo.' using errcode = '42501';
  end if;
  return new;
end
$$;
drop trigger if exists workout_blocks_sin_reclamo on public.workout_blocks;
create trigger workout_blocks_sin_reclamo before update of owner_user_id on public.workout_blocks
  for each row execute function public.workout_blocks_sin_reclamo();
$mig$;

  select count(*) into v_politica from pg_policies
    where schemaname = 'public' and tablename = 'workout_blocks' and policyname = 'workout_blocks_update_sin_dueno';

  perform set_config('request.jwt.claim.sub', v_coach::text, true);
  execute 'set local role authenticated';
  update public.workout_blocks set notes = notes where id = v_bloque;
  get diagnostics v_despues = row_count;
  begin
    update public.workout_blocks set owner_user_id = v_coach where id = v_bloque;
  exception when others then
    v_reclamar := 'bloqueado';
  end;
  execute 'reset role';

  raise exception 'ENSAYO (nada se ha guardado): politica=% sin_dueno_antes=% sin_dueno_despues=% reclamar=%',
    v_politica, v_antes, v_despues, v_reclamar;
end
$ensayo$;
