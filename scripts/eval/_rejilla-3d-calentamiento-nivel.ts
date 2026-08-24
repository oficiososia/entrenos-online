/**
 * ¿CÓMO ADAPTA EL NIVEL EL CALENTAMIENTO? La cuenta entera, N1..N10, en las tres
 * disciplinas. Pura: sin base de datos y sin LLM.
 *
 * Reproduce EXACTAMENTE la línea de la ruta viva
 * (`lib/library/warmup-proposal-for-block.ts`):
 *
 *   objetivoConNivel = round( clamp( banda.objetivo × factorNivelCalentamiento(n),
 *                                    banda.min, banda.max ) )
 *
 * El interés no es el factor —que es una recta— sino el CLAMP: la banda es suya
 * y el nivel no la puede romper, así que el recorrido REAL por nivel puede ser
 * bastante más corto que el nominal del factor. Eso es lo que se mide aquí.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json scripts/eval/_rejilla-3d-calentamiento-nivel.ts
 */

import {
  SWIM_WARMUP_SCALING,
  bandaPorZonaBiciCarrera,
  factorNivelCalentamiento,
} from "@/lib/library/warmup-doctrine";

interface Banda {
  etiqueta: string;
  unidad: string;
  min: number;
  objetivo: number;
  max: number;
  procedencia: string;
}

const BANDAS: Banda[] = [];

const nado = SWIM_WARMUP_SCALING.bandaAbsoluta!;
BANDAS.push({
  etiqueta: "natación (cualquier zona)",
  unidad: "m",
  ...nado,
  procedencia: "`SWIM_WARMUP_SCALING.bandaAbsoluta` — su práctica medida, 82 calentamientos",
});

for (const z of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
  const b = bandaPorZonaBiciCarrera(z);
  if (!b) continue;
  BANDAS.push({
    etiqueta: `bici/carrera · principal en ${z}`,
    unidad: "s",
    min: b.min,
    objetivo: b.objetivo,
    max: b.max,
    procedencia: b.procedencia.slice(0, 80),
  });
}

console.log(`factorNivelCalentamiento(n) = 0,8 + ((n-1)/9)·0,3  →  N1 = ${factorNivelCalentamiento(1).toFixed(3)} · N10 = ${factorNivelCalentamiento(10).toFixed(3)} (nominal +37,5%)\n`);

for (const b of BANDAS) {
  const fila: string[] = [];
  const crudos: number[] = [];
  const servidos: number[] = [];
  for (let n = 1; n <= 10; n++) {
    const crudo = b.objetivo * factorNivelCalentamiento(n);
    const servido = Math.round(Math.min(Math.max(crudo, b.min), b.max));
    crudos.push(crudo);
    servidos.push(servido);
    fila.push(`N${n}:${servido}${crudo < b.min - 0.5 || crudo > b.max + 0.5 ? "*" : ""}`);
  }
  const recorridoNominal = crudos[9]! / crudos[0]! - 1;
  const recorridoReal = servidos[9]! / servidos[0]! - 1;
  const recortados = servidos.filter((s, i) => Math.abs(s - crudos[i]!) > 0.5).length;
  const escalones = new Set(servidos).size;
  console.log(`── ${b.etiqueta}  (banda ${b.min}-${b.objetivo}-${b.max} ${b.unidad})`);
  console.log(`   ${fila.join("  ")}`);
  console.log(
    `   recorrido NOMINAL del factor +${(recorridoNominal * 100).toFixed(1)}% → recorrido REAL servido ` +
      `+${(recorridoReal * 100).toFixed(1)}% · niveles recortados por la banda: ${recortados}/10 (*) · ` +
      `valores distintos: ${escalones}/10`,
  );
  console.log(`   procedencia: ${b.procedencia}\n`);
}
