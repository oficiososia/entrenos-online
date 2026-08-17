-- CATÁLOGO DE FUERZA v2 — el EJERCICIO entra en el modelo.
-- Origen y diseño: docs/specs/gym-fuerza/spec-v2-catalogo.md.
--
-- EL HUECO QUE CIERRA (verificado en esta misma BD el 2026-08-07 antes de
-- escribir la migración, no supuesto):
--   · `workout_blocks` con discipline_id = 4 (gimnasio) → 0 filas.
--   · `workouts` de gimnasio → 0 filas.
--   · 149 `workout_assignments` de fuerza, con exactamente 3 textos DISTINTOS
--     entre las 149 — los tres peldaños de `strengthDoseForStep`. 124 de ellas
--     son `4 x 5 (10) ~80% 1RM. R:2m30`.
-- Es decir: NO había ni un nombre de ejercicio en toda la base de datos. El
-- atleta abría su calendario y veía una tarjeta titulada "Entreno" cuyo cuerpo
-- entero era `4 x 5 (10) ~80% 1RM. R:2m30` (el fallback de
-- entrenos-atleta/lib/athlete/queries.ts:282, que sin disciplina no sabe ni
-- que es fuerza).
--
-- El coach pidió vídeos de los ejercicios. El bloqueo real resultó estar antes:
-- no existía el ejercicio al que colgarle el vídeo.
--
-- POR QUÉ DOS TABLAS Y NO UN JSONB EN `workout_assignments`:
--   · El CATÁLOGO (`strength_exercises`) es vocabulario COMPARTIDO por todos
--     los planes y atletas, con identidad estable: el copiloto lo cita, la UI
--     lo busca, y mañana cuelga de él la URL del vídeo. Un JSONB por asignación
--     duplicaría el nombre de la sentadilla en cada una de las 149 filas y
--     haría imposible "cámbiame el aviso de ejecución del peso muerto".
--   · Los ÍTEMS (`strength_session_items`) son 1..n por asignación y se leen
--     SIEMPRE juntos y en orden. Van en tabla porque el coach los edita línea a
--     línea desde la UI y el atleta marca ejecución por línea (futuro), no
--     porque haga falta consultarlos sueltos.
--
-- POR QUÉ NO ENTRA EN `workouts.structure`: `lib/workouts/structure.ts` modela
-- RESISTENCIA (`distance_m`, `duration_s`, `target` de zona, `stroke`,
-- `send_off_s`). Una serie de fuerza es series × reps × %1RM × descanso: no
-- cabe sin deformar el tipo que usan las tres disciplinas. Ya lo anticipaba
-- gym-fuerza/spec.md §6 ("tabla nueva, distinta del modelo de zonas").
--
-- COMPATIBILIDAD: `workout_assignments.custom_description` se sigue escribiendo
-- igual. Es el resumen de la sesión y lo que `isStrengthDoseTitle` usa para la
-- idempotencia de `assignStrengthSessions`. Los ítems son un detalle AÑADIDO:
-- las 149 asignaciones que ya existen siguen siendo válidas y se pueden
-- rellenar después sin migrar nada.

-- ---------------------------------------------------------------------------
-- 1) El catálogo de ejercicios
-- ---------------------------------------------------------------------------
-- FUENTE DE VERDAD: `lib/strength/catalog.ts`. El seed de §2 se GENERA desde
-- ese fichero. Si cambia el catálogo en TS, hay que regenerar el seed — el test
-- `catalog.test.ts` falla si cambian los codes, que es el aviso.
--
-- El catálogo NO sale de un dataset externo. Se deriva de
-- docs/metodologias/fuerza-resistencia.md (la doctrina del entrenador, ya
-- ingestada al RAG): tren inferior primero porque sirve a bici y carrera,
-- pliometría para la economía de carrera, core transversal, y seco de natación
-- en prioridad menor porque "en fondo la fuerza en seco aislada tiene evidencia
-- más débil".

