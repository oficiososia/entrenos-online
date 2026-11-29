-- Migraciones 31, 32, 33 y 34 JUNTAS, en orden (29-nov-2026). Pega TODO de una vez en el editor SQL de Supabase.
-- Cada bloque es la copia literal de su fichero; se pueden volver a pegar sin romper nada.


-- ====================================================================
-- 31-seguridad-motor-unico.sql
-- ====================================================================
-- =============================================================================
-- 20261128180000 · PREPARAR CARRERA — LO QUE CERRÓ LA BATERÍA DE ATAQUES DEL
-- 28-nov-2026 contra «Preparar carrera» y «Competiciones» (después del motor
-- único, la 30 y la 30b).
--
-- SIN APLICAR. SOLO CREA, REEMPLAZA Y QUITA PERMISOS (ni un `drop` ni un
-- `delete`, tampoco dentro de funciones): vale por el MCP de Supabase. Se puede
-- pegar dos veces. VA DESPUÉS DE LA 30 (20261128160000_motor_unico.sql). Copia
-- idéntica: docs/entregables/aplicar-en-supabase/31-seguridad-motor-unico.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-ataques.test.ts (cada
-- arreglo, con su test que fallaba antes).
--
-- QUÉ CIERRA
--   1. EL CATÁLOGO COMÚN LO PODÍA CAMBIAR CUALQUIER ENTRENADOR. La 24 daba
--      `insert, update` a `authenticated` con la policy «es entrenador o admin»,
--      sin mirar de quién es la ficha. Un entrenador cambiaba, por PostgREST, la
--      ficha que leen los informes, el chat y la página pública de los atletas
--      de OTROS entrenadores (hora de salida, cortes, coordenadas, `fuentes`,
--      textos que van al modelo). Ninguna pantalla escribe el catálogo con
--      sesión: lo carga el script del dueño con la clave de servicio
--      (scripts/importar-catalogo-carreras.ts; en producción, 0 filas con
--      `updated_by`). Se quita el permiso; las policies se quedan (sin permiso
--      no sirven de nada; quitarlas pide `drop policy`).
--   2. LOS ENLACES DEL CATÁLOGO, SOLO https. `fuentes`, `cortes.*.url` y
--      `logistica.*.url` no tenían CHECK: una URL `javascript:`, `data:` o
--      `http://` llegaba como «fuente oficial» a la cita del chat. Hoy están
--      todas bien (870 fuentes, 47 de logística, 33 cortes con URL).
--   3. `informe_carrera_solicitar` (el atleta): con `p_carrera_id`, se fiaba
--      del `p_catalogo_id` que mandaba el cliente, aunque la ficha estuviera
--      OCULTA. Ahora vale la del calendario o una visible.
--   4. `informe_aprobar_previa` (cron D-7): aprobaba y entregaba en nombre de
--      `d7_autorizado_por` aunque esa persona ya no fuera la dueña (el atleta
--      cambió de entrenador). Ahora el visto bueno previo solo vale si quien lo
--      dio sigue siendo el dueño del expediente; si no, se queda para revisar.
--
-- CÓMO REVERTIR (a mano): `grant insert, update on public.carreras_catalogo to
-- authenticated`; quitar los CHECK `carreras_catalogo_enlaces_https`; volver a
-- pegar las dos funciones de la 30.
-- =============================================================================

begin;

-- ── 1. El catálogo común: solo lo escribe el dueño (clave de servicio) ──────

revoke insert, update, delete on public.carreras_catalogo from authenticated;
revoke insert, update, delete on public.carreras_catalogo from anon;

-- ── 2. Los enlaces del catálogo, solo https ─────────────────────────────────

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'carreras_catalogo_enlaces_https' and conrelid = 'public.carreras_catalogo'::regclass) then
    alter table public.carreras_catalogo add constraint carreras_catalogo_enlaces_https check (
      not jsonb_path_exists(fuentes, 'strict $.* ? (@.type() != "string" || !(@ like_regex "^https://[A-Za-z0-9]"))')
      and (cortes is null
           or not jsonb_path_exists(cortes, 'strict $.**.url ? (@.type() != "null" && (@.type() != "string" || !(@ like_regex "^https://[A-Za-z0-9]")))')));
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'carreras_catalogo' and column_name = 'logistica')
     and not exists (select 1 from pg_constraint
                      where conname = 'carreras_catalogo_logistica_https' and conrelid = 'public.carreras_catalogo'::regclass) then
    execute $c$alter table public.carreras_catalogo add constraint carreras_catalogo_logistica_https check (
      logistica is null
      or not jsonb_path_exists(logistica, 'strict $.**.url ? (@.type() != "null" && (@.type() != "string" || !(@ like_regex "^https://[A-Za-z0-9]")))'))$c$;
  end if;
