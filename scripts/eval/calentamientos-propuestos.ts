/**
 * POBLAR CALENTAMIENTOS — la prueba EN VIVO, contra el modelo real.
 *
 *   # 1. Reconocimiento: qué coordenadas hay. CERO llamadas al modelo.
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/calentamientos-propuestos.ts --recon
 *
 *   # 2. Generación en vivo (4 llamadas: 2 nado + 1 bici + 1 carrera).
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/calentamientos-propuestos.ts --bloques 123,456,789
 *
 * ── QUÉ ESCRIBE ──────────────────────────────────────────────────────────────
 * En BD: NADA salvo `ai_usage` (registro de coste, vía `recordAiUsage`). Ni
 * `workouts`, ni `workout_sessions`, ni `session_segments`, ni el
 * `default_warmup_session_id` del bloque. En disco: el markdown para el
 * entrenador.
 *
 * ── POR QUÉ HAY QUE PASAR `usageUserId` Y `run_id` ───────────────────────────
 * `recordAiUsage` resuelve el usuario del contexto de request y, fuera de él,
 * se rinde EN SILENCIO. Sin `usageUserId` este script gastaría dinero real y
 * dejaría CERO rastro — que es exactamente por qué `ai_usage` tenía 39 filas de
 * por vida. El `run_id` en `metadata` es lo que permite volver después y leer
 * cuánto costó ESTA tanda y no otra.
 */

import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  cargarCoordenadaDeBloque,
  proponerCalentamientosParaBloque,
  type PropuestasParaBloque,
} from "@/lib/library/warmup-proposal-for-block";
import { WARMUP_VOLUME_FLOOR_M } from "@/lib/library/warmup-doctrine";

const MODELO = process.env.WARMUP_MODEL ?? "gpt-5.6-terra";
/** El coach. El gasto se le imputa a él porque es su catálogo. */
const COACH = "9388b85d-83e4-49c9-8627-af64c789cb37";
const RUN_ID = process.env.WARMUP_RUN_ID ?? `warmups-${Math.floor(Math.random() * 90000) + 10000}`;
// Informe GENERADO: cada pasada lo rehace entero. Va a `reports/` (no se
// versiona); hasta el 2026-10-11 se escribía junto al script, en scripts/eval/.
const SALIDA = "reports/eval/calentamientos-propuestos.md";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/* ========================================================================== */
/* Reconocimiento — qué bloques piden calentamiento, por disciplina            */
/* ========================================================================== */

async function recon() {
  const { data: discs } = await db.from("disciplines").select("id, code");
  const porId = new Map((discs ?? []).map((d) => [d.id, d.code]));

  for (const code of ["natacion", "ciclismo", "carrera"] as const) {
    const discId = (discs ?? []).find((d) => d.code === code)?.id;
    if (!discId) continue;

    const { data, error } = await db
      .from("workout_blocks")
      .select(
        "id, name, default_warmup_session_id, zone_volume_meters, zone_volume_seconds, target_volume_meters, target_duration_seconds, zones(code), athlete_levels(n)",
      )
      .eq("discipline_id", discId)
      .limit(400);
    if (error) throw error;

    const filas = (data ?? []) as unknown as Array<{
      id: number;
      name: string | null;
      default_warmup_session_id: string | null;
      zone_volume_meters: number | null;
      zone_volume_seconds: number | null;
      target_volume_meters: number | null;
      target_duration_seconds: number | null;
      zones: { code: string } | null;
      athlete_levels: { n: number } | null;
    }>;

    const sinCalentamiento = filas.filter((f) => f.default_warmup_session_id == null);
    const porZona = new Map<string, number>();
    for (const f of filas) {
      const z = f.zones?.code ?? "(sin zona)";
      porZona.set(z, (porZona.get(z) ?? 0) + 1);
    }

    console.log(`\n### ${code} — ${filas.length} bloques (${sinCalentamiento.length} sin calentamiento)`);
    console.log(
      "  zonas:",
      [...porZona.entries()].sort().map(([z, n]) => `${z}:${n}`).join(" · "),
    );

    // Un candidato por zona: el que más "coordenada" tenga (con tamaño de principal).
    const candidatos = new Map<string, (typeof filas)[number]>();
    for (const f of filas) {
      const z = f.zones?.code ?? "";
      if (!z || candidatos.has(z)) continue;
      const tieneTamano =
        (f.zone_volume_meters ?? 0) > 0 ||
        (f.zone_volume_seconds ?? 0) > 0 ||
        (f.target_volume_meters ?? 0) > 0 ||
        (f.target_duration_seconds ?? 0) > 0;
      if (!tieneTamano) continue;
      candidatos.set(z, f);
    }
    for (const [z, f] of [...candidatos.entries()].sort()) {
      const tam =
        code === "natacion"
          ? `${f.zone_volume_meters ?? f.target_volume_meters ?? 0} m`
          : `${Math.round((f.zone_volume_seconds ?? f.target_duration_seconds ?? 0) / 60)}'`;
      console.log(
        `  ${z}  #${f.id}  N${f.athlete_levels?.n ?? "?"}  principal ${tam}  ${
          f.default_warmup_session_id ? "(ya tiene calentamiento)" : "SIN calentamiento"
        }  ${f.name ?? ""}`,
      );
    }
  }
  void porId;
}

