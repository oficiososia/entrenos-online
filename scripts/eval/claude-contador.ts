/**
 * claude-contador.ts — EL CONTADOR de las pruebas con Claude de verdad
 * (14-dic-2026). Envuelve `globalThis.fetch` y, por cada llamada a
 * `api.anthropic.com/v1/messages` (la del AI SDK y la del SDK oficial, que
 * usan las dos el `fetch` global), apunta: modelo pedido y servido, esfuerzo,
 * `tool_choice`, si iba por salida nativa (`output_config.format`) o por
 * herramienta, `stop_reason`, si saltó el fallback de servidor (bloque
 * `fallback` / `usage.iterations`), tokens (entrada, caché leída y escrita,
 * salida), latencia, estado HTTP y el coste con los precios de Claude 5.5.
 *
 * No cambia NADA de la petición ni de la respuesta (lee una copia). Lo usan
 * `claude-humo-tareas.ts` y los bancos con Claude. Sin E/S propia salvo
 * `guardarLlamadas`.
 */

import { writeFileSync } from "node:fs";

/** $ por millón: entrada, salida. La caché leída es 0,05× la entrada; la escritura (5 min), 1,25×. */
export const PRECIOS: Record<string, { in: number; out: number }> = {
  "claude-opus-5-5": { in: 4, out: 20 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
  // Por si el fallback de servidor sirve con otro modelo (se cobra a su precio).
  "claude-opus-5": { in: 5, out: 25 },
  "claude-opus-4-8": { in: 5, out: 25 },
  "claude-sonnet-5": { in: 2, out: 10 },
};

export interface LlamadaApuntada {
  etiqueta: string;
  url: string;
  status: number;
  ms: number;
  modeloPedido: string | null;
  modeloServido: string | null;
  esfuerzo: string | null;
  thinking: unknown;
  toolChoice: unknown;
  herramientas: string[];
  salidaNativa: boolean;
  fallbacks: unknown;
  maxTokens: number | null;
  streaming: boolean;
  stopReason: string | null;
  stopDetails: unknown;
  fallbackSaltado: boolean;
  bloques: string[];
  entrada: number;
  cacheLeida: number;
  cacheEscrita: number;
  salida: number;
  costeUsd: number;
  error: string | null;
}

export const LLAMADAS: LlamadaApuntada[] = [];
let etiquetaActual = "(sin etiqueta)";

/** Lo que se apunte a partir de aquí va con esta etiqueta (la tarea o el caso). */
export function etiquetar(etiqueta: string): void {
  etiquetaActual = etiqueta;
}

export function costeDe(modelo: string | null, u: { entrada: number; cacheLeida: number; cacheEscrita: number; salida: number }): number {
  const p = (modelo && PRECIOS[modelo]) || PRECIOS["claude-opus-5-5"]!;
  return (u.entrada * p.in + u.cacheLeida * p.in * 0.05 + u.cacheEscrita * p.in * 1.25 + u.salida * p.out) / 1e6;
}

export function gastoTotal(): number {
  return LLAMADAS.reduce((s, l) => s + l.costeUsd, 0);
}

/** Corta si se pasaría del tope (lo llama quien lanza una tanda). */
export function comprobarTope(tope: number, previo = 0): void {
  const total = previo + gastoTotal();
  if (total > tope) throw new Error(`TOPE DE GASTO: ${total.toFixed(2)} $ > ${tope} $`);
}

function leerSse(texto: string) {
  let modelo: string | null = null;
  let stop: string | null = null;
  let stopDetails: unknown = null;
  const u = { entrada: 0, cacheLeida: 0, cacheEscrita: 0, salida: 0 };
  const bloques: string[] = [];
  let fallback = false;
  for (const linea of texto.split("\n")) {
    if (!linea.startsWith("data:")) continue;
    let ev: Record<string, any>;
    try {
      ev = JSON.parse(linea.slice(5));
    } catch {
      continue;
    }
    if (ev.type === "message_start") {
      modelo = ev.message?.model ?? modelo;
      const us = ev.message?.usage ?? {};
      u.entrada = us.input_tokens ?? u.entrada;
      u.cacheLeida = us.cache_read_input_tokens ?? u.cacheLeida;
      u.cacheEscrita = us.cache_creation_input_tokens ?? u.cacheEscrita;
      u.salida = us.output_tokens ?? u.salida;
    } else if (ev.type === "content_block_start") {
      bloques.push(ev.content_block?.type ?? "?");
      if (ev.content_block?.type === "fallback") fallback = true;
    } else if (ev.type === "message_delta") {
      stop = ev.delta?.stop_reason ?? stop;
      stopDetails = ev.delta?.stop_details ?? stopDetails;
      const us = ev.usage ?? {};
      if (us.input_tokens != null) u.entrada = us.input_tokens;
      if (us.cache_read_input_tokens != null) u.cacheLeida = us.cache_read_input_tokens;
      if (us.cache_creation_input_tokens != null) u.cacheEscrita = us.cache_creation_input_tokens;
      if (us.output_tokens != null) u.salida = us.output_tokens;
      if (Array.isArray(us.iterations) && us.iterations.some((i: any) => i?.type === "fallback_message")) fallback = true;
    }
  }
  return { modelo, stop, stopDetails, u, bloques, fallback };
}

/** Instala el contador (idempotente). */
export function instalarContador(): void {
  const g = globalThis as { __contadorClaude?: boolean; fetch: typeof fetch };
  if (g.__contadorClaude) return;
  g.__contadorClaude = true;
  const original = g.fetch.bind(globalThis);
  g.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("api.anthropic.com") || !url.includes("/messages")) return original(input, init);
    let cuerpo: Record<string, any> = {};
    try {
      cuerpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    } catch {
      /* cuerpo no JSON */
    }
    const etiqueta = etiquetaActual;
    const t0 = Date.now();
    const base: LlamadaApuntada = {
      etiqueta,
      url,
      status: 0,
      ms: 0,
      modeloPedido: cuerpo.model ?? null,
      modeloServido: null,
      esfuerzo: cuerpo.output_config?.effort ?? null,
      thinking: cuerpo.thinking ?? null,
      toolChoice: cuerpo.tool_choice ?? null,
      herramientas: Array.isArray(cuerpo.tools) ? cuerpo.tools.map((t: any) => t.name ?? t.type) : [],
      salidaNativa: cuerpo.output_config?.format != null,
      fallbacks: cuerpo.fallbacks ?? null,
      maxTokens: cuerpo.max_tokens ?? null,
      streaming: cuerpo.stream === true,
      stopReason: null,
      stopDetails: null,
      fallbackSaltado: false,
      bloques: [],
      entrada: 0,
      cacheLeida: 0,
      cacheEscrita: 0,
      salida: 0,
      costeUsd: 0,
      error: null,
    };
    let res: Response;
    try {
      res = await original(input, init);
    } catch (e) {
      LLAMADAS.push({ ...base, ms: Date.now() - t0, error: (e as Error).message });
      throw e;
    }
    const copia = res.clone();
    const apuntar = async () => {
      const texto = await copia.text();
      const ms = Date.now() - t0;
      const fila = { ...base, status: res.status, ms };
      if (!res.ok) {
        fila.error = texto.slice(0, 600);
      } else if (fila.streaming || texto.startsWith("event:") || texto.startsWith("data:")) {
        const s = leerSse(texto);
        Object.assign(fila, {
          modeloServido: s.modelo,
          stopReason: s.stop,
          stopDetails: s.stopDetails,
          bloques: s.bloques,
          fallbackSaltado: s.fallback,
          ...s.u,
        });
      } else {
        try {
          const j = JSON.parse(texto);
          const us = j.usage ?? {};
          Object.assign(fila, {
            modeloServido: j.model ?? null,
            stopReason: j.stop_reason ?? null,
            stopDetails: j.stop_details ?? null,
            bloques: (j.content ?? []).map((b: any) => b.type),
            fallbackSaltado:
              (j.content ?? []).some((b: any) => b.type === "fallback") ||
              (Array.isArray(us.iterations) && us.iterations.some((i: any) => i?.type === "fallback_message")),
            entrada: us.input_tokens ?? 0,
            cacheLeida: us.cache_read_input_tokens ?? 0,
            cacheEscrita: us.cache_creation_input_tokens ?? 0,
            salida: us.output_tokens ?? 0,
          });
        } catch (e) {
          fila.error = `respuesta no JSON: ${(e as Error).message}`;
        }
      }
      fila.costeUsd = costeDe(fila.modeloServido ?? fila.modeloPedido, fila);
      LLAMADAS.push(fila);
    };
    // En streaming el cuerpo llega mientras el AI SDK lo consume: se apunta al acabar.
    pendientes.push(apuntar().catch((e) => LLAMADAS.push({ ...base, status: res.status, ms: Date.now() - t0, error: `contador: ${(e as Error).message}` })));
    return res;
  }) as typeof fetch;
}

