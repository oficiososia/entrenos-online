/**
 * SU LEY DE BAJAR DE NIVEL, MEDIDA. SOLO LECTURA — ni un INSERT, ni un UPDATE,
 * ni una llamada a ningún modelo.
 *
 * ── El encargo, en sus palabras ─────────────────────────────────────────────
 * *«Una cosa que tienes que ir aprendiendo con todos estos entrenos es cómo
 * hace las progresiones, pero sobre todo cómo baja de nivel los entrenos, para
 * que el motor que lo hace replique cómo actúa él.»*
 *
 * Y, del mismo día: *«las progresiones por zonas y habilidades serán
 * diferentes»* — por eso aquí NO se destila una ley, se destilan TRES y se
 * enseña en qué se parecen y en qué no.
 *
 * ── Sobre qué población ─────────────────────────────────────────────────────
 * Las TRES celdas completas de `ciclismo · Z6` que él etiquetó a mano en el
 * título del export de TrainingPeaks (nivel + peldaño): `desarrollo_activar`,
 * `desarrollo_habilidad` y `mantenimiento`. 10 niveles × 10 peldaños cada una =
 * **300 entrenos suyos**, y **270 escalones** (27 escaleras × 9 pasos).
 *
 * NO se generaliza a otras zonas ni a otras disciplinas: son tres celdas de una
 * zona de una disciplina. Todo lo que aquí se llame «su ley» es su ley EN Z6 DE
 * BICI, y así hay que leerlo.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_escalado-ley.ts
 */
import {
  cargarCorpus,
  clasificarPaso,
  cuentasDe,
  descansosDe,
  escaleraDe,
  recetaDe,
  tamanosDePieza,
  OBJETIVO_CORTO,
  type Mecanica,
  type Paso,
} from "./_escalado-lectura";

const pct = (n: number, d: number) => (d === 0 ? "—" : `${((100 * n) / d).toFixed(0)}%`);
const mmss = (s: number) => {
  if (s < 60) return `${s}"`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r === 0 ? `${m}'` : `${m}'${String(r).padStart(2, "0")}`;
};

const ORDEN_MECANICA: Mecanica[] = [
  "meseta",
  "quitar_repeticiones",
  "bajar_dosis",
  "las_dos",
  "solo_descanso",
  "estructural",
  "otra",
];
const NOMBRE: Record<Mecanica, string> = {
  meseta: "MESETA (idénticos)",
  quitar_repeticiones: "(a) quitar repeticiones",
  bajar_dosis: "(b) bajar la dosis",
  las_dos: "(a)+(b) LAS DOS A LA VEZ",
  solo_descanso: "solo el descanso",
  estructural: "ESTRUCTURAL (aparece/desaparece pieza)",
  otra: "otra",
};

