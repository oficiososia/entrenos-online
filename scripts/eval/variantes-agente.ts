/**
 * LAS TRES VARIANTES, CONSTRUIDAS POR EL AGENTE — la prueba EN VIVO, sobre SUS
 * piezas y contra el modelo real.
 *
 *   # 1. Reconocimiento: qué piezas hay y cuáles son los casos. CERO llamadas.
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/variantes-agente.ts --recon
 *
 *   # 2. En vivo: 3 bloques × (1 lectura + 3 modificaciones) = 12 llamadas.
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/variantes-agente.ts
 *
 *   # 3. Un solo caso, o una sola política de recorte:
 *   … variantes-agente.ts --caso=escalera --politica=quitar_activacion
 *
 * ── QUÉ ESCRIBE ──────────────────────────────────────────────────────────────
 * En BD: **NADA** salvo `ai_usage` (registro de coste, por el camino que ya
 * existe). Ni `workout_sessions`, ni `session_segments`, ni el
 * `default_warmup_session_id` de ningún bloque. En disco: el markdown para él.
 *
 * ── POR QUÉ `usageUserId` Y `run_id` ─────────────────────────────────────────
 * `recordAiUsage` resuelve el usuario del contexto de request y, fuera de él, se
 * rinde EN SILENCIO: sin `usageUserId` esto gastaría dinero real sin dejar
 * rastro en la pantalla de consumo. El `run_id` en `metadata` es lo que permite
 * volver y leer cuánto costó ESTA tanda.
 */

import "dotenv/config";
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  SEPARADOR_DE_SERIES,
  cargarPiezaDeCalentamiento,
  type PiezaDeCalentamiento,
} from "@/lib/ai/swim/warmup-piece-source";
import {
  construirVariantesConAgente,
  type ResultadoVariantesConAgente,
  type VarianteConstruida,
} from "@/lib/library/warmup-variants-por-agente";
import {
  PREGUNTA_ABIERTA_DEL_RECORTE,
  type PoliticaDeRecorte,
} from "@/lib/library/warmup-variants";
import {
  TAMANOS_MEDIDOS_DEL_HISTORICO,
  factorNivelCalentamiento,
  type DisciplinaConDoctrina,
} from "@/lib/library/warmup-doctrine";

const MODELO = process.env.WARMUP_MODEL ?? "gpt-5.6-terra";
/** El coach. El gasto se le imputa a él porque es su catálogo. */
const COACH = "9388b85d-83e4-49c9-8627-af64c789cb37";
const RUN_ID =
  process.env.WARMUP_RUN_ID ?? `cal-variantes-${Math.floor(Math.random() * 90000) + 10000}`;
const SALIDA = "scripts/eval/_variantes-agente.md";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/* ========================================================================== */
/* Los casos — piezas SUYAS, con el contexto sacado de SU texto                */
/* ========================================================================== */

interface Caso {
  clave: string;
  titulo: string;
  /**
   * Las piezas de las que sale el texto. Casi siempre UNA. Si son varias se
   * pegan con el mismo separador que usa la importación **y se dice que la unión
   * la hace este script**: fuera del agua su preparación y su activación viven
   * en piezas distintas del catálogo, y juntarlas es una decisión mía, no suya.
   */
  pieceIds: string[];
  disciplineCode: DisciplinaConDoctrina;
  /** Zona del principal. `null` cuando SU sesión no la declara: no se inventa. */
  mainZone: string | null;
  /** Volumen (m) o duración (s) del principal. */
  mainAmount: number | null;
  /**
   * Nivel del peldaño. **`null` a propósito en todos los casos**: sus piezas de
   * calentamiento se sembraron con `level_id` NULL y ponerles un nivel sería
   * inventarlo. Con factor 1, los tres destinos caen exactamente sobre la banda
   * que él eligió — que es lo que hay que enseñarle.
   */
  levelN: number | null;
  /** De dónde sale ese contexto. Se imprime: nada de números sin procedencia. */
  procedencia: string;
  /** Lo que viene detrás en su sesión, para la pregunta de la frontera. */
  textoPosterior?: string;
}

