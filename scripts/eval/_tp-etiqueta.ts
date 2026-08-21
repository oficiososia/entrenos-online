/** SOLO LECTURA. Aísla el efecto de la ETIQUETA DE ROL sobre el parser. */
import { parseWorkoutDescription, normalizeNotation } from "@/lib/workouts/parser";

const ROLE_LABEL_PREFIX = /^[^:\d]{0,40}:\s*/;   // el de lib/ai/swim/paste-parse.ts

const CASOS = [
  `Calentamiento: 400 libre suave + 4x50 tecnica r=15"`,
  `Principal: 3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1`,
  `Vuelta a la calma: 200 suave`,
  `WU: 400 libre suave + 4x50 tecnica r=15"`,
  `Main set: 8x100Z3 c/1'45`,
  `Cool down: 200Z1`,
];

const p = (s: string) => {
  try { const r = parseWorkoutDescription(normalizeNotation(s).trim(), "natacion"); return r.status; }
  catch { return "EXCEPCIÓN"; }
};

console.log("línea".padEnd(52), "CON etiqueta".padEnd(14), "SIN etiqueta");
for (const c of CASOS) {
  const sin = c.replace(ROLE_LABEL_PREFIX, "");
  console.log(JSON.stringify(c).slice(0, 50).padEnd(52), p(c).padEnd(14), p(sin), "  →", JSON.stringify(sin).slice(0, 46));
}
