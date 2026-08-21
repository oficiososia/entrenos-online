/**
 * SOLO LECTURA. LA LEY, MEDIDA DE SUS PROPIAS ESCALERAS.
 *
 * Para poder decir «este peldaño no cuadra con lo que tú sueles hacer» hace
 * falta saber ANTES qué suele hacer. Este script mide, sobre las escaleras
 * reales del catálogo (peldaños de un mismo bloque en orden de variation_index):
 *
 *   1. el ESCALÓN entre peldaños consecutivos (dureza y volumen en zona)
 *   2. cuánto se CONSERVA la forma (el esqueleto enmascarado de ladder-grammar)
 *   3. cuántas palancas se mueven a la vez en cada transición
 *   4. el VOCABULARIO de tamaños de pieza por celda
 *
 * Cero llamadas al modelo. No escribe nada.
 */
import { createClient } from "@supabase/supabase-js";

import { readShape } from "@/lib/workouts/ladder-grammar";
import type { DisciplineCode } from "@/lib/workouts/parser";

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

const q = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.max(0, Math.min(s.length - 1, Math.floor(p * (s.length - 1))))]!;
};
const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;

interface W {
  id: number;
  block_id: number;
  description: string;
  variation_index: number | null;
  hardness: number | null;
  zone_amount: number | null;
  pieces: number | null;
  longest_bout: number | null;
  recovery_amount: number | null;
  density: number | null;
  continuity: number | null;
  measure_unit: string | null;
  source: string | null;
}

