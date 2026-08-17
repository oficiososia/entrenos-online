-- Mensajería coach<->atleta: el CANAL completo (F2 + bandeja + realtime).
--
-- PROBLEMA. F0 (20260803170000) dejó el canal construido pero medio mudo:
--
--   1. `athlete_post_message` RECHAZA el ancla NULL ("mensaje sin sesion
--      todavia no soportado"): hoy no hay mensajería, hay COMENTARIOS POR
--      SESIÓN. "Esta semana viajo, solo tengo hotel con piscina de 20m" no
--      tiene dónde caer — que es justo el job D8 de la spec.
--   2. Para leer un mensaje hay que entrar al plan, encontrar la sesión y abrir
--      el sheet. El pill del ribbon dice "3 atletas con mensajes sin leer" y no
--      lleva a ninguna parte. Falta el AGREGADO que alimente una bandeja.
--   3. El coach se entera de que le han escrito al recargar. Cero tiempo real.
--
-- Esta migración cierra los tres, sin tocar la forma de la tabla más que con
-- UNA columna aditiva y nullable. La RLS de F0 no se modifica: sigue siendo la
-- misma matriz de acceso (ambas partes leen su canal; el coach escribe por
-- policy; el atleta solo por RPC).
--
-- DECISIÓN DE ALCANCE. El alta de cuentas de atleta queda FUERA (13 de 14
-- atletas no tienen `user_id` hoy y el coach lo gestiona por su cuenta). Eso no
-- bloquea nada aquí: el coach puede escribir a cualquier atleta suyo — las
-- policies dependen de `athletes.coach_id`, no de que el atleta tenga cuenta —
-- y el mensaje espera en el canal a que la tenga.

-- ---------------------------------------------------------------------------
-- 1) F2 — el mensaje SUELTO (sin sesión)
-- ---------------------------------------------------------------------------
-- Cambio de UNA guarda, tal como F0 lo dejó preparado ("F2 = relajar
-- EXACTAMENTE esta línea"). La firma no cambia: `p_assignment_id` ya era
-- `default null`, así que la app hermana (`entrenos-atleta`, misma BD) gana la
-- capacidad sin desplegar nada — llamadas que antes fallaban ahora funcionan.
-- Cambio ADITIVO, no breaking.

create or replace function public.athlete_post_message(
  p_athlete_id    uuid,
  p_body          text,
  p_assignment_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_id uuid;
begin
  -- 1) Identidad: el llamante ES ese atleta.
  if not exists (
    select 1 from public.athletes a
    where a.id = p_athlete_id and a.user_id = auth.uid()
  ) then
    raise exception 'atleta no encontrado o sin permiso';
  end if;

  -- 2) Payload.
  if p_body is null or char_length(btrim(p_body)) < 1 or char_length(btrim(p_body)) > 2000 then
    raise exception 'mensaje vacio o demasiado largo';
  end if;

  -- 3) El ancla es OPCIONAL desde F2: NULL = mensaje suelto (hilo general del
  --    canal). El trigger `cam_check_anchor` sigue validando el par cuando SÍ
  --    viene ancla, así que relajar aquí no abre ningún hueco de coherencia.
  insert into public.coach_athlete_messages
    (athlete_id, assignment_id, sender_user_id, sender_role, body)
  values
    (p_athlete_id, p_assignment_id, auth.uid(), 'athlete', btrim(p_body))
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.athlete_post_message(uuid, text, uuid) is
  'El ATLETA escribe en su canal con el coach. Unica superficie de escritura del atleta sobre coach_athlete_messages. Desde F2 (20260808120000) p_assignment_id es OPCIONAL: NULL = mensaje suelto del hilo general. Devuelve el id de la fila creada.';

-- El atleta que lee su canal ENTERO de una vez (la card de /perfil y el inbox
-- de la app hermana muestran hilos anclados y sueltos juntos) necesita apagar
-- el badge de una vez. RPC NUEVA en vez de tocar `athlete_mark_thread_read`:
-- esa es contrato vivo con el repo hermano y se lee hilo a hilo a propósito.
create or replace function public.athlete_mark_channel_read(
  p_athlete_id uuid
) returns int
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_count int;
begin
  if not exists (
    select 1 from public.athletes a
    where a.id = p_athlete_id and a.user_id = auth.uid()
  ) then
    raise exception 'atleta no encontrado o sin permiso';
  end if;

  -- Solo filas del COACH, igual que la variante por hilo: nadie confirma
  -- lectura de sus propios mensajes.
  update public.coach_athlete_messages
     set read_at = now()
   where athlete_id = p_athlete_id
     and sender_role = 'coach'
     and read_at is null;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.athlete_mark_channel_read(uuid) is
  'El ATLETA marca leido TODO su canal (anclados y sueltos), para la vista unificada. Solo toca filas sender_role=coach. Complementa athlete_mark_thread_read, que se mantiene intacta por contrato con entrenos-atleta.';

