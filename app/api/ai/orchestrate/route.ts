/**
 * POST /api/ai/orchestrate
 *
 * Unified orchestration endpoint for macro / meso / micro planning pipelines.
 *
 * Auth: requireUser() — active session mandatory.
 * Rate-limiting: por usuario+ruta en el handler (checkRateLimit, 10/min).
 *   NOTA: lib/rate-limit.ts es solo-memoria (per-instance) — no sirve en
 *   multi-instancia; para v1 (un entrenador) basta. Migrar a un store
 *   compartido (Vercel KV / Upstash) si se llega a multiusuario.
 * Idempotency: Idempotency-Key header + in-process Map, TTL 5 min.
 *
 * Phase-by-phase generation (Sprint 2): cascade removed. Each mode (macro/meso/micro)
 * is generated independently. The coach reviews and accepts each phase before
 * generating the next one. Phase locks are enforced server-side in the pipelines.
 *
 * maxDuration = 60 — single-phase calls are fast; no cascade chains.
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { OrchestrateInputSchema, MacroInputSchema } from "@/lib/orchestrator/types";
import { OrchestrateError } from "@/lib/orchestrator/db-helpers";
import { runMacroPipeline, resolveMacroInputFromDb } from "@/lib/orchestrator/macro-pipeline";
import { runMesoPipeline } from "@/lib/orchestrator/meso-pipeline";
import { runMicroPipeline } from "@/lib/orchestrator/micro-pipeline";

export const maxDuration = 60; // single-phase generation

// Rate-limit por usuario+ruta. Ruta de IA cara (pipelines macro/meso/micro con
// LLM); tope 10/min. Deja de estar "diferido a Edge middleware" (ver docstring
// original) — se aplica aquí, en el handler, con la misma infra que el chat.
// NOTA: `lib/rate-limit.ts` es SOLO-MEMORIA (per-instance) — no sirve en
// multi-instancia; para v1 (un entrenador) basta. Migrar a Vercel KV / Upstash
// si se llega a multiusuario: el hook queda listo (cambiar checkRateLimit).
const AI_RATE_MAX = 10;
const AI_RATE_WINDOW_MS = 60_000;

// ---------------------------------------------------------------------------
// Idempotency cache — in-process Map, TTL 5 min.
// V1 only: acceptable without Redis for the volume D4.3 targets.
// ---------------------------------------------------------------------------

const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;

interface IdempotencyCacheEntry {
  bodyHash: string;
  response: unknown;
  ts: number;
}

const idempotencyCache = new Map<string, IdempotencyCacheEntry>();

function purgeStale(): void {
  const now = Date.now();
  for (const [k, v] of idempotencyCache.entries()) {
    if (now - v.ts > IDEMPOTENCY_TTL_MS) idempotencyCache.delete(k);
  }
}

async function hashBody(body: string): Promise<string> {
  const data = new TextEncoder().encode(body);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ---------------------------------------------------------------------------
// POST handler
// ---------------------------------------------------------------------------

export async function POST(req: Request) {
  // 1. Parse raw body (needed for idempotency hashing)
  const rawBody = await req.text();
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "ValidationError", detail: "invalid_json" },
      { status: 400 },
    );
  }

  // 2. Validate schema
  const parsed = OrchestrateInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "ValidationError", detail: parsed.error.message },
      { status: 400 },
    );
  }

  // 2b. For macro mode: apply cross-field refinements (periodization_id OR direct fields).
  // OrchestrateInputSchema uses MacroInputBaseSchema (plain ZodObject, no refinements)
  // to satisfy discriminatedUnion; the full refinements live on MacroInputSchema.
  if (parsed.data.mode === "macro") {
    const macroRefined = MacroInputSchema.safeParse(parsed.data);
    if (!macroRefined.success) {
      return NextResponse.json(
        { error: "ValidationError", detail: macroRefined.error.message },
        { status: 400 },
      );
    }
  }

  // 3. Auth
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 3b. Rate-limit por usuario+ruta (ver nota sobre solo-memoria arriba).
  const rl = checkRateLimit(
    `${user.id}:orchestrate`,
    AI_RATE_MAX,
    AI_RATE_WINDOW_MS,
  );
  if (!rl.ok) {
    const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs ?? 1000) / 1000));
    return NextResponse.json(
      { error: "RateLimited", detail: "Demasiadas peticiones seguidas. Prueba en un momento." },
      { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
    );
  }

  // 4. Idempotency-Key check
  let willCacheKey: string | null = null;
  let willCacheHash: string | null = null;

  const idemKey = req.headers.get("Idempotency-Key");
  if (idemKey) {
    purgeStale();
    const currentHash = await hashBody(rawBody);
    const cached = idempotencyCache.get(idemKey);
    if (cached) {
      if (cached.bodyHash === currentHash) {
        // Return cached response without touching the DB/LLM
        return NextResponse.json(cached.response, { status: 200 });
      }
      // Same key, different body → conflict
      return NextResponse.json({ error: "IdempotencyConflict" }, { status: 409 });
    }
    // Will cache on success (2xx)
    willCacheKey = idemKey;
    willCacheHash = currentHash;
  }

  // 5. Dispatch to the appropriate pipeline
  try {
    let result: unknown;

    if (parsed.data.mode === "macro") {
      const macroData = parsed.data;
      if (macroData.periodization_id) {
        // DB-derivation mode: resolve all required fields from the periodization
        const resolved = await resolveMacroInputFromDb(
          supabase,
          macroData.periodization_id,
          macroData.athlete_id,
          user.id,
          {
            ctl_actual: macroData.ctl_actual,
            ctl_objetivo: macroData.ctl_objetivo,
            quality_threshold: macroData.quality_threshold,
            escalation_threshold: macroData.escalation_threshold,
            methodology_description: macroData.methodology_description,
            methodology_overrides: macroData.methodology_overrides,
          },
        );
        result = await runMacroPipeline(resolved, supabase, user.id);
      } else {
        // Direct (eval-harness) mode: all fields provided explicitly.
        // periodization_id must be provided in direct mode since the pipeline
        // no longer creates a periodization — it works on an existing one.
        if (!macroData.periodization_name || !macroData.start_date || !macroData.end_date || !macroData.ctl_actual || !macroData.ctl_objetivo || !macroData.goal_events) {
          return NextResponse.json(
            { error: "ValidationError", detail: "Direct macro mode requires periodization_name, start_date, end_date, ctl_actual, ctl_objetivo, and goal_events" },
            { status: 400 },
          );
        }
        // Direct mode requires an existing periodization_id. Without it, we cannot
        // link the proposal to a periodization. Callers must use periodization_id mode.
        return NextResponse.json(
          { error: "ValidationError", detail: "Direct macro mode without periodization_id is no longer supported. Provide periodization_id." },
          { status: 400 },
        );
      }
    } else if (parsed.data.mode === "meso") {
      const mesoData = parsed.data;

      // Resolve mesocycle_id from periodization_id when not provided directly.
      // This prevents stale IDs after orchestrate_macro_materialize replaces mesocycles.
      let resolvedMesocycleId = mesoData.mesocycle_id;
      if (!resolvedMesocycleId && mesoData.periodization_id) {
        const { data: firstMeso, error: mesoLookupError } = await supabase
          .from("mesocycles")
          .select("id")
          .eq("periodization_id", mesoData.periodization_id)
          .order("order_index", { ascending: true })
          .limit(1)
          .maybeSingle();

        if (mesoLookupError) {
          return NextResponse.json(
            { error: "DbError", detail: mesoLookupError.message },
            { status: 500 },
          );
        }
        if (!firstMeso) {
          return NextResponse.json(
            { error: "NotFound", detail: `No mesocycles found for periodization ${mesoData.periodization_id}` },
            { status: 404 },
          );
        }
        resolvedMesocycleId = firstMeso.id as string;
      }

      if (!resolvedMesocycleId) {
        return NextResponse.json(
          { error: "ValidationError", detail: "Provide mesocycle_id or periodization_id for meso mode" },
          { status: 400 },
        );
      }

      result = await runMesoPipeline(
        { ...mesoData, mesocycle_id: resolvedMesocycleId },
        supabase,
        user.id,
      );
    } else {
      // mode === "micro"
      result = await runMicroPipeline(parsed.data, supabase, user.id);
    }

    // Cache the response if we have an idempotency key
    if (willCacheKey !== null && willCacheHash !== null) {
      idempotencyCache.set(willCacheKey, {
        bodyHash: willCacheHash,
        response: result,
        ts: Date.now(),
      });
    }

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof OrchestrateError) {
      const payload: Record<string, unknown> = { error: err.code };
      if (err.detail) payload.detail = err.detail;
      if (err.extra) Object.assign(payload, err.extra);
      return NextResponse.json(payload, { status: err.httpStatus });
    }

    // AbortError should be caught by pipelines via llm-caller, but guard here too
    if (
      typeof err === "object" &&
      err !== null &&
      "name" in err &&
      (err as { name: string }).name === "AbortError"
    ) {
      return NextResponse.json({ error: "AITimeout" }, { status: 504 });
    }

    console.error("[orchestrate] unexpected", err);
    return NextResponse.json({ error: "InternalError" }, { status: 500 });
  }
}
