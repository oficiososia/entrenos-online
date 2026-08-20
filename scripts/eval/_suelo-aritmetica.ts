/**
 * ¿DE DÓNDE SALEN LOS 8 MINUTOS? — traza pura, sin BD, sin IA.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_suelo-aritmetica.ts
 *
 * Su queja del 2026-08-20, literal:
 *   *"Esa carrera para un N1 no sé si está muy bien: si te fijas va a calentar
 *   solo ocho minutos para un entreno de 10 de dos minutos. Me parece poco
 *   calentamiento."*
 *
 * ── EL VEREDICTO DE ESTE SCRIPT ─────────────────────────────────────────────
 * Los 8 minutos EXISTÍAN, pero **no venían de donde se suponía**. La hipótesis
 * que circulaba era «el factor de nivel arrastra la banda por debajo de su
 * propio suelo: 600 × 0,80 = 480». Es falsa: `objetivoConNivel` YA acotaba a
 * `[min, max]` y en N1 devolvía 600 s = 10' clavados. Quien cruzaba el suelo era
 * el factor de **VARIANTE** (la corta, ×0,75), y el suelo que lo frenaba estaba
 * puesto en 480 s = 8'. Que el resultado coincida con `600 × 0,80` es
 * casualidad aritmética: 480 es el suelo, no el producto.
 *
 * Este script recorre la cadena escalón a escalón —ANTES y HOY— para que se vea
 * en cuál aparece el número, en vez de deducirlo.
 */
import {
  BIKE_RUN_WARMUP_SCALING,
  bandaPorZonaBiciCarrera,
  factorNivelCalentamiento,
  factoresDeVariante,
  objetivoConNivel,
  TAMANOS_DE_VARIANTE,
} from "@/lib/library/warmup-doctrine";
import { variantesDeCalentamiento } from "@/lib/library/warmup-variants";

const min = (s: number) => `${(s / 60).toFixed(1)}'`;

/** La calibración ANTERIOR al 2026-08-20, reconstruida SOLO para trazar. */
const ANTES = { min: 600, objetivo: 750, max: 900, suelo: 480 };

function cadena(
  etiqueta: string,
  banda: { min: number; objetivo: number; max: number },
  suelo: number,
  nivel: number,
) {
  const f = factorNivelCalentamiento(nivel);
  const conNivel = objetivoConNivel(banda, nivel)!;
  console.log(
    `  ${etiqueta}  banda [${banda.min}, ${banda.objetivo}, ${banda.max}] · suelo duro ${suelo} s (${min(suelo)})`,
  );
  console.log(
    `     1) objetivo ${banda.objetivo} → ×${f.toFixed(3)} (N${nivel}) = ${Math.round(banda.objetivo * f)} ` +
      `→ acotado a la banda = ${conNivel} s (${min(conNivel)})`,
  );
  const { factores } = factoresDeVariante("carrera");
  for (const t of TAMANOS_DE_VARIANTE) {
    const crudo = Math.round(conNivel * factores[t]);
    const tras = crudo < suelo ? suelo : crudo;
    console.log(
      `     2) ×${factores[t]} (${t.padEnd(6)}) = ${String(crudo).padStart(4)} s (${min(crudo).padStart(5)})` +
        (tras !== crudo ? `  →  SUBIDO al suelo: ${tras} s (${min(tras)})  ⟵ aquí estaban sus 8 minutos` : ""),
    );
  }
}

console.log("=== LA CADENA, ESCALÓN A ESCALÓN (carrera Z4, N1, principal 10x2' = 1.200 s) ===\n");
cadena("ANTES (hasta 2026-08-19)", ANTES, ANTES.suelo, 1);
console.log("");
const z4 = bandaPorZonaBiciCarrera("Z4")!;
cadena("HOY   (su calibración)  ", z4, z4.suelo, 1);

console.log("\n=== LA HIPÓTESIS QUE SE DABA POR BUENA, CONTRASTADA ===");
console.log(
  `  «600 × 0,80 = 480» daría ${Math.round(ANTES.min * 0.8)} s, y el suelo de entonces valía ${ANTES.suelo} s.`,
);
console.log(
  `  Coinciden, pero por caminos distintos: el objetivo con nivel NO bajaba de ${ANTES.min} s ` +
    `(${min(ANTES.min)}) porque ya estaba acotado. Los 480 s son el SUELO, no el producto.`,
);

console.log("\n=== LAS TRES VARIANTES DE CARRERA POR NIVEL, ANTES Y HOY ===");
const suyos = factoresDeVariante("carrera");
console.log(`  SU PRÁCTICA MEDIDA (n=54): 900 / 1200 / 1380 s  —  ${suyos.procedencia.slice(0, 80)}…\n`);
for (const nivel of [1, 3, 5, 8, 10]) {
  const f = factorNivelCalentamiento(nivel);
  const conNivelAntes = Math.round(Math.min(Math.max(ANTES.objetivo * f, ANTES.min), ANTES.max));
  const antes = TAMANOS_DE_VARIANTE.map((t) => {
    const c = Math.round(conNivelAntes * suyos.factores[t]);
    return Math.max(c, ANTES.suelo);
  });
  const hoy = variantesDeCalentamiento(
    { disciplineCode: "carrera", mainZone: "Z4" },
    { mainAmount: 1200, levelN: nivel },
  ).variantes.map((x) => x.objetivo);
  console.log(
    `  N${String(nivel).padEnd(2)} ANTES ${antes.map((x) => String(x).padStart(4)).join(" / ")} s   ` +
      `HOY ${hoy.map((x) => String(x).padStart(4)).join(" / ")} s   (${hoy.map((x) => min(x)).join(" / ")})`,
  );
}

console.log("\n=== EL SUELO POR ZONA (lo que antes era UN SOLO número para las tres) ===");
for (const z of ["Z1", "Z2", "Z3", "Z4", "Z6", "Z8"]) {
  const b = bandaPorZonaBiciCarrera(z)!;
  console.log(
    `  ${z}  banda [${b.min}, ${b.max}] · suelo ${b.suelo} s (${min(b.suelo)})` +
      (b.suelo === 480 ? "  ← heredado, NO suyo: contradice su propio min 0" : ""),
  );
}
console.log(
  `  sin zona (ratio de respaldo)  suelo ${BIKE_RUN_WARMUP_SCALING.minAbsolute} s ` +
    `(${min(BIKE_RUN_WARMUP_SCALING.minAbsolute)}) · techo ${BIKE_RUN_WARMUP_SCALING.maxAbsolute} s ` +
    `(${min(BIKE_RUN_WARMUP_SCALING.maxAbsolute)})`,
);
