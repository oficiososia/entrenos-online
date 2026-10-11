/**
 * CALENTAMIENTOS DE BICI Y CARRERA — propuesta, nunca escritura.
 *
 * ── POR QUÉ HAY QUE GENERAR, NO ESCALAR ──────────────────────────────────────
 * En natación el catálogo tiene 4 piezas distintas y 174 segmentos: había algo
 * que servir y el trabajo era escalarlo. En bici y carrera hay **UNA sola pieza
 * en todo el catálogo, compartida por 340 bloques** (`discipline_id` NULL). No
 * hay nada que ordenar ni que escalar: falta CONTENIDO. Por eso esto genera.
 *
 * ── LA DOCTRINA, MEDIDA SOBRE SUS SESIONES ───────────────────────────────────
 * Y es mucho más pequeña que la de natación, que es justo lo que la hace fácil:
 *
 *   · **DOS papeles**: entrada + aproximación. Nada más.
 *   · **1,5 tramos de media** por calentamiento.
 *   · **Secuencia dominante**: `50' Z1 + 4x1' Z5` y sus parientes.
 *   · **CERO técnica**: 0 de 147 sesiones de bici y 1 de 228 de carrera. No se
 *     inventa un papel que él no escribe.
 *   · La **aproximación la manda la ZONA del principal**, igual que la
 *     activación de natación (`ZONA_MINIMA_CON_ACTIVACION`): Z1 no lleva.
 *
 * ── POR QUÉ BICI Y CARRERA EN EL MISMO SITIO ─────────────────────────────────
 * Porque la doctrina medida es LA MISMA para las dos: dos papeles, cero
 * técnica, mismo ratio (`BIKE_RUN_WARMUP_SCALING`), misma unidad (segundos).
 * Partirlo en dos ficheros gemelos sería duplicar para aparentar simetría.
 * Carrera importa de aquí mismo (no hay `lib/ai/run/`): la disciplina entra
 * como PARÁMETRO (`DisciplinaTiempo`), y sí cambia lo que toca — la notación
 * de carrera admite metros y la de bici potencia (`PZ`), y el parser las lee
 * distinto. El día que se mida una diferencia de DOCTRINA entre ambas, nacerá
 * `lib/ai/run/` con su propio motor.
 *
 * ── QUÉ EMITE EL MODELO Y QUÉ HACE ESTE MÓDULO ───────────────────────────────
 * El modelo emite **notación del entrenador en campos SEPARADOS por papel**
 * (`entrada`, `aproximacion`), no un texto suelto. Dos ventajas que se pagan
 * solas: (a) el papel es un dato, no una adivinanza sobre una cadena, y (b) la
 * regla de zona se puede EJECUTAR — si el principal es Z1, la aproximación se
 * CAE aquí, en código, como ya hace `ajustarCalentamiento` con las piezas
 * suyas. No basta con pedírselo al modelo en el prompt: eso es una regla que se
 * escribe y no se aplica.
 *
 * El juez final del texto es el PARSER (`parseWorkoutDescription`), no una
 * regex de este fichero: lo que no parsea sale marcado, no colado.
 *
 * NO PERSISTE NADA. Ni una escritura en el catálogo.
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
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import {
  notaDeRatioEnDisputa,
  numeroDeZona,
  pideActivacion,
  type DeclaracionDeBanda,
} from "@/lib/library/warmup-doctrine";
import {
  bandaDelPeldano,
  comprobarCalentamiento,
  type Comprobacion,
  type SerieCalentamiento,
} from "@/lib/library/warmup-checks";

type Db = SupabaseClient<Database>;

/** Las dos disciplinas que comparten esta doctrina. */
export type DisciplinaTiempo = "ciclismo" | "carrera";

/* ========================================================================== */
/* Prompt                                                                     */
/* ========================================================================== */

/**
 * Palabras que delatan un tramo de TÉCNICA. Se usan para COMPROBAR la salida,
 * no para filtrarla: si el modelo cuela técnica en bici, el entrenador lo ve
 * marcado en vez de descubrirlo leyendo.
 */
