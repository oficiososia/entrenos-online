-- ============================================================================
-- 20261109130000 · Metas mensuales del grupo: los dos avisos que faltaban
-- spec docs/specs/grupo-social/metas-mensuales/DISENO.md (§2.7, §2.9, §11)
--
-- SIN APLICAR (la aplica el dueño). ENCADENADA tras 20261109110000 (y la
-- 20261109120000, que no toca nada de esto). Parte de las versiones VIVAS
-- comprobadas el 9-nov con pg_get_functiondef (solo lectura):
--  · public.grupo_metas_avisos_marcar = la de 20261109110000 (aplicada);
--  · el CHECK de grupo_avisos_enviados.motivo = ('aplauso', 'comentario',
--    'meta_mes', 'record_grupo') y el índice único parcial
--    grupo_avisos_enviados_metas_unico sobre (meta_mes, record_grupo).
--
-- Qué hace
--  1) Parámetros (interruptores y umbrales) en private.grupo_social_parametros:
--     metas_aviso_empujon / metas_aviso_cierre (1 encendido, 0 apagado),
--     metas_empujon_dias, metas_empujon_minimo, metas_empujon_proyeccion.
--     Los mismos que PARAMETROS_AVISOS_METAS (lib/grupo-social/avisos-metas.ts).
--  2) Motivos nuevos en grupo_avisos_enviados: empujon_mes (el «empujón» de
--     los últimos días del mes, uno por atleta y mes) y cierre_mes (el resumen
--     del día 1, uno por atleta y mes cerrado). El índice único parcial pasa a
--     cubrir los cuatro motivos de metas.
--  3) public.grupo_metas_avisos_marcar acepta los cuatro motivos (misma forma:
--     apunta y devuelve SOLO los nuevos).
--  4) public.grupo_metas_avisos_estado(secreto, mes): SOLO el cron. Por grupo,
--     meta y atleta que hoy comparte: el agregado de la meta (con tope), si él
--     participa (referencia > 0 y no excluido por el entrenador) y si está de
--     descarga esta semana (microciclo REC o mesociclo de fase «descarga»).
--     La selección de a quién avisar es PURA en TypeScript (avisos-metas.ts).
--  5) public.grupo_metas_avisos_parametros(secreto): los parámetros de arriba.
--  Nada de lesiones ni cifras por atleta: lo que sale va solo al cron.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) Parámetros
-- ---------------------------------------------------------------------------

insert into private.grupo_social_parametros (clave, valor, nota) values
  ('metas_aviso_empujon',      1,    'metas mensuales: aviso «empujón» de los últimos días del mes (1 encendido, 0 apagado)'),
  ('metas_aviso_cierre',       1,    'metas mensuales: aviso con el cierre del mes del grupo el día 1 (1 encendido, 0 apagado)'),
  ('metas_empujon_dias',       5,    'metas mensuales: el empujón se manda cuando quedan como mucho estos días del mes'),
  ('metas_empujon_minimo',     0.85, 'metas mensuales: empujón solo si lo hecho es al menos esta fracción de lo esperado a la fecha'),
  ('metas_empujon_proyeccion', 0.95, 'metas mensuales: empujón solo si la proyección lineal llega a esta fracción de la meta')
on conflict (clave) do nothing;

-- ---------------------------------------------------------------------------
-- 2) Motivos de aviso: empujón y cierre
-- ---------------------------------------------------------------------------

alter table public.grupo_avisos_enviados drop constraint if exists grupo_avisos_enviados_motivo_check;
alter table public.grupo_avisos_enviados add constraint grupo_avisos_enviados_motivo_check
  check (motivo in ('aplauso', 'comentario', 'meta_mes', 'record_grupo', 'empujon_mes', 'cierre_mes'));

drop index if exists public.grupo_avisos_enviados_metas_unico;
create unique index grupo_avisos_enviados_metas_unico
  on public.grupo_avisos_enviados (destinatario_athlete_id, motivo, item_id)
  where motivo in ('meta_mes', 'record_grupo', 'empujon_mes', 'cierre_mes');

