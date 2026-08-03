-- Canal 1:1 coach<->atleta — F0 de docs/specs/comunicacion-coach-atleta/spec.md (v2).
--
-- PROBLEMA. El canal atleta->coach ya existe y está vivo (el atleta reporta
-- estado + RPE 0-10 + sensación + nota por sesión vía `athlete_log_assignment`
-- desde la app hermana `entrenos-atleta`, y el coach lo pinta en
-- `AthleteFeedbackSection`), pero es HALF-DUPLEX: el coach lee "me costó
-- muchísimo, RPE 9" y NO tiene ningún camino dentro del producto para
-- contestar. `athletes.coach_notes` es explícitamente privado del coach
-- (20260603140000: "Nunca se muestran al atleta"), y `/chat` + `ai_messages`
-- son coach<->IA. Todo lo que en TrainingPeaks es "Notes" ocurre hoy por
-- WhatsApp, fuera de la app.
--
-- DECISIÓN DE MODELO: UNA tabla genérica del CANAL (keyed por `athlete_id`)
-- con ANCLA OPCIONAL (`assignment_id` NULLABLE), en vez de una tabla hija de
-- `workout_assignments`. Razonamiento completo en la spec §2.1-2.2; lo
-- esencial:
--
--   - Un solo modelo cubre los tres jobs: hilo por sesión = filtrar por ancla;
--     mensaje suelto (F2) = ancla NULL. La alternativa "assignment_comments"
--     obligaba a una SEGUNDA tabla para el mensaje suelto, con su propia RLS,
--     sus badges y su superficie.
--   - RLS más barata: con `athlete_id` en la fila se REUSAN los helpers que ya
--     existen — `fn_athlete_managed_by_coach` / `fn_athlete_is_self`
--     (20260720120000, creados "deliberadamente genéricos… cualquier tabla
--     futura con athlete_id puede reusarlos"). CERO SQL de helpers nuevo. Con
--     la tabla hija habría que resolver la cadena de 4 saltos
--     assignment -> microcycle -> mesocycle -> periodization -> athlete dentro
--     de la policy, que es justo lo que provocó los timeouts 57014
--     (20260629110000).
--   - Badges baratos: no-leídos por atleta es UN `group by athlete_id` sobre
--     un índice parcial, sin mapeos intermedios.
--
-- El contra del modelo genérico (el par denormalizado (athlete_id,
-- assignment_id) puede divergir: un mensaje del atleta A anclado a una sesión
-- del atleta B) se cierra EN LA BD con el trigger de coherencia de ancla de
-- abajo — no queda como convención de aplicación, y protege también el camino
-- del coach (que escribe por policy, no por RPC).
--
-- GOBERNANZA (lección del hallazgo P1 #4 de docs/specs/app-atleta/mapa-y-divergencias.md).
-- Las migraciones del autoservicio del atleta viven hoy SOLO en el repo
-- hermano, aplicadas a la misma BD: un replay de un solo repo produce esquema
-- incompleto. Esta feature NO repite eso: tabla, trigger, índices, policies,
-- grants y las DOS RPCs del atleta se versionan AQUÍ (entrenos-online) aunque
-- su consumidor principal sea `entrenos-atleta`. Ese repo solo regenera tipos
-- y llama a las RPCs — cero migraciones nuevas allí.

-- ---------------------------------------------------------------------------
-- 1) Tabla
-- ---------------------------------------------------------------------------

create table if not exists public.coach_athlete_messages (
  id             uuid primary key default gen_random_uuid(),
  -- El CANAL: la pareja coach<->atleta queda determinada por el atleta
  -- (athletes.coach_id es el otro extremo). No hace falta tabla de
  -- conversaciones: la relación es 1:1 por construcción.
  athlete_id     uuid not null references public.athletes(id) on delete cascade,
  -- El ANCLA (opcional): NULL = mensaje suelto (F2). ON DELETE SET NULL, no
  -- CASCADE: borrar una asignación NO debe borrar historia de conversación —
  -- el mensaje sobrevive como suelto (decisión abierta #1 de la spec, la
  -- historia de la relación pesa más que el ciclo de vida del plan).
  assignment_id  uuid references public.workout_assignments(id) on delete set null,
  -- Traza de quién escribió, NO lógica (mismo criterio que
  -- athlete_threshold_proposals.source). SET NULL: borrar la cuenta no borra
  -- la historia del canal.
  sender_user_id uuid references auth.users(id) on delete set null,
  -- "Con qué sombrero" se escribió — capturado al escribir, NUNCA derivado de
  -- profiles.role (flag global de cuenta; una misma persona podría ser coach
  -- de unos y atleta de otro). Decide qué badge alimenta cada fila.
  sender_role    text not null,
  body           text not null,
  created_at     timestamptz not null default now(),
  -- Estado de lectura: NULL = el DESTINATARIO (la otra parte, nunca el autor)
  -- aún no lo leyó. Con exactamente 2 partes por canal, una columna basta:
  --   sender_role='athlete' ∧ read_at NULL -> cuenta para el badge del COACH
  --   sender_role='coach'   ∧ read_at NULL -> cuenta para el badge del ATLETA
  read_at        timestamptz,
  constraint coach_athlete_messages_sender_role_chk
    check (sender_role in ('coach', 'athlete')),
  constraint coach_athlete_messages_body_chk
    check (char_length(body) between 1 and 2000)
);

comment on table public.coach_athlete_messages is
  'Canal 1:1 coach<->atleta. assignment_id = ancla opcional (hilo por sesion); NULL = mensaje suelto. Append-only: sin UPDATE de body ni DELETE. El atleta escribe SOLO via RPC athlete_post_message.';
comment on column public.coach_athlete_messages.id is
  'PK generada por la BD. Fuera del GRANT de INSERT: nunca la fija el cliente.';
comment on column public.coach_athlete_messages.athlete_id is
  'EL CANAL. El otro extremo (el coach) se deduce de athletes.coach_id: la relacion es 1:1 por construccion y no hace falta tabla de conversaciones.';
comment on column public.coach_athlete_messages.assignment_id is
  'Ancla al hilo de una sesion. ON DELETE SET NULL: la conversacion sobrevive al borrado de la asignacion como mensajes sueltos.';
comment on column public.coach_athlete_messages.sender_user_id is
  'Quien escribio (auth.users). Traza, no logica — el rol efectivo lo dice sender_role. SET NULL al borrar la cuenta: la historia del canal no se pierde.';
comment on column public.coach_athlete_messages.sender_role is
  'Rol con el que se escribio, capturado en el momento (no derivado de profiles.role). Determina que policy de INSERT aplica y que badge alimenta.';
comment on column public.coach_athlete_messages.body is
  'Texto del mensaje, 1..2000 caracteres (mismo tope que el schema zod de la app). Append-only: no hay policy de UPDATE sobre esta columna ni GRANT que la permita.';
comment on column public.coach_athlete_messages.created_at is
  'Instante del envio. Ordena el hilo. Fuera del GRANT de INSERT: la fija el default.';
comment on column public.coach_athlete_messages.read_at is
  'NULL = no leido por el destinatario. Lo marca la parte contraria al sender_role (coach marca filas athlete y viceversa). Alimenta los badges de ambos lados.';

-- ---------------------------------------------------------------------------
-- 2) Índices desde el día 1 (lección literal de 20260718120000_perf_indexes_57014)
-- ---------------------------------------------------------------------------

