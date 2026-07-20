-- Propuestas de umbral del ATLETA → decide el ENTRENADOR.
--
-- PROBLEMA (P0). `athlete_thresholds` es la tabla CANÓNICA de umbrales
-- (20260528000000_athlete_thresholds_and_zones.sql) y solo el coach la
-- escribe: su única policy es `athlete_thresholds_coach_rw`
-- (`coach_id = auth.uid()`). Pero el atleta edita sus umbrales en SU app
-- (`entrenos-atleta`, `/zonas` → `athlete_physiology`), y eso no llega al
-- coach por ningún sitio: el coach sigue planificando con umbrales viejos
-- sin enterarse de que el atleta ya se remidió.
--
-- DECISIÓN DE PRODUCTO: GANA EL ENTRENADOR. El valor del atleta NUNCA
-- sobrescribe `athlete_thresholds`. Se registra aquí como PROPUESTA; el
-- coach la ve en su panel unificado de umbrales
-- (`components/athletes/athlete-thresholds-card.tsx`) y decide si la adopta
-- o la descarta. Adoptar reusa el write-path que ya existe
-- (`upsertAthleteThreshold`), que a su vez espeja hacia
-- `athlete_physiology` vía `lib/athletes/threshold-sync.ts` — sin duplicar
-- esa lógica.
--
-- POR QUÉ RPC Y NO UNA POLICY NUEVA. La escritura del atleta entra por una
-- función SECURITY DEFINER, no por una policy RLS sobre la tabla:
--   1. Es el patrón que ya usa este proyecto para escrituras del atleta
--      (`athlete_log_assignment`, `entrenos-atleta/supabase/migrations/
--      20260529120000_athlete_self_service.sql`).
--   2. Es una superficie más ESTRECHA: la RPC valida qué se propone y para
--      quién; una policy dejaría al atleta escribir cualquier fila que
--      pasara el `using`/`with check`.
--   3. La cascada de policies RLS fue la causa raíz de los timeouts 57014
--      que se arreglaron hace nada (20260718120000_perf_indexes_57014.sql,
--      20260719100000_rls_security_definer_wa_zone_targets.sql). No la
--      alimentamos con una policy de escritura más.

-- ---------------------------------------------------------------------------
-- 0) Helpers SECURITY DEFINER de ámbito ATLETA
-- ---------------------------------------------------------------------------
-- No existían. Los `fn_*` actuales
-- (20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql) son
-- de ámbito microciclo/sesión: `fn_microcycle_managed_by_coach`,
-- `fn_microcycle_owned_by_athlete`, `fn_session_visible_to_athlete`.
--
-- Se crean estos dos con EXACTAMENTE el mismo patrón y por el mismo motivo:
-- un `exists (select 1 from athletes ...)` escrito EN LÍNEA dentro de una
-- policy vuelve a evaluar la RLS de `athletes` (que tiene sus propias
-- policies, coach y self), y esa expansión en cascada es justo lo que
-- provocaba los 57014. Dentro de una función SECURITY DEFINER el EXISTS
-- salta la RLS y se evalúa una sola vez.
--
-- Son deliberadamente genéricos (reciben `athlete_id`, no una fila de esta
-- tabla): cualquier tabla futura con `athlete_id` puede reusarlos en vez de
-- volver a escribir el EXISTS a mano.

create or replace function public.fn_athlete_managed_by_coach(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from athletes a
    where a.id = p_athlete_id and a.coach_id = (select auth.uid())
  );
$$;

create or replace function public.fn_athlete_is_self(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from athletes a
    where a.id = p_athlete_id and a.user_id = (select auth.uid())
  );
$$;

comment on function public.fn_athlete_managed_by_coach(uuid) is
  'true si el atleta pertenece al coach autenticado. SECURITY DEFINER para que el EXISTS sobre athletes NO reevalue la RLS de athletes dentro de una policy (misma razon que los fn_* de 20260629110000).';
comment on function public.fn_athlete_is_self(uuid) is
  'true si el atleta ES el usuario autenticado (athletes.user_id). SECURITY DEFINER por el mismo motivo que fn_athlete_managed_by_coach.';

