-- =============================================================================
-- 20261127110000 · PREPARAR CARRERA — LA PARTE QUE SE PEGA A MANO (27-nov-2026)
--
-- SIN APLICAR. LA PEGA EL DUEÑO en el SQL Editor (el MCP de Supabase rechaza
-- `drop` y `delete`, también dentro de funciones). Idempotente: se puede pegar
-- dos veces. Va DESPUÉS de 20261127100000_preparar_carrera.sql (usa sus tablas).
-- Copia idéntica: docs/entregables/aplicar-en-supabase/25-preparar-carrera-a-mano.sql.
-- Diseño: docs/specs/preparar-carrera/DISENO.md. Probada en PGlite junto a la
-- primera: lib/preparacion-carrera/migracion-preparar-carrera.test.ts.
--
-- QUÉ HACE
--   1. AMPLÍA los CHECK de `consentimientos` (quitar y volver a poner: es la
--      única forma de cambiar un CHECK). No cambia ninguna fila:
--        · tipo:   + `informe_carrera` (casilla 1: condiciones del informe) y
--                  + `comunicaciones_entrenador` (casilla 2, comercial; LSSI 21);
--        · origen: + `formulario_publico`;
--        · de alguien: un atleta, un alta, una petición O una entrada de la
--          lista comercial;
--      y AÑADE `consentimientos_de_publico`: la fila de una petición o de la
--      lista es solo suya (sin atleta ni alta), de esos tipos y de ese origen
--      (la de la lista, solo comercial); y esos tipos nunca son de un atleta.
--   2. `preparar_carrera_purgar`: el CRON RGPD (secreto `rgpd_purga`,
--      lib/rgpd/purga-preparar-carrera.ts) borra, con los cortes de
--      lib/rgpd/plazos.ts: peticiones sin confirmar (72 h), peticiones cuya
--      carrera pasó hace 30 días o pedidas hace 12 meses (con su informe),
--      informes de atletas 30 días después de su carrera, entradas de la lista
--      comercial de hace 12 meses, contadores del límite de peticiones y el
--      registro de envíos de hace 3 años. La prueba de las casillas queda
--      BLOQUEADA (disparadores de la primera) y la quita `consentimientos_purgar`.
--   3. Desde el enlace del correo (servidor, secreto `preparar_carrera`):
--      `peticion_informe_borrar` («Borrar todo ahora»: la petición, su informe
--      y su entrada en la lista comercial, que pasa a la lista de exclusión),
--      `peticion_informe_baja_comercial` (la baja desde el enlace personal) y
--      `destinatario_comercial_baja` (la baja en un toque de cada correo
--      comercial). La baja deja la huella del correo en la lista de exclusión.
--
-- SIN ELLA: el formulario público no puede guardar (falla entero al escribir
-- la casilla) y el cron RGPD registra «sin activar» para «Preparar carrera» y
-- sigue con lo demás.
--
-- CÓMO REVERTIR: quitar las cuatro funciones y devolver los CHECK a su forma de
-- 20261110100000_consentimientos.sql (solo si no hay filas públicas: si las
-- hay, el CHECK antiguo no entra).
-- =============================================================================

begin;

-- ── 1. Los CHECK de consentimientos ─────────────────────────────────────────

alter table public.consentimientos drop constraint if exists consentimientos_tipo;
alter table public.consentimientos add constraint consentimientos_tipo
  check (tipo in ('terminos', 'salud', 'ia_salud', 'informe_carrera', 'comunicaciones_entrenador'));

alter table public.consentimientos drop constraint if exists consentimientos_origen;
alter table public.consentimientos add constraint consentimientos_origen
  check (origen in ('alta', 'nexo', 'ajustes', 'migracion', 'formulario_publico'));

alter table public.consentimientos drop constraint if exists consentimientos_de_alguien;
alter table public.consentimientos add constraint consentimientos_de_alguien
  check (athlete_id is not null or alta_id is not null or peticion_id is not null or destinatario_id is not null);