-- Línea de tiempo del canal (historial completo, hilo suelto F2, /perfil).
create index if not exists cam_channel_idx
  on public.coach_athlete_messages (athlete_id, created_at);

-- Hilo de una sesión (query más frecuente: abrir el sheet / la tarjeta).
create index if not exists cam_thread_idx
  on public.coach_athlete_messages (assignment_id, created_at)
  where assignment_id is not null;

-- No-leídos: índice PARCIAL (mismo idioma que
-- ai_workout_proposals_microcycle_pending_idx). Cubre AMBAS direcciones con el
-- prefijo (athlete_id, sender_role): badge del roster (coach) y del atleta.
-- El mapa por-asignación de un plan NO necesita índice propio: se piden las
-- filas no-leídas del atleta (acotadas por definición, decrecientes) y se
-- agrupan por assignment_id en memoria.
create index if not exists cam_unread_idx
  on public.coach_athlete_messages (athlete_id, sender_role)
  where read_at is null;

-- ---------------------------------------------------------------------------
-- 3) Trigger de coherencia del ANCLA
-- ---------------------------------------------------------------------------
-- Cierra en la BD (no por convención de aplicación) el único contra real del
-- modelo genérico: que el par (athlete_id, assignment_id) diverja. Protege los
-- DOS caminos de escritura — la policy del coach y la RPC del atleta.
--
-- SECURITY DEFINER por el mismo motivo que los helpers fn_*: el EXISTS recorre
-- workout_assignments/microcycles/mesocycles/periodizations, todas con RLS
-- propia; dentro de una función definer se evalúa una vez y no expande
-- políticas en cascada.

