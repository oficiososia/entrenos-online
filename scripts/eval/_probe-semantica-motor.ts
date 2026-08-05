/**
 * PROBE end-to-end de LA SEMÁNTICA EN EL MOTOR (BD REAL, solo LECTURA).
 *
 * Simula la escalera de un plan de 12 semanas (patrón 4 carga + 1 descarga ×2,
 * más 2 de cierre) sobre celdas REALES del catálogo, con los peldaños y la
 * dureza tal cual están en Supabase, y compara lo que el motor entregaba ANTES
 * (rampa por dureza para todo) con lo que entrega AHORA (política por
 * semántica):
 *
 *   A. nado Z6 · ROTACIÓN  (blocks 114 y 144) → deben salir formas DISTINTAS.
 *   B. carrera Z3 · RAMPA  (blocks 18 y 8)    → debe salir una ESCALERA.
 *   C. la celda `creciente` de contraste       → el índice no puede retroceder.
 *
 * DRY-RUN ESTRICTO: no se escribe NADA. No se crea plan, no se tocan
 * `workout_assignments`. Lo único que viaja a BD son SELECT sobre `workouts` y
 * `workout_blocks`; la simulación de la escalera corre en memoria con las MISMAS
 * funciones puras que usa `assignCatalogWorkouts` (`selectRungBySemantics` y
 * `selectRungByHardness`), así que lo que se mide aquí es exactamente lo que el
 * motor hará en producción.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_probe-semantica-motor.ts
 *
 * Fichero TEMPORAL de verificación (prefijo `_`).
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parseProgressionSemantics, type ProgressionSemantics } from "@/lib/periodization/progression-semantics";
import { selectRungByHardness, type RungLike } from "@/lib/periodization/select-rung-by-hardness";
import { selectRungBySemantics } from "@/lib/periodization/select-rung-by-semantics";
import type { PlanPhase } from "@/lib/periodization/discipline-volume";

/** Celdas de la prueba, con lo que se espera de cada una. */
const CELDAS: Array<{ blockId: number; etiqueta: string; espera: "rotacion" | "rampa" | "creciente" }> = [
  { blockId: 114, etiqueta: "nado Z6 · desarrollo_activar · N10 (la MESETA)", espera: "rotacion" },
  { blockId: 144, etiqueta: "nado Z6 · mantenimiento · N10 (rotación con relieve)", espera: "rotacion" },
  { blockId: 18, etiqueta: "carrera Z3 · mantenimiento · N8 (la del dictado)", espera: "rampa" },
  { blockId: 8, etiqueta: "carrera Z3 · desarrollo_activar · N8", espera: "rampa" },
  { blockId: 533, etiqueta: "carrera Z4 · progresión a máximo volumen · N1", espera: "creciente" },
  // El caso límite del eje ciego: corr(vi, dureza) = −0,981 contra
  // corr(vi, volumen) = +0,985. La dureza corre EXACTAMENTE al revés que el
  // volumen, así que rampar dureza aquí es retroceder en volumen peldaño a
  // peldaño. Es la demostración en vivo de por qué `creciente` va por índice.
  { blockId: 286, etiqueta: "bici Z8 · N10 (dureza −0,98 vs volumen +0,99)", espera: "creciente" },
];

/**
 * 12 semanas: 4 carga + descarga, 4 carga + descarga, 2 carga. Es el ciclo de
 * carga real de la base del plan `Ironman Vitoria 2027` (patrón 4+1).
 */
const SEMANAS = [
  false, false, false, false, true,
  false, false, false, false, true,
  false, false,
] as const;
const LOAD_WEEKS = 4;
const FASE: PlanPhase = "build";

/**
 * Cliente SIN el genérico `Database` a propósito: `lib/database.types.ts` se
 * generó ANTES de la migración de `workout_blocks.progression_semantics`, así
 * que el cliente tipado rechaza en compilación un SELECT de esa columna (que en
 * BD existe y tiene 322 filas). El código de producción no sufre esto —
 * `assignCatalogWorkouts` habla con Supabase por `SupabaseLike`, que no usa los
 * tipos generados—, pero este probe sí, y regenerar el fichero de tipos es un
 * cambio de otro alcance. Se tipan a mano las dos filas que se leen, abajo.
 */
