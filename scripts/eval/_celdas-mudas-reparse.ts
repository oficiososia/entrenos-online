/**
 * ¿ES EL PARSER DE HOY, O ES LA ESTRUCTURA GUARDADA DE AYER?
 *
 * Las 5 celdas mudas del barrido del 2026-08-18 se caen porque `measureHardness`
 * no encuentra volumen en la zona de la celda. Pero `estructuraDePeldano` manda
 * la GUARDADA y solo reparsea si no hay ninguna válida — así que hay que saber
 * si el texto suyo se lee bien HOY y lo que estorba es una estructura vieja, o
 * si el parser sigue sin poder con esa forma.
 *
 * Reparsea el texto de cada peldaño de las celdas mudas y compara las dos
 * lecturas. Sin base de datos: los textos van escritos aquí, copiados tal cual.
 */
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure } from "@/lib/workouts/structure";

const CASOS: Array<{ texto: string; disciplina: DisciplineCode; zona: string; id: number }> = [
  // ── ciclismo · Z6 · desarrollo_habilidad (bloques 156 y 164) ──────────────
  { id: 759, texto: "8’ puerto progresivos PZ3 a PZ6", disciplina: "ciclismo", zona: "Z6" },
  { id: 1324, texto: "20’ puerto progresivos PZ3 a PZ6", disciplina: "ciclismo", zona: "Z6" },
  { id: 1314, texto: "2x(10’ progresivos PZ3 a PZ6)r’:bajada", disciplina: "ciclismo", zona: "Z6" },
  // ── natación · Z5 · desarrollo_habilidad (bloques 69, 70 y 72) ────────────
  { id: 365, texto: `9x300 R=100Z1 (95%RZ6)`, disciplina: "natacion", zona: "Z5" },
  { id: 443, texto: `9x300/100Z1 (95%RZ6)`, disciplina: "natacion", zona: "Z5" },
  { id: 584, texto: `4x50/15" + 12x200/100Z1. (95%RZ6)`, disciplina: "natacion", zona: "Z5" },
  { id: 393, texto: `8x50  r=15"; r=1’ + 5x300 95%RZ6 r=100Z1`, disciplina: "natacion", zona: "Z5" },
  { id: 575, texto: `4x50/15" + 8x(200Z5/100Z1 + 100Z5/100Z1). (95%RZ6)`, disciplina: "natacion", zona: "Z5" },
];

for (const c of CASOS) {
  const p = parseWorkoutDescription(c.texto, c.disciplina);
  const st = p.structure;
  console.log(`\n${"-".repeat(74)}`);
  console.log(`w${c.id} (${c.disciplina}·${c.zona})  «${c.texto}»`);
  console.log(`  válida: ${isValidStructure(st)}`);
  console.log(`  steps:  ${JSON.stringify((st as { steps?: unknown } | null)?.steps ?? null)}`);
  console.log(`  avisos: ${JSON.stringify(p.warnings ?? null)}`);
  if (isValidStructure(st)) {
    for (const z of [c.zona, "Z6"]) {
      const h = measureHardness(st, { targetZone: z });
      console.log(
        `  dureza en ${z}: ${h.measurable ? `unidad=${h.unit} zoneSeconds=${Math.round(h.zoneSeconds)} piezas=${h.pieces} cont=${h.shapeContinuity.toFixed(3)}` : "NO medible"}`,
      );
    }
  }
}
