"use server";

/**
 * CRECER LA REJILLA: proponer una columna nueva o una fila entera, y escribirla.
 *
 * ── Por qué en un fichero aparte de `cell-matrix-actions.ts` ────────────────
 * Porque aquélla dice de sí misma, en su primera línea, «**Solo lee**… no
 * escribe nada: ni en `workouts`, ni en `workout_blocks`, ni en ningún sitio»,
 * y esa promesa es lo que hace que se pueda llamar sin miedo desde cualquier
 * pantalla. Meterle aquí un `insert` la rompería en silencio. La lectura sigue
 * allí y aquí vive lo que escribe, con su nombre en el fichero.
 *
 * ── TRES PASOS, Y LOS DOS PRIMEROS NO ESCRIBEN NADA ────────────────────────
 * Su regla: *«se propone y él confirma»*.
 *   1. `planDeCrecimiento` — QUÉ casillas se van a pedir y cuáles no, con su
 *      motivo. No llama al modelo y no toca el catálogo: es la cuenta que hay
 *      que poder enseñar ANTES de gastar un token, para que el cartel diga
 *      cuántas casillas se escriben y él pueda cerrar sin haber gastado nada.
 *   2. `proponerCrecimiento` — llama al motor generador, verifica lo que
 *      devuelve y sigue sin tocar el catálogo. Se puede mirar y cerrar.
 *   3. `escribirCrecimiento` — escribe los textos que él acaba de ver, después
 *      de volver a verificarlos aquí: el cliente propone, nunca decide.
 *
 * ── QUÉ MOTOR, Y POR QUÉ NO UNO NUEVO ──────────────────────────────────────
 * `lib/ai/cell-matrix-generator.ts`, que estaba escrito, medido y con test
 * desde el 2026-08-14 **sin un solo llamante fuera de `scripts/eval/`**. Es
 * exactamente el caso de «motor construido y sin enchufar» que este proyecto
 * repite, y este fichero es el enchufe:
 *   · `generateCellMatrix` escribe el RECUPERO de las casillas uniformes (la
 *     forma va dada y él no puede cambiarla);
 *   · `generateCompositionRecoveries` hace lo propio con las de dos tamaños;
 *   · `verifyCell` / `verifyCompositionMatrix` comprueban cada casilla contra
 *     su columna (volumen), su fila (continuidad), el piso de descanso de la
 *     zona y la notación — y `marcarCasillasRepetidas`, que dos casillas no
 *     salgan iguales.
 * Lo que no pase la verificación NO se escribe, y se dice cuál y por qué.
 */

import { z } from "zod";

import {
  generateCellMatrix,
  generateCompositionRecoveries,
  marcarCasillasRepetidas,
  verifyCell,
  verifyCompositionText,
  type CompositionCellRequest,
} from "@/lib/ai/cell-matrix-generator";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  PROCEDENCIA_TOPE_ESPINA,
  TOPE_ESPINA,
  casillasDeColumna,
  casillasDeFila,
  dosisDeColumnaNueva,
  plazasLibres,
  type CasillaParaEscribir,
  type CasillaQueNoEntra,
} from "@/lib/library/crecer-rejilla";
import { insertarPeldanos } from "@/lib/library/insertar-peldanos";
import type { MatrizCeldaOk } from "@/lib/library/matriz-celda";
import {
  esCompuesta,
  notacionDeVolumen,
  type CellMatrixSkeleton,
  type DosisVecina,
  type MatrixCell,
  type MatrixRow,
} from "@/lib/workouts/cell-matrix";
import { proponerMatrizCelda, type CoordenadaDeCelda } from "@/app/(app)/library/cell-matrix-actions";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

/* ========================================================================== */
/* Entrada                                                                     */
/* ========================================================================== */

const modoSchema = z.discriminatedUnion("modo", [
  z.object({
    modo: z.literal("columna"),
    /** Hacia dónde crece el eje. */
    sentido: z.enum(["arriba", "abajo"]),
  }),
  z.object({
    modo: z.literal("fila"),
    /** La fila que se progresa, 1-indexada como se lee en pantalla. */
    fila: z.number().int().positive(),
  }),
]);

