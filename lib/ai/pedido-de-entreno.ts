/**
 * pedido-de-entreno.ts — PROPONER UN ENTRENO CON LA IA: cuando en su
 * biblioteca no hay nada que encaje, o cuando él pide «uno nuevo» con lo suyo
 * delante (y, en la semana 1 de un bloque, su ESCALERA). Propuesta
 * `docs/specs/pide-un-entreno/propuesta.md` §4; sus decisiones del 16-oct.
 *
 * ── POCO ANCLADA, A PROPÓSITO ───────────────────────────────────────────────
 * «Si lo anclamos no funciona» (él, sobre `findOrGenerateRung`, que manda tres
 * hermanos de la celda). El prompt lleva, y nada más: el pedido; el nivel; el
 * MARCO de su doctrina (calentamiento y vuelta, para que escriba solo la
 * principal y sepa cuánto le cabe); SU SINTAXIS (reglas + 2-3 ejemplos de su
 * biblioteca de OTRAS zonas, `EJEMPLOS_DE_NOTACION`, que el lector lee
 * enteros); la ley dura; y en la semana 1, el bloque. NINGÚN peldaño suyo de
 * esa celda como ejemplo: `construirPromptDelPedido` quita cualquier ejemplo
 * que coincida con uno (lo comprueba un test).
 *
 * ── «PROPONER UNO NUEVO»: LO QUE NO DEBE REPETIR ────────────────────────────
 * Cuando él pide uno nuevo con resultados delante (16-oct: «¿cómo hago aquí un
 * nuevo entreno?»), `excluir` lleva los textos de lo encontrado y de lo ya
 * propuesto en esa pantalla. Van al prompt SOLO como lista de lo que no se
 * puede devolver, y la verificación lo hace cumplir: una principal con la
 * misma `firmaExacta` que una excluida es una violación (y gasta el reintento).
 *
 * ── VERIFICAR: SEGURIDAD, NO ANCLA ──────────────────────────────────────────
 * Lo que vuelve pasa `verificarPrincipal` (y `verificarEscalera` + la principal
 * de cada paso). Si falla, UN reintento con las violaciones literales; si
 * vuelve a fallar, se devuelve con lo que falla y la pantalla apaga «Guardar».
 *
 * ── DINERO ─────────────────────────────────────────────────────────────────
 * `PEDIDO_GUARDAS`: tope de salida 4.000 tokens, sin reintento del SDK, 60 s,
 * razonamiento bajo, y una salida sin principal es un FALLO con su coste. Cada
 * intento —también el fallido (`usoDeLlamadaFallida`)— va a `ai_usage` con la
 * tarea `workout_request`. Modelo: `modelFor("workout_request")`
 * (`model-config.ts`, UNA línea para cambiarlo).
 *
 * Quién lo llama: `app/(app)/library/pedido-actions.ts` (`proponerConIA`).
 * Las dependencias (la llamada y el registro) se inyectan: los tests no llaman
 * a ningún proveedor.
 */

import { z } from "zod";

import { modelFor } from "@/lib/ai/model-config";
import {
  generateObjectGuarded,
  usoDeLlamadaFallida,
  type UsoDeLlamada,
} from "@/lib/ai/generate-object-guarded";
import { recordAiUsage, normalizeUsage } from "@/lib/ai/usage-recorder";
import { computeCost, MODEL_KEY_FOR_TASK } from "@/lib/ai/pricing";
import { firmaExacta } from "@/lib/library/firma-exacta";
import type { Pedido } from "@/lib/library/pedido/leer-pedido";
import { calentamientoDeDoctrina, TOLERANCIA_DE_DURACION, VUELTA_A_LA_CALMA_S } from "@/lib/library/pedido/marco";
import { pedidoEnSuUnidad, verificarPrincipal, type Verificacion } from "@/lib/library/pedido/verificar";
import {
  SUBIDA_MAXIMA_POR_PASO,
  verificarEscalera,
  type EscaleraVerificada,
  type PeldanosDelBloque,
} from "@/lib/library/pedido/escalera-del-bloque";
import { continuousCapFor } from "@/lib/workouts/tope-continuo";
import { REPETICIONES_MAXIMAS } from "@/lib/workouts/ley-dura";
import type { PeldanoComparable } from "@/lib/library/firma-exacta";