revoke execute on function public.fn_athlete_managed_by_coach(uuid) from anon, public;
revoke execute on function public.fn_athlete_is_self(uuid) from anon, public;
grant execute on function public.fn_athlete_managed_by_coach(uuid) to authenticated;
grant execute on function public.fn_athlete_is_self(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 1) Tabla de propuestas
-- ---------------------------------------------------------------------------
-- DECISIÓN DE DISEÑO (la no trivial): PRIMARY KEY (athlete_id, discipline_id)
-- — UNA fila por atleta y disciplina, con upsert — en vez de un histórico
-- append-only. Razonamiento:
--
--   - Esto es una SEÑAL DE DIVERGENCIA VIVA ("ahora mismo el atleta dice que
--     su CSS es X y tú tienes Y"), no un log de auditoría. Al coach le
--     importa el ÚLTIMO valor, no la lista de guardados intermedios.
--   - Con append-only, un atleta que toquetea `/zonas` tres veces en una
--     semana le deja al coach 3 avisos pendientes de la MISMA disciplina que
--     dicen casi lo mismo. Eso es ruido, y además es peligroso: invita a
--     adoptar por error un valor ya superado.
--   - Con PK (athlete_id, discipline_id) + upsert, la propuesta nueva
--     SUSTITUYE a la pendiente anterior de esa disciplina. Como mucho hay un
--     aviso por disciplina y siempre es el vigente.
--   - Coste asumido a conciencia: se pierde el rastro de las propuestas
--     superadas. Es aceptable porque el histórico real del dato ya vive en
--     otro sitio (`athlete_physiology.updated_at` en la app del atleta, y el
--     historial de campos del coach) — duplicarlo aquí no aporta nada.
--
-- Las columnas de valor son un ESPEJO EXACTO de `athlete_thresholds`
-- (mismos nombres de concepto, mismos tipos, misma unidad) para que adoptar
-- sea una copia literal sin conversiones ni sorpresas de redondeo.

create table if not exists public.athlete_threshold_proposals (
  athlete_id    uuid not null references public.athletes(id) on delete cascade,
  discipline_id smallint not null references public.disciplines(id) on delete restrict,
  -- Natación/carrera: ritmo umbral propuesto en segundos (seg/100m o seg/km).
  proposed_pace_seconds int,
  -- Ciclismo: FTP propuesto en W/kg.
  proposed_cycling_decimal numeric(4,2),
  proposed_at   timestamptz not null default now(),
  -- pending: el coach todavía no ha decidido.
  -- adopted:  el coach la copió a athlete_thresholds.
  -- discarded: el coach dijo que no.
  status        text not null default 'pending',
  resolved_at   timestamptz,
  resolved_by   uuid references auth.users(id) on delete set null,
  -- De qué flujo del atleta salió (traza para depurar, no para lógica).
  source        text not null default 'athlete_zones',
  primary key (athlete_id, discipline_id),
  constraint athlete_threshold_proposals_status_chk
    check (status in ('pending', 'adopted', 'discarded')),
  -- Mismo invariante que athlete_thresholds: al menos un valor presente.
  constraint athlete_threshold_proposals_value_chk
    check (proposed_pace_seconds is not null or proposed_cycling_decimal is not null),
  -- Una propuesta resuelta tiene fecha de resolución y viceversa.
  constraint athlete_threshold_proposals_resolved_chk
    check ((status = 'pending') = (resolved_at is null))
);

comment on table public.athlete_threshold_proposals is
  'Umbral que el ATLETA propone desde su app. NO es canonico: athlete_thresholds manda y solo la escribe el coach. Una fila por (atleta, disciplina) — la propuesta nueva sustituye a la pendiente anterior (ver comentario de diseno en la migracion).';
comment on column public.athlete_threshold_proposals.proposed_pace_seconds is
  'Natacion: CSS propuesto en seg/100m. Carrera: ritmo umbral en seg/km. NULL para ciclismo. Misma unidad que athlete_thresholds.threshold_pace_seconds.';
comment on column public.athlete_threshold_proposals.proposed_cycling_decimal is
  'Ciclismo: FTP propuesto en W/kg. NULL para natacion/carrera. Misma unidad que athlete_thresholds.threshold_cycling_decimal.';
comment on column public.athlete_threshold_proposals.status is
  'pending | adopted | discarded. Solo el coach la mueve de pending; el atleta solo puede crear/reemplazar pendientes via athlete_propose_threshold().';
comment on column public.athlete_threshold_proposals.source is
  'Flujo del atleta que la genero (athlete_zones = guardado manual de /zonas, athlete_modeled_ftp = boton de aplicar mFTP). Traza, no logica.';

-- Listado de pendientes del coach (dashboard / ficha de atleta).
create index if not exists athlete_threshold_proposals_pending_idx
  on public.athlete_threshold_proposals (athlete_id)
  where status = 'pending';

alter table public.athlete_threshold_proposals enable row level security;

-- ---------------------------------------------------------------------------
-- 2) RLS — lectura para ambos, resolución solo para el coach
-- ---------------------------------------------------------------------------
-- Ninguna policy de INSERT: la ÚNICA superficie de escritura del atleta es
-- la RPC de abajo (SECURITY DEFINER, corre como owner y salta la RLS).

drop policy if exists "athlete_threshold_proposals_coach_read" on public.athlete_threshold_proposals;
create policy "athlete_threshold_proposals_coach_read" on public.athlete_threshold_proposals
  for select to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id));

drop policy if exists "athlete_threshold_proposals_coach_resolve" on public.athlete_threshold_proposals;
create policy "athlete_threshold_proposals_coach_resolve" on public.athlete_threshold_proposals
  for update to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id))
  with check (public.fn_athlete_managed_by_coach(athlete_id));

