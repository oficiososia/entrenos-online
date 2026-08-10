import { z } from "zod";

// TYPE-ONLY (se borra al compilar): solo alimenta el guard de deriva de los
// códigos de deporte/distancia del evento objetivo, más abajo.
import type {
  GoalDistance,
  GoalSport,
} from "@/lib/periodization/goal-events-queries";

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

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .min(1, "Introduce tu email")
    .email("Email no válido"),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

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
/* Warmup / Cooldown — sesión de 1 segmento creada desde /library             */
/* -------------------------------------------------------------------------- */

/**
 * Input para crear un "calentamiento" o "vuelta a la calma" personalizados
 * desde el dialog de /library. Se materializa como `workout_sessions`
 * (kind='session', owner = auth.uid()) con un único `session_segments` de
 * `segment_kind = warmup|cooldown`.
 */
export const warmupCooldownInsertSchema = z.object({
  disciplineId: z
    .number({ message: "Selecciona una disciplina" })
    .int()
    .positive("Selecciona una disciplina"),
  segmentKind: z.enum(["warmup", "cooldown"], {
    message: "Tipo no válido",
  }),
  name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(120, "El nombre es demasiado largo"),
  description: z
    .string()
    .trim()
    .min(1, "La descripción no puede estar vacía")
    .max(4000, "La descripción es demasiado larga"),
  duration_seconds: positiveIntOrNull,
  volume_meters: positiveIntOrNull,
  notes: optionalTrimmedStringOrNull,
  /** Referencia opcional a la plantilla del sistema usada como base. */
  template_id: z
    .union([z.string().uuid("Plantilla no válida"), z.null()])
    .optional()
    .transform((v) => (v === undefined ? null : v)),
});

export type WarmupCooldownInsertInput = z.infer<
  typeof warmupCooldownInsertSchema
>;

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

// Atleta — días disponibles (1=L .. 7=D).
// FormData devuelve un array de strings cuando hay varios checkboxes/inputs con
// mismo name; aquí normalizamos a number[] saneando duplicados y rangos.
const availableDaysSchema = z.preprocess(
  (v) => {
    const toInts = (xs: unknown[]): number[] =>
      xs
        .map((d) => Number.parseInt(String(d), 10))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 7);

    // Si el input es undefined, lo dejamos pasar tal cual para que `.default()`
    // del schema interno se aplique. Si lo transformáramos a `[]`, el default
    // no se dispararía (sólo se dispara con undefined).
    if (v === undefined) return undefined;
    if (Array.isArray(v)) {
      return Array.from(new Set(toInts(v))).sort((a, b) => a - b);
    }
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number.parseInt(v, 10);
      return Number.isFinite(n) && n >= 1 && n <= 7 ? [n] : [];
    }
    return [];
  },
  z
    .array(z.number().int().min(1).max(7))
    .min(1, "Selecciona al menos un día")
    .default([1, 2, 3, 4, 5, 6, 7]),
);

// Horas/semana objetivo (0..40, opcional).
const weeklyHoursSchema = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    if (typeof v === "string") {
      const n = Number.parseFloat(v.replace(",", "."));
      return Number.isFinite(n) ? n : null;
    }
    return v;
  },
  z
    .number()
    .min(0, "Tiene que ser positivo")
    .max(40, "Máximo 40h/semana")
    .nullable()
    .optional(),
);

// ATP (TrainingPeaks) — nivel de forma actual.
const currentFitnessLevelSchema = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    return v;
  },
  z.enum(["weak", "strong"]).nullable().optional(),
);

// ATP — ciclo de recuperación (3 o 4 semanas).
const recoveryCycleWeeksSchema = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    if (typeof v === "string") {
      const n = Number.parseInt(v, 10);
      return Number.isFinite(n) ? n : null;
    }
    return v;
  },
  z
    .number()
    .int()
    .refine((n) => n === 3 || n === 4, {
      message: "El ciclo debe ser de 3 o 4 semanas",
    })
    .nullable()
    .optional(),
);

