/** TEMPORAL/SOLO LECTURA — ¿la tabla "activación por zona del principal" es circular? */
import { loadAll, TYPE_TO_DISC } from "../../../historico-tp/extraccion/_script/csvlib.mjs";
import { classifySession, maxZone, mainZoneOf } from "../../../historico-tp/extraccion/_script/segmenta.mjs";

const filas = loadAll().filter((r) => TYPE_TO_DISC[r.workoutType] === "natacion" && r.description);
let n = 0, circ = 0, difiere = 0;
const casos = [];
for (const r of filas) {
  const res = classifySession(r.description, "natacion");
  if (!(res.forma === "completa" || res.forma === "ritual_activacion")) continue;
  const cal = res.islands.filter((_, i) => res.roles[i] === "preparation" || res.roles[i] === "activation").map((x) => x.text).join(" ");
  const main = res.islands.filter((_, i) => res.roles[i] === "main").map((x) => x.text).join(" ");
  if (!cal) continue;
  n++;
  const zTodo = mainZoneOf(res.text);              // como lo midió la doctrina: TODA la descripción
  const zMain = main ? mainZoneOf(main) : null;    // solo el principal
  const zCal = maxZone(cal);
  if (zTodo !== zMain) difiere++;
  // circular: la zona "del principal" sale en realidad del calentamiento
  if (zCal != null && zTodo === "Z" + zCal && (zMain == null || zMain !== zTodo)) { circ++; casos.push({ d: r.day, zTodo, zMain, zCal, cal: cal.slice(0, 60), main: main.slice(0, 50) }); }
}
console.log(`sesiones de natación con calentamiento: ${n}`);
console.log(`la zona cambia según se mida sobre TODA la descripción o solo sobre el principal: ${difiere} (${(100*difiere/n).toFixed(1)}%)`);
console.log(`CIRCULARES (la "zona del principal" la puso en realidad el propio calentamiento): ${circ} (${(100*circ/n).toFixed(1)}%)`);
casos.slice(0, 10).forEach((c) => console.log(`  ${c.d}  zTodo=${c.zTodo} zMain=${c.zMain} zCal=Z${c.zCal}  CAL: ${c.cal}  ||  MAIN: ${c.main}`));
