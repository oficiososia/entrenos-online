/**
 * backfill-swim-z3-levels.ts — Siembra los NIVELES que faltan de una familia de
 * natación a partir de un bloque HUÉRFANO (sin `family_id`), de forma
 * DETERMINISTA y sin tocar el original.
 *
 * ## Por qué existe (caso medido, 2026-07-29)
 *
 * La coordenada natación × Z3 tenía UN solo bloque en todo el catálogo: el
 * `workout_blocks` #512 ("Z3 · desarrollo_activar · N3", `family_id` NULL,
 * `8x100Z3 c/1'45"`, 2 peldaños). Consecuencia medida: 27 asignaciones de un
 * plan real servían esa dosis de **N3** a un atleta **N8** (brecha −5), porque
 * no hay ningún otro peldaño de la coordenada al que caer.
 *
 * El camino normal para rellenar los 10 niveles es `propagateFamily`
 * (`lib/library/propagate-family.ts`), pero aquí NO aplica: aborta con
 * `code: "no_scaling_rule"` y su dry-run tampoco propone nada porque Z3 cae en
 * el tier `threshold` de `defaultScalingRule`, cuya tabla está marcada
 * explícitamente como **heurística NO validada** (`zone_not_measured`; solo
 * Z4-Z5 y Z6-Z8 tienen tabla MEDIDA sobre los entrenos reales del entrenador).
 * Por eso este script deriva los niveles él mismo, con dos palancas
 * deterministas y AUDITABLES (abajo), y deja todo lo generado **PARA REVISIÓN**.
 *
 * ## Las dos palancas del escalado (ambas ancladas en datos del proyecto)
 *
 * 1. **DOSIS = nº de repeticiones.** `resolveWithRule` en modo `"relative"` con
 *    la curva `defaultScalingRule(zona, …, anchorLevel)` renormalizada al nivel
 *    del ancla. Se fuerza `dimension: "reps"` en lugar de la que emite esa
 *    función para el tier `threshold` (`"duration_s"`, que `resolveWithRule`
 *    corregiría a `"distance_m"`). Motivo OBJETIVO, no de gusto: el ancla
 *    prescribe la repe con un **send-off** (`c/1'45"`), y el send-off es un
 *    número ABSOLUTO que el escalado no toca. Mover la MEDIDA de la repe
 *    dejaría `8x75 c/1'45"` (trivial) y `8x175 c/1'45"` (imposible) — el
 *    entreno saldría estructuralmente incoherente. Además, sobre una repe de
 *    100 m la cuantización a 25 m de piscina funde N2/N3/N4 en el MISMO valor
 *    (800 m los tres): la escalera nacería muerta. Con la palanca de repes el
 *    estímulo (100 m a tempo con su reloj) queda intacto y lo que progresa es
 *    la DOSIS — la mecánica destilada del propio entrenador.
 *
 * 2. **INTENSIDAD = send-off por nivel.** El `send_off_s` del ancla (105 s) es
 *    EXACTAMENTE `level_thresholds.z4_pace_seconds` de natación para N3 — el
 *    umbral por 100 m de ese nivel en la tabla del propio entrenador. No es un
 *    número libre: es su ritmo umbral de nivel. Por eso el send-off se
 *    transporta a cada nivel con la MISMA relación,
 *    `send_off(n) = send_off(ancla) × pace(n) / pace(ancla)`, redondeado a
 *    múltiplos de 5 s (reloj de pileta, mismo criterio que `normalizeNotation`
 *    de `swim-generator.ts`). Copiar el 105 s tal cual a los 10 niveles habría
 *    sembrado un reloj de N3 a un atleta N10 (y al revés): la dosis subiría
 *    pero la prescripción seguiría siendo de otro nivel.
 *
 *    OJO: esta 2ª palanca NO vive en la `scaling_rule` de la familia. Por eso
 *    el script **no persiste** ninguna `scaling_rule` (ver "Qué escribe").
 *
 * ## Guardas (se usan como ORÁCULO, no como parche silencioso)
 *
 * Las funciones del generador determinista de natación se aplican para
 * VERIFICAR, y si alguna tuviera que corregir algo el nivel se descarta en vez
 * de escribirse "arreglado" a espaldas del coach:
 * - `roundSwimDistancesToPool(notación, piscina)` debe ser un NO-OP → prueba
 *   que toda distancia es múltiplo de la piscina.
 * - `capContinuousUmbral(estructura, piscina)` debe devolver 0 avisos → prueba
 *   que no hay ningún continuo por encima del tope (≤800 m).
 * - `isValidStructure` + anti-degenerado (ningún `interval` hoja <25 m, el
 *   marcador de colapso del parser) + round-trip
 *   `parseWorkoutDescription(stringifyStructure(x))` → prueba que la notación
 *   que se guarda como `description` describe EXACTAMENTE la estructura.
 * - Volumen del bloque ≤ techo de volumen de SESIÓN del nivel
 *   (`sessionVolumeRangeForLevel`): un bloque nunca puede pesar más que la
 *   sesión entera de su nivel.
 *
 * ## Qué escribe (y qué NO)
 *
 * - Crea/asegura la `workout_families` de la coordenada con
 *   `resolveOrCreateFamily` (canónico = el bloque de partida, owner = el ÚNICO
 *   `profiles.role = 'coach'`, mismo criterio que
 *   `20260727100000_claim_catalog_families_to_coach.sql`). Eso ata `family_id`
 *   al bloque original — la ÚNICA columna que se le toca.
 * - Crea los `workout_blocks` de los niveles QUE FALTAN + sus `workouts`
 *   (peldaños), uno por cada peldaño del canónico y con su mismo
 *   `variation_index`. Un nivel que YA existe se SALTA (nunca se pisa).
 * - NO escribe `workout_families.scaling_rule`: `resolveOrCreateFamily` la deja
 *   intacta a propósito y aquí se respeta. Es deliberado — con una regla
 *   persistida, un `propagateFamily` posterior re-derivaría los niveles con la
 *   palanca 1 pero SIN la 2, devolviendo el send-off de N3 a los 10 niveles y
 *   deshaciendo en silencio lo que el coach acaba de revisar. Sin regla, el
 *   motor ABORTA (`no_scaling_rule`) en vez de pisar.
 * - NO toca el bloque original (salvo `family_id`), NO toca planes,
 *   asignaciones ni microciclos, NO regenera nada.
 *
 * Todo lo creado queda marcado **PARA REVISIÓN** en `workout_blocks.notes`
 * (el esquema no tiene un `generated_status` para bloques, y
 * `workouts.source` está acotado por CHECK a `coach|llm_variation|voice`).
 *
 * ## Uso
 *
 *   # DRY RUN (por defecto): calcula, verifica e imprime. NO escribe nada.
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/backfill-swim-z3-levels.ts
 *
 *   # Escritura supervisada
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/backfill-swim-z3-levels.ts --apply
 *
 * El `--tsconfig scripts/eval/tsconfig.json` es necesario: `resolve-or-create-family.ts`
 * es `server-only` y ese tsconfig lo shimea (igual que los scripts de `eval/`).
 *
 * Env opcional:
 *   BACKFILL_BLOCK_ID   bloque canónico de partida (def. 512)
 *   BACKFILL_POOL_M     longitud de piscina en metros (def. 25)
 *
 * REUTILIZABLE: no hay nada de Z3 cableado. Apuntándolo a otro bloque huérfano
 * con send-off funciona igual (la curva de nivel la elige `defaultScalingRule`
 * a partir de la zona real del bloque).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { resolveOrCreateFamily } from "@/lib/library/resolve-or-create-family";
import { resolveWithRule, type ProgressionRules } from "@/lib/library/block-resolver";
import { defaultScalingRule } from "@/lib/library/default-scaling-rule";
import { capContinuousUmbral, roundSwimDistancesToPool } from "@/lib/ai/swim-generator";
import { sessionVolumeRangeForLevel } from "@/lib/ai/swim/session-validity";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { stringifyStructure } from "@/lib/workouts/stringify";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { isValidStructure, type Step, type WorkoutStructure } from "@/lib/workouts/structure";

/* ========================================================================== */
/* Configuración                                                              */
/* ========================================================================== */

