import "server-only";

/**
 * draft.ts — el copiloto REDACTA una respuesta al atleta; el coach la firma.
 *
 * QUÉ NO ES: un autocontestador. El borrador nunca se envía solo — vuelve al
 * compositor para que el coach lo lea, lo corte y lo mande. En una relación de
 * entrenamiento el texto ES el trabajo, y un mensaje enviado en tu nombre que
 * dice lo que no piensas cuesta más que escribirlo a mano.
 *
 * QUÉ APORTA sobre escribir de cero: el contexto que el coach tendría que ir a
 * buscar a tres pantallas — de qué venís hablando, qué reportó el atleta en esa
 * sesión y cómo va de carga (CTL/TSB). Eso es lo que convierte "ánimo, tú
 * puedes" en "normal que costara, vienes de tres semanas de subida y con el TSB
 * a -18".
 *
 * La parte PURA (montar el prompt) está separada de la impura (leer BD, llamar
 * al LLM) para poder testear el prompt sin red — misma separación que
 * `season-brief.ts` y el resto de `lib/ai/`.
 */

import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { generateTextGuarded } from "@/lib/ai/generate-object-guarded";
import type { CitedAssignment } from "@/lib/messages/citation";
import type { CoachAthleteMessage } from "@/lib/messages/types";
import { formatAthleteFeeling, formatAthleteRpe } from "@/lib/periodization/utils";

/** Cuántos mensajes recientes del hilo entran en el prompt. */
const THREAD_CONTEXT_MESSAGES = 12;

/** Ventana de PMC: más viejo que esto no describe el estado de HOY. */
const PMC_LOOKBACK_DAYS = 30;

export interface DraftContext {
  athleteName: string;
  /** Cronológico, más antiguo primero. Ya recortado a la ventana de contexto. */
  recentMessages: readonly CoachAthleteMessage[];
  /** La sesión sobre la que se responde, si el coach citó una. */
  citation: CitedAssignment | null;
  /** Estado de carga actual. `null` cuando no hay historial (atleta nuevo). */
  load: { ctl: number; tsb: number; date: string } | null;
}

/* -------------------------------------------------------------------------- */
/* Puro: el prompt                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Instrucciones de VOZ. Lo que más se nota en un borrador malo no es que se
 * equivoque de dato, es que suene a folleto. De ahí las prohibiciones
 * explícitas: sin emojis, sin coletillas motivacionales, sin prometer cambios
 * de plan que el coach no ha decidido.
 */
export const DRAFT_SYSTEM_PROMPT = `Eres el asistente de redacción de un entrenador de triatlón que escribe a UNO de sus atletas.

Escribes un BORRADOR que el entrenador va a leer y editar antes de enviarlo. No estás hablando con el atleta directamente.

REGLAS DE VOZ:
- Español de España, tuteando al atleta. Tono de entrenador: cercano y directo, nunca corporativo.
- De 2 a 4 frases. Un mensaje, no un informe.
- Si hay datos concretos en el contexto (RPE, sensación, CTL, TSB, la nota del atleta), APÓYATE en ellos explicando qué significan en román paladino. Es lo único que aporta valor sobre lo que el entrenador escribiría solo.
- Nunca inventes datos que no estén en el contexto. Si no sabes algo, pregúntalo.

PROHIBIDO:
- Emojis.
- Frases motivacionales huecas ("¡tú puedes!", "¡a por ello!", "sigue así, campeón").
- Prometer cambios concretos del plan (mover sesiones, bajar volumen, cambiar la semana) — eso lo decide el entrenador, no tú. Puedes SUGERIR que lo hablen.
- Diagnósticos médicos o consejos de lesión más allá de recomendar que lo comente.
- Firmar, saludar con "Hola X" ni despedirte. El mensaje entra en un chat ya abierto.

Devuelve SOLO el texto del mensaje, sin comillas ni encabezados.`;

/** Una línea por mensaje, con quién habla — el modelo necesita saber de quién viene. */
function renderThread(messages: readonly CoachAthleteMessage[]): string {
  if (messages.length === 0) return "(todavía no os habéis escrito nada)";
  return messages
    .map((m) => `${m.sender_role === "coach" ? "ENTRENADOR" : "ATLETA"}: ${m.body}`)
    .join("\n");
}

