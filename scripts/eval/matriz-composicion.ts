/**
 * La matriz de una celda CON COMPOSICIONES, partiendo de entrenos REALES suyos,
 * y con el modelo poniendo el recupero.
 *
 * ── Lo que arregla esta versión (tres cosas, 2026-08-14) ────────────────────
 * 1. **El recupero lo pone el modelo.** La versión determinista copiaba el de
 *    la semilla tal cual y salía `1x800Z4 r=15"`: 800 m a umbral con quince
 *    segundos. El recupero va atado a la longitud de SU parte, y eso pide
 *    criterio.
 * 2. **Repeticiones iguales** entra en la plantilla. Su pirámide lleva dos en
 *    cada tramo; el generador devolvía `1x250 · 2x375 · 2x500` y eso ya no es
 *    su pirámide.
 * 3. **Vocabulario de distancias POR ZONA, medido.** Salió un `4x75Z4` y 75 no
 *    es una distancia que él escriba en Z4 (sí en Z5-Z8). Se le pasa la lista
 *    real de su catálogo en vez de un umbral numérico.
 *
 * ── Y una calibración suya que manda sobre todo lo anterior ─────────────────
 * *"puede haber modificaciones y puede haber variaciones, no hay que ser tan
 * estrictos"*. La forma que calcula la aritmética es una PROPUESTA. Si el
 * modelo escribe otra cosa con el mismo volumen, eso se anota como DESVIACIÓN
 * y se enseña — no se rechaza. Solo se rechaza lo innegociable: volumen, piso
 * de descanso y ley dura. Quien juzga si una variación pertenece a la familia
 * es él leyendo.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/matriz-composicion.ts
 */

import * as dotenv from "dotenv";
import * as path from "node:path";
import { writeFileSync } from "node:fs";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  readComposition,
  compositionTemplate,
  buildComposition,
} from "@/lib/workouts/composition";
import {
  generateCompositionRecoveries,
  pisoDescansoDeCelda,
  pisoDesmentidoPorElEntrenador,
  type CompositionCellRequest,
} from "@/lib/ai/cell-matrix-generator";
import {
  volumeSteps,
  DEFAULT_CONTINUITY_TARGETS,
  sameContinuity,
  uniformStepRatios,
  STEP_RATIO_BY_LEVEL,
  STEP_RATIO_BY_LEVEL_CATALOGO_COACH,
  STEP_RATIO_BY_LEVEL_CALENDARIO_COACH,
  type StepRatioByLevel,
} from "@/lib/workouts/cell-matrix";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

const MODEL = process.env.LADDER_MODEL ?? "gpt-5.6-terra";
const COACH_USER_ID = "9388b85d-83e4-49c9-8627-af64c789cb37";

/**
 * Pieza MÍNIMA por zona: por debajo, la repetición es demasiado corta para
 * estar EN la zona.
 *
 * Aquí hubo una lista blanca de distancias exactas medidas de su catálogo
 * (Z4 = 50/100/200…) y **él la mandó quitar**: *"olvídate de esa lista, te has
 * pasado"*. Y tiene razón — encerrar el generador en las distancias que ya ha
 * escrito es justo lo contrario de la variedad que pide
 * ([[feedback_variedad_no_ser_estricto]]): el catálogo no podría ser nunca más
 * rico que su histórico. Queda solo el suelo, que sí es fisiología.
 */
const PIEZA_MINIMA: Record<string, number> = { Z3: 100, Z4: 50, Z5: 50, Z6: 25, Z7: 25, Z8: 25 };

/** Tope de tramo continuo por zona (doctrina). */
const TOPE_CONTINUO: Record<string, number> = { Z4: 800, Z5: 400, Z6: 100, Z7: 100, Z8: 75 };

const SEMILLAS = [
  { id: 3567, zona: "Z4", objetivo: "desarrollo_progresion", nivel: 7, etiqueta: "PIRÁMIDE" },
  { id: 3578, zona: "Z4", objetivo: "desarrollo_habilidad", nivel: 7, etiqueta: "DOS TAMAÑOS" },
  { id: 3575, zona: "Z4", objetivo: "desarrollo_habilidad", nivel: 5, etiqueta: "DOS SETS IGUALES" },
];

/**
 * El piso de descanso ya NO es un número de este script.
 *
 * Aquí vivía `const PISO_DESCANSO = 10`, aplicado a las tres semillas —las tres
 * de **Z4**—, donde el canon (`zoneRestFloorSeconds`) dice **5**. El 10 es el
 * piso de Z3, y con él puesto en Z4 el modelo reescribió el `18x50Z4 r=8"` del
 * PROPIO entrenador como `r=10"`. Ahora lo deriva el generador de la zona, con
 * `pisoDescansoDeCelda`, y aquí solo se imprime para poder verlo.
 */