const PALABRAS_DE_TECNICA = [
  "técnica",
  "tecnica",
  "drill",
  "cadencia alta",
  "skipping",
  "educativo",
  "movilidad",
];

const SISTEMA = `Eres el entrenador de triatlón escribiendo un CALENTAMIENTO de ciclismo o carrera para uno de sus atletas. Escribes EN SU NOTACIÓN, que es numérica y compacta.

SU DOCTRINA (medida sobre sus propias sesiones — NO la discutas, NO la amplíes):
- DOS PAPELES Y SOLO DOS: "entrada" (rodar suave, un tramo continuo) y "aproximación" (repeticiones cortas que suben hacia la zona del principal). Sus calentamientos tienen 1,5 tramos de media.
- CERO TÉCNICA. En 147 sesiones de bici tiene 0 tramos de técnica y en 228 de carrera, 1. No escribas técnica, ni drills, ni educativos, ni movilidad, ni cadencia. Aquí no existe.
- La APROXIMACIÓN la manda la zona del principal: si el principal es Z1 NO hay aproximación (no hay salto que preparar); de Z2 en adelante sí, y apunta a la zona del principal.
- Su secuencia dominante es del tipo "50' Z1 + 4x1' Z5".

NOTACIÓN (respétala al carácter):
- El tiempo SIEMPRE con marca explícita: 50' (minutos), 30" (segundos), 1'30". NUNCA escribas "min", ni "minutos", ni un número desnudo.
- Repeticiones: Nx<tramo>, p.ej. 4x1'Z5, 6x30"Z6.
- Descanso dentro de la serie: r=1' ; descanso entre series: R=3'.
- Zona pegada o con espacio: Z1..Z8. En CICLISMO, si es potencia, PZ1..PZ8.
- Nada de palabras dentro de la notación salvo un matiz suyo de terreno ("cuesta 5-7%", "en llano"), y solo si aporta.

REGLAS DE SALIDA:
- "entrada": SIEMPRE presente. Un tramo continuo suave (Z1, a lo sumo Z2).
- "aproximacion": el tramo de repeticiones hacia la zona del principal, o null si el principal es Z1.
- Cada propuesta tiene que ser DE VERDAD distinta de las otras (otra duración de entrada, otro formato de repeticiones, otro escalón de zonas), no la misma con los números movidos. Sus calentamientos no son todos iguales: si salen clónicos, el trabajo está mal hecho.
- "etiqueta": 2-4 palabras que resuman la forma ("entrada larga + toques").
- "rationale": UNA frase en español explicando qué prepara.`;

const PropuestaSchema = z.object({
  etiqueta: z.string().min(2).max(60),
  entrada: z.string().min(2).max(160),
  /** `null` cuando el principal es Z1 (o cuando el modelo decide no ponerla). */
  aproximacion: z.string().max(160).nullable(),
  rationale: z.string().min(1).max(400),
});

const SalidaSchema = z.object({
  propuestas: z.array(PropuestaSchema).min(1).max(3),
});

export function construirPromptBikeRun(params: BikeRunWarmupParams): string {
  const quiere = pideActivacion(params.mainZone);
  const objetivo = params.targetDurationS ?? null;
  const disciplina = params.discipline === "ciclismo" ? "CICLISMO" : "CARRERA";

  const lineas: string[] = [
    `## El entreno para el que se calienta`,
    `- Disciplina: ${disciplina}`,
    `- Zona del principal: ${params.mainZone ?? "(no declarada)"}`,
    params.mainDurationS
      ? `- Duración del principal: ${Math.round(params.mainDurationS / 60)}' (${params.mainDurationS} s)`
      : `- Duración del principal: (no consta)`,
  ];

  if (objetivo) {
    lineas.push(
      `- Duración OBJETIVO del calentamiento: ~${Math.round(objetivo / 60)}' (${objetivo} s). Es el tamaño que pide este peldaño; ajústate a él.`,
    );
  }

  // El eje de TAMAÑO, cuando la variante lo pide. Va con su propio titular para
  // que no se lea como un matiz del objetivo: es una instrucción distinta.
  if (params.notaDeVariante) {
    lineas.push("", "## El tamaño de ESTA variante", params.notaDeVariante);
  }

  lineas.push(
    "",
    "## La aproximación, en este caso concreto",
    quiere === false
      ? `El principal es ${params.mainZone}: **NO lleva aproximación**. Devuelve \`aproximacion: null\`. Solo la entrada.`
      : quiere === true
        ? `El principal es ${params.mainZone}: **SÍ lleva aproximación**, y apunta a esa zona (toques cortos que la rocen, no que la agoten).`
        : `El principal no declara zona: pon aproximación solo si el resto del contexto la justifica; si dudas, déjala en null.`,
  );

  if (params.ejemplosDelCoach && params.ejemplosDelCoach.length > 0) {
    lineas.push(
      "",
      "## Así los escribe ÉL (de su catálogo real — imita su notación, no inventes otra)",
      ...params.ejemplosDelCoach.slice(0, 6).map((e) => `  · ${e}`),
    );
  }

  lineas.push(
    "",
    "## Tarea",
    `Escribe ${params.count ?? 2} calentamientos DISTINTOS entre sí para este entreno, cada uno con su entrada y (si toca) su aproximación.`,
  );

  return lineas.join("\n");
}

