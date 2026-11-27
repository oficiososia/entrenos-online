-- =============================================================================
-- 20261127100000 · PREPARAR CARRERA — el catálogo común de carreras, la
-- petición pública sin cuenta, la lista comercial aparte, los informes y su
-- regeneración a D-7 (27-nov-2026).
--
-- SIN APLICAR. SOLO CREA (ni un borrado de objetos ni de filas): vale por el
-- MCP de Supabase. Se puede pegar dos veces. Lo que AMPLÍA los CHECK de
-- `consentimientos` y las funciones que BORRAN filas van aparte, en
-- 20261127110000_preparar_carrera_a_mano.sql (la pega el dueño en el SQL
-- Editor). Copias idénticas: docs/entregables/aplicar-en-supabase/24-… y 25-….
-- Diseño: docs/specs/preparar-carrera/DISENO.md. Legal (borradores):
-- docs/legal/preparar-carrera/ (REGISTRO, EIPD, TEXTOS, CHECKLIST).
-- Probada en PGlite: lib/preparacion-carrera/migracion-preparar-carrera.test.ts.
--
-- QUÉ CREA
--   1. `carreras_catalogo` (+ `carreras.catalogo_id`, opcional): UN catálogo
--      común y público, una fila por carrera y EDICIÓN, con recorrido por
--      tramo, avituallamientos, cortes, normativa, clima típico y la URL de
--      cada dato (`fuentes`). Lo lee cualquiera (también `anon`, solo lo
--      `visible`); lo escriben el entrenador/administrador y `service_role`
--      (scripts/importar-catalogo-carreras.ts); nadie lo borra con sesión. Las
--      `carreras` de cada entrenador APUNTAN aquí: no hay otra carrera.
--   2. Piezas comunes en `private`: huellas sha256, fichas secretas (solo se
--      guarda su huella), el LÍMITE DE PETICIONES en la base (por huella de
--      IP, por huella de correo, por atleta y global por hora y por día: vale
--      entre instancias) y los parámetros, con el INTERRUPTOR del formulario
--      APAGADO (`formulario_publico_activo = 0`) hasta el visto bueno legal.
--   3. `peticiones_informe`: la petición pública, SIN CUENTA y SIN CONFIRMAR
--      hasta pulsar el enlace (doble confirmación; ficha de un solo uso, 72 h):
--      correo, carrera, tramo de edad (menos de 14 no se guarda), si quiere la
--      D-7 y respuestas en TRAMOS (sin peso, sin historial digestivo, sin
--      salud, sin texto libre). Lleva la huella del ENLACE PERSONAL (ver,
--      descargar, quitar la D-7, borrar).
--   4. `destinatarios_comerciales` (la lista comercial del entrenador, LSSI
--      art. 21), APARTE de la petición: solo correo y carrera, de quien marcó
--      la casilla con 18 o más y confirmó; ficha de baja en un toque. Y la
--      LISTA DE EXCLUSIÓN (`private.exclusiones_comerciales`, huella del
--      correo) y el REGISTRO DE ENVÍOS (`private.preparar_envios`).
--   5. `consentimientos` (el único sitio de la prueba) gana `peticion_id`,
--      `destinatario_id` y `confirmado_en`: la prueba es POR PETICIÓN, no por
--      atleta; sobrevive, BLOQUEADA, al borrado de la petición o de la entrada
--      de la lista (disparadores) y la quita `consentimientos_purgar` a los 3 años.
--   6. `informes_carrera`: de un atleta O de una petición; entradas, entradas
--      PARA LA IA (aparte y ya sin identidad: la base rechaza correo, nombre,
--      peso, IP e identificadores), cifras (hidratos en g/h; bandas
--      baja/moderada/alta de hidratación y sodio), secciones (la prosa), estado,
--      versión y la regeneración de D-7 (`clima_origen`, `regenerar_at`,
--      `cambios`). Lee: el atleta los suyos y su entrenador los de sus atletas.
--   7-8. Las RPC. Servidor (secreto `preparar_carrera`):
--      `informe_publico_solicitar`, `informe_publico_confirmar`,
--      `peticion_informe_nueva_ficha`, `peticion_informe_ver`,
--      `peticion_informe_sin_d7`, `preparar_carrera_registrar_envio`,
--      `informe_carrera_guardar`, `informes_carrera_para_regenerar`,
--      `informe_carrera_marcar_notificado`. Atleta (su sesión):
--      `informe_carrera_pedir`.
--
-- RLS: `anon` no tiene NINGÚN permiso sobre las tablas nuevas salvo leer el
-- catálogo. El entrenador LEE sus peticiones confirmadas y su lista comercial
-- (columnas sin fichas ni respuestas), y los informes de sus atletas. Nadie
-- escribe con sesión salvo el catálogo (entrenador) y `informe_carrera_pedir`.
--
-- DESPUÉS DE APLICARLA, el dueño registra el secreto (el MISMO valor que la
-- variable PREPARAR_CARRERA_DB_SECRET del servidor que llame a estas RPC):
--   select private.set_webhook_secret('preparar_carrera', '<el secreto, 24+ caracteres>');
--
-- NECESITA (ya en producción): `carreras`, `athletes`, `profiles`,
-- `consentimientos` (20261110100000), `fn_mis_atletas_ids`,
-- `fn_mis_atletas_gestionados_ids`, `fn_mis_carreras`, `fn_is_coach_or_admin`,
-- `private.assert_webhook_secret`, `public.set_updated_at`.
--
-- SIN LA SEGUNDA (…_a_mano): todo esto existe, pero pedir un informe público
-- falla al guardar la casilla (el CHECK de tipos aún no la admite) y se
-- deshace entero: no queda ni el correo. El formulario está apagado igual.
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): quitar
-- las RPC de esta cabecera, las funciones `private.preparar_*` e
-- `private.informes_*`, los dos disparadores `trg_consentimientos_al_borrar_*`
-- y sus funciones, las columnas nuevas de `consentimientos`, las tablas
-- `informes_carrera`, `destinatarios_comerciales`, `peticiones_informe` y las
-- cuatro de `private`, la columna `carreras.catalogo_id` y `carreras_catalogo`.
-- =============================================================================

begin;

create schema if not exists private;

-- ── 1. El catálogo común ─────────────────────────────────────────────────────

