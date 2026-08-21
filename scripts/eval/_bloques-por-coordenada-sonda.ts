/**
 * BLOQUES POR COORDENADA — SONDA DE VERIFICACIÓN. SOLO LECTURA.
 *
 * La primera medición (`_bloques-por-coordenada.ts`) dio CERO choques en 502
 * bloques. Un cero perfecto es sospechoso, así que esto lo comprueba por otra
 * vía: si de verdad existe un UNIQUE vivo sobre
 * (discipline_id, zone_id, objective_id, level_id), el cero no es suerte.
 *
 * NO se puede leer pg_constraint por PostgREST. Así que se prueba por sus
 * consecuencias, SIN escribir nada:
 *
 *   a) Dos migraciones aplicadas usan `on conflict (discipline_id, zone_id,
 *      objective_id, level_id)` en SQL crudo. Postgres levanta 42P10 al PLANEAR
 *      esa sentencia si no hay índice único que la case — la migración habría
 *      abortado. Si sus filas sembradas están en la base, la migración corrió,
 *      luego el índice existía. Se comprueban esas filas una a una.
 *   b) El UNIQUE de `workout_families` sí está en el repo
 *      (20260621120000, línea 31): unique (discipline_id, zone_id, objective_id,
 *      owner_user_id). Se comprueba que los datos lo respetan — y se mira el
 *      agujero de los NULL (en un UNIQUE estándar los NULL no chocan entre sí).
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_bloques-por-coordenada-sonda.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/** Filas exactas sembradas por 20260625170000_seed_z1_z2_aerobic_base.sql. */
const SEED_20260625170000: Array<{ d: number; z: number; o: number; n: number; name: string }> = [
  { d: 3, z: 6, o: 5, n: 8, name: "Carrera rodaje aeróbico N8" },
  { d: 3, z: 6, o: 4, n: 1, name: "Carrera largo N1" },
  { d: 3, z: 6, o: 4, n: 5, name: "Carrera largo N5" },
  { d: 3, z: 6, o: 4, n: 8, name: "Carrera largo N8" },
];

