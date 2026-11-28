-- =============================================================================
-- 20261128160000 · PREPARAR CARRERA — EL MOTOR ÚNICO: el expediente, sus
-- versiones, las enmiendas del entrenador, las entregas y el ciclo con su
-- visto bueno (28-nov-2026). Diseño: docs/specs/preparar-carrera/MOTOR-UNICO.md
-- §3, §4 y §8 (decisiones del dueño D1, D6, D11 y D12).
--
-- SIN APLICAR. SOLO CREA Y REEMPLAZA (ni un `drop` ni un `delete`, tampoco
-- dentro de funciones): vale por el MCP de Supabase. Se puede pegar dos veces.
-- VA DESPUÉS DE LA 24-29 (20261127100000 … 20261128150000). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/30-motor-unico.sql. Lo que lleva `drop`
-- (quitar el CHECK viejo `informes_carrera_un_dueno`) y la purga que cubre la
-- guía van aparte, en 20261128170000_motor_unico_a_mano.sql (30b, la pega el
-- dueño). Probada en PGlite: lib/preparacion-carrera/migracion-motor-unico.test.ts.
--
-- ── LAS RPC (contrato para motor/servidor.ts, motor/queries.ts y Nexo) ───────
--
-- Todas: SECURITY DEFINER, search_path = ''. Los ERRORES se lanzan con el
-- mensaje «<rpc>: <motivo>» (motivo en snake_case, estable) y su SQLSTATE:
--   42501 no_es_tuyo · no_es_tu_ficha · no_es_tu_atleta · no_es_tu_carrera · secreto no válido
--   22023 datos: destino_no_valido · falta_la_carrera · respuestas_no_validas ·
--         etiqueta_no_valida · motivo_no_valido · contenido_no_valido · ruta_no_valida ·
--         valor_no_valido · final_no_valido · hash_no_valido · d7_modo_no_valido ·
--         canal_no_valido · canal_no_disponible · resultado_no_valido
--   P0002 carrera_no_encontrada
--   54000 demasiadas_hoy
--   55000 estado: version_no_abierta · version_vieja · ya_generando · hay_conflictos ·
--         tomada_por_otro · rechazado · sin_solicitud · hay_borrador · no_aprobada ·
--         no_descartable · modo_no_permite · no_es_d7 · no_toca_d7 · falta_a_mano
--   0A000 retirada (las dos RPC viejas)
-- «Entrenador» = sesión de un entrenador/administrador dueño del expediente
-- (`private.informe_es_del_entrenador`). «Secreto» = el de `preparar_carrera`
-- (cron, sin sesión). Las de «entrenador o secreto» llevan `p_secreto`: null =
-- sesión del entrenador; con valor = el cron (autor null).
--
--  informe_carrera_solicitar(p_athlete_id uuid, p_catalogo_id uuid, p_carrera_id uuid, p_respuestas jsonb) → uuid
--      ATLETA (Nexo). Crea o actualiza su expediente: solicitud, solicitado_at/por,
--      origen = nexo, coach_id = su entrenador; borra un rechazo anterior. NO toca
--      lo aprobado (D6). Tope atleta_dia. Motivos: no_es_tu_ficha, falta_la_carrera,
--      respuestas_no_validas, demasiadas_hoy, no_es_tu_carrera, carrera_no_encontrada.
--  informe_carrera_lanzar(p_destino jsonb, p_catalogo_id uuid, p_respuestas jsonb, p_adulto boolean) → uuid
--      ENTRENADOR. p_destino: {"tipo":"atleta","athlete_id":…,"carrera_id"?:…} ·
--      {"tipo":"externo","etiqueta":"Pedro (WA)"} · {"tipo":"guia"}. Crea o
--      reutiliza el expediente (solicitado, origen = entrenador) y guarda
--      `adulto` (lo que declara el entrenador; null = no lo dice). No genera:
--      después va informe_version_abrir. Guía: respuestas vacías, adulto null.
--      Motivos: destino_no_valido, no_es_tu_atleta, no_es_tu_carrera,
--      falta_la_carrera, carrera_no_encontrada, respuestas_no_validas,
--      etiqueta_no_valida, falta_a_mano (externo o guía sin la 30b).
--  informe_version_abrir(p_informe_id uuid, p_motivo text, p_secreto text default null) → integer (n)
--      ENTRENADOR o SECRETO. Versión n+1 en `generando`; version_borrador = n; el
--      borrador abierto anterior pasa a `sustituida`; una `generando` de más de
--      15 min pasa a `error` («abandonada»). Motivo: solicitud · regenerar ·
--      respuestas · parametros (entrenador) · d7 (solo secreto; exige listo y
--      d7_modo ≠ sin_d7, y quita regenerar_at). Motivos: no_es_tuyo,
--      contenido_no_valido, ya_generando, rechazado, no_toca_d7.
--  informe_version_guardar(p_secreto text, p_informe_id uuid, p_n integer, p_contenido jsonb) → integer (n)
--      ENTRENADOR o SECRETO. Escribe la VERSIÓN n (que debe estar `generando` y
--      abierta), NUNCA la fila. p_contenido: { estado: borrador|error, entradas,
--      entradas_ia, cifras, secciones, cambios, validacion, reglas_version,
--      motor_version, clima_origen, modelo, coste_usd, error_mensaje,
--      conflictos?: [id de enmienda] }. Con `conflictos` (y estado borrador) marca
--      esas enmiendas vigentes en conflicto (conserva la versión en que
--      entraron) y limpia las demás. Motivos: no_es_tuyo, contenido_no_valido,
--      version_no_abierta (+ 23514 si un CHECK de contenido no pasa).
--  informe_version_tomar(p_informe_id uuid, p_n integer) → jsonb {n, estado, mia, tomada_por, tomada_at}
--      ENTRENADOR. Pasa a `en_revision` con el cerrojo (2 h). Si la tiene otro y
--      no ha caducado, no la toma y devuelve mia = false. Motivos: no_es_tuyo, version_no_abierta.
--  informe_enmendar(p_informe_id uuid, p_n integer, p_ruta text, p_despues jsonb, p_motivo text) → uuid
--      ENTRENADOR. Sobre la versión abierta n. Ruta ^(texto|nota|ocultar|respuesta|parametro)\.[a-z0-9_.]{1,60}$
--      (regla en minúsculas: parametro.r1.techo_g_h). Forma de p_despues: texto
--      = cadena 1..1200; nota = cadena 1..600; ocultar = booleano; respuesta.<k>
--      = valor válido de la respuesta k; parametro.* = número. `antes` lo pone la
--      base (la enmienda vigente o lo de la versión). Retira la vigente de la
--      misma ruta (una vigente por ruta; «Mantener» un conflicto = enmendar otra
--      vez). Pasa la versión a `en_revision`. Motivos: no_es_tuyo,
--      version_no_abierta, tomada_por_otro, ruta_no_valida, valor_no_valido, motivo_no_valido.
--  informe_enmienda_retirar(p_id uuid) → boolean (false = ya estaba retirada)
--      ENTRENADOR. Motivos: no_es_tuyo.
--  informe_aprobar(p_informe_id uuid, p_n integer, p_final jsonb, p_hash text, p_d7_modo text) → integer (n)
--      ENTRENADOR. p_final: { entradas, entradas_ia, cifras, secciones, cambios,
--      reglas_version, clima_origen, modelo, coste_usd } (la estructura final ya
--      validada por el servidor); p_hash: su sha256 en hex (la base lo guarda, no
--      lo recalcula). La versión pasa a `aprobada` y GUARDA p_final en
--      `versiones.final`; LA FILA NO CAMBIA (la persona sigue viendo lo
--      entregado antes, o nada). En el expediente: version_borrador = null,
--      d7_modo (null → sola_si_no_cambia; en la guía, sin_d7: D1) y
--      d7_autorizado_por. Una aprobada sin entregar anterior pasa a `sustituida`.
--      Motivos: no_es_tuyo, version_vieja, hay_conflictos, final_no_valido,
--      hash_no_valido, d7_modo_no_valido.
--  informe_aprobar_previa(p_secreto text, p_informe_id uuid, p_n integer, p_final jsonb, p_hash text) → integer (n)
--      SECRETO (cron D-7). Solo si d7_modo = sola_si_no_cambia, la versión es de
--      motivo d7 y está en `borrador` (nadie la ha tomado). aprobacion = previa,
--      aprobada_por = d7_autorizado_por. APRUEBA Y ENTREGA A LA VEZ (pasa a la
--      fila); el cron apunta después el aviso con informe_entregar(secreto, …,
--      'nexo'|'correo', resultado). Motivos: modo_no_permite, no_es_d7,
--      version_vieja, hay_conflictos, final_no_valido, hash_no_valido.
--  informe_entregar(p_secreto text, p_informe_id uuid, p_n integer, p_canal text, p_resultado text) → uuid (entrega)
--      ENTRENADOR o SECRETO. n = la aprobada sin entregar, o la entregada que ya
--      está en la fila (otro canal). Canal: atleta → nexo | pdf; petición →
--      correo | pdf; externo y guía → pdf. Resultado: ok · sin_suscripcion ·
--      sin_proveedor · fallo. ES QUIEN COPIA `final` A LA FILA (el único sitio
--      que escribe lo que ve la persona): por nexo siempre (el resultado es el
--      del push), por correo o pdf solo con ok. Al copiar: estado = listo,
--      version = n, contenido, aprobado_*, entregado_at, entregas_n + 1,
--      regenerar_at (D-7 a las 05:00 UTC si el clima es el típico y d7_modo ≠
--      sin_d7); la entregada anterior pasa a `sustituida`. Con ok y nexo o
--      correo, notificado_at; con correo, también private.preparar_envios
--      (informe o actualizacion_d7). Motivos: no_es_tuyo, canal_no_valido,
--      resultado_no_valido, no_aprobada, canal_no_disponible.
--      «Actualizado» en Nexo = `informes_carrera.entregas_n > 1` (versiones
--      DISTINTAS entregadas; `version` es el número de la entregada y cuenta los borradores).
--  informe_version_descartar(p_informe_id uuid, p_n integer) → boolean
--      ENTRENADOR. Solo generando · borrador · en_revision. Motivos: no_es_tuyo, no_descartable.
--  informe_carrera_rechazar(p_informe_id uuid, p_motivo text) → boolean
--      ENTRENADOR (D12). Motivo corto (1..200, sin enlaces, correos, teléfonos ni
--      saltos de línea) que ve el atleta en `rechazo_motivo`. Exige una
--      solicitud y ningún borrador abierto; lo entregado sigue a la vista.
--      Motivos: no_es_tuyo, motivo_no_valido, sin_solicitud, hay_borrador.
--  informes_carrera_para_regenerar(p_secreto, p_hasta, p_limite) → MISMAS columnas que antes
--      (id, version, athlete_id, peticion_id, catalogo_id, carrera_id, fecha_carrera, entradas)
--      SECRETO. Expedientes `listo` con d7_modo ≠ sin_d7, clima típico y su hora
--      llegada; `version` y `entradas` son los de lo APROBADO (la entregada).
--  informe_d7_sin_prevision(p_secreto text, p_informe_id uuid, p_motivo text) → boolean
--      SECRETO. Sin coordenadas o sin previsión no hay versión nueva: quita
--      regenerar_at y apunta el motivo (sin_coordenadas | sin_prevision) en error_mensaje.
--  informe_carrera_pedir · informe_carrera_guardar: misma firma, lanzan «retirada» (0A000).
--
-- ── QUÉ CREA ─────────────────────────────────────────────────────────────────
--   1. Columnas del expediente (§4.1): coach_id, tipo, origen, solicitud,
--      solicitado_at/por, rechazado_at + rechazo_motivo (D12), etiqueta, adulto,
--      version_borrador, aprobado_por/at, entregado_at, d7_modo, d7_autorizado_por,
--      entregas_n. La fila es LO ENTREGADO: `estado = listo` y su contenido solo
--      cambian al entregar (private.informe_copiar_a_la_fila).
--      El CHECK NUEVO `informes_carrera_destino` ENTRA YA AQUÍ (sin `drop`): toda
--      fila que admite el viejo lo cumple. El viejo sigue y estorba a la guía y
--      al externo hasta la 30b. Los índices únicos de guía y externo, también aquí.
--   2. `informes_carrera_versiones` (borradores e historial; contenido
--      inmutable fuera de `generando`, con sus transiciones), `informes_carrera_enmiendas`
--      (solo se añade; una vigente por ruta) e `informes_carrera_entregas` (solo se añade).
--   3. `private.informe_es_del_entrenador` (el único sitio de la regla) y su
--      envoltorio `public.fn_informe_es_del_entrenador` para la RLS (una policy
--      no puede llamar a `private`: `authenticated` no tiene USAGE).
--   4. RLS: versiones, enmiendas y entregas, solo el entrenador dueño; el
--      atleta y `anon`, nada. El expediente gana la policy del dueño (externo,
--      guía y petición). Nadie escribe con sesión: solo las RPC.
--
-- CAMBIOS FRENTE A §4.6 (dichos en el informe del agente A):
--   · informe_version_abrir lleva `p_secreto text default null` al final (el cron
--     abre la versión de D-7); la llamada del entrenador de §4.6 sigue valiendo.
--   · informe_carrera_rechazar lleva `p_motivo` (D12) y la fila, `rechazo_motivo`.
--   · columna `adulto` (lo que declara el entrenador al lanzar; el motor la lee al generar).
--   · nueva `informe_d7_sin_prevision` (sin previsión no hay versión: §3.5).
--   · la fila la escribe la ENTREGA, no la aprobación (aprobado sin entregar no
--     se ve); la estructura aprobada vive en `versiones.final`. Columna
--     `entregas_n` para «Actualizado». Corrección del coordinador, 28-nov.
--   · la regla del dueño es más estricta: un expediente CON atleta es de quien
--     lo gestiona HOY (fn_mis_atletas_gestionados_ids), no de su coach_id viejo;
--     `coach_id = auth.uid()` vale para los que NO tienen atleta.
--   · el expediente de una petición pública (fase 4) no tiene coach_id todavía:
--     el entrenador no lo ve hasta que la fase 4 cambie informe_publico_confirmar.
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): quitar
-- las RPC nuevas, las tres tablas, las funciones private.informe_* y
-- public.fn_informe_es_del_entrenador, el CHECK `informes_carrera_destino`, los
-- índices nuevos y las columnas nuevas de `informes_carrera`; volver a pegar
-- informe_carrera_pedir, informe_carrera_guardar e informes_carrera_para_regenerar
-- de 20261127100000.
-- =============================================================================

