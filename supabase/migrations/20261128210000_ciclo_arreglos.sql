-- =============================================================================
-- 20261128210000 · PREPARAR CARRERA — LOS ARREGLOS DEL CICLO que encontró la
-- revisión del motor único (28-nov-2026). Diseño: docs/specs/preparar-carrera/
-- MOTOR-UNICO.md §3.2, §3.3, §3.5 y §4.6 (decisiones D1, D6 y D12).
--
-- SIN APLICAR. SOLO CREA Y REEMPLAZA (ni un `drop` ni un `delete`, tampoco
-- dentro de funciones): vale por el MCP de Supabase. Se puede pegar dos veces.
-- VA DESPUÉS DE LA 30, LA 31, LA 32 Y LA 33 (reemplaza funciones de las cuatro:
-- pegarla antes y luego una de ellas DESHARÍA el arreglo). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/34-ciclo-arreglos.sql. Probada en PGlite
-- sobre la cadena 24 → 34: lib/preparacion-carrera/migracion-ciclo-arreglos.test.ts
-- (cada arreglo, con y sin ella). El disparador NO necesita `drop`: se
-- reemplaza su función y el disparador de la 30 la sigue llamando.
--
-- ── LOS CONTRATOS (para regenerar-d7.ts, motor/servidor.ts y Nexo) ──────────
--
--  informe_d7_contexto(p_secreto, p_informe_id) → jsonb | null
--      Lo de la 33 MÁS `pendiente_posterior boolean`: hay una versión
--      `aprobada` sin entregar, o una solicitud POSTERIOR a lo entregado
--      (D6: `solicitado_at > entregado_at`) que no se ha rechazado después.
--      Con él a true, la D-7 se queda por revisar.
--  informe_aprobar_previa(…): MISMA FIRMA. Error nuevo, ANTES de tocar nada:
--      `informe_aprobar_previa: pendiente_posterior` (55000), con la misma
--      regla (private.informe_pendiente_posterior, UN sitio).
--  informe_version_abrir(…): MISMA FIRMA. `rechazado` solo con sesión (el
--      cron de D-7 de lo YA entregado sigue: D6/D12); y las versiones en
--      `error` anteriores pasan a `sustituida` (el expediente deja de estar en
--      «Error» al abrir la siguiente).
--  informe_aprobar(…) e informe_aprobar_previa(…): MISMA FIRMA. Error
--      `final_no_valido (<qué>)` (22023) si `p_final` no es la versión n con las
--      enmiendas vigentes (§3.3). Lo que guarda en `versiones.final`: entradas,
--      entradas_ia, cifras y secciones de `p_final` (ya comprobadas) y cambios,
--      reglas_version, clima_origen (null → tipico), modelo y coste_usd DE LA
--      VERSIÓN (los de `p_final` se ignoran). La huella no cambia: cubre lo mismo.
--  Disparador `private.informes_versiones_al_cambiar` (UN sitio de las
--      transiciones; motor/ciclo.ts ya no las repite):
--        generando   → borrador · error · descartada
--        borrador    → en_revision · aprobada · sustituida · descartada
--        en_revision → aprobada · sustituida · descartada
--        aprobada    → entregada · sustituida
--        entregada   → sustituida
--        error       → sustituida                         (nuevo)
--        sustituida, descartada → nada
--      (y cada estado vivo a sí mismo: tomar, cerrojo). Fuera `generando →
--      sustituida`, que ninguna RPC usaba (abrir la pasa antes a `error`).
--  private.informe_texto_corto_valido(p, max): el TELÉFONO es ahora
--      `\+?[0-9](?:[ .-]?[0-9]){8,}` (nueve cifras o más, con un espacio, punto
--      o guion como mucho entre dos; un «+» delante). Una fecha (12-12-2026,
--      ocho cifras) ya no cuenta. LA MISMA expresión vale en JavaScript.
--
-- ── POR QUÉ `p_final` SE COMPRUEBA ASÍ (arreglo 3) ──────────────────────────
--   · entradas, cifras y entradas_ia (null = {}): IGUALES a las de la versión.
--   · secciones: las de la versión (sin la `nota`) en su orden, con la `nota`
--     delante si y solo si hay una enmienda vigente `nota.cabecera`. En cada
--     una, todo menos texto, visible, origen y marcadores, igual que en la
--     versión. `visible`: lo que diga su `ocultar.<clave>` vigente o, si no
--     hay, lo de la versión. El texto: el de la versión (con su origen y sus
--     marcadores) o, si hay un `texto.<clave>` vigente, el de la enmienda con
--     origen «entrenador». Una enmienda vigente de texto o de ocultar (a true)
--     sin su sección: no vale.
--   · El texto de una enmienda se compara con los espacios colapsados (el
--     servidor lo normaliza: solo cambian espacios) y cada `{{marcador}}` puede
--     llevar su VALOR: el servidor pone las cifras (ponerMarcadores) con un
--     mapa que la base no tiene (lo calcula motor/redaccion.ts de entradas y
--     cifras). Ese valor: 1..80 caracteres sin llaves ni «@», y el mismo
--     marcador, el mismo valor en todo el texto. Es lo ÚNICO que no se
--     comprueba al carácter; cerrarlo del todo pide que la versión guarde su
--     mapa de marcadores al generarse (propuesto, no hecho: es del servidor).
--
-- CÓMO REVERTIR (a mano en el SQL Editor): volver a pegar
-- private.informe_texto_corto_valido, private.informes_versiones_al_cambiar,
-- private.informe_aplicar_aprobacion e informe_version_abrir de la 30/32,
-- informe_aprobar_previa de la 31 e informe_d7_contexto de la 33; las funciones
-- nuevas (private.informe_pendiente_posterior, private.informe_espacios,
-- private.informe_texto_de_enmienda, private.informe_final_conforme) pueden quedarse.
-- =============================================================================

