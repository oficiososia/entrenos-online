import "server-only";

import { createClient } from "@/lib/supabase/server";

/**
 * Plantilla del sistema (warmup | cooldown) lista para alimentar el dialog
 * "Nuevo workout" en el paso 2 (precarga de descripción + duración).
 *
 * Se incluyen únicamente las plantillas del seed (`kind='template'` + RLS deja
 * pasar `owner_user_id IS NULL`).
 */
export interface SystemTemplateRow {
  session_id: string;
  name: string;
  segment_kind: "warmup" | "cooldown";
  disc_code: string;
  disc_name: string;
  total_duration_estimate_s: number | null;
  custom_description: string | null;
  duration_seconds: number | null;
  volume_meters: number | null;
}

/**
 * Devuelve las plantillas del sistema (`kind='template'`, owner NULL) filtradas
 * opcionalmente por disciplina (`disciplineCode`) y/o por segmento (`kind`).
 *
 * La consulta evita confiar en columnas embebidas: hace dos SELECTs (sessions
 * + segments) y los une en memoria — el set es <= 15 filas.
 */
export async function getSystemTemplates(
  disciplineCode?: string,
  kind?: "warmup" | "cooldown",
): Promise<SystemTemplateRow[]> {
  const supabase = await createClient();

  // 1. workout_sessions kind='template'
  let sessQuery = supabase
    .from("workout_sessions")
    .select(
      "id, name, kind, owner_user_id, discipline_id, total_duration_estimate_s",
    )
    .eq("kind", "template")
    .is("owner_user_id", null)
    .limit(50);

  // Filtro de disciplina vía join inverso: pedimos id por code y filtramos.
  if (disciplineCode) {
    const { data: discRow } = await supabase
      .from("disciplines")
      .select("id")
      .eq("code", disciplineCode)
      .maybeSingle();
    if (!discRow) return [];
    sessQuery = sessQuery.eq("discipline_id", discRow.id);
  }

  const { data: sessions, error: sessErr } = await sessQuery;
  if (sessErr) {
    console.error("[getSystemTemplates] sessions error:", sessErr);
    return [];
  }
  const sessionRows = sessions ?? [];
  if (sessionRows.length === 0) return [];

  // 2. session_segments para esos session_ids, filtrados por kind si procede.
  const sessionIds = sessionRows.map((s) => s.id);
  let segQuery = supabase
    .from("session_segments")
    .select(
      "session_id, segment_kind, custom_description, duration_seconds, volume_meters",
    )
    .in("session_id", sessionIds);
  if (kind) {
    segQuery = segQuery.eq("segment_kind", kind);
  } else {
    segQuery = segQuery.in("segment_kind", ["warmup", "cooldown"]);
  }
  const { data: segs, error: segErr } = await segQuery;
  if (segErr) {
    console.error("[getSystemTemplates] segments error:", segErr);
    return [];
  }
  const segRows = segs ?? [];

  // 3. catálogo de disciplinas para denormalizar.
  const { data: discAll } = await supabase
    .from("disciplines")
    .select("id, code, name");
  const discById = new Map<number, { code: string; name: string }>();
  for (const d of discAll ?? []) {
    discById.set(d.id, { code: d.code, name: d.name });
  }

  // 4. Join 1-a-1 (cada plantilla tiene exactamente 1 segmento).
  const segBySession = new Map<string, (typeof segRows)[number]>();
  for (const s of segRows) {
    segBySession.set(s.session_id, s);
  }

  const out: SystemTemplateRow[] = [];
  for (const sess of sessionRows) {
    const seg = segBySession.get(sess.id);
    if (!seg) continue;
    const seg_kind = seg.segment_kind;
    if (seg_kind !== "warmup" && seg_kind !== "cooldown") continue;
    const disc = discById.get(sess.discipline_id);
    if (!disc) continue;
    out.push({
      session_id: sess.id,
      name: sess.name,
      segment_kind: seg_kind,
      disc_code: disc.code,
      disc_name: disc.name,
      total_duration_estimate_s: sess.total_duration_estimate_s,
      custom_description: seg.custom_description,
      duration_seconds: seg.duration_seconds,
      volume_meters: seg.volume_meters,
    });
  }

  out.sort((a, b) => {
    if (a.disc_code !== b.disc_code) {
      return a.disc_code.localeCompare(b.disc_code, "es");
    }
    if (a.segment_kind !== b.segment_kind) {
      return a.segment_kind === "warmup" ? -1 : 1;
    }
    const aDur = a.total_duration_estimate_s ?? 0;
    const bDur = b.total_duration_estimate_s ?? 0;
    return aDur - bDur;
  });

  return out;
}
