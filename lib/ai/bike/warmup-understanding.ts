/**
 * ENTENDER UN CALENTAMIENTO DE BICI O CARRERA — la lectura HOLÍSTICA, en una
 * sola llamada. Espejo de `lib/ai/swim/warmup-understanding.ts`, en la unidad
 * que le toca a estas dos disciplinas: **SEGUNDOS**, no metros.
 *
 * ── QUÉ SE COPIA DEL DE NATACIÓN Y QUÉ NO ────────────────────────────────────
 * SE COPIA la POSTURA, que es lo que vale: los tramos salen VERBATIM, la lectura
 * se COMPRUEBA contra su texto en vez de creérsela, y las medidas se contrastan
 * por tres vías declarando las discrepancias en vez de elegir ganador.
 *
 * NO SE COPIA el contenido, porque su doctrina de bici/carrera es OTRA y está
 * medida (ver `lib/ai/bike/warmup-proposals.ts`):
 *   · La medida es TIEMPO. Ni metros, ni piscina, ni material, ni estilos.
 *   · **CERO TÉCNICA**: 0 tramos de técnica en 147 sesiones de bici y 1 en 228
 *     de carrera. Por eso `tecnica` NO está en el enum de papeles — y por eso el
 *     detector de texto (`mencionaTecnica`) sigue mirando: el modelo no la puede
 *     ETIQUETAR, pero sí la puede ESCRIBIR, y entonces se avisa.
 *   · Sus papeles son *entrada + aproximación*, 1,5 tramos de media.
 *
 * ── LA COLISIÓN DE VOCABULARIO (importa, y es fácil de pisar) ────────────────
 * Lo que en bici/carrera él llama **«aproximación»** es FUNCIONALMENTE lo que
 * `lib/library/warmup-checks.ts` modela como `activacion` (su `4x1'Z5`: el tramo
 * que sube hacia la zona del principal). El módulo de comprobaciones ya lo
 * documenta y lo re-etiqueta al mostrarlo (`nombrePapel`). Aquí la traducción la
 * hace `papelParaDoctrinaBikeRun`, en UN solo sitio, para que la regla de zona
 * se pueda ejecutar sin escribirla dos veces.
 *
 * ── LA TRAMPA DEL PARSER QUE SE ENCONTRÓ MIDIENDO (no estaba prevista) ───────
 * En bici/carrera, un ` - ` entre dos tramos con tiempo **rompe el parser**:
 *   `parseWorkoutDescription("10'Z1 - 5'Z2", "ciclismo")` → `unparsed`.
 * Y cuando ese trozo convive con otros que sí parsean, el resultado es
 * `status: "partial"` y **la duración devuelta se deja fuera lo que no leyó**
 * (`10'Z1 - 5'Z2 · 4x30"Z5 r=1'` → 360 s en vez de 1.260 s). Es decir: el número
 * del parser puede salir BAJO sin una palabra. Por eso `contrastarSegundos`
 * declara `parserSoloParcial` aparte de `parserPudoLeer`: "no pudo leer" y "leyó
 * la mitad y te dio un total" son dos averías distintas, y la segunda es la
 * peligrosa porque parece un número bueno.
 * (En natación ese guion es notación suya normal: `50Z2-150Z1`. Aquí no.)
 *
 * NO ESCRIBE NADA salvo `ai_usage` (registro de coste).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";

import type { Database } from "@/lib/database.types";
import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage, type CosteDeLlamada } from "@/lib/ai/usage-recorder";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { zonaMaximaDelTexto } from "@/lib/library/warmup-checks";
import { MAX_SERIES_ACTIVACION } from "@/lib/library/warmup-doctrine";
import { mencionaTecnica, type DisciplinaTiempo } from "@/lib/ai/bike/warmup-proposals";
// La normalización para COMPARAR y la limpieza de la costura de la importación
// son agnósticas de disciplina (la costura la pone `warmup-piece-source.ts`, que
// también es común). Se importan del módulo de natación en vez de copiarlas: dos
// copias de la misma regla divergiendo en silencio es justo el fallo que este
// repo persigue. Su sitio natural es un futuro `lib/ai/shared/`.
import {
  limpiarSeparadoresDeImportacion,
  normalizarParaComparar,
} from "@/lib/ai/swim/warmup-understanding";

type Db = SupabaseClient<Database>;

/* ========================================================================== */
/* Papeles                                                                    */
/* ========================================================================== */

/**
 * Los papeles que él escribe en bici y carrera, más `sin_declarar`.
 *
 * `tecnica` NO está, y no es un olvido: son 0 tramos de técnica en 147 sesiones
 * de bici y 1 en 228 de carrera. Meter la casilla invitaría al modelo a
 * rellenarla.
 *
 * `activacion` SÍ está aunque él no use esa palabra en bici: es el nombre que
 * `warmup-checks.ts` le da a su «aproximación», y aceptarlo evita que una salida
 * del modelo se caiga del schema por decir la misma cosa con la otra palabra.
 * Las dos se traducen igual (`papelParaDoctrinaBikeRun`).
 *
 * `sin_declarar` es una respuesta legítima: forzar `entrada` sobre un tramo
 * ambiguo es como se fabrican mediciones falsas.
 */
