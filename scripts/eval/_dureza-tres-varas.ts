/**
 * _dureza-tres-varas.ts — LAS TRES MEDIDAS CONTRA SU ORDEN. Solo lectura.
 *
 * Patrón de oro: el orden que dio ÉL.
 *   EJE A (dentro de un nivel)  → `variation_index` 1..N de un `workout_blocks`
 *   EJE B (cruzando niveles)    → N1 < N2 < … < N10 dentro de una `family_id`
 *
 * Para cada eje se puntúa con la MISMA vara (Spearman contra su orden, empates
 * promediados) cuatro candidatas:
 *   dureza (measureHardness) · ECO (Cejuela) · TSS (zona-ponderado, IF²) ·
 *   volumen-de-nivel (measureLevelVolume.workAmount, el eje que ya existe)
 *
 * Se declara la POBLACIÓN de cada cifra, y además se da la cifra sobre la
 * población COMÚN (escaleras donde las cuatro están definidas), que es la única
 * comparación honesta entre medidas con coberturas distintas.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_dureza-tres-varas.ts
 */
import { cargarCatalogo, spearmanVsOrden, media, f3, pct, type Fila } from "./_dureza-datos";

type Vara = "dureza" | "ECO" | "TSS" | "vol-nivel";
const VARAS: Vara[] = ["dureza", "ECO", "TSS", "vol-nivel"];

function valor(f: Fila, v: Vara): number | null {
  switch (v) {
    case "dureza":
      return f.hardness;
    case "ECO":
      return f.eco;
    case "TSS":
      return f.tss;
    case "vol-nivel":
      return f.levelVolumeWork;
  }
}

interface Escalera {
  clave: string;
  coord: string;
  n: number;
  rho: Partial<Record<Vara, number>>;
}

function resumen(titulo: string, escaleras: Escalera[]) {
  console.log(`\n#### ${titulo}`);
  console.log(`| vara | escaleras con ρ definido | ρ medio | ρ mediano | ρ<0 (orden invertido) | ρ=1 (clavado) |`);
  console.log(`|---|---|---|---|---|---|`);
  for (const v of VARAS) {
    const xs = escaleras.map((e) => e.rho[v]).filter((x): x is number => x != null && Number.isFinite(x));
    const ord = [...xs].sort((a, b) => a - b);
    const mediana = ord.length ? (ord.length % 2 ? ord[(ord.length - 1) / 2]! : (ord[ord.length / 2 - 1]! + ord[ord.length / 2]!) / 2) : NaN;
    console.log(
      `| ${v} | ${xs.length} / ${escaleras.length} | **${f3(media(xs))}** | ${f3(mediana)} | ${xs.filter((x) => x < 0).length} (${pct(xs.filter((x) => x < 0).length, xs.length)}) | ${xs.filter((x) => x > 0.9999).length} |`,
    );
  }
  // población COMÚN
  const comun = escaleras.filter((e) => VARAS.every((v) => e.rho[v] != null && Number.isFinite(e.rho[v]!)));
  if (comun.length > 0) {
    console.log(`\n  POBLACIÓN COMÚN (las cuatro definidas): ${comun.length} escaleras`);
    for (const v of VARAS) {
      console.log(`    ${v.padEnd(10)} ρ medio = ${f3(media(comun.map((e) => e.rho[v]!)))}`);
    }
  }
}

/* ══════════════════════════ EJE A: dentro de un nivel ══════════════════════ */
function ejeA(filas: Fila[], minPeldanos: number): Escalera[] {
  const porBloque = new Map<number, Fila[]>();
  for (const f of filas) {
    if (f.variation_index == null) continue;
    const l = porBloque.get(f.block_id) ?? [];
    l.push(f);
    porBloque.set(f.block_id, l);
  }
  const out: Escalera[] = [];
  for (const [bid, rowsRaw] of porBloque) {
    const rows = [...rowsRaw].sort((a, b) => a.variation_index! - b.variation_index! || a.id - b.id);
    if (rows.length < minPeldanos) continue;
    const r0 = rows[0]!;
    const rho: Partial<Record<Vara, number>> = {};
    for (const v of VARAS) {
      const vals = rows.map((r) => valor(r, v));
      // Exige que la vara esté definida en al menos `minPeldanos` peldaños:
      // si no, no es la misma escalera y la cifra no sería comparable.
      if (vals.filter((x) => x != null).length < minPeldanos) continue;
      const s = spearmanVsOrden(vals);
      if (Number.isFinite(s)) rho[v] = s;
    }
    out.push({ clave: `bl${bid}`, coord: `${r0.disc}/${r0.zone}/${r0.obj}/N${r0.levelN}`, n: rows.length, rho });
  }
  return out;
}

