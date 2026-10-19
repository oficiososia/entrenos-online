-- =============================================================================
-- LA MINI SEMANA Y LA TÉCNICA DE NATACIÓN, POR MESOCICLO (SIN APLICAR)
-- =============================================================================
--
-- Reescrita el 19-oct-2026 ANTES de aplicarse (verificado ese día contra
-- producción: ni la tabla ni las columnas existían). Diseño:
-- docs/specs/mini-semana-mesociclo/propuesta.md §3.2 y §4, decisiones del
-- entrenador del 19-oct-2026 (todas con la opción recomendada).
--
-- La versión del 18-oct guardaba por mesociclo SOLO «qué día va la larga y qué
-- días la calidad» (`mesocycle_day_preferences`). El entrenador pidió el 19-oct
-- una «mini semana» por bloque: cada día, sus sesiones con deporte, tipo, zona
-- y carácter («lunes nado suave largo, gym y carrera fácil; martes series bici
-- Z4 con nadar Z6»). Si se aplicaban las dos, quedaban DOS tablas por mesociclo
-- diciendo qué día va la larga: por eso la de días sale y entra la de sesiones,
-- de la que la larga y la calidad se DERIVAN (`pinesDeLaMiniSemana`,
-- lib/periodization/mini-semana.ts).
--
-- Qué añade:
--   · `mesocycles.semana_tipo_propia boolean not null default false` — la MARCA
--     de «este bloque tiene mini semana PROPIA». Se queda con la tabla nueva
--     (decidido al reescribir): una mini semana propia VACÍA (el entrenador
--     quita todas las sesiones del bloque) no es lo mismo que «usa la de la
--     temporada» (hereda los días de larga y calidad del plan,
--     `periodization_day_preferences`); sin la marca, cero filas no
--     distinguiría los dos casos.
--   · `mesocycles.tecnica_natacion jsonb null` — la técnica del mesociclo, con
--     la MISMA forma que `athlete_groups.tecnica_natacion`
--     ({"carencias": [...], "nota": "..."}). NULL = hereda la del grupo; la
--     propia vacía se guarda como {"carencias": [], "nota": null}. No se
--     fusiona con la mini semana: la técnica dice QUÉ se trabaja; la mini
--     semana, QUÉ DÍA hay nado y de qué tipo.
--   · `mesocycle_week_sessions` — una fila por SESIÓN TIPO del bloque:
--       day_of_week 1..7 (1 = lunes) · orden (≥ 0, dentro del día; mismo
--       sentido que group_plan_slots.orden) · discipline (natacion, ciclismo,
--       carrera, gimnasio) · tipo (suave, larga, series, tecnica, gym) ·
--       zonas ('Z2' o 'Z4,Z6': el MISMO formato que
--       mesocycle_discipline_intent.focus_zone; null en gimnasio) · caracter
--       (base, especifico; null = el de la fase del bloque) · duracion_s
--       (> 0; null = la pone el sistema) · nota (≤ 200).
--     Reglas en SQL: tipo 'gym' ⇔ discipline 'gimnasio', y el gimnasio sin
--     zona ni carácter; (mesocycle_id, day_of_week, orden) único, DIFERIBLE al
--     final de la sentencia para que un «upsert» que reordena un día (dos
--     sesiones que se intercambian) no choque consigo mismo. Los TOPES (largas
--     por deporte ≤ MAX_LONG_PINS_PER_DISCIPLINE) viven en el código, como en
--     la semana tipo del plan; sesiones por día y días de entreno son avisos,
--     no bloqueos (decisiones 11 y 12).
--     Cuelga del mesociclo con ON DELETE CASCADE: si el mapa quita un bloque,
--     se va su mini semana.
--   · RLS: `fn_mesocycle_managed_by_coach(mesocycle_id)`, el helper SECURITY
--     DEFINER que ya usan las otras tablas hijas de `mesocycles`
--     (`mesocycle_discipline_intent`, 20261014163000): resuelve mesociclo →
--     plan y cubre los dos dueños (atleta y grupo) desde 20261013200100. Las
--     columnas nuevas de `mesocycles` quedan bajo su política de siempre.
--
-- `mesocycle_day_preferences` (la versión del 18-oct): NUNCA llegó a
-- producción (comprobado el 19-oct). Por si alguna BD de desarrollo la tuviera
-- de la versión vieja, se borra con `if exists` (en producción no hace nada).
--
-- NO se toca `periodization_day_preferences` (la semana tipo de la temporada:
-- scheduler, clonado, plantillas, MCP… siguen igual).
--
-- SIN APLICAR, EL CÓDIGO FUNCIONA como hasta hoy: la lectura detecta el 42703
-- de las columnas y el 42P01 de la tabla, todos los bloques usan la semana
-- tipo de la temporada, el «＋» y Swim Pro también, y al intentar guardar una
-- mini semana o una técnica por mesociclo se dice «falta aplicar un cambio»
-- (`MENSAJE_MINI_SEMANA_PENDIENTE`, lib/periodization/mini-semana-queries.ts;
-- `MENSAJE_POR_MESOCICLO_PENDIENTE`, lib/grupos/por-mesociclo-queries.ts).
--
-- REQUIERE 20261013200100_plan_del_grupo (aplicada): `fn_mesocycle_managed_by_coach`
-- con la rama del grupo.
--
-- Reversible (se pierden las mini semanas y las técnicas por mesociclo):
--   drop table if exists public.mesocycle_week_sessions;
--   alter table public.mesocycles
--     drop column if exists semana_tipo_propia,
--     drop column if exists tecnica_natacion;
-- =============================================================================