export const PAPELES_TRAMO_BIKE_RUN = [
  "entrada",
  "aproximacion",
  "activacion",
  "sin_declarar",
] as const;

export type PapelTramoBikeRun = (typeof PAPELES_TRAMO_BIKE_RUN)[number];

/* ========================================================================== */
/* SU notación de tiempo                                                      */
/* ========================================================================== */

/**
 * Su notación de bici/carrera, en un solo sitio para los dos prompts (entender y
 * modificar). Los ejemplos de lo que NO se parsea no son adorno: `20min`, `1h` y
 * el ` - ` entre tramos están MEDIDOS contra `parseWorkoutDescription` — los tres
 * dejan la pieza sin leer o a medio leer.
 */
export const NOTACION_DEL_ENTRENADOR_TIEMPO = `SU NOTACIÓN (respétala al carácter — está medida contra el parser real):
- El tiempo SIEMPRE con marca explícita: 50' (minutos), 30" (segundos), 1'30" (un minuto y medio). NUNCA "min", NUNCA "1h", NUNCA un número desnudo: el parser NO los entiende y la pieza se queda sin leer.
- Repeticiones: Nx<tramo> — 4x1'Z5, 6x30"Z6, 3x(1'Z5 + 1'Z1).
- Descanso dentro de la serie: r=1' ; descanso entre series: R=3'.
- Zona pegada o con espacio: Z1..Z8. En CICLISMO, si es potencia, PZ1..PZ8.
- Los tramos se separan con « + ». **NO uses « - » entre dos tramos con tiempo**: en bici y carrera el parser no lo lee (en natación sí es notación suya, aquí no).
- Un matiz de terreno suyo sí cabe, y solo si aporta: "cuesta 5-7%", "en llano", "progresivo".`;

/* ========================================================================== */
/* Medida determinista: SEGUNDOS a partir de su texto                         */
/* ========================================================================== */

/** Una marca de tiempo suya: `1'30"`, `50'`, `30"`. En ese orden de prioridad. */
function regexDeMarcasDeTiempo(): RegExp {
  return /(\d{1,3})\s*'\s*(\d{1,2})\s*"|(\d{1,3})\s*'|(\d{1,4})\s*"/g;
}

/**
 * Suma las marcas de tiempo de un trozo. `null` si no hay ninguna (que NO es lo
 * mismo que cero: un tramo sin marca no dura 0 s, es que no se sabe).
 *
 * `sinDescansos` salta las marcas que vienen detrás de `r=`, `R=` o `c/`.
 */
function sumaDeDuraciones(t: string, opts: { sinDescansos?: boolean } = {}): number | null {
  let total = 0;
  let visto = false;
  for (const m of t.matchAll(regexDeMarcasDeTiempo())) {
    if (opts.sinDescansos) {
      const antes = t.slice(Math.max(0, (m.index ?? 0) - 3), m.index ?? 0);
      if (/[rR]\s*=\s*$|c\s*\/\s*$/.test(antes)) continue;
    }
    if (m[1] != null) total += Number(m[1]) * 60 + Number(m[2]);
    else if (m[3] != null) total += Number(m[3]) * 60;
    else total += Number(m[4]);
    visto = true;
  }
  return visto ? total : null;
}

/** Separadores de TRAMO en su notación de tiempo (el ` - ` con espacios incluido). */
const SEPARADOR_DE_TRAMOS = /\s*[+·|]\s*|\s+-\s+/;

/**
 * Segundos de una notación suya de bici/carrera — el RESPALDO de la medida.
 *
 * DELIBERADAMENTE GROSERA, igual que `metrosDelTexto` lo es en natación, y por la
 * misma razón: existe para que haya una TERCERA vía con la que contrastar cuando
 * el agente y el parser no coinciden. No sustituye al parser… salvo justo donde
 * el parser falla, que es el caso que la hace imprescindible: con un ` - ` entre
 * tramos el parser devuelve `partial` y se deja fuera lo que no leyó, y esta
 * cuenta sí lo ve.
 *
 * CUENTA LOS DESCANSOS, igual que el parser (`4x1'Z5 r=1'` = 4×(60+60) = 480 s):
 * el calentamiento se mide en tiempo de reloj. `segundosDeTrabajoDelTexto` da la
 * otra lectura, la de tiempo de trabajo, que hace falta para no confundir "ha
 * bajado el volumen" con "han desaparecido las pausas".
 */
export function segundosDelTexto(texto: string): number | null {
  return contarSegundos(texto, {});
}

/** Lo mismo, pero sin los descansos (`r=`, `R=`, `c/`). */
export function segundosDeTrabajoDelTexto(texto: string): number | null {
  return contarSegundos(texto, { sinDescansos: true });
}

