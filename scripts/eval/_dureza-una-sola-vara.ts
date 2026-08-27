/**
 * _dureza-una-sola-vara.ts — ¿EXISTE UNA MEDIDA BUENA EN LOS DOS EJES? Solo lectura.
 *
 * Eje A (dentro de un nivel) y eje B (cruzando niveles) piden cosas opuestas:
 * el A ordena a volumen ~constante (manda la FORMA) y el B ordena a forma
 * ~constante (manda el VOLUMEN). Se barre la familia de candidatas
 *
 *      carga(w) = DOSIS × (1 + w · dureza)
 *
 * con DOSIS = volumen de trabajo en zona (`measureLevelVolume().workAmount`) y
 * dureza = `measureHardness().hardness`. w=0 es dosis pura; w→∞ es dureza pura.
 * Se puntúa con la MISMA vara (Spearman contra su orden) en los DOS ejes.
 *
 * Además:
 *  · ¿cambia la cifra de la dureza si NO se pasa `cellZone` (la vara con la que
 *    se sacó el 0,652 de referencia)?
 *  · ¿cuánto ensucia el ruido de `densityReliable=false` (1.536 filas)?
 */
import { cliente, spearmanVsOrden, media, f3, pct } from "./_dureza-datos";
import { measureHardness } from "@/lib/workouts/hardness";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import type { WorkoutStructure } from "@/lib/workouts/structure";

interface F {
  id: number;
  block_id: number;
  vi: number | null;
  disc: string;
  zone: string;
  levelN: number;
  familyId: string | null;
  dureza: number | null;
  durezaSinCelda: number | null;
  densFiable: boolean;
  vol: number | null;
}

const uno = (x: unknown) => (Array.isArray(x) ? x[0] : x) as Record<string, unknown> | undefined;

async function cargar(): Promise<F[]> {
  const supa = cliente();
  const out: F[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa
      .from("workouts")
      .select(
        "id, block_id, variation_index, structure, workout_blocks!inner(family_id, disciplines!inner(code), zones!inner(code), athlete_levels!inner(n))",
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
      let b: ReturnType<typeof measureHardness> | null = null;
      let lv: ReturnType<typeof measureLevelVolume> | null = null;
      try { a = measureHardness(s, { cellZone: zone }); } catch { a = null; }
      try { b = measureHardness(s); } catch { b = null; }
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
        durezaSinCelda: b?.measurable ? b.hardness : null,
        densFiable: a?.measurable ? a.densityReliable : false,
        vol: lv?.measurable ? lv.workAmount : null,
      });
    }
    if (page.length < 1000) break;
  }
  return out;
}

function ejeA(filas: F[], min = 8): F[][] {
  const m = new Map<number, F[]>();
  for (const f of filas) {
    if (f.vi == null) continue;
    const l = m.get(f.block_id) ?? [];
    l.push(f);
    m.set(f.block_id, l);
  }
  return [...m.values()].map((r) => [...r].sort((a, b) => a.vi! - b.vi! || a.id - b.id)).filter((r) => r.length >= min);
}
function ejeB(filas: F[], min = 3): F[][] {
  const m = new Map<string, F[]>();
  for (const f of filas) {
    if (!f.familyId) continue;
    const l = m.get(f.familyId) ?? [];
    l.push(f);
    m.set(f.familyId, l);
  }
  return [...m.values()].filter((r) => new Set(r.map((x) => x.levelN)).size >= min);
}

function rhoEjeA(escaleras: F[][], val: (f: F) => number | null, min = 8) {
  const rhos: number[] = [];
  for (const esc of escaleras) {
    const vs = esc.map(val);
    if (vs.filter((x) => x != null).length < min) continue;
    const s = spearmanVsOrden(vs);
    if (Number.isFinite(s)) rhos.push(s);
  }
  return rhos;
}
function rhoEjeB(familias: F[][], val: (f: F) => number | null, min = 3) {
  const rhos: number[] = [];
  for (const fam of familias) {
    const niveles = [...new Set(fam.map((x) => x.levelN))].sort((a, b) => a - b);
    const serie = niveles.map((n) => {
      const vs = fam.filter((x) => x.levelN === n).map(val).filter((x): x is number => x != null);
      return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
    });
    if (serie.filter((x) => x != null).length < min) continue;
    const s = spearmanVsOrden(serie);
    if (Number.isFinite(s)) rhos.push(s);
  }
  return rhos;
}