alter table public.mesocycles
  add column if not exists semana_tipo_propia boolean not null default false,
  add column if not exists tecnica_natacion jsonb null;

comment on column public.mesocycles.semana_tipo_propia is
  'El mesociclo tiene MINI SEMANA propia (19-oct-2026): sus sesiones tipo en mesocycle_week_sessions (puede estar vacía). false = usa la semana tipo de la temporada (periodization_day_preferences del plan).';

comment on column public.mesocycles.tecnica_natacion is
  'Técnica de natación PROPIA del mesociclo (18-oct-2026), misma forma que athlete_groups.tecnica_natacion: {"carencias": [...], "nota": texto}. NULL = hereda la del grupo; {"carencias": [], "nota": null} = propia vacía.';

-- La versión del 18-oct (nunca aplicada en producción): fuera, por si acaso.
drop table if exists public.mesocycle_day_preferences;

create table if not exists public.mesocycle_week_sessions (
  id            uuid primary key default gen_random_uuid(),
  mesocycle_id  uuid not null references public.mesocycles(id) on delete cascade,
  day_of_week   smallint not null check (day_of_week between 1 and 7),
  orden         smallint not null default 0 check (orden >= 0),
  discipline    text not null check (discipline in ('natacion', 'ciclismo', 'carrera', 'gimnasio')),
  tipo          text not null check (tipo in ('suave', 'larga', 'series', 'tecnica', 'gym')),
  zonas         text null check (zonas is null or zonas ~ '^Z[1-8](,Z[1-8])*$'),
  caracter      text null check (caracter is null or caracter in ('base', 'especifico')),
  duracion_s    integer null check (duracion_s is null or duracion_s > 0),
  nota          text null check (nota is null or char_length(nota) <= 200),
  created_at    timestamptz not null default now(),
  constraint mesocycle_week_sessions_gym_check check (
    (tipo = 'gym') = (discipline = 'gimnasio')
    and (discipline <> 'gimnasio' or (zonas is null and caracter is null))
  ),
  constraint mesocycle_week_sessions_dia_orden_key unique (mesocycle_id, day_of_week, orden)
    deferrable initially deferred
);

comment on table public.mesocycle_week_sessions is
  'MINI SEMANA de un mesociclo (19-oct-2026): una fila por sesión tipo (día, orden, deporte, tipo, zonas, carácter, duración, nota), sin entreno. Solo cuenta si mesocycles.semana_tipo_propia; si no, rige la semana tipo de la temporada (periodization_day_preferences). Los días de larga y de calidad se DERIVAN de aquí (lib/periodization/mini-semana.ts, pinesDeLaMiniSemana). Topes en código, no en SQL.';

comment on column public.mesocycle_week_sessions.zonas is
  'Una o varias zonas, el mismo formato que mesocycle_discipline_intent.focus_zone: ''Z2'' o ''Z4,Z6''. NULL en gimnasio (y en una sesión a la que aún no se le ha puesto zona).';

comment on column public.mesocycle_week_sessions.caracter is
  'base | especifico: la fase de ESTA sesión (su queja del 19-oct: una zona de base y otra específica en el mismo bloque). NULL = la de la fase del bloque.';

alter table public.mesocycle_week_sessions enable row level security;

drop policy if exists mesocycle_week_sessions_owner on public.mesocycle_week_sessions;
create policy mesocycle_week_sessions_owner on public.mesocycle_week_sessions
  for all
  to authenticated
  using (public.fn_mesocycle_managed_by_coach(mesocycle_id))
  with check (public.fn_mesocycle_managed_by_coach(mesocycle_id));

grant select, insert, update, delete on table public.mesocycle_week_sessions to authenticated;
