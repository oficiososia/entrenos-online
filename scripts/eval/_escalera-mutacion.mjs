/**
 * PRUEBA POR MUTACIÓN: desactiva cada arreglo de la escalera, uno a uno, y
 * comprueba que el test que lo vigila CAE. Un test que no puede fallar no
 * prueba nada.
 *
 *   node scripts/eval/_escalera-mutacion.mjs
 *
 * Restaura el fichero siempre (incluso si algo revienta).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const ARCHIVO = "components/library/block-ladder-view.tsx";
const original = readFileSync(ARCHIVO, "utf8");

const MUTACIONES = [
  {
    nombre: "DURACIÓN: volver a sumar solo lo cronometrado (el bug de «1 min»)",
    de: "  if (hueco || total <= 0) return null;\n  return total;\n}\n\n/**\n * Distancia total",
    a: "  if (total <= 0) return null;\n  return total;\n}\n\n/**\n * Distancia total",
  },
  {
    nombre: "VOLUMEN: dejar de mirar los esfuerzos cronometrados",
    de: "  if (esfuerzosMedidos === 0 || hueco || total <= 0) return null;",
    a: "  if (esfuerzosMedidos === 0 || total <= 0) return null;",
  },
  {
    nombre: "NOTACIÓN: volver a pintar NUESTRO re-dibujado en vez de su texto",
    de: "  const suyo = (description ?? \"\").trim();\n  if (suyo) return suyo;\n  return structureToPlainText(structure, description);",
    a: "  return structureToPlainText(structure, description);",
  },
  {
    nombre: "COLUMNAS: pintarlas siempre, aunque ningún peldaño sepa la cifra",
    de: "  const showVolume = sorted.some((r) => knownTotalDistance(r.structure) != null);\n  const showDuration = sorted.some(\n    (r) => knownTotalDuration(r.structure) != null,\n  );",
    a: "  const showVolume = true;\n  const showDuration = true;",
  },
  {
    nombre: "AVISO: nombrar cuentas que no están en pantalla",
    de: "  if (showVolume) partes.push(\"su volumen\");\n  if (showDuration) partes.push(\"su duración\");",
    a: "  partes.push(\"su volumen\");\n  partes.push(\"su duración\");",
  },
];

let fallos = 0;
try {
  for (const m of MUTACIONES) {
    if (!original.includes(m.de)) {
      console.log(`\n[!] NO APLICADA (el ancla ya no existe): ${m.nombre}`);
      fallos++;
      continue;
    }
    writeFileSync(ARCHIVO, original.replace(m.de, m.a), "utf8");
    let cayo = false;
    let salida = "";
    try {
      salida = execSync(
        "npx vitest run components/library/block-ladder-view.test.tsx --reporter=basic",
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      );
    } catch (e) {
      cayo = true;
      salida = `${e.stdout ?? ""}${e.stderr ?? ""}`;
    }
    const resumen = (salida.match(/Tests\s+.*/) ?? ["(sin resumen)"])[0].trim();
    console.log(`\n${cayo ? "OK  — cae" : "MAL — NO cae"}: ${m.nombre}`);
    console.log(`      ${resumen}`);
    if (!cayo) fallos++;
  }
} finally {
  writeFileSync(ARCHIVO, original, "utf8");
  console.log(`\n${ARCHIVO} restaurado.`);
}

console.log(fallos === 0 ? "\nTodas las mutaciones se detectan." : `\n${fallos} mutación(es) NO se detectan.`);
process.exit(fallos === 0 ? 0 : 1);
