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
  metricaDeLaEstructura,
  type MetricaDeZona,
} from "@/lib/library/casilla-a-estructura";
import {
  COLUMNAS_POR_DEFECTO,
  construirMatrizCelda,
  unidadDeCelda,
  type MatrizCelda,
  type PeldanoDeCelda,
  type ValorConProcedencia,
} from "@/lib/library/matriz-celda";
import { NIVELES } from "@/lib/workouts/cell-matrix";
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
  /**
   * LA MÉTRICA DE LA ZONA, OBSERVADA EN LA SEMILLA. `undefined` = no la trae.
   *
   * No va en `CoordenadaDeCelda` a propósito: la coordenada del catálogo son
   * cuatro ejes (disciplina · zona · objetivo · nivel) y la métrica no es un
   * quinto. Es una OBSERVACIÓN sobre el entreno del que parte la rejilla, y
   * meterla ahí haría pasar por coordenada algo que no lo es.
   *
   * Para qué sirve: en ciclismo una zona a secas es ambigua (pulso o RPE) y por
   * eso al copiar sale `Z4` pelado, sin %. Solo con `metric: "power"` sale
   * `PZ4 (94-105% FTP)`, que es lo que él escribe de verdad — los diez peldaños
   * del bloque 21 son todos `PZ4`. La métrica NO se deduce de la disciplina
   * («toda zona de bici es FTP» fue el bug que motivó el prefijo `P`): se lee de
   * la estructura que el parser ya dejó resuelta en la semilla, y si no está,
   * no se pone ninguna.
   */
  metrica?: MetricaDeZona;
}

