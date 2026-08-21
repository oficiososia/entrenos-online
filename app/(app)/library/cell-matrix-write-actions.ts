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
 * ── QUÉ MOTOR, Y POR QUÉ SE LE SOLTÓ LA FORMA (2026-08-21) ─────────────────
 * `lib/ai/cell-matrix-generator.ts`. Hasta hoy este fichero llamaba a sus DOS
 * caminos viejos y los dos tenían la forma ATADA: `generateCellMatrix` se la
 * daba hecha («NO CAMBIES LA FORMA») y `generateCompositionRecoveries` solo
 * sabía de dos partes. La forma la ponía `validShapes` enumerando
 * `repeticiones × trozo`, y de ahí salían los `24x25` que él señaló:
 *
 *   *«Los entrenos no son correctos… no siguen la estructura que tienen los
 *   otros peldaños. Si te fijas, todo son series de 25 en lo generado por IA.»*
 *
 * Ahora hay UNA sola llamada, `generateCellMatrixLibre`, con la forma suelta y
 * ANCLADA en sus propios peldaños de esa celda (`lib/library/anclas-de-celda.ts`):
 * su vocabulario de piezas, su tabla pieza→salida y sus formas de ejemplo. Lo
 * innegociable no se ha movido: el VOLUMEN sigue siendo la columna, el REPARTO
 * la fila, y el piso de descanso, la ley dura y los duplicados siguen
 * rechazando — `verificarCasillaLibre` y `casillasQueRepitenLasSuyas`.
 * Lo que no pase la verificación NO se escribe, y se dice cuál y por qué.
 */

import { z } from "zod";

import {
  casillasQueRepitenLasSuyas,
  firmaDeForma,
  generateCellMatrixLibre,
  marcarCasillasRepetidas,
  verificarCasillaLibre,
  type CasillaLibreRequest,
  type CasillaLibreResult,
} from "@/lib/ai/cell-matrix-generator";
import {
  MIN_PELDANOS_PARA_REPARTO,
  anclasDeCelda,
  repartoDeSeries,
} from "@/lib/library/anclas-de-celda";
import { leerPeldanosDeLaZona } from "@/lib/library/peldanos-de-la-zona";
import {
  VETOS_SIN_APLICAR,
  vetarForma,
  vetosDeLaCelda,
} from "@/lib/library/vetos-de-forma";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  PROCEDENCIA_TOPE_ESPINA,
  TOPE_ESPINA,
  MAX_DOSIS_A_MANO,
  casillasDeColumna,
  casillasDeFila,
  dosisAMano,
  dosisDeColumnaNueva,
  plazasLibres,
  type CasillaParaEscribir,
  type CasillaQueNoEntra,
} from "@/lib/library/crecer-rejilla";
import { insertarPeldanos } from "@/lib/library/insertar-peldanos";
import type { MatrizCeldaOk } from "@/lib/library/matriz-celda";
import { notacionDeVolumen, type MatrixCell } from "@/lib/workouts/cell-matrix";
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
    /**
     * LA DOSIS LA ESCRIBE ÉL.
     *
     * *«Y si yo luego entreno y le digo "oye, pues hazme una columna más", que
     * la haga.»* (él, 2026-08-21)
     *
     * Hasta hoy la dosis de una columna nueva la elegía siempre el motor
     * (`dosisDeColumnaNueva` → `dosisVecina`, con el escalón del nivel) y él
     * solo podía pulsar una flecha arriba o abajo. `dosisExtra` —el parámetro
     * que lo permite— existe en `construirMatrizCelda` desde el principio y
     * admite cuatro, pero **la pantalla nunca lo rellenaba**. Faltaba la caja
     * de texto, no el motor.
     */
    modo: z.literal("columna_a_mano"),
    volumenes: z
      .array(z.number().finite().positive())
      .min(1, "Escribe al menos una dosis")
      .max(MAX_DOSIS_A_MANO),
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
  /**
   * Lo que hay que decir de CÓMO se ha pedido esta tanda: de dónde sale el
   * reparto de series enganchadas cuando no sale de esta celda, y si los vetos
   * no se han podido leer. Vacío = todo salió de aquí y sin incidencias.
   *
   * Va separado de `fuera` a propósito: aquello dice qué casillas no entran,
   * esto dice con qué se ha pedido lo que sí entra.
   */
  avisos: string[];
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
  if (datos.modo === "fila") return { modo: "fila", fila: datos.fila };
  if (datos.modo === "columna_a_mano") {
    return { modo: "columna_a_mano", volumenes: datos.volumenes };
  }
  return { modo: "columna", sentido: datos.sentido };
}

