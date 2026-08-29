-- Que el ROL DE NATACIÓN sobreviva al guardado — y que una parte reutilizable
-- sea un ENTRENO de pleno derecho.
--
-- APLICADA (versión 20260805220032 en supabase_migrations.schema_migrations).
-- Comprobado 2026-08-29 contra la base: la columna `swim_role` existe en
-- `session_segments` y en `workout_blocks`. La cabecera decía «ESCRITA, NO
-- APLICADA» y era falso — la fase 2 lleva desbloqueada desde entonces.
--
-- EL PROBLEMA (hueco 3 del diseño, `docs/specs/autoria-directa-entrenador/swim-pro-por-partes.md`)
-- ---------------------------------------------------------------------------
-- La natación tiene SIETE roles de parte —warmup, drill, preset, main, pull,
-- kick, cooldown— y el modelo genérico de sesiones solo tiene tres
-- `segment_kind` (warmup/main/cooldown/transition/free). Al guardar,
-- `SEGMENT_KIND_BY_SWIM_ROLE` (`app/(app)/library/swim-catalog-actions.ts:238`)
-- aplana:
--
--     drill  → warmup      preset → warmup      kick → warmup
--     pull   → main
--
-- Tras un round-trip ya no se puede distinguir la técnica del calentamiento ni
-- la brazada de la serie principal. Y sin rol no hay edición por partes de lo
-- guardado: "regenérame la técnica" no tiene a qué apuntar.
--
-- LA DECISIÓN DEL COACH (2026-08-05)
-- ---------------------------------------------------------------------------
-- Se le plantearon tres opciones y eligió una mezcla deliberada de dos:
--
--   · Las partes que él marca como REUTILIZABLES se guardan como ENTRENOS DE
--     PLENO DERECHO — buscables en el catálogo y reutilizables en otras
--     sesiones—, no como texto dentro de una sesión. Eso ya funciona con el
--     modelo actual (`saveSwimBlockToCatalog` crea la celda + su `workouts` con
--     `structure` jsonb, y el segmento la referencia por `workout_id`), pero le
--     falta declarar QUÉ PARTE es: sin eso, un calentamiento reutilizable y un
--     bloque de técnica reutilizable son indistinguibles en el catálogo.
--     → `workout_blocks.swim_role`.
--
--   · Para el resto —las partes de un solo uso, que se quedan inline en
--     `custom_description`— una columna de rol en el segmento.
--     → `session_segments.swim_role`.
--
-- `segment_kind` NO se toca. Sigue siendo la vista genérica que consumen
-- `effectiveSegments` y el resto de disciplinas; `swim_role` es el detalle fino
-- que se añade al lado. Cambiar el check de `segment_kind` para meterle siete
-- valores habría roto a todo el que hoy hace `segment_kind = 'warmup'`.

-- ── Rol de la parte dentro de una sesión ────────────────────────────────────

alter table public.session_segments
  add column if not exists swim_role text;

alter table public.session_segments
  drop constraint if exists session_segments_swim_role_check;

alter table public.session_segments
  add constraint session_segments_swim_role_check
  check (
    swim_role is null
    or swim_role = any (array['warmup','drill','preset','main','pull','kick','cooldown'])
  );

comment on column public.session_segments.swim_role is
  'Rol FINO de la parte de natacion (warmup|drill|preset|main|pull|kick|cooldown). Complementa a segment_kind, que solo tiene tres valores y aplana drill/preset/kick en warmup y pull en main. NULL = el segmento se guardo antes de que el rol sobreviviera, o no es de natacion.';

-- DELIBERADAMENTE SIN BACKFILL.
--
-- La tentación es rellenar `swim_role = segment_kind` para las filas viejas.
-- Sería fabricar certeza: un `segment_kind='warmup'` de antes puede ser un
-- calentamiento, un drill, un preset o un kick — el aplanado es exactamente lo
-- que perdió esa información— y un `'main'` puede ser un main o un pull. Poner
-- 'warmup' en todos convertiría 3 de cada 4 casos en una mentira que ningún
-- consumidor podría detectar.
--
-- NULL aquí significa "no consta", y eso es un dato honesto: el código puede
-- distinguir "no lo sé" de "es un calentamiento". Las filas nuevas lo traen
-- desde el primer guardado.

create index if not exists session_segments_swim_role_idx
  on public.session_segments (swim_role)
  where swim_role is not null;

-- ── Una parte reutilizable, declarada como tal en el catálogo ───────────────

alter table public.workout_blocks
  add column if not exists swim_role text;

alter table public.workout_blocks
  drop constraint if exists workout_blocks_swim_role_check;

alter table public.workout_blocks
  add constraint workout_blocks_swim_role_check
  check (
    swim_role is null
    or swim_role = any (array['warmup','drill','preset','main','pull','kick','cooldown'])
  );

comment on column public.workout_blocks.swim_role is
  'Cuando esta celda del catalogo es una PARTE reutilizable de natacion promovida desde una sesion (decision del coach 2026-08-05: las partes reutilizables son entrenos de pleno derecho), declara QUE parte es. NULL = celda normal del catalogo, no una parte suelta. Es lo que permite buscar "calentamientos de 600 m" o "bloques de tecnica de agarre" y reutilizarlos en otra sesion.';

create index if not exists workout_blocks_swim_role_idx
  on public.workout_blocks (discipline_id, swim_role)
  where swim_role is not null;

-- PENDIENTE, fuera de esta migración a propósito: la fidelidad de ESTRUCTURA de
-- las partes de un solo uso (hueco 4). Una parte inline sigue viviendo como
-- texto en `custom_description` + prosa en `notes`, así que stroke/mode/
-- equipment sobreviven como palabras y no como datos. La salida no es otra
-- columna jsonb en `session_segments`: es que la parte que merece estructura se
-- promueva a `workouts` —que ya tiene `structure` jsonb— por la vía de arriba.
-- Meter un jsonb paralelo aquí crearía una segunda fuente de verdad para lo
-- mismo, que es como se acaba con dos parsers que divergen.
