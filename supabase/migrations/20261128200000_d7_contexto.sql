-- =============================================================================
-- 20261128200000 · PREPARAR CARRERA — LA D-7 QUE SALE SOLA y LOS PARÁMETROS DE
-- LAS ENMIENDAS (28-nov-2026). Diseño: docs/specs/preparar-carrera/MOTOR-UNICO.md
-- §3.3, §3.5 y §4.6.
--
-- SIN APLICAR. SOLO CREA Y REEMPLAZA (ni un `drop` ni un `delete`, tampoco
-- dentro de funciones): vale por el MCP de Supabase. Se puede pegar dos veces.
-- VA DESPUÉS DE LA 30 (20261128160000_motor_unico.sql); no depende de la 31 ni
-- de la 32 (no toca ninguna de sus funciones). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/33-d7-contexto.sql. Probada en PGlite:
-- lib/preparacion-carrera/migracion-d7-contexto.test.ts (cada arreglo, con y
-- sin ella).
--
-- ── LAS RPC ──────────────────────────────────────────────────────────────────
--
--  informe_d7_contexto(p_secreto text, p_informe_id uuid) → jsonb | null
--      SECRETO (`preparar_carrera`, el cron de D-7, sin sesión). Lo que el cron
--      necesita para decidir si la D-7 sale sola (§3.5) y que la RLS no le deja
--      leer: { d7_modo, version, entradas, cifras, secciones, enmiendas: [ {id,
--      ruta, despues, version_n, creada_at, retirada_at, conflicto_en} ],
--      editadas_despues }. `entradas`, `cifras` y `secciones` son los de la
--      FILA (lo entregado); `enmiendas`, las VIGENTES del expediente (las que
--      aplicaría la revisión); `editadas_despues` = el entrenador creó o retiró
--      alguna enmienda DESPUÉS de aprobar lo entregado (entonces las vigentes
--      no son las que aprobó y la D-7 se queda para revisar). null si el
--      expediente no existe o no tiene nada entregado. No devuelve
--      `entradas_ia`, ni ids de personas, ni el autor de las enmiendas.
--      Motivos: secreto no válido (42501).
--  informe_enmendar(…): MISMA FIRMA que en la 30 (create or replace). Cambia
--      solo `parametro.*`, coherente con motor/enmiendas.ts (`rangoEditable`,
--      `valorEnRango` y `leerRutaDeEnmienda`):
--        · la ruta es `parametro.<regla>.<clave>`, DOS tramos (si no,
--          ruta_no_valida);
--        · el valor puede tener las TRES formas de un parámetro: un número, un
--          `{min, max}` (las bandas de R1) o un objeto por distancia de
--          `{min, max}` (los días de R5, el % de FTP de R9; vacío = quitarlo).
--          Cada `{min, max}`, exactamente esas dos claves, números y
--          min ≤ max. Antes solo admitía números y esas tres no se podían
--          guardar aunque tienen `rango_editable`;
--        · el `antes` se lee con la regla en MAYÚSCULAS (`entradas.parametros.R1`,
--          como la guarda el motor): antes la buscaba en minúsculas y salía
--          siempre null.
--      La FORMA la comprueba la base; el RANGO de cada parámetro (cuál se
--      edita y entre qué números) vive en un solo sitio, reglas.ts, y lo
--      valida el servidor antes (`validarEnmienda`) y otra vez al usarla
--      (`entradasConEnmiendas` ignora lo que se sale): la base no lo repite.
--
-- CÓMO REVERTIR (a mano en el SQL Editor): quitar `informe_d7_contexto` y
-- `private.informe_parametro_con_forma` / `private.informe_rango_con_forma`;
-- volver a pegar `informe_enmendar` de la 30.
-- =============================================================================

begin;

-- ── 1. Lo que el cron de D-7 necesita de lo entregado ──────────────────────

