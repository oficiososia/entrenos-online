-- =============================================================================
-- UMBRALES CON FECHA · el TSS de cada día con el umbral de ese día (SIN APLICAR)
-- =============================================================================
--
-- ⚠ LA APLICA EL DUEÑO en el editor SQL de Supabase. Sin ella el código se
--   comporta EXACTAMENTE como hoy: sin la tabla, el TSS usa el umbral actual
--   para todo (`getUmbralesPorFecha`, lib/strava/metrics-sql.ts) y «vigente
--   desde» no hace nada (`fecharUmbral`, lib/athletes/umbrales-con-fecha-core.ts).
--
-- EL PROBLEMA (16-oct)
--   `athlete_physiology` guarda UN valor por umbral, sin fecha. Al cambiar uno
--   (`recalcularTssDelAtleta`, `forceAll`) se recalculaba el TSS de TODAS las
--   actividades con el valor nuevo: una carrera hecha con 3:40 pasaba a 3:35 y
--   el CTL PASADO se reescribía. En un bloque de carga que pasa de 3:40 a 3:35
--   en la semana 3, las semanas 1-2 deben seguir con 3:40.
--
-- QUÉ
--   1. `athlete_physiology_history`: FOTOS de los cinco valores del TSS
--      (FTP, ritmo, CSS, FC umbral, FC máxima), cada una vigente desde
--      `valid_from` hasta la foto siguiente. Una por atleta y día.
--   2. Se escribe SOLA: un disparador AFTER INSERT/UPDATE en
--      `athlete_physiology` (la escriben las dos apps: el entrenador por el
--      espejo de umbrales y la FC; el atleta, su FC) fotografía la fila con
--      `valid_from = current_date` (UTC). Varios cambios el mismo día → una
--      foto, la última. Una foto igual a la anterior sobra y se quita.
--      La PRIMERA foto de un atleta va al 1900-01-01: el primer valor conocido
--      vale hacia atrás (es lo que hacía el TSS hasta hoy). Si el mismo día del
--      alta se corrige, se corrige esa (sigue siendo «la del día»).
--   3. «Vigente desde» una fecha pasada (el test fue hace tres días):
--      `athlete_physiology_fechar(atleta, desde, columnas)` lleva el valor
--      ACTUAL de esas columnas a todas las fotos desde `desde`, creando la de
--      `desde` como copia de la vigente ese día. Las demás columnas no se
--      mueven: un cambio de FC del día 14 no se arrastra al 13.
--   4. Al aplicarla NADA cambia: cada atleta con fila en `athlete_physiology`
--      recibe UNA foto con sus valores de ahora, fechada el 1900-01-01. El TSS
--      de cada actividad sale igual que hoy y el CTL no se mueve.
--
-- QUIÉN LEE, QUIÉN ESCRIBE (como `athlete_physiology`)
--   Leer: el entrenador, las de sus atletas; el atleta, las suyas.
--   Escribir: NADIE directamente (sin políticas de escritura y sin grant). Solo
--   el disparador y la función, SECURITY DEFINER con `search_path` fijo. La
--   función deja fechar al entrenador del atleta cualquier columna y al atleta
--   solo su FC (el umbral lo fija su entrenador, 20261011110000).
--
-- IDEMPOTENTE
--   `create table if not exists`, `drop policy if exists`, `create or replace`,
--   `drop trigger if exists`; la siembra solo toca atletas SIN ninguna foto.
--
-- CÓMO REVERTIR
--   drop trigger if exists athlete_physiology_registrar_foto on public.athlete_physiology;
--   drop function if exists public.athlete_physiology_fechar(uuid, date, text[]);
--   drop function if exists private.athlete_physiology_registrar_foto();
--   drop function if exists private.athlete_physiology_compactar(uuid);
--   drop table if exists public.athlete_physiology_history;
-- =============================================================================

create schema if not exists private;

-- 1. La tabla ------------------------------------------------------------------
create table if not exists public.athlete_physiology_history (
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  valid_from date not null,
  ftp_watts integer,
  threshold_pace_s_per_km integer,
  css_swim_s_per_100m integer,
  threshold_hr integer,
  max_hr integer,
  -- Cuándo apareció la foto (la siembra lleva el `updated_at` de la fila que
  -- copia). Distingue «la primera foto se hizo hoy» de «la siembra».
  created_at timestamptz not null default now(),
  primary key (athlete_id, valid_from)
);

comment on table public.athlete_physiology_history is
  'Fotos con fecha de los umbrales del TSS (athlete_physiology): cada una vigente desde valid_from hasta la siguiente. La escribe solo la base (disparador + athlete_physiology_fechar). 20261016150000.';

alter table public.athlete_physiology_history enable row level security;

drop policy if exists athlete_physiology_history_coach_read on public.athlete_physiology_history;
create policy athlete_physiology_history_coach_read
  on public.athlete_physiology_history
  for select
  to authenticated
  using (exists (
    select 1 from public.athletes a
     where a.id = athlete_physiology_history.athlete_id
       and a.coach_id = (select auth.uid())
  ));

