-- =============================================================================
-- CARRERAS COMPARTIDAS · una carrera, muchos participantes (SIN APLICAR)
-- =============================================================================
--
-- Diseño y decisiones: docs/specs/carreras-compartidas/diseno.md
--
-- QUÉ
--   1. `carreras`: LA carrera (nombre, fechas de inicio y fin, lugar, deporte,
--      distancia del motor + distancia oficial, por equipos/relevos,
--      categorías, ENLACE a su página, fuente de los datos, notas). Una fila
--      por carrera real del calendario del entrenador: la Copa del Rey es una
--      sola aunque vayan diez atletas.
--   2. `athlete_goal_events` pasa a ser LA PARTICIPACIÓN (un atleta o un grupo
--      → una carrera) con lo que es de cada participante: prioridad A/B/C,
--      notas, plan vinculado, CTL y TSB objetivo. Columnas nuevas:
--        · `carrera_id` (obligatoria al terminar esta migración);
--        · `participa` (false = «este atleta NO va a esta carrera aunque vaya
--          su grupo»: la baja explícita de una carrera heredada).
--      NO se crea un segundo concepto: la tabla que ya leen las dos apps es la
--      participación, y la carrera sale de ella.
--   3. `name`, `event_date`, `sport` y `distance` de `athlete_goal_events`
--      quedan como ESPEJO DE LECTURA de su carrera, mantenido por triggers.
--      La fuente es `carreras`; el espejo existe para que el código ya
--      desplegado (las dos apps) siga leyendo y escribiendo como hoy mientras
--      se despliega el nuevo. Se retira en una migración posterior, cuando
--      ningún lector lo use (`git grep` lo dirá).
--        · insertar una participación SIN carrera crea su carrera
--          (alta = 'participacion') y la enlaza: el alta de siempre sigue
--          funcionando;
--        · insertarla CON carrera copia el espejo de la carrera;
--        · cambiar nombre/fecha/deporte/distancia en la participación cambia
--          la carrera SOLO si nadie más la comparte; si la comparten, ERROR
--          explícito («cámbiala en el Calendario de carreras»): nunca se
--          cambia en silencio la carrera de otros;
--        · cambiar la carrera propaga el espejo a todas sus participaciones;
--        · borrar la última participación de una carrera creada desde una
--          participación (o por esta migración) borra la carrera: borrar «la
--          carrera de Luis» sigue haciendo lo que hacía. Las que el entrenador
--          dio de alta en el calendario o importó se quedan aunque no vaya
--          nadie (son su calendario).
--   4. `group_plan_slots.carrera_id`: un hueco del plan del grupo «solo para
--      los que van a X» (el mismo entreno para el subgrupo de una carrera).
--      ON DELETE RESTRICT a propósito: borrar la carrera no puede convertir
--      en silencio esos huecos en huecos de todo el grupo.
--   5. AFINAMIENTO y TRANSICIÓN carrera a carrera (decisión del dueño,
--      14-oct: «con tantas A seguidas, lo decido carrera a carrera»):
--      `carreras.dias_afinamiento` / `dias_transicion` y, con el mismo nombre,
--      en la participación como excepción de UN participante (va con otra
--      intención). null = el defecto que el motor deriva de la prioridad y la
--      distancia (`computeEventWindow`, lib/planning/event-windows.ts). El
--      valor que cuenta lo resuelve `lib/carreras/ventana-de-carrera.ts`.
--      Enmienda del 14-oct (respuestas del dueño, antes de aplicar nada):
--        · «Solo si fijo los días»: en una carrera INTERMEDIA del plan solo
--          recortan los días FIJADOS (aquí o en la participación); el defecto
--          por prioridad solo vale para la carrera objetivo. Es regla de
--          código (ventana-de-carrera.ts), no cambia el esquema.
--        · «Que lo diga el entrenador»: `tipo_transicion` (en la carrera y,
--          con el mismo nombre, en la participación) dice qué hacen los días
--          de transición: 'volumen' (solo baja el volumen) o
--          'volumen_e_intensidad' (además, nada por encima de Z2). null = el
--          defecto, solo volumen (lo de antes).
--   6. El CHECK del nombre pasa de 120 a 200 caracteres (lo que deja el
--      formulario; hallazgo de scripts/demo-grupo.ts).
--
-- LOS DATOS QUE YA HAY (se migran, no se pierde nada)
--   · Cada fila de `athlete_goal_events` se convierte en carrera +
--     participación. Filas del MISMO entrenador con el mismo nombre exacto,
--     fecha, deporte, distancia y datos estructurados en notas, de
--     participantes DISTINTOS, comparten carrera (era la misma carrera dada de
--     alta a varios, p. ej. «Añadir también a…»). Dos filas iguales del mismo
--     participante NO se funden (siguen siendo dos).
--   · Las notas con líneas «clave: valor» que escribió scripts/demo-grupo.ts
--     pasan a sus campos: `lugar:` → lugar, `fin:` → fecha_fin, `distancia
--     real:` → distancia_oficial (y una `custom` con distancia real
--     supersprint pasa a `sprint`, que es lo que el motor sabe de ella),
--     `formato: por equipos / relevos` → por_equipos, `categorías:` →
--     categorias, `fuente:` → fuente, `enlace:`/`web:` → enlace, `alta:` →
--     alta_detalle. Una línea que no se entiende (fecha imposible, fin antes
--     del inicio, URL rota…) SE QUEDA en las notas: nada se tira.
--   · Las notas que quedan (el texto libre) siguen en la participación.
--
-- SIN APLICAR, EL CÓDIGO FUNCIONA IGUAL
--   `lib/carreras/leer-carreras.ts` detecta la tabla/columnas ausentes
--   (42P01 / PGRST205 / 42703) y lee el modelo de antes; la pantalla
--   /carreras dice «pendiente de activar» y enseña las carreras de hoy en
--   solo lectura. Lo que cambia sin migración es solo la REGLA de herencia
--   (las del grupo ∪ las propias), que vive en código.
--
-- `athlete_group_members.objetivos_propios` (de 20261012400000) QUEDA SIN USO
--   («no hereda las carreras del grupo»): desde el 14-oct cada carrera del
--   grupo se cambia una a una en la ficha del atleta (va / no va, su
--   prioridad), y ninguna de las dos apps la lee ya. 0 de 6 pertenencias la
--   tenían a true el 14-oct. NO se borra aquí: el código ya desplegado la lee
--   y esta migración se aplica en cualquier orden respecto al despliegue. Se
--   borra en la migración que retire el espejo (`git grep objetivos_propios`
--   fuera de migraciones y tipos generados debe dar cero).
--
-- REQUIERE las migraciones de grupos (20261012400000, 20261013090000) y, para
-- el punto 4, la del plan del grupo (20261013200100; si falta, se salta).
--
-- RLS
--   · El entrenador: todo sobre las carreras de SU calendario (coach_id).
--   · El atleta: LEE las carreras en las que participa él o su grupo
--     (`fn_mis_carreras`, SECURITY DEFINER para no reentrar en las políticas
--     de athlete_goal_events). Sus participaciones las sigue escribiendo como
--     hoy (goal_events_athlete_modify); la carrera la crea el trigger.
--   · Una participación solo puede apuntar a una carrera del entrenador de su
--     participante (lo comprueba el trigger: no se cuelan carreras ajenas).
--   · La baja de una carrera heredada (`participa = false`) solo la quita o
--     cambia su entrenador, no el atleta desde su app.
--
-- CÓMO REVERTIR (deja el modelo de antes, con lo migrado devuelto a notas)
--   begin;
--   -- 1. lo que solo existe en la carrera vuelve a las notas de cada participación
--   update public.athlete_goal_events e set notes = nullif(concat_ws(E'\n',
--       e.notes,
--       case when c.lugar is not null then 'lugar: ' || c.lugar end,
--       case when c.fecha_fin is not null then 'fin: ' || c.fecha_fin end,
--       case when c.distancia_oficial is not null then 'distancia real: ' || c.distancia_oficial end,
--       case when c.por_equipos then 'formato: por equipos / relevos' end,
--       case when cardinality(c.categorias) > 0 then 'categorías: ' || array_to_string(c.categorias, ', ') end,
--       case when c.enlace is not null then 'enlace: ' || c.enlace end,
--       case when c.fuente is not null then 'fuente: ' || c.fuente end,
--       case when c.alta_detalle is not null then 'alta: ' || c.alta_detalle end,
--       case when coalesce(e.dias_afinamiento, c.dias_afinamiento) is not null
--         then 'afinamiento: ' || coalesce(e.dias_afinamiento, c.dias_afinamiento) || ' días' end,
--       case when coalesce(e.dias_transicion, c.dias_transicion) is not null
--         then 'transición: ' || coalesce(e.dias_transicion, c.dias_transicion) || ' días' end), '')
--     from public.carreras c where c.id = e.carrera_id;
--   -- 2. las bajas no existían: se borran
--   delete from public.athlete_goal_events where participa = false;
--   -- 3. fuera triggers, columnas y tabla
--   drop trigger if exists trg_participacion_antes on public.athlete_goal_events;
--   drop trigger if exists trg_participacion_borrada on public.athlete_goal_events;
--   drop trigger if exists trg_participacion_baja_protegida on public.athlete_goal_events;
--   drop trigger if exists trg_carrera_despues on public.carreras;
--   alter table public.group_plan_slots drop column if exists carrera_id;
--   alter table public.athlete_goal_events drop column carrera_id, drop column participa,
--     drop column dias_afinamiento, drop column dias_transicion, drop column tipo_transicion;
--   drop table public.carreras;
--   drop function public.fn_participacion_antes(), public.fn_participacion_borrada(),
--     public.fn_participacion_baja_protegida(), public.fn_carrera_despues(), public.fn_mis_carreras();
--   alter table public.athlete_goal_events drop constraint athlete_goal_events_name_check;
--   alter table public.athlete_goal_events add constraint athlete_goal_events_name_check
--     check (char_length(name) between 1 and 120);  -- falla si alguien usó 121-200: recórtalo antes
--   commit;
-- =============================================================================

