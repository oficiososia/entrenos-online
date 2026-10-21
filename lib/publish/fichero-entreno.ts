/**
 * EL FICHERO DE UN ENTRENO — su notación como descripción, y los bloques
 * generados debajo para que lo importen TrainingPeaks e intervals.icu. PURO.
 *
 * ── EL ENCARGO, LITERAL ─────────────────────────────────────────────────────
 * *«Lo único que tienes que hacer es dejar todo el bloque que tenemos de las
 * celdas del Excel como descripción, y generar los bloques para que sea
 * importable por ICU también.»* Y al preguntarle: *«la notación tal cual, y el
 * nado también.»*
 *
 * O sea DOS partes en un fichero, y ni una más: **su texto**, entero y sin
 * tocar, y **los bloques**. Este módulo no compone la sesión (eso lo hace
 * `entreno-unificado.ts`) ni inventa formatos: elige cuál de los dos que ya
 * teníamos sirve para lo que hay delante, y lo escribe.
 *
 * ── QUÉ FORMATO PARA QUÉ, Y POR QUÉ ─────────────────────────────────────────
 *
 * **`.zwo` para bici y carrera.** Es el ÚNICO fichero que TrainingPeaks acepta
 * importar a su Workout Library sin acuerdo de partner, e intervals.icu también
 * lo traga («zwo, fit, mrc and erg are accepted» en su API de eventos). Un solo
 * fichero que entra en los dos sitios: es lo que pedía el *«importable por ICU
 * también»*.
 *
 * **La forma de intervals.icu para la NATACIÓN.** Aquí no había elección que
 * tomar, había una que descartar: `.zwo` nació para Zwift, que **no tiene modo
 * natación**, su especificación solo documenta `bike` y `run` como `sportType`,
 * y qué hace un `.zwo` de nado al importarlo **no lo confirma nadie** —ni
 * TrainingPeaks ni intervals.icu. Mandar el nado por ahí sería apostar. El
 * mini-lenguaje de intervals.icu, en cambio, sí modela lo que el nado necesita:
 * pasos por DISTANCIA (`800 mtr`) con objetivo de ritmo como % del umbral,
 * soportados desde 2022 y con subida a Garmin y Suunto. Es además el camino que
 * esta casa YA usa en producción para publicar nado (`icu-payload.ts`).
 *
 * Su propia carpeta de ejemplo llegó a la misma conclusión antes que nosotros:
 * bici y carrera en `.zwo`, y los dos de natación en texto.
 *
 * **Y también la forma de intervals.icu cuando el `.zwo` no puede.** Una serie
 * de carrera POR DISTANCIA (`6x1000m`) no cabe en `.zwo` —solo sabe medir
 * tiempo— pero sí en el mini-lenguaje. Antes esas sesiones salían con la
 * gráfica vacía; ahora salen medidas.
 *
 * ── LA COLISIÓN QUE OBLIGA AL SEPARADOR (medido, no supuesto) ───────────────
 * En el fichero de intervals.icu su notación y los bloques comparten UN solo
 * campo de texto: su parser saca los pasos de las líneas que empiezan por `-`
 * e ignora el resto (su guía de sintaxis, §9: markdown, tablas y encabezados
 * «se ignoran al parsear el entreno»). Hasta ahí, bien.
 *
 * Pero tiene una segunda regla: **una línea `Nx` justo ANTES de un grupo de
 * pasos crea una repetición.** Y su notación empieza en `Nx` a todas horas.
 * Medido el 2026-08-28 sobre sus 3.648 textos reales (3.416 celdas + las 232
 * piezas):
 *
 *   · **0** líneas suyas empiezan por `- ` → cero riesgo de que su prosa se lea
 *     como un paso. Esa preocupación no aplica a su corpus.
 *   · **3.116 de 3.648 (85%)** tienen una línea que ICU puede leer como `Nx`,
 *     y en las 3.116 **es la ÚLTIMA línea** — justo la que quedaría pegada al
 *     primer paso.
 *
 * Sin separador, el 85% de su catálogo entregaría su último renglón convertido
 * en cabecera de repetición. Por eso entre su texto y los bloques va SIEMPRE
 * una línea propia (`SEPARADOR`), que además le dice qué está mirando. Es un
 * encabezado markdown a propósito: su guía documenta que los encabezados se
 * ignoran, así que la línea ni se lee como paso ni como repetición.
 *
 * NO VERIFICADO: que con el separador en medio su parser deje de considerar la
 * línea `Nx` anterior. Es lo que dice su regla (la cabecera es la línea *antes*
 * del grupo, y ahí ya no lo es) pero no hay confirmación de su desarrollador ni
 * forma de comprobarlo sin publicar de verdad. Se deja escrito para que el día
 * que se publique un nado se mire ESTO primero.
 *
 * ── LO QUE NO SE HACE ───────────────────────────────────────────────────────
 * No se re-escribe su notación en ningún caso, ni siquiera cuando el fichero no
 * puede medirla: baja entera y legible. Y no se convierte distancia a tiempo
 * para forzar un `.zwo` — eso exigiría inventarse una velocidad, que es el dato
 * absoluto que por doctrina no exportamos.
 */

