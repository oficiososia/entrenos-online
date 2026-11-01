-- =============================================================================
-- LOS DERECHOS RGPD DEL ATLETA: BORRADO COMPLETO, PLAZOS Y FOTO FIRMADA (1-nov-2026)
-- =============================================================================
--
-- POR QUÉ: decisión del responsable del 1-nov. Borrar un atleta borraba SOLO su
-- fila de `athletes`; la cascada alcanzaba sesiones, mensajes, lesiones, sitios
-- del tiempo y suscripciones push, pero NO:
--   · `altas_pendientes` / `alta_invitaciones` (`athlete_id ... on delete set null`):
--     el cuestionario de salud se quedaba huérfano;
--   · su usuario de `auth.users` (`athletes.user_id ... on delete set null`):
--     podía seguir entrando y caía en «Cuenta sin vincular»;
--   · sus ficheros de los buckets `chat-adjuntos` y `athlete-photos`.
-- Y no había plazos de conservación: nada se purgaba nunca.
--
-- QUÉ HACE (ADITIVA: con ella aplicada, la app de antes sigue igual):
--   1. `athletes.inactivo_desde`: la FECHA de la baja que `is_active = false`
--      ya representaba sin fecha. La pone un disparador (nadie la escribe a
--      mano) y se vacía al reactivar. Las bajas que ya existían toman la fecha
--      de HOY: no se sabe cuándo fueron, y empezar el plazo hoy es lo prudente.
--   2. La COLA de ficheros condenados (`private.rgpd_ficheros_por_borrar`), cada
--      uno con QUIÉN pidió el borrado (`solicitado_por`), y una policy de
--      Storage que deja BORRAR (y ver, que el DELETE de Storage lo necesita)
--      esos ficheros SOLO a esa sesión (`authenticated`, nunca `anon`) y solo
--      durante su ventana (15 min). Así los quita la API de Storage —no un
--      `delete` sobre `storage.objects`, que no saca el fichero del almacén— con
--      la sesión de quien borra y sin clave de servicio
--      (`lib/supabase/no-service-role-in-runtime.test.ts`). Lo que encola el
--      cron (`solicitado_por` nulo) NO lo puede ver ni borrar nadie por la API:
--      se queda en la cola como pendiente (docs/legal/PENDIENTE-responsable.md).
--   3. `private.rgpd_borrar_atleta_interno(atleta)`: EL borrado completo, uno
--      solo para las tres puertas. Encola sus ficheros, borra sus invitaciones
--      y altas, su fila (y con ella la cascada) y su usuario de `auth.users`
--      SALVO que ese usuario sea entrenador (tiene `profiles`, o tiene atletas
--      propios): las cuentas mixtas conservan su acceso de entrenador.
--   4. `rgpd_borrar_atleta(atleta)`: la puerta con sesión. La llaman el
--      entrenador del atleta (app del entrenador, «Eliminar atleta») y el propio
--      atleta (Nexo, «Borrar mi cuenta»). Nadie más.
--   5. `rgpd_purga(secreto, baja_antes_de, alta_resuelta_antes_de)`: la puerta
--      del cron diario (`app/api/cron/rgpd`). Los PLAZOS no viven aquí: los fija
--      `lib/rgpd/plazos.ts` y llegan como fechas de corte. Vacía los datos de
--      las altas resueltas (conserva la prueba del consentimiento: fecha,
--      versión, tutor y estado), borra por completo a los atletas de baja desde
--      antes del corte y DEVUELVE como pendientes los ficheros que siguen en la
--      cola: el cron no tiene sesión ni clave para quitarlos.
--   6. `rgpd_mis_consentimientos()`: el atleta lee SU prueba de consentimiento
--      y lo que mandó en su alta (la RLS de `altas_pendientes` es solo del
--      entrenador). Para «Descargar mis datos» de Nexo.
--   7. Lectura FIRMADA de `athlete-photos`: una policy de SELECT para el
--      entrenador dueño de la carpeta y para el propio atleta. Con el bucket
--      todavía público no cambia nada; es lo que hace funcionar `createSignedUrl`
--      ANTES de cerrar el bucket (20261101190000_fotos_de_atleta_privadas.sql).
--
-- ORDEN DE DESPLIEGUE:
--   1. ESTA migración (aditiva; la app desplegada no la nota).
--   2. Registrar el secreto del cron (el MISMO valor que `RGPD_PURGA_DB_SECRET`
--      en Vercel de la app del entrenador, ≥ 24 caracteres):
--        select private.set_webhook_secret('rgpd_purga', '<el secreto>');
--   3. Desplegar las dos apps (entrenador y Nexo).
--   4. 20261101190000_fotos_de_atleta_privadas.sql (cierra el bucket).
--
-- QUÉ PASA SIN APLICARLA, CON EL CÓDIGO NUEVO: «Eliminar atleta» y «Borrar mi
-- cuenta» fallan con su mensaje de error (la RPC no existe) y no borran nada; el
-- cron responde 500; las fotos no salen (la firma no tiene policy de lectura) y
-- el avatar cae a las iniciales. Por eso va PRIMERO.
--
-- LO QUE QUEDA ABIERTO: los ficheros de los atletas que borra el cron (12 meses
-- tras la baja), y los que un borrado con sesión no llegó a quitar, se quedan
-- en el almacén, inaccesibles por la API, hasta que el responsable decida cómo
-- quitarlos (clave privilegiada solo para el cron, o borrado manual periódico):
-- docs/legal/PENDIENTE-responsable.md. El cron los lista cada día.
--
-- Idempotente y sin `drop` de tablas ni funciones (lo prueba
-- lib/rgpd/migracion-rgpd.test.ts sobre PGlite).
--
-- VUELTA ATRÁS (a mano, en el editor SQL):
--   drop policy if exists "rgpd_condenados_select" on storage.objects;
--   drop policy if exists "rgpd_condenados_delete" on storage.objects;
--   drop policy if exists "athlete_photos_read" on storage.objects;
--   drop function if exists public.rgpd_purga(text, timestamptz, timestamptz);
--   drop function if exists public.rgpd_borrar_atleta(uuid);
--   drop function if exists public.rgpd_mis_consentimientos();
--   drop function if exists private.rgpd_borrar_atleta_interno(uuid, uuid);
--   drop function if exists public.fn_rgpd_fichero_condenado(text, text);
--   drop function if exists public.fn_foto_path_athlete(text);
--   drop trigger if exists trg_athletes_inactivo_desde on public.athletes;
--   drop function if exists public.fn_athletes_inactivo_desde();
--   drop table if exists private.rgpd_ficheros_por_borrar;
--   alter table public.athletes drop column if exists inactivo_desde;
-- =============================================================================