begin;

-- 0 · El nombre deja 200 caracteres, como el formulario ------------------------

alter table public.athlete_goal_events drop constraint if exists athlete_goal_events_name_check;
alter table public.athlete_goal_events
  add constraint athlete_goal_events_name_check check (char_length(name) between 1 and 200);

-- 1 · La carrera ------------------------------------------------------------------

create table if not exists public.carreras (
  id uuid primary key default gen_random_uuid(),
  -- El calendario es del entrenador: la carrera de un atleta es del
  -- entrenador de ese atleta (también si la dio de alta el atleta).
  coach_id uuid not null references auth.users(id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 200),
  -- Primer día de la prueba: es la fecha que usa el motor (taper, reserva).
  fecha date not null,
  -- Último día si dura varios (liga por clubes + relevos: sábado y domingo).
  fecha_fin date,
  lugar text check (lugar is null or char_length(lugar) <= 120),
  -- Mismo vocabulario cerrado que athlete_goal_events.sport/.distance
  -- (lib/periodization/vocabulario-modalidad.ts).
  deporte text check (deporte is null or deporte in ('triathlon', 'run', 'bike', 'swim', 'duathlon', 'other')),
  distancia text check (distancia is null or distancia in
    ('sprint', 'olympic', '70.3', 'ironman', 'half_marathon', 'marathon', '5k', '10k', 'ultra', 'custom')),
  -- La distancia tal y como la anuncia la organización («supersprint»,
  -- «relevos 4×»): se ENSEÑA. El motor usa `distancia`.
  distancia_oficial text check (distancia_oficial is null or char_length(distancia_oficial) <= 80),
  por_equipos boolean not null default false,
  categorias text[] not null default '{}' check (cardinality(categorias) <= 20),
  -- La página de la carrera (inscripción, reglamento, resultados).
  enlace text check (enlace is null or (char_length(enlace) <= 500 and enlace ~ '^https?://[^[:space:]]+$')),
  -- De dónde salen los datos (una URL o un texto: «Calendario FETRI 2027»).
  fuente text check (fuente is null or char_length(fuente) <= 500),
  -- Días de afinamiento antes y de transición después. null = el defecto por
  -- prioridad y distancia (lib/carreras/ventana-de-carrera.ts).
  dias_afinamiento smallint check (dias_afinamiento is null or dias_afinamiento between 0 and 42),
  dias_transicion smallint check (dias_transicion is null or dias_transicion between 0 and 60),
  -- Qué hacen los días de transición. null = solo volumen (el defecto).
  tipo_transicion text check (tipo_transicion is null or tipo_transicion in ('volumen', 'volumen_e_intensidad')),
  -- Notas de LA CARRERA (las de cada participante van en su participación).
  notas text check (notas is null or char_length(notas) <= 2000),
  -- Cómo entró: en el calendario, importada, creada desde una participación
  -- (el alta de siempre) o por esta migración. Decide si se borra sola cuando
  -- se queda sin nadie (solo 'participacion' y 'migracion').
  alta text not null default 'calendario'
    check (alta in ('calendario', 'importacion', 'participacion', 'migracion')),
  alta_detalle text check (alta_detalle is null or char_length(alta_detalle) <= 200),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint carreras_fin_despues_del_inicio check (fecha_fin is null or fecha_fin >= fecha)
);