function contarSegundos(texto: string, opts: { sinDescansos?: boolean }): number | null {
  const t = normalizarParaComparar(texto);
  let total = 0;
  let visto = false;

  // 1. `Nx(...)` — su forma compuesta: lo de dentro, N veces. Se consume antes de
  //    partir en tramos para que el « + » de dentro del paréntesis no parta nada.
  const resto = t.replace(/(\d{1,3})\s*x\s*\(([^)]*)\)/gi, (_todo, n: string, dentro: string) => {
    const s = sumaDeDuraciones(dentro, opts);
    if (s != null) {
      total += Number(n) * s;
      visto = true;
    }
    return " ";
  });

  // 2. Tramo a tramo: si empieza por `Nx`, lo de dentro se multiplica.
  for (const trozo of resto.split(SEPARADOR_DE_TRAMOS)) {
    const c = trozo.trim();
    if (!c) continue;
    const cabeza = /^(\d{1,3})\s*x\s*/i.exec(c);
    const s = sumaDeDuraciones(cabeza ? c.slice(cabeza[0].length) : c, opts);
    if (s == null) continue;
    total += cabeza ? Number(cabeza[1]) * s : s;
    visto = true;
  }

  return visto && total > 0 ? total : null;
}

/**
 * ¿Este tramo parece una CABEZA sin su CUERPO?
 *
 * El equivalente de bici/carrera de la avería que motivó todo esto en natación:
 * `4x1'` — repeticiones y duración, y NADA más. Ni zona, ni terreno, ni matiz.
 * En su escritura casi nunca pasa (`4x1'Z5` es lo normal), así que hace sospechar
 * que el corte de la importación se llevó el contenido al bloque siguiente.
 *
 * Es una SOSPECHA, no un veredicto: sale como aviso.
 */
export function pareceCabezaSinCuerpoTiempo(texto: string): boolean {
  const t = normalizarParaComparar(texto);
  if (!/\d\s*x\s*\d/i.test(t)) return false; // no tiene cabeza de set
  if (zonaMaximaDelTexto(t) !== null) return false;
  // Letras que no sean la `x` de las repeticiones, la `r`/`R` del descanso ni la
  // `c` de la salida ⇒ hay contenido, no es una cabeza pelada.
  const soloEstructura = t.replace(/[xXrRcC]/g, "");
  return !/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(soloEstructura);
}

/**
 * ¿Las zonas SUBEN tramo a tramo? Su forma dominante (`50'Z1 + 4x1'Z5`) lo hace.
 *
 * Bastan DOS escalones estrictos, no tres como en la escalera de natación: sus
 * calentamientos de bici y carrera son 1,5 tramos de media, así que exigir tres
 * haría que la respuesta fuese siempre "no" y la comprobación no comprobaría
 * nada.
 */
export function esProgresionPorZona(textos: readonly string[]): boolean {
  const zonas = textos
    .map((t) => zonaMaximaDelTexto(t))
    .map((z) => (z ? Number(z.slice(1)) : null))
    .filter((n): n is number => n != null);
  if (zonas.length < 2) return false;
  return zonas.every((z, i) => i === 0 || z > zonas[i - 1]);
}

/* ========================================================================== */
/* Tipos de la lectura                                                        */
/* ========================================================================== */

export interface TramoLeidoBikeRun {
  /** SU texto, VERBATIM. El agente no reescribe al entender. */
  textoOriginal: string;
  papel: PapelTramoBikeRun;
  /** Duración del tramo entero, repeticiones y descansos incluidos. `null` si no consta. */
  segundos: number | null;
  /** Zona declarada (`"Z1"`..`"Z8"`, `"PZ4"` en potencia), o `null`. */
  zona: string | null;
  /** Matiz de terreno en SUS palabras ("cuesta 5-7%", "en llano"). `null` si no lleva. */
  matizDeTerreno: string | null;
}

export interface LecturaCalentamientoBikeRun {
  tramos: TramoLeidoBikeRun[];
  /** Total que declara el AGENTE (s). Se contrasta, no se cree. */
  totalSegundosDeclarado: number | null;
  /** Cuántos tramos lee como aproximación/activación. Se cuenta AQUÍ, no se pide. */
  nAproximaciones: number;
  /** ¿Las zonas suben tramo a tramo? Lo dice el agente; se contrasta con la medida. */
  esProgresionDeZona: boolean;
  /**
   * Si el agente cree que el corte que le han dado parte una serie por la mitad.
   * Es la avería que motivó este motor; se le pregunta explícitamente.
   */
  notaDeFrontera: string | null;
  /** Qué es este calentamiento, en 1-3 frases y en el idioma del entrenador. */
  lecturaGlobal: string;
}

export type EstadoLecturaBikeRun = "ok" | "aviso" | "no_aplica";

export type ComprobacionLecturaBikeRunId =
  | "verbatim"
  | "cobertura"
  | "suma_de_tramos"
  | "sin_tecnica_leida"
  | "progresion_contrastada"
  | "cabeza_sin_cuerpo"
  | "aproximaciones_leidas";

export interface ComprobacionLecturaBikeRun {
  id: ComprobacionLecturaBikeRunId;
  estado: EstadoLecturaBikeRun;
  titulo: string;
  detalle: string;
}

