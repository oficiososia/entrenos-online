/**
 * _dureza-sonda-eco-nado.ts — La trampa del ECO en natación. Solo lectura.
 *
 * 306 entrenos de nado dan ECO > 0 pese a estar medidos en METROS. ¿De dónde
 * salen esos segundos? Si son los DESCANSOS (`r=30"`), el ECO de esos entrenos
 * está midiendo el descanso y ninguno de los metros nadados.
 * Además: censo directo de `workout_blocks.estimated_tss` sobre las 502 filas.
 */
import { cargarCatalogo, cliente, pct } from "./_dureza-datos";
import type { Step } from "@/lib/workouts/structure";

function segundosPorTipo(steps: Step[] | undefined, mult: number, acc: Record<string, number>) {
  if (!steps) return;
  for (const s of steps) {
    if (s.type === "repeat") {
      segundosPorTipo(s.children, mult * (s.reps ?? 1), acc);
      continue;
    }
    if (s.type === "interval" || s.type === "rest") {
      const seg = s.duration_s !== undefined ? s.duration_s * mult : 0;
      const met = s.distance_m !== undefined ? s.distance_m * mult : 0;
      if (seg > 0) acc[s.type] = (acc[s.type] ?? 0) + seg;
      if (met > 0) acc[`${s.type}_m`] = (acc[`${s.type}_m`] ?? 0) + met;
    }
  }
}

async function main() {
  const supa = cliente();

  // ── censo DIRECTO de estimated_tss sobre las 502 filas de workout_blocks ──
  let total = 0;
  let conTss = 0;
  let conTssNoCero = 0;
  let conDur = 0;
  let conVolMetros = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa
      .from("workout_blocks")
      .select("id, estimated_tss, target_duration_seconds, target_volume_meters")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    for (const b of page as Array<Record<string, unknown>>) {
      total++;
      if (b.estimated_tss != null) conTss++;
      if (b.estimated_tss != null && b.estimated_tss !== 0) conTssNoCero++;
      if (typeof b.target_duration_seconds === "number" && b.target_duration_seconds > 0) conDur++;
      if (typeof b.target_volume_meters === "number" && b.target_volume_meters > 0) conVolMetros++;
    }
    if (page.length < 1000) break;
  }
  console.log(`# workout_blocks — filas leídas (paginado): ${total}`);
  console.log(`  · estimated_tss NO NULO: ${conTss} (${pct(conTss, total)})`);
  console.log(`  · estimated_tss distinto de 0: ${conTssNoCero}`);
  console.log(`  · target_duration_seconds > 0: ${conDur} (${pct(conDur, total)})`);
  console.log(`  · target_volume_meters > 0: ${conVolMetros} (${pct(conVolMetros, total)})`);

  // ── workout_assignments.planned_tss ──────────────────────────────────────
  let ta = 0;
  let taTss = 0;
  let taTssNoCero = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa
      .from("workout_assignments")
      .select("id, planned_tss")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    for (const a of page as Array<Record<string, unknown>>) {
      ta++;
      if (a.planned_tss != null) taTss++;
      if (a.planned_tss != null && a.planned_tss !== 0) taTssNoCero++;
    }
    if (page.length < 1000) break;
  }
  console.log(`\n# workout_assignments — filas: ${ta}`);
  console.log(`  · planned_tss NO NULO: ${taTss} (${pct(taTss, ta)}) · distinto de 0: ${taTssNoCero}`);

  // ── la trampa del nado ───────────────────────────────────────────────────
  const filas = await cargarCatalogo();
  const nado = filas.filter((f) => f.disc === "natacion");
  const nadoConEco = nado.filter((f) => f.eco != null);
  console.log(`\n# NATACIÓN: ${nado.length} entrenos, ${nadoConEco.length} con ECO > 0`);

  let soloDescanso = 0;
  let mixto = 0;
  const muestras: string[] = [];
  for (const f of nadoConEco) {
    const acc: Record<string, number> = {};
    segundosPorTipo(f.structure?.steps, 1, acc);
    const segTrabajo = acc["interval"] ?? 0;
    const segDescanso = acc["rest"] ?? 0;
    if (segTrabajo === 0 && segDescanso > 0) {
      soloDescanso++;
      if (muestras.length < 6) {
        muestras.push(
          `  #${f.id} ${f.zone} | ECO=${f.eco!.toFixed(1)} de ${segDescanso}s de DESCANSO y 0s de trabajo; metros nadados: ${f.metrosEstructura} | ${(f.description ?? "").slice(0, 70)}`,
        );
      }
    } else mixto++;
  }
  console.log(`  · ECO calculado SOLO con segundos de DESCANSO (0 s de trabajo): ${soloDescanso}`);
  console.log(`  · con algún segundo de trabajo: ${mixto}`);
  muestras.forEach((m) => console.log(m));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
