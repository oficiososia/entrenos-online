-- =============================================================================
-- UNA SOLA SEMANA TIPO (fase 12 de periodización, decisión 14) — NO APLICADA
-- =============================================================================
--
-- Plan: docs/periodizacion-plan.md, «Fase 12». Deshacer:
-- REVERTIR_NO_APLICADA_semanas_tipo.sql. Test: lib/temporada/migracion-semanas-tipo.test.ts
-- (PGlite: crear, rellenar con datos de ejemplo, RLS y revertir).
--
-- Qué hace: UNA tabla, `semanas_tipo`, con la forma de la mini semana del bloque
-- (`mesocycle_week_sessions`: día, orden, deporte, tipo, zonas, carácter,
-- duración, nota) y un DUEÑO de uno de tres tipos (CHECK: exactamente uno):
--   · `coach_id`         — la del entrenador (hoy `coach_week_pattern`);
--   · `periodization_id` — la de una temporada: la del GRUPO (plan con
--                          `group_id`) o la PROPIA de la temporada de un atleta
--                          (sus «pines»). Hoy las dos en `periodization_day_preferences`;
--   · `mesocycle_id`     — la del bloque (la mini semana).
-- La herencia (entrenador → grupo → temporada del atleta → bloque; atleta
-- suelto: entrenador → temporada → bloque) NO está en SQL: la resuelve un solo
-- sitio en el código, `lib/temporada/semana-tipo-herencia.ts`. Un nivel sin
-- filas hereda el de arriba.
--
-- RELLENO (idempotente: solo dueños que aún no tienen filas aquí; se puede
-- volver a ejecutar los bloques 3 y 4 justo antes de cambiar el código):
--   · `coach_week_pattern` → filas con `coach_id`;
--   · `periodization_day_preferences` → filas con `periodization_id`, salvo la
--     temporada de un atleta que sigue a un grupo (`group_plan_id`) cuyos pines
--     son EXACTAMENTE los del plan del grupo: esa no se copia y pasa a heredar
--     la del grupo (mismo resultado hoy; los cambios del grupo le llegan solos,
--     decisión 6).
--   · Traducción de un pin a sesión, la de `sesionesDesdeLosPines`
--     (lib/periodization/mini-semana.ts): larga → `larga` en Z1
--     (`PARAMETROS_MINI_SEMANA.zonaDeLaLargaHeredada`), calidad → `series` sin
--     zona; en cada día, la larga primero y luego natación, ciclismo, carrera.
--     Solo natación, ciclismo y carrera (como hoy). El test compara las filas
--     con esa función: si el parámetro cambia, el test lo dice.
--   · `mesocycle_week_sessions` NO se copia: es el nivel bloque y se queda
--     donde está (con `mesocycles.semana_tipo_propia`, la marca de «propia,
--     aunque esté vacía») mientras su editor siga escribiendo allí. Copiarla
--     dejaría dos verdades del mismo bloque. La columna `mesocycle_id` es su
--     destino: la mueve la migración de retirada (un INSERT…SELECT, mismas
--     columnas) cuando el editor de la mini semana escriba aquí.
--
-- NO SE TOCA (decisión 2 de la fase): la disponibilidad (`athletes.available_days`,
-- `athlete_groups.available_days`) no es semana tipo; ni se mueve ni se borra.
-- Tampoco se borra `coach_week_pattern` ni `periodization_day_preferences`: su
-- retirada va en otra migración posterior, cuando lectores y escritores lean
-- esta tabla. `template_week_pattern` (plantillas) queda fuera de esta fase.
--
-- OJO AL APLICARLA: hasta que el código lea y escriba aquí, esta tabla es una
-- FOTO del día en que se aplicó (los editores siguen escribiendo en las tablas
-- viejas). Aplicarla en el mismo paso que el cambio del código, o volver a
-- ejecutar los bloques 3 y 4 (relleno) justo antes.
--
-- RLS: la de cada tabla de origen, por dueño:
--   · coach_id         → `coach_id = auth.uid()` (como `coach_week_pattern`);
--   · periodization_id → `fn_periodization_managed_by_coach` (como
--                        `periodization_day_preferences`: atleta, grupo, club);
--   · mesocycle_id     → `fn_mesocycle_managed_by_coach` (como `mesocycle_week_sessions`);
-- más la RESTRICTIVA «solo un entrenador inserta o cambia» (A3 de
-- 20261031120000, la que ya lleva `coach_week_pattern`).
--
-- REQUIERE: fn_periodization_managed_by_coach, fn_mesocycle_managed_by_coach,
-- fn_es_entrenador (todas aplicadas).
-- =============================================================================

