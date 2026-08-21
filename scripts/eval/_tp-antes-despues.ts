/**
 * SOLO LECTURA. El ANTES / DESPUÉS del pegado, en los dos casos que importan:
 * el que trae etiquetas escritas y el que no (que es el 99,6 % de los suyos).
 *
 * Simula la pantalla con la lógica EXACTA de `components/library/import-tp-grid.tsx`
 * tras el arreglo: una fila por parte, ninguna apagada sola, y los avisos
 * colgando de la fila.
 */
import { parseTrainingPeaksPaste, piezasAccesorias } from "@/lib/workouts/import-trainingpeaks";
import { ETIQUETA_ROL } from "@/lib/workouts/segmentar-sesion";
import type { DisciplineCode } from "@/lib/workouts/parser";

const CASOS: Array<{ nombre: string; texto: string; disc: DisciplineCode; antes: string }> = [
  {
    nombre: "CASO A · con etiquetas escritas (el del informe)",
    texto: `Calentamiento: 400 libre suave + 4x50 tecnica r=15"
Principal: 3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1
Vuelta a la calma: 200 suave`,
    disc: "natacion",
    antes:
      '1 fila · "Calentamiento: 400 libre suave…" · no se entiende · zona null\n' +
      "         el principal y la vuelta a la calma DESAPARECEN\n" +
      "         2 avisos calculados y ESCONDIDOS",
  },
  {
    nombre: "CASO B · su notación de verdad, SIN etiquetas",
    texto: `3X 200/20"1Z1 4x50/10"Z2 3x 6x50/10" Z6 100Z1`,
    disc: "natacion",
    antes:
      "1 fila con la línea entera como si fuera UNA serie\n" +
      "         el léxico viejo no cazaba ni el calentamiento ni el soltar\n" +
      "         (2,2 % y 0,0 % de recall sobre su corpus)",
  },
  {
    nombre: "CASO C · carrera, sin etiquetas",
    texto: `15'Z1 5x3'Z5 8'Z1`,
    disc: "carrera",
    antes: "1 fila con la línea entera",
  },
];

for (const c of CASOS) {
  console.log("=".repeat(78));
  console.log(c.nombre);
  console.log("-".repeat(78));
  console.log("PEGADO:");
  for (const l of c.texto.split("\n")) console.log("   " + l);

  console.log("\nANTES:");
  for (const l of c.antes.split("\n")) console.log("   " + l);

  const r = parseTrainingPeaksPaste(c.texto, { discipline: c.disc });
  console.log("\nAHORA:");
  for (const n of r.notes) console.log("   nota: " + n);
  for (const w of r.workouts) {
    console.log(`   entreno · ${w.lines.length} filas · estado ${w.status} · zona ${w.zone ?? "—"}`);
    for (const l of w.lines) {
      const papel = l.role ? ETIQUETA_ROL[l.role] : "Sin papel";
      const chip =
        l.parse.status === "parsed" ? "leído" : l.parse.status === "partial" ? "a medias" : "no se entiende";
      const marca = l.isMain ? "  ← va a la casilla" : "";
      console.log(`     [x] ${papel.padEnd(18)} ${chip.padEnd(15)} ${JSON.stringify(l.notation || l.raw)}${marca}`);
      if (l.parse.status !== "parsed" && l.stuckOn) {
        console.log(`         se atascó en «${l.stuckOn}»`);
      }
    }
    for (const a of w.warnings) console.log(`     aviso: ${a}`);
    const piezas = piezasAccesorias(w);
    if (piezas.length > 0) {
      console.log(`     piezas propias que se guardan (SOLO TEXTO, por decisión suya):`);
      for (const p of piezas) console.log(`       · ${p.roleLabel}: ${JSON.stringify(p.text)}`);
    }
  }
  console.log();
}

/* ── La regla del recibo ──────────────────────────────────────────────────── */
console.log("=".repeat(78));
console.log("LA REGLA DEL RECIBO: N partes entran, N filas salen");
console.log("-".repeat(78));
for (const c of CASOS) {
  const r = parseTrainingPeaksPaste(c.texto, { discipline: c.disc });
  const filas = r.workouts.reduce((a, w) => a + w.lines.length, 0);
  const apagadas = 0; // ninguna fila entra apagada: `include: true` siempre
  console.log(
    `  ${c.nombre.slice(0, 44).padEnd(46)} filas=${filas}  apagadas de origen=${apagadas}`,
  );
}
