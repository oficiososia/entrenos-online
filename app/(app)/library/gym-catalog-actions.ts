"use server";

import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import {
  isMissingColumnError,
  isMissingRelationError,
} from "@/lib/periodization/validation-queue";
import { STRENGTH_REGIMENS, type StrengthRegimen } from "@/lib/strength/catalog";

/**
 * gym-catalog-actions.ts — CRUD del coach sobre `strength_exercises`, para
 * Biblioteca > Gimnasio (decisión del entrenador, 2026-08-11: "gimnasio es
 * disciplina de verdad, le falta la superficie"). Mismo patrón que
 * `app/(app)/periodization/strength-actions.ts` (guard() + zod + mapError):
 * fichero de acciones colocado con la ruta que las consume; sin capa `lib/`
 * intermedia porque no hay lógica pura que extraer más allá de la validación
 * (mismo criterio que ya usa ese fichero vecino).
 *
 * ALCANCE — decisión explícita, no descuido:
 *   · Solo UPDATE. Nunca INSERT/DELETE: los 39 ejercicios son una lista
 *     cerrada de doctrina (docs/metodologias/fuerza-resistencia.md vía
 *     lib/strength/catalog.ts) — añadir o quitar uno es una decisión del
 *     entrenador, no un botón de esta pantalla. Si detectas un movimiento que
 *     falta (p.ej. "Cargada"), dilo — no lo añadas aquí.
 *   · Solo 4 columnas editables: name, note, regimen, media_url. NUNCA
 *     code/pattern/equipment/phases/priority — esos son la clasificación
 *     doctrinal (qué patrón compone, con qué material, en qué fase). El
 *     GRANT de columna en 20260811200000_strength_media_bucket_and_coach_writes.sql
 *     ya lo impone en la BD; el `.strict()` de abajo es la misma frontera
 *     dicha otra vez en TS, no la única barrera.
 *   · `regimen` SÍ es editable (pedido explícito del entrenador, 2026-08-11:
 *     "que se pueda editar el régimen, no solo la carga" — la pantalla no se
 *     cierra alrededor de series×reps a %1RM) PERO se bloquea si el ejercicio
 *     ya tiene `strength_session_items` prescritos: cambiarlo dejaría esas
 *     filas mostrando una dosis sin sentido, porque `formatStrengthDose` lee
 *     el régimen del CATÁLOGO en cada carga, no lo congela en el momento de
 *     prescribir (ver `lib/periodization/queries.ts`). Hoy (2026-08-11) hay 0
 *     filas en `strength_session_items` — el guard no bloquea nada todavía;
 *     existe para cuando vuelva a haber sesiones de fuerza asignadas.
 *   · `strength_exercises` no tiene RLS por fila (catálogo global, sin
 *     coach_id) — la autorización real es `fn_is_coach_or_admin()` en la
 *     policy de UPDATE. El `getCurrentUser()` de aquí es solo para un mensaje
 *     legible de "sesión expirada" en vez de dejar que Supabase falle raro
 *     sin sesión — mismo criterio que `uploadAthletePhoto`
 *     (app/(app)/athletes/actions.ts).
 */

export type GymCatalogResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

async function guard<T>(
  label: string,
  fn: () => Promise<GymCatalogResult<T>>,
): Promise<GymCatalogResult<T>> {
  try {
    return await fn();
  } catch (err) {
    console.error(`[${label}] excepción no controlada`, err);
    return { ok: false, error: GENERIC };
  }
}

const GENERIC = "No hemos podido guardar el cambio en el catálogo de gimnasio.";
const NOT_DEPLOYED =
  "El catálogo de gimnasio todavía no está disponible en esta base de datos.";
const NO_SESSION = "Sesión expirada. Vuelve a iniciar sesión.";

function mapError(error: { code?: string; message?: string } | null): string {
  if (!error) return GENERIC;
  const norm = { code: error.code ?? "", message: error.message ?? "" };
  if (isMissingRelationError(norm) || isMissingColumnError(norm)) return NOT_DEPLOYED;
  // 42501 = permission denied — el coach intentó (o un bug intentó por él)
  // tocar una columna sin GRANT, o la policy de rol le cerró el paso.
  if (error.code === "42501") {
    return "No tienes permiso para editar el catálogo de gimnasio.";
  }
  if (error.code === "23514") {
    return "Ese valor no es válido para este campo.";
  }
  return GENERIC;
}

/* -------------------------------------------------------------------------- */
/* listGymExercises                                                            */
/* -------------------------------------------------------------------------- */