const proponerSchema = z
  .object({
    workout_id: z.number().int().positive(),
    /**
     * SOLO ESTAS CASILLAS del crecimiento. Ausente = todas las que salgan.
     *
     * Existe porque la espina tiene tope y a veces no caben todas: en sus
     * celdas de 9 peldaños queda UN sitio, y una fila con tres casillas vacías
     * no se puede escribir entera. Sin esto, el cartel diría «se van a pedir 3»
     * y el botón de generar fallaría después — un botón que ya se sabe que no
     * funciona. Con esto, él elige cuál de las tres.
     *
     * NO amplía nada: se INTERSECA con lo que la rejilla propone, resuelto
     * contra la base. Una pantalla no puede pedir que se escriba donde la
     * rejilla no propone.
     */
    solo: z
      .array(z.object({ fila: z.number().int().positive(), col: z.number().int().positive() }))
      .max(64)
      .optional(),
  })
  .and(modoSchema);

export type ProponerCrecimientoInput = z.input<typeof proponerSchema>;

const escribirSchema = z
  .object({
    workout_id: z.number().int().positive(),
    casillas: z
      .array(
        z.object({
          fila: z.number().int().positive(),
          col: z.number().int().positive(),
          texto: z.string().trim().min(1).max(400),
        }),
      )
      .min(1, "No hay casillas que escribir")
      .max(TOPE_ESPINA),
  })
  .and(modoSchema);

export type EscribirCrecimientoInput = z.input<typeof escribirSchema>;

/* ========================================================================== */
/* Salida                                                                      */
/* ========================================================================== */

/** Una casilla ya escrita por el motor y verificada. */
export interface CasillaPropuesta {
  fila: number;
  col: number;
  /** Volumen de su columna, en la unidad de la celda. */
  volumen: number;
  /** La forma que se pidió, en su notación (sin recupero). */
  forma: string;
  /** Lo que ha escrito el motor, con el recupero. */
  texto: string;
  /**
   * Lo INNEGOCIABLE que ha fallado: volumen (columna), continuidad (fila), piso
   * de descanso, notación, o casilla repetida. Con una sola de éstas la casilla
   * NO se escribe.
   */
  violaciones: string[];
  /**
   * Ni fallo ni forma distinta: información sobre un PARÁMETRO (hoy, el piso de
   * descanso cuando su propio entreno también lo incumple). No la rechaza.
   */
  avisos: string[];
}

export interface CrecimientoPropuesto {
  coordenada: CoordenadaDeCelda;
  /** Qué se ha pedido, ya redactado para el cartel. Ver `tituloDelCrecimiento`. */
  titulo: string;
  /** La unidad de la celda, para escribir las dosis como las escribe él. */
  unidad: "m" | "s";
  /** Las casillas propuestas, en orden de fila y columna. */
  casillas: CasillaPropuesta[];
  /** Las que ni se han pedido al motor, con por qué. */
  fuera: CasillaQueNoEntra[];
  /** Peldaños que hoy tiene la celda, y cuántos sitios quedan de los diez. */
  peldanosActuales: number;
  plazasLibres: number;
  /** De dónde sale ese tope. Se enseña para que él pueda contradecirlo. */
  procedenciaDelTope: string;
  /** Lo que el motor no supo escribir: se dice, no se calla. */
  faltantes: number;
  /** Una o dos frases del motor sobre el criterio de recupero. */
  rationale: string;
}

/** Una casilla que se va a PEDIR: dónde va y qué forma tendrá. Sin texto todavía. */
export interface CasillaDelPlan {
  fila: number;
  col: number;
  volumen: number;
  /** `4x50Z7`, `6x8'Z4` — la forma, sin el recupero, que es lo que pone el motor. */
  notacion: string;
}

/**
 * LA CUENTA, ANTES DE GASTAR UN TOKEN.
 *
 * Es lo que el cartel necesita para decir la verdad ANTES de que pase nada:
 * cuántas casillas se van a pedir, cuáles no entran y por qué, cuántos sitios
 * quedan en la espina. Ninguna de esas cifras se puede calcular en el cliente
 * —para la columna hace falta rehacer la rejilla con la dosis nueva dentro— y
 * enseñarlas después de generar sería enseñárselas después de haber pagado.
 */