const CANONICAL_BLOCK_ID = Number(process.env.BACKFILL_BLOCK_ID ?? 512);
const POOL_LENGTH_M = Number(process.env.BACKFILL_POOL_M ?? 25);
const APPLY = process.argv.includes("--apply");

/** Distancia nadable mínima real (un largo de piscina). Por debajo = colapso del parser. */
const MIN_SWIMMABLE_M = 25;

type Db = SupabaseClient<Database>;

function buildSupabaseClient(): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
}

/* ========================================================================== */
/* Helpers puros                                                              */
/* ========================================================================== */

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/**
 * segundos → `M'SS"`. MISMO formato que `formatSeconds` de
 * `lib/workouts/stringify.ts` (sin padding del segundero) para que lo que
 * imprime el informe coincida LITERALMENTE con la notación que se guarda.
 */
function fmtSendOff(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  if (m === 0) return `${sec}"`;
  if (sec === 0) return `${m}'`;
  return `${m}'${sec}"`;
}

/**
 * JSON CANÓNICO (claves ordenadas recursivamente) para comparar dos
 * estructuras por CONTENIDO. Un `JSON.stringify` a secas es sensible al ORDEN
 * de las claves, y aquí se comparan dos objetos con orígenes distintos: el
 * `jsonb` de Postgres (que devuelve las claves en su propio orden, p.ej.
 * `{reps, type, children}`) contra la salida del parser (`{type, reps,
 * children}`). Sin canonicalizar, el round-trip falla SIEMPRE por una
 * diferencia que no existe.
 */
