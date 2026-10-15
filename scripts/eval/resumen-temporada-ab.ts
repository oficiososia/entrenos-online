/**
 * EL A/B DEL RESUMEN DE TEMPORADA — gpt-5 contra gpt-5-mini (y el esfuerzo
 * de razonamiento) sobre las temporadas YA GUARDADAS del corpus, ANTES del
 * lote de 20-90 temporadas (propuesta del importador §5.9: «A/B de modelo con
 * las 2 temporadas reales antes del lote»).
 *
 * ── Qué mide ────────────────────────────────────────────────────────────────
 * Por temporada y modelo: si salió (o por qué no), el coste REAL (tokens de la
 * llamada × precios de lib/ai/pricing.ts), los tokens, cuántas afirmaciones
 * quedan CON evidencia tras sanear —que es lo único que el producto guarda—,
 * cuántos bloques, cuántas evidencias por afirmación y cuántas tiró el
 * saneador y por qué. **El juez sigue siendo él leyendo**: esto dice cuánto
 * cuesta cada modelo y cuánto se sostiene de lo que dice, no si acierta.
 *
 * ── SOLO LECTURA del corpus ─────────────────────────────────────────────────
 * No escribe en `corpus_temporadas`: el resumen que vale es el que genera la
 * pantalla y él juzga. SÍ llama al modelo (cuesta: ≈0,05-0,20 $ por llamada
 * con gpt-5) y registra el uso en `ai_usage`, como cualquier llamada, para
 * que el coste que se reporta sea el real. Los nombres del roster se borran
 * igual que en la ruta (`resumirTemporada` es la MISMA llamada).
 *
 * ── Uso (NO se ha ejecutado) ────────────────────────────────────────────────
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/resumen-temporada-ab.ts [--temporada <uuid>]… [--modelo gpt-5] [--modelo gpt-5-mini] \
 *     [--esfuerzo low|medium|high] [--seco]
 *
 *   --temporada  una o varias; sin ella, todas las temporadas del entrenador.
 *   --modelo     uno o varios; sin él, gpt-5 y gpt-5-mini.
 *   --esfuerzo   el razonamiento (por defecto el de RESUMEN_GUARDAS, «low»).
 *   --seco       no llama a ningún modelo: filas, semanas y coste ESTIMADO.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import type { ModelId } from "@/lib/ai/model-config";
import { normalizeUsage, recordAiUsage } from "@/lib/ai/usage-recorder";
import {
  RESUMEN_GUARDAS,
  estimarCosteDeResumen,
  lunesDeLaTemporada,
  numeroDeAfirmaciones,
  numeroDeEvidencias,
  palabrasDelRoster,
  type ResumenTemporada,
} from "@/lib/ai/resumen-temporada-historica";
import { sesionesDeTemporada } from "@/lib/corpus/sesiones";
import { costeDeUso, resumirTemporada } from "@/lib/corpus/resumen-core";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/** El entrenador: con su id se imputa el gasto y se lee su roster. */
const COACH_USER_ID = "9388b85d-83e4-49c9-8627-af64c789cb37";

const args = process.argv.slice(2);
const SECO = args.includes("--seco");
const valores = (flag: string) => args.flatMap((a, i) => (a === flag && args[i + 1] ? [args[i + 1]!] : []));
const TEMPORADAS = valores("--temporada");
const MODELOS = (valores("--modelo").length > 0 ? valores("--modelo") : ["gpt-5", "gpt-5-mini"]) as ModelId[];
const ESFUERZO = (valores("--esfuerzo")[0] ?? RESUMEN_GUARDAS.reasoningEffort) as "low" | "medium" | "high";

interface Medida {
  temporada: string;
  modelo: string;
  ok: boolean;
  motivo: string;
  usd: number | null;
  entrada: number;
  salida: number;
  segundos: number;
  afirmaciones: number;
  bloques: number;
  evidenciasPorAfirmacion: number;
  descartes: ResumenTemporada["descartes"] | null;
}

function evidenciasMedias(r: ResumenTemporada): number {
  const todas = [
    ...(r.idea ? [r.idea.citas] : []),
    ...r.bloques.map((b) => b.citas),
    ...r.competiciones.map((c) => c.citas),
    ...(r.calendario_club ? [r.calendario_club.citas] : []),
    ...r.progresiones.map((p) => p.citas),
  ];
  return todas.length === 0 ? 0 : todas.reduce((a, c) => a + numeroDeEvidencias(c), 0) / todas.length;
}

