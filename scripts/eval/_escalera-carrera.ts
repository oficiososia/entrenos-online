/** Un bloque de CARRERA con varios peldaños, para mirarlo en pantalla. SOLO LECTURA. */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
async function main() {
  const { data: d } = await db.from("disciplines").select("id, code");
  const carrera = (d ?? []).find((x) => x.code === "carrera");
  const gym = (d ?? []).find((x) => x.code === "gimnasio");
  for (const disc of [carrera, gym]) {
    if (!disc) continue;
    const { data: bs } = await db.from("workout_blocks").select("id").eq("discipline_id", disc.id).order("id").limit(400);
    const ids = (bs ?? []).map((b) => b.id as number);
    const { data: ws } = await db.from("workouts").select("block_id").in("block_id", ids.slice(0, 200)).not("variation_index", "is", null);
    const cuenta = new Map<number, number>();
    for (const w of ws ?? []) cuenta.set(w.block_id as number, (cuenta.get(w.block_id as number) ?? 0) + 1);
    const conMuchos = [...cuenta].filter(([, n]) => n >= 5).map(([id]) => id);
    console.log(`${disc.code}: ${ids.length} bloques · con 5+ peldaños: ${conMuchos.slice(0, 8).join(", ") || "(ninguno)"}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