function canonicalJson(value: unknown): string {
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk);
    if (x !== null && typeof x === "object") {
      const obj = x as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(obj).sort()) out[k] = walk(obj[k]);
      return out;
    }
    return x;
  };
  return JSON.stringify(walk(value));
}

/**
 * Escala TODOS los `send_off_s` del árbol por `factor`, redondeando a múltiplos
 * de 5 s (reloj de pileta — mismo criterio que `normalizeNotation` de
 * `swim-generator.ts`, que redondea send-offs y descansos a 5 s). Los `rest` NO
 * se tocan: su progresión es otra mecánica (`applyRestProgression`).
 */
function scaleSendOffs(structure: WorkoutStructure, factor: number): { structure: WorkoutStructure; touched: number } {
  const out = clone(structure);
  let touched = 0;
  const visit = (steps: Step[]): void => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children);
      else if (typeof s.send_off_s === "number" && s.send_off_s > 0) {
        s.send_off_s = Math.max(5, Math.round((s.send_off_s * factor) / 5) * 5);
        touched += 1;
      }
    }
  };
  visit(out.steps);
  return { structure: out, touched };
}

/** Todos los `interval` hoja (con su multiplicador efectivo por los `repeat`). */
function leafIntervals(structure: WorkoutStructure): Array<{ step: Step; mult: number }> {
  const out: Array<{ step: Step; mult: number }> = [];
  const visit = (steps: Step[], mult: number): void => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1));
      else if (s.type === "interval") out.push({ step: s, mult });
    }
  };
  visit(structure.steps, 1);
  return out;
}

/**
 * Verifica una estructura derivada contra TODAS las guardas. Devuelve la lista
 * de fallos (vacía = apta para sembrar). Ninguna guarda CORRIGE: si algo no
 * cuadra, el nivel se descarta y se reporta.
 */
function verifyDerived(
  structure: WorkoutStructure,
  notation: string,
  levelN: number,
  poolLen: number,
): string[] {
  const fails: string[] = [];

  if (!isValidStructure(structure)) {
    fails.push("la estructura derivada no valida contra el esquema");
    return fails; // sin estructura válida, el resto de guardas no significan nada
  }

  // 1. Piscina: `roundSwimDistancesToPool` debe ser un NO-OP sobre la notación.
  const rounded = roundSwimDistancesToPool(notation, poolLen);
  if (rounded !== notation) {
    fails.push(`distancias no cuadran con la piscina de ${poolLen} m ("${notation}" → "${rounded}")`);
  }

  // 2. Anti-degenerado: ninguna repe por debajo de un largo de piscina.
  for (const { step } of leafIntervals(structure)) {
    if (typeof step.distance_m === "number" && step.distance_m < MIN_SWIMMABLE_M) {
      fails.push(`repe degenerada de ${step.distance_m} m (mínimo nadable ${MIN_SWIMMABLE_M} m)`);
    }
  }

  // 3. Tope de continuo: `capContinuousUmbral` no debe tener nada que fraccionar.
  const capped = capContinuousUmbral(structure, poolLen);
  if (capped.warnings.length > 0) {
    fails.push(`tope de continuo superado → ${capped.warnings.join(" | ")}`);
  }

  // 4. Round-trip: la notación que se guarda debe re-parsear a lo mismo.
  const reparsed = parseWorkoutDescription(notation, "natacion");
  if (reparsed.status !== "parsed" || !reparsed.structure) {
    fails.push(`la notación "${notation}" no re-parsea limpia (status ${reparsed.status})`);
  } else if (canonicalJson(reparsed.structure.steps) !== canonicalJson(structure.steps)) {
    fails.push(`round-trip infiel: "${notation}" re-parsea a otra estructura`);
  }

  // 5. Un BLOQUE no puede pesar más que la SESIÓN entera de su nivel.
  const vol = summarizeWorkload(structure).total_distance_m;
  const { max } = sessionVolumeRangeForLevel(levelN);
  if (vol > max) {
    fails.push(`volumen del bloque ${vol} m > techo de sesión de N${levelN} (${max} m)`);
  }

  return fails;
}

