/**
 * fix-swim-z3-rest-based-send-offs.ts — Recalcula la SALIDA de los 9 niveles
 * GENERADOS de la familia natación · Z3 · desarrollo_activar (bloques
 * 524-532) con la arquitectura que respalda la literatura, en vez del
 * artefacto que dejó `backfill-swim-z3-levels.ts` (ver su cabecera): ese
 * script observó que la salida del ancla (bloque 512, 105 s) coincidía
 * EXACTAMENTE con `level_thresholds.z4_pace_seconds` de N3 y trató esa
 * coincidencia como intención de diseño, propagándola a los 10 niveles con
 * `send_off(n) = send_off(ancla) × pace(n) / pace(ancla)`. Como esa "pace" es
 * la de UMBRAL (Z4) y el bloque es de Z3 (más lento), el resultado medido es
 * descanso 0 EXACTO a ritmo Z4 y NEGATIVO a ritmo Z3 en los 10 niveles — un
 * entreno inejecutable en todos ellos.
 *
 * ## Arquitectura (memoria del proyecto `research/descanso-por-zonas-y-
 * salida-en-nado`, brief de literatura ya cerrado — NO se re-investiga aquí)
 *
 *   salida = tiempo_estimado_repe(ritmo_Z3, distancia) + descanso_objetivo(Z3, distancia)
 *
 * redondeado a 5 s (reloj de piscina). Cada término:
 *
 * 1. `tiempo_estimado_repe`: el ritmo Z3 REAL del nivel, no el de Z4. Se
 *    deriva de `level_thresholds.z4_pace_seconds` (el umbral) + la banda de
 *    Z3 en `zone_definitions` (pct_low/pct_high, fracción de VELOCIDAD) vía
 *    `computePaceZone` (`lib/zones.ts` — la MISMA función que usa
 *    `getAthleteZones` para calcular las 8 zonas de un atleta real; no se
 *    reinventa el cálculo). Z3 es una BANDA (0.850-0.940 en este catálogo),
 *    no un punto: aquí se usa el PUNTO MEDIO de la banda como "el" ritmo Z3
 *    del nivel — mismo criterio implícito que ya tiene
 *    `level_thresholds.z4_pace_seconds` (el centro de la banda Z4,
 *    0.940-1.050, es ≈1.0 — coincide con el umbral que la columna nombra).
 *    ESTO ES UNA DECISIÓN, no un hecho: la literatura da un RANGO, no un
 *    punto (memoria, hallazgo 7 y hueco honesto 5). Si el coach prefiere
 *    anclar al extremo RÁPIDO de Z3 (pct_high, el borde más exigente) o al
 *    LENTO (pct_low, el más suave), es cambiar una constante en este script
 *    (`Z3_BAND_POINT`, abajo) y volver a correrlo.
 * 2. `descanso_objetivo(Z3, 100m)`: `restSecondsForRep(100, "Z3")` de
 *    `lib/ai/swim/session-validity.ts` — el módulo COMPARTIDO de generación
 *    Y verificación. Con el multiplicador CODIFICADO
 *    (`ZONE_REST_MULTIPLIER.Z3 = 1.0`) da 15 s. Ese mismo módulo documenta
 *    un valor MEDIDO del histórico del entrenador (0.67, n=14, ≈10 s) que NO
 *    está activo en el multiplicador — la consigna de esta tarea es no
 *    recalibrar esa constante por cuenta propia, así que este script usa la
 *    función TAL COMO ESTÁ (1.0 → 15 s); se documenta aquí cuál se usó y por
 *    qué. Ambos valores (15 s y ~10 s) caen dentro del rango Maglischo En-1
 *    (10-30 s) y por encima del PISO investigado (10 s, `ZONE_REST_FLOOR_S.Z3`).
 *
 * ## Actualización 2026-08-12 — el bloque 512 deja de ser intocable
 *
 * Cuando este script se escribió (29-jul→11-ago), el bloque 512 (N3, el
 * "ancla" histórica de la familia) se calculaba solo para PRESENTAR su
 * descanso implícito, nunca para corregirlo: estaba marcado `source IS NULL`
 * (= "del entrenador" en este catálogo) y el coach no había confirmado si esa
 * prescripción era su literal. Esa confirmación ya llegó (memoria del
 * proyecto entrenos-online, topic_key `catalogo/bloque-512-y-bloques-sin-
 * familia`): la coordenada natación×Z3×desarrollo_activar NO existe en
 * `Biblioteca de entrenamientos.xlsx` (0 celdas, diff MD5-verificado,
 * `docs/specs/autoria-directa-entrenador/diff-excel-vs-bd.md`), y su
 * `description` original ("crol", sin un solo número) no pudo producir la
 * estructura real (8×100 Z3, salida 105 s) por la única vía manual de
 * creación (`upsertCellCore` deriva `structure` DEL MISMO texto). No es
 * autoría directa del entrenador. Desde esta revisión, el bloque 512 se
 * calcula con la MISMA fórmula que los otros 9 — ya no hay caso especial: el
 * concepto `isAnchor` de versiones previas de este fichero pasa a ser una
 * etiqueta de presentación (qué bloque era el ancla histórica), no una
 * puerta que salta el cálculo, el guardarraíl o el round-trip.
 *
 * ## Guardarraíl duro (nuevo, reutilizable — NO vive solo en este script)
 *
 * `isRestBelowZoneFloor` (`session-validity.ts`): si el descanso implícito
 * de la salida calculada cae por debajo del piso de la zona, la fila se
 * marca INVÁLIDA y NO se escribe (aborta y avisa, nunca escribe algo
 * inejecutable). Con los números reales de esta familia ninguna fila lo
 * dispara (~13-17 s, ver tabla al correr el script), pero el guardarraíl es
 * lo que impide que el PRÓXIMO backfill repita este bug en silencio — está
 * cubierto por test en `session-validity.test.ts`, no solo aquí.
 *
 * ## Qué NO hace este script
 *
 * - NO escribe en la base de datos. Es DRY-RUN puro: calcula, verifica e
 *   imprime la tabla antes/después (incluye la notación vieja→nueva y qué
 *   pasa con los peldaños gemelos). La escritura real vive en la migración
 *   SQL hermana (`supabase/migrations/*_fix_swim_z3_desarrollo_activar_
 *   send_offs.sql`), con sus propias guardas de conteo/contenido antes de
 *   tocar una fila — los valores de esa migración se derivaron de correr
 *   ESTE script y se pueden re-auditar volviendo a correrlo.
 * - NO cambia la dosis (nº de repeticiones 6→14 por nivel, 8 para N3): esa progresión
 *   ya estaba bien derivada por `backfill-swim-z3-levels.ts` y no es el bug.
 *
 * ## Uso
 *
 *   npx dotenvx run -f .env.local -- npx tsx scripts/fix-swim-z3-rest-based-send-offs.ts
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { computePaceZone } from "@/lib/zones";
import {
  restSecondsForRep,
  isRestBelowZoneFloor,
  ZONE_REST_MULTIPLIER,
  ZONE_REST_FLOOR_S,
} from "@/lib/ai/swim/session-validity";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { stringifyStructure } from "@/lib/workouts/stringify";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

const ANCHOR_BLOCK_ID = 512;
const GENERATED_BLOCK_IDS = [524, 525, 526, 527, 528, 529, 530, 531, 532] as const;
const ALL_BLOCK_IDS: number[] = [ANCHOR_BLOCK_ID, ...GENERATED_BLOCK_IDS];
/** Toda la familia trabaja en repes de 100 m — verificado contra BD (no varía por nivel). */
const DISTANCE_M = 100;
const ZONE_CODE = "Z3";

