/**
 * ¿EL CONTEXTO DE EJECUCIÓN SE PUEDE LEER? — las dos señales de que no.
 *
 * `contexto-ejecucion.ts` decide QUÉ trozo del texto es contexto. Este módulo
 * no decide nada: mira el trozo que salió y dice si tiene pinta de haber salido
 * mal. Son dos preguntas distintas y por eso son dos ficheros.
 *
 * ── POR QUÉ HACE FALTA ──────────────────────────────────────────────────────
 * Ese trozo NO se queda en casa. Viaja al atleta pegado al primer paso del
 * entreno en intervals.icu (`pegarContextoAlPrimerPaso`) y cerrando los laps en
 * lo que el entrenador copia para TrainingPeaks (`workoutToTrainingPeaks`). O
 * sea que si sale mal, sale mal EN EL RELOJ.
 *
 * Y sale mal a menudo. Medido sobre sus 602 sesiones de nado/bici/carrera del
 * histórico crudo (`scripts/eval/_contexto-calidad-y-custom.ts`, 2026-08-28):
 * de las **273** en las que el parser separa serie y contexto, **212 (77,7%)**
 * traen alguna de estas dos señales y **61 (22,3%)** salen limpias.
 *
 *   · TRAGA MEDIDA (192, 70,3%) — el contexto trae zona (`Z1`…`Z8`) o cifras.
 *     Eso era serie, no prosa: `2X 4x100 tubo pa Z1 400 AL. 25 ESP-75 Z1`
 *     entero acabó de «contexto».
 *   · QUEDA COLGADO (36, 13,2%) — empieza o acaba en palabra suelta:
 *     `10x300 variando material en Z1` → «variando material en».
 *
 * ── LA SEÑAL QUE SE CAYÓ, Y POR QUÉ ─────────────────────────────────────────
 * Hubo una tercera —«el contexto ocupa la mitad o más del texto»— y se midió
 * antes de quedarse: su aporte PROPIO (casos que las otras dos no cazaban ya)
 * era **20 de 273, y los 20 eran buenos**: `2x10' entreumbrales` →
 * «entreumbrales», `4x5'Z5/5' acompañando pedales` → «acompañando pedales».
 * Prosa correcta sobre una serie corta. Disparaba además con su propio caso
 * canónico, `6x8’ PZ4, subiendo puerto`. Una señal cuyos únicos aciertos
 * exclusivos son falsos positivos no avisa: cansa. Fuera.
 *
 * ── PURO Y SIN PARSER, A PROPÓSITO ──────────────────────────────────────────
 * Toma DOS CADENAS y ya. No importa `parser.ts` (~2.900 líneas) ni
 * `contexto-ejecucion.ts` (que sí lo importa), así que puede vivir en un
 * componente de cliente — que es justo donde hace falta: el aviso tiene que
 * salir en la pantalla donde él mira lo que va a copiar, ANTES de copiarlo.
 *
 * ── QUÉ NO HACE ─────────────────────────────────────────────────────────────
 * No corrige, no bloquea y no tira nada. Son SEÑALES, no un veredicto: hay
 * contextos con cifras que están perfectos (`respirando C/3`). Quien manda es
 * él mirándolo, y para eso hay que enseñárselo.
 */

/** Las dos señales, cada una por su lado. Nunca un booleano único. */
export interface SenalesDeContexto {
  /** Trae zona (`Z4`) o cifras: se llevó medida que era de la serie. */
  tragaMedida: boolean;
  /** Empieza o acaba en palabra suelta: la frase está partida. */
  quedaColgado: boolean;
}

/**
 * Palabras que, solas al principio o al final, delatan una frase cortada por
 * la mitad. Preposiciones, artículos y conjunciones: ninguna de ellas puede
 * cerrar ni abrir una instrucción entera («variando material **en**»).
 */
const COLGANTES = new Set([
  "en", "de", "a", "con", "por", "para", "y", "o", "e", "u",
  "el", "la", "lo", "los", "las", "un", "una", "unos", "unas",
  "al", "del", "que", "se", "su", "sus", "sin", "sobre", "entre", "hasta",
]);

/** Las señales de un contexto, o `null` si no hay contexto que mirar. */
export function senalesDeContexto(contexto: string | null | undefined): SenalesDeContexto | null {
  const texto = contexto?.trim();
  if (!texto) return null;

  const palabras = texto
    .toLowerCase()
    // El separador que el parser usa entre trozos (` · `) y la puntuación no
    // son palabras: si contaran, un contexto que acaba en punto nunca podría
    // detectarse como colgado.
    .replace(/[·.,;:()[\]/\-–—"'’]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return {
    tragaMedida: /\bZ[1-8]\b/i.test(texto) || /\d/.test(texto),
    quedaColgado:
      palabras.length > 0 &&
      (COLGANTES.has(palabras[0]!) || COLGANTES.has(palabras[palabras.length - 1]!)),
  };
}

/** ¿Alguna señal? `false` también cuando no hay contexto: no hay nada que avisar. */
export function contextoEsSospechoso(contexto: string | null | undefined): boolean {
  const s = senalesDeContexto(contexto);
  return s !== null && (s.tragaMedida || s.quedaColgado);
}

/**
 * El aviso para la pantalla, en su idioma y TUTEÁNDOLE, o `null` si no hay
 * nada que decir.
 *
 * Dice las señales que hay, no una frase genérica: «revisa el contexto» no se
 * puede accionar, «se ha llevado medida de la serie» sí. Y termina siempre
 * diciendo DÓNDE acaba eso, porque el aviso sin la consecuencia se ignora.
 */
export function avisoDeContexto(contexto: string | null | undefined): string | null {
  const s = senalesDeContexto(contexto);
  if (!s) return null;

  const motivos: string[] = [];
  // «trae medida que no ha entrado en la serie» y no «se ha llevado medida de
  // la serie»: lo segundo afirma que el corte estuvo mal, y hay casos suyos
  // donde no lo está — `95%RZ6` es notación legítima que el parser no sabe
  // medir, así que acaba aquí con razón. Lo que SÍ es cierto siempre es que
  // esa medida se ha quedado fuera de lo que ejecuta el reloj, y eso es lo que
  // él tiene que mirar.
  if (s.tragaMedida) motivos.push("trae medida —zonas o cifras— que no ha entrado en la serie");
  if (s.quedaColgado) motivos.push("se corta a mitad de frase");
  if (motivos.length === 0) return null;

  return `Esto lo hemos separado nosotros de tu texto y ${motivos.join(" y ")}. Tal cual está le llega a tu atleta pegado al primer paso.`;
}
