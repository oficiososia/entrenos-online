-- ============================================================================
-- APLICADA 2026-08-27 (versión 20260827153158). Comprobado contra la base el
-- 2026-08-29: existen `cell_progressions` y `cell_progression_steps`. Y se
-- probó guardando de verdad desde la pantalla (commit e86b292): 0 → 1 fila → 0.
-- La cabecera decía «PROPUESTA — NO APLICADA» y era falso; e86b292 retiró esa
-- misma mentira del CÓDIGO pero no la tocó aquí.
--
-- «Nueva progresión»: encadenar celdas en el orden del clic, y que sigan
-- marcadas al volver a entrar.
--
-- ── Qué encargo cierra ──────────────────────────────────────────────────────
-- Suyo:
--   «Podemos hacer una cosa: que haya un botón que sea "nueva progresión" y
--    entonces el usuario haga click encima de las celdas; éstas se ponen de un
--    color, sombreadas, y se guardan como la progresión en el orden del click.
--    Siempre que entra aparecen sombreadas.»
-- Y su definición, de antes:
--   «El conjunto de [celdas] ordenadas por otro agente hace una progresión.»
--
-- El diseño entero, con las medidas que lo sostienen, está en
-- `docs/diseno/diseno-progresiones.md`.
--
-- ── VOCABULARIO, que aquí está cruzado ──────────────────────────────────────
-- Su «celda» es lo que el código llama CASILLA (un cuadro de la rejilla).
-- Su «bloque» es lo que el código llama FAMILIA.
-- Una fila de `workout_blocks` es UN NIVEL, no su «bloque» entero.
-- Ver `docs/biblioteca/VOCABULARIO.md`.
--
-- ── LAS DOS DECISIONES DE ESQUEMA, Y POR QUÉ ────────────────────────────────
--
-- 1. LA PROGRESIÓN CUELGA DE LA COORDENADA, NO DEL NIVEL.
--    Medido (`scripts/eval/_prog-ejes.ts` (archivo 2026-10-11-scripts-versionados)): sus tres peldaños del VOCABULARIO
--    —750 m C/45", 900 m C/30", 1.800 m C/1'— están en la base como
--    bloque 115 (N1), bloque 119 (N5) y bloque 124 (N10), LOS TRES con
--    `variation_index = 1`. Su progresión es una COLUMNA recorrida por los
--    niveles: CRUZA NIVELES. Colgarla de `workout_blocks` la encerraría en uno
--    y no cabría la suya.
--    Y es suya, no generada: los diez bloques tienen `derived_from_canonical_at`
--    a nulo y `source` a nulo (importación original, no `llm_variation`). En
--    todo el catálogo solo 9 de 502 casillas-nivel están derivadas.
--    Existen las dos formas: 355 columnas y 335 filas de >=3 pasos pasan la
--    definición de progresión. Por eso la tabla admite ambas sin distinguirlas:
--    una progresión que no cambia de nivel es simplemente una cuyos pasos caen
--    todos en el mismo `workout_blocks`.
--
-- 2. UN PASO APUNTA A UN `workouts`, NO A UNA POSICIÓN DE LA REJILLA.
--    `CoordenadaCasilla { fila, col }` (lib/library/matriz-celda.ts:231) es una
--    posición dentro de una rejilla que se CONSTRUYE AL VUELO desde la semilla
--    (`peldanos[0]`) y los parámetros de doctrina. Si cambia el peldaño 1 o se
--    recalibra un parámetro, la rejilla se reordena y esa coordenada apunta a
--    otro sitio EN SILENCIO. Guardar posiciones sería guardar algo que se pudre.
--    Se guarda la COSA (`workouts.id`, con clave ajena de verdad) y la posición
--    se recalcula al leer con `peldanosUbicados`, que es lo que ya hace la
--    pantalla y acierta el 96 %.
--    Consecuencia directa: un HUECO no tiene `workouts.id` y una PROPUESTA de
--    la rejilla tampoco, así que ninguno de los dos se puede encadenar sin
--    escribirlo antes. La pantalla lo dice y ofrece escribirlo; no se lo traga.
--
-- ── ESTA MIGRACIÓN NO SE HA EJECUTADO ───────────────────────────────────────
-- Es idempotente y se puede aplicar cuando él lo diga. El `drop` de vuelta,
-- entero, está al final.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- LA PROGRESIÓN
-- ----------------------------------------------------------------------------
create table if not exists public.cell_progressions (
  id uuid primary key default gen_random_uuid(),

  -- LA COORDENADA, sin nivel. Es su «bloque»: disciplina x zona x objetivo.
  -- Se guardan los tres ids sueltos y no un `family_id` porque 114 de 502
  -- casillas-nivel no tienen familia asignada (medido 2026-08-22), y una
  -- progresión no puede depender de que alguien haya creado la familia antes.
  discipline_id integer not null references public.disciplines(id) on delete cascade,
  zone_id       integer not null references public.zones(id)       on delete cascade,
  objective_id  integer not null references public.objectives(id)  on delete cascade,

  -- Cómo la llama ÉL. Sin nombre no hay selector, y sin selector el sombreado
  -- vuelve a significar «usada» — que es justo lo que no puede significar.
  nombre text not null check (length(btrim(nombre)) between 1 and 120),
  notas  text,

  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Dos progresiones distintas con el mismo nombre en la misma coordenada no
  -- se pueden distinguir en el selector, así que no se permiten.
  constraint cell_progressions_nombre_unico unique (discipline_id, zone_id, objective_id, nombre)
);

