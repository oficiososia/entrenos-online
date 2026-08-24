/**
 * LA REJILLA DE UNA CELDA, GENERADA EN VIVO EN LAS TRES DISCIPLINAS.
 *
 * Hasta hoy sólo se había ejecutado sobre NATACIÓN (21 llamadas `workout_ladder`
 * el 2026-08-14/15, todas de nado). Ni una de ciclismo ni de carrera. Este arnés
 * cierra ese hueco por la ruta viva:
 *
 *   1. `proponerMatrizCelda` — la server action REAL — construye el esqueleto
 *      con los parámetros MEDIDOS de sus peldaños (grano, pieza mínima y máxima,
 *      escalón del nivel) y con el TECHO del nivel siguiente leído de la base.
 *      Los arneses anteriores (`scripts/eval/rejilla-celda-2d.ts`) escribían
 *      `minPiece`/`maxPiece`/`POOL` a mano, que es justo lo que él prohibió.
 *   2. `generateCellMatrix` — el LLM pone SOLO el recupero.
 *   3. `verifyCell` (dentro del generador) + `casillasRepetidas` verifican cada
 *      casilla contra su forma, su fila, su columna y la notación.
 *
 * NO ESCRIBE NADA EN EL CATÁLOGO. Sí registra el coste en `ai_usage` con
 * `metadata.run_id` para poder leerlo después.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json scripts/eval/_rejilla-3d-vivo.ts
 *
 * Env:
 *   LADDER_MODEL (def. gpt-5.6-terra)
 *   CASOS        etiquetas separadas por coma (def. todas)
 *   RUN_ID       para reusar un identificador
 */

import * as dotenv from "dotenv";
import * as path from "node:path";
import { writeFileSync } from "node:fs";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";
import { generateCellMatrix, casillasRepetidas } from "@/lib/ai/cell-matrix-generator";
import type { MatrizCeldaOk } from "@/lib/library/matriz-celda";
import type { DisciplineCode } from "@/lib/workouts/parser";

const MODEL = process.env.LADDER_MODEL ?? "gpt-5.6-terra";
const COACH_USER_ID = "9388b85d-83e4-49c9-8627-af64c789cb37";
const RUN_ID = process.env.RUN_ID ?? `rejilla3d-${Date.now().toString(36)}`;

interface Caso {
  etiqueta: string;
  blockId: number;
  /** `workouts.id` de la semilla; si falta, el peldaño de `variation_index` 1. */
  semillaId?: number;
  porQue: string;
}

const CASOS: Caso[] = [
  {
    etiqueta: "BICI-Z4-PUERTO-N10",
    blockId: 21,
    porQue:
      "ciclismo·Z4·desarrollo_activar·N10. Su escalera es una rejilla ya: dos rampas de continuidad " +
      "(6x8'→4x12'→3x17'→2x25'→50' y 6x10'→4x15'→3x20'→2x30'→60'). Mide en SEGUNDOS y lleva contexto de " +
      "PUERTO, así que activa la rama `sClimb` del tope continuo. Al ser N10 no hay techo de nivel.",
  },
  {
    etiqueta: "BICI-Z6-CUESTA-N5",
    blockId: 149,
    porQue:
      "ciclismo·Z6·desarrollo_activar·N5. Peldaños ANIDADOS (`2x(6x1' cuesta 5-7% PZ6 r'=1'15 PZ2) r'=10'PZ1`), " +
      "el caso duro del parser. Tiene N6 poblado, así que el techo de nivel SÍ existe.",
  },
  {
    etiqueta: "CARRERA-Z3-N5",
    blockId: 5,
    porQue:
      "carrera·Z3·desarrollo_activar·N5. Es la celda de referencia del código (13.000 m) y mide en METROS, " +
      "no en segundos: sirve para comprobar la unidad. Techo = los 15.000 de su N6.",
  },
  {
    etiqueta: "CARRERA-Z4-N5",
    blockId: 27,
    porQue:
      "carrera·Z4·desarrollo_activar·N5. Mide en SEGUNDOS. Su escalera de 10 peldaños es `10x3'Z4` con el " +
      "recupero bajando de r=2' a r=30\": DIEZ peldaños de la MISMA forma. El eje de filas de la matriz sólo " +
      "puede anclarse en una continuidad.",
  },
  {
    etiqueta: "NADO-Z6-N5-CONTROL",
    blockId: 109,
    porQue:
      "natación·Z6·desarrollo_activar·N5, de CONTROL: misma zona y mismo objetivo que el caso de bici, para " +
      "comparar las tres disciplinas con el mismo arnés y el mismo modelo. Mide en METROS y es la única " +
      "disciplina con piso de descanso medido, así que es la única donde esa comprobación puede ejecutarse.",
  },
];