interface Contexto {
  coordenada: CoordenadaDeCelda;
  matriz: MatrizCeldaOk;
  peldanosActuales: number;
  casillas: CasillaParaEscribir[];
  fuera: CasillaQueNoEntra[];
  titulo: string;
  /**
   * Lo que hay que decir de las dosis nuevas: el escalón que no salió como lo
   * pedía el nivel, o la dosis que él escribió y no se puede usar. Vacío en el
   * modo fila, que no estrena dosis.
   */
  avisosDeLaDosis: string[];
  /**
   * EL RITMO DE LA ZONA (s/100 m), tal como lo devuelve `proponerMatrizCelda`.
   * Sin el, el piso de descanso deja las SALIDAS sin comprobar. Ya no se pasa
   * `null`: los dos caminos de la rejilla lo sacan del mismo sitio
   * (`lib/library/ritmo-de-celda.ts`).
   */
  ritmoZona: number | null;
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
        avisosDeLaDosis: [],
        ritmoZona: primera.data.ritmoZona?.valor ?? null,
      },
    };
  }

  // ── COLUMNA ───────────────────────────────────────────────────────────────
  // Dos maneras de llegar a la dosis nueva y UN solo camino después: o la elige
  // el motor por el sentido en que se pulsó, o la escribe él. Lo que va detrás
  // —rehacer la rejilla con la dosis dentro y recoger sus casillas— es idéntico,
  // y tenerlo escrito dos veces es como acaban divergiendo el botón y la caja.
  const unidad = primera.data.matriz.semilla.unidad;
  const avisosDeLaDosis: string[] = [];
  let volumenes: number[];
  let titulo: string;

  if (peticion.modo === "columna_a_mano") {
    // LO QUE ÉL ESCRIBE SE VALIDA CONTRA LA REJILLA, no se cree. Es la misma
    // regla que impide que una pantalla pida escribir donde la rejilla no
    // propone: el cliente propone, el servidor decide.
    const { aceptadas, rechazadas } = dosisAMano(primera.data.matriz, peticion.volumenes);
    for (const r of rechazadas) {
      avisosDeLaDosis.push(`${notacionDeVolumen(r.volumen, unidad)}: ${r.motivo}`);
    }
    if (aceptadas.length === 0) {
      return {
        ok: false,
        error:
          rechazadas.length > 0
            ? `No se puede pedir esa dosis. ${notacionDeVolumen(rechazadas[0]!.volumen, unidad)}: ${rechazadas[0]!.motivo}.`
            : "No has escrito ninguna dosis.",
      };
    }
    volumenes = aceptadas;
    titulo =
      aceptadas.length === 1
        ? `La dosis que has pedido: ${notacionDeVolumen(aceptadas[0]!, unidad)}`
        : `Las ${aceptadas.length} dosis que has pedido: ${aceptadas.map((v) => notacionDeVolumen(v, unidad)).join(" · ")}`;
  } else {
    // La dosis se vuelve a derivar AQUÍ con `dosisDeColumnaNueva`, aunque el
    // cliente ya la calculó para pintar el botón: el cliente propone, el
    // servidor decide. Si el techo del nivel cambió entre medias, aquí se
    // entera.
    const dosis = dosisDeColumnaNueva(primera.data.matriz, peticion.sentido);
    if (!dosis.cabe) {
      return { ok: false, error: `No cabe otra columna: ${dosis.motivo}.` };
    }
    volumenes = [dosis.volume];
    avisosDeLaDosis.push(...dosis.avisos);
    titulo =
      `Otra dosis ${peticion.sentido === "arriba" ? "por encima" : "por debajo"}: ` +
      notacionDeVolumen(dosis.volume, unidad);
  }

  const segunda = await proponerMatrizCelda({ workout_id, dosis_extra: volumenes });
  if (!segunda.ok) return { ok: false, error: segunda.error };
  if (!segunda.data.matriz.medible) {
    return { ok: false, error: segunda.data.matriz.motivo };
  }
  const matriz = segunda.data.matriz;

  const casillas: CasillaParaEscribir[] = [];
  const fuera: CasillaQueNoEntra[] = [];
  for (const volumen of volumenes) {
    const col = matriz.esqueleto.volumes.findIndex((v) => v === volumen) + 1;
    if (col === 0) {
      // La dosis se pidió y la rejilla no la tiene: eso NO se sirve como «no hay
      // casillas». Es un desacuerdo entre dos partes de la misma tubería y hay
      // que verlo.
      return {
        ok: false,
        error:
          `La dosis de ${notacionDeVolumen(volumen, matriz.semilla.unidad)} no ha entrado en la rejilla: ` +
          `queda a menos de la tolerancia de una columna que ya existe.`,
      };
    }
    const trozo = casillasDeColumna(matriz, zona, col);
    casillas.push(...trozo.casillas);
    fuera.push(...trozo.fuera);
  }

  return {
    ok: true,
    data: {
      coordenada: segunda.data.coordenada,
      matriz,
      peldanosActuales: segunda.data.peldanos,
      casillas,
      fuera,
      titulo,
      avisosDeLaDosis,
      ritmoZona: segunda.data.ritmoZona?.valor ?? null,
    },
  };
}

