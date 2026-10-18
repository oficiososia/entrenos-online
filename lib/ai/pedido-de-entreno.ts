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
 * ── EN EL AGUA (17-oct: «que salga variado», con lo que ya hay) ─────────────
 * Ejemplos de natación por zona (`EJEMPLOS_DE_NOTACION`, sus textos con cita);
 * su vocabulario en las reglas, DERIVADO del glosario; y en cada «Proponer uno
 * nuevo», UNA palanca (material / respiración / contraste / estilo / ritmo)
 * elegida con lo ya propuesto, y la verificación rechaza la misma forma con
 * otros números (`lib/library/pedido/natacion.ts`). Con la serie dictada
 * (`serieDictada`), ni palanca ni exclusión. Si lo pedido no deja sitio a una
 * principal (`noCabeLaPrincipal`), se dice sin llamar al modelo. Bici y
 * carrera no cambian (`pedido-de-entreno.bici-carrera.test.ts`).
 * SIEMPRE EN METROS (el entrenador, 17-oct): un pedido de natación sin metros
 * («natación 1h Z2») no se convierte con un ritmo inventado; se pregunta por
 * ellos sin llamar al modelo (`faltanLosMetros`). El total no pasa de lo
 * pedido más que un largo de su piscina (`topeDelTotal`, marco.ts), y con
 * piscina de 50 (dicha o guardada, `pedido.piscina`) el prompt y la
 * verificación piden las distancias de 50 en 50.
 * LA TÉCNICA GUARDADA (18-oct): en un hueco del grupo o de un atleta, el foco
 * del grupo (la del mesociclo si tiene propia) y las adaptaciones del atleta
 * (`entrada.tecnica`, lib/library/pedido/tecnica.ts) van al prompt de natación
 * con el vocabulario SUYO que las aborda (`instruccionDeTecnica`). No añade
 * nada a la verificación. Sin técnica, el prompt queda como estaba.
 *
 * ── VERIFICAR: SEGURIDAD, NO ANCLA ──────────────────────────────────────────
 * Lo que vuelve pasa `verificarPrincipal` (y `verificarEscalera` + la principal
 * de cada paso). Si falla, UN reintento con las violaciones literales; si
 * vuelve a fallar, se devuelve con lo que falla y la pantalla apaga «Guardar».
 *
 * ── LA ESCALERA NO LA ESCRIBE LA IA (su decisión del 16-oct) ───────────────
 * En la semana 1 la IA escribe SOLO la base; la escalera la calcula la app
 * desde ella (`escaleraDesdeLaSemana1`, `escalera-del-bloque.ts`, con su regla
 * de progresión) y cada paso pasa la misma verificación. Menos salida que
 * escribir y ningún paso que se invente otra palanca.
 *
 * ── LOS DESCANSOS, CON SU DOCTRINA; Y NADA MÁS DURO QUE LO SUYO ───────────
 * Antes de verificar, la principal pasa por `corregirLaPrincipal`
 * (`lib/library/pedido/descansos.ts`) y `corregirLasDosis` (`dosis.ts`: la
 * pieza a SUS números, salvo la que él dijo): sin paréntesis de una sola repetición,
 * el descanso que él dijo si lo dijo, y si no, el de la IA acotado a sus
 * extremos (`repertorio-de-descanso.ts`). Y `contraLoSuyo` (`dureza.ts`)
 * la compara con sus peldaños de N10 de esa disciplina·zona: claramente más
 * dura es una violación (gasta el reintento).
 *
 * ── DINERO ─────────────────────────────────────────────────────────────────
 * `PEDIDO_GUARDAS`: tope de salida 600 tokens (solo la principal), sin
 * reintento del SDK, 60 s, sin razonamiento, y una salida sin principal es un
 * FALLO con su coste. Cada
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
import { PREGUNTA_DE_LOS_METROS, textoDeLoQueFalta, textoDeMetros, type Pedido } from "@/lib/library/pedido/leer-pedido";
import { frasesDeLaSerie } from "@/lib/library/pedido/serie";
import { calentamientoDeDoctrina, topeDelTotal, VUELTA_A_LA_CALMA_S } from "@/lib/library/pedido/marco";
import {
  CAMBIO_DE_RITMO_MAXIMO_S,
  PIDE_CAMBIOS,
  medirPrincipal,
  pedidoEnSuUnidad,
  verificarPrincipal,
  type Verificacion,
} from "@/lib/library/pedido/verificar";
import {
  TECHO_DE_TRABAJO_S,
  escaleraDesdeLaSemana1,
  type EscaleraVerificada,
  type PeldanosDelBloque,
} from "@/lib/library/pedido/escalera-del-bloque";
import { remedirPropuesta } from "@/lib/library/pedido/editar-propuesta";
import { corregirLaPrincipal } from "@/lib/library/pedido/descansos";
import { corregirLasDosis } from "@/lib/library/pedido/dosis";
import { contraLoSuyo } from "@/lib/library/pedido/dureza";
import { bandaDeDosis } from "@/lib/library/pedido/buscar";
import {
  instruccionDePalanca,
  mismaFormaQue,
  palancaParaElPedido,
  reglasDeVocabularioDeNatacion,
  type Palanca,
} from "@/lib/library/pedido/natacion";
import { instruccionDeTecnica, type TecnicaDelPedido } from "@/lib/library/pedido/tecnica";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { continuousCapFor } from "@/lib/workouts/tope-continuo";
import { REPETICIONES_MAXIMAS, esContextoDePuerto } from "@/lib/workouts/ley-dura";
import type { PeldanoComparable } from "@/lib/library/firma-exacta";