-- ── 1. La fecha de la baja ───────────────────────────────────────────────────
alter table public.athletes
  add column if not exists inactivo_desde timestamptz;

comment on column public.athletes.inactivo_desde is
  'Desde cuándo está de baja (is_active = false). La pone el disparador trg_athletes_inactivo_desde; NULL si está activo. El plazo de conservación tras la baja cuenta desde aquí (lib/rgpd/plazos.ts).';

create or replace function public.fn_athletes_inactivo_desde()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_active then
    new.inactivo_desde := null;
  elsif tg_op = 'INSERT' or old.is_active then
    new.inactivo_desde := now();
  else
    -- Sigue de baja: la fecha no se mueve (nadie la reescribe a mano).
    new.inactivo_desde := coalesce(old.inactivo_desde, now());
  end if;
  return new;
end $$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_athletes_inactivo_desde'
                  and tgrelid = 'public.athletes'::regclass) then
    create trigger trg_athletes_inactivo_desde
      before insert or update on public.athletes
      for each row execute function public.fn_athletes_inactivo_desde();
  end if;
end $$;

-- Las bajas de antes: el plazo empieza hoy.
update public.athletes set inactivo_desde = now()
 where not is_active and inactivo_desde is null;

create index if not exists athletes_inactivo_desde_idx
  on public.athletes (inactivo_desde) where not is_active;

