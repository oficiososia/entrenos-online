-- ============================================================================
-- 20261110100000 · LOS CONSENTIMIENTOS DEL ATLETA, EN UN SOLO SITIO
--
-- SIN APLICAR (la aplica el dueño, a mano en el SQL Editor; idempotente).
-- Copia idéntica: docs/entregables/aplicar-en-supabase/13-consentimientos.sql.
-- Probada en PGlite sobre la cadena del alta: lib/consentimientos/migracion-consentimientos.test.ts.
--
-- POR QUÉ (auditoría docs/legal/AUDITORIA-CUMPLIMIENTO-2026-11-10.md):
--   R-01  la salud llegaba a la IA con un consentimiento que no la nombraba.
--         Decisión del dueño (10-nov): CONSENTIMIENTO DE IA APARTE, opcional,
--         desmarcado y retirable. Sin él, la IA no ve la salud.
--   R-03  las fichas creadas a mano no tenían prueba de consentimiento.
--   R-08  los términos no se aceptaban en ningún sitio.
--   R-06(2) la política decía que se guardaba la prueba al borrar la cuenta y
--         la función la borraba (iba en `altas_pendientes`).
--
-- QUÉ HACE:
--   1. `public.consentimientos` (append-only): una fila por cada «sí» o «no»
--      del atleta, con el TIPO (`terminos`, `salud`, `ia_salud`), la VERSIÓN
--      del texto, el TEXTO literal que vio, la fecha (la pone la base), de
--      dónde vino (`alta`, `nexo` = pantalla al entrar, `ajustes`,
--      `migracion`), quién lo dio (su usuario) y el tutor si lo hubo. El estado
--      vigente es la última fila por (atleta, tipo): la vista
--      `consentimientos_vigentes`. Retirar = una fila nueva con `otorgado =
--      false`; nunca se reescribe ni se borra una fila con sesión (art. 7.1:
--      prueba demostrable; art. 7.3: retirar tan fácil como dar).
--      Es el sitio que ya preveía el diseño de Garmin (§3, 23-oct): los de
--      Garmin, cuando lleguen, son tipos nuevos de esta misma tabla.
--   2. RLS con el patrón rápido (fn_mis_atletas_ids / fn_mis_atletas_gestionados_ids,
--      una vez por consulta): el atleta lee los suyos y AÑADE filas a su ficha
--      (solo origen `nexo`/`ajustes`, solo las columnas de contenido); el
--      entrenador SOLO LEE los de sus atletas. Sin UPDATE ni DELETE para nadie.
--   3. El alta: `enviar_alta(código, datos, consentimiento, versión,
--      consentimientos jsonb)` (nueva, la usa Nexo) guarda términos + salud
--      (obligatorios) e IA (opcional) aquí, colgados del alta; cuando el
--      entrenador crea la ficha desde el alta (`altas_pendientes.athlete_id`),
--      un disparador los pasa a la ficha. La de 4 argumentos (la Nexo
--      desplegada hoy) sigue funcionando y escribe aquí su «sí» de salud.
--   4. Los datos de antes: el «sí» de salud de cada alta
--      (`altas_pendientes.consentimiento_salud*`) se copia aquí con su fecha,
--      versión y tutor (origen `alta`). Las columnas de `altas_pendientes` se
--      quedan SOLO como registro del envío (el estado vive aquí); retirarlas es
--      un paso aparte, cuando `rgpd_mis_consentimientos` y la bandeja lean de
--      aquí (docs/legal/consentimientos.md).
--   5. AL BORRAR LA CUENTA (decisión, alineada con la política §9): la prueba
--      NO se borra con la ficha. `athlete_id` va SIN clave foránea a propósito;
--      al borrar la ficha, un disparador marca sus filas como `bloqueada_en`:
--      nadie las ve con sesión (la RLS sigue a la ficha, que ya no existe) y
--      solo quedan como prueba (tipo, versión, texto, fecha, origen, tutor)
--      durante 3 AÑOS; luego las quita `consentimientos_purgar` (cron RGPD,
--      con el secreto `rgpd_purga`). Base: art. 5.2 y 7.1 RGPD; 3 años es la
--      prescripción de las infracciones muy graves de la LOPDGDD (art. 72.1.b
--      y e: tratar sin base o datos de salud sin consentimiento) ⚖️.
--      Un alta que nunca llegó a ficha y se borra se lleva sus filas.
--
-- QUÉ PASA SIN APLICARLA, CON EL CÓDIGO NUEVO: Nexo no pide nada al entrar
-- (falla abierto: sin tabla no hay estado que leer), el alta sigue por la
-- `enviar_alta` de 4 argumentos si la de 5 no existe, Ajustes › Privacidad
-- dice que no se ha podido leer, y la IA del entrenador NO recibe datos de
-- salud de nadie (sin consentimiento demostrable, falla cerrado).
--
-- VUELTA ATRÁS (a mano, en el SQL Editor; se pierden los consentimientos nuevos):
--   drop trigger if exists trg_consentimientos_al_borrar_ficha on public.athletes;
--   drop trigger if exists trg_consentimientos_alta_a_ficha on public.altas_pendientes;
--   drop trigger if exists trg_consentimientos_alta_borrada on public.altas_pendientes;
--   drop function if exists public.enviar_alta(text, jsonb, boolean, text, jsonb);
--   drop function if exists public.consentimientos_purgar(text, timestamptz);
--   drop view if exists public.consentimientos_vigentes;
--   drop table if exists public.consentimientos;
--   drop function if exists public.fn_consentimientos_antes_de_insertar();
--   drop function if exists public.fn_consentimientos_al_borrar_ficha();
--   drop function if exists public.fn_consentimientos_alta_a_ficha();
--   drop function if exists public.fn_consentimientos_alta_borrada();
--   drop function if exists private.enviar_alta_consentida(text, jsonb, boolean, text, jsonb, boolean);
--   y volver a pegar `enviar_alta` de 4 argumentos de 20261024200000_alta_en_grupo_manda_el_grupo.sql.
-- ============================================================================

