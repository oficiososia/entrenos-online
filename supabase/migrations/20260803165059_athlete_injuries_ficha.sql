-- FICHA DEPORTIVA AMPLIADA — F0 (captura). Origen y diseño:
-- docs/specs/ficha-deportiva-adaptador/spec.md §2 y §5.
--
-- El coach preguntó si la planificación revisa "los históricos del atleta" y
-- pidió "generar algo más en el perfil para saber más cosas de él, como
-- lesiones, y ser capaces de adaptar con IA estas planificaciones". Hoy el
-- motor lee días disponibles, niveles N, umbrales, CTL y horas objetivo — y
-- para de contar: LESIONES, MATERIAL/ENTORNO y EXPERIENCIA POR DISCIPLINA no
-- existen como dato en ningún sitio (verificado contra docs/bd/
-- DATABASE_SCHEMA.md). Esta migración crea las tres piezas.
--
-- POR QUÉ UNA TABLA + DOS COLUMNAS Y NO UN ÚNICO JSONB (spec §2.1):
--   · Lesiones → TABLA. Una lesión tiene CICLO DE VIDA (activa →
--     recuperandose → historica) e IDENTIDAD ESTABLE: la trazabilidad de los
--     avisos ("sin series de carrera POR: lesión rodilla activa") referencia
--     una lesión CONCRETA, y el Adaptador (F2) se dispara "al marcar lesión".
--     Nada de eso funciona con elementos anónimos de un array JSONB. Además
--     habilita la query barata de roster ("¿quién tiene lesión activa?").
--   · Material/entorno → JSONB en `athletes`. Es 1:1 con el atleta, pocas
--     claves, baja rotación y SIEMPRE se lee entero. Tres tablas nuevas con
--     tres juegos de policies para datos que nunca se consultan por separado
--     sería fricción sin retorno.
--   · Experiencia por disciplina → COLUMNA en `athlete_discipline_levels`.
--     Esa tabla YA tiene exactamente la PK correcta (atleta × disciplina);
--     crear otra sería duplicar la clave.
--
-- ALCANCE F0: capturar y AVISAR. El motor determinista NO cambia todavía
-- (eso es F1: filtros duros en reparto/scheduler/selector). Por eso aquí solo
-- nacen los datos + su vocabulario; los avisos que emite el motor en F0 son
-- honestos sobre lo que NO impone (código `restriccion_solo_aviso`).

-- ---------------------------------------------------------------------------
-- 1) Vocabulario de restricciones — validador IMMUTABLE para el CHECK
-- ---------------------------------------------------------------------------
-- El error que este vocabulario evita: capturar "no puede correr" como texto
-- libre y que NINGÚN código lo entienda. Cada restricción es un código de una
-- lista CERRADA v1 (spec §2.4), con primitivas parametrizables (separador
-- `:`) y efecto declarado. La UI del coach muestra etiquetas humanas y ofrece
-- ALIAS ("Sin series de carrera"); los alias COMPILAN a primitivas antes de
-- llegar aquí — a la BD solo bajan primitivas.
--
--   PRIMITIVAS DURAS (el motor podrá imponerlas en F1 con columnas que YA
--   existen):
--     sin:<disc>                    disciplina prohibida
--     tope_zona:<disc>:<Zx>         nada por encima de Zx en esa disciplina
--     tope_duracion:<disc>:<min>    ninguna sesión más larga de N minutos
--     tope_bloque:<disc>:<min>      ningún esfuerzo CONTINUO mayor de N min
--     sin_fuerza                    sin sesiones de gimnasio
--   SOLO-AVISO (el catálogo aún no tiene el dato para imponerlas):
--     sin_cuestas | solo_rodillo | evitar:<texto>
--
-- DECISIÓN sobre el CHECK (la spec §2.2 la dejaba abierta a esta migración):
-- se valida PERTENENCIA al vocabulario, no solo formato. Un CHECK sobre los
-- elementos de un `text[]` no se puede escribir en línea (`unnest` es
-- set-returning y `array_to_string` es STABLE, y Postgres rechaza ambos en
-- una restricción), así que hace falta una función IMMUTABLE que reciba el
-- array entero. Coste asumido: ampliar el vocabulario exige un
-- `create or replace` de esta función (una migración de una línea, sin
-- reescritura de tabla). Beneficio: un código inventado por un cliente que no
-- pase por el zod de `lib/athletes/injuries.ts` no entra en la BD.
--
-- La fuente de verdad DEL PRODUCTO es el zod (mensajes en español, alias,
-- etiquetas); esto es la defensa en profundidad de la BD. Los dos deben decir
-- lo mismo: si tocas uno, toca el otro (test `injuries.test.ts` fija el
-- vocabulario esperado).

