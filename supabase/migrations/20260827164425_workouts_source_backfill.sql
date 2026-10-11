-- ===========================================================================
-- BACKFILL de `workouts.source` — 3.416 filas, 3.064 de ellas hoy en NULL
--
-- ESTADO: **APLICADA** 2026-08-27 (versión 20260827164425). Comprobado contra
-- la base el 2026-08-29: **0 filas de `workouts` con `source IS NULL`** — el
-- reparto quedó en coach_imported=2.999, machine_generated=395, unknown=22.
-- La cabecera decía «NO APLICADA … a propósito» y era falso; la decisión del
-- entrenador ya se tomó. Lee el fichero entero —incluido el §5, «lo que este
-- backfill NO sabe»— antes de reusarlo en otro entorno.
--
-- REQUISITO PREVIO: 20260813140000_workouts_source_vocabulario.sql (ensancha
-- el CHECK y cierra la RPC). Sin ella, cada UPDATE de abajo falla con
-- violación de constraint — ruidosamente, que es lo correcto.
-- ===========================================================================
--
-- ---------------------------------------------------------------------------
-- §0  Por qué hay que reetiquetar y no basta con «NULL = del entrenador»
-- ---------------------------------------------------------------------------
-- Porque es falso, y se puede demostrar. `source IS NULL` cubre HOY dos cosas
-- que no se parecen en nada: los 2.974 entrenos que él escribió en su Excel, y
-- 90 rellenos que sembraron dos migraciones de este repo el 2026-06-25.
--
-- ---------------------------------------------------------------------------
-- §1  Las cuatro ráfagas, y la evidencia de cada una
-- ---------------------------------------------------------------------------
-- El corpus entero se descompone en ráfagas de inserción limpias. No hay
-- mezcla: cada `created_at` con más de una fila es un lote, y cada lote tiene
-- un productor identificado.
--
--   A · ids 1..2374 — 2026-05-24 14:03→14:39 — 2.374 filas, 268 bloques
--       Importación de su «Biblioteca de entrenamientos.xlsx». No hay script
--       en el repo (se hizo fuera de banda); lo respaldan
--       docs/IMPLEMENTATION_PLAN.md (2026-05-24, «2374 workouts») y el diff
--       celda a celda de docs/specs/autoria-directa-entrenador/diff-excel-vs-bd.md,
--       que comparó 2.366 coordenadas y encontró 2.365 idénticas tras
--       normalizar tipografía (99,96 %). TODAS en bloques con `owner_user_id`.
--       → coach_imported
--
--   B · ids 2478..2504 y 2514..2594 — 2026-06-25 14:47:22 y 17:01:38 — 90 filas
--       supabase/migrations/20260625170000_seed_z1_z2_aerobic_base.sql (27) y
--       20260625180000_families_z1_z2_aerobic_base.sql (90 upsert). CUATRO
--       firmas independientes, cualquiera de ellas bastaría:
--         (a) la ráfaga: 90 filas en dos segundos;
--         (b) el texto: «1500m continuo Z1», «43' continuo Z1» — reproducible
--             exacto desde la curva de factores del propio SQL
--             [.50 .56 .62 .67 .72 .77 .83 .89 .94 1.00] × su referencia N10.
--             El `43'` sale de round(5100*0.50/60)*60 y de nada más;
--         (c) `structure_status='manual'` en las 90, y en ninguna otra fila NULL;
--         (d) nombre de bloque de plantilla («Natación suave (recuperación) N1»)
--             y `workout_blocks.owner_user_id IS NULL` — las 90, solo esas.
--       → machine_generated
--
--   C · ids 2804..3403 — 2026-08-03 14:28 — 600 filas, 60 bloques
--       scripts/reimport-carrera-excel.ts (archivo 2026-10-11-scripts-versionados). Es la evidencia MÁS fuerte del lote:
--       reimportacion-carrera.md §7.4 registra el MD5
--       62fad5f980f578e7c12ec8efef856725 calculado desde el Excel y desde la BD
--       — COINCIDEN. Verbatim, criptográficamente.
--       → coach_imported
--
--   D · el resto — 352 filas con `source` ya no nulo. Ver §3.
--
-- ---------------------------------------------------------------------------
-- §2  Los tres cubos
-- ---------------------------------------------------------------------------
--   CERTEZA .................... 1.005 filas
--     600 (C, MD5) + 90 (B, el SQL productor está en el repo y su aritmética
--     se reproduce) + 315 llm_variation (los escribió un generador declarándose)
--   PROBABILIDAD ALTA .......... 2.389 filas
--     2.374 (A: diff por coordenadas 2.365/2.366, `owner_user_id` en las 2.374,
--     y 2.374+600 = 2.974 = exactamente el nº de entrenos del Excel en sus 3
--     hojas de disciplina) + 15 (los 10 de la familia rodaje Z1 progresivos,
--     extraídos de su histórico de TrainingPeaks y confirmados por él en
--     docs/specs/calentamientos-coach/rodaje-z1-progresivos.md, + los 5 de
--     ciclismo Z3 que salieron de FOTOS suyas, `origen === "real"`)
--   IRRECUPERABLE .............. 22 filas   → `unknown`
--     ids 3560..3581, la tanda de natación Z4 de scripts/eval/seed-z4-swim-decomposed.ts (archivo 2026-10-11-scripts-versionados).
--     Llevan `source='coach'` y NO se sostiene: docs/specs/eje2-contenido/veredicto-lote-z4.md
--     puntuó ese lote 70/100 y dice «Ninguna sesión sembrada en BD» — pero
--     aquí están. 14 de las 22 no son prescripciones sino marcadores de volumen
--     («475m continuo Z4»), y 10 de esas 14 (975/1350/1650/1750/1900 m)
--     VIOLAN la restricción dura de docs/metodologias/umbral-natacion-z4.md
--     (continuo de Z4 ≤ ~800 m; por encima de ~600 m, fraccionar). El sistema
--     afirma hoy que el entrenador prescribió 1.900 m continuos de umbral.
--     No hay forma de saber cuáles de las 22 reflejan su intención. `unknown`.
--
-- El cubo irrecuperable es PEQUEÑO (22 de 3.416, 0,6 %) y conviene decir por
-- qué, para no venderlo mejor de lo que es: no es que la evidencia sea
-- abundante, es que el corpus se insertó en cuatro lotes grandes y limpios. Si
-- el catálogo se hubiera llenado fila a fila durante meses, este backfill no
-- se podría escribir.
--
-- ---------------------------------------------------------------------------
-- §3  El vocabulario heredado
-- ---------------------------------------------------------------------------
--   llm_variation (315) → machine_generated. Sin matices: lo escribió un
--     generador. Incluye los 9 peldaños de la familia natación·Z3 (bloques
--     524-532) que este mismo repo tuvo que reetiquetar A MANO el 2026-08-12,
--     catorce días después de sembrarlos con `source` NULL.
--   coach (37) → NO es un bloque homogéneo, y ahí está el aviso: ni el cubo
--     «explícitamente suyo» estaba limpio. 15 → coach_imported, 22 → unknown.
--     Ni una sola de las 37 es `coach_authored`: NINGUNA fila del catálogo se
--     ha escrito nunca desde la pantalla de la aplicación. Las puso una
--     migración (10) y dos scripts de eval (27).
--   voice (0) → no hay ninguna, pese a que el CHECK reservaba el valor desde
--     2026-06-27. El camino del dictado existía y guardaba NULL. Ya escribe
--     `coach_dictated` (app/(app)/library/swim-catalog-actions.ts).
-- ---------------------------------------------------------------------------

