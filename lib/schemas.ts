import { z } from "zod";

export const signInSchema = z.object({
  email: z
    .string()
    .min(1, "Introduce tu email")
    .email("Email no válido"),
  password: z.string().min(6, "La contraseña debe tener al menos 6 caracteres"),
});

export type SignInInput = z.infer<typeof signInSchema>;

export const signUpSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(80, "El nombre es demasiado largo"),
  email: z
    .string()
    .min(1, "Introduce tu email")
    .email("Email no válido"),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres"),
});

export type SignUpInput = z.infer<typeof signUpSchema>;

/* -------------------------------------------------------------------------- */
/* Library: workouts + workout_blocks                                         */
/* -------------------------------------------------------------------------- */

const positiveIntOrNull = z
  .union([z.number().int().positive(), z.null()])
  .optional()
  .transform((v) => (v === undefined ? null : v));

const optionalTrimmedStringOrNull = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined || v === null) return null;
    const trimmed = v.trim();
    return trimmed.length === 0 ? null : trimmed;
  });

/** Targets that live on a `workout_blocks` row (shared across variations). */
export const blockTargetsSchema = z.object({
  target_duration_seconds: positiveIntOrNull,
  target_volume_meters: positiveIntOrNull,
  notes: optionalTrimmedStringOrNull,
});

export type BlockTargetsInput = z.infer<typeof blockTargetsSchema>;

/**
 * Input for `createWorkout`. The 4-tuple (discipline, zone, objective, level)
 * resolves the parent `workout_block` (created on the fly if missing). The
 * `target_*` and `notes` fields apply to the block — they are ignored if the
 * block already exists.
 */
export const workoutInsertSchema = z.object({
  disciplineId: z
    .number({ message: "Selecciona una disciplina" })
    .int()
    .positive("Selecciona una disciplina"),
  zoneId: z
    .number({ message: "Selecciona una zona" })
    .int()
    .positive("Selecciona una zona"),
  objectiveId: z
    .number({ message: "Selecciona un objetivo" })
    .int()
    .positive("Selecciona un objetivo"),
  levelId: z
    .number({ message: "Selecciona un nivel" })
    .int()
    .positive("Selecciona un nivel"),
  description: z
    .string()
    .trim()
    .min(1, "La descripción no puede estar vacía")
    .max(2000, "La descripción es demasiado larga (máx 2000 caracteres)"),
  target_duration_seconds: positiveIntOrNull,
  target_volume_meters: positiveIntOrNull,
  notes: optionalTrimmedStringOrNull,
});

export type WorkoutInsertInput = z.infer<typeof workoutInsertSchema>;

/**
 * Input for `updateWorkout`. Only the description (and optionally the block
 * targets / notes) can be edited. To "move" a workout to another block, the
 * coach must delete it and create a new one.
 */
export const workoutUpdateSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, "La descripción no puede estar vacía")
    .max(2000, "La descripción es demasiado larga (máx 2000 caracteres)"),
  target_duration_seconds: positiveIntOrNull,
  target_volume_meters: positiveIntOrNull,
  notes: optionalTrimmedStringOrNull,
});

export type WorkoutUpdateInput = z.infer<typeof workoutUpdateSchema>;

/* -------------------------------------------------------------------------- */
/* Athletes                                                                    */
/* -------------------------------------------------------------------------- */

// Empty strings come from FormData when an optional field is left blank. We
// normalize them to undefined / null so downstream consumers don't need to.
const optionalEmail = z
  .preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().email("Email no válido").nullable().optional(),
  );

const optionalDate = z
  .preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u, "Fecha no válida (YYYY-MM-DD)")
      .nullable()
      .optional(),
  );

const optionalText = z
  .preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().max(2000).nullable().optional(),
  );

const optionalLevelId = z
  .preprocess(
    (v) => {
      if (v === "" || v === null || v === undefined) return null;
      if (typeof v === "string") {
        const n = Number.parseInt(v, 10);
        return Number.isFinite(n) ? n : null;
      }
      return v;
    },
    z.number().int().min(1).max(10).nullable().optional(),
  );

export const athleteCreateSchema = z.object({
  first_name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(80, "El nombre es demasiado largo"),
  last_name: z
    .string()
    .trim()
    .min(1, "Los apellidos son obligatorios")
    .max(120, "Los apellidos son demasiado largos"),
  email: optionalEmail,
  birthdate: optionalDate,
  notes: optionalText,
  // Optional initial levels per discipline code.
  level_natacion: optionalLevelId,
  level_ciclismo: optionalLevelId,
  level_carrera: optionalLevelId,
});

export type AthleteCreateInput = z.infer<typeof athleteCreateSchema>;

export const athleteUpdateSchema = z.object({
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(120),
  email: optionalEmail,
  birthdate: optionalDate,
  notes: optionalText,
});

export type AthleteUpdateInput = z.infer<typeof athleteUpdateSchema>;

export const athleteLevelSchema = z.object({
  athlete_id: z.string().uuid(),
  discipline_id: z.number().int().positive(),
  level_n: z.number().int().min(1).max(10).nullable(),
});

export type AthleteLevelInput = z.infer<typeof athleteLevelSchema>;
