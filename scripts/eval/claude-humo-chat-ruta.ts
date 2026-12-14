/**
 * claude-humo-chat-ruta.ts — EL COPILOTO DE VERDAD con Claude (14-dic-2026):
 * tres turnos contra `/api/chat` del servidor de desarrollo (por defecto
 * http://localhost:3012), con la sesión GRABADA de la cuenta de PRUEBA
 * (`tests/.auth/coach-prueba.json`, `entrenador.prueba@entrenos.test`). Cada
 * turno reenvía el historial como lo haría `useChat` (los mensajes de la UI,
 * con sus partes de razonamiento y de herramientas), así se prueba el
 * «pensamiento preservado» entre turnos con el sistema y las herramientas
 * cambiando.
 *
 * QUÉ ESCRIBE: en la cuenta de PRUEBA, una conversación (`ai_conversations`)
 * con sus mensajes (`ai_messages`) y las filas de gasto (`ai_usage`). Al
 * acabar BORRA la conversación y sus mensajes (las filas de `ai_usage` de la
 * cuenta de prueba se quedan: son el registro del gasto). Nunca toca la cuenta
 * real. Lee el gasto de `ai_usage` (no pasa por este proceso).
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/claude-humo-chat-ruta.ts
 */

process.loadEnvFile("C:/Users/migue/Desktop/entrenos-online/.env.local");

import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { readUIMessageStream, type UIMessage, type UIMessageChunk } from "ai";

const BASE = process.env.CHAT_BASE ?? "http://localhost:3012";
const SESION = "C:/Users/migue/Desktop/entrenos-online/tests/.auth/coach-prueba.json";
const SALIDA = "scripts/eval/_claude-chat-ruta.json";
const COACH_REAL = "9388b85d-83e4-49c9-8627-af64c789cb37";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

const TURNOS: Array<{ texto: string; forcedAgentId?: string }> = [
  { texto: "¿Qué atletas tengo y quién tiene una lesión activa? Dímelo en dos líneas." },
  { texto: "Para la que está lesionada, ¿qué le pondrías el jueves en carrera? Solo la propuesta, sin guardar nada." },
  { texto: "Diséñame una sesión de natación Z4 de unos 2500 m para nivel 6, piscina de 25. Solo propónmela.", forcedAgentId: "natacion" },
];

function cookieDeLaSesion(): { cabecera: string; userId: string } {
  const s = JSON.parse(readFileSync(SESION, "utf8")) as { cookies: Array<{ name: string; value: string; domain: string }> };
  const c = s.cookies.filter((x) => x.name.startsWith("sb-") && x.domain === "localhost");
  const v = c.map((x) => x.value).join("");
  const json = JSON.parse(Buffer.from(v.replace(/^base64-/, ""), "base64url").toString("utf8")) as { user: { id: string; email: string } };
  return { cabecera: c.map((x) => `${x.name}=${x.value}`).join("; "), userId: json.user.id };
}

async function* chunksDelSse(res: Response): AsyncGenerator<UIMessageChunk> {
  const lector = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let resto = "";
  for (;;) {
    const { value, done } = await lector.read();
    if (done) break;
    resto += value;
    const lineas = resto.split("\n");
    resto = lineas.pop() ?? "";
    for (const l of lineas) {
      if (!l.startsWith("data:")) continue;
      const d = l.slice(5).trim();
      if (!d || d === "[DONE]") continue;
      yield JSON.parse(d) as UIMessageChunk;
    }
  }
}

