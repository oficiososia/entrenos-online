-- =============================================================================
-- Unificar conceptos · Limitador — el del bloque HEREDA el de la ficha
-- =============================================================================
--
-- ⚠ APLICAR DESPUÉS DE DESPLEGAR entrenos-online con la rama
--   `unificar-conceptos` (es idempotente: aplicarla antes no rompe nada, pero
--   el código desplegado hoy vuelve a COPIAR el limitador en cada plan nuevo,
--   así que habría que repetirla). No cambia el esquema; entrenos-atleta no
--   lee ninguna de estas columnas (comprobado con grep).
--   NUMERACIÓN: este lote (2026101250xxxx) va DETRÁS de 20261012300000 y
--   20261012400000, ya aplicadas en producción el 12-oct; las cinco se
--   aplican en orden 500000 → 500400.
--
-- QUÉ
--   Los mesociclos cuyo `coach_limiter_discipline` es una COPIA del limitador
--   de la ficha del atleta (`athletes.performance_limiter_{swim,bike,run}`,
--   reducido a disciplina con la regla de `resolveDeclaredLimiter`: exactamente
--   UNA disciplina marcada con un factor distinto de 'none') pasan a NULL, que
--   significa «este bloque hereda el limitador de la ficha».
--
-- POR QUÉ
--   «UN concepto, UN sitio»: el limitador es UNO —el de la ficha— y el bloque
--   solo lo sobrescribe cuando el entrenador decide otra cosa para ese bloque.
--   `createPeriodization` copiaba el de la ficha en CADA mesociclo al crear el
--   plan; desde ese momento la copia ganaba siempre (`resolveEffectiveLimiter
--   Discipline`: override no nulo manda) y cambiar la ficha ya no movía el
--   sesgo de zona de los planes existentes — pero sí el de horas, que ignoraba
--   el override. El código nuevo ya no copia y resuelve TODAS las vías (horas,
--   zona al crear/clonar/re-sembrar/insertar bloque, foto, avisos, diales) con
--   `resolveEffectiveLimiterDiscipline`. Esta migración retira las copias que
--   ya existían.
--
--   Una copia y una decisión del entrenador que coincide con la ficha NO se
--   distinguen en la base. Pasarlas a NULL no cambia el plan HOY (la
--   disciplina efectiva es la misma); solo hace que, si la ficha cambia, el
--   bloque la siga. Es justo lo que significa «el del perfil del atleta», que
--   es lo que la pantalla de objetivos ya ofrecía como opción por defecto.
--
-- PRUEBA (2026-10-12, antes de aplicar): 4 mesociclos con valor, los 4 del
--   atleta de prueba 5aa24ac0 (ficha: natación = economy), los 4 = 'natacion'.
--   Ningún otro mesociclo tiene override.
--     select m.id, m.coach_limiter_discipline
--     from mesocycles m join periodizations p on p.id = m.periodization_id
--     where m.coach_limiter_discipline is not null;
--
-- RESPALDO Y CÓMO REVERTIR
--   Antes de tocar nada, cada fila que cambia se guarda en
--   `respaldo_20261012500000_limitador` (RLS activada y sin políticas: no la
--   ve la API). Para revertir:
--     update public.mesocycles m set coach_limiter_discipline = r.coach_limiter_discipline
--     from public.respaldo_20261012500000_limitador r where r.mesocycle_id = m.id;
--   y después `drop table public.respaldo_20261012500000_limitador;`.
--
-- IDEMPOTENTE: el respaldo usa `on conflict do nothing` y el UPDATE solo toca
--   filas cuyo valor aún coincide con la ficha.
-- =============================================================================

begin;

create table if not exists public.respaldo_20261012500000_limitador (
  mesocycle_id uuid primary key,
  coach_limiter_discipline text not null,
  respaldado_en timestamptz not null default now()
);
alter table public.respaldo_20261012500000_limitador enable row level security;
comment on table public.respaldo_20261012500000_limitador is
  'Respaldo de 20261012500000_limitador_del_bloque_hereda.sql: limitadores de bloque que eran copia de la ficha. Borrar cuando el cambio esté asentado.';

with ficha as (
  select
    a.id as athlete_id,
    case
      when (
        (coalesce(a.performance_limiter_swim, 'none') <> 'none')::int
        + (coalesce(a.performance_limiter_bike, 'none') <> 'none')::int
        + (coalesce(a.performance_limiter_run, 'none') <> 'none')::int
      ) = 1
      then case
        when coalesce(a.performance_limiter_swim, 'none') <> 'none' then 'natacion'
        when coalesce(a.performance_limiter_bike, 'none') <> 'none' then 'ciclismo'
        else 'carrera'
      end
    end as limitador
  from public.athletes a
),
copias as (
  select m.id as mesocycle_id, m.coach_limiter_discipline
  from public.mesocycles m
  join public.periodizations p on p.id = m.periodization_id
  join ficha f on f.athlete_id = p.athlete_id
  where m.coach_limiter_discipline is not null
    and m.coach_limiter_discipline = f.limitador
),
respaldo as (
  insert into public.respaldo_20261012500000_limitador (mesocycle_id, coach_limiter_discipline)
  select mesocycle_id, coach_limiter_discipline from copias
  on conflict (mesocycle_id) do nothing
  returning mesocycle_id
)
update public.mesocycles m
set coach_limiter_discipline = null
from copias c
where c.mesocycle_id = m.id;

comment on column public.mesocycles.coach_limiter_discipline is
  'Override del limitador PARA ESTE BLOQUE. NULL = hereda el de la ficha del atleta (athletes.performance_limiter_*). Lo resuelve resolveEffectiveLimiterDiscipline en todas las vías del motor; crear el plan ya no lo copia.';

commit;