begin;

create schema if not exists private;

-- ── 1. La tabla ──────────────────────────────────────────────────────────────
create table if not exists public.consentimientos (
  id uuid primary key default gen_random_uuid(),
  -- SIN clave foránea a propósito: la prueba sobrevive a la ficha (punto 5).
  athlete_id uuid,
  alta_id uuid references public.altas_pendientes(id) on delete set null,
  coach_id uuid,
  tipo text not null,
  version text not null,
  otorgado boolean not null,
  texto text,
  origen text not null,
  tutor_nombre text,
  user_id uuid default auth.uid(),
  en timestamptz not null default clock_timestamp(),
  bloqueada_en timestamptz,
  constraint consentimientos_tipo check (tipo in ('terminos', 'salud', 'ia_salud')),
  constraint consentimientos_version_forma check (version ~ '^[a-z0-9.-]{1,40}$'),
  constraint consentimientos_texto_largo check (texto is null or char_length(texto) between 1 and 2000),
  constraint consentimientos_origen check (origen in ('alta', 'nexo', 'ajustes', 'migracion')),
  constraint consentimientos_tutor_largo check (tutor_nombre is null or char_length(tutor_nombre) <= 120),
  constraint consentimientos_de_alguien check (athlete_id is not null or alta_id is not null)
);

comment on table public.consentimientos is
  'Los consentimientos del atleta (términos, salud, IA con salud), uno por fila y sin reescribir: el vigente es la última fila por (athlete_id, tipo) — vista consentimientos_vigentes. athlete_id sin FK a propósito: al borrar la ficha las filas quedan bloqueadas (bloqueada_en) 3 años como prueba (art. 7.1 RGPD) y las quita consentimientos_purgar. Textos y versiones: lib/consentimientos/textos.ts (espejo en las dos apps).';
