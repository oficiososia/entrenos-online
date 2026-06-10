/**
 * POST /api/ai/orchestrate
 *
 * Unified orchestration endpoint for macro / meso / micro planning pipelines.
 *
 * Auth: requireUser() — active session mandatory.
 * Rate-limiting deferred to Vercel Edge middleware (see deploy config).
 * Idempotency: Idempotency-Key header + in-process Map, TTL 5 min.
 * Cascade: handled here (not in individual pipelines) — sequential to respect AI quota.
 *
 * maxDuration = 300 to allow long cascade chains (3 mesocy × N microcycles × LLM calls).
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { OrchestrateInputSchema } from "@/lib/orchestrator/types";
import { OrchestrateError } from "@/lib/orchestrator/db-helpers";
import { runMacroPipeline } from "@/lib/orchestrator/macro-pipeline";
import { runMesoPipeline } from "@/lib/orchestrator/meso-pipeline";
import { runMicroPipeline } from "@/lib/orchestrator/micro-pipeline";
import type { MacroOutput, MesoOutput, MicroOutput } from "@/lib/orchestrator/types";

export const maxDuration = 300; // allows long cascade chains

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

  // 3. Auth
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

  // 5. Dispatch to the appropriate pipeline, handling cascade in the handler
  try {
    let result: unknown;

    if (parsed.data.mode === "macro") {
      if (parsed.data.cascade === true) {
        // Cascade: call macro (with cascade=false to avoid CascadeNotImplemented guard),
        // then meso per mesocycle_id, then micro per microcycle_id — all sequential.
        const macroOut = await runMacroPipeline(
          { ...parsed.data, cascade: false },
          supabase,
          user.id,
        );

        const cascadedMeso: Array<MesoOutput & { cascaded_micro: MicroOutput[] }> = [];

        for (const mesoId of macroOut.mesocycle_ids) {
          const mesoOut = await runMesoPipeline(
            {
              mode: "meso",
              mesocycle_id: mesoId,
              athlete_id: parsed.data.athlete_id,
              cascade: false,
            },
            supabase,
            user.id,
          );

          const cascadedMicro: MicroOutput[] = [];
          for (const microId of mesoOut.microcycle_ids) {
            const microOut = await runMicroPipeline(
              {
                mode: "micro",
                microcycle_id: microId,
                athlete_id: parsed.data.athlete_id,
                persist: true,
              },
              supabase,
              user.id,
            );
            cascadedMicro.push(microOut);
          }

          cascadedMeso.push({ ...mesoOut, cascaded_micro: cascadedMicro });
        }

        result = { ...macroOut, cascaded_meso: cascadedMeso };
      } else {
        result = await runMacroPipeline(parsed.data, supabase, user.id);
      }
    } else if (parsed.data.mode === "meso") {
      if (parsed.data.cascade === true) {
        // Cascade: meso pipeline (cascade=false) + micro per microcycle
        const mesoOut = await runMesoPipeline(
          { ...parsed.data, cascade: false },
          supabase,
          user.id,
        );

        const cascadedMicro: MicroOutput[] = [];
        for (const microId of mesoOut.microcycle_ids) {
          const microOut = await runMicroPipeline(
            {
              mode: "micro",
              microcycle_id: microId,
              athlete_id: parsed.data.athlete_id,
              persist: true,
            },
            supabase,
            user.id,
          );
          cascadedMicro.push(microOut);
        }

        result = { ...mesoOut, cascaded_micro: cascadedMicro };
      } else {
        result = await runMesoPipeline(parsed.data, supabase, user.id);
      }
    } else {
      // mode === "micro" — no cascade field on MicroInput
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
