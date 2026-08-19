/**
 * MODIFICAR UN CALENTAMIENTO DE BICI O CARRERA — en su CONJUNTO, no tramo a
 * tramo. Espejo de `lib/ai/swim/warmup-modification.ts` en la unidad correcta:
 * **SEGUNDOS**.
 *
 * El agente recibe la pieza ENTERA (más la lectura que hizo de ella) y devuelve
 * la pieza ENTERA reescrita en su notación. No se le pide que parchee un tramo:
 * un calentamiento es una unidad y quitarle tiempo cambia el reparto de todos
 * sus tramos.
 *
 * ── TRES INSTRUCCIONES, NO CINCO — Y POR QUÉ FALTAN LAS OTRAS DOS ────────────
 * En natación hay cinco. Aquí hay tres, y las dos que faltan no se han olvidado:
 *
 *   · **`cambiar_foco_tecnico` NO EXISTE en bici/carrera.** Porque no hay técnica
 *     que enfocar: 0 tramos de técnica en 147 sesiones de bici y 1 en 228 de
 *     carrera (medido sobre su histórico). Ofrecer la instrucción sería invitar
 *     al agente a inventar un papel que él no escribe — y `comprobarCalentamiento`
 *     lo marcaría acto seguido como regla DURA rota. Una instrucción cuyo único
 *     efecto posible es romper la doctrina no es una instrucción.
 *   · **`sin_poyete` NO EXISTE en bici/carrera.** El poyete es el bloque de
 *     salida de una PISCINA. Aquí no hay instalación que carezca de él.
 *
 * Las tres que quedan son las que se pueden verificar con NÚMEROS
 * (`verificarInstruccionBikeRun`). Una instrucción sin forma de medirla no
 * entraría en esta lista.
 *
 * ── DÓNDE ESTÁ LA LÍNEA (su doctrina, separada) ──────────────────────────────
 * INNEGOCIABLE ⇒ SE RECHAZA. Z1 no lleva aproximación, nunca 3 aproximaciones,
 * bici/carrera SIN TÉCNICA. Todo eso lo ejecuta `comprobarCalentamiento`
 * (`lib/library/warmup-checks.ts`) SOBRE LA SALIDA. Y se dice si la regla ya
 * venía rota de su pieza original o la ha roto el agente, porque no es lo mismo.
 *
 * VARIACIÓN ⇒ SE INFORMA. La banda de tamaño (por ZONA del principal ×
 * `factorNivelCalentamiento`, sus dos calibraciones del 2026-08-16) es FORMA:
 * sale como aviso, nunca como rechazo.
 *
 * ── LO QUE NO SE CONFÍA ──────────────────────────────────────────────────────
 * Que la instrucción se haya CUMPLIDO se mide con números, no se cree. Y el DIFF
 * por tramos se recalcula comparando textos, sin fiarse de la etiqueta `cambio`
 * que el propio modelo se pone (que también se contrasta).
 *
 * NO ESCRIBE NADA salvo `ai_usage`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";

import type { Database } from "@/lib/database.types";
import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage, type CosteDeLlamada } from "@/lib/ai/usage-recorder";
import {
  BIKE_RUN_WARMUP_SCALING,
  MAX_SERIES_ACTIVACION,
  ZONA_MINIMA_CON_ACTIVACION,
  bandaPorZonaBiciCarrera,
  factorNivelCalentamiento,
  notaDeRatioEnDisputa,
  numeroDeZona,
  pideActivacion,
  type BandaPorZona,
} from "@/lib/library/warmup-doctrine";
import { bandaDeCalentamiento } from "@/lib/library/warmup-cooldown-resolver";
import {
  comprobarCalentamiento,
  esSerieDeActivacion,
  zonaMaximaDelTexto,
  type Comprobacion,
  type SerieCalentamiento,
} from "@/lib/library/warmup-checks";
import {
  briefDeVariante,
  comprobarPartesDeLaPieza,
  exencionesDeLaVariante,
  type ContextoDeVariante,
  type JuicioDePartes,
} from "@/lib/library/warmup-variants";
import {
  leerTramo,
  mencionaTecnica,
  type DisciplinaTiempo,
} from "@/lib/ai/bike/warmup-proposals";
import {
  NOTACION_DEL_ENTRENADOR_TIEMPO,
  PAPELES_TRAMO_BIKE_RUN,
  papelParaDoctrinaBikeRun,
  segundosDeTrabajoDelTexto,
  segundosDelTexto,
  type LecturaCalentamientoBikeRun,
  type PapelTramoBikeRun,
  type TramoLeidoBikeRun,
} from "@/lib/ai/bike/warmup-understanding";
// Agnósticos de disciplina, se importan en vez de copiarse (ver la nota del
// mismo import en `warmup-understanding.ts`).
import {
  limpiarSeparadoresDeImportacion,
  normalizarParaComparar,
} from "@/lib/ai/swim/warmup-understanding";
import { repeticionesDelTexto } from "@/lib/ai/swim/warmup-modification";

type Db = SupabaseClient<Database>;

/* ========================================================================== */
/* Las instrucciones REALES del producto                                      */
/* ========================================================================== */

/**
 * LAS TRES QUE EL ENTRENADOR PULSA. Es la lista que valida la action del panel
 * (`app/(app)/library/warmup-agent-actions.ts`), así que no se amplía sin
 * ampliar también la pantalla — lo que emite la composición de variantes vive en
 * la lista de abajo.
 */
export const CLAVES_INSTRUCCION_BIKE_RUN = [
  "menos_tiempo",
  "mas_continuo",
  "escalar_a_nivel",
] as const;

export type ClaveInstruccionBikeRun = (typeof CLAVES_INSTRUCCION_BIKE_RUN)[number];

/**
 * LO QUE EMITE LA COMPOSICIÓN DE VARIANTES, no un botón. Ver la nota gemela en
 * `lib/ai/swim/warmup-modification.ts`: `escalar_a_variante` necesita un contexto
 * (destino, tope de la parte intensa, política de recorte, permiso de banda) que
 * un desplegable no sabría rellenar.
 */
export const CLAVES_INSTRUCCION_DE_VARIANTE_BIKE_RUN = ["escalar_a_variante"] as const;

export type ClaveInstruccionDeVarianteBikeRun =
  (typeof CLAVES_INSTRUCCION_DE_VARIANTE_BIKE_RUN)[number];

/** Todo lo que el motor de bici/carrera sabe ejecutar. */
export type ClaveInstruccionAceptadaBikeRun =
  | ClaveInstruccionBikeRun
  | ClaveInstruccionDeVarianteBikeRun;

export interface InstruccionDeAdaptacionBikeRun {
  clave: ClaveInstruccionAceptadaBikeRun;
  etiqueta: string;
  /** ¿Necesita un argumento (el nivel)? */
  pideArgumento: boolean;
  /** Lo que se le dice al modelo. */
  brief: (argumento?: string | null) => string;
}

export const INSTRUCCIONES_BIKE_RUN: Readonly<
  Record<ClaveInstruccionAceptadaBikeRun, InstruccionDeAdaptacionBikeRun>