function sb(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

async function main() {
  const supabase = sb();
  const pedidos = process.env.CASOS
    ? new Set(process.env.CASOS.split(",").map((s) => s.trim()))
    : null;
  const casos = CASOS.filter((c) => !pedidos || pedidos.has(c.etiqueta));

  const out: string[] = [];
  out.push(`# La rejilla de una celda en LAS TRES DISCIPLINAS — generada en vivo\n`);
  out.push(
    `Modelo **${MODEL}** · \`metadata.run_id = '${RUN_ID}'\` · usuario de coste: el entrenador.\n\n` +
      `La FORMA la pone la aritmética (\`lib/workouts/cell-matrix.ts\`, con los parámetros MEDIDOS de sus ` +
      `peldaños por \`lib/library/matriz-celda.ts\`); el LLM **solo pone el recupero**. Cada casilla se ` +
      `verifica con \`verifyCell\` contra su forma, su fila, su columna y la notación.\n`,
  );
  console.log(`modelo=${MODEL} · run_id=${RUN_ID}\n`);

  for (const caso of casos) {
    console.log(`── ${caso.etiqueta} (bloque ${caso.blockId})`);
    out.push(`\n---\n\n## ${caso.etiqueta}\n`);
    out.push(`${caso.porQue}\n`);

    const { data: peldanos, error } = await supabase
      .from("workouts")
      .select("id, description, variation_index")
      .eq("block_id", caso.blockId)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true });
    if (error) throw error;
    if (!peldanos || peldanos.length === 0) {
      out.push(`**El bloque ${caso.blockId} no tiene peldaños.**\n`);
      continue;
    }
    const semillaId = caso.semillaId ?? peldanos[0]!.id;

    const res = await proponerMatrizCelda({ workout_id: semillaId });
    if (!res.ok) {
      out.push(`**La server action falló:** ${res.error}\n`);
      console.log(`   ACCIÓN FALLÓ: ${res.error}`);
      continue;
    }
    const { coordenada, matriz } = res.data;
    out.push(
      `\`${coordenada.disciplina}\` · \`${coordenada.zona}\` · \`${coordenada.objetivo}\` · **N${coordenada.nivel}** ` +
        `· bloque ${coordenada.blockId} · ${res.data.peldanos} peldaños.\n`,
    );

    out.push(`### Su escalera (las anclas del eje de filas)\n`);
    for (const p of peldanos) {
      out.push(`${p.variation_index}. \`${(p.description ?? "").trim()}\``);
    }
    out.push("");

    if (!matriz.medible) {
      out.push(`### ❌ NO MEDIBLE\n\n${matriz.motivo}\n`);
      console.log(`   NO MEDIBLE: ${matriz.motivo}`);
      continue;
    }
    const m = matriz as MatrizCeldaOk;

    /* ── Parámetros, todos con procedencia ───────────────────────────────── */
    out.push(`### Los parámetros, medidos de sus peldaños\n`);
    out.push(`| Parámetro | Valor | De dónde sale |`);
    out.push(`|---|---|---|`);
    const P = m.parametros;
    const fila = (k: string, v: unknown, proc: string) =>
      out.push(`| ${k} | \`${v}\` | ${proc.replace(/\n/g, " ").replace(/\|/g, "\\|")} |`);
    fila("unidad de la celda", m.semilla.unidad, "`measureHardness(...).unit` sobre la semilla");
    fila("volumen base", `${m.semilla.volumen} ${m.semilla.unidad}`, `medido en ${coordenada.zona} sobre \`${m.semilla.texto}\``);
    fila("grano (quantum)", P.quantum.valor, P.quantum.procedencia);
    fila("pieza mínima", P.minPiece.valor, P.minPiece.procedencia);
    fila("pieza máxima", P.maxPiece.valor, P.maxPiece.procedencia);
    fila("tope de repeticiones", P.maxReps.valor, P.maxReps.procedencia);
    fila("escalón de volumen", `+${(P.escalon.valor * 100).toFixed(1)}%`, P.escalon.procedencia);
    fila("filas propuestas", P.filas.valor, P.filas.procedencia);
    fila("techo del nivel", P.techoVolumen.valor ?? "sin techo", P.techoVolumen.procedencia);
    out.push("");

    /* ── El eje de volumen ───────────────────────────────────────────────── */
    out.push(`### El eje de volumen (columnas)\n`);
    out.push(`| Columna | Volumen | Escalón pedido | Escalón real | Formas | Filas que sobreviven | Tope |`);
    out.push(`|---|---|---|---|---|---|---|`);
    m.pasos.forEach((p, i) => {
      out.push(
        `| ${i + 1} | ${p.volume} ${m.semilla.unidad} | ${p.nominal === 0 ? "base" : `+${(p.nominal * 100).toFixed(1)}%`} | ` +
          `${p.nominal === 0 ? "—" : `+${(p.real * 100).toFixed(1)}%`} | ${p.shapes} | ${p.aligned ?? "—"} | ` +
          `${p.topeDeNivel ? "⛔ detenido" : ""} |`,
      );
    });
    out.push("");

    /* ── El esqueleto ────────────────────────────────────────────────────── */
    const sk = m.esqueleto;
    out.push(`### El esqueleto (${sk.rows.length} filas × ${sk.volumes.length} columnas) — pura aritmética\n`);
    out.push(`| Fila (continuidad) | ${sk.volumes.map((v) => `${v} ${m.semilla.unidad}`).join(" | ")} |`);
    out.push(`|---|${sk.volumes.map(() => "---").join("|")}|`);
    sk.rows.forEach((row) => {
      const cs = row.cells.map((c) =>
        c === null ? "—" : `\`${c.reps}x${c.piece}\`${c.volumeDeviation > 1e-9 ? ` _(${(c.volumeDeviation * 100).toFixed(1)}%)_` : ""}`,
      );
      out.push(`| ${row.targetContinuity.toFixed(3)} | ${cs.join(" | ")} |`);
    });
    out.push("");
    out.push(`Su semilla \`${m.semilla.texto}\` (continuidad ${m.semilla.continuidad.toFixed(3)}): ` +
      `${m.semillaEnLaMatriz ? `casilla (fila ${m.semillaEnLaMatriz.fila}, col ${m.semillaEnLaMatriz.col}).` : "**NO CABE en la rejilla.**"}\n`);
    out.push(`Contención de su escalera: **${m.contencion.conFila} de ${m.contencion.medibles}** peldaños medibles tienen fila ` +
      `(y ${m.contencion.conCasillaEnBase} tienen además casilla en la columna base).\n`);

    /* ── El LLM: solo el recupero ────────────────────────────────────────── */
    const referencias = peldanos.map((p) => (p.description ?? "").trim()).filter(Boolean);
    try {
      const t0 = Date.now();
      const prop = await generateCellMatrix(
        supabase,
        {
          discipline_code: coordenada.disciplina as DisciplineCode,
          zone_code: coordenada.zona,
          objective_code: coordenada.objetivo,
          level_n: coordenada.nivel,
          skeleton: sk,
          referencias,
        },
        {
          modelId: MODEL,
          usageUserId: COACH_USER_ID,
          usageMetadata: { run_id: RUN_ID, caso: caso.etiqueta, block_id: caso.blockId },
        },
      );
      const ms = Date.now() - t0;

      out.push(`### La matriz escrita (el LLM pone el recupero) — ${(ms / 1000).toFixed(1)} s, ${prop.citations} citas RAG\n`);
      const porClave = new Map(prop.cells.map((c) => [`${c.row}:${c.col}`, c]));
      out.push(`| Fila | ${sk.volumes.map((v) => `${v} ${m.semilla.unidad}`).join(" | ")} |`);
      out.push(`|---|${sk.volumes.map(() => "---").join("|")}|`);
      sk.rows.forEach((row, i) => {
        const cs = sk.volumes.map((_, j) => {
          if (!row.cells[j]) return "—";
          const c = porClave.get(`${i + 1}:${j + 1}`);
          if (!c) return "_(no devuelta)_";
          return `\`${c.text}\`${c.violaciones.length ? " ❌" : ""}${c.avisos.length ? " ⓘ" : ""}`;
        });
        out.push(`| ${row.targetContinuity.toFixed(3)} | ${cs.join(" | ")} |`);
      });
      out.push("");

      const malas = prop.cells.filter((c) => c.violaciones.length > 0);
      const gemelas = casillasRepetidas(
        prop.cells.map((c) => ({ row: c.row, col: c.col, text: c.text })),
        coordenada.disciplina as DisciplineCode,
        coordenada.zona,
      );
      out.push(
        `**Verificación (\`verifyCell\`): ${prop.cells.length - malas.length} de ${prop.cells.length} casillas cuadran.**` +
          ` Sin devolver: ${prop.faltantes.length}. Casillas gemelas: ${gemelas.length}.\n`,
      );
      for (const c of malas) {
        out.push(`- ❌ fila ${c.row}, col ${c.col} — \`${c.text}\`: ${c.violaciones.join(" · ")}`);
      }
      for (const c of prop.cells.filter((c) => c.avisos.length > 0)) {
        out.push(`- ⓘ fila ${c.row}, col ${c.col} — \`${c.text}\`: ${c.avisos.join(" · ")}`);
      }
      for (const g of gemelas) {
        out.push(`- ♊ misma forma \`${g.firma}\` en ${g.casillas.map((x) => `(${x.row},${x.col})`).join(", ")}`);
      }
      out.push("");
      out.push(`_Rationale del modelo: ${prop.rationale}_\n`);
      console.log(
        `   ${sk.rows.length}×${sk.volumes.length} · ${prop.cells.length} casillas · ${malas.length} con fallo · ` +
          `${prop.faltantes.length} sin devolver · ${gemelas.length} gemelas`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      out.push(`### ❌ FALLÓ la generación\n\n\`\`\`\n${msg}\n\`\`\`\n`);
      console.log(`   ERROR: ${msg}`);
    }

    /* ── Avisos de la ruta viva ──────────────────────────────────────────── */
    if (m.avisos.length > 0) {
      out.push(`### Avisos que emite la ruta viva\n`);
      for (const a of m.avisos) out.push(`- ${a}`);
      out.push("");
    }
  }

  const dest = path.resolve(process.cwd(), "scripts/eval/_rejilla-3d-vivo.md");
  writeFileSync(dest, out.join("\n"), "utf-8");
  console.log(`\nEscrito: ${dest}`);
  console.log(`Coste: select ... from ai_usage where metadata->>'run_id' = '${RUN_ID}'`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