export interface GymExerciseRow {
  id: number;
  code: string;
  name: string;
  pattern: string;
  priority: number;
  equipment: string;
  regimen: StrengthRegimen;
  phases: string[];
  note: string | null;
  media_url: string | null;
}

/** Los 39 ejercicios del catálogo, listos para Biblioteca > Gimnasio. */
export async function listGymExercises(): Promise<GymCatalogResult<GymExerciseRow[]>> {
  return guard("listGymExercises", async () => {
    const user = await getCurrentUser();
    if (!user) return { ok: false, error: NO_SESSION };

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("strength_exercises")
      .select(
        "id, code, name, pattern, priority, equipment, regimen, phases, note, media_url",
      )
      .order("pattern", { ascending: true })
      .order("name", { ascending: true });

    if (error) return { ok: false, error: mapError(error) };
    return { ok: true, data: (data ?? []) as GymExerciseRow[] };
  });
}

/* -------------------------------------------------------------------------- */
/* updateGymExercise                                                           */
/* -------------------------------------------------------------------------- */

const UpdatePatch = z
  .object({
    name: z.string().trim().min(1, "El nombre no puede estar vacío.").max(120).optional(),
    note: z.string().trim().max(500, "Nota demasiado larga (máx. 500).").nullable().optional(),
    regimen: z.enum(STRENGTH_REGIMENS).optional(),
  })
  .strict();

export async function updateGymExercise(
  exerciseId: number,
  patch: z.input<typeof UpdatePatch>,
): Promise<GymCatalogResult> {
  return guard("updateGymExercise", () => updateGymExerciseImpl(exerciseId, patch));
}

async function updateGymExerciseImpl(
  exerciseId: number,
  patch: z.input<typeof UpdatePatch>,
): Promise<GymCatalogResult> {
  const idParsed = z.number().int().positive("Ejercicio no válido.").safeParse(exerciseId);
  if (!idParsed.success) return { ok: false, error: idParsed.error.issues[0]!.message };
  const parsed = UpdatePatch.safeParse(patch);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC };
  if (Object.keys(parsed.data).length === 0) return { ok: true };

  const user = await getCurrentUser();
  if (!user) return { ok: false, error: NO_SESSION };

  const supabase = await createClient();

  // Guard de integridad: no dejar cambiar el régimen de un ejercicio que ya
  // tiene sesiones prescritas (ver cabecera del fichero). Fail-soft: si la
  // tabla de ítems no está desplegada, no hay historial que proteger.
  if (parsed.data.regimen !== undefined) {
    const { count, error: countErr } = await supabase
      .from("strength_session_items")
      .select("id", { count: "exact", head: true })
      .eq("exercise_id", idParsed.data);
    if (countErr) {
      const norm = { code: countErr.code ?? "", message: countErr.message ?? "" };
      if (!isMissingRelationError(norm) && !isMissingColumnError(norm)) {
        return { ok: false, error: mapError(countErr) };
      }
    } else if (count && count > 0) {
      return {
        ok: false,
        error: `No se puede cambiar el régimen: ya hay ${count} ${count === 1 ? "sesión prescrita" : "sesiones prescritas"} con este ejercicio.`,
      };
    }
  }

  const updates: Record<string, unknown> = {
    ...parsed.data,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("strength_exercises")
    .update(updates)
    .eq("id", idParsed.data)
    .select("id")
    .maybeSingle();

  if (error) return { ok: false, error: mapError(error) };
  if (!data) return { ok: false, error: "Ejercicio no encontrado o sin permiso para editarlo." };

  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Media (foto o vídeo) — upload / remove                                      */
/* -------------------------------------------------------------------------- */

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};
const ALLOWED_VIDEO_MIME: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};
// Techo de bucket real = 100 MB (ver migración del bucket); estos son los
// límites que la APP exige, más estrictos que el techo — un vídeo de 80 MB ya
// es un clip largo para "cómo se ejecuta este ejercicio".
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_VIDEO_BYTES = 80 * 1024 * 1024; // 80 MB
const BUCKET = "strength-media";

async function resolveExerciseCode(
  supabase: Awaited<ReturnType<typeof createClient>>,
  exerciseId: number,
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("strength_exercises")
    .select("code")
    .eq("id", exerciseId)
    .maybeSingle();
  if (error) return { ok: false, error: mapError(error) };
  if (!data) return { ok: false, error: "Ejercicio no encontrado." };
  return { ok: true, code: (data as { code: string }).code };
}

