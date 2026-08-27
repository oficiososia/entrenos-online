/**
 * CHEQUEO DE LOS 44 TÍTULOS — PERFIL MECÁNICO, SOLO LECTURA.
 *
 * Para cada coordenada mide, sobre TODA la familia (10 niveles × sus peldaños):
 *   · cuántos peldaños hay y cuántas FORMAS distintas (números normalizados a #)
 *   · qué cuota de peldaños comparte la forma del peldaño [0] (el que la
 *     propuesta usó como «canónico») → si es baja, el título describe una minoría
 *   · terreno (cuesta / puerto / llano) y zonas presentes, contadas con
 *     /Z\d/g SIN \b — `1'30PZ2` no casa con \bP?Z\d y de ahí salieron 10 falsos
 *     positivos en una auditoría anterior de este mismo repo.
 *
 * > [!WARNING]
 * > **La «cuota de la forma [0]» es una cota INFERIOR, no la respuesta.** Al
 * > normalizar los números, `10x2’Z4` y `11x5’Z4` cuentan como la misma forma:
 * > la cuota sale alta y el título parece bueno cuando en realidad N1 y N10
 * > llevan dosis distintas. Aquí sirve para detectar familias con MUCHAS formas
 * > (ahí el título canónico seguro que describe una minoría); para juzgar un
 * > título que nombra una cifra hay que ir a `_titulos-chequeo-afirmaciones.ts`,
 * > que busca el literal.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_titulos-chequeo-perfil.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

async function pageAll<T>(table: string, cols: string, orderCol = "id") {
  const { count } = await db.from(table).select("*", { count: "exact", head: true });
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order(orderCol).range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  if (count !== null && count !== out.length) console.error(`¡DESCUADRE! ${table}: ${out.length} vs ${count}`);
  return out;
}

/** Forma = notación con TODOS los números borrados. `4x2' PZ6` y `9x2' PZ6` → misma forma. */
const forma = (s: string) => s.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().toLowerCase();

async function main() {
  const discs = await pageAll<{ id: number; code: string }>("disciplines", "id,code");
  const zones = await pageAll<{ id: number; code: string }>("zones", "id,code");
  const objs = await pageAll<{ id: number; code: string }>("objectives", "id,code");
  const levels = await pageAll<{ id: number; n: number }>("athlete_levels", "id,n");
  const blocks = await pageAll<{ id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number }>(
    "workout_blocks", "id,discipline_id,zone_id,objective_id,level_id");
  const workouts = await pageAll<{ id: number; block_id: number; variation_index: number | null; description: string | null }>(
    "workouts", "id,block_id,variation_index,description");

  const dC = new Map(discs.map((d) => [d.id, d.code])), zC = new Map(zones.map((z) => [z.id, z.code]));
  const oC = new Map(objs.map((o) => [o.id, o.code])), lN = new Map(levels.map((l) => [l.id, l.n]));
  const blkCoord = new Map(blocks.map((b) => [b.id, `${dC.get(b.discipline_id)}|${zC.get(b.zone_id)}|${oC.get(b.objective_id)}`]));
  const blkLevel = new Map(blocks.map((b) => [b.id, lN.get(b.level_id) ?? 0]));

  const porCoord = new Map<string, { txt: string; n: number; vi: number }[]>();
  for (const w of workouts) {
    const t = (w.description ?? "").trim(); if (!t) continue;
    const k = blkCoord.get(w.block_id); if (!k) continue;
    const a = porCoord.get(k) ?? []; a.push({ txt: t, n: blkLevel.get(w.block_id) ?? 0, vi: w.variation_index ?? 0 }); porCoord.set(k, a);
  }

  const ordenDisc = ["ciclismo", "natacion", "carrera"];
  const claves = [...porCoord.keys()].sort((a, b) => {
    const [da, za, oa] = a.split("|"), [dbb, zb, ob] = b.split("|");
    return ordenDisc.indexOf(da) - ordenDisc.indexOf(dbb) || za.localeCompare(zb) || oa.localeCompare(ob);
  });

  console.log("coordenada | peldaños | formas | cuota forma[0] | cuesta | puerto | llano | continuo | prog | zonas (todas las apariciones)");
  for (const k of claves) {
    const ws = porCoord.get(k)!;
    const formas = new Map<string, number>();
    for (const w of ws) formas.set(forma(w.txt), (formas.get(forma(w.txt)) ?? 0) + 1);
    // forma del peldaño canónico: variation_index más bajo del nivel MÁS ALTO presente
    const nMax = Math.max(...ws.map((w) => w.n));
    const canon = ws.filter((w) => w.n === nMax).sort((a, b) => a.vi - b.vi)[0];
    const cuota = formas.get(forma(canon.txt)) ?? 0;
    const cnt = (re: RegExp) => ws.filter((w) => re.test(w.txt)).length;
    const zonas = new Map<string, number>();
    for (const w of ws) for (const m of w.txt.matchAll(/Z\d/g)) zonas.set(m[0], (zonas.get(m[0]) ?? 0) + 1);
    const zs = [...zonas].sort((a, b) => a[0].localeCompare(b[0])).map(([z, c]) => `${z}:${c}`).join(" ");
    console.log(
      `${k.padEnd(42)} | ${String(ws.length).padStart(4)} | ${String(formas.size).padStart(4)} | ` +
      `${String(cuota).padStart(4)} = ${((100 * cuota) / ws.length).toFixed(0).padStart(3)}% | ` +
      `${String(cnt(/cuesta/i)).padStart(4)} | ${String(cnt(/puerto/i)).padStart(4)} | ${String(cnt(/llano/i)).padStart(4)} | ` +
      `${String(cnt(/continuo/i)).padStart(4)} | ${String(cnt(/prog/i)).padStart(4)} | ${zs}`,
    );
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
