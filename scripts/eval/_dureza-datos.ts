/**
 * _dureza-datos.ts — CARGA COMÚN, solo lectura. No escribe nada en ningún sitio.
 *
 * Trae el catálogo entero (workouts + su bloque + coordenada) paginado de 1.000
 * en 1.000 (PostgREST corta ahí y no avisa) y calcula, para cada entreno, las
 * TRES medidas que se comparan:
 *   · DUREZA   `measureHardness` — la de hoy, a volumen constante
 *   · ECO      Cejuela: minutos × valor_zona × factor_disciplina
 *   · TSS      zona-ponderado con `ZONE_IF` (Coggan): horas × IF² × 100
 * más `measureLevelVolume` (el eje ENTRE niveles que ya existe en el repo).
 */
import { createClient } from "@supabase/supabase-js";
import { measureHardness } from "@/lib/workouts/hardness";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import {
  zoneDistributionFromStructure,
  ECO_DISCIPLINE_FACTOR,
  ECO_ZONE_VALUE,
} from "@/lib/planning/zone-distribution";
import { ZONE_IF } from "@/lib/periodization/target-tss";
import type { WorkoutStructure } from "@/lib/workouts/structure";

export interface Fila {
  id: number;
  block_id: number;
  variation_index: number | null;
  description: string | null;
  structure: WorkoutStructure | null;
  hardnessDb: number | null;
  densityDb: number | null;
  continuityDb: number | null;
  zoneAmountDb: number | null;
  measureUnitDb: string | null;
  piecesDb: number | null;
  disc: string;
  zone: string;
  obj: string;
  levelN: number;
  familyId: string | null;
  hardnessSpan: number | null;
  estimatedTss: number | null;
  targetDurationSeconds: number | null;
  medible: boolean;
  densityReliable: boolean;
  unit: "s" | "m" | null;
  hardness: number | null;
  zoneSeconds: number | null;
  eco: number | null;
  ecoMetros: number | null;
  tss: number | null;
  levelVolumeWork: number | null;
  segundosEstructura: number;
  metrosEstructura: number;
  segSinZona: number;
}

export function cliente() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

/** TSS zona-ponderado de UNA sesión. */
export function tssDeSegundosPorZona(bySeconds: Record<string, number>): number | null {
  let tss = 0;
  let usados = 0;
  for (const [z, s] of Object.entries(bySeconds)) {
    const iF = ZONE_IF[z];
    if (iF == null || s <= 0) continue;
    tss += (s / 3600) * iF * iF * 100;
    usados += s;
  }
  return usados > 0 ? tss : null;
}

/** ECO con METROS en vez de segundos (variante mía, NO existe en el repo). */
export function ecoDeMetros(byMeters: Record<string, number>, disc: string): number | null {
  const factor = ECO_DISCIPLINE_FACTOR[disc] ?? 1;
  let eco = 0;
  let usados = 0;
  for (const [z, m] of Object.entries(byMeters)) {
    const v = ECO_ZONE_VALUE[z];
    if (v == null || m <= 0) continue;
    eco += (m / 100) * v * factor;
    usados += m;
  }
  return usados > 0 ? eco : null;
}

const uno = (x: unknown) => (Array.isArray(x) ? x[0] : x) as Record<string, unknown> | undefined;

