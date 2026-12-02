-- =============================================================================
-- 51 · PREPARAR CARRERA — EL NOMBRE DEL FORMULARIO TAMBIÉN EN LA GUÍA (2-dic-2026).
--
-- La 50 dio a cada formulario su nombre (`formularios_publicos.nombre`, «Borja
-- Langarica Gines»), pero la app del entrenador (la guía en
-- /competiciones/<id>/guia) y el script de la guía (`--formulario`) solo leían
-- `{ slug, encendido }` de `formulario_publico_del_entrenador`: la guía firmaba
-- con el `display_name` del perfil aunque el formulario de su QR firme con otro.
-- La tabla no la lee nadie con sesión (la 49), así que el nombre tiene que
-- venir de la función.
--
-- QUÉ CAMBIA
--   `public.formulario_publico_del_entrenador(coach)` devuelve además `nombre`:
--   el de su formulario tal cual (`formularios_publicos.nombre`, sin blancos) o
--   null si no lo tiene. NO cae al `display_name`: esa caída la hace la app,
--   con su filtro de nombres que parecen un usuario (`nombreVisibleDelEntrenador`).
--   Lo demás, idéntico a la 49 (con sesión solo la suya; con la clave de
--   servicio, la de cualquiera; sin fila, null).
--
-- SOLO REEMPLAZA (sin `drop` ni `delete`): vale por el MCP y se puede pegar dos
-- veces. VA DESPUÉS DE LA 50 (20261201230000, la columna `nombre`). Copia
-- idéntica: docs/entregables/aplicar-en-supabase/51-nombre-en-la-guia.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-nombre-del-formulario.test.ts.
-- Con el código nuevo y sin esta, la guía firma con el perfil (como antes).
--
-- CÓMO REVERTIR (a mano en el SQL Editor): volver a pegar la función de la 49.
-- =============================================================================

begin;

create or replace function public.formulario_publico_del_entrenador(p_coach uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach uuid := coalesce(p_coach, auth.uid());
  v jsonb;
begin
  if v_coach is null then
    return null;
  end if;
  if auth.uid() is not null and v_coach <> auth.uid() then
    raise exception 'formulario_publico_del_entrenador: no_es_tuyo' using errcode = '42501';
  end if;
  select jsonb_build_object(
           'slug', f.slug,
           'encendido', private.formulario_publico_coach(f.slug) is not null,
           'nombre', nullif(btrim(f.nombre), '')
         )
    into v
    from public.formularios_publicos f
   where f.coach_id = v_coach;
  return v;
end $$;
comment on function public.formulario_publico_del_entrenador(uuid) is
  '(49, 51) La dirección del formulario público de un entrenador, si está encendido y el nombre con el que firma ({ slug, encendido, nombre } o null). Con sesión, solo la suya.';
revoke all on function public.formulario_publico_del_entrenador(uuid) from public, anon;
grant execute on function public.formulario_publico_del_entrenador(uuid) to authenticated, service_role;

commit;