export interface ContrasteDeSegundos {
  /** Suma de los tramos que el agente ha leído. */
  segundosDelAgente: number | null;
  /** Total que el agente DECLARA (puede no cuadrar con la suma de sus tramos). */
  segundosDeclaradosPorElAgente: number | null;
  /** `parseWorkoutDescription` + `summarizeWorkload`. `null` si no pudo leer. */
  segundosDelParser: number | null;
  /** Respaldo grosero (`segundosDelTexto`), para cuando el parser se rinde o se queda a medias. */
  segundosDeLaRegex: number | null;
  parserPudoLeer: boolean;
  /**
   * `true` si el parser leyó SOLO UNA PARTE (`status: "partial"`). Distinto de
   * `parserPudoLeer: false`: aquí devuelve un total, y ese total se deja fuera lo
   * que no supo leer. Es la avería silenciosa del ` - ` en bici/carrera.
   */
  parserSoloParcial: boolean;
  /** Diferencias entre las tres medidas, en texto. Vacío = coinciden. */
  discrepancias: string[];
}

export interface ResultadoEntenderBikeRun {
  disciplineCode: DisciplinaTiempo;
  lectura: LecturaCalentamientoBikeRun;
  comprobaciones: ComprobacionLecturaBikeRun[];
  contraste: ContrasteDeSegundos;
  /** Comprobaciones en rojo, en texto plano. */
  avisos: string[];
  /** Lo que costó la llamada (null con `generate` inyectado o si no se pudo calcular). */
  coste: CosteDeLlamada | null;
  /** Milisegundos de la llamada al modelo, medidos AQUÍ (no en el navegador). */
  latenciaMs: number;
}

/* ========================================================================== */
/* Schema del modelo                                                          */
/* ========================================================================== */

const TramoSchema = z.object({
  textoOriginal: z
    .string()
    .min(1)
    .max(400)
    .describe("EL TEXTO DEL ENTRENADOR, VERBATIM. Copiado carácter a carácter, sin reescribir."),
  papel: z.enum(PAPELES_TRAMO_BIKE_RUN),
  segundos: z.number().int().min(0).max(36000).nullable(),
  zona: z.string().max(12).nullable(),
  matizDeTerreno: z.string().max(120).nullable(),
});

const LecturaSchema = z.object({
  tramos: z.array(TramoSchema).min(1).max(8),
  totalSegundosDeclarado: z.number().int().min(0).max(36000).nullable(),
  esProgresionDeZona: z.boolean(),
  notaDeFrontera: z.string().max(600).nullable(),
  lecturaGlobal: z.string().min(1).max(900),
});

export type SalidaDelModeloEntenderBikeRun = z.infer<typeof LecturaSchema>;

/* ========================================================================== */
/* Prompt                                                                     */
/* ========================================================================== */

export const SISTEMA_ENTENDER_BIKE_RUN = `Eres el propio entrenador de triatlón releyendo un CALENTAMIENTO de ciclismo o carrera que escribió él mismo. No eres un parser: lees la pieza ENTERA y la entiendes en su conjunto, como quien reconoce su propia letra.

TU REGLA NÚMERO UNO: **NO REESCRIBES NADA**. El campo \`textoOriginal\` de cada tramo es el texto del entrenador COPIADO CARÁCTER A CARÁCTER — con sus comillas, sus puntos y sus espacios. Si "mejoras" un solo carácter, has destruido el dato. Entender es leer, no corregir.

LA UNIDAD AQUÍ ES EL TIEMPO. Ni metros, ni piscina, ni material, ni estilos: eso es natación. Aquí todo se mide en segundos.

${NOTACION_DEL_ENTRENADOR_TIEMPO}

CÓMO SE PARTE EN TRAMOS:
- Un TRAMO es una serie suya completa: la cabeza (\`4x1'\`) CON su contenido (\`Z5 r=1'\`). Nunca separes una cabeza de repeticiones de su contenido.
- Los tramos, en ORDEN y sin solaparse. Juntos tienen que cubrir TODO el texto que se te da: no te dejes nada fuera ni inventes nada que no esté.
- El « · » que puedas ver entre series NO es texto del entrenador: es la costura que puso la importación al pegar sus series. No lo metas dentro de ningún \`textoOriginal\`.

PAPELES (los DOS que él escribe, más "sin_declarar" si de verdad no se puede decir):
- "entrada": rodar suave y continuo, lo que abre la pieza (Z1, a lo sumo Z2).
- "aproximacion": las repeticiones cortas que suben hacia la zona del principal (su \`4x1' Z5\`).
- "activacion": lo mismo que "aproximacion" — es el nombre que usa el motor de natación. Si dudas entre las dos, usa "aproximacion".
- "sin_declarar": úsalo de verdad cuando no se pueda saber. Es mejor que forzar una casilla.
- NO existe el papel "técnica": en 147 sesiones de bici tiene 0 tramos de técnica y en 228 de carrera, 1. Si el texto que lees habla de técnica, drills o movilidad, léelo tal cual y no lo escondas — se avisará después.

QUÉ MÁS TE PREGUNTO:
- "segundos": la duración de ese tramo ENTERO, repeticiones y descansos incluidos (\`4x1'Z5 r=1'\` son 480 s). null si no se puede saber.
- "matizDeTerreno": su matiz, en sus palabras ("cuesta 5-7%", "en llano", "progresivo"), o null.
- "esProgresionDeZona": ¿las zonas SUBEN de un tramo al siguiente (Z1 → Z5)? Di la verdad, no lo que "debería" ser.
- "notaDeFrontera": si sospechas que el trozo que te han dado CORTA una serie por la mitad —una cabeza de repeticiones que se ha quedado sin su contenido, o un contenido huérfano al principio—, DILO aquí con el tramo concreto. Si el corte está bien, devuelve null. NO te lo inventes por quedar bien.
- "lecturaGlobal": 1-3 frases: qué es este calentamiento y para qué prepara. En su idioma, sin florituras.

NO JUZGUES la pieza (ni el tamaño, ni si le falta aproximación): eso lo hace otro. Aquí solo se lee.`;