/** La sesión citada, con su feedback ya formateado a lenguaje humano. */
function renderCitation(citation: CitedAssignment | null): string {
  if (!citation) return "(el entrenador no ha citado ninguna sesión concreta)";

  const rpe = formatAthleteRpe(citation.rpe);
  const feeling = formatAthleteFeeling(citation.feeling);
  const lines = [`Sesión: ${citation.title} (${citation.scheduledDate})`];

  if (rpe) lines.push(`RPE reportado por el atleta: ${rpe} (escala 0-10)`);
  if (feeling) lines.push(`Sensación reportada: ${feeling.label}`);
  if (citation.note) lines.push(`Nota del atleta: "${citation.note}"`);
  if (!rpe && !feeling && !citation.note) {
    lines.push("El atleta no ha reportado nada sobre esta sesión.");
  }
  return lines.join("\n");
}

/**
 * Estado de carga en términos que el modelo pueda usar sin interpretar mal el
 * signo: un TSB negativo es fatiga acumulada, no "va mal".
 */
function renderLoad(load: DraftContext["load"]): string {
  if (!load) return "(sin historial de carga suficiente)";
  const frescura =
    load.tsb <= -20
      ? "muy cargado"
      : load.tsb < -5
        ? "con fatiga acumulada"
        : load.tsb <= 5
          ? "en equilibrio"
          : "fresco";
  return `CTL ${Math.round(load.ctl)} · TSB ${Math.round(load.tsb)} a ${load.date} → está ${frescura}.`;
}

/** Monta el prompt de usuario. Puro y testeable sin red. */
export function buildDraftPrompt(context: DraftContext): string {
  return [
    `ATLETA: ${context.athleteName}`,
    "",
    "CONVERSACIÓN RECIENTE (más antiguo arriba):",
    renderThread(context.recentMessages),
    "",
    "SESIÓN SOBRE LA QUE SE RESPONDE:",
    renderCitation(context.citation),
    "",
    "ESTADO DE CARGA:",
    renderLoad(context.load),
    "",
    "Redacta el borrador de la respuesta del entrenador.",
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/* Impuro: contexto + LLM                                                      */
/* -------------------------------------------------------------------------- */

export interface DraftSupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * Última foto del PMC global del atleta (`discipline_id IS NULL` — hay 4 filas
 * al día por atleta, una global y una por disciplina).
 *
 * Fail-soft: `null` ante cualquier error. Un borrador sin contexto de carga
 * sigue siendo útil; una excepción deja al coach mirando un spinner.
 */
async function fetchLoad(
  supabase: DraftSupabaseLike,
  athleteId: string,
): Promise<DraftContext["load"]> {
  const since = new Date(Date.now() - PMC_LOOKBACK_DAYS * 86400000)
    .toISOString()
    .slice(0, 10);

  const { data, error } = await supabase
    .from("athlete_performance_history")
    .select("snapshot_date, ctl, tsb")
    .eq("athlete_id", athleteId)
    .is("discipline_id", null)
    .gte("snapshot_date", since)
    .order("snapshot_date", { ascending: false })
    .limit(1);

  if (error) {
    console.error("[draftCoachReply] pmc", error);
    return null;
  }

  const row = (data ?? [])[0] as
    | { snapshot_date?: unknown; ctl?: unknown; tsb?: unknown }
    | undefined;
  if (!row || typeof row.ctl !== "number" || typeof row.tsb !== "number") {
    return null;
  }
  return { ctl: row.ctl, tsb: row.tsb, date: String(row.snapshot_date ?? "") };
}

/** Recorta el hilo a la ventana de contexto (los más RECIENTES). */
export function recentThreadWindow(
  messages: readonly CoachAthleteMessage[],
  limit = THREAD_CONTEXT_MESSAGES,
): CoachAthleteMessage[] {
  return messages.slice(-limit);
}

export interface DraftInput {
  athleteId: string;
  athleteName: string;
  messages: readonly CoachAthleteMessage[];
  citation: CitedAssignment | null;
}

/**
 * Redacta el borrador. Devuelve `null` si el modelo no produce nada usable —
 * la UI entonces lo dice en vez de dejar el compositor mudo.
 */
export async function draftCoachReply(
  supabase: DraftSupabaseLike,
  input: DraftInput,
): Promise<string | null> {
  const load = await fetchLoad(supabase, input.athleteId);

  const prompt = buildDraftPrompt({
    athleteName: input.athleteName,
    recentMessages: recentThreadWindow(input.messages),
    citation: input.citation,
    load,
  });

  // generateTextGuarded (no generateText crudo, audit motores-duplicados
  // 2026-08-11): antes sin guarda — una llamada colgada dejaba el compositor
  // mudo indefinidamente en vez de que la UI mostrara "no hemos podido".
  const { text, usage } = await generateTextGuarded({
    model: modelFor("message_draft"),
    system: DRAFT_SYSTEM_PROMPT,
    prompt,
  });

  await recordAiUsage({ task: "message_draft", tool: null, usage });

  const cleaned = text.trim();
  return cleaned.length > 0 ? cleaned : null;
}
