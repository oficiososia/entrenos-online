-- Chat coach<->atleta: ADJUNTOS (foto y audio) + AVISOS Web Push del entrenador.
--
-- SE APLICA A MANO en el SQL Editor del dashboard de Supabase (NO `supabase db
-- push`: hay drift entre el repo y la base remota). Este fichero es la copia fiel
-- de lo que se pega allí. ES IDEMPOTENTE: se puede ejecutar entero otra vez.
--
-- CONTRATO COMPARTIDO con la app del atleta (`entrenos-atleta`, misma BD): ella
-- llama a `athlete_post_message` con los parámetros nuevos y lee/sube al bucket
-- con la sesión del atleta. La firma y los nombres de aquí NO se cambian sin
-- avisar allí.
--
-- ATENCIÓN — HAY UN `drop function` (§4). Añadir parámetros a
-- `athlete_post_message` cambia su firma; con solo `create or replace` quedarían
-- DOS funciones con el mismo nombre y PostgREST respondería PGRST203
-- («could not choose the best candidate function») a las llamadas actuales de
-- tres argumentos, que es justo lo que no debe pasar. Se borra la vieja
-- (uuid, text, uuid) y se crea la nueva EN LA MISMA TRANSACCIÓN: no hay ventana
-- sin función. Las llamadas por nombre con tres parámetros siguen valiendo.
--
-- Crea / cambia:
--   1. coach_athlete_messages: 5 columnas de adjunto + CHECKs de coherencia, y el
--      CHECK de `body` pasa a admitir '' cuando hay adjunto
--   2. bucket PRIVADO `chat-adjuntos` (10 MB, mimes cerrados) + policies de
--      storage.objects (select / insert / delete del que subió)
--   3. fn_chat_path_athlete: la primera carpeta del path como uuid, sin lanzar
--   4. athlete_post_message: parámetros de adjunto con `default null`
--   5. coach_push_targets / coach_drop_push_subscription: lo que necesita el
--      emisor Web Push, que corre SIN clave de servicio (con la sesión del
--      entrenador) y por tanto no puede leer `push_subscriptions` (la RLS solo
--      deja verlas al atleta)

begin;

-- ---------------------------------------------------------------------------
-- 1) Columnas de adjunto + CHECKs
-- ---------------------------------------------------------------------------
-- Un mensaje lleva COMO MUCHO un adjunto. Todo nulo = mensaje de texto de
-- siempre. Las filas existentes no se tocan.

alter table public.coach_athlete_messages
  add column if not exists attachment_path       text,
  add column if not exists attachment_kind       text,
  add column if not exists attachment_mime       text,
  add column if not exists attachment_bytes      integer,
  add column if not exists attachment_duration_s integer;

comment on column public.coach_athlete_messages.attachment_path is
  'Ruta dentro del bucket privado "chat-adjuntos": <athlete_id>/<uuid>.<ext>. NULL = mensaje solo de texto. La primera carpeta es SIEMPRE el athlete_id del canal (lo exige el CHECK y las policies de storage).';
comment on column public.coach_athlete_messages.attachment_kind is
  'image | audio. Presente si y solo si hay attachment_path.';
comment on column public.coach_athlete_messages.attachment_mime is
  'Tipo MIME del adjunto (lista cerrada, la misma que el bucket). Presente si y solo si hay attachment_path.';
comment on column public.coach_athlete_messages.attachment_bytes is
  'Tamano en bytes (1..10 MB). Presente si y solo si hay attachment_path.';
comment on column public.coach_athlete_messages.attachment_duration_s is
  'Duracion en segundos, solo para audio (opcional, 0..600). Es informativa: la burbuja la pinta antes de cargar el audio.';

-- Coherencia: kind/mime/bytes presentes si y solo si hay path; kind casa con el
-- mime; el mime es de la lista del bucket; la duración solo existe en audio; y
-- la primera carpeta del path ES el athlete_id de la fila (nadie cuelga en un
-- canal un fichero de la carpeta de otro).
alter table public.coach_athlete_messages
  drop constraint if exists coach_athlete_messages_attachment_chk;
alter table public.coach_athlete_messages
  add constraint coach_athlete_messages_attachment_chk check (
    (
      attachment_path is null
      and attachment_kind is null
      and attachment_mime is null
      and attachment_bytes is null
      and attachment_duration_s is null
    )
    or (
      -- Los `is not null` explícitos NO sobran: un CHECK con resultado NULL
      -- PASA, y `kind in (...)` con kind nulo da NULL, no falso.
      attachment_path is not null
      and attachment_kind is not null
      and attachment_mime is not null
      and attachment_bytes is not null
      and attachment_kind in ('image', 'audio')
      and attachment_mime in (
        'image/jpeg', 'image/png', 'image/webp', 'image/heic',
        'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/aac'
      )
      and (
        (attachment_kind = 'image' and attachment_mime like 'image/%')
        or (attachment_kind = 'audio' and attachment_mime like 'audio/%')
      )
      and attachment_bytes between 1 and 10485760
      and (attachment_duration_s is null
           or (attachment_kind = 'audio' and attachment_duration_s between 0 and 600))
      and split_part(attachment_path, '/', 1) = athlete_id::text
      and char_length(attachment_path) <= 200
    )
  );

