/**
 * ¿QUÉ CONTINUIDAD MIDE DE VERDAD CADA PELDAÑO SUYO? Las anclas del eje de filas,
 * una por una.
 *
 * `ContencionDeLaCelda.conFila` dijo «10 de 10» en ciclismo·Z4·N10, que se lee
 * como contención perfecta. Este probe comprueba si esos 10 son diez filas
 * DISTINTAS o la misma fila diez veces — que es lo que decide si el eje de
 * continuidad existe en esa celda.
 *
 * Se mide con `anclasDeContinuidad` (la función del producto, que usa la
 * estructura GUARDADA) y, al lado, reparseando el texto: si divergen, la
 * verificación aguas abajo y la construcción del eje no están mirando lo mismo.
 *
 * SOLO LEE. Sin LLM.
 *
 *   BLOQUES=21,27,5,149 npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json scripts/eval/_rejilla-3d-anclas-probe.ts
 */

import * as dotenv from "dotenv";
import * as path from "node:path";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { anclasDeContinuidad, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { continuityTargetsFromAnchors, sameContinuity } from "@/lib/workouts/cell-matrix";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

const BLOQUES = (process.env.BLOQUES ?? "21,149,5,27,109")
  .split(",")
  .map((s) => Number(s.trim()))
  .filter(Boolean);

function sb(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

async function main() {
  const supabase = sb();

  for (const blockId of BLOQUES) {
    const { data: b } = await supabase
      .from("workout_blocks")
      .select("id, disciplines(code), zones(code), objectives(code), athlete_levels(n)")
      .eq("id", blockId)
      .maybeSingle();
    if (!b) continue;
    const disc = (b as unknown as { disciplines: { code: string } }).disciplines.code as DisciplineCode;
    const zona = (b as unknown as { zones: { code: string } }).zones.code;
    const obj = (b as unknown as { objectives: { code: string } }).objectives.code;
    const niv = (b as unknown as { athlete_levels: { n: number } }).athlete_levels.n;

    const { data: filas } = await supabase
      .from("workouts")
      .select("id, description, structure, variation_index")
      .eq("block_id", blockId)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true });

    const peldanos: PeldanoDeCelda[] = (filas ?? []).map((f) => ({
      id: f.id,
      texto: (f.description ?? "").trim(),
      structure: f.structure,
    }));

    console.log(`\n══ bloque ${blockId} · ${disc}/${zona}/${obj}/N${niv} · ${peldanos.length} peldaños ══`);
    console.log(
      `${"#".padEnd(3)}${"texto".padEnd(52)}${"cont.GUARDADA".padEnd(15)}${"piezas".padEnd(8)}${"vol".padEnd(9)}${"status texto".padEnd(14)}cont.REPARSEADA`,
    );

    const anclas = anclasDeContinuidad(peldanos, disc, zona);
    const porId = new Map(anclas.map((a) => [a.id, a.continuidad]));

    for (const p of peldanos) {
      const guardada = porId.get(p.id);
      const re = parseWorkoutDescription(p.texto, disc);
      let reCont = "—";
      let vol = "—";
      let piezas = "—";
      if (re.structure && isValidStructure(re.structure)) {
        const m = measureHardness(re.structure as WorkoutStructure, { targetZone: zona });
        if (m.measurable) {
          reCont = m.shapeContinuity.toFixed(3);
          vol = `${Math.round(m.zoneSeconds)}${m.unit}`;
          piezas = String(m.pieces);
        }
      }
      const divergen =
        guardada !== undefined && reCont !== "—" && Math.abs(guardada - Number(reCont)) > 0.005;
      console.log(
        `${String(filas!.find((f) => f.id === p.id)!.variation_index).padEnd(3)}` +
          `${p.texto.slice(0, 50).padEnd(52)}` +
          `${(guardada?.toFixed(3) ?? "no medible").padEnd(15)}` +
          `${piezas.padEnd(8)}${vol.padEnd(9)}${String(re.status).padEnd(14)}${reCont}${divergen ? "  ⚠ DIVERGEN" : ""}`,
      );
    }

    // ¿Cuántas filas DISTINTAS producen esas anclas?
    const objetivos = continuityTargetsFromAnchors(anclas.map((a) => a.continuidad));
    const nAnclas = objetivos.filter((t) => t.origen === "ancla").length;
    const grupos: number[][] = [];
    for (const a of anclas.map((x) => x.continuidad).sort((x, y) => x - y)) {
      const g = grupos.find((gr) => sameContinuity(gr[0]!, a));
      if (g) g.push(a);
      else grupos.push([a]);
    }
    console.log(
      `→ ${anclas.length} peldaños medibles colapsan en **${nAnclas} fila(s) distintas** ` +
        `(grupos: ${grupos.map((g) => `${g[0]!.toFixed(3)}×${g.length}`).join(", ")}) + ` +
        `${objetivos.length - nAnclas} de relleno.`,
    );
    const noParsean = peldanos.filter((p) => parseWorkoutDescription(p.texto, disc).status !== "parsed").length;
    console.log(
      `→ peldaños SUYOS cuyo TEXTO no vuelve a parsear limpio: **${noParsean} de ${peldanos.length}** ` +
        `(la estructura guardada los salva en la construcción, pero \`verifyCell\` reparsea y los rechazaría).`,
    );
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