create table if not exists public.strength_exercises (
  id          bigint generated always as identity primary key,

  -- Identificador estable. Es la clave del seed y lo que referencian los ítems
  -- por nombre legible en logs/depuración. NO renombrar: rompería el upsert.
  code        text not null unique,
  name        text not null,

  -- PATRÓN de movimiento. Es el eje por el que se COMPONE una sesión: se coge
  -- un ejercicio por patrón, no varios del mismo (dos sentadillas en la misma
  -- sesión es volumen redundante, no estímulo distinto).
  pattern     text not null check (pattern in (
                'rodilla_dominante','cadera_dominante','tobillo','pliometria',
                'empuje','traccion','core','natacion_seco')),

  -- 1 = núcleo (lo que la doctrina nombra explícitamente) · 2 = complemento
  -- habitual · 3 = accesorio. Decisión del entrenador (2026-08-07): catálogo
  -- AMPLIO, prescripción ESTRECHA — el motor tira de P1/P2 y los P3 quedan
  -- disponibles para edición manual y para atletas con limitaciones.
  priority    smallint not null check (priority between 1 and 3),

  -- Vocabulario GRUESO a propósito: es el que habrá que espejar en la ficha del
  -- atleta, donde hoy `EQUIPMENT_FLAGS` (lib/athletes/injuries.ts:183-194) no
  -- tiene NINGÚN material de gimnasio. Sin saber si el atleta tiene barra o
  -- solo mancuernas, el motor no puede elegir entre sentadilla trasera y goblet.
  equipment   text not null check (equipment in (
                'ninguno','barra','mancuernas','maquina','polea','gomas',
                'cajon','comba','barra_fija','rueda')),

  -- RÉGIMEN de prescripción. La decisión de modelo más importante de la
  -- migración: dentro de una sesión la sentadilla va al 85% y la plancha no va
  -- a ningún %. Forzar un %1RM en todo obligaría a MENTIR en los accesorios.
  --   carga     → series × reps × %1RM × descanso. El único con pct_1rm.
  --   reps      → series × reps con peso corporal, sin carga externa medible.
  --   tiempo    → series × segundos (isométricos).
  --   contactos → pliometría: series × saltos, por altura e intención.
  regimen     text not null check (regimen in ('carga','reps','tiempo','contactos')),

  -- Fases de fuerza en las que el ejercicio tiene sentido. Un ejercicio ausente
  -- de una fase NO se prescribe en ella: p.ej. el peso muerto no entra en
  -- conversión (esa carga excéntrica no se convierte a potencia sin coste de
  -- fatiga). Array y no tabla puente: son 4 valores de una lista cerrada que
  -- SIEMPRE se leen enteros con el ejercicio.
  phases      text[] not null check (
                array_length(phases, 1) >= 1
                and phases <@ array['aa','mxs','conversion','mantenimiento']::text[]),

  -- Aviso de ejecución del entrenador. Solo cuando aporta algo.
  note        text,

  -- EL HUECO DEL VÍDEO, deliberadamente vacío (spec-v2-catalogo.md §6).
  -- Decisión del entrenador (2026-08-07): sin media en esta fase. Los GIFs de
  -- github.com/hasaneyldrm/exercises-dataset son © Gym Visual y su LICENSE dice
  -- que clonar el repo no concede licencia sobre el media — no son
  -- redistribuibles en un producto comercial. Cuando haya media (licencia
  -- propia, o vídeos grabados por el entrenador) se rellenan 39 filas y la UI
  -- ya la está leyendo.
  media_url   text,

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.strength_exercises is
  'Catalogo de ejercicios de fuerza para triatlon. Fuente de verdad: lib/strength/catalog.ts (el seed se genera desde ahi). Derivado de docs/metodologias/fuerza-resistencia.md, no de un dataset externo.';
comment on column public.strength_exercises.regimen is
  'carga | reps | tiempo | contactos. SOLO `carga` admite pct_1rm en los items: "sin %" y "0%" no son lo mismo para un entrenador.';
comment on column public.strength_exercises.media_url is
  'Vacio a proposito (decision 2026-08-07). Los GIFs de Gym Visual no son redistribuibles; el hueco queda listo para media propia o licenciada.';

create index if not exists strength_exercises_pattern_idx on public.strength_exercises (pattern);
create index if not exists strength_exercises_priority_idx on public.strength_exercises (priority);

-- ---------------------------------------------------------------------------
-- 2) Seed — 39 ejercicios (9 P1, 15 P2, 15 P3)
-- ---------------------------------------------------------------------------
-- GENERADO desde lib/strength/catalog.ts. Idempotente: `on conflict (code)`
-- actualiza en vez de duplicar, para que reaplicar la migración o cambiar un
-- aviso de ejecución no cree filas fantasma.

