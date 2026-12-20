-- Super admin en las tablas nuevas del 20-dic (añadido a 20261220100000_clubes.sql).
--
-- Deshacer: REVERTIR_NO_APLICADA_super_admin_tablas_nuevas.sql.
--
-- La migración de clubes pone `super_admin_todo` solo en las tablas que existen
-- cuando se aplica. Estas cuatro llegan después (120000, 130000, 150000; la
-- 140000 solo añade columnas a `session_segments`, que ya la tiene), así que
-- aquí se les pone la suya. Misma política: el super admin ve y escribe todo.

begin;

create policy super_admin_todo on public.ultimos_cambios
  for all to authenticated
  using ((select public.fn_es_super_admin()))
  with check ((select public.fn_es_super_admin()));

create policy super_admin_todo on public.peldano_suaves
  for all to authenticated
  using ((select public.fn_es_super_admin()))
  with check ((select public.fn_es_super_admin()));

create policy super_admin_todo on public.group_plan_avisos_vistos
  for all to authenticated
  using ((select public.fn_es_super_admin()))
  with check ((select public.fn_es_super_admin()));

create policy super_admin_todo on public.temporada_instantaneas
  for all to authenticated
  using ((select public.fn_es_super_admin()))
  with check ((select public.fn_es_super_admin()));

commit;