export const TAREA_DEL_PEDIDO = "workout_request" as const;

/** Las guardas de dinero y tiempo (`generateObjectGuarded`). */
export const PEDIDO_GUARDAS = {
  // Solo la principal (sin escalera ni razonamiento): 600 sobran. Medido el
  // 16-oct (engram ai/workout-request-latencia): sin razonamiento, ~1,2 s.
  maxOutputTokens: 600,
  maxRetries: 0,
  timeoutMs: 60_000,
} as const;

/** UN reintento con las violaciones; nunca más. */
export const INTENTOS_MAXIMOS = 2;

/**
 * Su sintaxis, con ejemplos SUYOS de su biblioteca (`workouts`, leídos el
 * 16-oct-2026; el lector los lee enteros). Se eligen los de OTRA zona que la
 * pedida y nunca uno de la celda pedida.
 *
 * Natación (17-oct): UNO O MÁS POR ZONA, para que al quitar los de la zona
 * pedida ninguna se quede sin ejemplos de natación (en natación·Z6, donde más
 * escribe, la IA no veía ninguno). Salen de sus peldaños de N10 (`workouts`,
 * `source` suyo) y, donde su biblioteca no tiene (Z4: sus 22 peldaños son
 * `source = 'unknown'`; Z5: no escribe la zona), de su histórico planificado de
 * TrainingPeaks (`corpus_sesiones`, `tipo = 'Swim'`): una serie de su sesión,
 * tal cual, con la cita. Llevan `soloEnElAgua`: en bici y carrera no entran, y
 * su prompt queda exactamente como estaba (lo fotografía
 * `pedido-de-entreno.bici-carrera.test.ts`).
 */
export interface EjemploDeNotacion {
  /** El peldaño suyo de `workouts` del que sale. */
  workout_id?: number;
  /** O la sesión de su histórico (`corpus_sesiones.id`, día) de la que sale la serie. */
  corpus?: { id: string; dia: string };
  disciplina: string;
  zona: string;
  texto: string;
  /** Solo para pedidos de natación (los de bici y carrera no cambian). */
  soloEnElAgua?: true;
}