> = {
  menos_tiempo: {
    clave: "menos_tiempo",
    etiqueta: "Menos tiempo",
    pideArgumento: false,
    brief: () =>
      "QUITA UN POCO. El atleta tiene menos tiempo hoy: recorta el calentamiento manteniendo su forma y su intención. " +
      "Se recorta acortando la ENTRADA (que es el tramo largo) o bajando repeticiones de la aproximación — no encogiendo la notación hasta que no se reconozca. " +
      "Conserva SIEMPRE la entrada: sus calentamientos de bici y carrera empiezan todos rodando suave. El recorte tiene que NOTARSE en el total.",
  },
  mas_continuo: {
    clave: "mas_continuo",
    etiqueta: "Más continuo",
    pideArgumento: false,
    brief: () =>
      "MÁS CONTINUO. Mismo trabajo, menos paradas: junta las repeticiones cortas en tramos más largos (p.ej. 8x30\" pasa a 4x1' o a 2x2'), respetando la zona de cada tramo. " +
      "La duración total NO tiene que bajar: lo que cambia es el troceado. Menos repeticiones y más largas. " +
      "OJO: si al juntar repeticiones borras los descansos, el reloj total baja aunque el trabajo no — súbele la duración de trabajo para compensarlo.",
  },
  escalar_a_nivel: {
    clave: "escalar_a_nivel",
    etiqueta: "Escalar a nivel",
    pideArgumento: true,
    brief: (arg) =>
      `ESCALA la pieza al nivel ${arg ?? "N?"}. El nivel adapta TODO el volumen del calentamiento (su corrección del 2026-08-16), no solo la aproximación. ` +
      "Abajo (N1-N3): entrada más corta, menos repeticiones en la aproximación y descansos más largos. Arriba (N8-N10): entrada más larga y más repeticiones. " +
      "Se escala moviendo los minutos de la entrada y las repeticiones de la aproximación, no desfigurando la notación.",
  },
  /**
   * CONSTRUIR UNA DE LAS TRES VARIANTES. Espejo exacto de la de natación: no es
   * «escalar a nivel» con otro número, porque la diferencia está en QUÉ PARTE de
   * la pieza se mueve. Aquí la parte intensa se llama APROXIMACIÓN y la mecánica
   * es mover los minutos de la entrada, pero la regla —la larga crece solo en
   * rodaje suave— es la misma y se escribe una sola vez (`briefDeVariante`).
   */
  escalar_a_variante: {
    clave: "escalar_a_variante",
    etiqueta: "Construir la variante",
    pideArgumento: true,
    brief: (arg) =>
      `CONSTRUYE LA VARIANTE ${arg?.toUpperCase() ?? "(sin especificar)"} de este calentamiento. ` +
      "Las reglas concretas —qué parte crece, cuál no se toca y con qué mecánica— van abajo, en la sección de la variante. " +
      "Si esa sección no está, NO adivines el tamaño: devuelve la pieza tal cual y dilo en el resumen.",
  },
};

/**
 * El nivel N1-N10 que pide `escalar_a_nivel`, leído del argumento (`"N3"`,
 * `"3"`, `"nivel 3"`). `null` si no se puede leer — y entonces NO se inventa:
 * se cae al nivel del atleta y se dice.
 */
export function nivelDeLaInstruccion(argumento: string | null | undefined): number | null {
  if (!argumento) return null;
  const m = /(\d{1,2})/.exec(argumento);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 10 ? n : null;
}

/* ========================================================================== */
/* Medidas deterministas sobre un texto suyo                                  */
/* ========================================================================== */

/**
 * Total (s) de una lista de tramos, DICIENDO de dónde sale cada número.
 *
 * El respaldo por regex hace falta (un tramo que el modelo devuelve sin segundos
 * no puede valer 0), pero MEZCLARLO en silencio miente: en natación la misma
 * pieza llegó a salir con dos cifras distintas en dos secciones del mismo
 * volcado por esto. Aquí el llamante sabe qué tramos midió la regex.
 */
export function totalSegundosConFuente(
  tramos: readonly { texto: string; segundos: number | null }[],
): { total: number | null; medidosPorRegex: string[] } {
  const medidosPorRegex: string[] = [];
  let v = 0;
  for (const t of tramos) {
    if (t.segundos != null) {
      v += t.segundos;
      continue;
    }
    const s = segundosDelTexto(t.texto);
    if (s != null) {
      v += s;
      medidosPorRegex.push(t.texto);
    }
  }
  return { total: v > 0 ? v : null, medidosPorRegex };
}

/** Total (s) de una lista de tramos, midiendo el texto si no traen número. */
export function totalSegundos(
  tramos: readonly { texto: string; segundos: number | null }[],
): number | null {
  return totalSegundosConFuente(tramos).total;
}

/** Tiempo de TRABAJO (sin descansos) de una lista de tramos. `null` si no se mide. */
export function totalSegundosDeTrabajo(
  tramos: readonly { texto: string }[],
): number | null {
  let v = 0;
  let visto = false;
  for (const t of tramos) {
    const s = segundosDeTrabajoDelTexto(t.texto);
    if (s == null) continue;
    v += s;
    visto = true;
  }
  return visto && v > 0 ? v : null;
}

/** Segundos por repetición de la pieza entera: el índice de CONTINUIDAD. */
export function indiceDeContinuidadBikeRun(
  tramos: readonly { texto: string; segundos: number | null }[],
): number | null {
  const seg = tramos.reduce((a, t) => a + (t.segundos ?? segundosDelTexto(t.texto) ?? 0), 0);
  const reps = tramos.reduce((a, t) => a + repeticionesDelTexto(t.texto), 0);
  if (!(seg > 0) || !(reps > 0)) return null;
  return Math.round(seg / reps);
}

/**
 * Zona PICO de una lista de tramos (la mayor que toque el texto o la declarada).
 * `null` si ninguno declara zona. Lee también la forma de potencia (`PZ6`).
 */
export function zonaPicoDeTramosBikeRun(
  tramos: readonly { texto: string; zona: string | null }[],
): number | null {
  let max: number | null = null;
  for (const t of tramos) {
    const z = zonaMaximaDelTexto(`${t.zona ?? ""} ${t.texto}`);
    const n = z ? Number(z.slice(1)) : null;
    if (n != null && (max == null || n > max)) max = n;
  }
  return max;
}

/** Un tramo tal y como lo miden las funciones de este módulo. */
export interface TramoMedibleBikeRun {
  texto: string;
  segundos: number | null;
  /** Papel leído. Si falta, manda la ZONA del texto — que es lo que mira la doctrina. */
  papel?: PapelTramoBikeRun;
  zona?: string | null;
  /**
   * De qué tramo SUYO sale este. Solo lo traen los tramos de DESPUÉS, y es lo
   * que permite comprobar que ninguna parte ha desaparecido y que nada se ha
   * inventado (`comprobarPartesDeLaPieza`). `null`/ausente en los de antes.
   */
  procedeDe?: string | null;
}

/**
 * SEGUNDOS DE APROXIMACIÓN de una pieza — el número que decide si la variante
 * larga ha crecido donde debía.
 *
 * Espejo de `cantidadDeActivacion` en natación, y por el mismo motivo: sin este
 * número, *«la larga crece solo en rodaje suave»* es una frase que nadie
 * comprueba. No se fía de la etiqueta — un tramo que el modelo llame `entrada`
 * pero cuyo texto toque Z3+ cuenta igual.
 *
 * `0` es legítimo (una pieza de rodaje sin aproximación); `null` significa que
 * hay trabajo intenso y no se ha podido medir, que no es lo mismo.
 */
export function cantidadDeAproximacion(
  tramos: readonly TramoMedibleBikeRun[],
): number | null {
  let v = 0;
  for (const t of tramos) {
    const zona = zonaMaximaDelTexto(`${t.zona ?? ""} ${t.texto}`);
    const papel = papelParaDoctrinaBikeRun(t.papel ?? "sin_declarar", t.zona ?? null, t.texto);
    if (!esSerieDeActivacion({ texto: t.texto, papel, zona, cantidad: null })) continue;
    const s = t.segundos ?? segundosDelTexto(t.texto);
    if (s == null) return null;
    v += s;
  }
  return v;
}

/**
 * QUÉ TRAMOS son la parte intensa — los mismos que suma `cantidadDeAproximacion`,
 * pero por su texto. Gemelo de `textosDeActivacion` en natación y por el mismo
 * motivo: las dos exenciones declaradas del juicio de reparto necesitan la
 * LISTA, y derivarla del mismo detector es lo que impide que dos criterios de
 * «qué es intenso» acaben discrepando.
 */
export function textosDeAproximacion(tramos: readonly TramoMedibleBikeRun[]): string[] {
  return tramos
    .filter((t) => {
      const zona = zonaMaximaDelTexto(`${t.zona ?? ""} ${t.texto}`);
      const papel = papelParaDoctrinaBikeRun(t.papel ?? "sin_declarar", t.zona ?? null, t.texto);
      return esSerieDeActivacion({ texto: t.texto, papel, zona, cantidad: null });
    })
    .map((t) => t.texto);
}

/** Palabras con contenido (≥4 letras, sin acentos) de un matiz de terreno suyo. */
function palabrasDeMatiz(s: string | null | undefined): string[] {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
}

/* ========================================================================== */
/* La banda: por ZONA (lo bueno) o por ratio (el respaldo)                    */
/* ========================================================================== */

export interface BandaResuelta {
  banda: { min: number; max: number; objetivo: number };
  /** `"zona"` = la banda buena; `"ratio"` = el respaldo, porque no consta la zona. */
  fuente: "zona" | "ratio";
  /** La banda por zona entera con su procedencia (literatura). `null` si fue el ratio. */
  porZona: BandaPorZona | null;
}

