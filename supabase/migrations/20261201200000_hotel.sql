-- =============================================================================
-- 46 · PREPARAR CARRERA — «MI HOTEL» EN LAS RESPUESTAS (1-dic-2026).
--
-- Nota del dueño del 30-nov (docs/specs/preparar-carrera/PROPUESTA-MEJORAS-
-- 2026-11-30.md): si la persona da dónde duerme, el informe mide desde allí la
-- salida, la consigna y la meta (andando y trotando) y los supermercados.
--
-- QUÉ CAMBIA
--   1. `private.hotel_valido(jsonb)`: la respuesta `hotel`, la MISMA regla que
--      `validarHotel` (lib/preparacion-carrera/hotel/respuesta.ts; un test con
--      una batería vigila que coinciden): un objeto con EXACTAMENTE `lat` y
--      `lon`, números, lat en [-90, 90], lon en [-180, 180] y con 3 decimales
--      como mucho (~110 m: minimización, nunca el portal). NUNCA la dirección
--      ni el nombre del hotel: no hay sitio para ellos.
--   2. `private.informes_respuestas_validas` (REEMPLAZA la de la 36, mismo
--      cuerpo) con la rama `hotel`. El tope de 2 KB no cambia.
-- `informes_carrera`, sus versiones, las enmiendas y las RPC NO se tocan: todas
-- validan las respuestas con (2), también la enmienda `respuesta.hotel`.
-- Lo calculado (trayectos y tiendas) va en `entradas.entorno.hotel` (el tope
-- de 64 KiB de las entradas no cambia; el hotel ocupa ~1-2 KB).
--
-- SOLO CREA Y REEMPLAZA (sin `drop`): vale por el MCP y se puede pegar dos
-- veces. VA DESPUÉS DE LA 36 (si después se vuelve a pegar la 36, hay que
-- volver a pegar esta). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/46-hotel.sql. Probada en PGlite:
-- lib/preparacion-carrera/migracion-hotel.test.ts.
--
-- CÓMO REVERTIR (a mano en el SQL Editor): volver a pegar
-- `private.informes_respuestas_validas` de la 36. `private.hotel_valido` puede
-- quedarse (nadie más la usa).
-- =============================================================================

begin;

create or replace function private.hotel_valido(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_lat numeric;
  v_lon numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return false;
  end if;
  if (select count(*) from jsonb_object_keys(p)) <> 2 or not (p ? 'lat' and p ? 'lon') then
    return false;
  end if;
  if jsonb_typeof(p -> 'lat') <> 'number' or jsonb_typeof(p -> 'lon') <> 'number' then
    return false;
  end if;
  v_lat := (p ->> 'lat')::numeric;
  v_lon := (p ->> 'lon')::numeric;
  return v_lat between -90 and 90
     and v_lon between -180 and 180
     and round(v_lat, 3) = v_lat
     and round(v_lon, 3) = v_lon;
end $$;
revoke all on function private.hotel_valido(jsonb) from public, anon, authenticated;

create or replace function private.informes_respuestas_validas(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_valores constant jsonb := '{"objetivo":["terminar","mejorar","competir"],"experiencia":["primera_vez","repite"],"volumen_semanal_h":["menos_de_3","3_a_6","6_a_10","mas_de_10"],"sesion_larga_min":["menos_de_60","60_a_120","120_a_180","mas_de_180"],"hidratos_entreno_g_h":["nunca","hasta_30","30_a_60","mas_de_60"],"marca_distancia":["5k","10k","media","maraton"],"cafeina_quiere":["si","no"],"cafeina_probada":["si","no"]}';
  -- Los números enteros (espejo de `LIMITES_NUMERICOS_DE_RESPUESTA`): minutos del objetivo y segundos de la marca.
  v_limites constant jsonb := '{"tiempo_objetivo_min":[10,3000],"marca_s":[600,36000]}';
  k text;
  v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 2048 then
    return false;
  end if;
  for k, v in select e.key, e.value from jsonb_each(p) e loop
    if jsonb_typeof(v) = 'null' then
      continue;
    elsif k = 'productos' then
      if not private.productos_elegidos_validos(v) then
        return false;
      end if;
    elsif k = 'hotel' then
      if not private.hotel_valido(v) then
        return false;
      end if;
    elsif v_limites ? k then
      if jsonb_typeof(v) <> 'number'
         or (v #>> '{}')::numeric not between (v_limites -> k ->> 0)::numeric and (v_limites -> k ->> 1)::numeric
         or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric) then
        return false;
      end if;
    elsif v_valores ? k then
      if jsonb_typeof(v) <> 'string' or not ((v_valores -> k) ? (v #>> '{}')) then
        return false;
      end if;
    else
      return false;
    end if;
  end loop;
  return true;
end $$;
revoke all on function private.informes_respuestas_validas(jsonb) from public, anon, authenticated;

commit;
