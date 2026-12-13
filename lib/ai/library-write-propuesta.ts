/**
 * LO QUE EL COPILOTO PROPONE ESCRIBIR EN LA BIBLIOTECA — y que solo escribe el
 * BOTÓN del entrenador (auditoría de seguridad 13-dic-2026, N1).
 *
 * Antes, `create_library_piece`, `create_library_session` y `edit_ladder`
 * escribían si el MODELO ponía `confirm=true`: la compuerta era un booleano del
 * propio modelo, y un texto del atleta que llegara al contexto (lesiones,
 * material, nombre de carrera) podía inducirle a escribir. Ahora las tres tools
 * NUNCA escriben: devuelven una propuesta con esta forma; la tarjeta del chat
 * (`components/chat/library-write-proposal-card.tsx`) la enseña con un botón, y
 * el botón llama a `guardarPropuestaDelCopiloto`
 * (`app/(app)/library/copiloto-escritura-actions.ts`), que la vuelve a validar
 * aquí y entra por las MISMAS acciones que el formulario.
 *
 * Puro (sin BD ni LLM). Lo usan: las tools (`lib/ai/library-write-tools.ts`),
 * la tarjeta y la acción.
 */
import { z } from "zod";

export const DISCIPLINAS_DE_LA_BIBLIOTECA = ["natacion", "ciclismo", "carrera"] as const;

/* ------------------------------ las tres formas ----------------------------- */

export const bloqueDePiezaSchema = z.object({
  reps: z.number().int().positive().describe("Número de repeticiones de este bloque (1 si es continuo)."),
  zone: z.string().min(1).max(10).describe("Código de zona, p. ej. Z1..Z8."),
  duration_s: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe("Duración por repetición en segundos (si aplica)."),
  volume_m: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe("Volumen por repetición en metros (si aplica)."),
});

export const datosDePiezaSchema = z.object({
  kind: z.enum(["warmup", "cooldown"]).describe("Tipo de pieza: calentamiento o vuelta a la calma."),
  name: z.string().trim().min(1).max(120).describe("Nombre de la pieza."),
  discipline_code: z.enum(DISCIPLINAS_DE_LA_BIBLIOTECA).describe("Disciplina."),
  blocks: z.array(bloqueDePiezaSchema).min(1).describe("Bloques/series que componen la estructura."),
  notes: z.string().max(4000).optional().describe("Notas libres opcionales."),
});

export const segmentoDeSesionSchema = z.object({
  segment_kind: z
    .enum(["warmup", "main", "cooldown", "transition", "free"])
    .describe("Tipo de segmento dentro de la sesión."),
  workout_id: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe("Id de un workout existente de la biblioteca (de search_workouts)."),
  custom_description: z
    .string()
    .max(2000)
    .nullable()
    .optional()
    .describe("Descripción libre si el segmento no referencia un workout."),
  duration_seconds: z.number().int().positive().nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

export const datosDeSesionSchema = z.object({
  name: z.string().trim().min(1).max(120).describe("Nombre de la sesión."),
  discipline_code: z.enum(DISCIPLINAS_DE_LA_BIBLIOTECA).describe("Disciplina."),
  segments: z
    .array(segmentoDeSesionSchema)
    .min(1)
    .describe("Segmentos en orden (la posición se asigna automáticamente)."),
  notes: z.string().max(2000).optional(),
});

export const peldanoDeEscaleraSchema = z.object({
  peldano: z.number().int().min(1).max(12).describe("Índice del peldaño (1 = base, hasta 12)."),
  text: z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .describe(
      "Descripción del entreno para este peldaño (texto plano en notación del catálogo). Debe incluir ÚNICAMENTE el bloque principal, excluyendo calentamientos, vueltas a la calma o series auxiliares.",
    ),
});

export const datosDeEscaleraSchema = z.object({
  discipline_code: z.enum(DISCIPLINAS_DE_LA_BIBLIOTECA).describe("Disciplina."),
  zone_code: z.string().min(1).max(10).describe("Código de zona, p. ej. Z1..Z8."),
  objective_code: z
    .string()
    .min(1)
    .max(80)
    .describe(
      "Código de objetivo — INFERENCIA OBLIGATORIA: " +
        "desarrollo_progresion si el coach menciona 'umbral', 'VO2', 'progresión', 'desarrollo de zona', escalera fraccionado→continuo. " +
        "desarrollo_habilidad para series sostenidas en zona o trabajo técnico. " +
        "desarrollo_activar para activación/recuperación activa de bajo volumen. " +
        "mantenimiento para microciclos de descarga. " +
        "desarrollo_generico es ÚLTIMO RECURSO: NUNCA si el coach menciona umbral, VO2, progresión o zona concreta.",
    ),
  level_n: z.number().int().min(1).max(10).describe("Nivel del atleta (1 = más bajo, 10 = canónico/máximo)."),
  peldanos: z
    .array(peldanoDeEscaleraSchema)
    .min(1)
    .max(12)
    .describe(
      "Peldaños que componen la escalera. Cada peldaño tiene un índice (1..12) y un texto de entreno. Debe contener ÚNICAMENTE el bloque principal (bloque principal), excluyendo calentamientos, vueltas a la calma o series auxiliares.",
    ),
});

/* ------------------------------ la propuesta -------------------------------- */

/** Lo que devuelven las tools y lo que recibe el botón: discriminado por `accion`. */
export const propuestaDeEscrituraSchema = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("create_library_piece"), datos: datosDePiezaSchema }),
  z.object({ accion: z.literal("create_library_session"), datos: datosDeSesionSchema }),
  z.object({ accion: z.literal("edit_ladder"), datos: datosDeEscaleraSchema }),
]);