/**
 * Resuelve la banda de tamaño de un calentamiento de bici/carrera.
 *
 * SU DECISIÓN (2026-08-16): el eje correcto aquí es la **ZONA del principal**, no
 * su tamaño — el tamaño del principal es mal predictor y la intensidad es la
 * buena. `bandaPorZonaBiciCarrera` es la fuente; `BIKE_RUN_WARMUP_SCALING` solo
 * entra cuando la zona NO consta, y entonces se DICE de dónde salió el número.
 *
 * No se recalibra nada aquí: estos parámetros los mueve el entrenador.
 */
export function resolverBandaBikeRun(
  mainZone: string | null | undefined,
  mainDurationS: number | null | undefined,
): BandaResuelta | null {
  const porZona = bandaPorZonaBiciCarrera(mainZone);
  if (porZona) {
    return {
      banda: { min: porZona.min, max: porZona.max, objetivo: porZona.objetivo },
      fuente: "zona",
      porZona,
    };
  }
  const respaldo = bandaDeCalentamiento(mainDurationS ?? null, BIKE_RUN_WARMUP_SCALING);
  if (!respaldo) return null;
  return { banda: respaldo, fuente: "ratio", porZona: null };
}

/**
 * El objetivo de la banda ajustado por NIVEL. Su corrección del 2026-08-16: el
 * nivel multiplica TODO el volumen del calentamiento, no solo la aproximación.
 * Se clampea a [min, max] de la banda para que el factor no saque a la pieza de
 * la banda que él eligió.
 */
export function objetivoConNivelBikeRun(
  banda: { min: number; max: number; objetivo: number } | null,
  nivel: number | null | undefined,
): number | null {
  if (!banda) return null;
  const factor = factorNivelCalentamiento(nivel);
  return Math.round(Math.min(Math.max(banda.objetivo * factor, banda.min), banda.max));
}

/* ========================================================================== */
/* Tipos                                                                      */
/* ========================================================================== */

export interface TramoModificadoBikeRun {
  texto: string;
  papel: PapelTramoBikeRun;
  segundos: number | null;
  zona: string | null;
  /** `textoOriginal` del tramo del que procede, si procede de alguno. */
  procedeDe: string | null;
  /** Lo que DICE el modelo que ha hecho. Se contrasta, no se cree. */
  cambioDeclarado: "conservado" | "modificado" | "anadido";
  /** Lo que se MIDE comparando textos. */
  cambioMedido: "conservado" | "modificado" | "anadido";
}

export interface FilaDiffBikeRun {
  antes: string | null;
  despues: string | null;
  cambio: "conservado" | "modificado" | "anadido" | "quitado";
  segundosAntes: number | null;
  segundosDespues: number | null;
}

export interface VerificacionInstruccionBikeRun {
  clave: ClaveInstruccionAceptadaBikeRun;
  etiqueta: string;
  argumento: string | null;
  /** `null` = no se puede medir (y se dice por qué). */
  cumplida: boolean | null;
  /** Qué se ha medido, con los dos números. */
  detalle: string;
  medidaAntes: string | null;
  medidaDespues: string | null;
  /**
   * ¿Sobrevive cada parte de su pieza y se mantiene el reparto? Solo lo trae
   * `escalar_a_variante`; ausente en las otras instrucciones. Viaja entero
   * porque quien pinta las tres variantes tiene que poder decir CUÁL parte se
   * perdió, no solo que algo falló.
   */
  partes?: JuicioDePartes | null;
}

export type EstadoModificacionBikeRun = "aceptada" | "aceptada_con_reparos" | "rechazada";

export interface ResultadoModificacionBikeRun {
  disciplineCode: DisciplinaTiempo;
  estado: EstadoModificacionBikeRun;
  instruccion: { clave: ClaveInstruccionAceptadaBikeRun; etiqueta: string; argumento: string | null };
  textoAntes: string;
  /** La pieza ENTERA reescrita, en su notación. */
  textoDespues: string;
  tramosDespues: TramoModificadoBikeRun[];
  totalAntes: number | null;
  totalDespues: number | null;
  /** Banda de tamaño de SU doctrina, con la fuente de la que salió. */
  banda: BandaResuelta | null;
  objetivoConNivel: number | null;
  /** El nivel con el que se ha calculado el objetivo (el del argumento, o el del atleta). */
  nivelAplicado: number | null;
  /** La doctrina EJECUTADA sobre la salida. */
  comprobaciones: Comprobacion[];
  /** La misma doctrina sobre SU pieza original, para saber qué venía ya roto. */
  comprobacionesAntes: Comprobacion[];
  /** Reglas duras en rojo que YA lo estaban antes de tocar nada. */
  durasHeredadas: string[];
  /** Reglas duras que ha roto la modificación. */
  durasIntroducidas: string[];
  verificacion: VerificacionInstruccionBikeRun;
  diff: FilaDiffBikeRun[];
  resumenDelCambio: string;
  loQueNoHeTocado: string;
  motivoRechazo: string | null;
  avisos: string[];
  /** Lo que costó la llamada (null con `generate` inyectado o si no se pudo calcular). */
  coste: CosteDeLlamada | null;
  /** Milisegundos de la llamada al modelo, medidos AQUÍ (no en el navegador). */
  latenciaMs: number;
}

/* ========================================================================== */
/* Schema del modelo                                                          */
/* ========================================================================== */

const TramoModificadoSchema = z.object({
  texto: z.string().min(1).max(400).describe("El tramo en la notación del entrenador."),
  papel: z.enum(PAPELES_TRAMO_BIKE_RUN),
  segundos: z.number().int().min(0).max(36000).nullable(),
  zona: z.string().max(12).nullable(),
  procedeDe: z
    .string()
    .max(400)
    .nullable()
    .describe("El textoOriginal del tramo de partida del que sale este, o null si es nuevo."),
  cambio: z.enum(["conservado", "modificado", "anadido"]),
});

const SalidaModificarSchema = z.object({
  tramos: z.array(TramoModificadoSchema).min(1).max(8),
  resumenDelCambio: z.string().min(1).max(700),
  loQueNoHeTocado: z.string().min(1).max(700),
});

export type SalidaDelModeloModificarBikeRun = z.infer<typeof SalidaModificarSchema>;

/* ========================================================================== */
/* Prompt                                                                     */
/* ========================================================================== */

export const SISTEMA_MODIFICAR_BIKE_RUN = `Eres el propio entrenador de triatlón ADAPTANDO un calentamiento de ciclismo o carrera que escribió él mismo. Ya lo has leído entero: ahora lo reescribes ENTERO, no parcheas un trozo.

LA UNIDAD ES EL TIEMPO. Ni metros, ni piscina, ni material, ni estilos.

${NOTACION_DEL_ENTRENADOR_TIEMPO}

LO QUE NO PUEDES ROMPER (doctrina suya, se comprueba después sobre lo que devuelvas):
- **CERO TÉCNICA.** En 147 sesiones de bici tiene 0 tramos de técnica y en 228 de carrera, 1. No escribas técnica, ni drills, ni educativos, ni movilidad, ni trabajo de cadencia. Aquí no existe.
- Si el principal va en Z1, NO hay aproximación: no hay salto que preparar. De Z${ZONA_MINIMA_CON_ACTIVACION} en adelante, sí.
- Nunca más de ${MAX_SERIES_ACTIVACION} tramos de aproximación.
- Lo que no es aproximación se queda en Z1-Z2.

LO QUE NO DEBES HACER:
- NO normalices la estructura ni impongas una plantilla. Sus calentamientos de bici y carrera son 1,5 tramos de media: entrada y, si toca, aproximación. No los infles.
- NO reescribas lo que la instrucción no te obliga a tocar. Un tramo que la adaptación no afecta se devuelve LITERAL y marcado "conservado".
- NO añadas intensidad que nadie te ha pedido: si la instrucción no habla de subir la zona, no la subas.
- NO tires el matiz de terreno que él haya puesto ("cuesta 5-7%", "en llano") salvo que la instrucción lo pida.

SALIDA:
- "tramos": la pieza ENTERA, en orden, cada uno con su papel y sus segundos (repeticiones y descansos incluidos).
- "procedeDe": el texto original del tramo del que sale, copiado tal cual, o null si es nuevo.
- "cambio": "conservado" solo si el texto es IDÉNTICO al original. Si has tocado un carácter, es "modificado".
- "resumenDelCambio": 1-3 frases, qué has cambiado y por qué.
- "loQueNoHeTocado": 1-2 frases, qué se ha conservado a propósito.`;

