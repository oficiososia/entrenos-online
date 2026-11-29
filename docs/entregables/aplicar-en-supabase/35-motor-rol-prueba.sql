-- =============================================================================
-- 20261129100000 · PREPARAR CARRERA — EL MOTOR ADMITE LA CUENTA DE PRUEBA
-- (QA de Competiciones, 29-nov-2026, B1).
--
-- SIN APLICAR. SOLO CREA Y REEMPLAZA (ni un `drop` ni un `delete`, tampoco
-- dentro de funciones): vale por el MCP de Supabase. Se puede pegar dos veces.
-- VA DESPUÉS DE LA 30 → 34. Copia idéntica:
-- docs/entregables/aplicar-en-supabase/35-motor-rol-prueba.sql. Probada en
-- PGlite sobre la cadena 24 → 35: lib/preparacion-carrera/migracion-rol-prueba.test.ts.
--
-- EL FALLO: el motor exigía `fn_is_coach_or_admin()` (role coach|admin) en
-- tres sitios, y la cuenta de PRUEBA (role 'prueba', la que usan los agentes
-- para verificar en pantalla) no podía lanzar, generar, enmendar, aprobar,
-- entregar, rechazar ni leer nada:
--   1. public.informe_carrera_lanzar           (el primer `if`)
--   2. private.informe_es_del_entrenador       (la usan informe_quien → todas
--      las RPC del entrenador de la 30 a la 34, y fn_informe_es_del_entrenador
--      → la RLS de versiones, enmiendas y entregas)
--   3. la política informes_carrera_dueno_select (externos y guías)
-- Ninguna otra RPC de la 30 a la 34 mira el rol: todas pasan por (2).
--
-- EL ARREGLO: las tres pasan a `public.fn_es_entrenador()` (role coach, admin
-- o prueba; seguridad oct-2026, A3). Es la regla del resto de la app
-- (20261024120000_rol_prueba_y_alta_cerrada.sql): el rol solo dice «es una
-- cuenta de entrenador»; lo que puede ver y tocar lo aísla `coach_id =
-- auth.uid()` (sus atletas por `fn_mis_atletas_gestionados_ids()`, que es
-- `athletes.coach_id = auth.uid()`; sus externos y guías por `coach_id`). Así
-- la cuenta de prueba trabaja sobre SUS atletas `is_test` y SUS expedientes, y
-- NADA de un entrenador real: ni lo lee ni lo lanza ni lo toca. El rol
-- 'prueba' sigue sin escribir en la biblioteca común (esa pide coach|admin).
-- Al entrenador real no le cambia nada.
-- =============================================================================

begin;

-- ── 1 y 2. Quién es el entrenador de un expediente (UN sitio) ───────────────

-- Verdadero si quien llama es una cuenta de entrenador (coach, admin o prueba)
-- y el expediente es suyo: el de un atleta, si lo gestiona HOY; el que no
-- tiene atleta (externo, guía, petición), si es su coach_id.
create or replace function private.informe_es_del_entrenador(p_informe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.fn_es_entrenador(), false)
     and exists (
       select 1 from public.informes_carrera i
        where i.id = p_informe_id
          and case when i.athlete_id is not null
                   then i.athlete_id = any (public.fn_mis_atletas_gestionados_ids())
                   else i.coach_id is not null and i.coach_id = (select auth.uid())
              end);
$$;
revoke all on function private.informe_es_del_entrenador(uuid) from public, anon, authenticated;

-- ── 3. La política de los expedientes sin atleta (externos y guías) ─────────

alter policy informes_carrera_dueno_select on public.informes_carrera
  using (athlete_id is null and coach_id = (select auth.uid()) and (select public.fn_es_entrenador()));

-- ── 1. Lanzar (idéntica a la de la 30 salvo el primer `if`) ─────────────────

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
  if not coalesce(public.fn_es_entrenador(), false) then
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

commit;