begin;

-- ── 0. Piezas comunes ───────────────────────────────────────────────────────

-- Un texto corto que escribe el entrenador y puede llegar a otra persona (el
-- motivo del rechazo, D12) o que nombra a alguien (la etiqueta del externo,
-- D4): sin saltos de línea, sin enlaces, sin correos y sin teléfonos.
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
     and p !~ '[0-9][0-9 .-]{5,}[0-9]';
$$;
revoke all on function private.informe_texto_corto_valido(text, integer) from public, anon, authenticated;

-- ── 1. El expediente ────────────────────────────────────────────────────────

alter table public.informes_carrera
  add column if not exists coach_id uuid references public.profiles(id) on delete cascade;
alter table public.informes_carrera
  add column if not exists tipo text not null default 'personal' check (tipo in ('personal', 'guia'));
alter table public.informes_carrera
  add column if not exists origen text check (origen is null or origen in ('nexo', 'publica', 'entrenador'));
alter table public.informes_carrera
  add column if not exists solicitud jsonb
    check (solicitud is null or (jsonb_typeof(solicitud) = 'object' and octet_length(solicitud::text) <= 2048));
alter table public.informes_carrera add column if not exists solicitado_at timestamptz;
alter table public.informes_carrera add column if not exists solicitado_por uuid;
alter table public.informes_carrera add column if not exists rechazado_at timestamptz;
alter table public.informes_carrera
  add column if not exists rechazo_motivo text
    check (rechazo_motivo is null or private.informe_texto_corto_valido(rechazo_motivo, 200));
