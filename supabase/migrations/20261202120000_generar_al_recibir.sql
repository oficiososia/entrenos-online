-- =============================================================================
-- 52 · PREPARAR CARRERA — «GENERAR Y ENTREGAR AL RECIBIR» (2-dic-2026).
--
-- LA DECISIÓN DEL DUEÑO: un interruptor POR ENTRENADOR, APAGADO por defecto.
-- Encendido, cuando alguien manda el formulario público, el plan se genera
-- (con la IA) y se ENTREGA en su enlace personal sin esperar a que el
-- entrenador lo revise, para que él pueda probar el flujo sin esperar. Lo
-- enciende y lo apaga él en Competiciones, junto a su enlace público.
--
-- LAS SALVAGUARDAS QUE VIVEN AQUÍ (las demás, en
-- lib/preparacion-carrera/motor/al-recibir.ts; legal: VALIDACION-DATOS.md §14):
--   · solo PETICIONES PÚBLICAS de ADULTOS (`18_o_mas` y `adulto`): 14-17
--     esperan al entrenador como siempre (la IA, solo con adultos, §6);
--   · solo si la persona VIO el aviso de que puede llegar sin revisar: su
--     casilla `informe_carrera` es la variante `pc-cond-auto-…` (la
--     primera capa que se enseña con el interruptor encendido, TEXTOS §1.1);
--   · solo con el formulario ENCENDIDO (la regla de la 49: activo, entrenador y
--     encargo vigente) y el interruptor nuevo puesto, al abrir Y al entregar
--     (si lo apaga mientras se genera, se queda en borrador para él);
--   · solo la PRIMERA versión de una petición que nadie ha tocado;
--   · un TOPE DIARIO por entrenador (`max_entregas_automaticas_dia`, 10; día
--     UTC), contado al ABRIR (también las que fallan: es el gasto) en un
--     contador propio que no baja si la persona borra su petición. Pasado,
--     espera al entrenador como hoy;
--   · lo aprobado es la versión tal cual (la comprueba
--     `private.informe_final_conforme`, la de la 34) y queda con D-7 en
--     `revisar`: nada sin revisar sale solo después.
--
-- QUÉ CAMBIA
--   1. Columnas (solo se añaden):
--      · `formularios_publicos.entregar_al_recibir` (false) y
--        `entregar_al_recibir_at` (cuándo lo cambió por última vez);
--      · `informes_carrera_versiones.automatica` (false): la abrió el sistema
--        al recibir (CHECK: sin autor, motivo `solicitud` y, si está aprobada,
--        `previa` sin quién);
--      · `informes_carrera_entregas.motivo` (null o `entrega_automatica`): EL
--        HISTORIAL dice que la entregó el sistema (`por` null) y por qué.
--   2. `private.informes_automaticas` (coach, día, cuenta): el contador del tope.
--   3. `private.informe_auto_motivo(informe)`: null si puede salir sola; si no,
--      por qué (no_existe · no_es_publica · apagado · menor · sin_aviso ·
--      ya_empezado · tope). La ÚNICA regla.
--   4. `public.informe_auto_abrir(secreto, informe)`: con la regla, abre la
--      versión 1 `generando`, `automatica`, sin autor, y cuenta una. Devuelve lo
--      que el motor necesita (la carrera y las respuestas) o el motivo.
--   5. `public.informe_auto_entregar(secreto, informe, n, final, hash)`: vuelve
--      a mirar el interruptor y la edad, aprueba (`previa`, sin quién, D-7 en
--      `revisar`), apunta la entrega «en su enlace» (`nexo`, `sin_proveedor`,
--      `por` null, motivo `entrega_automatica`) y la pasa a la fila.
--   6. `public.formulario_publico_entregar_al_recibir(activar)`: el entrenador,
--      con SU sesión, lee o cambia SU interruptor ({ entregar_al_recibir, hoy,
--      tope } o null si no tiene formulario).
--   7. `formulario_publico_del_entrenador` (la 51) da además
--      `entregar_al_recibir`, `automaticas_hoy` y `tope_automaticas`.
--   8. `informe_publico_formulario` (la 50) da además `entrega_automatica`:
--      la página enseña entonces la primera capa que lo dice.
--   9. `peticion_informe_ver` (la 41) da además, en `informe`, `sin_revisar`
--      (lo que tiene delante lo entregó el sistema) y `preparando` (se está
--      generando sola, o está a punto: los 10 minutos tras pedir).
--
-- Las dos RPC del servidor (4 y 5) se ejecutan con el cliente sin sesión, pero
-- SOLO con el secreto `preparar_carrera` (`assert_webhook_secret`): sin él,
-- nada. El entrenador no puede abrir ni entregar por aquí.
--
-- SOLO AÑADE, CREA Y REEMPLAZA (sin `drop` ni `delete`): vale por el MCP. Se
-- puede pegar dos veces. VA DESPUÉS DE LA 51 (20261202090000) y de la 44.
-- Copia idéntica: docs/entregables/aplicar-en-supabase/52-generar-al-recibir.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-generar-al-recibir.test.ts.
-- Con el código nuevo y la base vieja: el interruptor no sale (la función no
-- existe), Nexo no enseña la primera capa nueva y nada se entrega solo.
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): apagar
-- todos los interruptores (`update public.formularios_publicos set
-- entregar_al_recibir = false`) basta para pararlo; volver a pegar las
-- funciones de la 41, la 50 y la 51; las columnas pueden quedarse.
-- =============================================================================

