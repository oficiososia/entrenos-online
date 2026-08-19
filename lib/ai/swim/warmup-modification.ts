/**
 * MODIFICAR UN CALENTAMIENTO — en su CONJUNTO, no tramo a tramo.
 *
 * La segunda mitad de lo que pidió el entrenador: *"…que entienda todo en su
 * conjunto y **después lo modifique**"*. El agente recibe la pieza ENTERA (más
 * la lectura que hizo de ella) y devuelve la pieza ENTERA reescrita en su
 * notación. No se le pide que parchee un tramo: un calentamiento es una unidad
 * y quitarle tiempo cambia el reparto de todos sus tramos.
 *
 * ── DÓNDE ESTÁ LA LÍNEA (su doctrina, separada) ──────────────────────────────
 * INNEGOCIABLE ⇒ SE RECHAZA. Piso de 400 m, Z1 no lleva activación, nunca 3
 * activaciones, bici/carrera sin técnica. Todo eso lo ejecuta
 * `comprobarCalentamiento` (`lib/library/warmup-checks.ts`) SOBRE LA SALIDA. Si
 * algo falla, la modificación sale marcada `rechazada` — y se dice si la regla
 * ya venía rota de su pieza original o la ha roto el agente, porque no es lo
 * mismo.
 *
 * VARIACIÓN ⇒ SE INFORMA. La banda de tamaño (1.300-2.100 m objetivo 1.600 ×
 * `factorNivelCalentamiento`, calibrada por él el 2026-08-16) es FORMA: sale
 * como aviso, nunca como rechazo.
 *
 * ── LA REGLA ANTI-MONOTONÍA, EN EL PROMPT Y EN LO QUE NO SE COMPRUEBA ────────
 * Palabras suyas: *"los calentamientos no tienen que ser una estructura igual"*.
 * Aquí NO se impone orden de papeles, ni plantilla, ni un número de tramos. Su
 * escalera de los sábados (50→100→200→400) rompe el orden habitual y es
 * legítima: el prompt lo dice y ninguna comprobación la penaliza.
 *
 * ── LO QUE NO SE CONFÍA ──────────────────────────────────────────────────────
 * Que la instrucción se haya CUMPLIDO se mide con números, no se cree:
 * «menos tiempo» ⇒ el total tiene que HABER BAJADO. Y el DIFF por tramos se
 * recalcula comparando textos, sin fiarse de la etiqueta `cambio` que el propio
 * modelo se pone (que también se contrasta: si dice "conservado" y el texto
 * cambió, sale avisado).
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
  SWIM_WARMUP_SCALING,
  WARMUP_VOLUME_FLOOR_M,
  MAX_SERIES_ACTIVACION,
  factorNivelCalentamiento,
  notaDeRatioEnDisputa,
  pideActivacion,
} from "@/lib/library/warmup-doctrine";
import { bandaDeCalentamiento } from "@/lib/library/warmup-cooldown-resolver";
import {
  comprobarCalentamiento,
  esSerieDeActivacion,
  zonaMaximaDelTexto,
  metrosDelTexto,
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
  PAPELES_TRAMO,
  VOCABULARIO_DEL_ENTRENADOR,
  limpiarSeparadoresDeImportacion,
  normalizarParaComparar,
  papelParaDoctrina,
  tokensDeVocabulario,
  type LecturaCalentamiento,
  type PapelTramo,
  type TramoLeido,
} from "@/lib/ai/swim/warmup-understanding";

type Db = SupabaseClient<Database>;

/* ========================================================================== */
/* Las instrucciones REALES del producto                                      */
/* ========================================================================== */

/**
 * LAS CINCO QUE EL ENTRENADOR PULSA. Esta lista es la del PANEL
 * (`components/library/warmup-agent-panel.tsx`), que la tipa con
 * `Record<ClaveInstruccion, …>` justamente para que no se desincronicen. No se
 * amplía sin tocar el panel — y por eso lo que emite la composición de variantes
 * vive en la lista de abajo, no aquí.
 */
export const CLAVES_INSTRUCCION = [
  "menos_tiempo",
  "mas_continuo",
  "cambiar_foco_tecnico",
  "escalar_a_nivel",
  "sin_poyete",
] as const;

export type ClaveInstruccion = (typeof CLAVES_INSTRUCCION)[number];

/**
 * LO QUE EMITE LA COMPOSICIÓN DE VARIANTES, no un botón.
 *
 * `escalar_a_variante` no es una sexta adaptación del panel: la dispara
 * `construirVariantesConAgente` (`lib/library/warmup-variants-por-agente.ts`) una
 * vez por cada tamaño, con un contexto que un botón no sabría rellenar (destino,
 * tope de la parte intensa, política de recorte, permiso de banda). Separarla es
 * lo que mantiene honesta la promesa del panel: sus cinco siguen siendo cinco.
 */
export const CLAVES_INSTRUCCION_DE_VARIANTE = ["escalar_a_variante"] as const;

export type ClaveInstruccionDeVariante = (typeof CLAVES_INSTRUCCION_DE_VARIANTE)[number];

/** Todo lo que el motor sabe ejecutar. */
export type ClaveInstruccionAceptada = ClaveInstruccion | ClaveInstruccionDeVariante;

export const CLAVES_INSTRUCCION_TODAS = [
  ...CLAVES_INSTRUCCION,
  ...CLAVES_INSTRUCCION_DE_VARIANTE,
] as const;

export interface InstruccionDeAdaptacion {
  clave: ClaveInstruccionAceptada;
  etiqueta: string;
  /** ¿Necesita un argumento (el foco nuevo, el nivel)? */
  pideArgumento: boolean;
  /** Lo que se le dice al modelo. */
  brief: (argumento?: string | null) => string;
}

/**
 * Las cinco adaptaciones que el producto pide de verdad. NO es un catálogo
 * abierto de "haz lo que quieras": cada una tiene una comprobación NUMÉRICA
 * detrás (`verificarInstruccion`), y una instrucción sin forma de medirla no
 * podría verificarse.
 */
export const INSTRUCCIONES_DE_ADAPTACION: Readonly<
  Record<ClaveInstruccionAceptada, InstruccionDeAdaptacion>
