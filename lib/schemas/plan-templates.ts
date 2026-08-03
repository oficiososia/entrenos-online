import { z } from "zod";

import { MAX_QUALITY_PINS_PER_DISCIPLINE, SLOT_KINDS } from "@/lib/periodization/day-preferences";
import {
  MAX_TEMPLATE_BLOCKS,
  MAX_TEMPLATE_BLOCK_WEEKS,
  TEMPLATE_BLOCK_MODES,
  TEMPLATE_EVENT_TYPES,
  TEMPLATE_LIMITER_DISCIPLINES,
  TEMPLATE_LOADING_PATTERNS,
  TEMPLATE_NAME_MAX,
  TEMPLATE_OBJECTIVE_MAX,
  TEMPLATE_PHASE_CODES,
} from "@/lib/periodization/plan-templates";

/**
 * Schemas de las server actions de PLANTILLAS de periodización (L1 de
 * docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md;
 * tablas `plan_templates` / `template_blocks` / `template_week_pattern`,
 * migración 20260803120000).
 *
 * Los DOMINIOS (fases, patrones de carga, modos, limitadores, distancias) y
 * los TOPES viven en lib/periodization/plan-templates.ts — fuente única que
 * también consume la lógica pura; aquí solo se les pone zod alrededor. Los
 * topes duros: semanas 1-{MAX_TEMPLATE_BLOCK_WEEKS} por bloque, máximo
 * {MAX_TEMPLATE_BLOCKS} bloques, nombre 1-{TEMPLATE_NAME_MAX} chars.
 *
 * Convenios copiados de lib/schemas.ts (periodizationCreateSchema y
 * hermanos): strings opcionales con "" → null, enums nullable-optional con
 * transform a null, y el preprocess de sentinela "__none__" del combobox de
 * metodología (periodizationUpdateSchema).
 */

/* -------------------------------------------------------------------------- */
/* Piezas compartidas                                                         */
/* -------------------------------------------------------------------------- */

/** Mismo patrón que `optionalString` de lib/schemas.ts ("" → null, tope 2000). */
const optionalNotes = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z.string().max(2000, "Las notas son demasiado largas").nullable().optional(),
);

/** Enum nullable-optional normalizado a null (patrón methodology_id de lib/schemas.ts). */
function nullableEnum<T extends readonly [string, ...string[]]>(values: T) {
  return z
    .enum(values)
    .nullable()
    .optional()
    .transform((v) => v ?? null);
}

const templateNameSchema = z
  .string()
  .trim()
  .min(1, "El nombre es obligatorio")
  .max(TEMPLATE_NAME_MAX, `El nombre es demasiado largo (máximo ${TEMPLATE_NAME_MAX})`);

/** Sentinelas del combobox ("" y "__none__") → null — copiado de periodizationUpdateSchema. */
const methodologyIdSchema = z
  .preprocess(
    (v) => (typeof v === "string" && (v.trim() === "" || v.trim() === "__none__") ? null : v),
    z.string().uuid().nullable().optional(),
  )
  .transform((v) => v ?? null);

/** "" → null y después el enum de distancias (patrón eventTypeSchema de lib/schemas.ts). */
const targetEventTypeSchema = z
  .preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : v),
    z.enum(TEMPLATE_EVENT_TYPES).nullable().optional(),
  )
  .transform((v) => v ?? null);

export const planTemplateIdSchema = z.string().uuid("Plantilla no válida.");

/* -------------------------------------------------------------------------- */
/* Bloques                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Un bloque relativo tal y como lo manda la UI. SIN `position`: el orden del
 * array ES la posición (mismo convenio que los mesociclos de
 * periodizationCreateSchema, donde order_index = índice del array).
 */
export const templateBlockInputSchema = z.object({
  phase_code: z.enum(TEMPLATE_PHASE_CODES, { message: "Fase no válida." }),
  weeks: z
    .number()
    .int("Las semanas deben ser un número entero.")
    .min(1, "Cada bloque debe durar al menos 1 semana.")
    .max(MAX_TEMPLATE_BLOCK_WEEKS, `Máximo ${MAX_TEMPLATE_BLOCK_WEEKS} semanas por bloque.`),
  loading_pattern: nullableEnum(TEMPLATE_LOADING_PATTERNS),
  coach_block_mode: nullableEnum(TEMPLATE_BLOCK_MODES),
  coach_block_objective: z
    .preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : v),
      z
        .string()
        .trim()
        .max(TEMPLATE_OBJECTIVE_MAX, `El objetivo es demasiado largo (máximo ${TEMPLATE_OBJECTIVE_MAX})`)
        .nullable()
        .optional(),
    )
    .transform((v) => v ?? null),
  coach_limiter_discipline: nullableEnum(TEMPLATE_LIMITER_DISCIPLINES),
});

export type TemplateBlockInput = z.infer<typeof templateBlockInputSchema>;

export const templateBlockListSchema = z
  .array(templateBlockInputSchema)
  .min(1, "Define al menos un bloque.")
  .max(MAX_TEMPLATE_BLOCKS, `Máximo ${MAX_TEMPLATE_BLOCKS} bloques por plantilla.`);

