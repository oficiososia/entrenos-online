/**
 * zone-fidelity.ts — GATE de fidelidad de zona (EJE 2 / CONTENIDO, NO estructura).
 *
 * Mide, sobre los planes de la batería, cuánta de la intensidad Z4+ PRESCRITA por
 * el motor se ENTREGA de verdad (la zona real del entreno asignado del catálogo),
 * por disciplina. El hueco del catálogo de natación (0 bloques Z4 de umbral) hace
 * que su Z4 prescrito caiga a Z3 al resolver → baja fidelidad. Es el punto ciego
 * que el juez de estructura no ve (dos ejes): la ESTRUCTURA coloca la coordenada
 * bien; es el CONTENIDO el que no la cumple. Este gate NO gatea la estructura.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/zone-fidelity.ts ["patrón nombre"]
 *
 * Salida: por disciplina, sesiones Z4+ prescritas vs entregadas y % de fidelidad;
 * marca <FIDELITY_FLOOR% como déficit de contenido.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
const supa = createClient<Database>(url, key, { auth: { persistSession: false } });

const NAME_PATTERN = process.argv[2] ?? "batería it16";
const FIDELITY_FLOOR = 80; // % — por debajo, el contenido no cubre la intensidad prescrita
const isHard = (code: string) => /^Z[4-8]$/.test(code);

async function chunkedIn<T>(ids: string[], fetch: (batch: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 500) out.push(...(await fetch(ids.slice(i, i + 500))));
  return out;
}

async function main() {
  // Mapas pequeños id→código.
  const [{ data: zones }, { data: discs }] = await Promise.all([
    supa.from("zones").select("id, code"),
    supa.from("disciplines").select("id, code"),
  ]);
  const zoneCode = new Map((zones ?? []).map((z) => [z.id, z.code]));
  const discCode = new Map((discs ?? []).map((d) => [d.id, d.code]));

  // Planes → mesos → microciclos que casan el patrón.
  const { data: peris } = await supa.from("periodizations").select("id, name").ilike("name", `%${NAME_PATTERN}%`);
  const perIds = (peris ?? []).map((p) => p.id);
  if (perIds.length === 0) return console.log(`Sin planes que casen "${NAME_PATTERN}".`);
  const { data: mesos } = await supa.from("mesocycles").select("id").in("periodization_id", perIds);
  const { data: micros } = await supa.from("microcycles").select("id").in("mesocycle_id", (mesos ?? []).map((m) => m.id));
  const microIds = (micros ?? []).map((m) => m.id);
  if (microIds.length === 0) return console.log("Los planes no tienen microciclos.");

  // PRESCRITO Z4+ por disciplina (microcycle_zone_distribution).
  const zd = await chunkedIn(microIds, async (batch) => {
    const { data } = await supa
      .from("microcycle_zone_distribution")
      .select("zone_id, discipline_id, planned_sessions_count")
      .in("microcycle_id", batch);
    return data ?? [];
  });
  const prescribed = new Map<string, number>();
  for (const r of zd) {
    if (!isHard(zoneCode.get(r.zone_id) ?? "")) continue;
    const d = discCode.get(r.discipline_id) ?? "?";
    prescribed.set(d, (prescribed.get(d) ?? 0) + (r.planned_sessions_count ?? 0));
  }

  // ENTREGADO: asignaciones → workout → block(zone, disciplina). Una sesión es
  // "dura entregada" si algún bloque de su entreno es Z4+.
  const assigns = await chunkedIn(microIds, async (batch) => {
    const { data } = await supa.from("workout_assignments").select("id, workout_id").in("microcycle_id", batch);
    return data ?? [];
  });
  const workoutIds = [...new Set(assigns.map((a) => a.workout_id).filter((x): x is number => x != null))];
  const workouts = await chunkedIn(workoutIds.map(String), async (batch) => {
    const { data } = await supa.from("workouts").select("id, block_id").in("id", batch.map(Number));
    return data ?? [];
  });
  const blockOf = new Map(workouts.map((w) => [w.id, w.block_id]));
  const blockIds = [...new Set(workouts.map((w) => w.block_id).filter((x): x is number => x != null))];
  const blocks = await chunkedIn(blockIds.map(String), async (batch) => {
    const { data } = await supa.from("workout_blocks").select("id, zone_id, discipline_id").in("id", batch.map(Number));
    return data ?? [];
  });
  const block = new Map(blocks.map((b) => [b.id, b]));
  const delivered = new Map<string, number>();
  for (const a of assigns) {
    const b = a.workout_id != null ? block.get(blockOf.get(a.workout_id) ?? -1) : undefined;
    if (!b) continue;
    if (!isHard(zoneCode.get(b.zone_id) ?? "")) continue;
    const d = discCode.get(b.discipline_id) ?? "?";
    delivered.set(d, (delivered.get(d) ?? 0) + 1);
  }

  // Informe.
  console.log(`=== GATE de fidelidad de zona Z4+ (patrón "${NAME_PATTERN}") ===`);
  console.log(`Disciplina    Prescritas   Entregadas   Fidelidad`);
  const rows = [...new Set([...prescribed.keys(), ...delivered.keys()])].map((d) => {
    const p = prescribed.get(d) ?? 0;
    const e = delivered.get(d) ?? 0;
    return { d, p, e, fid: p > 0 ? Math.round((100 * e) / p) : null };
  });
  rows.sort((a, b) => (a.fid ?? 999) - (b.fid ?? 999));
  let anyDeficit = false;
  for (const r of rows) {
    const fidStr = r.fid == null ? "  n/a" : `${String(r.fid).padStart(4)}%`;
    const flag = r.fid != null && r.fid < FIDELITY_FLOOR ? `  ← DÉFICIT (<${FIDELITY_FLOOR}%): contenido no cubre la intensidad` : "";
    if (r.fid != null && r.fid < FIDELITY_FLOOR) anyDeficit = true;
    console.log(`${r.d.padEnd(12)}  ${String(r.p).padStart(9)}   ${String(r.e).padStart(9)}   ${fidStr}${flag}`);
  }
  console.log(anyDeficit ? `\nRESULTADO: DÉFICIT de contenido (alguna disciplina <${FIDELITY_FLOOR}%).` : `\nRESULTADO: OK (todas ≥${FIDELITY_FLOOR}%).`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