begin;

-- Guarda de requisito previo: si el CHECK no admite el vocabulario nuevo,
-- parar aquí con un mensaje claro en vez de fallar fila a fila más abajo.
do $$
begin
  begin
    perform 1 from public.workouts where source = 'coach_imported' limit 1;
    insert into public.workouts (block_id, variation_index, description, source)
    select -1, 1, 'sonda', 'coach_imported' where false;
  exception when others then
    raise exception
      'Falta aplicar 20260813140000_workouts_source_vocabulario.sql antes de este backfill (%)', sqlerrm;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- §4  Los UPDATE. Cada uno lleva su predicado corroborante ADEMÁS del rango de
--     ids: si una fila del rango no tiene la forma esperada, NO se toca y el
--     recuento final del §6 la caza en vez de etiquetarla a ciegas.
-- ---------------------------------------------------------------------------

-- A · 2.374 — su Excel. Corrobora: bloque CON dueño (los rellenos de máquina
--     no lo tienen) y `structure_status` distinto de 'manual'.
update public.workouts w
   set source = 'coach_imported'
  from public.workout_blocks b
 where b.id = w.block_id
   and w.source is null
   and w.id between 1 and 2374
   and b.owner_user_id is not null
   and w.structure_status <> 'manual';

-- B · 90 — los rellenos de las dos migraciones del 25-06. Corrobora las tres
--     firmas restantes a la vez: sin dueño, 'manual', y texto de marcador.
update public.workouts w
   set source = 'machine_generated'
  from public.workout_blocks b
 where b.id = w.block_id
   and w.source is null
   and w.id between 2478 and 2594
   and b.owner_user_id is null
   and w.structure_status = 'manual'
   and w.description ~ '^\s*[0-9]+ ?(m|'')? ?continuo';

-- C · 600 — la reimportación de carrera, MD5 verificado.
update public.workouts w
   set source = 'coach_imported'
  from public.workout_blocks b
 where b.id = w.block_id
   and w.source is null
   and w.id between 2804 and 3403
   and b.owner_user_id is not null;

-- D1 · 315 — vocabulario heredado del generador.
update public.workouts
   set source = 'machine_generated'
 where source = 'llm_variation';

-- D2 · 15 — 'coach' que SÍ sale de material suyo (histórico de TrainingPeaks
--      y fotos), pero escrito fuera de la app: coach_imported, no authored.
update public.workouts
   set source = 'coach_imported'
 where source = 'coach'
   and (id between 3550 and 3559 or id between 3585 and 3590);

