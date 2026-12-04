-- =============================================================================
-- 55 · PREPARAR CARRERA — INTERRUPTOR GENERAL, ENTREGA CON RETRASO Y AVISO
-- «YA ESTÁ LISTO» (3-dic-2026).
--
-- EL CONTEXTO: el enlace público se comparte en una HISTORIA de Instagram; la
-- gente lo abre en el navegador de la app y pierde la página. Decisiones del
-- dueño (3-dic):
--   1. UN INTERRUPTOR GENERAL (`entregar_al_recibir_general` en
--      `private.informes_parametros`, solo el dueño por SQL) que enciende «Generar
--      y entregar al recibir» (la 52) para TODOS los entrenadores a la vez. Cada
--      entrenador puede apagar el suyo y SU apagado manda. Los menores, siempre
--      esperan (la regla de la 52, intacta).
--      LA REGLA, en UN sitio (`private.entrega_al_recibir_activa`):
--        · su interruptor encendido → sí;
--        · si lo ha tocado alguna vez (`entregar_al_recibir_at` no nulo) y está
--          apagado → no (lo apagó él);
--        · si nunca lo ha tocado → lo que diga el general.
--      Por eso, desde la 55, cambiar el interruptor SIEMPRE apunta la hora
--      (antes solo si cambiaba): apagar lo que venía del general es una
--      elección suya.
--   2. ENTREGA CON RETRASO (`retraso_entrega_automatica_min`, 120 por defecto,
--      0–1440): el plan se genera y se VALIDA entero al momento, pero se
--      ENTREGA a la hora de la petición + el retraso. Mientras, es un borrador
--      del entrenador con su hora (`informes_carrera_versiones.entregar_a`) y lo
--      validado guardado aparte (`programada_final` + `programada_hash`): él lo
--      ve en «Por revisar» («se entrega a las HH:MM»), puede DETENERLO
--      (`informe_auto_detener`: espera a que lo apruebe él) o editarlo y
--      aprobarlo ya (lo de siempre; editar también lo detiene).
--      LA ENTREGA ES PEREZOSA y la decide la BASE: `private.informe_auto_vencer`
--      la hace cuando alguien mira y ya es la hora: el enlace personal
--      (`peticion_informe_ver`, ahora VOLATILE), la bandeja del entrenador
--      (`informe_auto_al_dia`) y el barrido del servidor
--      (`informe_auto_vencidas`). No depende de ningún cron de Vercel.
--      Con retraso 0, la 52 tal cual (al momento).
--   3. EL AVISO «YA ESTÁ LISTO» POR CORREO (opcional, solo 18+): la tabla
--      `private.informes_avisos_listo`, una fila por petición con el correo Y el
--      enlace personal CIFRADOS por el servidor (AES-256-GCM con una clave
--      derivada del secreto `preparar_carrera`: la base nunca ve ni el correo ni
--      la ficha en claro). Se borra al ENVIARLO, al quitarlo la persona, al
--      verlo ella ya listo en su enlace, o con la petición (cascada), lo que
--      llegue antes. Sin proveedor de correo (Resend sin configurar), Nexo no
--      enseña el campo y esta tabla se queda vacía.
--
-- QUÉ CAMBIA
--   · Parámetros: `entregar_al_recibir_general` (0) y
--     `retraso_entrega_automatica_min` (120). Solo se añaden.
--   · Columnas (solo se añaden): `informes_carrera_versiones.entregar_a`,
--     `programada_final`, `programada_hash` (con su CHECK de coherencia).
--   · Tabla: `private.informes_avisos_listo` (sin permisos para nadie).
--   · Funciones nuevas: `private.entrega_al_recibir_activa`,
--     `private.informe_retraso_min`, `private.informe_auto_vencer`,
--     `public.informe_auto_detener` (sesión), `public.informe_auto_al_dia`
--     (sesión), `public.informe_auto_vencidas` (secreto),
--     `public.informe_aviso_listo_guardar` (secreto), `public.informe_aviso_listo_hecho`
--     (secreto), `public.peticion_aviso_listo_quitar` (secreto) y
--     `private.preparar_firma_vencidas` (la firma del barrido, con pgcrypto).
--   · Reemplazadas (lo marcado «(55)»): `private.informe_auto_motivo`,
--     `public.informe_auto_entregar`, `public.formulario_publico_entregar_al_recibir`,
--     `public.formulario_publico_del_entrenador`, `public.informe_publico_formulario`
--     y `public.peticion_informe_ver`.
--   · BATERÍA DE SEGURIDAD DEL 3-DIC (docs/qa/BATERIA-SEGURIDAD-2026-12.md):
--       BD-46b · el CHECK `informes_carrera_versiones_automatica` (la 52) solo
--         admitía `previa` sin quién: el entrenador NO podía aprobar una versión
--         automática detenida, tomada o que se quedó en borrador al apagar el
--         interruptor (`informe_aprobar` daba 23514). Ahora admite también
--         `manual` CON quién (§2b), y el enlace solo dice «sin revisar» si la
--         aprobó el sistema (`previa`, §10).
--       BD-38b · `public.informe_publico_pedir` (la 49) volvía a apuntar en
--         «Avisos de Nexo» a quien se había dado de baja: ahora mira
--         `private.exclusiones_comerciales` (§12). Se guarda la prueba de su
--         casilla, pero no se vuelve a crear el contacto.
--
-- EL PROGRAMADOR DEL CORREO (solo hace falta para MANDAR el aviso): pg_cron +
-- pg_net de Supabase (gratis), cada 5 minutos, llaman a la ruta firmada de la
-- app del entrenador (`/api/preparar-carrera/vencidas`). NO va aquí (pg_cron y
-- pg_net no están instalados y la clave va en Vault): se pega aparte, al
-- activar el correo: docs/entregables/aplicar-en-supabase/55b-programador-aviso-listo.sql.
--
-- AÑADE, CREA Y REEMPLAZA, CON UNA EXCEPCIÓN: rehacer el CHECK de BD-46b
-- (§2b) exige `alter table … drop constraint if exists
-- informes_carrera_versiones_automatica` y volver a crearlo (un CHECK no se
-- puede reemplazar). Por eso, y por el `delete` dentro de funciones (el aviso
-- enviado o quitado), ESTA SE PEGA EN EL SQL EDITOR (el MCP rechaza los drop).
-- Se puede pegar dos veces (el CHECK solo se rehace si aún es el de la 52).
-- VA DESPUÉS DE LA 52 (20261202120000).
-- Copia idéntica: docs/entregables/aplicar-en-supabase/55-entrega-con-retraso.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-entrega-con-retraso.test.ts.
-- Con el código nuevo y la base vieja: no hay «se entrega a las…», la bandeja
-- no cambia y el aviso por correo no se guarda (la función no existe).
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden):
-- `update private.informes_parametros set valor = 0 where clave in
-- ('entregar_al_recibir_general', 'retraso_entrega_automatica_min')` vuelve al
-- comportamiento de la 52 (cada uno el suyo, al momento); volver a pegar las
-- seis funciones de la 52; las columnas y la tabla pueden quedarse.
-- =============================================================================

