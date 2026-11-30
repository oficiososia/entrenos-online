-- 43 + 41 JUNTAS (30-nov-2026). Pegar en el SQL Editor de Supabase, de una vez. Orden: primero la 43 (tope de cifras a 64 KB), luego la 41 (formulario sin correo).

-- 43 · EL TOPE DE `cifras` SUBE DE 16 KB A 64 KB (30-nov).
--
-- EL CASO: con las tomas por marca·producto·sabor (la 40) y la previsión hora a
-- hora de la carrera (`clima.horas`), las `cifras` de un informe personal ya no
-- caben en 16 KB: la v3 de Carla ocupaba 13,5 KB y la v4 pasaba de 16 KB
-- (`informes_carrera_versiones_cifras_check`). La 42 y el código ya hacen que
-- una versión que no cabe FALLE con el motivo y sin pagar la IA; esta sube el
-- tope para que quepa.
--
-- POR QUÉ SUBIR Y NO ENCOGER: las `cifras` son lo que la versión CONGELA (las
-- reglas y sus números, y los productos de las tomas con sus cifras, su fuente
-- y su fecha: la versión se tiene que seguir leyendo igual aunque cambie el
-- catálogo). Lo que se podría quitar sin perder nada (las claves a `null`, los
-- puestos que salen en dos tablas) son 2-3 KB, se los comería la próxima
-- pieza y obligaría a tocar los pintores de las dos apps. 64 KB es el tope de
-- `entradas` y `secciones` de la misma fila.
--
-- QUÉ HACE: cambia el CHECK de `cifras` en las DOS tablas que lo llevan (la
-- versión y la fila, porque `informe_copiar_a_la_fila` copia las `cifras` de la
-- versión a la fila al entregar): el mismo CHECK con 65536 en vez de 16384.
-- Nada más: ni datos, ni funciones, ni permisos.
--
-- LLEVA `drop constraint`: el MCP de Supabase lo rechaza; la pega el dueño en
-- el SQL Editor. Se puede pegar dos veces (`drop constraint if exists`).
-- Copia idéntica: docs/entregables/aplicar-en-supabase/43-cifras-64kb.sql.
-- Probada en PGlite (lib/preparacion-carrera/migracion-cifras-64kb.test.ts).
-- PEGARLA ANTES de desplegar el código con `TOPES_DE_LA_VERSION.cifras =
-- 65_536` (motor/servidor.ts): con el código nuevo y la base vieja, una versión
-- de más de 16 KB se pagaría y la base la rechazaría (falla con su motivo).

begin;

alter table public.informes_carrera_versiones
  drop constraint if exists informes_carrera_versiones_cifras_check;
alter table public.informes_carrera_versiones
  add constraint informes_carrera_versiones_cifras_check
  check (cifras is null or (jsonb_typeof(cifras) = 'object' and octet_length(cifras::text) <= 65536));

alter table public.informes_carrera
  drop constraint if exists informes_carrera_cifras_check;
alter table public.informes_carrera
  add constraint informes_carrera_cifras_check
  check (cifras is null or (jsonb_typeof(cifras) = 'object' and octet_length(cifras::text) <= 65536));

commit;


