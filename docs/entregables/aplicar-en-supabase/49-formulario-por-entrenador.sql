-- =============================================================================
-- 49 · PREPARAR CARRERA — EL FORMULARIO PÚBLICO, POR ENTRENADOR (1-dic-2026).
--
-- LA DECISIÓN DEL DUEÑO: fuera las dos variables de Vercel de Nexo
-- (el interruptor del servidor y el uuid del entrenador que recibía todo). El
-- entrenador sale de la DIRECCIÓN: `/preparar/<entrenador>/<carrera>`, con
-- `<entrenador>` una dirección corta y pública («borja»), nunca el uuid. El
-- único interruptor es el de la base, y ahora es DE CADA ENTRENADOR.
--
-- QUÉ CAMBIA
--   1. `public.formularios_publicos`: una fila por entrenador con su dirección
--      (`slug`: minúsculas, cifras y guiones, 3–40, sin guion al principio ni
--      al final, ÚNICA, y ninguna de las rutas fijas de `/preparar/`) y su
--      interruptor (`activo`, apagado por defecto). Nadie con sesión la
--      escribe: la enciende o la cambia el DUEÑO en el SQL Editor:
--        update public.formularios_publicos set activo = true where slug = 'borja';
--      La de Borja nace aquí con `borja` y el interruptor como estaba el global.
--   2. `private.formulario_publico_coach(slug)`: el uuid del entrenador SOLO si
--      la dirección existe, está encendida, es entrenador y tiene aceptado el
--      encargo vigente (art. 28, la 39). Si no, null. Es la única regla.
--   3. `public.informe_publico_entrenador(secreto, slug)`: ¿está encendida?
--      Para que la página de Nexo dé 404 si no (sin decir el uuid).
--   4. `public.informe_publico_pedir(…, p_entrenador_slug text, …)`: la de la
--      41 con el entrenador RESUELTO EN LA BASE desde la dirección (apagada o
--      desconocida → `apagado`, antes de contar nada). El resto, igual: el
--      secreto, la edad, los topes en cascada, las casillas, el expediente.
--      La de la 41, con `p_entrenador uuid`, queda RETIRADA (`retirada`, no
--      toca nada): nadie puede ya elegir el entrenador por uuid.
--   5. `public.formulario_publico_del_entrenador(coach)`: su dirección y si
--      está encendida, para la app del entrenador (el enlace de la guía y del
--      correo) y el script de la guía (clave de servicio). Con sesión, solo la
--      suya.
--   6. `formulario_publico_activo` (el global de la 24) ya no lo lee nadie: su
--      descripción lo dice.
--
-- SOLO CREA, AÑADE Y REEMPLAZA (sin `drop` ni `delete`): vale
-- por el MCP. Se puede pegar dos veces. VA DESPUÉS DE LA 41 (20261130100000;
-- usa `private.encargo_aceptado` de la 39). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/49-formulario-por-entrenador.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-formulario-por-entrenador.test.ts.
-- Con el Nexo viejo y la base nueva, pedir responde `retirada` (error genérico
-- en pantalla); con el Nexo nuevo y la base vieja, la página da 404.
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): volver
-- a pegar `informe_publico_pedir` de la 41; quitar la tabla, las tres funciones
-- nuevas y la de dos argumentos.
-- =============================================================================

begin;

-- ── 1. La dirección y el interruptor de cada entrenador ─────────────────────

create table if not exists public.formularios_publicos (
  coach_id uuid primary key references public.profiles(id) on delete cascade,
  slug text not null,
  activo boolean not null default false,
  creado_at timestamptz not null default now(),
  constraint formularios_publicos_slug_unico unique (slug),
  constraint formularios_publicos_slug_forma check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  -- Las rutas fijas de Nexo debajo de `/preparar/` (y la de la guía, ya en los correos).
  constraint formularios_publicos_slug_libre check (slug not in ('mis-datos', 'informe', 'baja', 'borrado', 'condiciones', 'guia'))
);

comment on table public.formularios_publicos is
  '(49) El formulario público de «Preparar carrera» de cada entrenador: su dirección corta en Nexo (/preparar/<slug>/<carrera>) y su interruptor (activo). Nadie con sesión la escribe: la cambia el dueño en el SQL Editor. Se lee con formulario_publico_del_entrenador.';
comment on column public.formularios_publicos.slug is
  'La dirección pública: minúsculas, cifras y guiones (3–40, sin guion al principio ni al final), única y sin las rutas fijas de /preparar/. Cambiarla rompe los enlaces ya repartidos.';
comment on column public.formularios_publicos.activo is
  'El interruptor del formulario de ESTE entrenador. false = la página da 404 y pedir responde apagado. Encenderlo exige el visto bueno legal (CHECKLIST.md).';