/* ========================================================================== */
/* Tipos del recorrido                                                        */
/* ========================================================================== */

interface DerivedPeldano {
  variationIndex: number;
  structure: WorkoutStructure;
  notation: string;
  volumeM: number;
}

interface DerivedLevel {
  levelN: number;
  levelId: number;
  sendOffS: number | null;
  peldanos: DerivedPeldano[];
  volumeM: number;
  fails: string[];
  /** Bloque ya existente en la coordenada (se salta: nunca se pisa). */
  existingBlockId: number | null;
  createdBlockId?: number;
}

/* ========================================================================== */
/* Main                                                                       */
/* ========================================================================== */

async function main() {
  const supabase = buildSupabaseClient();

  console.log("\n═══════════════════════════════════════════════════════════════════════");
  console.log(`BACKFILL DE NIVELES — bloque canónico #${CANONICAL_BLOCK_ID} · piscina ${POOL_LENGTH_M} m`);
  console.log(`Modo: ${APPLY ? "APPLY (escribe en BD)" : "DRY RUN (no escribe nada)"}`);
  console.log("═══════════════════════════════════════════════════════════════════════");

  /* ── 1. Canónico + peldaños ─────────────────────────────────────────────── */
  const { data: canonical, error: canonErr } = await supabase
    .from("workout_blocks")
    .select("id, discipline_id, zone_id, objective_id, level_id, owner_user_id, family_id, name, structure")
    .eq("id", CANONICAL_BLOCK_ID)
    .single();
  if (canonErr || !canonical) {
    throw new Error(`No se pudo leer el bloque ${CANONICAL_BLOCK_ID}: ${canonErr?.message ?? "sin datos"}`);
  }

  const { data: canonPeldanos, error: peldErr } = await supabase
    .from("workouts")
    .select("id, variation_index, description, structure, structure_status")
    .eq("block_id", CANONICAL_BLOCK_ID)
    // Solo la ESPINA: las alternativas colgadas (variation_index NULL,
    // migración 20260804193000) no se replican a otros niveles.
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true });
  if (peldErr) throw new Error(`No se pudieron leer los peldaños: ${peldErr.message}`);
  const peldanos = canonPeldanos ?? [];
  if (peldanos.length === 0) throw new Error(`El bloque ${CANONICAL_BLOCK_ID} no tiene peldaños.`);

  /* ── 2. Coordenada legible ──────────────────────────────────────────────── */
  const [{ data: zoneRow }, { data: objRow }, { data: levelRows }, { data: discRow }] = await Promise.all([
    supabase.from("zones").select("code").eq("id", canonical.zone_id).single(),
    supabase.from("objectives").select("code, name").eq("id", canonical.objective_id).single(),
    supabase.from("athlete_levels").select("id, n").order("n", { ascending: true }),
    supabase.from("disciplines").select("code, name").eq("id", canonical.discipline_id).single(),
  ]);
  const zoneCode = zoneRow?.code;
  const objectiveCode = objRow?.code;
  const objectiveName = objRow?.name ?? objectiveCode ?? "";
  const disciplineName = discRow?.name ?? "";
  if (!zoneCode || !objectiveCode || !levelRows?.length) {
    throw new Error("No se pudo resolver la coordenada (zona / objetivo / niveles).");
  }
  const nByLevelId = new Map<number, number>(levelRows.map((l) => [l.id, l.n]));
  const anchorLevelN = nByLevelId.get(canonical.level_id);
  if (!anchorLevelN) throw new Error(`No se pudo resolver el nivel del canónico (level_id ${canonical.level_id}).`);

  console.log(`\nCoordenada: ${disciplineName} × ${zoneCode} × ${objectiveCode} · ancla N${anchorLevelN}`);
  console.log(`Canónico:   #${canonical.id} "${canonical.name ?? "(sin nombre)"}" · family_id ${canonical.family_id ?? "NULL (huérfano)"}`);
  console.log(`Peldaños del ancla (${peldanos.length}):`);
  for (const p of peldanos) {
    const st = p.structure as unknown;
    const notation = isValidStructure(st) ? stringifyStructure(st, "natacion") : "(estructura no válida)";
    console.log(`  · #${p.id} vi=${p.variation_index} · descripción "${p.description}" · estructura ${notation}`);
  }

  /* ── 3. Coach dueño (mismo criterio que claim_catalog_families_to_coach) ── */
  const { data: coaches } = await supabase.from("profiles").select("id").eq("role", "coach");
  const coachIds = (coaches ?? []).map((c) => c.id);
  const ownerUserId = coachIds.length === 1 ? coachIds[0] : canonical.owner_user_id;
  if (!ownerUserId) {
    throw new Error(
      `No hay un único coach (${coachIds.length}) ni owner_user_id en el canónico: no se puede decidir el dueño de la familia.`,
    );
  }
  console.log(`Dueño:      ${ownerUserId}${coachIds.length === 1 ? " (único profiles.role='coach')" : " (owner del canónico)"}`);

  /* ── 4. Palanca 1: curva de dosis (reps) ────────────────────────────────── */
  const baseRule = defaultScalingRule(zoneCode, null, null, anchorLevelN);
  const rule: ProgressionRules = { ...baseRule, dimension: "reps" };
  console.log(`\nPalanca 1 (dosis): curva ${zoneCode} de defaultScalingRule renormalizada a N${anchorLevelN}, dimensión "reps".`);

  /* ── 5. Palanca 2: send-off por nivel (level_thresholds) ────────────────── */
  const { data: thresholds } = await supabase
    .from("level_thresholds")
    .select("level_id, z4_pace_seconds")
    .eq("discipline_id", canonical.discipline_id);
  const paceByN = new Map<number, number>();
  for (const t of thresholds ?? []) {
    const n = nByLevelId.get(t.level_id);
    if (n && t.z4_pace_seconds && t.z4_pace_seconds > 0) paceByN.set(n, t.z4_pace_seconds);
  }
  const anchorPace = paceByN.get(anchorLevelN) ?? null;
  const scalesSendOff = anchorPace !== null && paceByN.size >= 2;
  console.log(
    scalesSendOff
      ? `Palanca 2 (intensidad): send-off × level_thresholds.z4_pace_seconds / ${anchorPace}s (ancla N${anchorLevelN}).`
      : `Palanca 2 (intensidad): DESACTIVADA — sin level_thresholds utilizables; el send-off del ancla se copia tal cual.`,
  );

  // Banda de ritmo Z3 por nivel (informativo, para la sección "qué revisar").
  const { data: zoneDefs } = await supabase
    .from("zone_definitions")
    .select("zone_code, pct_low, pct_high")
    .eq("discipline_id", canonical.discipline_id);
  const zoneDef = (zoneDefs ?? []).find((z) => z.zone_code === zoneCode) ?? null;

  /* ── 6. Bloques ya existentes en la coordenada (nunca se pisan) ─────────── */
  const { data: existing } = await supabase
    .from("workout_blocks")
    .select("id, level_id")
    .eq("discipline_id", canonical.discipline_id)
    .eq("zone_id", canonical.zone_id)
    .eq("objective_id", canonical.objective_id);
  const existingByLevelId = new Map<number, number>((existing ?? []).map((b) => [b.level_id, b.id]));

  /* ── 7. Derivar cada nivel ≠ ancla ──────────────────────────────────────── */
  const derived: DerivedLevel[] = [];
  for (const { n: levelN, id: levelId } of levelRows) {
    if (levelN === anchorLevelN) continue;

    const factor = scalesSendOff ? (paceByN.get(levelN) ?? anchorPace!) / anchorPace! : 1;
    const derivedPeldanos: DerivedPeldano[] = [];
    const fails: string[] = [];
    let sendOffS: number | null = null;

    for (const cp of peldanos) {
      if (!isValidStructure(cp.structure)) {
        fails.push(`el peldaño #${cp.id} del ancla no tiene estructura válida`);
        continue;
      }
      // Palanca 1: dosis (nº de repes) — el motor de familia, sin atajos.
      const resolved = resolveWithRule(cp.structure as Json, levelN, 1, rule);
      if (!resolved.structure || !isValidStructure(resolved.structure)) {
        fails.push(`resolveWithRule no devolvió estructura válida para el peldaño #${cp.id}`);
        continue;
      }
      if (resolved.computed_value === 0) {
        fails.push(`la semilla del peldaño #${cp.id} no es medible: la escalera no se movería`);
        continue;
      }
      // Palanca 2: intensidad (send-off del nivel).
      const scaled = scaleSendOffs(resolved.structure as unknown as WorkoutStructure, factor);
      const structure = scaled.structure;
      const notation = stringifyStructure(structure, "natacion");
      fails.push(...verifyDerived(structure, notation, levelN, POOL_LENGTH_M));
      const firstSendOff = leafIntervals(structure).find((l) => typeof l.step.send_off_s === "number");
      if (firstSendOff?.step.send_off_s) sendOffS = firstSendOff.step.send_off_s;
      derivedPeldanos.push({
        // No nulo garantizado: la query de peldaños filtra la espina
        // (`.not("variation_index", "is", null)`).
        variationIndex: cp.variation_index!,
        structure,
        notation,
        volumeM: summarizeWorkload(structure).total_distance_m,
      });
    }

    derived.push({
      levelN,
      levelId,
      sendOffS,
      peldanos: derivedPeldanos,
      volumeM: derivedPeldanos[0]?.volumeM ?? 0,
      // Los peldaños del ancla suelen compartir forma: un mismo fallo se
      // repetiría una vez por peldaño. Se deduplica para que el informe se lea.
      fails: [...new Set(fails)],
      existingBlockId: existingByLevelId.get(levelId) ?? null,
    });
  }

  /* ── 8. Tabla de la escalera ────────────────────────────────────────────── */
  const anchorVol = isValidStructure(peldanos[0].structure)
    ? summarizeWorkload(peldanos[0].structure).total_distance_m
    : 0;
  const anchorNotation = isValidStructure(peldanos[0].structure)
    ? stringifyStructure(peldanos[0].structure, "natacion")
    : "?";

  console.log("\n───────────────────────────────────────────────────────────────────────");
  console.log("ESCALERA DERIVADA");
  console.log("───────────────────────────────────────────────────────────────────────");
  console.log("Nivel │ notación (peldaño 1)     │ volumen │ send-off │ estado");
  console.log("──────┼──────────────────────────┼─────────┼──────────┼───────────────");
  const all = [
    ...derived,
    {
      levelN: anchorLevelN,
      levelId: canonical.level_id,
      sendOffS: anchorPace,
      peldanos: [{ variationIndex: 1, structure: peldanos[0].structure as never, notation: anchorNotation, volumeM: anchorVol }],
      volumeM: anchorVol,
      fails: [],
      existingBlockId: canonical.id,
    } as DerivedLevel,
  ].sort((a, b) => a.levelN - b.levelN);

  for (const d of all) {
    const isAnchor = d.levelN === anchorLevelN;
    const estado = isAnchor
      ? "ANCLA (intacto)"
      : d.fails.length > 0
        ? `DESCARTADO: ${d.fails[0]}`
        : d.existingBlockId
          ? `ya existe #${d.existingBlockId} (se salta)`
          : APPLY
            ? "→ crear"
            : "→ crearía";
    console.log(
      `  N${String(d.levelN).padEnd(2)} │ ${(d.peldanos[0]?.notation ?? "—").padEnd(24)} │ ${String(d.volumeM).padStart(5)} m │ ${(d.sendOffS ? fmtSendOff(d.sendOffS) : "—").padStart(8)} │ ${estado}`,
    );
  }

  const distinctVolumes = new Set(all.map((d) => d.volumeM)).size;
  console.log(`\nValores DISTINTOS de volumen en la escalera: ${distinctVolumes}/10.`);

  const blocked = derived.filter((d) => d.fails.length > 0);
  for (const b of blocked) {
    console.log(`\n⚠ N${b.levelN} DESCARTADO:`);
    for (const f of b.fails) console.log(`    · ${f}`);
  }

  /* ── 9. Escritura (solo con --apply) ────────────────────────────────────── */
  const toCreate = derived.filter((d) => d.fails.length === 0 && !d.existingBlockId && d.peldanos.length > 0);

  if (!APPLY) {
    console.log("\n───────────────────────────────────────────────────────────────────────");
    console.log(`DRY RUN — se crearían ${toCreate.length} bloques. NADA escrito en BD.`);
    console.log("Relanza con --apply para sembrar.");
    console.log("───────────────────────────────────────────────────────────────────────\n");
    printReviewChecklist({
      zoneCode,
      anchorLevelN,
      anchorPace,
      anchorNotation,
      peldanos,
      zoneDef,
      derived,
      canonicalId: canonical.id,
    });
    return;
  }

  // 9a. Familia (el helper deja `scaling_rule` intacta a propósito).
  const famResult = await resolveOrCreateFamily(supabase, {
    disciplineId: canonical.discipline_id,
    zoneId: canonical.zone_id,
    objectiveId: canonical.objective_id,
    ownerUserId,
    canonicalBlockId: canonical.id,
  });
  if (!famResult.ok) throw new Error(`Familia: ${famResult.error}`);
  const familyId = famResult.familyId;
  console.log(`\nFamilia: ${familyId} (canónico #${canonical.id} atado con family_id)`);

  // Nombre de la familia — SOLO si está vacío (nunca se pisa el del coach).
  const { data: famRow } = await supabase
    .from("workout_families")
    .select("name, scaling_rule")
    .eq("id", familyId)
    .single();
  const familyName = `${objectiveName} · ${disciplineName} ${zoneCode}`;
  if (famRow && !famRow.name) {
    await supabase.from("workout_families").update({ name: familyName }).eq("id", familyId);
    console.log(`Nombre de familia: "${familyName}" (estaba vacío)`);
  }
  console.log(`scaling_rule de la familia: ${famRow?.scaling_rule ? "YA EXISTÍA (intacta)" : "NULL (no se persiste — ver cabecera)"}`);

  // 9b. Bloques + peldaños.
  const now = new Date().toISOString();
  for (const d of toCreate) {
    const notes = buildReviewNote({
      canonicalId: canonical.id,
      anchorLevelN,
      anchorNotation,
      levelN: d.levelN,
      sendOffS: d.sendOffS,
      anchorPace,
      zoneCode,
      anchorDescriptions: peldanos.map((p) => p.description),
    });

    const { data: created, error: blockErr } = await supabase
      .from("workout_blocks")
      .insert({
        discipline_id: canonical.discipline_id,
        zone_id: canonical.zone_id,
        objective_id: canonical.objective_id,
        level_id: d.levelId,
        family_id: familyId,
        owner_user_id: ownerUserId,
        name: `${zoneCode} · ${objectiveCode} · N${d.levelN}`,
        notes,
        structure: d.peldanos[0].structure as unknown as Json,
        target_volume_meters: d.volumeM,
        target_duration_seconds: null,
        level_locked: false,
        derived_from_canonical_at: now,
      })
      .select("id")
      .single();

    if (blockErr || !created) {
      console.log(`  ✗ N${d.levelN}: no se pudo crear el bloque — ${blockErr?.message ?? "sin datos"}`);
      continue;
    }
    d.createdBlockId = created.id;

    const rows = d.peldanos.map((p) => ({
      block_id: created.id,
      variation_index: p.variationIndex,
      description: p.notation,
      structure: p.structure as unknown as Json,
      structure_status: "parsed",
      peldano_locked: false,
      // `machine_generated`: estos peldaños se DERIVAN del ancla escalándola
      // por nivel. Este script los insertó el 2026-07-29 sin `source`, y por
      // la convención de entonces (NULL = del entrenador) la familia entera
      // pasó por suya hasta que la migración 20260812120000 los reetiquetó a
      // mano, catorce días después. Declararlo aquí es lo que evita repetirlo.
      source: "machine_generated",
    }));
    const { error: wErr } = await supabase.from("workouts").insert(rows);
    if (wErr) {
      console.log(`  ✗ N${d.levelN}: bloque #${created.id} creado pero fallaron los peldaños — ${wErr.message}`);
      continue;
    }
    console.log(`  ✓ N${d.levelN}: bloque #${created.id} · ${d.peldanos[0].notation} · ${d.volumeM} m · ${d.peldanos.length} peldaño(s)`);
  }

  console.log("\n───────────────────────────────────────────────────────────────────────");
  console.log(
    `HECHO — familia ${familyId} · ${toCreate.filter((d) => d.createdBlockId).length}/${toCreate.length} niveles creados · ` +
      `${derived.filter((d) => d.existingBlockId).length} saltados (ya existían) · ${blocked.length} descartados por guardas.`,
  );
  console.log("El bloque canónico NO se ha modificado (salvo family_id). No se ha tocado ningún plan.");
  console.log("───────────────────────────────────────────────────────────────────────\n");

  printReviewChecklist({
    zoneCode,
    anchorLevelN,
    anchorPace,
    anchorNotation,
    peldanos,
    zoneDef,
    derived,
    canonicalId: canonical.id,
  });
}