-- Por si la tabla ya existía de una versión anterior de esta migración.
alter table public.carreras
  add column if not exists tipo_transicion text
  check (tipo_transicion is null or tipo_transicion in ('volumen', 'volumen_e_intensidad'));
comment on column public.carreras.tipo_transicion is
  'Qué hacen los días de transición: volumen (solo baja el volumen) o volumen_e_intensidad (además, nada por encima de Z2). null = volumen. Lo lee lib/carreras/ventana-de-carrera.ts.';

comment on table public.carreras is
  'Una carrera del calendario del entrenador. Quién va y con qué prioridad: athlete_goal_events (la participación, de un atleta o de un grupo). Resolvedor de las carreras de un atleta: lib/carreras/carreras-efectivas.ts.';

create index if not exists carreras_coach_fecha on public.carreras (coach_id, fecha);

drop trigger if exists trg_carreras_updated on public.carreras;
create trigger trg_carreras_updated
  before update on public.carreras
  for each row execute function public.set_updated_at();

alter table public.carreras enable row level security;

drop policy if exists carreras_coach on public.carreras;
create policy carreras_coach on public.carreras
  for all to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

-- 2 · La participación ------------------------------------------------------------

alter table public.athlete_goal_events
  add column if not exists carrera_id uuid references public.carreras(id) on delete cascade;