/**
 * LAS PARTES que PROPONE la aritmética para una casilla.
 *
 * Viajan al modelo como propuesta —no como orden, que es justo lo que se ha
 * soltado— y vuelven a usarse al verificar para poder nombrar la desviación
 * («ha cambiado 24x25 por 3x100+12x25»). Una sola función para pedir y para
 * comprobar: si el `parts` con el que se pide difiere del `parts` con el que se
 * comprueba, la comprobación deja de hablar de lo que se pidió — y eso no se ve
 * en ninguna pantalla.
 */
function partesDeLaForma(forma: MatrixCell): CasillaLibreRequest["parts"] {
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
function peticionLibre(c: CasillaParaEscribir): CasillaLibreRequest {
  return {
    row: c.fila,
    col: c.col,
    volume: c.forma.volume,
    parts: partesDeLaForma(c.forma),
    targetContinuity: c.rasgos.continuidad,
  };
}

/**
 * EN QUÉ SE APARTA DE LO QUE ÉL ESCRIBE, en frases para el cartel.
 *
 * No rechaza nada — doctrina suya: *«pueden ser diferentes a lo que el
 * entrenador prescribe siempre… no hay que ser tan estrictos»*. Pero tampoco se
 * calla: si una casilla usa una pieza que él no escribe en esa celda (el
 * `12x75` que pegó) o le cambia la salida a los 50, eso se ve antes de decidir,
 * no después de escribirlo.
 */
function frasesDeFamilia(celda: CasillaLibreResult): string[] {
  const f = celda.familia;
  if (!f) return [];
  const out: string[] = [];
  if (f.piezasFuera.length > 0) {
    out.push(
      `usa ${f.piezasFuera.join(" y ")} y en esta celda tú no escribes esa pieza — es variación, no error`,
    );
  }
  for (const s of f.salidasFuera) {
    out.push(
      `sale de ${s.escrita}" en las piezas de ${s.pieza} y tú escribes ${s.suya}" ` +
        `(${Math.round(s.cuota * 100)}% de las veces en esta celda)`,
    );
  }
  out.push(...f.descansoFueraDeSitio);
  return out;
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
  const { coordenada, matriz, casillas, fuera, peldanosActuales, titulo, avisosDeLaDosis } = ctx.data;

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
      avisosDeLaDosis,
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
  const { coordenada, matriz, fuera, peldanosActuales, titulo, ritmoZona } = ctx.data;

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
        avisos: [],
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
  const propuestas: CasillaPropuesta[] = [];
  const rationales: string[] = [];
  let faltantes = 0;

  // ── LAS ANCLAS DE LA CELDA ────────────────────────────────────────────────
  // Sacadas de SUS peldaños y de nada más: el vocabulario de piezas, la tabla
  // pieza→salida (81,3% de sus celdas usan una sola salida por pieza, con una
  // cuota media del 96,1%), los `R=` que escribe entre bloques y sus propias
  // formas como ejemplo. Es lo que sustituye a la forma atada: el modelo compone
  // libre, pero anclado en lo suyo. Ver `lib/library/anclas-de-celda.ts`.
  const anclas = anclasDeCelda(
    matriz.peldanosUbicados.map((p) => ({ texto: p.texto })),
    coordenada.disciplina,
    coordenada.zona,
    ritmoZona,
  );

  // ── CUÁNTAS SERIES ENGANCHADAS LLEVA CADA CASILLA ─────────────────────────
  // Su reparto, no una media. Si esta celda no tiene peldaños suficientes para
  // medirlo (`MIN_PELDANOS_PARA_REPARTO`), se usa el de la ZONA y se dice — la
  // orden fue *«dilo y usa el de la zona; no te inventes un número»*. La zona
  // solo se lee cuando hace falta: en una celda con sus diez peldaños esta
  // consulta no llega a salir.
  const avisosDelReparto: string[] = [];
  let deLaZona: Awaited<ReturnType<typeof leerPeldanosDeLaZona>> | null = null;
  if (anclas.formas.length < MIN_PELDANOS_PARA_REPARTO) {
    deLaZona = await leerPeldanosDeLaZona(
      supabase,
      coordenada.disciplina,
      coordenada.zona,
      coordenada.blockId,
    );
    // «La consulta falló» NO se sirve como «no hay peldaños en la zona».
    if (deLaZona.error) avisosDelReparto.push(deLaZona.error);
  }
  const anclasDeLaZona =
    deLaZona && deLaZona.peldanos.length > 0
      ? anclasDeCelda(deLaZona.peldanos, coordenada.disciplina, coordenada.zona, ritmoZona)
      : null;
  const reparto = repartoDeSeries(anclas.formas, anclasDeLaZona?.formas ?? []);
  if (reparto.de !== "celda") avisosDelReparto.push(reparto.procedencia);

  // ── LAS FORMAS QUE ÉL RECHAZÓ ─────────────────────────────────────────────
  // El veto es de la FORMA en toda la coordenada y sobrevive a cerrar la
  // pantalla (decisión suya). Si la migración no está aplicada todavía, se dice:
  // callarlo sería enseñar «no has rechazado nada» cuando la verdad es que no se
  // ha podido preguntar.
  const vetos = await vetosDeLaCelda(supabase, coordenada.blockId);
  if (vetos.error) avisosDelReparto.push(vetos.error);
  else if (vetos.sinTabla) avisosDelReparto.push(VETOS_SIN_APLICAR);

  try {
    // UNA SOLA LLAMADA para toda la tanda, uniformes y compuestas juntas. Antes
    // eran dos motores —uno con la forma prohibida y otro que solo sabía dos
    // partes— y por eso salían las casillas de una sola pieza que él señaló.
    const salida = await generateCellMatrixLibre(
      supabase,
      {
        discipline_code: coordenada.disciplina,
        zone_code: coordenada.zona,
        objective_code: coordenada.objetivo,
        level_n: coordenada.nivel,
        anclas,
        cells: casillas.map((c) => peticionLibre(c)),
        maxPiece: matriz.parametros.maxPiece.valor,
        reparto,
        vetadas: vetos.vetos,
        // EL RITMO YA LLEGA. Lo devuelve `proponerMatrizCelda` desde que
        // `ritmoDeZonaParaCelda` se mudó a `lib/library/ritmo-de-celda.ts`: los
        // dos caminos de la rejilla —el que ve y el que escribe— lo sacan del
        // mismo sitio. Antes iba en `null` y las salidas `c/…` viajaban con el
        // piso de descanso SIN comprobar.
        ritmoZonaSegPor100: ritmoZona,
      },
      { usageUserId: user.id, usageMetadata: { origen: "crecer_rejilla", block: coordenada.blockId } },
    );
    faltantes += salida.faltantes;
    if (salida.rationale) rationales.push(salida.rationale);
    for (const celda of salida.cells) {
      const destino = casillas.find((c) => c.fila === celda.row && c.col === celda.col);
      propuestas.push({
        fila: celda.row,
        col: celda.col,
        volumen: celda.volume,
        forma: destino?.notacion ?? "",
        texto: celda.text,
        violaciones: celda.violaciones,
        // Las DESVIACIONES de forma no rechazan (doctrina suya: la variedad se
        // informa, no se veta), y lo que se aparta de su familia tampoco: se
        // marca para que lo juzgue él leyendo. Todo eso viaja con los avisos.
        avisos: [...celda.avisos, ...celda.desviaciones, ...frasesDeFamilia(celda)],
      });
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
      avisos: avisosDelReparto,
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
  const { coordenada, matriz, casillas, peldanosActuales, ritmoZona } = ctx.data;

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
  // Y CON LA MISMA VARA CON LA QUE SE GENERÓ. El motor escribe con la forma
  // SUELTA —su contrato permite apartarse de la forma propuesta mientras el
  // volumen y la fila se respeten («la variedad es el objetivo», doctrina
  // suya)—, así que verificar aquí con `verifyCell`, que exige la forma exacta,
  // tiraría en el último paso justo las casillas compuestas que él acaba de
  // aprobar en pantalla, sin que nada en el cartel lo hubiera anunciado.
  const buenas: Array<{ texto: string; fila: number; col: number }> = [];
  const rechazadas: CrecimientoEscrito["rechazadas"] = [];
  const anclas = anclasDeCelda(
    matriz.peldanosUbicados.map((p) => ({ texto: p.texto })),
    coordenada.disciplina,
    coordenada.zona,
    ritmoZona,
  );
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
    const { violaciones } = verificarCasillaLibre(r.texto, peticionLibre(destino), {
      discipline_code: coordenada.disciplina,
      zone_code: coordenada.zona,
      anclas,
      ritmoZonaSegPor100: ritmoZona,
    });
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
  // Y CONTRA LAS SUYAS. Una casilla nueva idéntica en forma a un peldaño que ya
  // tiene no añade un peldaño: alarga la espina —que está capada a diez— con lo
  // mismo que ya estaba. Es el mismo duplicado, solo que contra el catálogo en
  // vez de contra la tanda, y hasta hoy no lo miraba nadie.
  for (const rep of casillasQueRepitenLasSuyas(
    aceptadas,
    anclas.formas.map((f) => f.texto),
    coordenada.disciplina,
    coordenada.zona,
  )) {
    const destino = aceptadas.find((a) => a.row === rep.row && a.col === rep.col);
    destino?.violaciones.push(`repite un peldaño que ya tienes: «${rep.suyo}»`);
  }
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

/* ========================================================================== */
/* 4. RECHAZAR UNA FORMA — para que no vuelva a proponerse en esta celda      */
/* ========================================================================== */

const rechazarSchema = z.object({
  workout_id: z.number().int().positive(),
  /** El texto que tiene delante. De aquí sale la firma; no se recibe la firma. */
  texto: z.string().trim().min(1).max(400),
});

export type RechazarFormaInput = z.input<typeof rechazarSchema>;

export interface FormaRechazada {
  /** La firma con la que queda vetada. Se devuelve para poder deshacerlo. */
  firma: string;
  /** En su idioma: qué acaba de pasar y hasta dónde llega. */
  alcance: string;
}

/**
 * RECHAZAR UNA FORMA. Decisión suya, 2026-08-21: el veto es de esa FORMA **en
 * toda la celda**, no de la casilla concreta — *«si rechaza `24x25`, no se la
 * vuelves a proponer en ninguna columna de esa coordenada»* — y **sobrevive a
 * cerrar la pantalla**.
 *
 * ── QUÉ ESCRIBE Y QUÉ NO ───────────────────────────────────────────────────
 * Escribe UNA fila en `rejected_cell_shapes`. **No toca el catálogo**: ni
 * `workouts`, ni `workout_blocks`, ni ningún peldaño suyo. Rechazar una
 * propuesta no borra nada, porque la propuesta todavía no estaba escrita.
 * Se deshace quitando esa fila (`quitarVeto`).
 *
 * La FIRMA se deriva aquí del texto, no se recibe: si el cliente pudiera mandar
 * la clave, podría vetar una forma que no está mirando.
 */
export async function rechazarForma(
  input: RechazarFormaInput,
): Promise<ActionResult<FormaRechazada>> {
  const user = await requireUser();
  const parsed = rechazarSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { workout_id, texto } = parsed.data;

  // La coordenada se resuelve contra la base, como en todo este fichero: una
  // pantalla no dice en qué celda está.
  const vista = await proponerMatrizCelda({ workout_id });
  if (!vista.ok) return { ok: false, error: vista.error };
  const { coordenada } = vista.data;

  const firma = firmaDeForma(texto, coordenada.disciplina, coordenada.zona);
  if (firma === null) {
    return {
      ok: false,
      error:
        "No se puede rechazar esa forma porque no se lee como un entreno: sin poder medirla, el veto no " +
        "sabría a qué se aplica.",
    };
  }

  const supabase = await createClient();
  const salida = await vetarForma(supabase, coordenada.blockId, firma, texto, user.id);
  if (!salida.ok) return { ok: false, error: salida.error };

  return {
    ok: true,
    data: {
      firma,
      alcance:
        `Esa forma no vuelve a proponerse en ninguna columna de esta celda. ` +
        `No se ha borrado nada: la casilla no estaba escrita.`,
    },
  };
}
