"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import {
  athleteCreateSchema,
  athleteLevelSchema,
  athleteThresholdSchema,
  athleteUpdateSchema,
  zoneOverrideResetSchema,
  zoneOverrideSchema,
} from "@/lib/schemas";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

function firstZodMessage(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? "Datos del formulario no válidos.";
}

interface DisciplineLite {
  id: number;
  code: string;
}

async function fetchDisciplinesByCode(): Promise<Map<string, number>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("disciplines")
    .select("id, code");
  if (error || !data) return new Map();
  const map = new Map<string, number>();
  for (const d of data as DisciplineLite[]) {
    map.set(d.code, d.id);
  }
  return map;
}

async function fetchLevelIdByN(n: number): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("athlete_levels")
    .select("id, n")
    .eq("n", n)
    .maybeSingle();
  if (error || !data) return null;
  return data.id;
}

// ---------------------------------------------------------------------------
// createAthlete
// ---------------------------------------------------------------------------

export async function createAthlete(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const raw = {
    first_name: String(formData.get("first_name") ?? ""),
    last_name: String(formData.get("last_name") ?? ""),
    email: formData.get("email"),
    birthdate: formData.get("birthdate"),
    notes: formData.get("notes"),
    level_natacion: formData.get("level_natacion"),
    level_ciclismo: formData.get("level_ciclismo"),
    level_carrera: formData.get("level_carrera"),
    // Disponibilidad — `getAll` colecta los <input type="hidden" name="available_days">
    available_days: formData.getAll("available_days"),
    weekly_hours_target: formData.get("weekly_hours_target"),
    constraints_notes: formData.get("constraints_notes"),
  };

  const parsed = athleteCreateSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();

  const insertPayload = {
    coach_id: user.id,
    first_name: parsed.data.first_name,
    last_name: parsed.data.last_name,
    email: parsed.data.email ?? null,
    birthdate: parsed.data.birthdate ?? null,
    notes: parsed.data.notes ?? null,
    available_days: parsed.data.available_days,
    weekly_hours_target: parsed.data.weekly_hours_target ?? null,
    constraints_notes: parsed.data.constraints_notes ?? null,
  };

  const { data: created, error: insertErr } = await supabase
    .from("athletes")
    .insert(insertPayload)
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[createAthlete] insert", insertErr);
    return {
      ok: false,
      error: "No hemos podido crear el atleta. Inténtalo de nuevo.",
    };
  }

  // Optional initial levels per discipline.
  const initialLevels: Array<{ code: string; n: number }> = [];
  if (parsed.data.level_natacion != null) {
    initialLevels.push({ code: "natacion", n: parsed.data.level_natacion });
  }
  if (parsed.data.level_ciclismo != null) {
    initialLevels.push({ code: "ciclismo", n: parsed.data.level_ciclismo });
  }
  if (parsed.data.level_carrera != null) {
    initialLevels.push({ code: "carrera", n: parsed.data.level_carrera });
  }

  if (initialLevels.length > 0) {
    const disciplineMap = await fetchDisciplinesByCode();
    // athlete_levels.n matches the visible level (1..10) and we map to id.
    const { data: levelRows } = await supabase
      .from("athlete_levels")
      .select("id, n");
    const levelByN = new Map<number, number>();
    for (const r of levelRows ?? []) {
      levelByN.set(r.n, r.id);
    }

    const inserts: Array<{
      athlete_id: string;
      discipline_id: number;
      level_id: number;
    }> = [];
    for (const lvl of initialLevels) {
      const did = disciplineMap.get(lvl.code);
      const lid = levelByN.get(lvl.n);
      if (did != null && lid != null) {
        inserts.push({
          athlete_id: created.id,
          discipline_id: did,
          level_id: lid,
        });
      }
    }

    if (inserts.length > 0) {
      const { error: lvlErr } = await supabase
        .from("athlete_discipline_levels")
        .insert(inserts);
      if (lvlErr) {
        // Don't fail the whole creation; the athlete already exists.
        console.error("[createAthlete] levels", lvlErr);
      }
    }
  }

  revalidatePath("/athletes", "page");
  redirect(`/athletes/${created.id}`);
}

// ---------------------------------------------------------------------------
// updateAthlete
// ---------------------------------------------------------------------------