// MM — modalidad del atleta. La DB sólo restringe a string; aquí cerramos a
// las 4 opciones canónicas. Si en algún caso llega vacío, devolvemos null para
// que el server action lo trate como "sin cambio" (pero el form siempre manda
// "triathlon" por defecto).
const modalitySchema = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    return v;
  },
  z
    .enum(["triathlon", "running_only", "cycling_only", "swimming_only"])
    .nullable()
    .optional(),
);

// MM — includes_gym. FormData manda "true" | "false" (string).
const includesGymSchema = z.preprocess(
  (v) => {
    if (v === true || v === false) return v;
    if (v === "true") return true;
    if (v === "false" || v === "" || v === null || v === undefined) return false;
    return false;
  },
  z.boolean().default(false),
);

// ATP — horas/semana mínimas/máximas (0..40, opcional, mismas reglas que target).
const atpWeeklyHoursSchema = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    if (typeof v === "string") {
      const n = Number.parseFloat(v.replace(",", "."));
      return Number.isFinite(n) ? n : null;
    }
    return v;
  },
  z
    .number()
    .min(0, "Tiene que ser positivo")
    .max(40, "Máximo 40h/semana")
    .nullable()
    .optional(),
);

/**
 * Helper de validación cruzada para el bloque ATP (min ≤ target ≤ max).
 * Devuelve un mensaje de error o null si todo está bien. La UI también
 * comprueba esto inline para feedback inmediato; la DB tiene el mismo CHECK.
 */
export function validateAtpVolumeBand(input: {
  weekly_hours_target: number | null;
  min_weekly_hours: number | null;
  max_weekly_hours: number | null;
}): string | null {
  const { weekly_hours_target: target, min_weekly_hours: min, max_weekly_hours: max } = input;
  if (min != null && target != null && min > target) {
    return "La semana más fácil no puede superar a las horas objetivo.";
  }
  if (max != null && target != null && max < target) {
    return "La semana más difícil no puede ser menor que las horas objetivo.";
  }
  if (min != null && max != null && min > max) {
    return "La semana más fácil no puede superar a la más difícil.";
  }
  return null;
}

// Fase 1 copiloto de individualizacion — years_training (anos de entreno).
const yearsTrainingSchema = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    if (typeof v === "string") {
      const n = Number.parseInt(v, 10);
      return Number.isFinite(n) ? n : null;
    }
    return v;
  },
  z
    .number()
    .int()
    .min(0, "Tiene que ser positivo")
    .max(80, "Valor no válido")
    .nullable()
    .optional(),
);

// Fase 1 copiloto de individualizacion — body_weight_kg (peso corporal, w/kg y RED-S).
const bodyWeightKgSchema = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    if (typeof v === "string") {
      const n = Number.parseFloat(v.replace(",", "."));
      return Number.isFinite(n) ? n : null;
    }
    return v;
  },
  z
    .number()
    .min(20, "Peso no válido")
    .max(200, "Peso no válido")
    .nullable()
    .optional(),
);

// D-A — limitador declarado por el coach (vo2max/economy/strength/none), por disciplina.
const performanceLimiterSchema = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    return v;
  },
  z.enum(["vo2max", "economy", "strength", "none"]).nullable().optional(),
);

// D-F — genero (V1: solo captura el dato, el ajuste de zonas es V2).
const genderSchema = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    return v;
  },
  z
    .enum(["male", "female", "other", "prefer_not_to_say"])
    .nullable()
    .optional(),
);

// D-F — seguimiento del ciclo menstrual. FormData manda "true" | "false" (string).
const menstrualCycleTrackingSchema = z.preprocess(
  (v) => {
    if (v === true || v === false) return v;
    if (v === "true") return true;
    if (v === "false" || v === "" || v === null || v === undefined) return false;
    return false;
  },
  z.boolean().default(false),
);

