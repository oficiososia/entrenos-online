/**
 * alternativas-del-hueco.ts — «ALTERNATIVAS» DE UN NADO del plan del grupo, en
 * puro: qué función tiene el nado del hueco (lo innegociable) y qué otras
 * sesiones de la MISMA función se le proponen. Encargo del 25-oct-2026: «que
 * todos los lunes no sea lo mismo; que proponga alternativas en esta vista y
 * ajustadas por nivel».
 *
 * ── LO INNEGOCIABLE Y LO QUE VARÍA (su doctrina) ────────────────────────────
 * Innegociable: la ZONA de trabajo y el VOLUMEN de la principal
 * (`TOLERANCIA_DE_VOLUMEN`, variedad-del-nado.ts). Varía: la forma de la
 * serie, el material, la técnica. En suave, Z1 es la sesión: una alternativa
 * con trabajo por encima de la zona del hueco se descarta (`mismaFuncion`).
 *
 * ── DE DÓNDE SALEN (decisiones de Miguel, 25-oct) ───────────────────────────
 *   1. su biblioteca: los peldaños de esa zona (`buscarPedido`, el mismo
 *      buscador de «Pide un entreno»);
 *   2. si no llegan, las FORMAS de la principal de swim-pro
 *      (`mainPatternForLevel`, determinista, sin IA: gratis);
 *   3. a petición, swim-pro con IA (de pago; `alternativas-del-hueco-queries.ts`).
 * Lo nadado ese día en las semanas de antes va detrás (`ordenarPorNoUsado`).
 *
 * Lo que le toca a cada nivel lo calcula `alternativas-del-hueco-queries.ts`
 * (la escalera de la biblioteca, o la cadena de los diez niveles para lo
 * generado). Lo pinta `components/grupos/plan-del-grupo/alternativas-del-hueco.tsx`.
 */

import { mainPatternForLevel } from "@/lib/ai/swim/main-patterns";
import {
  calentamientoDeDoctrina,
  GRANO_DEL_MARCO_M,
  lineasDeLaSesion,
  marcoDeLaSesion,
  PARTE_DEL_RESTO_ANTES,
} from "@/lib/library/pedido/marco";
import { leerPedido } from "@/lib/library/pedido/leer-pedido";
import { medirPrincipal } from "@/lib/library/pedido/verificar";
import { bloquesDeLaLinea } from "@/lib/workouts/bloques-en-su-notacion";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { SwimEquipment } from "@/lib/workouts/structure";
import { SWIM_VOCAB } from "@/lib/workouts/vocabulario-natacion";
import { granoAlEscalar } from "@/lib/workouts/grano";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

import { normalizarNado, ordenarPorNoUsado, respetaElVolumen, TOLERANCIA_DE_VOLUMEN } from "./variedad-del-nado";

/** ⚠️ PARÁMETRO — cuántas alternativas se enseñan (el encargo: 2-4). */
export const ALTERNATIVAS_MAXIMAS = 4;

/** ⚠️ PARÁMETRO — cuántas, como mucho, salen de su biblioteca (deja sitio a otras formas). */
export const DE_LA_BIBLIOTECA_MAXIMAS = 2;

/** «repertorio»: una forma de SU repertorio de TP (forma-nueva.ts), para las series de carrera y bici. */
export type OrigenDeAlternativa = "biblioteca" | "forma" | "swim-pro" | "repertorio";

/** Lo que le toca a un nivel con una alternativa (null = la cadena no lo baja a ese nivel). */
export interface NivelDeAlternativa {
  nivel: number;
  texto: string | null;
}

export interface Alternativa {
  /** Estable dentro de una respuesta. */
  clave: string;
  origen: OrigenDeAlternativa;
  /** La principal, en su notación. */
  texto: string;
  zona: string;
  /** Metros de la principal. */
  metros: number | null;
  /** Solo de la biblioteca: el peldaño. */
  workoutId: number | null;
  /** Hace cuántas semanas se nadó ese día (null = no en la memoria). */
  usadaHace: number | null;
  /** Lo que le toca a cada nivel N1-N10. */
  niveles: NivelDeAlternativa[];
  /** Lo que costó (solo swim-pro con IA). */
  costeUsd?: number | null;
  /** Lo planificado (solo «repertorio»: lo de TP); se pone con el texto. */
  duracionS?: number | null;
  distanciaM?: number | null;
  /**
   * Solo «repertorio»: sus palabras que no son de su glosario (es SU texto, se
   * enseña, pero marcado y al final: no sabemos medirlo entero).
   */
  fueraDeGlosario?: string[];
  /** Solo swim-pro: su fila en la retroalimentación del entrenador (null sin registro). */
  decisionId?: string | null;
}

/** La función del nado del hueco: lo que las alternativas no pueden cambiar. */
export interface FuncionDelNado {
  zona: string;
  /** Metros de la principal (null = no se pueden leer). */
  metros: number | null;
}

/** Quita la primera línea si solo dice el deporte («Natación»), como lo pega TP. PURA. */
export function principalDelTexto(texto: string): string {
  const lineas = texto.split("\n");
  if (lineas.length > 1 && /^\s*nataci[oó]n\s*$/i.test(lineas[0]!)) return lineas.slice(1).join("\n").trim();
  return texto.trim();
}

function numeroDeZona(z: string | null | undefined): number {
  return Number(/Z(\d)/i.exec(z ?? "")?.[1] ?? 0);
}

/** La zona con MÁS metros de trabajo (no la más alta: «PROG 1-3 (Z1-Z2)» en una sesión Z1 sigue siendo Z1). PURA. */
export function zonaConMasVolumen(structure: WorkoutStructure): string | null {
  const porZona = new Map<string, number>();
  const visitar = (steps: readonly Step[], k: number) => {
    for (const s of steps) {
      if (s.type === "repeat") visitar(s.children ?? [], k * Math.max(1, s.reps ?? 1));
      else if (s.type === "interval" && s.distance_m && s.target?.zone) {
        porZona.set(s.target.zone, (porZona.get(s.target.zone) ?? 0) + s.distance_m * k);
      }
    }
  };
  visitar(structure.steps ?? [], 1);
  let mejor: string | null = null;
  for (const [z, m] of porZona) if (mejor == null || m > porZona.get(mejor)!) mejor = z;
  return mejor;
}

