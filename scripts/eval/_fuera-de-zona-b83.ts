/**
 * LA ÚNICA ESCALERA QUE EMPEORA: b83 (ciclismo·Z5·desarrollo_habilidad·N10),
 * el `Puerto 4km sensacion PZ4/Z5 últimos N m PZ6`.
 *
 * La enseña peldaño a peldaño con las dos varas, y con la estructura que el
 * parser le ve, para poder decidir con el dato delante. SOLO LECTURA.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { measureHardness } from "@/lib/workouts/hardness";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const BLOQUE = Number(process.argv[2] ?? 83);

function resumen(steps: readonly Step[], sangria = "    "): string[] {
  const out: string[] = [];
  const visit = (list: readonly Step[], pre: string) => {
    for (const s of list) {
      const dosis = s.duration_s ? `${s.duration_s}s` : s.distance_m ? `${s.distance_m}m` : "";
      const z = s.target?.zone ?? (s.target ? JSON.stringify(s.target) : "");
      out.push(`${pre}${s.type}${s.reps ? ` x${s.reps}` : ""} ${dosis} ${z ? `[${z}]` : ""}`.trimEnd());
      if (s.children?.length) visit(s.children, pre + "  ");
    }
  };
  visit(steps, sangria);
  return out;
}

async function main() {
  const { data: b } = await db
    .from("workout_blocks")
    .select("id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)")
    .eq("id", BLOQUE)
    .maybeSingle();
  const g = (k: string, f: string) => String(((b as never as Record<string, never>)[k] as never as Record<string, unknown>)[f]);
  const zona = b ? g("zones", "code") : "?";
  console.log(`bloque ${BLOQUE}: ${b ? `${g("disciplines", "code")}·${zona}·${g("objectives", "code")}·N${g("athlete_levels", "n")}` : "?"}\n`);

  const { data: ws } = await db
    .from("workouts")
    .select("id, description, structure, variation_index")
    .eq("block_id", BLOQUE)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true });

  console.log("pel | zona | recup(vieja→nueva) | ajena | dens(v→n) | dureza(v→n) | texto");
  for (const w of ws ?? []) {
    const st = w.structure as WorkoutStructure | null;
    if (!st) continue;
    const A = measureHardness(st, { cellZone: zona, zonaAjenaMinimaDeTrabajo: Infinity });
    const B = measureHardness(st, { cellZone: zona });
    console.log(
      `#${String(w.variation_index).padStart(2)}  | ${String(Math.round(A.zoneSeconds)).padStart(4)} | ${String(Math.round(A.recoverySeconds)).padStart(5)}→${String(Math.round(B.recoverySeconds)).padEnd(5)} | ${String(Math.round(B.offZoneSeconds)).padStart(5)} | ${A.density.toFixed(3)}→${B.density.toFixed(3)} | ${A.hardness.toFixed(3)}→${B.hardness.toFixed(3)} | ${(w.description ?? "").trim().slice(0, 60)}`,
    );
  }

  console.log(`\n── LA ESTRUCTURA que el parser ve, peldaño a peldaño ──`);
  for (const w of ws ?? []) {
    const st = w.structure as WorkoutStructure | null;
    if (!st) continue;
    console.log(`\n  #${w.variation_index}  «${(w.description ?? "").trim()}»`);
    for (const l of resumen(st.steps)) console.log(l);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
