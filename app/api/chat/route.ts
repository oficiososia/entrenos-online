/**
 * POST /api/chat: ruta de streaming del copiloto. Valida el mensaje, enruta al agente
 * (orquestador o agente fijado por el entrenador), selecciona sus tools, hace
 * `streamText` y persiste mensajes, citas y uso de IA. Declara `maxDuration` de 300 s
 * porque aloja las tools de natación, que son lentas.
 *
 * Lo llaman por fetch lib/chat/sse-client.ts y components/chat/chat-thread.tsx.
 */

import { NextResponse } from "next/server";
import {
  convertToModelMessages,
  streamText,
  createUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
} from "ai";

import { coachDeLaRuta } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { respuestaSiCuotaAgotada } from "@/lib/ai/cuota";
import { chatTools } from "@/lib/ai/tools";
import { modelFor } from "@/lib/ai/model-config";
import { buildLibraryAgentPrompt } from "@/lib/ai/library-agent-prompt";
import { buildPlanningAgentPrompt } from "@/lib/ai/planning-agent-prompt";
import { buildSwimAgentPrompt } from "@/lib/ai/swim-agent-prompt";
import { buildLibraryContextSection } from "@/lib/ai/library-context";
import {
  type PlanningChatContext,
  buildPlanningContextSection,
} from "@/lib/ai/planning-context";
import {
  fetchMethodologyAiContextByPeriodizationId,
  type MethodologyAiContext,
} from "@/lib/ai/methodology-context";
import { checkRateLimit } from "@/lib/rate-limit";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import type { ClaveFuncionEnReserva } from "@/lib/ajustes/funciones-en-reserva";
import { logEvent } from "@/lib/logger";
import { registrarError } from "@/lib/errores-registro";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import {
  CHAT_MAX_TOKENS_POR_PASO,
  CHAT_PRESUPUESTO_TIEMPO_MS,
  avisoDeCorte,
  condicionesDeParadaDelChat,
  contenidoAGuardar,
  motivoDeCorte,
  recortarHistorial,
  usoAcumuladoDelTurno,
  type MotivoDeCorte,
} from "@/lib/ai/chat-presupuesto";
import {
  routeLibraryAgent,
  isSwimAgentIntent,
  agentToolNames,
  AGENT_META,
  isAgentId,
  type AgentId,
  type AgentMeta,
} from "@/lib/ai/agent-router";
import type { Citation } from "@/lib/knowledge/citation";

// Sin esto, la plataforma aplica su límite POR DEFECTO (bastante más corto
// que lo que tarda una generación de natación real) y mata la función a medio
// stream: el cliente se queda con el tool call en "ejecutando" para siempre,
// sin ningún evento de error que lo resuelva (ver bug: generate_swim_technique_block
// colgado). Las otras rutas con llamadas IA lentas de este repo ya declaran la
// suya (`app/api/ai/orchestrate/route.ts` = 60, `app/api/voice/transcribe/route.ts`
// = 60); esta ruta le faltaba pese a ser la que hospeda las tools de natación
// (swim_session = gpt-5, ~60-70 s típico, hasta 2 intentos internos con tope
// SWIM_MODEL_TIMEOUT_MS=75s cada uno ⇒ ~150s peor caso). 300s da margen sin
// pasarse del techo configurable habitual de Vercel (Hobby: si no soporta este
// valor, la plataforma lo recorta — revisa el plan si sigue cortándose).
export const maxDuration = 300;

interface ChatRequestBody {
  conversationId: string;
  messages: UIMessage[];
  /** Contexto opcional de la biblioteca (cuando el chat es el copiloto de biblioteca). */
  libraryContext?: unknown;
  /** Contexto opcional de planificación (cuando el chat es el copiloto de un atleta). */
  planningContext?: PlanningChatContext;
  /**
   * Agente FIJADO por el coach en la barra del hilo. Se salta el orquestador.
   * Se valida contra el registro antes de usarse: viene del cliente.
   */
  forcedAgentId?: unknown;
}

/* -------------------------------------------------------------------------- */
/* Tool filtering                                                              */
/* -------------------------------------------------------------------------- */

// El toolset de cada agente lo compone `agentToolNames` (lib/ai/agent-router.ts,
// que a su vez lee los conjuntos de lib/ai/agent-tools.ts). FUENTE ÚNICA: la
// pantalla /agentes pinta EXACTAMENTE lo que se selecciona aquí, así no puede
// mentir sobre lo que cada agente sabe hacer.

