-- Envío continuo al reloj (fase 9, decisión 20) — la COLA que deja mandar sin
-- sesión. NO APLICADA: se aprueba junto a 20261220150000_periodizacion_rediseno.sql
-- (de la que usa `periodizations.horizonte_semanas`).
--
-- Por qué una cola y no un cron que componga: componer una sesión para
-- intervals.icu lee una docena de tablas con la RLS del entrenador
-- (`lib/publish/eventos-de-la-semana.ts`), y sin sesión la RLS no deja leer
-- nada; la clave de servicio está prohibida en runtime
-- (`lib/supabase/no-service-role-in-runtime.test.ts`). Así que se compone
-- DONDE HAY SESIÓN (al abrir la Temporada del atleta) y se guarda aquí lo
-- compuesto; el cron (`app/api/cron/reloj/route.ts`) solo lo manda, por dos
-- RPC SECURITY DEFINER con secreto, como la traída de intervals.icu.
--
--   · `reloj_preparados`: un evento de intervals.icu ya compuesto por sesión
--     (su `external_id`), con cuándo se preparó y cuándo se mandó.
--   · `reloj_cron_por_enviar`: lo preparado que cae en el horizonte de su plan
--     (de hoy en adelante; nunca antes), sin mandar o cambiado desde que se
--     mandó, de atletas con id de intervals.icu. Se salta lo preparado ANTES de
--     un cambio en sus lesiones: nunca a carretera con una lesión que no vio.
--   · `reloj_cron_enviados`: lo apunta como mandado (solo si no se volvió a
--     preparar entre medias).
--
-- DESPUÉS DE APLICARLA, el dueño registra el secreto (el MISMO valor que la
-- variable `RELOJ_CRON_DB_SECRET` de Vercel en la app del entrenador):
--
--   insert into private.webhook_secrets (name, secret_sha256)
--   values ('reloj_cron', extensions.digest('<el secreto>', 'sha256'))
--   on conflict (name) do update set secret_sha256 = excluded.secret_sha256, updated_at = now();
--
-- Deshacer: REVERTIR_NO_APLICADA_reloj_envio_continuo.sql.
-- Test: lib/temporada/reloj-migracion.test.ts (PGlite).

begin;

create table if not exists public.reloj_preparados (
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  external_id text not null check (length(external_id) between 1 and 200),
  fecha date not null,
  evento jsonb not null check (jsonb_typeof(evento) = 'object'),
  preparado_en timestamptz not null default now(),
  enviado_en timestamptz,
  primary key (periodization_id, external_id)
);

comment on table public.reloj_preparados is
  'Eventos de intervals.icu ya compuestos (con sesión) que el cron del reloj manda sin sesión (fase 9).';

create index if not exists reloj_preparados_fecha on public.reloj_preparados (fecha);

alter table public.reloj_preparados enable row level security;
create policy reloj_preparados_coach on public.reloj_preparados
  for all to authenticated
  using (public.fn_periodization_managed_by_coach(periodization_id))
  with check (public.fn_periodization_managed_by_coach(periodization_id));
revoke all on public.reloj_preparados from anon;
grant select, insert, update, delete on public.reloj_preparados to authenticated;
grant all on public.reloj_preparados to service_role;

-- Lo que toca mandar hoy. `p_limite` acota la pasada (como mucho 500).
create or replace function public.reloj_cron_por_enviar(p_secret text, p_hoy date, p_limite integer)
returns table (
  periodization_id uuid,
  athlete_id uuid,
  icu_athlete_id text,
  external_id text,
  fecha date,
  evento jsonb,
  preparado_en timestamptz
)
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('reloj_cron', p_secret);
  return query
    select r.periodization_id, p.athlete_id, trim(a.intervals_icu_athlete_id), r.external_id, r.fecha, r.evento, r.preparado_en
      from public.reloj_preparados r
      join public.periodizations p on p.id = r.periodization_id
      join public.athletes a on a.id = p.athlete_id
     where coalesce(trim(a.intervals_icu_athlete_id), '') <> ''
       and r.fecha >= p_hoy
       and r.fecha <= date_trunc('week', p_hoy)::date + (coalesce(p.horizonte_semanas, 2) * 7 - 1)
       and (r.enviado_en is null or r.enviado_en < r.preparado_en)
       and not exists (
         select 1 from public.athlete_injuries i
          where i.athlete_id = p.athlete_id and i.updated_at > r.preparado_en
       )
     order by r.fecha, r.periodization_id, r.external_id
     limit greatest(least(coalesce(p_limite, 0), 500), 0);
end;
$function$;

-- Apunta como mandados los de un plan. Solo los preparados hasta `p_preparado_hasta`
-- (lo leído en la pasada): si se volvieron a preparar entre medias, siguen pendientes.
create or replace function public.reloj_cron_enviados(
  p_secret text,
  p_periodization_id uuid,
  p_external_ids text[],
  p_preparado_hasta timestamptz
)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_n integer;
begin
  perform private.assert_webhook_secret('reloj_cron', p_secret);
  update public.reloj_preparados r
     set enviado_en = now()
   where r.periodization_id = p_periodization_id
     and r.external_id = any(coalesce(p_external_ids, '{}'))
     and r.preparado_en <= p_preparado_hasta;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;

revoke all on function public.reloj_cron_por_enviar(text, date, integer) from public;
revoke all on function public.reloj_cron_enviados(text, uuid, text[], timestamptz) from public;
grant execute on function public.reloj_cron_por_enviar(text, date, integer) to anon, authenticated, service_role;
grant execute on function public.reloj_cron_enviados(text, uuid, text[], timestamptz) to anon, authenticated, service_role;

commit;