-- `body`: antes 1..2000 siempre. Ahora 0..2000, y vacío SOLO si hay adjunto —
-- un mensaje sin adjunto sigue exigiendo texto.
alter table public.coach_athlete_messages
  drop constraint if exists coach_athlete_messages_body_chk;
alter table public.coach_athlete_messages
  add constraint coach_athlete_messages_body_chk check (
    char_length(body) <= 2000
    and (char_length(body) >= 1 or attachment_path is not null)
  );

comment on column public.coach_athlete_messages.body is
  'Texto del mensaje, 0..2000 caracteres: vacio SOLO si hay adjunto (attachment_path). Append-only: no hay policy de UPDATE sobre esta columna ni GRANT que la permita.';

-- `add column` NO amplía un GRANT de INSERT existente (F0 lo estrechó columna a
-- columna): sin esto el entrenador no podría escribir los campos nuevos.
grant insert (
  attachment_path, attachment_kind, attachment_mime,
  attachment_bytes, attachment_duration_s
) on public.coach_athlete_messages to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Bucket privado `chat-adjuntos` y sus policies
-- ---------------------------------------------------------------------------
-- PRIVADO: se lee con URL firmada (`createSignedUrl`, ~1 h), nunca pública.
-- Ruta: <athlete_id>/<uuid>.<ext>. El canal es 1:1, así que la carpeta del
-- atleta es la frontera: la ven el atleta (athletes.user_id) y su entrenador
-- (athletes.coach_id), y nadie más.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-adjuntos',
  'chat-adjuntos',
  false,
  10485760,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/heic',
    'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/aac'
  ]
)
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 3) La primera carpeta del path como uuid (sin lanzar)
-- ---------------------------------------------------------------------------
-- Las policies de storage se evalúan sobre CUALQUIER nombre de objeto del
-- bucket; un `::uuid` directo sobre una carpeta que no es uuid lanzaría un error
-- en vez de denegar. El CASE garantiza el orden: solo se castea si tiene forma
-- de uuid. Devuelve NULL en cualquier otro caso (y los helpers fn_athlete_* con
-- NULL devuelven false → denegado).

create or replace function public.fn_chat_path_athlete(p_name text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when (storage.foldername(p_name))[1]
         ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then ((storage.foldername(p_name))[1])::uuid
    else null
  end;
$$;

comment on function public.fn_chat_path_athlete(text) is
  'Primera carpeta del path de un objeto de chat-adjuntos como uuid (el athlete_id del canal), o NULL si no tiene forma de uuid. Para las policies de storage: nunca lanza.';

revoke all on function public.fn_chat_path_athlete(text) from public, anon;
grant execute on function public.fn_chat_path_athlete(text) to authenticated;

-- LECTURA: el atleta del canal o su entrenador. Helpers SECURITY DEFINER ya
-- existentes (nada de EXISTS inline sobre `athletes` dentro de una policy: la
-- cascada de RLS fue la causa de los 57014).
drop policy if exists "chat_adjuntos_select" on storage.objects;
create policy "chat_adjuntos_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-adjuntos'
    and (
      public.fn_athlete_is_self(public.fn_chat_path_athlete(name))
      or public.fn_athlete_managed_by_coach(public.fn_chat_path_athlete(name))
    )
  );

-- ESCRITURA: las mismas dos partes, en la carpeta de ESE atleta.
drop policy if exists "chat_adjuntos_insert" on storage.objects;
create policy "chat_adjuntos_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-adjuntos'
    and (
      public.fn_athlete_is_self(public.fn_chat_path_athlete(name))
      or public.fn_athlete_managed_by_coach(public.fn_chat_path_athlete(name))
    )
  );

-- BORRADO: solo quien lo subió (y todavía con acceso al canal). Sin policy de
-- UPDATE: un adjunto no se sobrescribe, se sube otro.
drop policy if exists "chat_adjuntos_delete" on storage.objects;
create policy "chat_adjuntos_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'chat-adjuntos'
    and owner_id = (select auth.uid())::text
    and (
      public.fn_athlete_is_self(public.fn_chat_path_athlete(name))
      or public.fn_athlete_managed_by_coach(public.fn_chat_path_athlete(name))
    )
  );

-- ---------------------------------------------------------------------------
-- 4) athlete_post_message con adjunto (ÚNICO `drop function` de la migración)
-- ---------------------------------------------------------------------------
-- Mismos tres primeros parámetros y mismo orden que la versión de
-- 20260808174242; los cinco nuevos van detrás con `default null`, así que las
-- llamadas actuales por nombre (p_athlete_id, p_body, p_assignment_id) siguen
-- funcionando. Un mensaje con adjunto puede llevar p_body vacío o nulo.

drop function if exists public.athlete_post_message(uuid, text, uuid);