type ChatToolsRecord = typeof chatTools;

// Con las funciones en reserva que el entrenador ha encendido: sin ellas, las
// tools que escriben la estructura del plan por fuera del mapa no se le dan
// al modelo (`TOOLS_EN_RESERVA`, lib/ai/agent-tools.ts).
function selectTools(
  agent: AgentId,
  encendidas: readonly ClaveFuncionEnReserva[],
): Partial<ChatToolsRecord> {
  const allowed = new Set(agentToolNames(agent, encendidas));

  return Object.fromEntries(
    Object.entries(chatTools).filter(([key]) => allowed.has(key)),
  ) as Partial<ChatToolsRecord>;
}

/**
 * Prompt de sistema y tools de un agente FIJADO a mano, sin pasar por el
 * orquestador. Es la contrapartida servidor de la barra de agente del hilo:
 * cuando el coach fija uno, el enrutado automático sobra.
 *
 * El contexto de biblioteca se le pasa a natación y biblioteca (lo saben leer);
 * planificación arma su prompt con la metodología, igual que en la rama
 * automática.
 */
function buildForcedAgentTurn(
  agent: AgentId,
  opts: {
    libraryContext?: unknown;
    methodologyCtx?: MethodologyAiContext | null;
    encendidas: readonly ClaveFuncionEnReserva[];
  },
): { systemPrompt: string; activeTools: Partial<ChatToolsRecord> } {
  const librarySection =
    opts.libraryContext != null
      ? buildLibraryContextSection(opts.libraryContext)
      : "";

  if (agent === "natacion") {
    return {
      systemPrompt: buildSwimAgentPrompt() + librarySection,
      activeTools: selectTools("natacion", opts.encendidas),
    };
  }
  if (agent === "biblioteca") {
    return {
      systemPrompt: buildLibraryAgentPrompt() + librarySection,
      activeTools: selectTools("biblioteca", opts.encendidas),
    };
  }
  return {
    systemPrompt: buildPlanningAgentPrompt(opts.methodologyCtx ?? null, {
      motorDeLaFoto: opts.encendidas.includes("motor_foto"),
    }),
    activeTools: selectTools("planificacion", opts.encendidas),
  };
}

/**
 * Metodología activa del contexto de planificación, resuelta en SERVIDOR para
 * que la sección METODOLOGÍA ACTIVA del prompt vaya poblada sin gastar un
 * turno en una tool. Prefiere la periodización que el coach está mirando
 * (`periodizationId`); si no, resuelve la activa por atleta.
 *
 * Se extrajo de la rama automática para que la rama de agente FIJADO use
 * exactamente la misma resolución (si no, fijar "Planificación" a mano dejaba
 * al agente sin metodología y razonando a ciegas).
 *
 * No lanza: si falla, el agente sigue funcionando vía la tool.
 */