/**
 * La función de un nado: la zona (la del hueco si la dice; si no, la que más
 * metros lleva) y los metros de la principal: los leídos si el lector la lee
 * entera; si no, la distancia que pidió (la planificada de TP), y si tampoco,
 * lo que suma lo leído. null sin zona. PURA.
 */
export function funcionDelNado(texto: string, zonaDelHueco: string | null, distanciaPedidaM: number | null = null): FuncionDelNado | null {
  const principal = principalDelTexto(texto);
  const m = medirPrincipal(principal, "natacion", zonaDelHueco);
  // Lo que el lector de sesiones no lee («Nado 2.500 m: 10x100 Z3»), lo lee el de «Pide un entreno».
  const dicho = m.structure ? null : leerPedido(principal, { disciplina: "natacion" });
  const zona = zonaDelHueco ?? (m.structure ? zonaConMasVolumen(m.structure) : null) ?? m.zona ?? dicho?.zona ?? null;
  if (!zona) return null;
  const metros =
    m.total ??
    (distanciaPedidaM && distanciaPedidaM > 0 ? distanciaPedidaM : null) ??
    (m.structure ? summarizeWorkload(m.structure).total_distance_m || null : null) ??
    dicho?.metros ??
    null;
  return { zona, metros };
}

/** ¿Este texto tiene la misma función (misma zona, nada por encima en suave, su volumen)? Si no, por qué. PURA. */
export function mismaFuncion(
  texto: string,
  f: FuncionDelNado,
): { ok: boolean; metros: number | null; zona: string | null; motivo: "zona" | "volumen" | "ilegible" | null } {
  const m = medirPrincipal(texto, "natacion", f.zona);
  if (!m.structure) return { ok: false, metros: null, zona: null, motivo: "ilegible" };
  // Si el lector no la lee entera (prosa de swim-pro), los metros se suman sobre el texto:
  // lo leído a medias se dejaba trozos (medido el 25-oct: 2.900 m donde había 3.300).
  const metros = m.total ?? (metrosDelTexto(texto) || summarizeWorkload(m.structure).total_distance_m || null);
  // La zona más alta ESCRITA, no solo la de trabajo que infiere el lector: un
  // «4x50Z2 TEC» en un nado suave es Z2 (su doctrina: Z1 es la sesión, Z2 nunca).
  const escrita = zonaMasAltaEscrita(texto);
  const zona = escrita && numeroDeZona(escrita) > numeroDeZona(m.zona) ? escrita : m.zona;
  if (zona && numeroDeZona(zona) > numeroDeZona(f.zona)) return { ok: false, metros, zona, motivo: "zona" };
  const ok = respetaElVolumen(metros, f.metros);
  return { ok, metros, zona, motivo: ok ? null : "volumen" };
}

/** La zona más alta que aparece escrita («Z2» en «4x50Z2 TEC»), o null. PURA. */
export function zonaMasAltaEscrita(texto: string): string | null {
  let max = 0;
  for (const m of texto.matchAll(/Z(\d)/gi)) max = Math.max(max, Number(m[1]));
  return max > 0 ? `Z${max}` : null;
}

/** Parte por « + » de primer nivel (no dentro de paréntesis). */
function trozosDePrimerNivel(texto: string): string[] {
  const out: string[] = [];
  let hondo = 0;
  let actual = "";
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]!;
    if (ch === "(") hondo++;
    if (ch === ")") hondo = Math.max(0, hondo - 1);
    if (hondo === 0 && (ch === "+" || ch === "\n")) {
      out.push(actual);
      actual = "";
      continue;
    }
    actual += ch;
  }
  out.push(actual);
  return out.map((t) => t.trim()).filter(Boolean);
}

/**
 * Los metros de una sesión sumados sobre su TEXTO, trozo a trozo («400Z1 CR»,
 * «4x50Z2 TEC… prosa», «5x(300Z1 + R=25" + 150Z1)R=35"»): para lo que el
 * lector no lee entero. 0 si no hay ninguno. PURA.
 */
export function metrosDelTexto(texto: string): number {
  let total = 0;
  for (const t of trozosDePrimerNivel(texto)) {
    const anidado = /^(\d+)\s*x\s*\((.*)\)/i.exec(t);
    if (anidado) {
      total += Number(anidado[1]) * metrosDelTexto(anidado[2]!);
      continue;
    }
    // Solo un trozo pegado a su zona o a «progresivo»: «25 sculling + 25 nado» en la prosa no son metros.
    const simple = /^(?:(\d+)\s*x\s*)?(\d{2,4})(?=\s?(?:Z\d|progresivo\b))/i.exec(t);
    if (simple) total += Number(simple[1] ?? 1) * Number(simple[2]);
  }
  return total;
}

/**
 * ⚠️ PARÁMETRO — en una sesión entera (TP), lo mínimo que tiene que ocupar la
 * principal de un peldaño de su biblioteca para ser alternativa (el resto lo
 * pone el marco).
 */
export const PRINCIPAL_MINIMA_DE_LA_SESION = 0.3;

/**
 * ¿Un peldaño de su biblioteca (una PRINCIPAL) sirve para un hueco que es una
 * sesión entera? Su zona, nada por encima, y que quepa en los metros de la
 * sesión ocupando al menos `PRINCIPAL_MINIMA_DE_LA_SESION`. PURA.
 */