begin;

-- ── 1. El texto corto: una fecha no es un teléfono (arreglo 5) ──────────────

create or replace function private.informe_texto_corto_valido(p text, p_max integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and char_length(btrim(p)) between 1 and p_max
     and char_length(p) <= p_max
     and p !~ '[[:cntrl:]]'
     and p !~ '@'
     and p !~* '(https?://|www\.)'
     -- (34) TELÉFONO: nueve cifras o más (antes, siete caracteres de cifras,
     -- espacios, puntos o guiones: «12-12-2026» contaba).
     and p !~ '\+?[0-9](?:[ .-]?[0-9]){8,}';
$$;
revoke all on function private.informe_texto_corto_valido(text, integer) from public, anon, authenticated;

-- ── 2. Las transiciones de una versión (arreglo 4) ─────────────────────────
-- Igual que en la 30 salvo la lista marcada «(34)».

create or replace function private.informes_versiones_al_cambiar()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_a text[];
begin
  if (new.id, new.informe_id, new.n) is distinct from (old.id, old.informe_id, old.n) then
    raise exception 'informes_carrera_versiones: no cambia de expediente ni de número' using errcode = '55000';
  end if;
  if old.estado <> 'generando' and
     (new.basada_en, new.motivo, new.entradas, new.entradas_ia, new.cifras, new.secciones, new.cambios, new.validacion,
      new.reglas_version, new.motor_version, new.clima_origen, new.modelo, new.coste_usd, new.error_mensaje,
      new.creada_por, new.creada_at)
     is distinct from
     (old.basada_en, old.motivo, old.entradas, old.entradas_ia, old.cifras, old.secciones, old.cambios, old.validacion,
      old.reglas_version, old.motor_version, old.clima_origen, old.modelo, old.coste_usd, old.error_mensaje,
      old.creada_por, old.creada_at) then
    raise exception 'informes_carrera_versiones: contenido_inmutable (la versión % ya no está generando)', old.n
      using errcode = '55000';
  end if;
  if old.aprobada_at is not null and
     (new.aprobada_por, new.aprobada_at, new.aprobacion, new.final_hash, new.final)
     is distinct from (old.aprobada_por, old.aprobada_at, old.aprobacion, old.final_hash, old.final) then
    raise exception 'informes_carrera_versiones: la aprobación no cambia' using errcode = '55000';
  end if;
  -- (34) UN sitio de las transiciones: `error → sustituida` (abrir la
  -- siguiente la cierra) y fuera `generando → sustituida` (nadie la usaba).
  v_a := case old.estado
    when 'generando' then array['generando', 'borrador', 'error', 'descartada']
    when 'borrador' then array['borrador', 'en_revision', 'aprobada', 'descartada', 'sustituida']
    when 'en_revision' then array['en_revision', 'aprobada', 'descartada', 'sustituida']
    when 'aprobada' then array['aprobada', 'entregada', 'sustituida']
    when 'entregada' then array['entregada', 'sustituida']
    when 'error' then array['sustituida']
    else array[]::text[] end;
  if not (new.estado = any (v_a)) then
    raise exception 'informes_carrera_versiones: transicion_no_valida (% → %)', old.estado, new.estado
      using errcode = '55000';
  end if;
  return new;
end $$;
revoke all on function private.informes_versiones_al_cambiar() from public, anon, authenticated;

-- ── 3. Abrir: el rechazo no para la D-7 y el error se cierra (arreglos 2 y 4) ─
-- Igual que en la 32 salvo lo marcado «(34)».

create or replace function public.informe_version_abrir(
  p_informe_id uuid,
  p_motivo text,
  p_secreto text default null
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_por uuid := private.informe_quien(p_secreto, p_informe_id, 'informe_version_abrir');
  v_i public.informes_carrera%rowtype;
  v_g public.informes_carrera_versiones%rowtype;
  v_n integer;
begin
  if p_motivo is null or (p_secreto is null and p_motivo not in ('solicitud', 'regenerar', 'respuestas', 'parametros'))
     or (p_secreto is not null and p_motivo <> 'd7') then
    raise exception 'informe_version_abrir: contenido_no_valido' using errcode = '22023';
  end if;
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  if not found then
    raise exception 'informe_version_abrir: no_es_tuyo' using errcode = '42501';
  end if;
  -- (34) El rechazo (D12) es de la PETICIÓN: para al entrenador, no a la D-7
  -- de lo que ya se entregó (D6: lo entregado sigue a la vista).
  if p_secreto is null and v_i.rechazado_at is not null then
    raise exception 'informe_version_abrir: rechazado' using errcode = '55000';
  end if;
  -- (32) El cerrojo: el entrenador no tira el borrador que otro está revisando
  -- (el cron de D-7, con secreto, sí: §3.5).
  if p_secreto is null and private.informe_tomada_por_otro(p_informe_id, v_i.version_borrador, v_por) then
    raise exception 'informe_version_abrir: tomada_por_otro' using errcode = '55000';
  end if;
  if p_motivo = 'd7' and (v_i.estado <> 'listo' or v_i.d7_modo = 'sin_d7') then
    raise exception 'informe_version_abrir: no_toca_d7' using errcode = '55000';
  end if;

  -- Una generación a la vez; la que lleva más de 15 min se da por perdida.
  select * into v_g from public.informes_carrera_versiones v
   where v.informe_id = p_informe_id and v.estado = 'generando' order by v.n desc limit 1;
  if found then
    if v_g.creada_at > now() - interval '15 minutes' then
      raise exception 'informe_version_abrir: ya_generando' using errcode = '55000';
    end if;
    update public.informes_carrera_versiones v set estado = 'error', error_mensaje = 'abandonada'
     where v.informe_id = p_informe_id and v.estado = 'generando';
  end if;

  -- El borrador abierto, si lo hay, queda sustituido por el nuevo; (34) y las
  -- que acabaron en error, también (si no, el expediente seguía en «Error»).
  update public.informes_carrera_versiones v set estado = 'sustituida'
   where v.informe_id = p_informe_id and v.estado in ('borrador', 'en_revision', 'error');

  select coalesce(max(v.n), 0) + 1 into v_n from public.informes_carrera_versiones v where v.informe_id = p_informe_id;
  insert into public.informes_carrera_versiones (informe_id, n, basada_en, motivo, estado, creada_por)
  values (p_informe_id, v_n,
          coalesce(v_i.version_borrador, case when v_i.estado = 'listo' then v_i.version end),
          p_motivo, 'generando', v_por);

  update public.informes_carrera i
     set version_borrador = v_n,
         regenerar_at = case when p_motivo = 'd7' then null else i.regenerar_at end
   where i.id = p_informe_id;
  return v_n;
end $$;

revoke all on function public.informe_version_abrir(uuid, text, text) from public;
grant execute on function public.informe_version_abrir(uuid, text, text) to anon, authenticated, service_role;

-- ── 4. Lo aprobado = la versión + las enmiendas vigentes (arreglo 3) ───────

-- Los espacios, colapsados: los de `\s` de JavaScript (normalizarTexto) uno a
-- uno, porque `[[:space:]]` depende del locale.
create or replace function private.informe_espacios(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(coalesce(p, ''),
    '[\s   -     　﻿]+', ' ', 'g'), ' ');
$$;
revoke all on function private.informe_espacios(text) from public, anon, authenticated;

-- ¿Es `p_final` el texto de la enmienda `p_despues` con sus marcadores puestos?
-- Espacios colapsados; cada `{{marcador}}` (motor: /\{\{\s*([a-z_]+)\s*\}\}/)
-- vale por un valor de 1..80 caracteres sin llaves ni «@», el mismo en todo el
-- texto. Sin marcadores, igual al carácter.
create or replace function private.informe_texto_de_enmienda(p_final text, p_despues text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text := private.informe_espacios(p_despues);
  f text := private.informe_espacios(p_final);
  v_trozos text[];
  v_nombres text[];
  v_grupos jsonb := '{}'::jsonb;
  v_patron text := '';
  v_g integer := 0;
  i integer;
begin
  if p_final is null or d = '' then
    return false;
  end if;
  select coalesce(array_agg(m.x[1] order by m.o), '{}'::text[]) into v_nombres
    from regexp_matches(d, '\{\{\s*([a-z_]+)\s*\}\}', 'g') with ordinality as m(x, o);
  if cardinality(v_nombres) = 0 then
    return f = d;
  end if;
  if cardinality(v_nombres) > 30 then
    return false;
  end if;
  v_trozos := regexp_split_to_array(d, '\{\{\s*[a-z_]+\s*\}\}');
  for i in 1 .. cardinality(v_trozos) loop
    -- El trozo literal, con lo que es especial en una expresión escapado.
    v_patron := v_patron || regexp_replace(v_trozos[i], '([]\\.^$*+?(){}|[])', '\\\1', 'g');
    if i <= cardinality(v_nombres) then
      if v_grupos ? v_nombres[i] then
        v_patron := v_patron || '\' || (v_grupos ->> v_nombres[i]);
      else
        v_g := v_g + 1;
        v_grupos := v_grupos || jsonb_build_object(v_nombres[i], v_g);
        v_patron := v_patron || '([^{}@]{1,80})';
      end if;
    end if;
  end loop;
  return f ~ ('^' || v_patron || '$');
end $$;
revoke all on function private.informe_texto_de_enmienda(text, text) from public, anon, authenticated;

-- null = `p_final` es la versión n con las enmiendas vigentes; si no, qué no cuadra.
create or replace function private.informe_final_conforme(p_informe_id uuid, p_n integer, p_final jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.informes_carrera_versiones%rowtype;
  v_vs jsonb;
  v_fs jsonb;
  v_nota text;
  v_off integer;
  vs jsonb;
  fs jsonb;
  v_clave text;
  v_texto jsonb;
  v_ocultar jsonb;
  v_visible boolean;
  v_fuera constant text[] := array['texto', 'visible', 'origen', 'marcadores'];
  i integer;
begin
  select * into v from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.n = p_n;
  if not found or v.secciones is null or jsonb_typeof(v.secciones) <> 'array' then
    return 'sin_contenido';
  end if;
  if (p_final -> 'entradas') is distinct from v.entradas then
    return 'entradas';
  end if;
  if nullif(p_final -> 'cifras', 'null'::jsonb) is distinct from v.cifras then
    return 'cifras';
  end if;
  if coalesce(nullif(p_final -> 'entradas_ia', 'null'::jsonb), '{}'::jsonb) is distinct from coalesce(v.entradas_ia, '{}'::jsonb) then
    return 'entradas_ia';
  end if;

  v_fs := p_final -> 'secciones';
  if jsonb_typeof(v_fs) is distinct from 'array' then
    return 'secciones';
  end if;
  select coalesce(jsonb_agg(s order by o), '[]'::jsonb) into v_vs
    from jsonb_array_elements(v.secciones) with ordinality as x(s, o)
   where s ->> 'clave' is distinct from 'nota';

  -- Una enmienda vigente de texto, o de ocultar a true, sin su sección: no vale.
  if exists (select 1 from public.informes_carrera_enmiendas e
              where e.informe_id = p_informe_id and e.retirada_at is null
                and ((e.ruta like 'texto.%'
                      and not exists (select 1 from jsonb_array_elements(v_vs) s where s ->> 'clave' = substr(e.ruta, 7)))
                  or (e.ruta like 'ocultar.%' and e.despues = 'true'::jsonb
                      and not exists (select 1 from jsonb_array_elements(v_vs) s where s ->> 'clave' = substr(e.ruta, 9))))) then
    return 'enmienda_sin_seccion';
  end if;

  -- La nota: delante, si y solo si hay una vigente que no esté en blanco.
  select e.despues #>> '{}' into v_nota from public.informes_carrera_enmiendas e
   where e.informe_id = p_informe_id and e.retirada_at is null and e.ruta = 'nota.cabecera'
     and jsonb_typeof(e.despues) = 'string';
  v_off := case when v_nota is not null and private.informe_espacios(v_nota) <> '' then 1 else 0 end;
  if jsonb_array_length(v_fs) <> jsonb_array_length(v_vs) + v_off then
    return 'secciones';
  end if;
  if v_off = 1 then
    fs := v_fs -> 0;
    if jsonb_typeof(fs) is distinct from 'object'
       or (fs - v_fuera - 'titulo') is distinct from '{"clave": "nota", "fuentes": []}'::jsonb
       or jsonb_typeof(fs -> 'titulo') is distinct from 'string' or char_length(fs ->> 'titulo') > 80
       or coalesce(fs -> 'visible', 'true'::jsonb) <> 'true'::jsonb
       or (fs -> 'origen') is distinct from '"entrenador"'::jsonb
       or not (fs -> 'marcadores' is null or jsonb_typeof(fs -> 'marcadores') = 'array')
       or not private.informe_texto_de_enmienda(fs ->> 'texto', v_nota) then
      return 'nota';
    end if;
  end if;

  for i in 0 .. jsonb_array_length(v_vs) - 1 loop
    vs := v_vs -> i;
    fs := v_fs -> (i + v_off);
    v_clave := vs ->> 'clave';
    if jsonb_typeof(fs) is distinct from 'object' or jsonb_typeof(vs) is distinct from 'object'
       or (fs - v_fuera) is distinct from (vs - v_fuera) then
      return 'seccion ' || coalesce(v_clave, '?');
    end if;
    v_texto := null;
    v_ocultar := null;
    select e.despues into v_texto from public.informes_carrera_enmiendas e
     where e.informe_id = p_informe_id and e.retirada_at is null and e.ruta = 'texto.' || v_clave;
    select e.despues into v_ocultar from public.informes_carrera_enmiendas e
     where e.informe_id = p_informe_id and e.retirada_at is null and e.ruta = 'ocultar.' || v_clave;
    -- Visible: lo que diga su `ocultar` vigente o, si no hay, lo de la versión.
    v_visible := case when v_ocultar is not null then v_ocultar is distinct from 'true'::jsonb
                      else coalesce(vs -> 'visible', 'true'::jsonb) <> 'false'::jsonb end;
    if (coalesce(fs -> 'visible', 'true'::jsonb) <> 'false'::jsonb) is distinct from v_visible then
      return 'visible ' || v_clave;
    end if;
    if v_texto is not null then
      if jsonb_typeof(v_texto) <> 'string'
         or not private.informe_texto_de_enmienda(fs ->> 'texto', v_texto #>> '{}')
         or (fs -> 'origen') is distinct from '"entrenador"'::jsonb
         or not (fs -> 'marcadores' is null or jsonb_typeof(fs -> 'marcadores') = 'array') then
        return 'texto ' || v_clave;
      end if;
    elsif (fs -> 'texto', fs -> 'origen', fs -> 'marcadores') is distinct from (vs -> 'texto', vs -> 'origen', vs -> 'marcadores') then
      return 'texto ' || v_clave;
    end if;
  end loop;
  return null;
end $$;
revoke all on function private.informe_final_conforme(uuid, integer, jsonb) from public, anon, authenticated;

-- Igual que en la 30 salvo lo marcado «(34)».
create or replace function private.informe_aplicar_aprobacion(
  p_informe_id uuid,
  p_n integer,
  p_final jsonb,
  p_hash text,
  p_aprobacion text,
  p_por uuid,
  p_d7_modo text,
  p_rpc text
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i public.informes_carrera%rowtype;
  v public.informes_carrera_versiones%rowtype;
  v_no text;
begin
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  select * into v from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.n = p_n for update;
  if not found or v_i.version_borrador is distinct from p_n or v.estado not in ('borrador', 'en_revision') then
    raise exception '%: version_vieja', p_rpc using errcode = '55000';
  end if;
  if exists (select 1 from public.informes_carrera_enmiendas e
              where e.informe_id = p_informe_id and e.retirada_at is null and e.conflicto_en is not null) then
    raise exception '%: hay_conflictos', p_rpc using errcode = '55000';
  end if;
  if p_final is null or jsonb_typeof(p_final) <> 'object' or jsonb_typeof(p_final -> 'entradas') is distinct from 'object' then
    raise exception '%: final_no_valido', p_rpc using errcode = '22023';
  end if;
  -- (34) Lo aprobado es la versión n con las enmiendas vigentes, no lo que mande el cliente.
  v_no := private.informe_final_conforme(p_informe_id, p_n, p_final);
  if v_no is not null then
    raise exception '%: final_no_valido (%)', p_rpc, v_no using errcode = '22023';
  end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    raise exception '%: hash_no_valido', p_rpc using errcode = '22023';
  end if;
  if p_d7_modo is null or p_d7_modo not in ('revisar', 'sola_si_no_cambia', 'sin_d7') then
    raise exception '%: d7_modo_no_valido', p_rpc using errcode = '22023';
  end if;
  -- Una aprobada SIN entregar que queda atrás se sustituye; la ENTREGADA sigue
  -- en la fila (y a la vista) hasta que se entregue esta.
  update public.informes_carrera_versiones x set estado = 'sustituida'
   where x.informe_id = p_informe_id and x.n <> p_n and x.estado = 'aprobada';
  update public.informes_carrera_versiones x
     set estado = 'aprobada', aprobada_por = p_por, aprobada_at = now(), aprobacion = p_aprobacion,
         final_hash = p_hash,
         -- (34) Lo comprobado de `p_final`; lo demás, de la versión.
         final = jsonb_build_object(
           'entradas', p_final -> 'entradas',
           'entradas_ia', p_final -> 'entradas_ia',
           'cifras', p_final -> 'cifras',
           'secciones', p_final -> 'secciones',
           'cambios', v.cambios,
           'reglas_version', v.reglas_version,
           'clima_origen', coalesce(v.clima_origen, 'tipico'),
           'modelo', v.modelo,
           'coste_usd', v.coste_usd)
   where x.id = v.id;

  -- La fila NO cambia de contenido aquí: solo el modo de la D-7 y el borrador cerrado.
  update public.informes_carrera i
     set version_borrador = null,
         d7_modo = p_d7_modo,
         d7_autorizado_por = case when p_d7_modo <> 'sola_si_no_cambia' then null
                                  when p_aprobacion = 'manual' then p_por
                                  else i.d7_autorizado_por end
   where i.id = p_informe_id;
  return p_n;
end $$;
revoke all on function private.informe_aplicar_aprobacion(uuid, integer, jsonb, text, text, uuid, text, text) from public, anon, authenticated;

-- ── 5. La D-7 que sale sola no pisa lo pendiente (arreglo 1) ───────────────

-- ¿Hay algo POSTERIOR a lo entregado que el entrenador aún no ha entregado?
-- Una versión aprobada sin entregar, o una petición posterior (D6) que no se
-- ha rechazado después (D12). UN sitio: lo usan el contexto y la previa.
create or replace function private.informe_pendiente_posterior(p_informe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select exists (select 1 from public.informes_carrera_versiones x
                    where x.informe_id = i.id and x.estado = 'aprobada')
        or (i.solicitado_at is not null
            and i.solicitado_at > coalesce(i.entregado_at, '-infinity'::timestamptz)
            and (i.rechazado_at is null or i.rechazado_at < i.solicitado_at))
      from public.informes_carrera i where i.id = p_informe_id), false);
$$;
revoke all on function private.informe_pendiente_posterior(uuid) from public, anon, authenticated;

-- Igual que en la 33 salvo lo marcado «(34)».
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
         and (e.creada_at > v_desde or e.retirada_at > v_desde)),
    -- (34) Una aprobada sin entregar o una petición posterior: por revisar.
    'pendiente_posterior', private.informe_pendiente_posterior(p_informe_id));
end $$;

revoke all on function public.informe_d7_contexto(text, uuid) from public;
grant execute on function public.informe_d7_contexto(text, uuid) to anon, authenticated, service_role;

-- Igual que en la 31 salvo lo marcado «(34)».
create or replace function public.informe_aprobar_previa(
  p_secreto text,
  p_informe_id uuid,
  p_n integer,
  p_final jsonb,
  p_hash text
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i public.informes_carrera%rowtype;
  v public.informes_carrera_versiones%rowtype;
begin
  perform private.assert_webhook_secret('preparar_carrera', coalesce(p_secreto, ''));
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  if not found or v_i.d7_modo <> 'sola_si_no_cambia' or v_i.d7_autorizado_por is null then
    raise exception 'informe_aprobar_previa: modo_no_permite' using errcode = '55000';
  end if;
  -- (31) Si el atleta cambió de entrenador (o el expediente de dueño), el
  -- visto bueno del de antes ya no vale: se queda en «D-7 por revisar».
  if not (case when v_i.athlete_id is not null
               then exists (select 1 from public.athletes a
                             where a.id = v_i.athlete_id and a.coach_id = v_i.d7_autorizado_por)
               else v_i.coach_id is not distinct from v_i.d7_autorizado_por end) then
    raise exception 'informe_aprobar_previa: modo_no_permite (cambió el dueño)' using errcode = '55000';
  end if;
  -- (34) Lo que el entrenador aprobó y no ha entregado, o una petición nueva
  -- (D6), no lo tira una D-7 hecha desde lo de antes: se queda por revisar.
  if private.informe_pendiente_posterior(p_informe_id) then
    raise exception 'informe_aprobar_previa: pendiente_posterior' using errcode = '55000';
  end if;
  select * into v from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.n = p_n;
  if not found or v.motivo <> 'd7' then
    raise exception 'informe_aprobar_previa: no_es_d7' using errcode = '55000';
  end if;
  if v.estado <> 'borrador' then
    raise exception 'informe_aprobar_previa: version_vieja' using errcode = '55000';
  end if;
  perform private.informe_aplicar_aprobacion(p_informe_id, p_n, p_final, p_hash, 'previa', v_i.d7_autorizado_por,
    'sola_si_no_cambia', 'informe_aprobar_previa');
  -- Aprueba y entrega a la vez: pasa a la fila. El aviso lo apunta luego el cron con informe_entregar.
  perform private.informe_copiar_a_la_fila(p_informe_id, p_n);
  return p_n;
end $$;

revoke all on function public.informe_aprobar_previa(text, uuid, integer, jsonb, text) from public;
grant execute on function public.informe_aprobar_previa(text, uuid, integer, jsonb, text) to anon, authenticated, service_role;

commit;
