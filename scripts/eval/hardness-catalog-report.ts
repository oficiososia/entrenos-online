/**
 * FOTO del catálogo entero con el parser + la medida de dureza de HOY.
 *
 * Sirve para comparar ANTES/DESPUÉS de tocar `lib/workouts/parser.ts` o
 * `lib/workouts/hardness.ts`: re-parsea cada `description`, mide la estructura
 * resultante y vuelca una tabla agregada + un JSON por fila, para poder diffear
 * dos fotos y DEMOSTRAR que ninguna fila que hoy está bien empeora (que es la
 * única forma de tocar el parser sin romper el catálogo a ciegas).
 *
 * La cohorte `R` del informe son las filas con recuperación de serie pegada a
 * un grupo (`…) R'=3'`), que es la población del fallo que se está arreglando.
 *
 *   # 1) volcar el catálogo una vez (evita golpear la BD en cada iteración)
 *   #    (o `npm run dureza:volcar -- /tmp/catalog.json`, y `npm run dureza:foto -- …` para los pasos 2 y 3)
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/dump-catalog.ts /tmp/catalog.json
 *   # 2) foto ANTES
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/hardness-catalog-report.ts /tmp/catalog.json /tmp/antes.json
 *   # 3) (tras el cambio) foto DESPUÉS + diff
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/hardness-catalog-report.ts /tmp/catalog.json /tmp/despues.json --diff=/tmp/antes.json
 */
import { readFileSync, writeFileSync } from "node:fs";

import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

interface CatalogRow {
  id: number;
  block_id: number;
  variation_index: number;
  description: string | null;
  structure: unknown;
  structure_status: string | null;
  disc: string;
  zone: string;
  obj: string;
  level_n: number;
}

interface Shot {
  id: number;
  /** Estado del parseo FRESCO (no el persistido). */
  status: string;
  measurable: boolean;
  density: number | null;
  continuity: number | null;
  hardness: number | null;
  zone: number | null;
  rec: number | null;
  /** true si la descripción lleva recuperación de serie pegada a un grupo. */
  serieRec: boolean;
}

/** `…) R'=3'` / `…)R=200Z1` — recuperación de SERIE pegada al cierre del grupo. */
const SERIES_REC_AFTER_GROUP = /\)\s*[rR]['’]?\s*[=:]/;

function round(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

function main() {
  const positional = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const [inPath, outPath] = positional;
  const diffPath = process.argv.find((a) => a.startsWith("--diff="))?.slice("--diff=".length);
  if (!inPath) {
    throw new Error("uso: hardness-catalog-report.ts <catalog.json> [salida.json] [--diff=<foto.json>]");
  }

  const rows = JSON.parse(readFileSync(inPath, "utf-8")) as CatalogRow[];

  const shots: Shot[] = [];
  const statusCount: Record<string, number> = {};
  let measurableFresh = 0;
  let measurablePersisted = 0;
  let serieRecRows = 0;

  for (const r of rows) {
    const desc = (r.description ?? "").trim();
    const disc = r.disc as DisciplineCode;
    const res = desc ? parseWorkoutDescription(desc, disc) : null;
    const status = res?.status ?? "sin-descripcion";
    statusCount[status] = (statusCount[status] ?? 0) + 1;

    const fresh = res?.structure && isValidStructure(res.structure) ? res.structure : null;
    const m = measureHardness(fresh);
    if (m.measurable) measurableFresh++;

    const persisted = isValidStructure(r.structure) ? (r.structure as WorkoutStructure) : null;
    if (measureHardness(persisted).measurable) measurablePersisted++;

    const serieRec = SERIES_REC_AFTER_GROUP.test(desc);
    if (serieRec) serieRecRows++;

    shots.push({
      id: r.id,
      status,
      measurable: m.measurable,
      density: m.measurable ? round(m.density) : null,
      continuity: m.measurable ? round(m.continuity) : null,
      hardness: m.measurable ? round(m.hardness) : null,
      zone: m.measurable ? m.zoneSeconds : null,
      rec: m.measurable ? m.recoverySeconds : null,
      serieRec,
    });
  }

  console.log(`Filas: ${rows.length}`);
  console.log(
    `Parseo fresco: ${Object.entries(statusCount)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k}=${v}`)
      .join(" · ")}`,
  );
  console.log(`Medibles (estructura fresca):    ${measurableFresh}`);
  console.log(`Medibles (estructura en BD hoy): ${measurablePersisted}`);
  console.log(`Filas con recuperación de serie tras grupo: ${serieRecRows}`);

  if (outPath) {
    writeFileSync(outPath, JSON.stringify(shots), "utf-8");
    console.log(`Foto escrita en ${outPath}`);
  }

  if (!diffPath) return;

  const before = new Map(
    (JSON.parse(readFileSync(diffPath, "utf-8")) as Shot[]).map((s) => [s.id, s]),
  );
  const rank = (s: string) => (s === "parsed" ? 2 : s === "partial" ? 1 : 0);
  let statusUp = 0;
  let statusDown = 0;
  let measUp = 0;
  let measDown = 0;
  let hardChanged = 0;
  let hardChangedSerie = 0;
  let hardChangedOtras = 0;
  let recUp = 0;
  let zoneChanged = 0;
  const regressions: string[] = [];

  for (const s of shots) {
    const b = before.get(s.id);
    if (!b) continue;
    if (rank(s.status) > rank(b.status)) statusUp++;
    if (rank(s.status) < rank(b.status)) {
      statusDown++;
      if (regressions.length < 25) regressions.push(`#${s.id} status ${b.status}→${s.status}`);
    }
    if (s.measurable && !b.measurable) measUp++;
    if (!s.measurable && b.measurable) {
      measDown++;
      if (regressions.length < 25) regressions.push(`#${s.id} medible→NO medible`);
    }
    if (s.hardness !== b.hardness) {
      hardChanged++;
      if (s.serieRec) hardChangedSerie++;
      else hardChangedOtras++;
    }
    if (s.rec !== null && b.rec !== null && s.rec > b.rec) recUp++;
    // El trabajo EN ZONA no debe moverse: este arreglo solo reubica descansos.
    if (s.zone !== b.zone) {
      zoneChanged++;
      if (regressions.length < 25) regressions.push(`#${s.id} zona ${b.zone}→${s.zone}`);
    }
  }

  console.log(`\nDIFF contra ${diffPath}`);
  console.log(`  status mejora: ${statusUp} · status EMPEORA: ${statusDown}`);
  console.log(`  medible gana:  ${measUp} · medible PIERDE:  ${measDown}`);
  console.log(`  trabajo en zona distinto: ${zoneChanged} (debe ser 0)`);
  console.log(`  recuperación MAYOR que antes: ${recUp}`);
  console.log(
    `  dureza distinta: ${hardChanged} (con recup. de serie: ${hardChangedSerie} · resto: ${hardChangedOtras})`,
  );
  if (regressions.length) console.log(`  REGRESIONES (primeras): ${regressions.join(", ")}`);
}

main();