/* -------------------------------------------------------------------------- */
/* Semana tipo                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Techo defensivo de pines de la semana tipo: el catálogo real de disciplinas
 * es de un puñado (natación/ciclismo/carrera/gimnasio) × (1 larga + hasta
 * MAX_QUALITY_PINS_PER_DISCIPLINE calidades) — 16 = 4×(1+3) exacto, sin
 * aceptar arrays basura.
 */
export const MAX_TEMPLATE_WEEK_PATTERN_SLOTS = 16;

export const templateWeekPatternInputSchema = z.object({
  discipline_id: z.number().int().positive("Disciplina no válida."),
  slot_kind: z.enum(SLOT_KINDS, { message: "Tipo de sesión no válido." }),
  day_of_week: z
    .number()
    .int("El día debe ser un número entero.")
    .min(1, "Día de la semana no válido (1=lunes..7=domingo).")
    .max(7, "Día de la semana no válido (1=lunes..7=domingo)."),
});

export type TemplateWeekPatternInput = z.infer<typeof templateWeekPatternInputSchema>;

export const templateWeekPatternListSchema = z
  .array(templateWeekPatternInputSchema)
  .max(MAX_TEMPLATE_WEEK_PATTERN_SLOTS, "Demasiados pines en la semana tipo.")
  .superRefine((rows, ctx) => {
    // Espejo del modelo MULTI-CALIDAD de la tabla (20260803120000): la LARGA
    // es única por disciplina (índice parcial); la CALIDAD admite varios días
    // por disciplina — sin repetir día (UNIQUE con day_of_week) y con tope de
    // MAX_QUALITY_PINS_PER_DISCIPLINE (que en SQL no existe: aquí es donde se
    // impone). Mejor un mensaje claro aquí que un error opaco de constraint.
    const seenLarga = new Set<number>();
    const seenQualityDay = new Set<string>();
    const qualityCount = new Map<number, number>();
    for (const [idx, r] of rows.entries()) {
      if (r.slot_kind === "larga") {
        if (seenLarga.has(r.discipline_id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [idx],
            message: "Cada disciplina solo puede fijar UN día de sesión larga.",
          });
        }
        seenLarga.add(r.discipline_id);
        continue;
      }
      const dayKey = `${r.discipline_id}|${r.day_of_week}`;
      if (seenQualityDay.has(dayKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [idx],
          message: "Esa disciplina ya tiene fijada la calidad ese mismo día.",
        });
        continue;
      }
      seenQualityDay.add(dayKey);
      const count = (qualityCount.get(r.discipline_id) ?? 0) + 1;
      qualityCount.set(r.discipline_id, count);
      if (count > MAX_QUALITY_PINS_PER_DISCIPLINE) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [idx],
          message: `Máximo ${MAX_QUALITY_PINS_PER_DISCIPLINE} días de calidad por disciplina.`,
        });
      }
    }
  });

/* -------------------------------------------------------------------------- */
/* Create / Update                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Alta completa de plantilla (metadatos + bloques + semana tipo en un solo
 * payload — espejo de periodizationCreateSchema, que también exige ≥1
 * mesociclo al crear). Es el schema de "Guardar plan como plantilla" y del
 * editor de alta: la action mapea phase_code→phase_id (catálogo
 * training_phases, patrón createPeriodization) y hace los tres INSERTs.
 */
export const planTemplateCreateSchema = z.object({
  name: templateNameSchema,
  notes: optionalNotes,
  methodology_id: methodologyIdSchema,
  target_event_type: targetEventTypeSchema,
  blocks: templateBlockListSchema,
  week_pattern: templateWeekPatternListSchema.optional().transform((v) => v ?? []),
});

export type PlanTemplateCreateInput = z.infer<typeof planTemplateCreateSchema>;

/** Edición de METADATOS de la plantilla (espejo de periodizationUpdateSchema). */
export const planTemplateUpdateSchema = z.object({
  name: templateNameSchema,
  notes: optionalNotes,
  methodology_id: methodologyIdSchema,
  target_event_type: targetEventTypeSchema,
});

export type PlanTemplateUpdateInput = z.infer<typeof planTemplateUpdateSchema>;

/**
 * Reemplazo completo de los bloques de una plantilla (el editor guarda la
 * lista entera; la action borra-e-inserta y reescribe position = índice del
 * array — mismo modelo borra-e-inserta que orchestrate_macro_materialize usa
 * para los mesociclos de un plan real).
 */
export const templateBlocksReplaceSchema = z.object({
  template_id: planTemplateIdSchema,
  blocks: templateBlockListSchema,
});

export type TemplateBlocksReplaceInput = z.infer<typeof templateBlocksReplaceSchema>;

/** Reemplazo completo de la semana tipo (lista entera; puede quedar vacía). */
export const templateWeekPatternReplaceSchema = z.object({
  template_id: planTemplateIdSchema,
  week_pattern: templateWeekPatternListSchema,
});

export type TemplateWeekPatternReplaceInput = z.infer<typeof templateWeekPatternReplaceSchema>;
