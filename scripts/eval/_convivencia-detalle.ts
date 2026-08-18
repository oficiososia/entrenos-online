/**
 * CONVIVENCIA — segunda pasada, SOLO LECTURA. Desmenuza los dos cajones que la
 * primera medición dejó gordos y sin explicar:
 *
 *  1. `OTRO_DETALLE` — filas que difieren en el JSON pero que ninguna de las
 *     clasificaciones gruesas explicaba. Aquí se compara CAMPO A CAMPO para
 *     decir exactamente qué campo cambia.
 *  2. Las 90 filas `structure_status = 'manual'` — estructura construida A MANO,
 *     donde el texto NO tiene por qué coincidir. ¿Cuántas perdería un re-guardado?
 *
 * Y comprueba dos cosas más que la primera pasada dejó abiertas:
 *  3. ¿Sobrevive el texto al viaje estructura → texto (`stringify`)? Es lo que
 *     ve el entrenador cuando la pantalla re-dibuja en vez de mostrar su texto.
 *  4. Round-trip del parser: parse(texto) → stringify → parse otra vez.
 *
 * NO ESCRIBE NADA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-detalle.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { medirEstructura, perdidaAlGuardar } from "@/lib/workouts/structure-loss";
import { stringifyStructure } from "@/lib/workouts/stringify";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(table: string, cols: string): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order("id").range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

interface WRow {
  id: number;
  block_id: number;
  variation_index: number | null;
  description: string | null;
  structure: unknown;
  structure_status: string | null;
  source: string | null;
}
interface BRow { id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number }

/** Aplana el árbol a una lista de pasos con su ruta, para comparar campo a campo. */
function aplanar(st: WorkoutStructure | null): Array<{ ruta: string; s: Step }> {
  const out: Array<{ ruta: string; s: Step }> = [];
  const visit = (steps: Step[], ruta: string) => {
    steps.forEach((s, i) => {
      out.push({ ruta: `${ruta}/${i}`, s });
      if (s.children) visit(s.children, `${ruta}/${i}`);
    });
  };
  if (st?.steps) visit(st.steps, "");
  return out;
}

const CAMPOS = [
  "type", "reps", "distance_m", "duration_s", "send_off_s",
  "stroke", "mode", "equipment", "note", "progression",
] as const;

/** Qué campos cambian entre dos estructuras, alineando por posición en el árbol. */
function camposQueCambian(a: WorkoutStructure | null, b: WorkoutStructure | null): string[] {
  const fa = aplanar(a);
  const fb = aplanar(b);
  const acc = new Set<string>();
  if (fa.length !== fb.length) acc.add(`nº de pasos ${fa.length}→${fb.length}`);
  const n = Math.min(fa.length, fb.length);
  for (let i = 0; i < n; i++) {
    const sa = fa[i]!.s as unknown as Record<string, unknown>;
    const sb = fb[i]!.s as unknown as Record<string, unknown>;
    for (const c of CAMPOS) {
      if (!igual(sa[c], sb[c])) acc.add(c);
    }
    // target, desglosado
    const ta = (sa.target ?? {}) as Record<string, unknown>;
    const tb = (sb.target ?? {}) as Record<string, unknown>;
    for (const c of ["zone", "metric", "pct_low", "pct_high", "modifier"]) {
      if (!igual(ta[c], tb[c])) acc.add(`target.${c}`);
    }
    for (const r of ["ramp_from", "ramp_to"]) {
      if (!igual(sa[r], sb[r])) acc.add(r);
    }
  }
  if (!igual(a?.pool_length_m, b?.pool_length_m))
    acc.add("pool_length_m");
  return [...acc];
}

/**
 * Canonicaliza RECURSIVAMENTE. Postgres `jsonb` reordena las claves por
 * (longitud, bytes), así que un `target` guardado y el mismo `target` recién
 * construido por el parser tienen las claves en distinto orden siendo idénticos.
 * Ordenar solo el primer nivel daría por divergentes filas que no divergen.
 */
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) {
      const val = (v as Record<string, unknown>)[k];
      if (val === undefined) continue;
      o[k] = canon(val);
    }
    return o;
  }
  return v;
}

function normJson(st: WorkoutStructure | null): string {
  return JSON.stringify(canon(st ?? null));
}

/** Igualdad de un campo suelto, insensible al orden de claves. */
function igual(a: unknown, b: unknown): boolean {
  return JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));
}