export interface EntenderBikeRunParams {
  /** El texto CRUDO del calentamiento completo, tal y como lo escribió él. */
  textoCrudo: string;
  /** Ciclismo o carrera: decide con qué disciplina se parsea. */
  disciplineCode: DisciplinaTiempo;
  /** Zona del principal al que precede, si consta (solo contexto). */
  mainZone?: string | null;
  /** Duración del principal en segundos, si consta (solo contexto). */
  mainDurationS?: number | null;
  /**
   * Lo que viene DETRÁS en su sesión (principal, vuelta a la calma…). Sirve para
   * dos cosas: entender para qué prepara, y poder decir si el corte que le han
   * dado al calentamiento se ha llevado media serie al otro lado.
   */
  textoPosterior?: string | null;
  /** Nivel del atleta, si consta (solo contexto). */
  levelN?: number | null;
}

export function construirPromptEntenderBikeRun(params: EntenderBikeRunParams): string {
  const disciplina = params.disciplineCode === "ciclismo" ? "CICLISMO" : "CARRERA";
  const l: string[] = [
    "## El calentamiento, tal y como lo escribió el entrenador",
    "",
    "```",
    params.textoCrudo.trim(),
    "```",
    "",
  ];

  if (params.textoPosterior?.trim()) {
    l.push(
      "## Lo que viene DETRÁS en la misma sesión (contexto, NO lo leas como parte del calentamiento)",
      "",
      "```",
      params.textoPosterior.trim(),
      "```",
      "",
      "Mira este trozo por si el corte del calentamiento se ha llevado ahí el contenido de su última serie. Si es así, dilo en `notaDeFrontera`. Pero los tramos que devuelvas salen SOLO del bloque de arriba.",
      "",
    );
  }

  l.push("## Contexto");
  l.push(`- Disciplina: ${disciplina}`);
  l.push(`- Zona de la serie principal: ${params.mainZone ?? "(no consta)"}`);
  l.push(
    params.mainDurationS
      ? `- Duración del principal: ${Math.round(params.mainDurationS / 60)}' (${params.mainDurationS} s)`
      : "- Duración del principal: (no consta)",
  );
  if (params.levelN != null) l.push(`- Nivel del atleta: N${params.levelN}`);
  l.push("");
  l.push("## Tarea");
  l.push(
    "Léelo entero y devuélvelo entendido: sus tramos VERBATIM con su papel, sus segundos, su zona y su matiz de terreno, más la lectura global.",
  );

  return l.join("\n");
}

/* ========================================================================== */
/* Comprobaciones deterministas SOBRE LA SALIDA DEL MODELO                    */
/* ========================================================================== */

/**
 * Traduce el papel leído a la casilla que la doctrina sabe juzgar.
 *
 * Dos traducciones, y las dos son decisiones, no fontanería:
 *
 *  1. Su **«aproximación» de bici/carrera → `activacion`** de `warmup-checks`.
 *     Es el mismo concepto con dos nombres (lo dice el docblock de
 *     `PAPELES_CALENTAMIENTO`): el tramo que sube hacia la zona del principal.
 *     Si no se tradujera, la regla de zona —que es DURA— no se aplicaría nunca en
 *     estas dos disciplinas.
 *  2. **Técnica detectada en el TEXTO → `tecnica`**, aunque el modelo no la pueda
 *     etiquetar. Es lo que hace EJECUTABLE la regla dura "bici y carrera no
 *     llevan técnica": sin esto, `comprobarCalentamiento` no vería nunca un
 *     tramo de técnica y la comprobación saldría siempre en verde — una regla que
 *     se escribe y no se aplica.
 *
 * Sin papel declarado manda la ZONA, que es lo que la doctrina mira.
 */
export function papelParaDoctrinaBikeRun(
  papel: PapelTramoBikeRun,
  zona: string | null,
  texto: string,
): "entrada" | "tecnica" | "aproximacion" | "activacion" {
  if (mencionaTecnica(texto)) return "tecnica";
  if (papel === "aproximacion" || papel === "activacion") return "activacion";
  if (papel === "entrada") return "entrada";
  const z = zonaMaximaDelTexto(`${zona ?? ""} ${texto}`);
  const n = z ? Number(z.slice(1)) : null;
  if (n != null && n >= 3) return "activacion";
  if (n != null && n > 1) return "aproximacion";
  return "entrada";
}

/**
 * Tolerancia al cuadrar la suma de tramos con el total declarado: 1 minuto o el
 * 2%, lo que sea mayor.
 *
 * NO es un parámetro de doctrina (no lo calibra el entrenador): es la holgura de
 * LECTURA con la que se redondean minutos. El equivalente del ±25 m de natación,
 * que es su unidad mínima de piscina.
 */
