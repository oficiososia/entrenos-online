-- ============================================================================
-- 20261110110000 · DERECHOS DEL ATLETA: EL COPILOTO AL BORRAR Y LA DESCARGA COMPLETA
--
-- SIN APLICAR (la aplica el dueño, a mano en el SQL Editor; idempotente).
-- Copia idéntica: docs/entregables/aplicar-en-supabase/14-derechos.sql.
-- Probada en PGlite: lib/rgpd/migracion-derechos.test.ts.
-- Va DESPUÉS de 20261101180000_rgpd_borrado_y_plazos.sql (redefine su función
-- de borrado) y DESPUÉS de 20261110100000_consentimientos.sql (le da al cron
-- permiso para `consentimientos_purgar`; si se pega antes, ese paso no hace
-- nada y hay que volver a pegar esta).
--
-- POR QUÉ (auditoría docs/legal/AUDITORIA-CUMPLIMIENTO-2026-11-10.md):
--   R-06(1) Supresión incompleta (RGPD art. 17): las conversaciones del
--           copiloto del entrenador guardan, en los resultados de sus
--           herramientas (`ai_messages.tool_calls`), el perfil del atleta con
--           su salud, y NO se borraban al borrarlo (cuelgan del usuario del
--           entrenador, no de la ficha).
--   R-05    «Descargar mis datos» (arts. 15 y 20) no podía leer las tablas que
--           el atleta no ve con su sesión (solo tienen policy del entrenador):
--           lesiones (¡salía vacía en silencio!), ajustes y decisiones por
--           lesión, progreso por familia, cambios de su hueco en el plan del
--           grupo, decisiones de la sugerencia del plan, su identidad en el
--           corpus, los avisos push del grupo que recibió y sus referencias
--           de las metas del mes.
--
-- QUÉ HACE:
--   1. `private.rgpd_borrar_atleta_interno` (el borrado ÚNICO de las tres
--      puertas: entrenador, el propio atleta y el cron de plazos) gana un paso
--      antes de borrar la ficha: EL COPILOTO.
--        · Se BORRAN los mensajes del copiloto (de cualquier entrenador) cuyo
--          contenido, resultados de herramientas o citas llevan el id de la
--          ficha: son los que leyeron sus datos.
--        · Su NOMBRE COMPLETO («Nombre Apellidos», sin distinguir mayúsculas)
--          se sustituye por «[atleta borrado]» en el resto: mensajes, títulos
--          de conversación, transcripciones de voz y motivos de propuestas.
--      Lo cuenta en el resultado (`copiloto`). El resto del borrado no cambia.
--      LÍMITE CONOCIDO: un mensaje que lo nombre solo por el nombre de pila o
--      con otra grafía no se detecta (borrar todo «Ana» rompería las
--      conversaciones de otras Anas). El plazo general del copiloto (p. ej.
--      90 días) es una DECISIÓN del responsable: docs/legal/PENDIENTE-DUENO.md.
--   2. LA PRUEBA DEL CONSENTIMIENTO: NO se toca aquí. Con
--      20261110100000_consentimientos.sql aplicada, al borrar la ficha un
--      disparador deja sus filas de `public.consentimientos` BLOQUEADAS (tipo,
--      versión, texto, fecha, origen, tutor) 3 años y luego las purga el cron:
--      es lo que dice la política §9. Sin ella, no queda nada (como hasta hoy).
--      Las filas de `altas_pendientes` (con el cuestionario) se siguen borrando.
--   3. `public.rgpd_mis_datos_privados(tabla, desde, cuantas)`: el atleta lee,
--      por páginas de como mucho 1000 filas y en orden estable, SUS filas de
--      una lista CERRADA de tablas sin lectura propia. SECURITY DEFINER,
--      filtrado por `fn_mis_atletas_ids()` (sus fichas por `auth.uid()`),
--      solo `authenticated`. Lo usa `lib/rgpd/mis-datos-queries.ts` de Nexo.
--   4. EXECUTE de `consentimientos_purgar` para `anon` (el cron, con secreto):
--      la 20261110100000 no lo daba y la prueba no se purgaba nunca.
--
-- QUÉ PASA SIN APLICARLA, CON EL CÓDIGO NUEVO: el borrado funciona igual que
-- hoy (sin el paso del copiloto); la descarga sale con esas secciones en
-- `incompletos` («aún no activada en la base»), nunca como vacías.
--
-- VUELTA ATRÁS (a mano):
--   drop function if exists public.rgpd_mis_datos_privados(text, integer, integer);
--   y volver a pegar la sección 3 de 20261101180000_rgpd_borrado_y_plazos.sql.
-- ============================================================================

begin;

create schema if not exists private;

