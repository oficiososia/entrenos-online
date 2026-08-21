/**
 * BLOQUES POR COORDENADA — MEDICIÓN, SOLO LECTURA. Ni un UPDATE, ni un INSERT.
 *
 * Pregunta que contesta: el entrenador dice que «puede haber más de un bloque
 * para un objetivo y una zona». La pantalla de la celda
 * (`components/library/cell-levels-screen.tsx:99-103`) indexa las filas con
 * `Map.set(row.level_n, row)`, y `Map.set` MACHACA: dos bloques en la misma
 * coordenada (disciplina × zona × objetivo × nivel) → la pantalla enseña uno
 * solo, en silencio, y cuál sobrevive depende del orden de llegada.
 *
 * Cuatro cifras:
 *   1. Coordenadas (disc, zona, obj, nivel) con MÁS DE UN workout_blocks.
 *   2. Entrenos (`workouts`) que quedan invisibles por eso.
 *   3. Familias distintas por coordenada (disc, zona, obj) — ignorando nivel.
 *   4. Reparto: cuántas coordenadas con 1 familia, con 2, con más.
 *
 * PostgREST corta en 1.000 filas (`db_max_rows`) y `.limit()` NO lo levanta:
 * devuelve las mil primeras sin avisar. Todo se pagina con `.range()`, y cada
 * población se contrasta contra un `count: "exact"` como segunda vía.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_bloques-por-coordenada.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/** Paginación obligatoria + verificación del total por segunda vía. */
async function pageAll<T>(
  table: string,
  cols: string,
  orderCol = "id",
): Promise<{ rows: T[]; exact: number | null }> {
  const { count, error: cErr } = await db
    .from(table)
    .select("*", { count: "exact", head: true });
  if (cErr) throw new Error(`${table} (count): ${cErr.message}`);

  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db
      .from(table)
      .select(cols)
      .order(orderCol)
      .range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return { rows: out, exact: count ?? null };
}

interface Block {
  id: number;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
  family_id: string | null;
  name: string | null;
  owner_user_id: string | null;
  level_locked: boolean;
}
interface Workout {
  id: number;
  block_id: number;
  variation_index: number | null;
  parent_workout_id: number | null;
  description: string | null;
}
interface Family {
  id: string;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  canonical_block_id: number | null;
  name: string | null;
  owner_user_id: string | null;
}

function pct(n: number, d: number): string {
  return d === 0 ? "—" : `${((100 * n) / d).toFixed(1)}%`;
}

