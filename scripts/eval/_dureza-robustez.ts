/**
 * _dureza-robustez.ts — ESCEPTICISMO SOBRE EL BUEN RESULTADO. Solo lectura.
 *
 * El barrido dio que `volumen_en_zona × (1 + w·dureza)` gana a los dos
 * especialistas en su propio eje. Antes de recomendarlo hay que comprobar:
 *  1. ¿Por qué el volumen solo puntúa en 280 escaleras y el producto en 327?
 *     (hipótesis: hay escaleras de volumen EXACTAMENTE constante → Spearman NaN)
 *  2. ¿`workouts.zone_amount` (persistido) es el mismo número que
 *     `measureLevelVolume().workAmount`? Si lo es, el producto NO necesita
 *     ninguna columna nueva.
 *  3. ¿Aguanta por disciplina, o vive de una sola?
 *  4. ¿Aguanta si se le quita el 45,1% de filas con densidad no fiable?
 *  5. Comparar con la alternativa aditiva (rango normalizado dentro del grupo).
 */
import { cliente, spearmanVsOrden, media, f3, pct } from "./_dureza-datos";
import { measureHardness } from "@/lib/workouts/hardness";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const W = 10;

interface F {
  id: number;
  block_id: number;
  vi: number | null;
  disc: string;
  zone: string;
  levelN: number;
  familyId: string | null;
  dureza: number | null;
  densFiable: boolean;
  vol: number | null;
  zoneAmountDb: number | null;
  zoneSeconds: number | null;
  unidad: string | null;
}
const uno = (x: unknown) => (Array.isArray(x) ? x[0] : x) as Record<string, unknown> | undefined;

async function cargar(): Promise<F[]> {
  const supa = cliente();
  const out: F[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa
      .from("workouts")
      .select(
        "id, block_id, variation_index, structure, zone_amount, measure_unit, workout_blocks!inner(family_id, disciplines!inner(code), zones!inner(code), athlete_levels!inner(n))",
      )
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as unknown as Array<Record<string, unknown>>;
    for (const r of page) {
      const wb = uno(r.workout_blocks)!;
      const zone = (uno(wb.zones)?.code as string) ?? "?";
      const s = (r.structure ?? null) as WorkoutStructure | null;
      let a: ReturnType<typeof measureHardness> | null = null;
      let lv: ReturnType<typeof measureLevelVolume> | null = null;
      try { a = measureHardness(s, { cellZone: zone }); } catch { a = null; }
      try { lv = measureLevelVolume(s, { cellZone: zone }); } catch { lv = null; }
      out.push({
        id: r.id as number,
        block_id: r.block_id as number,
        vi: (r.variation_index as number | null) ?? null,
        disc: (uno(wb.disciplines)?.code as string) ?? "?",
        zone,
        levelN: (uno(wb.athlete_levels)?.n as number) ?? 0,
        familyId: (wb.family_id as string | null) ?? null,
        dureza: a?.measurable ? a.hardness : null,
        densFiable: a?.measurable ? a.densityReliable : false,
        vol: lv?.measurable ? lv.workAmount : null,
        zoneAmountDb: (r.zone_amount as number | null) ?? null,
        zoneSeconds: a?.measurable ? a.zoneSeconds : null,
        unidad: (r.measure_unit as string | null) ?? null,
      });
    }
    if (page.length < 1000) break;
  }
  return out;
}

const producto = (f: F) => (f.vol == null || f.dureza == null ? null : f.vol * (1 + W * f.dureza));
const productoDesdeBD = (f: F) =>
  f.zoneAmountDb == null || f.dureza == null ? null : f.zoneAmountDb * (1 + W * f.dureza);

