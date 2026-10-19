/**
 * EL ENTRENO ENTERO EN UNA SOLA PIEZA — calentamiento + principal + vuelta a la
 * calma, unificados para que quepan en UN fichero importable. PURO.
 *
 * ── EL PROBLEMA, EN SUS PALABRAS ────────────────────────────────────────────
 * *«Como separamos calentamientos, unificar luego las cosas para generar los
 * bloques es lo difícil.»*
 *
 * Tenía razón, y el hueco era mayor de lo que parecía. En la app las tres
 * partes viven separadas: el principal es una fila de `workouts`, y el
 * calentamiento y la vuelta a la calma son SESIONES-PIEZA aparte
 * (`workout_sessions` con `piece_kind`) a las que el bloque apunta con
 * `default_warmup_session_id` / `default_cooldown_session_id`, o que la
 * asignación sustituye con sus `override_*`.
 *
 * Medido en su base el 2026-08-28 (solo lectura): **sus 2.716 asignaciones son
 * las 2.716 «celda suelta»** —ninguna es sesión compuesta— y **432 de los 502
 * bloques tienen calentamiento por defecto** (360, vuelta a la calma). El
 * camino que SÍ unificaba (`effectiveSegments`, por `assignment.session`) lo
 * usaban **0 de 2.716**. O sea que hasta hoy todos los ficheros que salían de
 * aquí llevaban el principal a secas: el calentamiento que él había asociado no
 * llegaba al fichero, y nada lo decía.
 *
 * ── CÓMO SE UNIFICA ─────────────────────────────────────────────────────────
 * Dos cosas a la vez, y en el mismo orden fijo (calentamiento → principal →
 * vuelta a la calma):
 *
 *  1. **LA DESCRIPCIÓN**: su notación, ENTERA y sin tocar. Es la regla dura del
 *     encargo —*«la notación tal cual»*— y aquí significa literalmente que la
 *     cadena de cada pieza viaja byte a byte, sin recortar, sin re-escribir y
 *     sin decidir qué trozo es serie y qué trozo es prosa. Cuando hay una sola
 *     pieza con texto, la descripción **es** esa cadena y nada más.
 *  2. **LOS PASOS**: un único array en orden, para que el generador de fichero
 *     emita un solo `<workout>` y el primer/último paso GLOBALES sean los que
 *     decidan el calentamiento y la bajada. Sin esto, un `.zwo` con el
 *     calentamiento aparte serían dos ficheros que nadie sabe volver a juntar.
 *
 * ── DE DÓNDE SALEN LOS PASOS DE CADA PIEZA (precedencia) ────────────────────
 *  1. **La `structure` GUARDADA**, si la trae y valida. Manda siempre: es lo que
 *     alguien curó, y en esta casa re-parsear por encima de una estructura
 *     sembrada a mano es un defecto conocido, no una mejora.
 *  2. **La notación MEDIDA**, si se inyecta `medir`. Sus piezas de
 *     calentamiento no guardan árbol: los **231 segmentos de sus 124 piezas son
 *     los 231 texto suelto** (`custom_description`), así que sin medir el texto
 *     no hay forma de que el calentamiento dibuje nada.
 *  3. **Ninguno**. La notación sigue viajando ENTERA en la descripción: la
 *     pieza no dibuja gráfica, pero no se pierde una sola letra. Medido sobre
 *     sus 231 segmentos, el parser mide 175 y se rinde en 54 — esos 54 van por
 *     esta rama, escritos y legibles, que es justo lo que él pidió.
 *
 * ── POR QUÉ `medir` SE INYECTA Y NO SE IMPORTA ──────────────────────────────
 * Medir una notación es `parseWorkoutDescription` (~2.900 líneas). Este módulo
 * lo consumen TAMBIÉN componentes de cliente —el detalle de la asignación
 * predice ahí si la sesión saldrá con gráfica o como texto, sin ida y vuelta al
 * servidor—, y arrastrar el parser al bundle del navegador por eso sería caro y
 * silencioso. Así que el parser entra por parámetro: el servidor lo pasa
 * (`medirNotacion`, `lib/publish/medir-notacion.ts`) y el cliente no.
 *
 * Sin `medir`, el resultado es CONSERVADOR y nunca miente: menos pasos de los
 * que habrá, jamás más. Una predicción que se queda corta se nota; una que se
 * pasa promete una gráfica que no llega.
 *
 * ── MEDIR AL EXPORTAR NO ESCRIBE NADA ───────────────────────────────────────
 * Igual que `contexto-ejecucion.ts`: aquí se lee y se compone en memoria. No se
 * toca la base ni la estructura guardada. La distinción importa en este
 * repositorio: re-parsear al GUARDAR machaca lo sembrado a mano; re-parsear al
 * EXPORTAR no toca nada.
 */