const CASOS: Caso[] = [
  {
    clave: "escalera",
    titulo: "NATACIÓN · SU ESCALERA DE LONGITUD — 50 → 100 → 200 → 400 (2.400 m, 6 usos)",
    pieceIds: ["16cf0f50-d48d-40da-b4c4-3329a458b602"],
    disciplineCode: "natacion",
    mainZone: "Z3",
    mainAmount: 800,
    levelN: null,
    procedencia:
      "Sesión del 2025-06-30 (y 5 repeticiones más). La zona y el tamaño del principal salen de SU propio texto: " +
      "`800 LOCOMOTOR Z1-Z3`. Nivel NULL: sus piezas se sembraron sin nivel y ponerle uno sería inventarlo.",
    textoPosterior: "800 LOCOMOTOR Z1-Z3 200Z1",
  },
  {
    clave: "material",
    titulo: "NATACIÓN · CON MATERIAL Y ESTILOS PEGADOS — AL M/ESP/BR … CR (1.200 m, 3 usos)",
    pieceIds: ["f51e191c-9f29-4039-9196-580a1f4a05dc"],
    disciplineCode: "natacion",
    mainZone: "Z4",
    mainAmount: 1000,
    levelN: null,
    procedencia:
      'Sesiones del 2024-08-02 / 08-09 / 08-16, tituladas «Z4» por él. El principal es `2x 10x50/10" Z4` = 1.000 m. ' +
      "El bloque #524 del catálogo (Z3 · desarrollo_activar · N1) apunta a esta misma pieza.",
    textoPosterior: '2x 10x50/10" Z4 200 AL ESP/Z1 4x50 PN 100 Z1',
  },
  {
    clave: "carrera-rodaje",
    titulo: "CARRERA · SU CALENTAMIENTO MÁS REPETIDO — `20'Z1` (19 veces en la temporada 25-26)",
    pieceIds: ["cea42daf-b27e-4a82-a784-9f05be7f66f5"],
    disciplineCode: "carrera",
    mainZone: "Z4",
    mainAmount: 1200,
    levelN: null,
    procedencia:
      "Pieza `Preparación carrera · 20'Z1`, 19 usos, con la nota «Literal del entrenador, sin normalizar». " +
      "La coordenada (Z4, 20' de principal) sale del bloque real #23 de su catálogo. " +
      "⚠️ La ASOCIACIÓN entre ese bloque y esta pieza la hace este script: en la BD los 226 bloques de carrera " +
      "apuntan TODOS a la misma pieza semilla (`rampa progresiva 15'`), que no la escribió él.",
  },
  {
    clave: "carrera-completo",
    titulo: "CARRERA · SU RODAJE + SUS PROGRESIVOS — `20'Z1` + `6x40\" progresivos` (19 y 13 usos)",
    pieceIds: [
      "cea42daf-b27e-4a82-a784-9f05be7f66f5",
      "3ecc4bcd-100b-47e9-b169-453c00de5bc2",
    ],
    disciplineCode: "carrera",
    mainZone: "Z4",
    mainAmount: 1200,
    levelN: null,
    procedencia:
      "Las DOS piezas son suyas y literales (`Preparación carrera · 20'Z1`, 19 usos; `Activación carrera · " +
      '6x40" progresivos`, 13 usos). **La unión la hago yo**: fuera del agua su preparación y su activación viven ' +
      "en piezas SEPARADAS del catálogo y ningún bloque las junta. Se prueban juntas porque es la única forma de " +
      "ver si el agente respeta la regla de que la parte intensa no crece — con `20'Z1` a secas no hay parte intensa " +
      "que respetar. La coordenada (Z4, 20') sale del bloque real #23.",
  },
];