-- =============================================================================
-- 20261130100000 · PREPARAR CARRERA — EL FORMULARIO PÚBLICO SIN CORREO
-- (30-nov-2026). Decisión del dueño: «directamente en pantalla, todo ahí,
-- fácil, sencillo». No se envía ningún correo (Resend, más adelante): la
-- confirmación por enlace de correo (72 h) era un callejón sin salida.
-- Legal: docs/legal/preparar-carrera/VALIDACION-DATOS.md §12; seguridad:
-- docs/specs/preparar-carrera/SEGURIDAD-FORMULARIO.md §7.
--
-- SIN APLICAR. SOLO CREA, AÑADE Y REEMPLAZA: ni un `drop`. Lleva UN `delete`
-- dentro de una función de disparador (§7): si el MCP lo rechaza, se pega en
-- el SQL Editor. Se puede pegar dos veces. VA DESPUÉS DE LA 40
-- (20261129160000). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/41-formulario-sin-correo.sql. Probada
-- en PGlite: lib/preparacion-carrera/migracion-formulario-sin-correo.test.ts.
--
-- QUÉ CAMBIA
--   1. PEDIR = QUEDA PEDIDA. La RPC nueva `informe_publico_pedir` (servidor,
--      secreto `preparar_carrera`) guarda la petición ya EN FIRME
--      (`confirmado_at` = ahora: la columna conserva su nombre), sus casillas,
--      el EXPEDIENTE del entrenador (`informes_carrera` con `coach_id`,
--      `origen = 'publica'`, `solicitud`, `solicitado_at` y `adulto`: sale en
--      la bandeja de Competiciones como «Solicitado») y la ficha del ENLACE
--      PERSONAL, que el servidor enseña EN PANTALLA. Las dos de antes,
--      `informe_publico_solicitar` e `informe_publico_confirmar`, quedan
--      RETIRADAS (responden `retirada` y no tocan nada).
--   2. EL CORREO ES OPCIONAL y solo se guarda si hace falta:
--      · `p_aviso_por_correo` («Avísame cuando esté listo»): el correo va a la
--        petición. Sin él, la columna NOT NULL lleva un relleno por petición
--        que no es de nadie (`p<32 hex>@sin-correo.invalid`, RFC 2606).
--        VALIDACION-DATOS §12: el servidor NO lo pide mientras no haya
--        proveedor de correo.
--      · la casilla «Avisos de Nexo» (`comunicaciones_entrenador`, 18+):
--        el correo va APARTE, a `destinatarios_comerciales`, SIN VERIFICAR
--        (`correo_verificado_at` null: nada comercial hasta verificarlo); la
--        petición solo guarda el id (`comercial_id`, sin permiso para nadie
--        con sesión) para poder darse de baja desde el enlace personal.
--   3. LÍMITES MÁS DUROS (sin confirmación por correo, el spam se corta en la
--      base): por huella de IP 3/hora y 6/día; global 30/hora y 120/día. Solo
--      si siguen en el valor de partida (no pisa una calibración del dueño).
--   4. `peticion_informe_ver`: sin el relleno (correo null), si pidió aviso,
--      la lista comercial por `comercial_id` y el estado del expediente
--      (solicitado, rechazado con su motivo, entregado).
--   5. `peticion_informe_baja_comercial`: la entrada de la lista por
--      `comercial_id` (o por el correo, si es de verdad).
--   6. `informe_entregar`: una petición pública se entrega también por
--      `nexo` (= EN SU ENLACE PERSONAL); por correo, solo si hay correo de verdad.
--   7. Al borrarse una petición (su «Borrar todo» o la purga), su entrada SIN
--      VERIFICAR de la lista comercial se va con ella (VALIDACION-DATOS §12.8).
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): volver
-- a pegar `informe_publico_solicitar` e `informe_publico_confirmar` de la 28,
-- `peticion_informe_ver` de la 24, `peticion_informe_baja_comercial` de la 25 e
-- `informe_entregar` de la 32; quitar `informe_publico_pedir`, el disparador
-- `trg_peticion_borrada_lead_sin_verificar` y su función, las dos columnas y las
-- dos funciones `private.preparar_*correo*` nuevas; los límites, a mano.
-- =============================================================================

begin;

-- ── 1. Las columnas ─────────────────────────────────────────────────────────

alter table public.peticiones_informe
  add column if not exists comercial_id uuid references public.destinatarios_comerciales(id) on delete set null;
comment on column public.peticiones_informe.comercial_id is
  'La entrada de la lista comercial («Avisos de Nexo») que se creó con esta petición, para darse de baja desde el enlace personal. Interna: sin permiso para nadie con sesión (el entrenador no cruza la lista con la petición, CHECKLIST C-06).';

alter table public.destinatarios_comerciales add column if not exists correo_verificado_at timestamptz;
comment on column public.destinatarios_comerciales.correo_verificado_at is
  'Cuándo demostró la persona que el correo es suyo. null = SIN VERIFICAR (formulario sin correo, 30-nov-2026): NO se le manda nada comercial; el primer correo, cuando haya proveedor, es el de confirmar (VALIDACION-DATOS §12.8).';
comment on column public.destinatarios_comerciales.confirmado_en is
  'Hasta el 30-nov-2026, cuándo confirmó el correo (doble confirmación). Desde entonces, cuándo marcó la casilla en pantalla; la verificación del correo va en correo_verificado_at.';
