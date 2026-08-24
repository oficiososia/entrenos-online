/** LOS 45 POR LOS QUE EL PLAN NO PUEDE ELEGIR — ¿por qué no tienen dureza? SOLO LECTURA. */
import { readFileSync } from "node:fs";

const { workouts, blocks } = JSON.parse(
  readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8"),
) as { workouts: any[]; blocks: any[] };

const coord = new Map<number, string>();
for (const b of blocks) {
  coord.set(
    b.id,
    `${b.disciplines.code}·${b.zones.code}·${b.objectives.code}·N${b.athlete_levels.n}`,
  );
}

const sin = workouts.filter((w) => w.hardness == null);
console.log(`TOTAL entrenos: ${workouts.length}`);
console.log(`sin hardness  : ${sin.length}\n`);

// Reparto por estado de estructura
const porEstado = new Map<string, number>();
for (const w of sin) porEstado.set(w.structure_status, (porEstado.get(w.structure_status) ?? 0) + 1);
console.log("por structure_status:", [...porEstado].map(([k, v]) => `${k}=${v}`).join("  "));

const conStructure = sin.filter((w) => w.structure != null);
console.log(`de los ${sin.length}: con structure no-nula = ${conStructure.length}`);
console.log(
  `                     con metrics_computed_at = ${sin.filter((w) => w.metrics_computed_at).length}`,
);
console.log(
  `                     con variation_index (son peldaños de rejilla) = ${sin.filter((w) => w.variation_index != null).length}`,
);
console.log(`                     source: ${[...new Set(sin.map((w) => w.source ?? "—"))].join(", ")}`);
console.log();

// ¿Otras columnas de métrica también nulas?
for (const col of ["pieces", "density", "continuity", "longest_bout", "zone_amount", "recovery_amount", "measure_unit"]) {
  console.log(`  ${col.padEnd(18)} nulas en ${sin.filter((w) => (w as any)[col] == null).length}/${sin.length}`);
}
console.log();

const porCoord = new Map<string, any[]>();
for (const w of sin) {
  const c = coord.get(w.block_id) ?? `bloque ${w.block_id} SIN COORDENADA`;
  if (!porCoord.has(c)) porCoord.set(c, []);
  porCoord.get(c)!.push(w);
}
console.log(`coordenadas afectadas: ${porCoord.size}\n`);
for (const [c, ws] of [...porCoord].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`${c}  (${ws.length})`);
  for (const w of ws) {
    console.log(
      `   #${w.id} st=${w.structure_status} vi=${w.variation_index ?? "—"} struct=${w.structure ? "sí" : "NULL"} · ${String(w.description).replace(/\s+/g, " ").slice(0, 95)}`,
    );
  }
}