alter table public.informes_carrera
  add column if not exists etiqueta text
    check (etiqueta is null or private.informe_texto_corto_valido(etiqueta, 60));
alter table public.informes_carrera add column if not exists adulto boolean;
alter table public.informes_carrera
  add column if not exists version_borrador integer check (version_borrador is null or version_borrador between 1 and 1000);
alter table public.informes_carrera add column if not exists aprobado_por uuid;
alter table public.informes_carrera add column if not exists aprobado_at timestamptz;
alter table public.informes_carrera add column if not exists entregado_at timestamptz;
alter table public.informes_carrera
  add column if not exists d7_modo text not null default 'revisar'
    check (d7_modo in ('revisar', 'sola_si_no_cambia', 'sin_d7'));
alter table public.informes_carrera add column if not exists d7_autorizado_por uuid;
alter table public.informes_carrera
  add column if not exists entregas_n integer not null default 0 check (entregas_n between 0 and 1000);

comment on column public.informes_carrera.entregas_n is
  'Cuántas versiones DISTINTAS se le han entregado (sube cuando una versión pasa a la fila). «Actualizado» en Nexo = entregas_n > 1 (version cuenta también los borradores).';

comment on column public.informes_carrera.estado is
  'Desde el motor único (MOTOR-UNICO.md §3.1): pendiente = no se le ha entregado nada; listo = la fila tiene una versión aprobada Y entregada; error deja de escribirse (los fallos van a la versión).';
comment on column public.informes_carrera.version is
  'El número de la versión ENTREGADA que hay en la fila (informes_carrera_versiones.n; cuenta también los borradores: para «actualizado», entregas_n).';
comment on column public.informes_carrera.coach_id is
  'El entrenador dueño del expediente. Da acceso a los que NO tienen atleta (externo, guía, petición); el de un atleta lo ve quien lo gestiona hoy.';
comment on column public.informes_carrera.solicitud is
  'Las respuestas de la ÚLTIMA petición (pueden ser distintas de las aprobadas, que están en entradas.respuestas).';
comment on column public.informes_carrera.rechazo_motivo is
  'D12: el motivo corto del rechazo, que ve el atleta. Validado (private.informe_texto_corto_valido).';
comment on column public.informes_carrera.etiqueta is
  'Externo sin correo (D4): cómo lo llama el entrenador. Sin correo ni teléfono.';
comment on column public.informes_carrera.adulto is
  'Lo que declara el entrenador al lanzar (externo); null = no lo dice (el motor usa la fecha de nacimiento del atleta).';
comment on column public.informes_carrera.version_borrador is
  'La versión abierta (generando, borrador o en revisión); null = ninguna. Cerrojo optimista de aprobar.';
comment on column public.informes_carrera.d7_modo is
  'MOTOR-UNICO.md §3.5: revisar · sola_si_no_cambia (por defecto al aprobar, D1) · sin_d7 (por defecto en la guía).';

-- Los expedientes de atletas que ya hubiera: su entrenador.
update public.informes_carrera i set coach_id = a.coach_id
  from public.athletes a
 where a.id = i.athlete_id and i.coach_id is null;

-- El destino NUEVO. Entra ya: toda fila que admite el CHECK viejo
-- (`informes_carrera_un_dueno`, exactamente un atleta o una petición) tiene
-- tipo = personal y etiqueta null, así que lo cumple. El viejo sigue ahí y no
-- deja crear la guía ni el externo hasta que la 30b lo quite (con `drop`).
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'informes_carrera_destino' and conrelid = 'public.informes_carrera'::regclass) then
    alter table public.informes_carrera add constraint informes_carrera_destino check (
      (tipo = 'guia' and num_nonnulls(athlete_id, peticion_id) = 0 and etiqueta is null)
      or (tipo = 'personal' and num_nonnulls(athlete_id, peticion_id, etiqueta) = 1));
  end if;
end $$;

-- Una guía por entrenador y carrera; un externo por entrenador, carrera y etiqueta.
create unique index if not exists informes_carrera_guia_uq
  on public.informes_carrera (coach_id, catalogo_id) where tipo = 'guia';
create unique index if not exists informes_carrera_externo_uq
  on public.informes_carrera (coach_id, catalogo_id, etiqueta) where etiqueta is not null;