begin;

-- ── 1. Las columnas ─────────────────────────────────────────────────────────

alter table public.formularios_publicos add column if not exists entregar_al_recibir boolean not null default false;
alter table public.formularios_publicos add column if not exists entregar_al_recibir_at timestamptz;
comment on column public.formularios_publicos.entregar_al_recibir is
  '(52) «Generar y entregar al recibir»: encendido, una petición pública de un ADULTO que vio el aviso se genera con la IA y se entrega en su enlace personal SIN revisión del entrenador (con el tope diario). Lo cambia él (formulario_publico_entregar_al_recibir). Apagado por defecto.';

alter table public.informes_carrera_versiones add column if not exists automatica boolean not null default false;
comment on column public.informes_carrera_versiones.automatica is
  '(52) La abrió el sistema al recibir la petición pública (informe_auto_abrir): sin autor, motivo solicitud y, si se aprobó, previa sin quién.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'informes_carrera_versiones_automatica') then
    alter table public.informes_carrera_versiones
      add constraint informes_carrera_versiones_automatica
      check (not automatica or (creada_por is null and motivo = 'solicitud'
                                and (aprobacion is null or (aprobacion = 'previa' and aprobada_por is null))));
  end if;
end $$;

alter table public.informes_carrera_entregas add column if not exists motivo text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'informes_carrera_entregas_motivo_forma') then
    alter table public.informes_carrera_entregas
      add constraint informes_carrera_entregas_motivo_forma check (motivo is null or motivo = 'entrega_automatica');
  end if;
end $$;
comment on column public.informes_carrera_entregas.motivo is
  '(52) null = la entrega de siempre; entrega_automatica = la hizo el sistema con el interruptor del entrenador encendido (por = null).';

-- ── 2. El tope diario ───────────────────────────────────────────────────────

insert into private.informes_parametros (clave, valor, que) values
  ('max_entregas_automaticas_dia', 10, '(52) Versiones que el sistema genera al recibir (con IA) por entrenador y día UTC. Pasado, la petición espera al entrenador.')
on conflict (clave) do nothing;

create table if not exists private.informes_automaticas (
  coach_id uuid not null,
  dia date not null,
  cuenta integer not null default 0 check (cuenta >= 0),
  primary key (coach_id, dia)
);
alter table private.informes_automaticas enable row level security;
revoke all on private.informes_automaticas from public, anon, authenticated;

create or replace function private.informe_automaticas_hoy(p_coach uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select a.cuenta from private.informes_automaticas a
                    where a.coach_id = p_coach and a.dia = (now() at time zone 'utc')::date), 0);
$$;
revoke all on function private.informe_automaticas_hoy(uuid) from public, anon, authenticated;

create or replace function private.informe_tope_automaticas()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.informes_parametro('max_entregas_automaticas_dia'), 10)::integer;
$$;
revoke all on function private.informe_tope_automaticas() from public, anon, authenticated;

-- ── 3. La regla ─────────────────────────────────────────────────────────────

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
  if not found or not v_f.entregar_al_recibir or private.formulario_publico_coach(v_f.slug) is distinct from v_i.coach_id then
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
  '(52) ¿Puede este expediente generarse y entregarse solo? null = sí; si no, por qué: no_existe · no_es_publica · apagado · menor · sin_aviso · ya_empezado · tope. La única regla.';
revoke all on function private.informe_auto_motivo(uuid) from public, anon, authenticated;