comment on table public.cell_progressions is
  'Una progresión suya: varias casillas puestas en orden. Cuelga de la COORDENADA (disciplina x zona x objetivo) y NO del nivel, porque sus progresiones cruzan niveles — sus tres peldaños del VOCABULARIO son N1, N5 y N10 del mismo peldaño 1. Medido en scripts/eval/_prog-ejes.ts.';
comment on column public.cell_progressions.nombre is
  'Como la llama él. Es lo que se lee en el selector de la rejilla; sin nombre el sombreado volvería a significar «usada».';

create index if not exists cell_progressions_coordenada_idx
  on public.cell_progressions (discipline_id, zone_id, objective_id);

-- ----------------------------------------------------------------------------
-- LOS PASOS, en el orden del clic
-- ----------------------------------------------------------------------------
create table if not exists public.cell_progression_steps (
  id bigint generated always as identity primary key,

  progression_id uuid not null
    references public.cell_progressions(id) on delete cascade,

  -- 1-INDEXADO, como cuenta la pantalla («peldaño 1»). No 0.
  orden smallint not null check (orden >= 1),

  -- EL PELDAÑO. Nullable a propósito, con `on delete set null` y NO `cascade`:
  -- si borra el entreno, la progresión NO se encoge sola en silencio — se queda
  -- el paso, sin peldaño, y la pantalla puede decir «aquí había un peldaño que
  -- ya no existe: «3x(150Z6 …»». Un error se ve como error.
  workout_id integer references public.workouts(id) on delete set null,

  -- El nivel donde cayó al encadenarlo. Es DERIVABLE de `workout_id ->
  -- workouts.block_id -> workout_blocks.level_id`, y se guarda igualmente por
  -- dos razones: sobrevive al borrado del peldaño (arriba), y deja enseñar
  -- «N1 -> N5 -> N10» sin una segunda consulta por paso.
  level_id smallint,

  -- SU NOTACIÓN EN EL MOMENTO DE GUARDARLA. No es la clave y no se usa para
  -- nada más que enseñárselo: si el peldaño desaparece o lo reescribe, esto
  -- dice qué encadenó él. Mismo papel que `sample_text` en los vetos de forma.
  notacion_al_guardar text,

  created_at timestamptz not null default now(),

  -- Dos pasos no pueden ocupar el mismo sitio. DEFERRABLE porque reordenar
  -- intercambia posiciones dentro de la misma transacción y con un unique
  -- inmediato haría falta un valor puente feo.
  constraint cell_progression_steps_orden_unico
    unique (progression_id, orden) deferrable initially deferred
);

-- OJO — NO HAY `unique (progression_id, workout_id)` Y ES A PROPÓSITO.
-- Si un mismo peldaño puede repetirse dentro de una progresión es una REGLA DE
-- CONTEO SUYA, no un criterio de quien escribe esto. Se deja permisivo y se le
-- pregunta (docs/diseno/diseno-progresiones.md §8.1). Si contesta que no,
-- la restricción se añade en una migración de una línea:
--   alter table public.cell_progression_steps
--     add constraint cell_progression_steps_peldano_unico
--     unique (progression_id, workout_id);

comment on table public.cell_progression_steps is
  'Los pasos de una progresión, en el orden del clic. Apuntan a un `workouts` y NO a una posición (fila, col) de la rejilla: la rejilla se construye al vuelo desde la semilla y los parámetros de doctrina, así que una posición guardada apunta a otro sitio en cuanto cambia el peldaño 1. La posición se recalcula al leer con `peldanosUbicados`.';
comment on column public.cell_progression_steps.workout_id is
  'Nullable con `on delete set null`: si borra el entreno, el paso se queda y la pantalla dice que ese peldaño ya no existe, en vez de que la progresión se encoja sola.';
comment on column public.cell_progression_steps.notacion_al_guardar is
  'Lo que él encadenó, en su notación, tal como estaba ese día. Solo para enseñárselo.';

create index if not exists cell_progression_steps_prog_idx
  on public.cell_progression_steps (progression_id, orden);

-- La consulta que pinta la rejilla es la inversa: «de estos peldaños, ¿cuáles
-- están en alguna progresión, y en cuántas?». Sin este índice sería un barrido.
create index if not exists cell_progression_steps_workout_idx
  on public.cell_progression_steps (workout_id)
  where workout_id is not null;

-- ----------------------------------------------------------------------------
-- RLS: LA MISMA QUE GOBIERNA EL CATÁLOGO, no una inventada aquí.
--
-- El catálogo (`workouts`, `workout_blocks`) es global y compartido, y quien
-- escribe en él es cualquiera con `profiles.role = 'coach'`
-- (20260603130000_catalog_rls_coach_only_writes.sql). Una progresión es una
-- lectura SOBRE el catálogo, así que va con el mismo reparto — y por el mismo
-- motivo que allí: `workout_blocks.owner_user_id` es nullable y NO es quien
-- gobierna las policies del catálogo; colgarse de él dejaría progresiones
-- invisibles y la pantalla las enseñaría como «no hay ninguna».
--
-- `auth.uid()` va envuelto en un subselect a propósito para que Postgres lo
-- evalúe UNA vez y no por fila: es el initplan que ya costó 2,2 s por filtro en
-- esta casa (ver PROPUESTA_NO_APLICADA_rls_initplan_auth_uid_wrap.sql).
-- ----------------------------------------------------------------------------
alter table public.cell_progressions      enable row level security;
alter table public.cell_progression_steps enable row level security;

drop policy if exists cell_progressions_coach_all on public.cell_progressions;
create policy cell_progressions_coach_all
  on public.cell_progressions
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'coach'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'coach'
    )
  );