export const EJEMPLOS_DE_NOTACION: ReadonlyArray<EjemploDeNotacion> = [
  { workout_id: 683, disciplina: "ciclismo", zona: "Z6", texto: "8x1’ cuesta 5-7% PZ6 r’=1’15 PZ2" },
  { workout_id: 1387, disciplina: "carrera", zona: "Z4", texto: "10x2’Z4 r=1’30\"Z1" },
  // Solo peldaños SUYOS (con `workout_id`): los dos inventados que había aquí
  // (`3x5’ PZ4`, `5x3’Z5`) enseñaban lo que él no escribe —nunca 5’ en bici·Z4—
  // (revisión de los motores, 16-oct, B3). Y planos: el `4x(3’Z5 r=1’ +1’Z5)R=3’`
  // inducía el `Nx(5’ r=2’)R=…` de una sola repetición.
  { workout_id: 1, disciplina: "natacion", zona: "Z6", texto: "3x(5x50Z6 C/1’30) R=100Z1" },
  // ── Natación, por zona (17-oct). El orden importa: los tres primeros que no
  //    sean de la zona pedida van al prompt, y así salen material, contraste y
  //    una compuesta en casi cualquier zona.
  // workouts 2593 (natación·Z2·N10, suyo): «7x200/20" BR PA Z2 7x200/20" Z2».
  { workout_id: 2593, disciplina: "natacion", zona: "Z2", texto: "7x200/20\" BR PA Z2 7x200/20\" Z2", soloEnElAgua: true },
  // corpus_sesiones 34b73d82…, 28-dic-2024: «… 8x25/10" 1Z4-1Z1 …» (su contraste P11).
  { corpus: { id: "34b73d82-736f-4a21-bc7e-1281c3dafc4a", dia: "2024-12-28" }, disciplina: "natacion", zona: "Z4", texto: "8x25/10\" 1Z4-1Z1", soloEnElAgua: true },
  // corpus_sesiones b27ab47d…, 4-ago-2025: «… 8x50/10" 25 Z8 - 25Z1 …».
  { corpus: { id: "b27ab47d-40c6-4f57-8791-3da40177aa5c", dia: "2025-08-04" }, disciplina: "natacion", zona: "Z8", texto: "8x50/10\" 25 Z8 - 25Z1", soloEnElAgua: true },
  // corpus_sesiones 15a09742…, 8-ene-2026: «… 800/20" AL PA Z1 …».
  { corpus: { id: "15a09742-6705-400d-8803-f77c9a8dc830", dia: "2026-01-08" }, disciplina: "natacion", zona: "Z1", texto: "800/20\" AL PA Z1", soloEnElAgua: true },
  // workouts 2704 (natación·Z3·N10, suyo).
  { workout_id: 2704, disciplina: "natacion", zona: "Z3", texto: "14x100Z3 c/1'30\"", soloEnElAgua: true },
  // corpus_sesiones 46c8759f…, 28-may-2026: «… 2x200/20" Z4 BR PA …».
  { corpus: { id: "46c8759f-729b-415c-b52d-5aaa3c89c9d0", dia: "2026-05-28" }, disciplina: "natacion", zona: "Z4", texto: "2x200/20\" Z4 BR PA", soloEnElAgua: true },
  // corpus_sesiones 3d5fb326…, 3-sep-2025: «… 6x100/1' Z5».
  { corpus: { id: "3d5fb326-b919-4c0b-9649-72a8ab0f0a38", dia: "2025-09-03" }, disciplina: "natacion", zona: "Z5", texto: "6x100/1' Z5", soloEnElAgua: true },
  // workouts 589 (natación·Z7·N10, suyo).
  { workout_id: 589, disciplina: "natacion", zona: "Z7", texto: "2x(3x75 Z7 r’:1’30\") R’:3’ o 200Z1", soloEnElAgua: true },
  // workouts 582 (natación·Z8·N10, suyo).
  { workout_id: 582, disciplina: "natacion", zona: "Z8", texto: "4x50 c/1:45 Z8", soloEnElAgua: true },
  // corpus_sesiones 7c8b1d3c…, 11-ago-2025: «… 4x100/15" 25prog Z6 - 75Z1 …».
  { corpus: { id: "7c8b1d3c-d7ac-4ade-b1ce-ce7be7e201a2", dia: "2025-08-11" }, disciplina: "natacion", zona: "Z6", texto: "4x100/15\" 25prog Z6 - 75Z1", soloEnElAgua: true },
];