-- ── 4. Abrir (servidor, secreto) ────────────────────────────────────────────

create or replace function public.informe_auto_abrir(p_secreto text, p_informe_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid;
  v_motivo text;
  v_i public.informes_carrera%rowtype;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  select i.coach_id into v_coach from public.informes_carrera i where i.id = p_informe_id;
  if v_coach is null then
    return jsonb_build_object('resultado', 'no_existe');
  end if;
  -- Una a una por entrenador: dos peticiones a la vez no se saltan el tope.
  perform 1 from public.formularios_publicos f where f.coach_id = v_coach for update;
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  v_motivo := private.informe_auto_motivo(p_informe_id);
  if v_motivo is not null then
    return jsonb_build_object('resultado', v_motivo);
  end if;

  insert into private.informes_automaticas as a (coach_id, dia, cuenta)
  values (v_coach, (now() at time zone 'utc')::date, 1)
  on conflict (coach_id, dia) do update set cuenta = a.cuenta + 1;

  insert into public.informes_carrera_versiones (informe_id, n, basada_en, motivo, estado, creada_por, automatica)
  values (p_informe_id, 1, null, 'solicitud', 'generando', null, true);
  update public.informes_carrera i set version_borrador = 1 where i.id = p_informe_id;

  return jsonb_build_object(
    'resultado', 'ok',
    'n', 1,
    'catalogo_id', v_i.catalogo_id,
    'respuestas', coalesce(v_i.solicitud, v_i.entradas -> 'respuestas', '{}'::jsonb),
    'adulto', true);
end $$;
comment on function public.informe_auto_abrir(text, uuid) is
  '(52) Servidor de la app del entrenador, secreto preparar_carrera: si la regla (private.informe_auto_motivo) lo deja, abre la versión 1 automática y cuenta una para el tope. { resultado: ok, n, catalogo_id, respuestas, adulto } o { resultado: <motivo> }.';
revoke all on function public.informe_auto_abrir(text, uuid) from public;
grant execute on function public.informe_auto_abrir(text, uuid) to anon, authenticated, service_role;

-- ── 5. Aprobar y entregar (servidor, secreto) ───────────────────────────────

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
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  select i.coach_id into v_coach from public.informes_carrera i where i.id = p_informe_id;
  if v_coach is null then
    return jsonb_build_object('resultado', 'no_existe');
  end if;
  perform 1 from public.formularios_publicos f where f.coach_id = v_coach for update;
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  select * into v from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.n = p_n for update;
  -- La que abrió el sistema, guardada y sin que nadie la haya tomado.
  if not found or not v.automatica or v.estado <> 'borrador' or v_i.version_borrador is distinct from p_n
     or v_i.rechazado_at is not null then
    return jsonb_build_object('resultado', 'no_toca');
  end if;
  -- Lo que puede cambiar mientras se genera: el interruptor, el formulario y la edad.
  select * into v_f from public.formularios_publicos f where f.coach_id = v_i.coach_id;
  if not found or not v_f.entregar_al_recibir or private.formulario_publico_coach(v_f.slug) is distinct from v_i.coach_id then
    return jsonb_build_object('resultado', 'apagado');
  end if;
  if v_i.adulto is not true
     or not exists (select 1 from public.peticiones_informe pi where pi.id = v_i.peticion_id and pi.tramo_edad = '18_o_mas') then
    return jsonb_build_object('resultado', 'menor');
  end if;

  -- Lo aprobado es la versión tal cual (sin enmiendas: `informe_final_conforme`), con D-7 en `revisar`.
  perform private.informe_aplicar_aprobacion(p_informe_id, p_n, p_final, p_hash, 'previa', null, 'revisar', 'informe_auto_entregar');
  insert into public.informes_carrera_entregas (informe_id, version_n, canal, por, resultado, motivo)
  values (p_informe_id, p_n, 'nexo', null, 'sin_proveedor', 'entrega_automatica');
  perform private.informe_copiar_a_la_fila(p_informe_id, p_n);
  return jsonb_build_object('resultado', 'ok');
end $$;
comment on function public.informe_auto_entregar(text, uuid, integer, jsonb, text) is
  '(52) Servidor de la app del entrenador, secreto preparar_carrera: aprueba (previa, sin quién, D-7 revisar) y entrega en su enlace (nexo, sin_proveedor, motivo entrega_automatica) la versión automática n, si el interruptor sigue encendido y es adulto. { resultado: ok | no_existe | no_toca | apagado | menor }.';
revoke all on function public.informe_auto_entregar(text, uuid, integer, jsonb, text) from public;
grant execute on function public.informe_auto_entregar(text, uuid, integer, jsonb, text) to anon, authenticated, service_role;

-- ── 6. El interruptor del entrenador (su sesión) ────────────────────────────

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
    update public.formularios_publicos f
       set entregar_al_recibir = p_activar,
           entregar_al_recibir_at = case when f.entregar_al_recibir is distinct from p_activar then now() else f.entregar_al_recibir_at end
     where f.coach_id = v_uid
    returning * into v_f;
  else
    select * into v_f from public.formularios_publicos f where f.coach_id = v_uid;
  end if;
  if v_f.coach_id is null then
    return null;
  end if;
  return jsonb_build_object(
    'entregar_al_recibir', v_f.entregar_al_recibir,
    'hoy', private.informe_automaticas_hoy(v_uid),
    'tope', private.informe_tope_automaticas());
end $$;
comment on function public.formulario_publico_entregar_al_recibir(boolean) is
  '(52) El entrenador, con SU sesión: lee (null) o cambia SU interruptor «Generar y entregar al recibir». { entregar_al_recibir, hoy, tope } o null si no tiene formulario.';
revoke all on function public.formulario_publico_entregar_al_recibir(boolean) from public, anon;
grant execute on function public.formulario_publico_entregar_al_recibir(boolean) to authenticated;

-- ── 7. Su formulario, con el interruptor (la 51 + «(52)») ───────────────────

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
           -- (52)
           'entregar_al_recibir', f.entregar_al_recibir,
           'automaticas_hoy', private.informe_automaticas_hoy(f.coach_id),
           'tope_automaticas', private.informe_tope_automaticas()
         )
    into v
    from public.formularios_publicos f
   where f.coach_id = v_coach;
  return v;