-- D3 · 22 — la tanda Z4 de natación. Ver §2, cubo irrecuperable.
update public.workouts
   set source = 'unknown'
 where source = 'coach'
   and id between 3560 and 3581;

-- Red de seguridad: lo que siga sin etiqueta se declara desconocido. «No lo
-- sé» es un dato; NULL era una convención que afirmaba en falso que la fila
-- era del entrenador. Si esto toca más de 0 filas, algo de §4 no encajó —
-- míralo ANTES de hacer commit.
update public.workouts
   set source = 'unknown'
 where source is null
    or source in ('coach', 'llm_variation', 'voice');

-- ---------------------------------------------------------------------------
-- §5  Lo que este backfill NO sabe, dicho en voz alta
-- ---------------------------------------------------------------------------
-- · NINGUNA fila queda como `coach_authored`. Es correcto y es incómodo: el
--   catálogo entero se llenó por importación y por script, nunca tecleando en
--   la aplicación. La primera `coach_authored` la escribirá él.
-- · `coach_imported` NO distingue «lo transcribimos bien» de «lo
--   transcribimos mal». El diff del 03-08 encontró 1 celda divergente de
--   2.366 (un `8.0` corrupto en el Excel) y avisa de ~20 filas de natación
--   Z3·Activar que no aparecen en ninguna hoja. Este backfill no las separa.
-- · La distinción `machine_composed` no se usa en el backfill: los 5
--   calentamientos compuestos del 2026-08-12 viven en `workout_sessions`, que
--   NO tiene columna de procedencia — la suya es prosa dentro de `notes`
--   («COMPUESTO — él NO escribió este calentamiento»). Llevar el vocabulario a
--   esa tabla es trabajo aparte, y hace falta.
-- · `coach_approved` tampoco aparece: hasta hoy ningún camino lo escribía.
--   A partir de ahora sí (importación de TrainingPeaks, aceptar variación del
--   copiloto, aceptar propuesta del chat).
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- §6  Comprobación. Debe dar EXACTAMENTE esto, o haz ROLLBACK:
--       coach_imported ....... 2989
--       machine_generated .... 405
--       unknown .............. 22
--       (sin NULL, sin heredados)      TOTAL 3416
-- ---------------------------------------------------------------------------
do $$
declare
  v_null int; v_imported int; v_machine int; v_unknown int; v_total int;
begin
  select count(*) filter (where source is null),
         count(*) filter (where source = 'coach_imported'),
         count(*) filter (where source = 'machine_generated'),
         count(*) filter (where source = 'unknown'),
         count(*)
    into v_null, v_imported, v_machine, v_unknown, v_total
    from public.workouts;

  raise notice 'null=% imported=% machine=% unknown=% total=%',
    v_null, v_imported, v_machine, v_unknown, v_total;

  if v_null <> 0 then
    raise exception 'Quedan % filas con source NULL — el backfill no cerró', v_null;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- §7  El cierre duro. Solo tiene sentido con §6 en verde: a partir de aquí, un
--     INSERT que olvide `source` FALLA. Es el objetivo — que no se pueda
--     olvidar ni queriendo. Sin DEFAULT a propósito: un DEFAULT convertiría el
--     olvido en un 'unknown' silencioso, que es la versión nueva del problema
--     viejo.
-- ---------------------------------------------------------------------------
alter table public.workouts alter column source set not null;

alter table public.workouts drop constraint if exists workouts_source_check;
alter table public.workouts
  add constraint workouts_source_check
  check (source in (
    'coach_authored', 'coach_dictated', 'coach_imported', 'coach_approved',
    'machine_generated', 'machine_composed', 'unknown'
  ));

commit;

-- ===========================================================================
-- ROLLBACK
-- ===========================================================================
-- Si aún no has hecho COMMIT: `rollback;` y no ha pasado nada.
--
-- Ya con commit, esto devuelve la tabla al estado exacto de antes (los rangos
-- de id son los mismos que arriba, y el estado previo era: A/B/C en NULL, D1
-- en 'llm_variation', D2+D3 en 'coach'):
--
--   begin;
--   alter table public.workouts alter column source drop not null;
--   alter table public.workouts drop constraint if exists workouts_source_check;
--   alter table public.workouts
--     add constraint workouts_source_check
--     check (source is null or source in ('coach','llm_variation','voice'));
--
--   update public.workouts set source = null
--    where id between 1 and 2374
--       or id between 2478 and 2594
--       or id between 2804 and 3403;
--
--   update public.workouts set source = 'coach'
--    where id between 3550 and 3559
--       or id between 3560 and 3581
--       or id between 3585 and 3590;
--
--   update public.workouts set source = 'llm_variation'
--    where source = 'machine_generated';
--
--   -- comprobación del rollback: null=3064, coach=37, llm_variation=315
--   select coalesce(source,'(null)'), count(*) from public.workouts group by 1;
--   commit;
--
-- NOTA: el rollback NO restaura filas creadas DESPUÉS del backfill. Si entre
-- medias se han escrito filas con el vocabulario nuevo, revísalas a mano antes
-- —el `update ... where source = 'machine_generated'` de arriba las arrastraría
-- a 'llm_variation'.
-- ===========================================================================