/**
 * Id del atleta en intervals.icu. Lo copia el entrenador de su perfil, así que
 * validamos la forma para cazar el error típico de pegar la URL entera o el
 * nombre. Vacío = no publicamos allí.
 *
 * OJO con la forma: su API devuelve el id CON una `i` delante (`i664334`),
 * aunque los ejemplos de su documentación usan el número pelado. Aceptamos las
 * dos — exigir solo dígitos rechazaba el id bueno, que es el que el atleta
 * copia y pega tal cual de su perfil.
 */
const intervalsIcuAthleteIdSchema = z.preprocess(
  (v) => {
    if (typeof v !== "string") return null;
    const trimmed = v.trim();
    return trimmed === "" ? null : trimmed;
  },
  z
    .string()
    .regex(
      /^i?\d+$/,
      "El id de intervals.icu es el número de su perfil, con o sin la «i» (p. ej. i664334)",
    )
    .max(32)
    .nullable()
    .optional(),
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
  // Disponibilidad
  available_days: availableDaysSchema,
  weekly_hours_target: weeklyHoursSchema,
  constraints_notes: optionalText,
  // ATP — curva de volumen y recuperación (TrainingPeaks).
  current_fitness_level: currentFitnessLevelSchema,
  recovery_cycle_weeks: recoveryCycleWeeksSchema,
  min_weekly_hours: atpWeeklyHoursSchema,
  max_weekly_hours: atpWeeklyHoursSchema,
  // MM — modalidad + entrenamiento de fuerza.
  modality: modalitySchema,
  includes_gym: includesGymSchema,
  // Fase 1 copiloto de individualizacion — vector rico del atleta.
  years_training: yearsTrainingSchema,
  body_weight_kg: bodyWeightKgSchema,
  performance_limiter_swim: performanceLimiterSchema,
  performance_limiter_bike: performanceLimiterSchema,
  performance_limiter_run: performanceLimiterSchema,
  gender: genderSchema,
  menstrual_cycle_tracking: menstrualCycleTrackingSchema,
  // Id del atleta en intervals.icu — para publicarle la semana en su calendario
  // y que baje a su reloj. No es un secreto (ver la migración
  // 20260804170000): la credencial que escribe es la clave del entrenador.
  intervals_icu_athlete_id: intervalsIcuAthleteIdSchema,
});

export type AthleteCreateInput = z.infer<typeof athleteCreateSchema>;

export const athleteUpdateSchema = z.object({
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(120),
  email: optionalEmail,
  birthdate: optionalDate,
  notes: optionalText,
  // Disponibilidad
  available_days: availableDaysSchema,
  weekly_hours_target: weeklyHoursSchema,
  constraints_notes: optionalText,
  // ATP — curva de volumen y recuperación (TrainingPeaks).
  current_fitness_level: currentFitnessLevelSchema,
  recovery_cycle_weeks: recoveryCycleWeeksSchema,
  min_weekly_hours: atpWeeklyHoursSchema,
  max_weekly_hours: atpWeeklyHoursSchema,
  // MM — modalidad + entrenamiento de fuerza.
  modality: modalitySchema,
  includes_gym: includesGymSchema,
  // Fase 1 copiloto de individualizacion — vector rico del atleta.
  years_training: yearsTrainingSchema,
  body_weight_kg: bodyWeightKgSchema,
  performance_limiter_swim: performanceLimiterSchema,
  performance_limiter_bike: performanceLimiterSchema,
  performance_limiter_run: performanceLimiterSchema,
  gender: genderSchema,
  menstrual_cycle_tracking: menstrualCycleTrackingSchema,
  // Id del atleta en intervals.icu — para publicarle la semana en su calendario
  // y que baje a su reloj. No es un secreto (ver la migración
  // 20260804170000): la credencial que escribe es la clave del entrenador.
  intervals_icu_athlete_id: intervalsIcuAthleteIdSchema,
});

export type AthleteUpdateInput = z.infer<typeof athleteUpdateSchema>;

export const athleteLevelSchema = z.object({
  athlete_id: z.string().uuid(),
  discipline_id: z.number().int().positive(),
  level_n: z.number().int().min(1).max(10).nullable(),
});