function escalerasA(filas: F[], min = 8): F[][] {
  const m = new Map<number, F[]>();
  for (const f of filas) {
    if (f.vi == null) continue;
    const l = m.get(f.block_id) ?? [];
    l.push(f);
    m.set(f.block_id, l);
  }
  return [...m.values()].map((r) => [...r].sort((a, b) => a.vi! - b.vi! || a.id - b.id)).filter((r) => r.length >= min);
}
function familiasB(filas: F[], min = 3): F[][] {
  const m = new Map<string, F[]>();
  for (const f of filas) {
    if (!f.familyId) continue;
    const l = m.get(f.familyId) ?? [];
    l.push(f);
    m.set(f.familyId, l);
  }
  return [...m.values()].filter((r) => new Set(r.map((x) => x.levelN)).size >= min);
}
function rhoA(esc: F[][], val: (f: F) => number | null, min = 8) {
  const r: number[] = [];
  for (const e of esc) {
    const vs = e.map(val);
    if (vs.filter((x) => x != null).length < min) continue;
    const s = spearmanVsOrden(vs);
    if (Number.isFinite(s)) r.push(s);
  }
  return r;
}
function rhoB(fams: F[][], val: (f: F) => number | null, min = 3) {
  const r: number[] = [];
  for (const fam of fams) {
    const niveles = [...new Set(fam.map((x) => x.levelN))].sort((a, b) => a - b);
    const serie = niveles.map((n) => {
      const vs = fam.filter((x) => x.levelN === n).map(val).filter((x): x is number => x != null);
      return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
    });
    if (serie.filter((x) => x != null).length < min) continue;
    const s = spearmanVsOrden(serie);
    if (Number.isFinite(s)) r.push(s);
  }
  return r;
}