const REGLAS_DE_SINTAXIS = [
  "`NxM’ Zk`: N repeticiones de M minutos (’) o segundos (\") en la zona k; en bici, `PZk` (potencia).",
  "`r=…` recuperación entre repeticiones (`r=1’30\"Z1`); `R=…` entre series.",
  "Un solo descanso entre dos esfuerzos: nunca una `r=` y una `R=` seguidas (`4x8’ PZ4 r=2’ PZ2 R=2’ PZ1` está mal; es `4x8’ PZ4 r=2’ PZ2`). La `R=` solo va entre series.",
  "`Nx(… + …)` una serie compuesta; `C/…` salida (en el agua).",
  "Paréntesis solo para un grupo de VARIAS piezas: nunca `3x(5’ PZ4 r=2’)R=10’` (la r= de dentro no se hace nunca); eso se escribe `3x5’ PZ4 r=2’`.",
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
  /** SUS peldaños de N10 de esa disciplina·zona: el listón de «más dura que lo suyo». */
  suyos?: readonly string[];
  /**
   * En el agua: el ritmo de la zona pedida en N10 (s/100 m), para el piso de
   * descanso de las salidas (`violacionesDeLasSalidas`, `verificar.ts`). Sin
   * él, solo la horquilla de s/100 m.
   */
  ritmoSegPor100?: number | null;
  /**
   * En el agua: la técnica guardada que rige (foco del grupo + adaptaciones
   * del atleta, `tecnica.ts`). Sin ella (la biblioteca, o nada guardado), el
   * prompt de siempre.
   */
  tecnica?: TecnicaDelPedido | null;
}

/**
 * ¿Él DICTÓ la serie («tres series de 6 minutos con 4 de recuperación»)? Con
 * repeticiones y lo que dura cada una no hay nada que inventar: la principal
 * es la que pidió. Entonces ni «más dura que lo suyo» (`contraLoSuyo`) ni la
 * lista de «no repitas» (`excluir`) la pueden tumbar: lo primero rechazaba su
 * propia orden y lo segundo, al pulsar otra vez, le pedía a la vez «respeta
 * 3x6’» y «no repitas 3x6’», y la IA se inventaba un 4x4’ (17-oct). PURA.
 */
export function serieDictada(pedido: Pick<EntradaDelPedido["pedido"], "serie">): boolean {
  return pedido.serie != null && pedido.serie.repeticiones != null && pedido.serie.trabajo != null;
}

/** El texto excluido con el que coincide (misma `firmaExacta`), o `null`. */
export function excluidoIgual(entrada: EntradaDelPedido, principal: string): string | null {
  if (serieDictada(entrada.pedido)) return null;
  const lista = entrada.excluir ?? [];
  const d = entrada.pedido.disciplina;
  const z = entrada.pedido.zona;
  if (lista.length === 0 || !d || !z) return null;
  const t = principal.trim();
  const firma = firmaExacta(t, d, z);
  return lista.find((x) => x.trim() === t || firmaExacta(x, d, z) === firma) ?? null;
}

/**
 * En el agua: el texto excluido con la MISMA FORMA y otros números
 * (`mismaFormaQue`, `natacion.ts`), o `null`. Con la serie dictada, nunca.
 * Fuera del agua no se aplica (bici y carrera quedan como estaban).
 */
export function excluidoConLaMismaForma(entrada: EntradaDelPedido, principal: string): string | null {
  if (entrada.pedido.disciplina !== "natacion" || serieDictada(entrada.pedido)) return null;
  const lista = entrada.excluir ?? [];
  return lista.length === 0 ? null : mismaFormaQue(principal, lista);
}

/**
 * En el agua, la palanca de esta pulsación (`palancaParaElPedido`): con la
 * serie dictada no hay palanca (manda su serie).
 */
export function palancaDelPedido(entrada: EntradaDelPedido): Palanca | null {
  if (entrada.pedido.disciplina !== "natacion" || serieDictada(entrada.pedido)) return null;
  return palancaParaElPedido(entrada.excluir ?? []);
}

/**
 * ¿Cabe una principal? En el agua: lo pedido (con su tolerancia) menos el
 * calentamiento de su doctrina tiene que dejar sitio, y al menos el trabajo de
 * su peldaño más pequeño de N10 (`rangoDeLoSuyo`). Si no, el mensaje, y NO se
 * llama al modelo (dos llamadas pagadas que iban a fallar «no cabe»: revisión
 * del 17-oct, §3 y §5.1). Fuera del agua, `null` (bici y carrera como estaban).
 */