-- Las de antes de hoy sí confirmaron su correo (doble confirmación). Solo esas:
-- pegarla otra vez no da por verificada una entrada nueva.
update public.destinatarios_comerciales d set correo_verificado_at = d.confirmado_en
 where d.correo_verificado_at is null and d.created_at < timestamptz '2026-11-30 00:00:00+01';

-- ── 2. El relleno de la petición sin correo ─────────────────────────────────

-- Un correo que no es de nadie, distinto en cada petición (la columna es NOT
-- NULL y única por entrenador, correo y carrera). `.invalid` no se entrega nunca.
create or replace function private.preparar_correo_de_relleno()
returns text
language sql
volatile
set search_path = ''
as $$
  select 'p' || replace(gen_random_uuid()::text, '-', '') || '@sin-correo.invalid';
$$;
revoke all on function private.preparar_correo_de_relleno() from public, anon, authenticated;

-- ¿Es el relleno (o cualquier `.invalid`)? Entonces la petición NO tiene correo.
create or replace function private.preparar_sin_correo(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or lower(p) like '%.invalid';
$$;
revoke all on function private.preparar_sin_correo(text) from public, anon, authenticated;

-- ── 3. Los límites, más duros ───────────────────────────────────────────────

update private.informes_parametros set valor = 3,
       que = 'Peticiones por huella de IP y hora (sin confirmación por correo, el spam se corta aquí: 30-nov-2026).'
 where clave = 'max_por_ip_hora' and valor = 5;
update private.informes_parametros set valor = 6,
       que = 'Peticiones por huella de IP y día (30-nov-2026).'
 where clave = 'max_por_ip_dia' and valor = 10;
update private.informes_parametros set valor = 30,
       que = 'Peticiones válidas de todo el formulario por hora: cada una llega a la bandeja del entrenador (freno de emergencia, 30-nov-2026).'
 where clave = 'max_global_hora' and valor = 100;
update private.informes_parametros set valor = 120,
       que = 'Peticiones válidas de todo el formulario por día (tope de la bandeja y del gasto, 30-nov-2026).'
 where clave = 'max_global_dia' and valor = 300;
update private.informes_parametros set
       que = 'Peticiones por correo y día (solo cuentan las que dejan un correo).'
 where clave = 'max_por_email_dia';

-- ── 4. PEDIR: queda pedida, sin confirmación ────────────────────────────────

-- Devuelve { resultado, … }: ok (+ peticion_id, informe_id, ficha: la del
-- ENLACE PERSONAL, que el servidor enseña en pantalla y no se guarda en claro)
-- · apagado · menor_de_14 · demasiadas · email_no_valido · carrera_no_disponible
-- · sin_consentimiento · datos_no_validos.
create or replace function public.informe_publico_pedir(
  p_secreto text,
  p_ip_huella text,
  p_entrenador uuid,
  p_catalogo_id uuid,
  p_tramo_edad text,
  p_actualizar_d7 boolean,
  p_respuestas jsonb,
  p_consentimientos jsonb,
  p_email text default null,
  p_aviso_por_correo boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_con_correo boolean;
  v_ok boolean;
  v_c jsonb;
  v_tipos text[] := '{}';
  v_fecha date;
  v_carrera text;
  v_comercial jsonb;
  v_correo_peticion text;
  v_peticion uuid;
  v_destinatario uuid;
  v_informe uuid;
  v_ficha text := private.preparar_ficha();
  v_r jsonb := coalesce(p_respuestas, '{}'::jsonb);
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  v_con_correo := v_email <> '';

  if coalesce(private.informes_parametro('formulario_publico_activo'), 0) <> 1 then
    return jsonb_build_object('resultado', 'apagado');
  end if;
  -- Menos de 14: no se guarda NADA, ni un contador (CHECKLIST.md E-02).
  if p_tramo_edad = 'menos_de_14' then
    return jsonb_build_object('resultado', 'menor_de_14');
  end if;
  if p_ip_huella is null or p_ip_huella !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;

  -- (a) La huella de IP cuenta CADA intento; pasada, aquí se para.
  v_ok := private.informes_contar('ip_hora', p_ip_huella, interval '1 hour');
  v_ok := private.informes_contar('ip_dia', p_ip_huella, interval '1 day') and v_ok;
  if not v_ok then
    return jsonb_build_object('resultado', 'demasiadas');
  end if;

  -- (b) La forma, sin contar nada más.
  if v_con_correo and (not private.preparar_correo_valido(v_email) or private.preparar_sin_correo(v_email)) then
    return jsonb_build_object('resultado', 'email_no_valido');
  end if;
  if coalesce(p_tramo_edad, '') not in ('18_o_mas', '14_a_17') or p_actualizar_d7 is null or p_aviso_por_correo is null then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;
  if p_entrenador is null or not exists (
       select 1 from public.profiles pr where pr.id = p_entrenador and pr.role in ('coach', 'admin')) then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;
  -- Solo carreras con fecha de los próximos 11 meses (CHECKLIST.md A-08).
  select cc.fecha, cc.nombre into v_fecha, v_carrera from public.carreras_catalogo cc
   where cc.id = p_catalogo_id and cc.visible
     and cc.fecha is not null and cc.fecha >= current_date and cc.fecha <= current_date + interval '11 months';
  if v_fecha is null then
    return jsonb_build_object('resultado', 'carrera_no_disponible');
  end if;
  if not private.informes_respuestas_validas(v_r) then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;

  -- Las casillas: forma y sin repetir; la del informe, en «sí»; la de los
  -- avisos de Nexo, obligatoria de responder con 18 o más e imposible con 14-17.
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
  select e into v_comercial from jsonb_array_elements(p_consentimientos) e
   where e ->> 'tipo' = 'comunicaciones_entrenador' and (e ->> 'otorgado')::boolean;
  if p_tramo_edad = '14_a_17' and v_comercial is not null then
    return jsonb_build_object('resultado', 'datos_no_validos');
  end if;
  -- Avisar por correo o los avisos de Nexo piden un correo; sin nada de eso, no se guarda.
  if (p_aviso_por_correo or v_comercial is not null) and not v_con_correo then
    return jsonb_build_object('resultado', 'email_no_valido');
  end if;
  if not p_aviso_por_correo and v_comercial is null then
    v_con_correo := false;
  end if;

  -- (c) El correo, solo si se queda: 3 al día.
  if v_con_correo and not private.informes_contar('email_dia', private.preparar_huella(v_email), interval '1 day') then
    return jsonb_build_object('resultado', 'demasiadas');
  end if;

  -- (d) El GLOBAL: solo lo válido que pasó lo anterior (cada una llega a la bandeja).
  v_ok := private.informes_contar('global_hora', 'todas', interval '1 hour');
  v_ok := private.informes_contar('global_dia', 'todas', interval '1 day') and v_ok;
  if not v_ok then
    return jsonb_build_object('resultado', 'demasiadas');
  end if;

  -- El correo de la petición: el de verdad solo si pidió el aviso y ese correo
  -- no tiene ya otra petición de esta carrera con este entrenador (entonces, sin
  -- correo: la pantalla no puede decir que ese correo ya pidió, S-03).
  v_correo_peticion := case
    when p_aviso_por_correo and not exists (
           select 1 from public.peticiones_informe pi
            where pi.coach_id = p_entrenador and pi.email = v_email and pi.catalogo_id = p_catalogo_id)
      then v_email
    else private.preparar_correo_de_relleno() end;

  -- «Avisos de Nexo»: APARTE, en la lista comercial, sin verificar.
  if v_comercial is not null then
    insert into public.destinatarios_comerciales as d
      (coach_id, email, carrera_nombre, consentido_en, confirmado_en, baja_hash)
    values (p_entrenador, v_email, v_carrera, now(), now(), private.preparar_huella(private.preparar_ficha()))
    on conflict (coach_id, email) do update
      set consentido_en = greatest(d.consentido_en, excluded.consentido_en), carrera_nombre = excluded.carrera_nombre
    returning d.id into v_destinatario;
    -- Su prueba propia (copia fiel de la casilla), sin confirmar: el correo no está verificado.
    insert into public.consentimientos (destinatario_id, coach_id, tipo, version, otorgado, texto, origen, user_id, en)
    values (v_destinatario, p_entrenador, 'comunicaciones_entrenador', v_comercial ->> 'version', true,
            v_comercial ->> 'texto', 'formulario_publico', null, now());
  end if;

  insert into public.peticiones_informe
    (coach_id, email, catalogo_id, fecha_carrera, tramo_edad, actualizar_d7, respuestas,
     confirmado_at, derechos_hash, comercial_id)
  values (p_entrenador, v_correo_peticion, p_catalogo_id, v_fecha, p_tramo_edad, p_actualizar_d7, v_r,
          now(), private.preparar_huella(v_ficha), v_destinatario)
  returning id into v_peticion;

  -- Las casillas de la petición. La del informe queda en firme al pedir; la de
  -- los avisos, sin `confirmado_en` (el correo no está verificado).
  insert into public.consentimientos (peticion_id, coach_id, tipo, version, otorgado, texto, origen, user_id, confirmado_en)
  select v_peticion, p_entrenador, e ->> 'tipo', e ->> 'version', (e ->> 'otorgado')::boolean, e ->> 'texto',
         'formulario_publico', null, case when e ->> 'tipo' = 'informe_carrera' then now() end
    from jsonb_array_elements(p_consentimientos) e;

  -- El EXPEDIENTE del entrenador: «Solicitado» en su bandeja.
  insert into public.informes_carrera
    (peticion_id, catalogo_id, fecha_carrera, entradas, coach_id, tipo, origen, solicitud, solicitado_at, adulto)
  values (v_peticion, p_catalogo_id, v_fecha, jsonb_build_object('respuestas', v_r), p_entrenador, 'personal', 'publica',
          v_r, now(), p_tramo_edad = '18_o_mas')
  returning id into v_informe;

  return jsonb_build_object('resultado', 'ok', 'peticion_id', v_peticion, 'informe_id', v_informe, 'ficha', v_ficha);
end $$;

comment on function public.informe_publico_pedir(text, text, uuid, uuid, text, boolean, jsonb, jsonb, text, boolean) is
  'El formulario público de «Preparar carrera» SIN CORREO (30-nov-2026; servidor, secreto preparar_carrera): contadores en cascada (IP → forma → correo si se queda → global), barrera de edad, la petición EN FIRME con sus casillas, el expediente del entrenador («Solicitado») y la ficha del enlace personal, que se enseña en pantalla. El correo, solo con el aviso (en la petición) o con «Avisos de Nexo» (aparte, sin verificar). Apagado mientras formulario_publico_activo <> 1.';

revoke all on function public.informe_publico_pedir(text, text, uuid, uuid, text, boolean, jsonb, jsonb, text, boolean) from public;
grant execute on function public.informe_publico_pedir(text, text, uuid, uuid, text, boolean, jsonb, jsonb, text, boolean) to anon, authenticated, service_role;

-- ── 5. Las dos de antes, RETIRADAS ──────────────────────────────────────────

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
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  return jsonb_build_object('resultado', 'retirada');
end $$;
comment on function public.informe_publico_solicitar(text, text, uuid, text, uuid, text, boolean, jsonb, jsonb) is
  'RETIRADA el 30-nov-2026 (formulario sin correo): responde «retirada» y no toca nada. La de ahora es informe_publico_pedir.';

create or replace function public.informe_publico_confirmar(
  p_secreto text,
  p_ficha text,
  p_texto_solo_informe text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  return jsonb_build_object('resultado', 'retirada');
end $$;
comment on function public.informe_publico_confirmar(text, text, text) is
  'RETIRADA el 30-nov-2026 (formulario sin correo): ya no hay confirmación por correo; responde «retirada» y no toca nada.';

-- ── 6. El enlace personal ───────────────────────────────────────────────────

-- VER Y DESCARGAR (RGPD arts. 15 y 20): todo lo que hay de esa petición. Sin el
-- relleno (correo null), si pidió el aviso por correo, la lista comercial por
-- `comercial_id` y el estado del expediente. null = ficha que no vale.
create or replace function public.peticion_informe_ver(p_secreto text, p_ficha text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_p public.peticiones_informe%rowtype;
  v_sin_correo boolean;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select * into v_p from public.peticiones_informe pi where pi.derechos_hash = private.preparar_huella(p_ficha);
  if not found then
    return null;
  end if;
  v_sin_correo := private.preparar_sin_correo(v_p.email);
  return jsonb_build_object(
    'peticion', jsonb_build_object(
      'peticion_id', v_p.id, 'email', case when v_sin_correo then null else v_p.email end,
      'aviso_por_correo', not v_sin_correo,
      'tramo_edad', v_p.tramo_edad, 'actualizar_d7', v_p.actualizar_d7,
      'respuestas', v_p.respuestas, 'fecha_carrera', v_p.fecha_carrera,
      'pedida_at', v_p.created_at, 'confirmada_at', v_p.confirmado_at),
    'carrera', (select jsonb_build_object('clave', cc.clave, 'nombre', cc.nombre, 'edicion', cc.edicion, 'ciudad', cc.ciudad)
                  from public.carreras_catalogo cc where cc.id = v_p.catalogo_id),
    'casillas', coalesce((select jsonb_agg(jsonb_build_object(
                    'tipo', c.tipo, 'version', c.version, 'otorgado', c.otorgado, 'texto', c.texto,
                    'marcada_at', c.en, 'confirmada_at', c.confirmado_en) order by c.en, c.id)
                  from public.consentimientos c where c.peticion_id = v_p.id and c.bloqueada_en is null), '[]'::jsonb),
    'lista_comercial', exists (select 1 from public.destinatarios_comerciales d
                                where d.coach_id = v_p.coach_id
                                  and (d.id = v_p.comercial_id or (not v_sin_correo and d.email = v_p.email))),
    'informe', (select jsonb_build_object('informe_id', i.id, 'version', i.version, 'estado', i.estado,
                                          'entradas', i.entradas, 'cifras', i.cifras, 'secciones', i.secciones,
                                          'clima_origen', i.clima_origen, 'generado_at', i.generado_at,
                                          'created_at', i.created_at, 'solicitado_at', i.solicitado_at,
                                          'entregado_at', i.entregado_at, 'entregas_n', i.entregas_n,
                                          'rechazado_at', i.rechazado_at, 'rechazo_motivo', i.rechazo_motivo)
                  from public.informes_carrera i where i.peticion_id = v_p.id));
end $$;

revoke all on function public.peticion_informe_ver(text, text) from public;
grant execute on function public.peticion_informe_ver(text, text) to anon, authenticated, service_role;

-- La baja de los AVISOS DE NEXO desde el enlace personal: la entrada de la lista
-- por `comercial_id` o, si la petición tiene correo de verdad, por el correo.
-- `p_texto`: el del botón (se guarda como retirada de la casilla en la petición).
create or replace function public.peticion_informe_baja_comercial(p_secreto text, p_ficha text, p_texto text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.peticiones_informe%rowtype;
  v_email text;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' or p_texto is null or char_length(p_texto) not between 1 and 2000 then
    return false;
  end if;
  select * into v_p from public.peticiones_informe pi where pi.derechos_hash = private.preparar_huella(p_ficha);
  if not found then
    return false;
  end if;
  select d.email into v_email from public.destinatarios_comerciales d where d.id = v_p.comercial_id;
  if v_email is null and not private.preparar_sin_correo(v_p.email) then
    v_email := v_p.email;
  end if;
  if v_email is not null then
    perform private.preparar_baja_comercial(v_p.coach_id, v_email);
  end if;
  insert into public.consentimientos (peticion_id, coach_id, tipo, version, otorgado, texto, origen, user_id, confirmado_en)
  select v_p.id, v_p.coach_id, 'comunicaciones_entrenador', c.version, false, p_texto, 'formulario_publico', null, v_p.confirmado_at
    from public.consentimientos c
   where c.peticion_id = v_p.id and c.tipo = 'comunicaciones_entrenador' and c.bloqueada_en is null
   order by c.en desc, c.id desc limit 1;
  return true;
end $$;

revoke all on function public.peticion_informe_baja_comercial(text, text, text) from public, authenticated;
grant execute on function public.peticion_informe_baja_comercial(text, text, text) to anon, service_role;

-- ── 7. Lo SIN VERIFICAR de la lista se va con su petición ───────────────────

create or replace function public.fn_peticion_borrada_lead_sin_verificar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.comercial_id is not null then
    delete from public.destinatarios_comerciales d
     where d.id = old.comercial_id and d.correo_verificado_at is null;
  end if;
  return null;
end $$;
revoke all on function public.fn_peticion_borrada_lead_sin_verificar() from public, anon, authenticated;

create or replace trigger trg_peticion_borrada_lead_sin_verificar
  after delete on public.peticiones_informe
  for each row execute function public.fn_peticion_borrada_lead_sin_verificar();

-- ── 8. Entregar una petición pública EN SU ENLACE ───────────────────────────
-- Igual que en la 32, salvo lo marcado «(41)».
create or replace function public.informe_entregar(
  p_secreto text,
  p_informe_id uuid,
  p_n integer,
  p_canal text,
  p_resultado text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_por uuid := private.informe_quien(p_secreto, p_informe_id, 'informe_entregar');
  v_i public.informes_carrera%rowtype;
  v public.informes_carrera_versiones%rowtype;
  v_canal_ok boolean;
  v_id uuid;
begin
  if coalesce(p_canal, '') not in ('nexo', 'correo', 'pdf') then
    raise exception 'informe_entregar: canal_no_valido' using errcode = '22023';
  end if;
  if coalesce(p_resultado, '') not in ('ok', 'sin_suscripcion', 'sin_proveedor', 'fallo') then
    raise exception 'informe_entregar: resultado_no_valido' using errcode = '22023';
  end if;
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  select * into v from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.n = p_n for update;
  -- La aprobada sin entregar, o la entregada que está en la fila (otro canal de la misma versión).
  if not found or not (v.estado = 'aprobada' or (v.estado = 'entregada' and v_i.estado = 'listo' and v_i.version = p_n)) then
    raise exception 'informe_entregar: no_aprobada' using errcode = '55000';
  end if;
  v_canal_ok := case
       when v_i.tipo = 'guia' or v_i.etiqueta is not null then p_canal = 'pdf'
       when v_i.athlete_id is not null then p_canal in ('nexo', 'pdf')
       -- (41) La petición pública: en su enlace personal (`nexo`) o en PDF; por
       -- correo, solo si dejó un correo de verdad.
       when v_i.peticion_id is not null then p_canal in ('nexo', 'pdf')
         or (p_canal = 'correo' and exists (select 1 from public.peticiones_informe pi
                                             where pi.id = v_i.peticion_id and not private.preparar_sin_correo(pi.email)))
       else false end;
  if not v_canal_ok then
    raise exception 'informe_entregar: canal_no_disponible' using errcode = '22023';
  end if;
  -- (32) Un «ok» por correo que declara el ENTRENADOR (sesión) necesita la
  -- prueba del envío que apuntó quien lo mandó en la última hora.
  if v_por is not null and p_canal = 'correo' and p_resultado = 'ok'
     and not exists (select 1 from private.preparar_envios e
                      where e.peticion_id = v_i.peticion_id and e.tipo in ('informe', 'actualizacion_d7')
                        and e.enviado_at > now() - interval '1 hour') then
    raise exception 'informe_entregar: sin_prueba_de_envio' using errcode = '55000';
  end if;

  insert into public.informes_carrera_entregas (informe_id, version_n, canal, por, resultado)
  values (p_informe_id, p_n, p_canal, v_por, p_resultado)
  returning id into v_id;

  -- Pasa a la fila (la persona lo ve): por Nexo siempre (en la app o en su
  -- enlace personal); por correo o PDF, solo con ok.
  if p_canal = 'nexo' or p_resultado = 'ok' then
    perform private.informe_copiar_a_la_fila(p_informe_id, p_n);
  end if;
  if p_resultado = 'ok' then
    if p_canal in ('nexo', 'correo') then
      update public.informes_carrera i set notificado_at = now() where i.id = p_informe_id;
    end if;
    if p_canal = 'correo' and v_por is null then
      insert into private.preparar_envios (coach_id, email_huella, tipo, peticion_id)
      select pi.coach_id, private.preparar_huella(pi.email),
             case when v.motivo = 'd7' then 'actualizacion_d7' else 'informe' end, pi.id
        from public.peticiones_informe pi where pi.id = v_i.peticion_id;
    end if;
  end if;
  return v_id;
end $$;

revoke all on function public.informe_entregar(text, uuid, integer, text, text) from public;
grant execute on function public.informe_entregar(text, uuid, integer, text, text) to anon, authenticated, service_role;

commit;