insert into public.strength_exercises (code, name, pattern, priority, equipment, regimen, phases, note)
values
  ('sentadilla_trasera', 'Sentadilla trasera', 'rodilla_dominante', 1, 'barra', 'carga', array['aa','mxs','conversion','mantenimiento']::text[], 'El movimiento principal del plan. Profundidad hasta paralelo o algo mas, sin perder la curva lumbar.'),
  ('prensa_piernas', 'Prensa de piernas', 'rodilla_dominante', 1, 'maquina', 'carga', array['aa','mxs','conversion','mantenimiento']::text[], 'Alternativa a la sentadilla cuando no hay barra o hay historial lumbar.'),
  ('sentadilla_goblet', 'Sentadilla goblet', 'rodilla_dominante', 2, 'mancuernas', 'carga', array['aa']::text[], 'Ensena el patron antes de cargarlo. Solo adaptacion anatomica.'),
  ('sentadilla_frontal', 'Sentadilla frontal', 'rodilla_dominante', 2, 'barra', 'carga', array['aa','mxs','conversion','mantenimiento']::text[], null),
  ('sentadilla_bulgara', 'Sentadilla bulgara', 'rodilla_dominante', 2, 'mancuernas', 'carga', array['aa','mxs','conversion','mantenimiento']::text[], 'Unilateral: corrige asimetrias que la sentadilla bilateral esconde.'),
  ('zancada_caminando', 'Zancada caminando', 'rodilla_dominante', 2, 'mancuernas', 'carga', array['aa','conversion']::text[], null),
  ('step_up_cajon', 'Step-up al cajon', 'rodilla_dominante', 3, 'mancuernas', 'carga', array['aa','conversion']::text[], null),
  ('peso_muerto', 'Peso muerto', 'cadera_dominante', 1, 'barra', 'carga', array['aa','mxs','mantenimiento']::text[], 'Fuera de conversion: la carga excentrica no se convierte a potencia sin coste de fatiga.'),
  ('peso_muerto_rumano', 'Peso muerto rumano', 'cadera_dominante', 1, 'barra', 'carga', array['aa','mxs','mantenimiento']::text[], 'Recorrido corto, tension en isquios. El mas rentable de la cadena posterior para el corredor.'),
  ('hip_thrust', 'Hip thrust', 'cadera_dominante', 1, 'barra', 'carga', array['aa','mxs','conversion','mantenimiento']::text[], 'Extension de cadera con poca carga lumbar: entra bien en semanas de mucho volumen aerobico.'),
  ('peso_muerto_una_pierna', 'Peso muerto a una pierna', 'cadera_dominante', 2, 'mancuernas', 'carga', array['aa','mxs','mantenimiento']::text[], null),
  ('puente_gluteo', 'Puente de gluteo', 'cadera_dominante', 3, 'ninguno', 'reps', array['aa']::text[], null),
  ('curl_femoral_nordico', 'Curl femoral nordico', 'cadera_dominante', 3, 'ninguno', 'reps', array['aa','mxs','mantenimiento']::text[], 'Excentrico puro de isquios. Muy exigente: empezar con recorrido asistido.'),
  ('elevacion_talones_pie', 'Elevacion de talones de pie', 'tobillo', 2, 'barra', 'carga', array['aa','mxs','conversion','mantenimiento']::text[], 'Gemelo con rodilla extendida. Recorrido completo, pausa abajo.'),
  ('elevacion_talones_sentado', 'Elevacion de talones sentado', 'tobillo', 3, 'maquina', 'carga', array['aa','mxs']::text[], 'Con rodilla flexionada entra el soleo, que es el que sostiene la zancada de fondo.'),
  ('elevacion_talones_una_pierna', 'Elevacion de talones a una pierna', 'tobillo', 3, 'mancuernas', 'carga', array['aa']::text[], null),
  ('salto_cajon', 'Salto al cajon', 'pliometria', 1, 'cajon', 'contactos', array['aa','conversion','mantenimiento']::text[], 'Subir saltando y BAJAR andando: la caida es la que acumula dano excentrico.'),
  ('cmj', 'Salto con contramovimiento (CMJ)', 'pliometria', 1, 'ninguno', 'contactos', array['aa','conversion','mantenimiento']::text[], 'Sin material. Maxima intencion en cada salto; si baja la altura, se corta la serie.'),
  ('multisaltos_horizontales', 'Multisaltos horizontales', 'pliometria', 2, 'ninguno', 'contactos', array['conversion']::text[], null),
  ('drop_jump', 'Drop jump', 'pliometria', 2, 'cajon', 'contactos', array['conversion']::text[], 'Solo con base pliometrica previa. Contacto con el suelo lo mas corto posible.'),
  ('salto_comba', 'Salto a la comba', 'pliometria', 2, 'comba', 'contactos', array['aa','conversion']::text[], 'La entrada mas barata a la pliometria: rigidez de tobillo con carga baja.'),
  ('skipping_alto', 'Skipping alto', 'pliometria', 3, 'ninguno', 'contactos', array['aa','conversion']::text[], null),
  ('press_banca', 'Press banca', 'empuje', 2, 'barra', 'carga', array['aa','mxs','conversion','mantenimiento']::text[], null),
  ('press_militar', 'Press militar', 'empuje', 2, 'barra', 'carga', array['aa','mxs','mantenimiento']::text[], null),
  ('flexiones', 'Flexiones', 'empuje', 3, 'ninguno', 'reps', array['aa']::text[], null),
  ('press_mancuernas', 'Press con mancuernas', 'empuje', 3, 'mancuernas', 'carga', array['aa','mxs']::text[], null),
  ('dominada', 'Dominada', 'traccion', 2, 'barra_fija', 'reps', array['aa','mxs','mantenimiento']::text[], 'En fuerza maxima y mantenimiento se LASTRA; ahi el %1RM se calcula sobre peso corporal + lastre.'),
  ('remo_barra', 'Remo con barra', 'traccion', 2, 'barra', 'carga', array['aa','mxs','mantenimiento']::text[], null),
  ('remo_mancuerna', 'Remo con mancuerna', 'traccion', 3, 'mancuernas', 'carga', array['aa','mxs']::text[], null),
  ('jalon_pecho', 'Jalon al pecho', 'traccion', 3, 'polea', 'carga', array['aa','mxs']::text[], null),
  ('plancha_frontal', 'Plancha frontal', 'core', 1, 'ninguno', 'tiempo', array['aa','mxs','mantenimiento']::text[], 'Antiextension. Gluteo apretado; si la lumbar cede, se corta la serie.'),
  ('plancha_lateral', 'Plancha lateral', 'core', 1, 'ninguno', 'tiempo', array['aa','mxs','mantenimiento']::text[], 'Antiflexion lateral. La que sostiene la pelvis en la zancada.'),
  ('pallof_press', 'Pallof press', 'core', 2, 'polea', 'tiempo', array['aa','mxs','mantenimiento']::text[], 'Antirrotacion. Con goma si no hay polea.'),
  ('dead_bug', 'Dead bug', 'core', 2, 'ninguno', 'reps', array['aa']::text[], null),
  ('rueda_abdominal', 'Rueda abdominal', 'core', 3, 'rueda', 'reps', array['aa','mxs']::text[], null),
  ('bird_dog', 'Bird dog', 'core', 3, 'ninguno', 'reps', array['aa']::text[], null),
  ('tiron_gomas_nado', 'Tiron con gomas (nado)', 'natacion_seco', 3, 'gomas', 'reps', array['aa','conversion']::text[], 'Imita la fase propulsiva. Codo alto, sin dejar caer el hombro.'),
  ('pull_over_mancuerna', 'Pull-over con mancuerna', 'natacion_seco', 3, 'mancuernas', 'carga', array['aa']::text[], null),
  ('rotacion_externa_hombro', 'Rotacion externa de hombro', 'natacion_seco', 3, 'gomas', 'reps', array['aa']::text[], 'Preventivo de manguito rotador. Carga minima, control maximo.')