export interface ModificarBikeRunParams {
  /** El calentamiento entero, tal y como lo escribió él. */
  textoCrudo: string;
  /** Ciclismo o carrera: decide con qué disciplina se parsea y se juzga. */
  disciplineCode: DisciplinaTiempo;
  /** La lectura holística de esa pieza (`entenderCalentamientoBikeRun`). */
  lectura: LecturaCalentamientoBikeRun;
  instruccion: { clave: ClaveInstruccionAceptadaBikeRun; argumento?: string | null };
  /** Zona del principal: manda sobre la aproximación Y sobre la banda de tamaño. */
  mainZone: string | null;
  /** Duración (s) del principal — solo hace falta para la banda de RESPALDO. */
  mainDurationS?: number | null;
  levelN?: number | null;
  /**
   * La variante que hay que CONSTRUIR. Obligatorio de facto con
   * `escalar_a_variante`: sin ella el agente no sabe el destino ni qué parte
   * puede tocar, y el prompt se lo dice en vez de dejarle adivinar.
   */
  variante?: ContextoDeVariante | null;
}

export function construirPromptModificarBikeRun(params: ModificarBikeRunParams): string {
  const inst = INSTRUCCIONES_BIKE_RUN[params.instruccion.clave];
  const arg = params.instruccion.argumento ?? null;
  const disciplina = params.disciplineCode === "ciclismo" ? "CICLISMO" : "CARRERA";
  const l: string[] = [
    "## El calentamiento, tal y como lo escribió el entrenador",
    "",
    "```",
    params.textoCrudo.trim(),
    "```",
    "",
    "## Cómo lo has leído (tu propia lectura, no la discutas: úsala)",
    "",
    params.lectura.lecturaGlobal,
    "",
  ];

  for (const [i, t] of params.lectura.tramos.entries()) {
    l.push(
      `${i + 1}. [${t.papel}] «${t.textoOriginal}»` +
        `${t.segundos != null ? ` — ${t.segundos} s` : ""}` +
        `${t.zona ? ` · ${t.zona}` : ""}` +
        `${t.matizDeTerreno ? ` · terreno: ${t.matizDeTerreno}` : ""}`,
    );
  }
  l.push("");
  if (params.lectura.esProgresionDeZona) {
    l.push(
      "⚠ Esta pieza PROGRESA en zona de un tramo al siguiente. Es su forma dominante (`50'Z1 + 4x1'Z5`): consérvala.",
      "",
    );
  }

  l.push("## El entreno para el que calienta");
  l.push(`- Disciplina: ${disciplina}`);
  l.push(`- Zona de la serie principal: ${params.mainZone ?? "(no consta)"}`);
  if (params.mainDurationS) {
    l.push(
      `- Duración del principal: ${Math.round(params.mainDurationS / 60)}' (${params.mainDurationS} s)`,
    );
  }
  if (params.levelN != null) l.push(`- Nivel del atleta: N${params.levelN}`);
  l.push("");

  const nivelParaObjetivo =
    (params.instruccion.clave === "escalar_a_nivel" ? nivelDeLaInstruccion(arg) : null) ??
    params.levelN ??
    null;
  const resuelta = resolverBandaBikeRun(params.mainZone, params.mainDurationS);
  if (resuelta) {
    const objetivo = objetivoConNivelBikeRun(resuelta.banda, nivelParaObjetivo);
    const factor = factorNivelCalentamiento(nivelParaObjetivo);
    l.push(
      "## Tamaño de referencia (ORIENTACIÓN, no muro)",
      resuelta.fuente === "zona"
        ? `Banda por ZONA del principal: ${resuelta.banda.min}-${resuelta.banda.max} s (${Math.round(
            resuelta.banda.min / 60,
          )}'-${Math.round(resuelta.banda.max / 60)}'), objetivo ${resuelta.banda.objetivo} s. Procedencia: ${
            resuelta.porZona?.procedencia ?? "—"
          }.`
        : `La zona del principal NO consta, así que la banda sale del RATIO de respaldo: ${resuelta.banda.min}-${resuelta.banda.max} s, objetivo ${resuelta.banda.objetivo} s. Es el número más flojo de los dos.`,
      `Ajustado a N${nivelParaObjetivo ?? "?"} (factor ${factor.toFixed(2)} sobre TODO el volumen) da ~${objetivo} s (${Math.round(
        (objetivo ?? 0) / 60,
      )}').`,
      "Salirse de la banda es FORMA, no falta: si la instrucción lo pide, sálte. Solo se te avisará.",
      "",
    );
    if (resuelta.porZona?.priming) {
      l.push(`Lo que esta zona pide al final: ${resuelta.porZona.priming}.`, "");
    }
    if (resuelta.porZona?.opcional) {
      l.push(
        "En esta zona la pieza de calentamiento es OPCIONAL: el inicio progresivo de la propia sesión ya calienta. No la infles.",
        "",
      );
    }
  }

  l.push("## La instrucción del entrenador");
  l.push("");
  l.push(`**${inst.etiqueta}${arg ? `: ${arg}` : ""}** — ${inst.brief(arg)}`);
  l.push("");

  // LA VARIANTE, con SU regla de forma. No cabe en el `brief` (lleva destino,
  // tope de la parte intensa, política de recorte y procedencia), y cada uno de
  // esos campos cambia lo que el agente puede tocar.
  if (params.variante) {
    const v = params.variante;
    const totalActual = totalSegundos(
      params.lectura.tramos.map((t) => ({ texto: t.textoOriginal, segundos: t.segundos })),
    );
    l.push(`## La variante que hay que construir: ${v.etiqueta.toUpperCase()}`);
    l.push("");
    l.push(
      `Papel: ${v.papel === "referencia" ? "**LA REFERENCIA del bloque** (la que el atleta hace casi siempre)" : "EXCEPCIÓN — se pide con motivo, no sale sola"}.`,
    );
    l.push("");
    l.push(briefDeVariante(v, params.disciplineCode, totalActual));
    l.push("");
    l.push(`De dónde sale el destino: ${v.procedencia}`);
    if (v.bandaSuperada) {
      l.push("");
      l.push(
        `Este tamaño SE SALE de la banda por defecto ${v.bandaSuperada.direccion === "por_debajo" ? "por debajo" : "por encima"} y es A PROPÓSITO: ${v.bandaSuperada.motivo} No lo corrijas hacia la banda.`,
      );
    }
    l.push("");
  }

  l.push("## Tarea");
  l.push(
    "Devuelve el calentamiento ENTERO adaptado. Lo que la instrucción no obligue a tocar se conserva LITERAL.",
  );

  return l.join("\n");
}

/* ========================================================================== */
/* Verificación DETERMINISTA de que la instrucción se ha cumplido             */
/* ========================================================================== */

/**
 * ¿Se ha hecho lo que se pidió? Con números, no con la palabra del modelo.
 *
 * Cada rama puede salir `true` Y `false` sobre entradas reales — una comprobación
 * que solo puede aprobar no comprueba nada.
 */
