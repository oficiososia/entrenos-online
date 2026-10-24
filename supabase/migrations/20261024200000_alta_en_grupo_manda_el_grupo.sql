-- EN UN GRUPO MANDA EL GRUPO (decisión del entrenador, 24-oct-2026).
--
-- Al atleta de un grupo el cuestionario de alta ya no le pregunta los días,
-- el gimnasio ni la piscina: los pone el grupo (días, horas, ciclo y
-- `athlete_groups.pool_length_m`; el gimnasio, su plan). Es atleta de grupo
-- si el enlace lleva grupo (el de grupo, sus hijas o uno suelto con grupo)
-- o si es «para completar» de una ficha que ya es miembro de un grupo.
--
-- ADITIVA: dos funciones nuevas y `enviar_alta` reescrita con el mismo
-- contrato (mismos argumentos, mismos resultados). Lo único nuevo es que, si
-- el enlace es de grupo, lo que manda el grupo se GUARDA VACÍO aunque llegue
-- (la app del atleta ya no lo manda; esto cubre a quien llame a mano):
--   available_days = [], includes_gym = false, pool_length_m = null,
--   pool_days = [], material_gym = [].
-- Es la misma lista que `MANDA_EL_GRUPO` en `lib/altas/cuestionario.ts` y la
-- misma regla que `esDeGrupo` en `lib/altas/bandeja-queries.ts`.

-- ── 1. La regla, interna ─────────────────────────────────────────────────────
create or replace function public.fn_alta_es_de_grupo(p_codigo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select i.grupo_id is not null
        or (i.athlete_id is not null
            and exists (select 1 from public.athlete_group_members m where m.athlete_id = i.athlete_id))
      from public.alta_invitaciones i
     where i.codigo = lower(btrim(coalesce(p_codigo, '')))
  ), false);
$$;

revoke all on function public.fn_alta_es_de_grupo(text) from public, anon, authenticated;

-- ── 2. Lo que la app del atleta pregunta al leer el enlace ───────────────────
-- Solo un sí o un no, y solo de un código vigente (de otro, `false`).
create or replace function public.alta_es_de_grupo(p_codigo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fn_estado_codigo_alta(p_codigo) = 'vigente' and public.fn_alta_es_de_grupo(p_codigo);
$$;

revoke all on function public.alta_es_de_grupo(text) from public;
grant execute on function public.alta_es_de_grupo(text) to anon, authenticated;

-- ── 3. Enviar: lo que manda el grupo se guarda vacío ─────────────────────────
create or replace function public.enviar_alta(p_codigo text, p_datos jsonb, p_consentimiento boolean, p_version text)
returns text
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
  select i.id, i.coach_id, i.tipo, i.grupo_id, i.caduca_en, i.usos, i.usos_maximos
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
    where public.altas_pendientes.estado = 'pendiente';

  return 'enviada';
end $$;

revoke all on function public.enviar_alta(text, jsonb, boolean, text) from public;
grant execute on function public.enviar_alta(text, jsonb, boolean, text) to anon, authenticated;
