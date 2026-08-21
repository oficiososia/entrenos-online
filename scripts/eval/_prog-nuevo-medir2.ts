/**
 * SOLO LECTURA. Segunda tanda de medidas para `_progresion-nueva.md`.
 *
 *  M5. La MENTIRA SILENCIOSA: cuántos textos que el parser NO entiende del todo
 *      salen igualmente con una dureza de aspecto normal cuando se le dice la
 *      zona de la celda.
 *  M6. La VÍA REAL de pegado (`parseTrainingPeaksPaste`), que parte por líneas —
 *      no es lo mismo que llamar al parser sobre la sesión entera.
 *  M7. La población descartada del CSV (honestidad sobre el denominador).
 *  M8. En el CATÁLOGO: transiciones donde SOLO se mueve el descanso.
 *  M9. Series × tamaño: ¿crece el nº de piezas con el tamaño?
 *
 * Cero llamadas al modelo. No escribe nada en base.
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

import { measureHardness, inferTargetZone } from "@/lib/workouts/hardness";
import { readShape } from "@/lib/workouts/ladder-grammar";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { parseTrainingPeaksPaste, sportToDiscipline } from "@/lib/workouts/import-trainingpeaks";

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
const q = (a: number[], p: number) => {
  if (a.length === 0) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.max(0, Math.min(s.length - 1, Math.floor(p * (s.length - 1))))]!;
};

function parseCsv(txt: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i]!;
    if (inQ) {
      if (c === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += c;
      continue;
    }
    if (c === '"') { inQ = true; continue; }
    if (c === ",") { row.push(cur); cur = ""; continue; }
    if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; continue; }
    if (c === "\r") continue;
    cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

async function main() {
  /* ------------------------------------------------------------- M7 + M5 */
  console.log("=".repeat(78));
  console.log("M7 — LA POBLACIÓN: qué hay de verdad en su histórico crudo");
  console.log("=".repeat(78));
  let filas = 0, sinDesc = 0, otroDeporte = 0;
  const porTipo: Record<string, number> = {};
  const crudos: { dia: string; disc: DisciplineCode; texto: string }[] = [];
  for (const y of ["y2425", "y2526"]) {
    const rows = parseCsv(readFileSync(`C:/Users/migue/Desktop/historico-tp/${y}/workouts.csv`, "utf8"));
    const head = rows[0]!;
    const iType = head.indexOf("WorkoutType"), iDesc = head.indexOf("WorkoutDescription"), iDay = head.indexOf("WorkoutDay");
    for (const r of rows.slice(1)) {
      if (r.length < head.length - 2) continue;
      filas++;
      const tipo = (r[iType] ?? "").trim();
      porTipo[tipo] = (porTipo[tipo] ?? 0) + 1;
      const d = sportToDiscipline(tipo);
      if (!d) { otroDeporte++; continue; }
      const texto = (r[iDesc] ?? "").trim();
      if (!texto) { sinDesc++; continue; }
      crudos.push({ dia: r[iDay] ?? "", disc: d, texto });
    }
  }
  console.log(`  filas del CSV (2 temporadas): ${filas}`);
  console.log(`  por WorkoutType: ${Object.entries(porTipo).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k || "(vacío)"}:${v}`).join("  ")}`);
  console.log(`  descartados: ${otroDeporte} no son nado/bici/carrera · ${sinDesc} sin descripción`);
  console.log(`  población medible: ${crudos.length}`);

  console.log();
  console.log("=".repeat(78));
  console.log("M5 — LA MENTIRA SILENCIOSA: parse a medias que sale con dureza de aspecto sano");
  console.log("=".repeat(78));
  let partialOUnparsed = 0, mienten = 0, mientenAlto = 0;
  const ejemplos: string[] = [];
  const durezasMentira: number[] = [];
  for (const c of crudos) {
    const p = parseWorkoutDescription(c.texto, c.disc);
    if (p.status === "parsed") continue;
    partialOUnparsed++;
    const z = (p.structure ? inferTargetZone(p.structure) : null) ?? "Z4";
    const m = measureHardness(p.structure, { cellZone: z });
    if (!m.measurable) continue;
    mienten++;
    durezasMentira.push(m.hardness);
    if (m.hardness >= 0.9) {
      mientenAlto++;
      if (ejemplos.length < 10)
        ejemplos.push(`dureza=${m.hardness.toFixed(3)} piezas=${m.pieces} zona=${m.zoneSeconds} | ${c.texto.replace(/\s+/g, " ").slice(0, 78)}`);
    }
  }
  console.log(`  textos que el parser NO lee del todo: ${partialOUnparsed} de ${crudos.length} (${pct(partialOUnparsed, crudos.length)})`);
  console.log(`  ...de ésos, los que aun así devuelven una dureza "medible": ${mienten} (${pct(mienten, partialOUnparsed)})`);
  console.log(`  ...y con dureza >= 0,90 (el máximo, señal de que midió UN trozo suelto): ${mientenAlto} (${pct(mientenAlto, mienten)} de los que mienten)`);
  console.log(`  dureza de los que mienten: p25=${q(durezasMentira, 0.25).toFixed(3)} mediana=${q(durezasMentira, 0.5).toFixed(3)} p75=${q(durezasMentira, 0.75).toFixed(3)} p95=${q(durezasMentira, 0.95).toFixed(3)}`);
  console.log("  ejemplos de dureza máxima sacada de un parse roto:");
  for (const e of ejemplos) console.log("    ·", e);

  /* ------------------------------------------------------------------ M6 */
  console.log();
  console.log("=".repeat(78));
  console.log("M6 — LA VÍA REAL DE PEGADO: `parseTrainingPeaksPaste`, que parte por líneas");
  console.log("=".repeat(78));
  const bloque = crudos.map((c) => c.texto.replace(/\r?\n/g, " ")).join("\n");
  for (const disc of ["natacion", "ciclismo", "carrera"] as DisciplineCode[]) {
    const texto = crudos.filter((c) => c.disc === disc).map((c) => c.texto.replace(/\r?\n/g, " ")).join("\n");
    const r = parseTrainingPeaksPaste(texto, { discipline: disc });
    const est: Record<string, number> = { parsed: 0, partial: 0, unparsed: 0 };
    let conZona = 0;
    for (const w of r.workouts) {
      est[w.status] = (est[w.status] ?? 0) + 1;
      if (w.zone) conZona++;
    }
    const n = r.workouts.length;
    console.log(
      `  ${disc.padEnd(10)} entrenos leídos=${String(n).padStart(4)}  parsed ${pct(est.parsed!, n)}  partial ${pct(est.partial!, n)}  unparsed ${pct(est.unparsed!, n)}  ·  con zona ${pct(conZona, n)}`,
    );
  }
  const rTodo = parseTrainingPeaksPaste(bloque, { discipline: "carrera" });
  console.log(`  (todo junto, sin decir disciplina por línea: ${rTodo.workouts.length} entrenos leídos de ${crudos.length} líneas)`);

  /* ------------------------------------------------------------------ M8 */
  console.log();
  console.log("=".repeat(78));
  console.log("M8 — EN EL CATÁLOGO: transiciones donde SOLO se mueve el descanso");
  console.log("=".repeat(78));
  const blocks = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id").order("id").range(a, b),
  );
  const ws = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workouts").select("id,block_id,description,variation_index,source,zone_amount,pieces,longest_bout,recovery_amount,hardness,density,continuity,measure_unit").order("id").range(a, b),
  );
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const B = Object.fromEntries(blocks.map((b) => [b.id as number, b]));

  const porBloque = new Map<number, Record<string, unknown>[]>();
  for (const w of ws) {
    if (w.variation_index == null) continue;
    if (w.source === "llm_variation") continue;
    const a = porBloque.get(w.block_id as number) ?? [];
    a.push(w);
    porBloque.set(w.block_id as number, a);
  }
  for (const a of porBloque.values()) a.sort((x, y) => (x.variation_index as number) - (y.variation_index as number));

  let t = 0, mismaForma = 0, soloDescanso = 0, soloTrabajo = 0, ambos = 0, nada = 0, formaCambia = 0;
  const ejemploDesc: string[] = [];
  for (const [bid, a] of porBloque) {
    const b = B[bid];
    if (!b) continue;
    const etiqueta = `${D[b.discipline_id as number]}|${Z[b.zone_id as number]}|N${b.level_id}`;
    for (let i = 1; i < a.length; i++) {
      const p = readShape(String(a[i - 1]!.description));
      const c = readShape(String(a[i]!.description));
      t++;
      if (p.shapeKey !== c.shapeKey || p.slots.length !== c.slots.length) { formaCambia++; continue; }
      mismaForma++;
      const movidos = p.slots.map((s, j) => (s.value !== c.slots[j]!.value ? s.lever : null)).filter(Boolean) as string[];
      const hayD = movidos.some((l) => l === "descanso" || l === "salida");
      const hayT = movidos.some((l) => l === "nReps" || l === "repSize" || l === "continuo" || l === "series");
      if (movidos.length === 0) nada++;
      else if (hayD && !hayT) {
        soloDescanso++;
        if (ejemploDesc.length < 12) ejemploDesc.push(`${etiqueta}: «${p.text}» → «${c.text}»`);
      } else if (hayT && !hayD) soloTrabajo++;
      else ambos++;
    }
  }
  console.log(`  transiciones entre peldaños suyos consecutivos: ${t}  (${porBloque.size} escaleras)`);
  console.log(`    la forma CAMBIA:                     ${formaCambia} (${pct(formaCambia, t)})`);
  console.log(`    misma forma, solo se mueven números: ${mismaForma} (${pct(mismaForma, t)})`);
  console.log(`       · SOLO el descanso / la salida:   ${soloDescanso} (${pct(soloDescanso, mismaForma)} de las de misma forma; ${pct(soloDescanso, t)} del total)`);
  console.log(`       · SOLO el trabajo:                ${soloTrabajo} (${pct(soloTrabajo, mismaForma)})`);
  console.log(`       · los dos a la vez:               ${ambos} (${pct(ambos, mismaForma)})`);
  console.log(`       · nada se mueve (texto repetido): ${nada} (${pct(nada, mismaForma)})`);
  console.log("  ejemplos donde SOLO cambia el descanso:");
  for (const e of ejemploDesc) console.log("    ·", e);

  /* ------------------------------------------------------------------ M9 */
  console.log();
  console.log("=".repeat(78));
  console.log("M9 — ¿crece el nº de piezas con el tamaño de la pieza? (corr. de Pearson)");
  console.log("=".repeat(78));
  const pares: [number, number][] = [];
  for (const w of ws) {
    const pz = w.pieces as number | null;
    const lb = w.longest_bout as number | null;
    if (pz == null || lb == null || pz <= 0 || lb <= 0) continue;
    pares.push([lb, pz]);
  }
  const corr = (xs: number[], ys: number[]) => {
    const n = xs.length;
    const mx = xs.reduce((s, v) => s + v, 0) / n;
    const my = ys.reduce((s, v) => s + v, 0) / n;
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < n; i++) { const a = xs[i]! - mx, b = ys[i]! - my; num += a * b; dx += a * a; dy += b * b; }
    return num / Math.sqrt(dx * dy);
  };
  console.log(`  n=${pares.length}  corr(tamaño de pieza, nº de piezas) = ${corr(pares.map((p) => p[0]), pares.map((p) => p[1])).toFixed(3)}`);
  // por disciplina
  for (const disc of ["natacion", "ciclismo", "carrera"]) {
    const sel = ws.filter((w) => {
      const b = B[w.block_id as number];
      return b && D[b.discipline_id as number] === disc && w.pieces != null && w.longest_bout != null && (w.pieces as number) > 0 && (w.longest_bout as number) > 0;
    });
    if (sel.length < 30) continue;
    const c = corr(sel.map((w) => w.longest_bout as number), sel.map((w) => w.pieces as number));
    console.log(`    ${disc.padEnd(10)} n=${String(sel.length).padStart(4)}  corr = ${c.toFixed(3)}`);
  }
}

void main();
