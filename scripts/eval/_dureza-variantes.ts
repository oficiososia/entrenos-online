/**
 * _dureza-variantes.ts — ESCEPTICISMO SOBRE LA PROPIA MEDIDA. Solo lectura.
 *
 * La primera pasada dio ECO y TSS NEGATIVOS en el eje A. Antes de condenarlos
 * hay que descartar que el culpable sea el ARNÉS y no la medida:
 *
 *  a) `zoneDistributionFromStructure(s, cellZone)` da la ZONA DE LA CELDA a los
 *     DESCANSOS sin zona propia. Un `r=2'` de una celda Z6 puntúa como Z6. Eso
 *     no solo infla el ECO: lo INVIERTE, porque sus escaleras estrangulan el
 *     descanso — menos descanso ⇒ menos ECO.
 *  b) La natación va en METROS: sin ritmo no hay segundos. Se prueba también
 *     convirtiendo con un ritmo de referencia (PARÁMETRO QUE ÉL NO HA FIJADO).
 *
 * Variantes medidas, con la misma vara (Spearman contra su orden):
 *   V1 descanso hereda la zona de la celda        (lo que hace el repo hoy)
 *   V2 descanso sin zona → Z1                     (lectura fisiológica)
 *   V3 solo el TRABAJO en la zona de la celda     (ECO/TSS de la dosis)
 *   V4 = V2 pero con natación convertida a segundos con un ritmo de referencia
 *
 * Y dos comprobaciones de identidad: ¿ECO y TSS son la MISMA ordenación?
 * ¿y son la misma que "segundos totales"?
 */
import { cliente, spearmanVsOrden, media, f3, pct } from "./_dureza-datos";
import { measureHardness } from "@/lib/workouts/hardness";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import { ECO_ZONE_VALUE, ECO_DISCIPLINE_FACTOR } from "@/lib/planning/zone-distribution";
import { ZONE_IF } from "@/lib/periodization/target-tss";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/** Ritmo de referencia para convertir metros de nado a segundos. NO ES SUYO. */
const RITMO_NADO_S_POR_100 = 90;

interface Reparto {
  seg: Record<string, number>;
  segTrabajoZonaCelda: number;
  metros: Record<string, number>;
  segDescanso: number;
}

function repartir(s: WorkoutStructure | null, cellZone: string, ritmoNado: number | null): Reparto {
  const seg: Record<string, number> = {};
  const metros: Record<string, number> = {};
  let segTrabajoZonaCelda = 0;
  let segDescanso = 0;
  const visit = (steps: Step[] | undefined, mult: number) => {
    if (!steps) return;
    for (const st of steps) {
      if (st.type === "repeat") {
        visit(st.children, mult * (st.reps ?? 1));
        continue;
      }
      if (st.type !== "interval" && st.type !== "rest") continue;
      const propia = st.target?.zone ?? null;
      const esDescanso = st.type === "rest";
      const zona = propia ?? (esDescanso ? "Z1" : cellZone);
      let s2 = st.duration_s !== undefined ? st.duration_s * mult : 0;
      const m = st.distance_m !== undefined ? st.distance_m * mult : 0;
      if (m > 0) metros[zona] = (metros[zona] ?? 0) + m;
      if (m > 0 && s2 === 0 && ritmoNado != null) s2 = (m / 100) * ritmoNado;
      if (s2 > 0) {
        seg[zona] = (seg[zona] ?? 0) + s2;
        if (esDescanso) segDescanso += s2;
        else if (zona === cellZone) segTrabajoZonaCelda += s2;
      }
    }
  };
  visit(s?.steps, 1);
  return { seg, segTrabajoZonaCelda, metros, segDescanso };
}