-- ── 1. El borrado completo, con el copiloto ─────────────────────────────────
create or replace function private.rgpd_borrar_atleta_interno(p_athlete_id uuid, p_solicitado_por uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid;
  v_foto    text;
  v_usuario text := 'sin_usuario';
  v_id      text := p_athlete_id::text;
  v_nombre  text;
  v_patron  text;
  v_borrados integer := 0;
  v_anonimizados integer := 0;
  v_n       integer;
begin
  select a.user_id, a.photo_path,
         nullif(btrim(regexp_replace(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, ''), '\s+', ' ', 'g')), '')
    into v_user, v_foto, v_nombre
    from public.athletes a where a.id = p_athlete_id
     for update;
  if not found then
    return jsonb_build_object('athlete_id', p_athlete_id, 'borrado', false, 'usuario', 'sin_usuario', 'ficheros', '[]'::jsonb);
  end if;

  -- a) Sus ficheros, a la cola (los quita la API de Storage después).
  insert into private.rgpd_ficheros_por_borrar (bucket, path, solicitado_por)
  select f.bucket, f.path, p_solicitado_por from (
  select 'chat-adjuntos' as bucket, o.name as path from storage.objects o
   where o.bucket_id = 'chat-adjuntos' and o.name like v_id || '/%'
  union
  select 'chat-adjuntos', m.attachment_path from public.coach_athlete_messages m
   where m.athlete_id = p_athlete_id and m.attachment_path is not null
  union
  select 'athlete-photos', o.name from storage.objects o
   where o.bucket_id = 'athlete-photos' and (storage.foldername(o.name))[2] = v_id
  union
  select 'athlete-photos', v_foto where v_foto is not null
  ) f
  on conflict (bucket, path) do update
    set solicitado_por = excluded.solicitado_por, hasta = now() + interval '15 minutes';

  -- b) Su alta: las invitaciones que eran SOLO suyas (nunca la de grupo, que
  --    sirve a muchos) se llevan sus altas en cascada; luego las altas que
  --    queden con su ficha. (La prueba del consentimiento, si existe
  --    `public.consentimientos`, NO cuelga de aquí: la bloquea su disparador
  --    al borrar la ficha.)
  delete from public.alta_invitaciones i
   where i.tipo <> 'grupo'
     and (i.athlete_id = p_athlete_id
          or i.id in (select ap.invitacion_id from public.altas_pendientes ap where ap.athlete_id = p_athlete_id));
  delete from public.altas_pendientes ap where ap.athlete_id = p_athlete_id;

  -- c) EL COPILOTO (R-06): fuera los mensajes que leyeron sus datos, y su
  --    nombre completo del resto. Antes de borrar la ficha (hacen falta su id
  --    y su nombre).
  delete from public.ai_messages m
   where strpos(coalesce(m.tool_calls::text, ''), v_id) > 0
      or strpos(coalesce(m.citations::text, ''), v_id) > 0
      or strpos(coalesce(m.content, ''), v_id) > 0;
  get diagnostics v_borrados = row_count;

  -- Solo con nombre Y apellido y algo de longitud: un nombre suelto se
  -- confundiría con otras personas.
  if v_nombre is not null and strpos(v_nombre, ' ') > 0 and char_length(v_nombre) >= 5 then
    -- Cada carácter que no es letra, número o espacio, escapado: el nombre va
    -- literal dentro de la expresión regular.
    v_patron := regexp_replace(v_nombre, '([^[:alnum:][:space:]])', '\\\1', 'g');

    update public.ai_messages m
       set content = regexp_replace(m.content, v_patron, '[atleta borrado]', 'gi')
     where m.content ~* v_patron;
    get diagnostics v_n = row_count;
    v_anonimizados := v_anonimizados + v_n;

    update public.ai_conversations c
       set title = regexp_replace(c.title, v_patron, '[atleta borrado]', 'gi')
     where c.title ~* v_patron;
    get diagnostics v_n = row_count;
    v_anonimizados := v_anonimizados + v_n;

    update public.ai_voice_transcripts t
       set text = regexp_replace(t.text, v_patron, '[atleta borrado]', 'gi')
     where t.text ~* v_patron;
    get diagnostics v_n = row_count;
    v_anonimizados := v_anonimizados + v_n;

    update public.ai_workout_proposals p
       set rationale = regexp_replace(p.rationale, v_patron, '[atleta borrado]', 'gi')
     where p.rationale ~* v_patron;
    get diagnostics v_n = row_count;
    v_anonimizados := v_anonimizados + v_n;
  end if;

  -- d) La ficha, y con ella todo lo que cuelga en cascada.
  delete from public.athletes a where a.id = p_athlete_id;

  -- e) Su usuario, salvo que sea entrenador (cuentas mixtas).
  if v_user is not null then
    if exists (select 1 from public.profiles p where p.id = v_user)
       or exists (select 1 from public.athletes a where a.coach_id = v_user) then
      v_usuario := 'conservado_entrenador';
    else
      begin
        -- La única FK a auth.users sin `on delete` que puede apuntar a un atleta.
        update public.athlete_goal_events set created_by = null where created_by = v_user;
        delete from auth.users u where u.id = v_user;
        v_usuario := 'borrado';
      exception when foreign_key_violation then
        v_usuario := 'conservado_fk';
      end;
    end if;
  end if;

  return jsonb_build_object(
    'athlete_id', p_athlete_id,
    'borrado', true,
    'usuario', v_usuario,
    'copiloto', jsonb_build_object('mensajes_borrados', v_borrados, 'textos_anonimizados', v_anonimizados),
    'ficheros', coalesce((
      select jsonb_agg(jsonb_build_object('bucket', q.bucket, 'path', q.path) order by q.bucket, q.path)
        from private.rgpd_ficheros_por_borrar q
       where (q.bucket = 'chat-adjuntos' and q.path like v_id || '/%')
          or (q.bucket = 'athlete-photos' and ((storage.foldername(q.path))[2] = v_id or q.path = v_foto))
    ), '[]'::jsonb)
  );