export function verificarInstruccionBikeRun(
  clave: ClaveInstruccionAceptadaBikeRun,
  argumento: string | null,
  antes: readonly TramoMedibleBikeRun[],
  despues: readonly TramoMedibleBikeRun[],
  contexto: {
    objetivoConNivel?: number | null;
    variante?: ContextoDeVariante | null;
    /**
     * ¿La zona del principal EXIGE aproximación? (`pideActivacion(mainZone)`).
     * `null` = no consta la zona, y entonces no se sabe.
     */
    activacionObligatoria?: boolean | null;
    /**
     * Bici o carrera. Solo lo mira `exencionesDeLaVariante`, para decir
     * «aproximación» y no «activación». Por defecto `carrera`, que es la que
     * más piezas tiene; las dos dan la misma palabra.
     */
    disciplineCode?: DisciplinaTiempo;
  } = {},
): VerificacionInstruccionBikeRun {
  const inst = INSTRUCCIONES_BIKE_RUN[clave];
  const base = { clave, etiqueta: inst.etiqueta, argumento };
  const tAntes = totalSegundos(antes);
  const tDespues = totalSegundos(despues);
  const min = (s: number) => `${Math.round(s / 60)}'`;

  switch (clave) {
    case "menos_tiempo": {
      if (tAntes == null || tDespues == null) {
        return {
          ...base,
          cumplida: null,
          detalle: "No se han podido medir los segundos de una de las dos versiones.",
          medidaAntes: tAntes != null ? `${tAntes} s` : null,
          medidaDespues: tDespues != null ? `${tDespues} s` : null,
        };
      }
      const bajo = tDespues < tAntes;
      return {
        ...base,
        cumplida: bajo,
        detalle: bajo
          ? `El total ha bajado de ${tAntes} s (${min(tAntes)}) a ${tDespues} s (${min(
              tDespues,
            )}): −${tAntes - tDespues} s, −${Math.round(((tAntes - tDespues) / tAntes) * 100)}%.`
          : `Se pidió QUITAR y el total ha ido de ${tAntes} s a ${tDespues} s: no ha bajado.`,
        medidaAntes: `${tAntes} s`,
        medidaDespues: `${tDespues} s`,
      };
    }

    case "mas_continuo": {
      const rAntes = antes.reduce((a, t) => a + repeticionesDelTexto(t.texto), 0);
      const rDespues = despues.reduce((a, t) => a + repeticionesDelTexto(t.texto), 0);
      const iAntes = indiceDeContinuidadBikeRun(antes);
      const iDespues = indiceDeContinuidadBikeRun(despues);
      if (tAntes == null || tDespues == null) {
        return {
          ...base,
          cumplida: null,
          detalle:
            "No se ha podido medir la duración de una de las dos versiones: sin ella no se puede decir si el troceado aflojó sin perder volumen.",
          medidaAntes: `${rAntes} rep`,
          medidaDespues: `${rDespues} rep`,
        };
      }
      const menosTrozos = rDespues < rAntes;
      const noBajaElReloj = tDespues >= tAntes;
      // El tiempo de TRABAJO (sin descansos) desempata el caso incómodo: juntar
      // repeticiones borra las pausas, y entonces el reloj total baja aunque el
      // trabajo no se haya tocado. No cambia el veredicto —la regla es la que es—
      // pero sin este número el entrenador no puede distinguir las dos cosas.
      const wAntes = totalSegundosDeTrabajo(antes);
      const wDespues = totalSegundosDeTrabajo(despues);
      const notaDeTrabajo =
        !noBajaElReloj && wAntes != null && wDespues != null && wDespues >= wAntes
          ? ` El TRABAJO no ha bajado (${wAntes} s → ${wDespues} s): lo que se ha ido son los descansos, que el reloj sí cuenta.`
          : "";
      return {
        ...base,
        cumplida: menosTrozos && noBajaElReloj,
        detalle:
          menosTrozos && noBajaElReloj
            ? `Menos paradas sin perder volumen: de ${rAntes} repeticiones (${iAntes ?? "?"} s cada una de media) a ${rDespues} (${
                iDespues ?? "?"
              } s), con el total en ${tAntes} s → ${tDespues} s.`
            : !menosTrozos
              ? `Se pidió MÁS CONTINUO y el troceado no ha aflojado: de ${rAntes} repeticiones a ${rDespues}.${notaDeTrabajo}`
              : `El troceado sí ha aflojado (${rAntes} → ${rDespues} repeticiones) pero la duración ha BAJADO de ${tAntes} s a ${tDespues} s, y no debía bajar.${notaDeTrabajo}`,
        medidaAntes: `${rAntes} rep · ${iAntes ?? "?"} s/rep · ${tAntes} s`,
        medidaDespues: `${rDespues} rep · ${iDespues ?? "?"} s/rep · ${tDespues} s`,
      };
    }

    case "escalar_a_nivel": {
      const objetivo = contexto.objetivoConNivel ?? null;
      if (tAntes == null || tDespues == null || objetivo == null) {
        return {
          ...base,
          cumplida: null,
          detalle:
            "Sin objetivo de nivel (hace falta la zona del principal, o su duración para el ratio de respaldo) no se puede medir si se ha acercado.",
          medidaAntes: tAntes != null ? `${tAntes} s` : null,
          medidaDespues: tDespues != null ? `${tDespues} s` : null,
        };
      }
      const dAntes = Math.abs(tAntes - objetivo);
      const dDespues = Math.abs(tDespues - objetivo);
      return {
        ...base,
        cumplida: dDespues < dAntes,
        detalle:
          dDespues < dAntes
            ? `Se ha acercado al objetivo del nivel (${objetivo} s, ${min(objetivo)}): de ${tAntes} s (a ${dAntes} s) a ${tDespues} s (a ${dDespues} s).`
            : `No se ha acercado al objetivo del nivel (${objetivo} s, ${min(objetivo)}): de ${tAntes} s (a ${dAntes} s) a ${tDespues} s (a ${dDespues} s).`,
        medidaAntes: `${tAntes} s (Δ${dAntes})`,
        medidaDespues: `${tDespues} s (Δ${dDespues})`,
      };
    }

    /* ────────────────────────────────────────────────────────────────────────
     * LA VARIANTE: dos condiciones, no una. Llegar al tamaño NO basta — lo que
     * distingue a un agente que entiende el calentamiento de una multiplicación
     * es DÓNDE pone (o quita) los minutos.
     * ──────────────────────────────────────────────────────────────────────── */
    case "escalar_a_variante": {
      const v = contexto.variante ?? null;
      if (v == null) {
        return {
          ...base,
          cumplida: null,
          detalle:
            "No se ha pasado la variante (destino, tope de aproximación y política de recorte): sin ella no hay contra qué medir, y no se inventa un destino.",
          medidaAntes: tAntes != null ? `${tAntes} s` : null,
          medidaDespues: tDespues != null ? `${tDespues} s` : null,
        };
      }
      if (tAntes == null || tDespues == null) {
        return {
          ...base,
          cumplida: null,
          detalle: "No se han podido medir los segundos de una de las dos versiones.",
          medidaAntes: tAntes != null ? `${tAntes} s` : null,
          medidaDespues: tDespues != null ? `${tDespues} s` : null,
        };
      }

      const dAntes = Math.abs(tAntes - v.objetivo);
      const dDespues = Math.abs(tDespues - v.objetivo);
      // «Ya estaba en el destino y sigue estándolo» es un ACIERTO: es lo que se
      // le pide a la media cuando la pieza ya es la referencia.
      const llego = dDespues < dAntes || (dAntes === 0 && dDespues === 0);

      const aAntes = cantidadDeAproximacion(antes);
      const aDespues = cantidadDeAproximacion(despues);
      const { respeta, comoDebia } = reglaDeLaParteIntensaBikeRun(
        v,
        aAntes,
        aDespues,
        contexto.activacionObligatoria ?? null,
      );

      // ── QUE NO SE HAYA PERDIDO NADA NI INVENTADO NADA ────────────────────
      // La regla que él dictó el 2026-08-19, y la que INVALIDA la variante: una
      // pieza a la que le falta un tramo no es «la misma más corta», es otra.
      const partes = comprobarPartesDeLaPieza({
        // A la unidad neutra de la doctrina, con el MISMO respaldo por regex que
        // usa `totalSegundos`: un tramo sin segundos declarados no puede valer 0.
        antes: antes.map((t) => ({
          texto: t.texto,
          papel: t.papel ?? null,
          cantidad: t.segundos ?? segundosDelTexto(t.texto),
        })),
        despues: despues.map((t) => ({
          texto: t.texto,
          procedeDe: t.procedeDe ?? null,
          cantidad: t.segundos ?? segundosDelTexto(t.texto),
        })),
        unidad: "s",
        disciplineCode: contexto.disciplineCode ?? "carrera",
        ...exencionesDeLaVariante(
          v,
          textosDeAproximacion(antes),
          contexto.disciplineCode ?? "carrera",
          contexto.activacionObligatoria ?? null,
        ),
      });

      const tamano = llego
        ? `Tamaño: ${tAntes} s (${min(tAntes)}) → ${tDespues} s (${min(tDespues)}), destino ${v.objetivo} s (${min(v.objetivo)}); queda a ${dDespues} s.`
        : `Tamaño: NO se ha acercado al destino ${v.objetivo} s (${min(v.objetivo)}) — de ${tAntes} s (a ${dAntes} s) a ${tDespues} s (a ${dDespues} s).`;
      const intensa =
        aAntes == null || aDespues == null
          ? "Aproximación: hay trabajo intenso que no se ha podido medir, así que la regla de la parte intensa no se ha comprobado (no se da por buena)."
          : `Aproximación: ${aAntes} s → ${aDespues} s. ${comoDebia}` +
            (v.topeDeActivacion != null ? ` Tope del peldaño: ${v.topeDeActivacion} s.` : "");

      return {
        ...base,
        cumplida:
          respeta == null || partes.cumple == null ? null : llego && respeta && partes.cumple,
        partes,
        detalle: `${partes.detalle} ${tamano} ${intensa}`,
        medidaAntes: `${tAntes} s (Δ${dAntes})${aAntes != null ? ` · aproximación ${aAntes} s` : ""} · ${antes.length} partes`,
        medidaDespues:
          `${tDespues} s (Δ${dDespues})${aDespues != null ? ` · aproximación ${aDespues} s` : ""} · ` +
          `${partes.partes.length - partes.desaparecidas.length}/${partes.partes.length} partes vivas` +
          `${partes.inventados.length > 0 ? ` · ${partes.inventados.length} inventado(s)` : ""}`,
      };
    }
  }
}