import { buildZwo, zwoFilename, type ZwoUnavailableReason } from "@/lib/workouts/zwo";
import { stepsToIcuWorkoutText } from "@/lib/publish/icu-workout-text";
import type { ZoneDefinitionsByDiscipline } from "@/lib/export/trainingpeaks";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import type { DisciplineKind } from "@/lib/zones";
import type { Step } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                      */
/* -------------------------------------------------------------------------- */

/** En qué forma sale el entreno. */
export type FormatoDeFichero =
  /** XML de Zwift: lo importan TrainingPeaks e intervals.icu. */
  | "zwo"
  /** Texto en el mini-lenguaje de intervals.icu (nado y series por distancia). */
  | "icu"
  /** Solo su notación: no hay nada medible que dibujar. */
  | "texto";

/** Un fichero listo para descargar o adjuntar. */
export interface FicheroDeEntreno {
  nombre: string;
  contenido: string;
  tipoMime: string;
  formato: FormatoDeFichero;
  /**
   * El cuerpo del fichero SIN el título: su notación entera, y —en formato
   * `icu`— el separador y los bloques debajo.
   *
   * Se devuelve aparte porque hay un destino que quiere exactamente esto y no
   * el fichero: la `description` del evento de intervals.icu, cuyo título ya
   * viaja en el campo `name` del propio evento (`lib/publish/icu-payload.ts`).
   * Sale de aquí —y no se recompone allí— para que el fichero que él descarga
   * y lo que le llega al atleta NO PUEDAN divergir: son la misma cadena.
   */
  cuerpo: string;
  /** Nº de pasos de primer nivel que dibujan gráfica en el fichero. */
  pasosMedidos: number;
  /**
   * Por qué no salió `.zwo`, cuando no salió. `undefined` en un `.zwo`. Sirve
   * para decirlo en pantalla ANTES de exportar, no al descubrirlo después.
   */
  motivoSinZwo?: ZwoUnavailableReason;
}

const MIME_ZWO = "application/xml; charset=utf-8";
const MIME_TEXTO = "text/plain; charset=utf-8";

/**
 * La línea que separa su texto de los bloques. Encabezado markdown a propósito:
 * intervals.icu documenta que los ignora al parsear, así que ni se lee como
 * paso (no empieza por `-`) ni como repetición (no empieza por `Nx`). Ver la
 * medición de la cabecera: sin ella, el 85% de su catálogo pierde su último
 * renglón.
 */
export const SEPARADOR = "## Bloques para intervals.icu";

/* -------------------------------------------------------------------------- */
/* API                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * SU notación y, debajo del `SEPARADOR`, los bloques en el mini-lenguaje de
 * intervals.icu (`stepsToIcuWorkoutText`). Es la `description` que intervals.icu
 * convierte en entreno estructurado para el reloj, y el cuerpo del `.txt` que
 * se descarga: la misma cadena. Sin pasos expresables, la notación a secas.
 */