/* ========================================================================== */
/* Reconocimiento — CERO llamadas al modelo                                   */
/* ========================================================================== */

/** ids de disciplina en la BD. Se leen, no se cablean a ciegas. */
async function idsDeDisciplina(): Promise<Record<string, number>> {
  const { data, error } = await db.from("disciplines").select("id, code");
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((d) => [d.code, d.id]));
}

/**
 * Qué BLOQUES reales tienen calentamiento asociado, con su zona y su tamaño.
 *
 * Hace falta porque la coordenada de un caso (zona del principal, volumen,
 * nivel) tiene que salir de una fila suya y no de mi cabeza. Solo lectura.
 */
async function reconBloques(disciplineId: number, code: string) {
  const { data, error } = await db
    .from("workout_blocks")
    .select(
      "id, name, default_warmup_session_id, zone_volume_meters, zone_volume_seconds, target_volume_meters, target_duration_seconds, zones(code), athlete_levels(n)",
    )
    .eq("discipline_id", disciplineId)
    .not("default_warmup_session_id", "is", null)
    .limit(1000);
  if (error) {
    console.error(`✖ bloques de ${code}: ${error.message}`);
    return;
  }
  const filas = (data ?? []) as unknown as Array<{
    id: number;
    name: string | null;
    default_warmup_session_id: string;
    zone_volume_seconds: number | null;
    target_duration_seconds: number | null;
    zone_volume_meters: number | null;
    target_volume_meters: number | null;
    zones: { code: string } | null;
    athlete_levels: { n: number } | null;
  }>;
  console.log(`  bloques de ${code} CON calentamiento asociado: ${filas.length}`);
  for (const f of filas.slice(0, 10)) {
    console.log(
      `     bloque #${f.id} «${f.name ?? "sin nombre"}» zona=${f.zones?.code ?? "—"} N${f.athlete_levels?.n ?? "?"} ` +
        `s=${f.zone_volume_seconds ?? f.target_duration_seconds ?? "—"} m=${f.zone_volume_meters ?? f.target_volume_meters ?? "—"} ` +
        `→ pieza ${f.default_warmup_session_id}`,
    );
  }
}

async function recon() {
  const ids = await idsDeDisciplina();
  console.log("disciplinas:", JSON.stringify(ids), "\n");

  for (const code of ["natacion", "carrera", "ciclismo"] as const) {
    const disciplineId = ids[code];
    if (disciplineId == null) {
      console.log(`— ${code}: no existe en \`disciplines\`.\n`);
      continue;
    }
    const { data, error } = await db
      .from("workout_sessions")
      .select("id, name, piece_kind, historical_uses, session_segments(position, custom_description)")
      .in("piece_kind", ["preparation", "activation", "warmup"])
      .eq("discipline_id", disciplineId)
      .limit(500);
    if (error) {
      console.error(`✖ ${code}: la consulta falló: ${error.message}`);
      continue;
    }
    const filas = (data ?? []) as unknown as Array<{
      id: string;
      name: string | null;
      historical_uses: number | null;
      session_segments: Array<{ position: number; custom_description: string | null }>;
    }>;
    const conVarias = filas.filter((f) => (f.session_segments?.length ?? 0) > 1);
    console.log(
      `${code}: ${filas.length} piezas de calentamiento · con MÁS de una serie: ${conVarias.length}`,
    );
    // ⚠️ HALLAZGO (2026-08-19): en CARRERA y CICLISMO **ninguna** pieza tiene más
    // de una serie. No es un fallo del filtro: sus calentamientos fuera del agua
    // son de 1,5 tramos de media y la importación los guardó en una sola fila.
    // Por eso aquí se listan TODAS y no solo las de varias series — si no,
    // carrera saldría vacía y parecería que no hay piezas.
    const aListar = conVarias.length > 0 ? conVarias : filas;
    if (conVarias.length === 0) {
      console.log(
        "  ⚠ NINGUNA tiene más de una serie: sus calentamientos fuera del agua son de un solo tramo. Se listan todas.",
      );
    }
    for (const f of aListar
      .sort((a, b) => (b.historical_uses ?? 0) - (a.historical_uses ?? 0))
      .slice(0, 12)) {
      const t = (f.session_segments ?? [])
        .slice()
        .sort((a, b) => a.position - b.position)
        .map((s) => s.custom_description?.trim())
        .filter(Boolean)
        .join(" · ");
      const marca = CASOS.find((c) => c.pieceIds.includes(f.id));
      console.log(
        `${marca ? `  → [${marca.clave}] ` : "     "}#${f.id} usos=${f.historical_uses ?? 0} series=${f.session_segments.length} «${f.name ?? "sin nombre"}»`,
      );
      console.log(`        ${t}`);
    }
    await reconBloques(disciplineId, code);
    console.log("");
  }
}

