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
import { summarizeWorkload } from "@/lib/workouts/progression";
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
    const simple = /^(?:(\d+)\s*x\s*)?(\d{2,4})(?=\s?(?:Z\d|progresivo\b|[A-Z]{2}|\s|$|\/))/i.exec(t);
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
 * ⚠️ PARÁMETRO — el grano de cada trozo al escalar a otro nivel. El factor es
 * UNO para toda la sesión (la proporción técnica/serie se conserva) y cada
 * trozo se redondea a su grano: 25 m hasta 100, 50 hasta 400, 100 después.
 */
export function granoAlEscalar(metros: number): number {
  if (metros <= 100) return 25;
  return metros < 400 ? 50 : 100;
}

/**
 * Un número de METROS en su notación: el que va pegado (o a un espacio) a su
 * zona o a «progresivo» («300Z1», «500 Z1», «1600 progresivo»). No lo son las
 * repeticiones («5x»), los descansos («r=25"», «/10"») ni lo de la prosa.
 */
const METROS_EN_LA_NOTACION = /(?<![\d=/.,'"’])(\d{2,4})(?=\s?(?:Z\d|progresivo\b))/gi;

/**
 * La sesión entera escalada a otro nivel por su PESO (el volumen de ese nivel
 * frente al de referencia en su celda, `pesosDeNivel`), con su grano
 * (`granoAlEscalar`): lo que se usa cuando la cadena de los diez niveles no
 * baja una sesión con técnica a ese nivel, y para llevar a sus metros una de
 * swim-pro que se pasa. Sobre el TEXTO: solo cambian los metros; las
 * repeticiones, los descansos, el material y la prosa quedan como estaban (el
 * lector no lee entera una sesión con prosa, y reescribirla desde lo leído se
 * comía la técnica). null si no tiene metros que escalar. PURA.
 */
export function escalarAlNivel(texto: string, factor: number): string | null {
  if (!(factor > 0)) return null;
  if (Math.abs(factor - 1) < 0.025) return texto;
  let hay = false;
  const out = texto.replace(METROS_EN_LA_NOTACION, (n: string) => {
    hay = true;
    const metros = Number(n);
    const g = granoAlEscalar(metros);
    return String(Math.max(g, Math.round((metros * factor) / g) * g));
  });
  return hay ? out : null;
}

/**
 * Lleva una sesión a unos metros (`escalarAlNivel` con el factor que haga
 * falta): con los granos, un solo factor puede quedarse fuera (los trozos de
 * 25 m no bajan más), así que se prueba desde el proporcional hacia abajo y
 * hacia arriba hasta caer dentro de la tolerancia. null si no se puede. PURA.
 */
export function escalarAMetros(texto: string, objetivo: number): string | null {
  const actuales = metrosDelTexto(texto);
  if (!(actuales > 0) || !(objetivo > 0)) return null;
  const base = objetivo / actuales;
  for (let k = 0; k <= 20; k++) {
    for (const f of k === 0 ? [base] : [base * (1 - 0.025 * k), base * (1 + 0.025 * k)]) {
      const t = escalarAlNivel(texto, f);
      if (t && respetaElVolumen(metrosDelTexto(t), objetivo)) return t;
    }
  }
  return null;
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
}): Array<{ texto: string; metros: number; formId: string }> {
  const { funcion, nivel, objetivo, cuantas } = args;
  const out: Array<{ texto: string; metros: number; formId: string }> = [];
  if (cuantas <= 0) return out;
  const piscina = args.piscinaM ?? 25;
  const sinPieza = ZONAS_SIN_CALENTAMIENTO.includes(funcion.zona);
  const calentamiento = args.sesionEntera && funcion.metros && !sinPieza ? calentamientoDeDoctrina("natacion", funcion.zona, nivel) : 0;
  const objetivoDeLaPrincipal = funcion.metros != null ? funcion.metros - calentamiento : null;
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
    });
    if (avoidForms.includes(p.formId)) break; // ya no quedan formas nuevas
    avoidForms.push(p.formId);
    let texto = p.text;
    if (args.sesionEntera && funcion.metros && sinPieza) {
      texto = sesionSinPieza(p.text, p.totalVolumeM, funcion);
    } else if (args.sesionEntera && funcion.metros) {
      const marco = marcoDeLaSesion({
        disciplina: "natacion",
        zona: funcion.zona,
        nivel,
        principal: p.totalVolumeM,
        pedido: funcion.metros,
        // El resto es relleno, no trabajo: el de siempre (Z1-Z2), salvo en una zona sin pieza.
        piscina,
      });
      texto = lineasDeLaSesion(marco, p.text, null).join("\n");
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
  return ordenarPorNoUsado(unicas, args.usos).slice(0, args.maximas ?? ALTERNATIVAS_MAXIMAS);
}