export function cuerpoParaIntervals(input: {
  descripcion: string;
  discipline: DisciplineCode;
  pasos: readonly Step[];
  definitions?: ZoneDefinitionsByDiscipline;
  contexto?: string | null;
}): { cuerpo: string; bloques: string | null } {
  const descripcion = (input.descripcion ?? "").trim();
  const bloques = stepsToIcuWorkoutText({
    steps: input.pasos,
    discipline: input.discipline as DisciplineKind,
    definitions: input.definitions,
    contexto: input.contexto,
  });
  const cuerpo = bloques
    ? [descripcion, SEPARADOR, bloques].filter((p) => p.length > 0).join("\n\n")
    : descripcion;
  return { cuerpo, bloques };
}

/** `.zwo` → `.txt` para las formas que no son XML. */
function nombreTexto(titulo: string): string {
  return zwoFilename(titulo).replace(/\.zwo$/, ".txt");
}

/**
 * Un entreno ya unificado → SU fichero. Ver la cabecera para qué formato sale
 * en cada caso. Devuelve `null` solo cuando no hay absolutamente nada que
 * escribir (ni notación ni pasos): un fichero vacío es peor que ninguno.
 */
export function ficheroDeEntreno(input: {
  /** Título del entreno → `<name>` del `.zwo` / primera línea del texto. */
  titulo: string;
  /** SU notación, ya unificada y VERBATIM (`unificarEntreno().descripcion`). */
  descripcion: string;
  discipline: DisciplineCode;
  /** Los pasos de las tres partes, en orden (`unificarEntreno().pasos`). */
  pasos: Step[];
  definitions?: ZoneDefinitionsByDiscipline;
  /**
   * Contexto de ejecución del entreno entero («subiendo puerto»), que no es
   * prosa de adorno sino CÓMO se hace. Solo tiene sitio en el formato `icu`:
   * su mini-lenguaje no tiene ranura de texto libre a nivel de entreno, así que
   * `stepsToIcuWorkoutText` lo pega al comentario del primer paso. En `.zwo` no
   * hace falta —la `<description>` lleva su notación entera, contexto incluido.
   */
  contexto?: string | null;
}): FicheroDeEntreno | null {
  const { titulo, discipline, pasos, definitions, contexto } = input;
  const descripcion = (input.descripcion ?? "").trim();

  if (!descripcion && pasos.length === 0) return null;

  // 1. Bici y carrera: el `.zwo`, que entra en TrainingPeaks Y en intervals.icu.
  const zwo = buildZwo({
    name: titulo,
    description: descripcion,
    discipline,
    steps: pasos,
    definitions,
  });
  if (zwo.ok) {
    return {
      nombre: zwoFilename(titulo),
      contenido: zwo.xml,
      tipoMime: MIME_ZWO,
      formato: "zwo",
      // En `.zwo` el cuerpo ES su notación: la estructura ya va dentro del XML,
      // así que quien quiera «lo que hay que leer» tiene esto y no el markup.
      cuerpo: descripcion,
      pasosMedidos: zwo.structuredSteps,
    };
  }

  // 2. Natación, y lo que el `.zwo` no supo medir: la forma de intervals.icu.
  const { cuerpo, bloques } = cuerpoParaIntervals({ descripcion, discipline, pasos, definitions, contexto });

  return {
    nombre: nombreTexto(titulo),
    contenido: `${titulo}\n\n${cuerpo}\n`,
    tipoMime: MIME_TEXTO,
    formato: bloques ? "icu" : "texto",
    cuerpo,
    // Se cuentan los pasos de primer nivel que el mini-lenguaje SÍ escribe, uno
    // a uno — no `pasos.length`. Un paso sin magnitud (ni distancia ni tiempo)
    // no produce línea, y decir que se midió sería la clase de cifra optimista
    // que hace que nadie mire el aviso. Un `repeat` cuenta UNO aunque emita
    // seis líneas: se cuenta lo que él escribió, no lo que se desplegó.
    pasosMedidos: bloques
      ? pasos.filter(
          (paso) =>
            stepsToIcuWorkoutText({
              steps: [paso],
              discipline: discipline as DisciplineKind,
              definitions,
            }) !== null,
        ).length
      : 0,
    motivoSinZwo: zwo.reason,
  };
}