/* ========================================================================== */
/* Tipos de la propuesta                                                      */
/* ========================================================================== */

export interface BikeRunWarmupParams {
  discipline: DisciplinaTiempo;
  /** Zona del principal (`"Z5"`). Sin ella la regla de aproximación no decide. */
  mainZone: string | null;
  /** Duración del principal en segundos (dimensiona el calentamiento). */
  mainDurationS?: number | null;
  /** Duración objetivo del calentamiento (s). Si falta, se deriva del principal. */
  targetDurationS?: number | null;
  /** Cuántas propuestas (1-3). Default 2. */
  count?: number;
  /** Piezas suyas del catálogo, como ancla de estilo. */
  ejemplosDelCoach?: string[];
  /**
   * Esta pieza es la variante CORTA o LARGA de su peldaño y se sale de la banda
   * a propósito. Se le pasa tal cual al juez para que el aviso de tamaño salga
   * informativo en vez de como reproche. Ver `DeclaracionDeBanda`.
   */
  bandaSuperada?: DeclaracionDeBanda | null;
  /** Instrucción de TAMAÑO que trae la variante (eje distinto del de forma). */
  notaDeVariante?: string | null;
}

export interface BikeRunWarmupProposal {
  id: string;
  etiqueta: string;
  /** Notación final de la pieza entera (entrada + aproximación). */
  texto: string;
  /** Tramos, ya con su papel. */
  tramos: SerieCalentamiento[];
  /** Estructura parseada. `null` si el parser no la pudo leer. */
  structure: WorkoutStructure | null;
  totalDurationS: number | null;
  rationale: string;
  comprobaciones: Comprobacion[];
  warnings: string[];
}

export interface BikeRunWarmupResult {
  discipline: DisciplinaTiempo;
  mainZone: string | null;
  mainDurationS: number | null;
  targetDurationS: number | null;
  banda: { min: number; max: number; objetivo: number } | null;
  proposals: BikeRunWarmupProposal[];
  warnings: string[];
  /** Lo que costó la llamada (null con `generate` inyectado o si no se pudo medir). */
  coste?: CosteDeLlamada | null;
  /** Milisegundos de la llamada al modelo, medidos AQUÍ (no en el navegador). */
  latenciaMs?: number;
}

export interface BikeRunWarmupOpts {
  timeoutMs?: number;
  /** Fuerza modelo (`gpt-5.6-terra` en los harnesses). */
  modelId?: string;
  /** A quién imputar el gasto. Obligatorio desde scripts (no hay request). */
  usageUserId?: string | null;
  /** Se mezcla en `ai_usage.metadata` (p.ej. `{ run_id }`). */
  usageMetadata?: Record<string, unknown> | null;
  usageTool?: string;
  /** Inyectable en tests: sustituye la llamada al modelo. */
  generate?: (args: {
    system: string;
    prompt: string;
  }) => Promise<z.infer<typeof SalidaSchema>>;
}