drop policy if exists athlete_physiology_history_athlete_read on public.athlete_physiology_history;
create policy athlete_physiology_history_athlete_read
  on public.athlete_physiology_history
  for select
  to authenticated
  using (exists (
    select 1 from public.athletes a
     where a.id = athlete_physiology_history.athlete_id
       and a.user_id = (select auth.uid())
  ));

revoke all on table public.athlete_physiology_history from anon;
revoke insert, update, delete, truncate on table public.athlete_physiology_history from authenticated;
grant select on table public.athlete_physiology_history to authenticated;

-- 2. Quitar las fotos que repiten la anterior -----------------------------------
-- La primera nunca se quita (es la que vale hacia atrás).
create or replace function private.athlete_physiology_compactar(p_athlete_id uuid)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  with s as (
    select valid_from,
           row_number() over w as n,
           ftp_watts, lag(ftp_watts) over w as p_ftp,
           threshold_pace_s_per_km, lag(threshold_pace_s_per_km) over w as p_pace,
           css_swim_s_per_100m, lag(css_swim_s_per_100m) over w as p_css,
           threshold_hr, lag(threshold_hr) over w as p_thr,
           max_hr, lag(max_hr) over w as p_max
      from public.athlete_physiology_history
     where athlete_id = p_athlete_id
    window w as (order by valid_from)
  )
  delete from public.athlete_physiology_history h
   using s
   where h.athlete_id = p_athlete_id
     and h.valid_from = s.valid_from
     and s.n > 1
     and s.ftp_watts is not distinct from s.p_ftp
     and s.threshold_pace_s_per_km is not distinct from s.p_pace
     and s.css_swim_s_per_100m is not distinct from s.p_css
     and s.threshold_hr is not distinct from s.p_thr
     and s.max_hr is not distinct from s.p_max;
$$;

revoke all on function private.athlete_physiology_compactar(uuid) from public, anon, authenticated;

-- 3. El disparador: cada cambio de athlete_physiology deja su foto ----------------
create or replace function private.athlete_physiology_registrar_foto()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_n integer;
  v_solo_la_del_alta_de_hoy boolean;
  v_desde date := current_date;
begin
  -- Sin cambio en los cinco valores del TSS (p. ej. solo `updated_at`): nada.
  if tg_op = 'UPDATE'
     and new.ftp_watts is not distinct from old.ftp_watts
     and new.threshold_pace_s_per_km is not distinct from old.threshold_pace_s_per_km
     and new.css_swim_s_per_100m is not distinct from old.css_swim_s_per_100m
     and new.threshold_hr is not distinct from old.threshold_hr
     and new.max_hr is not distinct from old.max_hr then
    return null;
  end if;

  select count(*),
         bool_and(valid_from = date '1900-01-01' and created_at::date = current_date)
    into v_n, v_solo_la_del_alta_de_hoy
    from public.athlete_physiology_history
   where athlete_id = new.athlete_id;

  -- La primera foto vale hacia atrás; y si se hizo HOY, sigue siendo la del día.
  if v_n = 0 or (v_n = 1 and v_solo_la_del_alta_de_hoy) then
    v_desde := date '1900-01-01';
  end if;

  insert into public.athlete_physiology_history (
    athlete_id, valid_from, ftp_watts, threshold_pace_s_per_km,
    css_swim_s_per_100m, threshold_hr, max_hr
  ) values (
    new.athlete_id, v_desde, new.ftp_watts, new.threshold_pace_s_per_km,
    new.css_swim_s_per_100m, new.threshold_hr, new.max_hr
  )
  on conflict (athlete_id, valid_from) do update set
    ftp_watts = excluded.ftp_watts,
    threshold_pace_s_per_km = excluded.threshold_pace_s_per_km,
    css_swim_s_per_100m = excluded.css_swim_s_per_100m,
    threshold_hr = excluded.threshold_hr,
    max_hr = excluded.max_hr;

  -- Volver el mismo día a lo de antes deja la foto de hoy igual a la anterior.
  perform private.athlete_physiology_compactar(new.athlete_id);
  return null;
end;
$$;

revoke all on function private.athlete_physiology_registrar_foto() from public, anon, authenticated;