export interface PlanDeCrecimiento {
  coordenada: CoordenadaDeCelda;
  titulo: string;
  unidad: "m" | "s";
  casillas: CasillaDelPlan[];
  fuera: CasillaQueNoEntra[];
  peldanosActuales: number;
  plazasLibres: number;
  procedenciaDelTope: string;
  /**
   * Lo que hay que decir de la dosis nueva: hoy, cuando el escalón conseguido
   * no es el que pedía el nivel porque manda la alineación de filas. Vacío en
   * el modo fila, que no estrena dosis.
   */
  avisosDeLaDosis: string[];
}

export interface CrecimientoEscrito {
  escritas: number;
  /** Los peldaños nuevos, con su índice: es lo que hay que borrar para deshacer. */
  peldanos: Array<{ workout_id: number; variation_index: number; texto: string }>;
  /** Las que llegaron y NO se han escrito porque no pasaron la verificación aquí. */
  rechazadas: Array<{ fila: number; col: number; texto: string; violaciones: string[] }>;
}

/* ========================================================================== */
/* Lo común: leer la celda y decidir qué casillas componen el crecimiento      */
/* ========================================================================== */

type Peticion = z.output<typeof modoSchema>;

/**
 * QUÉ CRECIMIENTO SE PIDE, sin lo demás. Separar el modo del resto de la
 * entrada evita que un campo nuevo del esquema (hoy `solo`) se cuele en la
 * petición sin que nadie lo decida.
 */
function soloElModo(datos: z.output<typeof proponerSchema>): Peticion {
  return datos.modo === "fila"
    ? { modo: "fila", fila: datos.fila }
    : { modo: "columna", sentido: datos.sentido };
}

interface Contexto {
  coordenada: CoordenadaDeCelda;
  matriz: MatrizCeldaOk;
  peldanosActuales: number;
  casillas: CasillaParaEscribir[];
  fuera: CasillaQueNoEntra[];
  titulo: string;
  /** Solo en el modo columna: la dosis que se ha metido en el eje. */
  dosis: DosisVecina | null;
}

/**
 * QUÉ CASILLAS COMPONEN EL CRECIMIENTO — la misma cuenta para proponer y para
 * escribir.
 *
 * Se resuelve SIEMPRE contra la base, nunca contra lo que mande el cliente: una
 * pantalla no puede pedir que se escriba en una casilla que la rejilla no
 * propone. Es el mismo criterio con el que `proponerMatrizCelda` se niega a
 * recibir la coordenada de la celda desde fuera.
 */