import { isValidStructure, type Step, type WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Qué parte del entreno es. Se usan las MISMAS claves que `session_segments
 * .segment_kind` a propósito: el código de esta casa ya las llama así y una
 * cuarta forma de nombrar lo mismo es una divergencia esperando a ocurrir.
 */
export type ParteDelEntreno = "warmup" | "main" | "cooldown";

/** Rótulo de cada parte para la descripción, en la voz del entrenador. */
export const ROTULO_DE_PARTE: Record<ParteDelEntreno, string> = {
  warmup: "Calentamiento",
  main: "Principal",
  cooldown: "Vuelta a la calma",
};

/** El orden es doctrina, no preferencia: se calienta, se entrena y se suelta. */
const ORDEN: readonly ParteDelEntreno[] = ["warmup", "main", "cooldown"];

/** Una de las tres partes, tal y como sale de la base. */
export interface PiezaDelEntreno {
  parte: ParteDelEntreno;
  /**
   * SU notación, exactamente como él la escribió (`workouts.description` o
   * `session_segments.custom_description`). Va ENTERA a la descripción.
   */
  notacion: string | null | undefined;
  /** `workouts.structure` en crudo (jsonb), si esta pieza tiene árbol guardado. */
  structure?: unknown;
  /**
   * Pieza de SOLO TEXTO: su notación viaja entera a la descripción pero nunca
   * se mide, aunque haya `medir`. Es la de la línea de gomas de los días de
   * nado (`linea-de-gomas.ts`): «10' de ejercicios…» se leería como un paso de
   * diez minutos y le cambiaría el tiempo al nado.
   */
  sinMedir?: boolean;
}

/** De dónde salieron los pasos de una pieza. Se devuelve para poder enseñarlo. */
export type OrigenDeLaMedida = "estructura" | "notacion" | "ninguna";

/** Lo que aportó cada pieza, para la pantalla y para los tests. */
export interface AportacionDePieza {
  parte: ParteDelEntreno;
  /** La notación tal cual entró (ya recortada de espacios en los extremos). */
  notacion: string;
  /** Nº de pasos de primer nivel que aportó al `<workout>` unificado. */
  pasos: number;
  origen: OrigenDeLaMedida;
}

/** El entreno ya unificado: una descripción y un solo array de pasos. */
export interface EntrenoUnificado {
  /**
   * Su notación, en orden. Con UNA sola pieza con texto es esa cadena y nada
   * más (idéntica byte a byte); con varias, cada una bajo su rótulo.
   */
  descripcion: string;
  /** Los pasos de las tres partes seguidos, en orden. */
  pasos: Step[];
  /** Qué aportó cada parte. Vacío si no había ninguna con contenido. */
  aportaciones: AportacionDePieza[];
}

/** Cómo medir una notación suelta. Ver «por qué se inyecta» en la cabecera. */
export type MedirNotacion = (notacion: string) => Step[] | null;

/* -------------------------------------------------------------------------- */
/* Unificación                                                                */
/* -------------------------------------------------------------------------- */

/** Los pasos de una `structure` guardada, o `null` si no hay árbol válido. */
function pasosGuardados(structure: unknown): Step[] | null {
  if (!isValidStructure(structure)) return null;
  const pasos = (structure as WorkoutStructure).steps;
  return pasos.length > 0 ? pasos : null;
}

/**
 * Las tres partes → una descripción con SU notación intacta y un solo array de
 * pasos. Ver la cabecera del módulo para la precedencia y el porqué de `medir`.
 *
 * Las piezas se ordenan aquí (calentamiento → principal → vuelta a la calma):
 * el llamante no tiene que acordarse, y así el primer/último paso GLOBALES —los
 * que deciden el calentamiento y la bajada del fichero— salen siempre bien.
 */
export function unificarEntreno(input: {
  piezas: readonly PiezaDelEntreno[];
  medir?: MedirNotacion;
}): EntrenoUnificado {
  const { piezas, medir } = input;

  const ordenadas = ORDEN.flatMap((parte) => piezas.filter((p) => p.parte === parte));

  const pasos: Step[] = [];
  const aportaciones: AportacionDePieza[] = [];

  for (const pieza of ordenadas) {
    const notacion = (pieza.notacion ?? "").trim();

    // 1. La estructura guardada manda. 2. Si no, se mide la notación.
    let suyos = pasosGuardados(pieza.structure);
    let origen: OrigenDeLaMedida = suyos ? "estructura" : "ninguna";
    if (!suyos && notacion && medir && !pieza.sinMedir) {
      const medidos = medir(notacion);
      if (medidos && medidos.length > 0) {
        suyos = medidos;
        origen = "notacion";
      }
    }

    // Una pieza sin notación NI pasos no existe para el fichero: no aporta
    // descripción, no aporta gráfica y un rótulo vacío solo estorbaría.
    if (!notacion && !suyos) continue;

    if (suyos) pasos.push(...suyos);
    aportaciones.push({ parte: pieza.parte, notacion, pasos: suyos?.length ?? 0, origen });
  }

  return { descripcion: componerDescripcion(aportaciones), pasos, aportaciones };
}

/**
 * La descripción del fichero: SU notación y nada suyo cambiado.
 *
 * Con una sola parte con texto se devuelve esa cadena TAL CUAL —ni rótulo, ni
 * encabezado, ni línea de más—, que es el caso de la inmensa mayoría de sus
 * celdas y el que el encargo mide byte a byte. Con varias hace falta decir
 * dónde acaba el calentamiento y empieza la serie, y ahí sí se pone el rótulo
 * de cada una: el rótulo envuelve la notación, nunca la toca.
 *
 * Mismo criterio que `composeTrainingPeaksSession` (rótulos solo cuando hay más
 * de una sección con contenido), para que el fichero y lo que él copia al
 * portapapeles digan lo mismo.
 */
function componerDescripcion(aportaciones: readonly AportacionDePieza[]): string {
  const conTexto = aportaciones.filter((a) => a.notacion.length > 0);
  if (conTexto.length === 0) return "";
  if (conTexto.length === 1) return conTexto[0]!.notacion;

  // Las series de una MISMA parte van bajo UN solo rótulo. Sus piezas traen
  // varias series (`8x100…` y `2x200…` son dos filas del mismo calentamiento),
  // y rotular cada una por separado escribía «Calentamiento:» dos veces
  // seguidas — como si fueran dos calentamientos distintos, que es justo lo que
  // no son.
  const bloques: string[] = [];
  for (const parte of ORDEN) {
    const suyas = conTexto.filter((a) => a.parte === parte);
    if (suyas.length === 0) continue;
    bloques.push(
      `${ROTULO_DE_PARTE[parte]}:\n${suyas.map((a) => a.notacion).join("\n")}`,
    );
  }
  return bloques.join("\n\n");
}
