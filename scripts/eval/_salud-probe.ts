import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function main() {
  const { data } = await db
    .from("workouts")
    .select("id, block_id")
    .not("variation_index", "is", null)
    .order("id")
    .limit(400);
  const vistos = new Set<number>();
  const semillas: number[] = [];
  for (const w of (data ?? []) as { id: number; block_id: number }[]) {
    if (vistos.has(w.block_id)) continue;
    vistos.add(w.block_id);
    semillas.push(w.id);
  }
  const muestra = semillas.slice(0, 8);
  const t0 = Date.now();
  let ok = 0;
  let cols = 0;
  for (const id of muestra) {
    const v = await proponerMatrizCelda({ workout_id: id });
    if (v.ok && v.data.matriz.medible) {
      ok++;
      cols += v.data.matriz.esqueleto.volumes.length;
      if (ok === 1) {
        console.log("  columnas:", v.data.matriz.esqueleto.volumes.length,
          "· filas:", v.data.matriz.esqueleto.rows.length,
          "· techo:", JSON.stringify(v.data.matriz.parametros?.techoVolumen ?? null).slice(0, 120));
      }
    }
  }
  const ms = Date.now() - t0;
  console.log(`${muestra.length} rejillas en ${ms} ms → ${(ms / muestra.length).toFixed(0)} ms cada una`);
  console.log(`extrapolado a 475: ${((ms / muestra.length) * 475 / 1000).toFixed(0)} s`);
  console.log(`medibles ${ok}/${muestra.length} · media de columnas ${(cols / Math.max(ok,1)).toFixed(2)}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
