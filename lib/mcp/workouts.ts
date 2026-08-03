/**
 * Tools sobre el ENTRENO en sí: `measure_workout` (medir) y
 * `find_or_generate_rung` (buscar o generar un peldaño).
 *
 * Ambas son fachadas finas sobre motor que YA existe — el valor de este
 * fichero es traducir, no calcular:
 *   · `parseWorkoutDescription` (lib/workouts/parser.ts) — la notación real del
 *     entrenador ("10x400 c/6' Z4") → árbol de pasos.
 *   · `measureHardness` (lib/workouts/hardness.ts) — dureza, densidad,
 *     continuidad, piezas… las MISMAS métricas que están persistidas en las
 *     columnas derivadas de `workouts`, así que lo que mida el modelo es
 *     comparable con lo que devuelve `search_catalog`.
 *   · `summarizeWorkload` (lib/workouts/progression.ts) — volumen y repeticiones.
 *   · `findOrGenerateRung` (lib/ai/rung-generator.ts) — busca primero en el
 *     catálogo real y solo genera si no hay nada dentro de tolerancia. Ese
 *     módulo NO escribe en BD por diseño; aquí tampoco.
 */

import {
  DEFAULT_HARDNESS_TOLERANCE,
  findOrGenerateRung,
  type FindOrGenerateRungParams,
  type RungProposal,
} from "@/lib/ai/rung-generator";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import {
  isValidStructure,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import type { McpSupabase } from "@/lib/mcp/client";
import {
  GENERATE_TIMEOUT_MS,
  toolError,
  withTimeout,
  type McpToolError,
} from "@/lib/mcp/contract";

/* -------------------------------------------------------------------------- */
/* measure_workout                                                            */
/* -------------------------------------------------------------------------- */

export interface MeasureWorkoutParams {
  disciplina: DisciplineCode;
  /** Notación del entrenador. XOR con `structure`. */
  descripcion?: string | null;
  /** Árbol de pasos ya construido (JSONB de workouts.structure). XOR con `descripcion`. */
  structure?: unknown;
  /** Zona a medir. Si falta, se infiere de la propia estructura. */
  zona_objetivo?: string | null;
}

export interface MeasureWorkoutResult {
  estructura: WorkoutStructure;
  estado_parseo: "parsed" | "partial" | "unparsed" | "aportada";
  resto_sin_parsear: string | null;
  medible: boolean;
  unidad: "s" | "m" | null;
  dureza: number | null;
  densidad: number | null;
  continuidad: number | null;
  densidad_fiable: boolean;
  piezas: number;
  tramo_mas_largo: number;
  volumen_en_zona: number;
  volumen_recuperacion: number;
  carga: { distancia_m: number; duracion_s: number; repeticiones: number };
  avisos: string[];
}

/**
 * Mide una sesión SIN tocar la BD. Acepta o la notación del entrenador o el
 * árbol ya construido: lo primero es lo que el coach escribe y lo segundo lo
 * que ya vive en `workouts.structure`.
 *
 * `medible:false` no es un fallo — significa que la estructura no permite
 * medir (mezcla de unidades sin ritmo del atleta, sin zona objetivo…). Se
 * devuelve así en vez de con ceros para no fabricar una dureza falsa; es la
 * misma honestidad que aplica `computeWorkoutHardnessPatch` al persistir.
 */
export function measureWorkout(
  params: MeasureWorkoutParams,
): MeasureWorkoutResult | McpToolError {
  const tieneDesc = typeof params.descripcion === "string" && params.descripcion.trim() !== "";
  const tieneStruct = params.structure != null;

  if (tieneDesc === tieneStruct) {
    return toolError(
      "entrada_invalida",
      "Pasa EXACTAMENTE uno: descripcion (notación del entrenador) o structure (árbol de pasos).",
    );
  }

  let estructura: WorkoutStructure;
  let estado: MeasureWorkoutResult["estado_parseo"];
  let resto: string | null = null;
  const avisos: string[] = [];

  if (tieneStruct) {
    if (!isValidStructure(params.structure)) {
      return toolError(
        "entrada_invalida",
        "`structure` no valida contra el esquema de WorkoutStructure.",
        "Debe ser { version: 1, steps: [...] }. Ver docs/bd/JSONB_SCHEMAS.md §1.",
      );
    }
    estructura = params.structure;
    estado = "aportada";
  } else {
    const parsed = parseWorkoutDescription(params.descripcion!, params.disciplina);
    if (!parsed.structure) {
      return toolError(
        "entrada_invalida",
        `No se ha podido interpretar la descripción: ${parsed.warnings.join("; ") || "notación no reconocida"}`,
        "Prueba con la notación del entrenador, p. ej. 10x400 c/6' Z4 o 3x(8x100 c/1'40\").",
      );
    }
    estructura = parsed.structure;
    estado = parsed.status;
    resto = parsed.unparsedRemainder ?? null;
    avisos.push(...parsed.warnings);
  }

  const m = measureHardness(estructura, {
    targetZone: params.zona_objetivo ?? undefined,
  });
  const carga = summarizeWorkload(estructura);

  if (!m.measurable) {
    avisos.push(
      "No medible: la estructura no permite calcular dureza (sin duraciones/zona objetivo, o mezcla de unidades).",
    );
  } else if (!m.densityReliable) {
    avisos.push(
      "Densidad poco fiable (trabajo en metros con descansos en tiempo): la dureza se apoya solo en la continuidad.",
    );
  }

  return {
    estructura,
    estado_parseo: estado,
    resto_sin_parsear: resto,
    medible: m.measurable,
    unidad: m.unit,
    dureza: m.measurable ? m.hardness : null,
    densidad: m.measurable ? m.density : null,
    continuidad: m.measurable ? m.continuity : null,
    densidad_fiable: m.densityReliable,
    piezas: m.pieces,
    tramo_mas_largo: m.longestBoutSeconds,
    volumen_en_zona: m.zoneSeconds,
    volumen_recuperacion: m.recoverySeconds,
    carga: {
      distancia_m: carga.total_distance_m,
      duracion_s: carga.total_duration_s,
      repeticiones: carga.total_reps,
    },
    avisos,
  };
}

/* -------------------------------------------------------------------------- */
/* find_or_generate_rung                                                      */
/* -------------------------------------------------------------------------- */

export interface FindRungParams {
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  nivel: number;
  dureza_objetivo: number;
  tolerancia?: number | null;
  /** 'igual' (default) mantiene el volumen de los hermanos; 'objetivo' apunta a `volumen_valor`. */
  volumen_modo?: "igual" | "objetivo" | null;
  /** Requerido con volumen_modo='objetivo'. En la unidad dominante de la celda (s o m). */
  volumen_valor?: number | null;
}

export interface FindRungResult {
  origen: "catalogo" | "generado";
  /** Solo con origen='catalogo': el workout reutilizado, listo para propose_assignment. */
  workout_id: number | null;
  texto: string;
  estructura: WorkoutStructure;
  dureza: number;
  desviacion: number;
  volumen_en_zona: number;
  unidad: "s" | "m" | null;
  /** SIEMPRE presente y SIEMPRE cierto: nada de esto está en la BD. */
  estado: string;
  avisos: string[];
}

/**
 * Busca un peldaño con la dureza pedida en el catálogo real y, si no hay
 * ninguno dentro de tolerancia, GENERA uno con el LLM respetando la mecánica
 * de los hermanos y la ley dura de la doctrina.
 *
 * Cero escrituras: `findOrGenerateRung` devuelve una PROPUESTA y este servidor
 * la reenvía tal cual. Cuando el origen es 'generado' NO existe `workout_id`
 * todavía, así que para colocarlo en el calendario hay que pasar por
 * `propose_assignment` con `descripcion_libre` — que también crea una
 * propuesta pending, nunca una asignación.
 */
export async function findRung(
  supabase: McpSupabase,
  params: FindRungParams,
): Promise<FindRungResult | McpToolError> {
  if (params.dureza_objetivo < 0 || params.dureza_objetivo > 1) {
    return toolError("entrada_invalida", "dureza_objetivo debe estar entre 0 y 1.");
  }
  if (params.nivel < 1 || params.nivel > 10) {
    return toolError("entrada_invalida", "nivel debe estar entre 1 y 10 (N1..N10).");
  }
  const modo = params.volumen_modo ?? "igual";
  if (modo === "objetivo" && !(params.volumen_valor && params.volumen_valor > 0)) {
    return toolError(
      "entrada_invalida",
      "volumen_modo='objetivo' exige volumen_valor > 0.",
      "El valor va en la unidad dominante de la celda: segundos en bici/carrera por tiempo, metros en natación.",
    );
  }

  const args: FindOrGenerateRungParams = {
    discipline_code: params.disciplina,
    zone_code: params.zona,
    objective_code: params.objetivo,
    level_n: params.nivel,
    durezaObjetivo: params.dureza_objetivo,
    tolerancia: params.tolerancia ?? DEFAULT_HARDNESS_TOLERANCE,
    volumen:
      modo === "objetivo"
        ? { modo: "objetivo", valor: params.volumen_valor! }
        : { modo: "igual" },
  };

  let proposal: RungProposal;
  try {
    proposal = await withTimeout(
      findOrGenerateRung(supabase, args),
      GENERATE_TIMEOUT_MS,
      "find_or_generate_rung",
    );
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : "error desconocido";
    // La celda inexistente es el error de USO más probable: se distingue del
    // fallo del generador para que el modelo sepa que debe corregir la
    // coordenada en vez de reintentar lo mismo.
    if (mensaje.includes("no existe la celda")) {
      return toolError(
        "no_encontrado",
        mensaje,
        "Comprueba la coordenada con search_catalog (disciplina/zona/objetivo/nivel).",
      );
    }
    return toolError("error_generacion", mensaje);
  }

  const m = measureHardness(proposal.structure, { targetZone: params.zona });

  return {
    origen: proposal.origen,
    workout_id: proposal.workoutId ?? null,
    texto: proposal.texto,
    estructura: proposal.structure,
    dureza: proposal.metrics.hardness,
    desviacion: proposal.desviacion,
    volumen_en_zona: proposal.metrics.zoneSeconds,
    unidad: m.unit,
    estado:
      proposal.origen === "catalogo"
        ? "Peldaño existente del catálogo. Puedes proponerlo por workout_id."
        : "GENERADO, pendiente de validación del coach. No está en la base de datos: para colocarlo, propose_assignment con descripcion_libre.",
    avisos: proposal.avisos,
  };
}
