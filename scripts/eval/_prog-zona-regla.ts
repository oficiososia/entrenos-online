/** SOLO LECTURA. Tres reglas candidatas para leer la ZONA de la celda del texto. */
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
async function pagina<T>(f: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = []; for (let i = 0; ; i += 1000) { const { data, error } = await f(i, i + 999); if (error) throw error; if (!data?.length) break; out.push(...data); if (data.length < 1000) break; } return out;
}
function reparto(s: unknown) {
  const acc: Record<string, number> = {}; let total = 0;
  const walk = (node: unknown, mult: number) => {
    if (!node || typeof node !== "object") return; const n = node as Record<string, unknown>;
    if (n.type === "repeat" || Array.isArray(n.children)) { const r = typeof n.reps === "number" ? n.reps : 1; for (const c of (n.children as unknown[]) ?? []) walk(c, mult * r); return; }
    if (n.type === "rest") return;
    const t = n.target as Record<string, unknown> | undefined; const z = typeof t?.zone === "string" ? t.zone : null;
    const cant = (typeof n.duration_s === "number" ? n.duration_s : null) ?? (typeof n.distance_m === "number" ? n.distance_m : null) ?? 0;
    if (cant <= 0) return; total += cant * mult; if (z) acc[z] = (acc[z] ?? 0) + cant * mult;
  };
  for (const c of ((s as Record<string, unknown>)?.steps as unknown[]) ?? []) walk(c, 1);
  return { acc, total };
}
async function main() {
  const blocks = await pagina<Record<string, unknown>>((a, b) => db.from("workout_blocks").select("id,zone_id,discipline_id").order("id").range(a, b));
  const ws = await pagina<Record<string, unknown>>((a, b) => db.from("workouts").select("id,block_id,description,structure").order("id").range(a, b));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id, x.code]));
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id, x.code]));
  const B = Object.fromEntries(blocks.map((b) => [b.id as number, b]));
  const reglas = { dominante: 0, maxima: 0, maxConTrabajo: 0 };
  let con = 0, n = 0;
  const falloMax: string[] = [];
  for (const w of ws) {
    const b = B[w.block_id as number]; if (!b) continue; n++;
    const zc = Z[b.zone_id as number] as string;
    const { acc } = reparto(w.structure);
    const pares = Object.entries(acc); if (pares.length === 0) continue; con++;
    const dom = pares.sort((a, c) => c[1] - a[1])[0]![0];
    const num = (z: string) => Number(z.replace(/\D/g, "")) || 0;
    const max = pares.map((p) => p[0]).sort((a, c) => num(c) - num(a))[0]!;
    // la zona más alta que aporta al menos el 10% del volumen marcado
    const marcado = pares.reduce((s, [, v]) => s + v, 0);
    const mct = pares.filter(([, v]) => v / marcado >= 0.1).map((p) => p[0]).sort((a, c) => num(c) - num(a))[0] ?? max;
    if (dom === zc) reglas.dominante++;
    if (max === zc) reglas.maxima++;
    if (mct === zc) reglas.maxConTrabajo++;
    if (mct !== zc && falloMax.length < 8) falloMax.push(`celda=${zc} regla dice=${mct} · ${pares.map(([z, v]) => z + ":" + Math.round(v)).join(" ")} | ${String(w.description).slice(0, 62)}`);
  }
  console.log("peldaños con alguna zona escrita:", con, "de", n);
  for (const [k, v] of Object.entries(reglas)) console.log(`  regla "${k}": acierta ${v}/${con} (${((100 * v) / con).toFixed(1)}%)  → sobre el total de ${n}: ${((100 * v) / n).toFixed(1)}%`);
  console.log("  fallos de la mejor regla:");
  for (const f of falloMax) console.log("   ", f);
}
void main();