end $$;

revoke all on function private.rgpd_borrar_atleta_interno(uuid, uuid) from public, anon, authenticated;

comment on function private.rgpd_borrar_atleta_interno(uuid, uuid) is
  'EL borrado completo de un atleta (entrenador, el propio atleta y cron): ficheros a la cola, invitaciones y altas propias, mensajes del copiloto que leyeron sus datos (y su nombre completo fuera del resto), la ficha con su cascada y su usuario salvo cuenta mixta. Migración 20261110110000.';

-- ── 3. Descarga: sus filas de las tablas sin lectura propia ─────────────────
create or replace function public.rgpd_mis_datos_privados(p_tabla text, p_desde integer, p_cuantas integer)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_mias  uuid[] := public.fn_mis_atletas_ids();
  v_desde integer := greatest(coalesce(p_desde, 0), 0);
  v_n     integer := least(greatest(coalesce(p_cuantas, 1000), 1), 1000);
begin
  if (select auth.uid()) is null then
    raise exception 'sin sesión' using errcode = '42501';
  end if;

  case p_tabla
    when 'athlete_injuries' then
      return query select to_jsonb(t) from public.athlete_injuries t
        where t.athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'injury_adjustments' then
      return query select to_jsonb(t) from public.injury_adjustments t
        where t.athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'injury_race_decisions' then
      return query select to_jsonb(t) from public.injury_race_decisions t
        where t.athlete_id = any (v_mias) order by t.injury_id, t.carrera_id offset v_desde limit v_n;
    when 'athlete_family_progress' then
      return query select to_jsonb(t) from public.athlete_family_progress t
        where t.athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'group_slot_overrides' then
      return query select to_jsonb(t) from public.group_slot_overrides t
        where t.athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'sugerencias_decisiones' then
      return query select to_jsonb(t) from public.sugerencias_decisiones t
        where t.athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'corpus_identidad' then
      return query select to_jsonb(t) from public.corpus_identidad t
        where t.athlete_id = any (v_mias) order by t.perfil_id, t.athlete_id offset v_desde limit v_n;
    when 'grupo_avisos_enviados' then
      return query select to_jsonb(t) from public.grupo_avisos_enviados t
        where t.destinatario_athlete_id = any (v_mias) order by t.id offset v_desde limit v_n;
    when 'grupo_metas_referencias' then
      return query select to_jsonb(t) from private.grupo_metas_referencias t
        where t.athlete_id = any (v_mias) order by t.group_id, t.mes, t.clave, t.athlete_id offset v_desde limit v_n;
    else
      raise exception 'rgpd_mis_datos_privados: tabla no permitida' using errcode = '22023';
  end case;
end $$;

comment on function public.rgpd_mis_datos_privados(text, integer, integer) is
  '«Descargar mis datos» (RGPD 15 y 20): las filas del atleta que llama (sus fichas por auth.uid()) de una lista CERRADA de tablas que solo lee el entrenador. Por páginas de ≤1000, orden estable. La usa entrenos-atleta/lib/rgpd/mis-datos-queries.ts.';

revoke all on function public.rgpd_mis_datos_privados(text, integer, integer) from public, anon;
grant execute on function public.rgpd_mis_datos_privados(text, integer, integer) to authenticated;

-- ── 4. El cron puede purgar la prueba vencida ──────────────────────────────
-- `consentimientos_purgar` (20261110100000) se creó sin EXECUTE para nadie,
-- pero el cron RGPD habla con la base con la clave pública (`anon`) y un
-- secreto, igual que `rgpd_purga`: sin este permiso la prueba bloqueada no se
-- borraría nunca a los 3 años. La función valida el secreto `rgpd_purga`.
do $$
begin
  if to_regprocedure('public.consentimientos_purgar(text, timestamptz)') is not null then
    grant execute on function public.consentimientos_purgar(text, timestamptz) to anon;
  end if;
end $$;

commit;
