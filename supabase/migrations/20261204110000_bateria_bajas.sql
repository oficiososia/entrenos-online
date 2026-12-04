-- 57 · LOS BAJOS DE LA BATERÍA DE SEGURIDAD DE DICIEMBRE (4-dic-2026): BD-22b, BD-31 y BD-35b
-- (docs/qa/BATERIA-SEGURIDAD-2026-12.md). Copia idéntica: docs/entregables/aplicar-en-supabase/57-bateria-bajas.sql.
--   · BD-22b: tope de 32 KB a `clima` y `conflictos` de informes_carrera_previsiones (dos CHECK nuevos).
--   · BD-31: el tope «3 al día por correo» cuenta el BUZÓN (private.preparar_huella_buzon: sin +etiqueta y, en
--     Gmail, sin puntos) en informe_publico_pedir e informe_aviso_listo_guardar.
--   · BD-35b: la casilla de consentimiento exige una versión de tipo cadena y un texto que no esté en blanco.
-- VA DESPUÉS DE LA 55 (aplicada en producción el 4-dic). Sus dos funciones son copia fiel de las de la 55 en producción
-- (md5 de prosrc comprobado el 4-dic) salvo las líneas marcadas «BD-». Sin drop: vale por el MCP; se puede pegar dos
-- veces. Probada en PGlite: tests/seguridad/bd-preparar-carrera-44-55.test.ts (BD-22b, BD-31, BD-35b).
begin;

-- ── BD-22b · tope de tamaño de `clima` y `conflictos` (como cambios y resumen: 32 KB).
-- Producción (SELECT 4-dic): 5 filas, clima ≤ 1.403 B, conflictos ≤ 2 B.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'informes_carrera_previsiones_clima_tope') then
    alter table public.informes_carrera_previsiones
      add constraint informes_carrera_previsiones_clima_tope check (octet_length(clima::text) <= 32000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'informes_carrera_previsiones_conflictos_tope') then
    alter table public.informes_carrera_previsiones
      add constraint informes_carrera_previsiones_conflictos_tope check (octet_length(conflictos::text) <= 32000);
  end if;
end $$;

-- ── BD-31 · la huella del BUZÓN para el tope «3 al día por correo»: sin `+etiqueta` y, en Gmail,
-- sin puntos (lola+a@gmail.com, l.o.l.a@gmail.com y lola@googlemail.com son el mismo buzón).
-- Solo para CONTAR: el correo que se guarda y al que se escribe no cambia.
create or replace function private.preparar_huella_buzon(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select private.preparar_huella(
    case when split_part(lower(btrim(coalesce(p, ''))), '@', 2) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(btrim(coalesce(p, ''))), '@', 1), '+', 1), '.', '') || '@gmail.com'
      else split_part(split_part(lower(btrim(coalesce(p, ''))), '@', 1), '+', 1) || '@' || split_part(lower(btrim(coalesce(p, ''))), '@', 2)
    end);
$$;
revoke all on function private.preparar_huella_buzon(text) from public, anon, authenticated;
comment on function private.preparar_huella_buzon(text) is
  '(BD-31) La huella del buzón para el tope por correo (email_dia): sin +etiqueta y, en Gmail, sin puntos. Solo cuenta; el correo guardado no cambia.';

