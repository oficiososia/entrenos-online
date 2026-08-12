/**
 * LECTURA, NO ESCRITURA. Script temporal para el encargo de comprobación de
 * calentamientos compuestos (topic_key calentamientos/bloque-con-series-dentro).
 *
 * Pasa el texto REAL del entrenador (sesión 23-12-2025, 4 series de
 * calentamiento) por el parser general del repo (`lib/workouts/parser.ts`) y
 * vuelca el JSON resultante para ver si el modelo Step[] ya sabe representar
 * un calentamiento compuesto por varias series.
 */
import { parseWorkoutDescription, normalizeNotation } from "@/lib/workouts/parser"

const text =
  '4x150/10" 50Z1-25 DESC-50Z1-25ESP / 800/20" AL PA Z1 / 2x200 5CLPROG-5CLZ1 / 4x50 PROG 1-4'

console.log("=== texto original ===")
console.log(text)
console.log("\n=== tras normalizeNotation ===")
console.log(normalizeNotation(text))

const result = parseWorkoutDescription(text, "natacion")

console.log("\n=== resultado parseWorkoutDescription(text, 'natacion') ===")
console.log("ok:", result.ok)
console.log("status:", result.status)
console.log("warnings:", JSON.stringify(result.warnings, null, 2))
console.log("unparsedRemainder:", JSON.stringify(result.unparsedRemainder))
console.log("executionNotes:", JSON.stringify(result.executionNotes))
console.log("\nstructure (JSON completo):")
console.log(JSON.stringify(result.structure, null, 2))

console.log("\n=== nº de steps de primer nivel ===")
console.log(result.structure?.steps.length ?? "N/A (structure null)")

// Tambien probamos cada serie POR SEPARADO, tal y como las catalogo el
// entrenador en piezas individuales (piece_kind preparation/activation), para
// contrastar contra el resultado del texto completo pegado con "/".
const seriesSueltas = [
  '4x150/10" 50Z1-25 DESC-50Z1-25ESP',
  '800/20" AL PA Z1',
  '2x200 5CLPROG-5CLZ1',
  '4x50 PROG 1-4',
]

console.log("\n\n=== Contraste: cada serie parseada POR SEPARADO ===")
for (const s of seriesSueltas) {
  const r = parseWorkoutDescription(s, "natacion")
  console.log(`\n--- "${s}" ---`)
  console.log("status:", r.status, "| warnings:", JSON.stringify(r.warnings))
  console.log("structure:", JSON.stringify(r.structure))
}