export async function updateAthlete(
  athleteId: string,
  formData: FormData,
): Promise<ActionResult> {
  const raw = {
    first_name: String(formData.get("first_name") ?? ""),
    last_name: String(formData.get("last_name") ?? ""),
    email: formData.get("email"),
    birthdate: formData.get("birthdate"),
    notes: formData.get("notes"),
    available_days: formData.getAll("available_days"),
    weekly_hours_target: formData.get("weekly_hours_target"),
    constraints_notes: formData.get("constraints_notes"),
  };

  const parsed = athleteUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("athletes")
    .update({
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      email: parsed.data.email ?? null,
      birthdate: parsed.data.birthdate ?? null,
      notes: parsed.data.notes ?? null,
      available_days: parsed.data.available_days,
      weekly_hours_target: parsed.data.weekly_hours_target ?? null,
      constraints_notes: parsed.data.constraints_notes ?? null,
    })
    .eq("id", athleteId);

  if (error) {
    console.error("[updateAthlete]", error);
    return {
      ok: false,
      error: "No hemos podido actualizar el atleta.",
    };
  }

  revalidatePath("/athletes", "page");
  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// updateAthleteLevel
// ---------------------------------------------------------------------------

export async function updateAthleteLevel(
  athleteId: string,
  disciplineId: number,
  levelN: number | null,
): Promise<ActionResult> {
  const parsed = athleteLevelSchema.safeParse({
    athlete_id: athleteId,
    discipline_id: disciplineId,
    level_n: levelN,
  });
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();

  if (parsed.data.level_n == null) {
    // Clearing the level → delete the row if it exists.
    const { error } = await supabase
      .from("athlete_discipline_levels")
      .delete()
      .eq("athlete_id", parsed.data.athlete_id)
      .eq("discipline_id", parsed.data.discipline_id);
    if (error) {
      console.error("[updateAthleteLevel:delete]", error);
      return { ok: false, error: "No hemos podido limpiar el nivel." };
    }
    revalidatePath(`/athletes/${athleteId}`, "page");
    return { ok: true };
  }

  const levelId = await fetchLevelIdByN(parsed.data.level_n);
  if (levelId == null) {
    return { ok: false, error: "Nivel no encontrado." };
  }

  const { error } = await supabase
    .from("athlete_discipline_levels")
    .upsert(
      {
        athlete_id: parsed.data.athlete_id,
        discipline_id: parsed.data.discipline_id,
        level_id: levelId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "athlete_id,discipline_id" },
    );

  if (error) {
    console.error("[updateAthleteLevel:upsert]", error);
    return { ok: false, error: "No hemos podido actualizar el nivel." };
  }

  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// upsertAthleteThreshold
// ---------------------------------------------------------------------------

/**
 * Crea o actualiza el umbral manual de un atleta para una disciplina.
 * - Natación (1) / carrera (3): `thresholdPaceSeconds` (seg/100m o seg/km).
 * - Ciclismo (2): `thresholdCyclingDecimal` (FTP en W/kg).
 * RLS garantiza que solo el coach dueño del atleta puede escribir.
 */
export async function upsertAthleteThreshold(input: {
  athleteId: string;
  disciplineId: number;
  thresholdPaceSeconds?: number | null;
  thresholdCyclingDecimal?: number | null;
  notes?: string | null;
}): Promise<ActionResult> {
  const parsed = athleteThresholdSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("athlete_thresholds").upsert(
    {
      athlete_id: parsed.data.athleteId,
      discipline_id: parsed.data.disciplineId,
      threshold_pace_seconds: parsed.data.thresholdPaceSeconds ?? null,
      threshold_cycling_decimal: parsed.data.thresholdCyclingDecimal ?? null,
      notes: parsed.data.notes ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "athlete_id,discipline_id" },
  );

  if (error) {
    console.error("[upsertAthleteThreshold]", error);
    return { ok: false, error: "No hemos podido guardar el umbral." };
  }

  revalidatePath(`/athletes/${parsed.data.athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// upsertZoneOverride / resetZoneOverride (Zonas-cascada — nivel 3)
// ---------------------------------------------------------------------------

/**
 * Crea o actualiza el override manual de UNA zona concreta de un atleta.
 * Este valor MANDA sobre el cálculo derivado del umbral (nivel/atleta).
 * - Natación (1) / carrera (3): low/high en segundos (low = más lento = mayor
 *   seg; high = más rápido = menor seg).
 * - Ciclismo (2): low/high en W/kg (low < high).
 * RLS garantiza que solo el coach dueño del atleta puede escribir.
 */
export async function upsertZoneOverride(input: {
  athleteId: string;
  disciplineId: number;
  zoneCode: string;
  lowValue: number | string;
  highValue: number | string;
}): Promise<ActionResult> {
  const parsed = zoneOverrideSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("athlete_zone_overrides").upsert(
    {
      athlete_id: parsed.data.athleteId,
      discipline_id: parsed.data.disciplineId,
      zone_code: parsed.data.zoneCode,
      low_value: parsed.data.lowValue,
      high_value: parsed.data.highValue,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "athlete_id,discipline_id,zone_code" },
  );

  if (error) {
    console.error("[upsertZoneOverride]", error);
    return { ok: false, error: "No hemos podido guardar la zona." };
  }

  revalidatePath(`/athletes/${parsed.data.athleteId}`, "page");
  return { ok: true };
}

/**
 * Borra el override de UNA zona concreta → la zona vuelve a calcularse desde
 * el umbral efectivo (umbral del atleta o, en su defecto, su nivel).
 */
export async function resetZoneOverride(input: {
  athleteId: string;
  disciplineId: number;
  zoneCode: string;
}): Promise<ActionResult> {
  const parsed = zoneOverrideResetSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("athlete_zone_overrides")
    .delete()
    .eq("athlete_id", parsed.data.athleteId)
    .eq("discipline_id", parsed.data.disciplineId)
    .eq("zone_code", parsed.data.zoneCode);

  if (error) {
    console.error("[resetZoneOverride]", error);
    return { ok: false, error: "No hemos podido restablecer la zona." };
  }

  revalidatePath(`/athletes/${parsed.data.athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// setAthleteActive
// ---------------------------------------------------------------------------

export async function setAthleteActive(
  athleteId: string,
  isActive: boolean,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("athletes")
    .update({ is_active: isActive })
    .eq("id", athleteId);

  if (error) {
    console.error("[setAthleteActive]", error);
    return { ok: false, error: "No hemos podido actualizar el estado." };
  }

  revalidatePath("/athletes", "page");
  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// uploadAthletePhoto / removeAthletePhoto
// ---------------------------------------------------------------------------

const ALLOWED_PHOTO_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5MB

export async function uploadAthletePhoto(
  athleteId: string,
  formData: FormData,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Selecciona un archivo de imagen." };
  }

  const ext = ALLOWED_PHOTO_MIME[file.type];
  if (!ext) {
    return {
      ok: false,
      error: "Formato no soportado. Usa JPG, PNG, WEBP o AVIF.",
    };
  }

  if (file.size > MAX_PHOTO_BYTES) {
    return {
      ok: false,
      error: "La imagen supera el límite de 5 MB.",
    };
  }

  const supabase = await createClient();

  // RLS comprueba la propiedad — si el atleta no es del coach, no devuelve fila.
  const { data: athlete, error: ownerErr } = await supabase
    .from("athletes")
    .select("id")
    .eq("id", athleteId)
    .maybeSingle();
  if (ownerErr || !athlete) {
    return { ok: false, error: "No hemos encontrado el atleta." };
  }

  const folder = `${user.id}/${athleteId}`;
  const newPath = `${folder}/avatar.${ext}`;

  // Limpiamos cualquier foto previa para evitar dejar variantes huérfanas con
  // otras extensiones (jpg vs png) cuando el coach cambia el formato.
  const { data: existing } = await supabase.storage
    .from("athlete-photos")
    .list(folder);
  if (existing && existing.length > 0) {
    const toRemove = existing.map((o) => `${folder}/${o.name}`);
    const { error: removeErr } = await supabase.storage
      .from("athlete-photos")
      .remove(toRemove);
    if (removeErr) {
      console.error("[uploadAthletePhoto] remove previous", removeErr);
    }
  }

  const { error: uploadErr } = await supabase.storage
    .from("athlete-photos")
    .upload(newPath, file, {
      contentType: file.type,
      upsert: true,
      cacheControl: "3600",
    });

  if (uploadErr) {
    console.error("[uploadAthletePhoto] upload", uploadErr);
    return {
      ok: false,
      error: "No hemos podido subir la foto. Inténtalo de nuevo.",
    };
  }

  const { error: updateErr } = await supabase
    .from("athletes")
    .update({ photo_path: newPath })
    .eq("id", athleteId);

  if (updateErr) {
    console.error("[uploadAthletePhoto] update path", updateErr);
    return {
      ok: false,
      error: "No hemos podido guardar la referencia de la foto.",
    };
  }

  revalidatePath("/athletes", "page");
  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

export async function removeAthletePhoto(
  athleteId: string,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();

  const { data: athlete, error: ownerErr } = await supabase
    .from("athletes")
    .select("id")
    .eq("id", athleteId)
    .maybeSingle();
  if (ownerErr || !athlete) {
    return { ok: false, error: "No hemos encontrado el atleta." };
  }

  const folder = `${user.id}/${athleteId}`;
  const { data: existing, error: listErr } = await supabase.storage
    .from("athlete-photos")
    .list(folder);

  if (listErr) {
    console.error("[removeAthletePhoto] list", listErr);
    return { ok: false, error: "No hemos podido leer la foto actual." };
  }

  if (existing && existing.length > 0) {
    const toRemove = existing.map((o) => `${folder}/${o.name}`);
    const { error: removeErr } = await supabase.storage
      .from("athlete-photos")
      .remove(toRemove);
    if (removeErr) {
      console.error("[removeAthletePhoto] remove", removeErr);
      return { ok: false, error: "No hemos podido eliminar la foto." };
    }
  }

  const { error: updateErr } = await supabase
    .from("athletes")
    .update({ photo_path: null })
    .eq("id", athleteId);

  if (updateErr) {
    console.error("[removeAthletePhoto] update path", updateErr);
    return {
      ok: false,
      error: "No hemos podido limpiar la referencia de la foto.",
    };
  }

  revalidatePath("/athletes", "page");
  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// deleteAthlete
// ---------------------------------------------------------------------------

export async function deleteAthlete(
  athleteId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("athletes")
    .delete()
    .eq("id", athleteId);

  if (error) {
    console.error("[deleteAthlete]", error);
    return { ok: false, error: "No hemos podido eliminar el atleta." };
  }

  revalidatePath("/athletes", "page");
  redirect("/athletes");
}