async function main() {
  const filas = await cargar();
  const A = ejeA(filas);
  const B = ejeB(filas);
  console.log(`# ¿UNA SOLA VARA? — eje A: ${A.length} escaleras (≥8 peldaños) · eje B: ${B.length} familias (≥3 niveles)\n`);

  /* ── 1. la vara de referencia ── */
  console.log("## 1. La vara de referencia — ¿coincide con el 0,652 histórico?");
  const conCelda = rhoEjeA(A, (f) => f.dureza);
  const sinCelda = rhoEjeA(A, (f) => f.durezaSinCelda);
  console.log(`  dureza CON cellZone (como está hoy en el motor): ρ = ${f3(media(conCelda))} sobre ${conCelda.length} escaleras`);
  console.log(`  dureza SIN cellZone (la vara del informe de 2026-08): ρ = ${f3(media(sinCelda))} sobre ${sinCelda.length} escaleras`);

  /* ── 2. el ruido de densityReliable ── */
  console.log("\n## 2. ¿Cuánto ensucia el `densityReliable = false` persistido como hecho?");
  const nFiable = filas.filter((f) => f.dureza != null && f.densFiable).length;
  const nNo = filas.filter((f) => f.dureza != null && !f.densFiable).length;
  console.log(`  filas medibles: ${nFiable + nNo} · densidad FIABLE ${nFiable} (${pct(nFiable, nFiable + nNo)}) · NO fiable ${nNo} (${pct(nNo, nFiable + nNo)})`);
  const limpias = A.filter((esc) => esc.every((f) => f.densFiable));
  const sucias = A.filter((esc) => esc.every((f) => !f.densFiable));
  const mixtas = A.length - limpias.length - sucias.length;
  console.log(`  escaleras del eje A TODAS con densidad fiable: ${limpias.length} → ρ = ${f3(media(rhoEjeA(limpias, (f) => f.dureza)))}`);
  console.log(`  escaleras del eje A TODAS con densidad NO fiable: ${sucias.length} → ρ = ${f3(media(rhoEjeA(sucias, (f) => f.dureza)))}`);
  console.log(`  escaleras MIXTAS (medidas con dos varas a la vez): ${mixtas} → ρ = ${f3(media(rhoEjeA(A.filter((e) => !e.every((f) => f.densFiable) && !e.every((f) => !f.densFiable)), (f) => f.dureza)))}`);

  /* ── 3. el barrido: DOSIS × (1 + w·dureza) ── */
  console.log("\n## 3. Barrido `carga(w) = volumen_en_zona × (1 + w · dureza)`\n");
  console.log(`| w | ρ EJE A (n) | ρ EJE B (n) | mínimo de los dos |`);
  console.log(`|---|---|---|---|`);
  const ws = [0, 0.25, 0.5, 1, 2, 3, 5, 10, 20, 50, 100];
  const filasTabla: Array<{ w: number; a: number; b: number }> = [];
  for (const w of ws) {
    const val = (f: F) => (f.vol == null || f.dureza == null ? null : f.vol * (1 + w * f.dureza));
    const a = media(rhoEjeA(A, val));
    const b = media(rhoEjeB(B, val));
    filasTabla.push({ w, a, b });
    console.log(`| ${w} | ${f3(a)} (${rhoEjeA(A, val).length}) | ${f3(b)} (${rhoEjeB(B, val).length}) | ${f3(Math.min(a, b))} |`);
  }
  const mejor = filasTabla.reduce((x, y) => (Math.min(y.a, y.b) > Math.min(x.a, x.b) ? y : x));
  console.log(`\n  Mejor compromiso del barrido: w=${mejor.w} → eje A ${f3(mejor.a)} · eje B ${f3(mejor.b)}`);
  console.log(`  Referencia de los especialistas: dureza sola en A = ${f3(media(rhoEjeA(A, (f) => f.dureza)))} · volumen solo en B = ${f3(media(rhoEjeB(B, (f) => f.vol)))}`);

  /* ── 4. la dosis pura y la dureza pura, en los dos ejes ── */
  console.log("\n## 4. Los dos especialistas, cada uno en los DOS ejes");
  console.log(`| medida | ρ eje A (n) | ρ eje B (n) |`);
  console.log(`|---|---|---|`);
  for (const [nombre, val] of [
    ["dureza (measureHardness)", (f: F) => f.dureza],
    ["volumen en zona (workAmount)", (f: F) => f.vol],
  ] as const) {
    const ra = rhoEjeA(A, val);
    const rb = rhoEjeB(B, val);
    console.log(`| ${nombre} | ${f3(media(ra))} (${ra.length}) | ${f3(media(rb))} (${rb.length}) |`);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