-- La bandeja del entrenador.
create index if not exists informes_carrera_coach_idx
  on public.informes_carrera (coach_id, fecha_carrera) where coach_id is not null;

-- ── 2. Quién es el entrenador de un expediente (UN sitio) ──────────────────

-- Verdadero si quien llama es entrenador o administrador y el expediente es
-- suyo: el de un atleta, si lo gestiona HOY; el que no tiene atleta (externo,
-- guía, petición), si es su coach_id.
create or replace function private.informe_es_del_entrenador(p_informe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.fn_is_coach_or_admin(), false)
     and exists (
       select 1 from public.informes_carrera i
        where i.id = p_informe_id
          and case when i.athlete_id is not null
                   then i.athlete_id = any (public.fn_mis_atletas_gestionados_ids())
                   else i.coach_id is not null and i.coach_id = (select auth.uid())
              end);
$$;
revoke all on function private.informe_es_del_entrenador(uuid) from public, anon, authenticated;

-- El envoltorio para la RLS (la policy corre con los permisos de quien lee y
-- `authenticated` no entra en `private`). La regla sigue en un solo sitio.
create or replace function public.fn_informe_es_del_entrenador(p_informe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.informe_es_del_entrenador(p_informe_id);
$$;
revoke all on function public.fn_informe_es_del_entrenador(uuid) from public, anon;
grant execute on function public.fn_informe_es_del_entrenador(uuid) to authenticated, service_role;

-- Quién llama a una RPC de «entrenador o secreto»: con secreto, el cron (null);
-- sin él, el entrenador dueño (su uid) o error.
create or replace function private.informe_quien(p_secreto text, p_informe_id uuid, p_rpc text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_secreto is not null then
    perform private.assert_webhook_secret('preparar_carrera', p_secreto);
    return null;
  end if;
  if not private.informe_es_del_entrenador(p_informe_id) then
    raise exception '%: no_es_tuyo', p_rpc using errcode = '42501';
  end if;
  return (select auth.uid());
end $$;
revoke all on function private.informe_quien(text, uuid, text) from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informes_carrera'
                  and policyname = 'informes_carrera_dueno_select') then
    create policy informes_carrera_dueno_select on public.informes_carrera
      for select to authenticated
      using (athlete_id is null and coach_id = (select auth.uid()) and (select public.fn_is_coach_or_admin()));
  end if;
end $$;

-- ── 3. Las versiones ────────────────────────────────────────────────────────

create table if not exists public.informes_carrera_versiones (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes_carrera(id) on delete cascade,
  n integer not null check (n between 1 and 1000),
  basada_en integer check (basada_en is null or basada_en between 1 and 1000),
  motivo text not null check (motivo in ('solicitud', 'regenerar', 'respuestas', 'parametros', 'd7')),
  estado text not null default 'generando'
    check (estado in ('generando', 'borrador', 'en_revision', 'aprobada', 'entregada', 'sustituida', 'descartada', 'error')),
  -- Los mismos CHECK que la fila de informes_carrera.
  entradas jsonb not null default '{}'::jsonb
    check (jsonb_typeof(entradas) = 'object' and octet_length(entradas::text) <= 65536),
  entradas_ia jsonb check (entradas_ia is null or (
    jsonb_typeof(entradas_ia) = 'object' and octet_length(entradas_ia::text) <= 32768
    and not jsonb_path_exists(entradas_ia,
      'strict $.** ? (@.type() == "object" && (exists(@.email) || exists(@.nombre_pila) || exists(@.peso) || exists(@.peso_kg) || exists(@.body_weight_kg) || exists(@.ip) || exists(@.id) || exists(@.peticion_id) || exists(@.athlete_id) || exists(@.coach_id) || exists(@.informe_id)))'))),
  cifras jsonb check (cifras is null or (jsonb_typeof(cifras) = 'object' and octet_length(cifras::text) <= 16384)),
  secciones jsonb check (secciones is null or (jsonb_typeof(secciones) = 'array' and octet_length(secciones::text) <= 65536)),
  cambios jsonb check (cambios is null or (jsonb_typeof(cambios) = 'object' and octet_length(cambios::text) <= 8192)),
  -- Los rechazos del validador por sección, SIN el texto (G-01).
  validacion jsonb check (validacion is null or (jsonb_typeof(validacion) = 'object' and octet_length(validacion::text) <= 8192)),
  reglas_version text check (reglas_version is null or reglas_version ~ '^[a-z0-9.-]{1,40}$'),
  motor_version text check (motor_version is null or motor_version ~ '^[a-z0-9.-]{1,40}$'),
  clima_origen text check (clima_origen is null or clima_origen in ('tipico', 'prevision')),
  modelo text check (modelo is null or char_length(modelo) <= 80),
  coste_usd numeric(10, 6) check (coste_usd is null or coste_usd >= 0),
  error_mensaje text check (error_mensaje is null or char_length(error_mensaje) <= 500),
  -- null = el cron.
  creada_por uuid,
  creada_at timestamptz not null default now(),
  tomada_por uuid,
  tomada_at timestamptz,
  aprobada_por uuid,
  aprobada_at timestamptz,
  aprobacion text check (aprobacion is null or aprobacion in ('manual', 'previa')),
  final_hash text check (final_hash is null or final_hash ~ '^[0-9a-f]{64}$'),
  -- La estructura FINAL aprobada (la versión + las enmiendas, calculada por el
  -- servidor): { entradas, entradas_ia, cifras, secciones, cambios,
  -- reglas_version, clima_origen, modelo, coste_usd }. La copia a la fila
  -- informe_entregar (o informe_aprobar_previa); hasta entonces la persona no la ve.
  final jsonb check (final is null or (
    jsonb_typeof(final) = 'object' and jsonb_typeof(final -> 'entradas') = 'object'
    and octet_length(final::text) <= 196608
    and not coalesce(jsonb_path_exists(final -> 'entradas_ia',
      'strict $.** ? (@.type() == "object" && (exists(@.email) || exists(@.nombre_pila) || exists(@.peso) || exists(@.peso_kg) || exists(@.body_weight_kg) || exists(@.ip) || exists(@.id) || exists(@.peticion_id) || exists(@.athlete_id) || exists(@.coach_id) || exists(@.informe_id)))'), false))),
  descartada_por uuid,
  descartada_at timestamptz,
  constraint informes_carrera_versiones_n unique (informe_id, n),
  constraint informes_carrera_versiones_aprobacion check (
    (aprobada_at is null) = (aprobacion is null)
    and (aprobada_at is null) = (final_hash is null)
    and (aprobada_at is null) = (final is null)
    and (estado not in ('aprobada', 'entregada') or aprobada_at is not null)),
  constraint informes_carrera_versiones_descarte check ((estado = 'descartada') = (descartada_at is not null)),
  constraint informes_carrera_versiones_cerrojo check ((tomada_por is null) = (tomada_at is null))
);

comment on table public.informes_carrera_versiones is
  'Motor único (MOTOR-UNICO.md §4.2): cada generación de un expediente de «Preparar carrera» (borradores e historial). La persona NO la ve; la fila de informes_carrera solo tiene lo aprobado. El contenido no cambia fuera de «generando» (disparador). Lee: el entrenador dueño. Escribe: solo las RPC informe_version_* e informe_aprobar*.';

create index if not exists informes_carrera_versiones_estado_idx
  on public.informes_carrera_versiones (informe_id, estado);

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
  v_a := case old.estado
    when 'generando' then array['generando', 'borrador', 'error', 'descartada', 'sustituida']
    when 'borrador' then array['borrador', 'en_revision', 'aprobada', 'descartada', 'sustituida']
    when 'en_revision' then array['en_revision', 'aprobada', 'descartada', 'sustituida']
    when 'aprobada' then array['aprobada', 'entregada', 'sustituida']
    when 'entregada' then array['entregada', 'sustituida']
    else array[]::text[] end;
  if not (new.estado = any (v_a)) then
    raise exception 'informes_carrera_versiones: transicion_no_valida (% → %)', old.estado, new.estado
      using errcode = '55000';
  end if;
  return new;
end $$;
revoke all on function private.informes_versiones_al_cambiar() from public, anon, authenticated;

create or replace trigger trg_informes_carrera_versiones_inmutable
  before update on public.informes_carrera_versiones
  for each row execute function private.informes_versiones_al_cambiar();

alter table public.informes_carrera_versiones enable row level security;

-- ── 4. Las enmiendas (solo se añade) ────────────────────────────────────────

create table if not exists public.informes_carrera_enmiendas (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes_carrera(id) on delete cascade,
  -- Sobre qué versión se hizo.
  version_n integer not null check (version_n between 1 and 1000),
  ruta text not null check (ruta ~ '^(texto|nota|ocultar|respuesta|parametro)\.[a-z0-9_.]{1,60}$'),
  antes jsonb check (antes is null or octet_length(antes::text) <= 4096),
  despues jsonb not null check (octet_length(despues::text) <= 4096),
  motivo text check (motivo is null or char_length(btrim(motivo)) between 1 and 200),
  autor uuid not null,
  creada_at timestamptz not null default now(),
  retirada_por uuid,
  retirada_at timestamptz,
  -- La versión en la que entró en conflicto (null = ninguno). Bloquea aprobar.
  conflicto_en integer check (conflicto_en is null or conflicto_en between 1 and 1000),
  constraint informes_carrera_enmiendas_retirada check ((retirada_por is null) = (retirada_at is null))
);

comment on table public.informes_carrera_enmiendas is
  'Motor único (MOTOR-UNICO.md §3.3 y §4.3): lo que cambió el entrenador (texto, nota, ocultar, respuesta, parámetro). Solo se añade: retirar deja la fila. Una vigente por ruta. Lee: el entrenador dueño. Escribe: informe_enmendar, informe_enmienda_retirar e informe_version_guardar (conflictos).';

create unique index if not exists informes_carrera_enmiendas_vigente_uq
  on public.informes_carrera_enmiendas (informe_id, ruta) where retirada_at is null;
create index if not exists informes_carrera_enmiendas_informe_idx
  on public.informes_carrera_enmiendas (informe_id, creada_at);

create or replace function private.informes_enmiendas_al_cambiar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.informe_id, new.version_n, new.ruta, new.antes, new.despues, new.motivo, new.autor, new.creada_at)
     is distinct from
     (old.id, old.informe_id, old.version_n, old.ruta, old.antes, old.despues, old.motivo, old.autor, old.creada_at)
     or (old.retirada_at is not null and (new.retirada_por, new.retirada_at) is distinct from (old.retirada_por, old.retirada_at)) then
    raise exception 'informes_carrera_enmiendas: solo_se_anade' using errcode = '55000';
  end if;
  return new;