comment on column public.consentimientos.texto is
  'El texto literal que vio. NULL solo en las filas migradas del alta (su texto es el de esa versión en lib/altas/cuestionario.ts, historial de git).';
comment on column public.consentimientos.bloqueada_en is
  'La ficha se borró: la fila solo queda como prueba, invisible con sesión, hasta su purga.';

create index if not exists consentimientos_atleta_tipo_idx
  on public.consentimientos (athlete_id, tipo, en desc) where bloqueada_en is null;
create index if not exists consentimientos_alta_idx
  on public.consentimientos (alta_id) where alta_id is not null;
create index if not exists consentimientos_bloqueada_idx
  on public.consentimientos (bloqueada_en) where bloqueada_en is not null;

alter table public.consentimientos enable row level security;

-- Lo que pone la base (no se puede falsear desde el cliente: GRANT por columnas).
create or replace function public.fn_consentimientos_antes_de_insertar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.coach_id is null and new.athlete_id is not null then
    select a.coach_id into new.coach_id from public.athletes a where a.id = new.athlete_id;
  end if;
  new.user_id := coalesce(new.user_id, (select auth.uid()));
  return new;
end $$;

revoke all on function public.fn_consentimientos_antes_de_insertar() from public, anon, authenticated;

drop trigger if exists trg_consentimientos_antes_de_insertar on public.consentimientos;
create trigger trg_consentimientos_antes_de_insertar
  before insert on public.consentimientos
  for each row execute function public.fn_consentimientos_antes_de_insertar();

-- ── 2. Permisos y RLS ───────────────────────────────────────────────────────
revoke all on public.consentimientos from public, anon, authenticated;
grant select on public.consentimientos to authenticated;
grant insert (athlete_id, tipo, version, otorgado, texto, origen) on public.consentimientos to authenticated;

drop policy if exists consentimientos_atleta_select on public.consentimientos;
create policy consentimientos_atleta_select on public.consentimientos
  for select to authenticated
  using (bloqueada_en is null and athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]));

drop policy if exists consentimientos_coach_select on public.consentimientos;
create policy consentimientos_coach_select on public.consentimientos
  for select to authenticated
  using (bloqueada_en is null and athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

-- El atleta AÑADE a su ficha (dar o retirar); nunca a nombre de otro ni como «alta».
drop policy if exists consentimientos_atleta_insert on public.consentimientos;
create policy consentimientos_atleta_insert on public.consentimientos
  for insert to authenticated
  with check (
    athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[])
    and origen in ('nexo', 'ajustes')
    and texto is not null
  );

-- ── 3. El estado vigente: la última fila por (atleta, tipo) ─────────────────
create or replace view public.consentimientos_vigentes
with (security_invoker = true) as
select distinct on (c.athlete_id, c.tipo)
       c.athlete_id, c.tipo, c.version, c.otorgado, c.en, c.origen
  from public.consentimientos c
 where c.athlete_id is not null and c.bloqueada_en is null
 order by c.athlete_id, c.tipo, c.en desc, c.id;

comment on view public.consentimientos_vigentes is
  'El estado de cada consentimiento de cada atleta (la última fila). Con la RLS de quien consulta (security_invoker). Lo leen Nexo (pantalla al entrar, Ajustes › Privacidad) y el entrenador (ficha, filtro de salud de la IA: lib/consentimientos/).';

revoke all on public.consentimientos_vigentes from public, anon;
grant select on public.consentimientos_vigentes to authenticated;

-- ── 4. El alta: del alta a la ficha, y el alta que se borra ─────────────────
create or replace function public.fn_consentimientos_alta_a_ficha()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.athlete_id is not null and new.athlete_id is distinct from old.athlete_id then
    update public.consentimientos c
       set athlete_id = new.athlete_id,
           coach_id = coalesce(c.coach_id, new.coach_id)
     where c.alta_id = new.id and c.athlete_id is null;
  end if;
  return null;
