/** SOLO LECTURA. Volumen real de las tres partes del caso, según el propio motor. */
import { parseWorkoutDescription, normalizeNotation } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { measureLevelVolume } from "@/lib/workouts/level-volume";

const PARTES = [
  ["calentamiento", `400 libre suave + 4x50 tecnica r=15"`],
  ["principal",     `3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1`],
  ["vuelta",        `200 suave`],
] as const;

let totalDist = 0;
for (const [nombre, txt] of PARTES) {
  const r = parseWorkoutDescription(normalizeNotation(txt), "natacion");
  if (!r.structure) { console.log(nombre.padEnd(15), r.status, "sin estructura"); continue; }
  const w = summarizeWorkload(r.structure);
  let lv = "—";
  try { const m = measureLevelVolume(r.structure, {}); lv = m.measurable ? String(m.workAmount) : "no medible"; } catch {}
  totalDist += w.total_distance_m ?? 0;
  console.log(nombre.padEnd(15), r.status.padEnd(9), "distancia_total:", String(w.total_distance_m).padEnd(6), "workAmount:", lv);
}
console.log("\nsuma de distancia_total de las 3 partes:", totalDist);
