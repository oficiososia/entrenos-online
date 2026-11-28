-- =============================================================================
-- 20261128190000 · PREPARAR CARRERA — SEGURIDAD, FASE 2 de la batería de
-- ataques del 28-nov-2026 (después de la 31, 20261128180000).
--
-- SIN APLICAR. SOLO CREA Y REEMPLAZA (ni un `drop` ni un `delete`, tampoco
-- dentro de funciones): vale por el MCP de Supabase. Se puede pegar dos veces.
-- VA DESPUÉS DE LA 27 (chat) Y DE LA 30 (motor único). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/32-seguridad-fase2.sql. Probada en
-- PGlite: lib/preparacion-carrera/migracion-ataques.test.ts («fase 2»; cada
-- arreglo se ataca con y sin ella). `informe_enmendar` NO se toca aquí.
--
-- QUÉ CIERRA
--   1. EL CERROJO DE REVISIÓN (`tomada_por`, 2 h) solo lo miraban tomar y
--      enmendar. Ahora también `informe_aprobar`, `informe_version_descartar` e
--      `informe_version_abrir` (con sesión): quien no tiene el cerrojo no
--      aprueba, ni descarta, ni tira con «Regenerar» lo que otro está
--      revisando. Hoy pasa cuando el atleta cambia de entrenador a mitad de una
--      revisión. El cron de D-7 (con secreto) sigue pudiendo rehacer (§3.5).
--      Error nuevo: `<rpc>: tomada_por_otro` (55000).
--   2. `informe_entregar` por CORREO con `ok`: con la sesión del entrenador ya
--      no basta su palabra. Hace falta la prueba del envío en
--      `private.preparar_envios` (la apunta quien manda el correo, con
--      `preparar_carrera_registrar_envio` y el secreto) de la última hora; y la
--      RPC no la duplica. El cron (secreto) sigue apuntándola él. Error nuevo:
--      `informe_entregar: sin_prueba_de_envio` (55000). Hoy el entrenador
--      siempre entrega por correo con `sin_proveedor` (no hay proveedor).
--   3. EL CHAT CON SESIÓN solo tenía tope por persona (20 en 24 h). Ahora,
--      como el de la ficha (29), un tope GLOBAL de preguntas y uno de GASTO
--      de IA en las últimas 24 h: `max_chat_global_dia` = 1000 y
--      `max_chat_gasto_usd_dia` = 5 (en `private.informes_parametros`, A
--      CALIBRAR). Pasado uno, `chat_carrera_preguntar` responde
--      `{ resultado: 'tope_global' }` a todos hasta que baje.
--
-- CÓMO REVERTIR (a mano): volver a pegar las cuatro RPC del motor de la 30 y
-- `chat_carrera_preguntar` de la 27; los dos parámetros pueden quedarse.
-- =============================================================================

begin;

-- ── 0. ¿La versión n la está revisando OTRO entrenador (cerrojo de 2 h)? ────