/* ========================================================================== */
/* Cargar el texto de partida — una pieza, o varias declaradas                */
/* ========================================================================== */

/**
 * Junta N piezas suyas en un solo texto, DICIENDO quién hizo cada costura.
 *
 * Con una sola pieza es `cargarPiezaDeCalentamiento` tal cual. Con varias, la
 * unión es de este script y la nota de procedencia lo dice — porque no es lo
 * mismo que la frontera la pusiera la importación de su histórico a que la
 * ponga yo para poder probar algo.
 */
async function cargarPiezas(
  ids: readonly string[],
): Promise<{ pieza: PiezaDeCalentamiento | null; error: string | null }> {
  const piezas: PiezaDeCalentamiento[] = [];
  for (const id of ids) {
    const { pieza, error } = await cargarPiezaDeCalentamiento(db, id);
    if (!pieza) return { pieza: null, error };
    piezas.push(pieza);
  }
  if (piezas.length === 1) return { pieza: piezas[0], error: null };
  const series = piezas.flatMap((p) => p.series);
  return {
    pieza: {
      id: piezas.map((p) => p.id).join(" + "),
      nombre: piezas.map((p) => p.nombre ?? "sin nombre").join(" + "),
      pieceKind: piezas[0].pieceKind,
      usosHistoricos: Math.min(...piezas.map((p) => p.usosHistoricos ?? 0)),
      series,
      textoCrudo: series.join(SEPARADOR_DE_SERIES),
      notaDeProcedencia:
        `El texto de cada una de las ${series.length} serie(s) es suyo, VERBATIM. ` +
        `⚠️ La unión de las ${piezas.length} piezas la hace ESTE SCRIPT, no él ni la importación: en el catálogo ` +
        `viven separadas y ningún bloque las junta.`,
    },
    error: null,
  };
}

/* ========================================================================== */
/* Volcado                                                                    */
/* ========================================================================== */

const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
const ICONO = { ok: "✔", aviso: "⚠", no_aplica: "–" } as const;

function unidadLarga(u: "m" | "s", v: number | null): string {
  if (v == null) return "—";
  return u === "m" ? `${v} m` : `${v} s (${Math.round(v / 60)}')`;
}