/** V1: como el repo — TODO (descansos incluidos) hereda la zona de la celda. */
function repartirV1(s: WorkoutStructure | null, cellZone: string, ritmoNado: number | null): Record<string, number> {
  const seg: Record<string, number> = {};
  const visit = (steps: Step[] | undefined, mult: number) => {
    if (!steps) return;
    for (const st of steps) {
      if (st.type === "repeat") {
        visit(st.children, mult * (st.reps ?? 1));
        continue;
      }
      if (st.type !== "interval" && st.type !== "rest") continue;
      const zona = st.target?.zone ?? cellZone;
      let s2 = st.duration_s !== undefined ? st.duration_s * mult : 0;
      const m = st.distance_m !== undefined ? st.distance_m * mult : 0;
      if (m > 0 && s2 === 0 && ritmoNado != null) s2 = (m / 100) * ritmoNado;
      if (s2 > 0) seg[zona] = (seg[zona] ?? 0) + s2;
    }
  };
  visit(s?.steps, 1);
  return seg;
}

const eco = (seg: Record<string, number>, disc: string) => {
  const f = ECO_DISCIPLINE_FACTOR[disc] ?? 1;
  let t = 0;
  let u = 0;
  for (const [z, s] of Object.entries(seg)) {
    const v = ECO_ZONE_VALUE[z];
    if (v == null || s <= 0) continue;
    t += (s / 60) * v * f;
    u += s;
  }
  return u > 0 ? t : null;
};
const tss = (seg: Record<string, number>) => {
  let t = 0;
  let u = 0;
  for (const [z, s] of Object.entries(seg)) {
    const i = ZONE_IF[z];
    if (i == null || s <= 0) continue;
    t += (s / 3600) * i * i * 100;
    u += s;
  }
  return u > 0 ? t : null;
};

interface F {
  id: number;
  block_id: number;
  vi: number | null;
  disc: string;
  zone: string;
  obj: string;
  levelN: number;
  familyId: string | null;
  dureza: number | null;
  vol: number | null;
  segTot: number;
  m: Record<string, number | null>;
}

const uno = (x: unknown) => (Array.isArray(x) ? x[0] : x) as Record<string, unknown> | undefined;

const VARIANTES = [
  "ECO-V1", "ECO-V2", "ECO-V3", "ECO-V4",
  "TSS-V1", "TSS-V2", "TSS-V3", "TSS-V4",
  "dureza", "vol-nivel", "seg-totales",
] as const;
type V = (typeof VARIANTES)[number];

