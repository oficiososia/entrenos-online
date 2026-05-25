-- Fase post-deploy fix — políticas RLS para el catálogo global.
-- Las tablas del catálogo se quedaron con RLS habilitada (por la función
-- rls_auto_enable que Supabase inyecta en el proyecto) pero sin políticas,
-- así que toda lectura desde anon/authenticated devolvía 0 filas.
-- Aplicada en Supabase vía MCP apply_migration.

do $$
declare t text;
begin
  for t in
    select unnest(array[
      'disciplines','zones','objectives','athlete_levels','level_thresholds',
      'workout_blocks','workouts'
    ])
  loop
    execute format('drop policy if exists "%1$s_read_authenticated" on public.%1$I;', t);
    execute format(
      'create policy "%1$s_read_authenticated" on public.%1$I for select to authenticated using (true);',
      t
    );
  end loop;
end $$;

do $$
declare t text;
begin
  for t in
    select unnest(array['workouts','workout_blocks'])
  loop
    execute format('drop policy if exists "%1$s_write_authenticated" on public.%1$I;', t);
    execute format(
      'create policy "%1$s_write_authenticated" on public.%1$I for all to authenticated using (true) with check (true);',
      t
    );
  end loop;
end $$;

-- Endurecer search_path en funciones del catálogo
alter function public.filter_workouts(text[], text[], text[], int[], text, int, int) set search_path = public, pg_catalog;
alter function public.workout_block_variation_count(int) set search_path = public, pg_catalog;
alter function public.touch_updated_at() set search_path = public, pg_catalog;
alter function public.handle_new_user() set search_path = public, pg_catalog;

-- Revocar acceso público a funciones internas
revoke execute on function public.handle_new_user() from anon, authenticated, public;
