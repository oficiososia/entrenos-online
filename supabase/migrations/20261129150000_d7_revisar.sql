-- =============================================================================
-- 20261129150000 · PREPARAR CARRERA — LOS ARREGLOS LEGALES DEL MOTOR Y DEL
-- ENTRENADOR (29-nov-2026; docs/legal/preparar-carrera/VALIDACION-DATOS.md §11
-- y las decisiones del dueño al final de AUDITORIA-2026-11.md).
--
-- SIN APLICAR. SOLO CREA, AÑADE Y REEMPLAZA (ni un `drop` ni un `delete`,
-- tampoco dentro de funciones): vale por el MCP de Supabase. Se puede pegar dos
-- veces. VA DESPUÉS DE LA 36 (productos). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/39-d7-revisar-y-encargo.sql. Probada en
-- PGlite sobre la cadena 24 → 36: lib/preparacion-carrera/migracion-d7-revisar.test.ts.
--
--   1. LA D-7, `revisar` POR DEFECTO (P-1 del dueño; privacidad por defecto,
--      art. 25.2 RGPD). La columna `informes_carrera.d7_modo` ya nacía con
--      `default 'revisar'` (la 30); lo que faltaba es `informe_aprobar` SIN
--      modo, que ponía `sola_si_no_cambia`. Ahora pone `revisar` (la guía,
--      `sin_d7`). Igual que la de la 32 salvo esa línea. Las filas que ya
--      tienen un modo no se tocan: lo eligió el entrenador al aprobar, y la D-7
--      que sale sola ya solo sale con el texto aprobado (regenerar-d7.ts).
--   2. EL NOMBRE LIBRE DEL PRODUCTO sin salud ni dieta (VALIDACION-DATOS §5,
--      art. 9 RGPD): `private.producto_nombre_libre_valido` rechaza un nombre
--      con «gluten», «lactosa», «diabet», «vegan»… (la MISMA lista y las MISMAS
--      tildes que `TERMINOS_DE_SALUD_EN_EL_NOMBRE` y `TILDES` de productos.ts;
--      un test las compara). El código ya lo deja en null antes de mandarlo; la
--      base no lo guarda si algo se cuela.
--   3. EL ENCARGO DEL TRATAMIENTO (art. 28 RGPD; LOPDGDD art. 73.k: tratar sin
--      contrato es infracción GRAVE; VALIDACION-DATOS §3.3): tabla nueva
--      `encargos_del_entrenador` (una fila por aceptación, con la versión, el
--      texto literal y la fecha; nadie la cambia ni la borra con sesión), la
--      versión vigente en UN sitio de la base (`private.encargo_version_vigente`,
--      la misma que `VERSION_ENCARGO` de lib/consentimientos/encargo.ts: un
--      test lo vigila) y la RPC `encargo_aceptar`. Sin el encargo vigente
--      aceptado, `informe_carrera_lanzar` no lanza (`sin_encargo`).
--   4. LAS PERSONAS EXTERNAS (VALIDACION-DATOS §2 y §6): solo con 14 o más y a
--      petición suya. `informe_carrera_lanzar` pide, para un externo, el tramo
--      de edad (`18_o_mas` · `14_a_17`; con menos de 14 no hay externo) y la
--      versión vigente de la casilla «Esta persona me lo ha pedido y la he
--      informado» (`private.externo_aviso_version`, la misma que
--      `VERSION_AVISO_DEL_EXTERNO` de lib/preparacion-carrera/pintar-aviso-del-externo.ts).
--      Las dos se guardan en el expediente (columnas nuevas `externo_edad`,
--      `externo_aviso_version`, `externo_aviso_at`). `p_adulto` tiene que
--      cuadrar con el tramo. Igual que la de la 35 salvo lo marcado «(39)».
-- =============================================================================

begin;

-- ── 1. La D-7: `revisar` por defecto ────────────────────────────────────────

alter table public.informes_carrera alter column d7_modo set default 'revisar';

comment on column public.informes_carrera.d7_modo is
  'MOTOR-UNICO.md §3.5 + P-1 (29-nov): revisar (por defecto) · sola_si_no_cambia (marcado a mano; sale sola solo con el texto aprobado) · sin_d7 (por defecto en la guía).';

-- Igual que la de la 32 salvo el modo por defecto.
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
  -- (39) P-1: si el entrenador no elige, la D-7 queda por revisar; la guía, sin D-7.
  return private.informe_aplicar_aprobacion(p_informe_id, p_n, p_final, p_hash, 'manual', v_uid,
    coalesce(p_d7_modo, case when v_tipo = 'guia' then 'sin_d7' else 'revisar' end), 'informe_aprobar');
end $$;