alter table public.athlete_goal_events
  add column if not exists participa boolean not null default true;
-- Excepción de UN participante a los días de la carrera (null = los de la carrera).
alter table public.athlete_goal_events
  add column if not exists dias_afinamiento smallint check (dias_afinamiento is null or dias_afinamiento between 0 and 42);
alter table public.athlete_goal_events
  add column if not exists dias_transicion smallint check (dias_transicion is null or dias_transicion between 0 and 60);
-- Excepción de UN participante a qué hacen los días de transición (null = lo de la carrera).
alter table public.athlete_goal_events
  add column if not exists tipo_transicion text
  check (tipo_transicion is null or tipo_transicion in ('volumen', 'volumen_e_intensidad'));

comment on column public.athlete_goal_events.carrera_id is
  'La carrera. name/event_date/sport/distance de esta fila son su ESPEJO de lectura (triggers); la fuente es carreras.';
comment on column public.athlete_goal_events.participa is
  'false = el atleta NO va a esta carrera aunque vaya su grupo (baja explícita de una carrera heredada).';

alter table public.athlete_goal_events drop constraint if exists athlete_goal_events_baja_es_de_atleta;
alter table public.athlete_goal_events
  add constraint athlete_goal_events_baja_es_de_atleta check (participa or athlete_id is not null);
alter table public.athlete_goal_events drop constraint if exists athlete_goal_events_baja_sin_plan;
alter table public.athlete_goal_events
  add constraint athlete_goal_events_baja_sin_plan check (participa or periodization_id is null);

create index if not exists athlete_goal_events_carrera on public.athlete_goal_events (carrera_id);

-- El atleta lee las carreras en las que participa él o su grupo.
create or replace function public.fn_mis_carreras()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select e.carrera_id
    from public.athlete_goal_events e
   where e.carrera_id is not null
     and (
       e.athlete_id in (select a.id from public.athletes a where a.user_id = auth.uid())
       or e.group_id in (select public.fn_mis_grupos())
     );
$$;
revoke all on function public.fn_mis_carreras() from public, anon;
grant execute on function public.fn_mis_carreras() to authenticated, service_role;

drop policy if exists carreras_participante_read on public.carreras;
create policy carreras_participante_read on public.carreras
  for select to authenticated
  using (id in (select public.fn_mis_carreras()));

-- 3 · Los datos que ya hay ----------------------------------------------------------