-- ── BD-31 · las dos RPC de la 55 que cuentan el correo pasan a contar el BUZÓN. Copia fiel de la 55
-- (create or replace, misma firma y permisos); solo cambian las líneas marcadas «BD-31» / «BD-35b».
create or replace function public.informe_aviso_listo_guardar(p_secreto text, p_ficha text, p_email text, p_cifrado text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.peticiones_informe%rowtype;
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return 'no_valida';
  end if;
  select * into v_p from public.peticiones_informe pi where pi.derechos_hash = private.preparar_huella(p_ficha);
  if not found then
    return 'no_valida';
  end if;
  -- Con el enlace dentro: solo mayores de edad (VALIDACION-DATOS §16).
  if v_p.tramo_edad is distinct from '18_o_mas' then
    return 'menor';
  end if;
  if not private.preparar_correo_valido(v_email) or private.preparar_sin_correo(v_email) then
    return 'email_no_valido';
  end if;
  if p_cifrado is null or char_length(p_cifrado) not between 40 and 2000 or p_cifrado !~ '^[A-Za-z0-9._-]+$' then
    return 'datos_no_validos';
  end if;
  -- El mismo tope por correo que la petición (3 al día): nadie manda avisos a terceros a montones.
  if not private.informes_contar('email_dia', private.preparar_huella_buzon(v_email), interval '1 day') then  -- BD-31
    return 'demasiadas';
  end if;
  insert into private.informes_avisos_listo as a (peticion_id, cifrado)
  values (v_p.id, p_cifrado)
  on conflict (peticion_id) do update set cifrado = excluded.cifrado, creado_at = now(), tomado_at = null, intentos = 0;
  return 'ok';
end $$;
comment on function public.informe_aviso_listo_guardar(text, text, text, text) is
  '(55) Servidor de Nexo, secreto preparar_carrera: guarda el aviso «ya está listo» de la petición de esa ficha (solo 18+), con el correo y el enlace cifrados (el correo en claro solo se mira para validarlo y contarlo; no se guarda). ok · no_valida · menor · email_no_valido · datos_no_validos · demasiadas.';
revoke all on function public.informe_aviso_listo_guardar(text, text, text, text) from public;
grant execute on function public.informe_aviso_listo_guardar(text, text, text, text) to anon, authenticated, service_role;

create or replace function public.informe_publico_pedir(
  p_secreto text,
  p_ip_huella text,
  p_entrenador_slug text,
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
  v_coach uuid;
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

  -- (49) El entrenador, de la dirección: apagada, desconocida, sin encargo o
  -- sin rol de entrenador → apagado, antes de contar nada.
  v_coach := private.formulario_publico_coach(p_entrenador_slug);
  if v_coach is null then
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
       or jsonb_typeof(v_c -> 'version') is distinct from 'string'  -- BD-35b
       or coalesce(v_c ->> 'version', '') !~ '^[a-z0-9.-]{1,40}$'
       or jsonb_typeof(v_c -> 'otorgado') is distinct from 'boolean'
       or jsonb_typeof(v_c -> 'texto') is distinct from 'string'
       or char_length(v_c ->> 'texto') not between 1 and 2000
       or (v_c ->> 'texto') !~ '[^[:space:]]' then  -- BD-35b: no en blanco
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
  if v_con_correo and not private.informes_contar('email_dia', private.preparar_huella_buzon(v_email), interval '1 day') then  -- BD-31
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
            where pi.coach_id = v_coach and pi.email = v_email and pi.catalogo_id = p_catalogo_id)
      then v_email
    else private.preparar_correo_de_relleno() end;

  -- «Avisos de Nexo»: APARTE, en la lista comercial, sin verificar. (55, BD-38b) Quien se dio de
  -- baja (`private.exclusiones_comerciales`) NO vuelve a la lista por el formulario: su casilla
  -- queda como prueba en la petición (abajo), pero el contacto no se recrea (CHECKLIST.md C-04).
  if v_comercial is not null
     and not exists (select 1 from private.exclusiones_comerciales x
                      where x.coach_id = v_coach and x.email_huella = private.preparar_huella(v_email)) then
    insert into public.destinatarios_comerciales as d
      (coach_id, email, carrera_nombre, consentido_en, confirmado_en, baja_hash)
    values (v_coach, v_email, v_carrera, now(), now(), private.preparar_huella(private.preparar_ficha()))
    on conflict (coach_id, email) do update
      set consentido_en = greatest(d.consentido_en, excluded.consentido_en), carrera_nombre = excluded.carrera_nombre
    returning d.id into v_destinatario;
    -- Su prueba propia (copia fiel de la casilla), sin confirmar: el correo no está verificado.
    insert into public.consentimientos (destinatario_id, coach_id, tipo, version, otorgado, texto, origen, user_id, en)
    values (v_destinatario, v_coach, 'comunicaciones_entrenador', v_comercial ->> 'version', true,
            v_comercial ->> 'texto', 'formulario_publico', null, now());
  end if;

  insert into public.peticiones_informe
    (coach_id, email, catalogo_id, fecha_carrera, tramo_edad, actualizar_d7, respuestas,
     confirmado_at, derechos_hash, comercial_id)
  values (v_coach, v_correo_peticion, p_catalogo_id, v_fecha, p_tramo_edad, p_actualizar_d7, v_r,
          now(), private.preparar_huella(v_ficha), v_destinatario)
  returning id into v_peticion;

  -- Las casillas de la petición. La del informe queda en firme al pedir; la de
  -- los avisos, sin `confirmado_en` (el correo no está verificado).
  insert into public.consentimientos (peticion_id, coach_id, tipo, version, otorgado, texto, origen, user_id, confirmado_en)
  select v_peticion, v_coach, e ->> 'tipo', e ->> 'version', (e ->> 'otorgado')::boolean, e ->> 'texto',
         'formulario_publico', null, case when e ->> 'tipo' = 'informe_carrera' then now() end
    from jsonb_array_elements(p_consentimientos) e;

  -- El EXPEDIENTE del entrenador: «Solicitado» en su bandeja.
  insert into public.informes_carrera
    (peticion_id, catalogo_id, fecha_carrera, entradas, coach_id, tipo, origen, solicitud, solicitado_at, adulto)
  values (v_peticion, p_catalogo_id, v_fecha, jsonb_build_object('respuestas', v_r), v_coach, 'personal', 'publica',
          v_r, now(), p_tramo_edad = '18_o_mas')
  returning id into v_informe;

  return jsonb_build_object('resultado', 'ok', 'peticion_id', v_peticion, 'informe_id', v_informe, 'ficha', v_ficha);
end $$;

comment on function public.informe_publico_pedir(text, text, text, uuid, text, boolean, jsonb, jsonb, text, boolean) is
  '(49, 55) El formulario público de «Preparar carrera» POR ENTRENADOR (servidor, secreto preparar_carrera): el entrenador sale de la dirección (p_entrenador_slug) y lo resuelve la base (private.formulario_publico_coach: encendida, entrenador y encargo vigente; si no, apagado). Lo demás, la 41: topes en cascada, edad, casillas, la petición en firme, el expediente («Solicitado») y la ficha del enlace personal. (55) Quien se dio de baja de «Avisos de Nexo» no vuelve a la lista (private.exclusiones_comerciales).';

revoke all on function public.informe_publico_pedir(text, text, text, uuid, text, boolean, jsonb, jsonb, text, boolean) from public;
grant execute on function public.informe_publico_pedir(text, text, text, uuid, text, boolean, jsonb, jsonb, text, boolean) to anon, authenticated, service_role;

commit;
