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

import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";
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
    discipline_id: number;
    level_id: number;
    disciplines: Embed<{ code: string }>;
    zones: Embed<{ code: string }>;
    objectives: Embed<{ code: string; name: string }>;
    athlete_levels: Embed<{ n: number }>;
  }>;
}

/**
 * Ritmo de la zona (s/100 m) para el nivel de la celda, o `null` con el motivo
 * en el log. Solo natación: el piso de descanso es de natación, y sin piso el
 * ritmo no comprueba nada.
 *
 * Es la pieza que convierte una SALIDA (`c/2'` = tiempo de ciclo) en descanso
 * real comparable con el piso. Se deriva con la misma cadena que ya usó el
 * arreglo de la familia Z3: umbral del nivel (`level_thresholds`) + banda de la
 * zona (`zone_definitions`) → `zonePaceSecondsPer100` (punto medio de la banda).
 * Si cualquiera de las dos consultas falla o falta el dato, se devuelve `null`
 * — y `construirMatrizCelda` avisa de que las salidas quedan SIN comprobar, que
 * no es lo mismo que aprobadas.
 */
async function ritmoDeZonaParaCelda(
  supabase: Awaited<ReturnType<typeof createClient>>,
  bloque: { discipline_id: number; level_id: number },
  disciplina: DisciplineCode,
  zona: string,
  nivel: number,
): Promise<{ valor: number; procedencia: string } | null> {
  if (disciplina !== "natacion") return null;

  const [umbral, banda] = await Promise.all([
    supabase
      .from("level_thresholds")
      .select("z4_pace_seconds")
      .eq("discipline_id", bloque.discipline_id)
      .eq("level_id", bloque.level_id)
      .maybeSingle(),
    supabase
      .from("zone_definitions")
      .select("pct_low, pct_high")
      .eq("discipline_id", bloque.discipline_id)
      .eq("zone_code", zona)
      .maybeSingle(),
  ]);

  if (umbral.error) {
    console.error("[proponerMatrizCelda] fallo leyendo level_thresholds:", umbral.error);
    return null;
  }
  if (banda.error) {
    console.error("[proponerMatrizCelda] fallo leyendo zone_definitions:", banda.error);
    return null;
  }

  const valor = zonePaceSecondsPer100({
    thresholdPaceSeconds: umbral.data?.z4_pace_seconds ?? null,
    pctLow: banda.data?.pct_low ?? null,
    pctHigh: banda.data?.pct_high ?? null,
  });
  if (valor === null) return null;

  return {
    valor,
    procedencia:
      `ritmo medio de ${zona} para N${nivel}: umbral del nivel (level_thresholds.z4_pace_seconds = ` +
      `${umbral.data?.z4_pace_seconds}s/100m) por la banda de la zona (zone_definitions ${banda.data?.pct_low}–` +
      `${banda.data?.pct_high}), punto medio — la misma cadena que reconstruyó la familia Z3`,
  };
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
        "workout_blocks!inner(id, owner_user_id, discipline_id, level_id, disciplines(code), zones(code), objectives(code, name), athlete_levels(n))",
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

  // El ritmo de la zona, para que el piso de descanso pueda mirar las SALIDAS
  // (`c/…`) de la semilla. Sin él la matriz sale igual, pero con el aviso de
  // que las salidas quedaron sin comprobar.
  const ritmoZona = bloque
    ? await ritmoDeZonaParaCelda(supabase, bloque, disciplina, zona, nivel)
    : null;

  const matriz = construirMatrizCelda({
    disciplina,
    zona,
    nivel,
    semilla,
    peldanos: conSemilla,
    columnas: columnas ?? COLUMNAS_POR_DEFECTO,
    ritmoZona,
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