alter table public.formularios_publicos enable row level security;
revoke all on public.formularios_publicos from public, anon, authenticated;
grant all on public.formularios_publicos to service_role;

-- La de Borja, con el interruptor como estaba el global (si su perfil existe).
insert into public.formularios_publicos (coach_id, slug, activo)
select pr.id, 'borja', coalesce(private.informes_parametro('formulario_publico_activo'), 0) = 1
  from public.profiles pr
 where pr.id = '9388b85d-83e4-49c9-8627-af64c789cb37'
on conflict (coach_id) do nothing;

update private.informes_parametros
   set que = 'RETIRADO (49, 1-dic-2026): ya no lo lee nadie. El interruptor es de cada entrenador: public.formularios_publicos.activo.'
 where clave = 'formulario_publico_activo';

-- ── 2. La regla: ¿quién recibe en esta dirección? ───────────────────────────

create or replace function private.formulario_publico_coach(p_slug text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select f.coach_id
    from public.formularios_publicos f
    join public.profiles pr on pr.id = f.coach_id and pr.role in ('coach', 'admin')
   where f.slug = p_slug and f.activo and private.encargo_aceptado(f.coach_id);
$$;
comment on function private.formulario_publico_coach(text) is
  '(49) El entrenador de una dirección del formulario público SOLO si está encendida, es entrenador y tiene aceptado el encargo vigente (art. 28); si no, null. La única regla del interruptor.';
revoke all on function private.formulario_publico_coach(text) from public, anon, authenticated;

-- ── 3. ¿Está encendida? (la página de Nexo) ─────────────────────────────────

create or replace function public.informe_publico_entrenador(p_secreto text, p_entrenador text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  return private.formulario_publico_coach(p_entrenador) is not null;
end $$;
comment on function public.informe_publico_entrenador(text, text) is
  '(49) Servidor de Nexo, secreto preparar_carrera: ¿está encendido el formulario público en esta dirección? false = 404. No devuelve el uuid.';
revoke all on function public.informe_publico_entrenador(text, text) from public;
grant execute on function public.informe_publico_entrenador(text, text) to anon, authenticated, service_role;

-- ── 4. PEDIR, con el entrenador resuelto en la base ─────────────────────────

-- Devuelve { resultado, … }: ok (+ peticion_id, informe_id, ficha) · apagado ·
-- menor_de_14 · demasiadas · email_no_valido · carrera_no_disponible ·
-- sin_consentimiento · datos_no_validos. Igual que la 41 salvo lo marcado «(49)».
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

  -- «Avisos de Nexo»: APARTE, en la lista comercial, sin verificar.
  if v_comercial is not null then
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
  '(49) El formulario público de «Preparar carrera» POR ENTRENADOR (servidor, secreto preparar_carrera): el entrenador sale de la dirección (p_entrenador_slug) y lo resuelve la base (private.formulario_publico_coach: encendida, entrenador y encargo vigente; si no, apagado). Lo demás, la 41: topes en cascada, edad, casillas, la petición en firme, el expediente («Solicitado») y la ficha del enlace personal.';

revoke all on function public.informe_publico_pedir(text, text, text, uuid, text, boolean, jsonb, jsonb, text, boolean) from public;
grant execute on function public.informe_publico_pedir(text, text, text, uuid, text, boolean, jsonb, jsonb, text, boolean) to anon, authenticated, service_role;

-- La de la 41 (el entrenador por uuid), RETIRADA.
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
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  return jsonb_build_object('resultado', 'retirada');
end $$;
comment on function public.informe_publico_pedir(text, text, uuid, uuid, text, boolean, jsonb, jsonb, text, boolean) is
  'RETIRADA el 1-dic-2026 (49): el entrenador ya no se elige por uuid; responde «retirada» y no toca nada. La de ahora lleva p_entrenador_slug.';

-- ── 5. Su dirección, para la app del entrenador y el script de la guía ──────

-- { slug, encendido } o null si no tiene. Con sesión, solo la suya (p_coach
-- null = la suya); con la clave de servicio, la de cualquiera.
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
  select jsonb_build_object('slug', f.slug, 'encendido', private.formulario_publico_coach(f.slug) is not null)
    into v
    from public.formularios_publicos f
   where f.coach_id = v_coach;
  return v;
end $$;
comment on function public.formulario_publico_del_entrenador(uuid) is
  '(49) La dirección del formulario público de un entrenador y si está encendido ({ slug, encendido } o null). Con sesión, solo la suya.';
revoke all on function public.formulario_publico_del_entrenador(uuid) from public, anon;
grant execute on function public.formulario_publico_del_entrenador(uuid) to authenticated, service_role;

commit;