export async function cargarCatalogo(): Promise<Fila[]> {
  const supa = cliente();
  const out: Fila[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supa
      .from("workouts")
      .select(
        "id, block_id, variation_index, description, structure, hardness, density, continuity, zone_amount, measure_unit, pieces, " +
          "workout_blocks!inner(level_id, family_id, hardness_span, estimated_tss, target_duration_seconds, " +
          "disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as unknown as Array<Record<string, unknown>>;
    for (const r of page) {
      const wb = uno(r.workout_blocks)!;
      const disc = (uno(wb.disciplines)?.code as string) ?? "?";
      const zone = (uno(wb.zones)?.code as string) ?? "?";
      const structure = (r.structure ?? null) as WorkoutStructure | null;

      let m: ReturnType<typeof measureHardness> | null = null;
      try {
        m = measureHardness(structure, { cellZone: zone });
      } catch {
        m = null;
      }
      let lv: ReturnType<typeof measureLevelVolume> | null = null;
      try {
        lv = measureLevelVolume(structure, { cellZone: zone });
      } catch {
        lv = null;
      }
      const dist = zoneDistributionFromStructure(structure, zone);
      const factor = ECO_DISCIPLINE_FACTOR[disc] ?? 1;
      let eco = 0;
      let ecoSeg = 0;
      for (const [z, s] of Object.entries(dist.bySeconds)) {
        const v = ECO_ZONE_VALUE[z];
        if (v == null || s <= 0) continue;
        eco += (s / 60) * v * factor;
        ecoSeg += s;
      }

      out.push({
        id: r.id as number,
        block_id: r.block_id as number,
        variation_index: (r.variation_index as number | null) ?? null,
        description: (r.description as string | null) ?? null,
        structure,
        hardnessDb: (r.hardness as number | null) ?? null,
        densityDb: (r.density as number | null) ?? null,
        continuityDb: (r.continuity as number | null) ?? null,
        zoneAmountDb: (r.zone_amount as number | null) ?? null,
        measureUnitDb: (r.measure_unit as string | null) ?? null,
        piecesDb: (r.pieces as number | null) ?? null,
        disc,
        zone,
        obj: (uno(wb.objectives)?.code as string) ?? "?",
        levelN: (uno(wb.athlete_levels)?.n as number) ?? 0,
        familyId: (wb.family_id as string | null) ?? null,
        hardnessSpan: (wb.hardness_span as number | null) ?? null,
        estimatedTss: (wb.estimated_tss as number | null) ?? null,
        targetDurationSeconds: (wb.target_duration_seconds as number | null) ?? null,
        medible: m?.measurable ?? false,
        densityReliable: m?.densityReliable ?? false,
        unit: m?.unit ?? null,
        hardness: m?.measurable ? m.hardness : null,
        zoneSeconds: m?.measurable ? m.zoneSeconds : null,
        eco: ecoSeg > 0 ? eco : null,
        ecoMetros: ecoDeMetros(dist.byMeters, disc),
        tss: tssDeSegundosPorZona(dist.bySeconds),
        levelVolumeWork: lv?.measurable ? lv.workAmount : null,
        segundosEstructura: dist.totalSeconds,
        metrosEstructura: dist.totalMeters,
        segSinZona: dist.bySeconds["unzoned"] ?? 0,
      });
    }
    if (page.length < PAGE) break;
  }
  return out;
}

/** Spearman de `values` frente al orden 1..n (el orden que dio ÉL). */
export function spearmanVsOrden(values: Array<number | null>): number {
  const pares = values
    .map((v, i) => ({ v, i }))
    .filter((p) => p.v != null && Number.isFinite(p.v as number)) as Array<{ v: number; i: number }>;
  const n = pares.length;
  if (n < 3) return NaN;
  const sorted = pares.map((p, k) => ({ v: p.v, k })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && sorted[j + 1]!.v === sorted[i]!.v) j++;
    const avg = (i + j) / 2 + 1;
    for (let t = i; t <= j; t++) ranks[sorted[t]!.k] = avg;
    i = j + 1;
  }
  const mx = (n + 1) / 2;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let k = 0; k < n; k++) {
    num += (k + 1 - mx) * (ranks[k]! - mx);
    dx += (k + 1 - mx) ** 2;
    dy += (ranks[k]! - mx) ** 2;
  }
  return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : NaN;
}

export function media(xs: number[]): number {
  const v = xs.filter((x) => Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
}
export function f3(n: number): string {
  return Number.isFinite(n) ? n.toFixed(4).replace(".", ",") : "—";
}
export function pct(a: number, b: number): string {
  return b > 0 ? `${((a / b) * 100).toFixed(1).replace(".", ",")}%` : "—";
}
