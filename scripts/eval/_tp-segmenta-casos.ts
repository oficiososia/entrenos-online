/** SOLO LECTURA. ¿El segmentador resuelve los dos casos que nos importan? */
import { classifySession, mergeRuns, ETIQUETA_ROL } from "@/lib/workouts/segmentar-sesion";
import { ROLE_LABEL_PREFIX } from "@/lib/ai/swim/paste-parse";

const CASOS: Array<[string, string, "natacion" | "ciclismo" | "carrera"]> = [
  [
    "CON etiquetas (3 líneas)",
    `Calentamiento: 400 libre suave + 4x50 tecnica r=15"
Principal: 3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1
Vuelta a la calma: 200 suave`,
    "natacion",
  ],
  [
    "CON etiquetas, ya sin ellas",
    `400 libre suave + 4x50 tecnica r=15"
3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1
200 suave`,
    "natacion",
  ],
  ["SIN etiquetas (suyo, una línea)", `3X 200/20"1Z1 4x50/10"Z2 3x 6x50/10" Z6 100Z1`, "natacion"],
  ["SIN etiquetas (suyo, carrera)", `15'Z1 5x3'Z5 8'Z1`, "carrera"],
];

for (const [nombre, texto, disc] of CASOS) {
  console.log("=".repeat(74));
  console.log(nombre);
  // Igual que hará el importador: quitar la etiqueta de cada línea antes de nada.
  const limpio = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(ROLE_LABEL_PREFIX, ""))
    .join(" ");
  console.log("  entrada al segmentador:", JSON.stringify(limpio.slice(0, 100)));
  const r = classifySession(limpio, disc);
  console.log(`  forma=${r.forma} nPrep=${r.nPrep} nAct=${r.nAct} nCool=${r.nCool}`);
  for (const t of mergeRuns(r)) {
    const etiqueta = t.role ? ETIQUETA_ROL[t.role] : "(sin papel)";
    console.log(`    ${etiqueta.padEnd(18)} ${JSON.stringify(t.text)}`);
  }
}
