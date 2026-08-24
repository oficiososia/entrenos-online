/**
 * SOLO LECTURA. ¿QUÉ COME EL MOTOR? La semilla de `propagateFamily` es la
 * `structure` GUARDADA, no el texto. Aquí se compara una con otra en los 300.
 *
 * Importa porque el motor escala la estructura: si la guardada es más pobre que
 * el texto, el motor escala menos de lo que él escribió — y nadie avisa.
 */
import { cargarCorpus, recetaDe, recetaDeEstructura, OBJETIVO_CORTO } from "./_escalado-lectura";

const mmss = (s: number) => (s < 60 ? `${Math.round(s)}"` : `${Math.floor(s / 60)}'${s % 60 === 0 ? "" : String(Math.round(s % 60)).padStart(2, "0")}`);

let iguales = 0;
const malas: string[] = [];
for (const c of cargarCorpus()) {
  for (const p of c.peldanos) {
    const texto = recetaDe(p.description).dosis;
    const guardada = recetaDeEstructura(p.structure).dosis;
    if (Math.abs(texto - guardada) < 0.5) { iguales++; continue; }
    malas.push(
      `${(OBJETIVO_CORTO[c.objetivo] ?? c.objetivo).padEnd(18)} N${String(p.n).padStart(2)}.${String(p.variation_index).padEnd(2)} ` +
        `guardada ${mmss(guardada).padStart(6)} · texto ${mmss(texto).padStart(6)}   ${p.description}`,
    );
  }
}
console.log("=".repeat(100));
console.log("LA SEMILLA QUE COME EL MOTOR — `structure` guardada contra el texto re-parseado");
console.log("=".repeat(100));
console.log(`${iguales} de 300 coinciden · ${malas.length} NO (${((100 * malas.length) / 300).toFixed(0)}%)\n`);
for (const m of malas) console.log("  " + m);