-- ---------------------------------------------------------------------------
-- 3) Apuntar avisos de metas (los cuatro motivos) y devolver SOLO los nuevos
-- ---------------------------------------------------------------------------

create or replace function public.grupo_metas_avisos_marcar(p_secreto text, p_avisos jsonb)
returns table (athlete_id uuid, motivo text, item_id text)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  if jsonb_typeof(coalesce(p_avisos, '[]'::jsonb)) <> 'array' then
    raise exception 'grupo_social: avisos_no_validos' using errcode = '22023';
  end if;
  return query
    with entrada as (
      select (e ->> 'athlete_id')::uuid as aid, e ->> 'motivo' as motivo, e ->> 'item_id' as item_id
        from jsonb_array_elements(coalesce(p_avisos, '[]'::jsonb)) as e
       where e ->> 'motivo' in ('meta_mes', 'record_grupo', 'empujon_mes', 'cierre_mes')
         and coalesce(e ->> 'item_id', '') ~ '^[0-9a-f-]{36}:[0-9]{4}-[0-9]{2}:[a-z]+$'
    ),
    puestos as (
      insert into public.grupo_avisos_enviados (destinatario_athlete_id, motivo, item_tipo, item_id)
      select en.aid, en.motivo, 'grupo_meta', en.item_id
        from entrada en
        join public.athletes a on a.id = en.aid
      on conflict (destinatario_athlete_id, motivo, item_id)
         where motivo in ('meta_mes', 'record_grupo', 'empujon_mes', 'cierre_mes') do nothing
      returning grupo_avisos_enviados.destinatario_athlete_id, grupo_avisos_enviados.motivo, grupo_avisos_enviados.item_id
    )
    select * from puestos;
end;
$$;

comment on function public.grupo_metas_avisos_marcar(text, jsonb) is
  'SOLO el cron (secreto grupo_cron). Apunta en grupo_avisos_enviados los avisos de metas ([{athlete_id, motivo meta_mes|record_grupo|empujon_mes|cierre_mes, item_id «group_id:YYYY-MM:palabra»}]) y devuelve SOLO los que no estaban: a esos se les envía el push. meta_mes/record_grupo: uno por atleta, meta y mes (palabra = la clave); empujon_mes: uno por atleta y mes (palabra = empujon); cierre_mes: uno por atleta y mes cerrado (palabra = cierre).';

-- ---------------------------------------------------------------------------
-- 4) El estado de las metas para decidir los avisos (solo el cron)
-- ---------------------------------------------------------------------------

