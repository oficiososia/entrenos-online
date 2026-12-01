-- =============================================================================
-- 50 · PREPARAR CARRERA — EL NOMBRE DEL ENTRENADOR EN SU FORMULARIO (1-dic-2026).
--
-- Con la 49 el formulario es de CADA entrenador (`/preparar/<entrenador>/…`),
-- pero Nexo seguía poniendo el nombre de UNA constante
-- (`RESPONSABLE_NOMBRE`, «Borja Langarica Gines») en la portada, en la fila
-- «Responsable» de la información básica, en el texto de las casillas que se
-- guarda como prueba y en el enlace personal. Con dos entrenadores, el segundo
-- habría salido con el nombre del primero. Ahora sale de los DATOS.
--
-- QUÉ CAMBIA
--   1. `public.formularios_publicos.nombre`: el nombre con el que el
--      entrenador firma su formulario y figura como RESPONSABLE del
--      tratamiento (2–80 caracteres, sin saltos de línea; null = su
--      `profiles.display_name`). Lo pone el dueño en el SQL Editor, como la
--      dirección. La de Borja: «Borja Langarica Gines» (el de siempre).
--   2. `private.formulario_publico_nombre(coach)`: ese nombre, o el
--      `display_name` si no hay; null si no hay ninguno.
--   3. `public.informe_publico_formulario(secreto, slug)`: la página del
--      formulario. `{ "nombre": … }` si la dirección está encendida (la regla de
--      la 49: `private.formulario_publico_coach`) y tiene nombre; si no, null
--      (404). No devuelve el uuid.
--   4. `public.peticion_informe_entrenador(secreto, ficha)`: el nombre del
--      entrenador de UNA petición, para su enlace personal (`mis-datos`, `baja`):
--      el que tenga ahora, aunque su formulario esté apagado (apagarlo no quita
--      a nadie sus derechos sobre lo que pidió). null si la ficha no vale.
-- `informe_publico_entrenador` (la del proxy, boolean) no cambia.
--
-- SOLO AÑADE Y CREA (sin `drop`): vale por el MCP y se puede pegar dos veces.
-- VA DESPUÉS DE LA 49 (20261201190000). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/50-nombre-del-formulario.sql. Probada en
-- PGlite: lib/preparacion-carrera/migracion-nombre-del-formulario.test.ts.
-- Con el Nexo nuevo y sin esta, la página del formulario da 404 (falla
-- cerrada) y el enlace personal dice «tu entrenador».
--
-- CÓMO REVERTIR (a mano en el SQL Editor): quitar las tres funciones nuevas y la
-- columna `nombre`.
-- =============================================================================

begin;

-- ── 1. El nombre de cada formulario ─────────────────────────────────────────

alter table public.formularios_publicos add column if not exists nombre text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'formularios_publicos_nombre_forma') then
    alter table public.formularios_publicos
      add constraint formularios_publicos_nombre_forma
      check (nombre is null or (char_length(btrim(nombre)) between 2 and 80 and nombre !~ '[\r\n\t]'));
  end if;
end $$;

comment on column public.formularios_publicos.nombre is
  '(50) El nombre con el que el entrenador firma su formulario público y figura como responsable del tratamiento (portada, información básica, casillas y enlace personal). null = su profiles.display_name. Lo cambia el dueño en el SQL Editor; cambiarlo cambia el texto de las casillas que se guarden desde entonces.';

update public.formularios_publicos
   set nombre = 'Borja Langarica Gines'
 where coach_id = '9388b85d-83e4-49c9-8627-af64c789cb37' and nombre is null;

-- ── 2. La regla del nombre ──────────────────────────────────────────────────

create or replace function private.formulario_publico_nombre(p_coach uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(btrim(f.nombre), ''), nullif(btrim(pr.display_name), ''))
    from public.profiles pr
    left join public.formularios_publicos f on f.coach_id = pr.id
   where pr.id = p_coach;
$$;
comment on function private.formulario_publico_nombre(uuid) is
  '(50) El nombre público de un entrenador en «Preparar carrera»: formularios_publicos.nombre o, si no hay, profiles.display_name; null si ninguno.';
revoke all on function private.formulario_publico_nombre(uuid) from public, anon, authenticated;

-- ── 3. La página del formulario ─────────────────────────────────────────────

create or replace function public.informe_publico_formulario(p_secreto text, p_entrenador text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach uuid;
  v_nombre text;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  v_coach := private.formulario_publico_coach(p_entrenador);
  if v_coach is null then
    return null;
  end if;
  v_nombre := private.formulario_publico_nombre(v_coach);
  if v_nombre is null then
    return null;
  end if;
  return jsonb_build_object('nombre', v_nombre);
end $$;
comment on function public.informe_publico_formulario(text, text) is
  '(50) Servidor de Nexo, secreto preparar_carrera: el formulario de esta dirección, { nombre } si está encendido y tiene nombre; si no, null (404). No devuelve el uuid.';
revoke all on function public.informe_publico_formulario(text, text) from public;
grant execute on function public.informe_publico_formulario(text, text) to anon, authenticated, service_role;

-- ── 4. El enlace personal ───────────────────────────────────────────────────

create or replace function public.peticion_informe_entrenador(p_secreto text, p_ficha text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach uuid;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select pi.coach_id into v_coach from public.peticiones_informe pi where pi.derechos_hash = private.preparar_huella(p_ficha);
  if v_coach is null then
    return null;
  end if;
  return private.formulario_publico_nombre(v_coach);
end $$;
comment on function public.peticion_informe_entrenador(text, text) is
  '(50) Servidor de Nexo, secreto preparar_carrera: el nombre del entrenador de la petición de esta ficha (su enlace personal), aunque su formulario esté apagado. null si la ficha no vale.';
revoke all on function public.peticion_informe_entrenador(text, text) from public;
grant execute on function public.peticion_informe_entrenador(text, text) to anon, authenticated, service_role;

commit;