-- Una fecha AAAA-MM-DD que existe, o null (2027-02-30 no tumba la migración).
create or replace function pg_temp.fecha_o_null(p text)
returns date
language plpgsql
stable
as $$
declare
  d date;
begin
  d := p::date;
  return case when to_char(d, 'YYYY-MM-DD') = p then d end;
exception when others then
  return null;
end;
$$;

-- Las líneas «clave: valor» de unas notas → los campos de la carrera, y el
-- texto que queda. Solo para esta migración (pg_temp: muere con la sesión).
create or replace function pg_temp.carrera_de_notas(p_notas text, p_fecha date)
returns jsonb
language plpgsql
stable
as $$
declare
  linea text;
  clave text;
  valor text;
  resto text[] := '{}';
  r jsonb := '{}'::jsonb;
begin
  if p_notas is null then
    return jsonb_build_object('resto', null);
  end if;
  foreach linea in array regexp_split_to_array(p_notas, E'\r?\n') loop
    if position(':' in linea) = 0 then
      resto := resto || linea;
      continue;
    end if;
    clave := lower(btrim(substr(linea, 1, position(':' in linea) - 1)));
    valor := btrim(substr(linea, position(':' in linea) + 1));
    if clave = 'lugar' and valor <> '' and char_length(valor) <= 120 and not r ? 'lugar' then
      r := r || jsonb_build_object('lugar', valor);
    elsif clave = 'fin' and valor ~ '^\d{4}-\d{2}-\d{2}$' and not r ? 'fecha_fin'
          and pg_temp.fecha_o_null(valor) >= p_fecha then
      r := r || jsonb_build_object('fecha_fin', valor);
    elsif clave = 'distancia real' and valor <> '' and char_length(valor) <= 80 and not r ? 'distancia_oficial' then
      r := r || jsonb_build_object('distancia_oficial', valor);
    elsif clave = 'formato' and valor ~* '^por equipos( / relevos)?$' then
      r := r || jsonb_build_object('por_equipos', true);
    elsif clave in ('categorías', 'categorias') and valor <> '' and not r ? 'categorias' then
      r := r || jsonb_build_object('categorias', to_jsonb(
        array(select btrim(c) from unnest(string_to_array(valor, ',')) c where btrim(c) <> '')));
    elsif clave = 'fuente' and valor <> '' and char_length(valor) <= 500 and not r ? 'fuente' then
      r := r || jsonb_build_object('fuente', valor);
    elsif clave in ('enlace', 'web') and valor ~ '^https?://[^[:space:]]+$' and char_length(valor) <= 500
          and not r ? 'enlace' then
      r := r || jsonb_build_object('enlace', valor);
    elsif clave = 'alta' and valor <> '' and char_length(valor) <= 200 and not r ? 'alta_detalle' then
      r := r || jsonb_build_object('alta_detalle', valor);
    else
      resto := resto || linea;
    end if;
  end loop;
  return r || jsonb_build_object('resto', nullif(btrim(array_to_string(resto, E'\n'), E' \n\r\t'), ''));
end;
$$;

create temp table _participaciones on commit drop as
select
  e.id as evento_id,
  coalesce(a.coach_id, g.coach_id) as coach_id,
  coalesce(e.athlete_id, e.group_id) as participante,
  e.name,
  e.event_date,
  e.sport,
  e.distance,
  e.created_by,
  e.created_at,
  pg_temp.carrera_de_notas(e.notes, e.event_date) as n
from public.athlete_goal_events e
left join public.athletes a on a.id = e.athlete_id
left join public.athlete_groups g on g.id = e.group_id
where e.carrera_id is null;

-- Clave de carrera: misma carrera = mismo entrenador, nombre exacto, fecha,
-- deporte, distancia y datos estructurados; `rep` separa las repetidas del
-- MISMO participante (una participación por participante y carrera).
create temp table _claves on commit drop as
select
  p.*,
  (p.n - 'resto') as estructura,
  row_number() over (
    partition by p.coach_id, p.name, p.event_date, p.sport, p.distance, (p.n - 'resto'), p.participante
    order by p.created_at, p.evento_id
  ) as rep
from _participaciones p;

create temp table _carreras_nuevas on commit drop as
select distinct on (coach_id, name, event_date, sport, distance, estructura, rep)
  gen_random_uuid() as carrera_id,
  coach_id, name, event_date, sport, distance, estructura, rep, created_by, created_at