export type AthleteLevelInput = z.infer<typeof athleteLevelSchema>;

/* -------------------------------------------------------------------------- */
/* Athlete thresholds (Z-back)                                                 */
/* -------------------------------------------------------------------------- */

// Umbral en segundos (seg/100m natación, seg/km carrera). 20s..1200s razonable.
const optionalThresholdPace = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    if (typeof v === "string") {
      const n = Number.parseInt(v, 10);
      return Number.isFinite(n) ? n : null;
    }
    return v;
  },
  z
    .number()
    .int("El ritmo debe ser un número entero de segundos")
    .min(20, "Ritmo demasiado rápido (mín. 20 s)")
    .max(1200, "Ritmo demasiado lento (máx. 1200 s)")
    .nullable()
    .optional(),
);

// FTP en W/kg (ciclismo). 0.5..8.0 razonable para humanos.
const optionalThresholdCycling = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    if (typeof v === "string") {
      const n = Number.parseFloat(v.replace(",", "."));
      return Number.isFinite(n) ? n : null;
    }
    return v;
  },
  z
    .number()
    .min(0.5, "FTP demasiado bajo (mín. 0.5 W/kg)")
    .max(8, "FTP demasiado alto (máx. 8 W/kg)")
    .nullable()
    .optional(),
);

// FTP en vatios ABSOLUTOS (ciclismo) — alimenta el TSS por potencia
// (`athlete_physiology.ftp_watts`). 50..1500 W razonable para humanos.
const optionalThresholdWatts = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    if (typeof v === "string") {
      const n = Number.parseInt(v, 10);
      return Number.isFinite(n) ? n : null;
    }
    return v;
  },
  z
    .number()
    .int("El FTP en vatios debe ser un entero")
    .min(50, "FTP demasiado bajo (mín. 50 W)")
    .max(1500, "FTP demasiado alto (máx. 1500 W)")
    .nullable()
    .optional(),
);

/**
 * Input para `upsertAthleteThreshold`. Según la disciplina se rellena uno u
 * otro campo: pace para natación (1) y carrera (3); W/kg para ciclismo (2).
 * Se exige que al menos uno esté presente (coherente con el CHECK de la tabla).
 * `cyclingWatts` (opcional, solo ciclismo) es el FTP en vatios absolutos para
 * el espejo TSS (`athlete_physiology.ftp_watts`); si no llega, la action lo
 * deriva de W/kg × peso del atleta cuando el peso es conocido.
 */
export const athleteThresholdSchema = z
  .object({
    athleteId: z.string().uuid("Atleta no válido"),
    disciplineId: z.number().int().positive("Disciplina no válida"),
    thresholdPaceSeconds: optionalThresholdPace,
    thresholdCyclingDecimal: optionalThresholdCycling,
    cyclingWatts: optionalThresholdWatts,
    notes: optionalText,
  })
  .refine(
    (v) =>
      v.thresholdPaceSeconds != null || v.thresholdCyclingDecimal != null,
    {
      message: "Indica un umbral (ritmo o W/kg)",
      path: ["thresholdPaceSeconds"],
    },
  );

export type AthleteThresholdInput = z.infer<typeof athleteThresholdSchema>;

/* -------------------------------------------------------------------------- */
/* Athlete zone overrides (Zonas-cascada)                                      */
/* -------------------------------------------------------------------------- */

const zoneCodeSchema = z
  .string()
  .regex(/^Z[1-8]$/u, "Zona no válida (Z1..Z8)");

// low/high de un override: numérico positivo. Para pace son segundos
// (low = más lento = mayor seg, high = más rápido = menor seg); para ciclismo
// son W/kg (low < high). La coherencia low/high según disciplina la valida la
// UI/action; aquí solo exigimos números positivos no nulos.
const overrideValue = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return null;
    if (typeof v === "string") {
      const n = Number.parseFloat(v.replace(",", "."));
      return Number.isFinite(n) ? n : null;
    }
    return v;
  },
  z
    .number()
    .positive("El valor debe ser mayor que cero")
    .max(100000, "Valor fuera de rango"),
);

