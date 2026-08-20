/**
 * CANDADOS QUE CONGELAN — censo de `level_locked`. **SOLO LECTURA**.
 *
 * Contesta: quién puso cada candado, cuántos hay de cada clase, si el nivel de
 * referencia (el ancla) puede estar bloqueado, y qué más impide que una familia
 * baje sus niveles.
 *
 * CERO ESCRITURAS. Ni un update, ni un insert, ni un rpc.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_candados-censo.ts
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

/** PostgREST corta en 1.000 filas y `.limit()` NO lo levanta: se pagina. */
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
  id: number;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
  family_id: string | null;
  level_locked: boolean;
  derived_from_canonical_at: string | null;
  owner_user_id: string | null;
  name: string | null;
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
  zone_volume_meters: number | null;
  zone_volume_seconds: number | null;
}
interface Family {
  id: string;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  owner_user_id: string | null;
  canonical_block_id: number | null;
  scaling_rule: unknown | null;
}
interface Workout {
  id: number;
  block_id: number;
  description: string | null;
  variation_index: number | null;
  parent_workout_id: number | null;
  peldano_locked: boolean;
}

/** Las 29 ternas (disc, zone, obj) que la migración 20260626 bloqueó en masa. */
function gruposDeLaMigracion(): Set<string> {
  const p = resolve(
    process.cwd(),
    "supabase/migrations/20260626000000_propagate_families_to_catalog_clean_groups.sql",
  );
  const sql = readFileSync(p, "utf8");
  const re =
    /UPDATE workout_blocks SET family_id=v_family_id, level_locked=true\s+WHERE discipline_id=(\d+) AND zone_id=(\d+) AND objective_id=(\d+)/g;
  const out = new Set<string>();
  for (const m of sql.matchAll(re)) out.add(`${m[1]}/${m[2]}/${m[3]}`);
  return out;
}

function pct(a: number, b: number): string {
  return b === 0 ? "—" : `${((a / b) * 100).toFixed(1)}%`;
}