async function main() {
  console.log("═".repeat(78));
  console.log("BLOQUES POR COORDENADA — solo lectura");
  console.log("═".repeat(78));

  // ── Poblaciones ──────────────────────────────────────────────────────────
  const discs = await pageAll<{ id: number; code: string }>("disciplines", "id,code");
  const zones = await pageAll<{ id: number; code: string; discipline_id: number }>(
    "zones",
    "id,code,discipline_id",
  );
  const objs = await pageAll<{ id: number; code: string; name: string; parent_code: string }>(
    "objectives",
    "id,code,name,parent_code",
  );
  const levels = await pageAll<{ id: number; n: number }>("athlete_levels", "id,n");
  const blocksR = await pageAll<Block>(
    "workout_blocks",
    "id,discipline_id,zone_id,objective_id,level_id,family_id,name,owner_user_id,level_locked",
  );
  const workoutsR = await pageAll<Workout>(
    "workouts",
    "id,block_id,variation_index,parent_workout_id,description",
  );
  const famsR = await pageAll<Family>(
    "workout_families",
    "id,discipline_id,zone_id,objective_id,canonical_block_id,name,owner_user_id",
    "created_at",
  );

  const blocks = blocksR.rows;
  const workouts = workoutsR.rows;
  const fams = famsR.rows;

  console.log("\n── POBLACIÓN MEDIDA (paginada con .range(), total por count exact) ──");
  for (const [label, r] of [
    ["disciplines", discs],
    ["zones", zones],
    ["objectives", objs],
    ["athlete_levels", levels],
    ["workout_blocks", blocksR],
    ["workouts", workoutsR],
    ["workout_families", famsR],
  ] as const) {
    const ok = r.exact === null || r.exact === r.rows.length ? "OK" : "¡DESCUADRE!";
    console.log(
      `  ${label.padEnd(18)} leídas ${String(r.rows.length).padStart(6)}  ` +
        `count exact ${String(r.exact ?? "?").padStart(6)}  ${ok}`,
    );
  }

  const discCode = new Map(discs.rows.map((d) => [d.id, d.code]));
  const zoneCode = new Map(zones.rows.map((z) => [z.id, z.code]));
  const objCode = new Map(objs.rows.map((o) => [o.id, o.code]));
  const objName = new Map(objs.rows.map((o) => [o.id, o.name]));
  const levelN = new Map(levels.rows.map((l) => [l.id, l.n]));

  // Entrenos por bloque (mismo corte que la pantalla: texto no vacío).
  const woByBlock = new Map<number, Workout[]>();
  for (const w of workouts) {
    const arr = woByBlock.get(w.block_id) ?? [];
    arr.push(w);
    woByBlock.set(w.block_id, arr);
  }
  const conTexto = (ws: Workout[]) => ws.filter((w) => (w.description ?? "").trim().length > 0);

  // ── Propietarios: qué ve la pantalla ─────────────────────────────────────
  const owners = new Map<string, number>();
  for (const b of blocks) owners.set(b.owner_user_id ?? "NULL(global)", (owners.get(b.owner_user_id ?? "NULL(global)") ?? 0) + 1);
  console.log("\n── owner_user_id de workout_blocks (la pantalla filtra NULL o el usuario) ──");
  for (const [k, v] of [...owners].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(40)} ${String(v).padStart(5)} bloques  (${pct(v, blocks.length)})`);
  }

  // Blocks por disciplina — el corte de 1.000 de getCatalogSheetRaw (sin .range()).
  console.log("\n── bloques por disciplina (getCatalogSheetRaw NO pagina: corta en 1.000) ──");
  const byDisc = new Map<string, number>();
  for (const b of blocks) {
    const c = discCode.get(b.discipline_id) ?? `id:${b.discipline_id}`;
    byDisc.set(c, (byDisc.get(c) ?? 0) + 1);
  }
  for (const [k, v] of [...byDisc].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(14)} ${String(v).padStart(5)}${v >= 1000 ? "  ⚠ ROZA/SUPERA EL TOPE" : ""}`);
  }

  // ── 1. Coordenadas con más de un bloque ──────────────────────────────────
  const coordKey = (b: Block) =>
    `${discCode.get(b.discipline_id) ?? b.discipline_id}|${zoneCode.get(b.zone_id) ?? b.zone_id}|${objCode.get(b.objective_id) ?? b.objective_id}|N${levelN.get(b.level_id) ?? b.level_id}`;

  const porCoord = new Map<string, Block[]>();
  for (const b of blocks) {
    const k = coordKey(b);
    const arr = porCoord.get(k) ?? [];
    arr.push(b);
    porCoord.set(k, arr);
  }
  const colisiones = [...porCoord.entries()].filter(([, v]) => v.length > 1);

  console.log("\n" + "═".repeat(78));
  console.log("CIFRA 1 — coordenadas (disc, zona, objetivo, NIVEL) con >1 bloque");
  console.log("═".repeat(78));
  console.log(`  Población: los ${blocks.length} workout_blocks de la base, TODOS los dueños.`);
  console.log(`  Coordenadas distintas ocupadas: ${porCoord.size}`);
  console.log(`  Coordenadas con >1 bloque:      ${colisiones.length}  (${pct(colisiones.length, porCoord.size)})`);
  const bloquesEnColision = colisiones.reduce((s, [, v]) => s + v.length, 0);
  console.log(`  Bloques implicados:             ${bloquesEnColision}  (${pct(bloquesEnColision, blocks.length)} del catálogo)`);

  if (colisiones.length > 0) {
    const hist = new Map<number, number>();
    for (const [, v] of colisiones) hist.set(v.length, (hist.get(v.length) ?? 0) + 1);
    console.log("\n  Reparto por tamaño del choque:");
    for (const [k, v] of [...hist].sort((a, b) => a[0] - b[0])) {
      console.log(`    ${k} bloques en la misma coordenada: ${v} coordenadas`);
    }

    console.log("\n  DETALLE (hasta 40 coordenadas):");
    for (const [k, v] of colisiones.slice(0, 40)) {
      const [d, z, o, n] = k.split("|");
      console.log(`\n    ${d} · ${z} · ${o} (${objName.get(v[0].objective_id) ?? "?"}) · ${n}`);
      for (const b of v) {
        const ws = conTexto(woByBlock.get(b.id) ?? []);
        const espina = ws.filter((w) => w.variation_index !== null).length;
        const colg = ws.filter((w) => w.variation_index === null).length;
        console.log(
          `      block ${String(b.id).padStart(5)} · nombre=${JSON.stringify(b.name)} · familia=${b.family_id ?? "—(suelto)"} · dueño=${b.owner_user_id ?? "global"} · locked=${b.level_locked} · entrenos: ${espina} espina + ${colg} colgadas`,
        );
      }
    }
    if (colisiones.length > 40) console.log(`\n    … y ${colisiones.length - 40} coordenadas más.`);
  }

  // ── 2. Entrenos invisibles ───────────────────────────────────────────────
  console.log("\n" + "═".repeat(78));
  console.log("CIFRA 2 — entrenos que quedan invisibles en la pantalla de la celda");
  console.log("═".repeat(78));
  let totalEnColision = 0;
  let minInvisibles = 0; // total − el bloque más gordo de cada grupo (el mejor caso)
  let maxInvisibles = 0; // total − el bloque más flaco (el peor caso)
  let bloquesPerdedoresMin = 0;
  for (const [, v] of colisiones) {
    const counts = v.map((b) => conTexto(woByBlock.get(b.id) ?? []).length);
    const tot = counts.reduce((a, c) => a + c, 0);
    totalEnColision += tot;
    minInvisibles += tot - Math.max(...counts);
    maxInvisibles += tot - Math.min(...counts);
    bloquesPerdedoresMin += v.length - 1;
  }
  console.log(`  Población: los ${workouts.length} workouts con texto no vacío colgados de los bloques en choque.`);
  console.log(`  Entrenos en coordenadas con choque: ${totalEnColision}`);
  console.log(`  Invisibles — MEJOR caso (gana el bloque con más entrenos): ${minInvisibles}`);
  console.log(`  Invisibles — PEOR caso  (gana el bloque con menos):        ${maxInvisibles}`);
  console.log(`  Bloques que la pantalla no puede enseñar (uno por choque): ${bloquesPerdedoresMin}`);

  // ── 2b. Segunda vía: ¿QUIÉN gana de verdad? Orden natural de PostgREST ────
  if (colisiones.length > 0) {
    console.log("\n  ── SEGUNDA VÍA: quién gana con el orden REAL que devuelve PostgREST ──");
    console.log("     (misma consulta que getCatalogSheetRaw: sin .order(); el último gana en Map.set)");
    const discsConChoque = new Set(colisiones.map(([k]) => k.split("|")[0]));
    let invisiblesReales = 0;
    for (const dcode of discsConChoque) {
      const did = discs.rows.find((d) => d.code === dcode)?.id;
      if (did === undefined) continue;
      const { data, error } = await db
        .from("workout_blocks")
        .select("id,discipline_id,zone_id,objective_id,level_id")
        .eq("discipline_id", did);
      if (error) {
        console.log(`     ${dcode}: error ${error.message}`);
        continue;
      }
      const llegada = new Map<string, number>(); // coord → id del ÚLTIMO (el que sobrevive)
      for (const r of (data ?? []) as Block[]) llegada.set(coordKey(r), r.id);
      for (const [k, v] of colisiones) {
        if (!k.startsWith(`${dcode}|`)) continue;
        const ganador = llegada.get(k);
        for (const b of v) {
          if (b.id !== ganador) invisiblesReales += conTexto(woByBlock.get(b.id) ?? []).length;
        }
        console.log(`     ${k}: gana block ${ganador} · pierden ${v.filter((b) => b.id !== ganador).map((b) => b.id).join(", ")}`);
      }
    }
    console.log(`\n     Entrenos invisibles con ESE orden concreto: ${invisiblesReales}`);
    console.log("     (el orden natural no está garantizado — puede cambiar tras un UPDATE o un VACUUM)");
  }

  // ── 3. Familias por coordenada (ignorando nivel) ─────────────────────────
  console.log("\n" + "═".repeat(78));
  console.log("CIFRA 3 — familias distintas por coordenada (disc, zona, objetivo) — SIN nivel");
  console.log("═".repeat(78));

  const coordSinNivel = (b: Block) =>
    `${discCode.get(b.discipline_id) ?? b.discipline_id}|${zoneCode.get(b.zone_id) ?? b.zone_id}|${objCode.get(b.objective_id) ?? b.objective_id}`;

  const famsPorCoord = new Map<string, Set<string>>();
  const sueltosPorCoord = new Map<string, number>();
  const blocksPorCoord = new Map<string, number>();
  for (const b of blocks) {
    const k = coordSinNivel(b);
    blocksPorCoord.set(k, (blocksPorCoord.get(k) ?? 0) + 1);
    if (b.family_id) {
      const s = famsPorCoord.get(k) ?? new Set<string>();
      s.add(b.family_id);
      famsPorCoord.set(k, s);
    } else {
      sueltosPorCoord.set(k, (sueltosPorCoord.get(k) ?? 0) + 1);
    }
  }
  const coordsOcupadas = [...blocksPorCoord.keys()];
  console.log(`  Población: los ${blocks.length} workout_blocks, agrupados por (disc, zona, objetivo).`);
  console.log(`  Coordenadas (disc, zona, obj) ocupadas: ${coordsOcupadas.length}`);
  const totalFamsEnBloques = new Set(blocks.map((b) => b.family_id).filter(Boolean)).size;
  console.log(`  Familias distintas referenciadas por bloques: ${totalFamsEnBloques}`);
  console.log(`  Bloques SUELTOS (family_id null): ${blocks.filter((b) => !b.family_id).length}  (${pct(blocks.filter((b) => !b.family_id).length, blocks.length)})`);

  // Segunda vía: la propia tabla workout_families.
  const famsTablaPorCoord = new Map<string, Family[]>();
  for (const f of fams) {
    const k = `${discCode.get(f.discipline_id) ?? f.discipline_id}|${zoneCode.get(f.zone_id) ?? f.zone_id}|${objCode.get(f.objective_id) ?? f.objective_id}`;
    const arr = famsTablaPorCoord.get(k) ?? [];
    arr.push(f);
    famsTablaPorCoord.set(k, arr);
  }
  console.log(`\n  SEGUNDA VÍA — tabla workout_families (${fams.length} filas):`);
  console.log(`    Coordenadas con familia registrada: ${famsTablaPorCoord.size}`);
  const multiFamTabla = [...famsTablaPorCoord.entries()].filter(([, v]) => v.length > 1);
  console.log(`    Coordenadas con >1 familia en la tabla: ${multiFamTabla.length}`);
  for (const [k, v] of multiFamTabla.slice(0, 20)) {
    console.log(`      ${k}: ${v.length} familias → ${v.map((f) => `${f.name ?? "(sin nombre)"}[canónico ${f.canonical_block_id ?? "—"}]`).join(" · ")}`);
  }

  // ── 4. Reparto: cuántas coordenadas con 1, 2, N familias ─────────────────
  console.log("\n" + "═".repeat(78));
  console.log("CIFRA 4 — reparto de familias por coordenada");
  console.log("═".repeat(78));
  const reparto = new Map<number, number>();
  const repartoSueltos = new Map<number, number>();
  for (const k of coordsOcupadas) {
    const nf = famsPorCoord.get(k)?.size ?? 0;
    reparto.set(nf, (reparto.get(nf) ?? 0) + 1);
    const ns = sueltosPorCoord.get(k) ?? 0;
    repartoSueltos.set(ns, (repartoSueltos.get(ns) ?? 0) + 1);
  }
  console.log(`  Población: las ${coordsOcupadas.length} coordenadas (disc, zona, obj) que tienen al menos un bloque.`);
  console.log("\n  Familias distintas por coordenada:");
  for (const [k, v] of [...reparto].sort((a, b) => a[0] - b[0])) {
    console.log(`    ${k} familia(s): ${String(v).padStart(4)} coordenadas  (${pct(v, coordsOcupadas.length)})`);
  }
  console.log("\n  Bloques sueltos (sin familia) por coordenada:");
  for (const [k, v] of [...repartoSueltos].sort((a, b) => a[0] - b[0])) {
    console.log(`    ${k} suelto(s): ${String(v).padStart(4)} coordenadas  (${pct(v, coordsOcupadas.length)})`);
  }

  console.log("\n  Coordenadas con MÁS de una familia (detalle, hasta 30):");
  const multi = coordsOcupadas
    .filter((k) => (famsPorCoord.get(k)?.size ?? 0) > 1)
    .sort((a, b) => (famsPorCoord.get(b)?.size ?? 0) - (famsPorCoord.get(a)?.size ?? 0));
  if (multi.length === 0) console.log("    ninguna.");
  for (const k of multi.slice(0, 30)) {
    const ids = [...(famsPorCoord.get(k) ?? [])];
    const nombres = ids.map((id) => fams.find((f) => f.id === id)?.name ?? "(sin nombre)");
    console.log(`    ${k}: ${ids.length} familias · ${blocksPorCoord.get(k)} bloques · ${nombres.join(" · ")}`);
  }

  // ── Extra: ¿cuántos NIVELES ocupa cada coordenada? ───────────────────────
  console.log("\n  Niveles ocupados por coordenada (una familia sana llena los 10):");
  const nivelesPorCoord = new Map<string, Set<number>>();
  for (const b of blocks) {
    const k = coordSinNivel(b);
    const s = nivelesPorCoord.get(k) ?? new Set<number>();
    s.add(levelN.get(b.level_id) ?? -1);
    nivelesPorCoord.set(k, s);
  }
  const repN = new Map<number, number>();
  for (const [, s] of nivelesPorCoord) repN.set(s.size, (repN.get(s.size) ?? 0) + 1);
  for (const [k, v] of [...repN].sort((a, b) => a[0] - b[0])) {
    console.log(`    ${String(k).padStart(2)} nivel(es) distintos: ${String(v).padStart(4)} coordenadas`);
  }

  console.log("\n" + "═".repeat(78));
  console.log("FIN — ninguna escritura ejecutada.");
  console.log("═".repeat(78));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