/* ========================================================================== */
/* Nota de revisión + checklist                                               */
/* ========================================================================== */

function buildReviewNote(p: {
  canonicalId: number;
  anchorLevelN: number;
  anchorNotation: string;
  levelN: number;
  sendOffS: number | null;
  anchorPace: number | null;
  zoneCode: string;
  anchorDescriptions: string[];
}): string {
  const parts = [
    `PARA REVISIÓN DEL COACH — nivel generado por scripts/backfill-swim-z3-levels.ts.`,
    `Derivado del canónico #${p.canonicalId} (N${p.anchorLevelN}: ${p.anchorNotation}).`,
    `Dosis: nº de repes por la curva ${p.zoneCode} de defaultScalingRule anclada en N${p.anchorLevelN}.`,
  ];
  if (p.sendOffS && p.anchorPace) {
    parts.push(
      `Send-off: ${fmtSendOff(p.sendOffS)} = el del ancla escalado por level_thresholds.z4_pace_seconds (N${p.anchorLevelN} ${p.anchorPace}s → N${p.levelN}).`,
    );
  }
  parts.push(
    `La familia NO tiene scaling_rule calibrada (${p.zoneCode} no es tier medido): propagar desde aquí abortaría. Revisa dosis y send-off antes de calibrarla.`,
  );
  if (p.anchorDescriptions.every((d) => d.trim().toLowerCase() === "crol")) {
    parts.push(`El ancla describe sus peldaños solo como "crol" (sin notación): revisa también el original.`);
  }
  return parts.join(" ");
}