async function idsDeTemporadas(): Promise<string[]> {
  if (TEMPORADAS.length > 0) return TEMPORADAS;
  const { data: perfiles, error: e1 } = await db.from("corpus_perfiles").select("id").eq("coach_id", COACH_USER_ID);
  if (e1) throw e1;
  const { data, error } = await db
    .from("corpus_temporadas")
    .select("id")
    .in("perfil_id", (perfiles ?? []).map((p) => p.id))
    .order("desde", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((t) => t.id);
}

async function main() {
  const { data: roster, error: eRoster } = await db
    .from("athletes")
    .select("first_name, last_name")
    .eq("coach_id", COACH_USER_ID);
  if (eRoster) throw eRoster;
  const palabras = palabrasDelRoster((roster ?? []).map((a) => ({ nombre: a.first_name, apellidos: a.last_name })));

  const medidas: Medida[] = [];
  for (const id of await idsDeTemporadas()) {
    const lectura = await sesionesDeTemporada(db, id);
    if (!lectura.ok) {
      console.log(`${id}: no se pudo leer (${lectura.motivo})`);
      continue;
    }
    const { temporada, sesiones } = lectura;
    const etiqueta = `${temporada.desde.slice(2, 4)}/${temporada.hasta.slice(2, 4)}`;
    const semanas = lunesDeLaTemporada(temporada.desde, temporada.hasta).length;
    const est = estimarCosteDeResumen(sesiones.length, semanas);
    console.log(
      `\n${etiqueta} (${id}): ${sesiones.length} filas en ${semanas} semanas · estimado ~$${est.probableUsd.toFixed(3)} (máx $${est.maximoUsd.toFixed(3)})`,
    );
    if (SECO || sesiones.length === 0) continue;

    const entrada = {
      temporada: { desde: temporada.desde, hasta: temporada.hasta },
      sesiones,
      palabrasDelRoster: palabras,
    };
    for (const modelo of MODELOS) {
      const t0 = Date.now();
      const r = await resumirTemporada(entrada, { modelo, esfuerzo: ESFUERZO });
      const segundos = (Date.now() - t0) / 1000;
      const n = normalizeUsage(r.usage ?? null);
      await recordAiUsage({
        task: "season_history_summary",
        tool: "ab_resumen_temporada",
        usage: r.usage ?? null,
        model: r.modelo,
        supabase: db,
        userId: COACH_USER_ID,
        durationMs: Date.now() - t0,
        metadata: { temporada_id: id, ab: true, esfuerzo: ESFUERZO, resultado: r.ok ? "ok" : "fallo" },
      });
      medidas.push({
        temporada: etiqueta,
        modelo,
        ok: r.ok,
        motivo: r.ok ? "" : r.error instanceof Error ? r.error.message.slice(0, 60) : String(r.error).slice(0, 60),
        usd: costeDeUso(r.usage, r.modelo),
        entrada: n.promptTokens,
        salida: n.completionTokens,
        segundos,
        afirmaciones: r.ok ? numeroDeAfirmaciones(r.resumen) : 0,
        bloques: r.ok ? r.resumen.bloques.length : 0,
        evidenciasPorAfirmacion: r.ok ? evidenciasMedias(r.resumen) : 0,
        descartes: r.ok ? r.resumen.descartes : null,
      });
    }
  }

  if (medidas.length === 0) return;
  console.log("\n" + "=".repeat(110));
  console.log(`EL A/B (esfuerzo ${ESFUERZO}; coste con los tokens REALES y los precios de lib/ai/pricing.ts)`);
  console.log("=".repeat(110));
  console.log("temp.  | modelo      | ok | $        | entrada | salida | s     | afirm. | bloques | evid/afirm | descartes (sin/fuera/sN/incompl.)");
  for (const m of medidas) {
    const d = m.descartes;
    console.log(
      [
        m.temporada.padEnd(6),
        m.modelo.padEnd(11),
        (m.ok ? "sí" : "no").padEnd(2),
        (m.usd == null ? "?" : m.usd.toFixed(4)).padStart(8),
        String(m.entrada).padStart(7),
        String(m.salida).padStart(6),
        m.segundos.toFixed(0).padStart(5),
        String(m.afirmaciones).padStart(6),
        String(m.bloques).padStart(7),
        m.evidenciasPorAfirmacion.toFixed(1).padStart(10),
        d ? `${d.sin_evidencia}/${d.fuera_de_temporada}/${d.sesion_desconocida}/${d.incompleta}` : m.motivo,
      ].join(" | "),
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
export {};
