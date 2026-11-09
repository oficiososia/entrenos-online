-- ============================================================================
-- 20261109120000 · Metas por ZONAS (Fondo Z1–Z2 y Calidad Z4+) · PREPARADA Y APAGADA
-- spec docs/specs/grupo-social/metas-mensuales/DISENO.md §2.6, §4.1, §6 (fase 3) y §11
--
-- SIN APLICAR (la aplica el dueño, cuando toque). ENCADENADA tras 20261109110000.
-- Aplicarla NO cambia nada de lo que se ve: el interruptor `metas_zonas_activas`
-- nace a 0 y nadie escribe aún `zonas_min`. Solo deja el sitio:
--
--  1) intervals_activities.zonas_min / trainingpeaks_activities.zonas_min (jsonb,
--     minutos por zona {"Z1": 31.2, "Z2": 18.0, …}) + zonas_min_motivo si no se pudo
--     calcular. Los escribirá el mismo camino que `eco` (minutosPorZona de
--     lib/actividades/eco-de-actividad.ts) y scripts/rellenar-carga-nuestra.ts con
--     su --deshacer. Solo minutos por zona: NUNCA pulso, potencia, ritmo ni GPS.
--  2) Permiso RGPD PROPIO (art. 9: se deriva de pulso/potencia): grupo_social_ajustes
--     .aporta_zonas (false por defecto) + aporta_zonas_en, y la misma columna en
--     grupo_consentimientos_historial. Sin subir consentimiento_version (no obliga a
--     repetir los otros tres permisos). NADIE lo puede encender todavía: el RPC
--     grupo_guardar_ajustes no lo conoce (se ampliará al activar).
--  3) private.grupo_mes_zonas(ids, desde, hasta): minutos de Fondo y Calidad por
--     atleta y mes, SOLO de quien tiene aporta_zonas y SOLO con el interruptor a 1.
--     Con el interruptor a 0 no devuelve nada.
--  4) grupo_metas_del_mes admite ya las claves fondo y calidad (grupo_metas_abrir
--     sigue abriendo solo las cinco de volumen: no nace ninguna meta de zonas).
--
-- Antes de poner metas_zonas_activas = 1 (DISENO §2.6): medir la cobertura de
-- streams de los últimos 90 días (Calidad solo con ≥ 70 %), la respuesta de Borja
-- sobre las bandas de pulso, rellenar zonas_min, ampliar grupo_guardar_ajustes y
-- la pantalla del permiso en Nexo (tarjeta aparte), y el texto del tratamiento en
-- docs/legal/PENDIENTE-responsable.md.
-- ============================================================================

insert into private.grupo_social_parametros (clave, valor, nota) values
  ('metas_zonas_activas', 0, 'metas por zonas (Fondo Z1–Z2 / Calidad Z4+): 0 apagadas, 1 encendidas. Ver 20261109120000'),
  ('metas_fondo_zona_max', 2, 'metas por zonas: el Fondo suma de Z1 hasta esta zona'),
  ('metas_calidad_zona_min', 4, 'metas por zonas: la Calidad suma desde esta zona hasta la Z8')
on conflict (clave) do nothing;

alter table public.intervals_activities add column if not exists zonas_min jsonb;
alter table public.intervals_activities add column if not exists zonas_min_motivo text;
alter table public.trainingpeaks_activities add column if not exists zonas_min jsonb;
alter table public.trainingpeaks_activities add column if not exists zonas_min_motivo text;

comment on column public.intervals_activities.zonas_min is
  'Minutos por zona de la actividad ({"Z1": 31.2, …, "Z8": 0}), calculados por NOSOTROS (minutosPorZona), nunca de icu. NULL = sin calcular. Solo minutos: ni pulso ni potencia.';
comment on column public.trainingpeaks_activities.zonas_min is
  'Minutos por zona de la actividad de TrainingPeaks ({"Z1": 31.2, …}), calculados por nosotros. NULL = sin calcular.';

alter table public.grupo_social_ajustes add column if not exists aporta_zonas boolean not null default false;
alter table public.grupo_social_ajustes add column if not exists aporta_zonas_en timestamptz;
alter table public.grupo_consentimientos_historial add column if not exists aporta_zonas boolean;

comment on column public.grupo_social_ajustes.aporta_zonas is
  'Permiso PROPIO (RGPD art. 9) para que sus minutos por zona sumen a las metas de Fondo/Calidad del grupo. Apagado por defecto; independiente de los otros tres.';

alter table public.grupo_metas_del_mes drop constraint if exists grupo_metas_del_mes_clave_check;
alter table public.grupo_metas_del_mes add constraint grupo_metas_del_mes_clave_check
  check (clave in ('natacion', 'ciclismo', 'carrera', 'fuerza', 'total', 'fondo', 'calidad'));

create or replace function private.grupo_mes_zonas(p_athlete_ids uuid[], p_desde date, p_hasta date)
returns table (athlete_id uuid, mes date, clave text, valor numeric)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with quien as (
    select a.athlete_id
      from public.grupo_social_ajustes a
     where a.athlete_id = any (p_athlete_ids)
       and a.aporta_zonas
       and private.grupo_param('metas_zonas_activas') >= 1
  ),
  act as (
    select ia.athlete_id, date_trunc('month', (ia.start_date_local at time zone 'UTC')::date::timestamp)::date as mes, ia.zonas_min as z
      from public.intervals_activities ia
      join quien q on q.athlete_id = ia.athlete_id
     where upper(coalesce(ia.source, '')) <> 'STRAVA'
       and ia.zonas_min is not null
       and ia.start_date_local >= (p_desde::timestamp at time zone 'UTC')
       and ia.start_date_local <  ((p_hasta + 1)::timestamp at time zone 'UTC')
  ),
  zonas as (
    select a.athlete_id, a.mes, substr(e.key, 2)::int as n, coalesce((e.value #>> '{}')::numeric, 0) as minutos
      from act a
     cross join lateral jsonb_each(a.z) e
     where e.key ~ '^Z[1-8]$'
  )
  select z.athlete_id, z.mes, 'fondo', sum(z.minutos) filter (where z.n <= private.grupo_param('metas_fondo_zona_max')) / 60.0
    from zonas z group by z.athlete_id, z.mes
  union all
  select z.athlete_id, z.mes, 'calidad', coalesce(sum(z.minutos) filter (where z.n >= private.grupo_param('metas_calidad_zona_min')), 0) / 60.0
    from zonas z group by z.athlete_id, z.mes;
$$;

comment on function private.grupo_mes_zonas(uuid[], date, date) is
  'PREPARADA, APAGADA (metas_zonas_activas = 0 → no devuelve nada). Horas de Fondo (Z1..metas_fondo_zona_max) y Calidad (metas_calidad_zona_min..Z8) por atleta y mes, de zonas_min (intervals.icu sin Strava), SOLO de quien dio aporta_zonas. Al activarla se unirá a private.grupo_mes_atleta (la medición única).';

revoke all on function private.grupo_mes_zonas(uuid[], date, date) from public;
