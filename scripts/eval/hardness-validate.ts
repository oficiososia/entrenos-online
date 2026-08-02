/**
 * ¿Reproduce nuestra medida de dureza el ORDEN QUE EL COACH dio a sus
 * escaleras? Su orden es la verdad; esto solo comprueba si la fórmula lo
 * aprende.
 *
 * Para cada bloque con escalera (>=8 peldaños) mide density/continuity/hardness
 * de cada peldaño y compara la secuencia con variation_index 1..10:
 *   - correlación de Spearman (1 = orden idéntico, -1 = invertido)
 *   - nº de inversiones (pares consecutivos que bajan cuando deberían subir)
 * Reporta qué métrica explica mejor su criterio y lista las celdas anómalas
 * (que son, o bien un fallo de la fórmula, o bien un peldaño mal colocado).
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/hardness-validate.ts
 */
import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { measureHardness } from "@/lib/workouts/hardness";
import { classifyProgressionMechanic } from "@/lib/workouts/hardness-metrics";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const MIN_RUNGS = 8;

interface Row {
  block_id: number;
  variation_index: number;
  description: string | null;
  structure: unknown;
  disc: string;
  zone: string;
  obj: string;
  level_n: number;
}

/** Spearman entre el índice del peldaño y el valor medido. */
function spearman(values: number[]): number {
  const n = values.length;
  if (n < 3) return NaN;
  // El eje X ya es 1..n (el orden del coach). Rangos del eje Y con empates promediados.
  const sorted = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && sorted[j + 1]!.v === sorted[i]!.v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[sorted[k]!.i] = avg;
    i = j + 1;
  }
  let num = 0;
  for (let k = 0; k < n; k++) num += (k + 1 - (n + 1) / 2) * (ranks[k]! - (n + 1) / 2);
  let dx = 0;
  let dy = 0;
  for (let k = 0; k < n; k++) {
    dx += (k + 1 - (n + 1) / 2) ** 2;
    dy += (ranks[k]! - (n + 1) / 2) ** 2;
  }
  return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : NaN;
}

function inversions(values: number[]): number {
  let inv = 0;
  for (let i = 1; i < values.length; i++) if (values[i]! < values[i - 1]!) inv++;
  return inv;
}