/** Input para `upsertZoneOverride`: sustituye el rango de UNA zona concreta. */
export const zoneOverrideSchema = z.object({
  athleteId: z.string().uuid("Atleta no válido"),
  disciplineId: z.number().int().positive("Disciplina no válida"),
  zoneCode: zoneCodeSchema,
  lowValue: overrideValue,
  highValue: overrideValue,
});

export type ZoneOverrideInput = z.infer<typeof zoneOverrideSchema>;

/** Input para `resetZoneOverride`: borra el override de UNA zona concreta. */
export const zoneOverrideResetSchema = z.object({
  athleteId: z.string().uuid("Atleta no válido"),
  disciplineId: z.number().int().positive("Disciplina no válida"),
  zoneCode: zoneCodeSchema,
});

export type ZoneOverrideResetInput = z.infer<typeof zoneOverrideResetSchema>;

/* -------------------------------------------------------------------------- */
/* Periodization                                                              */
/* -------------------------------------------------------------------------- */

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u, "Fecha no válida (YYYY-MM-DD)");

const optionalString = z
  .preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().max(2000).nullable().optional(),
  );

/**
 * `training_phases.code` COMPLETOS del catálogo — los 6 que existen en BD
 * (20260524190000 sembró base/especifico/pico/descarga/transicion;
 * 20260617155322 añadió mantenimiento). Este enum es el CONTRATO DE SERVIDOR
 * del alta de planes: lo único que debe rechazar es un código que la BD no
 * sabría resolver a `phase_id`.
 *
 * POR QUÉ SE AMPLIÓ A `mantenimiento`: faltaba, y eso hacía inalcanzable el
 * camino A (createPeriodization) para cualquier plantilla de plan con un
 * bloque de mantenimiento (offseason del motor D4.3) — la limitación estaba
 * documentada y con error honesto en template-actions.ts. El mapeo code→id de
 * createPeriodization se construye leyendo `training_phases`, así que la fase
 * ya resolvía sola; el enum era el ÚNICO candado.
 *
 * OJO — este enum NO es la lista del desplegable de fases. El selector de las
 * rejillas de creación se alimenta de `PHASE_CODES`
 * (lib/periodization/utils.ts, 5 códigos, sin mantenimiento) y sigue igual: el
 * bloque de mantenimiento llega por PLANTILLA, no se elige a mano. Contrato de
 * servidor (6) ⊇ menú curado de autoría manual (5), a propósito.
 *
 * DOCTRINA de %zona: `mantenimiento` NO inventa distribución propia. Comparte
 * la plantilla de zonas de `base`, exactamente igual que `transicion` — vía
 * phase-map.ts (mantenimiento→base, transicion→recovery→base) y
 * toMethodologyPhaseCode. Es el mismo degradado honesto ya vigente y testeado
 * (lib/methodologies/catalog-phases.test.ts: "transición y mantenimiento
 * comparten la plantilla de base").
 */
const phaseCode = z.enum([
  "base",
  "especifico",
  "pico",
  "descarga",
  "transicion",
  "mantenimiento",
]);

// Tipo de evento de la periodización.
const eventTypeSchema = z
  .preprocess(
    (v) => {
      if (v === "" || v === null || v === undefined) return null;
      return v;
    },
    z.enum(["sprint", "olimpico", "medio", "iron", "otro"]).nullable().optional(),
  );

const optionalDateOnly = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u, "Fecha no válida (YYYY-MM-DD)")
    .nullable()
    .optional(),
);