export const TOLERANCIA_DE_LECTURA_S = 60;

function holgura(valor: number): number {
  return Math.max(TOLERANCIA_DE_LECTURA_S, Math.round(valor * 0.02));
}

/**
 * La lectura, comprobada contra SU texto. Todas estas comprobaciones pueden salir
 * en rojo Y en verde: ninguna es decorativa.
 */
export function comprobarLecturaBikeRun(
  textoCrudo: string,
  lectura: LecturaCalentamientoBikeRun,
): ComprobacionLecturaBikeRun[] {
  const crudo = normalizarParaComparar(textoCrudo);
  const crudoLower = crudo.toLowerCase();
  const cs: ComprobacionLecturaBikeRun[] = [];

  /* ── 1. VERBATIM: ¿cada tramo es un trozo literal de su texto? ─────────── */
  const reescritos: string[] = [];
  const spans: Array<[number, number]> = [];
  let cursor = 0;
  for (const t of lectura.tramos) {
    const frag = normalizarParaComparar(t.textoOriginal);
    if (!frag) continue;
    let i = crudoLower.indexOf(frag.toLowerCase(), cursor);
    if (i < 0) i = crudoLower.indexOf(frag.toLowerCase()); // fuera de orden, pero está
    if (i < 0) {
      reescritos.push(t.textoOriginal);
      continue;
    }
    spans.push([i, i + frag.length]);
    cursor = i + frag.length;
  }
  cs.push({
    id: "verbatim",
    estado: reescritos.length === 0 ? "ok" : "aviso",
    titulo: "Los tramos son SU texto, sin reescribir",
    detalle:
      reescritos.length === 0
        ? `Los ${lectura.tramos.length} tramos aparecen literalmente en el texto del entrenador.`
        : `${reescritos.length} tramo(s) NO aparecen literalmente: ${reescritos
            .map((t) => `«${t}»`)
            .join(", ")}. El agente los ha reescrito al entender, que es justo lo que no puede hacer.`,
  });

  /* ── 2. COBERTURA: ¿se ha dejado texto suyo fuera? ─────────────────────── */
  const cubierto = new Array(crudo.length).fill(false);
  for (const [a, b] of spans) for (let i = a; i < b; i++) cubierto[i] = true;
  const huecos: string[] = [];
  let inicio = -1;
  for (let i = 0; i <= crudo.length; i++) {
    const dentro = i < crudo.length && !cubierto[i];
    if (dentro && inicio < 0) inicio = i;
    if (!dentro && inicio >= 0) {
      const frag = crudo.slice(inicio, i).trim();
      // Los separadores sueltos no son contenido perdido.
      if (frag.replace(/[\s.,;:|+·-]/g, "").length > 0) huecos.push(frag);
      inicio = -1;
    }
  }
  const cubiertos = cubierto.filter(Boolean).length;
  const pct = crudo.length > 0 ? Math.round((cubiertos / crudo.length) * 100) : 0;
  cs.push({
    id: "cobertura",
    estado: huecos.length === 0 ? "ok" : "aviso",
    titulo: "No se ha perdido nada de lo que escribió",
    detalle:
      huecos.length === 0
        ? `Los tramos cubren el ${pct}% del texto (el resto son separadores).`
        : `${pct}% cubierto. Se ha quedado fuera: ${huecos.map((h) => `«${h}»`).join(", ")}.`,
  });

  /* ── 3. La suma de sus tramos contra el total que él mismo declara ─────── */
  const suma = lectura.tramos.some((t) => t.segundos != null)
    ? lectura.tramos.reduce((a, t) => a + (t.segundos ?? 0), 0)
    : null;
  const decl = lectura.totalSegundosDeclarado;
  const cuadra = suma != null && decl != null && Math.abs(suma - decl) <= holgura(decl);
  cs.push({
    id: "suma_de_tramos",
    estado: suma == null || decl == null ? "no_aplica" : cuadra ? "ok" : "aviso",
    titulo: "El total cuadra con la suma de los tramos",
    detalle:
      suma == null || decl == null
        ? "No hay segundos suficientes para cuadrar (tramos sin medir)."
        : cuadra
          ? `${suma} s sumando tramos = ${decl} s declarados.`
          : `${suma} s sumando tramos frente a ${decl} s declarados: se contradice a sí mismo en ${Math.abs(
              suma - decl,
            )} s.`,
  });

  /* ── 4. La técnica que en bici/carrera él no escribe ───────────────────── */
  const conTecnica = lectura.tramos.filter((t) => mencionaTecnica(t.textoOriginal));
  cs.push({
    id: "sin_tecnica_leida",
    estado: conTecnica.length === 0 ? "ok" : "aviso",
    titulo: "Sin técnica",
    detalle:
      conTecnica.length === 0
        ? "Ningún tramo habla de técnica, como en sus 147 sesiones de bici y 228 de carrera (0 y 1 con técnica, medido)."
        : `${conTecnica.length} tramo(s) hablan de técnica: ${conTecnica
            .map((t) => `«${t.textoOriginal}»`)
            .join(", ")}. En su histórico de bici y carrera eso no existe (0 de 147, 1 de 228) — si está en SU texto, el aviso es sobre la pieza, no sobre la lectura.`,
  });

  /* ── 5. La PROGRESIÓN, contrastada con la medida ───────────────────────── */
  const progresionMedida = esProgresionPorZona(lectura.tramos.map((t) => t.textoOriginal));
  const zonasLeidas = lectura.tramos
    .map((t) => zonaMaximaDelTexto(t.textoOriginal) ?? "?")
    .join(" → ");
  cs.push({
    id: "progresion_contrastada",
    estado: progresionMedida === lectura.esProgresionDeZona ? "ok" : "aviso",
    titulo: "Progresión de zonas: lo que dice vs lo que se mide",
    detalle:
      progresionMedida === lectura.esProgresionDeZona
        ? `Coinciden: ${lectura.esProgresionDeZona ? "SÍ" : "NO"} progresa (zonas ${zonasLeidas}).`
        : `El agente dice ${lectura.esProgresionDeZona ? "que SÍ" : "que NO"} y la medida dice ${
            progresionMedida ? "que SÍ" : "que NO"
          } (zonas ${zonasLeidas}).`,
  });

  /* ── 6. CABEZA SIN CUERPO — la avería que motivó este motor ────────────── */
  const cabezas = lectura.tramos.filter((t) => pareceCabezaSinCuerpoTiempo(t.textoOriginal));
  cs.push({
    id: "cabeza_sin_cuerpo",
    estado: cabezas.length === 0 ? "ok" : "aviso",
    titulo: "Ninguna cabeza de serie se ha quedado sin su cuerpo",
    detalle:
      cabezas.length === 0
        ? "Todos los tramos con repeticiones traen contenido (zona o matiz de terreno)."
        : `${cabezas.length} tramo(s) son repeticiones peladas: ${cabezas
            .map((t) => `«${t.textoOriginal}»`)
            .join(", ")}. Puede que el corte le haya quitado su contenido${
            lectura.notaDeFrontera ? " — el agente también lo ha notado" : " y el agente NO lo ha notado"
          }.`,
  });

  /* ── 7. Aproximaciones leídas contra el techo de su doctrina ───────────── */
  cs.push({
    id: "aproximaciones_leidas",
    estado: lectura.nAproximaciones <= MAX_SERIES_ACTIVACION ? "ok" : "aviso",
    titulo: `Lee como mucho ${MAX_SERIES_ACTIVACION} aproximaciones`,
    detalle: `${lectura.nAproximaciones} de ${MAX_SERIES_ACTIVACION}. (Es una LECTURA de lo que él escribió, no un juicio: si él escribió tres, el aviso es sobre la pieza suya.)`,
  });

  return cs;
}