/**
 * En el agua se pide en METROS (el entrenador, 17-oct): si el pedido de
 * natación no los dice y tampoco dicta el trabajo (una pieza, una serie
 * entera), la pregunta, y NO se llama al modelo ni se convierte el tiempo.
 * Fuera del agua, `null`.
 */
export function faltanLosMetros(entrada: EntradaDelPedido): string | null {
  return entrada.pedido.disciplina === "natacion" && entrada.pedido.falta.includes("metros") ? PREGUNTA_DE_LOS_METROS : null;
}

export function noCabeLaPrincipal(entrada: EntradaDelPedido): string | null {
  const { pedido, nivel } = entrada;
  if (pedido.disciplina !== "natacion" || !pedido.zona) return null;
  const total = pedidoEnSuUnidad(pedido);
  if (total == null) return null;
  const cal = calentamientoDeDoctrina("natacion", pedido.zona, nivel);
  const sitio = Math.round(topeDelTotal("natacion", total, pedido.piscina) - cal);
  const enM = textoDeMetros;
  if (sitio <= 0) {
    return `En ${enM(total)} no cabe una principal: su calentamiento de N${nivel} son ${enM(cal)}. Pide más metros.`;
  }
  const rango = rangoDeLoSuyo(entrada.suyos ?? [], "natacion", pedido.zona);
  if (rango && rango.unidad === "m" && rango.min > sitio) {
    return `En ${enM(total)} quedan ${enM(sitio)} para la principal (su calentamiento de N${nivel} son ${enM(cal)}) y su peldaño más pequeño de ${pedido.zona} lleva ${enM(Math.round(rango.min))} de trabajo. Pide más metros.`;
  }
  return null;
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
    .filter((e) => !e.soloEnElAgua || d === "natacion")
    .filter((e) => !(e.disciplina === d && e.zona === z))
    .filter((e) => !entrada.peldanosDeLaCelda.some((p) => p.texto.trim() === e.texto.trim()))
    .filter((e) => !firmasDeLaCelda.has(firmaExacta(e.texto, d, z)))
    .sort((a, b) => Number(b.disciplina === d) - Number(a.disciplina === d))
    .slice(0, 3)
    .map((e) => e.texto);
}

/** El trabajo en zona de sus peldaños (de menos a más), en la unidad que más escribe; `null` sin ninguno legible. */
export function rangoDeLoSuyo(suyos: readonly string[], d: DisciplineCode, z: string): { min: number; max: number; unidad: "s" | "m" } | null {
  const m = suyos.map((t) => medirPrincipal(t, d, z)).filter((x) => x.volumen != null && x.volumen > 0 && x.unidad);
  if (m.length === 0) return null;
  const enS = m.filter((x) => x.unidad === "s").length;
  const unidad: "s" | "m" = enS >= m.length - enS ? "s" : "m";
  const v = m.filter((x) => x.unidad === unidad).map((x) => x.volumen!);
  return { min: Math.min(...v), max: Math.max(...v), unidad };
}

/**
 * La unidad de las PIEZAS del pedido: la de la serie que dijo (`10x400` →
 * metros), y si no la dijo, metros en el agua y tiempo fuera. Los topes y techos
 * de carrera están en unidades mezcladas (Z4/Z6/Z8 solo en metros, Z5/Z7 solo
 * en tiempo; el techo por sesión solo en tiempo): se usan en la de las piezas
 * (revisión de los motores, 16-oct, R1/R2).
 */
export function unidadDeLasPiezas(pedido: Pedido): "s" | "m" {
  return pedido.serie?.unidadDelTrabajo ?? (pedido.disciplina === "natacion" ? "m" : "s");
}