async function resolverCrecimiento(
  workout_id: number,
  peticion: Peticion,
): Promise<ActionResult<Contexto>> {
  // Para una COLUMNA hay que saber primero qué dosis sería, y para eso hace
  // falta la rejilla tal como está. Se lee dos veces a propósito: la segunda
  // con la dosis nueva dentro, para que las casillas las calcule la misma
  // tubería que pinta el resto de la rejilla.
  const primera = await proponerMatrizCelda({ workout_id });
  if (!primera.ok) return { ok: false, error: primera.error };
  if (!primera.data.matriz.medible) {
    return { ok: false, error: primera.data.matriz.motivo };
  }

  // ── EL TOPE DE LA ESPINA, ANTES QUE NADA ──────────────────────────────────
  // Sin sitio en la espina no hay crecimiento posible, venga por donde venga la
  // petición: ni se busca dosis, ni se rehace la rejilla, ni se llama al motor.
  // Y se comprueba AQUÍ y no en cada acción para que el «no» sea el MISMO en
  // los tres pasos: probándolo en vivo, una celda llena decía «no cabe otra
  // columna: el techo de N1…» hacia arriba y «ya tienes 10 peldaños» hacia
  // abajo. Dos motivos distintos para el mismo muro es un motivo mal elegido.
  if (plazasLibres(primera.data.peldanos) === 0) {
    return {
      ok: false,
      error:
        `Esta celda ya tiene sus ${primera.data.peldanos} peldaños y no cabe ninguno más. ` +
        `${PROCEDENCIA_TOPE_ESPINA}.`,
    };
  }

  const zona = primera.data.coordenada.zona;

  if (peticion.modo === "fila") {
    const matriz = primera.data.matriz;
    const fila = matriz.esqueleto.rows[peticion.fila - 1];
    if (!fila) {
      return { ok: false, error: `Esta celda no tiene fila ${peticion.fila}.` };
    }
    const { casillas, fuera } = casillasDeFila(matriz, zona, peticion.fila);
    return {
      ok: true,
      data: {
        coordenada: primera.data.coordenada,
        matriz,
        peldanosActuales: primera.data.peldanos,
        casillas,
        fuera,
        titulo: `Progresar la fila ${peticion.fila} a lo largo del eje de volumen`,
        dosis: null,
      },
    };
  }

  // ── COLUMNA ───────────────────────────────────────────────────────────────
  // La dosis se vuelve a derivar AQUÍ con `dosisDeColumnaNueva`, aunque el
  // cliente ya la calculó para pintar el botón: el cliente propone, el servidor
  // decide. Si el techo del nivel cambió entre medias, aquí se entera.
  const dosis = dosisDeColumnaNueva(primera.data.matriz, peticion.sentido);
  if (!dosis.cabe) {
    return { ok: false, error: `No cabe otra columna: ${dosis.motivo}.` };
  }

  const segunda = await proponerMatrizCelda({ workout_id, dosis_extra: [dosis.volume] });
  if (!segunda.ok) return { ok: false, error: segunda.error };
  if (!segunda.data.matriz.medible) {
    return { ok: false, error: segunda.data.matriz.motivo };
  }
  const matriz = segunda.data.matriz;
  const col = matriz.esqueleto.volumes.findIndex((v) => v === dosis.volume) + 1;
  if (col === 0) {
    // La dosis se pidió y la rejilla no la tiene: eso NO se sirve como «no hay
    // casillas». Es un desacuerdo entre dos partes de la misma tubería y hay
    // que verlo.
    return {
      ok: false,
      error:
        `La dosis de ${notacionDeVolumen(dosis.volume, matriz.semilla.unidad)} no ha entrado en la rejilla: ` +
        `queda a menos de la tolerancia de una columna que ya existe.`,
    };
  }

  const { casillas, fuera } = casillasDeColumna(matriz, zona, col);
  return {
    ok: true,
    data: {
      coordenada: segunda.data.coordenada,
      matriz,
      peldanosActuales: segunda.data.peldanos,
      casillas,
      fuera,
      titulo:
        `Otra dosis ${peticion.sentido === "arriba" ? "por encima" : "por debajo"}: ` +
        notacionDeVolumen(dosis.volume, matriz.semilla.unidad),
      dosis,
    },
  };
}

/**
 * LAS PARTES de una casilla, en el vocabulario del motor de composiciones.
 *
 * Una sola función para pedir y para verificar: si el `parts` con el que se
 * pide difiere del `parts` con el que se comprueba, la comprobación deja de
 * hablar de lo que se pidió — y eso no se ve en ninguna pantalla.
 */
function partesDeLaForma(forma: MatrixCell): CompositionCellRequest["parts"] {
  const primera = { reps: forma.reps, piece: forma.piece };
  return forma.segunda
    ? [primera, { reps: forma.segunda.reps, piece: forma.segunda.piece }]
    : [primera];
}