/* ========================================================================== */
/* Lectura de un tramo ya escrito                                             */
/* ========================================================================== */

/** Duración (s) de una estructura ya parseada. */
export function duracionDeEstructura(s: WorkoutStructure | null): number | null {
  if (!s) return null;
  const total = summarizeWorkload(s).total_duration_s;
  return total > 0 ? total : null;
}

/** Zona PICO de una estructura (la que decide si el tramo activa). */
export function zonaPicoDeEstructura(s: WorkoutStructure | null): string | null {
  if (!s) return null;
  let max: number | null = null;
  const visitar = (steps: Step[]) => {
    for (const step of steps) {
      if (step.children) visitar(step.children);
      for (const t of [step.target, step.ramp_from, step.ramp_to]) {
        const n = numeroDeZona(t?.zone);
        if (n !== null && (max === null || n > max)) max = n;
      }
    }
  };
  visitar(s.steps);
  return max === null ? null : `Z${max}`;
}

/** Lee un tramo suelto (lo parsea y lo mide) para poder juzgarlo. */
export function leerTramo(
  texto: string,
  papel: SerieCalentamiento["papel"],
  discipline: DisciplinaTiempo,
): SerieCalentamiento {
  const parsed = parseWorkoutDescription(texto, discipline);
  return {
    texto,
    papel,
    zona: zonaPicoDeEstructura(parsed.structure),
    cantidad: duracionDeEstructura(parsed.structure),
  };
}

/** ¿Este texto habla de técnica (que en bici/carrera él no escribe)? */
export function mencionaTecnica(texto: string): boolean {
  const t = texto.toLowerCase();
  return PALABRAS_DE_TECNICA.some((p) => t.includes(p));
}

/* ========================================================================== */
/* Propuesta                                                                  */
/* ========================================================================== */

/**
 * Propone 1-3 calentamientos de bici o carrera coherentes con el principal.
 *
 * UNA sola llamada al modelo para las N propuestas (a diferencia de natación,
 * que hace una por variante): el schema de aquí es diminuto y meterlas todas en
 * la misma llamada las hace comparables entre sí —el modelo VE las otras dos
 * mientras escribe la tercera, que es la palanca de variedad más barata que
 * hay— además de dividir el coste por tres.
 */
