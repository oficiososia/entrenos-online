/**
 * ¿DE VERDAD HAY DOS BANDAS? — la traza de la auditoría, MEDIDA.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_banda-trazas.ts
 *
 * No toca la base de datos ni el modelo: llama a las MISMAS funciones que corren
 * en producción y enseña los dos números uno al lado del otro. Si la auditoría se
 * equivocó, aquí se ve.
 *
 * La acusación era:
 *   · `lib/ai/bike/warmup-proposals.ts` calcula la banda por RATIO
 *     (`bandaDeCalentamiento(mainDurationS, BIKE_RUN_WARMUP_SCALING)`) e ignora
 *     `params.mainZone`, que tiene delante.
 *   · `lib/library/warmup-proposal-for-block.ts` pide el objetivo por ZONA
 *     (`bandaPorZonaBiciCarrera`).
 *   ⇒ se propone con una regla y se juzga con otra.
 */
import {
  BIKE_RUN_WARMUP_SCALING,
  SWIM_WARMUP_SCALING,
  bandaPorZonaBiciCarrera,
} from "@/lib/library/warmup-doctrine";
import { bandaDeCalentamiento } from "@/lib/library/warmup-cooldown-resolver";

type Banda = { min: number; max: number; objetivo: number } | null;

const fmt = (b: Banda) => (b ? `[${b.min}, ${b.max}] obj ${b.objetivo}` : "(sin banda)");

/** Duraciones de principal reales de bici/carrera, en segundos. */
const PRINCIPALES = [600, 1200, 1800, 2400, 3600, 5400, 7200];
const ZONAS = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", null] as const;

console.log("=== BICI / CARRERA — las DOS bandas, lado a lado ===\n");
console.log(
  "principal".padStart(10),
  "zona".padStart(6),
  "|",
  "POR RATIO (la que JUZGA hoy)".padEnd(32),
  "|",
  "POR ZONA (la que PROPONE hoy)",
);
console.log("-".repeat(100));

let cruzadas = 0;
let total = 0;
for (const s of PRINCIPALES) {
  for (const z of ZONAS) {
    const ratio = bandaDeCalentamiento(s, BIKE_RUN_WARMUP_SCALING);
    const zona = bandaPorZonaBiciCarrera(z);
    const porZona: Banda = zona
      ? { min: zona.min, max: zona.max, objetivo: zona.objetivo }
      : null;
    total += 1;
    // ¿Puede una pieza estar DENTRO de una y FUERA de la otra?
    const seSolapan =
      ratio && porZona ? ratio.min <= porZona.max && porZona.min <= ratio.max : true;
    const objetivoFuera = ratio && porZona
      ? porZona.objetivo < ratio.min || porZona.objetivo > ratio.max
      : false;
    if (objetivoFuera) cruzadas += 1;
    console.log(
      `${Math.round(s / 60)}'`.padStart(10),
      String(z ?? "—").padStart(6),
      "|",
      fmt(ratio).padEnd(32),
      "|",
      fmt(porZona),
      objetivoFuera ? "  ⟵ EL OBJETIVO CAE FUERA DE LA BANDA QUE JUZGA" : seSolapan ? "" : "  ⟵ NI SE TOCAN",
    );
  }
}

console.log(
  `\n${cruzadas} de ${total} combinaciones: lo que se PIDE al modelo cae fuera de lo que se JUZGA.`,
);

/* ── El caso concreto de la auditoría ───────────────────────────────────────── */
console.log("\n=== EL CASO DE LA AUDITORÍA: principal Z4 de 20' ===");
const ratio = bandaDeCalentamiento(1200, BIKE_RUN_WARMUP_SCALING);
const zona = bandaPorZonaBiciCarrera("Z4")!;
console.log(`  banda por RATIO  ${fmt(ratio)}   ← con la que juzga hoy proposeBikeRunWarmups`);
console.log(
  `  banda por ZONA   [${zona.min}, ${zona.max}] obj ${zona.objetivo}   ← con la que pide el tamaño warmup-proposal-for-block`,
);
console.log(
  `  ¿colapsa la de ratio?  min===max → ${ratio!.min === ratio!.max}  (minRatio ${BIKE_RUN_WARMUP_SCALING.minRatio} y maxRatio ${BIKE_RUN_WARMUP_SCALING.maxRatio} sobre 1200 s caen los dos bajo el suelo de ${BIKE_RUN_WARMUP_SCALING.minAbsolute} s)`,
);
console.log(
  `  ¿alguna propuesta de la banda por zona pasa la banda por ratio?  ${
    zona.min <= ratio!.max && zona.max >= ratio!.min ? "SÍ" : "NO — todas salen «fuera de banda»"
  }`,
);

/* ── Natación: aquí NO hay dos bandas ───────────────────────────────────────── */
console.log("\n=== NATACIÓN — control: aquí la banda absoluta ya manda en los dos lados ===");
for (const m of [75, 1000, 3000, 6000]) {
  console.log(`  principal ${m} m → ${fmt(bandaDeCalentamiento(m, SWIM_WARMUP_SCALING))}`);
}
console.log(
  `  (SU banda ${SWIM_WARMUP_SCALING.bandaAbsoluta!.min}-${SWIM_WARMUP_SCALING.bandaAbsoluta!.max}, objetivo ${SWIM_WARMUP_SCALING.bandaAbsoluta!.objetivo} — constante, que es lo que significa absoluta)`,
);
