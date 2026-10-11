/**
 * Lectura de la pestaña Transiciones de la biblioteca: sesiones con algún segmento de tipo transición
 * (`getTransitionSessionsRaw`, `getTransitionSessions`).
 * Lo llama app/(app)/library/page.tsx.
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";
import { cacheTag, cacheLife } from "next/cache";

import {
  createStaticClient,
  leerTodasLasPaginas,
  mapSegmentSummary,
  type RawSegmentJoinRow,
} from "@/lib/library/queries";
import type { TransitionCardData } from "@/lib/library/types";

/**
 * transitions-queries.ts — Pestaña "Transiciones" de la biblioteca.
 * Diseño: docs/specs/biblioteca-transiciones/design.md
 *
 * Una TRANSICIÓN (brick) es una `workout_sessions` con ≥1
 * `session_segments.segment_kind = 'transition'`. "Es transición" es
 * DERIVADO — mismo criterio de fondo que `isBrickSession` de
 * `lib/workouts/brick-split.ts`, pero sin depender de
 * `session_segments.discipline_id` por segmento (hoy sin poblar en los 7
 * bricks reales — ver §2 del diseño). Filtrar por `segment_kind` es un dato
 * que SÍ existe hoy en los 7, así que la pestaña funciona sin backfill.
 *
 * A diferencia de `getUserSessionsRaw` (que EXCLUYE `owner_user_id IS NULL`
 * para no mezclar seed con las sesiones del coach), aquí se incluyen AMBAS —
 * mismo criterio que `getWarmupOrCooldownTemplatesRaw`: los 7 bricks del
 * histórico son seed (owner NULL) y hoy no son visibles en NINGÚN sitio de la
 * biblioteca si se excluyen (Sesiones los descarta). `source` distingue en la
 * UI cuál es cuál.
 *
 * Sin filtro de disciplina ni agrupación por disciplina: una transición
 * combina dos, el filtro mono-disciplina de Natación/Bici/Carrera no aplica
 * (ver LibraryTopbar — oculta las pills cuando `type=transition`).
 *
 * RLS: `owner_user_id IS NULL OR owner_user_id = auth.uid()` ya scope-a la
 * lectura correctamente, igual que el resto de queries de esta carpeta.
 */

interface TransitionQueryArgs {
  q: string;
}

export interface TransitionsResult {
  cards: TransitionCardData[];
  total: number;
}