/**
 * Sube foto O vídeo del ejercicio CANÓNICO (uno por movimiento, compartido en
 * todas las prescripciones — sin variantes por nivel, así lo asume ya todo el
 * modelo). Reutiliza el patrón de `uploadAthletePhoto`
 * (app/(app)/athletes/actions.ts): limpia cualquier media previa en la
 * carpeta antes de subir, para no dejar variantes huérfanas cuando cambia la
 * extensión (p.ej. la foto sembrada por script en `<code>/0.jpg` se
 * reemplaza por un vídeo en `<code>/media.mp4`).
 */
export async function uploadGymExerciseMedia(
  exerciseId: number,
  formData: FormData,
): Promise<GymCatalogResult<{ media_url: string }>> {
  return guard("uploadGymExerciseMedia", () =>
    uploadGymExerciseMediaImpl(exerciseId, formData),
  );
}

async function uploadGymExerciseMediaImpl(
  exerciseId: number,
  formData: FormData,
): Promise<GymCatalogResult<{ media_url: string }>> {
  const idParsed = z.number().int().positive("Ejercicio no válido.").safeParse(exerciseId);
  if (!idParsed.success) return { ok: false, error: idParsed.error.issues[0]!.message };

  const user = await getCurrentUser();
  if (!user) return { ok: false, error: NO_SESSION };

  const file = formData.get("media");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Selecciona una foto o un vídeo." };
  }

  const isImage = file.type in ALLOWED_IMAGE_MIME;
  const isVideo = file.type in ALLOWED_VIDEO_MIME;
  if (!isImage && !isVideo) {
    return {
      ok: false,
      error: "Formato no soportado. Foto: JPG, PNG, WEBP o AVIF. Vídeo: MP4, WEBM o MOV.",
    };
  }
  const ext = isImage ? ALLOWED_IMAGE_MIME[file.type]! : ALLOWED_VIDEO_MIME[file.type]!;
  const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: isImage
        ? "La imagen supera el límite de 5 MB."
        : "El vídeo supera el límite de 80 MB.",
    };
  }

  const supabase = await createClient();

  const resolved = await resolveExerciseCode(supabase, idParsed.data);
  if (!resolved.ok) return resolved;
  const folder = resolved.code;
  const newPath = `${folder}/media.${ext}`;

  const { data: existing } = await supabase.storage.from(BUCKET).list(folder);
  if (existing && existing.length > 0) {
    const toRemove = existing.map((o) => `${folder}/${o.name}`);
    const { error: removeErr } = await supabase.storage.from(BUCKET).remove(toRemove);
    if (removeErr) console.error("[uploadGymExerciseMedia] remove previous", removeErr);
  }

  const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(newPath, file, {
    contentType: file.type,
    upsert: true,
    cacheControl: "3600",
  });
  if (uploadErr) {
    console.error("[uploadGymExerciseMedia] upload", uploadErr);
    return { ok: false, error: "No hemos podido subir el archivo. Inténtalo de nuevo." };
  }

  const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(newPath);
  const mediaUrl = pub.publicUrl;

  const { error: updateErr } = await supabase
    .from("strength_exercises")
    .update({ media_url: mediaUrl, updated_at: new Date().toISOString() })
    .eq("id", idParsed.data);
  if (updateErr) {
    console.error("[uploadGymExerciseMedia] update media_url", updateErr);
    return { ok: false, error: mapError(updateErr) };
  }

  return { ok: true, data: { media_url: mediaUrl } };
}

export async function removeGymExerciseMedia(exerciseId: number): Promise<GymCatalogResult> {
  return guard("removeGymExerciseMedia", () => removeGymExerciseMediaImpl(exerciseId));
}

async function removeGymExerciseMediaImpl(exerciseId: number): Promise<GymCatalogResult> {
  const idParsed = z.number().int().positive("Ejercicio no válido.").safeParse(exerciseId);
  if (!idParsed.success) return { ok: false, error: idParsed.error.issues[0]!.message };

  const user = await getCurrentUser();
  if (!user) return { ok: false, error: NO_SESSION };

  const supabase = await createClient();

  const resolved = await resolveExerciseCode(supabase, idParsed.data);
  if (!resolved.ok) return resolved;
  const folder = resolved.code;

  const { data: existing } = await supabase.storage.from(BUCKET).list(folder);
  if (existing && existing.length > 0) {
    const toRemove = existing.map((o) => `${folder}/${o.name}`);
    const { error: removeErr } = await supabase.storage.from(BUCKET).remove(toRemove);
    if (removeErr) console.error("[removeGymExerciseMedia] remove", removeErr);
  }

  const { error: updateErr } = await supabase
    .from("strength_exercises")
    .update({ media_url: null, updated_at: new Date().toISOString() })
    .eq("id", idParsed.data);
  if (updateErr) return { ok: false, error: mapError(updateErr) };

  return { ok: true };
}