create or replace function public.athlete_post_message(
  p_athlete_id           uuid,
  p_body                 text,
  p_assignment_id        uuid    default null,
  p_attachment_path      text    default null,
  p_attachment_kind      text    default null,
  p_attachment_mime      text    default null,
  p_attachment_bytes     integer default null,
  p_attachment_duration_s integer default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_id   uuid;
  v_body text := btrim(coalesce(p_body, ''));
begin
  -- 1) Identidad: el llamante ES ese atleta.
  if not exists (
    select 1 from public.athletes a
    where a.id = p_athlete_id and a.user_id = auth.uid()
  ) then
    raise exception 'atleta no encontrado o sin permiso';
  end if;

  -- 2) Payload. Con adjunto el texto es opcional; sin adjunto, 1..2000.
  if char_length(v_body) > 2000 then
    raise exception 'mensaje demasiado largo';
  end if;

  if p_attachment_path is null then
    if char_length(v_body) < 1 then
      raise exception 'mensaje vacio o demasiado largo';
    end if;
    -- Sin path no hay metadatos sueltos (el CHECK de la tabla lo exige igual,
    -- pero así el error es legible).
    if p_attachment_kind is not null or p_attachment_mime is not null
       or p_attachment_bytes is not null or p_attachment_duration_s is not null then
      raise exception 'adjunto incompleto';
    end if;
  else
    -- 3) Adjunto: carpeta propia, metadatos coherentes y fichero realmente subido.
    if split_part(p_attachment_path, '/', 1) <> p_athlete_id::text then
      raise exception 'adjunto fuera de la carpeta del atleta';
    end if;
    if p_attachment_kind is null or p_attachment_mime is null or p_attachment_bytes is null then
      raise exception 'adjunto incompleto';
    end if;
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'chat-adjuntos' and o.name = p_attachment_path
    ) then
      raise exception 'el adjunto no esta subido';
    end if;
  end if;

  -- 4) Insert. El trigger de coherencia de ancla y los CHECKs de la tabla
  --    (adjunto, mime, tamano, carpeta) revalidan el resto.
  insert into public.coach_athlete_messages
    (athlete_id, assignment_id, sender_user_id, sender_role, body,
     attachment_path, attachment_kind, attachment_mime,
     attachment_bytes, attachment_duration_s)
  values
    (p_athlete_id, p_assignment_id, auth.uid(), 'athlete', v_body,
     p_attachment_path, p_attachment_kind, p_attachment_mime,
     p_attachment_bytes, p_attachment_duration_s)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.athlete_post_message(uuid, text, uuid, text, text, text, integer, integer) is
  'El ATLETA escribe en su canal con el coach. Unica superficie de escritura del atleta sobre coach_athlete_messages. p_assignment_id NULL = mensaje suelto. Con p_attachment_* (todo o nada, path en la carpeta del atleta de chat-adjuntos) el texto puede ir vacio. Devuelve el id de la fila creada.';

revoke execute on function public.athlete_post_message(uuid, text, uuid, text, text, text, integer, integer) from anon, public;
grant execute on function public.athlete_post_message(uuid, text, uuid, text, text, text, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 5) Lo que necesita el emisor Web Push del ENTRENADOR
-- ---------------------------------------------------------------------------
-- El emisor corre en Vercel con la sesión del entrenador: NO hay clave de
-- servicio en runtime (a propósito, ver lib/supabase/server.ts). La RLS de
-- `push_subscriptions` solo deja ver las filas al atleta dueño, así que el
-- entrenador las lee y las limpia a través de estas dos funciones, que validan
-- la propiedad EN SQL (athletes.coach_id = auth.uid()) y devuelven lo mínimo.
-- La propiedad se evalúa con fn_athlete_managed_by_coach y no con `auth.uid()`
-- directo: la función devuelve una columna llamada `auth` y así no hay ambigüedad
-- con el esquema `auth`.

create or replace function public.coach_push_targets(p_athlete_ids uuid[])
returns table (
  athlete_id uuid,
  endpoint   text,
  p256dh     text,
  auth       text
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select s.athlete_id, s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s
  where s.athlete_id = any (p_athlete_ids)
    and public.fn_athlete_managed_by_coach(s.athlete_id);
$$;

comment on function public.coach_push_targets(uuid[]) is
  'Suscripciones Web Push de los atletas indicados QUE SON DEL ENTRENADOR que llama (athletes.coach_id = auth.uid()); de los demas, cero filas. Para el emisor de avisos de mensajes: corre con la sesion del entrenador, sin service_role.';

create or replace function public.coach_drop_push_subscription(p_endpoint text)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  delete from public.push_subscriptions s
  where s.endpoint = p_endpoint
    and public.fn_athlete_managed_by_coach(s.athlete_id);
$$;

comment on function public.coach_drop_push_subscription(text) is
  'Borra una suscripcion Web Push caducada (el servicio de push respondio 404/410) SOLO si es de un atleta del entrenador que llama.';

revoke all on function public.coach_push_targets(uuid[]) from public, anon;
grant execute on function public.coach_push_targets(uuid[]) to authenticated;
revoke all on function public.coach_drop_push_subscription(text) from public, anon;
grant execute on function public.coach_drop_push_subscription(text) to authenticated;

commit;