create or replace function public.fn_cam_check_anchor()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.assignment_id is not null then
    if not exists (
      select 1
      from public.workout_assignments wa
        join public.microcycles mc on mc.id = wa.microcycle_id
        join public.mesocycles m on m.id = mc.mesocycle_id
        join public.periodizations p on p.id = m.periodization_id
      where wa.id = new.assignment_id and p.athlete_id = new.athlete_id
    ) then
      raise exception 'ancla incoherente: la asignacion no pertenece al atleta del canal';
    end if;
  end if;
  return new;
end;
$$;

comment on function public.fn_cam_check_anchor() is
  'Valida que assignment_id (si no es NULL) pertenezca al atleta del canal. SECURITY DEFINER para no reevaluar la RLS de la cadena assignment->microcycle->mesocycle->periodization.';

drop trigger if exists cam_check_anchor on public.coach_athlete_messages;
create trigger cam_check_anchor
  before insert on public.coach_athlete_messages
  for each row execute function public.fn_cam_check_anchor();

-- ---------------------------------------------------------------------------
-- 4) RLS — lectura para ambas partes, escritura del coach por policy
-- ---------------------------------------------------------------------------
-- Contraste deliberado con `athletes.coach_notes` (20260603140000): aquello es
-- PRIVADO del coach; esto es visible por las dos partes del vínculo — es la
-- razón de ser de la feature.
--
-- Los helpers ya existen (20260720120000): NUNCA un EXISTS inline en una
-- policy (162 subplans -> 57014, 20260629110000) y siempre `(select auth.uid())`
-- para que sea initplan y no por-fila (20260629100000). Los dos helpers ya
-- cumplen ambas cosas.

alter table public.coach_athlete_messages enable row level security;

-- LECTURA — ambas partes del vínculo ven el canal completo.
drop policy if exists cam_coach_read on public.coach_athlete_messages;
create policy cam_coach_read on public.coach_athlete_messages
  for select to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id));

drop policy if exists cam_athlete_read on public.coach_athlete_messages;
create policy cam_athlete_read on public.coach_athlete_messages
  for select to authenticated
  using (public.fn_athlete_is_self(athlete_id));

-- INSERT — SOLO el coach por policy (el atleta escribe vía RPC, §5). El
-- sender_role queda fijado al sombrero real: un coach no puede falsear
-- sender_role='athlete' y contaminar el badge del otro lado.
drop policy if exists cam_coach_insert on public.coach_athlete_messages;
create policy cam_coach_insert on public.coach_athlete_messages
  for insert to authenticated
  with check (
    sender_role = 'coach'
    and sender_user_id = (select auth.uid())
    and public.fn_athlete_managed_by_coach(athlete_id)
  );

-- MARCAR LEÍDO — el coach solo puede tocar filas DEL ATLETA (nunca las suyas:
-- nadie "confirma lectura" de su propio mensaje ni manipula el badge ajeno).
drop policy if exists cam_coach_mark_read on public.coach_athlete_messages;
create policy cam_coach_mark_read on public.coach_athlete_messages
  for update to authenticated
  using (
    sender_role = 'athlete'
    and public.fn_athlete_managed_by_coach(athlete_id)
  )
  with check (
    sender_role = 'athlete'
    and public.fn_athlete_managed_by_coach(athlete_id)
  );

-- Sin policy de DELETE para NADIE: canal append-only (decisión abierta #2 de
-- la spec). Un typo se corrige escribiendo otro mensaje; si algún día duele de
-- verdad, V3 con `edited_at`.