function main() {
  const celdas = cargarCorpus();

  console.log("=".repeat(100));
  console.log("SU LEY DE BAJAR DE NIVEL — medida sobre las 3 celdas que él etiquetó (ciclismo · Z6)");
  console.log("=".repeat(100));

  /* ------------------------------------------------------------------ 0. Población */
  let total = 0;
  let ilegibles = 0;
  for (const c of celdas) {
    for (const p of c.peldanos) {
      total++;
      if (!recetaDe(p.description).legible) {
        ilegibles++;
        console.log(`  NO LEGIBLE: ${c.objetivo} N${p.n}.${p.variation_index} → ${p.description}`);
      }
    }
  }
  console.log(`\nPOBLACIÓN: ${total} peldaños suyos · ${total - ilegibles} los lee el parser (${pct(total - ilegibles, total)}) · ${ilegibles} no`);
  console.log(
    `celdas: ${celdas.map((c) => `${OBJETIVO_CORTO[c.objetivo] ?? c.objetivo} (${c.peldanos.length})`).join(" · ")}`,
  );
  console.log(
    `regla de escalado en la familia: ` +
      celdas
        .map((c) => `${OBJETIVO_CORTO[c.objetivo] ?? c.objetivo}=${c.familias[0]?.scaling_rule === null ? "NULL" : "SÍ"}`)
        .join(" · "),
  );

  /* ------------------------------------ 0b. LO QUE EL PARSER SE DEJA POR EL CAMINO */
  console.log();
  console.log("-".repeat(100));
  console.log("0b. AVISO DE COBERTURA — tiempos ESCRITOS que no llegan al árbol del parser");
  console.log("-".repeat(100));
  console.log("   «parsea» no es «lo lee entero». Aquí se compara cada tiempo del texto con el árbol.");
  let conPerdida = 0;
  let sinCuantificar = 0;
  for (const c of celdas) {
    for (const p of c.peldanos) {
      const r = recetaDe(p.description);
      if (r.perdidosEnTrabajo.length === 0) {
        if (r.perdidosEnDescanso.length > 0) sinCuantificar++;
        continue;
      }
      conPerdida++;
      console.log(
        `   TRABAJO PERDIDO · ${(OBJETIVO_CORTO[c.objetivo] ?? c.objetivo).padEnd(18)} N${String(p.n).padStart(2)}.${String(p.variation_index).padEnd(2)} ` +
          `-${r.perdidosEnTrabajo.map(mmss).join(", ")}  →  ${p.description}`,
      );
    }
  }
  console.log(
    conPerdida === 0
      ? `   TRABAJO: ninguno de los ${total} pierde nada.`
      : `   TRABAJO PERDIDO en ${conPerdida} de ${total} peldaños (${pct(conPerdida, total)}) — ahí la dosis medida se queda CORTA.`,
  );
  console.log(
    `   DESCANSO SIN CUANTIFICAR en ${sinCuantificar} más (${pct(sinCuantificar, total)}): el tiempo está escrito, el parser lo` +
      ` guarda como nota pero sin número. No falsea la dosis; sí el descanso.`,
  );

  /* ------------------------------------------------ 1. LA MESETA: qué niveles repite */
  console.log("\n" + "=".repeat(100));
  console.log("1. LAS MESETAS — qué niveles escribe IDÉNTICOS, celda a celda");
  console.log("=".repeat(100));
  console.log("   (una meseta es un nivel cuyo texto es exactamente el del nivel de abajo)\n");

  for (const c of celdas) {
    // Meseta por POSICIÓN de peldaño y meseta de la REJILLA ENTERA.
    const mesetaPorNivel: number[] = [];
    for (let n = 2; n <= 10; n++) {
      let iguales = 0;
      for (let k = 1; k <= 10; k++) {
        const esc = escaleraDe(c, k);
        const a = esc[n - 1];
        const b = esc[n - 2];
        if (a && b && a.description.trim() === b.description.trim()) iguales++;
      }
      mesetaPorNivel.push(iguales);
    }
    const filaEntera = mesetaPorNivel.map((x) => (x === 10 ? "=" : x === 0 ? "↑" : String(x)));
    console.log(`${(OBJETIVO_CORTO[c.objetivo] ?? c.objetivo).padEnd(18)} N2 N3 N4 N5 N6 N7 N8 N9 N10`);
    console.log(`${"".padEnd(18)}  ${filaEntera.map((x) => x.padStart(2)).join(" ")}`);
    const grupos: number[][] = [[1]];
    for (let n = 2; n <= 10; n++) {
      if (mesetaPorNivel[n - 2] === 10) grupos[grupos.length - 1]!.push(n);
      else grupos.push([n]);
    }
    console.log(
      `${"".padEnd(18)}  → ${grupos.length} escalones reales: ${grupos.map((g) => (g.length > 1 ? `N${g[0]}=N${g[g.length - 1]}` : `N${g[0]}`)).join(" · ")}\n`,
    );
  }
  console.log("  «=» los diez peldaños idénticos al nivel de abajo · «↑» ninguno · un número, cuántos de los diez");
  console.log("  LEER ESTO: si las tres filas fueran iguales, la meseta sería una ley de la ZONA.");

  /* ---------------------------------------------------- 2. LA MECÁNICA de cada escalón */
  console.log("\n" + "=".repeat(100));
  console.log("2. LA MECÁNICA — qué transformación aplica al BAJAR un nivel");
  console.log("=".repeat(100));
  console.log("   su doctrina escrita dice DOS y solo dos, una por escalón:");
  console.log('   «(a) QUITAR una serie/repetición entera · (b) BAJAR LOS METROS en proporción. No inventes una tercera.»');
  console.log("   (lib/workouts/escalado-nivel.ts, destilado de COLUMN_SYSTEM)\n");

  const pasosPorCelda = new Map<string, Paso[]>();
  for (const c of celdas) {
    const pasos: Paso[] = [];
    for (let k = 1; k <= 10; k++) {
      const esc = escaleraDe(c, k);
      for (let n = 10; n >= 2; n--) {
        const alto = esc[n - 1];
        const bajo = esc[n - 2];
        if (!alto || !bajo) continue;
        pasos.push(clasificarPaso(n, n - 1, recetaDe(alto.description), recetaDe(bajo.description)));
      }
    }
    pasosPorCelda.set(c.objetivo, pasos);
  }

  const cab = ["mecánica".padEnd(40), ...celdas.map((c) => (OBJETIVO_CORTO[c.objetivo] ?? c.objetivo).padStart(16)), "TODAS".padStart(14)].join(" |");
  console.log(cab);
  console.log("-".repeat(cab.length));
  for (const m of ORDEN_MECANICA) {
    const cols = celdas.map((c) => {
      const ps = pasosPorCelda.get(c.objetivo)!;
      const n = ps.filter((p) => p.mecanica === m).length;
      return `${n} (${pct(n, ps.length)})`.padStart(16);
    });
    const todos = [...pasosPorCelda.values()].flat();
    const nT = todos.filter((p) => p.mecanica === m).length;
    if (nT === 0 && m === "otra") continue;
    console.log([NOMBRE[m].padEnd(40), ...cols, `${nT} (${pct(nT, todos.length)})`.padStart(14)].join(" |"));
  }
  const todos = [...pasosPorCelda.values()].flat();
  console.log("-".repeat(cab.length));
  console.log(
    ["escalones medidos".padEnd(40), ...celdas.map((c) => String(pasosPorCelda.get(c.objetivo)!.length).padStart(16)), String(todos.length).padStart(14)].join(" |"),
  );

  const conMovimiento = todos.filter((p) => p.mecanica !== "meseta");
  const doctrina = conMovimiento.filter((p) => p.mecanica === "quitar_repeticiones" || p.mecanica === "bajar_dosis");
  console.log(
    `\nDE LOS ESCALONES QUE MUEVEN ALGO (${conMovimiento.length}): ${doctrina.length} son una de sus dos mecánicas (${pct(doctrina.length, conMovimiento.length)}).`,
  );
  const fuera = conMovimiento.filter((p) => p.mecanica !== "quitar_repeticiones" && p.mecanica !== "bajar_dosis");
  for (const m of ORDEN_MECANICA) {
    const n = fuera.filter((p) => p.mecanica === m).length;
    if (n > 0) console.log(`   fuera de la doctrina · ${NOMBRE[m]}: ${n} (${pct(n, conMovimiento.length)})`);
  }

  /* ------------------------------------------------- 3. ¿SE TOCA EL DESCANSO AL BAJAR? */
  console.log("\n" + "=".repeat(100));
  console.log("3. ¿SE TOCA EL DESCANSO AL BAJAR DE NIVEL?");
  console.log("=".repeat(100));
  const conDescanso = conMovimiento.filter((p) => p.descansoTambien).length;
  const soloDesc = todos.filter((p) => p.mecanica === "solo_descanso").length;
  console.log(`escalones que mueven algo: ${conMovimiento.length}`);
  console.log(`  · que ADEMÁS tocan el descanso: ${conDescanso} (${pct(conDescanso, conMovimiento.length)})`);
  console.log(`  · que SOLO tocan el descanso:   ${soloDesc} (${pct(soloDesc, conMovimiento.length)})`);
  for (const c of celdas) {
    const ps = pasosPorCelda.get(c.objetivo)!.filter((p) => p.mecanica !== "meseta");
    const t = ps.filter((p) => p.descansoTambien || p.mecanica === "solo_descanso").length;
    console.log(`  ${(OBJETIVO_CORTO[c.objetivo] ?? c.objetivo).padEnd(18)} ${t} de ${ps.length} (${pct(t, ps.length)})`);
  }
  console.log(
    "\nEL DESCANSO ES EL EJE DE LA FILA, NO EL DE LA COLUMNA: dentro de un nivel él escribe\n" +
      "la misma serie con tres descansos distintos (`r’=1’15 / 1’ / 45\"`) y eso son TRES PELDAÑOS.\n" +
      "Al bajar de NIVEL, el descanso se queda quieto.",
  );

  /* ------------------------------------------------------- 4. LA ESCALERA DE CADA CELDA */
  console.log("\n" + "=".repeat(100));
  console.log("4. LA ESCALERA DE VOLUMEN — dosis de cada nivel como fracción de su N10");
  console.log("=".repeat(100));
  console.log("   dosis = segundos de TRABAJO que manda el texto (la rampa entera cuenta: él manda `10x2’`)\n");

  const MOTOR = [0.4, 0.4, 0.5, 0.5, 0.6, 0.6, 0.8, 0.8, 1.0, 1.0];
  for (const c of celdas) {
    console.log(`── ${OBJETIVO_CORTO[c.objetivo] ?? c.objetivo} ${"─".repeat(60)}`);
    console.log(`     peld. |` + Array.from({ length: 10 }, (_, i) => `  N${i + 1}`.padStart(6)).join("") + " | N1/N10");
    const acumulado: number[][] = Array.from({ length: 10 }, () => []);
    for (let k = 1; k <= 10; k++) {
      const esc = escaleraDe(c, k);
      const dosis = esc.map((p) => (p ? recetaDe(p.description).dosis : 0));
      const top = dosis[9]!;
      const frac = dosis.map((d) => (top > 0 ? d / top : 0));
      frac.forEach((f, i) => acumulado[i]!.push(f));
      console.log(
        `      .${String(k).padEnd(4)}|` +
          frac.map((f) => f.toFixed(2).padStart(6)).join("") +
          ` | ${frac[0]!.toFixed(2)}`,
      );
    }
    const media = acumulado.map((xs) => xs.reduce((a, b) => a + b, 0) / xs.length);
    console.log(`     MEDIA |` + media.map((f) => f.toFixed(2).padStart(6)).join("") + ` | ${media[0]!.toFixed(2)}`);
    console.log(`     motor |` + MOTOR.map((f) => f.toFixed(2).padStart(6)).join("") + `  ← LEVEL_FACTORS_HIGHZONE`);
    const err = media.map((f, i) => Math.abs(f - MOTOR[i]!));
    console.log(`     error |` + err.map((f) => f.toFixed(2).padStart(6)).join("") + `  media ${(err.reduce((a, b) => a + b, 0) / 10).toFixed(3)}`);
    console.log();
  }

  /* ------------------------------------------------------------------ 5. LOS REDONDEOS */
  console.log("=".repeat(100));
  console.log("5. «LA PISCINA MANDA» EN BICI — a qué múltiplos escribe los tiempos");
  console.log("=".repeat(100));
  const piezas: number[] = [];
  const descansos: number[] = [];
  const cuentas: number[] = [];
  for (const c of celdas) {
    for (const p of c.peldanos) {
      const r = recetaDe(p.description);
      piezas.push(...tamanosDePieza(r));
      descansos.push(...descansosDe(r).filter((d) => d > 0));
      cuentas.push(...cuentasDe(r));
    }
  }
  const rejilla = (xs: number[], etiqueta: string) => {
    console.log(`\n${etiqueta} — n=${xs.length}, ${new Set(xs).size} valores distintos`);
    for (const paso of [60, 30, 15, 10, 5, 1]) {
      const n = xs.filter((x) => x % paso === 0).length;
      console.log(`   múltiplo de ${String(paso).padStart(2)}s: ${String(n).padStart(4)} / ${xs.length}  ${pct(n, xs.length)}`);
    }
    const cuenta = new Map<number, number>();
    for (const x of xs) cuenta.set(x, (cuenta.get(x) ?? 0) + 1);
    console.log(
      `   valores: ` +
        [...cuenta.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([v, n]) => `${mmss(v)}(${n})`)
          .join(" "),
    );
  };
  rejilla(piezas, "TAMAÑO DE PIEZA (lo que dura una repetición)");
  rejilla(descansos, "DESCANSO ESCRITO CON NÚMERO");
  console.log(`\nCUENTAS (el nº de veces) — n=${cuentas.length}, todas enteras: ${cuentas.every((x) => Number.isInteger(x))}`);
  console.log(`   valores: ${[...new Set(cuentas)].sort((a, b) => a - b).join(" ")}`);

  /* -------------------------------------------- 6. LA PALANCA: ¿cuenta o tamaño? */
  console.log("\n" + "=".repeat(100));
  console.log("6. ¿CRECE EL NÚMERO DE REPETICIONES O EL TAMAÑO DEL TROZO?");
  console.log("=".repeat(100));
  for (const c of celdas) {
    const ps = pasosPorCelda.get(c.objetivo)!.filter((p) => p.mecanica !== "meseta");
    const a = ps.filter((p) => p.mecanica === "quitar_repeticiones").length;
    const b = ps.filter((p) => p.mecanica === "bajar_dosis").length;
    const ab = ps.filter((p) => p.mecanica === "las_dos").length;
    console.log(
      `${(OBJETIVO_CORTO[c.objetivo] ?? c.objetivo).padEnd(18)} (a) cuenta ${String(a).padStart(3)} (${pct(a, ps.length)})  ·  ` +
        `(b) tamaño ${String(b).padStart(3)} (${pct(b, ps.length)})  ·  las dos ${String(ab).padStart(2)} (${pct(ab, ps.length)})`,
    );
  }

  /* ------------------------------------------- 6b. LA ESCALERA DE LA CUENTA, en crudo */
  console.log();
  console.log("=".repeat(100));
  console.log("6b. LA ESCALERA DE LA CUENTA — el número que él sube, peldaño a peldaño");
  console.log("=".repeat(100));
  console.log("   se imprime la CUENTA que lleva el volumen (`4x1’` → 4; `2x(5x…)` → 2x5) y, cuando");
  console.log("   la palanca es el TAMAÑO, la pieza entre corchetes. Es su ley en su forma más legible.");
  for (const c of celdas) {
    console.log(`
── ${OBJETIVO_CORTO[c.objetivo] ?? c.objetivo} ${"─".repeat(56)}`);
    console.log(`     peld. |` + Array.from({ length: 10 }, (_, i) => `   N${i + 1}`.padStart(9)).join(""));
    for (let k = 1; k <= 10; k++) {
      const esc = escaleraDe(c, k);
      const cel = esc.map((p) => {
        if (!p) return "—";
        const r = recetaDe(p.description);
        const cs = cuentasDe(r);
        const ps = [...new Set(tamanosDePieza(r))];
        const cuenta = cs.length > 0 ? cs.join("x") : "1";
        return `${cuenta}[${ps.map(mmss).join("+")}]`;
      });
      // marcar dónde cambia respecto al nivel de abajo
      const pintado = cel.map((v, i) => (i > 0 && v === cel[i - 1] ? v : `·${v}`));
      console.log(`      .${String(k).padEnd(4)}|` + pintado.map((v) => v.padStart(9)).join(""));
    }
  }
  console.log();
  console.log("  «·» marca el nivel donde algo CAMBIA respecto al de abajo. Sin punto = meseta.");

  /* ------------------------------------------------ 7. LOS ESCALONES QUE ROMPEN LA REGLA */
  console.log("\n" + "=".repeat(100));
  console.log("7. LOS ESCALONES QUE NO SON (a) NI (b) — uno a uno, para que él los mire");
  console.log("=".repeat(100));
  for (const c of celdas) {
    for (let k = 1; k <= 10; k++) {
      const esc = escaleraDe(c, k);
      for (let n = 10; n >= 2; n--) {
        const alto = esc[n - 1];
        const bajo = esc[n - 2];
        if (!alto || !bajo) continue;
        const p = clasificarPaso(n, n - 1, recetaDe(alto.description), recetaDe(bajo.description));
        if (p.mecanica === "meseta" || p.mecanica === "quitar_repeticiones" || p.mecanica === "bajar_dosis") continue;
        console.log(`\n${OBJETIVO_CORTO[c.objetivo] ?? c.objetivo} · peldaño .${k} · N${n} → N${n - 1}   [${NOMBRE[p.mecanica]}]`);
        console.log(`   N${n}  ${alto.description}`);
        console.log(`   N${n - 1}  ${bajo.description}`);
        console.log(`   dosis ${mmss(p.dosisAlta)} → ${mmss(p.dosisBaja)} (×${p.ratio?.toFixed(2)}) · ${p.detalle}`);
      }
    }
  }
}

main();