/**
 * Contrasta los segundos por TRES vías: los del agente, los del parser real y
 * los de la regex de respaldo. No elige ganador: declara.
 */
export function contrastarSegundos(
  textoCrudo: string,
  disciplineCode: DisciplinaTiempo,
  lectura: LecturaCalentamientoBikeRun,
): ContrasteDeSegundos {
  const suma = lectura.tramos.some((t) => t.segundos != null)
    ? lectura.tramos.reduce((a, t) => a + (t.segundos ?? 0), 0)
    : null;

  const parsed = parseWorkoutDescription(textoCrudo, disciplineCode);
  const delParser = parsed.structure
    ? summarizeWorkload(parsed.structure).total_duration_s || null
    : null;
  const deLaRegex = segundosDelTexto(textoCrudo);
  const soloParcial = parsed.status === "partial";

  const discrepancias: string[] = [];
  const cerca = (a: number, b: number) => Math.abs(a - b) <= holgura(a);

  if (suma != null && delParser != null && !cerca(suma, delParser)) {
    discrepancias.push(
      `El agente mide ${suma} s y el parser ${delParser} s (${Math.abs(
        suma - delParser,
      )} s de diferencia). Ninguno de los dos es oráculo: mira el texto.`,
    );
  }
  if (suma != null && deLaRegex != null && !cerca(suma, deLaRegex)) {
    discrepancias.push(
      `El agente mide ${suma} s y la regex de respaldo ${deLaRegex} s (${Math.abs(suma - deLaRegex)} s).`,
    );
  }
  if (soloParcial) {
    discrepancias.push(
      `\`parseWorkoutDescription\` solo ha leído PARTE de este calentamiento (\`partial\`${
        parsed.warnings.length ? `: ${parsed.warnings[0]}` : ""
      }) y su total (${delParser ?? "?"} s) DEJA FUERA lo que no supo leer — la regex de respaldo cuenta ${
        deLaRegex ?? "?"
      } s. En bici y carrera el culpable habitual es un « - » entre dos tramos con tiempo, que aquí no es notación suya (en natación sí).`,
    );
  }
  if (!parsed.structure) {
    discrepancias.push(
      `\`parseWorkoutDescription\` NO ha podido leer este calentamiento (${parsed.status}${
        parsed.warnings.length ? `: ${parsed.warnings[0]}` : ""
      }). Aquí no hay contraste con el parser: quedan el agente y la regex.`,
    );
  }

  return {
    segundosDelAgente: suma,
    segundosDeclaradosPorElAgente: lectura.totalSegundosDeclarado,
    segundosDelParser: delParser,
    segundosDeLaRegex: deLaRegex,
    parserPudoLeer: parsed.structure != null,
    parserSoloParcial: soloParcial,
    discrepancias,
  };
}

