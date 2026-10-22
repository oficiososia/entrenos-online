-- =============================================================================
-- GESTIÓN DE LESIONES — se retira `athlete_injuries.restrictions`
-- =============================================================================
--
-- ⚠ APLICAR DESPUÉS de 20261022120000_gestion_de_lesiones.sql Y DESPUÉS de
--   desplegar entrenos-online con la gestión de lesiones. El código desplegado
--   antes de eso selecciona y escribe `restrictions` y daría 42703.
--   entrenos-atleta no la lee ni la escribe (solo la nombra su
--   database.types.ts generado; grep 22-oct-2026).
--
-- POR QUÉ: «UN concepto, UN sitio». Las restricciones viven en las ETAPAS
--   (`injury_stages.restrictions`): lo que rige en una fecha es lo de la etapa
--   prevista para esa fecha. La lista única de la lesión ya no la lee nadie
--   (`git grep` del 22-oct-2026 sobre lib/ app/ components/ scripts/).
--
-- QUÉ
--   1. Lo que el código viejo hubiera escrito entre la migración anterior y el
--      despliegue (una lesión nueva sin etapas, o restricciones cambiadas en la
--      lista vieja de una lesión de UNA etapa) se vuelve a pasar a su etapa.
--   2. drop column `athlete_injuries.restrictions` (con su CHECK).
--   La función `fn_injury_restrictions_valid` SE QUEDA: es el CHECK de
--   `injury_stages.restrictions`.
--
-- IDEMPOTENTE: el paso 1 solo corre si la columna existe; drop `if exists`.
--
-- CÓMO REVERTIR
--   alter table public.athlete_injuries add column restrictions text[] not null default '{}'
--     check (public.fn_injury_restrictions_valid(restrictions));
--   y copiar la etapa actual: update athlete_injuries i set restrictions = s.restrictions
--     from injury_stages s where s.id = i.etapa_actual_id;
-- =============================================================================

begin;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'athlete_injuries' and column_name = 'restrictions'
  ) then
    -- Lesiones creadas por el código viejo, sin etapas.
    insert into public.injury_stages (injury_id, athlete_id, orden, etapa, inicio_previsto, inicio_real, fin_previsto, fin_real, restrictions, solo_aviso)
    select
      i.id, i.athlete_id, 1,
      case i.status when 'activa' then 'aguda' when 'recuperandose' then 'vuelta' else 'alta' end,
      coalesce(i.started_on, least(i.created_at::date, coalesce(i.resolved_on, i.created_at::date))),
      coalesce(i.started_on, least(i.created_at::date, coalesce(i.resolved_on, i.created_at::date))),
      case when i.status = 'historica' then i.resolved_on end,
      case when i.status = 'historica' then i.resolved_on end,
      coalesce(i.restrictions, '{}'),
      case when i.status = 'recuperandose' then coalesce(i.restrictions, '{}') else '{}' end
    from public.athlete_injuries i
    where not exists (select 1 from public.injury_stages s where s.injury_id = i.id);

    -- Lesiones de UNA etapa cuya lista vieja cambió después (editadas con el
    -- código viejo): la lista vieja manda sobre la etapa migrada.
    update public.injury_stages s
    set restrictions = coalesce(i.restrictions, '{}'),
        solo_aviso = case when i.status = 'recuperandose' then coalesce(i.restrictions, '{}') else '{}' end
    from public.athlete_injuries i
    where s.injury_id = i.id
      and (select count(*) from public.injury_stages s2 where s2.injury_id = i.id) = 1
      and s.restrictions is distinct from coalesce(i.restrictions, '{}')
      and i.updated_at > s.updated_at;

    update public.athlete_injuries i
    set etapa_actual_id = s.id
    from public.injury_stages s
    where s.injury_id = i.id and s.orden = 1 and i.etapa_actual_id is null;
  end if;
end
$$;

alter table public.athlete_injuries drop column if exists restrictions;

commit;
