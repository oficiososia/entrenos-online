-- =============================================================================
-- UMBRALES POR TEMPORADA · la carga del histórico con los umbrales de entonces
-- (SIN APLICAR — la aplica el dueño en el editor SQL de Supabase)
-- =============================================================================
--
-- DECISIÓN DEL ENTRENADOR (20-oct-2026, docs/investigacion/competiciones-y-carga-desde-tp.md)
--   La carga del histórico importado se calcula con los umbrales DE CADA
--   TEMPORADA, sacados del propio histórico de esa temporada (FC, FTP de la
--   curva de potencia, ritmo umbral, CSS), no con los de hoy. Un atleta recién
--   importado salía con 0 sesiones con TSS; con solo la FC, el CTL a la mitad.
--
-- QUÉ
--   `athlete_physiology_temporadas`: una fila por atleta y temporada con los
--   cinco valores del TSS, vigentes en [desde, hasta]. En esa ventana MANDAN
--   sobre las fotos de `athlete_physiology_history` valor a valor (el que es
--   null cae a la foto); fuera de ella no cuentan. Los umbrales de HOY
--   (`athlete_physiology`) y su historial NO se tocan.
--     · `respaldo`: de qué sale cada valor, en palabras («95 % de 328 W en 20 min»).
--     · `corregidos`: las columnas que el entrenador corrigió a mano; las demás
--       son «calculadas del histórico» y se recalculan al volver a calcular.
--
-- QUIÉN
--   Lee: el entrenador las de sus atletas; el atleta las suyas (su app calcula
--   el mismo TSS: `getUmbralesPorFecha`, lib/strava/metrics-sql.ts, espejo).
--   Escribe: solo el entrenador del atleta.
--
-- SIN ELLA el código se comporta como hoy: la lectura trata la tabla ausente
-- como «ninguna temporada» y calcular avisa de que falta la migración.
--
-- IDEMPOTENTE, y sin `drop`: `if not exists` y políticas creadas solo si faltan.
--
-- CÓMO REVERTIR (a mano, si hiciera falta)
--   drop table if exists public.athlete_physiology_temporadas;
-- =============================================================================

create table if not exists public.athlete_physiology_temporadas (
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  desde date not null,
  hasta date not null,
  ftp_watts integer,
  threshold_pace_s_per_km integer,
  css_swim_s_per_100m integer,
  threshold_hr integer,
  max_hr integer,
  respaldo jsonb not null default '{}'::jsonb,
  corregidos text[] not null default '{}',
  calculado_el timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (athlete_id, desde),
  constraint athlete_physiology_temporadas_ventana check (hasta >= desde),
  constraint athlete_physiology_temporadas_corregidos check (
    corregidos <@ array['ftp_watts', 'threshold_pace_s_per_km', 'css_swim_s_per_100m', 'threshold_hr', 'max_hr']::text[]
  ),
  constraint athlete_physiology_temporadas_respaldo_objeto check (jsonb_typeof(respaldo) = 'object')
);

comment on table public.athlete_physiology_temporadas is
  'Umbrales del TSS de cada temporada del histórico, calculados de sus propias sesiones (o corregidos a mano: corregidos). En [desde, hasta] mandan sobre athlete_physiology_history valor a valor; fuera no cuentan. Los umbrales de hoy no se tocan. 20261020230000.';

alter table public.athlete_physiology_temporadas enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'athlete_physiology_temporadas'
       and policyname = 'athlete_physiology_temporadas_coach_all'
  ) then
    create policy athlete_physiology_temporadas_coach_all
      on public.athlete_physiology_temporadas
      for all
      to authenticated
      using (public.fn_athlete_managed_by_coach(athlete_id))
      with check (public.fn_athlete_managed_by_coach(athlete_id));
  end if;

  if not exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'athlete_physiology_temporadas'
       and policyname = 'athlete_physiology_temporadas_athlete_select'
  ) then
    create policy athlete_physiology_temporadas_athlete_select
      on public.athlete_physiology_temporadas
      for select
      to authenticated
      using (public.fn_athlete_is_self(athlete_id));
  end if;
end;
$$;

revoke all on table public.athlete_physiology_temporadas from anon, authenticated;
grant select, insert, update, delete on table public.athlete_physiology_temporadas to authenticated;