/**
 * Punto de la banda Z3 usado como "el" ritmo Z3 de un nivel. 'mid' = punto
 * medio de pct_low/pct_high (la decisión de este script — ver cabecera).
 * 'fast' = pct_high (borde más exigente/rápido de Z3). 'slow' = pct_low
 * (borde más suave). Cambiar esto es la palanca si el coach prefiere anclar
 * a un extremo de la banda en vez del centro.
 */
const Z3_BAND_POINT: "mid" | "fast" | "slow" = "mid";

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/**
 * JSON canónico (claves ordenadas recursivamente). El `jsonb` que devuelve
 * Postgres conserva el orden de inserción de sus claves (p.ej.
 * `{reps, type, children}`), mientras que el parser emite las suyas en OTRO
 * orden (`{type, reps, children}`) — un `JSON.stringify` a secas compararía
 * dos estructuras IDÉNTICAS como distintas. Mismo fix que
 * `backfill-swim-z3-levels.ts` (que documenta este mismo gotcha).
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

function buildSupabaseClient(): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
}

/** segundos → `M'SS"` (mismo formato sin padding que `formatSeconds` de lib/workouts/stringify.ts). */
function fmtSendOff(s: number): string {
  const r = Math.round(s);
  const m = Math.floor(r / 60);
  const sec = r % 60;
  if (m === 0) return `${sec}"`;
  if (sec === 0) return `${m}'`;
  return `${m}'${sec}"`;
}

