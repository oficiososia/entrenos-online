/**
 * FASE 1 — Destila la GRAMÁTICA de las escaleras del coach. SOLO LECTURA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/tmp-gramatica-escaleras.ts
 *
 * Unidad de estudio: una ESCALERA = (disciplina × zona × objetivo × variation_index)
 * recorrida por level_id 1..10. (El ejemplo del coach — nado Z6 habilidad,
 * bloques #115-124 — es exactamente la columna variation_index=1 de esa celda.)
 *
 * PROCEDENCIA (regla dura del encargo): solo se usan los 2 lotes de ORIGEN
 * DOCUMENTADO — 2026-05-24 (siembra inicial desde su Excel, previa al sistema
 * de familias) y 2026-08-03 (reimportación de carrera, MD5-verificada contra
 * el Excel). Se EXCLUYEN los lotes generados (2026-06-25 Z1/Z2, 2026-06-28 +
 * 2026-07-29 el bloque 512 y sus derivados, 2026-08-07..11).
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { normalizeNotation } from "@/lib/workouts/parser";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const db = createClient(url, key, { auth: { persistSession: false } });

const DISC: Record<number, string> = { 1: "natacion", 2: "ciclismo", 3: "carrera" };
const ZONE: Record<number, string> = {
  1: "Z1", 2: "Z1", 3: "Z1", 4: "Z2", 5: "Z2", 6: "Z2", 7: "Z3", 8: "Z3", 9: "Z3",
  10: "Z4", 11: "Z4", 12: "Z4", 13: "Z5", 14: "Z5", 15: "Z5", 16: "Z6", 17: "Z6",
  18: "Z6", 19: "Z7", 20: "Z7", 21: "Z7", 22: "Z8", 23: "Z8", 24: "Z8",
};
const OBJ: Record<number, string> = {
  1: "o1", 2: "o2", 3: "o3", 4: "o4", 5: "o5",
};

/* ── Esqueleto + slots numéricos ─────────────────────────────────────────── */

export type Lever =
  | "series" // nº de series del bloque externo
  | "nReps" // nº de repeticiones dentro de una serie
  | "repSize" // distancia/duración de la repetición corta
  | "continuo" // el tramo largo en zona
  | "descanso" // r= / R= / r'=
  | "salida" // c/ o C/ (send-off)
  | "otro";

interface Slot {
  value: number;
  lever: Lever;
  /** posición del número en el texto normalizado */
  at: number;
}

/**
 * Devuelve el texto con los números enmascarados + los slots en orden.
 *
 * Un TOKEN numérico puede ser compuesto: `1'30` (min'seg) y `45"` cuentan como
 * UN solo valor (en segundos), no como dos números sueltos — si no, cada
 * cambio de salida contaría dos veces y la palanca "salida" desaparecería
 * dentro de "otro".
 */