create or replace function public.informe_d7_contexto(p_secreto text, p_informe_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_i public.informes_carrera%rowtype;
  v_desde timestamptz;
begin
  perform private.assert_webhook_secret('preparar_carrera', coalesce(p_secreto, ''));
  select * into v_i from public.informes_carrera i where i.id = p_informe_id;
  if not found or v_i.estado <> 'listo' then
    return null;
  end if;
  v_desde := coalesce(v_i.aprobado_at, v_i.entregado_at);
  return jsonb_build_object(
    'd7_modo', v_i.d7_modo,
    'version', v_i.version,
    'entradas', v_i.entradas,
    'cifras', v_i.cifras,
    'secciones', v_i.secciones,
    'enmiendas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'ruta', e.ruta, 'despues', e.despues, 'version_n', e.version_n,
               'creada_at', e.creada_at, 'retirada_at', e.retirada_at, 'conflicto_en', e.conflicto_en)
             order by e.creada_at, e.id)
        from public.informes_carrera_enmiendas e
       where e.informe_id = p_informe_id and e.retirada_at is null), '[]'::jsonb),
    'editadas_despues', v_desde is null or exists (
      select 1 from public.informes_carrera_enmiendas e
       where e.informe_id = p_informe_id
         and (e.creada_at > v_desde or e.retirada_at > v_desde)));
end $$;

revoke all on function public.informe_d7_contexto(text, uuid) from public;
grant execute on function public.informe_d7_contexto(text, uuid) to anon, authenticated, service_role;

-- ── 2. La forma de un parámetro enmendado (motor/enmiendas.ts, valorEnRango) ─

