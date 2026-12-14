/**
 * EL AGENTE DE CALENTAMIENTOS — la prueba EN VIVO, contra el modelo real.
 *
 *   # 1. Reconocimiento: qué piezas hay y cuáles son los casos. CERO llamadas.
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/calentamiento-agente.ts --recon
 *
 *   # 2. En vivo: 3 lecturas + 4 modificaciones = 7 llamadas al modelo.
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/calentamiento-agente.ts
 *
 * ── QUÉ ESCRIBE ──────────────────────────────────────────────────────────────
 * En BD: NADA salvo `ai_usage` (registro de coste). Ni `workout_sessions`, ni
 * `session_segments`, ni el `default_warmup_session_id` de nadie. En disco: el
 * markdown para el entrenador.
 *
 * ── POR QUÉ `usageUserId` Y `run_id` ─────────────────────────────────────────
 * `recordAiUsage` resuelve el usuario del contexto de request y, fuera de él, se
 * rinde EN SILENCIO: sin `usageUserId` esto gastaría dinero real sin dejar
 * rastro. El `run_id` en `metadata` es lo que permite volver y leer cuánto costó
 * ESTA tanda.
 */

import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  entenderCalentamiento,
  type ResultadoEntender,
} from "@/lib/ai/swim/warmup-understanding";
import {
  modificarCalentamiento,
  INSTRUCCIONES_DE_ADAPTACION,
  type ClaveInstruccion,
  type ResultadoModificacion,
} from "@/lib/ai/swim/warmup-modification";
import {
  cargarPiezaDeCalentamiento,
  type PiezaDeCalentamiento,
} from "@/lib/ai/swim/warmup-piece-source";
import {
  SWIM_WARMUP_SCALING,
  WARMUP_VOLUME_FLOOR_M,
  MAX_SERIES_ACTIVACION,
  factorNivelCalentamiento,
} from "@/lib/library/warmup-doctrine";

// `WARMUP_MODEL=produccion`: el modelo de la tarea en producción (`modelFor`, Claude desde el 14-dic).
const MODELO_PEDIDO = process.env.WARMUP_MODEL ?? "gpt-5.6-terra";
const MODELO: string | undefined = MODELO_PEDIDO === "produccion" ? undefined : MODELO_PEDIDO;
/** El coach. El gasto se le imputa a él porque es su catálogo. */
const COACH = "9388b85d-83e4-49c9-8627-af64c789cb37";
// `WARMUP_SIN_USAGE=1`: no apunta el coste en `ai_usage` a nombre del entrenador (la base es la de
// producción); el coste lo mide entonces quien envuelve el arnés (`claude-con-contador.ts`).
const USAGE_USER: string | undefined = process.env.WARMUP_SIN_USAGE ? undefined : COACH;
const RUN_ID =
  process.env.WARMUP_RUN_ID ?? `cal-agente-${Math.floor(Math.random() * 90000) + 10000}`;
// Informe GENERADO: cada pasada lo rehace entero. Va a `reports/` (no se
// versiona); hasta el 2026-10-11 se escribía junto al script, en scripts/eval/.
const SALIDA = "reports/eval/calentamiento-agente.md";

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
  pieceId: string;
  /** Zona del principal. `null` cuando SU sesión no la declara: no se inventa. */
  mainZone: string | null;
  mainVolumeM: number | null;
  /** De dónde sale ese contexto. Se imprime: nada de números sin procedencia. */
  procedencia: string;
  /** Lo que viene detrás en su sesión, para la pregunta de la frontera. */
  textoPosterior?: string;
  /** Modificaciones que se le piden a ESTA pieza. */
  modificaciones: Array<{ clave: ClaveInstruccion; argumento?: string; levelN?: number }>;
}