-- Estrechamiento por GRANT (defensa en profundidad; "la RLS no sabe de
-- columnas" — mismo movimiento que 20260720120000:171-178). Supabase concede
-- todos los privilegios sobre las tablas nuevas de `public`, así que hay que
-- revocarlos explícitamente.
revoke all on public.coach_athlete_messages from anon, authenticated;
grant select on public.coach_athlete_messages to authenticated;
grant insert (athlete_id, assignment_id, sender_user_id, sender_role, body)
  on public.coach_athlete_messages to authenticated;
-- UPDATE SOLO de read_at: reescribir `body` es imposible A NIVEL DE BD aunque
-- apareciera un cliente browser directo. `id`/`created_at`/`read_at` quedan
-- fuera del GRANT de INSERT — los fija la BD o el flujo de lectura.
grant update (read_at) on public.coach_athlete_messages to authenticated;

-- ---------------------------------------------------------------------------
-- 5) RPCs del ATLETA — su única superficie de escritura y EL CONTRATO con la
--    app hermana (entrenos-atleta, misma BD)
-- ---------------------------------------------------------------------------
-- Mismo esqueleto que `athlete_propose_threshold` (20260720120000:191-277) y
-- que `athlete_log_assignment` (repo atleta, 20260529120000): identidad con
-- `athletes.user_id = auth.uid()`, validación del payload, revoke a
-- anon/public + grant a authenticated.
--
-- Por qué RPC y no una policy de INSERT del atleta: (1) es el patrón ya
-- establecido dos veces en este producto; (2) es superficie más ESTRECHA — la
-- RPC valida qué se escribe y para quién; (3) no alimenta la cascada de
-- policies RLS que causó los 57014.
--
-- La app hermana consume ESTO y nada más: no importa nada de entrenos-online.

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

  -- 3) F0: el ancla es OBLIGATORIA. El hilo SUELTO llega en F2 relajando
  --    EXACTAMENTE esta línea — la tabla, los índices, la RLS y los badges ya
  --    lo soportan por diseño. Cambio aditivo, no breaking, para la firma que
  --    consume la app hermana.
  if p_assignment_id is null then
    raise exception 'mensaje sin sesion todavia no soportado';
  end if;

  -- 4) Insert (el trigger de coherencia de ancla revalida el par).
  insert into public.coach_athlete_messages
    (athlete_id, assignment_id, sender_user_id, sender_role, body)
  values
    (p_athlete_id, p_assignment_id, auth.uid(), 'athlete', btrim(p_body))
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.athlete_post_message(uuid, text, uuid) is
  'El ATLETA escribe en su canal con el coach. Unica superficie de escritura del atleta sobre coach_athlete_messages (no hay policy de INSERT para el). F0: p_assignment_id es OBLIGATORIO (el mensaje suelto llega en F2). Devuelve el id de la fila creada.';

-- p_assignment_id NULL = el hilo SUELTO (no "todo el canal": marcar todo leído
-- de golpe no es ningún job — se lee hilo a hilo). `is not distinct from`
-- para que NULL case con NULL.
create or replace function public.athlete_mark_thread_read(
  p_athlete_id    uuid,
  p_assignment_id uuid default null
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

  -- Solo las filas del COACH: el atleta nunca "confirma lectura" de sus
  -- propios mensajes (eso apagaría el badge del coach).
  update public.coach_athlete_messages
     set read_at = now()
   where athlete_id = p_athlete_id
     and sender_role = 'coach'
     and read_at is null
     and assignment_id is not distinct from p_assignment_id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.athlete_mark_thread_read(uuid, uuid) is
  'El ATLETA marca leido un hilo (p_assignment_id NULL = el hilo suelto). Solo toca filas sender_role=coach. Devuelve cuantas filas marco.';

revoke execute on function public.athlete_post_message(uuid, text, uuid) from anon, public;
grant execute on function public.athlete_post_message(uuid, text, uuid) to authenticated;
revoke execute on function public.athlete_mark_thread_read(uuid, uuid) from anon, public;
grant execute on function public.athlete_mark_thread_read(uuid, uuid) to authenticated;