-- Un `{min, max}`: exactamente esas dos claves, números, min ≤ max.
create or replace function private.informe_rango_con_forma(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return false;
  end if;
  if (select array_agg(k order by k) from jsonb_object_keys(p) k) is distinct from array['max', 'min'] then
    return false;
  end if;
  if jsonb_typeof(p -> 'min') <> 'number' or jsonb_typeof(p -> 'max') <> 'number' then
    return false;
  end if;
  return (p ->> 'min')::numeric <= (p ->> 'max')::numeric;
end $$;
revoke all on function private.informe_rango_con_forma(jsonb) from public, anon, authenticated;

-- Las tres formas de un parámetro: un número, un `{min, max}` o un objeto por
-- distancia de `{min, max}` (como mucho 12 distancias; vacío = quitarlo).
create or replace function private.informe_parametro_con_forma(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null then
    return false;
  end if;
  if jsonb_typeof(p) = 'number' then
    return true;
  end if;
  if jsonb_typeof(p) <> 'object' then
    return false;
  end if;
  if private.informe_rango_con_forma(p) then
    return true;
  end if;
  return (select count(*) from jsonb_object_keys(p)) <= 12
     and not exists (select 1 from jsonb_each(p) x
                      where x.key !~ '^[a-z0-9_.]{1,20}$' or not private.informe_rango_con_forma(x.value));
end $$;
revoke all on function private.informe_parametro_con_forma(jsonb) from public, anon, authenticated;

-- ── 3. informe_enmendar (igual que en la 30 salvo lo marcado «(33)») ───────

create or replace function public.informe_enmendar(
  p_informe_id uuid,
  p_n integer,
  p_ruta text,
  p_despues jsonb,
  p_motivo text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.informe_quien(null, p_informe_id, 'informe_enmendar');
  v_borrador integer;
  v public.informes_carrera_versiones%rowtype;
  v_prefijo text;
  v_resto text;
  v_ok boolean;
  v_antes jsonb;
  v_previa uuid;
  v_id uuid;
begin
  if p_ruta is null or p_ruta !~ '^(texto|nota|ocultar|respuesta|parametro)\.[a-z0-9_.]{1,60}$' then
    raise exception 'informe_enmendar: ruta_no_valida' using errcode = '22023';
  end if;
  if p_motivo is not null and char_length(btrim(p_motivo)) not between 1 and 200 then
    raise exception 'informe_enmendar: motivo_no_valido' using errcode = '22023';
  end if;
  v_prefijo := split_part(p_ruta, '.', 1);
  v_resto := substr(p_ruta, char_length(v_prefijo) + 2);
  -- (33) Un parámetro es `parametro.<regla>.<clave>`: dos tramos (leerRutaDeEnmienda).
  if v_prefijo = 'parametro' and v_resto !~ '^[a-z0-9_]{1,20}\.[a-z0-9_]{1,40}$' then
    raise exception 'informe_enmendar: ruta_no_valida' using errcode = '22023';
  end if;
  v_ok := p_despues is not null and octet_length(p_despues::text) <= 4096 and case v_prefijo
    when 'texto' then jsonb_typeof(p_despues) = 'string' and char_length(btrim(p_despues #>> '{}')) between 1 and 1200
    when 'nota' then jsonb_typeof(p_despues) = 'string' and char_length(btrim(p_despues #>> '{}')) between 1 and 600
    when 'ocultar' then jsonb_typeof(p_despues) = 'boolean'
    when 'respuesta' then position('.' in v_resto) = 0
                          and private.informes_respuestas_validas(jsonb_build_object(v_resto, p_despues))
    -- (33) Las tres formas de un parámetro, no solo números.
    when 'parametro' then private.informe_parametro_con_forma(p_despues)
    else false end;
  if not coalesce(v_ok, false) then
    raise exception 'informe_enmendar: valor_no_valido' using errcode = '22023';
  end if;

  select i.version_borrador into v_borrador from public.informes_carrera i where i.id = p_informe_id for update;
  select * into v from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.n = p_n for update;
  if not found or v_borrador is distinct from p_n or v.estado not in ('borrador', 'en_revision') then
    raise exception 'informe_enmendar: version_no_abierta' using errcode = '55000';
  end if;
  if v.tomada_por is not null and v.tomada_por <> v_uid and v.tomada_at > now() - interval '2 hours' then
    raise exception 'informe_enmendar: tomada_por_otro' using errcode = '55000';
  end if;

  -- «antes»: la enmienda vigente de esa ruta o, si no hay, lo que dice la versión.
  select e.id, e.despues into v_previa, v_antes from public.informes_carrera_enmiendas e
   where e.informe_id = p_informe_id and e.ruta = p_ruta and e.retirada_at is null
   for update;
  if v_previa is null then
    v_antes := case v_prefijo
      when 'texto' then (select s -> 'texto' from jsonb_array_elements(coalesce(v.secciones, '[]'::jsonb)) s
                          where s ->> 'clave' = v_resto limit 1)
      when 'ocultar' then (select to_jsonb(s -> 'visible' = 'false'::jsonb) from jsonb_array_elements(coalesce(v.secciones, '[]'::jsonb)) s
                            where s ->> 'clave' = v_resto limit 1)
      when 'respuesta' then v.entradas -> 'respuestas' -> v_resto
      -- (33) La regla, en mayúsculas: el motor guarda `entradas.parametros.R1`.
      when 'parametro' then v.entradas -> 'parametros' -> upper(split_part(v_resto, '.', 1)) -> split_part(v_resto, '.', 2)
      else null end;
  else
    update public.informes_carrera_enmiendas e set retirada_por = v_uid, retirada_at = now() where e.id = v_previa;
  end if;

  insert into public.informes_carrera_enmiendas (informe_id, version_n, ruta, antes, despues, motivo, autor)
  values (p_informe_id, p_n, p_ruta, v_antes, p_despues, nullif(btrim(p_motivo), ''), v_uid)
  returning id into v_id;

  -- La 1.ª enmienda toma la revisión.
  if v.estado = 'borrador' or v.tomada_por is distinct from v_uid then
    update public.informes_carrera_versiones x
       set estado = 'en_revision', tomada_por = v_uid, tomada_at = now()
     where x.id = v.id;
  end if;
  return v_id;
end $$;

revoke all on function public.informe_enmendar(uuid, integer, text, jsonb, text) from public, anon;
grant execute on function public.informe_enmendar(uuid, integer, text, jsonb, text) to authenticated, service_role;

commit;