begin;

-- ── 1. Los parámetros ───────────────────────────────────────────────────────

insert into private.informes_parametros (clave, valor, que) values
  ('entregar_al_recibir_general', 0, '(55) 1 = «Generar y entregar al recibir» ENCENDIDO para todos los entrenadores que no lo hayan apagado ellos (su apagado manda). Los menores siempre esperan. Solo el dueño, por SQL.'),
  ('retraso_entrega_automatica_min', 120, '(55) Minutos entre la petición y la ENTREGA de lo generado solo (0–1440; 0 = al momento). Mientras, el entrenador lo ve en «Por revisar» y puede detenerlo.')
on conflict (clave) do nothing;

-- ── 2. Las columnas de la versión programada ────────────────────────────────

alter table public.informes_carrera_versiones add column if not exists entregar_a timestamptz;
alter table public.informes_carrera_versiones add column if not exists programada_final jsonb;
alter table public.informes_carrera_versiones add column if not exists programada_hash text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'informes_carrera_versiones_programada') then
    alter table public.informes_carrera_versiones
      add constraint informes_carrera_versiones_programada
      check ((entregar_a is null) = (programada_final is null)
             and (entregar_a is null) = (programada_hash is null)
             and (entregar_a is null or automatica)
             and (programada_hash is null or programada_hash ~ '^[0-9a-f]{64}$')
             and (programada_final is null or (jsonb_typeof(programada_final) = 'object' and octet_length(programada_final::text) <= 262144)));
  end if;
end $$;
comment on column public.informes_carrera_versiones.entregar_a is
  '(55) La versión automática ya generada y validada se ENTREGA a esta hora (petición + retraso), si nadie la ha detenido, tomado ni editado (private.informe_auto_vencer). null = no está programada.';
comment on column public.informes_carrera_versiones.programada_final is
  '(55) Lo validado que se aprobará al entregarla (la misma forma que `final`); se borra al entregarla o detenerla.';

-- ── 2b. BD-46b: el entrenador puede aprobar él una versión automática ───────
-- La 52 ataba la automática a `previa` sin quién (la aprueba el sistema). Una
-- que no salió sola (detenida, tomada, editada o el interruptor apagado a mitad)
-- la aprueba él: `manual` CON quién. Un CHECK no se reemplaza: se quita y se
-- vuelve a poner, y solo si aún es el de la 52 (se puede pegar dos veces).
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'informes_carrera_versiones_automatica'
                    and pg_get_constraintdef(oid) like '%manual%') then
    alter table public.informes_carrera_versiones drop constraint if exists informes_carrera_versiones_automatica;
    alter table public.informes_carrera_versiones
      add constraint informes_carrera_versiones_automatica
      check (not automatica or (creada_por is null and motivo = 'solicitud'
                                and (aprobacion is null
                                     or (aprobacion = 'previa' and aprobada_por is null)
                                     or (aprobacion = 'manual' and aprobada_por is not null))));
  end if;
end $$;
comment on column public.informes_carrera_versiones.automatica is
  '(52, 55) La abrió el sistema al recibir la petición pública (informe_auto_abrir): sin autor, motivo solicitud y, si se aprobó, previa sin quién (la entregó el sistema) o manual con quién (la aprobó el entrenador).';