begin;

-- 1. La tabla ---------------------------------------------------------------

create table if not exists public.semanas_tipo (
  id               uuid primary key default gen_random_uuid(),
  coach_id         uuid null references auth.users(id) on delete cascade,
  periodization_id uuid null references public.periodizations(id) on delete cascade,
  mesocycle_id     uuid null references public.mesocycles(id) on delete cascade,
  day_of_week      smallint not null check (day_of_week between 1 and 7),
  orden            smallint not null default 0 check (orden >= 0),
  discipline       text not null check (discipline in ('natacion', 'ciclismo', 'carrera', 'gimnasio')),
  tipo             text not null check (tipo in ('suave', 'larga', 'series', 'tecnica', 'gym')),
  zonas            text null check (zonas is null or zonas ~ '^Z[1-8](,Z[1-8])*$'),
  caracter         text null check (caracter is null or caracter in ('base', 'especifico')),
  duracion_s       integer null check (duracion_s is null or duracion_s > 0),
  nota             text null check (nota is null or char_length(nota) <= 200),
  created_at       timestamptz not null default now(),
  constraint semanas_tipo_un_dueno check (num_nonnulls(coach_id, periodization_id, mesocycle_id) = 1),
  constraint semanas_tipo_gym_check check (
    (tipo = 'gym') = (discipline = 'gimnasio')
    and (discipline <> 'gimnasio' or (zonas is null and caracter is null))
  ),
  -- (dueño, día, orden) único por cada tipo de dueño. Los NULL no chocan entre
  -- sí, así que cada UNIQUE solo cuenta para su dueño. DIFERIBLES, como en la
  -- mini semana: un «upsert» que reordena un día no choca consigo mismo. Cada
  -- uno sirve además de índice de búsqueda por su dueño (prefijo).
  constraint semanas_tipo_coach_dia_orden_key unique (coach_id, day_of_week, orden)
    deferrable initially deferred,
  constraint semanas_tipo_plan_dia_orden_key unique (periodization_id, day_of_week, orden)
    deferrable initially deferred,
  constraint semanas_tipo_bloque_dia_orden_key unique (mesocycle_id, day_of_week, orden)
    deferrable initially deferred
);

comment on table public.semanas_tipo is
  'LA semana tipo (fase 12, decisión 14): una fila por sesión tipo (día, orden, deporte, tipo, zonas, carácter, duración, nota), con UN dueño: coach_id (la del entrenador), periodization_id (la de un grupo o la propia de la temporada de un atleta) o mesocycle_id (la del bloque). Herencia entrenador → grupo → temporada → bloque, resuelta en lib/temporada/semana-tipo-herencia.ts: un nivel sin filas hereda el de arriba. Sustituye a coach_week_pattern y a periodization_day_preferences (se retiran en una migración posterior).';
comment on column public.semanas_tipo.coach_id is
  'Dueño entrenador (auth.users): su semana tipo por defecto. Excluyente con periodization_id y mesocycle_id.';
comment on column public.semanas_tipo.periodization_id is
  'Dueño temporada: la del grupo (plan con group_id) o la propia de la temporada de un atleta. Sin filas = hereda (atleta en grupo → la del grupo; suelto → la del entrenador).';
comment on column public.semanas_tipo.mesocycle_id is
  'Dueño bloque: su mini semana. Aún sin usar: el bloque sigue en mesocycle_week_sessions (+ mesocycles.semana_tipo_propia) hasta la migración de retirada.';
comment on column public.semanas_tipo.zonas is
  'Una o varias zonas, el formato de mesocycle_week_sessions.zonas: ''Z2'' o ''Z4,Z6''. NULL en gimnasio y en una sesión aún sin zona.';

-- 2. Acceso -----------------------------------------------------------------

alter table public.semanas_tipo enable row level security;