async function main() {
  const supa = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );

  const all: Row[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supa
      .from("workouts")
      .select(
        "block_id, variation_index, description, structure, workout_blocks!inner(level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .order("block_id")
      .order("variation_index")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    for (const r of page as unknown as Array<Record<string, unknown>>) {
      const one = (x: unknown): Record<string, unknown> | undefined =>
        (Array.isArray(x) ? x[0] : x) as Record<string, unknown> | undefined;
      const wb = one(r.workout_blocks);
      all.push({
        block_id: r.block_id as number,
        variation_index: r.variation_index as number,
        description: (r.description as string | null) ?? null,
        structure: r.structure,
        disc: (one(wb?.disciplines)?.code as string) ?? "?",
        zone: (one(wb?.zones)?.code as string) ?? "?",
        obj: (one(wb?.objectives)?.code as string) ?? "?",
        level_n: (one(wb?.athlete_levels)?.n as number) ?? 0,
      });
    }
    if (page.length < PAGE) break;
  }

  const byBlock = new Map<number, Row[]>();
  for (const r of all) {
    const list = byBlock.get(r.block_id) ?? [];
    list.push(r);
    byBlock.set(r.block_id, list);
  }

  interface Result {
    block_id: number;
    coord: string;
    rungs: number;
    measured: number;
    rhoHard: number;
    rhoDens: number;
    rhoCont: number;
    invHard: number;
    mecanica: string;
    first: string;
    last: string;
  }
  const results: Result[] = [];
  let skippedUnmeasurable = 0;

  for (const [blockId, rowsRaw] of byBlock) {
    const rows = [...rowsRaw].sort((a, b) => a.variation_index - b.variation_index);
    if (rows.length < MIN_RUNGS) continue;

    const metrics = rows.map((r) => measureHardness(r.structure as WorkoutStructure | null));
    const usable = metrics.filter((m) => m.measurable).length;
    if (usable < MIN_RUNGS) {
      skippedUnmeasurable++;
      continue;
    }
    const hard = metrics.map((m) => m.hardness);
    const dens = metrics.map((m) => m.density);
    const cont = metrics.map((m) => m.continuity);

    // ¿Qué mecánica domina? Regla centralizada en lib/workouts/hardness-metrics.ts
    // (classifyProgressionMechanic) — D4.3 la extrajo de aquí para que la
    // persistencia de workout_blocks.progression_mechanic use EXACTAMENTE la
    // misma regla que este informe, sin dos copias que puedan divergir.
    const mecanica = classifyProgressionMechanic(dens, cont);

    const r0 = rows[0]!;
    results.push({
      block_id: blockId,
      coord: `${r0.disc}/${r0.zone}/${r0.obj}/N${r0.level_n}`,
      rungs: rows.length,
      measured: usable,
      rhoHard: spearman(hard),
      rhoDens: spearman(dens),
      rhoCont: spearman(cont),
      invHard: inversions(hard),
      mecanica,
      first: (rows[0]!.description ?? "").slice(0, 34),
      last: (rows[rows.length - 1]!.description ?? "").slice(0, 34),
    });
  }

  const valid = results.filter((r) => Number.isFinite(r.rhoHard));
  /**
   * Promedia SOLO donde la métrica está definida. Spearman es NaN cuando una
   * dimensión no se mueve en toda la escalera (varianza cero) — que es
   * justamente lo que pasa en las escaleras de densidad pura (la continuidad
   * no cambia) y al revés. Meter esos NaN en la media la anulaba entera.
   */
  const avg = (f: (r: Result) => number) => {
    const xs = valid.map(f).filter((x) => Number.isFinite(x));
    return xs.length === 0 ? NaN : xs.reduce((s, x) => s + x, 0) / xs.length;
  };
  const defined = (f: (r: Result) => number) => valid.filter((r) => Number.isFinite(f(r))).length;
  const perfect = valid.filter((r) => r.invHard === 0).length;

  /**
   * ¿Cuánto pesa cada mecánica en SU cabeza? En vez de asumir 50/50, se barre
   * el peso y se queda el que mejor reproduce su orden. Su orden es la verdad;
   * esto es ajustar la regla a la verdad, no al revés.
   */
  const sweep: Array<{ w: number; rho: number; perfect: number }> = [];
  for (let w = 0; w <= 1.0001; w += 0.1) {
    const rhos: number[] = [];
    let p = 0;
    for (const [, rowsRaw] of byBlock) {
      const rows = [...rowsRaw].sort((a, b) => a.variation_index - b.variation_index);
      if (rows.length < MIN_RUNGS) continue;
      const ms = rows.map((r) =>
        measureHardness(r.structure as WorkoutStructure | null, {
          weights: { density: w, continuity: 1 - w },
        }),
      );
      if (ms.filter((m) => m.measurable).length < MIN_RUNGS) continue;
      const hs = ms.map((m) => m.hardness);
      const rho = spearman(hs);
      if (Number.isFinite(rho)) rhos.push(rho);
      if (inversions(hs) === 0) p++;
    }
    sweep.push({
      w,
      rho: rhos.length ? rhos.reduce((s, x) => s + x, 0) / rhos.length : NaN,
      perfect: p,
    });
  }
  const best = sweep.reduce((a, b) => (Number.isFinite(b.rho) && b.rho > a.rho ? b : a), sweep[0]!);

  /**
   * TERCERA MECÁNICA — el VOLUMEN en zona. Las escaleras que peor encajaban
   * (ciclismo Z7 `4x40" R'=3'` → `4x50" R'=3'`, ciclismo Z4 `16x1'` → `15x2'`)
   * no mueven ni el descanso ni la fragmentación: mueven el TRABAJO. Es la R3
   * del histórico (+~20% por peldaño). Se normaliza DENTRO de cada escalera
   * (el volumen absoluto ya lo fija el nivel; aquí importa el recorrido
   * relativo del peldaño 1 al 10).
   */
  const grid: Array<{ wv: number; wd: number; wc: number; rho: number; perfect: number }> = [];
  for (let wv = 0; wv <= 1.0001; wv += 0.2) {
    for (let wd = 0; wd <= 1.0001 - wv; wd += 0.2) {
      const wc = 1 - wv - wd;
      const rhos: number[] = [];
      let p = 0;
      for (const [, rowsRaw] of byBlock) {
        const rows = [...rowsRaw].sort((a, b) => a.variation_index - b.variation_index);
        if (rows.length < MIN_RUNGS) continue;
        const ms = rows.map((r) => measureHardness(r.structure as WorkoutStructure | null));
        if (ms.filter((m) => m.measurable).length < MIN_RUNGS) continue;
        const vols = ms.map((m) => m.zoneSeconds);
        const vmin = Math.min(...vols);
        const vmax = Math.max(...vols);
        const span = vmax - vmin;
        const scores = ms.map((m, i) => {
          const nv = span > 0 ? (vols[i]! - vmin) / span : 0;
          return wv * nv + wd * m.density + wc * m.continuity;
        });
        const rho = spearman(scores);
        if (Number.isFinite(rho)) rhos.push(rho);
        if (inversions(scores) === 0) p++;
      }
      grid.push({
        wv,
        wd,
        wc,
        rho: rhos.length ? rhos.reduce((s, x) => s + x, 0) / rhos.length : NaN,
        perfect: p,
      });
    }
  }
  const best3 = grid.reduce((a, b) => (Number.isFinite(b.rho) && b.rho > a.rho ? b : a), grid[0]!);

  /**
   * ENTRENOS MIXTOS. ¿Cuántas zonas por debajo de la objetivo siguen contando
   * como TRABAJO? Con tolerancia 0 (solo la zona exacta), en
   * `4x(60"Z6 + 40"Z7)` el minuto a Z6 cuenta como descanso — absurdo, y son
   * justo las escaleras que peor reproducían su orden. Se decide por
   * contraste, no a ojo.
   */
  /** ¿Este bloque son entrenos MIXTOS? (dos o más zonas duras distintas). */
  const isMixedBlock = (rows: Row[]): boolean => {
    const hard = new Set<number>();
    const visit = (steps: unknown): void => {
      if (!Array.isArray(steps)) return;
      for (const s of steps as Array<Record<string, unknown>>) {
        visit(s.children);
        const z = (s.target as Record<string, unknown> | undefined)?.zone;
        if (typeof z === "string" && s.type !== "rest") {
          const m = /^Z(\d+)$/i.exec(z);
          if (m && Number(m[1]) >= 3) hard.add(Number(m[1]));
        }
      }
    };
    for (const r of rows) visit((r.structure as Record<string, unknown> | null)?.steps);
    return hard.size >= 2;
  };

  const tolSweep: Array<{
    tol: number;
    rho: number;
    perfect: number;
    medibles: number;
    rhoMixtos: number;
    nMixtos: number;
  }> = [];
  for (const tol of [0, 1, 2]) {
    const rhos: number[] = [];
    const rhosMix: number[] = [];
    let p = 0;
    let med = 0;
    for (const [, rowsRaw] of byBlock) {
      const rows = [...rowsRaw].sort((a, b) => a.variation_index - b.variation_index);
      if (rows.length < MIN_RUNGS) continue;
      const ms = rows.map((r) =>
        measureHardness(r.structure as WorkoutStructure | null, { workTolerance: tol }),
      );
      if (ms.filter((m) => m.measurable).length < MIN_RUNGS) continue;
      med++;
      const hs = ms.map((m) => m.hardness);
      const rho = spearman(hs);
      if (Number.isFinite(rho)) {
        rhos.push(rho);
        if (isMixedBlock(rows)) rhosMix.push(rho);
      }
      if (inversions(hs) === 0) p++;
    }
    tolSweep.push({
      tol,
      rho: rhos.length ? rhos.reduce((s, x) => s + x, 0) / rhos.length : NaN,
      perfect: p,
      medibles: med,
      rhoMixtos: rhosMix.length ? rhosMix.reduce((s, x) => s + x, 0) / rhosMix.length : NaN,
      nMixtos: rhosMix.length,
    });
  }
  const good = valid.filter((r) => r.rhoHard >= 0.8).length;
  const bad = [...valid].sort((a, b) => a.rhoHard - b.rhoHard).slice(0, 15);
  const byMec = new Map<string, number>();
  for (const r of valid) byMec.set(r.mecanica, (byMec.get(r.mecanica) ?? 0) + 1);

  const L: string[] = [];
  L.push(`# ¿Reproduce la medida de dureza el orden del coach?`, ``);
  L.push(`> Bloques con escalera (>=${MIN_RUNGS} peldaños): **${results.length + skippedUnmeasurable}**.`);
  L.push(`> Medibles por estructura: **${valid.length}**. No medibles (series por distancia`);
  L.push(`> o estructura pobre, ver nota en hardness.ts): **${skippedUnmeasurable}**.`, ``);
  L.push(`## Veredicto`, ``);
  L.push(`| Métrica | Spearman medio vs. el orden del coach | escaleras donde aplica |`);
  L.push(`|---|---|---|`);
  L.push(`| **dureza (mezcla 50/50)** | **${avg((r) => r.rhoHard).toFixed(3)}** | ${defined((r) => r.rhoHard)} |`);
  L.push(`| densidad sola | ${avg((r) => r.rhoDens).toFixed(3)} | ${defined((r) => r.rhoDens)} |`);
  L.push(`| continuidad sola | ${avg((r) => r.rhoCont).toFixed(3)} | ${defined((r) => r.rhoCont)} |`);
  L.push(``);
  L.push(`### Búsqueda del peso que MEJOR reproduce su criterio`, ``);
  L.push(`_0 = solo continuidad · 1 = solo densidad_`, ``);
  L.push(`| peso densidad | Spearman medio | sin inversiones |`, `|---|---|---|`);
  for (const { w, rho, perfect: p } of sweep) {
    L.push(`| ${w.toFixed(2)} | ${rho.toFixed(3)} | ${p}/${valid.length} |`);
  }
  L.push(``);
  L.push(`- Escaleras SIN una sola inversión: **${perfect}/${valid.length}** (${((perfect / (valid.length || 1)) * 100).toFixed(0)}%)`);
  L.push(`- Escaleras con Spearman >= 0,80: **${good}/${valid.length}** (${((good / (valid.length || 1)) * 100).toFixed(0)}%)`);
  L.push(``);
  L.push(`### Con la TERCERA dimensión: el volumen en zona`, ``);
  L.push(
    `Las escaleras que peor encajaban no mueven descanso ni fragmentación: mueven`,
    `el TRABAJO (\`4x40" R'=3'\` → \`4x50" R'=3'\`). Es la R3 del histórico. Mejor`,
    `combinación encontrada:`,
    ``,
  );
  L.push(`| volumen | densidad | continuidad | Spearman | sin inversiones |`, `|---|---|---|---|---|`);
  for (const g of [...grid].filter((g) => Number.isFinite(g.rho)).sort((a, b) => b.rho - a.rho).slice(0, 8)) {
    L.push(
      `| ${g.wv.toFixed(1)} | ${g.wd.toFixed(1)} | ${g.wc.toFixed(1)} | ${g.rho.toFixed(3)} | ${g.perfect}/${valid.length} |`,
    );
  }
  L.push(``);
  L.push(`## Mecánica dominante detectada`, ``);
  L.push(`| Mecánica | Escaleras |`, `|---|---|`);
  for (const [k, v] of [...byMec].sort((a, b) => b[1] - a[1])) L.push(`| ${k} | ${v} |`);
  L.push(``);
  L.push(`## Las 15 que peor encajan (mirar primero)`, ``);
  L.push(`| bloque | coordenada | mec. | ρ dureza | inv. | primero | último |`);
  L.push(`|---|---|---|---|---|---|---|`);
  for (const r of bad) {
    L.push(
      `| ${r.block_id} | ${r.coord} | ${r.mecanica} | ${r.rhoHard.toFixed(2)} | ${r.invHard} | \`${r.first}\` | \`${r.last}\` |`,
    );
  }
  L.push(``);
  L.push(`_Generado por scripts/eval/hardness-validate.ts_`);

  const dir = resolve(process.cwd(), "docs/specs/autoria-directa-entrenador");
  mkdirSync(dir, { recursive: true });
  const out = resolve(dir, "dureza-validacion.md");
  writeFileSync(out, L.join("\n"), "utf-8");

  console.log(`Escaleras medibles: ${valid.length} / ${results.length + skippedUnmeasurable}`);
  console.log(`Spearman medio — dureza ${avg((r) => r.rhoHard).toFixed(3)} · densidad ${avg((r) => r.rhoDens).toFixed(3)} · continuidad ${avg((r) => r.rhoCont).toFixed(3)}`);
  console.log(`Sin inversiones: ${perfect}/${valid.length} · rho>=0.8: ${good}/${valid.length}`);
  console.log(`MEJOR 2D peso densidad=${best.w.toFixed(2)} → rho ${best.rho.toFixed(3)} · sin inversiones ${best.perfect}/${valid.length}`);
  console.log(
    `MEJOR 3D volumen=${best3.wv.toFixed(1)} densidad=${best3.wd.toFixed(1)} continuidad=${best3.wc.toFixed(1)} → rho ${best3.rho.toFixed(3)} · sin inversiones ${best3.perfect}/${valid.length}`,
  );
  console.log(`Mecánicas: ${[...byMec].map(([k, v]) => `${k}=${v}`).join(" · ")}`);
  for (const t of tolSweep) {
    console.log(
      `Tolerancia ${t.tol} → TODAS rho ${t.rho.toFixed(3)} · MIXTAS rho ${t.rhoMixtos.toFixed(3)} (n=${t.nMixtos}) · sin inversiones ${t.perfect}/${t.medibles}`,
    );
  }
  console.log(`Informe: ${out}`);
}

main().catch((e) => {
  console.error("ERROR:", e);
  process.exit(1);
});