drop policy if exists cell_progression_steps_coach_all on public.cell_progression_steps;
create policy cell_progression_steps_coach_all
  on public.cell_progression_steps
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'coach'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'coach'
    )
  );

commit;

-- ============================================================================
-- CÓMO SE DESHACE, entero:
--
--   begin;
--   drop policy if exists cell_progression_steps_coach_all on public.cell_progression_steps;
--   drop policy if exists cell_progressions_coach_all      on public.cell_progressions;
--   drop table if exists public.cell_progression_steps;
--   drop table if exists public.cell_progressions;
--   commit;
--
-- Borrar UNA progresión sin tirar las tablas (los pasos caen por cascade, y
-- NO se toca ningún entreno):
--
--   delete from public.cell_progressions where id = :progresion;
--
-- ── LO QUE ESTA MIGRACIÓN NO HACE ───────────────────────────────────────────
-- No toca `workouts` ni `workout_blocks`: guardar una progresión no cambia
-- ningún entreno. Es la diferencia con el reparto de calentamientos, que sí
-- escribe encima, y por eso allí el cartel de confirmación es más duro.
--
-- ── LO QUE FALTA DECIDIR ANTES DE APLICARLA ─────────────────────────────────
-- Las cinco preguntas de `docs/diseno/diseno-progresiones.md` §8. La 1
-- (¿puede repetirse un peldaño?) es la única que cambia ESTE fichero.
-- ============================================================================