function sb(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

/** Lo que se lee de `workout_blocks` (tipado a mano, ver `sb()`). */
interface BlockRow {
  id: number;
  progression_semantics: unknown;
  hardness_span: number | string | null;
}
/** Lo que se lee de `workouts` (tipado a mano, ver `sb()`). */
interface WorkoutRow {
  id: number;
  block_id: number;
  variation_index: number | null;
  hardness: number | string | null;
  description: string | null;
}

const line = (t = "") => console.log(t);
function header(t: string) {
  line("=".repeat(78));
  line(t);
  line("=".repeat(78));
}

interface Celda {
  blockId: number;
  etiqueta: string;
  espera: string;
  rungs: RungLike[];
  descripcion: Map<number, string>;
  semantics: ProgressionSemantics | null;
  hardnessSpan: number | null;
}

async function cargar(db: SupabaseClient): Promise<Celda[]> {
  const ids = CELDAS.map((c) => c.blockId);
  const { data: blocksData, error: bErr } = await db
    .from("workout_blocks")
    .select("id, progression_semantics, hardness_span")
    .in("id", ids);
  if (bErr) throw new Error(`workout_blocks: ${bErr.message}`);
  const { data: workoutsData, error: wErr } = await db
    .from("workouts")
    .select("id, block_id, variation_index, hardness, description")
    .in("block_id", ids)
    .not("variation_index", "is", null)
    .order("variation_index");
  if (wErr) throw new Error(`workouts: ${wErr.message}`);
  const blocks = (blocksData ?? []) as BlockRow[];
  const workouts = (workoutsData ?? []) as WorkoutRow[];

  return CELDAS.map((c) => {
    const b = blocks.find((x) => x.id === c.blockId);
    const propios = workouts.filter((w) => w.block_id === c.blockId);
    return {
      ...c,
      rungs: propios.map((w) => ({
        workoutId: w.id,
        variationIndex: w.variation_index,
        hardness: w.hardness == null ? null : Number(w.hardness),
      })),
      descripcion: new Map(propios.map((w) => [w.variation_index!, (w.description ?? "").slice(0, 46)])),
      semantics: parseProgressionSemantics(b?.progression_semantics),
      hardnessSpan: b?.hardness_span == null ? null : Number(b.hardness_span),
    };
  });
}

interface Tirada {
  picks: number[];
  hardness: Array<number | null>;
  policies: string[];
  reasons: string[];
}

/** Simula las 12 semanas con la política NUEVA (o con la vieja si `legacy`). */
function simular(celda: Celda, legacy: boolean): Tirada {
  const out: Tirada = { picks: [], hardness: [], policies: [], reasons: [] };
  const ledger: number[] = [];
  let prev: number | null = null;
  let target: number | null = null;
  let topUses = 0;

  SEMANAS.forEach((deload, i) => {
    const base = {
      rungs: celda.rungs,
      deload,
      phase: FASE,
      loadWeeksInBlock: LOAD_WEEKS,
      weekInBlock: i + 1,
      previousVariationIndex: prev,
      previousTargetHardness: target,
      topRungUses: topUses,
      cellHardnessSpan: celda.hardnessSpan,
    };
    const sel = legacy
      ? selectRungByHardness(base)
      : selectRungBySemantics({
          ...base,
          semantics: celda.semantics,
          recentVariationIndexes: ledger,
          // La MISMA semilla por ordinal de sesión del motor real
          // (`weekIndex + sessionIdx*37`), con una sesión por semana.
          seed: i,
        });
    if (!sel) throw new Error(`sin peldaño en el block ${celda.blockId}`);
    out.picks.push(sel.rung.variationIndex!);
    out.hardness.push(sel.deliveredHardness);
    out.policies.push("policy" in sel ? sel.policy : "legacy");
    out.reasons.push(sel.reason);
    ledger.push(sel.rung.variationIndex!);
    prev = sel.weekVariationIndex;
    target = sel.weekTargetHardness;
    if (sel.usedTopRung) topUses += 1;
  });
  return out;
}

const fmtH = (h: number | null) => (h == null ? "  —  " : h.toFixed(3));

function pintar(celda: Celda, t: Tirada, titulo: string) {
  line(`  ${titulo}`);
  line(`    peldaños : ${t.picks.map((p) => String(p).padStart(2)).join(" ")}   (distintos: ${new Set(t.picks).size}/${celda.rungs.length})`);
  line(`    dureza   : ${t.hardness.map((h) => fmtH(h)).join(" ")}`);
  const pol = [...new Set(t.policies)].join(", ");
  line(`    política : ${pol}`);
}

async function main() {
  const db = sb();
  header("PROBE — el motor lee la semántica del catálogo (BD real, DRY-RUN)");
  line(`Plan simulado: ${SEMANAS.length} semanas, patrón 4 carga + 1 descarga, fase '${FASE}'.`);
  line("Nada se escribe: solo SELECT sobre workouts / workout_blocks.");
  line();

  const celdas = await cargar(db);
  let fallos = 0;

  for (const celda of celdas) {
    header(`block ${celda.blockId} — ${celda.etiqueta}`);
    if (celda.rungs.length === 0) {
      line("  ⚠ sin peldaños en la espina; se salta");
      continue;
    }
    const s = celda.semantics;
    line(
      `  semántica: ${s ? `${s.direccion} · ${s.volumenZona} · confianza ${s.confianza}` : "AUSENTE / ilegible"}` +
        `  ·  ${celda.rungs.length} peldaños, ${celda.rungs.filter((r) => r.hardness != null).length} medidos`,
    );
    if (s?.perilla) line(`  perilla  : ${s.perilla.slice(0, 96)}`);
    line();

    const antes = simular(celda, true);
    const ahora = simular(celda, false);
    pintar(celda, antes, "ANTES (rampa por dureza para todo)");
    line();
    pintar(celda, ahora, "AHORA (política por semántica)");
    line();

    // ── VEREDICTO por tipo de celda ────────────────────────────────────────
    const distintasAhora = new Set(ahora.picks).size;
    const distintasAntes = new Set(antes.picks).size;
    if (celda.espera === "rotacion") {
      const okPolitica = ahora.policies.every((p) => p === "rotacion");
      // En rotación lo que se exige es VARIEDAD: más formas distintas que antes,
      // y sin repetir dentro de la ventana mientras queden formas sin usar.
      const okVariedad = distintasAhora > distintasAntes;
      const okDescarga = [4, 9].every((i) => {
        const h = ahora.hardness[i];
        const hPrev = ahora.hardness[i - 1];
        return h == null || hPrev == null || h <= hPrev;
      });
      line(`  VEREDICTO rotación: política ${okPolitica ? "OK" : "FALLA"} · variedad ${distintasAntes} → ${distintasAhora} formas ${okVariedad ? "OK" : "FALLA"} · descarga no sube ${okDescarga ? "OK" : "FALLA"}`);
      line(`  formas entregadas (peldaño → descripción):`);
      for (const vi of [...new Set(ahora.picks)].sort((a, b) => a - b)) {
        line(`     v${String(vi).padStart(2)}  ${celda.descripcion.get(vi) ?? ""}`);
      }
      if (!okPolitica || !okVariedad || !okDescarga) fallos += 1;
    } else if (celda.espera === "rampa") {
      const okPolitica = ahora.policies.every((p) => p === "rampa");
      const igualQueAntes = JSON.stringify(ahora.picks) === JSON.stringify(antes.picks);
      // Escalera = la dureza sube dentro de cada ciclo de carga.
      const sube = ahora.hardness[3]! > ahora.hardness[0]!;
      line(`  VEREDICTO rampa: política ${okPolitica ? "OK" : "FALLA"} · idéntica a antes ${igualQueAntes ? "OK (cero regresiones)" : "FALLA"} · escalera sube ${sube ? "OK" : "FALLA"}`);
      line(`  escalera entregada (semanas 1-5 del primer ciclo):`);
      for (let i = 0; i < 5; i++) {
        line(`     s${i + 1}${SEMANAS[i] ? " (REC)" : "     "}  v${String(ahora.picks[i]).padStart(2)}  h=${fmtH(ahora.hardness[i]!)}  ${celda.descripcion.get(ahora.picks[i]!) ?? ""}`);
      }
      if (!okPolitica || !igualQueAntes || !sube) fallos += 1;
    } else {
      const okPolitica = ahora.policies.every((p) => p === "creciente");
      // El volumen no puede retroceder fuera de la descarga.
      let retrocesos = 0;
      for (let i = 1; i < ahora.picks.length; i++) {
        if (!SEMANAS[i] && ahora.picks[i]! < ahora.picks[i - 1]!) retrocesos += 1;
      }
      let retrocesosAntes = 0;
      for (let i = 1; i < antes.picks.length; i++) {
        if (!SEMANAS[i] && antes.picks[i]! < antes.picks[i - 1]!) retrocesosAntes += 1;
      }
      line(`  VEREDICTO creciente: política ${okPolitica ? "OK" : "FALLA"} · retrocesos de volumen en carga: antes ${retrocesosAntes} → ahora ${retrocesos} ${retrocesos === 0 ? "OK" : "FALLA"}`);
      if (!okPolitica || retrocesos > 0) fallos += 1;
    }
    line();
  }

  header(fallos === 0 ? "TODAS LAS CELDAS PASAN" : `${fallos} CELDA(S) FALLAN`);
  process.exit(fallos === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
