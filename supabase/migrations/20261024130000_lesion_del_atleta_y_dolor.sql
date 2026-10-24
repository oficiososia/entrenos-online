-- =============================================================================
-- GESTIÓN DE LESIONES — L7: lo que ve el ATLETA de su lesión y el DOLOR que apunta
-- =============================================================================
--
-- Diseño: docs/specs/gestion-de-lesiones/propuesta.md §7 y §8.5-8.6, APROBADO
-- por el entrenador el 22-oct-2026 (decisiones 9b, 10b y 12a).
--
-- QUÉ (todo ADITIVO: el código desplegado hoy sigue funcionando con ella)
--   1. `fn_mis_lesiones()` (NUEVA, SECURITY DEFINER): la ÚNICA lectura de sus
--      lesiones que hace la app del atleta. Devuelve SOLO lo que él puede ver:
--      zona, lado, estado, tejido, fechas, la etapa actual y la NOTA PARA EL
--      ATLETA. NUNCA `notes` (del entrenador) ni `title` (lo escribe el
--      entrenador para sí). Filtrada por `fn_athlete_is_self`: un atleta solo
--      ve las suyas. Sus etapas las sigue leyendo de `injury_stages` (policy
--      `injury_stages_athlete_read`, ya aplicada: no llevan texto privado).
--   2. `injury_reports` (NUEVA): el dolor que apunta el atleta (decisión 9b):
--      por sesión «Dolor 0-10» (tipo `sesion`) y, al día siguiente, «¿Esta
--      mañana, como siempre?» (tipo `manana_siguiente`). Sin OSTRC (9b, no 9c).
--      El atleta inserta, lee y corrige los suyos; el entrenador los lee y
--      marca el aviso como visto (`visto_en`). NUNCA cambia la etapa: el aviso
--      lo calcula la app del entrenador con el umbral del tejido
--      (lib/athletes/lesiones/dolor.ts).
--
-- LO QUE NO HACE (y por qué)
--   · NO quita la policy `athlete_injuries_athlete_read` (por la que hoy el
--     atleta puede leer `notes` con un SELECT directo). Es un `drop`: va en la
--     migración APARTE 20261024130100_lesiones_atleta_sin_notes.sql, que se
--     aplica DESPUÉS de desplegar la app del atleta que lee por
--     `fn_mis_lesiones()` (hoy la app del atleta no lee `athlete_injuries`
--     en ninguna pantalla: grep 24-oct).
--
-- ORDEN: 1) esta; 2) desplegar entrenos-online y entrenos-atleta;
--        3) 20261024130100.
--
-- IDEMPOTENTE: `if not exists`, `create or replace`, policies en bloques `do`.
--   SIN `drop`.
--
-- CÓMO REVERTIR (a mano): drop table public.injury_reports;
--   drop function public.fn_mis_lesiones();
--   drop function public.fn_injury_reports_columnas_de_cada_uno();
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1) fn_mis_lesiones: lo que el atleta ve de sus lesiones (sin `notes`)
-- ---------------------------------------------------------------------------

create or replace function public.fn_mis_lesiones()
returns table (
  id                uuid,
  athlete_id        uuid,
  body_zone         text,
  side              text,
  status            text,
  severity          text,
  tejido            text,
  started_on        date,
  resolved_on       date,
  alta_prevista     date,
  etapa_actual_id   uuid,
  nota_para_atleta  text
)
language sql stable security definer set search_path = public as $$
  select i.id, i.athlete_id, i.body_zone, i.side, i.status, i.severity, i.tejido,
         i.started_on, i.resolved_on, i.alta_prevista, i.etapa_actual_id, i.nota_para_atleta
  from public.athlete_injuries i
  join public.athletes a on a.id = i.athlete_id
  where a.user_id = (select auth.uid())
  order by i.started_on desc nulls last, i.created_at desc;
$$;

comment on function public.fn_mis_lesiones() is
  'La UNICA lectura de sus lesiones desde la app del atleta: zona, lado, estado, tejido, fechas, etapa actual y nota_para_atleta. NUNCA notes ni title (del entrenador). SECURITY DEFINER filtrada por athletes.user_id = auth.uid(). Propuesta gestion-de-lesiones §8.6.';

revoke execute on function public.fn_mis_lesiones() from anon, public;
grant execute on function public.fn_mis_lesiones() to authenticated;

-- ---------------------------------------------------------------------------
-- 2) injury_reports: el dolor que apunta el atleta
-- ---------------------------------------------------------------------------