create or replace function public.fn_injury_restriction_code_valid(p_code text)
returns boolean
language sql
immutable
strict
parallel safe
as $$
  select p_code ~ ('^(' ||
    'sin:(natacion|ciclismo|carrera)' ||
    '|tope_zona:(natacion|ciclismo|carrera):Z[1-8]' ||
    '|tope_duracion:(natacion|ciclismo|carrera):[1-9][0-9]{0,3}' ||
    '|tope_bloque:(natacion|ciclismo|carrera):[1-9][0-9]{0,3}' ||
    '|sin_fuerza' ||
    '|sin_cuestas' ||
    '|solo_rodillo' ||
    '|evitar:[^\n\r]{1,80}' ||
    ')$');
$$;

comment on function public.fn_injury_restriction_code_valid(text) is
  'true si el codigo pertenece al vocabulario CERRADO v1 de restricciones (spec ficha-deportiva-adaptador §2.4): sin:<disc> | tope_zona:<disc>:<Zx> | tope_duracion:<disc>:<min> | tope_bloque:<disc>:<min> | sin_fuerza | sin_cuestas | solo_rodillo | evitar:<texto>. Espejo del zod de lib/athletes/injuries.ts.';

create or replace function public.fn_injury_restrictions_valid(p_codes text[])
returns boolean
language sql
immutable
parallel safe
as $$
  -- NULL o array vacío = válido (sin restricciones). `bool_and` sobre cero
  -- filas devuelve NULL, de ahí el coalesce exterior. El coalesce INTERIOR
  -- convierte en `false` el NULL que devolvería el validador STRICT ante un
  -- elemento NULL del array — `bool_and` ignora los NULL, así que sin él un
  -- `{null}` colaría.
  select coalesce(
    bool_and(coalesce(public.fn_injury_restriction_code_valid(c), false)),
    true
  )
  from unnest(coalesce(p_codes, '{}'::text[])) as c;
$$;

comment on function public.fn_injury_restrictions_valid(text[]) is
  'true si TODOS los codigos del array pertenecen al vocabulario v1 (ver fn_injury_restriction_code_valid). IMMUTABLE para poder usarse en el CHECK de athlete_injuries.restrictions — unnest/array_to_string no son usables en linea dentro de una restriccion.';

-- SIN `revoke ... from public` a propósito, al revés que los helpers de RLS
-- (20260720120000). Aquellos son SECURITY DEFINER y leen `athletes`: ahí el
-- permiso ES la frontera. Estos dos son puros e IMMUTABLE (reciben texto,
-- devuelven bool, no tocan ninguna tabla) y —lo que decide— se evalúan DENTRO
-- de un CHECK: Postgres comprueba el privilegio EXECUTE del usuario que hace
-- el INSERT, así que quitarle el grant por defecto a PUBLIC convertiría
-- cualquier alta de lesión en un "permission denied for function".

-- ---------------------------------------------------------------------------
-- 2) athlete_injuries — lesiones con ciclo de vida y restricciones mapeables
-- ---------------------------------------------------------------------------

