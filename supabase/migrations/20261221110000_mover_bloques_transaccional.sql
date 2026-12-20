-- «Mover los bloques» y su deshacer, EN UNA TRANSACCIÓN (21-dic-2026,
-- errores de producción B3 con B1 y B2). NO APLICADA.
--
-- Va DESPUÉS de 20261220150000_periodizacion_rediseno.sql (el ancla de la
-- temporada y `temporada_instantaneas`) y de 20261220120000_ultimos_cambios.sql
-- (la lista). Deshacer: REVERTIR_NO_APLICADA_mover_bloques_transaccional.sql.
-- Tests: lib/temporada/migracion-mover-bloques.test.ts (PGlite).
--
-- ── POR QUÉ ─────────────────────────────────────────────────────────────────
-- Hoy `moverLosBloques` (lib/temporada/ancla-mover.ts) y `restaurarInstantanea`
-- (lib/temporada/instantanea-queries.ts) escriben paso a paso por PostgREST,
-- sin transacción: un corte a mitad deja la temporada a medias (semanas
-- movidas y sesiones no, o al revés) y, como el ancla se re-ancla al final, un
-- reintento vuelve a mover lo que ya se había movido. Aquí cada uno es UNA
-- llamada: o se escribe todo o nada. La app usa estas funciones si existen y
-- si no (PGRST202 / 42883) sigue por el camino de hoy.
--
-- ── QUÉ HACE ────────────────────────────────────────────────────────────────
--   · `mover_bloques(...)`: recibe el plan de «Mover» que calculó la app
--     (`planDeMover`, lib/temporada/ancla.ts: qué semanas, a qué lunes, qué se
--     quita, qué se crea, las fechas nuevas de bloques y temporada) y, con la
--     temporada BLOQUEADA (`for update`), VUELVE A COMPROBARLO TODO en SQL:
--       - que la temporada es de un atleta de quien llama (`auth.uid()`);
--       - que no recibe el plan de un grupo (`group_plan_id`);
--       - el número de semanas: el ancla guardada tiene que ser la que vio la
--         app (`p_ancla_antes`) y la nueva estar N semanas exactas después. Al
--         mover se guarda la nueva, así que UN REINTENTO SE NIEGA y no mueve
--         dos veces;
--       - cada semana está en el lunes de partida y va N semanas exactas;
--       - ninguna es protegida (`fn_protected_microcycle_ids`) ni tiene una
--         sesión hecha, y ninguna sesión planificada cae antes de `p_hoy`;
--       - las que se quitan siguen VACÍAS;
--       - si se pasa la instantánea, que sus semanas son las de ahora.
--     Y en la MISMA transacción guarda la instantánea y su fila de «Últimos
--     cambios» (si la app las pasa: sin el historial, van a null).
--   · `restaurar_instantanea(p_instantanea uuid)`: vuelve la temporada a la
--     instantánea (la lee de la tabla, no se fía de lo que mande la app), con
--     las reglas de `planDeRestauracion` (lib/temporada/instantanea.ts): lo
--     intocable AHORA (hecho, saltado o con actividad del reloj) no se toca y
--     sujeta su semana y su bloque; solo se borran sesiones planificadas; se
--     escriben solo las columnas que trae la instantánea; y repone las fechas
--     y el ancla de la temporada (`temporada`, si la trae).
--   · `fn_temporada_igual(antes, ahora)`: la igualdad de `igual()` de
--     instantanea.ts (las claves de `antes`, null = falta). Pura.
--
-- ── EL UNIQUE (mesocycle_id, week_start) ────────────────────────────────────
-- Se aparta a un lado: las semanas que van a cambiar de lunes se corren antes
-- 146.097 días (400 años gregorianos = 20.871 semanas exactas: siguen en
-- lunes y no chocan con nada real) y luego se ponen en el suyo. No se recrea
-- el constraint como DEFERRABLE: un unique diferible no vale de árbitro de un
-- `on conflict` y es tocar una tabla caliente; esto no cambia el esquema. Si
-- aun así una semana cae en un lunes ocupado por otra que se queda, salta el
-- 23505, se dice «pisa» y no se escribe NADA (rollback).
--
-- ── SECURITY INVOKER (manda la RLS) ─────────────────────────────────────────
-- Todas las escrituras son las mismas que la app ya hace hoy por PostgREST con
-- la sesión del entrenador: con INVOKER las RLS y los GRANT de siempre siguen
-- siendo la segunda pared, y un fallo aquí no abre nada que no estuviera
-- abierto. Un DEFINER saltaría la RLS de cinco tablas y obligaría a rehacer
-- en SQL cada política (también la del super admin). Encima de la RLS, las
-- comprobaciones de dueño explícitas: «Mover», como `planDelEntrenador`
-- (el atleta es de `auth.uid()`); deshacer, como `deshacerCambio` (la
-- instantánea es suya y `fn_periodization_managed_by_coach`).
-- `set search_path = public` igualmente.
--
-- Errores: `raise exception 'mover:<motivo>'` / `'restaurar:<motivo>'`; la app
-- los traduce (lib/temporada/temporada-transaccional.ts). Solo `authenticated`
-- puede ejecutarlas.