/**
 * LA PETICIÓN de una casilla de dos tamaños, tal como la entiende su motor.
 *
 * ── EL VOLUMEN ES EL DE LA CASILLA, NO EL DE LA COLUMNA ────────────────────
 * Y la diferencia no es de matiz. `verifyCompositionText` rechaza la casilla si
 * `comp.volume !== req.volume` — comparación EXACTA, sin banda—, mientras que
 * la casilla puede legítimamente desviarse del nominal de su columna hasta la
 * tolerancia con la que se pinta la rejilla (`MatrixCell.volumeDeviation`
 * existe precisamente para no ocultarlo). Pasando aquí el volumen de la columna,
 * toda casilla que no cayera clavada se rechazaba en el último paso con un
 * «volumen 400 ≠ 405 pedido» que no era culpa de nadie.
 *
 * Medido en vivo el 2026-08-21 en su ciclismo·Z7·N1 (bloque 215): la fila 1 a
 * 405 s propone `10x40"` = 400 s. Con el volumen de la columna, esa casilla —y
 * todas sus hermanas desviadas— no se habría podido escribir nunca.
 *
 * Se usa la MISMA función para pedir y para verificar: dos construcciones de la
 * misma petición es como una comprobación acaba hablando de algo distinto de lo
 * que se pidió, sin que se vea en ninguna pantalla.
 */
function peticionDeCompuesta(c: CasillaParaEscribir): CompositionCellRequest {
  return {
    row: c.fila,
    col: c.col,
    volume: c.forma.volume,
    parts: partesDeLaForma(c.forma),
    targetContinuity: c.rasgos.continuidad,
  };
}

/**
 * El ESQUELETO recortado que se le pasa al motor: solo las casillas de este
 * crecimiento.
 *
 * `generateCellMatrix` recorre `skeleton.rows[i].cells[j]` y se salta los
 * nulos, así que un esqueleto con las filas y las columnas justas es una
 * petición mínima y no una matriz entera. Las coordenadas que devuelve son las
 * de ESTE esqueleto (1..filas, 1..columnas), y `mapa` las traduce a las de la
 * rejilla de verdad.
 */
function esqueletoRecortado(casillas: readonly CasillaParaEscribir[]): {
  skeleton: CellMatrixSkeleton;
  mapa: Map<string, CasillaParaEscribir>;
} {
  const volumes = [...new Set(casillas.map((c) => c.volumen))].sort((a, b) => a - b);
  const filas = [...new Set(casillas.map((c) => c.fila))].sort((a, b) => a - b);
  const mapa = new Map<string, CasillaParaEscribir>();

  const rows: MatrixRow[] = filas.map((f, i) => {
    const deLaFila = casillas.filter((c) => c.fila === f);
    const cells: Array<MatrixCell | null> = volumes.map((v, j) => {
      const casilla = deLaFila.find((c) => c.volumen === v);
      if (!casilla) return null;
      mapa.set(`${i + 1}:${j + 1}`, casilla);
      return casilla.forma;
    });
    return {
      targetContinuity: deLaFila[0]!.rasgos.continuidad,
      rasgos: deLaFila[0]!.rasgos,
      cells,
    };
  });

  return { skeleton: { volumes, rows, avisos: [] }, mapa };
}

/* ========================================================================== */
/* 1. PLANEAR — ni modelo ni escritura: solo la cuenta                        */
/* ========================================================================== */

/**
 * QUÉ VA A PASAR SI SIGUE. Se llama al abrir el cartel y no gasta nada.
 *
 * Devuelve `ok: false` cuando el crecimiento NO se puede hacer —no cabe otra
 * columna, no quedan sitios en la espina—, con la frase entera. Un plan que
 * dijera «0 casillas» sin decir por qué es un dato parcial servido como si
 * fuera el dato, y aquí eso está prohibido.
 */
export async function planDeCrecimiento(
  input: ProponerCrecimientoInput,
): Promise<ActionResult<PlanDeCrecimiento>> {
  await requireUser();
  const parsed = proponerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  // `solo` no pinta nada en el plan: el plan enseña TODO lo que la rejilla
  // propone, y de ahí él elige. Filtrarlo aquí sería enseñarle su propia
  // selección como si fuera lo que hay.
  const { workout_id } = parsed.data;
  const peticion = soloElModo(parsed.data);

  const ctx = await resolverCrecimiento(workout_id, peticion);
  if (!ctx.ok) return ctx;
  const { coordenada, matriz, casillas, fuera, peldanosActuales, titulo, dosis } = ctx.data;

  // El tope de la espina ya lo ha filtrado `resolverCrecimiento`: aquí solo se
  // dice cuántos sitios quedan, que es lo que el cartel tiene que enseñar.
  const libres = plazasLibres(peldanosActuales);

  return {
    ok: true,
    data: {
      coordenada,
      titulo,
      unidad: matriz.semilla.unidad,
      casillas: casillas.map((c) => ({
        fila: c.fila,
        col: c.col,
        volumen: c.volumen,
        notacion: c.notacion,
      })),
      fuera,
      peldanosActuales,
      plazasLibres: libres,
      procedenciaDelTope: PROCEDENCIA_TOPE_ESPINA,
      avisosDeLaDosis: dosis?.avisos ?? [],
    },
  };
}

