/** SOLO LECTURA. ¿Qué señala el lector como "resto sin medir" en un parseo a medias? */
import { parseWorkoutDescription, normalizeNotation } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

const CASOS = [
  `400 libre suave + 4x50 tecnica r=15"`,
  `12x50/10" TCA 1- 25 DESC - 25 respirando alante`,
  `8x100Z3 c/1'45`,
];

for (const c of CASOS) {
  const r = parseWorkoutDescription(normalizeNotation(c), "natacion");
  const dist = r.structure ? summarizeWorkload(r.structure).total_distance_m : 0;
  console.log(JSON.stringify(c));
  console.log(`   status=${r.status}  distancia=${dist}  pasos=${r.structure?.steps.length ?? 0}`);
  console.log(`   resto=${JSON.stringify(r.unparsedRemainder ?? null)}`);
  console.log(`   ¿el resto es TODA la línea? ${(r.unparsedRemainder ?? "").trim() === normalizeNotation(c).trim()}`);
  console.log();
}