-- ── 2. La cola de ficheros condenados ───────────────────────────────────────
create schema if not exists private;

create table if not exists private.rgpd_ficheros_por_borrar (
  bucket     text not null,
  path       text not null,
  encolado_en timestamptz not null default now(),
  -- La sesión que pidió el borrado (su entrenador o él mismo): la ÚNICA que
  -- puede quitarlo por la API. NULL = lo encoló el cron: no puede nadie.
  solicitado_por uuid,
  -- Hasta cuándo esa sesión puede quitarlo.
  hasta      timestamptz not null default (now() + interval '15 minutes'),
  primary key (bucket, path),
  constraint rgpd_ficheros_bucket check (bucket in ('chat-adjuntos', 'athlete-photos'))
);

revoke all on private.rgpd_ficheros_por_borrar from public, anon, authenticated;

create or replace function public.fn_rgpd_fichero_condenado(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.rgpd_ficheros_por_borrar q
     where q.bucket = p_bucket and q.path = p_name and q.hasta > now()
       and q.solicitado_por is not null
       and q.solicitado_por = (select auth.uid())
  );
$$;

comment on function public.fn_rgpd_fichero_condenado(text, text) is
  'true si el fichero está en la cola de borrado RGPD, lo pidió borrar la sesión que pregunta y sigue en su ventana. Para las policies de storage.objects (solo authenticated).';

revoke all on function public.fn_rgpd_fichero_condenado(text, text) from public, anon;
grant execute on function public.fn_rgpd_fichero_condenado(text, text) to authenticated;

drop policy if exists "rgpd_condenados_select" on storage.objects;
create policy "rgpd_condenados_select" on storage.objects
  for select to authenticated
  using (
    bucket_id in ('chat-adjuntos', 'athlete-photos')
    and public.fn_rgpd_fichero_condenado(bucket_id, name)
  );

drop policy if exists "rgpd_condenados_delete" on storage.objects;
create policy "rgpd_condenados_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('chat-adjuntos', 'athlete-photos')
    and public.fn_rgpd_fichero_condenado(bucket_id, name)
  );

-- ── 3. EL borrado completo (uno solo) ───────────────────────────────────────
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
begin
  select a.user_id, a.photo_path into v_user, v_foto
    from public.athletes a where a.id = p_athlete_id
     for update;
  if not found then
    return jsonb_build_object('athlete_id', p_athlete_id, 'borrado', false, 'usuario', 'sin_usuario', 'ficheros', '[]'::jsonb);
  end if;

  -- a) Sus ficheros, a la cola (los quita la API de Storage después).
  insert into private.rgpd_ficheros_por_borrar (bucket, path, solicitado_por)
  select f.bucket, f.path, p_solicitado_por from (
  select 'chat-adjuntos' as bucket, o.name as path from storage.objects o
   where o.bucket_id = 'chat-adjuntos' and o.name like p_athlete_id::text || '/%'
  union
  select 'chat-adjuntos', m.attachment_path from public.coach_athlete_messages m
   where m.athlete_id = p_athlete_id and m.attachment_path is not null
  union
  select 'athlete-photos', o.name from storage.objects o
   where o.bucket_id = 'athlete-photos' and (storage.foldername(o.name))[2] = p_athlete_id::text
  union
  select 'athlete-photos', v_foto where v_foto is not null
  ) f
  on conflict (bucket, path) do update
    set solicitado_por = excluded.solicitado_por, hasta = now() + interval '15 minutes';

  -- b) Su alta: las invitaciones que eran SOLO suyas (nunca la de grupo, que
  --    sirve a muchos) se llevan sus altas en cascada; luego las altas que
  --    queden con su ficha.
  delete from public.alta_invitaciones i
   where i.tipo <> 'grupo'
     and (i.athlete_id = p_athlete_id
          or i.id in (select ap.invitacion_id from public.altas_pendientes ap where ap.athlete_id = p_athlete_id));
  delete from public.altas_pendientes ap where ap.athlete_id = p_athlete_id;

  -- c) La ficha, y con ella todo lo que cuelga en cascada.
  delete from public.athletes a where a.id = p_athlete_id;

  -- d) Su usuario, salvo que sea entrenador (cuentas mixtas).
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
        -- Una FK que no conocemos lo retiene: la ficha ya no existe, el
        -- usuario se queda sin atleta (cae en «Cuenta sin vincular»).
        v_usuario := 'conservado_fk';
      end;
    end if;
  end if;

  return jsonb_build_object(
    'athlete_id', p_athlete_id,
    'borrado', true,
    'usuario', v_usuario,
    'ficheros', coalesce((
      select jsonb_agg(jsonb_build_object('bucket', q.bucket, 'path', q.path) order by q.bucket, q.path)
        from private.rgpd_ficheros_por_borrar q
       where (q.bucket = 'chat-adjuntos' and q.path like p_athlete_id::text || '/%')
          or (q.bucket = 'athlete-photos' and ((storage.foldername(q.path))[2] = p_athlete_id::text or q.path = v_foto))
    ), '[]'::jsonb)
  );