on conflict (code) do update set
  name       = excluded.name,
  pattern    = excluded.pattern,
  priority   = excluded.priority,
  equipment  = excluded.equipment,
  regimen    = excluded.regimen,
  phases     = excluded.phases,
  note       = excluded.note,
  updated_at = now();

-- ---------------------------------------------------------------------------
-- 3) Los ítems prescritos de una sesión de fuerza
-- ---------------------------------------------------------------------------
-- Cuelgan de `workout_assignments`, que es donde YA vive la fuerza. No hace
-- falta tocar `workouts` ni la rejilla de zonas.

create table if not exists public.strength_session_items (
  id            bigint generated always as identity primary key,

  assignment_id uuid not null
                  references public.workout_assignments(id) on delete cascade,
  exercise_id   bigint not null
                  references public.strength_exercises(id) on delete restrict,

  -- Orden dentro de la sesión, 1-based. Único por asignación: la sesión es una
  -- LISTA, y dos ejercicios en la posición 3 no significan nada.
  ord           smallint not null check (ord >= 1),

  sets          smallint not null check (sets >= 1),

  -- reps XOR duration_s, según el régimen del ejercicio. Lo impone el CHECK de
  -- abajo, que es la invariante central de esta tabla.
  reps          smallint check (reps >= 1),
  duration_s    integer  check (duration_s >= 1),

  -- SOLO régimen `carga`. NULL en el resto — y NULL no es 0: una plancha "sin
  -- %" no es una plancha "al 0% de su 1RM". Mismo criterio que el
  -- `planned_tss: null` de assign-strength-sessions.ts:241-245.
  pct_1rm       smallint check (pct_1rm between 1 and 100),

  rest_s        integer not null check (rest_s >= 0),

  -- El movimiento principal de la sesión: el que toma la escalera MEDIDA del
  -- entrenador (P12). Los accesorios toman la banda de la fase.
  principal     boolean not null default false,

  -- Aviso de ejecución para ESTA prescripción (el genérico vive en el
  -- catálogo). Aquí va lo que el coach escribe a mano para este atleta.
  note          text,

  created_at    timestamptz not null default now(),

  unique (assignment_id, ord),

  -- LA INVARIANTE: reps y duration_s son excluyentes y siempre hay uno.
  constraint strength_item_reps_xor_duration check (
    (reps is not null and duration_s is null)
    or (reps is null and duration_s is not null)
  )
);

