/**
 * SOLO LECTURA. Lo que faltaba por medir para el informe `_progresion-nueva.md`.
 *
 *  M1. OBJETIVO — ¿se puede deducir del texto, o hay que preguntarlo?
 *  M2. NIVEL    — ¿se puede deducir sabiendo ya la celda? (leave-one-out real
 *                 sobre `locateRung`, la pieza que ya existe)
 *  M3. PARSEO del texto CRUDO suyo (historico-tp), que es lo que él pegará —
 *      no el catálogo, que ya está limpio.
 *  M4. PROGRESIÓN — qué distingue en su corpus crudo a N entrenos que son una
 *      progresión de N sueltos. Incluye el caso «solo cambia el descanso».
 *
 * Cero llamadas al modelo. No escribe nada en base.
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

import { measureHardness, inferTargetZone } from "@/lib/workouts/hardness";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import { locateRung, readShape, type KnownRung } from "@/lib/workouts/ladder-grammar";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { sportToDiscipline } from "@/lib/workouts/import-trainingpeaks";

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

/* ---------------------------------------------------------------- CSV crudo */

function parseCsv(txt: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i]!;
    if (inQ) {
      if (c === '"') {
        if (txt[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = false;
      } else cur += c;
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

interface Crudo {
  dia: string;
  disciplina: DisciplineCode;
  texto: string;
  titulo: string;
}

function leerCrudo(): Crudo[] {
  const out: Crudo[] = [];
  for (const y of ["y2425", "y2526"]) {
    const raw = readFileSync(`C:/Users/migue/Desktop/historico-tp/${y}/workouts.csv`, "utf8");
    const rows = parseCsv(raw);
    const head = rows[0]!;
    const iT = head.indexOf("Title");
    const iType = head.indexOf("WorkoutType");
    const iDesc = head.indexOf("WorkoutDescription");
    const iDay = head.indexOf("WorkoutDay");
    for (const r of rows.slice(1)) {
      if (r.length < head.length - 2) continue;
      const d = sportToDiscipline(r[iType] ?? "");
      if (!d) continue;
      const texto = (r[iDesc] ?? "").trim();
      if (!texto) continue;
      out.push({ dia: r[iDay] ?? "", disciplina: d, texto, titulo: (r[iT] ?? "").trim() });
    }
  }
  return out;
}

/* ================================================================= M1 + M2 */

async function catalogo() {
  const blocks = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id,family_id").order("id").range(a, b),
  );
  const ws = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workouts").select("id,block_id,description,variation_index,source,zone_amount,measure_unit").order("id").range(a, b),
  );
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const O = Object.fromEntries((await db.from("objectives").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  return { blocks, ws, D, Z, O };
}

async function main() {
  const { blocks, ws, D, Z, O } = await catalogo();
  const B = Object.fromEntries(blocks.map((b) => [b.id as number, b]));

  console.log("=".repeat(78));
  console.log("M1 — EL OBJETIVO: ¿se deduce, o hay que preguntarlo?");
  console.log("=".repeat(78));
  // reparto de objetivos sobre BLOQUES (la celda) y sobre PELDAÑOS
  const porObj: Record<string, number> = {};
  for (const b of blocks) porObj[O[b.objective_id as number] ?? "?"] = (porObj[O[b.objective_id as number] ?? "?"] ?? 0) + 1;
  console.log("  reparto de objetivos sobre las", blocks.length, "celdas-nivel del catálogo:");
  for (const [k, v] of Object.entries(porObj).sort((a, b) => b[1] - a[1]))
    console.log(`    ${k.padEnd(24)} ${String(v).padStart(4)}  ${pct(v, blocks.length)}`);

  // ¿qué acierta el "objetivo mayoritario dado (disciplina, zona)"?
  const porDZ = new Map<string, Map<string, number>>();
  for (const b of blocks) {
    const k = `${D[b.discipline_id as number]}|${Z[b.zone_id as number]}`;
    const m = porDZ.get(k) ?? new Map<string, number>();
    const o = O[b.objective_id as number] ?? "?";
    m.set(o, (m.get(o) ?? 0) + 1);
    porDZ.set(k, m);
  }
  let aciertaMayoritario = 0;
  let totalCeldas = 0;
  const ambiguas: string[] = [];
  for (const [k, m] of porDZ) {
    const total = [...m.values()].reduce((s, v) => s + v, 0);
    const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0]!;
    aciertaMayoritario += top[1];
    totalCeldas += total;
    if (m.size > 1) ambiguas.push(`${k.padEnd(16)} ${[...m.entries()].sort((a, b) => b[1] - a[1]).map(([o, n]) => `${o}:${n}`).join("  ")}`);
  }
  console.log();
  console.log(`  "objetivo mayoritario dado (disciplina, zona)" acierta ${aciertaMayoritario}/${totalCeldas} (${pct(aciertaMayoritario, totalCeldas)})`);
  console.log(`  pares (disciplina, zona) con MÁS DE UN objetivo: ${ambiguas.length} de ${porDZ.size}`);
  for (const a of ambiguas.slice(0, 20)) console.log("   ", a);

  // ¿el TEXTO trae alguna palabra del objetivo?
  const PALABRAS: Record<string, RegExp> = {
    desarrollo_activar: /activ|recuper/i,
    desarrollo_habilidad: /habilidad|mantener/i,
    desarrollo_progresion: /progres/i,
    mantenimiento: /mantenimiento/i,
  };
  let conPalabra = 0;
  let conPalabraOk = 0;
  for (const w of ws) {
    const b = B[w.block_id as number];
    if (!b) continue;
    const o = O[b.objective_id as number] ?? "?";
    const t = String(w.description ?? "");
    const hits = Object.entries(PALABRAS).filter(([, re]) => re.test(t));
    if (hits.length === 1) {
      conPalabra++;
      if (hits[0]![0] === o) conPalabraOk++;
    }
  }
  console.log();
  console.log(`  peldaños cuyo TEXTO contiene una palabra del objetivo (y solo una): ${conPalabra} de ${ws.length} (${pct(conPalabra, ws.length)}) → acierta ${conPalabraOk} (${pct(conPalabraOk, conPalabra)})`);

  /* ---------------------------------------------------------------- M2 */
  console.log();
  console.log("=".repeat(78));
  console.log("M2 — EL NIVEL: sabiendo YA la celda, ¿lo acierta `locateRung`?");
  console.log("      leave-one-out sobre las columnas reales del catálogo");
  console.log("=".repeat(78));

  // columnas = (disciplina, zona, objetivo) → nivel → v1 del nivel
  const cols = new Map<string, Map<number, { texto: string; disc: DisciplineCode; zona: string }>>();
  const v1 = new Map<number, Record<string, unknown>>(); // block_id → peldaño v1
  for (const w of ws) {
    if (w.variation_index !== 1) continue;
    v1.set(w.block_id as number, w);
  }
  for (const b of blocks) {
    const w = v1.get(b.id as number);
    if (!w) continue;
    const disc = D[b.discipline_id as number] as DisciplineCode;
    const zona = Z[b.zone_id as number] as string;
    const k = `${disc}|${zona}|${O[b.objective_id as number]}`;
    const m = cols.get(k) ?? new Map();
    m.set(b.level_id as number, { texto: String(w.description), disc, zona });
    cols.set(k, m);
  }

  let n = 0, exacto = 0, dentro1 = 0, noEstimable = 0;
  const errores: number[] = [];
  const porDisc: Record<string, { n: number; ex: number; d1: number; err: number[] }> = {};
  let colsUsadas = 0;
  for (const [k, m] of cols) {
    if (m.size < 3) continue;
    colsUsadas++;
    const niveles = [...m.keys()].sort((a, b) => a - b);
    for (const L of niveles) {
      const yo = m.get(L)!;
      const escalera: KnownRung[] = niveles.filter((x) => x !== L).map((x) => ({ level: x, description: m.get(x)!.texto }));
      const p = locateRung(yo.texto, escalera, { discipline: yo.disc, cellZone: yo.zona });
      n++;
      porDisc[yo.disc] ??= { n: 0, ex: 0, d1: 0, err: [] };
      porDisc[yo.disc].n++;
      if (p.estimatedLevel === null) { noEstimable++; continue; }
      const e = Math.abs(p.estimatedLevel - L);
      errores.push(e);
      porDisc[yo.disc].err.push(e);
      if (Math.round(p.estimatedLevel) === L) { exacto++; porDisc[yo.disc].ex++; }
      if (e <= 1) { dentro1++; porDisc[yo.disc].d1++; }
    }
  }
  console.log(`  columnas con >=3 niveles: ${colsUsadas} de ${cols.size}   ·  pruebas: ${n}`);
  console.log(`  nivel EXACTO (redondeando): ${exacto} (${pct(exacto, n)})`);
  console.log(`  a un nivel o menos:         ${dentro1} (${pct(dentro1, n)})`);
  console.log(`  no estimable:               ${noEstimable} (${pct(noEstimable, n)})`);
  console.log(`  error absoluto (niveles): mediana=${q(errores, 0.5).toFixed(2)}  p75=${q(errores, 0.75).toFixed(2)}  p95=${q(errores, 0.95).toFixed(2)}`);
  for (const [d, v] of Object.entries(porDisc))
    console.log(`    ${d.padEnd(10)} n=${String(v.n).padStart(4)}  exacto ${pct(v.ex, v.n)}  ±1 ${pct(v.d1, v.n)}  err mediana ${q(v.err, 0.5).toFixed(2)}`);

  /* ---------------------------------------------------------------- M3 */
  const crudo = leerCrudo();
  console.log();
  console.log("=".repeat(78));
  console.log("M3 — EL TEXTO CRUDO SUYO (historico-tp), que es lo que él pegará");
  console.log("=".repeat(78));
  console.log(`  entrenos con descripción y disciplina de nado/bici/carrera: ${crudo.length}`);
  const est: Record<string, number> = { parsed: 0, partial: 0, unparsed: 0 };
  const estPorDisc: Record<string, Record<string, number>> = {};
  let conZonaTexto = 0;
  let medibleConCelda = 0;
  let medibleSinCelda = 0;
  const ejemplosPartial: string[] = [];
  const ejemplosUnparsed: string[] = [];
  for (const c of crudo) {
    const p = parseWorkoutDescription(c.texto, c.disciplina);
    est[p.status] = (est[p.status] ?? 0) + 1;
    estPorDisc[c.disciplina] ??= { parsed: 0, partial: 0, unparsed: 0 };
    estPorDisc[c.disciplina]![p.status] = (estPorDisc[c.disciplina]![p.status] ?? 0) + 1;
    const z = p.structure ? inferTargetZone(p.structure) : null;
    if (z) conZonaTexto++;
    if (measureHardness(p.structure).measurable) medibleSinCelda++;
    if (measureHardness(p.structure, { cellZone: z ?? "Z2" }).measurable) medibleConCelda++;
    if (p.status === "partial" && ejemplosPartial.length < 10) ejemplosPartial.push(c.texto.replace(/\s+/g, " ").slice(0, 90));
    if (p.status === "unparsed" && ejemplosUnparsed.length < 10) ejemplosUnparsed.push(c.texto.replace(/\s+/g, " ").slice(0, 90));
  }
  for (const [k, v] of Object.entries(est)) console.log(`    ${k.padEnd(10)} ${String(v).padStart(4)}  ${pct(v, crudo.length)}`);
  for (const [d, m] of Object.entries(estPorDisc))
    console.log(`      ${d.padEnd(10)} parsed ${pct(m.parsed!, m.parsed! + m.partial! + m.unparsed!)}  partial ${pct(m.partial!, m.parsed! + m.partial! + m.unparsed!)}  unparsed ${pct(m.unparsed!, m.parsed! + m.partial! + m.unparsed!)}   (n=${m.parsed! + m.partial! + m.unparsed!})`);
  console.log(`  el TEXTO trae zona explícita: ${conZonaTexto} (${pct(conZonaTexto, crudo.length)})`);
  console.log(`  medible SIN saber la celda: ${medibleSinCelda} (${pct(medibleSinCelda, crudo.length)})  ·  DICIÉNDOLE la zona: ${medibleConCelda} (${pct(medibleConCelda, crudo.length)})`);
  console.log("  ejemplos 'a medias':");
  for (const e of ejemplosPartial) console.log("    ·", e);
  console.log("  ejemplos 'no se entiende':");
  for (const e of ejemplosUnparsed) console.log("    ·", e);

  /* ---------------------------------------------------------------- M4 */
  console.log();
  console.log("=".repeat(78));
  console.log("M4 — ¿QUÉ HACE QUE N ENTRENOS SEAN UNA PROGRESIÓN? (corpus crudo)");
  console.log("=".repeat(78));
  // pares consecutivos, misma disciplina, misma zona leída del texto, <= 21 días
  interface Punto { dia: number; disc: string; zona: string; texto: string; shape: ReturnType<typeof readShape>; vol: number | null; h: number | null; dens: number | null; cont: number | null; }
  const puntos: Punto[] = [];
  for (const c of crudo) {
    const p = parseWorkoutDescription(c.texto, c.disciplina);
    const z = p.structure ? inferTargetZone(p.structure) : null;
    if (!z) continue;
    const m = measureHardness(p.structure, { cellZone: z });
    const lv = measureLevelVolume(p.structure, { cellZone: z });
    puntos.push({
      dia: new Date(c.dia).getTime() / 86400000,
      disc: c.disciplina,
      zona: z,
      texto: c.texto.replace(/\s+/g, " ").trim(),
      shape: readShape(c.texto),
      vol: lv.measurable ? lv.workAmount : null,
      h: m.measurable ? m.hardness : null,
      dens: m.measurable ? m.density : null,
      cont: m.measurable ? m.continuity : null,
    });
  }
  console.log(`  puntos medibles con zona leída del texto: ${puntos.length} de ${crudo.length}`);

  const porCarril = new Map<string, Punto[]>();
  for (const p of puntos) {
    const k = `${p.disc}|${p.zona}`;
    const a = porCarril.get(k) ?? [];
    a.push(p);
    porCarril.set(k, a);
  }
  for (const a of porCarril.values()) a.sort((x, y) => x.dia - y.dia);

  let pares = 0, mismaShape = 0, mismoTexto = 0, soloDescanso = 0, soloVolumen = 0, ambos = 0, nadaComun = 0;
  const huecos: number[] = [];
  const ratios: number[] = [];
  const ejemplosSoloDescanso: string[] = [];
  for (const [k, a] of porCarril) {
    for (let i = 1; i < a.length; i++) {
      const p = a[i - 1]!, c = a[i]!;
      const gap = c.dia - p.dia;
      if (gap > 21) continue;
      pares++;
      huecos.push(gap);
      if (p.vol && c.vol && p.vol > 0) ratios.push(c.vol / p.vol - 1);
      if (p.shape.text === c.shape.text) { mismoTexto++; }
      if (p.shape.shapeKey === c.shape.shapeKey && p.shape.slots.length === c.shape.slots.length) {
        mismaShape++;
        const movidos = p.shape.slots.map((s, j) => (s.value !== c.shape.slots[j]!.value ? s.lever : null)).filter(Boolean) as string[];
        const hayDescanso = movidos.some((l) => l === "descanso" || l === "salida");
        const hayTrabajo = movidos.some((l) => l === "nReps" || l === "repSize" || l === "continuo" || l === "series");
        if (movidos.length > 0 && hayDescanso && !hayTrabajo) {
          soloDescanso++;
          if (ejemplosSoloDescanso.length < 8) ejemplosSoloDescanso.push(`${k}: «${p.shape.text}» → «${c.shape.text}»`);
        } else if (hayTrabajo && !hayDescanso) soloVolumen++;
        else if (hayTrabajo && hayDescanso) ambos++;
      } else nadaComun++;
    }
  }
  console.log(`  pares consecutivos del mismo carril (disciplina|zona) a <=21 días: ${pares}`);
  console.log(`    hueco entre ellos (días): mediana=${q(huecos, 0.5).toFixed(0)}  p25=${q(huecos, 0.25).toFixed(0)}  p75=${q(huecos, 0.75).toFixed(0)}`);
  console.log(`    MISMO TEXTO exacto (repetido tal cual): ${mismoTexto} (${pct(mismoTexto, pares)})`);
  console.log(`    misma FORMA (shapeKey), solo se mueven números: ${mismaShape} (${pct(mismaShape, pares)})`);
  console.log(`       ...de ésos: solo DESCANSO/salida ${soloDescanso} (${pct(soloDescanso, mismaShape)})  ·  solo TRABAJO ${soloVolumen} (${pct(soloVolumen, mismaShape)})  ·  los dos ${ambos} (${pct(ambos, mismaShape)})`);
  console.log(`    la forma CAMBIA: ${nadaComun} (${pct(nadaComun, pares)})`);
  console.log(`    salto de volumen de trabajo: p05=${(100 * q(ratios, 0.05)).toFixed(1)}%  p25=${(100 * q(ratios, 0.25)).toFixed(1)}%  mediana=${(100 * q(ratios, 0.5)).toFixed(1)}%  p75=${(100 * q(ratios, 0.75)).toFixed(1)}%  p95=${(100 * q(ratios, 0.95)).toFixed(1)}%  (n=${ratios.length})`);
  const igual = ratios.filter((r) => Math.abs(r) < 0.001).length;
  const baja = ratios.filter((r) => r < -0.001).length;
  console.log(`       ...volumen EXACTAMENTE igual: ${igual} (${pct(igual, ratios.length)})  ·  BAJA: ${baja} (${pct(baja, ratios.length)})`);
  console.log("  ejemplos donde SOLO cambia el descanso:");
  for (const e of ejemplosSoloDescanso) console.log("    ·", e);

  // Rachas: ¿cuántas veces hay 3+ seguidos de la misma forma en el mismo carril?
  const rachas: number[] = [];
  for (const [, a] of porCarril) {
    let run = 1;
    for (let i = 1; i < a.length; i++) {
      const ok = a[i]!.dia - a[i - 1]!.dia <= 21 && a[i]!.shape.shapeKey === a[i - 1]!.shape.shapeKey;
      if (ok) run++;
      else { if (run >= 2) rachas.push(run); run = 1; }
    }
    if (run >= 2) rachas.push(run);
  }
  const hist: Record<number, number> = {};
  for (const r of rachas) hist[r] = (hist[r] ?? 0) + 1;
  console.log(`  RACHAS de forma estable (>=2 seguidos, mismo carril, <=21 días): ${rachas.length}`);
  console.log(
    "    tamaños: " +
      Object.entries(hist).sort((a, b) => Number(a[0]) - Number(b[0])).map(([k, v]) => `${k}→${v}`).join("  "),
  );
  const seis = rachas.filter((r) => r >= 6).length;
  console.log(`    rachas de 6 o más: ${seis}`);
}

void main();
