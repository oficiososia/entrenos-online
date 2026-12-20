-- Deshace 20261220160000_super_admin_tablas_nuevas.sql (20-dic-2026).

begin;

drop policy if exists super_admin_todo on public.ultimos_cambios;
drop policy if exists super_admin_todo on public.peldano_suaves;
drop policy if exists super_admin_todo on public.group_plan_avisos_vistos;
drop policy if exists super_admin_todo on public.temporada_instantaneas;

commit;