> = {
  menos_tiempo: {
    clave: "menos_tiempo",
    etiqueta: "Menos tiempo",
    pideArgumento: false,
    brief: () =>
      "QUITA UN POCO. El atleta tiene menos tiempo hoy: recorta el calentamiento manteniendo su forma y su intención. " +
      "Su mecánica para esto es la suya: *un calentamiento grande se hace añadiendo series*, así que uno más corto se hace QUITANDO una serie entera o bajando repeticiones — no encogiendo la notación de cada serie hasta que no se reconozca. " +
      "Conserva SIEMPRE la primera serie (el soltar, que no falta en ninguno de sus 82 calentamientos) y la activación si la hay. El recorte tiene que NOTARSE en el total.",
  },
  mas_continuo: {
    clave: "mas_continuo",
    etiqueta: "Más continuo",
    pideArgumento: false,
    brief: () =>
      "MÁS CONTINUO. Mismo trabajo, menos paradas: junta repeticiones cortas en nados más largos (p.ej. 8x50 pasa a 2x200 o a un 400 seguido), respetando el contenido de cada tramo. " +
      "El metraje total NO tiene que bajar: lo que cambia es el troceado. Menos repeticiones y más largas.",
  },
  cambiar_foco_tecnico: {
    clave: "cambiar_foco_tecnico",
    etiqueta: "Cambiar el foco técnico",
    pideArgumento: true,
    brief: (arg) =>
      `CAMBIA EL FOCO TÉCNICO a: «${arg ?? "(sin especificar)"}». Los tramos de técnica pasan a trabajar ESE foco, escrito en su vocabulario. ` +
      "El resto de la pieza (metraje, estructura, material que no estorbe al foco nuevo) se conserva. Si un ejercicio del foco viejo ya no encaja, cámbialo entero en vez de mezclarlo.",
  },
  escalar_a_nivel: {
    clave: "escalar_a_nivel",
    etiqueta: "Escalar a nivel",
    pideArgumento: true,
    brief: (arg) =>
      `ESCALA la pieza al nivel ${arg ?? "N?"}. El nivel adapta TODO el volumen del calentamiento (su corrección del 2026-08-16), no solo la activación. ` +
      "Se escala añadiendo o quitando SERIES enteras y ajustando repeticiones, nunca reescribiendo cada serie hasta desfigurarla. " +
      "Abajo (N1-N3): menos repeticiones en la activación y pausas más largas. Arriba (N8-N10): más repeticiones.",
  },
  /**
   * CONSTRUIR UNA DE LAS TRES VARIANTES — corta, media o larga.
   *
   * No es «escalar a nivel» con otro número: la diferencia es QUÉ PARTE de la
   * pieza se mueve. Un factor sobre el total no distingue preparación de
   * activación y haría crecer las dos por igual, que es justo lo que la
   * evidencia desaconseja (Tomaras 2011). El detalle —qué crece, qué no se
   * toca, y con qué mecánica— sale de `briefDeVariante`, que vive del lado de la
   * doctrina y se escribe UNA vez para las tres disciplinas.
   *
   * El argumento es el tamaño, solo para la ETIQUETA. La regla viaja en
   * `ModificarParams.variante`, que es un objeto y no se puede resumir en una
   * cadena sin perderla.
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
  sin_poyete: {
    clave: "sin_poyete",
    etiqueta: "Sin poyete",
    pideArgumento: false,
    brief: () =>
      "LA INSTALACIÓN NO TIENE POYETE. Todo lo que sean SALIDAS desde el poyete hay que sustituirlo por trabajo equivalente que se pueda hacer dentro del agua " +
      "(salidas desde la pared, virajes, arrancadas desde parado con impulso de muro, 15 m lanzados). " +
      "OJO: «salida de pared» o «viraje» NO son poyete y se pueden quedar tal cual. Lo que se va es el bloque de salida.",
  },
};

/* ========================================================================== */
/* Poyete: lo que se va y lo que se queda                                     */
/* ========================================================================== */

/**
 * ¿Este texto pide SALIDAS DESDE EL POYETE?
 *
 * La distinción no es cosmética: en su vocabulario «salidas» a secas son desde
 * el bloque, pero «salida de pared» o «viraje» es el impulso del muro y se hace
 * en cualquier piscina. Un detector que confunda las dos borraría trabajo
 * legítimo — y uno que solo busque "poyete" no encontraría nada, porque él casi
 * nunca escribe esa palabra.
 */
export function mencionaPoyete(texto: string): boolean {
  const t = normalizarParaComparar(texto)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  if (/poyete|banquillo|bloque de salida/.test(t)) return true;
  // "salida"/"salidas" que NO sea de pared/muro/viraje.
  for (const m of t.matchAll(/salidas?\b/g)) {
    const despues = t.slice(m.index + m[0].length, m.index + m[0].length + 22);
    if (/^\s*(de|del)\s+(pared|muro|viraje|la pared|el muro)/.test(despues)) continue;
    return true;
  }
  return false;
}

/* ========================================================================== */
/* Medidas deterministas sobre un texto suyo                                  */
/* ========================================================================== */

/**
 * Repeticiones de un tramo (`8x50/10" …` → 8; `2x 4x100 …` → 8; un continuo → 1).
 *
 * PROXY, y se dice: multiplica TODOS los `Nx` del tramo, que es lo correcto
 * cuando van anidados (su forma habitual: `3X 6x25`) y de más cuando en un
 * mismo tramo hay dos sets hermanos. Sirve para lo único que se usa: ver si
 * «más continuo» ha cambiado de verdad el troceado.
 */
export function repeticionesDelTexto(texto: string): number {
  const factores = [...normalizarParaComparar(texto).matchAll(/(\d{1,3})\s*[xX](?=\s*[\d(])/g)].map(
    (m) => Number(m[1]),
  );
  if (factores.length === 0) return 1;
  return factores.reduce((a, b) => a * b, 1);
}

/** Metros por repetición de la pieza entera: el índice de CONTINUIDAD. */
export function indiceDeContinuidad(
  tramos: readonly { texto: string; metros: number | null }[],
): number | null {
  const metros = tramos.reduce((a, t) => a + (t.metros ?? metrosDelTexto(t.texto) ?? 0), 0);
  const reps = tramos.reduce((a, t) => a + repeticionesDelTexto(t.texto), 0);
  if (!(metros > 0) || !(reps > 0)) return null;
  return Math.round(metros / reps);
}

/**
 * Total (m) de una lista de tramos, DICIENDO de dónde sale cada número.
 *
 * El respaldo por regex hace falta (un tramo que el modelo devuelve sin metros
 * no puede valer 0), pero MEZCLARLO en silencio miente: en la primera tanda en
 * vivo (`cal-agente-34481`) la misma pieza salía como 1.200 m en la lectura —el
 * tramo sin número contaba 0— y como 2.400 m en la modificación —contaba lo que
 * dijo la regex—. Dos cifras para lo mismo, sin una palabra. Ahora el llamante
 * sabe qué tramos midió la regex y lo puede decir.
 */
export function totalMetrosConFuente(tramos: readonly { texto: string; metros: number | null }[]): {
  total: number | null;
  medidosPorRegex: string[];
} {
  const medidosPorRegex: string[] = [];
  let v = 0;
  for (const t of tramos) {
    if (t.metros != null) {
      v += t.metros;
      continue;
    }
    const m = metrosDelTexto(t.texto);
    if (m != null) {
      v += m;
      medidosPorRegex.push(t.texto);
    }
  }
  return { total: v > 0 ? v : null, medidosPorRegex };
}

/** Total (m) de una lista de tramos, midiendo el texto si no traen número. */
export function totalMetros(
  tramos: readonly { texto: string; metros: number | null }[],
): number | null {
  return totalMetrosConFuente(tramos).total;
}

/**
 * Zona PICO de una lista de tramos (la mayor que toque el texto o la declarada).
 * `null` si ninguno declara zona.
 */
export function zonaPicoDeTramos(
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
export interface TramoMedible {
  texto: string;
  metros: number | null;
  /** Papel leído. Si falta, manda la ZONA del texto — que es lo que mira la doctrina. */
  papel?: PapelTramo;
  zona?: string | null;
  /**
   * De qué serie SUYA sale este tramo. Solo lo traen los tramos de DESPUÉS, y es
   * lo que permite comprobar que ninguna parte ha desaparecido y que nada se ha
   * inventado (`comprobarPartesDeLaPieza`). `null`/ausente en los de antes.
   */
  procedeDe?: string | null;
}

/**
 * METROS DE ACTIVACIÓN de una pieza — el número que decide si la variante larga
 * ha crecido donde debía.
 *
 * Es la medida que convierte *«la larga crece solo en rodaje suave»* de frase a
 * comprobación. No se fía de la etiqueta: una serie que el modelo llama
 * `entrada` pero cuyo texto toca Z3 CUENTA como activación
 * (`esSerieDeActivacion` mira el papel **o** la zona, y basta con uno), que es
 * exactamente la vía por la que se colaría trabajo duro sin que nadie lo viera.
 *
 * `0` es una respuesta legítima (una pieza sin activación); `null` significa que
 * hay activación y NO se ha podido medir — que no es lo mismo y no se redondea
 * a cero.
 */
export function cantidadDeActivacion(tramos: readonly TramoMedible[]): number | null {
  let v = 0;
  for (const t of tramos) {
    const zona = zonaMaximaDelTexto(`${t.zona ?? ""} ${t.texto}`);
    const papel = papelParaDoctrina(t.papel ?? "sin_declarar", zona);
    if (!esSerieDeActivacion({ texto: t.texto, papel, zona, cantidad: null })) continue;
    const m = t.metros ?? metrosDelTexto(t.texto);
    if (m == null) return null;
    v += m;
  }
  return v;
}

/**
 * QUÉ SERIES son la parte intensa — los mismos tramos que suma
 * `cantidadDeActivacion`, pero por su texto.
 *
 * Hace falta para las dos exenciones declaradas del juicio de reparto
 * (`comprobarPartesDeLaPieza`): en la LARGA la activación no puede crecer, y con
 * la política `quitar_activacion` puede irse. Se deriva del MISMO detector para
 * que no puedan discrepar: dos criterios de «qué es activación» conviviendo es
 * como se cuela trabajo duro sin que nadie lo vea.
 */
export function textosDeActivacion(tramos: readonly TramoMedible[]): string[] {
  return tramos
    .filter((t) => {
      const zona = zonaMaximaDelTexto(`${t.zona ?? ""} ${t.texto}`);
      const papel = papelParaDoctrina(t.papel ?? "sin_declarar", zona);
      return esSerieDeActivacion({ texto: t.texto, papel, zona, cantidad: null });
    })
    .map((t) => t.texto);
}

/** Palabras con contenido (≥4 letras, sin acentos) de una instrucción de foco. */
export function palabrasDeFoco(s: string | null | undefined): string[] {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
}

/* ========================================================================== */
/* Tipos                                                                      */
/* ========================================================================== */

export interface TramoModificado {
  texto: string;
  papel: PapelTramo;
  metros: number | null;
  zona: string | null;
  /** `textoOriginal` del tramo del que procede, si procede de alguno. */
  procedeDe: string | null;
  /** Lo que DICE el modelo que ha hecho. Se contrasta, no se cree. */
  cambioDeclarado: "conservado" | "modificado" | "anadido";
  /** Lo que se MIDE comparando textos. */
  cambioMedido: "conservado" | "modificado" | "anadido";
}

export interface FilaDiff {
  antes: string | null;
  despues: string | null;
  cambio: "conservado" | "modificado" | "anadido" | "quitado";
  metrosAntes: number | null;
  metrosDespues: number | null;
}

export interface VerificacionInstruccion {
  clave: ClaveInstruccionAceptada;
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
   * `escalar_a_variante`; ausente en las otras cinco instrucciones. Viaja entero
   * porque quien pinta las tres variantes tiene que poder decir CUÁL parte se
   * perdió, no solo que algo falló.
   */
  partes?: JuicioDePartes | null;
}

export type EstadoModificacion = "aceptada" | "aceptada_con_reparos" | "rechazada";

export interface ResultadoModificacion {
  estado: EstadoModificacion;
  instruccion: { clave: ClaveInstruccionAceptada; etiqueta: string; argumento: string | null };
  textoAntes: string;
  /** La pieza ENTERA reescrita, en su notación. */
  textoDespues: string;
  tramosDespues: TramoModificado[];
  totalAntes: number | null;
  totalDespues: number | null;
  /** Banda de tamaño de SU doctrina, ya ajustada por nivel. */
  banda: { min: number; max: number; objetivo: number } | null;
  objetivoConNivel: number | null;
  /** La doctrina EJECUTADA sobre la salida. */
  comprobaciones: Comprobacion[];
  /** La misma doctrina sobre SU pieza original, para saber qué venía ya roto. */
  comprobacionesAntes: Comprobacion[];
  /** Reglas duras en rojo que YA lo estaban antes de tocar nada. */
  durasHeredadas: string[];
  /** Reglas duras que ha roto la modificación. */
  durasIntroducidas: string[];
  verificacion: VerificacionInstruccion;
  diff: FilaDiff[];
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
  papel: z.enum(PAPELES_TRAMO),
  metros: z.number().int().min(0).max(20000).nullable(),
  zona: z.string().max(12).nullable(),
  procedeDe: z
    .string()
    .max(400)
    .nullable()
    .describe("El textoOriginal del tramo de partida del que sale este, o null si es nuevo."),
  cambio: z.enum(["conservado", "modificado", "anadido"]),
});

const SalidaModificarSchema = z.object({
  tramos: z.array(TramoModificadoSchema).min(1).max(12),
  resumenDelCambio: z.string().min(1).max(700),
  loQueNoHeTocado: z.string().min(1).max(700),
});

export type SalidaDelModeloModificar = z.infer<typeof SalidaModificarSchema>;

/* ========================================================================== */
/* Prompt                                                                     */
/* ========================================================================== */

export const SISTEMA_MODIFICAR = `Eres el propio entrenador de triatlón ADAPTANDO un calentamiento de natación que escribió él mismo. Ya lo has leído entero: ahora lo reescribes ENTERO, no parcheas un trozo.

${VOCABULARIO_DEL_ENTRENADOR}

CÓMO ESCRIBES (su notación, al carácter):
- \`8x50/10"\` = 8 repeticiones de 50 m saliendo cada una tras 10" de descanso. \`r=10"\` es lo mismo.
- \`c/1'15"\` es una SALIDA (sales cada 1'15"), no un descanso: si la usas, úsala como él.
- La zona va PEGADA o casi: \`50Z2\`, \`100 Z1\`. Las siglas van pegadas a los números: \`25DESC\`, \`5CLPROG\`.
- Nada de "min", ni "metros", ni frases largas. Su prescripción es compacta.
- El « · » que veas entre series NO es suyo: es la costura de la importación. No lo escribas dentro de ningún tramo.

LO QUE NO PUEDES ROMPER (doctrina suya, se comprueba después sobre lo que devuelvas):
- El calentamiento de natación NUNCA baja de ${WARMUP_VOLUME_FLOOR_M} m.
- Si el principal va en Z1, NO hay activación: no hay salto que preparar. De Z2 en adelante, sí.
- Nunca más de ${MAX_SERIES_ACTIVACION} series de activación. En dos temporadas no escribió tres.
- Lo que no es activación se queda en Z1-Z2.

LO QUE NO DEBES HACER (su corrección explícita: *"los calentamientos no tienen que ser una estructura igual"*):
- NO normalices la estructura. NO impongas un orden de papeles ni una plantilla. Si su pieza es una ESCALERA DE LONGITUD (50→100→200→400), es una forma suya legítima y se respeta: no la reordenes para que la activación quede la última.
- NO reescribas lo que la instrucción no te obliga a tocar. Un tramo que la adaptación no afecta se devuelve LITERAL, con sus erratas incluidas, y marcado "conservado".
- NO añadas material, estilos ni focos técnicos que él no haya puesto, salvo que la instrucción lo pida.

SALIDA:
- "tramos": la pieza ENTERA, en orden, cada uno con su papel y sus metros.
- "procedeDe": el texto original del tramo del que sale, copiado tal cual, o null si es nuevo.
- "cambio": "conservado" solo si el texto es IDÉNTICO al original. Si has tocado un carácter, es "modificado".
- "resumenDelCambio": 1-3 frases, qué has cambiado y por qué.
- "loQueNoHeTocado": 1-2 frases, qué se ha conservado a propósito.`;

export interface ModificarParams {
  /** El calentamiento entero, tal y como lo escribió él. */
  textoCrudo: string;
  /** La lectura holística de esa pieza (`entenderCalentamiento`). */
  lectura: LecturaCalentamiento;
  instruccion: { clave: ClaveInstruccionAceptada; argumento?: string | null };
  /** Zona del principal: manda sobre la activación. */
  mainZone: string | null;
  /** Volumen (m) del principal — hace falta para que haya banda. */
  mainVolumeM?: number | null;
  levelN?: number | null;
  poolLengthM?: 25 | 50;
  /**
   * La variante que hay que CONSTRUIR. Obligatorio de facto con
   * `escalar_a_variante`: sin ella el agente no sabe el destino ni qué parte
   * puede tocar, y el prompt se lo dice en vez de dejarle adivinar.
   */
  variante?: ContextoDeVariante | null;
}

export function construirPromptModificar(params: ModificarParams): string {
  const inst = INSTRUCCIONES_DE_ADAPTACION[params.instruccion.clave];
  const arg = params.instruccion.argumento ?? null;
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
        `${t.metros != null ? ` — ${t.metros} m` : ""}` +
        `${t.zona ? ` · ${t.zona}` : ""}` +
        `${t.material.length ? ` · material ${t.material.join(" ")}` : ""}` +
        `${t.estilos.length ? ` · estilos ${t.estilos.join(" ")}` : ""}` +
        `${t.focoTecnico ? ` · foco: ${t.focoTecnico}` : ""}`,
    );
  }
  l.push("");
  if (params.lectura.esEscaleraDeLongitud) {
    l.push(
      "⚠ Esta pieza es una **ESCALERA DE LONGITUD**: las distancias suben escalón a escalón. Es una forma suya legítima. CONSÉRVALA — no la reordenes ni la aplanes.",
      "",
    );
  }
  if (params.lectura.focoTecnicoDominante) {
    l.push(`Foco técnico dominante de la pieza: ${params.lectura.focoTecnicoDominante}.`, "");
  }

  l.push("## El entreno para el que calienta");
  l.push(`- Zona de la serie principal: ${params.mainZone ?? "(no consta)"}`);
  if (params.mainVolumeM) l.push(`- Volumen del principal: ${params.mainVolumeM} m`);
  if (params.levelN != null) l.push(`- Nivel del atleta: N${params.levelN}`);
  l.push(`- Piscina: ${params.poolLengthM ?? 25} m (redondea a esa longitud)`);
  l.push("");

  const banda = bandaDeCalentamiento(params.mainVolumeM ?? null, SWIM_WARMUP_SCALING);
  if (banda) {
    const factor = factorNivelCalentamiento(params.levelN);
    const objetivo = Math.round(
      Math.min(Math.max(banda.objetivo * factor, banda.min), banda.max),
    );
    l.push(
      "## Tamaño de referencia (ORIENTACIÓN, no muro)",
      `Su banda: ${banda.min}-${banda.max} m, objetivo ${banda.objetivo} m; ajustado a N${params.levelN ?? "?"} (factor ${factor.toFixed(2)} sobre TODO el volumen) da ~${objetivo} m.`,
      "Salirse de la banda es FORMA, no falta: si la instrucción lo pide, sálte. Solo se te avisará.",
      "",
    );
  }

  l.push("## La instrucción del entrenador");
  l.push("");
  l.push(`**${inst.etiqueta}${arg ? `: ${arg}` : ""}** — ${inst.brief(arg)}`);
  l.push("");

  // LA VARIANTE, con SU regla de forma. Se escribe aparte del `brief` porque no
  // cabe en una cadena: lleva destino, tope de la parte intensa, política de
  // recorte y procedencia, y cada uno cambia lo que el agente puede tocar.
  if (params.variante) {
    const v = params.variante;
    const totalActual = totalMetros(
      params.lectura.tramos.map((t) => ({ texto: t.textoOriginal, metros: t.metros })),
    );
    l.push(`## La variante que hay que construir: ${v.etiqueta.toUpperCase()}`);
    l.push("");
    l.push(
      `Papel: ${v.papel === "referencia" ? "**LA REFERENCIA del bloque** (la que el atleta hace casi siempre)" : "EXCEPCIÓN — se pide con motivo, no sale sola"}.`,
    );
    l.push("");
    l.push(briefDeVariante(v, "natacion", totalActual));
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
 * Cada rama puede salir `true` Y `false` sobre entradas reales — una
 * comprobación que solo puede aprobar no comprueba nada.
 */
export function verificarInstruccion(
  clave: ClaveInstruccionAceptada,
  argumento: string | null,
  antes: readonly TramoMedible[],
  despues: readonly TramoMedible[],
  contexto: {
    objetivoConNivel?: number | null;
    variante?: ContextoDeVariante | null;
    /**
     * ¿La zona del principal EXIGE activación? (`pideActivacion(mainZone)`).
     * `null` = no consta la zona, y entonces no se sabe.
     */
    activacionObligatoria?: boolean | null;
  } = {},
): VerificacionInstruccion {
  const inst = INSTRUCCIONES_DE_ADAPTACION[clave];
  const base = { clave, etiqueta: inst.etiqueta, argumento };
  const tAntes = totalMetros(antes);
  const tDespues = totalMetros(despues);

  switch (clave) {
    case "menos_tiempo": {
      if (tAntes == null || tDespues == null) {
        return {
          ...base,
          cumplida: null,
          detalle: "No se han podido medir los metros de una de las dos versiones.",
          medidaAntes: tAntes != null ? `${tAntes} m` : null,
          medidaDespues: tDespues != null ? `${tDespues} m` : null,
        };
      }
      const bajo = tDespues < tAntes;
      return {
        ...base,
        cumplida: bajo,
        detalle: bajo
          ? `El total ha bajado de ${tAntes} m a ${tDespues} m (−${tAntes - tDespues} m, −${Math.round(((tAntes - tDespues) / tAntes) * 100)}%).`
          : `Se pidió QUITAR y el total ha ido de ${tAntes} m a ${tDespues} m: no ha bajado.`,
        medidaAntes: `${tAntes} m`,
        medidaDespues: `${tDespues} m`,
      };
    }

    case "mas_continuo": {
      const iAntes = indiceDeContinuidad(antes);
      const iDespues = indiceDeContinuidad(despues);
      const rAntes = antes.reduce((a, t) => a + repeticionesDelTexto(t.texto), 0);
      const rDespues = despues.reduce((a, t) => a + repeticionesDelTexto(t.texto), 0);
      if (iAntes == null || iDespues == null) {
        return {
          ...base,
          cumplida: null,
          detalle: "No se ha podido medir el troceado de una de las dos versiones.",
          medidaAntes: null,
          medidaDespues: null,
        };
      }
      const masContinuo = iDespues > iAntes;
      return {
        ...base,
        cumplida: masContinuo,
        detalle: masContinuo
          ? `Menos paradas: de ${rAntes} repeticiones (${iAntes} m cada una de media) a ${rDespues} (${iDespues} m). Los nados son más largos.`
          : `Se pidió MÁS CONTINUO y el troceado no ha aflojado: de ${rAntes} repeticiones (${iAntes} m de media) a ${rDespues} (${iDespues} m).`,
        medidaAntes: `${rAntes} rep · ${iAntes} m/rep`,
        medidaDespues: `${rDespues} rep · ${iDespues} m/rep`,
      };
    }

    case "cambiar_foco_tecnico": {
      const palabras = palabrasDeFoco(argumento);
      if (palabras.length === 0) {
        return {
          ...base,
          cumplida: null,
          detalle: "No se ha dado un foco técnico que buscar en la salida.",
          medidaAntes: null,
          medidaDespues: null,
        };
      }
      const plano = (ts: readonly { texto: string }[]) =>
        ts
          .map((t) => t.texto)
          .join(" ")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "");
      const enAntes = palabras.filter((w) => plano(antes).includes(w));
      const enDespues = palabras.filter((w) => plano(despues).includes(w));
      const aparece = enDespues.length > 0;
      const nuevas = enDespues.filter((w) => !enAntes.includes(w));
      return {
        ...base,
        cumplida: aparece && nuevas.length > 0,
        detalle: !aparece
          ? `El foco pedido («${argumento}») NO aparece por ningún lado en la pieza nueva: ninguna de sus palabras (${palabras.join(", ")}) está en el texto.`
          : nuevas.length > 0
            ? `El foco nuevo aparece en la pieza: ${nuevas.map((w) => `«${w}»`).join(", ")} no estaban antes y ahora sí.`
            : `Las palabras del foco (${enDespues.join(", ")}) ya estaban en la pieza original: no se puede distinguir un cambio de un "no ha hecho nada".`,
        medidaAntes: enAntes.length ? enAntes.join(", ") : "(ninguna)",
        medidaDespues: enDespues.length ? enDespues.join(", ") : "(ninguna)",
      };
    }

    case "sin_poyete": {
      const habia = antes.some((t) => mencionaPoyete(t.texto));
      const quedan = despues.filter((t) => mencionaPoyete(t.texto));
      if (!habia) {
        return {
          ...base,
          cumplida: null,
          detalle:
            "La pieza original no pedía salidas de poyete: no había nada que sustituir (y si el agente ha metido alguna, se ve abajo).",
          medidaAntes: "sin poyete",
          medidaDespues: quedan.length ? `${quedan.length} tramo(s) con poyete` : "sin poyete",
        };
      }
      return {
        ...base,
        cumplida: quedan.length === 0,
        detalle:
          quedan.length === 0
            ? "Ya no queda ninguna salida de poyete; las de pared y los virajes se han respetado (no son poyete)."
            : `Siguen quedando ${quedan.length} tramo(s) con salidas de poyete: ${quedan.map((t) => `«${t.texto}»`).join(", ")}.`,
        medidaAntes: `${antes.filter((t) => mencionaPoyete(t.texto)).length} tramo(s) con poyete`,
        medidaDespues: `${quedan.length} tramo(s) con poyete`,
      };
    }

    case "escalar_a_nivel": {
      const objetivo = contexto.objetivoConNivel ?? null;
      if (tAntes == null || tDespues == null || objetivo == null) {
        return {
          ...base,
          cumplida: null,
          detalle:
            "Sin objetivo de nivel (hace falta el volumen del principal para que haya banda) no se puede medir si se ha acercado.",
          medidaAntes: tAntes != null ? `${tAntes} m` : null,
          medidaDespues: tDespues != null ? `${tDespues} m` : null,
        };
      }
      const dAntes = Math.abs(tAntes - objetivo);
      const dDespues = Math.abs(tDespues - objetivo);
      return {
        ...base,
        cumplida: dDespues < dAntes,
        detalle:
          dDespues < dAntes
            ? `Se ha acercado al objetivo del nivel (${objetivo} m): de ${tAntes} m (a ${dAntes} m) a ${tDespues} m (a ${dDespues} m).`
            : `No se ha acercado al objetivo del nivel (${objetivo} m): de ${tAntes} m (a ${dAntes} m) a ${tDespues} m (a ${dDespues} m).`,
        medidaAntes: `${tAntes} m (Δ${dAntes})`,
        medidaDespues: `${tDespues} m (Δ${dDespues})`,
      };
    }

    /* ────────────────────────────────────────────────────────────────────────
     * LA VARIANTE: TRES condiciones, no una. Llegar al tamaño NO basta — lo que
     * distingue a un agente que entiende el calentamiento de una multiplicación
     * es DÓNDE pone (o quita) los metros. Las tres se miden por separado y las
     * tres pueden salir en rojo sobre entradas reales.
     *
     * La TERCERA es de su corrección del 2026-08-19 y es la que manda: **que no
     * haya desaparecido ninguna parte de su pieza y que no se haya inventado
     * nada**. Antes de ella la verificación comprobaba que la activación
     * quedara intacta en metros, y eso dejaba pasar exactamente el defecto que
     * él señaló — una corta con la activación entera y sin la técnica ni el
     * volumen aprobaba.
     * ──────────────────────────────────────────────────────────────────────── */
    case "escalar_a_variante": {
      const v = contexto.variante ?? null;
      if (v == null) {
        return {
          ...base,
          cumplida: null,
          detalle:
            "No se ha pasado la variante (destino, tope de activación y política de recorte): sin ella no hay contra qué medir, y no se inventa un destino.",
          medidaAntes: tAntes != null ? `${tAntes} m` : null,
          medidaDespues: tDespues != null ? `${tDespues} m` : null,
        };
      }
      if (tAntes == null || tDespues == null) {
        return {
          ...base,
          cumplida: null,
          detalle: "No se han podido medir los metros de una de las dos versiones.",
          medidaAntes: tAntes != null ? `${tAntes} m` : null,
          medidaDespues: tDespues != null ? `${tDespues} m` : null,
        };
      }

      const dAntes = Math.abs(tAntes - v.objetivo);
      const dDespues = Math.abs(tDespues - v.objetivo);
      // «Ya estaba en el destino y sigue estándolo» es un ACIERTO, no un empate
      // sospechoso: es exactamente lo que se le pide a la media cuando la pieza
      // ya es la referencia. Sin este caso, no tocar nada saldría siempre mal.
      const llego = dDespues < dAntes || (dAntes === 0 && dDespues === 0);

      const aAntes = cantidadDeActivacion(antes);
      const aDespues = cantidadDeActivacion(despues);
      const { respeta, comoDebia } = reglaDeLaParteIntensa(
        v,
        aAntes,
        aDespues,
        contexto.activacionObligatoria ?? null,
      );

      // ── QUE NO SE HAYA PERDIDO NADA NI INVENTADO NADA ────────────────────
      // La regla que él dictó el 2026-08-19. Va aquí y no en un aviso porque es
      // la condición que INVALIDA la variante: una pieza a la que le falta la
      // técnica no es «la misma más corta», es otra pieza.
      const partes = comprobarPartesDeLaPieza({
        // A la unidad neutra de la doctrina, con el MISMO respaldo por regex que
        // usa `totalMetros`: un tramo sin metros declarados no puede valer 0.
        antes: antes.map((t) => ({
          texto: t.texto,
          papel: t.papel ?? null,
          cantidad: t.metros ?? metrosDelTexto(t.texto),
        })),
        despues: despues.map((t) => ({
          texto: t.texto,
          procedeDe: t.procedeDe ?? null,
          cantidad: t.metros ?? metrosDelTexto(t.texto),
        })),
        unidad: "m",
        disciplineCode: "natacion",
        ...exencionesDeLaVariante(
          v,
          textosDeActivacion(antes),
          "natacion",
          contexto.activacionObligatoria ?? null,
        ),
      });

      const tamano = llego
        ? `Tamaño: ${tAntes} m → ${tDespues} m, destino ${v.objetivo} m (queda a ${dDespues} m).`
        : `Tamaño: NO se ha acercado al destino ${v.objetivo} m — de ${tAntes} m (a ${dAntes} m) a ${tDespues} m (a ${dDespues} m).`;
      const intensa =
        aAntes == null || aDespues == null
          ? "Activación: hay trabajo por encima de Z2 que no se ha podido medir, así que la regla de la parte intensa no se ha comprobado (no se da por buena)."
          : `Activación: ${aAntes} m → ${aDespues} m. ${comoDebia}` +
            (v.topeDeActivacion != null ? ` Tope del peldaño: ${v.topeDeActivacion} m.` : "");

      // `null` en cualquiera de las tres arrastra el veredicto a "no medible":
      // no medible NO es aprobado, y darlo por bueno sería el defecto de esta
      // casa (servir un dato parcial como si fuera el dato).
      const cumplida =
        respeta == null || partes.cumple == null ? null : llego && respeta && partes.cumple;

      return {
        ...base,
        cumplida,
        partes,
        detalle: `${partes.detalle} ${tamano} ${intensa}`,
        medidaAntes: `${tAntes} m (Δ${dAntes})${aAntes != null ? ` · activación ${aAntes} m` : ""} · ${antes.length} partes`,
        medidaDespues:
          `${tDespues} m (Δ${dDespues})${aDespues != null ? ` · activación ${aDespues} m` : ""} · ` +
          `${partes.partes.length - partes.desaparecidas.length}/${partes.partes.length} partes vivas` +
          `${partes.inventados.length > 0 ? ` · ${partes.inventados.length} inventado(s)` : ""}`,
      };
    }
  }
}

/**
 * LA REGLA DE LA PARTE INTENSA, según qué variante se esté construyendo.
 *
 * Aquí es donde vive la diferencia entre esto y un multiplicador. La larga NO
 * puede crecer en activación (Tomaras 2011) y la corta hace lo que diga la
 * política —que es una decisión suya todavía abierta
 * (`PREGUNTA_ABIERTA_DEL_RECORTE`)—, así que el veredicto cambia con ella. Si
 * alguien cambia el defecto, este juez cambia con él y no hay que acordarse.
 */
function reglaDeLaParteIntensa(
  v: ContextoDeVariante,
  antes: number | null,
  despues: number | null,
  activacionObligatoria: boolean | null,
): { respeta: boolean | null; comoDebia: string } {
  if (antes == null || despues == null) return { respeta: null, comoDebia: "" };

  // ── LA REGLA DURA VA PRIMERO ─────────────────────────────────────────────
  // Si su pieza NO traía activación y la zona del principal la EXIGE (regla
  // innegociable de `comprobarCalentamiento`), añadirla no rompe la política de
  // variante: la política habla de no MOVER lo que había, y aquí no había nada.
  // Cazado en vivo el 2026-08-19 sobre su `20'Z1` con un principal en Z4: el
  // agente añadió los toques que la doctrina exige y esto lo marcaba como
  // incumplimiento — un orden de precedencia al revés. La subida de intensidad
  // se sigue avisando aparte (`zonaPicoDeTramos`), que es donde toca.
  if (antes === 0 && despues > 0 && activacionObligatoria === true) {
    return {
      respeta: true,
      comoDebia:
        "Tu pieza no traía activación y la zona del principal la EXIGE (regla dura): que el agente la añada no " +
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
            ? "No ha crecido con el tamaño, que es la regla: los metros de más van todos suaves."
            : "HA CRECIDO con el tamaño, y no debía: la larga crece solo en rodaje suave (lo que fatiga es la intensidad, no los metros aeróbicos).",
      };
    // ⚠️ LA COLISIÓN QUE NO SE RESUELVE AQUÍ. La regla de la MEDIA («la
    // referencia no mueve su parte intensa», decisión suya anterior) y su
    // corrección del 2026-08-19 («todo encoge») se contradicen en cuanto la
    // pieza está lejos del destino: para bajar de 2.400 a 1.600 m algo tiene que
    // ceder. Se marca en rojo Y SE DICE que es una colisión, no un descuido del
    // agente — elegir cuál manda es suyo.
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
                ? "La pieza no traía activación, así que no había nada que quitar."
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
        // Antes esto exigía `despues === antes` — la activación INTACTA, y el
        // recorte entero salía del rodaje. Él lo rechazó de frente: «tendría
        // que tener de todo, pero menos estímulo a veces». Así que la parte
        // intensa AHORA puede (y suele deber) encoger; lo único prohibido es
        // que se vaya. Que encoja *en proporción* no se juzga aquí sino en
        // `comprobarPartesDeLaPieza`, que es quien mira el reparto entero.
        case "proporcional":
          return {
            respeta: antes === 0 ? despues === 0 : despues > 0 && despues <= antes,
            comoDebia:
              antes === 0
                ? "La pieza no traía activación, y la corta tampoco tiene que inventarla."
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
 * el resto por `procedeDe` y, si falta, por posición. No se usa la etiqueta
 * `cambio` que se pone el modelo: eso se contrasta aparte.
 */
export function diffPorTramos(
  antes: readonly TramoLeido[],
  despues: readonly TramoModificado[],
): FilaDiff[] {
  const norm = (s: string) => normalizarParaComparar(s).toLowerCase();
  const usadosAntes = new Set<number>();
  const filas: FilaDiff[] = [];

  for (const d of despues) {
    const nd = norm(d.texto);
    // 1) Texto idéntico → conservado.
    let i = antes.findIndex((a, k) => !usadosAntes.has(k) && norm(a.textoOriginal) === nd);
    let cambio: FilaDiff["cambio"] = "conservado";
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
        metrosAntes: null,
        metrosDespues: d.metros ?? metrosDelTexto(d.texto),
      });
      continue;
    }
    usadosAntes.add(i);
    filas.push({
      antes: antes[i].textoOriginal,
      despues: d.texto,
      cambio,
      metrosAntes: antes[i].metros ?? metrosDelTexto(antes[i].textoOriginal),
      metrosDespues: d.metros ?? metrosDelTexto(d.texto),
    });
  }

  antes.forEach((a, k) => {
    if (usadosAntes.has(k)) return;
    filas.push({
      antes: a.textoOriginal,
      despues: null,
      cambio: "quitado",
      metrosAntes: a.metros ?? metrosDelTexto(a.textoOriginal),
      metrosDespues: null,
    });
  });

  return filas;
}

/* ========================================================================== */
/* La llamada                                                                 */
/* ========================================================================== */

export interface ModificarOpts {
  timeoutMs?: number;
  modelId?: string;
  usageUserId?: string | null;
  usageMetadata?: Record<string, unknown> | null;
  usageTool?: string;
  /** Inyectable en tests: sustituye la llamada al modelo. */
  generate?: (args: {
    system: string;
    prompt: string;
  }) => Promise<SalidaDelModeloModificar>;
}

export const MODIFICAR_TIMEOUT_MS = 150_000;

/** Series en el vocabulario de `warmup-checks`, para poder ejecutar la doctrina. */
function seriesParaDoctrina(
  tramos: readonly { texto: string; papel: PapelTramo; zona: string | null; metros: number | null }[],
): SerieCalentamiento[] {
  return tramos.map((t) => {
    const zona = t.zona ? (zonaMaximaDelTexto(t.zona) ?? zonaMaximaDelTexto(t.texto)) : zonaMaximaDelTexto(t.texto);
    return {
      texto: t.texto,
      papel: papelParaDoctrina(t.papel, zona),
      zona,
      cantidad: t.metros ?? metrosDelTexto(t.texto),
    };
  });
}

/**
 * Modifica un calentamiento ENTERO según una instrucción de adaptación, y
 * después lo verifica. Una sola llamada al modelo.
 */
export async function modificarCalentamiento(
  supabase: Db,
  params: ModificarParams,
  opts: ModificarOpts = {},
): Promise<ResultadoModificacion> {
  const inst = INSTRUCCIONES_DE_ADAPTACION[params.instruccion.clave];
  const argumento = params.instruccion.argumento ?? null;
  const system = SISTEMA_MODIFICAR;
  const prompt = construirPromptModificar(params);

  const t0 = Date.now();
  let salida: SalidaDelModeloModificar;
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
        schemaName: "calentamiento_modificado_natacion",
      },
      { timeoutMs: opts.timeoutMs ?? MODIFICAR_TIMEOUT_MS },
    );
    salida = object;

    coste = await recordAiUsage({
      task: "workout_modify",
      tool: opts.usageTool ?? "modificar_calentamiento",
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
  const tramosDespues: TramoModificado[] = salida.tramos.map((t) => {
    // La costura de la importación no puede colarse en la pieza modificada.
    const texto = limpiarSeparadoresDeImportacion(t.texto);
    const procedeDe = t.procedeDe ? limpiarSeparadoresDeImportacion(t.procedeDe) : null;
    const origen = procedeDe
      ? params.lectura.tramos.find((a) => norm(a.textoOriginal) === norm(procedeDe))
      : params.lectura.tramos.find((a) => norm(a.textoOriginal) === norm(texto));
    const cambioMedido: TramoModificado["cambioMedido"] = !origen
      ? "anadido"
      : norm(origen.textoOriginal) === norm(texto)
        ? "conservado"
        : "modificado";
    return {
      texto,
      papel: t.papel,
      metros: t.metros,
      zona: t.zona,
      procedeDe,
      cambioDeclarado: t.cambio,
      cambioMedido,
    };
  });

  // Lo que el modelo DICE que hizo contra lo que se MIDE. Un "conservado" sobre
  // un texto que cambió es exactamente el tipo de mentira silenciosa que hay
  // que cazar.
  const mentiras = tramosDespues.filter((t) => t.cambioDeclarado !== t.cambioMedido);
  if (mentiras.length > 0) {
    avisos.push(
      `${mentiras.length} tramo(s) se etiquetan distinto de lo que se mide: ${mentiras
        .map((t) => `«${t.texto.slice(0, 40)}…» dice "${t.cambioDeclarado}" y se mide "${t.cambioMedido}"`)
        .join(" · ")}.`,
    );
  }

  const textoDespues = tramosDespues.map((t) => t.texto).join(" + ");
  const parAntes = params.lectura.tramos.map((t) => ({
    texto: t.textoOriginal,
    metros: t.metros,
    papel: t.papel,
    zona: t.zona,
  }));
  const parDespues = tramosDespues.map((t) => ({
    texto: t.texto,
    metros: t.metros,
    papel: t.papel,
    zona: t.zona,
    // Viaja al juez: es lo que deja comprobar que cada tramo sale de una serie
    // SUYA y que ninguna se ha quedado por el camino.
    procedeDe: t.procedeDe,
  }));

  const medidaAntes = totalMetrosConFuente(parAntes);
  const medidaDespues = totalMetrosConFuente(parDespues);
  const totalAntes = medidaAntes.total;
  const totalDespues = medidaDespues.total;

  // El total NO puede mezclar fuentes en silencio: si algún tramo no traía
  // metros y los ha puesto la regex, se dice cuál. Sin esto, la misma pieza
  // salía con dos cifras distintas en dos secciones del mismo volcado.
  for (const [lado, m] of [
    ["original", medidaAntes],
    ["modificada", medidaDespues],
  ] as const) {
    if (m.medidosPorRegex.length === 0) continue;
    avisos.push(
      `El total de la pieza ${lado} MEZCLA fuentes: ${m.medidosPorRegex.length} tramo(s) llegaron sin metros y los ha medido la regex de respaldo (${m.medidosPorRegex
        .map((t) => `«${t}»`)
        .join(", ")}). Ese número es el más flojo de los tres: compáralo con el texto antes de fiarte.`,
    );
  }

  // ¿Ha SUBIDO la intensidad sin que nadie se lo pidiera?
  //
  // Cazado en la primera tanda en vivo: con «menos tiempo», el modelo convirtió
  // un `50Z2-150Z1` en `50Z2-100Z1-50Z3` — o sea, metió trabajo en Z3 que él no
  // había escrito, y de paso "arregló" la falta de activación. Puede estar bien
  // y puede no estarlo, pero no puede pasar en silencio.
  const picoAntes = zonaPicoDeTramos(parAntes);
  const picoDespues = zonaPicoDeTramos(parDespues);
  if (picoAntes != null && picoDespues != null && picoDespues > picoAntes) {
    avisos.push(
      `La modificación SUBE la zona pico de Z${picoAntes} a Z${picoDespues}, y la instrucción («${inst.etiqueta}») no pedía más intensidad. Puede ser un acierto (si el principal pedía activación y tu pieza no la traía) o carga que nadie encargó: decides tú.`,
    );
  }

  /* ── Banda de SU doctrina, ajustada por nivel ───────────────────────────── */
  const banda = bandaDeCalentamiento(params.mainVolumeM ?? null, SWIM_WARMUP_SCALING);
  const factor = factorNivelCalentamiento(params.levelN);
  const objetivoConNivel = banda
    ? Math.round(Math.min(Math.max(banda.objetivo * factor, banda.min), banda.max))
    : null;

  /* ── LA DOCTRINA, EJECUTADA sobre la salida Y sobre su original ─────────── */
  const notaDeBanda = `${notaDeRatioEnDisputa("natacion")} ${
    params.levelN != null
      ? `Objetivo ajustado a N${params.levelN} (factor ${factor.toFixed(2)} sobre TODO el volumen, su corrección del 2026-08-16).`
      : "Sin nivel declarado no se ajusta el objetivo (factor 1): la pieza se sembró con `level_id` NULL y ponerle un nivel sería inventarlo."
  }`;

  // Cuando se está construyendo una VARIANTE, el objetivo contra el que se juzga
  // es el de ELLA (la corta y la larga se salen de la banda a propósito), y su
  // `bandaSuperada` viaja al juez para que el cruce salga como decisión y no como
  // error. Sin esto, las dos excepciones saldrían SIEMPRE marcadas.
  const objetivoDelJuicio = params.variante?.objetivo ?? objetivoConNivel;
  const bandaSuperada = params.variante?.bandaSuperada ?? null;

  const { comprobaciones, avisos: avisosDoctrina } = comprobarCalentamiento({
    disciplineCode: "natacion",
    measure: "meters",
    mainZone: params.mainZone,
    series: seriesParaDoctrina(parDespues),
    totalCantidad: totalDespues,
    objetivo: objetivoDelJuicio,
    banda: banda ? { min: banda.min, max: banda.max } : null,
    notaDeBanda,
    bandaSuperada,
  });

  const { comprobaciones: comprobacionesAntes } = comprobarCalentamiento({
    disciplineCode: "natacion",
    measure: "meters",
    mainZone: params.mainZone,
    series: seriesParaDoctrina(parAntes),
    totalCantidad: totalAntes,
    objetivo: objetivoDelJuicio,
    banda: banda ? { min: banda.min, max: banda.max } : null,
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
  const verificacion = verificarInstruccion(
    params.instruccion.clave,
    argumento,
    parAntes,
    parDespues,
    {
      objetivoConNivel,
      variante: params.variante ?? null,
      activacionObligatoria: pideActivacion(params.mainZone),
    },
  );

  /* ── Material y estilos que se han caído sin que nadie lo pidiera ───────── */
  const siglasAntes = tokensDeVocabulario(params.textoCrudo);
  const siglasDespues = tokensDeVocabulario(textoDespues);
  const perdidas = [
    ...siglasAntes.material.filter((s) => !siglasDespues.material.includes(s)),
    ...siglasAntes.estilos.filter((s) => !siglasDespues.estilos.includes(s)),
  ];
  if (perdidas.length > 0 && params.instruccion.clave !== "cambiar_foco_tecnico") {
    avisos.push(
      `Se ha perdido material/estilo que él había puesto: ${perdidas.join(", ")}. Es la fuga por la que dos propuestas distintas acababan leyéndose iguales.`,
    );
  }

  /* ── Veredicto ─────────────────────────────────────────────────────────── */
  let estado: EstadoModificacion;
  let motivoRechazo: string | null = null;
  if (durasRotas.length > 0) {
    estado = "rechazada";
    motivoRechazo = [
      `Incumple ${durasRotas.length} regla(s) INNEGOCIABLE(s): ${durasRotas.map((c) => c.titulo).join(", ")}.`,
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
    estado,
    instruccion: { clave: params.instruccion.clave, etiqueta: inst.etiqueta, argumento },
    textoAntes: params.textoCrudo,
    textoDespues,
    tramosDespues,
    totalAntes,
    totalDespues,
    banda,
    objetivoConNivel,
    comprobaciones,
    comprobacionesAntes,
    durasHeredadas,
    durasIntroducidas,
    verificacion,
    diff: diffPorTramos(params.lectura.tramos, tramosDespues),
    resumenDelCambio: salida.resumenDelCambio.trim(),
    loQueNoHeTocado: salida.loQueNoHeTocado.trim(),
    motivoRechazo,
    avisos: [...avisos, ...avisosDoctrina],
    coste,
    latenciaMs,
  };
}