export type PropuestaDeEscritura = z.infer<typeof propuestaDeEscrituraSchema>;
export type DatosDePieza = z.infer<typeof datosDePiezaSchema>;
export type DatosDeSesion = z.infer<typeof datosDeSesionSchema>;
export type DatosDeEscalera = z.infer<typeof datosDeEscaleraSchema>;

/** La marca que lleva la salida de la tool: el modelo NO puede saltársela. */
export const PENDIENTE_DEL_BOTON = "confirmar_en_la_ui" as const;

export interface SalidaDePropuesta {
  pendiente: typeof PENDIENTE_DEL_BOTON;
  propuesta: PropuestaDeEscritura;
  resumen: string;
  /** Para el modelo: lo que puede decir. No escribe nada, lo guarda el botón. */
  message: string;
}

const MENSAJE_AL_MODELO =
  "Propuesta preparada, NO guardada. El coach la ve en una tarjeta con el botón «Guardar en la biblioteca»: " +
  "solo ese botón la guarda. No digas que está guardada.";

/* ------------------------------ resúmenes ----------------------------------- */

export function resumenDeBloques(blocks: DatosDePieza["blocks"]): string {
  return blocks
    .map((b) => {
      const effort =
        b.duration_s != null
          ? b.duration_s >= 60
            ? `${Math.round(b.duration_s / 60)}'`
            : `${b.duration_s}"`
          : b.volume_m != null
            ? `${b.volume_m}m`
            : "";
      const reps = b.reps > 1 ? `${b.reps}×` : "";
      return `${reps}${effort} ${b.zone}`.trim();
    })
    .join(" | ");
}

export function resumenDeSegmentos(segments: DatosDeSesion["segments"]): string {
  return segments
    .map(
      (s) =>
        `${s.segment_kind}: ${
          s.workout_id != null ? `#${s.workout_id}` : s.custom_description?.trim() || "(vacío)"
        }`,
    )
    .join(" → ");
}

export function coordenadaDeEscalera(d: Pick<DatosDeEscalera, "discipline_code" | "zone_code" | "objective_code" | "level_n">): string {
  return `${d.discipline_code} / ${d.zone_code} / ${d.objective_code} / N${d.level_n}`;
}

export function resumenDePropuesta(p: PropuestaDeEscritura): string {
  switch (p.accion) {
    case "create_library_piece":
      return resumenDeBloques(p.datos.blocks);
    case "create_library_session":
      return resumenDeSegmentos(p.datos.segments);
    case "edit_ladder":
      return `${coordenadaDeEscalera(p.datos)} · ${p.datos.peldanos.length} peldaño${p.datos.peldanos.length === 1 ? "" : "s"}`;
  }
}

/** Lo que devuelve una tool de escritura: la propuesta, nunca un «creado». */
export function salidaDePropuesta(p: PropuestaDeEscritura): SalidaDePropuesta {
  return { pendiente: PENDIENTE_DEL_BOTON, propuesta: p, resumen: resumenDePropuesta(p), message: MENSAJE_AL_MODELO };
}

/**
 * El output llega del stream como `unknown`: se valida entero, sin fiarse. `null`
 * si no es una propuesta válida (la tarjeta no pinta botón).
 */
export function leerSalidaDePropuesta(output: unknown): SalidaDePropuesta | null {
  if (!output || typeof output !== "object") return null;
  const o = output as Record<string, unknown>;
  if (o.pendiente !== PENDIENTE_DEL_BOTON) return null;
  const parsed = propuestaDeEscrituraSchema.safeParse(o.propuesta);
  if (!parsed.success) return null;
  return salidaDePropuesta(parsed.data);
}