end $$;

revoke all on function public.fn_consentimientos_alta_a_ficha() from public, anon, authenticated;

drop trigger if exists trg_consentimientos_alta_a_ficha on public.altas_pendientes;
create trigger trg_consentimientos_alta_a_ficha
  after update of athlete_id on public.altas_pendientes
  for each row execute function public.fn_consentimientos_alta_a_ficha();

-- Un alta que nunca llegó a ficha se lleva sus filas; las de una ficha se quedan
-- (la FK pone alta_id a NULL).
create or replace function public.fn_consentimientos_alta_borrada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.consentimientos c where c.alta_id = old.id and c.athlete_id is null;
  return old;
end $$;

revoke all on function public.fn_consentimientos_alta_borrada() from public, anon, authenticated;

drop trigger if exists trg_consentimientos_alta_borrada on public.altas_pendientes;
create trigger trg_consentimientos_alta_borrada
  before delete on public.altas_pendientes
  for each row execute function public.fn_consentimientos_alta_borrada();

-- ── 5. Al borrar la ficha: la prueba queda bloqueada ────────────────────────
create or replace function public.fn_consentimientos_al_borrar_ficha()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.consentimientos c
     set bloqueada_en = now()
   where c.athlete_id = old.id and c.bloqueada_en is null;
  return null;
end $$;

revoke all on function public.fn_consentimientos_al_borrar_ficha() from public, anon, authenticated;

drop trigger if exists trg_consentimientos_al_borrar_ficha on public.athletes;
create trigger trg_consentimientos_al_borrar_ficha
  after delete on public.athletes
  for each row execute function public.fn_consentimientos_al_borrar_ficha();