-- ── 3. Las reglas ───────────────────────────────────────────────────────────

-- ¿Está encendida la entrega automática de este entrenador? UN sitio.
create or replace function private.entrega_al_recibir_activa(p_coach uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case when f.entregar_al_recibir then true
                when f.entregar_al_recibir_at is not null then false
                else coalesce(private.informes_parametro('entregar_al_recibir_general'), 0) >= 1 end
      from public.formularios_publicos f where f.coach_id = p_coach), false);
$$;
comment on function private.entrega_al_recibir_activa(uuid) is
  '(55) La regla del interruptor: el suyo encendido → sí; lo tocó y está apagado → no (su apagado manda); nunca lo tocó → el general (entregar_al_recibir_general).';
revoke all on function private.entrega_al_recibir_activa(uuid) from public, anon, authenticated;

create or replace function private.informe_retraso_min()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select least(greatest(coalesce(private.informes_parametro('retraso_entrega_automatica_min'), 120), 0), 1440)::integer;
$$;
revoke all on function private.informe_retraso_min() from public, anon, authenticated;

-- La regla de la 52, con el interruptor efectivo «(55)».
create or replace function private.informe_auto_motivo(p_informe_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_i public.informes_carrera%rowtype;
  v_f public.formularios_publicos%rowtype;
  v_tramo text;
begin
  select * into v_i from public.informes_carrera i where i.id = p_informe_id;
  if not found then
    return 'no_existe';
  end if;
  if v_i.peticion_id is null or v_i.athlete_id is not null or v_i.tipo <> 'personal'
     or v_i.etiqueta is not null or v_i.origen is distinct from 'publica' then
    return 'no_es_publica';
  end if;
  select * into v_f from public.formularios_publicos f where f.coach_id = v_i.coach_id;
  -- (55) El interruptor efectivo (el suyo o el general).
  if not found or not private.entrega_al_recibir_activa(v_i.coach_id)
     or private.formulario_publico_coach(v_f.slug) is distinct from v_i.coach_id then
    return 'apagado';
  end if;
  select pi.tramo_edad into v_tramo from public.peticiones_informe pi where pi.id = v_i.peticion_id;
  if v_tramo is distinct from '18_o_mas' or v_i.adulto is not true then
    return 'menor';
  end if;
  if not exists (select 1 from public.consentimientos c
                  where c.peticion_id = v_i.peticion_id and c.tipo = 'informe_carrera' and c.otorgado
                    and c.bloqueada_en is null and c.version like 'pc-cond-auto-%') then
    return 'sin_aviso';
  end if;
  if v_i.estado = 'listo' or v_i.rechazado_at is not null or v_i.version_borrador is not null
     or exists (select 1 from public.informes_carrera_versiones x where x.informe_id = v_i.id) then
    return 'ya_empezado';
  end if;
  if private.informe_automaticas_hoy(v_i.coach_id) >= private.informe_tope_automaticas() then
    return 'tope';
  end if;
  return null;
end $$;
comment on function private.informe_auto_motivo(uuid) is
  '(52, 55) ¿Puede este expediente generarse y entregarse solo? null = sí; si no, por qué: no_existe · no_es_publica · apagado · menor · sin_aviso · ya_empezado · tope. La única regla (el interruptor, el efectivo de la 55).';
revoke all on function private.informe_auto_motivo(uuid) from public, anon, authenticated;

-- ── 4. Aprobar y entregar… o programar (servidor, secreto) ──────────────────

create or replace function public.informe_auto_entregar(p_secreto text, p_informe_id uuid, p_n integer, p_final jsonb, p_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid;
  v_i public.informes_carrera%rowtype;
  v public.informes_carrera_versiones%rowtype;
  v_f public.formularios_publicos%rowtype;
  v_retraso integer;
  v_a timestamptz;
  v_no text;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  select i.coach_id into v_coach from public.informes_carrera i where i.id = p_informe_id;
  if v_coach is null then
    return jsonb_build_object('resultado', 'no_existe');
  end if;
  perform 1 from public.formularios_publicos f where f.coach_id = v_coach for update;
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  select * into v from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.n = p_n for update;
  if not found or not v.automatica or v.estado <> 'borrador' or v_i.version_borrador is distinct from p_n
     or v_i.rechazado_at is not null or v.entregar_a is not null then
    return jsonb_build_object('resultado', 'no_toca');
  end if;
  select * into v_f from public.formularios_publicos f where f.coach_id = v_i.coach_id;
  -- (55) El interruptor efectivo.
  if not found or not private.entrega_al_recibir_activa(v_i.coach_id)
     or private.formulario_publico_coach(v_f.slug) is distinct from v_i.coach_id then
    return jsonb_build_object('resultado', 'apagado');
  end if;
  if v_i.adulto is not true
     or not exists (select 1 from public.peticiones_informe pi where pi.id = v_i.peticion_id and pi.tramo_edad = '18_o_mas') then
    return jsonb_build_object('resultado', 'menor');
  end if;

  -- (55) Con retraso: se valida YA (lo mismo que comprobaría aprobar) y se programa.
  v_retraso := private.informe_retraso_min();
  v_a := coalesce(v_i.solicitado_at, now()) + make_interval(mins => v_retraso);
  if v_retraso > 0 and v_a > now() then
    if p_final is null or jsonb_typeof(p_final) <> 'object' or jsonb_typeof(p_final -> 'entradas') is distinct from 'object' then
      raise exception 'informe_auto_entregar: final_no_valido' using errcode = '22023';
    end if;
    v_no := private.informe_final_conforme(p_informe_id, p_n, p_final);
    if v_no is not null then
      raise exception 'informe_auto_entregar: final_no_valido (%)', v_no using errcode = '22023';
    end if;
    if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'informe_auto_entregar: hash_no_valido' using errcode = '22023';
    end if;
    update public.informes_carrera_versiones x
       set entregar_a = v_a, programada_final = p_final, programada_hash = p_hash
     where x.id = v.id;
    return jsonb_build_object('resultado', 'programada', 'entregar_a', v_a);
  end if;

  -- Sin retraso (o ya pasó): la 52 tal cual.
  perform private.informe_aplicar_aprobacion(p_informe_id, p_n, p_final, p_hash, 'previa', null, 'revisar', 'informe_auto_entregar');
  insert into public.informes_carrera_entregas (informe_id, version_n, canal, por, resultado, motivo)
  values (p_informe_id, p_n, 'nexo', null, 'sin_proveedor', 'entrega_automatica');
  perform private.informe_copiar_a_la_fila(p_informe_id, p_n);
  return jsonb_build_object('resultado', 'ok');
end $$;
comment on function public.informe_auto_entregar(text, uuid, integer, jsonb, text) is
  '(52, 55) Servidor de la app del entrenador, secreto preparar_carrera: con el retraso (retraso_entrega_automatica_min) en el futuro, valida la versión automática n y la PROGRAMA ({ resultado: programada, entregar_a }); si no, la aprueba (previa, sin quién, D-7 revisar) y la entrega en su enlace ({ resultado: ok }). Si el interruptor efectivo está apagado o es menor, no ({ apagado | menor | no_toca | no_existe }).';
revoke all on function public.informe_auto_entregar(text, uuid, integer, jsonb, text) from public;
grant execute on function public.informe_auto_entregar(text, uuid, integer, jsonb, text) to anon, authenticated, service_role;

-- ── 5. La entrega perezosa: la ÚNICA regla de «ya toca» ─────────────────────

-- null = no hay nada programado; esperando = aún no es la hora; entregada; o
-- por qué se quedó para el entrenador (detenida · apagado · menor), y entonces
-- deja de estar programada y espera a que la apruebe él.
create or replace function private.informe_auto_vencer(p_informe_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i public.informes_carrera%rowtype;
  v public.informes_carrera_versiones%rowtype;
  v_f public.formularios_publicos%rowtype;
  v_final jsonb;
  v_hash text;
  v_motivo text;
begin
  if not exists (select 1 from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.entregar_a is not null) then
    return null;
  end if;
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  select * into v from public.informes_carrera_versiones x
   where x.informe_id = p_informe_id and x.entregar_a is not null order by x.n desc limit 1 for update;
  if not found then
    return null;
  end if;

  -- Lo que ya no sale solo: el entrenador la tomó, la editó, la aprobó, abrió otra o la rechazó.
  if v.estado <> 'borrador' or v.tomada_por is not null or v_i.version_borrador is distinct from v.n
     or v_i.rechazado_at is not null
     or exists (select 1 from public.informes_carrera_enmiendas e where e.informe_id = p_informe_id and e.retirada_at is null) then
    v_motivo := 'detenida';
  elsif v.entregar_a > now() then
    return 'esperando';
  else
    select * into v_f from public.formularios_publicos f where f.coach_id = v_i.coach_id;
    if not found or not private.entrega_al_recibir_activa(v_i.coach_id)
       or private.formulario_publico_coach(v_f.slug) is distinct from v_i.coach_id then
      v_motivo := 'apagado';
    elsif v_i.adulto is not true
       or not exists (select 1 from public.peticiones_informe pi where pi.id = v_i.peticion_id and pi.tramo_edad = '18_o_mas') then
      v_motivo := 'menor';
    end if;
  end if;

  v_final := v.programada_final;
  v_hash := v.programada_hash;
  update public.informes_carrera_versiones x
     set entregar_a = null, programada_final = null, programada_hash = null
   where x.id = v.id;
  if v_motivo is not null then
    return v_motivo;
  end if;

  -- Aprobar con lo validado; si algo no cuadra (p. ej. cambió entre medias), espera al entrenador.
  begin
    perform private.informe_aplicar_aprobacion(p_informe_id, v.n, v_final, v_hash, 'previa', null, 'revisar', 'informe_auto_vencer');
  exception when others then
    return 'detenida';
  end;
  insert into public.informes_carrera_entregas (informe_id, version_n, canal, por, resultado, motivo)
  values (p_informe_id, v.n, 'nexo', null, 'sin_proveedor', 'entrega_automatica');
  perform private.informe_copiar_a_la_fila(p_informe_id, v.n);
  return 'entregada';
end $$;
comment on function private.informe_auto_vencer(uuid) is
  '(55) LA entrega perezosa: si la versión programada ya está en hora y nadie la ha detenido, tomado ni editado (y el interruptor sigue encendido y es adulto), la aprueba (previa, sin quién, D-7 revisar) y la entrega en su enlace. null · esperando · entregada · detenida · apagado · menor. La llaman el enlace personal, la bandeja y el barrido.';
revoke all on function private.informe_auto_vencer(uuid) from public, anon, authenticated;

-- ── 6. El entrenador: detenerla y ver las programadas (su sesión) ───────────

create or replace function public.informe_auto_detener(p_informe_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r text;
begin
  perform private.informe_quien(null, p_informe_id, 'informe_auto_detener');
  v_r := private.informe_auto_vencer(p_informe_id);
  if v_r = 'entregada' then
    return 'ya_entregada';
  end if;
  update public.informes_carrera_versiones x
     set entregar_a = null, programada_final = null, programada_hash = null
   where x.informe_id = p_informe_id and x.entregar_a is not null;
  return case when found or v_r in ('detenida', 'apagado', 'menor') then 'detenida' else 'nada' end;
end $$;
comment on function public.informe_auto_detener(uuid) is
  '(55) El entrenador, con SU sesión, detiene la entrega programada de su expediente: se queda en borrador, esperando a que la apruebe él. detenida · ya_entregada (ya era la hora) · nada.';
revoke all on function public.informe_auto_detener(uuid) from public, anon;
grant execute on function public.informe_auto_detener(uuid) to authenticated;

create or replace function public.informe_auto_al_dia()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  r record;
begin
  if v_uid is null or not public.fn_is_coach_or_admin() then
    raise exception 'informe_auto_al_dia: no_es_tuyo' using errcode = '42501';
  end if;
  for r in select distinct x.informe_id from public.informes_carrera_versiones x
             join public.informes_carrera i on i.id = x.informe_id
            where i.coach_id = v_uid and x.entregar_a is not null and x.entregar_a <= now() loop
    perform private.informe_auto_vencer(r.informe_id);
  end loop;
  return coalesce((
    select jsonb_agg(jsonb_build_object('informe_id', x.informe_id, 'n', x.n, 'entregar_a', x.entregar_a) order by x.entregar_a)
      from public.informes_carrera_versiones x
      join public.informes_carrera i on i.id = x.informe_id
     where i.coach_id = v_uid and x.entregar_a is not null and x.estado = 'borrador'), '[]'::jsonb);
end $$;
comment on function public.informe_auto_al_dia() is
  '(55) El entrenador, con SU sesión: entrega lo suyo que ya estaba en hora (la regla perezosa) y devuelve lo que sigue programado: [{ informe_id, n, entregar_a }]. Lo llama la bandeja al abrirse.';
revoke all on function public.informe_auto_al_dia() from public, anon;
grant execute on function public.informe_auto_al_dia() to authenticated;

-- ── 7. El aviso «ya está listo» por correo ──────────────────────────────────

create table if not exists private.informes_avisos_listo (
  peticion_id uuid primary key references public.peticiones_informe(id) on delete cascade,
  -- El correo y el enlace personal, CIFRADOS por el servidor (AES-256-GCM): la base no los ve.
  cifrado text not null check (char_length(cifrado) between 40 and 2000 and cifrado ~ '^[A-Za-z0-9._-]+$'),
  creado_at timestamptz not null default now(),
  tomado_at timestamptz,
  intentos integer not null default 0 check (intentos between 0 and 10)
);
alter table private.informes_avisos_listo enable row level security;
revoke all on private.informes_avisos_listo from public, anon, authenticated;
comment on table private.informes_avisos_listo is
  '(55) «Avísame cuando esté listo»: UNA fila por petición (solo 18+), con el correo y el enlace personal cifrados por el servidor. Se borra al enviarlo, al quitarlo la persona, al verlo ella ya listo o con la petición (cascada). Sin permisos para nadie: solo las RPC con el secreto.';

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
  if not private.informes_contar('email_dia', private.preparar_huella(v_email), interval '1 day') then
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

create or replace function public.peticion_aviso_listo_quitar(p_secreto text, p_ficha text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  delete from private.informes_avisos_listo a
   using public.peticiones_informe pi
   where a.peticion_id = pi.id and pi.derechos_hash = private.preparar_huella(p_ficha);
  return found;
end $$;
comment on function public.peticion_aviso_listo_quitar(text, text) is
  '(55) Servidor de Nexo, secreto preparar_carrera: la persona, desde su enlace, quita su aviso por correo (se borra ya).';
revoke all on function public.peticion_aviso_listo_quitar(text, text) from public;
grant execute on function public.peticion_aviso_listo_quitar(text, text) to anon, authenticated, service_role;

-- El barrido del servidor (lo llama la ruta firmada `/api/preparar-carrera/vencidas`
-- desde pg_cron + pg_net, y el cron diario): entrega lo que ya está en hora y
-- devuelve los avisos por mandar de planes YA en su enlace (los toma 10 minutos).
create or replace function public.informe_auto_vencidas(p_secreto text, p_limite integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lim integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_entregadas integer := 0;
  r record;
  v_avisos jsonb;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  for r in select distinct x.informe_id, min(x.entregar_a) as a from public.informes_carrera_versiones x
            where x.entregar_a is not null and x.entregar_a <= now()
            group by x.informe_id order by a limit v_lim loop
    if private.informe_auto_vencer(r.informe_id) = 'entregada' then
      v_entregadas := v_entregadas + 1;
    end if;
  end loop;

  -- Rechazada: no llegará ningún plan; el aviso sobra.
  delete from private.informes_avisos_listo a
   using public.informes_carrera i
   where i.peticion_id = a.peticion_id and i.rechazado_at is not null and i.estado <> 'listo';

  with listos as (
    select a.peticion_id from private.informes_avisos_listo a
      join public.informes_carrera i on i.peticion_id = a.peticion_id
     where i.estado = 'listo' and (a.tomado_at is null or a.tomado_at < now() - interval '10 minutes')
     order by a.creado_at
     limit v_lim
     for update of a skip locked
  ), tomados as (
    update private.informes_avisos_listo a set tomado_at = now()
      from listos l where a.peticion_id = l.peticion_id
    returning a.peticion_id, a.cifrado
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'peticion_id', t.peticion_id, 'cifrado', t.cifrado,
           'carrera', (select cc.nombre from public.peticiones_informe pi
                         join public.carreras_catalogo cc on cc.id = pi.catalogo_id where pi.id = t.peticion_id),
           'entrenador', (select private.formulario_publico_nombre(pi.coach_id) from public.peticiones_informe pi
                            where pi.id = t.peticion_id))), '[]'::jsonb)
    into v_avisos from tomados t;
  return jsonb_build_object('entregadas', v_entregadas, 'avisos', v_avisos);
end $$;
comment on function public.informe_auto_vencidas(text, integer) is
  '(55) Servidor de la app del entrenador, secreto preparar_carrera: entrega lo programado que ya está en hora y devuelve los avisos por mandar de planes YA en su enlace ({ entregadas, avisos: [{ peticion_id, cifrado, carrera, entrenador }] }), tomados 10 minutos.';
revoke all on function public.informe_auto_vencidas(text, integer) from public;
grant execute on function public.informe_auto_vencidas(text, integer) to anon, authenticated, service_role;

create or replace function public.informe_aviso_listo_hecho(p_secreto text, p_peticion_id uuid, p_enviado boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intentos integer;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  select a.intentos into v_intentos from private.informes_avisos_listo a where a.peticion_id = p_peticion_id for update;
  if not found then
    return 'nada';
  end if;
  -- Enviado, o tres intentos fallidos: se borra (5.1.e).
  if coalesce(p_enviado, false) or v_intentos + 1 >= 3 then
    delete from private.informes_avisos_listo a where a.peticion_id = p_peticion_id;
    return 'borrado';
  end if;
  update private.informes_avisos_listo a set intentos = a.intentos + 1, tomado_at = null where a.peticion_id = p_peticion_id;
  return 'otra_vez';
end $$;
comment on function public.informe_aviso_listo_hecho(text, uuid, boolean) is
  '(55) Servidor de la app del entrenador, secreto preparar_carrera: el aviso se mandó (se borra) o falló (otra vez en el siguiente barrido; al tercer fallo, se borra).';
revoke all on function public.informe_aviso_listo_hecho(text, uuid, boolean) from public;
grant execute on function public.informe_aviso_listo_hecho(text, uuid, boolean) to anon, authenticated, service_role;

-- ── 8. El interruptor del entrenador (la 52 + «(55)») ───────────────────────

create or replace function public.formulario_publico_entregar_al_recibir(p_activar boolean default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_f public.formularios_publicos%rowtype;
begin
  if v_uid is null or not public.fn_is_coach_or_admin() then
    raise exception 'formulario_publico_entregar_al_recibir: no_es_tuyo' using errcode = '42501';
  end if;
  if p_activar is not null then
    -- (55) La hora SIEMPRE: apagar lo que venía del general también es elegir.
    update public.formularios_publicos f
       set entregar_al_recibir = p_activar, entregar_al_recibir_at = now()
     where f.coach_id = v_uid
    returning * into v_f;
  else
    select * into v_f from public.formularios_publicos f where f.coach_id = v_uid;
  end if;
  if v_f.coach_id is null then
    return null;
  end if;
  return jsonb_build_object(
    'entregar_al_recibir', private.entrega_al_recibir_activa(v_uid),
    -- (55) Viene del interruptor general (él no lo ha tocado).
    'general', v_f.entregar_al_recibir_at is null and private.entrega_al_recibir_activa(v_uid),
    'retraso_min', private.informe_retraso_min(),
    'hoy', private.informe_automaticas_hoy(v_uid),
    'tope', private.informe_tope_automaticas());
end $$;
comment on function public.formulario_publico_entregar_al_recibir(boolean) is
  '(52, 55) El entrenador, con SU sesión: lee (null) o cambia SU interruptor «Generar y entregar al recibir». { entregar_al_recibir (el efectivo), general, retraso_min, hoy, tope } o null si no tiene formulario.';
revoke all on function public.formulario_publico_entregar_al_recibir(boolean) from public, anon;
grant execute on function public.formulario_publico_entregar_al_recibir(boolean) to authenticated;

create or replace function public.formulario_publico_del_entrenador(p_coach uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach uuid := coalesce(p_coach, auth.uid());
  v jsonb;
begin
  if v_coach is null then
    return null;
  end if;
  if auth.uid() is not null and v_coach <> auth.uid() then
    raise exception 'formulario_publico_del_entrenador: no_es_tuyo' using errcode = '42501';
  end if;
  select jsonb_build_object(
           'slug', f.slug,
           'encendido', private.formulario_publico_coach(f.slug) is not null,
           'nombre', nullif(btrim(f.nombre), ''),
           -- (52, 55) El efectivo: el suyo o el general.
           'entregar_al_recibir', private.entrega_al_recibir_activa(f.coach_id),
           'entrega_general', f.entregar_al_recibir_at is null and private.entrega_al_recibir_activa(f.coach_id),
           'retraso_min', private.informe_retraso_min(),
           'automaticas_hoy', private.informe_automaticas_hoy(f.coach_id),
           'tope_automaticas', private.informe_tope_automaticas()
         )
    into v
    from public.formularios_publicos f
   where f.coach_id = v_coach;
  return v;
end $$;
comment on function public.formulario_publico_del_entrenador(uuid) is
  '(49, 51, 52, 55) La dirección del formulario público de un entrenador, si está encendido, el nombre con el que firma y su «Generar y entregar al recibir» EFECTIVO (el suyo o el general) con el retraso, la cuenta de hoy y el tope ({ slug, encendido, nombre, entregar_al_recibir, entrega_general, retraso_min, automaticas_hoy, tope_automaticas } o null). Con sesión, solo la suya.';
revoke all on function public.formulario_publico_del_entrenador(uuid) from public, anon;
grant execute on function public.formulario_publico_del_entrenador(uuid) to authenticated, service_role;

-- ── 9. La página del formulario (la 52 + «(55)») ────────────────────────────

create or replace function public.informe_publico_formulario(p_secreto text, p_entrenador text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach uuid;
  v_nombre text;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  v_coach := private.formulario_publico_coach(p_entrenador);
  if v_coach is null then
    return null;
  end if;
  v_nombre := private.formulario_publico_nombre(v_coach);
  if v_nombre is null then
    return null;
  end if;
  return jsonb_build_object(
    'nombre', v_nombre,
    -- (52, 55) El efectivo: la página enseña entonces la primera capa que dice que puede llegar sin revisar.
    'entrega_automatica', private.entrega_al_recibir_activa(v_coach),
    -- (55) Con retraso, la primera capa dice que llega «a la hora que te decimos», no «en unos minutos».
    'retraso_min', private.informe_retraso_min());
end $$;
comment on function public.informe_publico_formulario(text, text) is
  '(50, 52, 55) Servidor de Nexo, secreto preparar_carrera: el formulario de esta dirección, { nombre, entrega_automatica (el efectivo), retraso_min } si está encendido y tiene nombre; si no, null (404). No devuelve el uuid.';
revoke all on function public.informe_publico_formulario(text, text) from public;
grant execute on function public.informe_publico_formulario(text, text) to anon, authenticated, service_role;

-- ── 10. El enlace personal (la 52 + «(55)»): ahora VOLATILE ─────────────────

-- Mirar el enlace ENTREGA lo que ya estaba en hora (la regla perezosa) y, si el
-- plan ya está, borra su aviso por correo (lo está viendo).
create or replace function public.peticion_informe_ver(p_secreto text, p_ficha text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_p public.peticiones_informe%rowtype;
  v_sin_correo boolean;
  v_informe uuid;
  v_retraso integer := private.informe_retraso_min();
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select * into v_p from public.peticiones_informe pi where pi.derechos_hash = private.preparar_huella(p_ficha);
  if not found then
    return null;
  end if;
  -- (55) La entrega perezosa y el aviso que ya sobra.
  select i.id into v_informe from public.informes_carrera i where i.peticion_id = v_p.id;
  if v_informe is not null then
    perform private.informe_auto_vencer(v_informe);
    if exists (select 1 from public.informes_carrera i where i.id = v_informe and i.estado = 'listo') then
      delete from private.informes_avisos_listo a where a.peticion_id = v_p.id;
    end if;
  end if;
  v_sin_correo := private.preparar_sin_correo(v_p.email);
  return jsonb_build_object(
    'peticion', jsonb_build_object(
      'peticion_id', v_p.id, 'email', case when v_sin_correo then null else v_p.email end,
      'aviso_por_correo', not v_sin_correo,
      'tramo_edad', v_p.tramo_edad, 'actualizar_d7', v_p.actualizar_d7,
      'respuestas', v_p.respuestas, 'fecha_carrera', v_p.fecha_carrera,
      'pedida_at', v_p.created_at, 'confirmada_at', v_p.confirmado_at,
      -- (55) Su aviso «ya está listo», cifrado (Nexo lo descifra para enseñarle a qué correo va), o null.
      'aviso_listo', (select a.cifrado from private.informes_avisos_listo a where a.peticion_id = v_p.id)),
    'carrera', (select jsonb_build_object('clave', cc.clave, 'nombre', cc.nombre, 'edicion', cc.edicion, 'ciudad', cc.ciudad)
                  from public.carreras_catalogo cc where cc.id = v_p.catalogo_id),
    'casillas', coalesce((select jsonb_agg(jsonb_build_object(
                    'tipo', c.tipo, 'version', c.version, 'otorgado', c.otorgado, 'texto', c.texto,
                    'marcada_at', c.en, 'confirmada_at', c.confirmado_en) order by c.en, c.id)
                  from public.consentimientos c where c.peticion_id = v_p.id and c.bloqueada_en is null), '[]'::jsonb),
    'lista_comercial', exists (select 1 from public.destinatarios_comerciales d
                                where d.coach_id = v_p.coach_id
                                  and (d.id = v_p.comercial_id or (not v_sin_correo and d.email = v_p.email))),
    'informe', (select jsonb_build_object('informe_id', q.id, 'version', q.version, 'estado', q.estado,
                                          'entradas', q.entradas, 'cifras', q.cifras, 'secciones', q.secciones,
                                          'clima_origen', q.clima_origen, 'generado_at', q.generado_at,
                                          'created_at', q.created_at, 'solicitado_at', q.solicitado_at,
                                          'entregado_at', q.entregado_at, 'entregas_n', q.entregas_n,
                                          'rechazado_at', q.rechazado_at, 'rechazo_motivo', q.rechazo_motivo,
                                          'sin_revisar', q.sin_revisar,
                                          'preparando', q.preparando,
                                          -- (55) Cuándo estará: la hora programada o, mientras se genera, la que tendrá.
                                          'listo_hacia', coalesce(q.programada, case when q.preparando and v_retraso > 0
                                                                                      then greatest(coalesce(q.solicitado_at, now()) + make_interval(mins => v_retraso), now()) end))
                  from (select i.*,
                               -- (52) Lo que tiene delante lo entregó el sistema, sin revisar ((55) BD-46b: `previa`; si la aprobó él, no).
                               i.estado = 'listo' and exists (
                                 select 1 from public.informes_carrera_versiones x
                                  where x.informe_id = i.id and x.n = i.version and x.automatica and x.estado = 'entregada'
                                    and x.aprobacion = 'previa') as sin_revisar,
                               -- (52) Se está generando sola (o va a empezar: los 10 minutos tras pedir).
                               i.estado <> 'listo' and i.rechazado_at is null and (
                                 exists (select 1 from public.informes_carrera_versiones x
                                          where x.informe_id = i.id and x.automatica and x.estado = 'generando'
                                            and x.creada_at > now() - interval '15 minutes')
                                 or (i.solicitado_at > now() - interval '10 minutes'
                                     and private.informe_auto_motivo(i.id) is null)) as preparando,
                               -- (55) Programada: generada, validada y esperando su hora.
                               (select x.entregar_a from public.informes_carrera_versiones x
                                 where x.informe_id = i.id and x.n = i.version_borrador and x.estado = 'borrador'
                                   and x.entregar_a is not null) as programada
                          from public.informes_carrera i where i.peticion_id = v_p.id) q));
end $$;
revoke all on function public.peticion_informe_ver(text, text) from public;
grant execute on function public.peticion_informe_ver(text, text) to anon, authenticated, service_role;

-- ── 11. La firma del barrido, en SQL (para pg_cron + pg_net, la 55b) ─────────

-- La MISMA cuenta que `firmarVencidas` (lib/preparacion-carrera/firma-al-recibir.ts):
-- HMAC-SHA256 con una clave derivada del secreto («preparar-carrera:vencidas») sobre
-- «vencidas.<ms>». Pura; sin el secreto no firma nada (el secreto lo pone la 55b, de Vault).
create or replace function private.preparar_firma_vencidas(p_secreto text, p_ms bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select p_ms::text || '.' || encode(
    extensions.hmac(convert_to('vencidas.' || p_ms::text, 'UTF8'),
                    extensions.hmac(convert_to('preparar-carrera:vencidas', 'UTF8'), convert_to(p_secreto, 'UTF8'), 'sha256'),
                    'sha256'),
    'hex');
$$;
comment on function private.preparar_firma_vencidas(text, bigint) is
  '(55) La cabecera x-preparar-firma del barrido (/api/preparar-carrera/vencidas), igual que firmarVencidas en la app. La usa private.preparar_llamar_vencidas (la 55b, pg_cron + pg_net).';
revoke all on function private.preparar_firma_vencidas(text, bigint) from public, anon, authenticated;

-- ── 12. BD-38b: la baja de «Avisos de Nexo» manda (la 49 + «(55)») ─────────
-- La de la 49 tal cual salvo lo marcado «(55, BD-38b)»: antes de apuntar el correo
-- en `destinatarios_comerciales`, mira la lista de exclusión (lo que ya hacía el
-- flujo de la 24). La casilla se guarda igual en la petición, sin confirmar.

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