revoke all on function public.informe_aprobar(uuid, integer, jsonb, text, text) from public, anon;
grant execute on function public.informe_aprobar(uuid, integer, jsonb, text, text) to authenticated, service_role;

-- ── 2. El nombre libre del producto, sin salud ni dieta ─────────────────────

-- Igual que la de la 36 más la última condición: el nombre en minúsculas y sin
-- tildes no lleva ninguno de los trozos de `TERMINOS_DE_SALUD_EN_EL_NOMBRE`.
create or replace function private.producto_nombre_libre_valido(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and char_length(p) <= 40
     and char_length(btrim(p)) >= 1
     and p ~ '^[A-Za-z0-9À-ÖØ-öø-ÿ .,''+()/%-]+$'
     and p !~* 'www\.'
     and p !~ '\+?[0-9](?:[ .-]?[0-9]){8,}'
     and lower(translate(p, 'àáâãäåèéêëìíîïòóôõöùúûüýÿñçÀÁÂÃÄÅÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÝÑÇ', 'aaaaaaeeeeiiiiooooouuuuyyncaaaaaaeeeeiiiiooooouuuuync'))
         !~ '(gluten|celiac|celiaq|lactosa|lactose|diabet|alerg|intoleran|vegan|vegetarian|sin azucar|sugar free|hipertens|sin sal|colesterol|insulin|glucemi|halal|kosher|embaraz|lactancia|fodmap|dieta|farmac|medicament)';
$$;
revoke all on function private.producto_nombre_libre_valido(text) from public, anon, authenticated;

-- ── 3. El encargo del tratamiento (art. 28) ─────────────────────────────────

-- La versión vigente del texto (lib/consentimientos/encargo.ts, `VERSION_ENCARGO`).
-- Cambiar una coma del texto es una versión nueva: se cambia aquí y allí.
create or replace function private.encargo_version_vigente()
returns text
language sql
immutable
set search_path = ''
as $$ select 'encargo-2026-11-29.1'::text $$;
revoke all on function private.encargo_version_vigente() from public, anon, authenticated;

create table if not exists public.encargos_del_entrenador (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null,
  version text not null,
  texto text not null,
  aceptado_at timestamptz not null default now(),
  constraint encargos_version_forma check (version ~ '^[a-z0-9.-]{1,40}$'),
  constraint encargos_texto_largo check (char_length(texto) between 200 and 12000)
);

comment on table public.encargos_del_entrenador is
  'El contrato de encargo del tratamiento (art. 28 RGPD) aceptado por cada entrenador al entrar en Ajustes: una fila por aceptación, con la versión y el texto literal (prueba, art. 28.9). Nadie la cambia ni la borra con sesión. Texto: lib/consentimientos/encargo.ts y docs/legal/preparar-carrera/CONTRATO-ENCARGADO.md.';

create index if not exists encargos_del_entrenador_coach_idx on public.encargos_del_entrenador (coach_id, aceptado_at desc);

alter table public.encargos_del_entrenador enable row level security;
revoke all on public.encargos_del_entrenador from public, anon, authenticated;
grant select on public.encargos_del_entrenador to authenticated;
grant all on public.encargos_del_entrenador to service_role;

-- Cada entrenador ve las suyas (y nada más). Sin política de escritura: solo la RPC.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'encargos_del_entrenador' and policyname = 'encargos_del_entrenador_select') then
    create policy encargos_del_entrenador_select on public.encargos_del_entrenador
      for select to authenticated
      using (coach_id = (select auth.uid()));
  end if;
end $$;

