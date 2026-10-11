-- M5 push — suscripciones Web Push del atleta.
--
-- SE APLICA A MANO en el SQL Editor del dashboard de Supabase. NO uses
-- `supabase db push`: hay drift entre el repo y la base remota y falla. Este
-- fichero existe para que el repo NO quede desincronizado del dashboard: es la
-- copia fiel de lo que se pegó allí.
--
-- ES IDEMPOTENTE a propósito (se puede volver a ejecutar entero sin romper).
-- El borrador original (`docs/specs/app-atleta/m5-push/push_subscriptions.draft.sql`)
-- usaba `create policy` a secas, que REVIENTA si la policy ya existe: al
-- aplicarlo dos veces se quedaba a medias. Aquí cada policy va precedida de su
-- `drop policy if exists`, y la tabla/índice usan `if not exists`.
--
-- `p_user_agent` se añadió respecto al borrador porque la tabla declara la
-- columna `user_agent` pero la RPC original nunca la escribía: siempre quedaba
-- NULL. El parámetro tiene `default null`, así que las llamadas actuales de
-- `lib/push/actions.ts` (que aún no lo pasan) siguen funcionando sin cambios.
--
-- Crea:
--   1. tabla  public.push_subscriptions        (una fila por dispositivo/endpoint)
--   2. RLS    el atleta solo ve/gestiona las suyas (athletes.user_id = auth.uid())
--   3. RPC    athlete_upsert_push_subscription  (única superficie de ALTA)
--   4. RPC    athlete_delete_push_subscription  (baja)
--
-- El EMISOR (cron + web-push) lee esta tabla con la service_role key, que
-- bypassa RLS: no necesita ninguna policy propia.

create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  athlete_id  uuid not null references public.athletes (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists push_subscriptions_athlete_id_idx
  on public.push_subscriptions (athlete_id);

comment on table public.push_subscriptions is
  'Suscripciones Web Push del atleta (M5). Alta/baja via RPC SECURITY DEFINER; el envio lo hace el emisor con service_role.';

alter table public.push_subscriptions enable row level security;

drop policy if exists "athlete selects own push subscriptions" on public.push_subscriptions;
create policy "athlete selects own push subscriptions"
  on public.push_subscriptions for select to authenticated
  using (athlete_id in (select id from public.athletes where user_id = auth.uid()));

drop policy if exists "athlete inserts own push subscriptions" on public.push_subscriptions;
create policy "athlete inserts own push subscriptions"
  on public.push_subscriptions for insert to authenticated
  with check (athlete_id in (select id from public.athletes where user_id = auth.uid()));

drop policy if exists "athlete updates own push subscriptions" on public.push_subscriptions;
create policy "athlete updates own push subscriptions"
  on public.push_subscriptions for update to authenticated
  using (athlete_id in (select id from public.athletes where user_id = auth.uid()))
  with check (athlete_id in (select id from public.athletes where user_id = auth.uid()));

drop policy if exists "athlete deletes own push subscriptions" on public.push_subscriptions;
create policy "athlete deletes own push subscriptions"
  on public.push_subscriptions for delete to authenticated
  using (athlete_id in (select id from public.athletes where user_id = auth.uid()));

-- RPC de alta (upsert por endpoint). El emisor usa service_role y bypassa RLS.
create or replace function public.athlete_upsert_push_subscription(
  p_athlete_id uuid,
  p_endpoint   text,
  p_p256dh     text,
  p_auth       text,
  p_user_agent text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.athletes where id = p_athlete_id and user_id = auth.uid()
  ) then
    raise exception 'not authorized for athlete %', p_athlete_id using errcode = '42501';
  end if;

  insert into public.push_subscriptions
    (athlete_id, endpoint, p256dh, auth, user_agent, updated_at)
  values
    (p_athlete_id, p_endpoint, p_p256dh, p_auth, p_user_agent, now())
  on conflict (endpoint) do update
    set athlete_id = excluded.athlete_id,
        p256dh     = excluded.p256dh,
        auth       = excluded.auth,
        user_agent = coalesce(excluded.user_agent, push_subscriptions.user_agent),
        updated_at = now();
end;
$$;

revoke all on function public.athlete_upsert_push_subscription(uuid, text, text, text, text) from public;
grant execute on function public.athlete_upsert_push_subscription(uuid, text, text, text, text) to authenticated;

create or replace function public.athlete_delete_push_subscription(
  p_athlete_id uuid,
  p_endpoint   text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.athletes where id = p_athlete_id and user_id = auth.uid()
  ) then
    raise exception 'not authorized for athlete %', p_athlete_id using errcode = '42501';
  end if;

  delete from public.push_subscriptions
  where endpoint = p_endpoint and athlete_id = p_athlete_id;
end;
$$;

revoke all on function public.athlete_delete_push_subscription(uuid, text) from public;
grant execute on function public.athlete_delete_push_subscription(uuid, text) to authenticated;