async function main() {
  const { cabecera, userId } = cookieDeLaSesion();
  if (userId === COACH_REAL) throw new Error("¡La sesión es la del entrenador REAL! Paro.");
  const { data: perfil } = await db.from("profiles").select("id, role").eq("id", userId).maybeSingle();
  if (perfil?.role !== "prueba") throw new Error(`La sesión no es de la cuenta de prueba (rol ${perfil?.role}). Paro.`);

  const desde = new Date().toISOString();
  const convId = randomUUID();
  const { error: e1 } = await db.from("ai_conversations").insert({ id: convId, user_id: userId, title: "humo Claude (se borra)" } as never);
  if (e1) throw new Error(`no puedo crear la conversación: ${e1.message}`);

  const historial: UIMessage[] = [];
  const turnos: unknown[] = [];
  try {
    for (const [i, t] of TURNOS.entries()) {
      historial.push({ id: randomUUID(), role: "user", parts: [{ type: "text", text: t.texto }] });
      const t0 = Date.now();
      const res = await fetch(`${BASE}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cabecera },
        body: JSON.stringify({ conversationId: convId, messages: historial, ...(t.forcedAgentId ? { forcedAgentId: t.forcedAgentId } : {}) }),
      });
      if (!res.ok) {
        const cuerpo = await res.text();
        turnos.push({ turno: i + 1, status: res.status, error: cuerpo.slice(0, 800) });
        console.log(`turno ${i + 1}: HTTP ${res.status} ${cuerpo.slice(0, 300)}`);
        break;
      }
      let primerTexto: number | null = null;
      let ultimo: UIMessage | null = null;
      const errores: string[] = [];
      const chunks = chunksDelSse(res);
      const conMarca = (async function* () {
        for await (const c of chunks) {
          if (c.type === "text-delta" && primerTexto == null) primerTexto = Date.now() - t0;
          if (c.type === "error") errores.push((c as { errorText?: string }).errorText ?? "error");
          yield c;
        }
      })();
      const stream = new ReadableStream<UIMessageChunk>({
        async pull(ctrl) {
          const n = await conMarca.next();
          if (n.done) ctrl.close();
          else ctrl.enqueue(n.value);
        },
      });
      for await (const m of readUIMessageStream({ stream })) ultimo = m;
      const ms = Date.now() - t0;
      if (ultimo) historial.push(ultimo);
      const partes = ultimo?.parts ?? [];
      const herramientas = partes.filter((p) => p.type.startsWith("tool-") || p.type === "dynamic-tool").map((p) => ({ tipo: p.type, estado: (p as { state?: string }).state, error: (p as { errorText?: string }).errorText }));
      const texto = partes.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join("");
      const razonamiento = partes.filter((p) => p.type === "reasoning").length;
      turnos.push({ turno: i + 1, ms, primerTextoMs: primerTexto, herramientas, razonamiento, errores, texto });
      console.log(`turno ${i + 1}: ${ms} ms (1.er texto ${primerTexto} ms) · ${herramientas.map((h) => `${h.tipo}:${h.estado}`).join(", ")} · razonamiento ${razonamiento} · errores ${errores.length}\n   ${texto.slice(0, 400).replace(/\n/g, " ")}`);
    }
  } finally {
    await new Promise((r) => setTimeout(r, 3000));
    const { data: uso } = await db
      .from("ai_usage")
      .select("task, tool, model, prompt_tokens, completion_tokens, cached_input_tokens, cost_usd, created_at, metadata")
      .eq("user_id", userId)
      .gte("created_at", desde)
      .order("created_at");
    const gasto = (uso ?? []).reduce((s, u) => s + Number(u.cost_usd ?? 0), 0);
    console.log(`\nai_usage de la cuenta de prueba: ${uso?.length ?? 0} filas · $${gasto.toFixed(4)}`);
    for (const u of uso ?? []) console.log(`   ${u.task}/${u.tool ?? "-"} ${u.model} in ${u.prompt_tokens} (caché ${u.cached_input_tokens}) out ${u.completion_tokens} $${u.cost_usd}`);
    writeFileSync(SALIDA, JSON.stringify({ convId, turnos, uso, gastoUsd: gasto, historial }, null, 2));
    await db.from("ai_messages").delete().eq("conversation_id", convId);
    await db.from("ai_conversations").delete().eq("id", convId).eq("user_id", userId);
    console.log(`conversación ${convId} borrada · ${SALIDA}`);
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
