/**
 * _dureza-ejeB-por-coordenada.ts — El eje B con MÁS población. Solo lectura.
 *
 * El eje B por `family_id` solo da 37 grupos (43 familias en total, y 114 de
 * los 502 bloques no tienen familia). Con la COORDENADA del código
 * (disciplina × zona × objetivo) la población sube a 49 — y es el agrupamiento
 * que el propio motor usa para localizar una celda. Se repite la medición ahí
 * para comprobar que la conclusión no vive de una muestra pequeña.
 */
import { cliente, spearmanVsOrden, media, f3, pct } from "./_dureza-datos";
import { measureHardness } from "@/lib/workouts/hardness";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import { zoneDistributionFromStructure, ECO_DISCIPLINE_FACTOR, ECO_ZONE_VALUE } from "@/lib/planning/zone-distribution";
import { ZONE_IF } from "@/lib/periodization/target-tss";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const W = 10;
const uno = (x: unknown) => (Array.isArray(x) ? x[0] : x) as Record<string, unknown> | undefined;

interface F {
  coord: string;
  levelN: number;
  dureza: number | null;
  vol: number | null;
  eco: number | null;
  tss: number | null;
}

async function main() {
  const supa = cliente();
  const filas: F[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa
      .from("workouts")
      .select(
        "id, structure, workout_blocks!inner(disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as unknown as Array<Record<string, unknown>>;
    for (const r of page) {
      const wb = uno(r.workout_blocks)!;
      const disc = (uno(wb.disciplines)?.code as string) ?? "?";
      const zone = (uno(wb.zones)?.code as string) ?? "?";
      const obj = (uno(wb.objectives)?.code as string) ?? "?";
      const s = (r.structure ?? null) as WorkoutStructure | null;
      let h: ReturnType<typeof measureHardness> | null = null;
      let lv: ReturnType<typeof measureLevelVolume> | null = null;
      try { h = measureHardness(s, { cellZone: zone }); } catch { h = null; }
      try { lv = measureLevelVolume(s, { cellZone: zone }); } catch { lv = null; }
      const d = zoneDistributionFromStructure(s, zone);
      const factor = ECO_DISCIPLINE_FACTOR[disc] ?? 1;
      let eco = 0;
      let tss = 0;
      let seg = 0;
      for (const [z, sec] of Object.entries(d.bySeconds)) {
        if (sec <= 0) continue;
        eco += (sec / 60) * (ECO_ZONE_VALUE[z] ?? 0) * factor;
        tss += (sec / 3600) * (ZONE_IF[z] ?? 0) ** 2 * 100;
        seg += sec;
      }
      filas.push({
        coord: `${disc}/${zone}/${obj}`,
        levelN: (uno(wb.athlete_levels)?.n as number) ?? 0,
        dureza: h?.measurable ? h.hardness : null,
        vol: lv?.measurable ? lv.workAmount : null,
        eco: seg > 0 ? eco : null,
        tss: seg > 0 ? tss : null,
      });
    }
    if (page.length < 1000) break;
  }

  const porCoord = new Map<string, F[]>();
  for (const f of filas) {
    const l = porCoord.get(f.coord) ?? [];
    l.push(f);
    porCoord.set(f.coord, l);
  }
  for (const min of [3, 2]) {
    const grupos = [...porCoord.values()].filter((r) => new Set(r.map((x) => x.levelN)).size >= min);
    console.log(`\n## EJE B por COORDENADA · ≥ ${min} niveles · población: ${grupos.length} coordenadas`);
    console.log(`| vara | ρ medio | n con ρ | ρ<0 |`);
    console.log(`|---|---|---|---|`);
    const varas: Array<[string, (f: F) => number | null]> = [
      ["dureza", (f) => f.dureza],
      ["ECO", (f) => f.eco],
      ["TSS", (f) => f.tss],
      ["volumen en zona", (f) => f.vol],
      [`dosis × forma (w=${W})`, (f) => (f.vol == null || f.dureza == null ? null : f.vol * (1 + W * f.dureza))],
    ];
    for (const [nombre, val] of varas) {
      const rhos: number[] = [];
      for (const g of grupos) {
        const niveles = [...new Set(g.map((x) => x.levelN))].sort((a, b) => a - b);
        const serie = niveles.map((n) => {
          const vs = g.filter((x) => x.levelN === n).map(val).filter((x): x is number => x != null);
          return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
        });
        if (serie.filter((x) => x != null).length < min) continue;
        const s = spearmanVsOrden(serie);
        if (Number.isFinite(s)) rhos.push(s);
      }
      console.log(`| ${nombre} | **${f3(media(rhos))}** | ${rhos.length}/${grupos.length} | ${rhos.filter((x) => x < 0).length} (${pct(rhos.filter((x) => x < 0).length, rhos.length)}) |`);
    }
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
