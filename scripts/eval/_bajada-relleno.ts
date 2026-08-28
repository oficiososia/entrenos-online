/**
 * LAS FILAS CON EL RELLENO VIEJO `rest {distance_m: 1}`, una a una.
 *
 * El parser antiguo no sabía representar un descanso SIN medida (`/bajada`,
 * `r’:bajada`) y metía `distance_m = 1` de relleno. El parser de hoy emite el
 * DESCANSO ABIERTO de verdad (`structure.ts`, caso `rest`). Las `structure`
 * ya persistidas siguen con el relleno.
 *
 * Consecuencia medida aquí: `flatten` (lib/workouts/hardness.ts) solo marca
 * `abierto` cuando el `rest` no trae dosis en NINGUNA unidad, así que el
 * relleno lo esconde — `descansosAbiertos` sale 0 y `descansoAbiertoS` no
 * puede llegar nunca a esas filas.
 *
 * SOLO LECTURA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_bajada-relleno.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

const PAGINA = 1000;
const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

interface Fila {
  id: number;
  block_id: number;
  variation_index: number;
  description: string | null;
  structure: unknown;
  recovery_amount: number | null;
  density: number | null;
  hardness: number | null;
}

async function leerTodo<T>(tabla: "workouts" | "workout_blocks", cols: string): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGINA) {
    const { data, error } = await db.from(tabla).select(cols).order("id").range(from, from + PAGINA - 1);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    const page = (data ?? []) as unknown as T[];
    all.push(...page);
    if (page.length < PAGINA) break;
  }
  return all;
}

function rests(steps: readonly Step[], acc: Step[] = []): Step[] {
  for (const s of steps) {
    if (s.type === "rest") acc.push(s);
    if (s.children) rests(s.children, acc);
  }
  return acc;
}

const conRelleno = (st: WorkoutStructure | null) =>
  !!st?.steps &&
  rests(st.steps).filter(
    (s) => (s as { distance_m?: number }).distance_m === 1 && (s as { duration_s?: number }).duration_s == null,
  ).length;

const disciplinaDeCodigo = (c: string) =>
  c === "swim" ? "natacion" : c === "bike" ? "ciclismo" : c === "run" ? "carrera" : c;

async function main() {
  const filas = await leerTodo<Fila>(
    "workouts",
    "id, block_id, variation_index, description, structure, recovery_amount, density, hardness",
  );
  const bloques = await leerTodo<{ id: number; zone_id: number | null; discipline_id: number | null }>(
    "workout_blocks",
    "id, zone_id, discipline_id",
  );
  const { data: zonas } = await db.from("zones").select("id, code");
  const { data: discs } = await db.from("disciplines").select("id, code");
  const zc = new Map((zonas ?? []).map((z) => [z.id, z.code]));
  const dc = new Map((discs ?? []).map((d) => [d.id, d.code]));

  const afectadas = filas.filter((f) => conRelleno(f.structure as WorkoutStructure | null) > 0);
  console.log(`filas con el relleno viejo: ${afectadas.length} de ${filas.length}\n`);

  const porCoord = new Map<string, number>();
  let cambianAlReparsear = 0;
  let enMetros = 0;

  for (const f of afectadas) {
    const b = bloques.find((x) => x.id === f.block_id);
    const zona = b?.zone_id != null ? zc.get(b.zone_id) : undefined;
    const disc = disciplinaDeCodigo(b?.discipline_id != null ? (dc.get(b.discipline_id) ?? "?") : "?");
    const coord = `${disc}·${zona}`;
    porCoord.set(coord, (porCoord.get(coord) ?? 0) + 1);

    const guardada = f.structure as WorkoutStructure | null;
    const mG = measureHardness(guardada, { cellZone: zona });
    if (mG.unit === "m") enMetros++;
    const p = parseWorkoutDescription(f.description ?? "", disc);
    const mR = measureHardness(p.structure, { cellZone: zona });
    const cambia =
      Math.abs(mG.zoneSeconds - mR.zoneSeconds) > 1e-9 ||
      Math.abs(mG.recoverySeconds - mR.recoverySeconds) > 1e-9 ||
      Math.abs(mG.pieces - mR.pieces) > 1e-9 ||
      Math.abs(mG.continuity - mR.continuity) > 1e-9 ||
      Math.abs(mG.hardness - mR.hardness) > 1e-9 ||
      mG.measurable !== mR.measurable;
    if (cambia) cambianAlReparsear++;
    const rellenos = conRelleno(guardada);
    console.log(
      `${String(f.id).padStart(5)} b${String(f.block_id).padStart(3)} v${String(f.variation_index).padStart(2)} ${coord.padEnd(16)} rellenos=${rellenos} unidad=${mG.unit}` +
        `  abiertos G=${mG.descansosAbiertos} R=${mR.descansosAbiertos}${cambia ? "   << LA MEDIDA CAMBIA AL RE-PARSEAR" : ""}`,
    );
    if (cambia) {
      console.log(`        ${JSON.stringify((f.description ?? "").slice(0, 70))}`);
      console.log(
        `        GUARD zona ${mG.zoneSeconds} desc ${mG.recoverySeconds} piezas ${mG.pieces} cont ${mG.continuity.toFixed(4)} dur ${mG.hardness.toFixed(4)} medible=${mG.measurable}`,
      );
      console.log(
        `        REPAR zona ${mR.zoneSeconds} desc ${mR.recoverySeconds} piezas ${mR.pieces} cont ${mR.continuity.toFixed(4)} dur ${mR.hardness.toFixed(4)} medible=${mR.measurable}`,
      );
    }
  }

  console.log(`\nPor coordenada:`);
  for (const [c, n] of [...porCoord].sort((a, b) => b[1] - a[1])) console.log(`   ${c.padEnd(20)} ${n}`);
  console.log(`\nen unidad METROS (donde el relleno SÍ suma 1 m de recuperación falsa): ${enMetros}`);
  console.log(`la medida cambia al re-parsear en: ${cambianAlReparsear} de ${afectadas.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