from _claves
order by coach_id, name, event_date, sport, distance, estructura, rep, created_at, evento_id;

insert into public.carreras (
  id, coach_id, nombre, fecha, fecha_fin, lugar, deporte, distancia, distancia_oficial,
  por_equipos, categorias, enlace, fuente, alta, alta_detalle, created_by, created_at
)
select
  c.carrera_id,
  c.coach_id,
  c.name,
  c.event_date,
  (c.estructura ->> 'fecha_fin')::date,
  c.estructura ->> 'lugar',
  c.sport,
  -- Un supersprint entró como 'custom' porque el vocabulario no lo tenía: para
  -- el motor es un sprint (la distancia oficial se conserva y se enseña).
  case
    when c.distance = 'custom' and lower(coalesce(c.estructura ->> 'distancia_oficial', '')) in ('supersprint', 'super sprint')
      then 'sprint'
    else c.distance
  end,
  c.estructura ->> 'distancia_oficial',
  coalesce((c.estructura ->> 'por_equipos')::boolean, false),
  coalesce(array(select jsonb_array_elements_text(c.estructura -> 'categorias')), '{}'),
  c.estructura ->> 'enlace',
  c.estructura ->> 'fuente',
  case when c.estructura ? 'alta_detalle' then 'importacion' else 'migracion' end,
  c.estructura ->> 'alta_detalle',
  c.created_by,
  c.created_at
from _carreras_nuevas c
where c.coach_id is not null;

update public.athlete_goal_events e
   set carrera_id = cn.carrera_id,
       notes = k.n ->> 'resto',
       distance = car.distancia
  from _claves k
  join _carreras_nuevas cn
    on cn.coach_id = k.coach_id
   and cn.name = k.name
   and cn.event_date = k.event_date
   and cn.sport is not distinct from k.sport
   and cn.distance is not distinct from k.distance
   and cn.estructura = k.estructura
   and cn.rep = k.rep
  join public.carreras car on car.id = cn.carrera_id
 where e.id = k.evento_id
   and e.carrera_id is null;

-- Una participación por participante y carrera.
create unique index if not exists athlete_goal_events_carrera_atleta
  on public.athlete_goal_events (carrera_id, athlete_id) where athlete_id is not null;
create unique index if not exists athlete_goal_events_carrera_grupo
  on public.athlete_goal_events (carrera_id, group_id) where group_id is not null;

-- 4 · Los triggers del espejo ---------------------------------------------------------

-- Antes de insertar/actualizar una participación: su carrera y su espejo.
create or replace function public.fn_participacion_antes()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_coach uuid;
  v_otras integer;
  c public.carreras%rowtype;
begin
  if new.athlete_id is not null then
    select a.coach_id into v_coach from public.athletes a where a.id = new.athlete_id;
  else
    select g.coach_id into v_coach from public.athlete_groups g where g.id = new.group_id;
  end if;

  if tg_op = 'INSERT' and new.carrera_id is null then
    -- El alta de siempre (una carrera escrita en la participación): su carrera.
    insert into public.carreras (coach_id, nombre, fecha, deporte, distancia, alta, created_by)
    values (v_coach, new.name, new.event_date, new.sport, new.distance, 'participacion',
            coalesce(new.created_by, auth.uid()))
    returning id into new.carrera_id;
    return new;
  end if;

  if tg_op = 'UPDATE' and new.carrera_id is not distinct from old.carrera_id then
    -- Propagación desde la carrera (fn_carrera_despues): ya trae sus valores.
    if pg_trigger_depth() > 1 then
      return new;
    end if;
    if (new.name, new.event_date, new.sport, new.distance)
       is not distinct from (old.name, old.event_date, old.sport, old.distance) then
      return new;
    end if;
    select count(*) into v_otras
      from public.athlete_goal_events e
     where e.carrera_id = new.carrera_id and e.id <> new.id;
    if v_otras > 0 then
      raise exception 'La carrera «%» la comparten % participantes más: cámbiala en el Calendario de carreras.',
        old.name, v_otras
        using errcode = 'P0001';
    end if;
    update public.carreras
       set nombre = new.name,
           fecha = new.event_date,
           fecha_fin = case when fecha_fin is not null and fecha_fin < new.event_date then null else fecha_fin end,
           deporte = new.sport,
           distancia = new.distance
     where id = new.carrera_id;
    return new;
  end if;

  -- Insertar con carrera, o cambiar de carrera: el espejo se copia de ella.
  select * into c from public.carreras where id = new.carrera_id;
  if not found then
    raise exception 'La carrera % no existe.', new.carrera_id using errcode = '23503';
  end if;
  if c.coach_id is distinct from v_coach then
    raise exception 'Esa carrera no es del calendario de este entrenador.' using errcode = '42501';
  end if;
  new.name := c.nombre;
  new.event_date := c.fecha;
  new.sport := c.deporte;
  new.distance := c.distancia;
  return new;