/**
 * LA REGLA DE LA PARTE INTENSA en bici y carrera. Misma tabla que en natación —
 * la larga no crece en aproximación, la media no la mueve, y la corta hace lo
 * que diga la política, que sigue siendo decisión suya
 * (`PREGUNTA_ABIERTA_DEL_RECORTE`).
 */
function reglaDeLaParteIntensaBikeRun(
  v: ContextoDeVariante,
  antes: number | null,
  despues: number | null,
  activacionObligatoria: boolean | null,
): { respeta: boolean | null; comoDebia: string } {
  if (antes == null || despues == null) return { respeta: null, comoDebia: "" };

  // ── LA REGLA DURA VA PRIMERO ─────────────────────────────────────────────
  // Ver la nota gemela en natación: si su pieza no traía aproximación y la zona
  // del principal la EXIGE, añadirla no rompe la política de la variante —
  // repara algo que ya venía roto. Cazado en vivo el 2026-08-19 sobre su `20'Z1`
  // con un principal en Z4: el agente añadió los toques que la doctrina exige y
  // esto lo marcaba como incumplimiento, con el orden de precedencia al revés.
  if (antes === 0 && despues > 0 && activacionObligatoria === true) {
    return {
      respeta: true,
      comoDebia:
        "Tu pieza no traía aproximación y la zona del principal la EXIGE (regla dura): que el agente la añada no " +
        "rompe la política de la variante, repara algo que ya venía roto. Es carga que tu original no tenía, así " +
        "que se te avisa aparte.",
    };
  }

  switch (v.tamano) {
    case "larga":
      return {
        respeta: despues <= antes,
        comoDebia:
          despues <= antes
            ? "No ha crecido con el tamaño, que es la regla: los minutos de más van todos suaves."
            : "HA CRECIDO con el tamaño, y no debía: la larga crece solo en rodaje suave (lo que fatiga es la intensidad, no los minutos aeróbicos).",
      };
    // ⚠️ Nota gemela a la de natación: la regla de la MEDIA y su corrección del
    // 2026-08-19 chocan en cuanto la pieza está lejos del destino. Se marca en
    // rojo Y SE DICE que es una colisión, no un descuido del agente.
    case "media":
      return {
        respeta: despues === antes,
        comoDebia:
          despues === antes
            ? "Intacta, como corresponde a la referencia."
            : "Ha cambiado. ⚠️ Esto NO es necesariamente un fallo del agente: choca tu regla de la MEDIA " +
              "(«la referencia no mueve su parte intensa», para poder leer la fatiga de una semana a otra) con tu " +
              "corrección del 2026-08-19 («todo encoge, nada desaparece»). Si la pieza está lejos del destino, " +
              "cumplir las dos a la vez es imposible. Cuál manda es decisión tuya.",
      };
    case "corta":
      switch (v.politicaDeRecorte) {
        case "quitar_activacion":
          return {
            respeta: antes === 0 ? despues === 0 : despues < antes,
            comoDebia:
              antes === 0
                ? "La pieza no traía aproximación, así que no había nada que quitar."
                : despues < antes
                  ? "Ha bajado, que es lo que pide esta política (con fatiga alta la potenciación baja)."
                  : "NO ha bajado, y esta política pedía quitarla.",
          };
        case "mas_activacion":
          return {
            respeta: despues >= antes,
            comoDebia:
              despues >= antes
                ? "Se ha mantenido o ha subido, que es lo que pide esta política."
                : "Ha BAJADO, y esta política pedía mantenerla o subirla.",
          };
        // ── SU CORRECCIÓN DEL 2026-08-19 ─────────────────────────────────
        // Nota gemela a la de natación. Esto exigía `despues === antes` —la
        // aproximación INTACTA— y él lo rechazó: «tendría que tener de todo,
        // pero menos estímulo a veces». Ahora la parte intensa puede encoger;
        // lo único prohibido es que se vaya. Que encoja EN PROPORCIÓN lo juzga
        // `comprobarPartesDeLaPieza`, que mira el reparto entero.
        case "proporcional":
          return {
            respeta: antes === 0 ? despues === 0 : despues > 0 && despues <= antes,
            comoDebia:
              antes === 0
                ? "La pieza no traía aproximación, y la corta tampoco tiene que inventarla."
                : despues === 0
                  ? "HA DESAPARECIDO, y eso es justo lo que su corrección prohíbe: menos estímulo no es cero estímulo."
                  : despues > antes
                    ? "Ha CRECIDO, y en la corta todo encoge — la parte intensa también."
                    : despues < antes
                      ? "Ha encogido sin desaparecer, que es lo que él pidió: «menos estímulo a veces»."
                      : "Se ha quedado igual. No es un fallo (la regla es que no desaparezca), pero si el recorte es grande el reparto lo cazará.",
          };
      }
  }
}

/* ========================================================================== */
/* DIFF por tramos — medido, no declarado                                     */
/* ========================================================================== */

/**
 * Empareja los tramos de antes con los de después y dice qué pasó con cada uno.
 *
 * Se emparejan por TEXTO IDÉNTICO primero (eso es "conservado" sin discusión) y
 * el resto por `procedeDe`. No se usa la etiqueta `cambio` que se pone el modelo:
 * eso se contrasta aparte.
 */
export function diffPorTramosBikeRun(
  antes: readonly TramoLeidoBikeRun[],
  despues: readonly TramoModificadoBikeRun[],
): FilaDiffBikeRun[] {
  const norm = (s: string) => normalizarParaComparar(s).toLowerCase();
  const usadosAntes = new Set<number>();
  const filas: FilaDiffBikeRun[] = [];

  for (const d of despues) {
    const nd = norm(d.texto);
    // 1) Texto idéntico → conservado.
    let i = antes.findIndex((a, k) => !usadosAntes.has(k) && norm(a.textoOriginal) === nd);
    let cambio: FilaDiffBikeRun["cambio"] = "conservado";
    // 2) `procedeDe` que apunte a un tramo real.
    if (i < 0 && d.procedeDe) {
      const np = norm(d.procedeDe);
      i = antes.findIndex((a, k) => !usadosAntes.has(k) && norm(a.textoOriginal) === np);
      if (i >= 0) cambio = "modificado";
    }
    if (i < 0) {
      filas.push({
        antes: null,
        despues: d.texto,
        cambio: "anadido",
        segundosAntes: null,
        segundosDespues: d.segundos ?? segundosDelTexto(d.texto),
      });
      continue;
    }
    usadosAntes.add(i);
    filas.push({
      antes: antes[i].textoOriginal,
      despues: d.texto,
      cambio,
      segundosAntes: antes[i].segundos ?? segundosDelTexto(antes[i].textoOriginal),
      segundosDespues: d.segundos ?? segundosDelTexto(d.texto),
    });
  }

  antes.forEach((a, k) => {
    if (usadosAntes.has(k)) return;
    filas.push({
      antes: a.textoOriginal,
      despues: null,
      cambio: "quitado",
      segundosAntes: a.segundos ?? segundosDelTexto(a.textoOriginal),
      segundosDespues: null,
    });
  });

  return filas;
}

/* ========================================================================== */
/* La llamada                                                                 */
/* ========================================================================== */

export interface ModificarBikeRunOpts {
  timeoutMs?: number;
  modelId?: string;
  usageUserId?: string | null;
  usageMetadata?: Record<string, unknown> | null;
  usageTool?: string;
  /** Inyectable en tests: sustituye la llamada al modelo. */
  generate?: (args: {
    system: string;
    prompt: string;
  }) => Promise<SalidaDelModeloModificarBikeRun>;
}

export const MODIFICAR_BIKE_RUN_TIMEOUT_MS = 150_000;