drop policy if exists semanas_tipo_owner on public.semanas_tipo;
create policy semanas_tipo_owner on public.semanas_tipo
  for all
  to authenticated
  using (
    (coach_id is not null and coach_id = (select auth.uid()))
    or (periodization_id is not null and public.fn_periodization_managed_by_coach(periodization_id))
    or (mesocycle_id is not null and public.fn_mesocycle_managed_by_coach(mesocycle_id))
  )
  with check (
    (coach_id is not null and coach_id = (select auth.uid()))
    or (periodization_id is not null and public.fn_periodization_managed_by_coach(periodization_id))
    or (mesocycle_id is not null and public.fn_mesocycle_managed_by_coach(mesocycle_id))
  );

drop policy if exists semanas_tipo_solo_entrenador_ins on public.semanas_tipo;
create policy semanas_tipo_solo_entrenador_ins on public.semanas_tipo
  as restrictive for insert to authenticated
  with check ((select public.fn_es_entrenador()));

drop policy if exists semanas_tipo_solo_entrenador_upd on public.semanas_tipo;
create policy semanas_tipo_solo_entrenador_upd on public.semanas_tipo
  as restrictive for update to authenticated
  using (true)
  with check ((select public.fn_es_entrenador()));

revoke all on public.semanas_tipo from anon, authenticated;
grant select, insert, update, delete on public.semanas_tipo to authenticated;
grant all on public.semanas_tipo to service_role;

-- 3. La traducción de los pines (la de sesionesDesdeLosPines) ----------------
-- Una tabla temporal de la transacción: no queda nada en el esquema al acabar.

create temporary table semanas_tipo_pines_a_sesiones on commit drop as
with pines as (
  select 'coach'::text as dueno, cwp.coach_id as dueno_id, d.code, cwp.slot_kind, cwp.day_of_week
    from public.coach_week_pattern cwp
    join public.disciplines d on d.id = cwp.discipline_id
  union all
  select 'plan', pdp.periodization_id, d.code, pdp.slot_kind, pdp.day_of_week
    from public.periodization_day_preferences pdp
    join public.disciplines d on d.id = pdp.discipline_id
)
select
  dueno,
  dueno_id,
  day_of_week,
  (row_number() over (
     partition by dueno, dueno_id, day_of_week
     order by case when slot_kind = 'larga' then 0 else 1 end,
              array_position(array['natacion', 'ciclismo', 'carrera'], code)
   ) - 1)::smallint as orden,
  code as discipline,
  case when slot_kind = 'larga' then 'larga' else 'series' end as tipo,
  case when slot_kind = 'larga' then 'Z1' else null end as zonas
from pines
where code in ('natacion', 'ciclismo', 'carrera')
  and slot_kind in ('larga', 'calidad');

-- 4. El relleno (idempotente: solo dueños sin filas aquí) ---------------------

-- 4a. La del entrenador.
insert into public.semanas_tipo (coach_id, day_of_week, orden, discipline, tipo, zonas)
select v.dueno_id, v.day_of_week, v.orden, v.discipline, v.tipo, v.zonas
  from semanas_tipo_pines_a_sesiones v
 where v.dueno = 'coach'
   and not exists (select 1 from public.semanas_tipo s where s.coach_id = v.dueno_id);

-- 4b. La de cada temporada (grupo o atleta), salvo la del atleta que es copia
--     exacta de la de su grupo: esa hereda.
with firma as (
  select periodization_id,
         array_agg(discipline_id::text || ':' || slot_kind || ':' || day_of_week::text
                   order by discipline_id, slot_kind, day_of_week) as f
    from public.periodization_day_preferences
   group by periodization_id
),
hereda_del_grupo as (
  select p.id
    from public.periodizations p
    join firma fp on fp.periodization_id = p.id
    join firma fg on fg.periodization_id = p.group_plan_id
   where p.group_plan_id is not null
     and fp.f = fg.f
)
insert into public.semanas_tipo (periodization_id, day_of_week, orden, discipline, tipo, zonas)
select v.dueno_id, v.day_of_week, v.orden, v.discipline, v.tipo, v.zonas
  from semanas_tipo_pines_a_sesiones v
 where v.dueno = 'plan'
   and v.dueno_id not in (select id from hereda_del_grupo)
   and not exists (select 1 from public.semanas_tipo s where s.periodization_id = v.dueno_id);

commit;