async function main() {
  const blocks = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id,progression_mechanic").order("id").range(a, b),
  );
  const ws = await pagina<W>((a, b) =>
    db
      .from("workouts")
      .select("id,block_id,description,variation_index,hardness,zone_amount,pieces,longest_bout,recovery_amount,density,continuity,measure_unit,source")
      .order("id")
      .range(a, b),
  );
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id, x.code]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id, x.code]));
  const O = Object.fromEntries((await db.from("objectives").select("id,code")).data!.map((x) => [x.id, x.code]));
  const B = Object.fromEntries(blocks.map((b) => [b.id as number, b]));

  const porBloque = new Map<number, W[]>();
  for (const w of ws) {
    if (w.variation_index == null) continue;
    const a = porBloque.get(w.block_id) ?? [];
    a.push(w);
    porBloque.set(w.block_id, a);
  }
  for (const a of porBloque.values()) a.sort((x, y) => x.variation_index! - y.variation_index!);

  // ---------------------------------------------------------------- ESCALONES
  const dH: number[] = [];
  const dV: number[] = [];
  let planos = 0;
  let retrocede = 0;
  let transiciones = 0;
  // ---------------------------------------------------------------- FORMA
  let mismaForma = 0;
  let formaCambia = 0;
  const palancas: number[] = [];
  // ---------------------------------------------------------------- SOLO SUYO
  const soloSuyos = (a: W[]) => a.filter((w) => w.source !== "llm_variation");

  for (const [bid, todos] of porBloque) {
    const a = soloSuyos(todos);
    if (a.length < 2) continue;
    for (let i = 1; i < a.length; i++) {
      const p = a[i - 1]!;
      const c = a[i]!;
      if (p.measure_unit !== c.measure_unit) continue;
      transiciones++;
      if (p.hardness != null && c.hardness != null) {
        const d = c.hardness - p.hardness;
        dH.push(d);
        if (Math.abs(d) < 0.02) planos++;
        if (d < -0.02) retrocede++;
      }
      if (p.zone_amount != null && c.zone_amount != null && p.zone_amount > 0) dV.push(c.zone_amount / p.zone_amount - 1);
      const sp = readShape(p.description);
      const sc = readShape(c.description);
      if (sp.skeleton === sc.skeleton) {
        mismaForma++;
        let mov = 0;
        const n = Math.min(sp.slots.length, sc.slots.length);
        for (let k = 0; k < n; k++) if (sp.slots[k]!.value !== sc.slots[k]!.value) mov++;
        palancas.push(mov);
      } else formaCambia++;
    }
  }

  console.log("=".repeat(76));
  console.log("EL ESCALON ENTRE PELDANOS CONSECUTIVOS (solo peldanos suyos, misma unidad)");
  console.log("=".repeat(76));
  console.log(`transiciones medidas: ${transiciones}  de ${porBloque.size} escaleras`);
  console.log(
    `  salto de DUREZA  n=${dH.length}  p05=${q(dH, 0.05).toFixed(3)}  p25=${q(dH, 0.25).toFixed(3)}  mediana=${q(dH, 0.5).toFixed(3)}  p75=${q(dH, 0.75).toFixed(3)}  p95=${q(dH, 0.95).toFixed(3)}`,
  );
  console.log(`     ...planos (|salto| < 0,02): ${planos} (${pct(planos, dH.length)})   hacia atras (< -0,02): ${retrocede} (${pct(retrocede, dH.length)})`);
  console.log(
    `  salto de VOLUMEN en zona  n=${dV.length}  p05=${(100 * q(dV, 0.05)).toFixed(1)}%  p25=${(100 * q(dV, 0.25)).toFixed(1)}%  mediana=${(100 * q(dV, 0.5)).toFixed(1)}%  p75=${(100 * q(dV, 0.75)).toFixed(1)}%  p95=${(100 * q(dV, 0.95)).toFixed(1)}%`,
  );
  const volPlano = dV.filter((x) => Math.abs(x) < 0.001).length;
  console.log(`     ...con el volumen EXACTAMENTE igual: ${volPlano} (${pct(volPlano, dV.length)})`);

  console.log();
  console.log("=".repeat(76));
  console.log("LA FORMA: cuanto se conserva de un peldano al siguiente");
  console.log("=".repeat(76));
  const tf = mismaForma + formaCambia;
  console.log(`  mismo esqueleto (solo se mueven numeros): ${mismaForma} (${pct(mismaForma, tf)})`);
  console.log(`  la forma CAMBIA:                          ${formaCambia} (${pct(formaCambia, tf)})`);
  const hist: Record<number, number> = {};
  for (const p of palancas) hist[p] = (hist[p] ?? 0) + 1;
  console.log(
    `  cuando el esqueleto se conserva, cuantos numeros se mueven: ` +
      Object.entries(hist)
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .map(([k, v]) => `${k}→${v} (${pct(v, palancas.length)})`)
        .join("  "),
  );

  // ------------------------------------------------------- VOCABULARIO
  console.log();
  console.log("=".repeat(76));
  console.log("EL VOCABULARIO: tamanos de pieza que el escribe en cada celda");
  console.log("=".repeat(76));
  const vocab = new Map<string, Map<number, number>>();
  for (const [bid, a] of porBloque) {
    const b = B[bid];
    if (!b) continue;
    const k = `${D[b.discipline_id as number]}|${Z[b.zone_id as number]}`;
    const m = vocab.get(k) ?? new Map<number, number>();
    for (const w of soloSuyos(a)) if (w.longest_bout != null) m.set(w.longest_bout, (m.get(w.longest_bout) ?? 0) + 1);
    vocab.set(k, m);
  }
  const filas = [...vocab.entries()]
    .map(([k, m]) => ({ k, distintos: m.size, total: [...m.values()].reduce((s, v) => s + v, 0), top: [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6) }))
    .filter((f) => f.total >= 20)
    .sort((a, b) => b.total - a.total);
  for (const f of filas.slice(0, 14)) {
    const cobertura = f.top.reduce((s, [, v]) => s + v, 0);
    console.log(
      `  ${f.k.padEnd(16)} ${String(f.total).padStart(4)} peldanos · ${String(f.distintos).padStart(3)} tamanos distintos · los 6 mas usados cubren ${pct(cobertura, f.total)} → ${f.top.map(([v, n]) => `${v}(${n})`).join(" ")}`,
    );
  }
}

void main();