-- La purga de lo bloqueado (cron RGPD; el corte, 3 años, lo pone lib/rgpd/plazos.ts).
create or replace function public.consentimientos_purgar(p_secret text, p_bloqueada_antes_de timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v integer;
begin
  perform private.assert_webhook_secret('rgpd_purga', p_secret);
  if p_bloqueada_antes_de is null or p_bloqueada_antes_de > now() - interval '365 days' then
    raise exception 'consentimientos_purgar: corte fuera de rango' using errcode = '22023';
  end if;
  delete from public.consentimientos c
   where c.bloqueada_en is not null and c.bloqueada_en < p_bloqueada_antes_de;
  get diagnostics v = row_count;
  return v;
end $$;

comment on function public.consentimientos_purgar(text, timestamptz) is
  'Cron RGPD (secreto rgpd_purga): borra la prueba de consentimiento de fichas borradas antes del corte (3 años, lib/rgpd/plazos.ts). Devuelve cuántas filas.';

revoke all on function public.consentimientos_purgar(text, timestamptz) from public, anon, authenticated;

-- ── 6. Los datos de antes: el «sí» de salud de cada alta ────────────────────
insert into public.consentimientos
  (athlete_id, alta_id, coach_id, tipo, version, otorgado, texto, origen, tutor_nombre, user_id, en)
select ap.athlete_id, ap.id, ap.coach_id, 'salud',
       coalesce(ap.consentimiento_version, 'salud-sin-version'), true, null, 'alta',
       ap.tutor_nombre, null, ap.consentimiento_salud_en
  from public.altas_pendientes ap
 where ap.consentimiento_salud
   and not exists (select 1 from public.consentimientos c where c.alta_id = ap.id and c.tipo = 'salud');

-- ── 7. Enviar el alta con sus consentimientos ───────────────────────────────
-- Una sola lógica (la de 20261024200000 + los consentimientos); las dos
-- puertas públicas la llaman. `p_exigir_terminos`: la nueva exige términos y
-- salud en la lista; la antigua (Nexo desplegada) solo trae salud.
create or replace function private.enviar_alta_consentida(
  p_codigo text, p_datos jsonb, p_consentimiento boolean, p_version text,
  p_consentimientos jsonb, p_exigir_terminos boolean
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codigo text := lower(btrim(coalesce(p_codigo, '')));
  v_estado text;
  v_inv record;
  v_destino uuid;
  v_previa record;
  v_tutor text;
  v_datos jsonb := p_datos;
  v_alta uuid;
  v_c jsonb;
  v_tipos text[] := '{}';
begin
  v_estado := public.fn_estado_codigo_alta(v_codigo);
  if v_estado = 'enviada' then
    return 'ya_enviada';
  end if;
  if v_estado <> 'vigente' then
    return v_estado;
  end if;
  if p_version is null or p_version !~ '^[a-z0-9.-]{1,40}$' then
    return 'version_no_valida';
  end if;
  if not coalesce(p_consentimiento, false) then
    return 'sin_consentimiento';
  end if;

  -- La lista de consentimientos: forma, sin repetir tipo, y los obligatorios en «sí».
  if p_consentimientos is null or jsonb_typeof(p_consentimientos) <> 'array'
     or jsonb_array_length(p_consentimientos) > 3 then
    return 'datos_no_validos';
  end if;
  for v_c in select * from jsonb_array_elements(p_consentimientos) loop
    if jsonb_typeof(v_c) <> 'object'
       or coalesce(v_c ->> 'tipo', '') not in ('terminos', 'salud', 'ia_salud')
       or (v_c ->> 'tipo') = any (v_tipos)
       or coalesce(v_c ->> 'version', '') !~ '^[a-z0-9.-]{1,40}$'
       or jsonb_typeof(v_c -> 'otorgado') is distinct from 'boolean'
       or (v_c ? 'texto' and jsonb_typeof(v_c -> 'texto') <> 'null'
           and (jsonb_typeof(v_c -> 'texto') <> 'string' or char_length(v_c ->> 'texto') not between 1 and 2000)) then
      return 'datos_no_validos';
    end if;
    v_tipos := v_tipos || (v_c ->> 'tipo');
  end loop;
  if not exists (select 1 from jsonb_array_elements(p_consentimientos) e
                  where e ->> 'tipo' = 'salud' and (e ->> 'otorgado')::boolean) then
    return 'sin_consentimiento';
  end if;
  if p_exigir_terminos and not exists (select 1 from jsonb_array_elements(p_consentimientos) e
                  where e ->> 'tipo' = 'terminos' and (e ->> 'otorgado')::boolean) then
    return 'sin_terminos';
  end if;

  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    return 'datos_no_validos';
  end if;
  if octet_length(p_datos::text) > 16384 then
    return 'demasiado_grande';
  end if;
  if jsonb_typeof(p_datos -> 'first_name') is distinct from 'string'
     or jsonb_typeof(p_datos -> 'last_name') is distinct from 'string'
     or char_length(btrim(p_datos ->> 'first_name')) not between 1 and 80
     or char_length(btrim(p_datos ->> 'last_name')) not between 1 and 120 then
    return 'datos_no_validos';
  end if;
  v_tutor := nullif(btrim(coalesce(p_datos -> 'tutor' ->> 'nombre', '')), '');
  if v_tutor is not null and char_length(v_tutor) > 120 then
    return 'datos_no_validos';
  end if;

  -- En un grupo manda el grupo: lo suyo se guarda vacío, diga lo que diga el envío.
  if public.fn_alta_es_de_grupo(v_codigo) then
    v_datos := v_datos || jsonb_build_object(
      'available_days', '[]'::jsonb,
      'includes_gym', false,
      'pool_length_m', null,
      'pool_days', '[]'::jsonb,
      'material_gym', '[]'::jsonb
    );
  end if;

  -- Bloquea la invitación: dos envíos a la vez no crean dos altas ni se saltan el límite.
  select i.id, i.coach_id, i.tipo, i.grupo_id, i.caduca_en, i.usos, i.usos_maximos, i.athlete_id
    into v_inv from public.alta_invitaciones i where i.codigo = v_codigo for update;

  if v_inv.tipo = 'grupo' then
    if v_inv.usos_maximos is not null and v_inv.usos >= v_inv.usos_maximos then
      return 'usada';
    end if;
    insert into public.alta_invitaciones (coach_id, grupo_id, caduca_en, tipo, padre_id)
    values (v_inv.coach_id, v_inv.grupo_id, v_inv.caduca_en, 'individual', v_inv.id)
    returning id into v_destino;
    update public.alta_invitaciones set usos = usos + 1 where id = v_inv.id;
  else
    v_destino := v_inv.id;
    select a.estado, a.reabierta into v_previa from public.altas_pendientes a where a.invitacion_id = v_destino;
    if found and v_previa.estado <> 'pendiente' then
      return 'usada';
    end if;
    if found and not v_previa.reabierta then
      return 'ya_enviada';
    end if;
  end if;

  -- Las columnas de consentimiento del alta quedan como registro del envío; el
  -- estado vive en `consentimientos` (abajo).
  insert into public.altas_pendientes
    (invitacion_id, coach_id, datos, consentimiento_salud, consentimiento_salud_en, consentimiento_version, tutor_nombre)
  values (v_destino, v_inv.coach_id, v_datos, true, now(), p_version, v_tutor)
  on conflict (invitacion_id) do update
    set datos = excluded.datos,
        consentimiento_salud = true,
        consentimiento_salud_en = excluded.consentimiento_salud_en,
        consentimiento_version = excluded.consentimiento_version,
        tutor_nombre = excluded.tutor_nombre,
        reabierta = false,
        actualizada_en = now()
    where public.altas_pendientes.estado = 'pendiente'
  returning id into v_alta;

  -- Una fila por consentimiento. Si el enlace completa una ficha que ya
  -- existe, van a ella directamente; si no, al alta (y a la ficha al crearla).
  insert into public.consentimientos
    (athlete_id, alta_id, coach_id, tipo, version, otorgado, texto, origen, tutor_nombre, user_id)
  select v_inv.athlete_id, v_alta, v_inv.coach_id, e ->> 'tipo', e ->> 'version', (e ->> 'otorgado')::boolean,
         nullif(e ->> 'texto', ''), 'alta', v_tutor, (select auth.uid())
    from jsonb_array_elements(p_consentimientos) e;

  return 'enviada';
end $$;

revoke all on function private.enviar_alta_consentida(text, jsonb, boolean, text, jsonb, boolean) from public, anon, authenticated;

-- La puerta nueva (Nexo con la pantalla de consentimientos).
create or replace function public.enviar_alta(
  p_codigo text, p_datos jsonb, p_consentimiento boolean, p_version text, p_consentimientos jsonb
) returns text
language sql
security definer
set search_path = ''
as $$
  select private.enviar_alta_consentida(p_codigo, p_datos, p_consentimiento, p_version, p_consentimientos, true);
$$;

revoke all on function public.enviar_alta(text, jsonb, boolean, text, jsonb) from public;
grant execute on function public.enviar_alta(text, jsonb, boolean, text, jsonb) to anon, authenticated;

-- La puerta de antes (la Nexo desplegada): mismo contrato, su «sí» de salud también aquí.
create or replace function public.enviar_alta(p_codigo text, p_datos jsonb, p_consentimiento boolean, p_version text)
returns text
language sql
security definer
set search_path = ''
as $$
  select private.enviar_alta_consentida(
    p_codigo, p_datos, p_consentimiento, p_version,
    jsonb_build_array(jsonb_build_object('tipo', 'salud', 'version', p_version, 'otorgado', coalesce(p_consentimiento, false))),
    false);
$$;

revoke all on function public.enviar_alta(text, jsonb, boolean, text) from public;
grant execute on function public.enviar_alta(text, jsonb, boolean, text) to anon, authenticated;

commit;