alter table public.consentimientos drop constraint if exists consentimientos_de_publico;
alter table public.consentimientos add constraint consentimientos_de_publico
  check (
    case
      when peticion_id is not null or destinatario_id is not null then
        num_nonnulls(peticion_id, destinatario_id) = 1
        and athlete_id is null and alta_id is null
        and origen = 'formulario_publico'
        and tipo in ('informe_carrera', 'comunicaciones_entrenador')
        and (destinatario_id is null or tipo = 'comunicaciones_entrenador')
      else
        tipo not in ('informe_carrera', 'comunicaciones_entrenador')
        and origen <> 'formulario_publico'
    end
  );

-- ── 2. La purga del cron RGPD ───────────────────────────────────────────────

create or replace function public.preparar_carrera_purgar(
  p_secret text,
  p_sin_confirmar_antes_de timestamptz,
  p_carrera_antes_de date,
  p_pedida_antes_de timestamptz,
  p_comercial_antes_de timestamptz,
  p_contadores_antes_de timestamptz,
  p_envios_antes_de timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sin_confirmar integer;
  v_peticiones integer;
  v_informes_atletas integer;
  v_comerciales integer;
  v_contadores integer;
  v_envios integer;
begin
  perform private.assert_webhook_secret('rgpd_purga', p_secret);
  -- Cortes en su rango (un fallo del reloj o del código no borra de más).
  if p_sin_confirmar_antes_de is null or p_sin_confirmar_antes_de > now() - interval '24 hours'
     or p_carrera_antes_de is null or p_carrera_antes_de > current_date - 7
     or p_pedida_antes_de is null or p_pedida_antes_de > now() - interval '300 days'
     or p_comercial_antes_de is null or p_comercial_antes_de > now() - interval '300 days'
     or p_contadores_antes_de is null or p_contadores_antes_de > now() - interval '24 hours'
     or p_envios_antes_de is null or p_envios_antes_de > now() - interval '365 days' then
    raise exception 'preparar_carrera_purgar: corte fuera de rango' using errcode = '22023';
  end if;

  delete from public.peticiones_informe pi
   where pi.confirmado_at is null and pi.created_at < p_sin_confirmar_antes_de;
  get diagnostics v_sin_confirmar = row_count;

  delete from public.peticiones_informe pi
   where pi.fecha_carrera < p_carrera_antes_de or pi.created_at < p_pedida_antes_de;
  get diagnostics v_peticiones = row_count;

  delete from public.informes_carrera i
   where i.athlete_id is not null and i.fecha_carrera < p_carrera_antes_de;
  get diagnostics v_informes_atletas = row_count;

  delete from public.destinatarios_comerciales d where d.consentido_en < p_comercial_antes_de;
  get diagnostics v_comerciales = row_count;

  delete from private.informes_peticiones p where p.ventana < p_contadores_antes_de;
  get diagnostics v_contadores = row_count;

  delete from private.preparar_envios e where e.enviado_at < p_envios_antes_de;
  get diagnostics v_envios = row_count;

  return jsonb_build_object(
    'sin_confirmar', v_sin_confirmar, 'peticiones', v_peticiones, 'informes_atletas', v_informes_atletas,
    'comerciales', v_comerciales, 'contadores', v_contadores, 'envios', v_envios);
end $$;

comment on function public.preparar_carrera_purgar(text, timestamptz, date, timestamptz, timestamptz, timestamptz, timestamptz) is
  'Cron RGPD (secreto rgpd_purga): los plazos de «Preparar carrera» (lib/rgpd/plazos.ts). Peticiones sin confirmar, peticiones e informes pasada la carrera o los 12 meses, lista comercial a los 12 meses, contadores y registro de envíos. La prueba de las casillas queda bloqueada.';

revoke all on function public.preparar_carrera_purgar(text, timestamptz, date, timestamptz, timestamptz, timestamptz, timestamptz) from public, authenticated;
grant execute on function public.preparar_carrera_purgar(text, timestamptz, date, timestamptz, timestamptz, timestamptz, timestamptz) to anon, service_role;

-- ── 3. Borrar y darse de baja desde el correo ───────────────────────────────

-- La baja comercial de un correo: fuera de la lista y a la lista de exclusión.
create or replace function private.preparar_baja_comercial(p_coach uuid, p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_habia boolean;
begin
  delete from public.destinatarios_comerciales d where d.coach_id = p_coach and d.email = p_email;
  v_habia := found;
  insert into private.exclusiones_comerciales (coach_id, email_huella, desde)
  values (p_coach, private.preparar_huella(p_email), now())
  on conflict (coach_id, email_huella) do update set desde = now();
  return v_habia;
end $$;
revoke all on function private.preparar_baja_comercial(uuid, text) from public, anon, authenticated;

-- «Borrar todo ahora» (enlace personal): la petición y su informe; si estaba
-- en la lista comercial, también sale (y queda la huella en la exclusión).
-- Solo quedan la prueba bloqueada de las casillas y esa huella (CHECKLIST.md D-04).
create or replace function public.peticion_informe_borrar(p_secreto text, p_ficha text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.peticiones_informe%rowtype;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  select * into v_p from public.peticiones_informe pi where pi.derechos_hash = private.preparar_huella(p_ficha) for update;
  if not found then
    return false;
  end if;
  if exists (select 1 from public.destinatarios_comerciales d where d.coach_id = v_p.coach_id and d.email = v_p.email) then
    perform private.preparar_baja_comercial(v_p.coach_id, v_p.email);
  end if;
  delete from public.peticiones_informe pi where pi.id = v_p.id;
  return true;
end $$;

revoke all on function public.peticion_informe_borrar(text, text) from public, authenticated;
grant execute on function public.peticion_informe_borrar(text, text) to anon, service_role;

-- La baja comercial desde el ENLACE PERSONAL de una petición. `p_texto`: el
-- del botón (se guarda como retirada de la casilla en la petición).
create or replace function public.peticion_informe_baja_comercial(p_secreto text, p_ficha text, p_texto text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.peticiones_informe%rowtype;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' or p_texto is null or char_length(p_texto) not between 1 and 2000 then
    return false;
  end if;
  select * into v_p from public.peticiones_informe pi where pi.derechos_hash = private.preparar_huella(p_ficha);
  if not found then
    return false;
  end if;
  perform private.preparar_baja_comercial(v_p.coach_id, v_p.email);
  insert into public.consentimientos (peticion_id, coach_id, tipo, version, otorgado, texto, origen, user_id, confirmado_en)
  select v_p.id, v_p.coach_id, 'comunicaciones_entrenador', c.version, false, p_texto, 'formulario_publico', null, v_p.confirmado_at
    from public.consentimientos c
   where c.peticion_id = v_p.id and c.tipo = 'comunicaciones_entrenador' and c.bloqueada_en is null
   order by c.en desc, c.id desc limit 1;
  return true;
end $$;

revoke all on function public.peticion_informe_baja_comercial(text, text, text) from public, authenticated;
grant execute on function public.peticion_informe_baja_comercial(text, text, text) to anon, service_role;

-- La baja en UN toque de cada correo comercial (también `List-Unsubscribe-Post`):
-- sin sesión, sin motivos, al momento (CHECKLIST.md C-01..C-03).
create or replace function public.destinatario_comercial_baja(p_secreto text, p_ficha text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d public.destinatarios_comerciales%rowtype;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_ficha is null or p_ficha !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  select * into v_d from public.destinatarios_comerciales d where d.baja_hash = private.preparar_huella(p_ficha);
  if not found then
    return false;
  end if;
  return private.preparar_baja_comercial(v_d.coach_id, v_d.email);
end $$;

revoke all on function public.destinatario_comercial_baja(text, text) from public, authenticated;
grant execute on function public.destinatario_comercial_baja(text, text) to anon, service_role;

commit;