create table if not exists public.athlete_injuries (
  id            uuid primary key default gen_random_uuid(),
  athlete_id    uuid not null references public.athletes(id) on delete cascade,
  -- Zona corporal: vocabulario CERRADO v1 (espejo exacto del zod). Cerrado a
  -- propósito: es lo que permite agrupar el histórico ("gemelo ×2 en 2 años")
  -- y modular la prudencia del Adaptador. `otra` es la válvula de escape, y
  -- el matiz va en `title`/`notes`.
  body_zone     text not null check (body_zone in (
                  'rodilla','tobillo','pie_fascia','gemelo_soleo','isquios',
                  'cuadriceps','aductor','cadera','espalda_lumbar','cuello',
                  'hombro','codo','muneca','costillas','otra')),
  side          text check (side is null or side in ('izq','der','bilateral')),
  status        text not null default 'activa'
                  check (status in ('activa','recuperandose','historica')),
  severity      text check (severity is null or severity in ('leve','moderada','grave')),
  title         text check (title is null or char_length(title) <= 120),
  notes         text check (notes is null or char_length(notes) <= 2000),
  restrictions  text[] not null default '{}'
                  constraint athlete_injuries_restrictions_vocab_chk
                  check (public.fn_injury_restrictions_valid(restrictions)),
  started_on    date,
  resolved_on   date,
  -- Quién creó la fila. En F0 SOLO escribe el coach (no hay policy de INSERT
  -- para el atleta); `athlete` queda reservado para la RPC estrecha de
  -- auto-reporte que decide la fase de comunicación coach↔atleta (D1).
  source        text not null default 'coach' check (source in ('coach','athlete')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- Coherencia del ciclo de vida: una lesión histórica tiene fecha de
  -- resolución, y una que sigue viva no la tiene. Sin esto, el histórico se
  -- llena de lesiones "curadas el día que las marqué" o de activas con fecha
  -- de alta médica, y el Adaptador (F2) lee ruido.
  constraint athlete_injuries_resolved_chk
    check ((status = 'historica') = (resolved_on is not null)),
  -- El alta nunca puede ser posterior a la resolución.
  constraint athlete_injuries_dates_chk
    check (started_on is null or resolved_on is null or started_on <= resolved_on)
);

-- Índice PARCIAL: la query caliente es "¿qué lesiones EN VIGOR tiene este
-- atleta?" — la hace la ficha, el chip de lesión activa del roster y (en F1)
-- el loader del motor. Cubre activa Y recuperandose porque las dos afectan al
-- plan: la primera prohíbe, la segunda recuerda.
create index if not exists athlete_injuries_athlete_vigentes_idx
  on public.athlete_injuries (athlete_id)
  where status in ('activa', 'recuperandose');

-- Lectura del histórico completo de un atleta (ficha, y contexto del
-- Adaptador: "historial de gemelo ×2 en 2 años" modula su prudencia).
create index if not exists athlete_injuries_athlete_idx
  on public.athlete_injuries (athlete_id, started_on desc);

drop trigger if exists trg_athlete_injuries_updated on public.athlete_injuries;
create trigger trg_athlete_injuries_updated
  before update on public.athlete_injuries
  for each row execute function public.set_updated_at();

comment on table public.athlete_injuries is
  'Lesiones del atleta con CICLO DE VIDA (activa -> recuperandose -> historica) y RESTRICCIONES mapeables a filtros del motor. Tabla y no JSONB porque la trazabilidad de los avisos referencia una lesion CONCRETA y el Adaptador (F2) se dispara al marcar lesion (spec ficha-deportiva-adaptador §2.1). En F0 solo la escribe el coach; el motor todavia no impone nada (solo avisa).';

comment on column public.athlete_injuries.id is
  'PK de la lesion. Es la identidad estable que citan los avisos de plan_warnings y el snapshot del Adaptador.';
comment on column public.athlete_injuries.athlete_id is
  'Atleta afectado (FK athletes, cascade: borrar el atleta se lleva sus lesiones).';
comment on column public.athlete_injuries.body_zone is
  'Zona corporal, vocabulario cerrado v1: rodilla|tobillo|pie_fascia|gemelo_soleo|isquios|cuadriceps|aductor|cadera|espalda_lumbar|cuello|hombro|codo|muneca|costillas|otra. Cerrado para poder agrupar el historico por zona.';
comment on column public.athlete_injuries.side is
  'izq | der | bilateral. NULL = no aplica (p.ej. espalda_lumbar).';
comment on column public.athlete_injuries.status is
  'activa = restricciones EN VIGOR (filtros duros en F1 + avisos). recuperandose = degradadas a AVISO (el coach reintroduce carga; el motor recuerda, no prohibe). historica = sin efecto en el motor, queda como memoria del atleta.';
comment on column public.athlete_injuries.severity is
  'leve | moderada | grave. Informativo (contexto del coach y del Adaptador); NO modula por si solo ningun filtro — quien manda es restrictions.';
comment on column public.athlete_injuries.title is
  'Como lo dice el coach ("Tendinopatia rotuliana"). Max 120 chars. Aparece en el mensaje del aviso para que el coach reconozca la lesion.';
comment on column public.athlete_injuries.notes is
  'Contexto libre (diagnostico, fisio, sensaciones). Max 2000 chars. Viaja al Adaptador (F2) como contexto, nunca como filtro.';
comment on column public.athlete_injuries.restrictions is
  'Codigos del vocabulario CERRADO v1 (ver fn_injury_restriction_code_valid): sin:<disc> | tope_zona:<disc>:<Zx> | tope_duracion:<disc>:<min> | tope_bloque:<disc>:<min> | sin_fuerza | sin_cuestas | solo_rodillo | evitar:<texto>. Los ALIAS del coach ("Sin series de carrera") se compilan a primitivas en lib/athletes/injuries.ts ANTES de guardar: aqui solo bajan primitivas. {} = lesion registrada sin efecto sobre el plan.';
comment on column public.athlete_injuries.started_on is
  'Fecha de inicio de la lesion (la que dice el coach o el atleta). NULL = desconocida.';
comment on column public.athlete_injuries.resolved_on is
  'Fecha de alta. Obligatoria si y solo si status = historica (CHECK athlete_injuries_resolved_chk).';
comment on column public.athlete_injuries.source is
  'coach | athlete. Quien creo la fila. En F0 siempre coach: no hay policy de INSERT para el atleta. athlete queda reservado para la RPC estrecha de auto-reporte de la fase de comunicacion (decision D1 de la spec) — el MAPEO a restricciones sera SIEMPRE del coach, porque las restricciones recortan el plan.';
comment on column public.athlete_injuries.created_at is
  'Alta del registro.';
comment on column public.athlete_injuries.updated_at is
  'Ultima edicion (trigger set_updated_at).';

-- ---------------------------------------------------------------------------
-- 3) RLS de athlete_injuries — coach ALL, atleta SELECT de las suyas
-- ---------------------------------------------------------------------------
-- Se reusan los helpers SECURITY DEFINER de ámbito atleta que ya existen
-- (`fn_athlete_managed_by_coach` / `fn_athlete_is_self`,
-- 20260720120000_athlete_threshold_proposals.sql), creados exactamente para
-- esto: un `exists (select 1 from athletes ...)` escrito EN LÍNEA dentro de
-- una policy reevalúa la RLS de `athletes` en cascada, que es lo que provocó
-- los timeouts 57014 (20260718120000, 20260719100000). Dentro del SECURITY
-- DEFINER el EXISTS salta la RLS y se evalúa una sola vez.
--
-- El atleta LEE las suyas a propósito (transparencia): su app puede mostrarle
-- por qué su plan no lleva series. NO escribe (spec §2.2): una lesión mal
-- marcada RECORTA el plan, así que el mapeo a restricciones es del coach.