async function main() {
  const filas = await cargar();
  const A = escalerasA(filas);
  const B = familiasB(filas);
  console.log(`# ROBUSTEZ (w = ${W}) — eje A: ${A.length} escaleras · eje B: ${B.length} familias\n`);

  /* 1. escaleras de volumen constante */
  let constantes = 0;
  let casiConstantes = 0;
  for (const e of A) {
    const vs = e.map((f) => f.vol).filter((x): x is number => x != null);
    if (vs.length < 8) continue;
    const min = Math.min(...vs);
    const max = Math.max(...vs);
    if (max === min) constantes++;
    else if (min > 0 && (max - min) / min <= 0.05) casiConstantes++;
  }
  console.log(`## 1. Volumen en zona a lo largo de la escalera (eje A)`);
  console.log(`  · EXACTAMENTE constante: ${constantes} escaleras (${pct(constantes, A.length)}) → Spearman indefinido para el volumen solo`);
  console.log(`  · casi constante (±5%): ${casiConstantes}`);
  console.log(`  Esto explica que "volumen solo" puntúe sobre 280 y el producto sobre 327: la escalera existe, pero el volumen no la distingue.`);
  console.log(`  Y confirma su regla al pie de la letra: "el mismo volumen en zona, en formas diferentes".`);

  /* 2. zone_amount persistido == workAmount */
  console.log(`\n## 2. ¿\`workouts.zone_amount\` (persistido) == \`measureLevelVolume().workAmount\`?`);
  const comparables = filas.filter((f) => f.zoneAmountDb != null && f.vol != null);
  const iguales = comparables.filter((f) => Math.abs(f.zoneAmountDb! - f.vol!) < 0.51);
  console.log(`  comparables: ${comparables.length} · coinciden (±0,5): ${iguales.length} (${pct(iguales.length, comparables.length)})`);
  const compHard = filas.filter((f) => f.zoneAmountDb != null && f.zoneSeconds != null);
  const igualHard = compHard.filter((f) => Math.abs(f.zoneAmountDb! - f.zoneSeconds!) < 0.51);
  console.log(`  vs \`measureHardness().zoneSeconds\`: ${igualHard.length}/${compHard.length} (${pct(igualHard.length, compHard.length)})`);
  const sinZa = filas.filter((f) => f.zoneAmountDb == null).length;
  console.log(`  filas SIN zone_amount persistido: ${sinZa} (${pct(sinZa, filas.length)})`);
  const rA = rhoA(A, productoDesdeBD);
  const rB = rhoB(B, productoDesdeBD);
  console.log(`  ρ del producto calculado SOLO con columnas ya persistidas (zone_amount × (1+${W}·hardness)):`);
  console.log(`      eje A = ${f3(media(rA))} (${rA.length}) · eje B = ${f3(media(rB))} (${rB.length})`);

  /* 3. por disciplina */
  console.log(`\n## 3. Por disciplina (eje A ≥8 peldaños / eje B ≥3 niveles)`);
  console.log(`| disciplina | ρA dureza (n) | ρA producto (n) | ρB dureza (n) | ρB producto (n) |`);
  console.log(`|---|---|---|---|---|`);
  for (const d of ["carrera", "ciclismo", "natacion"]) {
    const sub = filas.filter((f) => f.disc === d);
    const a = escalerasA(sub);
    const b = familiasB(sub);
    const ad = rhoA(a, (f) => f.dureza);
    const ap = rhoA(a, producto);
    const bd = rhoB(b, (f) => f.dureza);
    const bp = rhoB(b, producto);
    console.log(`| ${d} | ${f3(media(ad))} (${ad.length}) | ${f3(media(ap))} (${ap.length}) | ${f3(media(bd))} (${bd.length}) | ${f3(media(bp))} (${bp.length}) |`);
  }

  /* 4. quitando la densidad no fiable */
  console.log(`\n## 4. Solo escaleras con densidad FIABLE en todos sus peldaños`);
  const limpias = A.filter((e) => e.every((f) => f.densFiable));
  const lim = familiasB(filas.filter((f) => f.densFiable));
  console.log(`  eje A (${limpias.length} escaleras): dureza ${f3(media(rhoA(limpias, (f) => f.dureza)))} · producto ${f3(media(rhoA(limpias, producto)))}`);
  console.log(`  eje B (${lim.length} familias): dureza ${f3(media(rhoB(lim, (f) => f.dureza)))} · producto ${f3(media(rhoB(lim, producto)))}`);

  /* 5. la alternativa aditiva con rango normalizado en el grupo */
  console.log(`\n## 5. Alternativa ADITIVA: 0,5·rango(volumen) + 0,5·rango(dureza) normalizados DENTRO del grupo`);
  const aditivoA: number[] = [];
  for (const e of A) {
    const vs = e.map((f) => f.vol);
    const hs = e.map((f) => f.dureza);
    if (vs.filter((x) => x != null).length < 8 || hs.filter((x) => x != null).length < 8) continue;
    const norm = (xs: Array<number | null>) => {
      const ok = xs.filter((x): x is number => x != null);
      const mn = Math.min(...ok);
      const mx = Math.max(...ok);
      return xs.map((x) => (x == null ? null : mx > mn ? (x - mn) / (mx - mn) : 0));
    };
    const nv = norm(vs);
    const nh = norm(hs);
    const s = spearmanVsOrden(nv.map((x, i) => (x == null || nh[i] == null ? null : 0.5 * x + 0.5 * nh[i]!)));
    if (Number.isFinite(s)) aditivoA.push(s);
  }
  console.log(`  eje A: ρ = ${f3(media(aditivoA))} sobre ${aditivoA.length} escaleras`);

  /* 6. distribución del producto en el eje A */
  const p = rhoA(A, producto);
  const d = rhoA(A, (f) => f.dureza);
  const ord = (xs: number[]) => [...xs].sort((a, b) => a - b);
  const q = (xs: number[], t: number) => ord(xs)[Math.floor(t * (xs.length - 1))]!;
  console.log(`\n## 6. Distribución en el eje A (no solo la media)`);
  console.log(`  dureza  : p10 ${f3(q(d, 0.1))} · mediana ${f3(q(d, 0.5))} · p90 ${f3(q(d, 0.9))} · ρ<0 en ${d.filter((x) => x < 0).length} (${pct(d.filter((x) => x < 0).length, d.length)})`);
  console.log(`  producto: p10 ${f3(q(p, 0.1))} · mediana ${f3(q(p, 0.5))} · p90 ${f3(q(p, 0.9))} · ρ<0 en ${p.filter((x) => x < 0).length} (${pct(p.filter((x) => x < 0).length, p.length)})`);
  const pb = rhoB(B, producto);
  const db = rhoB(B, (f) => f.dureza);
  console.log(`  eje B — dureza: ρ<0 en ${db.filter((x) => x < 0).length}/${db.length} · producto: ρ<0 en ${pb.filter((x) => x < 0).length}/${pb.length}`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