/* --- Evento objetivo declarado EN EL BORRADOR de creación ------------------ */
//
// Códigos de `athlete_goal_events.sport` / `.distance`. El tipo canónico vive en
// lib/periodization/goal-events-queries.ts (GoalSport/GoalDistance) y el
// `satisfies` de abajo impide que estas listas se desvíen de él. Se declaran aquí
// (en vez de importar SPORT_VALUES/DISTANCE_VALUES de
// lib/ai/periodization-draft-prompt.ts, que son las MISMAS listas con el MISMO
// guard) porque este módulo es zod puro sin dependencias de runtime y lo importan
// tanto cliente como servidor; el `import type` de arriba se borra al compilar.
const GOAL_SPORT_CODES = [
  "triathlon",
  "run",
  "bike",
  "swim",
  "duathlon",
  "other",
] as const satisfies readonly GoalSport[];

const GOAL_DISTANCE_CODES = [
  "sprint",
  "olympic",
  "70.3",
  "ironman",
  "half_marathon",
  "marathon",
  "5k",
  "10k",
  "ultra",
  "custom",
] as const satisfies readonly GoalDistance[];

// Ausente / vacío / código desconocido => null (NO error de validación): estos
// campos son una PISTA opcional para resolver la banda de distancia, nunca un
// motivo para bloquear la creación del plan.
const goalSportSchema = z
  .preprocess(
    (v) =>
      typeof v === "string" && (GOAL_SPORT_CODES as readonly string[]).includes(v)
        ? v
        : null,
    z.enum(GOAL_SPORT_CODES).nullable(),
  )
  .transform((v) => v ?? null);

const goalDistanceSchema = z
  .preprocess(
    (v) =>
      typeof v === "string" &&
      (GOAL_DISTANCE_CODES as readonly string[]).includes(v)
        ? v
        : null,
    z.enum(GOAL_DISTANCE_CODES).nullable(),
  )
  .transform((v) => v ?? null);

export const mesocyclePlanSchema = z.object({
  phase_code: phaseCode,
  start_date: dateOnly,
  end_date: dateOnly,
  notes: optionalString,
  weekly_hours_target: weeklyHoursSchema,
});

export type MesocyclePlanInput = z.infer<typeof mesocyclePlanSchema>;

export const periodizationCreateSchema = z.object({
  athlete_id: z.string().uuid("Selecciona un atleta"),
  name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(120, "El nombre es demasiado largo"),
  start_date: dateOnly,
  end_date: dateOnly,
  notes: optionalString,
  /**
   * Preferencias/restricciones en lenguaje natural — DISTINTO de `notes`.
   * `preferences_text` es lo que alimenta LITERALMENTE el prompt del copiloto
   * que diseña el plan (lib/ai/periodization-draft-prompt.ts, confirmedLines);
   * `notes` es memoria libre del coach que la IA nunca lee. Antes de la
   * columna `periodizations.preferences_text` (migración
   * 20260809130000_periodization_preferences_text.sql) ambas se concatenaban
   * en `notes` y la distinción se perdía. Opcional: quien no lo mande se
   * comporta igual que antes (columna null).
   */
  preferences_text: optionalString,
  methodology_id: z
    .string()
    .uuid()
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  mesocycles: z
    .array(mesocyclePlanSchema)
    .min(1, "Define al menos un mesociclo"),
  /**
   * Deporte y distancia del evento OBJETIVO tal y como los tiene el BORRADOR en
   * el momento de crear (lienzo del alta conversacional o formulario del
   * diálogo). Opcionales y ADITIVOS: quien no los pase se comporta EXACTAMENTE
   * como antes (la banda se resuelve consultando `athlete_goal_events`).
   *
   * POR QUÉ EXISTEN (bug de la clase evs[0], 4º hermano): la carrera se escribe
   * en `athlete_goal_events` DESPUÉS de crear el plan
   * (`upsertPeriodizationGoalEvent`), así que dentro de `createPeriodization` la
   * carrera de ESTE plan todavía no está en BD. Para el caso más común -- atleta
   * sin eventos previos -- la consulta devolvía [] y la banda caía a "all": el
   * pico se sembraba con la plantilla GENÉRICA (Z5/Z6/Z7) aunque el borrador
   * dijera "ironman", y la propuesta de objetivos salía con banda de calidad
   * VO2 en los 4 bloques. El borrador SÍ sabe la distancia; con estos campos
   * llega a la siembra sin depender de ninguna consulta.
   */
  event_sport: goalSportSchema,
  event_distance: goalDistanceSchema,
});