/* ========================================================================== */
/* Volcado                                                                    */
/* ========================================================================== */

const ICONO = { ok: "✔", aviso: "⚠", no_aplica: "–" } as const;

function bloqueMarkdown(r: PropuestasParaBloque, coordenada: string): string {
  const unidad = r.measure === "meters" ? "m" : "s";
  const l: string[] = [];

  l.push(`## ${coordenada}`);
  l.push("");
  l.push(
    `Bloque **#${r.blockId}** · principal **${r.mainZone ?? "(sin zona)"}** de **${
      r.mainAmount ?? "?"
    } ${unidad}** · objetivo del peldaño **${r.objetivo ?? "?"} ${unidad}**${
      r.banda ? ` (banda [${r.banda.min}, ${r.banda.max}] ${unidad})` : ""
    }`,
  );
  l.push("");

  if (r.status !== "ok") {
    l.push(`> **${r.status}** — ${r.question ?? ""}`);
    l.push("");
  }
  for (const w of r.warnings) l.push(`> ${w}`);
  if (r.warnings.length > 0) l.push("");

  if (r.propuestas.length === 0) {
    l.push("_Sin propuestas._");
    l.push("");
    return l.join("\n");
  }

  for (const [i, p] of r.propuestas.entries()) {
    const dur =
      r.measure === "seconds" && p.cantidad != null
        ? `${p.cantidad} s (${Math.round(p.cantidad / 60)}')`
        : `${p.cantidad ?? "?"} ${unidad}`;
    l.push(`### ${i + 1}. ${p.etiqueta} — ${dur}`);
    l.push("");
    l.push("```");
    l.push(p.texto);
    l.push("```");
    l.push("");
    if (p.rationale) l.push(`_${p.rationale}_`);
    l.push("");
    l.push("| | Comprobación | Veredicto |");
    l.push("|---|---|---|");
    for (const c of p.comprobaciones) {
      l.push(
        `| ${ICONO[c.estado]} | ${c.dura ? `**${c.titulo}**` : c.titulo} | ${c.detalle.replace(/\|/g, "\\|")} |`,
      );
    }
    l.push("");
    const propios = p.warnings.filter(
      (w) => !p.comprobaciones.some((c) => w.startsWith(c.titulo)),
    );
    for (const w of propios) l.push(`> ⚠ ${w}`);
    if (propios.length > 0) l.push("");
  }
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
    .limit(200);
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

  const arg = process.argv[process.argv.indexOf("--bloques") + 1] ?? "";
  const ids = arg
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) {
    console.error("Uso: --recon  |  --bloques 123,456,789");
    process.exit(1);
  }

  console.log(`run_id=${RUN_ID} · modelo=${MODELO} · bloques=${ids.join(",")}`);

  const secciones: string[] = [];
  const resultados: Array<{ id: number; r: PropuestasParaBloque }> = [];

  for (const id of ids) {
    const { coordenada } = await cargarCoordenadaDeBloque(db, id);
    const etiqueta = coordenada
      ? `${coordenada.disciplineCode.toUpperCase()} · ${coordenada.mainZone ?? "sin zona"} · N${coordenada.levelN}`
      : `bloque #${id}`;
    console.log(`\n→ ${etiqueta} (#${id})…`);

    const t0 = Date.now();
    const r = await proponerCalentamientosParaBloque(
      db,
      { blockId: id, count: 2 },
      {
        modelId: MODELO,
        usageUserId: COACH,
        usageMetadata: { run_id: RUN_ID, origen: "poblar-calentamientos" },
        timeoutMs: 150_000,
      },
    );
    console.log(
      `   ${r.propuestas.length} propuesta(s) en ${Math.round((Date.now() - t0) / 1000)} s` +
        (r.warnings.length ? ` · ${r.warnings.length} aviso(s) de bloque` : ""),
    );
    for (const p of r.propuestas) {
      const fallos = p.comprobaciones.filter((c) => c.dura && c.estado === "aviso");
      console.log(
        `   · ${p.etiqueta}: ${p.texto}  [${fallos.length === 0 ? "doctrina OK" : `${fallos.length} regla(s) dura(s) en rojo`}]`,
      );
    }

    secciones.push(bloqueMarkdown(r, etiqueta));
    resultados.push({ id, r });
  }

  // ── Coste ────────────────────────────────────────────────────────────────
  await new Promise((r) => setTimeout(r, 1500)); // deja aterrizar los inserts
  const { filas, total } = await leerCoste(RUN_ID);
  console.log(`\nCOSTE (ai_usage, run_id=${RUN_ID}): ${filas.length} llamadas · $${total.toFixed(4)}`);
  for (const f of filas) {
    console.log(
      `  ${f.task}/${f.tool ?? "-"} ${f.model} in=${f.prompt_tokens} out=${f.completion_tokens} $${Number(f.cost_usd).toFixed(4)}`,
    );
  }

  // ── Markdown ─────────────────────────────────────────────────────────────
  const totalPropuestas = resultados.reduce((a, x) => a + x.r.propuestas.length, 0);
  const durasEnRojo = resultados.reduce(
    (a, x) =>
      a +
      x.r.propuestas.reduce(
        (b, p) => b + p.comprobaciones.filter((c) => c.dura && c.estado === "aviso").length,
        0,
      ),
    0,
  );

  const cabecera = [
    "# Calentamientos PROPUESTOS — las tres disciplinas, contra el modelo real",
    "",
    `Modelo **${MODELO}** · \`run_id=${RUN_ID}\` · ${filas.length} llamadas · **$${total.toFixed(4)}**`,
    "",
    "> **Modo propuesta: CERO escrituras en el catálogo.** Nada de esto está guardado; lo único que se ha escrito en BD es el registro de coste en `ai_usage`.",
    "",
    `> El juez eres tú leyendo. Las filas **en negrita** de cada tabla son doctrina DURA (tu palabra o un número de tu documento); las demás son FORMA, y romperlas puede estar bien — tu escalera de los sábados rompe el orden de papeles en 1 de cada 6 y es legítima.`,
    "",
    `**${totalPropuestas} propuestas** · **${durasEnRojo}** incumplimientos de regla dura · piso de natación ${WARMUP_VOLUME_FLOOR_M} m`,
    "",
    "Qué se comprueba, y sobre la SALIDA del modelo (no solo en el prompt):",
    "",
    "| Comprobación | Dura | De dónde sale |",
    "|---|---|---|",
    `| Piso de ${WARMUP_VOLUME_FLOOR_M} m (natación) | sí | \`umbral-natacion-z4.md\` §5 |`,
    "| Activación según la zona del principal (Z1 no lleva) | sí | doctrina que dictaste el 2026-08-10 |",
    "| Como mucho 2 series de activación | sí | medido sobre tus 82 calentamientos |",
    "| Bici y carrera sin técnica | sí | 0 de 147 sesiones de bici, 1 de 228 de carrera |",
    "| La activación va la última | no | 22 de 23 — pero tu escalera lo rompe |",
    "| Entrada + aproximación, 1,5 tramos | no | medido en bici/carrera |",
    "| Tamaño dentro de la banda del peldaño | no | ratio EN DISPUTA (0,40 puesto vs ~0,86 de tus datos) |",
    "",
  ].join("\n");

  mkdirSync("reports/eval", { recursive: true });
  writeFileSync(SALIDA, `${cabecera}\n${secciones.join("\n")}\n`, "utf8");
  console.log(`\n→ ${SALIDA}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