function varianteMarkdown(r: ResultadoVariantesConAgente, v: VarianteConstruida): string {
  const u = v.unidad;
  const l: string[] = [];
  l.push(
    `### ${v.etiqueta.toUpperCase()} — ${v.papel === "referencia" ? "**LA REFERENCIA**" : "excepción (se pide con motivo)"}` +
      `${v.estado === "rechazada" ? " · ✖ RECHAZADA por doctrina dura" : ""}`,
  );
  l.push("");
  if (v.motivoRechazo) {
    l.push(`> ✖ **${v.motivoRechazo}**`);
    l.push("");
  }
  l.push("```");
  l.push(v.texto ?? "(no construida)");
  l.push("```");
  l.push("");
  l.push(
    `**Destino ${unidadLarga(u, v.objetivo)} → ha salido ${unidadLarga(u, v.total)}**` +
      (v.minutos != null ? ` · ≈${v.minutos}'` : "") +
      ` · tope de la parte intensa ${unidadLarga(u, v.topeDeActivacion)} (el MISMO para las tres)` +
      ` · **${v.conservados} de ${v.tramos} tramos LITERALES**`,
  );
  l.push("");
  l.push(`_${v.resumenDelCambio ?? "—"}_`);
  l.push("");
  l.push(`_Sin tocar: ${v.loQueNoHeTocado ?? "—"}_`);
  l.push("");
  l.push(
    `**¿Se ha hecho lo que se pidió?** ${v.cumplida === true ? "✔ SÍ" : v.cumplida === false ? "✖ NO" : "– no medible"} — ${esc(v.verificacion)}`,
  );
  l.push("");
  l.push("**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)");
  l.push("");
  l.push(`| | Antes | Después | ${u} |`);
  l.push("|---|---|---|---|");
  const marca = { conservado: "=", modificado: "~", anadido: "+", quitado: "−" } as const;
  for (const f of v.diff) {
    l.push(
      `| ${marca[f.cambio]} | ${f.antes ? `\`${esc(f.antes)}\`` : "—"} | ${
        f.despues ? `\`${esc(f.despues)}\`` : "—"
      } | ${f.cantidadAntes ?? "—"} → ${f.cantidadDespues ?? "—"} |`,
    );
  }
  l.push("");
  l.push("**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)");
  l.push("");
  l.push("| | Comprobación | Veredicto |");
  l.push("|---|---|---|");
  for (const c of v.comprobaciones) {
    l.push(`| ${ICONO[c.estado]} | ${c.dura ? `**${c.titulo}**` : c.titulo} | ${esc(c.detalle)} |`);
  }
  l.push("");
  l.push(`> **Por qué este tamaño:** ${v.porQue}`);
  l.push(">");
  l.push(`> **Para qué es:** ${v.paraQue}`);
  l.push("");
  for (const a of v.avisos) l.push(`> ⚠ ${a}`);
  if (v.avisos.length > 0) l.push("");
  return l.join("\n");
}

function casoMarkdown(
  caso: Caso,
  pieza: PiezaDeCalentamiento,
  r: ResultadoVariantesConAgente,
): string {
  const u = r.unidad;
  const l: string[] = [];
  l.push(`## ${caso.titulo}`);
  l.push("");
  l.push(
    `Pieza \`${pieza.id}\` · ${pieza.usosHistoricos ?? 0} usos · ${pieza.series.length} series · ` +
      `${caso.disciplineCode} · principal ${caso.mainZone ?? "sin zona"} · ` +
      `nivel ${caso.levelN != null ? `N${caso.levelN}` : "NULL (no consta ⇒ factor 1)"}`,
  );
  l.push("");
  l.push(`> ${caso.procedencia}`);
  l.push(">");
  l.push(`> ${pieza.notaDeProcedencia}`);
  l.push("");

  l.push("### Su calentamiento, tal cual");
  l.push("");
  l.push("```");
  l.push(pieza.textoCrudo);
  l.push("```");
  l.push("");

  if (r.status !== "ok") {
    l.push(`> ✖ **No hay tres variantes que construir:** ${r.question}`);
    l.push("");
    return l.join("\n");
  }

  l.push(`_${r.lecturaGlobal ?? ""}_`);
  l.push("");
  l.push(
    `**Mide ${unidadLarga(u, r.totalDePartida)}.** Banda del peldaño [${r.banda!.min}, ${r.banda!.max}] ${u}, ` +
      `objetivo ${r.objetivoDelPeldano} ${u} (factor de nivel ${r.factorNivel.toFixed(2)} sobre TODO el volumen).`,
  );
  l.push("");
  if (r.avisosDeLaLectura.length > 0) {
    l.push("Avisos de la LECTURA (deterministas, sobre su texto):");
    l.push("");
    for (const a of r.avisosDeLaLectura) l.push(`> ⚠ ${a}`);
    l.push("");
  }

  l.push("### Los tres destinos, y de dónde salen");
  l.push("");
  l.push(`| Variante | Papel | Destino | Ha salido | Tramos literales | ¿Cumple? |`);
  l.push("|---|---|---|---|---|---|");
  for (const v of r.variantes) {
    l.push(
      `| ${v.etiqueta} | ${v.papel === "referencia" ? "**referencia**" : "excepción"} | ${unidadLarga(u, v.objetivo)} | ` +
        `${unidadLarga(u, v.total)} | ${v.conservados}/${v.tramos} | ${
          v.cumplida === true ? "✔" : v.cumplida === false ? "✖" : "–"
        } |`,
    );
  }
  l.push("");
  if (r.avisos.length > 0) {
    for (const a of r.avisos) l.push(`> ⚠ ${a}`);
    l.push("");
  }

  for (const v of r.variantes) l.push(varianteMarkdown(r, v));
  return l.join("\n");
}

/* ========================================================================== */
/* Coste real leído de ai_usage                                               */
/* ========================================================================== */

async function leerCoste(runId: string) {
  const { data, error } = await db
    .from("ai_usage")
    .select("task, tool, model, prompt_tokens, completion_tokens, cost_usd, metadata, created_at")
    .eq("user_id", COACH)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    console.error("[coste] no se pudo leer ai_usage:", error.message);
    return { filas: [], total: 0 };
  }
  const filas = (data ?? []).filter(
    (r) => (r.metadata as { run_id?: string } | null)?.run_id === runId,
  );
  const total = filas.reduce((a, r) => a + Number(r.cost_usd ?? 0), 0);
  return { filas, total };
}

