-- =============================================================================
-- 20261128140000 · SEGURIDAD DEL FORMULARIO PÚBLICO de «Preparar carrera»
-- (28-nov-2026). Los arreglos de la base de
-- docs/specs/preparar-carrera/SEGURIDAD-FORMULARIO.md (S-01, S-03, S-13, S-16).
--
-- SIN APLICAR. SOLO CREA Y REEMPLAZA (ni un `drop` ni un `delete`): vale por el
-- MCP de Supabase. Se puede pegar dos veces. VA DESPUÉS DE 20261127100000 y
-- 20261127110000 (24 y 25). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/28-seguridad-formulario.sql. Probada en
-- PGlite: lib/preparacion-carrera/migracion-preparar-carrera.test.ts («los
-- arreglos de SEGURIDAD-FORMULARIO.md»).
--
-- QUÉ CAMBIA
--   1. `private.preparar_correo_valido(text)`: la forma del correo, MÁS
--      ESTRICTA que la de antes (S-13): parte local de 1 a 64 caracteres de
--      `a-z 0-9 . _ % + -` (nada de < > " ; , ' ni espacios) y un dominio de
--      etiquetas `a-z 0-9 -` que no empiezan ni acaban en guion, con al menos
--      un punto. La MISMA regla que `correoValido` de
--      lib/preparacion-carrera/modelo.ts (un test lo vigila con una batería).
--   2. `informe_publico_solicitar`, con los CONTADORES EN CASCADA (S-01):
--      antes sumaba todos los contadores en cada envío, también los
--      rechazados, y una sola IP agotaba el tope GLOBAL para todos. Ahora:
--      (a) la huella de IP cuenta cada intento (es de quien envía) y, si se
--      pasa, para ahí; (b) se valida todo sin contar más; (c) el correo
--      cuenta solo si la petición es válida; (d) el GLOBAL cuenta solo las
--      peticiones válidas que pasaron (a) y (c) (decisión D4 del dueño).
--      «ya_pedida» devuelve también el id de la petición (S-03): el servidor
--      responde la MISMA pantalla y le manda a ESE correo su enlace personal;
--      cuenta en el tope del correo.
--      Repetir una petición SIN CONFIRMAR ya no pisa la anterior (S-16): lo de
--      la anterior (su ficha, sus respuestas y sus casillas) se guarda en
--      `pendientes` y su enlace sigue valiendo hasta que caduque.
--   3. `informe_publico_confirmar`: confirma la ficha que se pulsa, sea la
--      última o una de `pendientes`, con SUS respuestas y SOLO SUS casillas
--      (`confirmacion_casillas`): las de otra petición del mismo correo quedan
--      como prueba sin confirmar y nunca apuntan a nadie en la lista comercial.
--   4. Dos columnas en `peticiones_informe` (`confirmacion_casillas`,
--      `pendientes`), sin permisos para nadie con sesión (el entrenador lee
--      solo las columnas que ya tenía).
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): volver
-- a pegar las dos funciones de 20261127100000 y quitar las dos columnas y el
-- índice `peticiones_informe_pendientes_idx`.
-- =============================================================================

begin;

-- ── 1. La forma del correo (S-13) ───────────────────────────────────────────

