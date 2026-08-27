/**
 * _dureza-cobertura.ts — ¿SE PUEDE CALCULAR? Solo lectura.
 *
 * Cuenta, sobre las 3.419 filas del catálogo, cuántas tienen dureza / ECO / TSS
 * computables, por disciplina. Y mide el ensuciamiento conocido:
 * `densityReliable=false` persistido como hecho (no existe columna que lo diga).
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_dureza-cobertura.ts
 */
import { cargarCatalogo, pct, type Fila } from "./_dureza-datos";

function tabla(titulo: string, filas: string[][]) {
  console.log(`\n### ${titulo}`);
  const w = filas[0]!.map((_, c) => Math.max(...filas.map((f) => (f[c] ?? "").length)));
  filas.forEach((f, i) => {
    console.log("| " + f.map((c, j) => (c ?? "").padEnd(w[j]!)).join(" | ") + " |");
    if (i === 0) console.log("|" + w.map((x) => "-".repeat(x + 2)).join("|") + "|");
  });
}

async function main() {
  const filas = await cargarCatalogo();
  console.log(`# COBERTURA — población total: ${filas.length} workouts`);

  const discs = [...new Set(filas.map((f) => f.disc))].sort();
  const head = ["disciplina", "n", "dureza calc.", "dureza en BD", "ECO>0", "TSS>0", "unidad m", "unidad s", "dens. NO fiable"];
  const cuerpo: string[][] = [head];
  const cuenta = (sub: Fila[], nombre: string) => [
    nombre,
    String(sub.length),
    `${sub.filter((f) => f.hardness != null).length} (${pct(sub.filter((f) => f.hardness != null).length, sub.length)})`,
    `${sub.filter((f) => f.hardnessDb != null).length} (${pct(sub.filter((f) => f.hardnessDb != null).length, sub.length)})`,
    `${sub.filter((f) => f.eco != null).length} (${pct(sub.filter((f) => f.eco != null).length, sub.length)})`,
    `${sub.filter((f) => f.tss != null).length} (${pct(sub.filter((f) => f.tss != null).length, sub.length)})`,
    String(sub.filter((f) => f.unit === "m").length),
    String(sub.filter((f) => f.unit === "s").length),
    `${sub.filter((f) => f.medible && !f.densityReliable).length} (${pct(sub.filter((f) => f.medible && !f.densityReliable).length, sub.length)})`,
  ];
  for (const d of discs) cuerpo.push(cuenta(filas.filter((f) => f.disc === d), d));
  cuerpo.push(cuenta(filas, "TOTAL"));
  tabla("Cobertura por disciplina", cuerpo);

  // ── ECO: dónde muere ────────────────────────────────────────────────────
  const sinEco = filas.filter((f) => f.eco == null);
  const sinEcoConMetros = sinEco.filter((f) => f.metrosEstructura > 0);
  console.log(`\n### ECO no computable: ${sinEco.length}/${filas.length} (${pct(sinEco.length, filas.length)})`);
  console.log(`  · de esos, con METROS en la estructura y cero segundos: ${sinEcoConMetros.length}`);
  console.log(`  · sin estructura útil (ni segundos ni metros): ${sinEco.filter((f) => f.metrosEstructura === 0).length}`);
  const porDisc = new Map<string, number>();
  for (const f of sinEco) porDisc.set(f.disc, (porDisc.get(f.disc) ?? 0) + 1);
  console.log("  · por disciplina: " + [...porDisc].map(([d, n]) => `${d}=${n}`).join(", "));
  console.log(`  · variante ECO-en-metros recuperaría: ${sinEco.filter((f) => f.ecoMetros != null).length}`);

  // ── zona desconocida dentro del reparto ─────────────────────────────────
  const conUnzoned = filas.filter((f) => f.segSinZona > 0);
  console.log(`\n### Segundos SIN zona resoluble (ni propia ni de celda): ${conUnzoned.length} entrenos`);

  // ── workout_blocks.estimated_tss ────────────────────────────────────────
  const bloques = new Map<number, Fila>();
  for (const f of filas) if (!bloques.has(f.block_id)) bloques.set(f.block_id, f);
  const bs = [...bloques.values()];
  const conTss = bs.filter((b) => b.estimatedTss != null);
  const tssNoCero = bs.filter((b) => b.estimatedTss != null && b.estimatedTss !== 0);
  console.log(`\n### workout_blocks.estimated_tss — bloques distintos vistos: ${bs.length}`);
  console.log(`  · con valor no nulo: ${conTss.length} (${pct(conTss.length, bs.length)})`);
  console.log(`  · con valor distinto de 0: ${tssNoCero.length} (${pct(tssNoCero.length, bs.length)})`);
  const vals = [...new Set(conTss.map((b) => b.estimatedTss!))].sort((a, b) => a - b);
  console.log(`  · valores distintos (${vals.length}): ${vals.slice(0, 30).join(", ")}${vals.length > 30 ? " …" : ""}`);
  const conDur = bs.filter((b) => b.targetDurationSeconds != null && b.targetDurationSeconds > 0);
  console.log(`  · bloques con target_duration_seconds > 0: ${conDur.length} (${pct(conDur.length, bs.length)})`);

  // ── hardness_span ───────────────────────────────────────────────────────
  const conSpan = bs.filter((b) => b.hardnessSpan != null);
  console.log(`\n### workout_blocks.hardness_span — con valor: ${conSpan.length} (${pct(conSpan.length, bs.length)})`);
  console.log(`  · span <= 0,02 (celda PLANA): ${conSpan.filter((b) => Math.abs(b.hardnessSpan!) <= 0.02).length}`);
  console.log(`  · span NEGATIVO: ${conSpan.filter((b) => b.hardnessSpan! < 0).length}`);

  // ── dureza persistida vs recalculada ───────────────────────────────────
  const ambas = filas.filter((f) => f.hardnessDb != null && f.hardness != null);
  const dif = ambas.filter((f) => Math.abs(f.hardnessDb! - f.hardness!) > 0.005);
  console.log(`\n### workouts.hardness persistida vs recalculada HOY (cellZone aplicada)`);
  console.log(`  · comparables: ${ambas.length}; difieren > 0,005: ${dif.length} (${pct(dif.length, ambas.length)})`);
  const solaDb = filas.filter((f) => f.hardnessDb != null && f.hardness == null);
  const solaCalc = filas.filter((f) => f.hardnessDb == null && f.hardness != null);
  console.log(`  · persistida pero HOY no medible: ${solaDb.length}; medible hoy pero sin persistir: ${solaCalc.length}`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