/**
 * Series en el vocabulario de `warmup-checks`, para poder EJECUTAR la doctrina.
 *
 * La CANTIDAD no sale del parser a propósito: en bici/carrera el parser puede
 * devolver `partial` y dar un total que se deja fuera lo que no supo leer (el
 * ` - ` entre tramos). Manda lo que midió el agente y, si no lo trae, la regex de
 * respaldo. El parser sí se usa para lo que es buen juez: si el TEXTO es
 * notación legible o no.
 */
function seriesParaDoctrina(
  tramos: readonly { texto: string; papel: PapelTramoBikeRun; zona: string | null; segundos: number | null }[],
  disciplineCode: DisciplinaTiempo,
): { series: SerieCalentamiento[]; ilegibles: string[] } {
  const ilegibles: string[] = [];
  const series = tramos.map((t) => {
    const papel = papelParaDoctrinaBikeRun(t.papel, t.zona, t.texto);
    const leido = leerTramo(t.texto, papel, disciplineCode);
    if (leido.cantidad == null) ilegibles.push(t.texto);
    return {
      texto: t.texto,
      papel,
      zona: leido.zona ?? zonaMaximaDelTexto(`${t.zona ?? ""} ${t.texto}`),
      cantidad: t.segundos ?? segundosDelTexto(t.texto),
    };
  });
  return { series, ilegibles };
}

/**
 * Modifica un calentamiento de bici o carrera ENTERO según una instrucción de
 * adaptación, y después lo verifica. Una sola llamada al modelo.
 */