/** Columnas de volumen además de la base. */
const COLUMNAS = 2;

/**
 * Escalón del eje de volumen POR NIVEL. El script no tiene número propio: antes
 * escribía `[0.1, 0.1]` a mano y el parámetro documentado del módulo no lo
 * aplicaba nadie. Con `TABLA_ESCALON=catalogo|calendario` se prueban las dos
 * calibraciones suyas; sin nada, la de la literatura.
 */
const TABLA: StepRatioByLevel = process.env.PASO
  ? uniformStepRatios(Number(process.env.PASO))
  : process.env.TABLA_ESCALON === "catalogo"
    ? STEP_RATIO_BY_LEVEL_CATALOGO_COACH
    : process.env.TABLA_ESCALON === "calendario"
      ? STEP_RATIO_BY_LEVEL_CALENDARIO_COACH
      : STEP_RATIO_BY_LEVEL;

async function main() {
  const supabase = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
  const runId = `comp-${process.pid}`;
  console.log(`modelo=${MODEL} · run_id=${runId}\n`);

  const out: string[] = [];
  out.push(`# La matriz con COMPOSICIONES — desde sus entrenos, con recupero del modelo\n`);
  out.push(
    `Modelo **${MODEL}** · \`run_id=${runId}\`\n\n` +
      `> La aritmética PROPONE la forma; el modelo escribe el recupero y **puede variar la forma si ve algo mejor**. ` +
      `Solo se rechaza lo innegociable —volumen, piso de descanso, ley dura—; lo demás se anota como variación y lo juzgas tú.\n`,
  );

  for (const s of SEMILLAS) {
    const { data } = await supabase.from("workouts").select("description").eq("id", s.id).maybeSingle();
    const texto = (data?.description ?? "").trim();
    const p = parseWorkoutDescription(texto, "natacion");
    if (p.status !== "parsed" || !isValidStructure(p.structure)) {
      console.log(`${s.etiqueta}: NO PARSEA`);
      continue;
    }
    const comp = readComposition(p.structure as WorkoutStructure, s.zona);
    if (!comp) continue;
    const t = compositionTemplate(comp);

    // Sin lista blanca de distancias: solo el suelo de la zona, el múltiplo de
    // piscina y el tope de tramo continuo. Un `4x75Z4` NO aparece en su
    // histórico de Z4 y él lo dio por bueno — "me gusta y son válidas". Es la
    // variedad funcionando: si el generador solo puede repetir distancias ya
    // escritas, el catálogo no puede crecer.
    const opts = {
      quantum: 25,
      minPiece: PIEZA_MINIMA[s.zona] ?? 50,
      maxPiece: TOPE_CONTINUO[s.zona],
    };

    const piso = pisoDescansoDeCelda("natacion", s.zona);
    const desmentido = pisoDesmentidoPorElEntrenador([texto], "natacion", s.zona);

    out.push(`## ${s.etiqueta} — workout ${s.id}\n`);
    out.push(`Semilla: \`${texto}\`\n`);
    out.push(
      `**${comp.parts.length} partes** (${comp.parts.map((x) => `${x.reps}x${x.piece}`).join(" + ")}) · ` +
        `**${comp.volume} m** en ${s.zona} · continuidad **${comp.continuity.toFixed(3)}** · ` +
        `repeticiones iguales: **${t.equalReps ? "sí" : "no"}** · ` +
        `pieza mínima en ${s.zona}: ${opts.minPiece} m · tope continuo: ${opts.maxPiece} m · ` +
        `piso de descanso ${s.zona}: **${piso ?? "sin medir"}${piso !== null ? '"' : ""}** ` +
        `(derivado de \`zoneRestFloorSeconds\`, no del script)\n`,
    );
    if (desmentido) {
      out.push(
        `> ⓘ **El piso de ${s.zona} (${desmentido.piso}") lo desmiente su propia semilla**: ` +
          `escribe \`${desmentido.ejemplo}\`. Los incumplimientos de esa altura salen como AVISO, no como fallo — ` +
          `lo que está en cuestión es el parámetro, y lo calibra él.\n`,
      );
    }

    // El escalón lo elige el NIVEL de la semilla (`s.nivel`), no el script.
    const pasos = volumeSteps(
      comp.volume,
      { levelN: s.nivel, columns: COLUMNAS, table: TABLA },
      25,
      { minPiece: opts.minPiece, maxPiece: opts.maxPiece },
    );
    const vols = pasos.map((x) => x.volume);
    const objetivos = [...new Set([...DEFAULT_CONTINUITY_TARGETS, comp.continuity])].sort((a, b) => a - b);

    // Esqueleto: la propuesta aritmética, deduplicada.
    const peticiones: CompositionCellRequest[] = [];
    const filas: Array<{ cont: number; celdas: Array<CompositionCellRequest | null> }> = [];
    const vistas = new Set<string>();
    let fila = 0;
    for (const cont of objetivos) {
      const celdas = vols.map((v) => buildComposition(t, v, cont, opts));
      if (celdas.every((c) => c === null)) continue;
      const firma = celdas.map((c) => (c ? c.parts.map((x) => `${x.reps}x${x.piece}`).join("+") : "-")).join("|");
      if (vistas.has(firma)) continue;
      vistas.add(firma);
      fila++;
      const reqs = celdas.map((c, col) => {
        if (!c) return null;
        const req: CompositionCellRequest = {
          row: fila, col: col + 1, volume: c.volume,
          // La ETIQUETA de la fila, no `c.continuity`: la casilla se compara
          // contra la fila donde se la coloca, no contra sí misma.
          targetContinuity: cont,
          parts: c.parts.map((x) => ({ reps: x.reps, piece: x.piece })),
        };
        peticiones.push(req);
        return req;
      });
      filas.push({ cont, celdas: reqs });
    }

    console.log(`${s.etiqueta}: ${filas.length} filas × ${vols.length} cols = ${peticiones.length} casillas`);

    const res = await generateCompositionRecoveries(
      supabase,
      {
        discipline_code: "natacion", zone_code: s.zona, objective_code: s.objetivo,
        level_n: s.nivel, semilla: texto, cells: peticiones,
      },
      { modelId: MODEL, usageUserId: COACH_USER_ID, usageMetadata: { run_id: runId, caso: s.etiqueta } },
    );
    const porClave = new Map(res.cells.map((c) => [`${c.row}:${c.col}`, c]));

    out.push(
      `**Escalones de volumen** (escalón de N${s.nivel}: +${(pasos[0]!.ratio * 100).toFixed(1)}%): ` +
        `${pasos.map((x, i) => (i === 0 ? `${x.volume} m (base)` : `${x.volume} m (+${(x.real * 100).toFixed(1)}%)`)).join(" · ")}\n`,
    );
    for (const a of [...new Set(pasos.flatMap((x) => x.avisos))]) out.push(`> ⚠ ${a}\n`);
    out.push(`### La matriz\n`);
    out.push(`| Continuidad | ${vols.map((v) => `${v} m`).join(" | ")} |`);
    out.push(`|---|${vols.map(() => "---").join("|")}|`);
    for (const f of filas) {
      const celdas = f.celdas.map((req) => {
        if (!req) return "—";
        const c = porClave.get(`${req.row}:${req.col}`);
        if (!c) return "_(sin devolver)_";
        const marcas =
          (c.violaciones.length ? " ⚠" : "") +
          (c.desviaciones.length ? " ✎" : "") +
          (c.avisos.length ? " ⓘ" : "");
        return `\`${c.text}\`${marcas}`;
      });
      const suya = sameContinuity(f.cont, comp.continuity) ? " (la suya)" : "";
      out.push(`| ${f.cont.toFixed(3)}${suya} | ${celdas.join(" | ")} |`);
    }
    out.push("");

    const malas = res.cells.filter((c) => c.violaciones.length > 0);
    const variadas = res.cells.filter((c) => c.desviaciones.length > 0);
    const avisadas = res.cells.filter((c) => c.avisos.length > 0);
    out.push(
      `**${res.cells.length} casillas** · ${malas.length} con fallo innegociable · ` +
        `**${variadas.length} con variación de forma (✎, no es un fallo)** · ` +
        `**${avisadas.length} con aviso de parámetro (ⓘ, tampoco es un fallo)** · ${res.faltantes} sin devolver\n`,
    );
    for (const c of malas) out.push(`- ⚠ fila ${c.row}, col ${c.col}: ${c.violaciones.join(" · ")}`);
    for (const c of variadas.slice(0, 8)) out.push(`- ✎ fila ${c.row}, col ${c.col}: ${c.desviaciones.join(" · ")}`);
    for (const c of avisadas.slice(0, 8)) out.push(`- ⓘ fila ${c.row}, col ${c.col}: ${c.avisos.join(" · ")}`);
    out.push("");
    out.push(`_${res.rationale}_\n`);

    console.log(
      `   ${res.cells.length} casillas · ${malas.length} fallos · ${variadas.length} variaciones · ` +
        `${avisadas.length} avisos de parámetro`,
    );
  }

  const dest = path.resolve(process.cwd(), "scripts/eval/_matriz-composicion.md");
  writeFileSync(dest, out.join("\n"), "utf-8");
  console.log(`\nEscrito: ${dest}\nCoste: metadata->>'run_id' = '${runId}'`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
