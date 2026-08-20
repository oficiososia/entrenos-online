/**
 * CANDADOS — verificación escéptica del censo. **SOLO LECTURA**.
 *
 * El censo dio un 100 % redondo ("los 248 candados los puso la migración").
 * Una cifra así hay que atacarla antes de creérsela. Aquí se comprueba:
 *
 *   V1. ¿El candado es TODO-O-NADA por terna? (firma de un UPDATE en masa;
 *       si alguna terna sale a medias, hay manos de por medio y el censo miente)
 *   V2. ¿Cuántos bloques hay en las 29 ternas de la migración? ¿Cuadra con 248?
 *   V3. ¿Cuál es el NIVEL ANCLA real del entrenador en cada disciplina?
 *       (decide si el candado del N10 estorba o es inerte)
 *   V4. ¿Alguna familia tiene regla de escalado calibrada? ¿cuáles?
 *   V5. El ejemplo concreto: natación · Z7 · mantenimiento, peldaño a peldaño.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_candados-verificar.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(table: string, cols: string, order = "id"): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order(order).range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

interface Block {
  id: number; discipline_id: number; zone_id: number; objective_id: number;
  level_id: number; family_id: string | null; level_locked: boolean;
  owner_user_id: string | null; derived_from_canonical_at: string | null;
  target_volume_meters: number | null; zone_volume_meters: number | null;
  target_duration_seconds: number | null; zone_volume_seconds: number | null;
}

function gruposDeLaMigracion(): Set<string> {
  const sql = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20260626000000_propagate_families_to_catalog_clean_groups.sql"),
    "utf8",
  );
  const re = /UPDATE workout_blocks SET family_id=v_family_id, level_locked=true\s+WHERE discipline_id=(\d+) AND zone_id=(\d+) AND objective_id=(\d+)/g;
  const out = new Set<string>();
  for (const m of sql.matchAll(re)) out.add(`${m[1]}/${m[2]}/${m[3]}`);
  return out;
}

async function main() {
  const [blocks, families, levels, disciplines, zones, objectives, athletes, adl] = await Promise.all([
    pageAll<Block>("workout_blocks", "id,discipline_id,zone_id,objective_id,level_id,family_id,level_locked,owner_user_id,derived_from_canonical_at,target_volume_meters,zone_volume_meters,target_duration_seconds,zone_volume_seconds"),
    pageAll<{ id: string; discipline_id: number; zone_id: number; objective_id: number; scaling_rule: unknown; canonical_block_id: number | null; owner_user_id: string | null }>(
      "workout_families", "id,discipline_id,zone_id,objective_id,scaling_rule,canonical_block_id,owner_user_id", "id"),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
    pageAll<{ id: number; code: string; name: string }>("disciplines", "id,code,name"),
    pageAll<{ id: number; code: string }>("zones", "id,code"),
    pageAll<{ id: number; code: string; name: string }>("objectives", "id,code,name"),
    pageAll<{ id: string; user_id: string | null; first_name: string | null; last_name: string | null }>("athletes", "id,user_id,first_name,last_name"),
    pageAll<{ athlete_id: string; discipline_id: number; level_id: number }>("athlete_discipline_levels", "athlete_id,discipline_id,level_id", "athlete_id"),
  ]);

  const nOf = new Map(levels.map((l) => [l.id, l.n]));
  const dOf = new Map(disciplines.map((d) => [d.id, d.name]));
  const zOf = new Map(zones.map((z) => [z.id, z.code]));
  const oOf = new Map(objectives.map((o) => [o.id, o.name]));
  const grupos = gruposDeLaMigracion();
  const key = (b: { discipline_id: number; zone_id: number; objective_id: number }) =>
    `${b.discipline_id}/${b.zone_id}/${b.objective_id}`;
  const label = (k: string) => {
    const [d, z, o] = k.split("/").map(Number);
    return `${dOf.get(d)} · ${zOf.get(z)} · ${oOf.get(o)}`;
  };

  // ── V1 + V2 ───────────────────────────────────────────────────────────────
  console.log("═".repeat(92));
  console.log("V1/V2 · ¿EL CANDADO ES TODO-O-NADA POR TERNA? (firma de un UPDATE en masa)");
  console.log("═".repeat(92));
  const porTerna = new Map<string, Block[]>();
  for (const b of blocks) {
    const k = key(b);
    if (!porTerna.has(k)) porTerna.set(k, []);
    porTerna.get(k)!.push(b);
  }
  let todos = 0, ninguno = 0, aMedias = 0, enMigracionYBloqueada = 0, bloquesEnGrupos = 0;
  const medias: string[] = [];
  for (const [k, bs] of porTerna) {
    const l = bs.filter((b) => b.level_locked).length;
    if (grupos.has(k)) bloquesEnGrupos += bs.length;
    if (l === bs.length) { todos++; if (grupos.has(k)) enMigracionYBloqueada++; }
    else if (l === 0) ninguno++;
    else { aMedias++; medias.push(`${label(k)}  →  ${l}/${bs.length} con candado`); }
  }
  console.log(`ternas con bloques ......................... ${porTerna.size}`);
  console.log(`  con TODOS sus bloques bloqueados ......... ${todos}`);
  console.log(`  con NINGUNO bloqueado .................... ${ninguno}`);
  console.log(`  A MEDIAS (señal de mano humana) .......... ${aMedias}`);
  for (const m of medias) console.log(`      ${m}`);
  console.log(`\nternas bloqueadas en la migración .......... ${grupos.size}`);
  console.log(`  que hoy están enteras bloqueadas ......... ${enMigracionYBloqueada}`);
  console.log(`bloques que viven en esas 29 ternas ........ ${bloquesEnGrupos}`);
  console.log(`bloques bloqueados en total ................ ${blocks.filter((b) => b.level_locked).length}`);
  console.log(`  (la cabecera de la migración predijo 248 bloques vinculados)`);
  const bloqFueraDeGrupos = blocks.filter((b) => b.level_locked && !grupos.has(key(b)));
  console.log(`bloqueados FUERA de las 29 ternas .......... ${bloqFueraDeGrupos.length}`);

  // ── V3 ────────────────────────────────────────────────────────────────────
  console.log("\n" + "═".repeat(92));
  console.log("V3 · NIVEL ANCLA REAL (¿desde qué nivel se propagaría de verdad?)");
  console.log("═".repeat(92));
  const owners = new Map<string, number>();
  for (const b of blocks) if (b.owner_user_id) owners.set(b.owner_user_id, (owners.get(b.owner_user_id) ?? 0) + 1);
  console.log(`dueños distintos de bloques: ${owners.size}`);
  for (const [uid, cnt] of [...owners].sort((a, b) => b[1] - a[1])) {
    const self = athletes.find((a) => a.user_id === uid);
    console.log(`\n  usuario ${uid.slice(0, 8)}…  (${cnt} bloques)`);
    if (!self) {
      console.log("     NO tiene fila propia en `athletes` → resolveAuthorAnchorLevel devuelve 10 (fallback)");
      continue;
    }
    console.log(`     atleta propio: ${`${self.first_name ?? ""} ${self.last_name ?? ""}`.trim() || "(sin nombre)"} (id ${self.id})`);
    const suyos = adl.filter((r) => r.athlete_id === self.id);
    if (suyos.length === 0) console.log("     SIN niveles por disciplina → ancla = N10 (fallback)");
    for (const r of suyos) console.log(`     ${dOf.get(r.discipline_id)}: ancla = N${nOf.get(r.level_id)}`);
  }
  const seedBlocks = blocks.filter((b) => b.owner_user_id == null);
  console.log(`\nbloques SIN dueño (owner_user_id NULL, "seed") ... ${seedBlocks.length}`);
  console.log(`  de ésos, con candado ........................... ${seedBlocks.filter((b) => b.level_locked).length}`);

  // ── V4 ────────────────────────────────────────────────────────────────────
  console.log("\n" + "═".repeat(92));
  console.log("V4 · REGLA DE ESCALADO: quién la tiene");
  console.log("═".repeat(92));
  const conRegla = families.filter((f) => f.scaling_rule != null);
  console.log(`familias ................................... ${families.length}`);
  console.log(`  con scaling_rule calibrada ............... ${conRegla.length}`);
  console.log(`  SIN scaling_rule (propagación aborta) .... ${families.length - conRegla.length}`);
  console.log("\n  Las que SÍ la tienen:");
  for (const f of conRegla) console.log(`     ${label(key(f))}`);

  // ── V5 ────────────────────────────────────────────────────────────────────
  console.log("\n" + "═".repeat(92));
  console.log("V5 · EL EJEMPLO: Natación · Z7 · Mantenimiento, nivel a nivel");
  console.log("═".repeat(92));
  const zZ7 = zones.find((z) => z.code === "Z7");
  const dNat = disciplines.find((d) => d.code === "swim" || d.name === "Natación");
  const oMant = objectives.find((o) => o.name?.toLowerCase().startsWith("mantenimiento"));
  if (zZ7 && dNat && oMant) {
    const fila = blocks
      .filter((b) => b.discipline_id === dNat.id && b.zone_id === zZ7.id && b.objective_id === oMant.id)
      .sort((a, b) => (nOf.get(a.level_id)! - nOf.get(b.level_id)!));
    const fam = families.find((f) => f.discipline_id === dNat.id && f.zone_id === zZ7.id && f.objective_id === oMant.id);
    console.log(`familia: ${fam ? fam.id : "(ninguna)"}   regla de escalado: ${fam?.scaling_rule ? "SÍ" : "NO — la propagación aborta"}`);
    console.log(`ancla (canonical_block_id): ${fam?.canonical_block_id ?? "—"}`);
    for (const b of fila) {
      const dosis = b.zone_volume_meters ?? b.target_volume_meters ?? b.zone_volume_seconds ?? b.target_duration_seconds;
      console.log(
        `  N${String(nOf.get(b.level_id)).padEnd(2)} bloque ${String(b.id).padStart(4)}  ` +
          `dosis=${String(dosis ?? "—").padStart(6)}  candado=${b.level_locked ? "SÍ" : "no "}  ` +
          `familia=${b.family_id ? "sí" : "NO"}  ${b.id === fam?.canonical_block_id ? "← ANCLA" : ""}`,
      );
    }
  } else {
    console.log("no se pudo resolver la coordenada (códigos distintos a los esperados)");
    console.log("zonas:", zones.map((z) => z.code).join(","));
    console.log("disciplinas:", disciplines.map((d) => `${d.id}:${d.code}/${d.name}`).join(", "));
    console.log("objetivos:", objectives.map((o) => `${o.id}:${o.name}`).join(", "));
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
