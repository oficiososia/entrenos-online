/**
 * ¿QUÉ BLOQUES hay que mirar en pantalla para no arreglar uno y romper los
 * otros? Busca un caso de cada forma.
 * SOLO LECTURA — 0 escrituras.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_escalera-casos.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import {
  knownTotalDistance,
  knownTotalDuration,
} from "@/components/library/block-ladder-view";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const P = 1000;

async function main() {
  const { data: discs } = await db.from("disciplines").select("id, code");
  const codigoPorId = new Map((discs ?? []).map((d) => [d.id, d.code as string]));

  type Bloque = { id: number; discipline_id: number | null };
  const bloques: Bloque[] = [];
  for (let d = 0; ; d += P) {
    const { data, error } = await db
      .from("workout_blocks")
      .select("id, discipline_id")
      .order("id")
      .range(d, d + P - 1);
    if (error) throw error;
    bloques.push(...((data ?? []) as unknown as Bloque[]));
    if (!data || data.length < P) break;
  }
  const discPorBloque = new Map(bloques.map((b) => [b.id, codigoPorId.get(b.discipline_id!) ?? "?"]));

  type Peldano = {
    block_id: number | null;
    variation_index: number | null;
    structure: unknown;
    structure_status: string | null;
    parent_workout_id: number | null;
  };
  const filas: Peldano[] = [];
  for (let d = 0; ; d += P) {
    const { data, error } = await db
      .from("workouts")
      .select("block_id, variation_index, structure, structure_status, parent_workout_id")
      .not("variation_index", "is", null)
      .order("id")
      .range(d, d + P - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as unknown as Peldano[]));
    if (!data || data.length < P) break;
  }

  const porBloque = new Map<number, Peldano[]>();
  for (const f of filas) {
    if (f.block_id == null) continue;
    const a = porBloque.get(f.block_id) ?? [];
    a.push(f);
    porBloque.set(f.block_id, a);
  }

  const casos: Record<string, number[]> = {
    "natacion · sin duración conocida (columna oculta)": [],
    "natacion · con duración conocida": [],
    "ciclismo · duración conocida, volumen oculto": [],
    "carrera · las dos columnas": [],
    "con peldaños derivados (sale del N)": [],
    "con aviso de cuentas en ALGUNAS filas (no todas)": [],
    "volumen parcial (esfuerzo por tiempo mezclado)": [],
  };

  for (const [id, rs] of porBloque) {
    if (rs.length < 2) continue;
    const disc = discPorBloque.get(id) ?? "?";
    const hayDur = rs.some((r) => knownTotalDuration(r.structure) != null);
    const hayVol = rs.some((r) => knownTotalDistance(r.structure) != null);
    const avisa = (r: (typeof rs)[number]) =>
      r.structure_status != null &&
      r.structure_status !== "parsed" &&
      r.structure_status !== "manual";

    if (disc === "natacion" && !hayDur) casos["natacion · sin duración conocida (columna oculta)"].push(id);
    if (disc === "natacion" && hayDur) casos["natacion · con duración conocida"].push(id);
    if (disc === "ciclismo" && hayDur && !hayVol) casos["ciclismo · duración conocida, volumen oculto"].push(id);
    if (disc === "carrera" && hayDur && hayVol) casos["carrera · las dos columnas"].push(id);
    if (rs.some((r) => r.parent_workout_id != null)) casos["con peldaños derivados (sale del N)"].push(id);
    if (rs.some(avisa) && !rs.every(avisa)) casos["con aviso de cuentas en ALGUNAS filas (no todas)"].push(id);
    if (rs.some((r) => r.structure != null && knownTotalDistance(r.structure) == null) && hayVol) {
      casos["volumen parcial (esfuerzo por tiempo mezclado)"].push(id);
    }
  }

  for (const [nombre, ids] of Object.entries(casos)) {
    console.log(`${nombre}: ${ids.length} bloques — p.ej. ${ids.slice(0, 6).join(", ")}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
