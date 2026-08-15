"use server";

/**
 * VER la matriz de una celda. **Solo lee.**
 *
 * Es el eslabón que faltaba: `lib/workouts/cell-matrix.ts` y
 * `lib/workouts/composition.ts` llevaban desde que se escribieron sin un solo
 * llamante fuera de `scripts/eval/` — un motor que nadie llama, el fallo que
 * este proyecto repite. Esta acción los pone al alcance de la interfaz.
 *
 * Deliberadamente NO escribe nada: ni en `workouts`, ni en `workout_blocks`, ni
 * en ningún sitio. Guardar una casilla es otra decisión del entrenador y tiene
 * su propio estado de revisión (`machine_generated` hasta que él la mire); ese
 * camino ya existe (`catalog-cell-actions.ts`, `save-block-actions.ts`) y no se
 * toca desde aquí.
 *
 * La acción es FINA: valida, lee, y delega toda la aritmética en
 * `lib/library/matriz-celda.ts` (puro y con test). Ver `docs/ESTRUCTURA.md`.
 */

import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  COLUMNAS_POR_DEFECTO,
  construirMatrizCelda,
  type MatrizCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import type { DisciplineCode } from "@/lib/workouts/parser";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/** La coordenada del catálogo a la que pertenece el entreno semilla. */
export interface CoordenadaDeCelda {
  blockId: number;
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  objetivoNombre: string;
  nivel: number;
}

export interface MatrizDeCeldaVista {
  coordenada: CoordenadaDeCelda;
  /** Cuántos peldaños tiene la espina de la celda. */
  peldanos: number;
  matriz: MatrizCelda;
}

const entradaSchema = z.object({
  /** `workouts.id` del peldaño del que se parte. */
  workout_id: z.number().int().positive(),
  /** Columnas de volumen ADEMÁS de la base. */
  columnas: z.number().int().min(0).max(5).optional(),
});

export type ProponerMatrizCeldaInput = z.input<typeof entradaSchema>;

/** PostgREST devuelve las relaciones embebidas como objeto o como array. */
type Embed<T> = T | T[] | null | undefined;

function pick<T>(e: Embed<T>): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

interface FilaSemilla {
  id: number;
  description: string | null;
  structure: unknown;
  block_id: number;
  workout_blocks: Embed<{
    id: number;
    owner_user_id: string | null;
    disciplines: Embed<{ code: string }>;
    zones: Embed<{ code: string }>;
    objectives: Embed<{ code: string; name: string }>;
    athlete_levels: Embed<{ n: number }>;
  }>;
}

function esDisciplina(code: string | null | undefined): DisciplineCode | null {
  return code === "natacion" || code === "ciclismo" || code === "carrera" ? code : null;
}

/**
 * La matriz de la celda a la que pertenece `workout_id`, partiendo de ESE
 * entreno como columna base.
 *
 * La coordenada NO se recibe del cliente: se resuelve aquí contra la base, con
 * la sesión del entrenador. Así una pantalla no puede pedir la matriz de una
 * celda que no es la suya ni equivocarse de nivel.
 *
 * Los errores se distinguen: «la consulta falló» nunca se sirve como «no hay
 * datos». Es el patrón que ya costó doce pantallas mudas en este repositorio.
 */
export async function proponerMatrizCelda(
  input: ProponerMatrizCeldaInput,
): Promise<ActionResult<MatrizDeCeldaVista>> {
  const user = await requireUser();

  const parsed = entradaSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { workout_id, columnas } = parsed.data;

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("workouts")
    .select(
      [
        "id",
        "description",
        "structure",
        "block_id",
        "workout_blocks!inner(id, owner_user_id, disciplines(code), zones(code), objectives(code, name), athlete_levels(n))",
      ].join(", "),
    )
    .eq("id", workout_id)
    .maybeSingle();

  if (error) {
    console.error("[proponerMatrizCelda] fallo leyendo el peldaño:", error);
    return { ok: false, error: "No se pudo leer el entreno. La consulta falló." };
  }
  if (!data) {
    return { ok: false, error: `No existe (o no es visible) el entreno ${workout_id}.` };
  }

  const fila = data as unknown as FilaSemilla;
  const bloque = pick(fila.workout_blocks);
  // Mismo criterio de visibilidad que la hoja del catálogo: canónicos
  // (owner null) + los del propio entrenador. La RLS ya lo filtra; esto lo
  // hace explícito para que un cambio de policy no abra la puerta en silencio.
  if (bloque && bloque.owner_user_id !== null && bloque.owner_user_id !== user.id) {
    return { ok: false, error: "Ese entreno no es tuyo." };
  }

  const disciplina = esDisciplina(pick(bloque?.disciplines)?.code);
  const zona = pick(bloque?.zones)?.code ?? null;
  const objetivo = pick(bloque?.objectives);
  const nivel = pick(bloque?.athlete_levels)?.n ?? null;

  if (!disciplina || !zona || !objetivo || nivel === null) {
    return {
      ok: false,
      error: "El bloque de ese entreno no tiene coordenada completa (disciplina/zona/objetivo/nivel).",
    };
  }

  // La ESPINA de la celda: los peldaños con `variation_index`. Las alternativas
  // colgadas (índice NULL) no son peldaños y no deben entrar en el vocabulario.
  const { data: filas, error: errorPeldanos } = await supabase
    .from("workouts")
    .select("id, description, structure, variation_index")
    .eq("block_id", fila.block_id)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true });

  if (errorPeldanos) {
    console.error("[proponerMatrizCelda] fallo leyendo los peldaños:", errorPeldanos);
    return { ok: false, error: "No se pudieron leer los peldaños de la celda. La consulta falló." };
  }

  const peldanos: PeldanoDeCelda[] = (filas ?? []).map((f) => ({
    id: f.id,
    texto: (f.description ?? "").trim(),
    structure: f.structure,
  }));

  const semilla: PeldanoDeCelda = {
    id: fila.id,
    texto: (fila.description ?? "").trim(),
    structure: fila.structure,
  };
  // La semilla puede no estar en la espina (una alternativa colgada, p.ej.):
  // se añade para que su propio vocabulario cuente.
  const conSemilla = peldanos.some((p) => p.id === semilla.id)
    ? peldanos
    : [semilla, ...peldanos];

  const matriz = construirMatrizCelda({
    disciplina,
    zona,
    nivel,
    semilla,
    peldanos: conSemilla,
    columnas: columnas ?? COLUMNAS_POR_DEFECTO,
  });

  return {
    ok: true,
    data: {
      coordenada: {
        blockId: fila.block_id,
        disciplina,
        zona,
        objetivo: objetivo.code,
        objetivoNombre: objetivo.name,
        nivel,
      },
      peldanos: peldanos.length,
      matriz,
    },
  };
}