end $$;

revoke all on function private.rgpd_borrar_atleta_interno(uuid, uuid) from public, anon, authenticated;

-- ── 4. La puerta con sesión: su entrenador o él mismo ───────────────────────
create or replace function public.rgpd_borrar_atleta(p_athlete_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid;
  v_user  uuid;
  v_yo    uuid := (select auth.uid());
begin
  select a.coach_id, a.user_id into v_coach, v_user
    from public.athletes a where a.id = p_athlete_id;
  if not found or v_yo is null or not (v_coach = v_yo or v_user = v_yo) then
    raise exception 'atleta no encontrado o sin permiso' using errcode = '42501';
  end if;
  return private.rgpd_borrar_atleta_interno(p_athlete_id, v_yo);
end $$;

comment on function public.rgpd_borrar_atleta(uuid) is
  'Borrado COMPLETO de un atleta (ficha + cascada, altas, invitaciones propias, usuario de auth salvo que sea entrenador, y sus ficheros a la cola de borrado). Solo su entrenador o él mismo. Devuelve {athlete_id, borrado, usuario, ficheros[]}; los ficheros los quita el llamador por la API de Storage (lib/rgpd/borrado-de-atleta.ts).';

revoke all on function public.rgpd_borrar_atleta(uuid) from public, anon;
grant execute on function public.rgpd_borrar_atleta(uuid) to authenticated;

-- ── 5. La puerta del cron: plazos de conservación ───────────────────────────
create or replace function public.rgpd_purga(
  p_secret                 text,
  p_baja_antes_de          timestamptz,
  p_alta_resuelta_antes_de timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_altas   integer := 0;
  v_atletas integer := 0;
  r         record;
begin
  perform private.assert_webhook_secret('rgpd_purga', p_secret);

  -- Un corte en el futuro (o casi) sería un error del llamador: mejor parar.
  if p_baja_antes_de is null or p_alta_resuelta_antes_de is null
     or p_baja_antes_de > now() - interval '1 day'
     or p_alta_resuelta_antes_de > now() - interval '1 day' then
    raise exception 'rgpd_purga: fechas de corte fuera de rango' using errcode = '22023';
  end if;

  -- a) La cola: fuera lo que Storage ya quitó (lo borró la sesión que lo pidió,
  --    o lo quitó el responsable por su lado).
  delete from private.rgpd_ficheros_por_borrar q
   where not exists (select 1 from storage.objects o where o.bucket_id = q.bucket and o.name = q.path);

  -- b) Altas resueltas: se vacían los datos y queda la prueba del consentimiento.
  with v as (
    update public.altas_pendientes ap
       set datos = '{}'::jsonb, datos_borrados_en = coalesce(ap.datos_borrados_en, now())
     where ap.estado <> 'pendiente'
       and coalesce(ap.resuelta_en, ap.actualizada_en) < p_alta_resuelta_antes_de
       and ap.datos <> '{}'::jsonb
    returning 1
  )
  select count(*) into v_altas from v;

  -- c) Atletas de baja desde antes del corte: borrado completo.
  for r in
    select a.id from public.athletes a
     where not a.is_active and a.inactivo_desde is not null and a.inactivo_desde < p_baja_antes_de
  loop
    -- Sin sesión: sus ficheros quedan en la cola, inaccesibles, como pendientes.
    perform private.rgpd_borrar_atleta_interno(r.id, null);
    v_atletas := v_atletas + 1;
  end loop;

  -- d) Lo que sigue en el almacén es PENDIENTE: el cron no puede quitarlo (no
  --    tiene sesión ni clave) y nadie puede verlo por la API. Solo se informa.
  return jsonb_build_object(
    'altas_vaciadas', v_altas,
    'atletas_borrados', v_atletas,
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object('bucket', q.bucket, 'path', q.path) order by q.bucket, q.path)
        from private.rgpd_ficheros_por_borrar q
    ), '[]'::jsonb)
  );