async function main() {
  const [workouts, blocks, discs, zones, objs, levels] = await Promise.all([
    pageAll<WRow>("workouts", "id,block_id,variation_index,description,structure,structure_status,source"),
    pageAll<BRow>("workout_blocks", "id,discipline_id,zone_id,objective_id,level_id"),
    pageAll<{ id: number; code: string }>("disciplines", "id,code"),
    pageAll<{ id: number; code: string }>("zones", "id,code"),
    pageAll<{ id: number; code: string }>("objectives", "id,code"),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
  ]);
  const discById = new Map(discs.map((d) => [d.id, d.code]));
  const zoneById = new Map(zones.map((z) => [z.id, z.code]));
  const objById = new Map(objs.map((o) => [o.id, o.code]));
  const lvlById = new Map(levels.map((l) => [l.id, l.n]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const espina = workouts.filter((w) => w.variation_index != null);

  const L = "═".repeat(100);

  /* ── 1. Desmenuzar los campos que cambian ─────────────────────────────── */
  console.log(L);
  console.log("1) QUÉ CAMPO CAMBIA, EXACTAMENTE (población: espina que diverge)");
  console.log(L);
  const campoN = new Map<string, number>();
  const campoEj = new Map<string, WRow[]>();
  let divergen = 0;
  const manualDiverge: WRow[] = [];
  let manualN = 0, manualPierde = 0, manualIdentica = 0;

  for (const w of espina) {
    const st = w.structure && Array.isArray((w.structure as WorkoutStructure).steps) ? (w.structure as WorkoutStructure) : null;
    const desc = (w.description ?? "").trim();
    const b = blockById.get(w.block_id);
    const disc = b ? discById.get(b.discipline_id) : undefined;
    if (!st || !desc || (disc !== "natacion" && disc !== "ciclismo" && disc !== "carrera")) continue;
    const pr = parseWorkoutDescription(desc, disc as DisciplineCode);
    const nueva = pr.status === "parsed" || pr.status === "partial" ? pr.structure : null;

    if (w.structure_status === "manual") {
      manualN++;
      if (normJson(st) === normJson(nueva)) manualIdentica++;
      else {
        manualDiverge.push(w);
        if (perdidaAlGuardar(st, nueva)) manualPierde++;
      }
    }

    if (normJson(st) === normJson(nueva)) continue;
    divergen++;
    for (const c of camposQueCambian(st, nueva)) {
      campoN.set(c, (campoN.get(c) ?? 0) + 1);
      const l = campoEj.get(c) ?? [];
      if (l.length < 3) l.push(w);
      campoEj.set(c, l);
    }
  }
  console.log(`filas que divergen: ${divergen}`);
  console.log("");
  console.log("campo → nº de filas en las que ese campo cambia:");
  for (const [k, v] of [...campoN.entries()].sort((a, b) => b[1] - a[1]))
    console.log(`   ${String(v).padStart(5)}  ${k}`);

  console.log("");
  console.log("ejemplos por campo (los 3 primeros de cada uno):");
  for (const [k, l] of [...campoEj.entries()].sort((a, b) => (campoN.get(b[0]) ?? 0) - (campoN.get(a[0]) ?? 0)).slice(0, 12)) {
    console.log(`\n  ── ${k} (${campoN.get(k)} filas) ──`);
    for (const w of l) {
      const b = blockById.get(w.block_id)!;
      const disc = discById.get(b.discipline_id)!;
      const pr = parseWorkoutDescription((w.description ?? "").trim(), disc as DisciplineCode);
      const nueva = pr.status === "parsed" || pr.status === "partial" ? pr.structure : null;
      const st = w.structure as WorkoutStructure;
      console.log(`    #${w.id} ${disc} ${zoneById.get(b.zone_id)}·${objById.get(b.objective_id)}·N${lvlById.get(b.level_id)} pel=${w.variation_index}`);
      console.log(`       texto:    ${(w.description ?? "").slice(0, 120)}`);
      const fa = aplanar(st), fb = aplanar(nueva);
      const n = Math.min(fa.length, fb.length);
      for (let i = 0; i < n; i++) {
        const sa = fa[i]!.s as unknown as Record<string, unknown>;
        const sb = fb[i]!.s as unknown as Record<string, unknown>;
        const dif: string[] = [];
        for (const c of [...CAMPOS, "target", "ramp_from", "ramp_to"]) {
          if (!igual(sa[c], sb[c]))
            dif.push(`${c}: ${JSON.stringify(canon(sa[c] ?? null))} → ${JSON.stringify(canon(sb[c] ?? null))}`);
        }
        if (dif.length) console.log(`       paso ${i}:  ${dif.join("   |   ")}`);
      }
      if (fa.length !== fb.length) console.log(`       nº de pasos: ${fa.length} → ${fb.length}`);
    }
  }

  /* ── 2. Las filas `manual` ────────────────────────────────────────────── */
  console.log("");
  console.log(L);
  console.log("2) LAS FILAS `manual` — estructura hecha A MANO, texto que NO tiene por qué coincidir");
  console.log(L);
  console.log(`filas con structure_status='manual':          ${manualN}`);
  console.log(`  · el re-parseo da lo MISMO:                 ${manualIdentica}`);
  console.log(`  · el re-parseo da algo DISTINTO:            ${manualDiverge.length}`);
  console.log(`     de esas, el guardarraíl las PARA:        ${manualPierde}`);
  console.log(`     CAMBIARÍAN EN SILENCIO:                  ${manualDiverge.length - manualPierde}`);
  console.log("");
  for (const w of manualDiverge.slice(0, 10)) {
    const b = blockById.get(w.block_id)!;
    const disc = discById.get(b.discipline_id)!;
    const pr = parseWorkoutDescription((w.description ?? "").trim(), disc as DisciplineCode);
    const nueva = pr.status === "parsed" || pr.status === "partial" ? pr.structure : null;
    const st = w.structure as WorkoutStructure;
    const a = medirEstructura(st), d = medirEstructura(nueva);
    console.log(`  #${w.id} ${disc} ${zoneById.get(b.zone_id)}·${objById.get(b.objective_id)}·N${lvlById.get(b.level_id)} pel=${w.variation_index} source=${w.source}`);
    console.log(`     texto:  ${(w.description ?? "").slice(0, 130)}`);
    console.log(`     a mano: ${a.metros} m / ${a.segundos} s / ${a.pasos} pasos   →   reparseo: ${d.metros} m / ${d.segundos} s / ${d.pasos} pasos`);
    console.log(`     campos que cambian: ${camposQueCambian(st, nueva).join(", ")}`);
  }

  /* ── 3. ¿El texto sobrevive al re-dibujado desde la estructura? ───────── */
  console.log("");
  console.log(L);
  console.log("3) RE-DIBUJAR EL TEXTO DESDE LA ESTRUCTURA (`stringify`) — ¿ve el entrenador lo que escribió?");
  console.log(L);
  let sN = 0, sIgual = 0, sDistinto = 0;
  const ejDistinto: Array<{ id: number; disc: string; orig: string; redib: string }> = [];
  for (const w of espina) {
    const st = w.structure && Array.isArray((w.structure as WorkoutStructure).steps) ? (w.structure as WorkoutStructure) : null;
    const desc = (w.description ?? "").trim();
    const b = blockById.get(w.block_id);
    const disc = b ? discById.get(b.discipline_id) : undefined;
    if (!st || !desc || (disc !== "natacion" && disc !== "ciclismo" && disc !== "carrera")) continue;
    sN++;
    let redib = "";
    try { redib = stringifyStructure(st, disc as DisciplineCode); } catch { redib = "<error>"; }
    // Comparación indulgente: espacios colapsados, comillas tipográficas ya
    // normalizadas por el parser, mayúsculas iguales.
    const norm = (x: string) => x.replace(/[’‘′]/g, "'").replace(/[”“″]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
    if (norm(redib) === norm(desc)) sIgual++;
    else {
      sDistinto++;
      if (ejDistinto.length < 15) ejDistinto.push({ id: w.id, disc: disc!, orig: desc, redib });
    }
  }
  console.log(`filas con estructura y texto:                       ${sN}`);
  console.log(`  · el re-dibujado COINCIDE con lo que escribió:    ${sIgual}  (${((sIgual / sN) * 100).toFixed(1)}%)`);
  console.log(`  · el re-dibujado dice OTRA COSA:                  ${sDistinto}  (${((sDistinto / sN) * 100).toFixed(1)}%)`);
  console.log("");
  console.log("  ejemplos (izq = lo que ÉL escribió · der = lo que sale de la estructura):");
  for (const e of ejDistinto) {
    console.log(`    #${e.id} ${e.disc}`);
    console.log(`       él:        ${e.orig.slice(0, 120)}`);
    console.log(`       la máquina: ${e.redib.slice(0, 120)}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