end $$;
comment on function public.formulario_publico_del_entrenador(uuid) is
  '(49, 51, 52) La dirección del formulario público de un entrenador, si está encendido, el nombre con el que firma y su «Generar y entregar al recibir» con la cuenta de hoy y el tope ({ slug, encendido, nombre, entregar_al_recibir, automaticas_hoy, tope_automaticas } o null). Con sesión, solo la suya.';
revoke all on function public.formulario_publico_del_entrenador(uuid) from public, anon;
grant execute on function public.formulario_publico_del_entrenador(uuid) to authenticated, service_role;

-- ── 8. La página del formulario (la 50 + «(52)») ────────────────────────────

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
    -- (52) La página enseña entonces la primera capa que dice que puede llegar sin revisar.
    'entrega_automatica', coalesce((select f.entregar_al_recibir from public.formularios_publicos f where f.coach_id = v_coach), false));
end $$;
comment on function public.informe_publico_formulario(text, text) is
  '(50, 52) Servidor de Nexo, secreto preparar_carrera: el formulario de esta dirección, { nombre, entrega_automatica } si está encendido y tiene nombre; si no, null (404). No devuelve el uuid.';
revoke all on function public.informe_publico_formulario(text, text) from public;
grant execute on function public.informe_publico_formulario(text, text) to anon, authenticated, service_role;

-- ── 9. El enlace personal (la 41 + «(52)») ──────────────────────────────────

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
                                          'rechazado_at', i.rechazado_at, 'rechazo_motivo', i.rechazo_motivo,
                                          -- (52) Lo que tiene delante lo entregó el sistema, sin revisar.
                                          'sin_revisar', i.estado = 'listo' and exists (
                                              select 1 from public.informes_carrera_versiones x
                                               where x.informe_id = i.id and x.n = i.version and x.automatica and x.estado = 'entregada'),
                                          -- (52) Se está generando sola (o va a empezar: los 10 minutos tras pedir).
                                          'preparando', i.estado <> 'listo' and i.rechazado_at is null and (
                                              exists (select 1 from public.informes_carrera_versiones x
                                                       where x.informe_id = i.id and x.automatica and x.estado = 'generando'
                                                         and x.creada_at > now() - interval '15 minutes')
                                              or (i.solicitado_at > now() - interval '10 minutes'
                                                  and private.informe_auto_motivo(i.id) is null)))
                  from public.informes_carrera i where i.peticion_id = v_p.id));
end $$;
revoke all on function public.peticion_informe_ver(text, text) from public;
grant execute on function public.peticion_informe_ver(text, text) to anon, authenticated, service_role;

commit;