/* ========================================================================== */
/* 2. PROPONER — llama al motor y NO escribe nada                              */
/* ========================================================================== */

export async function proponerCrecimiento(
  input: ProponerCrecimientoInput,
): Promise<ActionResult<CrecimientoPropuesto>> {
  const user = await requireUser();
  const parsed = proponerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { workout_id, solo } = parsed.data;
  const peticion = soloElModo(parsed.data);

  const ctx = await resolverCrecimiento(workout_id, peticion);
  if (!ctx.ok) return ctx;
  const { coordenada, matriz, fuera, peldanosActuales, titulo } = ctx.data;

  // LA ELECCIÓN SE INTERSECA, no se cree. Lo que la rejilla propone lo decide
  // la base; `solo` únicamente puede QUITAR de esa lista.
  const elegidas = new Set((solo ?? []).map((c) => `${c.fila}:${c.col}`));
  const casillas =
    solo === undefined
      ? ctx.data.casillas
      : ctx.data.casillas.filter((c) => elegidas.has(`${c.fila}:${c.col}`));

  const libres = plazasLibres(peldanosActuales);
  if (casillas.length === 0) {
    return {
      ok: true,
      data: {
        coordenada,
        titulo,
        unidad: matriz.semilla.unidad,
        casillas: [],
        fuera,
        peldanosActuales,
        plazasLibres: libres,
        procedenciaDelTope: PROCEDENCIA_TOPE_ESPINA,
        faltantes: 0,
        rationale: "",
      },
    };
  }
  // EL TOPE, ANTES DE GASTAR UN TOKEN. Generar diez casillas para descubrir
  // después que no caben es pedirle al modelo un trabajo que ya se sabe que se
  // va a tirar.
  if (casillas.length > libres) {
    return {
      ok: false,
      error:
        `Hacen falta ${casillas.length} sitios y quedan ${libres}: esta celda ya tiene ${peldanosActuales} ` +
        `peldaños de ${TOPE_ESPINA}. ${PROCEDENCIA_TOPE_ESPINA}.`,
    };
  }

  const supabase = await createClient();
  // Sus textos de ESTA celda: el motor imita su criterio de recupero con ellos,
  // y el piso de descanso los usa para saber a quién señalar cuando el piso se
  // incumple (`pisoDesmentidoPorElEntrenador`).
  const referencias = matriz.peldanosUbicados
    .map((p) => p.texto.trim())
    .filter((t) => t.length > 0)
    .slice(0, 12);

  const uniformes = casillas.filter((c) => !esCompuesta(c.forma));
  const compuestas = casillas.filter((c) => esCompuesta(c.forma));
  const propuestas: CasillaPropuesta[] = [];
  const rationales: string[] = [];
  let faltantes = 0;

  try {
    if (uniformes.length > 0) {
      const { skeleton, mapa } = esqueletoRecortado(uniformes);
      const salida = await generateCellMatrix(
        supabase,
        {
          discipline_code: coordenada.disciplina,
          zone_code: coordenada.zona,
          objective_code: coordenada.objetivo,
          level_n: coordenada.nivel,
          skeleton,
          referencias,
        },
        { usageUserId: user.id, usageMetadata: { origen: "crecer_rejilla", block: coordenada.blockId } },
      );
      faltantes += salida.faltantes.length;
      if (salida.rationale) rationales.push(salida.rationale);
      for (const celda of salida.cells) {
        const destino = mapa.get(`${celda.row}:${celda.col}`);
        if (!destino) continue;
        propuestas.push({
          fila: destino.fila,
          col: destino.col,
          volumen: destino.volumen,
          forma: destino.notacion,
          texto: celda.text,
          violaciones: celda.violaciones,
          avisos: celda.avisos,
        });
      }
    }

    if (compuestas.length > 0) {
      // LAS DE DOS TAMAÑOS TIENEN SU PROPIO MOTOR. `generateCellMatrix` le
      // describe al modelo «N repeticiones de X» y de una casilla `5x50 + 2x25`
      // solo le contaría la primera mitad: la casilla saldría con la mitad del
      // volumen y `verifyCell` la rechazaría entera. Ese camino ya existe hecho
      // (`generateCompositionRecoveries`) y sabe pedir el recupero de CADA
      // parte.
      const peticionComp: CompositionCellRequest[] = compuestas.map((c) => peticionDeCompuesta(c));
      const salida = await generateCompositionRecoveries(
        supabase,
        {
          discipline_code: coordenada.disciplina,
          zone_code: coordenada.zona,
          objective_code: coordenada.objetivo,
          level_n: coordenada.nivel,
          semilla: matriz.semilla.texto,
          cells: peticionComp,
        },
        { usageUserId: user.id, usageMetadata: { origen: "crecer_rejilla", block: coordenada.blockId } },
      );
      faltantes += salida.faltantes;
      if (salida.rationale) rationales.push(salida.rationale);
      for (const celda of salida.cells) {
        const destino = compuestas.find((c) => c.fila === celda.row && c.col === celda.col);
        propuestas.push({
          fila: celda.row,
          col: celda.col,
          volumen: celda.volume,
          forma: destino?.notacion ?? "",
          texto: celda.text,
          violaciones: celda.violaciones,
          // Las DESVIACIONES de forma no rechazan (doctrina suya: la variedad se
          // informa, no se veta), así que viajan con los avisos y no con las
          // violaciones.
          avisos: [...celda.avisos, ...celda.desviaciones],
        });
      }
    }
  } catch (err) {
    console.error("[proponerCrecimiento] el motor ha fallado:", err);
    return { ok: false, error: "El generador no ha podido escribir estas casillas. Inténtalo otra vez." };
  }

  propuestas.sort((a, b) => a.fila - b.fila || a.col - b.col);

  return {
    ok: true,
    data: {
      coordenada,
      titulo,
      unidad: matriz.semilla.unidad,
      casillas: propuestas,
      fuera,
      peldanosActuales,
      plazasLibres: libres,
      procedenciaDelTope: PROCEDENCIA_TOPE_ESPINA,
      faltantes,
      rationale: rationales.join(" "),
    },
  };
}