function skeletonize(rawDesc: string): { skeleton: string; slots: Slot[] } {
  const t = normalizeNotation(rawDesc).replace(/\s+/g, " ").trim();
  const slots: Slot[] = [];
  let skeleton = "";
  let last = 0;
  // min'seg | min' | seg" | número pelado
  const re = /(\d+)\s*['’]\s*(\d+)|(\d+)\s*['’]|(\d+)\s*["”]|(\d+(?:[.,]\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t)) !== null) {
    const before = t.slice(last, m.index);
    const startsAt = m.index;
    const end = startsAt + m[0].length;
    const pre = t.slice(Math.max(0, startsAt - 10), startsAt);
    const post = t.slice(end, end + 8);

    let value: number;
    let mask: string;
    if (m[1] !== undefined) {
      value = Number(m[1]) * 60 + Number(m[2]);
      mask = "#'#";
    } else if (m[3] !== undefined) {
      value = Number(m[3]) * 60;
      mask = "#'";
    } else if (m[4] !== undefined) {
      value = Number(m[4]);
      mask = '#"';
    } else {
      value = Number(m[5].replace(",", "."));
      mask = "#";
    }

    // Zona (Z3, Z6...) no es un slot: se enmascara aparte
    if (/[Zz]$/.test(pre) && mask === "#") {
      skeleton += before + m[0];
      last = end;
      continue;
    }

    let lever: Lever = "otro";
    if (/^\s*[xX]/.test(post)) {
      lever = /^\s*[xX]\s*\(/.test(post) ? "series" : "nReps";
    } else if (/[xX]\s*$/.test(pre)) {
      lever = "repSize";
    } else if (/[rR]\s*['’]?\s*=\s*$/.test(pre) || /\br\s*$/.test(pre)) {
      lever = "descanso";
    } else if (/[cC]\s*\/\s*$/.test(pre)) {
      lever = "salida";
    } else if (/^\s*[Zz]\d/.test(post)) {
      lever = "continuo";
    } else if (mask !== "#" && /^\s*(?:$|[+),])/.test(post)) {
      // "10' " suelto al final de un tramo: pieza continua sin etiqueta de zona
      lever = "continuo";
    }
    slots.push({ value, lever, at: slots.length });
    skeleton += before + mask;
    last = end;
  }
  skeleton += t.slice(last);
  return { skeleton, slots };
}

/* ── Carga ───────────────────────────────────────────────────────────────── */

interface Row {
  block_id: number;
  level_id: number;
  variation_index: number;
  description: string;
  zone_amount: number | null;
  disc: string;
  zone: string;
  obj: string;
  batch: string;
}

async function load(): Promise<Row[]> {
  const { data: blocks, error } = await db
    .from("workout_blocks")
    .select("id, discipline_id, zone_id, objective_id, level_id")
    .order("id");
  if (error) throw error;

  const out: Row[] = [];
  const ids = (blocks ?? []).map((b) => b.id);
  for (let i = 0; i < ids.length; i += 60) {
    const chunk = ids.slice(i, i + 60);
    const { data: ws, error: e2 } = await db
      .from("workouts")
      .select("block_id, variation_index, description, zone_amount, created_at")
      .in("block_id", chunk);
    if (e2) throw e2;
    for (const w of ws ?? []) {
      const b = (blocks ?? []).find((x) => x.id === w.block_id)!;
      const day = String(w.created_at).slice(0, 10);
      out.push({
        block_id: w.block_id,
        level_id: b.level_id ?? 0,
        variation_index: w.variation_index ?? 0,
        description: w.description ?? "",
        zone_amount: w.zone_amount === null ? null : Number(w.zone_amount),
        disc: DISC[b.discipline_id] ?? String(b.discipline_id),
        zone: ZONE[b.zone_id] ?? String(b.zone_id),
        obj: OBJ[b.objective_id] ?? String(b.objective_id),
        batch: day,
      });
    }
  }
  return out;
}

const TRUSTED = new Set(["2026-05-24", "2026-08-03"]);

/* ── Análisis ────────────────────────────────────────────────────────────── */

interface Step {
  from: number;
  to: number;
  sameSkeleton: boolean;
  duplicate: boolean;
  changed: Lever[];
  deltas: Array<{ lever: Lever; a: number; b: number }>;
  volRatio: number | null;
}

interface Ladder {
  key: string;
  disc: string;
  zone: string;
  obj: string;
  vi: number;
  rungs: Row[];
  steps: Step[];
}

function buildLadders(rows: Row[]): Ladder[] {
  const map = new Map<string, Row[]>();
  for (const r of rows) {
    if (!TRUSTED.has(r.batch)) continue;
    const k = `${r.disc}|${r.zone}|${r.obj}|v${r.variation_index}`;
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(r);
  }
  const out: Ladder[] = [];
  for (const [k, rs] of map) {
    if (rs.length < 4) continue;
    rs.sort((a, b) => a.level_id - b.level_id);
    const [disc, zone, obj, vi] = k.split("|");
    const steps: Step[] = [];
    for (let i = 1; i < rs.length; i++) {
      const A = skeletonize(rs[i - 1].description);
      const B = skeletonize(rs[i].description);
      const dup = A.skeleton === B.skeleton && A.slots.every((s, j) => s.value === B.slots[j]?.value);
      const same = A.skeleton === B.skeleton && A.slots.length === B.slots.length;
      const deltas: Step["deltas"] = [];
      if (same) {
        for (let j = 0; j < A.slots.length; j++) {
          if (A.slots[j].value !== B.slots[j].value) {
            deltas.push({ lever: A.slots[j].lever, a: A.slots[j].value, b: B.slots[j].value });
          }
        }
      }
      const va = rs[i - 1].zone_amount;
      const vb = rs[i].zone_amount;
      steps.push({
        from: rs[i - 1].level_id,
        to: rs[i].level_id,
        sameSkeleton: same,
        duplicate: dup,
        changed: [...new Set(deltas.map((d) => d.lever))],
        deltas,
        volRatio: va && vb && va > 0 ? vb / va : null,
      });
    }
    out.push({ key: k, disc, zone, obj, vi: Number(vi.slice(1)), rungs: rs, steps });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

function median(xs: number[]): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function pct(n: number, d: number): string {
  return d === 0 ? "—" : `${((100 * n) / d).toFixed(0)}%`;
}

async function main() {
  const rows = await load();
  const ladders = buildLadders(rows);
  const L: string[] = [];
  const say = (s = "") => L.push(s);

  say(`# Gramática de las escaleras — corpus de origen documentado`);
  say();
  say(`Filas totales leídas: ${rows.length}. En lotes de confianza: ${rows.filter((r) => TRUSTED.has(r.batch)).length}.`);
  say(`Escaleras (celda × variation_index, ≥4 peldaños): **${ladders.length}**`);
  const allSteps = ladders.flatMap((l) => l.steps);
  say(`Transiciones peldaño→peldaño: **${allSteps.length}**`);
  say();

  /* 1. Duplicados */
  const dups = allSteps.filter((s) => s.duplicate);
  say(`## 1. Duplicados (peldaño idéntico al anterior)`);
  say(`${dups.length}/${allSteps.length} = ${pct(dups.length, allSteps.length)} de las transiciones NO cambian nada.`);
  const byZoneDup = new Map<string, [number, number]>();
  for (const l of ladders)
    for (const s of l.steps) {
      const k = `${l.disc} ${l.zone}`;
      const v = byZoneDup.get(k) ?? [0, 0];
      v[1]++;
      if (s.duplicate) v[0]++;
      byZoneDup.set(k, v);
    }
  say();
  say(`| celda | dup | total | % |`);
  say(`|---|---|---|---|`);
  for (const [k, [d, t]] of [...byZoneDup].sort()) say(`| ${k} | ${d} | ${t} | ${pct(d, t)} |`);
  say();

  /* 2. Estabilidad del esqueleto */
  const real = allSteps.filter((s) => !s.duplicate);
  const sameSk = real.filter((s) => s.sameSkeleton);
  say(`## 2. ¿El esqueleto aguanta? (R4 del histórico: andamio fijo + una casilla)`);
  say(`De las ${real.length} transiciones que SÍ cambian algo, ${sameSk.length} (${pct(sameSk.length, real.length)}) mantienen el esqueleto exacto — solo cambian números.`);
  const nChanged = sameSk.map((s) => s.deltas.length);
  say(`Nº de números que cambian en esas transiciones: 1 → ${nChanged.filter((n) => n === 1).length}, 2 → ${nChanged.filter((n) => n === 2).length}, 3 → ${nChanged.filter((n) => n === 3).length}, 4+ → ${nChanged.filter((n) => n >= 4).length}`);
  say();

  /* 3. Palancas */
  say(`## 3. Palancas: cuáles mueve y cuánto`);
  const leverCount = new Map<Lever, number>();
  const leverRatio = new Map<Lever, number[]>();
  const leverDelta = new Map<Lever, number[]>();
  for (const s of sameSk)
    for (const d of s.deltas) {
      leverCount.set(d.lever, (leverCount.get(d.lever) ?? 0) + 1);
      if (!leverRatio.has(d.lever)) leverRatio.set(d.lever, []);
      if (!leverDelta.has(d.lever)) leverDelta.set(d.lever, []);
      if (d.a > 0) leverRatio.get(d.lever)!.push(d.b / d.a);
      leverDelta.get(d.lever)!.push(d.b - d.a);
    }
  say(`| palanca | veces | sube | baja | ratio mediano | delta mediano |`);
  say(`|---|---|---|---|---|---|`);
  for (const [lev, n] of [...leverCount].sort((a, b) => b[1] - a[1])) {
    const ds = leverDelta.get(lev)!;
    say(
      `| ${lev} | ${n} | ${ds.filter((x) => x > 0).length} | ${ds.filter((x) => x < 0).length} | ×${median(leverRatio.get(lev)!).toFixed(3)} | ${median(ds) > 0 ? "+" : ""}${median(ds)} |`,
    );
  }
  say();

  /* 3b. Palancas por zona */
  say(`### 3b. Palancas por celda`);
  const byCell = new Map<string, Map<Lever, number>>();
  const cellSteps = new Map<string, number>();
  for (const l of ladders) {
    const k = `${l.disc} ${l.zone}`;
    if (!byCell.has(k)) byCell.set(k, new Map());
    for (const s of l.steps) {
      if (s.duplicate || !s.sameSkeleton) continue;
      cellSteps.set(k, (cellSteps.get(k) ?? 0) + 1);
      for (const d of s.deltas) byCell.get(k)!.set(d.lever, (byCell.get(k)!.get(d.lever) ?? 0) + 1);
    }
  }
  const levers: Lever[] = ["continuo", "repSize", "nReps", "series", "salida", "descanso", "otro"];
  say(`| celda | pasos | ${levers.join(" | ")} |`);
  say(`|---|---|${levers.map(() => "---").join("|")}|`);
  for (const [k, m] of [...byCell].sort())
    say(`| ${k} | ${cellSteps.get(k) ?? 0} | ${levers.map((lv) => m.get(lv) ?? 0).join(" | ")} |`);
  say();

  /* 4. Orden — en qué peldaño aparece cada palanca por primera vez */
  say(`## 4. ¿Hay un ORDEN? (posición media del primer uso de cada palanca)`);
  const firstUse = new Map<Lever, number[]>();
  const anyUse = new Map<Lever, number[]>();
  for (const l of ladders) {
    const seen = new Set<Lever>();
    for (const s of l.steps) {
      if (s.duplicate || !s.sameSkeleton) continue;
      for (const d of s.deltas) {
        if (!anyUse.has(d.lever)) anyUse.set(d.lever, []);
        anyUse.get(d.lever)!.push(s.to);
        if (!seen.has(d.lever)) {
          seen.add(d.lever);
          if (!firstUse.has(d.lever)) firstUse.set(d.lever, []);
          firstUse.get(d.lever)!.push(s.to);
        }
      }
    }
  }
  say(`| palanca | escaleras que la usan | 1er uso (peldaño mediano) | todos los usos (mediano) |`);
  say(`|---|---|---|---|`);
  for (const lv of levers) {
    const f = firstUse.get(lv) ?? [];
    if (f.length === 0) continue;
    say(`| ${lv} | ${f.length} | N${median(f)} | N${median(anyUse.get(lv) ?? [])} |`);
  }
  say();

  /* 4b. Precedencia por PARES dentro de la misma escalera */
  say(`### 4b. Precedencia por pares (¿A se mueve antes que B?, dentro de la misma escalera)`);
  const pair = new Map<string, [number, number]>(); // "A>B" → [A antes, B antes]
  for (const l of ladders) {
    const first = new Map<Lever, number>();
    for (const s of l.steps) {
      if (s.duplicate || !s.sameSkeleton) continue;
      for (const d of s.deltas) if (!first.has(d.lever)) first.set(d.lever, s.to);
    }
    const ls = [...first.keys()].filter((x) => x !== "otro");
    for (let i = 0; i < ls.length; i++)
      for (let j = i + 1; j < ls.length; j++) {
        const [a, b] = [ls[i], ls[j]].sort() as [Lever, Lever];
        const k = `${a} vs ${b}`;
        const v = pair.get(k) ?? [0, 0];
        if (first.get(a)! < first.get(b)!) v[0]++;
        else if (first.get(b)! < first.get(a)!) v[1]++;
        pair.set(k, v);
      }
  }
  say(`| par | A antes | B antes | veredicto |`);
  say(`|---|---|---|---|`);
  for (const [k, [a, b]] of [...pair].sort((x, y) => y[1][0] + y[1][1] - (x[1][0] + x[1][1]))) {
    const [na, nb] = k.split(" vs ");
    const tot = a + b;
    const verd = tot < 5 ? "muestra corta" : a / tot >= 0.65 ? `${na} primero (${pct(a, tot)})` : b / tot >= 0.65 ? `${nb} primero (${pct(b, tot)})` : "sin orden claro";
    say(`| ${k} | ${a} | ${b} | ${verd} |`);
  }
  say();

  /* 4c. Formas distintas por escalera (10 casillas, ¿cuántas formas?) */
  const shapes = ladders
    .filter((l) => l.rungs.length === 10)
    .map((l) => new Set(l.rungs.map((r) => normalizeNotation(r.description).replace(/\s+/g, " ").trim())).size);
  say(`### 4c. 10 casillas, ¿cuántas formas distintas?`);
  say(`Sobre ${shapes.length} escaleras completas: mediana ${median(shapes)} formas distintas de 10 casillas (min ${Math.min(...shapes)}, max ${Math.max(...shapes)}).`);
  const hist = new Map<number, number>();
  for (const s of shapes) hist.set(s, (hist.get(s) ?? 0) + 1);
  say([...hist].sort((a, b) => a[0] - b[0]).map(([f, n]) => `${f} formas: ${n}`).join(" · "));
  say();

  /* 4d. ¿DÓNDE caen las casillas repetidas? (¿los movimientos van tarde?) */
  say(`### 4d. Posición de las casillas repetidas (10 peldaños completos)`);
  const posDup = new Array(11).fill(0);
  const posTot = new Array(11).fill(0);
  for (const l of ladders.filter((x) => x.rungs.length === 10))
    for (const s of l.steps) {
      posTot[s.to]++;
      if (s.duplicate) posDup[s.to]++;
    }
  say(`| peldaño | repetido | total | % |`);
  say(`|---|---|---|---|`);
  for (let i = 2; i <= 10; i++) say(`| N${i} | ${posDup[i]} | ${posTot[i]} | ${pct(posDup[i], posTot[i])} |`);
  say();

  /* 5. Volumen por peldaño */
  say(`## 5. Volumen en zona por peldaño (contraste con la mediana ×1,20 del histórico)`);
  const ratios = allSteps.map((s) => s.volRatio).filter((x): x is number => x !== null && x > 0);
  const up = ratios.filter((r) => r > 1.001);
  say(`Transiciones con volumen medible: ${ratios.length}. Suben: ${up.length} (${pct(up.length, ratios.length)}), planas: ${ratios.filter((r) => Math.abs(r - 1) <= 0.001).length}, bajan: ${ratios.filter((r) => r < 0.999).length}`);
  say(`Ratio mediano de TODAS las transiciones: ×${median(ratios).toFixed(3)} — de las que SUBEN: ×${median(up).toFixed(3)}`);
  say();
  say(`| celda | pasos | % que suben | ratio mediano (todas) | ratio mediano (subidas) | vol N1 → N10 |`);
  say(`|---|---|---|---|---|---|`);
  const cellVol = new Map<string, { all: number[]; up: number[]; ends: Array<[number, number]> }>();
  for (const l of ladders) {
    const k = `${l.disc} ${l.zone} ${l.obj}`;
    if (!cellVol.has(k)) cellVol.set(k, { all: [], up: [], ends: [] });
    const c = cellVol.get(k)!;
    for (const s of l.steps) if (s.volRatio) { c.all.push(s.volRatio); if (s.volRatio > 1.001) c.up.push(s.volRatio); }
    const a = l.rungs[0]?.zone_amount;
    const b = l.rungs[l.rungs.length - 1]?.zone_amount;
    if (a && b) c.ends.push([a, b]);
  }
  for (const [k, c] of [...cellVol].sort()) {
    const growth = c.ends.length ? median(c.ends.map(([a, b]) => b / a)) : NaN;
    say(
      `| ${k} | ${c.all.length} | ${pct(c.up.length, c.all.length)} | ×${median(c.all).toFixed(3)} | ${c.up.length ? "×" + median(c.up).toFixed(3) : "—"} | ×${growth.toFixed(2)} |`,
    );
  }
  say();

  /* 5b. Igual pero SIN duplicados (el 41% de casillas repetidas deforma el %) */
  say(`### 5b. Solo transiciones que cambian algo (sin duplicados)`);
  say(`| celda | pasos reales | % que suben vol | ratio mediano subidas | vol N1→N10 (mediano) |`);
  say(`|---|---|---|---|---|`);
  const cv2 = new Map<string, { n: number; up: number[]; ends: number[] }>();
  for (const l of ladders) {
    const k = `${l.disc} ${l.zone} ${l.obj}`;
    if (!cv2.has(k)) cv2.set(k, { n: 0, up: [], ends: [] });
    const c = cv2.get(k)!;
    for (const s of l.steps) {
      if (s.duplicate || s.volRatio === null) continue;
      c.n++;
      if (s.volRatio > 1.001) c.up.push(s.volRatio);
    }
    const a = l.rungs[0]?.zone_amount;
    const b = l.rungs[l.rungs.length - 1]?.zone_amount;
    if (a && b) c.ends.push(b / a);
  }
  for (const [k, c] of [...cv2].sort())
    say(
      `| ${k} | ${c.n} | ${pct(c.up.length, c.n)} | ${c.up.length ? "×" + median(c.up).toFixed(3) : "—"} | ×${median(c.ends).toFixed(2)} |`,
    );
  say();

  /* 6. La escalera de referencia, desglosada */
  say(`## 6. La escalera del coach (nado Z6 o3 v1) desglosada por palanca`);
  const ref = ladders.find((l) => l.key === "natacion|Z6|o3|v1");
  if (ref) {
    say(`| paso | dup | esqueleto igual | palancas | detalle | vol ratio |`);
    say(`|---|---|---|---|---|---|`);
    for (const s of ref.steps)
      say(
        `| N${s.from}→N${s.to} | ${s.duplicate ? "sí" : ""} | ${s.sameSkeleton ? "sí" : "NO"} | ${s.changed.join(", ")} | ${s.deltas.map((d) => `${d.lever} ${d.a}→${d.b}`).join("; ")} | ${s.volRatio?.toFixed(3) ?? "—"} |`,
      );
  }
  say();

  /* 7. Escaleras planas en volumen (candidatas a mecánica densidad) */
  say(`## 7. Escaleras que NO progresan volumen (mecánica de densidad)`);
  say(`| celda | escaleras | de ellas, con volumen plano (N1==N10) |`);
  say(`|---|---|---|`);
  const flat = new Map<string, [number, number]>();
  for (const l of ladders) {
    const k = `${l.disc} ${l.zone} ${l.obj}`;
    const a = l.rungs[0]?.zone_amount;
    const b = l.rungs[l.rungs.length - 1]?.zone_amount;
    const v = flat.get(k) ?? [0, 0];
    v[1]++;
    if (a && b && Math.abs(b / a - 1) < 0.02) v[0]++;
    flat.set(k, v);
  }
  for (const [k, [f, t]] of [...flat].sort()) say(`| ${k} | ${t} | ${f} (${pct(f, t)}) |`);
  say();

  /* 8. Inventario de escaleras completas para la prueba a ciegas */
  say(`## 8. Escaleras completas (10 peldaños) del corpus de confianza`);
  const complete = ladders.filter((l) => l.rungs.length === 10 && l.rungs[0].level_id === 1);
  say(`Total: ${complete.length}`);
  const byCoord = new Map<string, number>();
  for (const l of complete) byCoord.set(`${l.disc} ${l.zone} ${l.obj}`, (byCoord.get(`${l.disc} ${l.zone} ${l.obj}`) ?? 0) + 1);
  for (const [k, n] of [...byCoord].sort()) say(`- ${k}: ${n} escaleras`);

  const out = L.join("\n");
  writeFileSync("scripts/_tmp-gramatica-escaleras.md", out, "utf8");
  console.log(out);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
