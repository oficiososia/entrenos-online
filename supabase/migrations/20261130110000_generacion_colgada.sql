-- 42 · LA GENERACIÓN QUE SE QUEDA COLGADA y «NUEVA VERSIÓN» de lo entregado (30-nov).
--
-- EL CASO: el informe de Carla (v4, 30-nov 17:20 UTC) se quedó `generando` para
-- siempre. La IA contestó en 21 s (su gasto está en `ai_usage`), pero sus
-- `cifras` pasaban del tope del CHECK `informes_carrera_versiones_cifras_check`
-- (16 KB) y `informe_version_guardar` falló; el servidor devolvía el error sin
-- marcar la versión. Eso lo arregla el código (`motor/servidor.ts`: toda salida
-- marca `error` con su motivo, y mide lo que cabe ANTES de pagar la IA). Esta
-- migración pone lo que hace falta en la base:
--
--   1. `public.informe_version_dar_por_fallida(informe, n, minutos)`: el
--      entrenador da por perdida SU versión que sigue `generando` desde hace más
--      de `minutos` (como mínimo 5: una generación normal tarda menos de 2; la
--      app usa 10, `MINUTOS_PARA_DAR_POR_PERDIDA` de `motor/ciclo.ts`). Pasa a
--      `error` con `error_mensaje = 'abandonada'` (lo mismo que hace
--      `informe_version_abrir` a los 15) y suelta `version_borrador`. Devuelve
--      true si la marcó; false si ya no estaba generando o aún es pronto.
--      Así «Reintentar» no espera a los 15 minutos de `abrir`.
--   2. `public.informe_respuestas_nuevas(informe, respuestas)`: «Nueva
--      versión» de lo entregado. Las respuestas (las entregadas, cambiadas o no
--      por el entrenador) pasan a ser la petición del expediente (`solicitud`,
--      `solicitado_at`, `solicitado_por`) y quita un rechazo, como
--      `informe_carrera_lanzar` al relanzar; NO toca el origen ni lo entregado
--      (la fila sigue como está hasta `informe_entregar` de la nueva, D6). Se
--      niega si hay una versión abierta (`hay_borrador`). La guía no lleva
--      respuestas (solo `{}`). Después, el servidor abre la versión siguiente
--      con `informe_version_abrir` (motivo `solicitud`).
--   3. `private.informes_versiones_colgadas(minutos, simular, informe)`: para el
--      DUEÑO, desde el editor SQL (nadie con sesión la ejecuta). En seco
--      (`simular = true`, por defecto) LISTA las versiones `generando` de más de
--      `minutos`; con `simular = false` las marca como (1). Para la v4 de Carla:
--        select * from private.informes_versiones_colgadas(10, true, '0316f32f-55cb-4f2a-8c12-bfa98d4c3145');
--        select * from private.informes_versiones_colgadas(10, false, '0316f32f-55cb-4f2a-8c12-bfa98d4c3145');
--
-- SOLO CREA Y REEMPLAZA funciones (sin `drop`, `delete` ni `alter table`): vale
-- por el MCP. VA DESPUÉS DE LA 39 (usa `private.informe_quien`,
-- `private.informes_respuestas_validas` y las columnas del motor único).
-- Copia idéntica: docs/entregables/aplicar-en-supabase/42-generacion-colgada.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-generacion-colgada.test.ts.

-- 1 ─ Dar por fallida una versión colgada (el entrenador, la suya) ──────────