end $$;

-- ── 3. El atleta pide: la ficha del calendario o una visible ────────────────
-- Igual que en la 30, salvo el bloque marcado «(31)».
create or replace function public.informe_carrera_solicitar(
  p_athlete_id uuid,
  p_catalogo_id uuid,
  p_carrera_id uuid,
  p_respuestas jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_catalogo uuid := p_catalogo_id;
  v_fecha date;
  v_coach uuid;
  v_r jsonb := coalesce(p_respuestas, '{}'::jsonb);
  v_id uuid;
  v_del_calendario uuid;
begin
  if p_athlete_id is null or not (p_athlete_id = any (public.fn_mis_atletas_ids())) then
    raise exception 'informe_carrera_solicitar: no_es_tu_ficha' using errcode = '42501';
  end if;
  if p_catalogo_id is null and p_carrera_id is null then
    raise exception 'informe_carrera_solicitar: falta_la_carrera' using errcode = '22023';
  end if;
  if not private.informes_respuestas_validas(v_r) then
    raise exception 'informe_carrera_solicitar: respuestas_no_validas' using errcode = '22023';
  end if;
  if not private.informes_contar('atleta_dia', private.preparar_huella(p_athlete_id::text), interval '1 day') then
    raise exception 'informe_carrera_solicitar: demasiadas_hoy' using errcode = '54000';
  end if;

  if p_carrera_id is not null then
    if not (p_carrera_id in (select public.fn_mis_carreras())) then
      raise exception 'informe_carrera_solicitar: no_es_tu_carrera' using errcode = '42501';
    end if;
    select c.fecha, c.catalogo_id into v_fecha, v_del_calendario
      from public.carreras c where c.id = p_carrera_id;
    -- (31) La ficha del cliente solo vale si es la del calendario o una visible.
    if p_catalogo_id is not null and p_catalogo_id is distinct from v_del_calendario
       and not exists (select 1 from public.carreras_catalogo cc where cc.id = p_catalogo_id and cc.visible) then
      raise exception 'informe_carrera_solicitar: carrera_no_encontrada' using errcode = 'P0002';
    end if;
    v_catalogo := coalesce(p_catalogo_id, v_del_calendario);
  else
    select cc.fecha into v_fecha from public.carreras_catalogo cc where cc.id = p_catalogo_id and cc.visible;
    if not found then
      raise exception 'informe_carrera_solicitar: carrera_no_encontrada' using errcode = 'P0002';
    end if;
  end if;
  select a.coach_id into v_coach from public.athletes a where a.id = p_athlete_id;

  select i.id into v_id
    from public.informes_carrera i
   where i.athlete_id = p_athlete_id
     and ((p_carrera_id is not null and i.carrera_id = p_carrera_id)
          or (p_carrera_id is null and i.carrera_id is null and i.catalogo_id = p_catalogo_id))
   for update;

  if v_id is null then
    insert into public.informes_carrera
      (athlete_id, catalogo_id, carrera_id, fecha_carrera, coach_id, tipo, origen, solicitud, solicitado_at, solicitado_por)
    values (p_athlete_id, v_catalogo, p_carrera_id, v_fecha, v_coach, 'personal', 'nexo', v_r, now(), (select auth.uid()))
    returning id into v_id;
  else
    update public.informes_carrera i
       set catalogo_id = coalesce(v_catalogo, i.catalogo_id), fecha_carrera = coalesce(v_fecha, i.fecha_carrera),
           coach_id = coalesce(i.coach_id, v_coach), origen = 'nexo', solicitud = v_r,
           solicitado_at = now(), solicitado_por = (select auth.uid()),
           rechazado_at = null, rechazo_motivo = null
     where i.id = v_id;
  end if;
  return v_id;
end $$;

revoke all on function public.informe_carrera_solicitar(uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.informe_carrera_solicitar(uuid, uuid, uuid, jsonb) to authenticated, service_role;

-- ── 4. El visto bueno previo solo vale mientras quien lo dio sea el dueño ───
-- Igual que en la 30, salvo el bloque marcado «(31)».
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



-- ====================================================================
-- 32-seguridad-fase2.sql
-- ====================================================================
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



-- ====================================================================
-- 33-d7-contexto.sql
-- ====================================================================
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



-- ====================================================================
-- 34-ciclo-arreglos.sql
-- ====================================================================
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