-- 4. «Vigente desde» una fecha pasada ---------------------------------------------
create or replace function public.athlete_physiology_fechar(
  p_athlete_id uuid,
  p_desde date,
  p_columnas text[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := (select auth.uid());
  v_es_su_entrenador boolean;
  v_es_el_atleta boolean;
  v_fisio public.athlete_physiology%rowtype;
  v_base public.athlete_physiology_history%rowtype;
begin
  if p_desde is null then
    raise exception 'falta la fecha' using errcode = '22023';
  end if;
  -- Un día de margen: el «hoy» del navegador va por delante del UTC de la base
  -- entre la medianoche local y la de UTC.
  if p_desde > current_date + 1 then
    raise exception 'la fecha no puede ser futura' using errcode = '22023';
  end if;
  if p_columnas is null
     or cardinality(p_columnas) = 0
     or not (p_columnas <@ array['ftp_watts', 'threshold_pace_s_per_km',
                                 'css_swim_s_per_100m', 'threshold_hr', 'max_hr']) then
    raise exception 'columnas no válidas' using errcode = '22023';
  end if;

  -- Sin usuario (service_role, SQL de mantenimiento) no se juzga.
  if v_uid is not null then
    select a.coach_id = v_uid, a.user_id is not distinct from v_uid
      into v_es_su_entrenador, v_es_el_atleta
      from public.athletes a
     where a.id = p_athlete_id;
    if not coalesce(v_es_su_entrenador, false)
       and not (coalesce(v_es_el_atleta, false)
                and p_columnas <@ array['threshold_hr', 'max_hr']) then
      raise exception 'no puedes fechar los umbrales de este atleta' using errcode = '42501';
    end if;
  end if;

  -- Desde hoy (o mañana UTC) ya lo hizo el disparador.
  if p_desde >= current_date then
    return;
  end if;

  select * into v_fisio from public.athlete_physiology where athlete_id = p_athlete_id;
  if not found then
    return;
  end if;

  -- La foto de `p_desde` nace como copia de la vigente ese día (o de la
  -- primera, que vale hacia atrás).
  if not exists (
    select 1 from public.athlete_physiology_history
     where athlete_id = p_athlete_id and valid_from = p_desde
  ) then
    select * into v_base
      from public.athlete_physiology_history
     where athlete_id = p_athlete_id and valid_from <= p_desde
     order by valid_from desc
     limit 1;
    if not found then
      select * into v_base
        from public.athlete_physiology_history
       where athlete_id = p_athlete_id
       order by valid_from asc
       limit 1;
    end if;
    if not found then
      -- Sin ninguna foto (no debería: el disparador acaba de hacer una).
      v_base.ftp_watts := v_fisio.ftp_watts;
      v_base.threshold_pace_s_per_km := v_fisio.threshold_pace_s_per_km;
      v_base.css_swim_s_per_100m := v_fisio.css_swim_s_per_100m;
      v_base.threshold_hr := v_fisio.threshold_hr;
      v_base.max_hr := v_fisio.max_hr;
    end if;
    insert into public.athlete_physiology_history (
      athlete_id, valid_from, ftp_watts, threshold_pace_s_per_km,
      css_swim_s_per_100m, threshold_hr, max_hr
    ) values (
      p_athlete_id, p_desde, v_base.ftp_watts, v_base.threshold_pace_s_per_km,
      v_base.css_swim_s_per_100m, v_base.threshold_hr, v_base.max_hr
    );
  end if;

  -- El valor de AHORA de esas columnas, en todas las fotos desde `p_desde`.
  update public.athlete_physiology_history set
    ftp_watts = case when 'ftp_watts' = any(p_columnas) then v_fisio.ftp_watts else ftp_watts end,
    threshold_pace_s_per_km = case when 'threshold_pace_s_per_km' = any(p_columnas) then v_fisio.threshold_pace_s_per_km else threshold_pace_s_per_km end,
    css_swim_s_per_100m = case when 'css_swim_s_per_100m' = any(p_columnas) then v_fisio.css_swim_s_per_100m else css_swim_s_per_100m end,
    threshold_hr = case when 'threshold_hr' = any(p_columnas) then v_fisio.threshold_hr else threshold_hr end,
    max_hr = case when 'max_hr' = any(p_columnas) then v_fisio.max_hr else max_hr end
   where athlete_id = p_athlete_id
     and valid_from >= p_desde;

  perform private.athlete_physiology_compactar(p_athlete_id);
end;
$$;

revoke all on function public.athlete_physiology_fechar(uuid, date, text[]) from public, anon;
grant execute on function public.athlete_physiology_fechar(uuid, date, text[]) to authenticated;

-- 5. La siembra: el estado de hoy, valiendo hacia atrás -----------------------------
insert into public.athlete_physiology_history (
  athlete_id, valid_from, ftp_watts, threshold_pace_s_per_km,
  css_swim_s_per_100m, threshold_hr, max_hr, created_at
)
select p.athlete_id, date '1900-01-01', p.ftp_watts, p.threshold_pace_s_per_km,
       p.css_swim_s_per_100m, p.threshold_hr, p.max_hr, p.updated_at
  from public.athlete_physiology p
 where not exists (
   select 1 from public.athlete_physiology_history h where h.athlete_id = p.athlete_id
 );

-- 6. El disparador, después de sembrar ----------------------------------------------
drop trigger if exists athlete_physiology_registrar_foto on public.athlete_physiology;
create trigger athlete_physiology_registrar_foto
  after insert or update on public.athlete_physiology
  for each row execute function private.athlete_physiology_registrar_foto();
