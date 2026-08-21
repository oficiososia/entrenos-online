/**
 * SOLO LECTURA. Tercera tanda: corregir las lentes mal puestas de la segunda.
 *
 *  M6b. La vía real de pegado alimentada con el CSV DE VERDAD (no con las
 *       descripciones concatenadas a mano, que era una lente falsa).
 *  M6c. La trampa del «calentamiento»: una sola línea accesoria funde el
 *       pegado entero en UN solo entreno.
 *  M9b. Series × tamaño con VARIAS lentes, porque el signo cambia según cuál.
 *  M8b. Transiciones de solo-descanso, por disciplina y zona.
 *  M10. La columna de carrera Z4 «10x2'» que él cita.
 *  M11. Familia hermana: ¿cuántas celdas tienen con quién compararse?
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

import { readShape } from "@/lib/workouts/ladder-grammar";
import { parseTrainingPeaksPaste } from "@/lib/workouts/import-trainingpeaks";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function pagina<T>(f: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await f(i, i + 999);
    if (error) throw error;
    if (!data?.length) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;
const corr = (xs: number[], ys: number[]) => {
  const n = xs.length;
  if (n < 3) return NaN;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { const a = xs[i]! - mx, b = ys[i]! - my; num += a * b; dx += a * a; dy += b * b; }
  return num / Math.sqrt(dx * dy);
};

async function main() {
  /* ------------------------------------------------------------------ M6b */
  console.log("=".repeat(78));
  console.log("M6b — LA VÍA REAL: el CSV de «Export Data» tal cual, por `parseTrainingPeaksPaste`");
  console.log("=".repeat(78));
  for (const y of ["y2425", "y2526"]) {
    const csv = readFileSync(`C:/Users/migue/Desktop/historico-tp/${y}/workouts.csv`, "utf8");
    const r = parseTrainingPeaksPaste(csv);
    const est: Record<string, number> = { parsed: 0, partial: 0, unparsed: 0 };
    let conZona = 0;
    const porDisc: Record<string, Record<string, number>> = {};
    for (const w of r.workouts) {
      est[w.status] = (est[w.status] ?? 0) + 1;
      if (w.zone) conZona++;
      porDisc[w.discipline] ??= { parsed: 0, partial: 0, unparsed: 0, zona: 0 };
      porDisc[w.discipline]![w.status] = (porDisc[w.discipline]![w.status] ?? 0) + 1;
      if (w.zone) porDisc[w.discipline]!.zona = (porDisc[w.discipline]!.zona ?? 0) + 1;
    }
    const n = r.workouts.length;
    console.log(`  ${y}: fuente=${r.source}  entrenos leídos=${n}  descartados=${r.skipped.length}`);
    console.log(`    parsed ${est.parsed} (${pct(est.parsed!, n)})  partial ${est.partial} (${pct(est.partial!, n)})  unparsed ${est.unparsed} (${pct(est.unparsed!, n)})  ·  con zona ${conZona} (${pct(conZona, n)})`);
    for (const [d, m] of Object.entries(porDisc)) {
      const t = m.parsed! + m.partial! + m.unparsed!;
      console.log(`      ${d.padEnd(10)} n=${String(t).padStart(3)}  parsed ${pct(m.parsed!, t)}  partial ${pct(m.partial!, t)}  unparsed ${pct(m.unparsed!, t)}  ·  zona ${pct(m.zona ?? 0, t)}`);
    }
    const motivos: Record<string, number> = {};
    for (const s of r.skipped) motivos[s.reason.replace(/«[^»]*»/, "«…»")] = (motivos[s.reason.replace(/«[^»]*»/, "«…»")] ?? 0) + 1;
    console.log(`    motivos de descarte: ${Object.entries(motivos).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(" · ")}`);
  }

  /* ------------------------------------------------------------------ M6c */
  console.log();
  console.log("=".repeat(78));
  console.log("M6c — LA TRAMPA: una línea con «calentamiento»/«técnica» funde el pegado entero");
  console.log("=".repeat(78));
  const seis = ["8x2' Z4 /1'", "4x6' Z4 /2'", "3x8' Z4 /2'", "3x10' Z4 /2'", "5x6' Z4 /2'", "2x12' Z4 /3'"];
  const limpio = parseTrainingPeaksPaste(seis.join("\n"), { discipline: "carrera" });
  console.log(`  seis líneas limpias → ${limpio.workouts.length} entrenos.  notas: ${limpio.notes.join(" | ") || "(ninguna)"}`);
  const conCal = [...seis];
  conCal[2] = "3x8' Z4 /2' (tras 15' de calentamiento)";
  const sucio = parseTrainingPeaksPaste(conCal.join("\n"), { discipline: "carrera" });
  console.log(`  la MISMA lista con la palabra «calentamiento» en una sola línea → ${sucio.workouts.length} entrenos.`);
  console.log(`    notas: ${sucio.notes.join(" | ") || "(ninguna)"}`);
  const conTec = [...seis];
  conTec[4] = "5x6' Z4 /2' + técnica";
  const sucio2 = parseTrainingPeaksPaste(conTec.join("\n"), { discipline: "carrera" });
  console.log(`  y con «técnica» en una sola línea → ${sucio2.workouts.length} entrenos.`);
  const conBlanco = parseTrainingPeaksPaste(conCal.join("\n\n"), { discipline: "carrera" });
  console.log(`  el remedio (línea en blanco entre entrenos) → ${conBlanco.workouts.length} entrenos.`);

  /* ------------------------------------------------------------ catálogo */
  const blocks = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id,family_id").order("id").range(a, b),
  );
  const ws = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workouts").select("id,block_id,description,variation_index,source,zone_amount,pieces,longest_bout,recovery_amount,hardness,measure_unit").order("id").range(a, b),
  );
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const O = Object.fromEntries((await db.from("objectives").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const B = Object.fromEntries(blocks.map((b) => [b.id as number, b]));

  /* ------------------------------------------------------------------ M9b */
  console.log();
  console.log("=".repeat(78));
  console.log("M9b — SERIES × TAMAÑO: el signo depende de la lente. Tres lentes.");
  console.log("=".repeat(78));
  const suyos = ws.filter((w) => w.source !== "llm_variation" && w.pieces != null && w.longest_bout != null && w.zone_amount != null && (w.pieces as number) > 0 && (w.longest_bout as number) > 0 && (w.zone_amount as number) > 0);
  const lentes: [string, (w: Record<string, unknown>) => number, (w: Record<string, unknown>) => number][] = [
    ["nº de piezas  vs  TAMAÑO de la pieza", (w) => w.longest_bout as number, (w) => w.pieces as number],
    ["nº de piezas  vs  VOLUMEN total en zona", (w) => w.zone_amount as number, (w) => w.pieces as number],
    ["TAMAÑO de pieza vs VOLUMEN total en zona", (w) => w.zone_amount as number, (w) => w.longest_bout as number],
  ];
  for (const [nombre, fx, fy] of lentes) {
    console.log(`  ${nombre.padEnd(44)} global r=${corr(suyos.map(fx), suyos.map(fy)).toFixed(3)}  (n=${suyos.length})`);
    for (const disc of ["natacion", "ciclismo", "carrera"]) {
      const sel = suyos.filter((w) => D[(B[w.block_id as number]?.discipline_id) as number] === disc);
      if (sel.length < 30) continue;
      console.log(`      ${disc.padEnd(10)} r=${corr(sel.map(fx), sel.map(fy)).toFixed(3)}  (n=${sel.length})`);
    }
  }
  // DENTRO de una misma celda-nivel (el sitio donde de verdad se compara)
  console.log("  ...y DENTRO de cada celda-nivel (media de las r por bloque con >=4 peldaños):");
  for (const [nombre, fx, fy] of lentes) {
    const rs: number[] = [];
    const porB = new Map<number, Record<string, unknown>[]>();
    for (const w of suyos) {
      const a = porB.get(w.block_id as number) ?? [];
      a.push(w);
      porB.set(w.block_id as number, a);
    }
    for (const a of porB.values()) {
      if (a.length < 4) continue;
      const r = corr(a.map(fx), a.map(fy));
      if (isFinite(r)) rs.push(r);
    }
    const media = rs.reduce((s, v) => s + v, 0) / Math.max(1, rs.length);
    console.log(`      ${nombre.padEnd(44)} r media = ${media.toFixed(3)}   (${rs.length} bloques)`);
  }

  /* ------------------------------------------------------------------ M8b */
  console.log();
  console.log("=".repeat(78));
  console.log("M8b — SOLO-DESCANSO, por disciplina y zona");
  console.log("=".repeat(78));
  const porBloque = new Map<number, Record<string, unknown>[]>();
  for (const w of ws) {
    if (w.variation_index == null || w.source === "llm_variation") continue;
    const a = porBloque.get(w.block_id as number) ?? [];
    a.push(w);
    porBloque.set(w.block_id as number, a);
  }
  for (const a of porBloque.values()) a.sort((x, y) => (x.variation_index as number) - (y.variation_index as number));
  const tabla = new Map<string, { t: number; sd: number }>();
  for (const [bid, a] of porBloque) {
    const b = B[bid];
    if (!b) continue;
    const k = `${D[b.discipline_id as number]}|${Z[b.zone_id as number]}`;
    const e = tabla.get(k) ?? { t: 0, sd: 0 };
    for (let i = 1; i < a.length; i++) {
      const p = readShape(String(a[i - 1]!.description));
      const c = readShape(String(a[i]!.description));
      e.t++;
      if (p.shapeKey !== c.shapeKey || p.slots.length !== c.slots.length) continue;
      const mov = p.slots.map((s, j) => (s.value !== c.slots[j]!.value ? s.lever : null)).filter(Boolean) as string[];
      if (mov.length > 0 && mov.every((l) => l === "descanso" || l === "salida")) e.sd++;
    }
    tabla.set(k, e);
  }
  for (const [k, v] of [...tabla.entries()].sort((a, b) => b[1].sd - a[1].sd).slice(0, 14))
    console.log(`  ${k.padEnd(14)} transiciones=${String(v.t).padStart(4)}  solo-descanso=${String(v.sd).padStart(3)}  (${pct(v.sd, v.t)})`);

  /* ------------------------------------------------------------------ M10 */
  console.log();
  console.log("=".repeat(78));
  console.log("M10 — LA COLUMNA DE CARRERA Z4 QUE ÉL CITA: los «10x2' Z4»");
  console.log("=".repeat(78));
  const diez = ws.filter((w) => /^\s*10\s*x\s*2\s*['’]/.test(String(w.description)));
  console.log(`  peldaños que empiezan por «10x2'»: ${diez.length}`);
  for (const w of diez.slice(0, 14)) {
    const b = B[w.block_id as number];
    console.log(`    ${b ? `${D[b.discipline_id as number]}|${Z[b.zone_id as number]}|${O[b.objective_id as number]}|N${b.level_id}` : "?"} v${w.variation_index}  «${String(w.description)}»  vol=${w.zone_amount} desc=${w.recovery_amount} h=${(w.hardness as number | null)?.toFixed?.(3) ?? "—"}`);
  }
  // la escalera entera de la primera celda que salga
  const b0 = diez[0] ? B[diez[0].block_id as number] : null;
  if (b0) {
    const esc = ws.filter((w) => w.block_id === b0.id).sort((a, c) => (a.variation_index as number) - (c.variation_index as number));
    console.log(`  escalera completa de ${D[b0.discipline_id as number]}|${Z[b0.zone_id as number]}|${O[b0.objective_id as number]}|N${b0.level_id}:`);
    for (const w of esc)
      console.log(`    v${String(w.variation_index).padStart(2)}  «${String(w.description)}»   vol=${w.zone_amount}  desc=${w.recovery_amount}  piezas=${w.pieces}  h=${(w.hardness as number | null)?.toFixed?.(3) ?? "—"}  [${w.source}]`);
  }

  /* ------------------------------------------------------------------ M11 */
  console.log();
  console.log("=".repeat(78));
  console.log("M11 — LA FAMILIA HERMANA: ¿con quién puede compararse una celda?");
  console.log("=".repeat(78));
  const porFam = new Map<string, number>();
  let sinFam = 0;
  for (const b of blocks) {
    if (b.family_id == null) { sinFam++; continue; }
    const k = String(b.family_id);
    porFam.set(k, (porFam.get(k) ?? 0) + 1);
  }
  console.log(`  celdas-nivel sin familia: ${sinFam} de ${blocks.length} (${pct(sinFam, blocks.length)})`);
  console.log(`  familias distintas: ${porFam.size}`);
  // hermanas = misma disciplina+zona, distinto objetivo
  const dz = new Map<string, Set<string>>();
  for (const b of blocks) {
    const k = `${D[b.discipline_id as number]}|${Z[b.zone_id as number]}`;
    const s = dz.get(k) ?? new Set<string>();
    s.add(O[b.objective_id as number] as string);
    dz.set(k, s);
  }
  let conHermana = 0;
  for (const b of blocks) {
    const k = `${D[b.discipline_id as number]}|${Z[b.zone_id as number]}`;
    if ((dz.get(k)?.size ?? 0) > 1) conHermana++;
  }
  console.log(`  celdas-nivel con al menos UNA hermana (misma disciplina+zona, otro objetivo): ${conHermana} (${pct(conHermana, blocks.length)})`);
  // hermanas de nivel: misma columna, otro nivel
  const col = new Map<string, number>();
  for (const b of blocks) {
    const k = `${D[b.discipline_id as number]}|${Z[b.zone_id as number]}|${O[b.objective_id as number]}`;
    col.set(k, (col.get(k) ?? 0) + 1);
  }
  const hist: Record<number, number> = {};
  for (const v of col.values()) hist[v] = (hist[v] ?? 0) + 1;
  console.log(`  columnas (disciplina|zona|objetivo): ${col.size}  ·  niveles por columna: ${Object.entries(hist).sort((a, b) => Number(a[0]) - Number(b[0])).map(([k, v]) => `${k} niveles→${v} columnas`).join("  ")}`);
}

void main();