drop policy if exists "athlete_threshold_proposals_athlete_read" on public.athlete_threshold_proposals;
create policy "athlete_threshold_proposals_athlete_read" on public.athlete_threshold_proposals
  for select to authenticated
  using (public.fn_athlete_is_self(athlete_id));

-- Estrechamiento a nivel de GRANT (la RLS no sabe de columnas): el coach
-- puede RESOLVER una propuesta pero no reescribir el valor propuesto, y
-- nadie puede insertar/borrar directamente. Supabase concede por defecto
-- todos los privilegios sobre las tablas nuevas de `public` a anon y
-- authenticated, así que hay que revocarlos explícitamente.
revoke all on public.athlete_threshold_proposals from anon, authenticated;
grant select on public.athlete_threshold_proposals to authenticated;
grant update (status, resolved_at, resolved_by) on public.athlete_threshold_proposals to authenticated;

-- ---------------------------------------------------------------------------
-- 3) RPC del atleta — la única superficie de escritura
-- ---------------------------------------------------------------------------
-- Verifica que quien llama ES ese atleta con el mismo chequeo que usa
-- `athlete_log_assignment`: `athletes.user_id = auth.uid()`.
--
-- Devuelve:
--   'pending' → propuesta registrada (nueva o reemplazando a la anterior).
--   'noop'    → el coach YA tiene exactamente ese valor; no hay nada que
--               proponer, y se limpia cualquier pendiente de esa disciplina.

create or replace function public.athlete_propose_threshold(
  p_athlete_id      uuid,
  p_discipline_id   int,
  p_pace_seconds    int     default null,
  p_cycling_decimal numeric default null,
  p_source          text    default 'athlete_zones'
) returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_current_pace int;
  v_current_dec  numeric;
begin
  -- 1) Autorización: el llamante tiene que SER ese atleta.
  if not exists (
    select 1 from public.athletes a
    where a.id = p_athlete_id and a.user_id = auth.uid()
  ) then
    raise exception 'atleta no encontrado o sin permiso';
  end if;

  -- 2) Validación del payload.
  if p_discipline_id is null then
    raise exception 'disciplina requerida';
  end if;
  if p_pace_seconds is null and p_cycling_decimal is null then
    raise exception 'propuesta vacia: hace falta ritmo o w/kg';
  end if;
  if p_pace_seconds is not null and p_pace_seconds <= 0 then
    raise exception 'ritmo invalido: %', p_pace_seconds;
  end if;
  if p_cycling_decimal is not null and p_cycling_decimal <= 0 then
    raise exception 'w/kg invalido: %', p_cycling_decimal;
  end if;

  -- 3) ¿El coach ya tiene EXACTAMENTE este valor? Entonces no hay nada que
  --    proponer. Pasa de verdad: justo después de que el coach adopte, el
  --    atleta vuelve a guardar /zonas con el mismo número y sin esto le
  --    reabriríamos el mismo aviso. Se limpia el pendiente y se sale.
  select t.threshold_pace_seconds, t.threshold_cycling_decimal
    into v_current_pace, v_current_dec
  from public.athlete_thresholds t
  where t.athlete_id = p_athlete_id
    and t.discipline_id = p_discipline_id::smallint;

  if found
     and v_current_pace is not distinct from p_pace_seconds
     and v_current_dec  is not distinct from p_cycling_decimal
  then
    delete from public.athlete_threshold_proposals
     where athlete_id = p_athlete_id
       and discipline_id = p_discipline_id::smallint
       and status = 'pending';
    return 'noop';
  end if;

  -- 4) Upsert: la propuesta nueva SUSTITUYE a la pendiente anterior (y
  --    reabre una ya resuelta, porque el atleta ha vuelto a cambiar el dato).
  insert into public.athlete_threshold_proposals (
    athlete_id, discipline_id,
    proposed_pace_seconds, proposed_cycling_decimal,
    proposed_at, status, resolved_at, resolved_by, source
  ) values (
    p_athlete_id, p_discipline_id::smallint,
    p_pace_seconds, p_cycling_decimal,
    now(), 'pending', null, null, coalesce(p_source, 'athlete_zones')
  )
  on conflict (athlete_id, discipline_id) do update set
    proposed_pace_seconds    = excluded.proposed_pace_seconds,
    proposed_cycling_decimal = excluded.proposed_cycling_decimal,
    proposed_at              = excluded.proposed_at,
    status                   = 'pending',
    resolved_at              = null,
    resolved_by              = null,
    source                   = excluded.source;

  return 'pending';
end;
$$;

comment on function public.athlete_propose_threshold(uuid, int, int, numeric, text) is
  'El atleta REGISTRA una propuesta de umbral (no escribe athlete_thresholds: manda el coach). Unica superficie de escritura del atleta sobre athlete_threshold_proposals. Devuelve pending | noop.';

revoke execute on function public.athlete_propose_threshold(uuid, int, int, numeric, text) from anon, public;
grant execute on function public.athlete_propose_threshold(uuid, int, int, numeric, text) to authenticated;