const CASOS: Caso[] = [
  {
    clave: "escalera",
    titulo: "SU ESCALERA DE LONGITUD — 50 → 100 → 200 → 400 (2.400 m, 6 usos en dos temporadas)",
    pieceId: "16cf0f50-d48d-40da-b4c4-3329a458b602",
    mainZone: "Z3",
    mainVolumeM: 800,
    procedencia:
      "Sesión del 2025-06-30 (y 5 repeticiones más). La zona y el tamaño del principal salen de SU propio texto: " +
      "`800 LOCOMOTOR Z1-Z3`. No se ha inventado ningún número.",
    // Hasta el 2026-08-16 esto empezaba por `100Z1 - 100 prog Z3`: era la cola
    // que la importación había CORTADO de la última serie. La migración
    // 20260816162840 la devolvió a su sitio, así que lo que viene detrás ya es
    // solo el principal y la vuelta a la calma — como en su literal.
    textoPosterior: '800 LOCOMOTOR Z1-Z3 200Z1',
    // «escalar_a_nivel» va aquí y no en un caso propio: la escalera es SU pieza
    // más repetida y con 2.400 m queda LEJOS del objetivo de N3 (banda 1.600 ×
    // factor 0,87 ≈ 1.390 m) — si el agente escala de verdad, se tiene que ver.
    modificaciones: [
      { clave: "menos_tiempo" },
      { clave: "mas_continuo" },
      { clave: "escalar_a_nivel", argumento: "N3", levelN: 3 },
    ],
  },
  {
    clave: "material",
    titulo: "CON MATERIAL Y ESTILOS PEGADOS — AL M/ESP/BR … CR (1.200 m, 3 usos)",
    pieceId: "f51e191c-9f29-4039-9196-580a1f4a05dc",
    mainZone: "Z4",
    mainVolumeM: 1000,
    procedencia:
      "Sesiones del 2024-08-02 / 08-09 / 08-16, tituladas «Z4» por él. El principal es `2x 10x50/10\" Z4` = 1.000 m.",
    textoPosterior: '2x 10x50/10" Z4 200 AL ESP/Z1 4x50 PN 100 Z1',
    modificaciones: [
      { clave: "cambiar_foco_tecnico", argumento: "rolido de cadera y respiración bilateral" },
    ],
  },
  {
    clave: "poyete",
    titulo: "CON SALIDAS DE POYETE — `2x100 salida y viraje tope` (1.600 m)",
    pieceId: "0aa757ee-1b2d-4685-a4fa-56d76e25df4a",
    mainZone: null,
    mainVolumeM: 1500,
    procedencia:
      "Sesión del 2024-12-10, titulada «GRUPO». SU texto NO declara zona del principal (`3x200 pull+palas 3x TOPE …`), " +
      "así que se pasa `null` y la regla de activación NO juzga — inventarle una zona sería fabricar una decisión suya. " +
      "Los 1.500 m del principal los ha sumado este script de su notación (600 + 900).",
    textoPosterior:
      '3x200 pull+palas 3x TOPE 4x25 nado c/40" 4x25 aletas c/35" 4x25 aletas palas c/30" 100 sv 300 sv',
    modificaciones: [{ clave: "sin_poyete" }],
  },
];

/* ========================================================================== */
/* Reconocimiento — CERO llamadas al modelo                                   */
/* ========================================================================== */