end $$;
revoke all on function private.informes_enmiendas_al_cambiar() from public, anon, authenticated;

create or replace trigger trg_informes_carrera_enmiendas_solo_se_anade
  before update on public.informes_carrera_enmiendas
  for each row execute function private.informes_enmiendas_al_cambiar();

alter table public.informes_carrera_enmiendas enable row level security;

-- ── 5. Las entregas (solo se añade) ─────────────────────────────────────────

create table if not exists public.informes_carrera_entregas (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes_carrera(id) on delete cascade,
  version_n integer not null check (version_n between 1 and 1000),
  canal text not null check (canal in ('nexo', 'correo', 'pdf')),
  -- null = el cron con el visto bueno previo.
  por uuid,
  resultado text not null check (resultado in ('ok', 'sin_suscripcion', 'sin_proveedor', 'fallo')),
  at timestamptz not null default now()
);

comment on table public.informes_carrera_entregas is
  'Motor único (MOTOR-UNICO.md §4.4): qué versión se entregó, por qué canal y con qué resultado. Sin destinatarios (la prueba del correo está en private.preparar_envios, escrita por la misma RPC). Lee: el entrenador dueño. Escribe: informe_entregar.';

create index if not exists informes_carrera_entregas_informe_idx
  on public.informes_carrera_entregas (informe_id, at);

create or replace function private.informes_entregas_al_cambiar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'informes_carrera_entregas: solo_se_anade' using errcode = '55000';
end $$;
revoke all on function private.informes_entregas_al_cambiar() from public, anon, authenticated;

create or replace trigger trg_informes_carrera_entregas_solo_se_anade
  before update on public.informes_carrera_entregas
  for each row execute function private.informes_entregas_al_cambiar();

alter table public.informes_carrera_entregas enable row level security;

