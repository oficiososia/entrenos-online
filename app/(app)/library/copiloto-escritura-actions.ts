"use server";

/**
 * EL BOTÓN «Guardar en la biblioteca» de una propuesta del copiloto (auditoría
 * de seguridad 13-dic-2026, N1).
 *
 * Las tools `create_library_piece`, `create_library_session` y `edit_ladder`
 * (`lib/ai/library-write-tools.ts`) ya no escriben: proponen. Lo escribe esta
 * acción, y solo la llama el clic del entrenador en la tarjeta
 * (`components/chat/library-write-proposal-card.tsx`). Vuelve a validar la
 * propuesta entera (`lib/ai/library-write-propuesta.ts`) y entra por las MISMAS
 * acciones que el formulario: `createPiece`, `createSession`, `setCatalogLadder`.
 */

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logEvent } from "@/lib/logger";
import { propuestaDeEscrituraSchema } from "@/lib/ai/library-write-propuesta";
import type { CreateSessionInput } from "@/lib/schemas/sessions";
import { createPiece } from "@/app/(app)/library/new-piece-actions";
import { setCatalogLadder } from "@/app/(app)/library/catalog-cell-actions";
import { createSession } from "@/app/(app)/sessions/actions";

export type ResultadoDeGuardar =
  | { ok: true; accion: "create_library_piece" | "create_library_session"; session_id: string | null }
  | { ok: true; accion: "edit_ladder"; block_id: number | null; peldanos: number | null }
  | { ok: false; error: string };

export async function guardarPropuestaDelCopiloto(propuesta: unknown): Promise<ResultadoDeGuardar> {
  await requireCoach();

  const parsed = propuestaDeEscrituraSchema.safeParse(propuesta);
  if (!parsed.success) {
    return { ok: false, error: "La propuesta no es válida." };
  }
  const p = parsed.data;

  switch (p.accion) {
    case "create_library_piece": {
      const d = p.datos;
      const r = await createPiece({
        kind: d.kind,
        name: d.name,
        discipline_code: d.discipline_code,
        structure: {
          blocks: d.blocks.map((b) => ({
            reps: b.reps,
            zone: b.zone,
            duration_s: b.duration_s ?? null,
            volume_m: b.volume_m ?? null,
          })),
        },
        notes: d.notes,
      });
      logEvent({ event: "chat.library.create_piece", status: r.ok ? "ok" : "error", kind: d.kind });
      return r.ok
        ? { ok: true, accion: p.accion, session_id: r.session_id }
        : { ok: false, error: r.error };
    }
    case "create_library_session": {
      const d = p.datos;
      const supabase = await createClient();
      const { data: disc } = await supabase.from("disciplines").select("id").eq("code", d.discipline_code).maybeSingle();
      if (!disc) return { ok: false, error: "Disciplina no válida." };
      const input: CreateSessionInput = {
        name: d.name,
        discipline_id: disc.id,
        level_id: null,
        notes: d.notes ?? null,
        segments: d.segments.map((s, idx) => ({
          position: idx,
          segment_kind: s.segment_kind,
          workout_id: s.workout_id ?? null,
          custom_description: s.custom_description ?? null,
          duration_seconds: s.duration_seconds ?? null,
          volume_meters: null,
          notes: s.notes ?? null,
        })),
      };
      const r = await createSession(input);
      logEvent({ event: "chat.library.create_session", status: r.ok ? "ok" : "error" });
      return r.ok
        ? { ok: true, accion: p.accion, session_id: r.data?.session_id ?? null }
        : { ok: false, error: r.error };
    }
    case "edit_ladder": {
      const d = p.datos;
      const r = await setCatalogLadder({
        discipline_code: d.discipline_code,
        zone_code: d.zone_code,
        objective_code: d.objective_code,
        level_n: d.level_n,
        peldanos: d.peldanos,
      });
      logEvent({ event: "chat.library.edit_ladder", status: r.ok ? "ok" : "error", level_n: d.level_n });
      return r.ok
        ? { ok: true, accion: p.accion, block_id: r.data?.block_id ?? null, peldanos: r.data?.count ?? null }
        : { ok: false, error: r.error };
    }
  }
}