create or replace function public.informe_version_dar_por_fallida(p_informe_id uuid, p_n integer, p_minutos integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hecho boolean;
begin
  perform private.informe_quien(null, p_informe_id, 'informe_version_dar_por_fallida');
  if p_n is null or p_n < 1 or p_minutos is null or p_minutos < 5 or p_minutos > 1440 then
    raise exception 'informe_version_dar_por_fallida: valor_no_valido' using errcode = '22023';
  end if;
  -- El mismo cerrojo que `abrir` y `guardar`: la fila del expediente.
  perform 1 from public.informes_carrera i where i.id = p_informe_id for update;
  update public.informes_carrera_versiones v
     set estado = 'error', error_mensaje = 'abandonada'
   where v.informe_id = p_informe_id and v.n = p_n and v.estado = 'generando'
     and v.creada_at < now() - make_interval(mins => p_minutos);
  v_hecho := found;
  if v_hecho then
    update public.informes_carrera i set version_borrador = null
     where i.id = p_informe_id and i.version_borrador = p_n;
  end if;
  return v_hecho;
end $$;

comment on function public.informe_version_dar_por_fallida(uuid, integer, integer) is
  '(42) El entrenador da por perdida su versión que sigue generando desde hace más de p_minutos (5–1440): pasa a error («abandonada») para reintentarla.';

revoke all on function public.informe_version_dar_por_fallida(uuid, integer, integer) from public, anon;
grant execute on function public.informe_version_dar_por_fallida(uuid, integer, integer) to authenticated;

-- 2 ─ «Nueva versión» de lo entregado: las respuestas de la siguiente ───────

create or replace function public.informe_respuestas_nuevas(p_informe_id uuid, p_respuestas jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_por uuid := private.informe_quien(null, p_informe_id, 'informe_respuestas_nuevas');
  v_i public.informes_carrera%rowtype;
  v_r jsonb := coalesce(p_respuestas, '{}'::jsonb);
begin
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  if not found then
    raise exception 'informe_respuestas_nuevas: no_es_tuyo' using errcode = '42501';
  end if;
  if (v_i.tipo = 'guia' and v_r <> '{}'::jsonb) or not private.informes_respuestas_validas(v_r) then
    raise exception 'informe_respuestas_nuevas: respuestas_no_validas' using errcode = '22023';
  end if;
  if v_i.version_borrador is not null then
    raise exception 'informe_respuestas_nuevas: hay_borrador' using errcode = '55000';
  end if;
  update public.informes_carrera i
     set solicitud = v_r, solicitado_at = now(), solicitado_por = v_por,
         rechazado_at = null, rechazo_motivo = null
   where i.id = p_informe_id;
end $$;

comment on function public.informe_respuestas_nuevas(uuid, jsonb) is
  '(42) «Nueva versión» de lo entregado: las respuestas pasan a ser la petición del expediente (sin versión abierta); lo entregado no se toca.';

revoke all on function public.informe_respuestas_nuevas(uuid, jsonb) from public, anon;
grant execute on function public.informe_respuestas_nuevas(uuid, jsonb) to authenticated;

-- 3 ─ Para el dueño: las colgadas, en seco o marcándolas ────────────────────

create or replace function private.informes_versiones_colgadas(p_minutos integer default 10, p_simular boolean default true, p_informe_id uuid default null)
returns table (informe_id uuid, n integer, creada_at timestamptz, minutos integer, marcada boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if p_minutos is null or p_minutos < 5 then
    raise exception 'informes_versiones_colgadas: valor_no_valido (como mínimo 5 minutos)' using errcode = '22023';
  end if;
  for r in
    select v.informe_id, v.n, v.creada_at
      from public.informes_carrera_versiones v
     where v.estado = 'generando'
       and v.creada_at < now() - make_interval(mins => p_minutos)
       and (p_informe_id is null or v.informe_id = p_informe_id)
     order by v.creada_at
  loop
    informe_id := r.informe_id;
    n := r.n;
    creada_at := r.creada_at;
    minutos := floor(extract(epoch from (now() - r.creada_at)) / 60)::integer;
    marcada := false;
    if not coalesce(p_simular, true) then
      update public.informes_carrera_versiones v
         set estado = 'error', error_mensaje = 'abandonada'
       where v.informe_id = r.informe_id and v.n = r.n and v.estado = 'generando';
      marcada := found;
      if marcada then
        update public.informes_carrera i set version_borrador = null
         where i.id = r.informe_id and i.version_borrador = r.n;
      end if;
    end if;
    return next;
  end loop;
end $$;

comment on function private.informes_versiones_colgadas(integer, boolean, uuid) is
  '(42) Para el dueño (editor SQL): las versiones generando de más de p_minutos; en seco por defecto, con p_simular = false las pasa a error («abandonada»).';

revoke all on function private.informes_versiones_colgadas(integer, boolean, uuid) from public, anon, authenticated;