async function resolveMethodologyContext(
  supabase: Awaited<ReturnType<typeof createClient>>,
  planningContext: PlanningChatContext,
): Promise<MethodologyAiContext | null> {
  try {
    let periodizationId = planningContext.periodizationId ?? null;
    if (!periodizationId && planningContext.athleteId) {
      const today = new Date().toISOString().slice(0, 10);
      const { data: periodization } = await supabase
        .from("periodizations")
        .select("id")
        .eq("athlete_id", planningContext.athleteId)
        .lte("start_date", today)
        .gte("end_date", today)
        .order("start_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      periodizationId = periodization?.id ?? null;
    }
    if (!periodizationId) return null;
    return await fetchMethodologyAiContextByPeriodizationId(periodizationId);
  } catch (err) {
    // Non-fatal: if the fetch fails the agent still works via the tool.
    console.warn("[/api/chat] methodology prefetch failed:", err);
    return null;
  }
}

const CHAT_RATE_MAX = 20;
const CHAT_RATE_WINDOW_MS = 60_000;

function extractUserText(message: UIMessage): string {
  if (!message || message.role !== "user") return "";
  const parts = message.parts ?? [];
  return parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .filter(Boolean)
    .join("\n")
    .trim();
}

/* -------------------------------------------------------------------------- */
/* RAG citations                                                               */
/* -------------------------------------------------------------------------- */

function isCitation(value: unknown): value is Citation {
  if (typeof value !== "object" || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.documentId === "string" &&
    typeof c.documentTitle === "string" &&
    (c.heading === null || typeof c.heading === "string") &&
    typeof c.quote === "string" &&
    typeof c.anchor === "string" &&
    typeof c.similarity === "number"
  );
}

/**
 * Recolecta las citas RAG que vengan en los `output` de las tools. Deduplica
 * por documentId+anchor (destino del enlace), se queda con la de mayor
 * similitud y preserva el orden de primera aparición. Mismo criterio que
 * buildCitations() en lib/knowledge/citation, pero sobre outputs ya serializados.
 */
function collectCitations(outputs: Array<unknown>): Citation[] {
  const byKey = new Map<string, Citation>();
  const order: string[] = [];

  for (const output of outputs) {
    const raw = (output as { citations?: unknown } | null)?.citations;
    if (!Array.isArray(raw)) continue;
    for (const item of raw) {
      if (!isCitation(item)) continue;
      const key = `${item.documentId}#${item.anchor}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, item);
        order.push(key);
      } else if (item.similarity > existing.similarity) {
        byKey.set(key, item);
      }
    }
  }

  return order.map((key) => byKey.get(key)!);
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  // Solo entrenadores (auditoría oct-2026, A3): 403 a una cuenta de atleta.
  const puerta = await coachDeLaRuta({ sinSesion: "login" });
  if (puerta.respuesta) return puerta.respuesta;
  const user = puerta.user;

  // Rate-limit per user: 20 mensajes/min.
  const rl = checkRateLimit(
    `${user.id}:chat`,
    CHAT_RATE_MAX,
    CHAT_RATE_WINDOW_MS,
  );
  if (!rl.ok) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((rl.retryAfterMs ?? 1000) / 1000),
    );
    logEvent({
      event: "chat.rate_limited",
      level: "warn",
      user_id: user.id,
      status: "rate_limited",
      duration_ms: Date.now() - startedAt,
    });
    return NextResponse.json(
      { error: "Demasiados mensajes, intenta en un momento." },
      { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
    );
  }

  // Cuota PERSISTENTE por entrenador, leída de `ai_usage` (auditoría 13-dic, M1).
  const cuotaAgotada = await respuestaSiCuotaAgotada(await createClient(), user.id);
  if (cuotaAgotada) return cuotaAgotada;

  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json(
      { error: "JSON inválido." },
      { status: 400 },
    );
  }

  const { conversationId, messages: mensajesDelCliente, libraryContext, planningContext } = body;
  if (!conversationId || !Array.isArray(mensajesDelCliente) || mensajesDelCliente.length === 0) {
    return NextResponse.json(
      { error: "Datos del chat incompletos." },
      { status: 400 },
    );
  }
  // El historial lo manda el cliente: tope de mensajes y de tamaño antes de
  // que llegue al modelo (auditoría 13-dic, M2; los topes en chat-presupuesto.ts).
  const recorte = recortarHistorial(mensajesDelCliente);
  if (!recorte.ok) {
    return NextResponse.json(
      { error: "El mensaje es demasiado largo." },
      { status: 413 },
    );
  }
  const messages = recorte.mensajes;
  if (recorte.descartados > 0) {
    logEvent({ event: "chat.historial.recortado", user_id: user.id, status: "ok", descartados: recorte.descartados });
  }

  const supabase = await createClient();

  // Verify the conversation belongs to the user (RLS already enforces this,
  // but we want a clean 403 instead of an opaque insert error).
  const { data: conversation } = await supabase
    .from("ai_conversations")
    .select("id, user_id, title")
    .eq("id", conversationId)
    .maybeSingle();

  if (!conversation || conversation.user_id !== user.id) {
    return NextResponse.json(
      { error: "Conversación no encontrada." },
      { status: 404 },
    );
  }

  logEvent({
    event: "chat.request.start",
    user_id: user.id,
    conv_id: conversationId,
    status: "ok",
  });

  // Persist the latest user message before kicking off the stream so it
  // survives even if the stream is cancelled mid-flight.
  const lastMessage = messages[messages.length - 1];
  if (lastMessage?.role === "user") {
    const content = extractUserText(lastMessage);
    if (content.length > 0) {
      const { error: insertErr } = await supabase
        .from("ai_messages")
        .insert({
          conversation_id: conversationId,
          role: "user",
          content,
        });
      if (insertErr) {
        console.error("[/api/chat] user message insert error:", insertErr);
      }

      // If the conversation has no title yet, seed it from the first user msg.
      if (!conversation.title) {
        const title = content.slice(0, 80);
        await supabase
          .from("ai_conversations")
          .update({ title, updated_at: new Date().toISOString() })
          .eq("id", conversationId);
      } else {
        await supabase
          .from("ai_conversations")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", conversationId);
      }
    }
  }

  const modelMessages = await convertToModelMessages(messages);

  // ------------------------------------------------------------------
  // Build system prompt + select tools based on active agent context.
  // ------------------------------------------------------------------
  let systemPrompt: string;
  let activeTools: Partial<typeof chatTools>;
  // Firma del agente que responde este turno (se emite al cliente y se persiste).
  let agentMeta: AgentMeta = AGENT_META.planificacion;

  // Último texto del coach en este turno: lo usan tanto el orquestador de
  // biblioteca (routeLibraryAgent) como el desvío a natación desde /chat.
  const lastUserText = [...messages]
    .reverse()
    .map((m) => extractUserText(m))
    .find((t) => t.length > 0) ?? "";

  // Funciones en reserva encendidas por el entrenador (Ajustes › En reserva).
  // Fail-soft: si la lectura falla, ninguna — las tools que escriben la
  // estructura del plan por fuera del mapa se quedan fuera.
  const { visibles: encendidas } = await leerFuncionesEnReserva();
  const motorDeLaFoto = encendidas.includes("motor_foto");

  // AGENTE FIJADO POR EL COACH (barra del hilo). Manda sobre el orquestador:
  // si ha elegido a mano, el router no tiene nada que decidir. Se valida contra
  // el registro — el valor llega del cliente y podría ser cualquier cosa.
  const forcedAgent: AgentId | null = isAgentId(body.forcedAgentId)
    ? body.forcedAgentId
    : null;

  if (forcedAgent != null) {
    agentMeta = AGENT_META[forcedAgent];
    // El agente de planificación necesita su metodología igual que en la rama
    // automática; los otros dos no la usan.
    let methodologyCtx: MethodologyAiContext | null = null;
    if (forcedAgent === "planificacion" && planningContext != null) {
      methodologyCtx = await resolveMethodologyContext(supabase, planningContext);
    }
    const turn = buildForcedAgentTurn(forcedAgent, {
      libraryContext,
      methodologyCtx,
      encendidas,
    });
    systemPrompt = turn.systemPrompt;
    activeTools = turn.activeTools;
  } else if (libraryContext != null) {
    // Copiloto de Biblioteca = ORQUESTADOR: enruta el turno al especialista.
    const discipline =
      typeof (libraryContext as { discipline?: unknown }).discipline === "string"
        ? ((libraryContext as { discipline: string }).discipline)
        : null;
    // ¿Hay REJILLA abierta? El router la necesita para que un turno sobre la
    // rejilla derivada lo lleve el agente de biblioteca, que es el que recibe
    // la tabla del nivel (`copilot-grid-actions.ts`) y abre el panel de
    // escribir con lo que él pida.
    const hasGrid =
      (libraryContext as { grid?: unknown } | null)?.grid != null;
    const agentId = await routeLibraryAgent({
      userText: lastUserText,
      discipline,
      hasGrid,
    });
    agentMeta = AGENT_META[agentId];

    if (agentId === "natacion") {
      // Subagente Natación (estilo OpenSwim). Le pasamos también el contexto de
      // biblioteca para que sepa qué entreno está mejorando el coach
      // (improveWorkoutId) y se lo pase a vary_swim_block sin pedirlo.
      systemPrompt =
        buildSwimAgentPrompt() + buildLibraryContextSection(libraryContext);
      activeTools = selectTools("natacion", encendidas);
    } else {
      // Agente Biblioteca (general): diseñar contenido reutilizable.
      systemPrompt =
        buildLibraryAgentPrompt() + buildLibraryContextSection(libraryContext);
      activeTools = selectTools("biblioteca", encendidas);
    }
  } else if (planningContext != null && isSwimAgentIntent(lastUserText)) {
    // `/chat` trae planningContext SIEMPRE, pero una petición de NATACIÓN
    // (bloque de técnica por una carencia, editar una parte, crear/variar/
    // transformar una serie) necesita el AGENTE NATACIÓN: es el único con las
    // tools de Swim Pro (generate_swim_technique_block, edit_swim_part,
    // transform_swim_workout…). El agente de planificación solo selecciona del
    // catálogo, así que antes devolvía prosa o "sin resultados". No le pasamos
    // libraryContext (no hay); el prompt de natación funciona sin él.
    agentMeta = AGENT_META.natacion;
    // Con atleta o grupo en pantalla, se le dice cuál: así pasa su id a
    // generate_swim_technique_block y se usan sus carencias guardadas. Sin
    // ninguno, el prompt de siempre (el roster de /chat le haría preguntar).
    systemPrompt =
      buildSwimAgentPrompt() +
      (planningContext.athleteId || planningContext.groupId
        ? buildPlanningContextSection(planningContext)
        : "");
    activeTools = selectTools("natacion", encendidas);
  } else if (planningContext != null) {
    // Planning agent: coach is planning workouts for an athlete.
    const methodologyCtx = await resolveMethodologyContext(
      supabase,
      planningContext,
    );
    systemPrompt =
      buildPlanningAgentPrompt(methodologyCtx, { motorDeLaFoto }) +
      buildPlanningContextSection(planningContext);
    activeTools = selectTools("planificacion", encendidas);
  } else {
    // Default: planning agent without athlete context.
    systemPrompt = buildPlanningAgentPrompt(null, { motorDeLaFoto });
    activeTools = selectTools("planificacion", encendidas);
  }

  // Por qué terminó este turno. Lo fijan `execute` (caso normal) y `onAbort`
  // (cancelado / sin tiempo), y lo lee el `onFinish` del stream de UI para
  // decidir QUÉ SE GUARDA: nunca un mensaje de cero caracteres.
  let motivo: MotivoDeCorte = "completo";
  // Lo que se le dijo del fallo del modelo, ya traducido. Se guarda con el
  // mensaje en vez del genérico «error del modelo» (ver `contenidoAGuardar`).
  let mensajeDelError: string | null = null;

  const result = streamText({
    model: modelFor("chat"),
    system: systemPrompt,
    messages: modelMessages,
    tools: activeTools,
    // PRESUPUESTO DEL TURNO (lib/ai/chat-presupuesto.ts, con la procedencia
    // medida de cada número). Los tres topes cubren averías distintas:
    //  · `maxOutputTokens` acota UN paso — es el que faltaba el 2026-08-27,
    //    cuando un ÚNICO paso se fue a los 128.000 tokens de salida (el techo
    //    del propio gpt-5) y costó $1,29 él solo;
    //  · `stopWhen` acota el TURNO entero, porque `maxOutputTokens` es por
    //    paso y con 8 pasos el peor caso se multiplica por 8;
    //  · `timeout` acota el RELOJ, 60 s por debajo del `maxDuration = 300`
    //    de arriba para que el corte lo demos nosotros —con un aviso que se
    //    lee— y no la plataforma, que mata la función en silencio.
    maxOutputTokens: CHAT_MAX_TOKENS_POR_PASO,
    stopWhen: condicionesDeParadaDelChat(),
    timeout: CHAT_PRESUPUESTO_TIEMPO_MS,
    // El coach pulsa "Detener" y el cliente aborta el fetch DE VERDAD
    // (components/chat/chat-thread.tsx), pero el servidor no se enteraba: el
    // modelo seguía generando —y facturando— sin nadie al otro lado. Las dos
    // llamadas del 27-ago siguieron 25 y 46 minutos después de que su pantalla
    // se quedara muda.
    abortSignal: req.signal,
    // Sin `providerOptions`: el esfuerzo (`low`, antes `reasoningEffort:
    // "minimal"` de gpt-5), los `fallbacks`, la caché de sistema y
    // conversación y el «pensamiento preservado» los pone la tarea `chat`
    // (lib/ai/model-config.ts → lib/ai/ajustes-de-claude.ts).
    onAbort: async ({ steps }) => {
      // Cancelado por el coach vs. sin tiempo: lo distingue quién abortó.
      motivo = req.signal.aborted ? "cancelado" : "tiempo";
      const usage = usoAcumuladoDelTurno(steps);
      logEvent({
        event: "chat.turno.cortado",
        level: "warn",
        user_id: user.id,
        conv_id: conversationId,
        duration_ms: Date.now() - startedAt,
        status: "aborted",
        motivo,
        output_tokens: usage.outputTokens,
      });
      // Un turno abortado TAMBIÉN se paga. Sin esto su coste no dejaba rastro
      // en `ai_usage` y el gasto real quedaba por debajo de lo apuntado.
      await recordAiUsage({
        task: "chat",
        usage,
        conversationId,
        durationMs: Date.now() - startedAt,
        metadata: { motivo, abortado: true },
        supabase: supabase,
        userId: user.id,
      });
    },
    onFinish: async ({ totalUsage, finishReason }) => {
      // El modelo y el coste los deriva `recordAiUsage` de la `task`.
      await recordAiUsage({
        task: "chat",
        usage: totalUsage,
        conversationId,
        durationMs: Date.now() - startedAt,
        // `finish_reason` no se guardaba en ninguna parte, y por eso NADIE
        // pudo ver que las dos llamadas del 27-ago habían topado contra el
        // techo del modelo. Ahora el corte queda medido, no deducido.
        metadata: {
          finish_reason: finishReason,
          motivo: motivoDeCorte({
            finishReason,
            tokensDeSalida: totalUsage.outputTokens ?? 0,
          }),
        },
        // Cast: la interfaz mínima del helper no admite el cliente tipado.
        supabase: supabase,
        userId: user.id,
      });
    },
  });

  const uiStream = createUIMessageStream({
    originalMessages: messages,
    execute: async ({ writer }) => {
      // Firma del agente que responde este turno (transient: señal en vivo para
      // que el cliente pinte el nombre; la persistencia va aparte en onFinish).
      writer.write({
        type: "data-agent",
        data: { id: agentMeta.id, name: agentMeta.name },
        transient: true,
      });
      // ⚠️ EL `onError` NO ES OPCIONAL AQUÍ, y por no ponerlo se escapó el
      // error de OpenAI a la pantalla del entrenador.
      //
      // Hay DOS `onError` en esta función y NO cubren lo mismo:
      //   - el de `createUIMessageStream` (abajo) solo atrapa lo que se lanza
      //     dentro de este `execute`;
      //   - éste, el de `toUIMessageStream`, es el del stream DEL MODELO —
      //     que es por donde entra todo lo de OpenAI.
      //
      // Sin él, el SDK usa su default `getErrorMessage`, que devuelve
      // `error.message` tal cual (inglés) o, para los errores de tool que
      // ejecuta el proveedor, literalmente `JSON.stringify(error)`
      // (comprobado en node_modules/ai/dist/index.js:8137). De ahí salía el
      // globo con el JSON de OpenAI, su enlace de facturación y todo.
      writer.merge(
        result.toUIMessageStream({
          onError: (error) => {
            mensajeDelError = registrarError("chat.stream.modelo", error, {
              userId: user.id,
              contexto: { conv_id: conversationId },
            }).mensaje;
            return mensajeDelError;
          },
        }),
      );

      // Citas RAG: cuando alguna tool devuelve `citations`, las recolectamos y
      // las emitimos como data part transitoria (señal en vivo para pintar
      // "Fuentes"; la persistencia va aparte en onFinish, igual que data-agent).
      try {
        const toolResults = await result.toolResults;
        const citations = collectCitations(
          toolResults.map((tr) => (tr as { output?: unknown }).output),
        );
        if (citations.length > 0) {
          writer.write({
            type: "data-citations",
            data: citations,
            transient: true,
          });
        }
      } catch (err) {
        console.warn(
          "[/api/chat] citation collect error:",
          err instanceof Error ? err.message : String(err),
        );
      }

      // AVISO DE CORTE. Si el turno no terminó entero, el coach tiene que
      // ENTERARSE: el fallo del 27-ago fueron 46 minutos y cero caracteres, y
      // un tope que produce silencio es peor que no tener tope.
      //
      // Va como parte de TEXTO, no como data part, a propósito: el cliente ya
      // sabe pintar text-start/text-delta/text-end, así que el aviso se ve en
      // vivo Y queda dentro del mensaje sin tocar la UI (que la comparten cinco
      // superficies).
      try {
        const razon = await result.finishReason;
        const uso = await result.totalUsage;
        motivo = motivoDeCorte({
          finishReason: razon,
          tokensDeSalida: uso.outputTokens ?? 0,
        });
        // Si el fallo ya salió en pantalla traducido (el globo de error del
        // `onError` de arriba), no se le añade debajo el genérico «error del
        // modelo»: sería decir lo mismo peor.
        const aviso =
          motivo === "error" && mensajeDelError ? null : avisoDeCorte(motivo);
        if (aviso) {
          const id = "aviso-de-corte";
          writer.write({ type: "text-start", id });
          writer.write({ type: "text-delta", id, delta: `\n\n${aviso}` });
          writer.write({ type: "text-end", id });
          logEvent({
            event: "chat.turno.cortado",
            level: "warn",
            user_id: user.id,
            conv_id: conversationId,
            duration_ms: Date.now() - startedAt,
            status: "ok",
            motivo,
            output_tokens: uso.outputTokens ?? 0,
          });
        }
      } catch (err) {
        console.warn(
          "[/api/chat] aviso de corte:",
          err instanceof Error ? err.message : String(err),
        );
      }
    },
    onFinish: async ({ responseMessage }) => {
      try {
        const parts = responseMessage.parts ?? [];
        const text = parts
          .map((p) => (p.type === "text" ? p.text : ""))
          .filter(Boolean)
          .join("\n")
          .trim();

        // Collect tool invocations (UI tool parts have type "tool-<name>" or
        // type "dynamic-tool"). Store them as a structured JSON blob.
        const toolParts = parts.filter(
          (p) => typeof p.type === "string" && p.type.startsWith("tool-"),
        );

        // Log each tool invocation (metadatos, sin PII).
        for (const tp of toolParts) {
          const rawType = typeof tp.type === "string" ? tp.type : "";
          const toolName = rawType.startsWith("tool-")
            ? rawType.slice("tool-".length)
            : "unknown";
          const state =
            (tp as { state?: string }).state ?? "output-available";
          logEvent({
            event: "chat.tool_call",
            user_id: user.id,
            conv_id: conversationId,
            tool_name: toolName,
            status: state === "output-error" ? "error" : "ok",
          });
        }

        // Citas RAG presentes en los outputs de las tools de este turno.
        const citations = collectCitations(
          toolParts.map((tp) => (tp as { output?: unknown }).output),
        );

        const { error: insertErr } = await supabase.from("ai_messages").insert({
          conversation_id: conversationId,
          role: "assistant",
          // NUNCA un mensaje de cero caracteres. Los dos del 27-ago se
          // guardaron vacíos y el historial se quedó mudo sobre 46 minutos y
          // $1,29: si no hay texto, se guarda POR QUÉ no lo hay.
          content: contenidoAGuardar(text, motivo, mensajeDelError),
          tool_calls: toolParts.length > 0 ? (toolParts as unknown as object) : null,
          agent_id: agentMeta.id,
          agent_name: agentMeta.name,
          citations: citations.length > 0 ? (citations as unknown as object) : null,
        });

        if (insertErr) {
          console.error("[/api/chat] assistant message insert error:", insertErr);
        }

        await supabase
          .from("ai_conversations")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", conversationId);

        logEvent({
          event: "chat.request.end",
          user_id: user.id,
          conv_id: conversationId,
          duration_ms: Date.now() - startedAt,
          status: "ok",
          tool_count: toolParts.length,
          text_len: text.length,
        });
      } catch (err) {
        logEvent({
          event: "chat.request.end",
          level: "error",
          user_id: user.id,
          conv_id: conversationId,
          duration_ms: Date.now() - startedAt,
          status: "error",
          error: err instanceof Error ? err.message : String(err),
        });
        console.error("[/api/chat] onFinish error:", err);
      }
    },
    // Este `onError` cubre lo que se lanza dentro de `execute` (ver el de
    // `toUIMessageStream`, que cubre el stream del modelo). Antes devolvía
    // «Ha ocurrido un error con el modelo. Inténtalo de nuevo.»: en español,
    // sí, pero es justo el mensaje que NO deja decidir — con la IA sin saldo,
    // «inténtalo de nuevo» manda al entrenador a reintentar para siempre.
    onError: (error) =>
      registrarError("chat.stream.error", error, {
        userId: user.id,
        contexto: { conv_id: conversationId, duration_ms: Date.now() - startedAt },
      }).mensaje,
  });

  return createUIMessageStreamResponse({ stream: uiStream });
}