/* ========================================================================== */

async function main() {
  // `--pieza=<uuid>` enseña UNA pieza entera. Cero llamadas al modelo. Existe
  // porque los bloques apuntan a piezas por id y hay que poder ver qué hay
  // detrás antes de meterla en un caso.
  const verPieza = process.argv.find((a) => a.startsWith("--pieza="))?.slice("--pieza=".length);
  if (verPieza) {
    const { data, error } = await db
      .from("workout_sessions")
      .select("id, name, kind, piece_kind, discipline_id, historical_uses, notes")
      .eq("id", verPieza)
      .maybeSingle();
    if (error) console.error(`✖ ${error.message}`);
    else console.log(JSON.stringify(data, null, 2));
    const { pieza, error: e2 } = await cargarPiezaDeCalentamiento(db, verPieza);
    console.log(pieza ? `\ntexto: ${pieza.textoCrudo}\nseries: ${pieza.series.length}` : `✖ ${e2}`);
    return;
  }

  if (process.argv.includes("--recon")) {
    await recon();
    return;
  }

  const soloCaso = process.argv.find((a) => a.startsWith("--caso="))?.slice("--caso=".length);
  const politica = (process.argv
    .find((a) => a.startsWith("--politica="))
    ?.slice("--politica=".length) ?? "proporcional") as PoliticaDeRecorte;
  const casos = soloCaso ? CASOS.filter((c) => c.clave === soloCaso) : CASOS;
  if (soloCaso && casos.length === 0) {
    console.error(
      `✖ no hay ningún caso «${soloCaso}» (hay: ${CASOS.map((c) => c.clave).join(", ")})`,
    );
    return;
  }

  console.log(`run_id=${RUN_ID} · modelo=${MODELO} · política de recorte=${politica}`);
  const secciones: string[] = [];
  let nVariantes = 0;
  let nCumplidas = 0;
  let nRechazadas = 0;
  let nLlamadas = 0;

  for (const caso of casos) {
    const { pieza, error } = await cargarPiezas(caso.pieceIds);
    if (!pieza) {
      console.error(`✖ ${caso.clave}: ${error}`);
      secciones.push(`## ${caso.titulo}\n\n> ✖ ${error}\n`);
      continue;
    }

    console.log(`\n→ [${caso.clave}] ${pieza.series.length} series · construyendo las tres…`);
    const r = await construirVariantesConAgente(
      db,
      {
        textoCrudo: pieza.textoCrudo,
        disciplineCode: caso.disciplineCode,
        mainZone: caso.mainZone,
        mainAmount: caso.mainAmount,
        levelN: caso.levelN,
        politicaDeRecorte: politica,
        textoPosterior: caso.textoPosterior ?? null,
        poolLengthM: 25,
      },
      {
        modelId: MODELO,
        usageUserId: COACH,
        usageMetadata: { run_id: RUN_ID, caso: caso.clave },
        usageTool: "eval_variantes_agente",
      },
    );
    nLlamadas += r.llamadas;

    if (r.status !== "ok") {
      console.log(`   ✖ ${r.question}`);
    } else {
      for (const v of r.variantes) {
        nVariantes++;
        if (v.cumplida === true) nCumplidas++;
        if (v.estado === "rechazada") nRechazadas++;
        console.log(
          `   ${v.etiqueta.padEnd(6)} destino ${v.objetivo} → ${v.total ?? "?"} ${v.unidad} · ` +
            `${v.conservados}/${v.tramos} literales · ` +
            `${v.cumplida === true ? "CUMPLIDA" : v.cumplida === false ? "NO cumplida" : "no medible"}` +
            `${v.estado === "rechazada" ? " · RECHAZADA" : ""} · ${Math.round(v.latenciaMs / 1000)} s`,
        );
      }
      for (const a of r.avisos) console.log(`   ⚠ ${a}`);
    }

    secciones.push(casoMarkdown(caso, pieza, r));
  }

  // ── Coste ────────────────────────────────────────────────────────────────
  await new Promise((res) => setTimeout(res, 2000)); // deja aterrizar los inserts
  const { filas, total } = await leerCoste(RUN_ID);
  console.log(
    `\nCOSTE (ai_usage, run_id=${RUN_ID}): ${filas.length} de ${nLlamadas} llamadas registradas · $${total.toFixed(4)}`,
  );
  for (const f of filas) {
    console.log(
      `  ${f.task}/${f.tool ?? "-"} ${f.model} in=${f.prompt_tokens} out=${f.completion_tokens} $${Number(f.cost_usd).toFixed(4)}`,
    );
  }

  const nado = TAMANOS_MEDIDOS_DEL_HISTORICO.natacion!;
  const carrera = TAMANOS_MEDIDOS_DEL_HISTORICO.carrera!;
  const cabecera = [
    "# Las TRES VARIANTES, construidas por el AGENTE — en vivo, sobre tus piezas",
    "",
    `Modelo **${MODELO}** · \`run_id=${RUN_ID}\` · ${filas.length} llamadas · **$${total.toFixed(4)}**`,
    "",
    "> *«Respecto a los calentamientos, usamos agentes que modifiquen los calentamientos entendiendo el concepto del calentamiento y cómo se trabaja.»* — tú, 2026-08-19",
    "",
    "> **Modo propuesta: CERO escrituras en el catálogo.** Nada de esto está guardado; lo único escrito en BD es el registro de coste en `ai_usage`.",
    "",
    `**${nVariantes} variantes construidas** · ${nCumplidas} con la instrucción cumplida · ${nRechazadas} rechazadas por doctrina dura`,
    "",
    "## Qué es esto y en qué se diferencia de multiplicar",
    "",
    "El tamaño de cada variante ya lo daba la aritmética. Lo que un número NO sabe es **qué parte de la pieza se toca**, y eso es lo que hace el agente:",
    "",
    "| | La regla | De dónde sale |",
    "|---|---|---|",
    "| **Larga** | crece SOLO en rodaje suave; la activación NO escala con el tamaño | Tomaras & MacIntosh 2011: los dos protocolos se diferenciaban en 4 sprints contra 1, no en los minutos de rodar suave (par evocado 86,5% vs 94,6%, −6,7% de potencia pico) |",
    "| **Media** | es LA REFERENCIA: se toca lo mínimo | tu decisión del 2026-08-19; es contra ella contra la que se compara el pulso del calentamiento de una semana a otra |",
    "| **Corta** | **decisión tuya pendiente** — ver abajo | por defecto, la conservadora |",
    "| Las tres | tu MECÁNICA: `2x400` pasa a `1x400` y `/10\"` a `/15\"`; crecer es AÑADIR series | tu regla literal, y lo que hizo el agente al escalar a N3 |",
    "",
    "## ⚠️ LA DECISIÓN QUE NO HE TOMADO: de dónde recorta la CORTA",
    "",
    `**${PREGUNTA_ABIERTA_DEL_RECORTE.pregunta}**`,
    "",
    "| Opción | Qué dice | Procedencia |",
    "|---|---|---|",
    `| \`proporcional\`${politica === "proporcional" ? " ← **el aplicado aquí**" : ""} | quitar del rodaje, la activación intacta | ${esc(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.proporcional)} |`,
    `| \`quitar_activacion\`${politica === "quitar_activacion" ? " ← **el aplicado aquí**" : ""} | fuera la activación | ${esc(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.quitar_activacion)} |`,
    `| \`mas_activacion\`${politica === "mas_activacion" ? " ← **el aplicado aquí**" : ""} | menos rodaje y MÁS activación | ${esc(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.mas_activacion)} |`,
    "",
    `> **Lo que NO está en disputa:** ${PREGUNTA_ABIERTA_DEL_RECORTE.loQueNoEstaEnDisputa}`,
    ">",
    "> El defecto es el CONSERVADOR y se dice: elegirlo por ti sería fabricar doctrina tuya. Cambiarlo es una línea (`POLITICA_DE_RECORTE_POR_DEFECTO`).",
    "",
    "## Los tamaños, MEDIDOS de tu histórico (no elegidos por el agente)",
    "",
    "| Disciplina | Corto | Medio | Largo | n | Cómo se midió |",
    "|---|---|---|---|---|---|",
    `| Natación | ${nado.modas.corta} m | ${nado.modas.media} m | ${nado.modas.larga} m | ${nado.n} | ${esc(nado.procedencia)} |`,
    `| Carrera | ${carrera.modas.corta} s | ${carrera.modas.media} s | ${carrera.modas.larga} s | ${carrera.n} | ${esc(carrera.procedencia)} |`,
    "| Ciclismo | — | — | — | 12 | **SIN DATO.** De tus 124 sesiones de bici emitibles, 93 no llevan calentamiento. Se prestan los factores de carrera y se marca `PENDIENTE`. |",
    "",
    "El destino de cada variante NO es esa moda a secas: es **la banda del peldaño × el factor de nivel × el factor de la variante**, en ese orden. El nivel se acota a tu banda (la banda es tuya y el nivel no la rompe); la variante SÍ puede salirse, y cuando lo hace lo DECLARA.",
    "",
    "| Nivel | Factor | Objetivo en natación |",
    "|---|---|---|",
    ...[1, 3, 5, 8, 10].map((n) => {
      const f = factorNivelCalentamiento(n);
      const obj = Math.round(Math.min(Math.max(1600 * f, 1300), 2100));
      return `| N${n} | ${f.toFixed(2)} | ${obj} m |`;
    }),
    "",
  ].join("\n");

  const salida = soloCaso
    ? SALIDA.replace(/\.md$/, `-${soloCaso}-${politica}.md`)
    : politica !== "proporcional"
      ? SALIDA.replace(/\.md$/, `-${politica}.md`)
      : SALIDA;
  writeFileSync(salida, `${cabecera}\n${secciones.join("\n")}\n`, "utf8");
  console.log(`\n→ ${salida}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