end $$;

comment on function public.rgpd_purga(text, timestamptz, timestamptz) is
  'El cron RGPD diario (secreto rgpd_purga). Vacía los datos de las altas resueltas antes del corte (conserva fecha/versión/tutor/estado del consentimiento), borra por completo a los atletas de baja desde antes del corte y devuelve como pendientes los ficheros que siguen en la cola, sin quitarlos (docs/legal/PENDIENTE-responsable.md). Los plazos los fija lib/rgpd/plazos.ts.';

revoke all on function public.rgpd_purga(text, timestamptz, timestamptz) from public, authenticated;
grant execute on function public.rgpd_purga(text, timestamptz, timestamptz) to anon;

-- ── 6. Su prueba de consentimiento y lo que mandó en el alta ────────────────
create or replace function public.rgpd_mis_consentimientos()
returns table (
  estado                  text,
  creada_en               timestamptz,
  resuelta_en             timestamptz,
  consentimiento_salud    boolean,
  consentimiento_salud_en timestamptz,
  consentimiento_version  text,
  tutor_nombre            text,
  datos                   jsonb,
  datos_borrados_en       timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select ap.estado, ap.creada_en, ap.resuelta_en, ap.consentimiento_salud,
         ap.consentimiento_salud_en, ap.consentimiento_version, ap.tutor_nombre,
         ap.datos, ap.datos_borrados_en
    from public.altas_pendientes ap
    join public.athletes a on a.id = ap.athlete_id
   where a.user_id = (select auth.uid())
   order by ap.creada_en;
$$;

comment on function public.rgpd_mis_consentimientos() is
  'Las altas del atleta que llama (su prueba de consentimiento y lo que mandó). Para «Descargar mis datos» de Nexo: la RLS de altas_pendientes es solo del entrenador.';

revoke all on function public.rgpd_mis_consentimientos() from public, anon;
grant execute on function public.rgpd_mis_consentimientos() to authenticated;

-- ── 7. Lectura firmada de las fotos ─────────────────────────────────────────
-- Ruta: <coach_id>/<athlete_id>/avatar.<ext>. El entrenador ve su carpeta y el
-- atleta la suya (segunda carpeta), con el cast a uuid sin lanzar.
create or replace function public.fn_foto_path_athlete(p_name text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when (storage.foldername(p_name))[2]
         ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then ((storage.foldername(p_name))[2])::uuid
    else null
  end;
$$;

revoke all on function public.fn_foto_path_athlete(text) from public, anon;
grant execute on function public.fn_foto_path_athlete(text) to authenticated;

drop policy if exists "athlete_photos_read" on storage.objects;
create policy "athlete_photos_read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'athlete-photos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.fn_athlete_is_self(public.fn_foto_path_athlete(name))
    )
  );