async function cargar(): Promise<F[]> {
  const supa = cliente();
  const out: F[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa
      .from("workouts")
      .select(
        "id, block_id, variation_index, structure, workout_blocks!inner(level_id, family_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as unknown as Array<Record<string, unknown>>;
    for (const r of page) {
      const wb = uno(r.workout_blocks)!;
      const disc = (uno(wb.disciplines)?.code as string) ?? "?";
      const zone = (uno(wb.zones)?.code as string) ?? "?";
      const s = (r.structure ?? null) as WorkoutStructure | null;
      const ritmo = disc === "natacion" ? RITMO_NADO_S_POR_100 : null;

      const v1sin = repartirV1(s, zone, null);
      const v2sin = repartir(s, zone, null);
      const v4 = repartir(s, zone, ritmo);
      const v1conRitmo = repartirV1(s, zone, ritmo);

      let hm: ReturnType<typeof measureHardness> | null = null;
      try { hm = measureHardness(s, { cellZone: zone }); } catch { hm = null; }
      let lv: ReturnType<typeof measureLevelVolume> | null = null;
      try { lv = measureLevelVolume(s, { cellZone: zone }); } catch { lv = null; }

      const segTot = Object.values(v1sin).reduce((a, b) => a + b, 0);
      const soloTrabajo = (n: number) => (n > 0 ? { [zone]: n } : {});

      out.push({
        id: r.id as number,
        block_id: r.block_id as number,
        vi: (r.variation_index as number | null) ?? null,
        disc,
        zone,
        obj: (uno(wb.objectives)?.code as string) ?? "?",
        levelN: (uno(wb.athlete_levels)?.n as number) ?? 0,
        familyId: (wb.family_id as string | null) ?? null,
        dureza: hm?.measurable ? hm.hardness : null,
        vol: lv?.measurable ? lv.workAmount : null,
        segTot,
        m: {
          "ECO-V1": eco(v1sin, disc),
          "ECO-V2": eco(v2sin.seg, disc),
          "ECO-V3": eco(soloTrabajo(v2sin.segTrabajoZonaCelda), disc),
          "ECO-V4": eco(v4.seg, disc),
          "TSS-V1": tss(v1sin),
          "TSS-V2": tss(v2sin.seg),
          "TSS-V3": tss(soloTrabajo(v2sin.segTrabajoZonaCelda)),
          "TSS-V4": tss(v4.seg),
          dureza: hm?.measurable ? hm.hardness : null,
          "vol-nivel": lv?.measurable ? lv.workAmount : null,
          "seg-totales": segTot > 0 ? segTot : null,
          "__v1ritmo": Object.values(v1conRitmo).reduce((a, b) => a + b, 0) || null,
        },
      });
    }
    if (page.length < 1000) break;
  }
  return out;
}

function tablaRho(titulo: string, series: Array<Array<number | null>>[], n: number) {
  void series;
  void n;
  console.log(titulo);
}

async function main() {
  const filas = await cargar();
  console.log(`# VARIANTES — catálogo ${filas.length} workouts (ritmo de nado de referencia: ${RITMO_NADO_S_POR_100} s/100 m — NO es un valor suyo)\n`);

  const cabecera = () => {
    console.log(`| vara | escaleras con ρ | ρ medio | ρ mediano | ρ<0 |`);
    console.log(`|---|---|---|---|---|`);
  };
  const linea = (nombre: string, rhos: number[], total: number) => {
    const ord = [...rhos].sort((a, b) => a - b);
    const med = ord.length ? (ord.length % 2 ? ord[(ord.length - 1) / 2]! : (ord[ord.length / 2 - 1]! + ord[ord.length / 2]!) / 2) : NaN;
    console.log(`| ${nombre} | ${rhos.length}/${total} | **${f3(media(rhos))}** | ${f3(med)} | ${rhos.filter((x) => x < 0).length} (${pct(rhos.filter((x) => x < 0).length, rhos.length)}) |`);
  };

  /* ── EJE A ── */
  const porBloque = new Map<number, F[]>();
  for (const f of filas) {
    if (f.vi == null) continue;
    const l = porBloque.get(f.block_id) ?? [];
    l.push(f);
    porBloque.set(f.block_id, l);
  }
  const escalerasA = [...porBloque.values()]
    .map((r) => [...r].sort((a, b) => a.vi! - b.vi! || a.id - b.id))
    .filter((r) => r.length >= 8);
  console.log(`## EJE A — dentro de un nivel (su orden = variation_index) · ${escalerasA.length} escaleras de ≥8 peldaños\n`);
  cabecera();
  for (const v of VARIANTES) {
    const rhos: number[] = [];
    for (const esc of escalerasA) {
      const vals = esc.map((r) => r.m[v] ?? null);
      if (vals.filter((x) => x != null).length < 8) continue;
      const s = spearmanVsOrden(vals);
      if (Number.isFinite(s)) rhos.push(s);
    }
    linea(v, rhos, escalerasA.length);
  }

  /* ── EJE B ── */
  const porFamilia = new Map<string, F[]>();
  for (const f of filas) {
    if (!f.familyId) continue;
    const l = porFamilia.get(f.familyId) ?? [];
    l.push(f);
    porFamilia.set(f.familyId, l);
  }
  const familias = [...porFamilia.values()].filter((r) => new Set(r.map((x) => x.levelN)).size >= 3);
  console.log(`\n## EJE B — cruzando niveles (su orden = N1<…<N10) · ${familias.length} familias de ≥3 niveles\n`);
  cabecera();
  for (const v of VARIANTES) {
    const rhos: number[] = [];
    for (const fam of familias) {
      const niveles = [...new Set(fam.map((x) => x.levelN))].sort((a, b) => a - b);
      const serie = niveles.map((n) => {
        const vs = fam.filter((x) => x.levelN === n).map((x) => x.m[v]).filter((x): x is number => x != null);
        return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
      });
      if (serie.filter((x) => x != null).length < 3) continue;
      const s = spearmanVsOrden(serie);
      if (Number.isFinite(s)) rhos.push(s);
    }
    linea(v, rhos, familias.length);
  }

  /* ── ¿ECO y TSS son la MISMA ordenación? ── */
  console.log(`\n## ¿SON MEDIDAS DISTINTAS? — coincidencia de ORDEN dentro de cada escalera (eje A, ≥8 peldaños)`);
  const rankIgual = (a: Array<number | null>, b: Array<number | null>) => {
    const pares = a.map((x, i) => [x, b[i]] as const).filter(([x, y]) => x != null && y != null) as Array<readonly [number, number]>;
    if (pares.length < 3) return null;
    const rk = (xs: number[]) => xs.map((x) => xs.filter((y) => y < x).length);
    const ra = rk(pares.map((p) => p[0]));
    const rb = rk(pares.map((p) => p[1]));
    return ra.every((x, i) => x === rb[i]);
  };
  for (const [x, y] of [["ECO-V2", "TSS-V2"], ["ECO-V2", "seg-totales"], ["TSS-V2", "seg-totales"], ["ECO-V3", "vol-nivel"]] as const) {
    let ok = 0;
    let tot = 0;
    for (const esc of escalerasA) {
      const r = rankIgual(esc.map((f) => f.m[x] ?? null), esc.map((f) => f.m[y] ?? null));
      if (r == null) continue;
      tot++;
      if (r) ok++;
    }
    console.log(`  ${x} vs ${y}: mismo orden en ${ok}/${tot} escaleras (${pct(ok, tot)})`);
  }

  /* ── el hecho crudo, por COORDENADA (disc/zona/objetivo), no por familia ── */
  console.log(`\n## EL HECHO CRUDO por COORDENADA (disciplina × zona × objetivo)`);
  const porCoord = new Map<string, F[]>();
  for (const f of filas) {
    const k = `${f.disc}/${f.zone}/${f.obj}`;
    const l = porCoord.get(k) ?? [];
    l.push(f);
    porCoord.set(k, l);
  }
  let bajaD = 0;
  let subeV = 0;
  let tot = 0;
  const invertidasPerfectas: string[] = [];
  for (const [k, rows] of porCoord) {
    const niveles = [...new Set(rows.map((r) => r.levelN))].sort((a, b) => a - b);
    if (niveles.length < 2) continue;
    tot++;
    const mm = (n: number, campo: "dureza" | "vol") => {
      const vs = rows.filter((r) => r.levelN === n).map((r) => r[campo]).filter((x): x is number => x != null);
      return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
    };
    const lo = niveles[0]!;
    const hi = niveles[niveles.length - 1]!;
    const dLo = mm(lo, "dureza");
    const dHi = mm(hi, "dureza");
    const vLo = mm(lo, "vol");
    const vHi = mm(hi, "vol");
    if (dLo != null && dHi != null && dHi < dLo) bajaD++;
    if (vLo != null && vHi != null && vHi > vLo) subeV++;
    const serieD = niveles.map((n) => mm(n, "dureza"));
    const rho = spearmanVsOrden(serieD);
    if (Number.isFinite(rho) && rho <= -0.999) invertidasPerfectas.push(`${k} (ρ=${f3(rho)}, ${niveles.length} niveles)`);
  }
  console.log(`  Coordenadas con ≥2 niveles: ${tot}`);
  console.log(`  · la dureza media BAJA de N_min a N_max: ${bajaD} (${pct(bajaD, tot)})`);
  console.log(`  · el volumen medio SUBE: ${subeV} (${pct(subeV, tot)})`);
  console.log(`  · coordenadas con dureza PERFECTAMENTE invertida (ρ = −1,00): ${invertidasPerfectas.length}`);
  invertidasPerfectas.slice(0, 8).forEach((x) => console.log(`      ${x}`));
}
void tablaRho;
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
