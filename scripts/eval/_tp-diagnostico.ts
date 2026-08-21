/**
 * SOLO LECTURA. Reproduce el defecto de «Importar de TrainingPeaks» sobre el
 * caso exacto del informe y enseña, paso a paso, dónde se pierden las partes.
 * No escribe en base de datos ni llama a ningún modelo.
 */
import {
  parseTrainingPeaksPaste,
} from "@/lib/workouts/import-trainingpeaks";
import { parseWorkoutDescription, normalizeNotation } from "@/lib/workouts/parser";
import { measureLevelVolume } from "@/lib/workouts/level-volume";

const PEGADO = `Calentamiento: 400 libre suave + 4x50 tecnica r=15"
Principal: 3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1
Vuelta a la calma: 200 suave`;

const ACCESSORY_HINTS =
  /\b(calentamiento|calentar|calienta|warm[\s-]?up|\bwu\b|\bcal\b|vuelta\s+a\s+la\s+calma|enfriamiento|cool[\s-]?down|\bcd\b|soltar|aflojar|t[eé]cnica|drills?|educativos?|estiramientos?)\b/i;

console.log("=== PEGADO ===");
console.log(PEGADO);

console.log("\n=== LÍNEA A LÍNEA: qué ve el parser ===");
for (const [i, l] of PEGADO.split("\n").entries()) {
  const notation = normalizeNotation(l).trim();
  let st = "ERROR", rem = "";
  try {
    const p = parseWorkoutDescription(notation, "natacion");
    st = p.status;
    rem = p.unparsedRemainder ?? "";
    let work: number | null = null;
    if (p.structure) {
      try { const m = measureLevelVolume(p.structure, {}); work = m.measurable ? m.workAmount : null; } catch {}
    }
    console.log(`  L${i + 1} accesoria=${ACCESSORY_HINTS.test(l)} status=${st} work=${work} resto="${rem}"`);
  } catch (e) {
    console.log(`  L${i + 1} accesoria=${ACCESSORY_HINTS.test(l)} EXCEPCIÓN ${(e as Error).message}`);
  }
}

console.log("\n=== RESULTADO DE parseTrainingPeaksPaste ===");
const res = parseTrainingPeaksPaste(PEGADO, { discipline: "natacion" });
console.log("source:", res.source);
console.log("notes:", JSON.stringify(res.notes, null, 2));
console.log("skipped:", JSON.stringify(res.skipped, null, 2));
console.log("workouts:", res.workouts.length, "  <-- CUÁNTAS FILAS PINTA LA PANTALLA");
for (const w of res.workouts) {
  console.log("  ---");
  console.log("  status:", w.status, " zone:", w.zone);
  console.log("  notation (LO ÚNICO QUE SE PINTA):", JSON.stringify(w.notation));
  console.log("  lines (lo que SÍ está en memoria y NO se pinta):", w.lines.length);
  for (const l of w.lines) {
    console.log(`     · isMain=${l.isMain} status=${l.parse.status} work=${l.workAmount} raw=${JSON.stringify(l.raw)}`);
  }
  console.log("  warnings:", JSON.stringify(w.warnings, null, 2));
}

console.log("\n=== VARIANTE: la MISMA línea principal, SOLA ===");
const solo = parseTrainingPeaksPaste(`3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1`, { discipline: "natacion" });
console.log("workouts:", solo.workouts.length, "status:", solo.workouts[0]?.status, "zone:", solo.workouts[0]?.zone);
console.log("notation:", JSON.stringify(solo.workouts[0]?.notation));

console.log("\n=== VARIANTE: con líneas en blanco entre partes ===");
const conBlancos = parseTrainingPeaksPaste(PEGADO.split("\n").join("\n\n"), { discipline: "natacion" });
console.log("workouts:", conBlancos.workouts.length);
for (const w of conBlancos.workouts) console.log("  ", w.status, JSON.stringify(w.notation));

/* ========================================================================== */
/* SIMULACIÓN DE LA PANTALLA — la lógica exacta de components/library/         */
/* import-tp-grid.tsx, para ver qué llega al ojo y qué se queda dentro.        */
/* ========================================================================== */
console.log("\n=== LO QUE PINTA LA PANTALLA (simulado desde su propio código) ===");
{
  const ws = res.workouts;
  // :114  include arranca APAGADO si el entreno no se entiende
  const placements = ws.map((w, i) => ({ workout: w, include: w.status !== "unparsed" }));
  console.log(`filas en la lista: ${placements.length}`);
  for (const [i, p] of placements.entries()) {
    // :320  lo ÚNICO que se pinta de cada fila
    console.log(`  fila ${i + 1}: include=${p.include} chip="${p.workout.status === "unparsed" ? "no se entiende" : p.workout.status}" texto=${JSON.stringify(p.workout.notation)}`);
    console.log(`             líneas que trae dentro y NO se pintan: ${p.workout.lines.filter((l) => !l.isMain).length}`);
    for (const l of p.workout.lines.filter((l) => !l.isMain)) console.log(`               · ${JSON.stringify(l.raw)}`);
  }
  // :374  el bloque de avisos SOLO aparece si alguna fila está incluida
  const avisosVisibles = placements.some((p) => p.workout.warnings.length > 0 && p.include);
  console.log(`\n¿se ven los avisos? ${avisosVisibles ? "SÍ" : "NO"}`);
  if (!avisosVisibles) {
    console.log("avisos CALCULADOS y OCULTOS:");
    for (const p of placements) for (const w of p.workout.warnings) console.log(`  · ${w}`);
  }
  // :125  lo que viaja a la cuadrícula al pulsar «Autocompletar»
  const anchors = placements.filter((p) => p.include).map((p) => p.workout.notation);
  console.log(`\nlo que viajaría a la cuadrícula: ${anchors.length} anclas ${JSON.stringify(anchors)}`);
}