async function main() {
  console.log("═".repeat(78));
  console.log("SONDA — ¿existe de verdad el UNIQUE de la coordenada?");
  console.log("═".repeat(78));

  const { data: levels } = await db.from("athlete_levels").select("id,n");
  const nToId = new Map((levels ?? []).map((l) => [l.n, l.id]));

  // ── (a) ¿corrió la migración con `on conflict` en SQL crudo? ─────────────
  console.log("\n── (a) filas sembradas por 20260625170000 (usa ON CONFLICT crudo) ──");
  console.log("   Población: las 4 filas de muestra que esa migración inserta con nombre literal.");
  let encontradas = 0;
  for (const s of SEED_20260625170000) {
    const lid = nToId.get(s.n);
    const { data, error } = await db
      .from("workout_blocks")
      .select("id,name,discipline_id,zone_id,objective_id,level_id")
      .eq("discipline_id", s.d)
      .eq("zone_id", s.z)
      .eq("objective_id", s.o)
      .eq("level_id", lid!);
    if (error) {
      console.log(`   ${s.name}: ERROR ${error.message}`);
      continue;
    }
    const hit = (data ?? []).length;
    if (hit > 0) encontradas++;
    console.log(
      `   d${s.d} z${s.z} o${s.o} N${s.n} → ${hit} bloque(s)` +
        (hit ? ` · id=${data![0].id} · name=${JSON.stringify(data![0].name)}` : " · AUSENTE"),
    );
  }
  console.log(
    `\n   ${encontradas}/4 coordenadas sembradas están ocupadas → la migración ` +
      (encontradas === 4 ? "CORRIÓ" : "puede no haber corrido"),
  );
  console.log(
    "   Si corrió, Postgres planeó `on conflict (discipline_id, zone_id, objective_id, level_id)`",
  );
  console.log("   sin 42P10 → EXISTE un índice único sobre esa tupla. (prueba indirecta, no lectura de pg_constraint)");

  // ── (b) el UNIQUE de workout_families y su agujero de NULL ───────────────
  console.log("\n── (b) workout_families: unique (discipline_id, zone_id, objective_id, owner_user_id) ──");
  const fams: Array<{
    id: string;
    discipline_id: number;
    zone_id: number;
    objective_id: number;
    owner_user_id: string | null;
    name: string | null;
    canonical_block_id: number | null;
  }> = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db
      .from("workout_families")
      .select("id,discipline_id,zone_id,objective_id,owner_user_id,name,canonical_block_id")
      .order("created_at")
      .range(f, f + 999);
    if (error) throw new Error(error.message);
    fams.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const { count: famCount } = await db
    .from("workout_families")
    .select("*", { count: "exact", head: true });
  console.log(`   Población: ${fams.length} familias leídas · count exact ${famCount}`);

  const porOwner = new Map<string, number>();
  for (const f of fams) porOwner.set(f.owner_user_id ?? "NULL(seed canónico)", (porOwner.get(f.owner_user_id ?? "NULL(seed canónico)") ?? 0) + 1);
  console.log("   Dueños de las familias:");
  for (const [k, v] of porOwner) console.log(`     ${k.padEnd(40)} ${v}`);

  const conOwner = new Map<string, number>();
  const sinOwner = new Map<string, number>();
  for (const f of fams) {
    const k = `${f.discipline_id}|${f.zone_id}|${f.objective_id}`;
    if (f.owner_user_id === null) sinOwner.set(k, (sinOwner.get(k) ?? 0) + 1);
    else conOwner.set(`${k}|${f.owner_user_id}`, (conOwner.get(`${k}|${f.owner_user_id}`) ?? 0) + 1);
  }
  const chocanConOwner = [...conOwner.values()].filter((v) => v > 1).length;
  const chocanNull = [...sinOwner.values()].filter((v) => v > 1).length;
  console.log(`   Coordenadas con >1 familia del MISMO dueño no-null: ${chocanConOwner}  (el UNIQUE lo impide)`);
  console.log(`   Coordenadas con >1 familia de dueño NULL:           ${chocanNull}  (el UNIQUE NO lo impide: NULL≠NULL)`);

  // ── (c) ¿la familia y su canónico viven en la misma coordenada? ──────────
  console.log("\n── (c) coherencia familia ↔ bloque canónico ──");
  const ids = fams.map((f) => f.canonical_block_id).filter((x): x is number => x != null);
  const { data: canon } = await db
    .from("workout_blocks")
    .select("id,discipline_id,zone_id,objective_id,level_id")
    .in("id", ids);
  const canonById = new Map((canon ?? []).map((b) => [b.id, b]));
  const idToN = new Map((levels ?? []).map((l) => [l.id, l.n]));
  let desalineadas = 0;
  let sinAncla = 0;
  const noN10: string[] = [];
  for (const f of fams) {
    if (f.canonical_block_id == null) {
      sinAncla++;
      continue;
    }
    const b = canonById.get(f.canonical_block_id);
    if (!b) continue;
    if (b.discipline_id !== f.discipline_id || b.zone_id !== f.zone_id || b.objective_id !== f.objective_id) {
      desalineadas++;
      console.log(`     DESALINEADA: familia ${f.name ?? f.id} (d${f.discipline_id} z${f.zone_id} o${f.objective_id}) → canónico ${b.id} (d${b.discipline_id} z${b.zone_id} o${b.objective_id})`);
    }
    const n = idToN.get(b.level_id);
    if (n !== 10) noN10.push(`${f.name ?? f.id} → canónico en N${n}`);
  }
  console.log(`   Familias sin ancla canónica: ${sinAncla}`);
  console.log(`   Familias con canónico en OTRA coordenada: ${desalineadas}`);
  console.log(`   Familias cuyo canónico NO es N10: ${noN10.length}`);
  for (const s of noN10.slice(0, 15)) console.log(`     ${s}`);

  // ── (d) las 12 coordenadas sin familia: ¿qué son? ────────────────────────
  console.log("\n── (d) coordenadas con bloques pero SIN ninguna familia ──");
  const blocks: Array<{ id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number; family_id: string | null; name: string | null; owner_user_id: string | null }> = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db
      .from("workout_blocks")
      .select("id,discipline_id,zone_id,objective_id,level_id,family_id,name,owner_user_id")
      .order("id")
      .range(f, f + 999);
    if (error) throw new Error(error.message);
    blocks.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const { data: discs } = await db.from("disciplines").select("id,code");
  const { data: zs } = await db.from("zones").select("id,code");
  const { data: os } = await db.from("objectives").select("id,code");
  const dC = new Map((discs ?? []).map((d) => [d.id, d.code]));
  const zC = new Map((zs ?? []).map((z) => [z.id, z.code]));
  const oC = new Map((os ?? []).map((o) => [o.id, o.code]));

  const grupo = new Map<string, typeof blocks>();
  for (const b of blocks) {
    const k = `${dC.get(b.discipline_id)}|${zC.get(b.zone_id)}|${oC.get(b.objective_id)}`;
    const a = grupo.get(k) ?? [];
    a.push(b);
    grupo.set(k, a);
  }
  console.log(`   Población: las ${grupo.size} coordenadas (disc, zona, obj) ocupadas por los ${blocks.length} bloques.`);
  for (const [k, v] of grupo) {
    if (v.some((b) => b.family_id)) continue;
    const nombres = [...new Set(v.map((b) => (b.name ?? "").replace(/\s*N\d+\s*$/, "").trim()))];
    console.log(`     ${k}: ${v.length} bloques sueltos · ${nombres.length} nombre(s) base distinto(s) → ${nombres.map((n) => JSON.stringify(n)).join(" · ")}`);
  }

  // ── (e) ¿cuántos CONCEPTOS distintos hay por coordenada, por nombre? ─────
  console.log("\n── (e) conceptos distintos por coordenada, según el NOMBRE del bloque ──");
  console.log("   (se quita el sufijo ' N<d>' — si un mismo objetivo+zona tuviera dos conceptos, saldrían 2 nombres base)");
  const repartoNombres = new Map<number, number>();
  const conVarios: string[] = [];
  for (const [k, v] of grupo) {
    const nombres = new Set(v.map((b) => (b.name ?? "").replace(/\s*N\d+\s*$/, "").trim()).filter(Boolean));
    repartoNombres.set(nombres.size, (repartoNombres.get(nombres.size) ?? 0) + 1);
    if (nombres.size > 1) conVarios.push(`${k}: ${[...nombres].map((n) => JSON.stringify(n)).join(" · ")}`);
  }
  for (const [k, v] of [...repartoNombres].sort((a, b) => a[0] - b[0])) {
    console.log(`     ${k} nombre(s) base: ${String(v).padStart(3)} coordenadas`);
  }
  if (conVarios.length) {
    console.log("\n   Coordenadas donde el NOMBRE delata más de un concepto (hasta 25):");
    for (const s of conVarios.slice(0, 25)) console.log(`     ${s}`);
  }

  console.log("\n" + "═".repeat(78));
  console.log("FIN — ninguna escritura ejecutada.");
  console.log("═".repeat(78));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