create table if not exists public.carreras_catalogo (
  id uuid primary key default gen_random_uuid(),
  -- La carrera, estable entre ediciones («im-austria», «maraton-sevilla»):
  -- la clave del importador (lib/preparacion-carrera/catalogo-desde-json.ts).
  clave text not null
    check (char_length(clave) <= 80 and clave ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- El año de la edición. Una fila por (clave, edicion): la fecha, el
  -- recorrido y los cortes cambian de un año a otro, y la carrera de un
  -- entrenador es de UNA edición.
  edicion smallint not null check (edicion between 2000 and 2100),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 200),
  organizador text check (organizador is null or char_length(organizador) <= 160),
  -- Mismo vocabulario cerrado que `carreras.deporte` / `.distancia`
  -- (lib/periodization/vocabulario-modalidad.ts).
  deporte text not null check (deporte in ('triathlon', 'run', 'bike', 'swim', 'duathlon', 'other')),
  distancia text check (distancia is null or distancia in
    ('sprint', 'olympic', '70.3', 'ironman', 'half_marathon', 'marathon', '5k', '10k', 'ultra', 'custom')),
  -- Tal y como la anuncia la organización («larga», «Challenge 100»).
  distancia_oficial text check (distancia_oficial is null or char_length(distancia_oficial) <= 120),
  fecha date,
  -- La de la edición anterior, si consta (orienta cuando la nueva no está).
  fecha_anterior date,
  -- Lo seguro que es la fecha, con el vocabulario de los ficheros de datos
  -- (docs/specs/preparar-carrera/datos/LEEME.md).
  fecha_estado text not null default 'pendiente_anuncio' check (fecha_estado in (
    'confirmada_oficial', 'confirmada_fuente_institucional', 'confirmada_nota_patrocinador',
    'confirmada_fuente_prensa', 'confirmada_agregador', 'pendiente_anuncio')),
  ciudad text check (ciudad is null or char_length(ciudad) <= 120),
  provincia text check (provincia is null or char_length(provincia) <= 120),
  comunidad text check (comunidad is null or char_length(comunidad) <= 120),
  pais text not null default 'España' check (char_length(pais) between 1 and 80),
  region text check (region is null or region in ('espana', 'europa', 'mundo')),
  -- Dónde se corre: la previsión de D-7 la necesita. null = aún sin situar.
  lat double precision check (lat is null or lat between -90 and 90),
  lon double precision check (lon is null or lon between -180 and 180),
  -- Hora local de la salida (la primera oleada). Si la organización da algo
  -- más complejo, va en `notas`.
  hora_salida text check (hora_salida is null or hora_salida ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  web_oficial text check (web_oficial is null or (char_length(web_oficial) <= 500 and web_oficial ~ '^https?://[^[:space:]]+$')),
  guia_atleta_url text check (guia_atleta_url is null or (char_length(guia_atleta_url) <= 500 and guia_atleta_url ~ '^https?://[^[:space:]]+$')),
  descripcion text check (descripcion is null or char_length(descripcion) <= 4000),
  -- Por disciplina: { "natacion": {...}, "bici": {...}, "carrera": {...} }
  -- con distancia, desnivel, perfil, vueltas, agua, neopreno, drafting y el
  -- texto oficial. Forma: `Recorrido` en lib/preparacion-carrera/modelo.ts.
  recorrido jsonb not null default '{}'::jsonb
    check (jsonb_typeof(recorrido) = 'object' and octet_length(recorrido::text) <= 32768),
  -- { "puntos": [{ "disciplina", "km", "da": [...] }], "productos": {...},
  --   "textos_oficiales": [...], "nota" }.
  avituallamientos jsonb
    check (avituallamientos is null or (jsonb_typeof(avituallamientos) = 'object' and octet_length(avituallamientos::text) <= 32768)),
  -- { "resumen", "textos_oficiales": [...], "url", "nota" }.
  cortes jsonb
    check (cortes is null or (jsonb_typeof(cortes) = 'object' and octet_length(cortes::text) <= 32768)),
  -- La normativa: el reglamento de ESTA carrera y el general que la rige,
  -- con su texto (o un extracto) y un resumen.
  normativa_url text check (normativa_url is null or (char_length(normativa_url) <= 500 and normativa_url ~ '^https?://[^[:space:]]+$')),
  normativa_general_url text check (normativa_general_url is null or (char_length(normativa_general_url) <= 500 and normativa_general_url ~ '^https?://[^[:space:]]+$')),
  normativa_texto text check (normativa_texto is null or char_length(normativa_texto) <= 60000),
  normativa_resumen text check (normativa_resumen is null or char_length(normativa_resumen) <= 4000),
  -- { "mes", "aire_max_c", "aire_min_c", "aire_medio_c", "agua_c",
  --   "viento_kmh", "humedad_pct", "nota" }: lo TÍPICO del mes en la sede.
  clima_tipico jsonb
    check (clima_tipico is null or (jsonb_typeof(clima_tipico) = 'object' and octet_length(clima_tipico::text) <= 4096)),
  participantes_aprox integer check (participantes_aprox is null or participantes_aprox > 0),
  inscripcion_estado text check (inscripcion_estado is null or char_length(inscripcion_estado) <= 120),
  sello text check (sello is null or char_length(sello) <= 300),
  notas text[] not null default '{}' check (cardinality(notas) <= 30),
  -- Lo que trae la fuente y no tiene columna (nota de medidas, web local…).
  extra jsonb not null default '{}'::jsonb
    check (jsonb_typeof(extra) = 'object' and octet_length(extra::text) <= 16384),
  -- La URL de cada dato: { "<campo o ruta.con.puntos>": "https://…" }.
  -- Lo que no tiene fuente no se afirma (regla de los ficheros de datos).
  fuentes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(fuentes) = 'object' and octet_length(fuentes::text) <= 16384),
  origen text not null default 'manual' check (origen in ('importacion', 'manual')),
  origen_detalle text check (origen_detalle is null or char_length(origen_detalle) <= 200),
  -- false = no sale en el catálogo público (dato dudoso, carrera cancelada).
  visible boolean not null default true,
  -- Cuándo una persona comprobó los datos contra sus fuentes. null = solo importado.
  verificado_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  constraint carreras_catalogo_clave_edicion unique (clave, edicion)
);

comment on table public.carreras_catalogo is
  'El CATÁLOGO COMÚN y público de carreras: una fila por carrera y edición, con recorrido, avituallamientos, cortes, normativa, clima típico y la URL de cada dato (fuentes). Las carreras del calendario de cada entrenador apuntan aquí (carreras.catalogo_id). Forma de los jsonb: lib/preparacion-carrera/modelo.ts. Lo llena scripts/importar-catalogo-carreras.ts.';

create index if not exists carreras_catalogo_fecha_idx on public.carreras_catalogo (fecha) where visible;
create index if not exists carreras_catalogo_deporte_idx on public.carreras_catalogo (deporte, distancia, fecha) where visible;

create or replace trigger trg_carreras_catalogo_updated
  before update on public.carreras_catalogo
  for each row execute function public.set_updated_at();

