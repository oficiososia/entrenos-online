"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type SaveResult = { ok: true } | { ok: false; error: string };

function parsePositiveInt(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

function parseMmSs(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!m) {
    const n = Number(trimmed);
    if (Number.isFinite(n) && n > 0) return n;
    return null;
  }
  const mins = Number(m[1]);
  const secs = Number(m[2]);
  if (!Number.isFinite(mins) || !Number.isFinite(secs)) return null;
  if (secs < 0 || secs >= 60) return null;
  return mins * 60 + secs;
}

export async function saveAthletePhysiology(
  athleteId: string,
  formData: FormData,
): Promise<SaveResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // RLS lets the coach read its own athletes only — verify ownership.
  const { data: athlete, error: athleteErr } = await supabase
    .from("athletes")
    .select("id")
    .eq("id", athleteId)
    .maybeSingle();
  if (athleteErr) return { ok: false, error: athleteErr.message };
  if (!athlete)
    return { ok: false, error: "Atleta no encontrado o sin permiso." };

  const { error } = await supabase
    .from("athlete_physiology")
    .upsert(
      {
        athlete_id: athleteId,
        ftp_watts: parsePositiveInt(formData.get("ftp_watts")),
        threshold_hr: parsePositiveInt(formData.get("threshold_hr")),
        max_hr: parsePositiveInt(formData.get("max_hr")),
        threshold_pace_s_per_km: parseMmSs(formData.get("threshold_pace")),
        css_swim_s_per_100m: parseMmSs(formData.get("css_swim")),
        updated_by: user.id,
      },
      { onConflict: "athlete_id" },
    );

  if (error) {
    console.error("[saveAthletePhysiology]", error);
    return { ok: false, error: error.message };
  }

  revalidatePath(`/athletes/${athleteId}`, "page");
  revalidatePath(`/athletes/${athleteId}/analysis`, "page");
  return { ok: true };
}