-- ── 6. RLS de las tres tablas: solo el entrenador dueño lee; nadie escribe ──

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informes_carrera_versiones'
                  and policyname = 'informes_carrera_versiones_entrenador_select') then
    create policy informes_carrera_versiones_entrenador_select on public.informes_carrera_versiones
      for select to authenticated using (public.fn_informe_es_del_entrenador(informe_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informes_carrera_enmiendas'
                  and policyname = 'informes_carrera_enmiendas_entrenador_select') then
    create policy informes_carrera_enmiendas_entrenador_select on public.informes_carrera_enmiendas
      for select to authenticated using (public.fn_informe_es_del_entrenador(informe_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informes_carrera_entregas'
                  and policyname = 'informes_carrera_entregas_entrenador_select') then
    create policy informes_carrera_entregas_entrenador_select on public.informes_carrera_entregas
      for select to authenticated using (public.fn_informe_es_del_entrenador(informe_id));
  end if;
end $$;

revoke all on public.informes_carrera_versiones from public, anon, authenticated;
revoke all on public.informes_carrera_enmiendas from public, anon, authenticated;
revoke all on public.informes_carrera_entregas from public, anon, authenticated;
grant select on public.informes_carrera_versiones to authenticated;
grant select on public.informes_carrera_enmiendas to authenticated;
grant select on public.informes_carrera_entregas to authenticated;
grant all on public.informes_carrera_versiones to service_role;
grant all on public.informes_carrera_enmiendas to service_role;
grant all on public.informes_carrera_entregas to service_role;

-- ── 7. Pedir y lanzar ───────────────────────────────────────────────────────

-- EL ATLETA (Nexo, su sesión): pide el informe a su entrenador. Crea o
-- actualiza el expediente SIN generar y sin tocar lo aprobado (D6).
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
    select c.fecha, coalesce(p_catalogo_id, c.catalogo_id) into v_fecha, v_catalogo
      from public.carreras c where c.id = p_carrera_id;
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

-- EL ENTRENADOR lanza: para un atleta suyo, para un externo con etiqueta (D4)
-- o la guía genérica. Crea o reutiliza el expediente en «solicitado».
create or replace function public.informe_carrera_lanzar(
  p_destino jsonb,
  p_catalogo_id uuid,
  p_respuestas jsonb,
  p_adulto boolean
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tipo text := case when jsonb_typeof(p_destino) = 'object' then p_destino ->> 'tipo' end;
  v_athlete uuid;
  v_carrera uuid;
  v_etiqueta text;
  v_catalogo uuid := p_catalogo_id;
  v_fecha date;
  v_r jsonb := coalesce(p_respuestas, '{}'::jsonb);
  v_id uuid;
  v_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  if not coalesce(public.fn_is_coach_or_admin(), false) then
    raise exception 'informe_carrera_lanzar: no_es_tuyo' using errcode = '42501';
  end if;
  if coalesce(v_tipo, '') not in ('atleta', 'externo', 'guia') then
    raise exception 'informe_carrera_lanzar: destino_no_valido' using errcode = '22023';
  end if;
  if v_tipo = 'guia' then
    v_r := '{}'::jsonb;
  end if;
  if not private.informes_respuestas_validas(v_r) then
    raise exception 'informe_carrera_lanzar: respuestas_no_validas' using errcode = '22023';
  end if;

  if v_tipo = 'atleta' then
    if coalesce(p_destino ->> 'athlete_id', '') !~ v_uuid
       or (p_destino ? 'carrera_id' and jsonb_typeof(p_destino -> 'carrera_id') <> 'null'
           and coalesce(p_destino ->> 'carrera_id', '') !~ v_uuid) then
      raise exception 'informe_carrera_lanzar: destino_no_valido' using errcode = '22023';
    end if;
    v_athlete := (p_destino ->> 'athlete_id')::uuid;
    v_carrera := nullif(p_destino ->> 'carrera_id', '')::uuid;
    if not (v_athlete = any (public.fn_mis_atletas_gestionados_ids())) then
      raise exception 'informe_carrera_lanzar: no_es_tu_atleta' using errcode = '42501';
    end if;
    if v_carrera is not null then
      select c.fecha, coalesce(p_catalogo_id, c.catalogo_id) into v_fecha, v_catalogo
        from public.carreras c where c.id = v_carrera and c.coach_id = v_uid;
      if not found then
        raise exception 'informe_carrera_lanzar: no_es_tu_carrera' using errcode = '42501';
      end if;
    end if;
  elsif v_tipo = 'externo' then
    v_etiqueta := p_destino ->> 'etiqueta';
    if jsonb_typeof(p_destino -> 'etiqueta') is distinct from 'string'
       or not private.informe_texto_corto_valido(v_etiqueta, 60) then
      raise exception 'informe_carrera_lanzar: etiqueta_no_valida' using errcode = '22023';
    end if;
    v_etiqueta := btrim(v_etiqueta);
  end if;

  if v_carrera is null then
    if p_catalogo_id is null then
      raise exception 'informe_carrera_lanzar: falta_la_carrera' using errcode = '22023';
    end if;
    select cc.fecha into v_fecha from public.carreras_catalogo cc where cc.id = p_catalogo_id;
    if not found then
      raise exception 'informe_carrera_lanzar: carrera_no_encontrada' using errcode = 'P0002';
    end if;
  end if;

  if v_tipo = 'atleta' then
    select i.id into v_id from public.informes_carrera i
     where i.athlete_id = v_athlete
       and ((v_carrera is not null and i.carrera_id = v_carrera)
            or (v_carrera is null and i.carrera_id is null and i.catalogo_id = v_catalogo))
     for update;
  elsif v_tipo = 'externo' then
    select i.id into v_id from public.informes_carrera i
     where i.coach_id = v_uid and i.catalogo_id = v_catalogo and i.etiqueta = v_etiqueta
     for update;
  else
    select i.id into v_id from public.informes_carrera i
     where i.coach_id = v_uid and i.catalogo_id = v_catalogo and i.tipo = 'guia'
     for update;
  end if;

  if v_id is not null then
    update public.informes_carrera i
       set origen = 'entrenador', solicitud = v_r, solicitado_at = now(), solicitado_por = v_uid,
           adulto = case when v_tipo = 'guia' then null else p_adulto end,
           fecha_carrera = coalesce(v_fecha, i.fecha_carrera),
           coach_id = coalesce(i.coach_id, v_uid),
           rechazado_at = null, rechazo_motivo = null
     where i.id = v_id;
    return v_id;
  end if;

  begin
    insert into public.informes_carrera
      (athlete_id, carrera_id, catalogo_id, fecha_carrera, coach_id, tipo, etiqueta, adulto,
       origen, solicitud, solicitado_at, solicitado_por)
    values (v_athlete, v_carrera, v_catalogo, v_fecha,
            case when v_tipo = 'atleta' then (select a.coach_id from public.athletes a where a.id = v_athlete) else v_uid end,
            case when v_tipo = 'guia' then 'guia' else 'personal' end,
            v_etiqueta, case when v_tipo = 'guia' then null else p_adulto end,
            'entrenador', v_r, now(), v_uid)
    returning id into v_id;
  exception when check_violation then
    -- El CHECK viejo (`informes_carrera_un_dueno`) aún no deja la guía ni el externo.
    if v_tipo in ('externo', 'guia') then
      raise exception 'informe_carrera_lanzar: falta_a_mano (pegar la 30b)' using errcode = '55000';
    end if;
    raise;
  end;
  return v_id;
end $$;

revoke all on function public.informe_carrera_lanzar(jsonb, uuid, jsonb, boolean) from public, anon;
grant execute on function public.informe_carrera_lanzar(jsonb, uuid, jsonb, boolean) to authenticated, service_role;

-- ── 8. Las versiones: abrir, guardar, tomar, descartar ──────────────────────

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

create or replace function public.informe_version_guardar(
  p_secreto text,
  p_informe_id uuid,
  p_n integer,
  p_contenido jsonb
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c jsonb := coalesce(p_contenido, '{}'::jsonb);
  v_borrador integer;
  v_conflictos uuid[];
begin
  perform private.informe_quien(p_secreto, p_informe_id, 'informe_version_guardar');
  if jsonb_typeof(c) <> 'object' or coalesce(c ->> 'estado', '') not in ('borrador', 'error')
     or (c ? 'entradas' and jsonb_typeof(c -> 'entradas') <> 'object')
     or (c ? 'conflictos' and jsonb_typeof(c -> 'conflictos') <> 'array') then
    raise exception 'informe_version_guardar: contenido_no_valido' using errcode = '22023';
  end if;
  if c ? 'conflictos' and exists (select 1 from jsonb_array_elements(c -> 'conflictos') x
       where jsonb_typeof(x) <> 'string'
          or (x #>> '{}') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') then
    raise exception 'informe_version_guardar: contenido_no_valido' using errcode = '22023';
  end if;

  select i.version_borrador into v_borrador from public.informes_carrera i where i.id = p_informe_id for update;
  if v_borrador is distinct from p_n then
    raise exception 'informe_version_guardar: version_no_abierta' using errcode = '55000';
  end if;

  update public.informes_carrera_versiones v
     set estado = c ->> 'estado',
         entradas = coalesce(c -> 'entradas', v.entradas),
         entradas_ia = nullif(c -> 'entradas_ia', 'null'::jsonb),
         cifras = nullif(c -> 'cifras', 'null'::jsonb),
         secciones = nullif(c -> 'secciones', 'null'::jsonb),
         cambios = nullif(c -> 'cambios', 'null'::jsonb),
         validacion = nullif(c -> 'validacion', 'null'::jsonb),
         reglas_version = c ->> 'reglas_version',
         motor_version = c ->> 'motor_version',
         clima_origen = c ->> 'clima_origen',
         modelo = c ->> 'modelo',
         coste_usd = (c ->> 'coste_usd')::numeric,
         error_mensaje = c ->> 'error_mensaje'
   where v.informe_id = p_informe_id and v.n = p_n and v.estado = 'generando';
  if not found then
    raise exception 'informe_version_guardar: version_no_abierta' using errcode = '55000';
  end if;

  if c ->> 'estado' = 'error' then
    update public.informes_carrera i set version_borrador = null where i.id = p_informe_id;
  elsif c ? 'conflictos' then
    select coalesce(array_agg((x #>> '{}')::uuid), '{}'::uuid[]) into v_conflictos
      from jsonb_array_elements(c -> 'conflictos') x;
    update public.informes_carrera_enmiendas e
       set conflicto_en = case when e.id = any (v_conflictos) then coalesce(e.conflicto_en, p_n) else null end
     where e.informe_id = p_informe_id and e.retirada_at is null
       and (e.conflicto_en is not null or e.id = any (v_conflictos));
  end if;
  return p_n;
end $$;

revoke all on function public.informe_version_guardar(text, uuid, integer, jsonb) from public;
grant execute on function public.informe_version_guardar(text, uuid, integer, jsonb) to anon, authenticated, service_role;

create or replace function public.informe_version_tomar(p_informe_id uuid, p_n integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.informe_quien(null, p_informe_id, 'informe_version_tomar');
  v_borrador integer;
  v public.informes_carrera_versiones%rowtype;
begin
  select i.version_borrador into v_borrador from public.informes_carrera i where i.id = p_informe_id for update;
  select * into v from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.n = p_n for update;
  if not found or v_borrador is distinct from p_n or v.estado not in ('borrador', 'en_revision') then
    raise exception 'informe_version_tomar: version_no_abierta' using errcode = '55000';
  end if;
  if v.tomada_por is not null and v.tomada_por <> v_uid and v.tomada_at > now() - interval '2 hours' then
    return jsonb_build_object('n', v.n, 'estado', v.estado, 'mia', false, 'tomada_por', v.tomada_por, 'tomada_at', v.tomada_at);
  end if;
  update public.informes_carrera_versiones x
     set estado = 'en_revision', tomada_por = v_uid, tomada_at = now()
   where x.id = v.id
  returning * into v;
  return jsonb_build_object('n', v.n, 'estado', v.estado, 'mia', true, 'tomada_por', v.tomada_por, 'tomada_at', v.tomada_at);
end $$;

revoke all on function public.informe_version_tomar(uuid, integer) from public, anon;
grant execute on function public.informe_version_tomar(uuid, integer) to authenticated, service_role;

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

-- ── 9. Las enmiendas ────────────────────────────────────────────────────────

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
  v_ok := p_despues is not null and octet_length(p_despues::text) <= 4096 and case v_prefijo
    when 'texto' then jsonb_typeof(p_despues) = 'string' and char_length(btrim(p_despues #>> '{}')) between 1 and 1200
    when 'nota' then jsonb_typeof(p_despues) = 'string' and char_length(btrim(p_despues #>> '{}')) between 1 and 600
    when 'ocultar' then jsonb_typeof(p_despues) = 'boolean'
    when 'respuesta' then position('.' in v_resto) = 0
                          and private.informes_respuestas_validas(jsonb_build_object(v_resto, p_despues))
    when 'parametro' then jsonb_typeof(p_despues) = 'number'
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
      when 'parametro' then v.entradas -> 'parametros' #> string_to_array(v_resto, '.')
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

create or replace function public.informe_enmienda_retirar(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_informe uuid;
begin
  select e.informe_id into v_informe from public.informes_carrera_enmiendas e where e.id = p_id;
  if v_informe is null or not private.informe_es_del_entrenador(v_informe) then
    raise exception 'informe_enmienda_retirar: no_es_tuyo' using errcode = '42501';
  end if;
  update public.informes_carrera_enmiendas e
     set retirada_por = (select auth.uid()), retirada_at = now()
   where e.id = p_id and e.retirada_at is null;
  return found;
end $$;

revoke all on function public.informe_enmienda_retirar(uuid) from public, anon;
grant execute on function public.informe_enmienda_retirar(uuid) to authenticated, service_role;

-- ── 10. Aprobar (en la versión) y pasar a la fila (al entregar) ────────────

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
  v_d7_ok boolean;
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
         final_hash = p_hash, final = p_final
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

-- ENTREGAR = copiar la versión aprobada n a la fila: el ÚNICO sitio que
-- escribe lo que ve la persona. La entregada anterior pasa a `sustituida`.
-- Devuelve false si n ya era la entregada (otro canal de la misma versión).
create or replace function private.informe_copiar_a_la_fila(p_informe_id uuid, p_n integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i public.informes_carrera%rowtype;
  v public.informes_carrera_versiones%rowtype;
  f jsonb;
  v_d7_ok boolean;
begin
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  select * into v from public.informes_carrera_versiones x where x.informe_id = p_informe_id and x.n = p_n for update;
  if v.estado = 'entregada' and v_i.estado = 'listo' and v_i.version = p_n then
    return false;
  end if;
  if v.estado is distinct from 'aprobada' then
    raise exception 'informe_entregar: no_aprobada' using errcode = '55000';
  end if;
  f := v.final;
  -- La petición pública que quitó la D-7 no se reprograma.
  v_d7_ok := v_i.d7_modo <> 'sin_d7' and f ->> 'clima_origen' = 'tipico' and v_i.fecha_carrera is not null
    and (v_i.peticion_id is null or exists (select 1 from public.peticiones_informe pi
                                             where pi.id = v_i.peticion_id and pi.actualizar_d7));

  update public.informes_carrera_versiones x set estado = 'sustituida'
   where x.informe_id = p_informe_id and x.n <> p_n and x.estado = 'entregada';
  update public.informes_carrera_versiones x set estado = 'entregada' where x.id = v.id;

  update public.informes_carrera i
     set estado = 'listo',
         version = p_n,
         entradas = f -> 'entradas',
         entradas_ia = nullif(f -> 'entradas_ia', 'null'::jsonb),
         cifras = nullif(f -> 'cifras', 'null'::jsonb),
         secciones = nullif(f -> 'secciones', 'null'::jsonb),
         cambios = nullif(f -> 'cambios', 'null'::jsonb),
         reglas_version = f ->> 'reglas_version',
         clima_origen = f ->> 'clima_origen',
         modelo = f ->> 'modelo',
         coste_usd = (f ->> 'coste_usd')::numeric,
         error_mensaje = null,
         generado_at = v.creada_at,
         notificado_at = null,
         aprobado_por = v.aprobada_por,
         aprobado_at = v.aprobada_at,
         entregado_at = now(),
         entregas_n = i.entregas_n + 1,
         regenerar_at = case when v_d7_ok
                             then ((v_i.fecha_carrera - 7)::timestamp at time zone 'UTC') + interval '5 hours' end
   where i.id = p_informe_id;
  return true;
end $$;
revoke all on function private.informe_copiar_a_la_fila(uuid, integer) from public, anon, authenticated;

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
  select i.tipo into v_tipo from public.informes_carrera i where i.id = p_informe_id;
  -- D1: si el entrenador no elige, la D-7 sale sola si no cambia nada material; la guía, sin D-7.
  return private.informe_aplicar_aprobacion(p_informe_id, p_n, p_final, p_hash, 'manual', v_uid,
    coalesce(p_d7_modo, case when v_tipo = 'guia' then 'sin_d7' else 'sola_si_no_cambia' end), 'informe_aprobar');
end $$;

revoke all on function public.informe_aprobar(uuid, integer, jsonb, text, text) from public, anon;
grant execute on function public.informe_aprobar(uuid, integer, jsonb, text, text) to authenticated, service_role;

-- EL CRON de D-7 con el visto bueno previo (D1): solo si el modo lo permite y
-- la versión de D-7 sigue en borrador (nadie la ha tomado).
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

-- ── 11. Entregar y rechazar ─────────────────────────────────────────────────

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
    -- La prueba del correo (sin contenido), desde la misma RPC.
    if p_canal = 'correo' then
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

-- D12: el entrenador rechaza una petición con un motivo corto que le llega al
-- atleta. Lo ya entregado sigue a la vista (D6).
create or replace function public.informe_carrera_rechazar(p_informe_id uuid, p_motivo text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i public.informes_carrera%rowtype;
begin
  perform private.informe_quien(null, p_informe_id, 'informe_carrera_rechazar');
  if not coalesce(private.informe_texto_corto_valido(p_motivo, 200), false) then
    raise exception 'informe_carrera_rechazar: motivo_no_valido' using errcode = '22023';
  end if;
  select * into v_i from public.informes_carrera i where i.id = p_informe_id for update;
  if v_i.solicitado_at is null then
    raise exception 'informe_carrera_rechazar: sin_solicitud' using errcode = '55000';
  end if;
  if v_i.version_borrador is not null then
    raise exception 'informe_carrera_rechazar: hay_borrador' using errcode = '55000';
  end if;
  update public.informes_carrera i set rechazado_at = now(), rechazo_motivo = btrim(p_motivo) where i.id = p_informe_id;
  return true;
end $$;

revoke all on function public.informe_carrera_rechazar(uuid, text) from public, anon;
grant execute on function public.informe_carrera_rechazar(uuid, text) to authenticated, service_role;

-- ── 12. El cron de D-7 ──────────────────────────────────────────────────────

-- Misma firma y mismas columnas que en 20261127100000 (un `create or replace`
-- no puede cambiarlas). `version` y `entradas` son los de lo APROBADO.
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
     where i.estado = 'listo'
       and i.d7_modo <> 'sin_d7'
       and i.clima_origen = 'tipico'
       and i.regenerar_at is not null
       and i.regenerar_at <= p_hasta
       and i.fecha_carrera >= current_date
       and (i.peticion_id is null or (pi.confirmado_at is not null and pi.actualizar_d7))
     order by i.regenerar_at, i.id
     limit least(greatest(coalesce(p_limite, 50), 1), 500);
end $$;

revoke all on function public.informes_carrera_para_regenerar(text, timestamptz, integer) from public;
grant execute on function public.informes_carrera_para_regenerar(text, timestamptz, integer) to anon, authenticated, service_role;

-- Sin coordenadas o sin previsión no hay versión nueva (§3.5): deja de estar
-- en la lista y apunta por qué. La persona conserva lo entregado.
create or replace function public.informe_d7_sin_prevision(p_secreto text, p_informe_id uuid, p_motivo text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_webhook_secret('preparar_carrera', coalesce(p_secreto, ''));
  if coalesce(p_motivo, '') not in ('sin_coordenadas', 'sin_prevision') then
    raise exception 'informe_d7_sin_prevision: motivo_no_valido' using errcode = '22023';
  end if;
  update public.informes_carrera i set regenerar_at = null, error_mensaje = p_motivo
   where i.id = p_informe_id and i.regenerar_at is not null;
  return found;
end $$;

revoke all on function public.informe_d7_sin_prevision(text, uuid, text) from public;
grant execute on function public.informe_d7_sin_prevision(text, uuid, text) to anon, authenticated, service_role;

-- ── 13. Las dos RPC viejas, retiradas (se borran en la limpieza a mano) ─────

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
begin
  raise exception 'informe_carrera_pedir: retirada (usar informe_carrera_solicitar)' using errcode = '0A000';
end $$;

revoke all on function public.informe_carrera_pedir(uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.informe_carrera_pedir(uuid, uuid, uuid, jsonb) to authenticated, service_role;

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
begin
  raise exception 'informe_carrera_guardar: retirada (usar informe_version_guardar)' using errcode = '0A000';
end $$;

revoke all on function public.informe_carrera_guardar(text, uuid, integer, boolean, jsonb) from public;
grant execute on function public.informe_carrera_guardar(text, uuid, integer, boolean, jsonb) to anon, authenticated, service_role;

commit;