const entradaSchema = z.object({
  /** `workouts.id` del peldaño del que se parte. */
  workout_id: z.number().int().positive(),
  /**
   * Columnas de volumen ADEMÁS de la base.
   *
   * El `.max(5)` que había aquí era un tope inventado, y él lo desmintió dos
   * veces seguidas: *«puede haber más columnas, no hay mínimo»* … *«ni máximo»*.
   * El motor nunca lo tuvo —probado: `columnas: 20` produce 21 columnas—; lo
   * único que frena el eje es el techo del nivel, que sí es doctrina suya.
   *
   * El 64 de aquí NO es doctrina y no debe leerse como tal: es un seguro contra
   * una entrada absurda desde el cliente (`columnas: 100000` construiría la
   * rejilla entera en memoria). Si algún día pide más, se sube y ya está.
   */
  columnas: z.number().int().min(0).max(64).optional(),
  /**
   * DOSIS QUE ÉL ACABA DE PEDIR, además de las del eje.
   *
   * Es lo que deja VER una columna nueva antes de escribirla: la rejilla se
   * recalcula entera con esa dosis dentro y devuelve sus casillas como las de
   * cualquier otra columna. Sigue sin escribir nada — mirar una columna que
   * todavía no existe no la crea.
   *
   * El tope de 4 no es doctrina: es el mismo seguro que el de `columnas`. Hoy
   * la pantalla manda una.
   */
  dosis_extra: z.array(z.number().positive()).max(4).optional(),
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
    zone_id: number;
    objective_id: number;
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
 * EL TECHO DEL EJE DE VOLUMEN: el volumen en zona de **la misma celda en el
 * nivel siguiente**.
 *
 * Doctrina suya, dicha dos veces: «genera una rejilla sabiendo volúmenes
 * máximos y tiempos máximos que puede estar cada nivel» y «el nivel fija el
 * volumen absoluto y el techo, no la tasa». El número no se inventa ni se
 * calcula: ya está en su catálogo. Medido el 2026-08-16 sobre carrera·Z3·
 * desarrollo_activar, que tiene la columna de niveles entera y poblada:
 *
 *   N1 7.000 · N2 8.000 · N3 9.000 · N4 11.000 · N5 13.000 · N6 15.000 ·
 *   N7 17.000 · N8 19.000 · N9 21.000 m
 *
 * El techo del N5 son los 15.000 del N6: subir más no es progresar dentro del
 * nivel, es haberse cambiado de nivel.
 *
 * Devuelve SIEMPRE un valor con procedencia, nunca `null` a secas: cuando no hay
 * techo, lo que viaja es el MOTIVO (no hay N+1, es N10, la columna está sin
 * poblar, la consulta falló). «Sin comprobar» no es «sin techo».
 */
async function techoDeNivelSiguiente(
  supabase: Awaited<ReturnType<typeof createClient>>,
  bloque: { discipline_id: number; zone_id: number; objective_id: number },
  nivel: number,
  unidad: "m" | "s" | null,
): Promise<ValorConProcedencia<number | null>> {
  if (unidad === null) {
    return {
      valor: null,
      procedencia:
        "no se ha podido medir la unidad de la celda, así que no se sabe si el techo del vecino está en metros " +
        "o en segundos. No se elige uno al azar",
    };
  }
  if (nivel >= NIVELES) {
    return {
      valor: null,
      procedencia:
        `N${NIVELES} es el nivel más alto del catálogo (\`athlete_levels\` tiene ${NIVELES} filas): no hay celda ` +
        `de N${NIVELES + 1} de la que sacar el techo, y no hay otra fuente medida para éste`,
    };
  }

  const { data, error } = await supabase
    .from("workout_blocks")
    .select("id, zone_volume_meters, zone_volume_seconds, athlete_levels!inner(n)")
    .eq("discipline_id", bloque.discipline_id)
    .eq("zone_id", bloque.zone_id)
    .eq("objective_id", bloque.objective_id)
    .eq("athlete_levels.n", nivel + 1)
    .limit(1);

  if (error) {
    console.error("[proponerMatrizCelda] fallo leyendo la celda del nivel siguiente:", error);
    return {
      valor: null,
      procedencia: `la consulta de la celda de N${nivel + 1} FALLÓ, así que no hay techo — que no es lo mismo que ` +
        `no tenerlo`,
    };
  }

  const vecino = (data ?? [])[0];
  if (!vecino) {
    return {
      valor: null,
      procedencia: `no existe (o no es visible) la misma celda en N${nivel + 1}: esta columna de niveles no llega ` +
        `hasta ahí, así que no hay techo medido`,
    };
  }

  const columna = unidad === "m" ? "zone_volume_meters" : "zone_volume_seconds";
  const valor = unidad === "m" ? vecino.zone_volume_meters : vecino.zone_volume_seconds;
  if (valor === null || valor <= 0) {
    return {
      valor: null,
      procedencia: `la celda de N${nivel + 1} existe (workout_blocks ${vecino.id}) pero tiene ` +
        `\`${columna}\` sin poblar: no hay techo medido y no se inventa`,
    };
  }

  return {
    valor,
    procedencia: `volumen en zona de ESTA MISMA celda en N${nivel + 1} (workout_blocks ${vecino.id}, ` +
      `\`${columna}\` = ${valor} ${unidad}). Su doctrina: el nivel fija el volumen absoluto y el techo`,
  };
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
  const { workout_id, columnas, dosis_extra } = parsed.data;

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("workouts")
    .select(
      [
        "id",
        "description",
        "structure",
        "block_id",
        "workout_blocks!inner(id, owner_user_id, discipline_id, zone_id, objective_id, level_id, disciplines(code), zones(code), objectives(code, name), athlete_levels(n))",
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
    // El índice ya venía en el SELECT y se tiraba. Con él, cada casilla tuya de
    // la rejilla enlaza con SU peldaño (`#peldano-3`) en vez de enseñar el
    // número interno del entreno. No se deduce de la posición en el array: los
    // `variation_index` pueden tener huecos y un ancla inventada apunta al
    // peldaño equivocado sin decirlo.
    indice: f.variation_index,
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
  //
  // Y el TECHO del eje de volumen: el volumen de esta misma celda en el nivel
  // siguiente. La unidad sale de `unidadDeCelda` (misma regla que usará la
  // matriz) porque el bloque vecino puede tener las dos columnas pobladas y
  // elegir la que no es recortaría el eje sin decir nada.
  const [ritmoZona, techoVolumen] = await Promise.all([
    bloque ? ritmoDeZonaParaCelda(supabase, bloque, disciplina, zona, nivel) : Promise.resolve(null),
    bloque
      ? techoDeNivelSiguiente(supabase, bloque, nivel, unidadDeCelda(semilla, disciplina, zona))
      : Promise.resolve(null),
  ]);

  const matriz = construirMatrizCelda({
    disciplina,
    zona,
    nivel,
    semilla,
    peldanos: conSemilla,
    columnas: columnas ?? COLUMNAS_POR_DEFECTO,
    ritmoZona,
    techoVolumen,
    dosisExtra: dosis_extra,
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
      // La estructura de la semilla ya se ha leído arriba para construir la
      // matriz: la métrica sale de ahí sin una consulta más. Ver el campo.
      metrica: metricaDeLaEstructura(fila.structure),
    },
  };
}