export const TAREA_DEL_PEDIDO = "workout_request" as const;

/** Las guardas de dinero y tiempo (`generateObjectGuarded`). */
export const PEDIDO_GUARDAS = {
  maxOutputTokens: 4_000,
  maxRetries: 0,
  reasoningEffort: "low",
  timeoutMs: 60_000,
} as const;

/** UN reintento con las violaciones; nunca más. */
export const INTENTOS_MAXIMOS = 2;

/**
 * Su sintaxis, con ejemplos SUYOS de su biblioteca (`workouts`, leídos el
 * 16-oct-2026; el lector los lee enteros). Se eligen los de OTRA zona que la
 * pedida y nunca uno de la celda pedida.
 */
export const EJEMPLOS_DE_NOTACION: ReadonlyArray<{ workout_id: number; disciplina: string; zona: string; texto: string }> = [
  { workout_id: 683, disciplina: "ciclismo", zona: "Z6", texto: "8x1’ cuesta 5-7% PZ6 r’=1’15 PZ2" },
  { workout_id: 1387, disciplina: "carrera", zona: "Z4", texto: "10x2’Z4 r=1’30\"Z1" },
  { workout_id: 2242, disciplina: "carrera", zona: "Z5", texto: "4x(3’Z5 r=1’ +1’Z5)R=3’" },
  { workout_id: 1464, disciplina: "carrera", zona: "Z5", texto: "2x(5x300Z5 r=1’)r=5’Z1" },
  { workout_id: 1, disciplina: "natacion", zona: "Z6", texto: "3x(5x50Z6 C/1’30) R=100Z1" },
];

const REGLAS_DE_SINTAXIS = [
  "`NxM’ Zk`: N repeticiones de M minutos (’) o segundos (\") en la zona k; en bici, `PZk` (potencia).",
  "`r=…` recuperación entre repeticiones (`r=1’30\"Z1`); `R=…` entre series.",
  "`Nx(… + …)` una serie compuesta; `C/…` salida (en el agua).",
  "En el agua las distancias en metros sin unidad (`300Z5`), múltiplos de 25.",
  "Escribe SOLO la serie principal, en una línea; el contexto («subiendo puerto», «en llano») va en `contexto`, nunca dentro.",
  "Sin calentamiento ni vuelta a la calma ni relleno: los pone la app.",
];

/* ========================================================================== */
/* Esquema (plano, sin mínimos, lo ausentable nullable)                         */
/* ========================================================================== */

export const propuestaSchema = z.object({
  principal: z.string().describe("La serie principal en su notación, una línea."),
  contexto: z.string().nullable().describe("Contexto de ejecución aparte («subiendo puerto»), o null."),
  zona_del_resto: z.string().nullable().describe("Zona del relleno hasta la duración (Z1-Z2 por defecto), o null."),
  progresion: z
    .object({
      descarga: z.string().nullable(),
      siguientes: z.array(z.string()),
    })
    .nullable()
    .describe("Solo si se pide la escalera del bloque; si no, null."),
});

export type PropuestaDeLaIA = z.infer<typeof propuestaSchema>;

/* ========================================================================== */
/* El prompt                                                                    */
/* ========================================================================== */

export interface EntradaDelPedido {
  pedido: Pedido;
  /** El nivel en que se propone (10 para él). */
  nivel: number;
  /** Los peldaños de la celda pedida: NUNCA van al prompt; sirven para quitarlos. */
  peldanosDeLaCelda: readonly PeldanoComparable[];
  /** En la semana 1: lo que pide el bloque. */
  bloque?: { semanas: number; patron: string | null; pide: PeldanosDelBloque } | null;
  /**
   * Lo que NO puede devolver: lo encontrado en su biblioteca y lo ya propuesto
   * en esa pantalla («Proponer uno nuevo»). Vacío o ausente = sin lista.
   */
  excluir?: readonly string[];
}