create or replace function private.informe_tomada_por_otro(p_informe_id uuid, p_n integer, p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_n is not null and exists (
    select 1 from public.informes_carrera_versiones v
     where v.informe_id = p_informe_id and v.n = p_n
       and v.estado in ('borrador', 'en_revision')
       and v.tomada_por is not null and v.tomada_por is distinct from p_uid
       and v.tomada_at > now() - interval '2 hours');
$$;
revoke all on function private.informe_tomada_por_otro(uuid, integer, uuid) from public, anon, authenticated;

-- ── 1 y 2. Las RPC del motor (iguales que en la 30 salvo lo marcado «(32)») ─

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
  if v_i.rechazado_at is not null then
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

  -- El borrador abierto, si lo hay, queda sustituido por el nuevo.
  update public.informes_carrera_versiones v set estado = 'sustituida'
   where v.informe_id = p_informe_id and v.estado in ('borrador', 'en_revision');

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

create or replace function public.informe_version_descartar(p_informe_id uuid, p_n integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.informe_quien(null, p_informe_id, 'informe_version_descartar');
begin
  perform 1 from public.informes_carrera i where i.id = p_informe_id for update;
  -- (32) El cerrojo.
  if private.informe_tomada_por_otro(p_informe_id, p_n, v_uid) then
    raise exception 'informe_version_descartar: tomada_por_otro' using errcode = '55000';
  end if;
  update public.informes_carrera_versiones v
     set estado = 'descartada', descartada_por = v_uid, descartada_at = now()
   where v.informe_id = p_informe_id and v.n = p_n and v.estado in ('generando', 'borrador', 'en_revision');
  if not found then
    raise exception 'informe_version_descartar: no_descartable' using errcode = '55000';
  end if;
  update public.informes_carrera i set version_borrador = null
   where i.id = p_informe_id and i.version_borrador = p_n;
  return true;
end $$;

revoke all on function public.informe_version_descartar(uuid, integer) from public, anon;
grant execute on function public.informe_version_descartar(uuid, integer) to authenticated, service_role;

create or replace function public.informe_aprobar(
  p_informe_id uuid,
  p_n integer,
  p_final jsonb,
  p_hash text,
  p_d7_modo text
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.informe_quien(null, p_informe_id, 'informe_aprobar');
  v_tipo text;
begin
  select i.tipo into v_tipo from public.informes_carrera i where i.id = p_informe_id for update;
  -- (32) El cerrojo: no se aprueba lo que otro está revisando.
  if private.informe_tomada_por_otro(p_informe_id, p_n, v_uid) then
    raise exception 'informe_aprobar: tomada_por_otro' using errcode = '55000';
  end if;
  -- D1: si el entrenador no elige, la D-7 sale sola si no cambia nada material; la guía, sin D-7.
  return private.informe_aplicar_aprobacion(p_informe_id, p_n, p_final, p_hash, 'manual', v_uid,
    coalesce(p_d7_modo, case when v_tipo = 'guia' then 'sin_d7' else 'sola_si_no_cambia' end), 'informe_aprobar');
end $$;

revoke all on function public.informe_aprobar(uuid, integer, jsonb, text, text) from public, anon;
grant execute on function public.informe_aprobar(uuid, integer, jsonb, text, text) to authenticated, service_role;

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
       when v_i.peticion_id is not null then p_canal in ('correo', 'pdf')
       else false end;
  if not v_canal_ok then
    raise exception 'informe_entregar: canal_no_disponible' using errcode = '22023';
  end if;
  -- (32) Un «ok» por correo que declara el ENTRENADOR (sesión) necesita la
  -- prueba del envío que apuntó quien lo mandó (preparar_carrera_registrar_envio,
  -- con secreto) en la última hora; si no, es su palabra y no entra.
  if v_por is not null and p_canal = 'correo' and p_resultado = 'ok'
     and not exists (select 1 from private.preparar_envios e
                      where e.peticion_id = v_i.peticion_id and e.tipo in ('informe', 'actualizacion_d7')
                        and e.enviado_at > now() - interval '1 hour') then
    raise exception 'informe_entregar: sin_prueba_de_envio' using errcode = '55000';
  end if;

  insert into public.informes_carrera_entregas (informe_id, version_n, canal, por, resultado)
  values (p_informe_id, p_n, p_canal, v_por, p_resultado)
  returning id into v_id;

  -- Pasa a la fila (la persona lo ve): por Nexo siempre (el resultado es el del
  -- aviso push; sin aviso, lo ve igual en la app); por correo o PDF, solo con ok.
  if p_canal = 'nexo' or p_resultado = 'ok' then
    perform private.informe_copiar_a_la_fila(p_informe_id, p_n);
  end if;
  if p_resultado = 'ok' then
    if p_canal in ('nexo', 'correo') then
      update public.informes_carrera i set notificado_at = now() where i.id = p_informe_id;
    end if;
    -- La prueba del correo (sin contenido), desde la misma RPC; solo el cron
    -- (secreto): la del entrenador ya existía (arriba) y no se duplica.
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

-- ── 3. El chat con sesión: topes globales de preguntas y de gasto ───────────

-- Para cambiarlos: update private.informes_parametros set valor = … where clave = 'max_chat_global_dia';
insert into private.informes_parametros (clave, valor, que) values
  ('max_chat_global_dia', 1000, 'Preguntas al chat «Pregúntale a tu carrera» (con sesión) de TODAS las personas en las últimas 24 h (freno de emergencia; batería de ataques 28-nov).'),
  ('max_chat_gasto_usd_dia', 5, 'Gasto de IA del chat con sesión (suma de coste_usd de las respuestas) en las últimas 24 h, en dólares (tope de gasto; batería de ataques 28-nov).')
on conflict (clave) do nothing;

-- Igual que en la 27 salvo lo marcado «(32)».
create or replace function public.chat_carrera_preguntar(p_informe_id uuid, p_texto text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_informe public.informes_carrera%rowtype;
  v_uid uuid := (select auth.uid());
  -- Todas sus fichas de atleta (una por entrenador): el tope es de la persona.
  v_fichas uuid[];
  v_texto text := btrim(coalesce(p_texto, ''));
  v_max integer := coalesce(private.informes_parametro('max_chat_por_atleta_dia'), 20)::integer;
  v_max_global integer := coalesce(private.informes_parametro('max_chat_global_dia'), 1000)::integer;
  v_max_gasto numeric := coalesce(private.informes_parametro('max_chat_gasto_usd_dia'), 5);
  v_hechas integer;
  v_libre_en timestamptz;
  v_id uuid;
  v_historial jsonb;
begin
  select coalesce(array_agg(a.id), '{}'::uuid[]) into v_fichas from public.athletes a where v_uid is not null and a.user_id = v_uid;
  select * into v_informe from public.informes_carrera i
   where i.id = p_informe_id and i.athlete_id is not null
     and i.athlete_id = any (v_fichas);
  if not found then
    return jsonb_build_object('resultado', 'no_es_tuyo');
  end if;
  if v_informe.estado <> 'listo' then
    return jsonb_build_object('resultado', 'informe_no_listo');
  end if;
  if char_length(v_texto) not between 1 and 500 then
    return jsonb_build_object('resultado', 'texto_no_valido');
  end if;

  -- Dos preguntas a la vez de la misma persona (aunque sea desde dos fichas) no se cuelan las dos en la última plaza.
  perform pg_advisory_xact_lock(hashtextextended('chat_carrera:' || v_uid::text, 0));

  select count(*) into v_hechas from public.chat_carrera_mensajes m
   where m.athlete_id = any (v_fichas) and m.rol = 'atleta' and m.created_at > now() - interval '24 hours';
  if v_hechas >= v_max then
    -- Queda una libre cuando la más antigua de las que cuentan cumpla 24 h.
    select m.created_at + interval '24 hours' into v_libre_en from public.chat_carrera_mensajes m
     where m.athlete_id = any (v_fichas) and m.rol = 'atleta' and m.created_at > now() - interval '24 hours'
     order by m.created_at desc offset greatest(v_max - 1, 0) limit 1;
    return jsonb_build_object('resultado', 'tope', 'vuelve_a', v_libre_en);
  end if;
  -- (32) Los topes GLOBALES (todas las personas, últimas 24 h): preguntas y gasto
  -- de IA (suma de coste_usd de las respuestas). De uno en uno, con su cerrojo.
  perform pg_advisory_xact_lock(hashtextextended('chat_carrera_global', 0));
  if (select count(*) from public.chat_carrera_mensajes m
       where m.rol = 'atleta' and m.created_at > now() - interval '24 hours') >= v_max_global
     or (select coalesce(sum(m.coste_usd), 0) from public.chat_carrera_mensajes m
          where m.created_at > now() - interval '24 hours') >= v_max_gasto then
    return jsonb_build_object('resultado', 'tope_global');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('rol', h.rol, 'texto', h.texto) order by h.created_at, h.id), '[]'::jsonb)
    into v_historial
    from (select m.rol, m.texto, m.created_at, m.id from public.chat_carrera_mensajes m
           where m.informe_id = v_informe.id
           order by m.created_at desc, m.id desc limit 6) h;

  insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto)
  values (v_informe.id, v_informe.athlete_id, 'atleta', v_texto)
  returning id into v_id;

  return jsonb_build_object('resultado', 'ok', 'pregunta_id', v_id,
                            'restantes', greatest(v_max - v_hechas - 1, 0), 'historial', v_historial);
end $$;

revoke all on function public.chat_carrera_preguntar(uuid, text) from public, anon;
grant execute on function public.chat_carrera_preguntar(uuid, text) to authenticated, service_role;

commit;