function printReviewChecklist(p: {
  zoneCode: string;
  anchorLevelN: number;
  anchorPace: number | null;
  anchorNotation: string;
  peldanos: Array<{ id: number; description: string; structure: unknown }>;
  zoneDef: { zone_code: string; pct_low: number; pct_high: number } | null;
  derived: DerivedLevel[];
  canonicalId: number;
}): void {
  console.log("QUÉ DEBE REVISAR EL COACH");
  console.log("───────────────────────────────────────────────────────────────────────");

  let i = 1;

  // (a) Coherencia del send-off con la banda de la zona.
  if (p.zoneDef && p.anchorPace) {
    const fastest = p.anchorPace / p.zoneDef.pct_high;
    const slowest = p.anchorPace / p.zoneDef.pct_low;
    console.log(
      `${i++}. SEND-OFF vs BANDA DE ${p.zoneCode}. El ancla #${p.canonicalId} sale con c/${fmtSendOff(p.anchorPace)} ` +
        `= exactamente su ritmo UMBRAL de nivel (level_thresholds N${p.anchorLevelN} = ${p.anchorPace}s/100m).`,
    );
    console.log(
      `   Pero ${p.zoneCode} es ${p.zoneDef.pct_low}-${p.zoneDef.pct_high} de la velocidad umbral → un 100 en ${p.zoneCode} a N${p.anchorLevelN} ` +
        `se nada entre ${fmtSendOff(Math.round(fastest))} y ${fmtSendOff(Math.round(slowest))}: con ese send-off el descanso es CERO (o negativo).`,
    );
    console.log(
      `   Los niveles generados TRANSPORTAN esa misma relación (no la corrigen: el ancla no se toca). Si el reloj está mal, corrígelo en el ancla y vuelve a lanzar.`,
    );
  }

  // (b) Escalera de peldaños muerta.
  const notations = p.peldanos.map((w) => (isValidStructure(w.structure) ? stringifyStructure(w.structure, "natacion") : "?"));
  if (notations.length > 1 && new Set(notations).size === 1) {
    console.log(
      `${i++}. ESCALERA DE PELDAÑOS MUERTA. Los ${p.peldanos.length} peldaños del ancla son IDÉNTICOS ("${notations[0]}"): ` +
        `no hay progresión dentro del bloque. Se han replicado tal cual en cada nivel (no se inventa una progresión que el ancla no tiene).`,
    );
  }

  // (c) Descripciones degeneradas del ancla.
  if (p.peldanos.some((w) => !/\d/.test(w.description))) {
    console.log(
      `${i++}. DESCRIPCIONES DEL ANCLA. Sus peldaños se describen como "${p.peldanos[0].description}" (sin notación). ` +
        `En los niveles nuevos la descripción es la notación real; el ancla sigue como estaba.`,
    );
  }

  // (d) Colisiones de dosis.
  const byVol = new Map<number, number[]>();
  for (const d of p.derived) {
    if (d.fails.length > 0) continue;
    byVol.set(d.volumeM, [...(byVol.get(d.volumeM) ?? []), d.levelN]);
  }
  const collisions = [...byVol.entries()].filter(([, ns]) => ns.length > 1);
  if (collisions.length > 0) {
    console.log(
      `${i++}. COLISIONES DE DOSIS: ${collisions.map(([v, ns]) => `${ns.map((n) => `N${n}`).join("=")} (${v} m)`).join(", ")}. ` +
        `Son el redondeo a repes enteras de la curva ${p.zoneCode} (heurística NO validada). Ajústalo si tu escalera los distingue.`,
    );
  }

  // (e) La familia queda sin regla.
  console.log(
    `${i++}. LA FAMILIA QUEDA SIN scaling_rule (a propósito). ${p.zoneCode} no tiene tabla medida, y la palanca del send-off ` +
      `NO cabe en una scaling_rule: si calibras una regla y propagas, los 10 niveles volverían al send-off del ancla. ` +
      `Calíbrala solo cuando el reloj por nivel esté resuelto.`,
  );

  console.log("───────────────────────────────────────────────────────────────────────\n");
}

main().catch((err) => {
  console.error("\nError fatal:", err);
  process.exit(1);
});