begin;

create or replace function public.fn_temporada_igual(p_antes jsonb, p_ahora jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_ahora is not null
     and not exists (
       select 1 from jsonb_each(coalesce(p_antes, '{}'::jsonb)) e
        where coalesce(e.value, 'null'::jsonb) is distinct from coalesce(p_ahora -> e.key, 'null'::jsonb)
     );
$$;

comment on function public.fn_temporada_igual(jsonb, jsonb) is
  '¿Tiene p_ahora los mismos valores en las claves de p_antes? (null = falta). La igualdad de igual() de lib/temporada/instantanea.ts.';

-- ---------------------------------------------------------------------------
-- Mover los bloques
-- ---------------------------------------------------------------------------

create or replace function public.mover_bloques(
  p_plan uuid,
  p_hoy date,
  p_semanas integer,
  p_ancla_antes date,
  p_ancla_nueva date,
  p_plan_inicio date,
  p_plan_fin date,
  p_mover jsonb,              -- [{id, de, a}]
  p_quitadas uuid[],
  p_nuevas jsonb,             -- [{bloque_id, lunes}]
  p_bloques jsonb,            -- [{id, inicio, fin}]
  p_contenido jsonb default null,    -- el contenido de temporada_instantaneas
  p_apunte jsonb default null        -- {tipo, que, donde} de ultimos_cambios
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  c_aparte constant integer := 146097;
  v_uid uuid := (select auth.uid());
  v_plan record;
  v_bloques uuid[];
  v_ids uuid[];
  v_quitadas uuid[] := coalesce(p_quitadas, '{}');
  v_mover jsonb := coalesce(p_mover, '[]'::jsonb);
  v_nuevas jsonb := coalesce(p_nuevas, '[]'::jsonb);
  v_bloques_nuevos jsonb := coalesce(p_bloques, '[]'::jsonb);
  v_sesiones integer := 0;
  v_inst uuid;
  v_cambio uuid;
begin
  if v_uid is null then
    raise exception 'mover:sin_sesion';
  end if;

  select p.id, p.athlete_id, p.group_id, p.group_plan_id, p.carrera_ancla_id, p.carrera_ancla_fecha
    into v_plan
    from public.periodizations p
   where p.id = p_plan
     for update;
  if not found or v_plan.athlete_id is null or v_plan.group_id is not null
     or not exists (select 1 from public.athletes a where a.id = v_plan.athlete_id and a.coach_id = v_uid) then
    raise exception 'mover:no_encontrada';
  end if;
  if v_plan.group_plan_id is not null then
    raise exception 'mover:plan_del_grupo';
  end if;
  -- El reintento: si ya se movió, el ancla guardada es la nueva.
  if v_plan.carrera_ancla_id is null or v_plan.carrera_ancla_fecha is distinct from p_ancla_antes then
    raise exception 'mover:ya_movido';
  end if;
  if p_semanas is null or p_semanas = 0 or p_ancla_nueva is null or p_ancla_nueva - p_ancla_antes <> 7 * p_semanas then
    raise exception 'mover:semanas_esperadas';
  end if;

  v_bloques := array(select m.id from public.mesocycles m where m.periodization_id = p_plan);
  v_ids := array(select x.id from jsonb_to_recordset(v_mover) x(id uuid, de date, a date));
  if cardinality(v_ids) = 0 then
    raise exception 'mover:nada_que_mover';
  end if;
  if cardinality(v_ids) <> (select count(distinct i) from unnest(v_ids) i) then
    raise exception 'mover:semana_cambio';
  end if;

  -- Cada semana: de esta temporada, en su lunes de partida y N semanas exactas.
  if exists (
    select 1
      from jsonb_to_recordset(v_mover) x(id uuid, de date, a date)
      left join public.microcycles m on m.id = x.id
     where m.id is null or not (m.mesocycle_id = any(v_bloques))
        or m.week_start is distinct from x.de or x.a is distinct from x.de + 7 * p_semanas
  ) then
    raise exception 'mover:semana_cambio';
  end if;
  if cardinality(public.fn_protected_microcycle_ids(v_ids)) > 0 then
    raise exception 'mover:protegida';
  end if;
  if exists (
    select 1 from public.workout_assignments wa
     where wa.microcycle_id = any(v_ids) and (wa.status <> 'planned' or wa.completed_at is not null)
  ) then
    raise exception 'mover:sesion_hecha';
  end if;
  if exists (
    select 1 from public.workout_assignments wa
     where wa.microcycle_id = any(v_ids) and wa.scheduled_date + 7 * p_semanas < p_hoy
  ) then
    raise exception 'mover:al_pasado';
  end if;

  -- Las que se quitan: de esta temporada y VACÍAS.
  if exists (
    select 1 from unnest(v_quitadas) q(id)
      left join public.microcycles m on m.id = q.id
     where m.id is null or not (m.mesocycle_id = any(v_bloques)) or q.id = any(v_ids)
  ) then
    raise exception 'mover:semana_cambio';
  end if;
  if exists (select 1 from public.workout_assignments wa where wa.microcycle_id = any(v_quitadas)) then
    raise exception 'mover:quitada_con_sesiones';
  end if;

  -- Las semanas nuevas y los bloques: de esta temporada.
  if exists (select 1 from jsonb_to_recordset(v_nuevas) x(bloque_id uuid, lunes date) where x.lunes is null or not (x.bloque_id = any(v_bloques)))
     or exists (select 1 from jsonb_to_recordset(v_bloques_nuevos) x(id uuid, inicio date, fin date) where not (x.id = any(v_bloques))) then
    raise exception 'mover:semana_cambio';
  end if;

  -- La instantánea es la de ahora: sus semanas son las que hay.
  if p_contenido is not null then
    if exists (
      (select (s ->> 'id')::uuid, (s ->> 'mesocycle_id')::uuid, (s ->> 'week_start')::date
         from jsonb_array_elements(coalesce(p_contenido -> 'semanas', '[]'::jsonb)) s
       except
       select m.id, m.mesocycle_id, m.week_start from public.microcycles m where m.mesocycle_id = any(v_bloques))
      union all
      (select m.id, m.mesocycle_id, m.week_start from public.microcycles m where m.mesocycle_id = any(v_bloques)
       except
       select (s ->> 'id')::uuid, (s ->> 'mesocycle_id')::uuid, (s ->> 'week_start')::date
         from jsonb_array_elements(coalesce(p_contenido -> 'semanas', '[]'::jsonb)) s)
    ) then
      raise exception 'mover:instantanea_vieja';
    end if;

    insert into public.temporada_instantaneas (periodization_id, contenido)
    values (p_plan, p_contenido)
    returning id into v_inst;

    if p_apunte is not null then
      insert into public.ultimos_cambios (ambito, tipo, que, donde, deshacer)
      values (
        'periodizacion',
        p_apunte ->> 'tipo',
        p_apunte ->> 'que',
        p_apunte ->> 'donde',
        jsonb_build_object('instantanea_id', v_inst, 'periodization_id', p_plan)
      )
      returning id into v_cambio;
    end if;
  end if;

  -- 1. Las vacías que no caben.
  delete from public.microcycles where id = any(v_quitadas);

  -- 2. Las semanas: a un lado y a su lunes; y las nuevas del hueco.
  update public.microcycles set week_start = week_start - c_aparte where id = any(v_ids);
  begin
    update public.microcycles m
       set week_start = x.a
      from jsonb_to_recordset(v_mover) x(id uuid, de date, a date)
     where m.id = x.id;
    insert into public.microcycles (mesocycle_id, week_start)
    select x.bloque_id, x.lunes from jsonb_to_recordset(v_nuevas) x(bloque_id uuid, lunes date);
  exception when unique_violation then
    raise exception 'mover:pisa';
  end;

  -- 3. Sus sesiones planificadas y las propuestas de la IA pendientes.
  update public.workout_assignments
     set scheduled_date = scheduled_date + 7 * p_semanas
   where microcycle_id = any(v_ids) and status = 'planned';
  get diagnostics v_sesiones = row_count;
  update public.ai_workout_proposals
     set scheduled_date = scheduled_date + 7 * p_semanas
   where microcycle_id = any(v_ids) and status = 'pending';

  -- 4. Los bloques.
  update public.mesocycles m
     set start_date = x.inicio, end_date = x.fin
    from jsonb_to_recordset(v_bloques_nuevos) x(id uuid, inicio date, fin date)
   where m.id = x.id;

  -- 5. La temporada, re-anclada a la fecha de ahora.
  update public.periodizations
     set start_date = p_plan_inicio, end_date = p_plan_fin, carrera_ancla_fecha = p_ancla_nueva
   where id = p_plan;

  return jsonb_build_object(
    'semanas', p_semanas,
    'movidas', cardinality(v_ids),
    'quitadas', cardinality(v_quitadas),
    'nuevas', jsonb_array_length(v_nuevas),
    'sesiones', v_sesiones,
    'instantanea_id', v_inst,
    'cambio_id', v_cambio
  );
end;
$$;

comment on function public.mover_bloques(uuid, date, integer, date, date, date, date, jsonb, uuid[], jsonb, jsonb, jsonb, jsonb) is
  '«Mover los bloques» en una transacción: re-comprueba dueño, plan del grupo, semanas esperadas (un reintento se niega), protegidas, sesiones hechas o al pasado, y guarda la instantánea en la misma transacción. Lo llama lib/temporada/temporada-transaccional.ts.';

-- ---------------------------------------------------------------------------
-- Restaurar una instantánea
-- ---------------------------------------------------------------------------

create or replace function public.restaurar_instantanea(p_instantanea uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  c_aparte constant integer := 146097;
  v_uid uuid := (select auth.uid());
  v_plan uuid;
  v_c jsonb;
  v_athlete uuid;
  v_bloques_ahora uuid[];
  v_semanas_ahora uuid[];
  v_vinculadas uuid[] := '{}';
  v_intocables uuid[];
  v_sujetas uuid[];
  v_bloques_sujetos uuid[];
  v_b_antes uuid[];
  v_s_antes uuid[];
  v_ses_antes uuid[];
  v_semanas_cambian uuid[];
  v_poner jsonb := '[]'::jsonb;   -- [{t, f}] en su orden: bloques, semanas, sesiones
  v_items jsonb := '[]'::jsonb;
  v_x jsonb;
  v_fila jsonb;
  v_actual public.workout_assignments%rowtype;
  v_cols text;
  v_sets text;
  v_puestas integer := 0;
  v_borradas integer := 0;
  v_conservadas integer := 0;
begin
  if v_uid is null then
    raise exception 'restaurar:sin_sesion';
  end if;

  select i.periodization_id, i.contenido into v_plan, v_c
    from public.temporada_instantaneas i
   where i.id = p_instantanea and i.owner_id = v_uid;
  if not found then
    raise exception 'restaurar:no_encontrada';
  end if;
  if v_c ->> 'version' is distinct from '1'
     or jsonb_typeof(v_c -> 'bloques') is distinct from 'array'
     or jsonb_typeof(v_c -> 'semanas') is distinct from 'array'
     or jsonb_typeof(v_c -> 'sesiones') is distinct from 'array'
     or jsonb_typeof(v_c -> 'intocables') is distinct from 'array' then
    raise exception 'restaurar:instantanea_invalida';
  end if;

  select p.athlete_id into v_athlete from public.periodizations p where p.id = v_plan for update;
  if not found or v_athlete is null or not public.fn_periodization_managed_by_coach(v_plan) then
    raise exception 'restaurar:no_encontrada';
  end if;

  -- Lo que hay ahora, y lo intocable (hecho, saltado o con actividad del reloj).
  v_bloques_ahora := array(select m.id from public.mesocycles m where m.periodization_id = v_plan);
  v_semanas_ahora := array(select mc.id from public.microcycles mc where mc.mesocycle_id = any(v_bloques_ahora));
  if to_regclass('public.intervals_activities') is not null then
    v_vinculadas := array(
      select distinct ia.matched_assignment_id
        from public.intervals_activities ia
        join public.workout_assignments wa on wa.id = ia.matched_assignment_id
       where wa.microcycle_id = any(v_semanas_ahora)
    );
  end if;
  v_intocables := array(
    select wa.id from public.workout_assignments wa
     where wa.microcycle_id = any(v_semanas_ahora) and (wa.status <> 'planned' or wa.id = any(v_vinculadas))
  );
  v_sujetas := array(select distinct wa.microcycle_id from public.workout_assignments wa where wa.id = any(v_intocables));
  v_bloques_sujetos := array(select distinct mc.mesocycle_id from public.microcycles mc where mc.id = any(v_sujetas));

  -- Lo de antes (solo de ESTA temporada).
  v_b_antes := array(
    select (b ->> 'id')::uuid from jsonb_array_elements(v_c -> 'bloques') b where b ->> 'periodization_id' = v_plan::text
  );
  v_s_antes := array(
    select (s ->> 'id')::uuid from jsonb_array_elements(v_c -> 'semanas') s where (s ->> 'mesocycle_id')::uuid = any(v_b_antes)
  );
  v_ses_antes := array(
    select (s -> 'fila' ->> 'id')::uuid from jsonb_array_elements(v_c -> 'sesiones') s
     where (s -> 'fila' ->> 'microcycle_id')::uuid = any(v_s_antes)
  );

  -- Qué se escribe: los bloques y las semanas que no están como estaban…
  select coalesce(jsonb_agg(jsonb_build_object('t', 'mesocycles', 'f', b)), '[]'::jsonb) into v_x
    from jsonb_array_elements(v_c -> 'bloques') b
   where b ->> 'periodization_id' = v_plan::text
     and not public.fn_temporada_igual(b, (select to_jsonb(m) from public.mesocycles m where m.id = (b ->> 'id')::uuid));
  v_poner := v_poner || v_x;

  v_semanas_cambian := array(
    select (s ->> 'id')::uuid from jsonb_array_elements(v_c -> 'semanas') s
     where (s ->> 'mesocycle_id')::uuid = any(v_b_antes)
       and not public.fn_temporada_igual(s, (select to_jsonb(mc) from public.microcycles mc where mc.id = (s ->> 'id')::uuid))
  );
  select coalesce(jsonb_agg(jsonb_build_object('t', 'microcycles', 'f', s)), '[]'::jsonb) into v_x
    from jsonb_array_elements(v_c -> 'semanas') s
   where (s ->> 'id')::uuid = any(v_semanas_cambian);
  v_poner := v_poner || v_x;

  -- …y las sesiones de antes: lo intocable de ahora se queda; lo que falta vuelve con sus ejercicios.
  for v_x in
    select s from jsonb_array_elements(v_c -> 'sesiones') s where (s -> 'fila' ->> 'microcycle_id')::uuid = any(v_s_antes)
  loop
    v_fila := v_x -> 'fila';
    select * into v_actual from public.workout_assignments wa where wa.id = (v_fila ->> 'id')::uuid;
    if found then
      if v_actual.status <> 'planned' or v_actual.id = any(v_vinculadas) then
        v_conservadas := v_conservadas + 1;
        continue;
      end if;
      if public.fn_temporada_igual(v_fila, to_jsonb(v_actual)) then
        continue;
      end if;
    else
      select v_items || coalesce(jsonb_agg(it || jsonb_build_object('assignment_id', v_fila ->> 'id')), '[]'::jsonb) into v_items
        from jsonb_array_elements(coalesce(v_x -> 'items', '[]'::jsonb)) it;
    end if;
    v_poner := v_poner || jsonb_build_array(jsonb_build_object('t', 'workout_assignments', 'f', v_fila));
    v_puestas := v_puestas + 1;
  end loop;

  -- Lo de después que no estaba y es intocable: se queda (cuenta como conservado).
  v_conservadas := v_conservadas + (
    select count(*) from unnest(v_intocables) i
     where not (i = any(v_ses_antes))
       and not exists (select 1 from jsonb_array_elements_text(v_c -> 'intocables') t where t = i::text)
  );

  -- Las semanas que cambian de lunes y las que sobran (sin nada intocable): a un lado.
  update public.microcycles mc
     set week_start = mc.week_start - c_aparte
   where mc.id = any(v_semanas_ahora)
     and (mc.id = any(v_semanas_cambian) or (not (mc.id = any(v_s_antes)) and not (mc.id = any(v_sujetas))));

  -- Escribir: solo las columnas que trae la fila y existen en la tabla.
  begin
    for v_x in select e from jsonb_array_elements(v_poner) e loop
      v_fila := v_x -> 'f';
      select string_agg(format('%I', a.attname), ', ' order by a.attnum),
             string_agg(format('%1$I = excluded.%1$I', a.attname), ', ' order by a.attnum) filter (where a.attname <> 'id')
        into v_cols, v_sets
        from pg_attribute a
       where a.attrelid = format('public.%I', v_x ->> 't')::regclass
         and a.attnum > 0 and not a.attisdropped and a.attidentity = '' and a.attgenerated = ''
         and v_fila ? a.attname::text;
      execute format(
        'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1) on conflict (id) do %3$s',
        v_x ->> 't', v_cols, case when v_sets is null then 'nothing' else 'update set ' || v_sets end
      ) using v_fila;
    end loop;
  exception when unique_violation then
    raise exception 'restaurar:pisa';
  end;

  for v_fila in select e from jsonb_array_elements(v_items) e loop
    select string_agg(format('%I', a.attname), ', ' order by a.attnum) into v_cols
      from pg_attribute a
     where a.attrelid = 'public.strength_session_items'::regclass
       and a.attnum > 0 and not a.attisdropped and a.attidentity = '' and a.attgenerated = ''
       and v_fila ? a.attname::text;
    execute format(
      'insert into public.strength_session_items (%1$s) select %1$s from jsonb_populate_record(null::public.strength_session_items, $1)',
      v_cols
    ) using v_fila;
  end loop;

  -- Las fechas y el ancla de la temporada (una instantánea vieja no las trae: no se tocan).
  if jsonb_typeof(v_c -> 'temporada') = 'object' then
    update public.periodizations p
       set (start_date, end_date, carrera_ancla_id, carrera_ancla_fecha) = (
         select r.start_date, r.end_date, r.carrera_ancla_id, r.carrera_ancla_fecha
           from jsonb_populate_record(p, v_c -> 'temporada') r
       )
     where p.id = v_plan
       and not public.fn_temporada_igual(v_c -> 'temporada', to_jsonb(p));
  end if;

  -- Lo que sobra: sesiones planificadas que no estaban, y semanas y bloques sin nada intocable.
  delete from public.workout_assignments wa
   where wa.microcycle_id = any(v_semanas_ahora)
     and wa.status = 'planned'
     and not (wa.id = any(v_vinculadas))
     and not (wa.id = any(v_ses_antes));
  get diagnostics v_borradas = row_count;
  delete from public.microcycles mc
   where mc.id = any(v_semanas_ahora) and not (mc.id = any(v_s_antes)) and not (mc.id = any(v_sujetas));
  delete from public.mesocycles m
   where m.id = any(v_bloques_ahora) and not (m.id = any(v_b_antes)) and not (m.id = any(v_bloques_sujetos));

  return jsonb_build_object('puestas', v_puestas, 'borradas', v_borradas, 'conservadas', v_conservadas);
end;
$$;

comment on function public.restaurar_instantanea(uuid) is
  'Deshace un cambio de temporada: la vuelve a su instantánea en una transacción, sin tocar lo hecho ni lo vinculado. Lo llama lib/temporada/temporada-transaccional.ts.';

revoke all on function public.fn_temporada_igual(jsonb, jsonb) from public, anon;
revoke all on function public.mover_bloques(uuid, date, integer, date, date, date, date, jsonb, uuid[], jsonb, jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.restaurar_instantanea(uuid) from public, anon;
grant execute on function public.fn_temporada_igual(jsonb, jsonb) to authenticated;
grant execute on function public.mover_bloques(uuid, date, integer, date, date, date, date, jsonb, uuid[], jsonb, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.restaurar_instantanea(uuid) to authenticated;

commit;