/* ══════════════════════════ EJE B: cruzando niveles ════════════════════════ */
function ejeB(filas: Fila[], minNiveles: number, modo: "media" | "peldano1"): Escalera[] {
  const porFamilia = new Map<string, Fila[]>();
  for (const f of filas) {
    if (!f.familyId) continue;
    const l = porFamilia.get(f.familyId) ?? [];
    l.push(f);
    porFamilia.set(f.familyId, l);
  }
  const out: Escalera[] = [];
  for (const [fam, rowsRaw] of porFamilia) {
    const niveles = [...new Set(rowsRaw.map((r) => r.levelN))].sort((a, b) => a - b);
    if (niveles.length < minNiveles) continue;
    const r0 = rowsRaw[0]!;
    const rho: Partial<Record<Vara, number>> = {};
    for (const v of VARAS) {
      const serie: Array<number | null> = niveles.map((n) => {
        const enNivel = rowsRaw.filter((r) => r.levelN === n);
        if (modo === "peldano1") {
          const p1 = enNivel.filter((r) => r.variation_index === 1).map((r) => valor(r, v)).filter((x): x is number => x != null);
          return p1.length ? p1[0]! : null;
        }
        const vs = enNivel.map((r) => valor(r, v)).filter((x): x is number => x != null);
        return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
      });
      if (serie.filter((x) => x != null).length < minNiveles) continue;
      const s = spearmanVsOrden(serie);
      if (Number.isFinite(s)) rho[v] = s;
    }
    out.push({ clave: fam.slice(0, 8), coord: `${r0.disc}/${r0.zone}/${r0.obj}`, n: niveles.length, rho });
  }
  return out;
}

async function main() {
  const filas = await cargarCatalogo();
  console.log(`# LAS TRES VARAS CONTRA SU ORDEN — catálogo: ${filas.length} workouts\n`);
  console.log(`Medidas: dureza = measureHardness(cellZone) · ECO = Cejuela (min×valor_zona×factor)`);
  console.log(`TSS = Σ(seg_z/3600 × IF_z² × 100) · vol-nivel = measureLevelVolume().workAmount\n`);

  /* ── EJE A ── */
  console.log("\n## EJE A — DENTRO DE UN NIVEL (su orden = variation_index)");
  for (const min of [8, 3]) {
    const e = ejeA(filas, min);
    resumen(`escaleras de ≥ ${min} peldaños — población: ${e.length} bloques`, e);
  }

  /* ── EJE B ── */
  console.log("\n\n## EJE B — CRUZANDO NIVELES (su orden = N1 < … < N10, dentro de una family_id)");
  for (const modo of ["media", "peldano1"] as const) {
    for (const min of [5, 3]) {
      const e = ejeB(filas, min, modo);
      resumen(`familias de ≥ ${min} niveles · valor por nivel = ${modo === "media" ? "MEDIA de sus peldaños" : "el peldaño 1"} — población: ${e.length} familias`, e);
    }
  }

  /* ── el hecho crudo: ¿baja la dureza al subir de nivel? ── */
  console.log("\n\n## EL HECHO CRUDO — ¿qué pasa al SUBIR DE NIVEL?");
  const porFamilia = new Map<string, Fila[]>();
  for (const f of filas) {
    if (!f.familyId) continue;
    const l = porFamilia.get(f.familyId) ?? [];
    l.push(f);
    porFamilia.set(f.familyId, l);
  }
  let bajaDureza = 0;
  let subeVolumen = 0;
  let subeEco = 0;
  let subeTss = 0;
  let totalFam = 0;
  const detalle: string[] = [];
  for (const [fam, rows] of porFamilia) {
    const niveles = [...new Set(rows.map((r) => r.levelN))].sort((a, b) => a - b);
    if (niveles.length < 3) continue;
    const mediaEn = (n: number, v: Vara) => {
      const vs = rows.filter((r) => r.levelN === n).map((r) => valor(r, v)).filter((x): x is number => x != null);
      return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
    };
    const lo = niveles[0]!;
    const hi = niveles[niveles.length - 1]!;
    const dLo = mediaEn(lo, "dureza");
    const dHi = mediaEn(hi, "dureza");
    const vLo = mediaEn(lo, "vol-nivel");
    const vHi = mediaEn(hi, "vol-nivel");
    const eLo = mediaEn(lo, "ECO");
    const eHi = mediaEn(hi, "ECO");
    const tLo = mediaEn(lo, "TSS");
    const tHi = mediaEn(hi, "TSS");
    totalFam++;
    if (dLo != null && dHi != null && dHi < dLo) bajaDureza++;
    if (vLo != null && vHi != null && vHi > vLo) subeVolumen++;
    if (eLo != null && eHi != null && eHi > eLo) subeEco++;
    if (tLo != null && tHi != null && tHi > tLo) subeTss++;
    if (dLo != null && dHi != null && detalle.length < 12 && dHi < dLo) {
      const r0 = rows[0]!;
      detalle.push(
        `  ${r0.disc}/${r0.zone}/${r0.obj} (fam ${fam.slice(0, 8)}, N${lo}→N${hi}): dureza ${dLo.toFixed(3)}→${dHi.toFixed(3)} · vol ${vLo?.toFixed(0) ?? "—"}→${vHi?.toFixed(0) ?? "—"} · TSS ${tLo?.toFixed(1) ?? "—"}→${tHi?.toFixed(1) ?? "—"}`,
      );
    }
  }
  console.log(`Familias con ≥3 niveles: ${totalFam}`);
  console.log(`  · la DUREZA media BAJA de N_min a N_max: ${bajaDureza} (${pct(bajaDureza, totalFam)})`);
  console.log(`  · el VOLUMEN medio SUBE: ${subeVolumen} (${pct(subeVolumen, totalFam)})`);
  console.log(`  · el ECO medio SUBE: ${subeEco} (${pct(subeEco, totalFam)})`);
  console.log(`  · el TSS medio SUBE: ${subeTss} (${pct(subeTss, totalFam)})`);
  detalle.forEach((d) => console.log(d));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