async function main() {
  const [blocks, families, levels, disciplines, zones, objectives, workouts] = await Promise.all([
    pageAll<Block>(
      "workout_blocks",
      "id,discipline_id,zone_id,objective_id,level_id,family_id,level_locked,derived_from_canonical_at,owner_user_id,name,target_volume_meters,target_duration_seconds,zone_volume_meters,zone_volume_seconds",
    ),
    pageAll<Family>(
      "workout_families",
      "id,discipline_id,zone_id,objective_id,owner_user_id,canonical_block_id,scaling_rule",
      "id",
    ),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
    pageAll<{ id: number; code: string; name: string }>("disciplines", "id,code,name"),
    pageAll<{ id: number; code: string }>("zones", "id,code"),
    pageAll<{ id: number; code: string; name: string }>("objectives", "id,code,name"),
    pageAll<Workout>(
      "workouts",
      "id,block_id,description,variation_index,parent_workout_id,peldano_locked",
    ),
  ]);

  const nOf = new Map(levels.map((l) => [l.id, l.n]));
  const dOf = new Map(disciplines.map((d) => [d.id, d.name]));
  const zOf = new Map(zones.map((z) => [z.id, z.code]));
  const oOf = new Map(objectives.map((o) => [o.id, o.name]));
  const grupos = gruposDeLaMigracion();

  const L = (b: Block) => `${dOf.get(b.discipline_id)} · ${zOf.get(b.zone_id)} · ${oOf.get(b.objective_id)}`;
  const key = (b: { discipline_id: number; zone_id: number; objective_id: number }) =>
    `${b.discipline_id}/${b.zone_id}/${b.objective_id}`;

  console.log("═".repeat(92));
  console.log("CENSO DE CANDADOS — sobre qué población está medida cada cifra");
  console.log("═".repeat(92));
  console.log(`bloques totales en workout_blocks .......... ${blocks.length}`);
  console.log(`peldaños totales en workouts ............... ${workouts.length}`);
  console.log(`familias en workout_families ............... ${families.length}`);
  console.log(`ternas (disciplina/zona/objetivo) con bloques ${new Set(blocks.map(key)).size}`);
  console.log(`ternas bloqueadas por la migración 20260626 . ${grupos.size}`);

  // ── 1. Cuántos candados hay, y cómo se reparten ────────────────────────────
  const locked = blocks.filter((b) => b.level_locked);
  console.log("\n" + "─".repeat(92));
  console.log("1 · CUÁNTOS CANDADOS  (población: los " + blocks.length + " bloques)");
  console.log("─".repeat(92));
  console.log(`level_locked = true ........................ ${locked.length}  (${pct(locked.length, blocks.length)})`);
  console.log(`level_locked = false ....................... ${blocks.length - locked.length}`);

  // ── 2. Procedencia de cada candado ────────────────────────────────────────
  // Firmas distinguibles en la BD:
  //  A) terna en la lista de la migración 20260626 + derived_from_canonical_at NULL
  //     → lo puso el SQL en masa (el SQL no escribe derived_from_canonical_at).
  //  B) derived_from_canonical_at NO NULL → lo puso confirmFamilyMigration
  //     ("Migrar familias" en la UI: es el único camino que escribe LAS DOS).
  //  C) resto → markBlockLevelLocked: edición a mano de un nivel derivado
  //     (o el toggle "fijar nivel" de la hoja del catálogo).
  const clase = { migracionSQL: [] as Block[], migrarFamiliasUI: [] as Block[], manual: [] as Block[] };
  for (const b of locked) {
    if (b.derived_from_canonical_at != null) clase.migrarFamiliasUI.push(b);
    else if (grupos.has(key(b))) clase.migracionSQL.push(b);
    else clase.manual.push(b);
  }
  console.log("\n" + "─".repeat(92));
  console.log(`2 · QUIÉN PUSO CADA CANDADO  (población: los ${locked.length} bloqueados)`);
  console.log("─".repeat(92));
  console.log(`A) migración SQL 20260626 (en masa, terna entera) ... ${clase.migracionSQL.length}  (${pct(clase.migracionSQL.length, locked.length)})`);
  console.log(`B) botón "Migrar familias" de la UI ................. ${clase.migrarFamiliasUI.length}  (${pct(clase.migrarFamiliasUI.length, locked.length)})`);
  console.log(`C) a mano (editar/fijar un nivel en la hoja) ........ ${clase.manual.length}  (${pct(clase.manual.length, locked.length)})`);
  if (clase.manual.length > 0) {
    console.log("\n   Los de clase C, uno a uno (los únicos que podrían ser trabajo suyo):");
    for (const b of clase.manual.slice(0, 60)) {
      console.log(`     bloque ${String(b.id).padStart(4)}  N${String(nOf.get(b.level_id)).padEnd(2)}  ${L(b)}   owner=${b.owner_user_id ? b.owner_user_id.slice(0, 8) : "NULL(seed)"}`);
    }
  }

  // ── 3. ¿Está bloqueado el nivel de referencia? ─────────────────────────────
  // El ancla por defecto es N10. Se mide el N10 y también el nivel más alto
  // presente en cada familia (el ancla real cuando no hay N10).
  console.log("\n" + "─".repeat(92));
  console.log("3 · ¿ESTÁ BLOQUEADO EL NIVEL DE REFERENCIA (el origen de la bajada)?");
  console.log("─".repeat(92));
  const n10 = blocks.filter((b) => nOf.get(b.level_id) === 10);
  const n10Locked = n10.filter((b) => b.level_locked);
  console.log(`bloques que son N10 ........................ ${n10.length}`);
  console.log(`  de ésos, con candado ..................... ${n10Locked.length}  (${pct(n10Locked.length, n10.length)})`);
  const n10FamLocked = n10Locked.filter((b) => b.family_id != null);
  console.log(`  con candado Y dentro de una familia ...... ${n10FamLocked.length}`);
  const canonIds = new Set(families.map((f) => f.canonical_block_id).filter((x): x is number => x != null));
  const canonLocked = blocks.filter((b) => canonIds.has(b.id) && b.level_locked);
  console.log(`bloques marcados como canónico de familia .. ${canonIds.size}`);
  console.log(`  de ésos, con candado ..................... ${canonLocked.length}  (${pct(canonLocked.length, canonIds.size)})`);

  // ── 4. Por familia: qué la congela ────────────────────────────────────────
  console.log("\n" + "─".repeat(92));
  console.log(`4 · POR QUÉ NO BAJA CADA FAMILIA  (población: las ${families.length} familias)`);
  console.log("─".repeat(92));

  const byFamily = new Map<string, Block[]>();
  for (const b of blocks) if (b.family_id) {
    if (!byFamily.has(b.family_id)) byFamily.set(b.family_id, []);
    byFamily.get(b.family_id)!.push(b);
  }
  const peldanosDe = new Map<number, Workout[]>();
  for (const w of workouts) {
    if (!peldanosDe.has(w.block_id)) peldanosDe.set(w.block_id, []);
    peldanosDe.get(w.block_id)!.push(w);
  }
  /** La ESPINA: peldaños sin padre (las colgadas no son peldaños). */
  const espina = (blockId: number) =>
    (peldanosDe.get(blockId) ?? []).filter((w) => w.parent_workout_id == null);

  const frenos = {
    sinRegla: [] as Family[],
    sinCanonico: [] as Family[],
    canonicoInexistente: [] as Family[],
    canonicoSinPeldanos: [] as Family[],
    todosDerivadosBloqueados: [] as Family[],
    algunosDerivadosBloqueados: [] as Family[],
    libre: [] as Family[],
  };
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const filas: string[] = [];
  for (const f of families) {
    const miembros = byFamily.get(f.id) ?? [];
    const nivelesPresentes = new Set(miembros.map((b) => nOf.get(b.level_id)!));
    const canon = f.canonical_block_id != null ? blockById.get(f.canonical_block_id) : undefined;
    const anchorN = canon ? nOf.get(canon.level_id)! : null;
    const derivados = miembros.filter((b) => nOf.get(b.level_id) !== anchorN);
    const derivadosBloq = derivados.filter((b) => b.level_locked);

    const motivos: string[] = [];
    if (!f.canonical_block_id) { frenos.sinCanonico.push(f); motivos.push("sin ancla"); }
    else if (!canon) { frenos.canonicoInexistente.push(f); motivos.push("ancla borrada"); }
    else if (espina(canon.id).length === 0) { frenos.canonicoSinPeldanos.push(f); motivos.push("ancla sin peldaños"); }
    if (!f.scaling_rule) { frenos.sinRegla.push(f); motivos.push("SIN REGLA DE ESCALADO"); }
    if (derivados.length > 0 && derivadosBloq.length === derivados.length) {
      frenos.todosDerivadosBloqueados.push(f); motivos.push(`los ${derivadosBloq.length} derivados con candado`);
    } else if (derivadosBloq.length > 0) {
      frenos.algunosDerivadosBloqueados.push(f); motivos.push(`${derivadosBloq.length}/${derivados.length} derivados con candado`);
    }
    if (motivos.length === 0) frenos.libre.push(f);

    const dosis = miembros
      .map((b) => b.zone_volume_meters ?? b.target_volume_meters ?? b.zone_volume_seconds ?? b.target_duration_seconds)
      .filter((v) => v != null);
    const dosisDistintas = new Set(dosis).size;

    filas.push(
      `${(dOf.get(f.discipline_id) + " · " + zOf.get(f.zone_id) + " · " + oOf.get(f.objective_id)).padEnd(52)}` +
        `niv=${String(nivelesPresentes.size).padStart(2)} ancla=${anchorN ? "N" + anchorN : "—"} ` +
        `dosis distintas=${String(dosisDistintas).padStart(2)}/${String(dosis.length).padStart(2)}  ` +
        `${motivos.length ? motivos.join(" + ") : "LIBRE (propagaría)"}`,
    );
  }

  console.log(`sin regla de escalado calibrada (aborta: no_scaling_rule) . ${frenos.sinRegla.length}  (${pct(frenos.sinRegla.length, families.length)})`);
  console.log(`sin canonical_block_id (no hay de dónde copiar) ........... ${frenos.sinCanonico.length}`);
  console.log(`canonical_block_id apunta a un bloque que ya no existe .... ${frenos.canonicoInexistente.length}`);
  console.log(`el ancla no tiene ningún peldaño en la espina ............. ${frenos.canonicoSinPeldanos.length}`);
  console.log(`TODOS los derivados con candado (se saltan los 9) ......... ${frenos.todosDerivadosBloqueados.length}  (${pct(frenos.todosDerivadosBloqueados.length, families.length)})`);
  console.log(`algunos derivados con candado (bajada parcial) ............ ${frenos.algunosDerivadosBloqueados.length}`);
  console.log(`sin ningún freno (bajaría entera hoy mismo) ............... ${frenos.libre.length}  (${pct(frenos.libre.length, families.length)})`);

  console.log("\n   Detalle familia a familia:");
  for (const r of filas.sort()) console.log("     " + r);

  // ── 5. Solapamiento de frenos ─────────────────────────────────────────────
  console.log("\n" + "─".repeat(92));
  console.log("5 · SOLAPAMIENTO — si se quitaran los candados, ¿cuántas bajarían?");
  console.log("─".repeat(92));
  const sinReglaIds = new Set(frenos.sinRegla.map((f) => f.id));
  const conCandadoIds = new Set([...frenos.todosDerivadosBloqueados, ...frenos.algunosDerivadosBloqueados].map((f) => f.id));
  const soloCandado = [...conCandadoIds].filter((id) => !sinReglaIds.has(id));
  const soloRegla = [...sinReglaIds].filter((id) => !conCandadoIds.has(id));
  const ambos = [...conCandadoIds].filter((id) => sinReglaIds.has(id));
  console.log(`solo les frena el candado (quitarlo YA las libera) ........ ${soloCandado.length}`);
  console.log(`solo les frena la falta de regla ......................... ${soloRegla.length}`);
  console.log(`les frenan LAS DOS cosas (quitar el candado no basta) ..... ${ambos.length}`);
  console.log(`ninguna de las dos ....................................... ${families.length - soloCandado.length - soloRegla.length - ambos.length}`);

  // ── 6. Bloques sin familia: fuera del sistema de bajada ───────────────────
  console.log("\n" + "─".repeat(92));
  console.log("6 · FUERA DEL SISTEMA — bloques que ninguna familia cubre");
  console.log("─".repeat(92));
  const huerfanos = blocks.filter((b) => b.family_id == null);
  console.log(`bloques sin family_id ...................... ${huerfanos.length}  (${pct(huerfanos.length, blocks.length)})`);
  console.log(`  de ésos, con candado ..................... ${huerfanos.filter((b) => b.level_locked).length}`);
  const ternasHuerfanas = new Map<string, number>();
  for (const b of huerfanos) ternasHuerfanas.set(L(b), (ternasHuerfanas.get(L(b)) ?? 0) + 1);
  console.log(`  ternas afectadas ......................... ${ternasHuerfanas.size}`);
  for (const [k, v] of [...ternasHuerfanas].sort((a, b) => b[1] - a[1])) console.log(`     ${String(v).padStart(3)} bloques   ${k}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