export async function modificarCalentamientoBikeRun(
  supabase: Db,
  params: ModificarBikeRunParams,
  opts: ModificarBikeRunOpts = {},
): Promise<ResultadoModificacionBikeRun> {
  const inst = INSTRUCCIONES_BIKE_RUN[params.instruccion.clave];
  const argumento = params.instruccion.argumento ?? null;
  const system = SISTEMA_MODIFICAR_BIKE_RUN;
  const prompt = construirPromptModificarBikeRun(params);

  const t0 = Date.now();
  let salida: SalidaDelModeloModificarBikeRun;
  let coste: CosteDeLlamada | null = null;
  if (opts.generate) {
    salida = await opts.generate({ system, prompt });
  } else {
    const { object, usage } = await generateObjectGuarded(
      {
        model: opts.modelId ? openai(opts.modelId) : modelFor("workout_modify"),
        schema: SalidaModificarSchema,
        system,
        prompt,
        schemaName: "calentamiento_modificado_bici_carrera",
      },
      { timeoutMs: opts.timeoutMs ?? MODIFICAR_BIKE_RUN_TIMEOUT_MS },
    );
    salida = object;

    coste = await recordAiUsage({
      task: "workout_modify",
      tool: opts.usageTool ?? "modificar_calentamiento_bike_run",
      usage,
      model: opts.modelId ? `openai/${opts.modelId}` : undefined,
      supabase,
      userId: opts.usageUserId ?? undefined,
      metadata: opts.usageMetadata ?? undefined,
    });
  }
  const latenciaMs = Date.now() - t0;

  const avisos: string[] = [];
  const norm = (s: string) => normalizarParaComparar(s).toLowerCase();

  /* ── Los tramos de salida, con el cambio MEDIDO ─────────────────────────── */
  const tramosDespues: TramoModificadoBikeRun[] = salida.tramos.map((t) => {
    // La costura de la importación no puede colarse en la pieza modificada.
    const texto = limpiarSeparadoresDeImportacion(t.texto);
    const procedeDe = t.procedeDe ? limpiarSeparadoresDeImportacion(t.procedeDe) : null;
    const origen = procedeDe
      ? params.lectura.tramos.find((a) => norm(a.textoOriginal) === norm(procedeDe))
      : params.lectura.tramos.find((a) => norm(a.textoOriginal) === norm(texto));
    const cambioMedido: TramoModificadoBikeRun["cambioMedido"] = !origen
      ? "anadido"
      : norm(origen.textoOriginal) === norm(texto)
        ? "conservado"
        : "modificado";
    return {
      texto,
      papel: t.papel,
      segundos: t.segundos,
      zona: t.zona,
      procedeDe,
      cambioDeclarado: t.cambio,
      cambioMedido,
    };
  });

  // Lo que el modelo DICE que hizo contra lo que se MIDE.
  const mentiras = tramosDespues.filter((t) => t.cambioDeclarado !== t.cambioMedido);
  if (mentiras.length > 0) {
    avisos.push(
      `${mentiras.length} tramo(s) se etiquetan distinto de lo que se mide: ${mentiras
        .map(
          (t) =>
            `«${t.texto.slice(0, 40)}…» dice "${t.cambioDeclarado}" y se mide "${t.cambioMedido}"`,
        )
        .join(" · ")}.`,
    );
  }

  const textoDespues = tramosDespues.map((t) => t.texto).join(" + ");
  const parAntes = params.lectura.tramos.map((t) => ({
    texto: t.textoOriginal,
    segundos: t.segundos,
    papel: t.papel,
    zona: t.zona,
  }));
  const parDespues = tramosDespues.map((t) => ({
    texto: t.texto,
    segundos: t.segundos,
    papel: t.papel,
    zona: t.zona,
    // Viaja al juez: es lo que deja comprobar que cada tramo sale de uno SUYO y
    // que ninguno se ha quedado por el camino.
    procedeDe: t.procedeDe,
  }));

  const medidaAntes = totalSegundosConFuente(parAntes);
  const medidaDespues = totalSegundosConFuente(parDespues);
  const totalAntes = medidaAntes.total;
  const totalDespues = medidaDespues.total;

  // El total NO puede mezclar fuentes en silencio.
  for (const [lado, m] of [
    ["original", medidaAntes],
    ["modificada", medidaDespues],
  ] as const) {
    if (m.medidosPorRegex.length === 0) continue;
    avisos.push(
      `El total de la pieza ${lado} MEZCLA fuentes: ${m.medidosPorRegex.length} tramo(s) llegaron sin segundos y los ha medido la regex de respaldo (${m.medidosPorRegex
        .map((t) => `«${t}»`)
        .join(", ")}). Ese número es el más flojo de los tres: compáralo con el texto antes de fiarte.`,
    );
  }

  // ¿Ha SUBIDO la intensidad sin que nadie se lo pidiera? Ninguna de las tres
  // instrucciones de bici/carrera pide intensidad, así que cualquier subida del
  // pico es carga que nadie encargó — puede estar bien, pero no en silencio.
  const picoAntes = zonaPicoDeTramosBikeRun(parAntes);
  const picoDespues = zonaPicoDeTramosBikeRun(parDespues);
  if (picoAntes != null && picoDespues != null && picoDespues > picoAntes) {
    avisos.push(
      `La modificación SUBE la zona pico de Z${picoAntes} a Z${picoDespues}, y la instrucción («${inst.etiqueta}») no pedía más intensidad. Puede ser un acierto (si el principal pedía aproximación y tu pieza no la traía) o carga que nadie encargó: decides tú.`,
    );
  }

  /* ── Banda de SU doctrina (por ZONA), ajustada por nivel ────────────────── */
  const nivelPedido =
    params.instruccion.clave === "escalar_a_nivel" ? nivelDeLaInstruccion(argumento) : null;
  if (params.instruccion.clave === "escalar_a_nivel" && nivelPedido == null) {
    avisos.push(
      `«${inst.etiqueta}» necesita un nivel N1-N10 y no ha llegado ninguno legible (${
        argumento ? `«${argumento}»` : "sin argumento"
      }): se usa el nivel del atleta${params.levelN != null ? ` (N${params.levelN})` : " (que tampoco consta: factor 1)"}.`,
    );
  }
  const nivelAplicado = nivelPedido ?? params.levelN ?? null;
  const banda = resolverBandaBikeRun(params.mainZone, params.mainDurationS);
  const objetivoConNivel = objetivoConNivelBikeRun(banda?.banda ?? null, nivelAplicado);

  if (banda?.fuente === "ratio") {
    avisos.push(
      "La zona del principal no consta, así que la banda de tamaño ha salido del RATIO de respaldo y no del eje bueno. Su decisión del 2026-08-16 es que en bici y carrera manda la INTENSIDAD del principal, no su tamaño: sin zona, este aviso de tamaño vale poco.",
    );
  }

  // TENSIÓN DECLARADA, no resuelta aquí: con el principal en Z2 sus dos reglas se
  // contradicen — `bandaPorZonaBiciCarrera` marca Z1-Z2 como pieza OPCIONAL (el
  // inicio progresivo ya calienta, tres estudios nulos) y
  // `ZONA_MINIMA_CON_ACTIVACION` = 2 hace que Z2 SÍ pida aproximación. Manda
  // `comprobarCalentamiento`, que es el juez. Cuál de las dos cede es decisión
  // suya, no del agente.
  if (numeroDeZona(params.mainZone) === ZONA_MINIMA_CON_ACTIVACION && banda?.porZona?.opcional) {
    avisos.push(
      `Con el principal en ${params.mainZone} sus dos reglas se cruzan: la banda por zona dice que en Z1-Z2 la pieza es OPCIONAL (el inicio progresivo ya calienta) y \`ZONA_MINIMA_CON_ACTIVACION\` = ${ZONA_MINIMA_CON_ACTIVACION} dice que de Z${ZONA_MINIMA_CON_ACTIVACION} en adelante SÍ hay que aproximar. Aquí juzga la segunda (\`comprobarCalentamiento\`). Cuál cede es decisión tuya, no del agente.`,
    );
  }

  /* ── LA DOCTRINA, EJECUTADA sobre la salida Y sobre su original ─────────── */
  const notaDeBanda = [
    notaDeRatioEnDisputa(params.disciplineCode),
    banda?.porZona ? `Procedencia de esta banda: ${banda.porZona.procedencia}.` : null,
    nivelAplicado != null
      ? `Objetivo ajustado a N${nivelAplicado} (factor ${factorNivelCalentamiento(nivelAplicado).toFixed(
          2,
        )} sobre TODO el volumen, su corrección del 2026-08-16).`
      : "Sin nivel declarado no se ajusta el objetivo (factor 1): ponerle un nivel a la pieza sería inventarlo.",
  ]
    .filter(Boolean)
    .join(" ");

  const doctrinaDespues = seriesParaDoctrina(parDespues, params.disciplineCode);
  const doctrinaAntes = seriesParaDoctrina(parAntes, params.disciplineCode);

  // El PARSER como juez del TEXTO (igual que en `proposeBikeRunWarmups`): lo que
  // no parsea sale marcado, no colado. Y se distingue lo que ya venía así.
  const yaIlegibles = new Set(doctrinaAntes.ilegibles.map(norm));
  for (const texto of doctrinaDespues.ilegibles) {
    avisos.push(
      `El tramo «${texto}» no se ha podido leer como notación de ${params.disciplineCode}: revísalo (el parser no entiende "min" ni "1h"; usa 50' y 30", y « + » entre tramos en vez de « - »).${
        yaIlegibles.has(norm(texto)) ? " Ya venía así de tu pieza original." : ""
      }`,
    );
  }

  // Construyendo una VARIANTE, el objetivo contra el que se juzga es el de ELLA
  // (la corta y la larga se salen de la banda a propósito) y su `bandaSuperada`
  // viaja al juez para que el cruce salga como decisión y no como error.
  const objetivoDelJuicio = params.variante?.objetivo ?? objetivoConNivel;
  const bandaSuperada = params.variante?.bandaSuperada ?? null;

  const { comprobaciones, avisos: avisosDoctrina } = comprobarCalentamiento({
    disciplineCode: params.disciplineCode,
    measure: "seconds",
    mainZone: params.mainZone,
    series: doctrinaDespues.series,
    totalCantidad: totalDespues,
    objetivo: objetivoDelJuicio,
    banda: banda ? { min: banda.banda.min, max: banda.banda.max } : null,
    notaDeBanda,
    bandaSuperada,
  });

  const { comprobaciones: comprobacionesAntes } = comprobarCalentamiento({
    disciplineCode: params.disciplineCode,
    measure: "seconds",
    mainZone: params.mainZone,
    series: doctrinaAntes.series,
    totalCantidad: totalAntes,
    objetivo: objetivoDelJuicio,
    banda: banda ? { min: banda.banda.min, max: banda.banda.max } : null,
    notaDeBanda,
    bandaSuperada,
  });

  const durasRotas = comprobaciones.filter((c) => c.dura && c.estado === "aviso");
  const yaRotasAntes = new Set(
    comprobacionesAntes.filter((c) => c.dura && c.estado === "aviso").map((c) => c.id),
  );
  const durasHeredadas = durasRotas.filter((c) => yaRotasAntes.has(c.id)).map((c) => c.titulo);
  const durasIntroducidas = durasRotas.filter((c) => !yaRotasAntes.has(c.id)).map((c) => c.titulo);

  /* ── ¿Se ha hecho lo que se pidió? ──────────────────────────────────────── */
  const verificacion = verificarInstruccionBikeRun(
    params.instruccion.clave,
    argumento,
    parAntes,
    parDespues,
    {
      objetivoConNivel,
      variante: params.variante ?? null,
      activacionObligatoria: pideActivacion(params.mainZone),
      disciplineCode: params.disciplineCode,
    },
  );

  /* ── La ENTRADA, que el brief promete conservar siempre ─────────────────── */
  const habiaEntrada = doctrinaAntes.series.some((s) => s.papel === "entrada");
  const quedaEntrada = doctrinaDespues.series.some((s) => s.papel === "entrada");
  if (habiaEntrada && !quedaEntrada) {
    avisos.push(
      "La pieza se ha quedado SIN ENTRADA. Sus calentamientos de bici y carrera empiezan todos rodando suave: el brief de la instrucción promete conservarla.",
    );
  }

  /* ── El matiz de terreno que se cae sin que nadie lo pidiera ────────────── */
  const planoDespues = textoDespues
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  const maticesPerdidos = params.lectura.tramos
    .map((t) => t.matizDeTerreno)
    .filter((m): m is string => !!m)
    .filter((m) => {
      const palabras = palabrasDeMatiz(m);
      return palabras.length > 0 && !palabras.some((w) => planoDespues.includes(w));
    });
  if (maticesPerdidos.length > 0) {
    avisos.push(
      `Se ha perdido el matiz de terreno que él había puesto: ${maticesPerdidos
        .map((m) => `«${m}»`)
        .join(", ")}. En bici y carrera es lo único que su notación lleva además de tiempo y zona.`,
    );
  }

  /* ── La técnica que aquí no existe, dicha aparte del veredicto ──────────── */
  const conTecnica = parDespues.filter((t) => mencionaTecnica(t.texto));
  if (conTecnica.length > 0) {
    avisos.push(
      `${conTecnica.length} tramo(s) de la pieza modificada hablan de técnica: ${conTecnica
        .map((t) => `«${t.texto}»`)
        .join(", ")}. En ${params.disciplineCode} él no escribe técnica (0 de 147 sesiones de bici, 1 de 228 de carrera).`,
    );
  }

  /* ── Veredicto ─────────────────────────────────────────────────────────── */
  let estado: EstadoModificacionBikeRun;
  let motivoRechazo: string | null = null;
  if (durasRotas.length > 0) {
    estado = "rechazada";
    motivoRechazo = [
      `Incumple ${durasRotas.length} regla(s) INNEGOCIABLE(s): ${durasRotas
        .map((c) => c.titulo)
        .join(", ")}.`,
      durasIntroducidas.length > 0
        ? `Rota POR LA MODIFICACIÓN: ${durasIntroducidas.join(", ")}.`
        : null,
      durasHeredadas.length > 0
        ? `Ya venía rota de la pieza original (no la ha roto el agente): ${durasHeredadas.join(", ")}.`
        : null,
    ]
      .filter(Boolean)
      .join(" ");
  } else if (verificacion.cumplida === false || avisos.length > 0 || avisosDoctrina.length > 0) {
    estado = "aceptada_con_reparos";
  } else {
    estado = "aceptada";
  }

  return {
    disciplineCode: params.disciplineCode,
    estado,
    instruccion: { clave: params.instruccion.clave, etiqueta: inst.etiqueta, argumento },
    textoAntes: params.textoCrudo,
    textoDespues,
    tramosDespues,
    totalAntes,
    totalDespues,
    banda,
    objetivoConNivel,
    nivelAplicado,
    comprobaciones,
    comprobacionesAntes,
    durasHeredadas,
    durasIntroducidas,
    verificacion,
    diff: diffPorTramosBikeRun(params.lectura.tramos, tramosDespues),
    resumenDelCambio: salida.resumenDelCambio.trim(),
    loQueNoHeTocado: salida.loQueNoHeTocado.trim(),
    motivoRechazo,
    avisos: [...avisos, ...avisosDoctrina],
    coste,
    latenciaMs,
  };
}