create or replace function public.grupo_metas_avisos_estado(p_secreto text, p_mes date default null)
returns table (
  group_id      uuid,
  mes           date,
  clave         text,
  modo          text,
  hecho         numeric,
  objetivo      numeric,
  alcanzada     boolean,
  record_batido boolean,
  participantes integer,
  athlete_id    uuid,
  participa     boolean,
  de_descarga   boolean
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
set statement_timeout = '120s'
as $$
#variable_conflict use_column
declare
  v_mes    date := date_trunc('month', coalesce(p_mes, private.grupo_hoy())::timestamp)::date;
  v_actual date := date_trunc('month', private.grupo_hoy()::timestamp)::date;
  v_hoy    date := private.grupo_hoy();
  v_lunes  date := private.grupo_lunes();
  v_g      uuid;
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  if v_mes > v_actual then
    raise exception 'grupo_social: mes_no_permitido' using errcode = '22023';
  end if;
  for v_g in
    select distinct m.group_id
      from public.athlete_group_members m
      join public.athletes a on a.id = m.athlete_id
     where a.is_active
  loop
    -- Igual que grupo_metas_hitos: el mes en curso se abre si nadie lo abrió;
    -- un mes pasado sin abrir no tuvo meta y no devuelve nada.
    if v_mes = v_actual then
      perform private.grupo_metas_abrir(v_g, v_mes);
    end if;
    if not exists (select 1 from public.grupo_metas_del_mes x where x.group_id = v_g and x.mes = v_mes) then
      continue;
    end if;
    return query
      with metas as (
        select k.clave, k.modo, k.hecho, k.objetivo, k.alcanzada, k.record_batido, k.participantes
          from private.grupo_metas_calculo(v_g, v_mes, null, true) k
      ),
      vis as (
        select x as aid from private.grupo_autores_visibles(v_g) x
      ),
      -- De descarga ESTA semana: su microciclo de la semana es de recuperación
      -- (REC) o el mesociclo que cubre hoy es de la fase «descarga». No mira
      -- ninguna lesión.
      descarga as (
        select distinct per.athlete_id as aid
          from public.periodizations per
          join public.mesocycles me on me.periodization_id = per.id
          left join public.training_phases tp on tp.id = me.phase_id
          left join public.microcycles mc on mc.mesocycle_id = me.id and mc.week_start = v_lunes
         where per.athlete_id in (select vis.aid from vis)
           and (mc.microcycle_type = 'REC'
                or (tp.code = 'descarga' and v_hoy between me.start_date and me.end_date))
      )
      select v_g, v_mes, mt.clave, mt.modo, mt.hecho, mt.objetivo, mt.alcanzada, mt.record_batido, mt.participantes,
             vis.aid,
             exists (select 1 from private.grupo_metas_referencias r
                      where r.group_id = v_g and r.mes = v_mes and r.clave = mt.clave
                        and r.athlete_id = vis.aid and r.referencia > 0 and not r.excluida),
             exists (select 1 from descarga d where d.aid = vis.aid)
        from metas mt
       cross join vis;
  end loop;
end;
$$;

comment on function public.grupo_metas_avisos_estado(text, date) is
  'SOLO el cron (secreto grupo_cron). Por grupo, meta del mes (todas, sin_meta incluida, con su modo) y atleta que hoy comparte sus entrenos (mayor de edad): el agregado de la meta con tope (hecho, objetivo, alcanzada, récord batido, participantes), si ese atleta participa en esa meta (referencia > 0 y no excluido por el entrenador) y si está de descarga esta semana (microciclo REC o mesociclo de fase descarga). Nada sale hacia otro atleta: lo usa lib/grupo-social/cron-insignias.ts para el empujón y el cierre del mes (la selección, pura, en avisos-metas.ts). Abre el mes en curso si no estaba abierto; un mes pasado sin abrir no devuelve nada.';

-- ---------------------------------------------------------------------------
-- 5) Los parámetros de los avisos (solo el cron)
-- ---------------------------------------------------------------------------

create or replace function public.grupo_metas_avisos_parametros(p_secreto text)
returns table (clave text, valor numeric)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  return query
    select p.clave, p.valor::numeric
      from private.grupo_social_parametros p
     where p.clave in ('metas_aviso_empujon', 'metas_aviso_cierre', 'metas_empujon_dias',
                       'metas_empujon_minimo', 'metas_empujon_proyeccion', 'meta_minimo_participantes');
end;
$$;

comment on function public.grupo_metas_avisos_parametros(text) is
  'SOLO el cron (secreto grupo_cron): los interruptores y umbrales de los avisos de empujón y cierre (metas_aviso_*, metas_empujon_*) y meta_minimo_participantes.';

-- ---------------------------------------------------------------------------
-- 6) Permisos (el cron habla sin sesión, clave anon, y con el secreto)
-- ---------------------------------------------------------------------------

revoke all on function public.grupo_metas_avisos_marcar(text, jsonb) from public;
revoke all on function public.grupo_metas_avisos_estado(text, date) from public;
revoke all on function public.grupo_metas_avisos_parametros(text) from public;
grant execute on function public.grupo_metas_avisos_marcar(text, jsonb) to anon, authenticated;
grant execute on function public.grupo_metas_avisos_estado(text, date) to anon, authenticated;
grant execute on function public.grupo_metas_avisos_parametros(text) to anon, authenticated;