const pendientes: Promise<unknown>[] = [];

/** Espera a que se apunten las respuestas en vuelo (streaming). */
export async function esperarApuntes(): Promise<void> {
  await Promise.all(pendientes.splice(0));
}

export function resumenDe(etiqueta: string) {
  const ls = LLAMADAS.filter((l) => l.etiqueta === etiqueta);
  return {
    llamadas: ls.length,
    ms: ls.reduce((s, l) => s + l.ms, 0),
    coste: ls.reduce((s, l) => s + l.costeUsd, 0),
    entrada: ls.reduce((s, l) => s + l.entrada + l.cacheLeida + l.cacheEscrita, 0),
    salida: ls.reduce((s, l) => s + l.salida, 0),
    stops: [...new Set(ls.map((l) => l.stopReason))],
    errores: ls.filter((l) => l.error).map((l) => `${l.status}: ${l.error}`),
    fallback: ls.some((l) => l.fallbackSaltado),
    modelos: [...new Set(ls.map((l) => l.modeloServido ?? l.modeloPedido))],
  };
}

export function guardarLlamadas(ruta: string, extra: Record<string, unknown> = {}): void {
  writeFileSync(ruta, JSON.stringify({ gastoUsd: gastoTotal(), ...extra, llamadas: LLAMADAS }, null, 2));
}

export function percentil(xs: number[], p: number): number {
  if (xs.length === 0) return NaN;
  const o = [...xs].sort((a, b) => a - b);
  const i = Math.min(o.length - 1, Math.max(0, Math.ceil((p / 100) * o.length) - 1));
  return o[i]!;
}