create or replace function private.preparar_correo_valido(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and char_length(p) between 3 and 254
     and p ~ '^[a-z0-9._%+-]{1,64}@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$';
$$;
revoke all on function private.preparar_correo_valido(text) from public, anon, authenticated;

-- ── 2. Las peticiones pendientes de la misma persona (S-16) ─────────────────

-- Las casillas (ids de `consentimientos`) de la petición que confirma la ficha
-- vigente. null en las anteriores a esta migración: entonces se confirman todas.
alter table public.peticiones_informe add column if not exists confirmacion_casillas uuid[];
-- Las peticiones ANTERIORES del mismo correo y carrera aún sin confirmar:
-- [{ h: huella de su ficha, caduca, tramo, d7, respuestas, casillas: [ids] }].
-- Como mucho 5 (el tope del correo es 3 al día). Se vacía al confirmar.
alter table public.peticiones_informe add column if not exists pendientes jsonb
  check (pendientes is null or (jsonb_typeof(pendientes) = 'array' and jsonb_array_length(pendientes) <= 5));
create index if not exists peticiones_informe_pendientes_idx
  on public.peticiones_informe using gin (pendientes jsonb_path_ops) where pendientes is not null;

comment on column public.peticiones_informe.pendientes is
  'Peticiones anteriores del mismo correo y carrera aún SIN CONFIRMAR (huella de su ficha, caducidad, tramo, D-7, respuestas e ids de sus casillas). Repetir la petición ya no anula la anterior (SEGURIDAD-FORMULARIO.md S-16). Se vacía al confirmar.';

-- ── 3. PEDIR, con los contadores en cascada ─────────────────────────────────

-- Devuelve { resultado, … }: ok (+ peticion_id, ficha_confirmacion, caduca_at)
-- · apagado · menor_de_14 · demasiadas · email_no_valido · carrera_no_disponible
-- · sin_consentimiento · ya_pedida (+ peticion_id: el servidor le manda su
-- enlace a ESE correo y enseña la misma pantalla que con ok) · datos_no_validos.
create or replace function public.informe_publico_solicitar(
  p_secreto text,
  p_ip_huella text,
  p_entrenador uuid,
  p_email text,
  p_catalogo_id uuid,
  p_tramo_edad text,
  p_actualizar_d7 boolean,
  p_respuestas jsonb,
  p_consentimientos jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_ok boolean;
  v_c jsonb;
  v_tipos text[] := '{}';
  v_fecha date;
  v_previa public.peticiones_informe%rowtype;
  v_peticion uuid;
  v_casillas uuid[];
  v_pendientes jsonb;
  v_ficha text := private.preparar_ficha();
  v_caduca timestamptz := now() + interval '72 hours';
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);

  if coalesce(private.informes_parametro('formulario_publico_activo'), 0) <> 1 then
    return jsonb_build_object('resultado', 'apagado');
  end if;
  -- Menos de 14: no se guarda NADA, ni el correo ni un contador (CHECKLIST.md E-02).
  if p_tramo_edad = 'menos_de_14' then
    return jsonb_build_object('resultado', 'menor_de_14');
  end if;
  if p_ip_huella is null or p_ip_huella !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;

  -- (a) La huella de IP: cuenta CADA intento (es de quien envía). Las dos
  -- ventanas suman; si una se pasa, aquí se para y no toca nada más.
  v_ok := private.informes_contar('ip_hora', p_ip_huella, interval '1 hour');
  v_ok := private.informes_contar('ip_dia', p_ip_huella, interval '1 day') and v_ok;
  if not v_ok then
    return jsonb_build_object('resultado', 'demasiadas');
  end if;

  -- (b) La forma, sin contar nada más.
  if not private.preparar_correo_valido(v_email) then
    return jsonb_build_object('resultado', 'email_no_valido');
  end if;
  if coalesce(p_tramo_edad, '') not in ('18_o_mas', '14_a_17') or p_actualizar_d7 is null then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;
  if p_entrenador is null or not exists (
       select 1 from public.profiles pr where pr.id = p_entrenador and pr.role in ('coach', 'admin')) then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;
  -- Solo carreras con fecha de los próximos 11 meses: la D-7 cae siempre
  -- dentro del plazo de 12 meses (CHECKLIST.md A-08).
  select cc.fecha into v_fecha from public.carreras_catalogo cc
   where cc.id = p_catalogo_id and cc.visible
     and cc.fecha is not null and cc.fecha >= current_date and cc.fecha <= current_date + interval '11 months';
  if v_fecha is null then
    return jsonb_build_object('resultado', 'carrera_no_disponible');
  end if;
  if not private.informes_respuestas_validas(coalesce(p_respuestas, '{}'::jsonb)) then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;

  -- Las casillas: forma y sin repetir; la del informe, en «sí»; la comercial,
  -- obligatoria de responder con 18 o más (sí o no) e imposible con 14-17.
  if p_consentimientos is null or jsonb_typeof(p_consentimientos) <> 'array'
     or jsonb_array_length(p_consentimientos) not between 1 and 2 then
    return jsonb_build_object('resultado', 'sin_consentimiento');
  end if;
  for v_c in select * from jsonb_array_elements(p_consentimientos) loop
    if jsonb_typeof(v_c) <> 'object'
       or coalesce(v_c ->> 'tipo', '') not in ('informe_carrera', 'comunicaciones_entrenador')
       or (v_c ->> 'tipo') = any (v_tipos)
       or coalesce(v_c ->> 'version', '') !~ '^[a-z0-9.-]{1,40}$'
       or jsonb_typeof(v_c -> 'otorgado') is distinct from 'boolean'
       or jsonb_typeof(v_c -> 'texto') is distinct from 'string'
       or char_length(v_c ->> 'texto') not between 1 and 2000 then
      return jsonb_build_object('resultado', 'datos_no_validos');
    end if;
    v_tipos := v_tipos || (v_c ->> 'tipo');
  end loop;
  if not exists (select 1 from jsonb_array_elements(p_consentimientos) e
                  where e ->> 'tipo' = 'informe_carrera' and (e ->> 'otorgado')::boolean) then
    return jsonb_build_object('resultado', 'sin_consentimiento');
  end if;
  if p_tramo_edad = '18_o_mas' and not ('comunicaciones_entrenador' = any (v_tipos)) then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;
  if p_tramo_edad = '14_a_17' and exists (select 1 from jsonb_array_elements(p_consentimientos) e
                  where e ->> 'tipo' = 'comunicaciones_entrenador' and (e ->> 'otorgado')::boolean) then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;

  -- (c) El correo: solo las peticiones válidas (también «ya_pedida»: manda un correo).
  if not private.informes_contar('email_dia', private.preparar_huella(v_email), interval '1 day') then
    return jsonb_build_object('resultado', 'demasiadas');
  end if;

  -- (d) El GLOBAL: solo lo válido que pasó la IP y el correo (decisión D4).
  v_ok := private.informes_contar('global_hora', 'todas', interval '1 hour');
  v_ok := private.informes_contar('global_dia', 'todas', interval '1 day') and v_ok;
  if not v_ok then
    return jsonb_build_object('resultado', 'demasiadas');
  end if;

  select * into v_previa
    from public.peticiones_informe pi
   where pi.coach_id = p_entrenador and pi.email = v_email and pi.catalogo_id = p_catalogo_id
   for update;

  if v_previa.id is not null and v_previa.confirmado_at is not null then
    return jsonb_build_object('resultado', 'ya_pedida', 'peticion_id', v_previa.id);
  end if;

  if v_previa.id is null then
    insert into public.peticiones_informe
      (coach_id, email, catalogo_id, fecha_carrera, tramo_edad, actualizar_d7, respuestas, confirmacion_hash, confirmacion_caduca_at)
    values (p_entrenador, v_email, p_catalogo_id, v_fecha, p_tramo_edad, p_actualizar_d7,
            coalesce(p_respuestas, '{}'::jsonb), private.preparar_huella(v_ficha), v_caduca)
    returning id into v_peticion;
  else
    -- Sin confirmar todavía (S-16): lo de la anterior NO se pisa; se guarda
    -- en `pendientes` con su ficha, que sigue valiendo hasta que caduque. Solo
    -- las que no han caducado, las 4 más nuevas (más esta, 5).
    v_peticion := v_previa.id;
    select coalesce(jsonb_agg(e order by (e ->> 'caduca')::timestamptz), '[]'::jsonb) into v_pendientes
      from (select e from jsonb_array_elements(
                     coalesce(v_previa.pendientes, '[]'::jsonb)
                     || jsonb_build_array(jsonb_build_object(
                          'h', v_previa.confirmacion_hash, 'caduca', v_previa.confirmacion_caduca_at,
                          'tramo', v_previa.tramo_edad, 'd7', v_previa.actualizar_d7,
                          'respuestas', v_previa.respuestas,
                          'casillas', coalesce(to_jsonb(v_previa.confirmacion_casillas), 'null'::jsonb)))) e
             where e ->> 'h' is not null and (e ->> 'caduca')::timestamptz >= now()
             order by (e ->> 'caduca')::timestamptz desc
             limit 4) x;
    update public.peticiones_informe pi
       set fecha_carrera = v_fecha, tramo_edad = p_tramo_edad, actualizar_d7 = p_actualizar_d7,
           respuestas = coalesce(p_respuestas, '{}'::jsonb),
           confirmacion_hash = private.preparar_huella(v_ficha), confirmacion_caduca_at = v_caduca,
           pendientes = nullif(v_pendientes, '[]'::jsonb)
     where pi.id = v_peticion;
  end if;

  with nuevas as (
    insert into public.consentimientos (peticion_id, coach_id, tipo, version, otorgado, texto, origen, user_id)
    select v_peticion, p_entrenador, e ->> 'tipo', e ->> 'version', (e ->> 'otorgado')::boolean, e ->> 'texto',
           'formulario_publico', null
      from jsonb_array_elements(p_consentimientos) e
    returning id
  )
  select array_agg(n.id) into v_casillas from nuevas n;
  update public.peticiones_informe pi set confirmacion_casillas = v_casillas where pi.id = v_peticion;

  return jsonb_build_object('resultado', 'ok', 'peticion_id', v_peticion,
                            'ficha_confirmacion', v_ficha, 'caduca_at', v_caduca);
end $$;

comment on function public.informe_publico_solicitar(text, text, uuid, text, uuid, text, boolean, jsonb, jsonb) is
  'El formulario público de «Preparar carrera» (servidor, secreto preparar_carrera): contadores EN CASCADA (IP → forma → correo → global, y el global solo cuenta lo válido: SEGURIDAD-FORMULARIO.md S-01), barrera de edad, la petición SIN CONFIRMAR con sus casillas y la ficha de confirmación (72 h, un solo uso). Repetirla sin confirmar no anula la anterior (S-16). «ya_pedida» lleva el id de la petición (S-03). Apagado mientras formulario_publico_activo <> 1.';

revoke all on function public.informe_publico_solicitar(text, text, uuid, text, uuid, text, boolean, jsonb, jsonb) from public;
grant execute on function public.informe_publico_solicitar(text, text, uuid, text, uuid, text, boolean, jsonb, jsonb) to anon, authenticated, service_role;

-- ── 4. CONFIRMAR la ficha que se pulsa ──────────────────────────────────────

-- Igual que en 20261127100000, salvo que la ficha puede ser la vigente o una
-- de `pendientes` (S-16): se confirma con SUS respuestas y SOLO SUS casillas.
create or replace function public.informe_publico_confirmar(
  p_secreto text,
  p_ficha text,
  p_texto_solo_informe text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.peticiones_informe%rowtype;
  v_h text;
  v_e jsonb;
  v_casillas uuid[];
  v_retirada uuid;
  v_com record;
  v_derechos text := private.preparar_ficha();
  v_baja text;
  v_destinatario uuid;
  v_nuevo boolean;
  v_informe uuid;
  v_carrera text;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('resultado', 'no_valida');
  end if;
  v_h := private.preparar_huella(p_ficha);

  select * into v_p from public.peticiones_informe pi
   where pi.confirmacion_hash = v_h
   for update;
  if found then
    if v_p.confirmacion_caduca_at < now() then
      return jsonb_build_object('resultado', 'caducada');
    end if;
    v_casillas := v_p.confirmacion_casillas;
  else
    select * into v_p from public.peticiones_informe pi
     where pi.pendientes is not null and pi.confirmado_at is null
       and pi.pendientes @> jsonb_build_array(jsonb_build_object('h', v_h))
     for update;
    if not found then
      return jsonb_build_object('resultado', 'no_valida');
    end if;
    select e into v_e from jsonb_array_elements(v_p.pendientes) e where e ->> 'h' = v_h limit 1;
    if (v_e ->> 'caduca')::timestamptz < now() then
      return jsonb_build_object('resultado', 'caducada');
    end if;
    -- Lo de ESA petición.
    v_p.tramo_edad := v_e ->> 'tramo';
    v_p.actualizar_d7 := (v_e ->> 'd7')::boolean;
    v_p.respuestas := coalesce(v_e -> 'respuestas', '{}'::jsonb);
    if jsonb_typeof(v_e -> 'casillas') = 'array' then
      select array_agg(x::uuid) into v_casillas from jsonb_array_elements_text(v_e -> 'casillas') x;
    end if;
  end if;
  if p_texto_solo_informe is not null and char_length(p_texto_solo_informe) not between 1 and 2000 then
    return jsonb_build_object('resultado', 'no_valida');
  end if;

  update public.peticiones_informe pi
     set confirmado_at = now(), confirmacion_hash = null, confirmacion_caduca_at = null,
         pendientes = null, confirmacion_casillas = null,
         tramo_edad = v_p.tramo_edad, actualizar_d7 = v_p.actualizar_d7, respuestas = v_p.respuestas,
         derechos_hash = private.preparar_huella(v_derechos)
   where pi.id = v_p.id;
  -- Solo SUS casillas (las de otra petición del mismo correo quedan sin confirmar).
  update public.consentimientos c set confirmado_en = now()
   where c.peticion_id = v_p.id and c.confirmado_en is null and c.bloqueada_en is null
     and (v_casillas is null or c.id = any (v_casillas));

  if p_texto_solo_informe is not null then
    insert into public.consentimientos (peticion_id, coach_id, tipo, version, otorgado, texto, origen, user_id, confirmado_en)
    select v_p.id, v_p.coach_id, 'comunicaciones_entrenador', c.version, false, p_texto_solo_informe, 'formulario_publico', null, now()
      from public.consentimientos c
     where c.peticion_id = v_p.id and c.tipo = 'comunicaciones_entrenador' and c.bloqueada_en is null
       and (v_casillas is null or c.id = any (v_casillas))
     order by c.en desc, c.id desc limit 1
    returning id into v_retirada;
    if v_casillas is not null and v_retirada is not null then
      v_casillas := v_casillas || v_retirada;
    end if;
  end if;

  -- La casilla comercial vigente de ESTA petición (solo de sus casillas).
  select c.version, c.texto, c.en, c.otorgado into v_com
    from public.consentimientos c
   where c.peticion_id = v_p.id and c.tipo = 'comunicaciones_entrenador' and c.bloqueada_en is null
     and (v_casillas is null or c.id = any (v_casillas))
   order by c.en desc, c.id desc limit 1;

  if v_p.tramo_edad = '18_o_mas' and coalesce(v_com.otorgado, false)
     and not exists (select 1 from private.exclusiones_comerciales x
                      where x.coach_id = v_p.coach_id and x.email_huella = private.preparar_huella(v_p.email)
                        and x.desde >= v_com.en) then
    select cc.nombre into v_carrera from public.carreras_catalogo cc where cc.id = v_p.catalogo_id;
    v_baja := private.preparar_ficha();
    insert into public.destinatarios_comerciales as d (coach_id, email, carrera_nombre, consentido_en, confirmado_en, baja_hash)
    values (v_p.coach_id, v_p.email, v_carrera, v_com.en, now(), private.preparar_huella(v_baja))
    on conflict (coach_id, email) do update
      set consentido_en = greatest(d.consentido_en, excluded.consentido_en),
          confirmado_en = excluded.confirmado_en, carrera_nombre = excluded.carrera_nombre
    returning d.id, (d.xmax = 0) into v_destinatario, v_nuevo;
    -- Ya estaba en la lista: conserva SU ficha de baja (la de sus correos).
    if not v_nuevo then
      v_baja := null;
    end if;
    -- La prueba propia de la entrada en la lista (copia fiel de la casilla).
    insert into public.consentimientos (destinatario_id, coach_id, tipo, version, otorgado, texto, origen, user_id, en, confirmado_en)
    values (v_destinatario, v_p.coach_id, 'comunicaciones_entrenador', v_com.version, true, v_com.texto,
            'formulario_publico', null, v_com.en, now());
  end if;

  insert into public.informes_carrera as i (peticion_id, catalogo_id, fecha_carrera, entradas)
  values (v_p.id, v_p.catalogo_id, v_p.fecha_carrera, jsonb_build_object('respuestas', v_p.respuestas))
  on conflict (peticion_id) where peticion_id is not null do nothing
  returning i.id into v_informe;
  if v_informe is null then
    select i.id into v_informe from public.informes_carrera i where i.peticion_id = v_p.id;
  end if;

  return jsonb_build_object('resultado', 'ok', 'peticion_id', v_p.id, 'informe_id', v_informe,
                            'ficha_derechos', v_derechos, 'ficha_baja', v_baja);
end $$;

comment on function public.informe_publico_confirmar(text, text, text) is
  'Confirma la ficha que se pulsa (la vigente o una pendiente: SEGURIDAD-FORMULARIO.md S-16) con SUS respuestas y SOLO SUS casillas, crea el informe pendiente, emite la ficha del enlace personal y, si toca, la entrada en la lista comercial con su prueba.';

revoke all on function public.informe_publico_confirmar(text, text, text) from public;
grant execute on function public.informe_publico_confirmar(text, text, text) to anon, authenticated, service_role;

commit;