export type PeriodizationCreateInput = z.infer<typeof periodizationCreateSchema>;

export const periodizationUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(120, "El nombre es demasiado largo"),
  start_date: dateOnly,
  end_date: dateOnly,
  notes: optionalString,
  /** Ver el docblock gemelo en periodizationCreateSchema — misma distinción notes/preferences_text. */
  preferences_text: optionalString,
  methodology_id: z
    .preprocess(
      (v) => (typeof v === "string" && (v.trim() === "" || v.trim() === "__none__") ? null : v),
      z.string().uuid().nullable().optional(),
    )
    .transform((v) => v ?? null),
});

export type PeriodizationUpdateInput = z.infer<typeof periodizationUpdateSchema>;

export const mesocycleUpdateSchema = z.object({
  phase_id: z.number().int().positive(),
  start_date: dateOnly,
  end_date: dateOnly,
  notes: optionalString,
  weekly_hours_target: weeklyHoursSchema,
});

export type MesocycleUpdateInput = z.infer<typeof mesocycleUpdateSchema>;

/**
 * Target TSS para un microciclo. Permite NULL para "no fijado".
 * Rango 0..2000 alineado con check constraint de la tabla.
 */
export const microcycleTargetTssSchema = z
  .preprocess(
    (v) => {
      if (v === "" || v === null || v === undefined) return null;
      if (typeof v === "string") {
        const n = Number(v);
        return Number.isFinite(n) ? n : v;
      }
      return v;
    },
    z
      .number({ message: "Debe ser un número" })
      .min(0, "Debe ser ≥ 0")
      .max(2000, "Debe ser ≤ 2000")
      .nullable(),
  );

export type MicrocycleTargetTssInput = z.infer<typeof microcycleTargetTssSchema>;

const optionalTime = z
  .preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z
      .string()
      .regex(/^\d{2}:\d{2}(:\d{2})?$/u, "Hora no válida (HH:MM)")
      .nullable()
      .optional(),
  );

export const assignmentCreateSchema = z
  .object({
    microcycle_id: z.string().uuid(),
    scheduled_date: dateOnly,
    scheduled_time: optionalTime,
    workout_id: z
      .union([z.number().int().positive(), z.null()])
      .optional()
      .transform((v) => (v === undefined ? null : v)),
    custom_description: optionalString,
  })
  .refine(
    (v) =>
      v.workout_id != null ||
      (typeof v.custom_description === "string" &&
        v.custom_description.trim().length > 0),
    {
      message: "Indica un workout o una descripción libre",
      path: ["workout_id"],
    },
  );

export type AssignmentCreateInput = z.infer<typeof assignmentCreateSchema>;

export const assignSessionSchema = z.object({
  microcycle_id: z.string().uuid(),
  scheduled_date: dateOnly,
  scheduled_time: optionalTime,
  session_id: z.string().uuid("Selecciona una sesión"),
});

export type AssignSessionInput = z.infer<typeof assignSessionSchema>;

const optionalUuidOrNull = z
  .union([z.string().uuid("UUID no válido"), z.null()])
  .optional();

export const assignmentUpdateSchema = z.object({
  status: z.enum(["planned", "completed", "skipped"]).optional(),
  athlete_feedback: optionalString,
  scheduled_time: optionalTime,
  override_warmup_session_id: optionalUuidOrNull,
  override_cooldown_session_id: optionalUuidOrNull,
});

export type AssignmentUpdateInput = z.infer<typeof assignmentUpdateSchema>;

/* -------------------------------------------------------------------------- */
/* Settings                                                                    */
/* -------------------------------------------------------------------------- */

export const profileUpdateSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(80, "El nombre es demasiado largo"),
});

export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