/** El texto excluido con el que coincide (misma `firmaExacta`), o `null`. */
export function excluidoIgual(entrada: EntradaDelPedido, principal: string): string | null {
  const lista = entrada.excluir ?? [];
  const d = entrada.pedido.disciplina;
  const z = entrada.pedido.zona;
  if (lista.length === 0 || !d || !z) return null;
  const t = principal.trim();
  const firma = firmaExacta(t, d, z);
  return lista.find((x) => x.trim() === t || firmaExacta(x, d, z) === firma) ?? null;
}

function minutos(s: number): string {
  return `${Math.round(s / 60)}’`;
}

/** Los ejemplos que van al prompt: de su biblioteca, de OTRA zona, ninguno de la celda. */
export function ejemplosParaElPrompt(entrada: EntradaDelPedido): string[] {
  const { pedido } = entrada;
  const d = pedido.disciplina ?? "ciclismo";
  const z = pedido.zona ?? "";
  const firmasDeLaCelda = new Set(entrada.peldanosDeLaCelda.map((p) => firmaExacta(p.texto, d, z)));
  return [...EJEMPLOS_DE_NOTACION]
    .filter((e) => !(e.disciplina === d && e.zona === z))
    .filter((e) => !entrada.peldanosDeLaCelda.some((p) => p.texto.trim() === e.texto.trim()))
    .filter((e) => !firmasDeLaCelda.has(firmaExacta(e.texto, d, z)))
    .sort((a, b) => Number(b.disciplina === d) - Number(a.disciplina === d))
    .slice(0, 3)
    .map((e) => e.texto);
}

export function construirPromptDelPedido(
  entrada: EntradaDelPedido,
  reintento?: { anterior: PropuestaDeLaIA; violaciones: readonly string[] },
): { system: string; prompt: string } {
  const { pedido, nivel } = entrada;
  const d = pedido.disciplina!;
  const z = pedido.zona!;
  const total = pedidoEnSuUnidad(pedido);
  const cal = calentamientoDeDoctrina(d, z, nivel);
  const vuelta = d === "natacion" ? 0 : VUELTA_A_LA_CALMA_S;
  const unidad = d === "natacion" ? "m" : "s";
  const tope = continuousCapFor(d, z, unidad, /puerto|cuesta|subida/i.test(pedido.contexto ?? ""));

  const system = [
    "Eres el ayudante de un entrenador de triatlón. Propones UNA serie principal en SU notación, sensata para el pedido.",
    "Su notación:",
    ...REGLAS_DE_SINTAXIS.map((r) => `- ${r}`),
    "Ejemplos de su notación (de otras zonas; solo para la sintaxis):",
    ...ejemplosParaElPrompt(entrada).map((e) => `  ${e}`),
    "Ley dura (innegociable):",
    `- menos de ${REPETICIONES_MAXIMAS + 1} repeticiones en total;`,
    tope ? `- ningún tramo continuo de ${z} por encima de ${unidad === "s" ? minutos(tope.cap) : `${tope.cap} m`};` : "- tramos continuos razonables para la zona;",
    "- nada de `1x(…)` con recuperación detrás;",
    d === "natacion" ? "- metros múltiplos de 25;" : "",
    "Responde solo con el objeto pedido.",
  ]
    .filter(Boolean)
    .join("\n");

  const partes: string[] = [];
  partes.push(`Pedido: «${pedido.texto}».`);
  partes.push(`Deporte: ${d}. Zona de trabajo: ${z}.${pedido.forma ? ` Forma: ${pedido.forma}.` : ""}${pedido.contexto ? ` Contexto: ${pedido.contexto}.` : ""}`);
  if (pedido.pieza) partes.push(`La pieza que quiere: ${pedido.pieza}.`);
  if (entrada.excluir && entrada.excluir.length > 0) {
    partes.push(
      "Ya tiene estos; propón OTRO, distinto de todos (ni el mismo con otras palabras):\n" +
        entrada.excluir.map((x) => `- ${x}`).join("\n"),
    );
  }
  partes.push(`Nivel: N${nivel} de 10.`);
  if (total != null) {
    if (unidad === "s") {
      const maxPrincipal = Math.max(0, total * (1 + TOLERANCIA_DE_DURACION) - cal - vuelta);
      partes.push(
        `Duración total: ${minutos(total)}. La app pone ${minutos(cal)} de calentamiento y ${minutos(vuelta)} de vuelta a la calma: la principal (con sus recuperaciones) dura como mucho ${minutos(maxPrincipal)}; el resto se rellena en Z1-Z2.`,
      );
    } else {
      partes.push(`Volumen total: ${total} m. La app pone ${cal} m de calentamiento: la principal mide como mucho ${Math.round(total * (1 + TOLERANCIA_DE_DURACION) - cal)} m.`);
    }
  }
  if (entrada.bloque) {
    const { pide, semanas, patron } = entrada.bloque;
    partes.push(
      `Es la semana 1 de un bloque de ${semanas} semanas (${patron ?? "sin descarga"}). Escribe también la ESCALERA: ` +
        `\`principal\` es la base; \`progresion.siguientes\` lleva ${pide.siguientes} paso(s) de carga, uno por semana, ` +
        `cada uno con el volumen en ${z} igual o mayor que el anterior y como mucho un +${Math.round(SUBIDA_MAXIMA_POR_PASO * 100)} %, y alguno que suba; ` +
        (pide.descarga ? "`progresion.descarga` es la semana de descarga, con menos volumen que la base." : "`progresion.descarga` es null."),
    );
  } else {
    partes.push("`progresion` es null.");
  }
  if (reintento) {
    partes.push(
      `Tu propuesta anterior era ${JSON.stringify(reintento.anterior)} y NO vale por esto:\n` +
        reintento.violaciones.map((v) => `- ${v}`).join("\n") +
        "\nCorrígela.",
    );
  }
  return { system, prompt: partes.join("\n") };
}