/** El tope de tramo continuo en la unidad de las piezas; si ahí no lo hay, en la otra (que también es suyo). */
export function topeEnLaUnidadDeLasPiezas(pedido: Pedido): { cap: number; unidad: "s" | "m" } | null {
  const d = pedido.disciplina!;
  const z = pedido.zona!;
  const puerto = esContextoDePuerto(pedido.contexto);
  const u = unidadDeLasPiezas(pedido);
  for (const unidad of [u, u === "s" ? "m" : "s"] as const) {
    const t = continuousCapFor(d, z, unidad, puerto);
    if (t) return { cap: t.cap, unidad };
  }
  return null;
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
  const tope = topeEnLaUnidadDeLasPiezas(pedido);
  const piscina = d === "natacion" ? (pedido.piscina ?? 25) : null;

  const system = [
    "Eres el ayudante de un entrenador de triatlón. Propones UNA serie principal en SU notación, sensata para el pedido.",
    "Su notación:",
    ...REGLAS_DE_SINTAXIS.map((r) => `- ${r}`),
    // En el agua, su vocabulario DERIVADO del glosario (`natacion.ts`); fuera, nada.
    ...(d === "natacion" ? reglasDeVocabularioDeNatacion().map((r) => `- ${r}`) : []),
    "Ejemplos de su notación (de otras zonas; solo para la sintaxis):",
    ...ejemplosParaElPrompt(entrada).map((e) => `  ${e}`),
    "Ley dura (innegociable):",
    `- menos de ${REPETICIONES_MAXIMAS + 1} repeticiones en total;`,
    tope ? `- ningún tramo continuo de ${z} por encima de ${tope.unidad === "s" ? minutos(tope.cap) : `${tope.cap} m`};` : "- tramos continuos razonables para la zona;",
    "- nada de `1x(…)` con recuperación detrás;",
    piscina != null ? `- metros múltiplos de ${piscina};` : "",
    "Responde solo con el objeto pedido.",
  ]
    .filter(Boolean)
    .join("\n");

  const partes: string[] = [];
  partes.push(`Pedido: «${pedido.texto}».`);
  partes.push(`Deporte: ${d}. Zona de trabajo: ${z}.${pedido.forma ? ` Forma: ${pedido.forma}.` : ""}${pedido.contexto ? ` Contexto: ${pedido.contexto}.` : ""}`);
  // En el agua todo en metros; la piscina solo se dice si es de 50 (con 25, el prompt de siempre).
  if (piscina === 50) partes.push("Piscina de 50 m: todas las distancias de 50 en 50 (nada de 25, 75, 125…).");
  if (pedido.pieza) partes.push(`La pieza que quiere: ${pedido.pieza}.`);
  const serie = pedido.serie ? frasesDeLaSerie(pedido.serie) : null;
  if (serie) partes.push(`La serie que pide: ${serie}. Respétala tal cual.`);
  if (entrada.excluir && entrada.excluir.length > 0 && !serieDictada(pedido)) {
    partes.push(
      "Ya tiene estos; propón OTRO, distinto de todos (ni el mismo con otras palabras):\n" +
        entrada.excluir.map((x) => `- ${x}`).join("\n"),
    );
  }
  const palanca = palancaDelPedido(entrada);
  if (palanca) {
    partes.push(instruccionDePalanca(palanca, z));
    if (entrada.excluir && entrada.excluir.length > 0) {
      partes.push("Tampoco vale la MISMA FORMA con otros números que uno de esos (mismas partes y mismas repeticiones): cambia la forma o la palanca.");
    }
  }
  // En el agua, la técnica guardada que rige (foco del grupo + adaptaciones del atleta).
  const tecnica = d === "natacion" ? instruccionDeTecnica(entrada.tecnica, { serieDictada: serieDictada(pedido) }) : null;
  if (tecnica) partes.push(tecnica);
  partes.push(`Nivel: N${nivel} de 10.`);
  if (total != null) {
    if (unidad === "s") {
      const maxPrincipal = Math.max(0, topeDelTotal(d, total) - cal - vuelta);
      // La duración es la de la SESIÓN, no la de la principal: la validación
      // del 16-oct midió que con «la principal dura como mucho X’» la IA la
      // llenaba entera (2 h Z4 → 8x10’ = 80’ de Z4).
      partes.push(
        `La SESIÓN dura ${minutos(total)}; la app pone ${minutos(cal)} de calentamiento y ${minutos(vuelta)} de vuelta a la calma y rellena en Z1-Z2 lo que falte. ` +
          `La principal NO tiene que llenar la sesión: dale el trabajo en ${z} que tiene sentido para la zona y el nivel (nunca más de ${minutos(maxPrincipal)} con sus recuperaciones).`,
      );
    } else {
      partes.push(
        `La SESIÓN mide ${total} m; la app pone ${cal} m de calentamiento. La principal no tiene que llenarla (nunca más de ${Math.max(0, Math.round(topeDelTotal(d, total, pedido.piscina) - cal))} m).`,
      );
    }
  }
  // Su listón: el trabajo en zona de SUS peldaños de esa celda, y el techo de la ley dura.
  // Sin peldaños suyos en la celda, la banda de su corpus para esa duración (B4).
  // Cada cifra en SU unidad: el techo existe solo en tiempo (R2).
  const rango = rangoDeLoSuyo(entrada.suyos ?? [], d, z);
  const banda = rango ? null : bandaDeDosis(pedido);
  const techo = unidadDeLasPiezas(pedido) === "s" ? (TECHO_DE_TRABAJO_S[z] ?? null) : null;
  if (rango || banda || techo != null) {
    const cifra = (v: number, u: "s" | "m") => (u === "s" ? minutos(v) : `${Math.round(v)} m`);
    const dicho = rango
      ? `sus sesiones de N${nivel} llevan de ${cifra(rango.min, rango.unidad)} a ${cifra(rango.max, rango.unidad)}`
      : banda
        ? `en una sesión así él escribe de ${cifra(banda.min, "s")} a ${cifra(banda.max, "s")}`
        : null;
    partes.push(
      `Trabajo en ${z}` +
        (dicho ? `: ${dicho}` : "") +
        (techo != null ? `${dicho ? ";" : ":"} el techo por sesión es ${cifra(techo, "s")}` : "") +
        ". No pases de ahí.",
    );
  }
  if (PIDE_CAMBIOS.test(pedido.texto)) {
    partes.push(`Los cambios de ritmo van en una zona MÁS ALTA que ${z} y son cortos (como mucho ${minutos(CAMBIO_DE_RITMO_MAXIMO_S)}); en ${z} no son cambios.`);
  }
  if (entrada.bloque) {
    const { pide, semanas, patron } = entrada.bloque;
    partes.push(
      `Es la semana 1 de un bloque de ${semanas} semanas (${patron ?? "sin descarga"}): tu principal es la BASE. ` +
        `La app la sube sola ${pide.siguientes} semana(s) y pone la descarga; elige una base que deje sitio para crecer.`,
    );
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
  /** Lo que la app cambió de lo que escribió la IA (paréntesis, descansos), literal. */
  correcciones?: string[];
  /** Todo lo que falla (principal, cada paso y la escalera). */
  violaciones: string[];
  ok: boolean;
}

export function verificarPropuesta(entrada: EntradaDelPedido, o: PropuestaDeLaIA): PropuestaVerificada {
  const contexto = o.contexto?.trim() || entrada.pedido.contexto || null;
  const zonaDelResto = o.zona_del_resto?.trim() || entrada.pedido.zonaDelResto || null;
  const pedido = { ...entrada.pedido, zonaDelResto };
  const d = pedido.disciplina!;
  const z = pedido.zona!;
  // Su doctrina del descanso, antes de verificar (`descansos.ts`).
  const corregida = corregirLaPrincipal(o.principal, d, z, pedido.serie?.descansoS ?? null);
  // Y sus dosis: la pieza de la IA, a SUS números (`dosis.ts`); la que él dijo no se toca.
  const dosis = corregirLasDosis(corregida.texto, d, z, entrada.suyos, pedido);
  const principal = dosis.texto;
  // La base, con TODO lo pedido (la serie que él dijo incluida) y su espina.
  const verificacion = verificarPrincipal({
    pedido,
    principal,
    contexto,
    nivel: entrada.nivel,
    espina: entrada.peldanosDeLaCelda,
    ritmoSegPor100: entrada.ritmoSegPor100 ?? null,
  });
  const violaciones = [...verificacion.violaciones];
  const igual = excluidoIgual(entrada, principal);
  if (igual) violaciones.push(`es el mismo entreno que «${igual}», que ya tiene: propón otro distinto`);
  const mismaForma = igual ? null : excluidoConLaMismaForma(entrada, principal);
  if (mismaForma) {
    violaciones.push(`es la misma forma que «${mismaForma}», que ya tiene, con otros números: cambia la forma o la palanca`);
  }
  // La serie que él dictó es su orden: no se compara con lo suyo.
  if (!serieDictada(pedido)) violaciones.push(...contraLoSuyo(principal, entrada.suyos ?? [], d, z, entrada.nivel, bandaDeDosis(pedido)));
  // El terreno lo dice el PEDIDO: un «subiendo puerto» de la IA en un pedido
  // en llano no sube ningún tope (B1) y no se enseña como si valiera.
  if (!esContextoDePuerto(entrada.pedido.contexto) && esContextoDePuerto(o.contexto)) {
    violaciones.push("se pidió en llano y la propuesta dice puerto o cuesta: escríbela en llano");
  }

  let escalera: EscaleraVerificada | null = null;
  if (entrada.bloque && violaciones.length === 0) {
    // La escalera la CALCULA la app desde la base (`escaleraDesdeLaSemana1`)
    // y la mide `remedirPropuesta` (`editar-propuesta.ts`), la MISMA cuenta
    // que cuando él la corrige en pantalla. La serie que él dijo vale para la
    // semana 1: los pasos cambian repeticiones o minutos (el descanso se queda).
    const pedidoDeLosPasos = pedido.serie
      ? { ...pedido, serie: { ...pedido.serie, repeticiones: null, trabajo: null, unidadDelTrabajo: null } }
      : pedido;
    const cabe = (t: string) =>
      verificarPrincipal({ pedido: pedidoDeLosPasos, principal: t, contexto, nivel: entrada.nivel, ritmoSegPor100: entrada.ritmoSegPor100 ?? null }).ok;
    const calculada = escaleraDesdeLaSemana1({
      principal,
      disciplina: d,
      zona: z,
      nivel: entrada.nivel,
      semanas: entrada.bloque.semanas,
      patron: entrada.bloque.patron,
      cabe,
    });
    const originales = calculada.orden.map((x) => ({ papel: x.papel, texto: x.texto }));
    const r = remedirPropuesta({
      pedido: pedidoDeLosPasos,
      nivel: entrada.nivel,
      contexto,
      zonaDelResto,
      originales,
      textos: originales.map((x) => x.texto),
    });
    violaciones.push(
      ...r.violacionesDeLaEscalera,
      ...r.pasos.flatMap((x, i) => (i === r.base ? [] : x.violaciones.map((v) => `${x.papel === "descarga" ? "descarga" : `paso ${i}`}: ${v}`))),
    );
    escalera = {
      ok: r.violacionesDeLaEscalera.length === 0,
      violaciones: r.violacionesDeLaEscalera,
      orden: r.pasos.map((x) => ({ papel: x.papel, texto: x.texto, volumen: x.volumen, etiqueta: x.etiqueta })),
    };
  }
  return {
    principal: principal.trim(),
    contexto,
    zonaDelResto,
    verificacion,
    escalera,
    correcciones: [...corregida.correcciones, ...dosis.correcciones],
    violaciones,
    ok: violaciones.length === 0,
  };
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
  /**
   * ¿Baja a los diez niveles? (`violacionSinDerivar`, `editar-propuesta.ts`;
   * lo pone `pedir.ts`, que lee la celda). Una principal que la cadena de los
   * niveles no baja es una violación más, y gasta el reintento como las otras.
   */
  sinDerivar?: (principal: string) => Promise<string | null>;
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
    return { ok: false, propuesta: null, error: textoDeLoQueFalta(entrada.pedido.falta) ?? "Di el deporte y la zona.", intentos: 0, costeUsd: null };
  }
  // Lo que falta o no cabe se dice ANTES de llamar al modelo: sin gasto.
  const sinMetros = faltanLosMetros(entrada);
  if (sinMetros) return { ok: false, propuesta: null, error: sinMetros, intentos: 0, costeUsd: null };
  const noCabe = noCabeLaPrincipal(entrada);
  if (noCabe) return { ok: false, propuesta: null, error: noCabe, intentos: 0, costeUsd: null };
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
    if (ultima.ok && deps.sinDerivar) {
      const sin = await deps.sinDerivar(ultima.principal);
      if (sin) ultima = { ...ultima, violaciones: [...ultima.violaciones, sin], ok: false };
    }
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