export function encajaComoPrincipal(texto: string, f: FuncionDelNado): boolean {
  const m = mismaFuncion(texto, { zona: f.zona, metros: null });
  if (m.motivo === "zona" || m.motivo === "ilegible" || m.metros == null) return false;
  if (m.zona && m.zona !== f.zona) return false;
  if (f.metros == null) return true;
  return m.metros <= f.metros * (1 + TOLERANCIA_DE_VOLUMEN) && m.metros >= f.metros * PRINCIPAL_MINIMA_DE_LA_SESION;
}


/**
 * Un trozo en su notación: sus repeticiones si las lleva («8x») y sus METROS,
 * el número pegado (o a un espacio) a su zona o a «progresivo» («300Z1»,
 * «8x25Z1», «500 Z1», «1600 progresivo»). No lo son los descansos («r=25"»,
 * «/10"») ni lo de la prosa.
 */
const TROZO_EN_LA_NOTACION = /(?<![\d=/.,'"’x])(?:(\d+)\s*x\s*)?(\d{2,4})(?=\s?(?:Z\d|progresivo\b))/gi;

/**
 * ⚠️ PARÁMETRO — hasta cuántos metros un trozo con repeticiones se escala por
 * su NÚMERO de repeticiones y no por su distancia (un 4x25 de técnica pasa a
 * 3x25 o 5x25: el factor es real y la proporción de técnica se conserva).
 */
export const TROZO_CORTO_M = 50;

/** ⚠️ PARÁMETRO — lo que puede apartarse cada nivel de SUS metros (los de referencia × su peso): más fino que el ±5 % del hueco, o un nivel cercano no se movería nada. */
export const TOLERANCIA_POR_NIVEL = 0.02;

/** ⚠️ PARÁMETRO — lo mínimo que se deja en el PRIMER trozo (el que abre la sesión) al recortarla: no se queda en «25Z1» (el juez, 25-oct). */
export const PRIMER_TROZO_MINIMO_M = 200;

/**
 * La sesión entera escalada a otro nivel por su PESO (el volumen de ese nivel
 * frente al de referencia en su celda, `pesosDeNivel`): UN factor para toda
 * ella; los trozos cortos (≤ `TROZO_CORTO_M`, con repeticiones) cambian de
 * repeticiones, los demás de metros con su grano (`granoAlEscalar`). Lo que se
 * usa cuando la cadena de los diez niveles no baja una sesión con técnica, y
 * para llevar a sus metros una de swim-pro que se pasa. Sobre el TEXTO: los
 * descansos, el material y la prosa quedan como estaban (el lector no lee
 * entera una sesión con prosa, y reescribirla desde lo leído se comía la
 * técnica). null si no tiene metros que escalar. PURA.
 */
export function escalarAlNivel(texto: string, factor: number, opciones: { pares?: boolean } = {}): string | null {
  if (!(factor > 0)) return null;
  if (Math.abs(factor - 1) < 0.025) return texto;
  let hay = false;
  let primero = true;
  const out = texto.replace(TROZO_EN_LA_NOTACION, (todo: string, reps: string | undefined, m: string) => {
    hay = true;
    const abre = primero;
    primero = false;
    const metros = Number(m);
    if (reps && metros <= TROZO_CORTO_M) {
      // Sus repeticiones van por parejas («1-Z1 1-X»): si eran pares, siguen pares.
      const par = opciones.pares !== false && Number(reps) % 2 === 0;
      const r = par ? Math.max(2, Math.round((Number(reps) * factor) / 2) * 2) : Math.max(1, Math.round(Number(reps) * factor));
      return r === 1 ? todo.replace(/^\d+\s*x\s*/i, "") : todo.replace(/^\d+/, String(r));
    }
    const g = granoAlEscalar(metros);
    let n = Math.max(g, Math.round((metros * factor) / g) * g);
    if (abre && !reps) n = Math.max(n, Math.min(metros, PRIMER_TROZO_MINIMO_M));
    const nuevos = String(n);
    return reps ? todo.replace(/\d{2,4}$/, nuevos) : nuevos;
  });
  return hay ? out : null;
}

/* -------------------------------------------------------------------------- */
/* Su sesión: el material que lleva y lo largo de sus trozos                    */
/* -------------------------------------------------------------------------- */

/**
 * El material de un texto, por SUS siglas (`SWIM_VOCAB`: AL, PA, TUBO, TABLA…;
 * «MAT CRUZ» es pala y aleta). En lo de swim-pro (`soloMayusculas`) solo cuenta
 * la sigla escrita en mayúsculas: «al tirar» en la prosa no son aletas. PURA.
 */
export function materialesDe(texto: string, opciones: { soloMayusculas?: boolean } = {}): Set<SwimEquipment> {
  const out = new Set<SwimEquipment>();
  for (const m of texto.matchAll(/[A-Za-zÁÉÍÓÚÑáéíóúñ]+/g)) {
    const w = m[0];
    if (opciones.soloMayusculas && w !== w.toUpperCase()) continue;
    const e = SWIM_VOCAB[w.toUpperCase()]?.equipment;
    if (e) out.add(e);
  }
  if (/\bMAT\s+CRUZ/i.test(texto)) {
    out.add("palas");
    out.add("aletas");
  }
  return out;
}

/**
 * El trozo más largo que escribe (m): los metros pegados a su zona, a
 * «progresivo» o a su salida («200/20"», como escribe él en TP). null si no
 * hay ninguno. PURA.
 */
export function trozoMasLargo(texto: string): number | null {
  let max = 0;
  for (const m of texto.matchAll(/(?<![\d=/.,'"’])(\d{2,4})(?=\s?(?:Z\d|progresivo\b|\/))/gi)) max = Math.max(max, Number(m[1]));
  return max > 0 ? max : null;
}

/**
 * ¿Pide respirar cada 7 o apneas? En suave no (Woorons 2014/2016: la
 * hipoventilación sube el lactato; declaración Cruz Roja-USA Swimming-YMCA
 * 2022 contra las apneas). «RESP C7», «c3/c5/c7», «escalera de respiración
 * 3-5-7», «apnea», «hipóxico». PURA.
 */
export function respiracionProhibida(texto: string): boolean {
  // «sin C7» o «nada de C7» lo nombran para prohibirlo: no cuenta.
  const limpio = texto.replace(/\b(?:sin|nada de|ni)\s+C\s?7\b/gi, "");
  return /\bC\s?7\b|respir\w*[^+]{0,40}?\b(?:3-5-)?7\b|apnea|hip[oó]xic/i.test(limpio);
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — el trozo más largo de su apnea (m). `SUB OND`
 * (subacuático ondulatorio) SÍ cuenta como apnea (él, 26-oct-2026: «sub ond es
 * subacuático ondulatorio y sí cuenta para apnea»), y él la usa: en los 345
 * nados de Adarraga hasta el 26-oct hay 40 bloques con SUB, y el trozo bajo el
 * agua es de 25 m en todos menos uno («4x50 SUB», sin descanso escrito):
 * «8x25/30" SUB OND», «4x25/20" AL OND SUB», «6x50/10" AL 25 OND SUB - 25 Z1».
 */
export const SUB_TROZO_MAXIMO_M = 25;

/**
 * Una apnea fuera de SU forma (null = no hay, o es la suya): un trozo SUB más
 * largo que `SUB_TROZO_MAXIMO_M`, o un bloque con SUB sin descanso escrito. Su
 * «REC SUB» (recobro bajo el agua) no es apnea. La prosa («apnea»,
 * «hipóxico») la tumba `respiracionProhibida`. PURA.
 */
export function apneaFueraDeSuForma(texto: string): string | null {
  for (const linea of texto.split(/\r?\n/)) {
    for (const parte of linea.split(/-{3,}/)) {
      for (const b of bloquesDeLaLinea(parte)) {
        const contenido = b.contenido.replace(/\bREC\s*SUB\b/gi, " ");
        if (!/\bSUB\b/i.test(contenido)) continue;
        const trozo = parte.slice(b.desde, b.hasta).trim();
        // El trozo bajo el agua: «25 SUB», «25OND SUB», «25 SUB OND»; si no lleva metros, la repetición entera.
        const pegado = /(?<![\d.,])(\d{2,3})\s*(?:OND\s*)?SUB\b/i.exec(contenido);
        const metros = pegado ? Number(pegado[1]) : b.dosis;
        if (metros > SUB_TROZO_MAXIMO_M) return `una apnea de ${metros} m («${trozo}»); las suyas son de ${SUB_TROZO_MAXIMO_M} m como mucho`;
        if (!/^\s*\/\s*\d/.test(b.contenido) && !/\br\s*=?\s*\d/i.test(b.contenido)) return `una apnea sin descanso escrito («${trozo}»)`;
      }
    }
  }
  return null;
}

/**
 * Lo que un entrenador no escribiría junto, en el MISMO trozo (el juez, 25-oct):
 * respirar de lado con tubo frontal («RESP C3 … TUBO»). PURA.
 */
export function incoherencias(texto: string): string[] {
  const out: string[] = [];
  for (const t of trozosDePrimerNivel(texto)) {
    if (/\bTUBO\b/i.test(t) && /\bRESP\b|respiraci[oó]n\s+(?:cada|bilateral)|bilateral/i.test(t)) out.push(`respirar de lado con tubo: «${t.slice(0, 60)}»`);
    // Contar brazadas para respirar solo vale nadando a crol: no en braza, espalda ni pies.
    if (/\bRESP\s*C\s*\d/i.test(t) && /\b(?:BZ|BZA|BRAZA|ESP|ESPALDA|PN|PS|PL|PIES)\b|\d(?:BZ|ESP|PN)\b/i.test(t)) out.push(`respirar cada N brazadas en braza, espalda o pies: «${t.slice(0, 60)}»`);
    // Un «PROG 1-N» entre repeticiones pide un múltiplo de N.
    const reps = /^(\d+)\s*[xX]\s*\d/.exec(t.trim());
    const prog = /(?<!\d)\bPROG\s*(\d)\s*-\s*(\d)\b/i.exec(t);
    if (reps && prog) {
      const ciclo = Number(prog[2]) - Number(prog[1]) + 1;
      if (ciclo > 1 && Number(reps[1]) % ciclo !== 0) out.push(`«PROG ${prog[1]}-${prog[2]}» con ${reps[1]} repeticiones: «${t.slice(0, 60)}»`);
    }
  }
  return out;
}

/**
 * ⚠️ PARÁMETRO — SUS piezas de un nado suave: si su sesión las lleva, se le
 * piden a swim-pro por su nombre (el juez: «se pierden PROG, OND, SUB, M/BZ»).
 */
export const PIEZAS_SUYAS: readonly string[] = ["PROG", "OND", "SUB", "VML", "PMD", "DESC", "REM", "M", "BZ", "ESP", "PN", "RESP", "AL", "PA", "TUBO", "BR"];

/** Las piezas suyas que trae un texto (en su orden de aparición, sin repetir). PURA. */
export function piezasDe(texto: string): string[] {
  const vistas = new Set<string>();
  for (const m of texto.matchAll(/[A-Za-zÁÉÍÓÚÑáéíóúñ]+/g)) {
    const w = m[0].toUpperCase();
    // La «m» minúscula son metros («2.500 m»); la mariposa la escribe él en mayúscula («4M-4ESP»).
    if (w === "M" && m[0] !== "M") continue;
    if (PIEZAS_SUYAS.includes(w)) vistas.add(w);
  }
  return [...vistas];
}

/** ⚠️ PARÁMETRO DE DOCTRINA — cuántas veces el trozo más largo del suyo puede tener una alternativa (la densidad es innegociable; el juez, 25-oct: «2-3 veces»). */
export const DENSIDAD_MAXIMA = 3;

export interface RespetoDeSuSesion {
  ok: boolean;
  motivo: "material" | "densidad" | "respiracion" | "coherencia" | null;
  /** El material suyo que se ha caído. */
  falta: SwimEquipment[];
  /** El trozo más largo que se le permite (m), o null sin medida. */
  maximo: number | null;
}

/**
 * ¿La alternativa respeta lo de su sesión que no es la zona ni los metros?
 * CADA material que usa la suya (no basta «material» en general: en el
 * miércoles se caían las palas) y su densidad (ningún trozo más de
 * `DENSIDAD_MAXIMA` veces su trozo más largo: no un 600 continuo donde él
 * escribe 100). PURA.
 */
export function respetaSuSesion(alternativa: string, original: string): RespetoDeSuSesion {
  const suyo = materialesDe(original);
  const hay = materialesDe(alternativa, { soloMayusculas: true });
  // Al menos UNO de los suyos: exigirlos todos le hacía rellenar casillas
  // («5x25 PA» suelto en la vuelta a la calma, el juez del 25-oct). Que vaya
  // pegado a una serie con su función se le pide en las notas.
  const falta = suyo.size > 0 && ![...suyo].some((e) => hay.has(e)) ? [...suyo] : [];
  const largo = trozoMasLargo(original);
  const maximo = largo != null ? largo * DENSIDAD_MAXIMA : null;
  if (falta.length > 0) return { ok: false, motivo: "material", falta, maximo };
  if (respiracionProhibida(alternativa)) return { ok: false, motivo: "respiracion", falta, maximo };
  if (incoherencias(alternativa).length > 0) return { ok: false, motivo: "coherencia", falta, maximo };
  const suyoMax = trozoMasLargo(alternativa);
  if (maximo != null && suyoMax != null && suyoMax > maximo) return { ok: false, motivo: "densidad", falta, maximo };
  return { ok: true, motivo: null, falta, maximo };
}

/**
 * Lleva una sesión a unos metros (`escalarAlNivel` con el factor que haga
 * falta): con los granos, un solo factor puede quedarse fuera (los trozos de
 * 25 m no bajan más), así que se prueba desde el proporcional hacia abajo y
 * hacia arriba hasta caer dentro de la tolerancia. null si no se puede. PURA.
 */
export function escalarAMetros(texto: string, objetivo: number, tolerancia: number = TOLERANCIA_DE_VOLUMEN): string | null {
  const actuales = metrosDelTexto(texto);
  if (!(actuales > 0) || !(objetivo > 0)) return null;
  const base = objetivo / actuales;
  // Primero con sus pares; si ningún factor cae dentro (6x50 salta a 4x50), sin ellos.
  for (const pares of [true, false]) {
    for (let k = 0; k <= 20; k++) {
      for (const f of k === 0 ? [base] : [base * (1 - 0.025 * k), base * (1 + 0.025 * k)]) {
        const t = escalarAlNivel(texto, f, { pares });
        if (t && respetaElVolumen(metrosDelTexto(t), objetivo, tolerancia)) return t;
      }
    }
  }
  return null;
}

/**
 * La sesión llevada LO MÁS CERCA posible de unos metros (el reparto por nivel:
 * si ningún factor cae dentro de la tolerancia, el más cercano de los
 * probados, no el proporcional a secas). null si no tiene metros. PURA.
 */
export function escalarLoMasCerca(texto: string, objetivo: number): string | null {
  const actuales = metrosDelTexto(texto);
  if (!(actuales > 0) || !(objetivo > 0)) return null;
  const base = objetivo / actuales;
  let mejor: { t: string; d: number } | null = null;
  for (const pares of [true, false]) {
    for (let k = 0; k <= 30; k++) {
      for (const f of k === 0 ? [base] : [base * (1 - 0.02 * k), base * (1 + 0.02 * k)]) {
        const t = escalarAlNivel(texto, f, { pares });
        if (!t) continue;
        const d = Math.abs(metrosDelTexto(t) - objetivo) / objetivo;
        // Con sus pares, si empata o casi: se prefieren los pares (van primero).
        if (!mejor || d < mejor.d - 0.005) mejor = { t, d };
      }
    }
  }
  return mejor?.t ?? null;
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — zonas en las que la sesión ES la zona y no lleva
 * calentamiento aparte («Z1 es la sesión»): la alternativa de una sesión entera
 * es la forma con el resto en esa zona, sin «N progresivo» delante.
 */
export const ZONAS_SIN_CALENTAMIENTO: readonly string[] = ["Z1"];

/** La sesión entera sin pieza: el resto en la zona, la mitad antes y la mitad después de la forma (al grano del marco). PURA. */
export function sesionSinPieza(principal: string, principalM: number, f: FuncionDelNado): string {
  const resto = Math.max(0, Math.round(((f.metros ?? principalM) - principalM) / GRANO_DEL_MARCO_M) * GRANO_DEL_MARCO_M);
  const antes = Math.round((resto * PARTE_DEL_RESTO_ANTES) / GRANO_DEL_MARCO_M) * GRANO_DEL_MARCO_M;
  const despues = resto - antes;
  return [antes > 0 ? `${antes} ${f.zona}` : null, principal, despues > 0 ? `${despues} ${f.zona}` : null].filter(Boolean).join("\n");
}

/* -------------------------------------------------------------------------- */
/* El marco con técnica, en su notación (las formas gratuitas)                  */
/* -------------------------------------------------------------------------- */

/**
 * ⚠️ PARÁMETRO — sus ejercicios de técnica para el calentamiento de una forma
 * gratuita, todos de SU glosario (dictados): punto muerto doble, descompensado,
 * remada, a un brazo, puños.
 */
export const EJERCICIOS_DEL_MARCO: readonly string[] = ["PMD", "DESC", "REM", "N1BZ", "PUÑOS"];

/** ⚠️ PARÁMETRO — la vuelta suave detrás de la serie cuando su nado de origen no trae la suya (m, en Z1). */
export const VUELTA_POR_DEFECTO_M = 200;

/**
 * El calentamiento de una forma gratuita en su notación cuando no hay un nado
 * suyo de esa función del que tomarlo (`calentamientoDeSuRepertorio`): VARIAS
 * líneas, ningún trozo por encima de `trozoMaximo` — nado suave, un bloque de
 * técnica emparejado («8x50/10" 25PMD-25Z1») y un progresivo corto («8x25/10"
 * PROG 1-4») —, y una vuelta suave detrás de la principal si sobra. El juicio
 * v2 del 26-oct tumbó el «1100 Z1» de un solo trozo. El ejercicio rota con
 * `semilla`. PURA.
 */
export function calentamientoEnSuNotacion(metros: number, semilla: number, trozoMaximo = 300): { antes: string[]; despues: string[] } {
  const total = Math.max(200, Math.round(metros / 50) * 50);
  const ejercicio = EJERCICIOS_DEL_MARCO[Math.abs(semilla) % EJERCICIOS_DEL_MARCO.length]!;
  const vuelta = total >= 900 ? VUELTA_POR_DEFECTO_M : 0;
  const w = total - vuelta;
  const prog = w >= 600 ? 200 : 0;
  const reps = Math.max(4, Math.round(Math.max(200, Math.round(((w - prog) * 0.4) / 100) * 100) / 50 / 2) * 2);
  const nado = w - prog - reps * 50;
  const suave: string[] = [];
  if (nado > 0 && nado <= trozoMaximo) suave.push(`${nado} Z1`);
  else if (nado > 0 && nado % 100 === 0 && nado / 100 <= 8) suave.push(`${nado / 100}x100/10" AL Z1`);
  else if (nado > 0) {
    const doscientos = Math.floor(nado / 200);
    suave.push(`${doscientos}x200/15" AL Z1`);
    if (nado - doscientos * 200 > 0) suave.push(`${nado - doscientos * 200} Z1`);
  }
  return {
    antes: [...suave, `${reps}x50/10" 25${ejercicio}-25Z1`, ...(prog > 0 ? [`8x25/10" PROG 1-4`] : [])],
    despues: vuelta > 0 ? [`${vuelta} Z1`] : [],
  };
}

/**
 * Una forma con todos sus trozos en la zona y de la MISMA distancia
 * («5x(200Z2 BR PA r=20"+200Z2)R=20"», «4x(100Z2 r=15"+100Z2 EST)…») como
 * recto, con la forma de `/^(\d+)x(\d+)\s*(Z\d)\s*r=(\d+)"$/` (reps, trozo,
 * zona, descanso): para escribirla en su notación con SU descanso, que hoy
 * solo sabe el recto. Pierde la alternancia (como antes del 30-oct). null si
 * la forma lleva otra distancia u otra zona. PURA.
 */
function rectoDeLaForma(texto: string, zona: string): [string, string, string, string, string] | null {
  const steps = parseWorkoutDescription(texto, "natacion").structure?.steps ?? [];
  const r = steps.length === 1 ? steps[0]! : null;
  if (!r || r.type !== "repeat" || !r.children) return null;
  // Los trozos con sus repeticiones, también los de dentro de una repetición
  // (vuelta 2 del bucle, 30-oct-2026: el mixto de estilos es «Nx(3x100 + 100
  // ESP)», y sus 4N trozos de 100 en la zona siguen siendo un recto en su notación).
  const trozos: Array<{ step: Step; k: number }> = [];
  let descanso: number | null = null;
  const visitar = (ss: readonly Step[], k: number) => {
    for (const c of ss) {
      if (c.type === "repeat" && c.children) visitar(c.children, k * (c.reps ?? 1));
      else if (c.type === "rest") descanso ??= c.duration_s ?? 0;
      else trozos.push({ step: c, k });
    }
  };
  visitar(r.children, r.reps ?? 1);
  if (trozos.length === 0 || trozos.some(({ step: c }) => c.type !== "interval" || c.target?.zone !== zona)) return null;
  const d = trozos[0]!.step.distance_m;
  if (!d || trozos.some(({ step: c }) => c.distance_m !== d)) return null;
  const reps = trozos.reduce((a, t) => a + t.k, 0);
  return [texto, String(reps), String(d), zona, String(descanso ?? 0)];
}

/**
 * Las formas de la principal de swim-pro para esta función, distintas de lo
 * que ya hay (`evitar`: textos ya propuestos o usados ese día), en su nivel de
 * referencia. Deterministas. PURA.
 *
 * `sesionEntera`: el nado del hueco es la SESIÓN ENTERA (lo que pega TP, con
 * sus metros planificados), no una principal. Entonces la alternativa es la
 * sesión entera con el marco de siempre (`marcoDeLaSesion`, el de «Pide un
 * entreno»): el calentamiento de su doctrina, la forma como principal y el
 * resto hasta los metros pedidos, en la zona del hueco (en suave, Z1: nunca Z2).
 */
export function formasParaElHueco(args: {
  funcion: FuncionDelNado;
  nivel: number;
  objetivo: string;
  evitar: readonly string[];
  cuantas: number;
  piscinaM?: 25 | 50;
  sesionEntera?: boolean;
  /**
   * Los metros en zona de SU principal: la forma los conserva (≥) y el resto de
   * la sesión es su calentamiento (`calentamiento`, o `calentamientoEnSuNotacion`). Sin
   * ellos, el marco de siempre.
   */
  metrosEnZona?: number | null;
  /** Rota el ejercicio del calentamiento. */
  semilla?: number;
  /**
   * El descanso de SU principal en la zona (s): en una zona de trabajo la
   * densidad es innegociable (juicio v2), así que la forma lo lleva exacto y
   * se escribe en su notación («10x100/20" Z3»); una forma que no se puede
   * escribir así, fuera.
   */
  descansoEnZona?: number | null;
  /** Su calentamiento para `metros` (de un nado suyo de esa función); null = el de su notación por defecto. */
  calentamiento?: (metros: number, intento: number) => { antes: string[]; despues: string[] } | null;
  /** Su trozo más largo en esa función (el calentamiento por defecto no lo pasa). */
  trozoMaximo?: number;
  /**
   * Su material tal como lo escribe («BR PA»), cuando el material es la única
   * palanca de su nado: la forma lo lleva en la principal. Un nado de técnica
   * (estilos, respiración, contraste) no recibe formas.
   */
  material?: string | null;
}): Array<{ texto: string; metros: number; formId: string }> {
  const { funcion, nivel, objetivo, cuantas } = args;
  const out: Array<{ texto: string; metros: number; formId: string }> = [];
  if (cuantas <= 0) return out;
  const piscina = args.piscinaM ?? 25;
  const sinPieza = ZONAS_SIN_CALENTAMIENTO.includes(funcion.zona);
  const conservar = args.sesionEntera && funcion.metros && !sinPieza && args.metrosEnZona && args.metrosEnZona < funcion.metros ? args.metrosEnZona : null;
  const calentamiento = args.sesionEntera && funcion.metros && !sinPieza ? calentamientoDeDoctrina("natacion", funcion.zona, nivel) : 0;
  const objetivoDeLaPrincipal = conservar ?? (funcion.metros != null ? funcion.metros - calentamiento : null);
  const avoidForms: string[] = [];
  const vistos = new Set(args.evitar.map(normalizarNado));
  for (let intento = 0; intento < 12 && out.length < cuantas; intento++) {
    const p = mainPatternForLevel({
      levelN: nivel,
      objective: objetivo,
      zone: funcion.zona,
      poolLenM: piscina,
      ...(objetivoDeLaPrincipal != null && objetivoDeLaPrincipal > 0 ? { targetVolumeM: objetivoDeLaPrincipal } : {}),
      avoidForms,
      avoidTexts: [...vistos],
      // Con SU descanso o SU material la principal se reescribe en su notación, y eso
      // hoy solo sabe hacerlo con el recto (abajo): ahí no se exige el mínimo de 2 de 4.
      exigirMinimo: !(args.descansoEnZona != null || args.material),
    });
    if (avoidForms.includes(p.formId)) break; // ya no quedan formas nuevas
    avoidForms.push(p.formId);
    // La principal en su notación, con SU descanso en zona y SU material («5x400/20" Z2 BR PA»);
    // una forma que no se puede escribir así, fuera.
    let principal = p.text;
    let volumen = p.totalVolumeM;
    if (args.descansoEnZona != null || args.material) {
      const simple = /^(\d+)x(\d+)\s*(Z\d)\s*r=(\d+)"$/.exec(p.text.trim()) ?? rectoDeLaForma(p.text, funcion.zona);
      if (!simple) continue;
      const descanso = args.descansoEnZona ?? Number(simple[4]);
      // Las repeticiones, a SU volumen en zona (su densidad: el mismo descanso y ±5 %); la distancia es la forma.
      const trozo = Number(simple[2]);
      const objetivoEnZona = conservar ?? (!args.sesionEntera ? funcion.metros : null);
      const reps = objetivoEnZona ? Math.max(1, Math.round(objetivoEnZona / trozo)) : Number(simple[1]);
      volumen = reps * trozo;
      principal = `${reps}x${trozo}/${descanso}" ${simple[3]}${args.material ? ` ${args.material}` : ""}`;
    }
    let texto = principal;
    if (conservar != null && funcion.metros) {
      // Su principal no baja (el juicio del 26-oct: «la D bajaba a 9x100 su 10x100»).
      if (volumen < conservar || volumen > conservar * (1 + TOLERANCIA_DE_VOLUMEN)) continue;
      const resto = funcion.metros - volumen;
      // Su marco; si su nado no trae vuelta, la de por defecto detrás de la serie (juicio v3: «acaban en la principal»).
      const conVuelta = resto >= 200 ? (args.calentamiento?.(resto, intento) ?? null) : null;
      const sinVuelta = conVuelta && conVuelta.despues.length === 0 && resto - VUELTA_POR_DEFECTO_M >= 200 ? args.calentamiento?.(resto - VUELTA_POR_DEFECTO_M, intento) ?? null : null;
      const suyo =
        conVuelta && conVuelta.despues.length > 0
          ? conVuelta
          : sinVuelta && sinVuelta.despues.length === 0
            ? { antes: sinVuelta.antes, despues: [`${VUELTA_POR_DEFECTO_M} Z1`] }
            : null;
      const marco = suyo
        ? suyo
        : resto >= 200
          ? calentamientoEnSuNotacion(resto, (args.semilla ?? 0) + intento, args.trozoMaximo)
          : { antes: [], despues: [] };
      texto = [...marco.antes, principal, ...marco.despues].join("\n");
    } else if (args.sesionEntera && funcion.metros && sinPieza) {
      texto = sesionSinPieza(principal, volumen, funcion);
    } else if (args.sesionEntera && funcion.metros) {
      const marco = marcoDeLaSesion({
        disciplina: "natacion",
        zona: funcion.zona,
        nivel,
        principal: volumen,
        pedido: funcion.metros,
        // El resto es relleno, no trabajo: el de siempre (Z1-Z2), salvo en una zona sin pieza.
        piscina,
      });
      texto = lineasDeLaSesion(marco, principal, null).join("\n");
    }
    const t = normalizarNado(texto);
    if (vistos.has(t) || vistos.has(normalizarNado(p.text))) continue;
    const f = mismaFuncion(texto, funcion);
    if (!f.ok) continue;
    vistos.add(t);
    out.push({ texto, metros: f.metros ?? p.totalVolumeM, formId: p.formId });
  }
  return out;
}

/**
 * Junta lo de la biblioteca y lo de las formas, sin el nado actual ni
 * repetidos, con lo no usado delante, hasta `ALTERNATIVAS_MAXIMAS`. PURA.
 */
export function componerAlternativas(args: {
  actual: { workoutId: number | null; texto: string };
  candidatas: ReadonlyArray<Omit<Alternativa, "usadaHace">>;
  usos: ReadonlyMap<string, number>;
  maximas?: number;
}): Alternativa[] {
  const actualTexto = normalizarNado(principalDelTexto(args.actual.texto));
  const vistos = new Set<string>();
  const unicas = args.candidatas.filter((a) => {
    if (a.workoutId != null && a.workoutId === args.actual.workoutId) return false;
    const t = normalizarNado(a.texto);
    if (t === actualTexto || vistos.has(t)) return false;
    vistos.add(t);
    return true;
  });
  // Lo suyo con palabras fuera de su glosario, al final (juicio v2): se enseña, pero no se sabe medir.
  const ordenadas = ordenarPorNoUsado(unicas, args.usos);
  const marcada = (a: Omit<Alternativa, "usadaHace">) => (a.fueraDeGlosario?.length ?? 0) > 0;
  return [...ordenadas.filter((a) => !marcada(a)), ...ordenadas.filter(marcada)].slice(0, args.maximas ?? ALTERNATIVAS_MAXIMAS);
}

/* -------------------------------------------------------------------------- */
/* Cómo se compone un nado suave (lo de fuera que mejora la FORMA)              */
/* -------------------------------------------------------------------------- */

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — las reglas de COMPOSICIÓN de una sesión suave (Z1)
 * que se le dan a swim-pro. Solo tocan la forma: lo innegociable (zona, función,
 * metros; Z1 entera, Z2 nunca) lo ponen `notasParaSwimPro` y las comprobaciones.
 * Investigación del 25-oct-2026 (`investigador-cientifico`): para esta clase de
 * sesión NO hay ensayos; casi todo es opinión experta [O] con piezas de
 * evidencia moderada [M] o fuerte [F]. Se dejó FUERA lo que choca con su
 * doctrina: el «elemento de carrera» y la pre-serie de sprints de USMS, los
 * descendentes y el «broken» denso, la respiración c7 y las apneas, y progresar
 * por descanso (densidad). Él puede editarlas: son suyas.
 */
export const REGLAS_DE_COMPOSICION_EN_SUAVE: ReadonlyArray<{ regla: string; fuente: string }> = [
  {
    regla: "Orden: entrar en el agua suave → técnica → serie principal → soltar; la técnica puede ir DENTRO de las series como recuperación activa.",
    fuente: "USMS, Donovan 2017 [O]",
  },
  {
    regla: "Proporciones aproximadas: entrada 15-20 %, técnica 15-30 %, principal 45-60 %, soltar 5-10 %.",
    fuente: "USMS, Donovan 2017 [O], adaptadas a Z1 [I]",
  },
  {
    regla: "Uno o dos aspectos técnicos por sesión y de 2 a 4 ejercicios, no un catálogo.",
    fuente: "Swim Smooth (vía 220 Triathlon) [O]",
  },
  {
    regla: "Cada ejercicio, emparejado con nado completo del mismo largo o más («25 ejercicio-25 Z1», «1-ejercicio 1-Z1»).",
    fuente: "Brackley, tesis VU (la transferencia del ejercicio al nado no está probada) [M-baja]; 220 Triathlon [O]",
  },
  {
    regla: "El material va pegado a una serie con su función (aletas en la entrada y la técnica; palas pequeñas, como mucho un 30 % del volumen; tubo para la rotación), nunca suelto al final.",
    fuente: "Zamparo 2002 y De Matos 2023 (aletas) [M]; Gourgoulis 2008 (palas) [M]; Barbosa 2010 y Barden 2022 (tubo) [M-baja]; guías de entrenadores (30 %) [O]",
  },
  {
    regla: "La variedad, solo por la FORMA: distancia (pirámide o escalera a ritmo constante), estilos suaves (ESP, BZ, M), material, conteo de brazadas a velocidad constante. Nunca por intensidad.",
    fuente: "Craig y Pendergast 1979 (velocidad = frecuencia × longitud) [F]",
  },
  {
    regla: "Ejercicios lentos tipo «catch-up» y de deslizamiento son legítimos en Z1: a baja velocidad hasta los expertos nadan así.",
    fuente: "Chollet, Chalies y Chatard 2000 [F]",
  },
  {
    regla: "Respiración: c3 sí, c5 alguna vez; c7 no. La apnea, solo como él la escribe: trozos cortos de SUB OND (25 m) con su descanso.",
    fuente: "Woorons 2014 y 2016 [M]; declaración conjunta Cruz Roja-USA Swimming-YMCA 2022 [O]; su doctrina (SUB OND cuenta como apnea, 26-oct-2026)",
  },
  {
    regla: "Con material, el esfuerzo manda y no el ritmo: el «PROG» o el progresivo siempre DENTRO de Z1.",
    fuente: "Zamparo 2002; De Matos 2023 [M]; su doctrina (Z2 nunca en suave)",
  },
  {
    regla: "Repeticiones pares, para emparejar ejercicio y nado y trabajar por parejas.",
    fuente: "práctica suya y de entrenadores [I]",
  },
];

/** Lo que cambia por nivel en la forma (no en la función). PURA. */
export function composicionPorNivel(nivel: number): string {
  if (nivel <= 4) {
    return "Nivel de iniciación: ejercicios AGRUPADOS (bloqueados), trozos de 50-100 m con 15-20\" de descanso y algo más de técnica (≈25-30 %).";
  }
  if (nivel <= 7) {
    return "Nivel medio: ejercicios en bloques cortos que se alternan con nado, trozos de 50-200 m con 10-15\".";
  }
  return "Nivel alto: ejercicios ALTERNADOS dentro de las series (práctica variable), trozos de 100-300 m con 5-15\" y menos técnica (≈10-15 %).";
}