/* ========================================================================== */
/* Verificar una propuesta                                                      */
/* ========================================================================== */

export interface PropuestaVerificada {
  principal: string;
  contexto: string | null;
  zonaDelResto: string | null;
  verificacion: Verificacion;
  escalera: EscaleraVerificada | null;
  /** Todo lo que falla (principal, cada paso y la escalera). */
  violaciones: string[];
  ok: boolean;
}

export function verificarPropuesta(entrada: EntradaDelPedido, o: PropuestaDeLaIA): PropuestaVerificada {
  const contexto = o.contexto?.trim() || entrada.pedido.contexto || null;
  const zonaDelResto = o.zona_del_resto?.trim() || entrada.pedido.zonaDelResto || null;
  const pedido = { ...entrada.pedido, zonaDelResto };
  const verificacion = verificarPrincipal({
    pedido,
    principal: o.principal,
    contexto,
    nivel: entrada.nivel,
    espina: entrada.peldanosDeLaCelda,
  });
  const violaciones = [...verificacion.violaciones];
  const igual = excluidoIgual(entrada, o.principal);
  if (igual) violaciones.push(`es el mismo entreno que «${igual}», que ya tiene: propón otro distinto`);
  let escalera: EscaleraVerificada | null = null;
  if (entrada.bloque) {
    escalera = verificarEscalera(
      { base: o.principal, siguientes: o.progresion?.siguientes ?? [], descarga: o.progresion?.descarga ?? null },
      entrada.bloque.pide,
      pedido.disciplina!,
      pedido.zona!,
    );
    violaciones.push(...escalera.violaciones);
    escalera.orden.forEach((paso, i) => {
      if (paso.papel === "base") return;
      // La descarga y los pasos: misma principal, misma ley; la descarga no tiene que tener la forma «series».
      const v = verificarPrincipal({
        pedido: paso.papel === "descarga" ? { ...pedido, forma: null } : pedido,
        principal: paso.texto,
        contexto,
        nivel: entrada.nivel,
      });
      for (const x of v.violaciones) violaciones.push(`${paso.papel === "descarga" ? "descarga" : `paso ${i}`}: ${x}`);
    });
  }
  return { principal: o.principal.trim(), contexto, zonaDelResto, verificacion, escalera, violaciones, ok: violaciones.length === 0 };
}