/* ========================================================================== */
/* 3. ESCRIBIR — los textos que él acaba de ver, verificados otra vez aquí     */
/* ========================================================================== */

export async function escribirCrecimiento(
  input: EscribirCrecimientoInput,
): Promise<ActionResult<CrecimientoEscrito>> {
  await requireUser();
  const parsed = escribirSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { workout_id, casillas: recibidas, ...peticion } = parsed.data;

  const ctx = await resolverCrecimiento(workout_id, peticion as Peticion);
  if (!ctx.ok) return ctx;
  const { coordenada, matriz, casillas, peldanosActuales } = ctx.data;

  const libres = plazasLibres(peldanosActuales);
  if (recibidas.length > libres) {
    return {
      ok: false,
      error:
        `Hacen falta ${recibidas.length} sitios y quedan ${libres}: esta celda ya tiene ${peldanosActuales} ` +
        `peldaños de ${TOPE_ESPINA}. ${PROCEDENCIA_TOPE_ESPINA}.`,
    };
  }

  // ── SE VUELVE A VERIFICAR AQUÍ ────────────────────────────────────────────
  // El texto llega del cliente: puede venir de un `proponerCrecimiento` de hace
  // diez minutos, con la rejilla ya cambiada por otro guardado. Cada casilla se
  // comprueba contra la forma y la fila que la rejilla dice AHORA — la misma
  // función que usó el motor, no una comprobación paralela más floja.
  //
  // Y CADA UNA CON LA SUYA. Una casilla de dos tamaños la escribió
  // `generateCompositionRecoveries`, cuyo contrato permite APARTARSE de la forma
  // propuesta mientras el volumen y la fila se respeten («la variedad es el
  // objetivo», doctrina suya): eso viaja en `desviaciones` y no rechaza.
  // Verificarla con `verifyCell` —que exige la forma exacta— tiraría en el
  // último paso casillas que el motor dio por buenas y que él acaba de aprobar
  // en pantalla, sin que nada en el cartel lo hubiera anunciado.
  const buenas: Array<{ texto: string; fila: number; col: number }> = [];
  const rechazadas: CrecimientoEscrito["rechazadas"] = [];
  const referencias = matriz.peldanosUbicados.map((p) => p.texto);
  const aceptadas: Array<{ row: number; col: number; text: string; violaciones: string[] }> = [];

  for (const r of recibidas) {
    const destino = casillas.find((c) => c.fila === r.fila && c.col === r.col);
    if (!destino) {
      rechazadas.push({
        fila: r.fila,
        col: r.col,
        texto: r.texto,
        violaciones: [
          "esa casilla ya no está vacía o la rejilla ya no propone forma ahí: se ha movido desde que la miraste",
        ],
      });
      continue;
    }
    const violaciones = esCompuesta(destino.forma)
      ? verifyCompositionText(r.texto, peticionDeCompuesta(destino), {
          discipline_code: coordenada.disciplina,
          zone_code: coordenada.zona,
          semilla: matriz.semilla.texto,
        }).violaciones
      : verifyCell(
          r.texto,
          destino.forma,
          coordenada.disciplina,
          coordenada.zona,
          destino.rasgos.continuidad,
          referencias,
        ).violaciones;
    if (violaciones.length > 0) {
      rechazadas.push({ fila: r.fila, col: r.col, texto: r.texto, violaciones });
      continue;
    }
    aceptadas.push({ row: r.fila, col: r.col, text: r.texto, violaciones: [] });
  }

  // DOS CASILLAS IGUALES SON LA MISMA CASILLA, y eso solo se ve mirando el
  // conjunto. `generateCellMatrix` ya lo comprueba sobre lo que genera, pero lo
  // que llega aquí puede ser una mezcla de dos generaciones (uniformes y
  // compuestas van por motores distintos) y además puede haberlo tocado él.
  // Escribir dos peldaños idénticos es alargar la escalera sin añadir un
  // peldaño: se rechazan los dos, que cuál sobra lo decide él.
  marcarCasillasRepetidas(aceptadas, coordenada.disciplina, coordenada.zona);
  for (const a of aceptadas) {
    if (a.violaciones.length > 0) {
      rechazadas.push({ fila: a.row, col: a.col, texto: a.text, violaciones: a.violaciones });
      continue;
    }
    buenas.push({ texto: a.text, fila: a.row, col: a.col });
  }

  if (buenas.length === 0) {
    return {
      ok: false,
      error:
        rechazadas.length > 0
          ? `Ninguna de las ${rechazadas.length} casillas pasa la comprobación: ${rechazadas[0]!.violaciones[0]}`
          : "No hay ninguna casilla que escribir.",
    };
  }

  const supabase = await createClient();
  const salida = await insertarPeldanos(supabase, {
    blockId: coordenada.blockId,
    disciplina: coordenada.disciplina,
    zona: coordenada.zona,
    textos: buenas.map((b) => b.texto),
    // PROCEDENCIA `coach_approved`, no `machine_generated`: el contenido lo
    // escribió el motor, pero él lo ha VISTO y ha pulsado escribir. Es la misma
    // distinción que ya hace `applySwimVariationCore` y justo lo que el
    // vocabulario de procedencia existe para no perder.
    source: "coach_approved",
  });
  if (!salida.ok) return { ok: false, error: salida.error };

  return {
    ok: true,
    data: { escritas: salida.escritos.length, peldanos: salida.escritos, rechazadas },
  };
}