export async function proposeBikeRunWarmups(
  supabase: Db,
  params: BikeRunWarmupParams,
  opts: BikeRunWarmupOpts = {},
): Promise<BikeRunWarmupResult> {
  const count = Math.max(1, Math.min(3, params.count ?? 2));

  // ── LA BANDA CON LA QUE SE JUZGA ES LA MISMA CON LA QUE SE PIDE ──────────
  // Aquí estaba el fallo: se llamaba a `bandaDeCalentamiento(mainDurationS,
  // BIKE_RUN_WARMUP_SCALING)` —el RATIO— ignorando `params.mainZone`, que está
  // tres líneas más arriba, mientras el llamante (`warmup-proposal-for-block`)
  // pedía el tamaño por ZONA. Con un principal Z4 de 20' eso daba `[480, 480]`
  // contra `[600, 900]`: bandas que ni se tocan, así que TODA propuesta salía
  // «fuera de banda» aunque fuera exactamente la del tamaño pedido. Medido:
  // 298 de los 340 bloques de bici/carrera con zona estaban en ese cruce.
  const banda = bandaDelPeldano(
    { disciplineCode: params.discipline, mainZone: params.mainZone },
    params.mainDurationS,
  )?.banda ?? null;
  const targetDurationS = params.targetDurationS ?? banda?.objetivo ?? null;
  const warnings: string[] = [];

  const system = SISTEMA;
  const prompt = construirPromptBikeRun({ ...params, count, targetDurationS });

  const t0 = Date.now();
  let salida: z.infer<typeof SalidaSchema>;
  let coste: CosteDeLlamada | null = null;
  if (opts.generate) {
    salida = await opts.generate({ system, prompt });
  } else {
    const { object, usage } = await generateObjectGuarded(
      {
        model: opts.modelId ? openai(opts.modelId) : modelFor("workout_variation"),
        schema: SalidaSchema,
        system,
        prompt,
        schemaName: "calentamientos_bici_carrera",
      },
      { timeoutMs: opts.timeoutMs ?? 90_000 },
    );
    salida = object;

    coste = await recordAiUsage({
      task: "workout_variation",
      tool: opts.usageTool ?? "propose_bike_run_warmups",
      usage,
      model: opts.modelId ? `openai/${opts.modelId}` : undefined,
      supabase,
      // Sin esto, una generación lanzada desde un script NO deja rastro de
      // coste: `recordAiUsage` resuelve el usuario del contexto de request y,
      // fuera de él, se rinde en silencio.
      userId: opts.usageUserId ?? undefined,
      metadata: opts.usageMetadata ?? undefined,
    });
  }

  const quiere = pideActivacion(params.mainZone);
  const proposals: BikeRunWarmupProposal[] = [];

  salida.propuestas.slice(0, count).forEach((p, i) => {
    const avisos: string[] = [];

    // ── LA REGLA DE ZONA, EJECUTADA ────────────────────────────────────────
    // No se le pide al modelo y se confía: si el principal es Z1 y aun así ha
    // escrito aproximación, se CAE aquí — el mismo trato que `ajustarCalentamiento`
    // le da a las piezas suyas. Y se DICE, porque una pieza que cambia sin
    // avisar es indistinguible de una que salió bien.
    let aproximacion = p.aproximacion?.trim() || null;
    if (quiere === false && aproximacion) {
      avisos.push(
        `El principal va en ${params.mainZone} y Z1 no lleva aproximación: se ha QUITADO la que devolvió el modelo («${aproximacion}»).`,
      );
      aproximacion = null;
    }

    const entrada = p.entrada.trim();
    const tramos: SerieCalentamiento[] = [leerTramo(entrada, "entrada", params.discipline)];
    if (aproximacion) {
      tramos.push(leerTramo(aproximacion, "activacion", params.discipline));
    }

    // ── El PARSER como juez del texto ──────────────────────────────────────
    for (const tramo of tramos) {
      if (tramo.cantidad == null) {
        avisos.push(
          `El tramo «${tramo.texto}» no se ha podido leer como notación de ${params.discipline}: revísalo (el parser no entiende "min"; usa 50' y 30").`,
        );
      }
      if (mencionaTecnica(tramo.texto)) {
        avisos.push(
          `El tramo «${tramo.texto}» menciona técnica, y en ${params.discipline} él no escribe técnica (0 de 147 sesiones de bici, 1 de 228 de carrera).`,
        );
      }
    }

    const texto = tramos.map((t) => t.texto).join(" + ");
    const parsedEntera = parseWorkoutDescription(texto, params.discipline);
    const totalDurationS =
      duracionDeEstructura(parsedEntera.structure) ??
      (tramos.some((t) => t.cantidad != null)
        ? tramos.reduce((acc, t) => acc + (t.cantidad ?? 0), 0)
        : null);

    const { comprobaciones, avisos: avisosDoctrina } = comprobarCalentamiento({
      disciplineCode: params.discipline,
      measure: "seconds",
      mainZone: params.mainZone,
      series: tramos,
      totalCantidad: totalDurationS,
      objetivo: targetDurationS,
      banda: banda ? { min: banda.min, max: banda.max } : null,
      notaDeBanda: notaDeRatioEnDisputa(params.discipline),
      bandaSuperada: params.bandaSuperada ?? null,
    });

    proposals.push({
      id: `${params.discipline}_${i + 1}`,
      etiqueta: p.etiqueta.trim(),
      texto,
      tramos,
      structure: parsedEntera.structure,
      totalDurationS,
      rationale: p.rationale.trim(),
      comprobaciones,
      warnings: [...avisos, ...avisosDoctrina],
    });
  });

  if (proposals.length === 0) {
    warnings.push("El modelo no devolvió ninguna propuesta utilizable.");
  }

  return {
    discipline: params.discipline,
    mainZone: params.mainZone,
    mainDurationS: params.mainDurationS ?? null,
    targetDurationS,
    banda,
    proposals,
    warnings,
    coste,
    latenciaMs: Date.now() - t0,
  };
}
