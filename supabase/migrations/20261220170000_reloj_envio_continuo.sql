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
--   · `reloj_invalidar_por_asignacion` (trigger en `workout_assignments`): la
--     cola se INVALIDA cuando el plan cambia por cualquier otra puerta.
--
-- ── LA COLA SE INVALIDA AL CAMBIAR EL PLAN (B9) ─────────────────────────────
-- Sin esto, lo preparado al abrir la Temporada se quedaba en la cola aunque
-- luego se cambiara el plan por otra pantalla (la ficha del atleta, el grupo,
-- el copiloto): el cron mandaba la versión VIEJA y pisaba en el reloj la
-- buena (p. ej. la que acababa de mandar «Al reloj»). Y una sesión borrada
-- del plan seguía en la cola y salía igual.
--
-- Se eligió un trigger AFTER INSERT/UPDATE/DELETE en `workout_assignments`
-- que BORRA de la cola las filas de ese plan desde el día cambiado (el más
-- temprano de antes y después) en adelante, más la fila de la propia
-- asignación. Lo borrado no sale hasta que alguien vuelva a abrir la
-- Temporada, que lo compone de nuevo con lo que hay. Por qué así:
--   · «no mandar lo preparado hace más de N horas» NO arregla el caso que
--     importa: se abre la Temporada a las 20:00, se cambia la ficha y se
--     manda «Al reloj» a las 21:00, y el cron de las 05:30 manda lo de las
--     20:00 (tiene 9 h). Y con N pequeño mata el envío continuo, que existe
--     justo para cuando nadie abre la Temporada en días.
--   · Desde el día en adelante y no solo la fila: lo que viaja de una sesión
--     depende de las otras del mismo día y semana (la línea de gomas,
--     `lib/publish/linea-de-gomas.ts`). Borrar de más solo retrasa envíos;
--     borrar de menos manda algo viejo. Se prefiere lo primero.
--   · Lo que apunta el ATLETA (hecho, RPE, sensaciones, comentario, estado)
--     NO invalida: no cambia lo que se manda y vaciaría la cola cada día.
--     Cualquier otra columna, también una que se añada mañana, invalida.
--   · El plan se busca por el microciclo y, si este ya no existe (borrado en
--     cascada), por la propia fila de la cola (`external_id` = `eo-<id>`,
--     `externalIdOf` en `lib/publish/icu-payload.ts`).
--   · SECURITY DEFINER: quien cambia la asignación (el atleta en su app, el
--     grupo) puede no tener permiso sobre la cola, y la invalidación tiene
--     que ocurrir siempre.
-- Lo que NO cubre (abierto): cambiar un entreno de la biblioteca, una sesión
-- o los umbrales del atleta cambia lo que se manda sin tocar la asignación;
-- y lo borrado del plan NO se quita de intervals.icu (hoy nadie borra allí,
-- tampoco «Al reloj»): con esto, al menos, el cron deja de mandarlo.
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
create index if not exists reloj_preparados_plan_fecha on public.reloj_preparados (periodization_id, fecha);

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

-- B9: invalida la cola cuando cambia una asignación (ver la cabecera).
create or replace function public.reloj_invalidar_por_asignacion()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  -- Lo que apunta el atleta: no cambia lo que viaja al reloj.
  c_del_atleta constant text[] := array[
    'status', 'athlete_feedback', 'athlete_feeling', 'athlete_rpe',
    'completed_at', 'completed_by', 'actual_tss', 'actual_eco', 'actual_tss_source'
  ];
  v_ids text[];
  v_micros uuid[];
  v_desde date;
begin
  if tg_op = 'UPDATE' and (to_jsonb(old) - c_del_atleta) = (to_jsonb(new) - c_del_atleta) then
    return null;
  end if;
  if tg_op = 'INSERT' then
    v_ids := array['eo-' || new.id::text];
    v_micros := array[new.microcycle_id];
    v_desde := new.scheduled_date;
  elsif tg_op = 'DELETE' then
    v_ids := array['eo-' || old.id::text];
    v_micros := array[old.microcycle_id];
    v_desde := old.scheduled_date;
  else
    v_ids := array['eo-' || old.id::text, 'eo-' || new.id::text];
    v_micros := array[old.microcycle_id, new.microcycle_id];
    v_desde := least(old.scheduled_date, new.scheduled_date);
  end if;

  delete from public.reloj_preparados r
   where r.external_id = any(v_ids)
      or (r.fecha >= v_desde
          and r.periodization_id in (
            select me.periodization_id
              from public.microcycles mc
              join public.mesocycles me on me.id = mc.mesocycle_id
             where mc.id = any(v_micros)
            union
            select q.periodization_id from public.reloj_preparados q where q.external_id = any(v_ids)
          ));
  return null;
end;
$function$;

revoke all on function public.reloj_invalidar_por_asignacion() from public;

drop trigger if exists reloj_invalidar_por_asignacion on public.workout_assignments;
create trigger reloj_invalidar_por_asignacion
  after insert or update or delete on public.workout_assignments
  for each row execute function public.reloj_invalidar_por_asignacion();

commit;