async function recon() {
  const { data, error } = await db
    .from("workout_sessions")
    .select(
      "id, name, piece_kind, historical_uses, session_segments(position, custom_description)",
    )
    .in("piece_kind", ["preparation", "activation", "warmup"])
    .eq("discipline_id", 1)
    .limit(500);
  if (error) throw error;

  const filas = (data ?? []) as unknown as Array<{
    id: string;
    piece_kind: string;
    historical_uses: number | null;
    session_segments: Array<{ position: number; custom_description: string | null }>;
  }>;

  const conVarias = filas.filter((f) => (f.session_segments?.length ?? 0) > 1);
  console.log(
    `Piezas de calentamiento de natación: ${filas.length} · con MÁS de una serie: ${conVarias.length}`,
  );
  console.log(
    "(Las de una sola serie son series sueltas, no calentamientos: el agente necesita la pieza entera.)\n",
  );

  for (const f of conVarias.sort((a, b) => (b.historical_uses ?? 0) - (a.historical_uses ?? 0))) {
    const t = (f.session_segments ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((s) => s.custom_description?.trim())
      .filter(Boolean)
      .join(" · ");
    const marca = CASOS.find((c) => c.pieceId === f.id);
    console.log(
      `${marca ? `→ [${marca.clave}] ` : "   "}#${f.id} usos=${f.historical_uses ?? 0} series=${f.session_segments.length}`,
    );
    console.log(`      ${t}`);
  }
}

/* ========================================================================== */
/* Volcado                                                                    */
/* ========================================================================== */

const ICONO = { ok: "✔", aviso: "⚠", no_aplica: "–" } as const;
const ESTADO_MOD = {
  aceptada: "✔ ACEPTADA",
  aceptada_con_reparos: "⚠ ACEPTADA CON REPAROS",
  rechazada: "✖ RECHAZADA",
} as const;

const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

function lecturaMarkdown(caso: Caso, pieza: PiezaDeCalentamiento, r: ResultadoEntender): string {
  const l: string[] = [];
  const lec = r.lectura;

  l.push(`## ${caso.titulo}`);
  l.push("");
  l.push(`Pieza \`${pieza.id}\` · ${pieza.usosHistoricos ?? 0} usos · ${pieza.series.length} series`);
  l.push("");
  l.push(`> ${caso.procedencia}`);
  l.push(`>`);
  l.push(`> ${pieza.notaDeProcedencia}`);
  l.push("");
  l.push("### Su texto, tal cual");
  l.push("");
  l.push("```");
  l.push(pieza.textoCrudo);
  l.push("```");
  if (caso.textoPosterior) {
    l.push("");
    l.push("Lo que viene detrás en su sesión (contexto que se le da al agente para la frontera):");
    l.push("");
    l.push("```");
    l.push(caso.textoPosterior);
    l.push("```");
  }
  l.push("");
  l.push("### Lo que el agente lee");
  l.push("");
  l.push(`_${lec.lecturaGlobal}_`);
  l.push("");
  l.push(
    `**Total leído:** ${lec.totalMetrosDeclarado ?? "?"} m · **activaciones:** ${lec.nActivaciones} · ` +
      `**escalera de longitud:** ${lec.esEscaleraDeLongitud ? "SÍ" : "no"} · ` +
      `**foco dominante:** ${lec.focoTecnicoDominante ?? "—"}`,
  );
  l.push("");
  l.push("| # | Papel | Tramo (VERBATIM) | m | Zona | Material | Estilos | Foco |");
  l.push("|---|---|---|---|---|---|---|---|");
  for (const [i, t] of lec.tramos.entries()) {
    l.push(
      `| ${i + 1} | ${t.papel} | \`${esc(t.textoOriginal)}\` | ${t.metros ?? "—"} | ${t.zona ?? "—"} | ${
        t.material.join(" ") || "—"
      } | ${t.estilos.join(" ") || "—"} | ${t.focoTecnico ? esc(t.focoTecnico) : "—"} |`,
    );
  }
  l.push("");
  if (lec.notaDeFrontera) {
    l.push(`> **La frontera:** ${lec.notaDeFrontera}`);
    l.push("");
  } else {
    l.push("> **La frontera:** el agente no ve ningún corte que parta una serie.");
    l.push("");
  }

  l.push("### Comprobaciones de la LECTURA (deterministas, sobre su texto)");
  l.push("");
  l.push("| | Comprobación | Veredicto |");
  l.push("|---|---|---|");
  for (const c of r.comprobaciones) {
    l.push(`| ${ICONO[c.estado]} | ${c.titulo} | ${esc(c.detalle)} |`);
  }
  l.push("");

  l.push("### Metros: el agente contra el parser (ninguno es oráculo)");
  l.push("");
  l.push("| Medida | Valor |");
  l.push("|---|---|");
  l.push(`| Sumando los tramos del agente | ${r.contraste.metrosDelAgente ?? "—"} m |`);
  l.push(`| Total que declara el agente | ${r.contraste.metrosDeclaradosPorElAgente ?? "—"} m |`);
  l.push(
    `| \`parseWorkoutDescription\` + \`summarizeWorkload\` | ${
      r.contraste.parserPudoLeer ? `${r.contraste.metrosDelParser ?? "—"} m` : "**no pudo leerlo**"
    } |`,
  );
  l.push(`| Regex de respaldo (\`metrosDelTexto\`) | ${r.contraste.metrosDeLaRegex ?? "—"} m |`);
  l.push("");
  if (r.contraste.discrepancias.length > 0) {
    for (const d of r.contraste.discrepancias) l.push(`> ⚠ ${d}`);
    l.push("");
  } else {
    l.push("> Las tres medidas coinciden.");
    l.push("");
  }
  return l.join("\n");
}

function modificacionMarkdown(m: ResultadoModificacion): string {
  const l: string[] = [];
  const inst = INSTRUCCIONES_DE_ADAPTACION[m.instruccion.clave];

  l.push(
    `### «${inst.etiqueta}${m.instruccion.argumento ? `: ${m.instruccion.argumento}` : ""}» — ${
      ESTADO_MOD[m.estado]
    }`,
  );
  l.push("");
  if (m.motivoRechazo) {
    l.push(`> ✖ **${m.motivoRechazo}**`);
    l.push("");
  }
  l.push("```");
  l.push(m.textoDespues);
  l.push("```");
  l.push("");
  l.push(
    `**${m.totalAntes ?? "?"} m → ${m.totalDespues ?? "?"} m**` +
      (m.banda ? ` · banda ${m.banda.min}-${m.banda.max} m, objetivo ${m.objetivoConNivel ?? m.banda.objetivo} m` : ""),
  );
  l.push("");
  l.push(`_${m.resumenDelCambio}_`);
  l.push("");
  l.push(`_Sin tocar: ${m.loQueNoHeTocado}_`);
  l.push("");

  l.push("**¿Se ha hecho lo que se pidió?** (medido, no confiado)");
  l.push("");
  l.push("| | Antes | Después | Veredicto |");
  l.push("|---|---|---|---|");
  l.push(
    `| ${m.verificacion.cumplida === true ? "✔" : m.verificacion.cumplida === false ? "✖" : "–"} | ${
      m.verificacion.medidaAntes ?? "—"
    } | ${m.verificacion.medidaDespues ?? "—"} | ${esc(m.verificacion.detalle)} |`,
  );
  l.push("");

  l.push("**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)");
  l.push("");
  l.push("| | Comprobación | Veredicto |");
  l.push("|---|---|---|");
  for (const c of m.comprobaciones) {
    l.push(
      `| ${ICONO[c.estado]} | ${c.dura ? `**${c.titulo}**` : c.titulo} | ${esc(c.detalle)} |`,
    );
  }
  l.push("");

  l.push("**Diff por tramos**");
  l.push("");
  l.push("| | Antes | Después | m |");
  l.push("|---|---|---|---|");
  const marca = { conservado: "=", modificado: "~", anadido: "+", quitado: "−" } as const;
  for (const f of m.diff) {
    l.push(
      `| ${marca[f.cambio]} | ${f.antes ? `\`${esc(f.antes)}\`` : "—"} | ${
        f.despues ? `\`${esc(f.despues)}\`` : "—"
      } | ${f.metrosAntes ?? "—"} → ${f.metrosDespues ?? "—"} |`,
    );
  }
  l.push("");
  for (const a of m.avisos) l.push(`> ⚠ ${a}`);
  if (m.avisos.length > 0) l.push("");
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
    .limit(300);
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
  if (process.argv.includes("--recon")) {
    await recon();
    return;
  }

  // `--caso=escalera` corre UN caso (y `--solo=escalar_a_nivel` una instrucción):
  // cada llamada cuesta dinero de verdad y probar una pieza no debe re-pagar todas.
  const soloCaso = process.argv.find((a) => a.startsWith("--caso="))?.slice("--caso=".length);
  const soloInstruccion = process.argv
    .find((a) => a.startsWith("--solo="))
    ?.slice("--solo=".length);
  const casos = soloCaso ? CASOS.filter((c) => c.clave === soloCaso) : CASOS;
  if (soloCaso && casos.length === 0) {
    console.error(`✖ no hay ningún caso «${soloCaso}» (hay: ${CASOS.map((c) => c.clave).join(", ")})`);
    return;
  }

  console.log(`run_id=${RUN_ID} · modelo=${MODELO ?? "produccion"}`);
  const secciones: string[] = [];
  let nLecturas = 0;
  let nModificaciones = 0;
  let nRechazadas = 0;
  let nIncumplidas = 0;

  for (const caso of casos) {
    const { pieza, error } = await cargarPiezaDeCalentamiento(db, caso.pieceId);
    if (!pieza) {
      console.error(`✖ ${caso.clave}: ${error}`);
      secciones.push(`## ${caso.titulo}\n\n> ✖ ${error}\n`);
      continue;
    }

    console.log(`\n→ [${caso.clave}] entendiendo ${pieza.series.length} series…`);
    const t0 = Date.now();
    const lectura = await entenderCalentamiento(
      db,
      {
        textoCrudo: pieza.textoCrudo,
        mainZone: caso.mainZone,
        textoPosterior: caso.textoPosterior ?? null,
        poolLengthM: 25,
        levelN: null,
      },
      {
        modelId: MODELO,
        usageUserId: USAGE_USER,
        usageMetadata: { run_id: RUN_ID, caso: caso.clave, fase: "entender" },
        usageTool: "eval_calentamiento_agente",
      },
    );
    nLecturas++;
    console.log(
      `   ${lectura.lectura.tramos.length} tramos en ${Math.round((Date.now() - t0) / 1000)} s · ` +
        `${lectura.avisos.length} aviso(s) de lectura`,
    );
    for (const a of lectura.avisos) console.log(`   ⚠ ${a}`);

    secciones.push(lecturaMarkdown(caso, pieza, lectura));

    const mods = soloInstruccion
      ? caso.modificaciones.filter((m) => m.clave === soloInstruccion)
      : caso.modificaciones;
    for (const mod of mods) {
      console.log(`   → modificando: ${mod.clave}${mod.argumento ? ` (${mod.argumento})` : ""}…`);
      const t1 = Date.now();
      const m = await modificarCalentamiento(
        db,
        {
          textoCrudo: pieza.textoCrudo,
          lectura: lectura.lectura,
          instruccion: { clave: mod.clave, argumento: mod.argumento ?? null },
          mainZone: caso.mainZone,
          mainVolumeM: caso.mainVolumeM,
          levelN: mod.levelN ?? null,
          poolLengthM: 25,
        },
        {
          modelId: MODELO,
          usageUserId: USAGE_USER,
          usageMetadata: { run_id: RUN_ID, caso: caso.clave, fase: "modificar", instruccion: mod.clave },
          usageTool: "eval_calentamiento_agente",
        },
      );
      nModificaciones++;
      if (m.estado === "rechazada") nRechazadas++;
      if (m.verificacion.cumplida === false) nIncumplidas++;
      console.log(
        `      ${ESTADO_MOD[m.estado]} · ${m.totalAntes ?? "?"} → ${m.totalDespues ?? "?"} m · ` +
          `instrucción ${m.verificacion.cumplida === true ? "CUMPLIDA" : m.verificacion.cumplida === false ? "NO cumplida" : "no medible"} · ` +
          `${Math.round((Date.now() - t1) / 1000)} s`,
      );
      secciones.push(modificacionMarkdown(m));
    }
  }

  // ── Coste ────────────────────────────────────────────────────────────────
  await new Promise((r) => setTimeout(r, 2000)); // deja aterrizar los inserts
  const { filas, total } = await leerCoste(RUN_ID);
  console.log(`\nCOSTE (ai_usage, run_id=${RUN_ID}): ${filas.length} llamadas · $${total.toFixed(4)}`);
  for (const f of filas) {
    console.log(
      `  ${f.task}/${f.tool ?? "-"} ${f.model} in=${f.prompt_tokens} out=${f.completion_tokens} $${Number(f.cost_usd).toFixed(4)}`,
    );
  }

  const b = SWIM_WARMUP_SCALING.bandaAbsoluta!;
  const cabecera = [
    "# El AGENTE de calentamientos — leído y modificado en vivo, sobre tus piezas",
    "",
    `Modelo **${MODELO ?? "produccion"}** · \`run_id=${RUN_ID}\` · ${filas.length} llamadas · **$${total.toFixed(4)}**`,
    "",
    `> *"El calentamiento no puede tener el mismo parser que el resto, sobre todo la natación: tiene que hacerlo un agente tipo swim-pro que entienda todo en su conjunto y después lo modifique."* — tú, 2026-08-16`,
    "",
    "> **Modo propuesta: CERO escrituras en el catálogo.** Nada de esto está guardado; lo único escrito en BD es el registro de coste en `ai_usage`.",
    "",
    `**${nLecturas} lecturas · ${nModificaciones} modificaciones** · ${nRechazadas} rechazadas por doctrina dura · ${nIncumplidas} con la instrucción NO cumplida`,
    "",
    "## Qué se comprueba, y sobre la SALIDA del modelo",
    "",
    "**Al ENTENDER** (nada de esto se le pregunta al modelo: se mide sobre tu texto)",
    "",
    "| Comprobación | Qué caza |",
    "|---|---|",
    "| Tramos VERBATIM | que el agente no te «mejore» la prescripción al leerla |",
    "| Cobertura | texto tuyo que la lectura se deja fuera |",
    "| Suma de tramos vs total | que no se contradiga a sí mismo |",
    "| Material y estilos vistos | la fuga por la que dos propuestas distintas se leían iguales |",
    "| Escalera contrastada | lo que dice el agente vs lo que se mide (50→100→200→400) |",
    "| Cabeza sin cuerpo | un `2x400/10\"` que se quedó sin su contenido al cortar |",
    "| Metros: agente vs parser vs regex | tres medidas, y se DECLARA cuando no coinciden |",
    "",
    "**Al MODIFICAR** (`lib/library/warmup-checks.ts`, el mismo juez que el resto)",
    "",
    "| Comprobación | Dura | De dónde sale |",
    "|---|---|---|",
    `| Piso de ${WARMUP_VOLUME_FLOOR_M} m | **sí ⇒ rechaza** | \`umbral-natacion-z4.md\` §5 |`,
    "| Activación según la zona del principal (Z1 no lleva) | **sí ⇒ rechaza** | doctrina que dictaste el 2026-08-10 |",
    `| Como mucho ${MAX_SERIES_ACTIVACION} series de activación | **sí ⇒ rechaza** | medido sobre tus 82 calentamientos |`,
    "| La activación va la última | no, avisa | 22 de 23 — pero tu escalera lo rompe y es legítima |",
    `| Tamaño en banda | no, avisa | tu banda del 2026-08-16: ${b.min}-${b.max} m, objetivo ${b.objetivo} |`,
    "| ¿Se cumplió la instrucción? | no, avisa | medido con números (menos tiempo ⇒ el total BAJÓ) |",
    "",
    "> Una modificación `RECHAZADA` se te enseña igual, con su texto: esconderla sería decidir por ti. Y si la regla dura ya venía rota de tu pieza original, se dice — no es lo mismo que la rompa el agente.",
    "",
    "**El eje NIVEL sobre tu banda** (tu corrección del 2026-08-16: adapta TODO el volumen)",
    "",
    "| Nivel | Factor | Objetivo |",
    "|---|---|---|",
    ...[1, 3, 5, 8, 10].map((n) => {
      const f = factorNivelCalentamiento(n);
      const obj = Math.round(Math.min(Math.max(b.objetivo * f, b.min), b.max));
      return `| N${n} | ${f.toFixed(2)} | ${obj} m |`;
    }),
    "",
    "> El nivel solo entra cuando la instrucción lo trae («escalar a nivel», que declara su N): tus piezas se sembraron con `level_id` NULL y ponerles un nivel de oficio sería inventarlo. En el resto de instrucciones, factor 1.",
    "",
  ].join("\n");

  // Una tanda filtrada escribe a su propio fichero: el volcado completo no se pisa.
  const salida =
    soloCaso || soloInstruccion
      ? SALIDA.replace(/\.md$/, `-${[soloCaso, soloInstruccion].filter(Boolean).join("-")}.md`)
      : SALIDA;
  mkdirSync("reports/eval", { recursive: true });
  writeFileSync(salida, `${cabecera}\n${secciones.join("\n")}\n`, "utf8");
  console.log(`\n→ ${salida}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