export async function getTransitionSessionsRaw(
  args: TransitionQueryArgs,
  cookieList?: Array<{ name: string; value: string }>,
): Promise<TransitionsResult> {
  const supabase = cookieList
    ? createStaticClient(cookieList)
    : await createClient();

  // 1. Segmentos de tipo `transition` → session_ids candidatos.
  //
  // PAGINADA (2026-08-22). Era el único barrido de tabla ENTERA de
  // `session_segments` del dominio, y de esta lista salen los `session_id`: una
  // página que no llega no se ve como un error, se ve como transiciones que
  // dejan de existir. PostgREST corta en 1.000 y devuelve 200 con menos filas.
  const { filas: transSegs, error: transErr } = await leerTodasLasPaginas<{
    session_id: string;
  }>((desde, hasta) =>
    supabase
      .from("session_segments")
      .select("session_id")
      .eq("segment_kind", "transition")
      .order("session_id")
      .order("position")
      .range(desde, hasta),
  );
  if (transErr) {
    console.error("[getTransitionSessions] transition segs error:", transErr);
    return { cards: [], total: 0 };
  }
  const sessionIds = Array.from(new Set(transSegs.map((s) => s.session_id)));
  if (sessionIds.length === 0) {
    return { cards: [], total: 0 };
  }

  // 2. Las sesiones en sí (RLS ya filtra por owner).
  let sessQuery = supabase
    .from("workout_sessions")
    .select(
      "id, name, notes, discipline_id, total_duration_estimate_s, owner_user_id",
    )
    .eq("kind", "session")
    .in("id", sessionIds);
  const qTrim = args.q.trim();
  if (qTrim.length > 0) {
    sessQuery = sessQuery.ilike("name", `%${qTrim}%`);
  }
  const { data: sessions, error: sessErr } = await sessQuery;
  if (sessErr) {
    console.error("[getTransitionSessions] sessions error:", sessErr);
    return { cards: [], total: 0 };
  }
  const sessionRows = sessions ?? [];
  if (sessionRows.length === 0) {
    return { cards: [], total: 0 };
  }

  // 3. TODOS los segmentos de esas sesiones (no solo los `transition`) — para
  //    pintar la sesión completa con SessionBlocksSummary, igual que Sesiones.
  //    Un solo `.in(session_id)` batched — nunca N+1 (mismo patrón que
  //    getUserSessionsRaw).
  // PAGINADA también: el `.in()` acota el FILTRO y no el TOPE, y N sesiones
  // traen muchos más de N segmentos.
  const { filas: segRows, error: segErr } = await leerTodasLasPaginas<unknown>(
    (desde, hasta) =>
      supabase
        .from("session_segments")
        .select(
          `id, session_id, position, segment_kind, custom_description,
       duration_seconds, volume_meters, notes,
       workouts (
         id, description, variation_index,
         workout_blocks (
           id, target_duration_seconds, target_volume_meters,
           zones ( code )
         )
       )`,
        )
        .in(
          "session_id",
          sessionRows.map((s) => s.id),
        )
        .order("session_id")
        .order("position")
        .range(desde, hasta),
  );
  if (segErr) {
    console.error("[getTransitionSessions] segments error:", segErr);
  }

  const segmentsBySession = new Map<
    string,
    ReturnType<typeof mapSegmentSummary>[]
  >();
  for (const raw of (segRows ?? []) as unknown as RawSegmentJoinRow[]) {
    const mapped = mapSegmentSummary(raw);
    const list = segmentsBySession.get(raw.session_id);
    if (list) list.push(mapped);
    else segmentsBySession.set(raw.session_id, [mapped]);
  }
  for (const list of segmentsBySession.values()) {
    list.sort((a, b) => a.position - b.position);
  }

  // 4. Catálogo de disciplinas — solo para resolver la LÍDER (líder = arranque,
  //    workout_sessions.discipline_id, ya NOT NULL — ver diseño §3).
  const { data: discAll } = await supabase
    .from("disciplines")
    .select("id, code, name");
  const discById = new Map<number, { code: string; name: string }>();
  for (const d of discAll ?? []) {
    discById.set(d.id, { code: d.code, name: d.name });
  }

  const cards: TransitionCardData[] = sessionRows.map((s) => {
    const segments = segmentsBySession.get(s.id) ?? [];
    const lead =
      s.discipline_id !== null ? discById.get(s.discipline_id) : undefined;
    return {
      session_id: s.id,
      name: s.name,
      source: s.owner_user_id === null ? "system" : "user",
      lead_disc_code: lead?.code ?? "",
      lead_disc_name: lead?.name ?? "Sin disciplina",
      total_duration_estimate_s: s.total_duration_estimate_s,
      segment_count: segments.length,
      notes: s.notes,
      segments,
    };
  });

  cards.sort((a, b) => {
    if (a.source !== b.source) return a.source === "system" ? -1 : 1;
    return a.name.localeCompare(b.name, "es");
  });

  return { cards, total: cards.length };
}

export async function getTransitionSessions(
  args: TransitionQueryArgs,
  userId?: string,
  cookieList?: Array<{ name: string; value: string }>,
) {
  if (userId && cookieList) {
    return getTransitionSessionsCached(userId, args, cookieList);
  }
  return getTransitionSessionsRaw(args);
}

async function getTransitionSessionsCached(
  userId: string,
  args: TransitionQueryArgs,
  cookieList: Array<{ name: string; value: string }>,
) {
  "use cache";
  cacheTag(`library:transitions:${userId}`);
  cacheLife("minutes");
  return getTransitionSessionsRaw(args, cookieList);
}