-- ¿Tiene aceptada la versión vigente?
create or replace function private.encargo_aceptado(p_coach uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_coach is not null and exists (
    select 1 from public.encargos_del_entrenador e
     where e.coach_id = p_coach and e.version = private.encargo_version_vigente());
$$;
revoke all on function private.encargo_aceptado(uuid) from public, anon, authenticated;

-- EL ENTRENADOR acepta el encargo: solo la versión vigente, con su texto; una
-- vez por versión (si ya está, devuelve la que había).
create or replace function public.encargo_aceptar(p_version text, p_texto text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null or not coalesce(public.fn_es_entrenador(), false) then
    raise exception 'encargo_aceptar: no_es_tuyo' using errcode = '42501';
  end if;
  if p_version is distinct from private.encargo_version_vigente() then
    raise exception 'encargo_aceptar: version_vieja' using errcode = '22023';
  end if;
  if p_texto is null or char_length(p_texto) not between 200 and 12000 then
    raise exception 'encargo_aceptar: texto_no_valido' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('encargo:' || v_uid::text, 0));
  select e.id into v_id from public.encargos_del_entrenador e
   where e.coach_id = v_uid and e.version = p_version
   order by e.aceptado_at limit 1;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.encargos_del_entrenador (coach_id, version, texto)
  values (v_uid, p_version, p_texto)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.encargo_aceptar(text, text) from public, anon;
grant execute on function public.encargo_aceptar(text, text) to authenticated, service_role;

-- ── 4. Las personas externas ────────────────────────────────────────────────

-- La versión vigente de la casilla del entrenador al lanzar un externo
-- (lib/preparacion-carrera/pintar-aviso-del-externo.ts, `VERSION_AVISO_DEL_EXTERNO`).
create or replace function private.externo_aviso_version()
returns text
language sql
immutable
set search_path = ''
as $$ select 'externo-aviso-2026-11-29.1'::text $$;
revoke all on function private.externo_aviso_version() from public, anon, authenticated;

alter table public.informes_carrera add column if not exists externo_edad text;
alter table public.informes_carrera add column if not exists externo_aviso_version text;
alter table public.informes_carrera add column if not exists externo_aviso_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'informes_carrera_externo_edad') then
    alter table public.informes_carrera add constraint informes_carrera_externo_edad
      check (externo_edad is null or externo_edad in ('18_o_mas', '14_a_17'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'informes_carrera_externo_aviso_forma') then
    alter table public.informes_carrera add constraint informes_carrera_externo_aviso_forma
      check (externo_aviso_version is null or externo_aviso_version ~ '^[a-z0-9.-]{1,40}$');
  end if;
end $$;

comment on column public.informes_carrera.externo_edad is
  'Solo del externo (39): el tramo que dijo el entrenador al lanzar (18_o_mas · 14_a_17). Con menos de 14 no hay externo (VALIDACION-DATOS §6).';
comment on column public.informes_carrera.externo_aviso_version is
  'Solo del externo (39): la versión de la casilla «Esta persona me lo ha pedido y la he informado» que marcó el entrenador al lanzar (art. 13 RGPD; la prueba, VALIDACION-DATOS §2).';

-- Lanzar: igual que la de la 35 salvo lo marcado «(39)».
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
  v_edad text;
  v_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  if not coalesce(public.fn_es_entrenador(), false) then
    raise exception 'informe_carrera_lanzar: no_es_tuyo' using errcode = '42501';
  end if;
  -- (39) Sin el encargo del tratamiento vigente aceptado, no se trata nada (art. 28; LOPDGDD 73.k).
  if not private.encargo_aceptado(v_uid) then
    raise exception 'informe_carrera_lanzar: sin_encargo' using errcode = '42501';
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
    -- (39) Solo con 14 o más, y `p_adulto` cuadra con el tramo (VALIDACION-DATOS §6).
    v_edad := case when jsonb_typeof(p_destino -> 'edad') = 'string' then p_destino ->> 'edad' end;
    if v_edad is null or v_edad not in ('18_o_mas', '14_a_17')
       or p_adulto is distinct from (v_edad = '18_o_mas') then
      raise exception 'informe_carrera_lanzar: edad_no_valida' using errcode = '22023';
    end if;
    -- (39) La casilla del entrenador, en su versión vigente (art. 13; VALIDACION-DATOS §2).
    if (p_destino ->> 'aviso') is distinct from private.externo_aviso_version() then
      raise exception 'informe_carrera_lanzar: sin_aviso_del_externo' using errcode = '22023';
    end if;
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
           rechazado_at = null, rechazo_motivo = null,
           -- (39) La prueba de la casilla, la de este lanzamiento.
           externo_edad = case when v_tipo = 'externo' then v_edad else i.externo_edad end,
           externo_aviso_version = case when v_tipo = 'externo' then p_destino ->> 'aviso' else i.externo_aviso_version end,
           externo_aviso_at = case when v_tipo = 'externo' then now() else i.externo_aviso_at end
     where i.id = v_id;
    return v_id;
  end if;

  begin
    insert into public.informes_carrera
      (athlete_id, carrera_id, catalogo_id, fecha_carrera, coach_id, tipo, etiqueta, adulto,
       origen, solicitud, solicitado_at, solicitado_por,
       externo_edad, externo_aviso_version, externo_aviso_at)
    values (v_athlete, v_carrera, v_catalogo, v_fecha,
            case when v_tipo = 'atleta' then (select a.coach_id from public.athletes a where a.id = v_athlete) else v_uid end,
            case when v_tipo = 'guia' then 'guia' else 'personal' end,
            v_etiqueta, case when v_tipo = 'guia' then null else p_adulto end,
            'entrenador', v_r, now(), v_uid,
            -- (39)
            case when v_tipo = 'externo' then v_edad end,
            case when v_tipo = 'externo' then p_destino ->> 'aviso' end,
            case when v_tipo = 'externo' then now() end)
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

commit;