end;
$$;

drop trigger if exists trg_participacion_antes on public.athlete_goal_events;
create trigger trg_participacion_antes
  before insert or update on public.athlete_goal_events
  for each row execute function public.fn_participacion_antes();

-- Después de cambiar una carrera: su espejo en todas sus participaciones.
create or replace function public.fn_carrera_despues()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  -- Si el cambio viene de una participación (fn_participacion_antes), esa
  -- participación ya lo lleva y es la única: no hay nada que propagar.
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  if (new.nombre, new.fecha, new.deporte, new.distancia)
     is distinct from (old.nombre, old.fecha, old.deporte, old.distancia) then
    update public.athlete_goal_events
       set name = new.nombre, event_date = new.fecha, sport = new.deporte, distance = new.distancia
     where carrera_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_carrera_despues on public.carreras;
create trigger trg_carrera_despues
  after update on public.carreras
  for each row execute function public.fn_carrera_despues();

-- Después de borrar una participación: la carrera nacida de ella se va si se
-- queda sin nadie (la del calendario o importada se queda).
create or replace function public.fn_participacion_borrada()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  -- Sin mirar la profundidad a propósito: al borrar un atleta (cascada) su
  -- carrera suelta también tiene que irse. Si la que se borra es la carrera
  -- (cascada desde carreras), ya no existe y esto no hace nada.
  if old.carrera_id is null then
    return null;
  end if;
  delete from public.carreras c
   where c.id = old.carrera_id
     and c.alta in ('participacion', 'migracion')
     and not exists (select 1 from public.athlete_goal_events e where e.carrera_id = c.id);
  return null;
end;
$$;

drop trigger if exists trg_participacion_borrada on public.athlete_goal_events;
create trigger trg_participacion_borrada
  after delete on public.athlete_goal_events
  for each row execute function public.fn_participacion_borrada();

-- La baja de una carrera heredada es cosa del entrenador: el atleta no la
-- quita ni la cambia desde su app.
create or replace function public.fn_participacion_baja_protegida()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  -- Solo se frena a quien ES ese atleta: el entrenador, las cascadas (borrar
  -- el atleta o la carrera) y service_role pasan.
  if old.participa = false
     and auth.uid() is not null
     and exists (
       select 1 from public.athletes a where a.id = old.athlete_id and a.user_id = auth.uid()
     ) then
    raise exception 'Esa baja de carrera la gestiona tu entrenador.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists trg_participacion_baja_protegida on public.athlete_goal_events;
create trigger trg_participacion_baja_protegida
  before update or delete on public.athlete_goal_events
  for each row execute function public.fn_participacion_baja_protegida();

-- Toda participación tiene su carrera (el trigger la pone en el alta).
alter table public.athlete_goal_events alter column carrera_id set not null;

-- `objetivos_propios` queda sin uso (ver la cabecera); se dice en la columna.
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'athlete_group_members' and column_name = 'objetivos_propios'
  ) then
    comment on column public.athlete_group_members.objetivos_propios is
      'SIN USO desde 14-oct-2026: las carreras del grupo se cambian una a una (va / no va, prioridad propia) en athlete_goal_events. Se borra con la migración que retire el espejo de la participación.';
  end if;
end $$;

-- 5 · Huecos del plan del grupo «solo para los que van a X» -----------------------------

do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'group_plan_slots') then
    alter table public.group_plan_slots
      add column if not exists carrera_id uuid references public.carreras(id) on delete restrict;
    create index if not exists group_plan_slots_carrera_idx
      on public.group_plan_slots (carrera_id) where carrera_id is not null;
    comment on column public.group_plan_slots.carrera_id is
      'null = para todo el grupo; si no, solo para los miembros que van a esa carrera (lib/grupos/aplicar-plan.ts).';
  end if;
end $$;

commit;
