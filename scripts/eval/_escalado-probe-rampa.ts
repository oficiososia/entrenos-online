/** SOLO LECTURA. Sonda: qué le hace el motor de hoy a una rampa continua sin repeticiones. */
import { cargarCorpus, escaleraDe } from "./_escalado-lectura";
import { defaultScalingRule } from "@/lib/library/default-scaling-rule";
import { resolveWithRule } from "@/lib/library/block-resolver";
import type { Json } from "@/lib/database.types";

const celdas = cargarCorpus();
const dma = celdas.find((c) => c.objetivo === "desarrollo_habilidad")!;
const regla = defaultScalingRule("Z6", null, null, 10);
console.log("regla:", JSON.stringify(regla));

for (const k of [7, 6]) {
  const esc = escaleraDe(dma, k);
  const n10 = esc[9]!;
  console.log("\n" + "=".repeat(90));
  console.log(`peldaño .${k} · N10: ${n10.description}`);
  console.log("  semilla:", JSON.stringify(n10.structure));
  for (const n of [10, 6, 1]) {
    const r = resolveWithRule(n10.structure as Json, n, 1, regla);
    console.log(`  N${n}: computed_value=${r.computed_value} duration_seconds=${r.duration_seconds} →`, JSON.stringify(r.structure));
  }
}