revoke execute on function public.athlete_mark_channel_read(uuid) from anon, public;
grant execute on function public.athlete_mark_channel_read(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Difusión — `broadcast_id`
-- ---------------------------------------------------------------------------
-- Un aviso a varios atletas ("esta semana cambio el horario de piscina") son N
-- filas, una por canal: cada atleta lo recibe en SU hilo y puede contestar en
-- privado. No hay tabla de grupos ni canal colectivo — el modelo 1:1 se
-- mantiene intacto.
--
-- La columna existe para que la UI no MIENTA: sin ella, ocho envíos idénticos
-- se leen como ocho mensajes escritos a mano y el coach no puede saber si ya
-- mandó el aviso ni a quién. Con ella, la bandeja los agrupa ("Aviso enviado a
-- 8 atletas") y el hilo individual los sigue mostrando como lo que son.
--
-- Es un identificador de LOTE, no una FK: no hay tabla de difusiones que
-- mantener, y si un mensaje del lote se queda huérfano sigue siendo un mensaje
-- válido de ese canal.

alter table public.coach_athlete_messages
  add column if not exists broadcast_id uuid;

comment on column public.coach_athlete_messages.broadcast_id is
  'Identificador de LOTE de difusion: mismo valor en las N filas de un aviso enviado a varios atletas. NULL = mensaje individual. No es FK — no hay tabla de difusiones; solo agrupa para que la UI no presente un aviso masivo como N mensajes escritos uno a uno.';

-- Índice PARCIAL (mismo idioma que `cam_unread_idx`): la inmensa mayoría de
-- filas son individuales y no deben pesar en el índice.
create index if not exists cam_broadcast_idx
  on public.coach_athlete_messages (broadcast_id)
  where broadcast_id is not null;

-- La columna nueva entra en el GRANT de INSERT: sin esto el coach no podría
-- escribirla (F0 estrechó los privilegios columna a columna a propósito, y
-- `add column` NO amplía un grant existente).
grant insert (broadcast_id) on public.coach_athlete_messages to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Resumen de la BANDEJA — `coach_inbox_summary()`
-- ---------------------------------------------------------------------------
-- La bandeja necesita, por atleta: el ÚLTIMO mensaje y cuántos hay sin leer.
-- "El último por atleta" es un `distinct on`, que PostgREST no sabe expresar:
-- sin esta RPC la alternativa era traerse el histórico entero de los N atletas
-- y agrupar en memoria — justo lo que esta base de código evita desde los
-- timeouts 57014 (20260629110000).
--
-- SECURITY DEFINER como el resto de helpers del canal, y por el mismo motivo:
-- evaluar el vínculo UNA vez en lugar de expandir la RLS de `athletes` y de
-- `coach_athlete_messages` por fila. Al saltarse la RLS, el filtro de
-- pertenencia es OBLIGATORIO y explícito: `a.coach_id = (select auth.uid())`.
-- Un atleta que la llame recibe cero filas (su `auth.uid()` es `user_id`, no
-- `coach_id`), así que no hay fuga por rol.
--
-- Solo devuelve atletas CON conversación. Los que no han hablado nunca los
-- pone la app cruzando con el roster, que ya se consulta para pintar la lista:
-- así esta función no duplica reglas de visibilidad del roster.

create or replace function public.coach_inbox_summary()
returns table (
  athlete_id         uuid,
  last_body          text,
  last_at            timestamptz,
  last_sender_role   text,
  last_assignment_id uuid,
  last_broadcast_id  uuid,
  unread_count       int,
  total_count        int
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with mine as (
    select m.athlete_id, m.body, m.created_at, m.sender_role,
           m.assignment_id, m.broadcast_id, m.read_at
    from public.coach_athlete_messages m
      join public.athletes a on a.id = m.athlete_id
    where a.coach_id = (select auth.uid())
  ),
  last_msg as (
    select distinct on (m.athlete_id)
      m.athlete_id, m.body, m.created_at, m.sender_role,
      m.assignment_id, m.broadcast_id
    from mine m
    order by m.athlete_id, m.created_at desc
  ),
  counts as (
    select m.athlete_id,
           count(*) filter (
             where m.sender_role = 'athlete' and m.read_at is null
           ) as unread,
           count(*) as total
    from mine m
    group by m.athlete_id
  )
  select l.athlete_id,
         l.body,
         l.created_at,
         l.sender_role,
         l.assignment_id,
         l.broadcast_id,
         coalesce(c.unread, 0)::int,
         coalesce(c.total, 0)::int
  from last_msg l
    join counts c on c.athlete_id = l.athlete_id
  order by coalesce(c.unread, 0) desc, l.created_at desc;
$$;

comment on function public.coach_inbox_summary() is
  'Resumen de la bandeja del COACH: por cada atleta suyo CON conversacion, el ultimo mensaje y cuantos quedan sin leer. Ordena por no-leidos y luego por recencia. SECURITY DEFINER con filtro explicito athletes.coach_id = auth.uid(); un atleta que la llame recibe cero filas.';

revoke execute on function public.coach_inbox_summary() from anon, public;
grant execute on function public.coach_inbox_summary() to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Tiempo real
-- ---------------------------------------------------------------------------
-- PRIMERA tabla en tiempo real de este producto: la publicación
-- `supabase_realtime` existe pero estaba vacía. Se añade SOLO esta tabla —
-- nada más del esquema empieza a replicar por este cambio.
--
-- La RLS SIGUE MANDANDO: Realtime evalúa las policies de SELECT con el JWT del
-- suscriptor antes de entregar cada cambio, así que un coach solo recibe
-- eventos de sus atletas y un atleta solo los de su canal. La publicación no
-- abre lectura a nadie que no la tuviera ya.
--
-- Sin `replica identity full` a propósito: interesan los INSERT (mensaje nuevo)
-- y los UPDATE de `read_at`, y para el registro NUEVO basta la identidad por
-- clave primaria. `full` duplicaría el volumen del WAL para entregar un
-- `old_record` que ninguna superficie usa.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'coach_athlete_messages'
  ) then
    alter publication supabase_realtime add table public.coach_athlete_messages;
  end if;
end;
$$;