function fmtSigned(s: number): string {
  const r = Math.round(s * 10) / 10;
  return r >= 0 ? `+${r.toFixed(1)}` : r.toFixed(1);
}

interface RawWorkoutRow {
  id: number;
  variation_index: number | null;
  description: string;
  structure: unknown;
  source: string | null;
}

interface BlockRow {
  blockId: number;
  levelN: number;
  workouts: Array<{
    workoutId: number;
    variationIndex: number | null;
    description: string;
    structure: WorkoutStructure;
    source: string | null;
  }>;
}

async function main() {
  const supabase = buildSupabaseClient();

  console.log("\n═══════════════════════════════════════════════════════════════════════");
  console.log("FIX SEND-OFFS — natación · Z3 · desarrollo_activar (bloques 512, 524-532)");
  console.log("DRY RUN — este script NUNCA escribe. La escritura vive en la migración SQL.");
  console.log("═══════════════════════════════════════════════════════════════════════");

  /* ── 1. Disciplina + niveles ────────────────────────────────────────────── */
  const { data: discRow, error: discErr } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", "natacion")
    .single();
  if (discErr || !discRow) throw new Error(`No se encontró la disciplina 'natacion': ${discErr?.message}`);

  const { data: levelRows, error: lvlErr } = await supabase.from("athlete_levels").select("id, n").order("n");
  if (lvlErr || !levelRows?.length) throw new Error(`No se pudieron leer athlete_levels: ${lvlErr?.message}`);
  const nByLevelId = new Map<number, number>(levelRows.map((l) => [l.id, l.n]));

  /* ── 2. level_thresholds.z4_pace_seconds por nivel ──────────────────────── */
  const { data: thresholdRows, error: thErr } = await supabase
    .from("level_thresholds")
    .select("level_id, z4_pace_seconds")
    .eq("discipline_id", discRow.id);
  if (thErr) throw new Error(`level_thresholds: ${thErr.message}`);
  const z4PaceByN = new Map<number, number>();
  for (const t of thresholdRows ?? []) {
    const n = nByLevelId.get(t.level_id);
    if (n && typeof t.z4_pace_seconds === "number") z4PaceByN.set(n, Number(t.z4_pace_seconds));
  }
  if (z4PaceByN.size !== 10) {
    throw new Error(`Se esperaban 10 level_thresholds de natación con z4_pace_seconds, se leyeron ${z4PaceByN.size}.`);
  }

  /* ── 3. zone_definitions Z3 (natación) ──────────────────────────────────── */
  const { data: zoneDefRow, error: zdErr } = await supabase
    .from("zone_definitions")
    .select("pct_low, pct_high")
    .eq("discipline_id", discRow.id)
    .eq("zone_code", ZONE_CODE)
    .single();
  if (zdErr || !zoneDefRow) throw new Error(`No se encontró zone_definitions para ${ZONE_CODE}/natación: ${zdErr?.message}`);
  const pctLow = Number(zoneDefRow.pct_low);
  const pctHigh = Number(zoneDefRow.pct_high);

  /* ── 4. Bloques + peldaños (512 ancla + 524-532 generados) ─────────────── */
  const { data: blockRows, error: blkErr } = await supabase
    .from("workout_blocks")
    .select("id, level_id, workouts(id, variation_index, description, structure, source)")
    .in("id", ALL_BLOCK_IDS);
  if (blkErr) throw new Error(`workout_blocks: ${blkErr.message}`);
  if (!blockRows || blockRows.length !== ALL_BLOCK_IDS.length) {
    throw new Error(`Se esperaban ${ALL_BLOCK_IDS.length} bloques, se leyeron ${blockRows?.length ?? 0}.`);
  }

  const blocks: BlockRow[] = blockRows.map((b) => {
    // El tipado de Supabase para la relación inversa workouts no siempre
    // infiere bien este patrón de select (mismo caso que rung-generator.ts /
    // hardness-validate.ts) — se valida campo a campo en vez de forzar el tipo.
    const raw = b as unknown as { id: number; level_id: number; workouts: RawWorkoutRow[] | RawWorkoutRow };
    const workoutRows = Array.isArray(raw.workouts) ? raw.workouts : raw.workouts ? [raw.workouts] : [];
    return {
      blockId: raw.id,
      levelN: nByLevelId.get(raw.level_id)!,
      workouts: workoutRows
        .map((w) => ({
          workoutId: w.id,
          variationIndex: w.variation_index,
          description: w.description,
          structure: w.structure as WorkoutStructure,
          source: w.source,
        }))
        .sort((a, b2) => (a.variationIndex ?? 99) - (b2.variationIndex ?? 99)),
    };
  });
  blocks.sort((a, b) => a.levelN - b.levelN);

  /* ── 5. Descanso objetivo (constante: toda la familia son repes de 100m) ── */
  const targetRestS = restSecondsForRep(DISTANCE_M, ZONE_CODE);
  console.log(
    `\nDescanso objetivo Z3/100m: restSecondsForRep(100,"Z3") = ${targetRestS}s ` +
      `(ZONE_REST_MULTIPLIER.Z3 codificado = ${ZONE_REST_MULTIPLIER.Z3} — NO el 0.67 medido del histórico ` +
      `documentado en el mismo módulo; ver cabecera de este script para el porqué de no recalibrarlo aquí). ` +
      `Piso investigado Z3: ${ZONE_REST_FLOOR_S.Z3}s.`,
  );
  console.log(`Banda Z3 (zone_definitions): pct_low=${pctLow} pct_high=${pctHigh}. Punto usado para "ritmo Z3": ${Z3_BAND_POINT}.`);

  /* ── 6. Calcular por nivel ───────────────────────────────────────────────── */
  interface Computed {
    levelN: number;
    blockId: number;
    /** ¿Era el ancla histórica (bloque 512)? Solo etiqueta de presentación — ya no gatea el cálculo (ver "Actualización 2026-08-12" en la cabecera). */
    wasHistoricAnchor: boolean;
    reps: number;
    z4Pace: number;
    z3Pace: number;
    oldSendOff: number;
    newSendOff: number;
    oldRestZ3: number;
    oldRestZ4: number;
    newRestZ3: number;
    newRestZ4: number;
    guardFail: boolean;
    oldNotation: string;
    newNotation: string;
    workoutIdKeep: number;
    workoutIdDrop: number | null;
    duplicateTwins: boolean;
  }

  const results: Computed[] = [];

  for (const block of blocks) {
    const z4Pace = z4PaceByN.get(block.levelN);
    if (!z4Pace) throw new Error(`Sin z4_pace_seconds para N${block.levelN}.`);
    const { slowest, fastest } = computePaceZone(z4Pace, pctLow, pctHigh);
    const z3Pace = Z3_BAND_POINT === "mid" ? (slowest + fastest) / 2 : Z3_BAND_POINT === "fast" ? fastest : slowest;

    const primary = block.workouts.find((w) => w.variationIndex === 1) ?? block.workouts[0];
    const secondary = block.workouts.find((w) => w.variationIndex === 2) ?? null;
    if (!primary || !isValidStructure(primary.structure)) {
      throw new Error(`Bloque ${block.blockId}: peldaño principal sin estructura válida.`);
    }
    const leaf = primary.structure.steps[0]?.children?.[0] ?? primary.structure.steps[0];
    const reps = primary.structure.steps[0]?.reps ?? 1;
    const oldSendOff = leaf?.send_off_s;
    if (typeof oldSendOff !== "number") throw new Error(`Bloque ${block.blockId}: sin send_off_s en el peldaño principal.`);

    const wasHistoricAnchor = block.blockId === ANCHOR_BLOCK_ID;
    const rawNew = z3Pace + targetRestS;
    const newSendOff = Math.max(5, Math.round(rawNew / 5) * 5);

    const duplicateTwins =
      secondary != null &&
      secondary.description.trim() === primary.description.trim() &&
      canonicalJson(secondary.structure) === canonicalJson(primary.structure);

    // Estructura NUEVA: mismos reps (dosis intacta), solo cambia send_off_s.
    const newStructure = clone(primary.structure);
    const newLeaf = newStructure.steps[0]?.children?.[0] ?? newStructure.steps[0];
    if (newLeaf) newLeaf.send_off_s = newSendOff;
    const newNotation = stringifyStructure(newStructure, "natacion");

    // Round-trip: la notación nueva debe re-parsear a la MISMA estructura
    // (mismo criterio que verifyDerived en backfill-swim-z3-levels.ts).
    const reparsed = parseWorkoutDescription(newNotation, "natacion");
    const roundTripOk =
      reparsed.status === "parsed" &&
      !!reparsed.structure &&
      canonicalJson(reparsed.structure.steps) === canonicalJson(newStructure.steps);
    if (!roundTripOk) {
      throw new Error(`Bloque ${block.blockId}: la notación nueva "${newNotation}" no re-parsea limpia — ABORTA, no se usa.`);
    }

    const newRestZ3 = newSendOff - z3Pace;
    const newRestZ4 = newSendOff - z4Pace;
    const guardFail = isRestBelowZoneFloor(newRestZ3, ZONE_CODE);

    results.push({
      levelN: block.levelN,
      blockId: block.blockId,
      wasHistoricAnchor,
      reps,
      z4Pace,
      z3Pace,
      oldSendOff,
      newSendOff,
      oldRestZ3: oldSendOff - z3Pace,
      oldRestZ4: oldSendOff - z4Pace,
      newRestZ3,
      newRestZ4,
      guardFail,
      oldNotation: primary.description,
      newNotation,
      workoutIdKeep: primary.workoutId,
      workoutIdDrop: secondary?.workoutId ?? null,
      duplicateTwins,
    });
  }

  /* ── 7. Tabla ─────────────────────────────────────────────────────────── */
  console.log(
    "\n───────────────────────────────────────────────────────────────────────────────────────────────────",
  );
  console.log(
    "Nivel │ reps │ salida VIEJA │ salida NUEVA │ desc.impl.Z3 (viejo→nuevo) │ desc.impl.Z4 (viejo→nuevo) │ estado",
  );
  console.log(
    "──────┼──────┼──────────────┼──────────────┼────────────────────────────┼────────────────────────────┼────────",
  );
  for (const r of results) {
    const estado = r.guardFail
      ? "DESCARTADA (bajo el piso)"
      : r.oldSendOff === r.newSendOff
        ? "ya corregido (sin cambio)"
        : "corregir";
    console.log(
      `N${String(r.levelN).padEnd(3)} │ ${String(r.reps).padStart(4)} │ ${fmtSendOff(r.oldSendOff).padStart(12)} │ ` +
        `${fmtSendOff(r.newSendOff).padStart(12)} │ ${fmtSigned(r.oldRestZ3).padStart(6)}→${fmtSigned(r.newRestZ3).padStart(6)}s        │ ` +
        `${fmtSigned(r.oldRestZ4).padStart(6)}→${fmtSigned(r.newRestZ4).padStart(6)}s        │ ${estado}`,
    );
  }
  console.log(
    "───────────────────────────────────────────────────────────────────────────────────────────────────",
  );

  /* ── 8. Notación vieja → nueva, por bloque ───────────────────────────── */
  console.log("\nNOTACIÓN (vieja → nueva) por bloque:");
  for (const r of results) {
    const tag = r.wasHistoricAnchor ? " (ex-ancla histórica)" : "";
    if (r.oldNotation === r.newNotation) {
      console.log(`  #${r.blockId} N${r.levelN}${tag}: "${r.oldNotation}" (sin cambio, ya corregido)`);
      continue;
    }
    console.log(`  #${r.blockId} N${r.levelN}${tag}: "${r.oldNotation}" -> "${r.newNotation}"`);
  }

  /* ── 9. Duplicación de peldaños ──────────────────────────────────────── */
  console.log("\nDUPLICACIÓN DE PELDAÑOS (colapso a un solo peldaño donde había 2 idénticos):");
  for (const r of results) {
    if (r.workoutIdDrop == null) {
      console.log(`  #${r.blockId} N${r.levelN}: sin 2º peldaño (ya colapsado) · workout #${r.workoutIdKeep}`);
      continue;
    }
    console.log(
      `  #${r.blockId} N${r.levelN}: gemelos=${r.duplicateTwins} · conservar workout #${r.workoutIdKeep} (vi=1) · ` +
        `retirar #${r.workoutIdDrop} (vi=2)`,
    );
  }

  /* ── 10. Guardarraíl ─────────────────────────────────────────────────── */
  const failed = results.filter((r) => r.guardFail);
  console.log(
    `\nGUARDARRAÍL (piso Z3 = ${ZONE_REST_FLOOR_S.Z3}s): ${
      failed.length === 0 ? "TODAS las filas generadas pasan" : `${failed.length} filas por DEBAJO del piso — no se escribirían`
    }.`,
  );
  for (const f of failed) {
    console.log(`  x N${f.levelN}: descanso implícito ${fmtSigned(f.newRestZ3)}s < piso ${ZONE_REST_FLOOR_S.Z3}s`);
  }

  console.log("\n(Fin — dry run. La escritura real vive en la migración SQL hermana.)\n");
}

main().catch((err) => {
  console.error("\nError fatal:", err);
  process.exit(1);
});
