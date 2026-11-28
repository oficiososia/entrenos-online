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