/* ========================================================================== */
/* La llamada                                                                   */
/* ========================================================================== */

export interface DependenciasDelPedido {
  generar?: typeof generateObjectGuarded;
  registrarUso?: typeof recordAiUsage;
  /** El cliente de la request (para imputar el gasto); opcional en tests. */
  supabase?: Parameters<typeof recordAiUsage>[0]["supabase"];
  userId?: string | null;
}

export type ResultadoDelPedido =
  | {
      ok: true;
      propuesta: PropuestaVerificada;
      intentos: number;
      costeUsd: number | null;
    }
  | {
      ok: false;
      /** La última propuesta, con lo que falla, si hubo alguna. */
      propuesta: PropuestaVerificada | null;
      error: string;
      intentos: number;
      costeUsd: number | null;
    };

function costeDe(usage: UsoDeLlamada | undefined): number | null {
  if (!usage) return null;
  const n = normalizeUsage(usage);
  return computeCost(MODEL_KEY_FOR_TASK[TAREA_DEL_PEDIDO], n.promptTokens, n.completionTokens, n.cachedInputTokens);
}

/**
 * Propone (y verifica) un entreno para el pedido. Como mucho DOS llamadas: la
 * segunda solo si la primera no pasa la verificación, con sus violaciones.
 */
export async function proponerEntreno(entrada: EntradaDelPedido, deps: DependenciasDelPedido = {}): Promise<ResultadoDelPedido> {
  if (!entrada.pedido.disciplina || !entrada.pedido.zona) {
    return { ok: false, propuesta: null, error: "Di el deporte y la zona.", intentos: 0, costeUsd: null };
  }
  const generar = deps.generar ?? generateObjectGuarded;
  const registrarUso = deps.registrarUso ?? recordAiUsage;
  let ultima: PropuestaVerificada | null = null;
  let anterior: PropuestaDeLaIA | null = null;
  let coste: number | null = null;
  const sumar = (c: number | null) => {
    if (c != null) coste = (coste ?? 0) + c;
  };

  for (let intento = 1; intento <= INTENTOS_MAXIMOS; intento++) {
    const { system, prompt } = construirPromptDelPedido(
      entrada,
      anterior && ultima ? { anterior, violaciones: ultima.violaciones } : undefined,
    );
    const inicio = Date.now();
    let objeto: PropuestaDeLaIA;
    try {
      const r = await generar(
        { model: modelFor(TAREA_DEL_PEDIDO), schema: propuestaSchema, system, prompt, schemaName: "entreno_propuesto" },
        { ...PEDIDO_GUARDAS, esVacia: (o) => !o.principal?.trim() },
      );
      objeto = r.object;
      sumar(costeDe(r.usage));
      await registrarUso({
        task: TAREA_DEL_PEDIDO,
        usage: r.usage,
        durationMs: Date.now() - inicio,
        metadata: { intento, pedido: entrada.pedido.texto },
        supabase: deps.supabase ?? null,
        userId: deps.userId ?? null,
      });
    } catch (err) {
      const usage = usoDeLlamadaFallida(err);
      sumar(costeDe(usage));
      await registrarUso({
        task: TAREA_DEL_PEDIDO,
        usage: usage ?? null,
        durationMs: Date.now() - inicio,
        metadata: { intento, pedido: entrada.pedido.texto, fallo: err instanceof Error ? err.message.slice(0, 200) : "desconocido" },
        supabase: deps.supabase ?? null,
        userId: deps.userId ?? null,
      });
      return {
        ok: false,
        propuesta: ultima,
        error: "La IA no ha devuelto un entreno. Inténtalo de nuevo.",
        intentos: intento,
        costeUsd: coste,
      };
    }
    ultima = verificarPropuesta(entrada, objeto);
    anterior = objeto;
    if (ultima.ok) return { ok: true, propuesta: ultima, intentos: intento, costeUsd: coste };
  }
  return {
    ok: false,
    propuesta: ultima,
    error: "La propuesta no pasa la verificación.",
    intentos: INTENTOS_MAXIMOS,
    costeUsd: coste,
  };
}