comment on table public.strength_session_items is
  'Los ejercicios concretos de una sesion de fuerza. Cuelgan de workout_assignments; custom_description sigue siendo el resumen y la clave de idempotencia de assignStrengthSessions.';
comment on column public.strength_session_items.pct_1rm is
  'SOLO regimen carga. NULL en reps/tiempo/contactos — NULL no es 0: una plancha "sin %" no es una plancha "al 0%".';
comment on column public.strength_session_items.principal is
  'El movimiento que toma la escalera MEDIDA del entrenador (P12: 3x8 ~65% -> 4x6 ~75% -> 4x5 ~80%). Los accesorios toman la banda doctrinal de la fase.';

create index if not exists strength_session_items_assignment_idx
  on public.strength_session_items (assignment_id, ord);

-- ---------------------------------------------------------------------------
-- 4) RLS
-- ---------------------------------------------------------------------------
-- El CATÁLOGO es vocabulario compartido, como `disciplines`: lectura para
-- cualquier autenticado, escritura solo por migración/service-role (sin GRANT
-- de escritura a `authenticated`). Un ejercicio no es dato de nadie.

alter table public.strength_exercises enable row level security;

drop policy if exists strength_exercises_read_authenticated on public.strength_exercises;
create policy strength_exercises_read_authenticated on public.strength_exercises
  for select to authenticated using (true);

grant select on public.strength_exercises to authenticated;

-- Los ÍTEMS heredan exactamente la visibilidad de su asignación, espejando las
-- dos policies que ya tiene `workout_assignments`:
--   · wa_owner       → el coach que gestiona el microciclo (ALL)
--   · wa_athlete_read → el atleta dueño del plan (SELECT)
-- Se replican vía EXISTS sobre la asignación padre en vez de reimplementar el
-- join de microciclo → mesociclo → periodización → atleta: si mañana cambia esa
-- cadena, cambia en un solo sitio.

alter table public.strength_session_items enable row level security;

drop policy if exists strength_items_coach_all on public.strength_session_items;
create policy strength_items_coach_all on public.strength_session_items
  for all to authenticated
  using (
    exists (
      select 1 from public.workout_assignments wa
      where wa.id = strength_session_items.assignment_id
        and public.fn_microcycle_managed_by_coach(wa.microcycle_id)
    )
  )
  with check (
    exists (
      select 1 from public.workout_assignments wa
      where wa.id = strength_session_items.assignment_id
        and public.fn_microcycle_managed_by_coach(wa.microcycle_id)
    )
  );

drop policy if exists strength_items_athlete_read on public.strength_session_items;
create policy strength_items_athlete_read on public.strength_session_items
  for select to authenticated
  using (
    exists (
      select 1
      from public.workout_assignments wa
      join public.microcycles mc on mc.id = wa.microcycle_id
      join public.mesocycles m on m.id = mc.mesocycle_id
      join public.periodizations p on p.id = m.periodization_id
      join public.athletes a on a.id = p.athlete_id
      where wa.id = strength_session_items.assignment_id
        and a.user_id = auth.uid()
    )
  );

grant select, insert, update, delete on public.strength_session_items to authenticated;