alter table public.carreras_catalogo enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'carreras_catalogo'
                  and policyname = 'carreras_catalogo_leer') then
    create policy carreras_catalogo_leer on public.carreras_catalogo
      for select to anon, authenticated using (visible);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'carreras_catalogo'
                  and policyname = 'carreras_catalogo_leer_entrenador') then
    create policy carreras_catalogo_leer_entrenador on public.carreras_catalogo
      for select to authenticated using ((select public.fn_is_coach_or_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'carreras_catalogo'
                  and policyname = 'carreras_catalogo_alta_entrenador') then
    create policy carreras_catalogo_alta_entrenador on public.carreras_catalogo
      for insert to authenticated with check ((select public.fn_is_coach_or_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'carreras_catalogo'
                  and policyname = 'carreras_catalogo_cambio_entrenador') then
    create policy carreras_catalogo_cambio_entrenador on public.carreras_catalogo
      for update to authenticated
      using ((select public.fn_is_coach_or_admin()))
      with check ((select public.fn_is_coach_or_admin()));
  end if;
end $$;

revoke all on public.carreras_catalogo from public, anon, authenticated;
grant select on public.carreras_catalogo to anon, authenticated;
grant insert, update on public.carreras_catalogo to authenticated;
grant all on public.carreras_catalogo to service_role;

-- La carrera del calendario del entrenador apunta a su ficha del catálogo.
alter table public.carreras
  add column if not exists catalogo_id uuid references public.carreras_catalogo(id) on delete set null;
comment on column public.carreras.catalogo_id is
  'La ficha de esta carrera en el catálogo común (carreras_catalogo), si la tiene. La carrera del entrenador sigue siendo LA de su calendario (fecha, prioridad, quién va); el catálogo aporta recorrido, avituallamientos, cortes, normativa y clima.';
create index if not exists carreras_catalogo_id_idx on public.carreras (catalogo_id) where catalogo_id is not null;

-- ── 2. Las piezas comunes: huellas, fichas, contadores y parámetros ─────────

-- La huella (sha256 en hex) de un texto: correos, IP ya cifradas, fichas.
create or replace function private.preparar_huella(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex');
$$;
revoke all on function private.preparar_huella(text) from public, anon, authenticated;

-- Una ficha secreta nueva (244 bits al azar, 64 caracteres hex). La base solo
-- guarda su huella; la ficha en claro se devuelve UNA vez al servidor, que la
-- pone en el enlace del correo.
create or replace function private.preparar_ficha()
returns text
language sql
volatile
set search_path = ''
as $$
  select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
$$;
revoke all on function private.preparar_ficha() from public, anon, authenticated;

create table if not exists private.informes_peticiones (
  ambito text not null check (ambito in ('ip_hora', 'ip_dia', 'email_dia', 'global_hora', 'global_dia', 'atleta_dia')),
  -- La huella de la IP (que ya llega cifrada con HMAC), del correo o del
  -- atleta; 'todas' para los globales. Nunca la IP ni el correo en claro.
  clave text not null check (clave = 'todas' or clave ~ '^[0-9a-f]{64}$'),
  ventana timestamptz not null,
  cuenta integer not null default 0 check (cuenta >= 0),
  primary key (ambito, clave, ventana)
);
alter table private.informes_peticiones enable row level security;
revoke all on private.informes_peticiones from public, anon, authenticated;

create table if not exists private.informes_parametros (
  clave text primary key,
  valor numeric not null,
  que text not null
);
alter table private.informes_parametros enable row level security;
revoke all on private.informes_parametros from public, anon, authenticated;

-- Valores de partida (A CALIBRAR, CHECKLIST.md F-03/F-04). Para cambiar uno:
--   update private.informes_parametros set valor = 1 where clave = 'formulario_publico_activo';
insert into private.informes_parametros (clave, valor, que) values
  ('formulario_publico_activo', 0, '1 = el formulario público acepta peticiones. APAGADO (0) hasta el visto bueno legal (CHECKLIST.md).'),
  ('max_por_ip_hora', 5, 'Peticiones por huella de IP y hora.'),
  ('max_por_ip_dia', 10, 'Peticiones por huella de IP y día.'),
  ('max_por_email_dia', 3, 'Peticiones (y reenvíos de la confirmación) por correo y día.'),
  ('max_global_hora', 100, 'Peticiones de todo el formulario por hora (freno de emergencia).'),
  ('max_global_dia', 300, 'Informes nuevos de todo el formulario por día (tope de gasto, F-04).'),
  ('max_por_atleta_dia', 10, 'Informes pedidos desde Nexo por atleta y día.')
on conflict (clave) do nothing;

create or replace function private.informes_parametro(p_clave text)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select p.valor from private.informes_parametros p where p.clave = p_clave;
$$;
revoke all on function private.informes_parametro(text) from public, anon, authenticated;

-- Suma una petición en su ventana y dice si sigue dentro del límite. Cuenta
-- también las rechazadas (quien insiste no gana nada).
create or replace function private.informes_contar(p_ambito text, p_clave text, p_ventana interval)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cuenta integer;
  v_max numeric := private.informes_parametro(case p_ambito
    when 'ip_hora' then 'max_por_ip_hora' when 'ip_dia' then 'max_por_ip_dia'
    when 'email_dia' then 'max_por_email_dia' when 'global_hora' then 'max_global_hora'
    when 'global_dia' then 'max_global_dia' when 'atleta_dia' then 'max_por_atleta_dia' end);
begin
  insert into private.informes_peticiones as t (ambito, clave, ventana, cuenta)
  values (p_ambito, p_clave, date_bin(p_ventana, now(), timestamptz '2000-01-01 00:00:00+00'), 1)
  on conflict (ambito, clave, ventana) do update set cuenta = t.cuenta + 1
  returning t.cuenta into v_cuenta;
  return v_cuenta <= coalesce(v_max, 0);
end $$;
revoke all on function private.informes_contar(text, text, interval) from public, anon, authenticated;

-- Las RESPUESTAS del formulario (y de la petición desde Nexo): solo estas
-- claves y estos valores, en TRAMOS, NADA DE SALUD (ni peso, ni historial
-- digestivo, ni sexo, ni fecha de nacimiento, ni texto libre: REGISTRO.md
-- §2.1). Espejo de `VALORES_DE_RESPUESTA` de lib/preparacion-carrera/modelo.ts
-- (un test vigila que coinciden).
create or replace function private.informes_respuestas_validas(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_valores constant jsonb := '{"objetivo":["terminar","mejorar","competir"],"experiencia":["primera_vez","repite"],"volumen_semanal_h":["menos_de_3","3_a_6","6_a_10","mas_de_10"],"sesion_larga_min":["menos_de_60","60_a_120","120_a_180","mas_de_180"],"hidratos_entreno_g_h":["nunca","hasta_30","30_a_60","mas_de_60"],"marca_distancia":["5k","10k","media","maraton"]}';
  -- Los números enteros (espejo de `LIMITES_NUMERICOS_DE_RESPUESTA`): minutos del objetivo y segundos de la marca.
  v_limites constant jsonb := '{"tiempo_objetivo_min":[10,3000],"marca_s":[600,36000]}';
  k text;
  v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 2048 then
    return false;
  end if;
  for k, v in select e.key, e.value from jsonb_each(p) e loop
    if jsonb_typeof(v) = 'null' then
      continue;
    elsif v_limites ? k then
      if jsonb_typeof(v) <> 'number'
         or (v #>> '{}')::numeric not between (v_limites -> k ->> 0)::numeric and (v_limites -> k ->> 1)::numeric
         or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric) then
        return false;
      end if;
    elsif v_valores ? k then
      if jsonb_typeof(v) <> 'string' or not ((v_valores -> k) ? (v #>> '{}')) then
        return false;
      end if;
    else
      return false;
    end if;
  end loop;
  return true;
end $$;
revoke all on function private.informes_respuestas_validas(jsonb) from public, anon, authenticated;

-- ── 3. La petición pública (sin cuenta) ─────────────────────────────────────

create table if not exists public.peticiones_informe (
  id uuid primary key default gen_random_uuid(),
  -- El entrenador de la página pública donde se pidió.
  coach_id uuid not null references public.profiles(id) on delete cascade,
  email text not null check (
    char_length(email) between 3 and 254
    and email = lower(btrim(email))
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  catalogo_id uuid not null references public.carreras_catalogo(id) on delete cascade,
  -- La de la carrera al pedirlo: de ella sale el plazo (30 días después).
  fecha_carrera date not null,
  -- Solo el tramo que hace falta (menos de 14 no llega a guardarse; de 14 a
  -- 17, sin comunicaciones comerciales). Nunca la fecha de nacimiento.
  tramo_edad text not null check (tramo_edad in ('18_o_mas', '14_a_17')),
  -- La actualización de D-7 es parte del servicio pedido; se puede quitar.
  actualizar_d7 boolean not null default true,
  respuestas jsonb not null default '{}'::jsonb
    check (jsonb_typeof(respuestas) = 'object' and octet_length(respuestas::text) <= 2048),
  -- Doble confirmación: huella de la ficha de UN solo uso y su caducidad (72 h).
  confirmacion_hash text check (confirmacion_hash is null or confirmacion_hash ~ '^[0-9a-f]{64}$'),
  confirmacion_caduca_at timestamptz,
  confirmado_at timestamptz,
  -- La ficha del ENLACE PERSONAL (ver, descargar, quitar la D-7, borrar): solo
  -- su huella; cambia en cada correo del servicio.
  derechos_hash text check (derechos_hash is null or derechos_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint peticiones_informe_una_por_carrera unique (coach_id, email, catalogo_id),
  constraint peticiones_informe_confirmacion_completa
    check ((confirmacion_hash is null) = (confirmacion_caduca_at is null))
);

comment on table public.peticiones_informe is
  'Una petición de informe de «Preparar carrera» desde la página pública, SIN cuenta: correo, carrera, tramo de edad, respuestas en tramos (sin salud), la doble confirmación y la huella del enlace personal. Sus casillas van a consentimientos (peticion_id). Se escribe solo por RPC (anon sin permisos). Se borra a las 72 h sin confirmar, a los 30 días de la carrera o a los 12 meses (cron RGPD, preparar_carrera_purgar). Legal: docs/legal/preparar-carrera/.';

create unique index if not exists peticiones_informe_confirmacion_uq
  on public.peticiones_informe (confirmacion_hash) where confirmacion_hash is not null;
create unique index if not exists peticiones_informe_derechos_uq
  on public.peticiones_informe (derechos_hash) where derechos_hash is not null;
create index if not exists peticiones_informe_sin_confirmar_idx
  on public.peticiones_informe (created_at) where confirmado_at is null;
create index if not exists peticiones_informe_fecha_idx on public.peticiones_informe (fecha_carrera);

create or replace trigger trg_peticiones_informe_updated
  before update on public.peticiones_informe
  for each row execute function public.set_updated_at();

alter table public.peticiones_informe enable row level security;

-- El entrenador ve la lista de SUS peticiones confirmadas (correo, carrera,
-- fechas, actualización): REGISTRO.md actividad 11, «Destinatarios».
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'peticiones_informe'
                  and policyname = 'peticiones_informe_entrenador_select') then
    create policy peticiones_informe_entrenador_select on public.peticiones_informe
      for select to authenticated
      using (coach_id = (select auth.uid()) and confirmado_at is not null and (select public.fn_is_coach_or_admin()));
  end if;
end $$;

revoke all on public.peticiones_informe from public, anon, authenticated;
grant select (id, coach_id, email, catalogo_id, fecha_carrera, actualizar_d7, created_at, confirmado_at)
  on public.peticiones_informe to authenticated;
grant all on public.peticiones_informe to service_role;

-- ── 4. La lista comercial del entrenador (LSSI art. 21), aparte ─────────────

-- Solo quien marcó la casilla comercial, tiene 18 o más y CONFIRMÓ el correo.
-- No enlaza la petición (CHECKLIST.md C-06): solo correo y carrera elegida.
create table if not exists public.destinatarios_comerciales (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id) on delete cascade,
  email text not null check (
    char_length(email) between 3 and 254
    and email = lower(btrim(email))
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  carrera_nombre text check (carrera_nombre is null or char_length(carrera_nombre) <= 200),
  -- Cuándo marcó la casilla (o la renovó) y cuándo confirmó el correo: de
  -- `consentido_en` cuentan los 12 meses.
  consentido_en timestamptz not null,
  confirmado_en timestamptz not null,
  -- La ficha de la baja en un toque (en cada correo comercial): solo su huella.
  baja_hash text not null check (baja_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  constraint destinatarios_comerciales_unico unique (coach_id, email),
  constraint destinatarios_comerciales_baja_uq unique (baja_hash)
);

comment on table public.destinatarios_comerciales is
  'La lista de comunicaciones comerciales del entrenador (LSSI art. 21): correo y carrera elegida de quien marcó la casilla, tiene 18+ y confirmó el correo. Sin enlace a la petición. Baja en un toque (baja_hash) y lista de exclusión (private.exclusiones_comerciales). Se borra a los 12 meses de consentido_en o con la baja.';

create index if not exists destinatarios_comerciales_consentido_idx on public.destinatarios_comerciales (consentido_en);

alter table public.destinatarios_comerciales enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'destinatarios_comerciales'
                  and policyname = 'destinatarios_comerciales_entrenador_select') then
    create policy destinatarios_comerciales_entrenador_select on public.destinatarios_comerciales
      for select to authenticated
      using (coach_id = (select auth.uid()) and (select public.fn_is_coach_or_admin()));
  end if;
end $$;

revoke all on public.destinatarios_comerciales from public, anon, authenticated;
grant select (id, coach_id, email, carrera_nombre, consentido_en, confirmado_en, created_at)
  on public.destinatarios_comerciales to authenticated;
grant all on public.destinatarios_comerciales to service_role;

-- La LISTA DE EXCLUSIÓN: la huella del correo de quien se dio de baja. No
-- vuelve a la lista aunque pida otro informe, salvo que marque y confirme
-- OTRA VEZ después de la baja (CHECKLIST.md C-04).
create table if not exists private.exclusiones_comerciales (
  coach_id uuid not null,
  email_huella text not null check (email_huella ~ '^[0-9a-f]{64}$'),
  desde timestamptz not null default now(),
  primary key (coach_id, email_huella)
);
alter table private.exclusiones_comerciales enable row level security;
revoke all on private.exclusiones_comerciales from public, anon, authenticated;

-- EL REGISTRO DE ENVÍOS (CHECKLIST.md G-04): a quién (huella), qué tipo de
-- correo y cuándo, para poder demostrar consentimientos y bajas. Sin el
-- contenido. Se purga a los 3 años, con la prueba de los consentimientos.
create table if not exists private.preparar_envios (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null,
  email_huella text not null check (email_huella ~ '^[0-9a-f]{64}$'),
  tipo text not null check (tipo in ('confirmacion', 'informe', 'actualizacion_d7', 'enlace_personal', 'comercial')),
  peticion_id uuid,
  destinatario_id uuid,
  enviado_at timestamptz not null default now()
);
create index if not exists preparar_envios_enviado_idx on private.preparar_envios (enviado_at);
alter table private.preparar_envios enable row level security;
revoke all on private.preparar_envios from public, anon, authenticated;

-- ── 5. Las casillas, en LA tabla de consentimientos ─────────────────────────

-- Por PETICIÓN (no por atleta): tipo, versión, texto literal, cuándo se marcó
-- (`en`), cuándo se confirmó el correo (`confirmado_en`) y, si se retira, una
-- fila nueva con `otorgado = false`. Sin claves foráneas a propósito: al
-- borrarse la petición o el destinatario la fila queda BLOQUEADA 3 años como
-- prueba y la quita `consentimientos_purgar` (CHECKLIST.md A-06).
alter table public.consentimientos add column if not exists peticion_id uuid;
alter table public.consentimientos add column if not exists destinatario_id uuid;
alter table public.consentimientos add column if not exists confirmado_en timestamptz;
comment on column public.consentimientos.peticion_id is
  'La petición pública (peticiones_informe) en la que se marcó la casilla. Sin FK: al borrarse la petición la fila queda bloqueada como prueba 3 años.';
comment on column public.consentimientos.destinatario_id is
  'La entrada de la lista comercial (destinatarios_comerciales) que esta fila respalda. Sin FK, como peticion_id.';
comment on column public.consentimientos.confirmado_en is
  'Cuándo se confirmó el correo de la petición (doble confirmación). Solo en filas de una petición o de la lista comercial.';
create index if not exists consentimientos_peticion_idx
  on public.consentimientos (peticion_id, tipo, en desc) where peticion_id is not null and bloqueada_en is null;
create index if not exists consentimientos_destinatario_idx
  on public.consentimientos (destinatario_id, tipo, en desc) where destinatario_id is not null and bloqueada_en is null;

create or replace function public.fn_consentimientos_al_borrar_peticion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.consentimientos c set bloqueada_en = now()
   where c.peticion_id = old.id and c.bloqueada_en is null;
  return null;
end $$;
revoke all on function public.fn_consentimientos_al_borrar_peticion() from public, anon, authenticated;

create or replace trigger trg_consentimientos_al_borrar_peticion
  after delete on public.peticiones_informe
  for each row execute function public.fn_consentimientos_al_borrar_peticion();

create or replace function public.fn_consentimientos_al_borrar_destinatario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.consentimientos c set bloqueada_en = now()
   where c.destinatario_id = old.id and c.bloqueada_en is null;
  return null;
end $$;
revoke all on function public.fn_consentimientos_al_borrar_destinatario() from public, anon, authenticated;

create or replace trigger trg_consentimientos_al_borrar_destinatario
  after delete on public.destinatarios_comerciales
  for each row execute function public.fn_consentimientos_al_borrar_destinatario();

-- ── 6. Los informes ─────────────────────────────────────────────────────────

create table if not exists public.informes_carrera (
  id uuid primary key default gen_random_uuid(),
  -- El dueño: un atleta (Nexo) O una petición pública. Exactamente uno.
  athlete_id uuid references public.athletes(id) on delete cascade,
  peticion_id uuid references public.peticiones_informe(id) on delete cascade,
  -- La carrera: del catálogo y/o del calendario de su entrenador. Si se
  -- borran, el informe se queda (sus `entradas` llevan la foto de la carrera).
  catalogo_id uuid references public.carreras_catalogo(id) on delete set null,
  carrera_id uuid references public.carreras(id) on delete set null,
  fecha_carrera date,
  -- Sube en cada regeneración o petición nueva sobre el mismo informe.
  version integer not null default 1 check (version between 1 and 1000),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'listo', 'error')),
  -- Lo que se usó, entero (`EntradasDelInforme`).
  entradas jsonb not null default '{}'::jsonb
    check (jsonb_typeof(entradas) = 'object' and octet_length(entradas::text) <= 65536),
  -- LO ÚNICO QUE VE LA IA, ya minimizado (`EntradasParaLaIA`): ni nombre de la
  -- persona, ni correo, ni peso, ni IP, ni ningún identificador (REGISTRO.md
  -- §2.3). La base rechaza esas claves a cualquier profundidad (espejo de
  -- `CLAVES_PROHIBIDAS_PARA_LA_IA`; `nombre` NO está: es el de la carrera).
  entradas_ia jsonb check (entradas_ia is null or (
    jsonb_typeof(entradas_ia) = 'object' and octet_length(entradas_ia::text) <= 32768
    and not jsonb_path_exists(entradas_ia,
      'strict $.** ? (@.type() == "object" && (exists(@.email) || exists(@.nombre_pila) || exists(@.peso) || exists(@.peso_kg) || exists(@.body_weight_kg) || exists(@.ip) || exists(@.id) || exists(@.peticion_id) || exists(@.athlete_id) || exists(@.coach_id) || exists(@.informe_id)))'))),
  -- Los números (`CifrasDelInforme`): los pone el código, nunca la IA.
  cifras jsonb check (cifras is null or (jsonb_typeof(cifras) = 'object' and octet_length(cifras::text) <= 16384)),
  -- La prosa, por secciones (`SeccionDelInforme[]`).
  secciones jsonb check (secciones is null or (jsonb_typeof(secciones) = 'array' and octet_length(secciones::text) <= 65536)),
  -- Qué cambió en la última regeneración (para el aviso).
  cambios jsonb check (cambios is null or (jsonb_typeof(cambios) = 'object' and octet_length(cambios::text) <= 8192)),
  reglas_version text check (reglas_version is null or reglas_version ~ '^[a-z0-9.-]{1,40}$'),
  -- De dónde salió el tiempo: lo típico del mes o la previsión real.
  clima_origen text check (clima_origen is null or clima_origen in ('tipico', 'prevision')),
  -- Cuándo rehacerse con la previsión real (D-7). null = no toca.
  regenerar_at timestamptz,
  generado_at timestamptz,
  notificado_at timestamptz,
  modelo text check (modelo is null or char_length(modelo) <= 80),
  coste_usd numeric(10, 6) check (coste_usd is null or coste_usd >= 0),
  error_mensaje text check (error_mensaje is null or char_length(error_mensaje) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint informes_carrera_un_dueno check (num_nonnulls(athlete_id, peticion_id) = 1)
);

comment on table public.informes_carrera is
  'El informe de «Preparar carrera» de un atleta o de una petición pública: entradas (lo usado), entradas_ia (lo único que ve la IA, sin identidad), cifras (hidratos g/h, bandas baja/moderada/alta), secciones (prosa), estado, versión y la regeneración de D-7 (clima_origen, regenerar_at). Lee: el atleta los suyos y su entrenador los de sus atletas. Escribe: solo las RPC informe_*. Se borra 30 días después de la carrera. Forma: lib/preparacion-carrera/modelo.ts.';

-- UN informe vivo por dueño y carrera: pedirlo otra vez lo rehace.
create unique index if not exists informes_carrera_atleta_catalogo_uq
  on public.informes_carrera (athlete_id, catalogo_id) where athlete_id is not null and carrera_id is null;
create unique index if not exists informes_carrera_atleta_carrera_uq
  on public.informes_carrera (athlete_id, carrera_id) where athlete_id is not null and carrera_id is not null;
create unique index if not exists informes_carrera_peticion_uq
  on public.informes_carrera (peticion_id) where peticion_id is not null;
create index if not exists informes_carrera_regenerar_idx
  on public.informes_carrera (regenerar_at) where regenerar_at is not null and clima_origen = 'tipico';
create index if not exists informes_carrera_fecha_idx on public.informes_carrera (fecha_carrera);

create or replace trigger trg_informes_carrera_updated
  before update on public.informes_carrera
  for each row execute function public.set_updated_at();

alter table public.informes_carrera enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informes_carrera'
                  and policyname = 'informes_carrera_atleta_select') then
    create policy informes_carrera_atleta_select on public.informes_carrera
      for select to authenticated
      using (athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informes_carrera'
                  and policyname = 'informes_carrera_coach_select') then
    create policy informes_carrera_coach_select on public.informes_carrera
      for select to authenticated
      using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));
  end if;
end $$;

revoke all on public.informes_carrera from public, anon, authenticated;
grant select on public.informes_carrera to authenticated;
grant all on public.informes_carrera to service_role;

-- ── 7. Las RPC del formulario público (servidor, secreto `preparar_carrera`) ──

-- PEDIR. El servidor pasa la HUELLA de la IP (HMAC; la base nunca ve la IP).
-- No lanza por datos malos (los contadores se quedan). Devuelve { resultado, … }:
--   ok (+ peticion_id, ficha_confirmacion, caduca_at) · apagado · menor_de_14
--   · demasiadas · email_no_valido · carrera_no_disponible · sin_consentimiento
--   · ya_pedida (ya confirmada: que use su enlace personal) · datos_no_validos.
-- NO crea el informe ni llama a nada: eso llega al confirmar (CHECKLIST.md B-01).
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
  v_email_ok boolean;
  v_ok boolean := true;
  v_c jsonb;
  v_tipos text[] := '{}';
  v_fecha date;
  v_previa record;
  v_peticion uuid;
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

  v_email_ok := char_length(v_email) between 3 and 254 and v_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$';

  -- Los contadores, siempre todos (cada uno suma aunque otro ya se pase).
  v_ok := private.informes_contar('global_hora', 'todas', interval '1 hour') and v_ok;
  v_ok := private.informes_contar('global_dia', 'todas', interval '1 day') and v_ok;
  v_ok := private.informes_contar('ip_hora', p_ip_huella, interval '1 hour') and v_ok;
  v_ok := private.informes_contar('ip_dia', p_ip_huella, interval '1 day') and v_ok;
  if v_email_ok then
    v_ok := private.informes_contar('email_dia', private.preparar_huella(v_email), interval '1 day') and v_ok;
  end if;
  if not v_ok then
    return jsonb_build_object('resultado', 'demasiadas');
  end if;

  if not v_email_ok then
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

  select pi.id, pi.confirmado_at into v_previa
    from public.peticiones_informe pi
   where pi.coach_id = p_entrenador and pi.email = v_email and pi.catalogo_id = p_catalogo_id
   for update;

  if v_previa.id is not null and v_previa.confirmado_at is not null then
    return jsonb_build_object('resultado', 'ya_pedida');
  end if;

  if v_previa.id is null then
    insert into public.peticiones_informe
      (coach_id, email, catalogo_id, fecha_carrera, tramo_edad, actualizar_d7, respuestas, confirmacion_hash, confirmacion_caduca_at)
    values (p_entrenador, v_email, p_catalogo_id, v_fecha, p_tramo_edad, p_actualizar_d7,
            coalesce(p_respuestas, '{}'::jsonb), private.preparar_huella(v_ficha), v_caduca)
    returning id into v_peticion;
  else
    -- Sin confirmar todavía: se rehace con lo nuevo y vale solo la ficha nueva
    -- (el reenvío lo limita el contador del correo).
    v_peticion := v_previa.id;
    update public.peticiones_informe pi
       set fecha_carrera = v_fecha, tramo_edad = p_tramo_edad, actualizar_d7 = p_actualizar_d7,
           respuestas = coalesce(p_respuestas, '{}'::jsonb),
           confirmacion_hash = private.preparar_huella(v_ficha), confirmacion_caduca_at = v_caduca
     where pi.id = v_peticion;
  end if;

  insert into public.consentimientos (peticion_id, coach_id, tipo, version, otorgado, texto, origen, user_id)
  select v_peticion, p_entrenador, e ->> 'tipo', e ->> 'version', (e ->> 'otorgado')::boolean, e ->> 'texto',
         'formulario_publico', null
    from jsonb_array_elements(p_consentimientos) e;

  return jsonb_build_object('resultado', 'ok', 'peticion_id', v_peticion,
                            'ficha_confirmacion', v_ficha, 'caduca_at', v_caduca);
end $$;

comment on function public.informe_publico_solicitar(text, text, uuid, text, uuid, text, boolean, jsonb, jsonb) is
  'El formulario público de «Preparar carrera» (servidor, secreto preparar_carrera): límite de peticiones en la base, barrera de edad, la petición SIN CONFIRMAR con sus casillas, y la ficha de confirmación (72 h, un solo uso). Apagado mientras formulario_publico_activo <> 1.';

revoke all on function public.informe_publico_solicitar(text, text, uuid, text, uuid, text, boolean, jsonb, jsonb) from public;
grant execute on function public.informe_publico_solicitar(text, text, uuid, text, uuid, text, boolean, jsonb, jsonb) to anon, authenticated, service_role;

-- CONFIRMAR el correo (el enlace de UN solo uso). Marca la petición y sus
-- casillas como confirmadas, crea el informe PENDIENTE (desde aquí ya se
-- puede generar), emite la ficha del enlace personal y, si marcó la casilla
-- comercial con 18 o más y no se dio de baja DESPUÉS de marcarla, lo apunta en
-- la lista comercial (con su ficha de baja). `p_texto_solo_informe`: si pulsó
-- «confirmar solo el informe» (TEXTOS.md §2.1), el texto de ese botón: se
-- guarda como retirada de la casilla comercial.
-- Devuelve { resultado: ok | no_valida | caducada, peticion_id, informe_id,
--            ficha_derechos, ficha_baja (solo si entra nuevo en la lista) }.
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
  select * into v_p from public.peticiones_informe pi
   where pi.confirmacion_hash = private.preparar_huella(p_ficha)
   for update;
  if not found then
    return jsonb_build_object('resultado', 'no_valida');
  end if;
  if v_p.confirmacion_caduca_at < now() then
    return jsonb_build_object('resultado', 'caducada');
  end if;
  if p_texto_solo_informe is not null and char_length(p_texto_solo_informe) not between 1 and 2000 then
    return jsonb_build_object('resultado', 'no_valida');
  end if;

  update public.peticiones_informe pi
     set confirmado_at = now(), confirmacion_hash = null, confirmacion_caduca_at = null,
         derechos_hash = private.preparar_huella(v_derechos)
   where pi.id = v_p.id;
  update public.consentimientos c set confirmado_en = now()
   where c.peticion_id = v_p.id and c.confirmado_en is null and c.bloqueada_en is null;

  if p_texto_solo_informe is not null then
    insert into public.consentimientos (peticion_id, coach_id, tipo, version, otorgado, texto, origen, user_id, confirmado_en)
    select v_p.id, v_p.coach_id, 'comunicaciones_entrenador', c.version, false, p_texto_solo_informe, 'formulario_publico', null, now()
      from public.consentimientos c
     where c.peticion_id = v_p.id and c.tipo = 'comunicaciones_entrenador' and c.bloqueada_en is null
     order by c.en desc, c.id desc limit 1;
  end if;

  -- La casilla comercial vigente de ESTA petición.
  select c.version, c.texto, c.en, c.otorgado into v_com
    from public.consentimientos c
   where c.peticion_id = v_p.id and c.tipo = 'comunicaciones_entrenador' and c.bloqueada_en is null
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

revoke all on function public.informe_publico_confirmar(text, text, text) from public;
grant execute on function public.informe_publico_confirmar(text, text, text) to anon, authenticated, service_role;

-- Una ficha NUEVA del enlace personal para el siguiente correo del servicio
-- (entrega, D-7): la anterior deja de valer. Solo de una petición confirmada.
create or replace function public.peticion_informe_nueva_ficha(p_secreto text, p_peticion_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ficha text := private.preparar_ficha();
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  update public.peticiones_informe pi set derechos_hash = private.preparar_huella(v_ficha)
   where pi.id = p_peticion_id and pi.confirmado_at is not null;
  if not found then
    return null;
  end if;
  return v_ficha;
end $$;

revoke all on function public.peticion_informe_nueva_ficha(text, uuid) from public;
grant execute on function public.peticion_informe_nueva_ficha(text, uuid) to anon, authenticated, service_role;

-- VER Y DESCARGAR (enlace personal, RGPD arts. 15 y 20): todo lo que hay de
-- esa petición, con sus casillas y su informe. null = ficha que no vale.
create or replace function public.peticion_informe_ver(p_secreto text, p_ficha text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_p public.peticiones_informe%rowtype;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select * into v_p from public.peticiones_informe pi where pi.derechos_hash = private.preparar_huella(p_ficha);
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'peticion', jsonb_build_object(
      'peticion_id', v_p.id, 'email', v_p.email, 'tramo_edad', v_p.tramo_edad, 'actualizar_d7', v_p.actualizar_d7,
      'respuestas', v_p.respuestas, 'fecha_carrera', v_p.fecha_carrera,
      'pedida_at', v_p.created_at, 'confirmada_at', v_p.confirmado_at),
    'carrera', (select jsonb_build_object('clave', cc.clave, 'nombre', cc.nombre, 'edicion', cc.edicion, 'ciudad', cc.ciudad)
                  from public.carreras_catalogo cc where cc.id = v_p.catalogo_id),
    'casillas', coalesce((select jsonb_agg(jsonb_build_object(
                    'tipo', c.tipo, 'version', c.version, 'otorgado', c.otorgado, 'texto', c.texto,
                    'marcada_at', c.en, 'confirmada_at', c.confirmado_en) order by c.en, c.id)
                  from public.consentimientos c where c.peticion_id = v_p.id and c.bloqueada_en is null), '[]'::jsonb),
    'lista_comercial', exists (select 1 from public.destinatarios_comerciales d
                                where d.coach_id = v_p.coach_id and d.email = v_p.email),
    'informe', (select jsonb_build_object('informe_id', i.id, 'version', i.version, 'estado', i.estado,
                                          'entradas', i.entradas, 'cifras', i.cifras, 'secciones', i.secciones,
                                          'clima_origen', i.clima_origen, 'generado_at', i.generado_at,
                                          'created_at', i.created_at)
                  from public.informes_carrera i where i.peticion_id = v_p.id));
end $$;

revoke all on function public.peticion_informe_ver(text, text) from public;
grant execute on function public.peticion_informe_ver(text, text) to anon, authenticated, service_role;

-- QUITAR LA ACTUALIZACIÓN DE D-7 desde el enlace personal.
create or replace function public.peticion_informe_sin_d7(p_secreto text, p_ficha text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  update public.peticiones_informe pi set actualizar_d7 = false
   where pi.derechos_hash = private.preparar_huella(p_ficha)
  returning pi.id into v_id;
  if v_id is null then
    return false;
  end if;
  update public.informes_carrera i set regenerar_at = null where i.peticion_id = v_id;
  return true;
end $$;

revoke all on function public.peticion_informe_sin_d7(text, text) from public;
grant execute on function public.peticion_informe_sin_d7(text, text) to anon, authenticated, service_role;

-- EL REGISTRO DE ENVÍOS: el servidor apunta cada correo que manda.
create or replace function public.preparar_carrera_registrar_envio(
  p_secreto text, p_tipo text, p_peticion_id uuid, p_destinatario_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid;
  v_email text;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_peticion_id is not null then
    select pi.coach_id, pi.email into v_coach, v_email from public.peticiones_informe pi where pi.id = p_peticion_id;
  elsif p_destinatario_id is not null then
    select d.coach_id, d.email into v_coach, v_email from public.destinatarios_comerciales d where d.id = p_destinatario_id;
  end if;
  if v_coach is null then
    return false;
  end if;
  insert into private.preparar_envios (coach_id, email_huella, tipo, peticion_id, destinatario_id)
  values (v_coach, private.preparar_huella(v_email), p_tipo, p_peticion_id, p_destinatario_id);
  return true;
end $$;

revoke all on function public.preparar_carrera_registrar_envio(text, text, uuid, uuid) from public;
grant execute on function public.preparar_carrera_registrar_envio(text, text, uuid, uuid) to anon, authenticated, service_role;

-- ── 8. Las RPC de Nexo, del generador y del cron de D-7 ─────────────────────

-- EL ATLETA, desde Nexo y con su sesión: pide (o vuelve a pedir) el informe
-- de una carrera suya o del catálogo. Deja el informe PENDIENTE; las cifras y
-- la prosa las escribe el generador (informe_carrera_guardar). Devuelve su id.
-- Sin peso: el del atleta solo entrará con la versión nueva del consentimiento
-- de salud (decisión DU-10 pendiente); hasta entonces, la tabla por kilos.
create or replace function public.informe_carrera_pedir(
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
  v_id uuid;
begin
  if p_athlete_id is null or not (p_athlete_id = any (public.fn_mis_atletas_ids())) then
    raise exception 'informe_carrera_pedir: no es tu ficha' using errcode = '42501';
  end if;
  if p_catalogo_id is null and p_carrera_id is null then
    raise exception 'informe_carrera_pedir: falta la carrera' using errcode = '22023';
  end if;
  if not private.informes_respuestas_validas(coalesce(p_respuestas, '{}'::jsonb)) then
    raise exception 'informe_carrera_pedir: respuestas no válidas' using errcode = '22023';
  end if;
  if not private.informes_contar('atleta_dia', private.preparar_huella(p_athlete_id::text), interval '1 day') then
    raise exception 'informe_carrera_pedir: demasiadas peticiones hoy' using errcode = '54000';
  end if;

  if p_carrera_id is not null then
    if not (p_carrera_id in (select public.fn_mis_carreras())) then
      raise exception 'informe_carrera_pedir: no es una carrera tuya' using errcode = '42501';
    end if;
    select c.fecha, coalesce(p_catalogo_id, c.catalogo_id) into v_fecha, v_catalogo
      from public.carreras c where c.id = p_carrera_id;
  else
    select cc.fecha into v_fecha from public.carreras_catalogo cc where cc.id = p_catalogo_id and cc.visible;
    if not found then
      raise exception 'informe_carrera_pedir: carrera no encontrada' using errcode = 'P0002';
    end if;
  end if;

  select i.id into v_id
    from public.informes_carrera i
   where i.athlete_id = p_athlete_id
     and ((p_carrera_id is not null and i.carrera_id = p_carrera_id)
          or (p_carrera_id is null and i.carrera_id is null and i.catalogo_id = p_catalogo_id))
   for update;

  if v_id is null then
    insert into public.informes_carrera (athlete_id, catalogo_id, carrera_id, fecha_carrera, entradas)
    values (p_athlete_id, v_catalogo, p_carrera_id, v_fecha,
            jsonb_build_object('respuestas', coalesce(p_respuestas, '{}'::jsonb)))
    returning id into v_id;
  else
    update public.informes_carrera i
       set catalogo_id = v_catalogo, fecha_carrera = v_fecha,
           entradas = jsonb_build_object('respuestas', coalesce(p_respuestas, '{}'::jsonb)),
           estado = 'pendiente', version = i.version + 1, error_mensaje = null
     where i.id = v_id;
  end if;
  return v_id;
end $$;

revoke all on function public.informe_carrera_pedir(uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.informe_carrera_pedir(uuid, uuid, uuid, jsonb) to authenticated, service_role;

-- EL GENERADOR (servidor, secreto): escribe cifras y prosa de la versión que
-- leyó. `p_regeneracion` = la de D-7 (o un cambio de datos): sube la versión y
-- guarda lo que cambió. Devuelve la versión escrita, o null si el informe
-- cambió mientras tanto o es de una petición sin confirmar (no escribe nada).
-- `p_contenido`: { estado, entradas, entradas_ia, cifras, secciones, cambios,
-- reglas_version, clima_origen, regenerar_at, modelo, coste_usd, error_mensaje }.
create or replace function public.informe_carrera_guardar(
  p_secreto text,
  p_informe_id uuid,
  p_version_leida integer,
  p_regeneracion boolean,
  p_contenido jsonb
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version integer;
  c jsonb := coalesce(p_contenido, '{}'::jsonb);
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if jsonb_typeof(c) <> 'object' or coalesce(c ->> 'estado', '') not in ('pendiente', 'listo', 'error') then
    raise exception 'informe_carrera_guardar: estado no válido' using errcode = '22023';
  end if;

  update public.informes_carrera i
     set version = i.version + case when coalesce(p_regeneracion, false) then 1 else 0 end,
         estado = c ->> 'estado',
         entradas = coalesce(c -> 'entradas', i.entradas),
         entradas_ia = case when c ? 'entradas_ia' then nullif(c -> 'entradas_ia', 'null'::jsonb) else i.entradas_ia end,
         cifras = case when c ? 'cifras' then nullif(c -> 'cifras', 'null'::jsonb) else i.cifras end,
         secciones = case when c ? 'secciones' then nullif(c -> 'secciones', 'null'::jsonb) else i.secciones end,
         cambios = case when coalesce(p_regeneracion, false) then nullif(c -> 'cambios', 'null'::jsonb) else i.cambios end,
         reglas_version = coalesce(c ->> 'reglas_version', i.reglas_version),
         clima_origen = case when c ? 'clima_origen' then c ->> 'clima_origen' else i.clima_origen end,
         regenerar_at = case when c ? 'regenerar_at' then (c ->> 'regenerar_at')::timestamptz else i.regenerar_at end,
         generado_at = case when c ->> 'estado' = 'listo' then now() else i.generado_at end,
         notificado_at = case when coalesce(p_regeneracion, false) then null else i.notificado_at end,
         modelo = case when c ? 'modelo' then c ->> 'modelo' else i.modelo end,
         coste_usd = case when c ? 'coste_usd' then (c ->> 'coste_usd')::numeric else i.coste_usd end,
         error_mensaje = c ->> 'error_mensaje'
   where i.id = p_informe_id and i.version = p_version_leida
     and (i.peticion_id is null or exists (
           select 1 from public.peticiones_informe pi where pi.id = i.peticion_id and pi.confirmado_at is not null))
  returning i.version into v_version;
  return v_version;
end $$;

revoke all on function public.informe_carrera_guardar(text, uuid, integer, boolean, jsonb) from public;
grant execute on function public.informe_carrera_guardar(text, uuid, integer, boolean, jsonb) to anon, authenticated, service_role;

-- EL CRON DE D-7 (servidor, secreto): los informes listos, hechos con el
-- clima TÍPICO, cuya hora de rehacerse ya llegó y cuya carrera no ha pasado.
-- De una petición, solo si está confirmada y no quitó la actualización.
create or replace function public.informes_carrera_para_regenerar(
  p_secreto text,
  p_hasta timestamptz,
  p_limite integer
) returns table (
  id uuid, version integer, athlete_id uuid, peticion_id uuid,
  catalogo_id uuid, carrera_id uuid, fecha_carrera date, entradas jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  return query
    select i.id, i.version, i.athlete_id, i.peticion_id, i.catalogo_id, i.carrera_id, i.fecha_carrera, i.entradas
      from public.informes_carrera i
      left join public.peticiones_informe pi on pi.id = i.peticion_id
     where i.clima_origen = 'tipico'
       and i.regenerar_at is not null
       and i.regenerar_at <= p_hasta
       and i.estado = 'listo'
       and i.fecha_carrera >= current_date
       and (i.peticion_id is null or (pi.confirmado_at is not null and pi.actualizar_d7))
     order by i.regenerar_at, i.id
     limit least(greatest(coalesce(p_limite, 50), 1), 500);
end $$;

revoke all on function public.informes_carrera_para_regenerar(text, timestamptz, integer) from public;
grant execute on function public.informes_carrera_para_regenerar(text, timestamptz, integer) to anon, authenticated, service_role;

-- Tras avisar al atleta (push) o a la petición (correo) de la versión nueva.
create or replace function public.informe_carrera_marcar_notificado(p_secreto text, p_informe_id uuid, p_version integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  update public.informes_carrera i set notificado_at = now()
   where i.id = p_informe_id and i.version = p_version;
  return found;
end $$;

revoke all on function public.informe_carrera_marcar_notificado(text, uuid, integer) from public;
grant execute on function public.informe_carrera_marcar_notificado(text, uuid, integer) to anon, authenticated, service_role;

commit;