alter table public.athlete_injuries enable row level security;

drop policy if exists athlete_injuries_coach_all on public.athlete_injuries;
create policy athlete_injuries_coach_all on public.athlete_injuries
  for all to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id))
  with check (public.fn_athlete_managed_by_coach(athlete_id));

drop policy if exists athlete_injuries_athlete_read on public.athlete_injuries;
create policy athlete_injuries_athlete_read on public.athlete_injuries
  for select to authenticated
  using (public.fn_athlete_is_self(athlete_id));

-- Supabase concede por defecto todos los privilegios sobre las tablas nuevas
-- de `public` a anon y authenticated: se estrecha explícitamente (mismo
-- criterio que athlete_threshold_proposals). Sin GRANT de escritura para
-- anon; `authenticated` conserva el CRUD, acotado por las policies de arriba.
revoke all on public.athlete_injuries from anon;
grant select, insert, update, delete on public.athlete_injuries to authenticated;

-- ---------------------------------------------------------------------------
-- 4) athletes.equipment_profile — material y entorno (1:1, JSONB)
-- ---------------------------------------------------------------------------
-- NULLABLE a propósito (no `default '{}'`): distingue "el coach no ha
-- declarado nada" de "declaró un perfil vacío", y mantiene la semántica de
-- `lib/athletes/field-actions.ts`, donde `null` LIMPIA el campo.
-- Esquema de claves documentado en docs/bd/JSONB_SCHEMAS.md y validado con
-- zod en lib/athletes/injuries.ts (todas opcionales).

alter table public.athletes
  add column if not exists equipment_profile jsonb;

comment on column public.athletes.equipment_profile is
  'Material y entorno del atleta (1:1, todas las claves opcionales): rodillo, bici_exterior, potenciometro, pulsometro, cinta (bool); pool_days int[] (1=lunes..7=domingo ISO, dias con acceso a piscina; ausente = todos); pool_length_m (25|33|50, enlaza con el redondeo a piscina del generador de nado); entorno_cuestas (bool, false = vive en llano); gym_dias int[] (afina includes_gym, que se mantiene como flag). NULL = sin declarar. pool_days y pool_length_m son los dos con efecto MECANICO (F1); el resto es contexto para el Adaptador y los copilotos. Validado con zod en lib/athletes/injuries.ts; editable por el coach por el camino de editable-fields.ts (audit en athlete_field_history).';

-- ---------------------------------------------------------------------------
-- 5) athlete_discipline_levels.years_experience — experiencia POR disciplina
-- ---------------------------------------------------------------------------
-- `athletes.years_training` ya existe pero es GLOBAL: no distingue al
-- triatleta que lleva 12 años nadando y 2 corriendo, que es justo la
-- diferencia que el Adaptador necesita para calibrar prudencia y progresión.
-- La columna vive aquí porque esta tabla ya tiene la PK exacta
-- (athlete_id, discipline_id).

alter table public.athlete_discipline_levels
  add column if not exists years_experience smallint
  check (years_experience is null or (years_experience >= 0 and years_experience <= 80));

comment on column public.athlete_discipline_levels.years_experience is
  'Anos de experiencia del atleta EN ESA disciplina (0-80). Complementa athletes.years_training, que es global y no distingue al triatleta con 12 anos de natacion y 2 de carrera. NULL = sin declarar. Contexto para el Adaptador (F2) y los copilotos; no entra en ningun calculo determinista.';