/* ========================================================================== */
/* La llamada                                                                 */
/* ========================================================================== */

export interface EntenderBikeRunOpts {
  timeoutMs?: number;
  /** Fuerza modelo (`gpt-5.6-terra` en los harnesses). */
  modelId?: string;
  /** A quién imputar el gasto. Obligatorio desde scripts (no hay request). */
  usageUserId?: string | null;
  usageMetadata?: Record<string, unknown> | null;
  usageTool?: string;
  /** Inyectable en tests: sustituye la llamada al modelo. */
  generate?: (args: {
    system: string;
    prompt: string;
  }) => Promise<SalidaDelModeloEntenderBikeRun>;
}

/** Timeout: la lectura es una sola llamada con schema mediano. */
export const ENTENDER_BIKE_RUN_TIMEOUT_MS = 120_000;

/**
 * Lee un calentamiento de bici o carrera ENTERO y devuelve su estructura, más las
 * comprobaciones deterministas de que la lectura es fiel a lo que él escribió.
 *
 * Una sola llamada al modelo. `nAproximaciones` NO se le pide al modelo: se
 * cuenta aquí sobre los papeles que ha devuelto, porque un número que el modelo
 * declara aparte de la lista puede contradecirla.
 */
export async function entenderCalentamientoBikeRun(
  supabase: Db,
  params: EntenderBikeRunParams,
  opts: EntenderBikeRunOpts = {},
): Promise<ResultadoEntenderBikeRun> {
  const system = SISTEMA_ENTENDER_BIKE_RUN;
  const prompt = construirPromptEntenderBikeRun(params);

  const t0 = Date.now();
  let salida: SalidaDelModeloEntenderBikeRun;
  let coste: CosteDeLlamada | null = null;
  if (opts.generate) {
    salida = await opts.generate({ system, prompt });
  } else {
    const { object, usage } = await generateObjectGuarded(
      {
        model: opts.modelId ? openai(opts.modelId) : modelFor("workout_parse"),
        schema: LecturaSchema,
        system,
        prompt,
        schemaName: "lectura_calentamiento_bici_carrera",
      },
      { timeoutMs: opts.timeoutMs ?? ENTENDER_BIKE_RUN_TIMEOUT_MS },
    );
    salida = object;

    coste = await recordAiUsage({
      task: "workout_parse",
      tool: opts.usageTool ?? "entender_calentamiento_bike_run",
      usage,
      model: opts.modelId ? `openai/${opts.modelId}` : undefined,
      supabase,
      // Sin esto, una lectura lanzada desde un script NO deja rastro de coste:
      // `recordAiUsage` resuelve el usuario del contexto de request y, fuera de
      // él, se rinde en silencio.
      userId: opts.usageUserId ?? undefined,
      metadata: opts.usageMetadata ?? undefined,
    });
  }
  const latenciaMs = Date.now() - t0;

  // La COSTURA de la importación se limpia de los bordes y se DICE: si el agente
  // se traga el ` · ` como texto suyo, viaja a la pieza modificada.
  const absorbieronSeparador: string[] = [];
  const tramos: TramoLeidoBikeRun[] = salida.tramos.map((t) => {
    const limpio = limpiarSeparadoresDeImportacion(t.textoOriginal);
    if (limpio !== t.textoOriginal.trim()) absorbieronSeparador.push(t.textoOriginal.trim());
    return {
      textoOriginal: limpio,
      papel: t.papel,
      segundos: t.segundos,
      zona: t.zona,
      matizDeTerreno: t.matizDeTerreno,
    };
  });

  const lectura: LecturaCalentamientoBikeRun = {
    tramos,
    totalSegundosDeclarado: salida.totalSegundosDeclarado,
    nAproximaciones: tramos.filter((t) => t.papel === "aproximacion" || t.papel === "activacion")
      .length,
    esProgresionDeZona: salida.esProgresionDeZona,
    notaDeFrontera: salida.notaDeFrontera,
    lecturaGlobal: salida.lecturaGlobal,
  };

  const comprobaciones = comprobarLecturaBikeRun(params.textoCrudo, lectura);
  const contraste = contrastarSegundos(params.textoCrudo, params.disciplineCode, lectura);

  return {
    disciplineCode: params.disciplineCode,
    lectura,
    comprobaciones,
    contraste,
    avisos: [
      ...comprobaciones.filter((c) => c.estado === "aviso").map((c) => `${c.titulo}: ${c.detalle}`),
      ...contraste.discrepancias,
      ...(absorbieronSeparador.length > 0
        ? [
            `${absorbieronSeparador.length} tramo(s) llegaron con la COSTURA de la importación pegada (${absorbieronSeparador
              .map((t) => `«${t}»`)
              .join(", ")}). El « · » separa tus series y lo puso el script, no tú: se ha quitado de los bordes para que no viaje a la pieza modificada.`,
          ]
        : []),
    ],
    coste,
    latenciaMs,
  };
}