create table if not exists public.injury_reports (
  id             uuid primary key default gen_random_uuid(),
  athlete_id     uuid not null references public.athletes(id) on delete cascade,
  -- NULL = dolor sin lesión abierta (aviso «¿abrimos una lesión?», §7.2).
  injury_id      uuid,
  assignment_id  uuid references public.workout_assignments(id) on delete set null,
  fecha          date not null,
  tipo           text not null check (tipo in ('sesion', 'manana_siguiente')),
  -- `sesion`: el dolor 0-10 durante. `manana_siguiente`: `como_siempre`.
  dolor          smallint check (dolor is null or dolor between 0 and 10),
  como_siempre   boolean,
  nota           text check (nota is null or char_length(nota) <= 500),
  -- El entrenador vio el aviso («Ignorar» / revisado). NULL = sin ver.
  visto_en       timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint injury_reports_contenido_chk check (
    (tipo = 'sesion' and dolor is not null) or (tipo = 'manana_siguiente' and como_siempre is not null)
  ),
  constraint injury_reports_injury_fk foreign key (injury_id, athlete_id)
    references public.athlete_injuries (id, athlete_id) on delete set null (injury_id)
);

-- Una respuesta de cada tipo por sesión: lo que apunta otra vez la corrige.
create unique index if not exists injury_reports_sesion_tipo_uk
  on public.injury_reports (assignment_id, tipo) where assignment_id is not null;
create index if not exists injury_reports_athlete_fecha_idx on public.injury_reports (athlete_id, fecha desc);

create or replace trigger trg_injury_reports_updated
  before update on public.injury_reports
  for each row execute function public.set_updated_at();

comment on table public.injury_reports is
  'Lo que apunta el ATLETA mientras tiene una lesion (decision 9b): por sesion el dolor 0-10 durante (tipo sesion) y al dia siguiente «¿esta manana, como siempre?» (tipo manana_siguiente). NUNCA cambia la etapa: la app del entrenador avisa si supera el umbral de su tejido (hueso 0, tendon 5; lib/athletes/lesiones/dolor.ts). Propuesta gestion-de-lesiones §7.2 y §8.5.';
comment on column public.injury_reports.visto_en is
  'Cuando el entrenador vio el aviso (Ignorar / revisado). NULL = el aviso sigue en su ficha.';

alter table public.injury_reports enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'injury_reports' and policyname = 'injury_reports_coach_read') then
    create policy injury_reports_coach_read on public.injury_reports
      for select to authenticated
      using (public.fn_athlete_managed_by_coach(athlete_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'injury_reports' and policyname = 'injury_reports_coach_update') then
    create policy injury_reports_coach_update on public.injury_reports
      for update to authenticated
      using (public.fn_athlete_managed_by_coach(athlete_id))
      with check (public.fn_athlete_managed_by_coach(athlete_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'injury_reports' and policyname = 'injury_reports_athlete_read') then
    create policy injury_reports_athlete_read on public.injury_reports
      for select to authenticated
      using (public.fn_athlete_is_self(athlete_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'injury_reports' and policyname = 'injury_reports_athlete_insert') then
    create policy injury_reports_athlete_insert on public.injury_reports
      for insert to authenticated
      with check (
        public.fn_athlete_is_self(athlete_id)
        and (assignment_id is null or public.fn_assignment_owned_by_athlete(assignment_id))
        and visto_en is null
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'injury_reports' and policyname = 'injury_reports_athlete_update') then
    create policy injury_reports_athlete_update on public.injury_reports
      for update to authenticated
      using (public.fn_athlete_is_self(athlete_id))
      with check (
        public.fn_athlete_is_self(athlete_id)
        and (assignment_id is null or public.fn_assignment_owned_by_athlete(assignment_id))
      );
  end if;
end $$;

-- Lo que cada uno puede cambiar al ACTUALIZAR (la RLS no filtra columnas):
--   · el atleta corrige su dolor, su «como siempre» y su nota; no toca de quién
--     es, de qué sesión es, su tipo ni el «visto» del entrenador;
--   · el entrenador solo marca el aviso como visto (`visto_en`).
create or replace function public.fn_injury_reports_columnas_de_cada_uno()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  new.id := old.id;
  new.athlete_id := old.athlete_id;
  new.assignment_id := old.assignment_id;
  new.tipo := old.tipo;
  new.created_at := old.created_at;
  if public.fn_athlete_is_self(old.athlete_id) then
    new.visto_en := old.visto_en;
  else
    new.injury_id := old.injury_id;
    new.fecha := old.fecha;
    new.dolor := old.dolor;
    new.como_siempre := old.como_siempre;
    new.nota := old.nota;
  end if;
  return new;
end;
$fn$;

revoke execute on function public.fn_injury_reports_columnas_de_cada_uno() from anon, public;

create or replace trigger trg_injury_reports_columnas
  before update on public.injury_reports
  for each row execute function public.fn_injury_reports_columnas_de_cada_uno();

revoke all on public.injury_reports from anon;
grant select, insert, update on public.injury_reports to authenticated;

commit;
