/**
 * evaluar-progresion-semana.ts — LA VARA del banco de pruebas de la progresión
 * semana a semana («dada la semana N como la escribió él, propón la N+1»):
 * valida una respuesta, la empareja con la N+1 que escribió él y la mide.
 * PURO: sin BD, sin fechas, sin LLM.
 *
 * Lo llama el arnés `scripts/eval/progresion-semana-bucle.ts` (subcomando
 * `puntuar`), que compara el motor de hoy (`codigo`), las respuestas de los
 * modelos (que escriben subagentes leyendo los `prompt-K.md`) y la base
 * «copiar la N tal cual». La app usa su esquema y sus violaciones para validar
 * «Revisar con IA» (`lib/ai/progresion-semana-revision.ts`, 2-nov-2026): la
 * misma vara en el banco y en producción.
 *
 * ── LA MEDIDA ────────────────────────────────────────────────────────────────
 * · Emparejado por DÍA + DISCIPLINA (en su orden): cada sesión real de la N+1
 *   busca la propuesta de su día y su deporte; lo que no casa es «falta» o «sobra».
 * · ACIERTO EXACTO = el texto normalizado igual (`normalizarTexto`, la misma
 *   del lector: sin espacios, comillas unificadas, minúsculas) — la medida del
 *   53 % del 25-oct-2026 (engram `doctrina/progresion-por-tendencia`).
 * · MOLDE = la misma forma con los números cambiados por # (`moldeDe`).
 * · Error de duración y de distancia, |propuesta − real| / real.
 * · Horas de resistencia de la semana contra las suyas y contra el objetivo.
 * · VIOLACIONES de doctrina, contra la sesión de la semana N del mismo día y
 *   deporte: un salto por encima de su techo medido (`TECHO_MEDIDO`), zonas
 *   cambiadas en una sesión suave, un texto que el lector no lee, bici o
 *   carrera sin duración. Se miden también sobre SU N+1 (la fila «real»): un
 *   modelo no debería ser más estricto que él.
 */

import { normalizarTexto } from "@/lib/workouts/sesion-leida";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { medidaDelTexto, moldeDe, techoDe } from "./progresar-por-tendencia";
import { esRodaje, esSerieSinZona, zonasEscritas } from "./progresar-texto";
// El ritmo con que se cuenta un nado sin duración: el del motor (`ritmoDelNado` por defecto), no otro.
import { RITMO_DE_NADO_POR_DEFECTO_S_POR_M } from "@/lib/grupos/volumen-de-la-semana";

/* -------------------------------------------------------------------------- */
/* El esquema                                                                  */
/* -------------------------------------------------------------------------- */

export const DISCIPLINAS_DEL_BANCO = ["natacion", "ciclismo", "carrera", "fuerza"] as const;
export type DisciplinaDelBanco = (typeof DISCIPLINAS_DEL_BANCO)[number];

/** Una sesión de una semana (la suya o la propuesta), en el esquema de salida. */
export interface SesionDelBanco {
  /** 1 = lunes … 7 = domingo. */
  dia: number;
  disciplina: DisciplinaDelBanco;
  /** El cuerpo en SU notación de TrainingPeaks (sin la cabecera del Libre). */
  texto: string;
  duracion_s: number | null;
  distancia_m: number | null;
  /** Por qué (una frase corta). Opcional en lo suyo. */
  cambio?: string;
}

export type RespuestaValidada = { ok: true; sesiones: SesionDelBanco[]; avisos: string[] } | { ok: false; errores: string[] };

const esNumeroONulo = (v: unknown) => v === null || v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0);

/**
 * Valida una respuesta cruda (el array del esquema, o `{ sesiones: [...] }`).
 * Una sesión malformada invalida la respuesta entera: el formato es parte de
 * lo que se mide. Números en texto («3600») se aceptan con aviso. PURA.
 */
export function validarRespuesta(crudo: unknown): RespuestaValidada {
  const lista = Array.isArray(crudo)
    ? crudo
    : crudo && typeof crudo === "object" && Array.isArray((crudo as { sesiones?: unknown }).sesiones)
      ? (crudo as { sesiones: unknown[] }).sesiones
      : null;
  if (!lista) return { ok: false, errores: ["no es un array de sesiones"] };
  if (lista.length === 0) return { ok: false, errores: ["array vacío"] };
  const errores: string[] = [];
  const avisos: string[] = [];
  const sesiones: SesionDelBanco[] = [];
  lista.forEach((x, i) => {
    if (!x || typeof x !== "object") {
      errores.push(`#${i}: no es un objeto`);
      return;
    }
    const o = x as Record<string, unknown>;
    const num = (k: string): number | null | undefined => {
      const v = o[k];
      if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) {
        avisos.push(`#${i}: ${k} en texto`);
        return Number(v);
      }
      return v as number | null | undefined;
    };
    const dia = num("dia");
    const disciplina = typeof o.disciplina === "string" ? o.disciplina.trim().toLowerCase() : "";
    const texto = typeof o.texto === "string" ? o.texto : "";
    const dur = num("duracion_s");
    const dist = num("distancia_m");
    if (!Number.isInteger(dia) || (dia as number) < 1 || (dia as number) > 7) errores.push(`#${i}: dia ${String(o.dia)}`);
    if (!(DISCIPLINAS_DEL_BANCO as readonly string[]).includes(disciplina)) errores.push(`#${i}: disciplina «${String(o.disciplina)}»`);
    if (!texto.trim()) errores.push(`#${i}: texto vacío`);
    if (!esNumeroONulo(dur)) errores.push(`#${i}: duracion_s ${String(o.duracion_s)}`);
    if (!esNumeroONulo(dist)) errores.push(`#${i}: distancia_m ${String(o.distancia_m)}`);
    if (o.cambio !== undefined && typeof o.cambio !== "string") avisos.push(`#${i}: cambio no es texto`);
    sesiones.push({
      dia: dia as number,
      disciplina: disciplina as DisciplinaDelBanco,
      texto: texto.trim(),
      duracion_s: dur == null ? null : Math.round(dur),
      distancia_m: dist == null ? null : Math.round(dist),
      ...(typeof o.cambio === "string" ? { cambio: o.cambio } : {}),
    });
  });
  return errores.length > 0 ? { ok: false, errores } : { ok: true, sesiones, avisos };
}

/* -------------------------------------------------------------------------- */
/* Emparejar                                                                   */
/* -------------------------------------------------------------------------- */

export interface Pareja<T extends SesionDelBanco = SesionDelBanco> {
  real: T | null;
  propuesta: T | null;
}

/**
 * Empareja por día + disciplina, en el orden de cada lista (la 1.ª carrera del
 * martes con la 1.ª carrera del martes). Devuelve primero las de `reales` (con o
 * sin pareja) y después las propuestas sin pareja. PURA.
 */
export function emparejarPorDia<T extends SesionDelBanco>(reales: readonly T[], propuestas: readonly T[]): Pareja<T>[] {
  const libres = [...propuestas];
  const out: Pareja<T>[] = [];
  for (const r of reales) {
    const i = libres.findIndex((p) => p.dia === r.dia && p.disciplina === r.disciplina);
    out.push({ real: r, propuesta: i >= 0 ? libres.splice(i, 1)[0]! : null });
  }
  for (const p of libres) out.push({ real: null, propuesta: p });
  return out;
}

/* -------------------------------------------------------------------------- */
/* Medir una sesión                                                            */
/* -------------------------------------------------------------------------- */

const RESISTENCIA: ReadonlySet<string> = new Set(["natacion", "ciclismo", "carrera"]);
export const esResistencia = (d: string): d is DisciplineCode => RESISTENCIA.has(d);


/** Lo que dura una sesión para las horas de la semana (un nado sin duración, por sus metros). */
export function duracionParaLaSemana(s: Pick<SesionDelBanco, "disciplina" | "duracion_s" | "distancia_m">): number {
  if (s.duracion_s != null && s.duracion_s > 0) return s.duracion_s;
  if (s.disciplina === "natacion" && s.distancia_m != null && s.distancia_m > 0) return Math.round(s.distancia_m * RITMO_DE_NADO_POR_DEFECTO_S_POR_M);
  return 0;
}

/** Las horas de resistencia (nado + bici + carrera) de una semana. */
export function horasDeResistencia(sesiones: readonly SesionDelBanco[]): number {
  return sesiones.filter((s) => esResistencia(s.disciplina)).reduce((n, s) => n + duracionParaLaSemana(s), 0) / 3600;
}

export const mismoTexto = (a: string, b: string) => normalizarTexto(a) === normalizarTexto(b);
export const mismoMolde = (a: string, b: string) => moldeDe(a).clave === moldeDe(b).clave;

/** ¿La lee el lector? (natación, bici y carrera; la fuerza no se lee). */
export function legible(s: Pick<SesionDelBanco, "disciplina" | "texto">): boolean | null {
  if (!esResistencia(s.disciplina)) return null;
  try {
    return parseWorkoutDescription(s.texto, s.disciplina).status !== "unparsed";
  } catch {
    return false;
  }
}


/** Una sesión SUAVE: un rodaje (todo en Z1 o sin zona) que no es una serie sin zona. */
export function esSuave(s: Pick<SesionDelBanco, "disciplina" | "texto">): boolean {
  if (!esResistencia(s.disciplina)) return false;
  try {
    return esRodaje(s.texto, s.disciplina) && !esSerieSinZona(s.texto, s.disciplina);
  } catch {
    return false;
  }
}

export type Violacion = "salto_sobre_techo" | "zonas_en_suave" | "ilegible" | "sin_duracion";

/** Cuánto crece la sesión frente a la de N (por lo que mide el lector), o null si no se mide. */
export function crecimiento(n: SesionDelBanco, p: SesionDelBanco): number | null {
  if (!esResistencia(p.disciplina) || n.disciplina !== p.disciplina) return null;
  try {
    const a = medidaDelTexto(n.texto, n.disciplina as DisciplineCode);
    const b = medidaDelTexto(p.texto, p.disciplina);
    return a != null && b != null && a > 0 ? b / a - 1 : null;
  } catch {
    return null;
  }
}

/**
 * Las violaciones de doctrina de una sesión propuesta, contra la de la semana N
 * del mismo día y deporte (`deN`, null si es nueva). PURA.
 */
export function violacionesDe(p: SesionDelBanco, deN: SesionDelBanco | null): Violacion[] {
  const out: Violacion[] = [];
  if (!esResistencia(p.disciplina)) return out;
  if (legible(p) === false) out.push("ilegible");
  if (p.disciplina !== "natacion" && !(p.duracion_s != null && p.duracion_s > 0)) out.push("sin_duracion");
  if (deN) {
    const c = crecimiento(deN, p);
    if (c != null) {
      const medidaN = medidaDelTexto(deN.texto, deN.disciplina as DisciplineCode)!;
      if (c > techoDe(p.disciplina, medidaN) + 0.005) out.push("salto_sobre_techo");
    }
    if (esSuave(deN) && zonasEscritas(p.texto).join(",") !== zonasEscritas(deN.texto).join(",")) out.push("zonas_en_suave");
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Puntuar un caso                                                             */
/* -------------------------------------------------------------------------- */

export interface PuntuacionDeCaso {
  /** Sesiones de SU N+1. */
  reales: number;
  realesDeResistencia: number;
  propuestas: number;
  /** Reales con pareja (día + disciplina). */
  emparejadas: number;
  faltan: number;
  sobran: number;
  aciertos: number;
  aciertosDeResistencia: number;
  mismoMolde: number;
  /** Errores relativos |p − r| / r de las parejas con los dos valores. */
  erroresDuracion: number[];
  erroresDistancia: number[];
  horasPropuesta: number;
  horasReal: number;
  horasObjetivo: number | null;
  /** Propuestas idénticas a la sesión de N del mismo día y deporte (copiar). */
  copiadas: number;
  /** Propuestas de resistencia y cuántas lee el lector. */
  deResistencia: number;
  legibles: number;
  violaciones: Record<Violacion, number>;
  /** Por sesión real: acertó, mismo molde o nada (para la tabla por caso). */
  detalle: Array<{ dia: number; disciplina: string; real: string | null; propuesta: string | null; acierto: boolean; molde: boolean }>;
}

const errorRelativo = (p: number | null, r: number | null) => (p != null && r != null && r > 0 ? Math.abs(p - r) / r : null);

/** La sesión de la semana N del mismo día y deporte (en orden), para medir el paso. */
function deLaSemanaN(n: readonly SesionDelBanco[]): (p: SesionDelBanco) => SesionDelBanco | null {
  const usadas = new Set<number>();
  return (p) => {
    const i = n.findIndex((x, k) => !usadas.has(k) && x.dia === p.dia && x.disciplina === p.disciplina);
    if (i < 0) return null;
    usadas.add(i);
    return n[i]!;
  };
}

/** Las violaciones de toda una semana propuesta contra la N. PURA. */
export function violacionesDeLaSemana(propuestas: readonly SesionDelBanco[], n: readonly SesionDelBanco[]): Record<Violacion, number> {
  const out: Record<Violacion, number> = { salto_sobre_techo: 0, zonas_en_suave: 0, ilegible: 0, sin_duracion: 0 };
  const buscar = deLaSemanaN(n);
  for (const p of propuestas) for (const v of violacionesDe(p, buscar(p))) out[v] += 1;
  return out;
}

/**
 * Puntúa UNA propuesta de N+1 contra SU N+1 (`reales`), con la semana N
 * (`n`, para copiar y para las violaciones) y el objetivo de horas. PURA.
 */
export function puntuarCaso(args: {
  n: readonly SesionDelBanco[];
  reales: readonly SesionDelBanco[];
  propuestas: readonly SesionDelBanco[];
  horasObjetivo: number | null;
}): PuntuacionDeCaso {
  const parejas = emparejarPorDia(args.reales, args.propuestas);
  const conAmbas = parejas.filter((x): x is { real: SesionDelBanco; propuesta: SesionDelBanco } => x.real != null && x.propuesta != null);
  const erroresDuracion: number[] = [];
  const erroresDistancia: number[] = [];
  for (const { real, propuesta } of conAmbas) {
    if (!esResistencia(real.disciplina)) continue;
    const ed = errorRelativo(propuesta.duracion_s, real.duracion_s);
    if (ed != null) erroresDuracion.push(ed);
    const em = errorRelativo(propuesta.distancia_m, real.distancia_m);
    if (em != null) erroresDistancia.push(em);
  }
  const buscarN = deLaSemanaN(args.n);
  let copiadas = 0;
  for (const p of args.propuestas) {
    const x = buscarN(p);
    if (x && mismoTexto(x.texto, p.texto)) copiadas += 1;
  }
  const deResistencia = args.propuestas.filter((p) => esResistencia(p.disciplina));
  return {
    reales: args.reales.length,
    realesDeResistencia: args.reales.filter((r) => esResistencia(r.disciplina)).length,
    propuestas: args.propuestas.length,
    emparejadas: conAmbas.length,
    faltan: parejas.filter((x) => x.real && !x.propuesta).length,
    sobran: parejas.filter((x) => !x.real && x.propuesta).length,
    aciertos: conAmbas.filter((x) => mismoTexto(x.real.texto, x.propuesta.texto)).length,
    aciertosDeResistencia: conAmbas.filter((x) => esResistencia(x.real.disciplina) && mismoTexto(x.real.texto, x.propuesta.texto)).length,
    mismoMolde: conAmbas.filter((x) => mismoMolde(x.real.texto, x.propuesta.texto)).length,
    erroresDuracion,
    erroresDistancia,
    horasPropuesta: horasDeResistencia(args.propuestas),
    horasReal: horasDeResistencia(args.reales),
    horasObjetivo: args.horasObjetivo,
    copiadas,
    deResistencia: deResistencia.length,
    legibles: deResistencia.filter((p) => legible(p) === true).length,
    violaciones: violacionesDeLaSemana(args.propuestas, args.n),
    detalle: parejas
      .filter((x) => x.real != null)
      .map((x) => ({
        dia: x.real!.dia,
        disciplina: x.real!.disciplina,
        real: x.real!.texto,
        propuesta: x.propuesta?.texto ?? null,
        acierto: x.propuesta != null && mismoTexto(x.real!.texto, x.propuesta.texto),
        molde: x.propuesta != null && mismoMolde(x.real!.texto, x.propuesta.texto),
      })),
  };
}

/* -------------------------------------------------------------------------- */
/* Resumen de una variante                                                     */
/* -------------------------------------------------------------------------- */

export function mediana(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export const media = (xs: readonly number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

export interface ResumenDeVariante {
  casos: number;
  casosValidos: number;
  reales: number;
  aciertos: number;
  realesDeResistencia: number;
  aciertosDeResistencia: number;
  mismoMolde: number;
  emparejadas: number;
  faltan: number;
  sobran: number;
  errorDuracionP50: number | null;
  errorDistanciaP50: number | null;
  /** Media de |horas propuestas − suyas| / suyas. */
  errorHorasVsReal: number | null;
  /** Media de |horas propuestas − objetivo| / objetivo (casos con objetivo). */
  errorHorasVsObjetivo: number | null;
  /** Media de (horas propuestas / suyas − 1): el sesgo (+ = se pasa). */
  sesgoHoras: number | null;
  copiadas: number;
  propuestas: number;
  deResistencia: number;
  legibles: number;
  violaciones: Record<Violacion, number>;
}

/** Suma las puntuaciones de una variante (los casos inválidos cuentan como fallo entero). PURA. */
export function resumirVariante(casos: number, puntuaciones: readonly PuntuacionDeCaso[], realesDeLosInvalidos = 0, realesResDeLosInvalidos = 0): ResumenDeVariante {
  const sum = (f: (p: PuntuacionDeCaso) => number) => puntuaciones.reduce((n, p) => n + f(p), 0);
  const violaciones: Record<Violacion, number> = { salto_sobre_techo: 0, zonas_en_suave: 0, ilegible: 0, sin_duracion: 0 };
  for (const p of puntuaciones) for (const k of Object.keys(violaciones) as Violacion[]) violaciones[k] += p.violaciones[k];
  const conHoras = puntuaciones.filter((p) => p.horasReal > 0);
  const conObjetivo = puntuaciones.filter((p) => p.horasObjetivo != null && p.horasObjetivo > 0);
  return {
    casos,
    casosValidos: puntuaciones.length,
    reales: sum((p) => p.reales) + realesDeLosInvalidos,
    aciertos: sum((p) => p.aciertos),
    realesDeResistencia: sum((p) => p.realesDeResistencia) + realesResDeLosInvalidos,
    aciertosDeResistencia: sum((p) => p.aciertosDeResistencia),
    mismoMolde: sum((p) => p.mismoMolde),
    emparejadas: sum((p) => p.emparejadas),
    faltan: sum((p) => p.faltan) + realesDeLosInvalidos,
    sobran: sum((p) => p.sobran),
    errorDuracionP50: mediana(puntuaciones.flatMap((p) => p.erroresDuracion)),
    errorDistanciaP50: mediana(puntuaciones.flatMap((p) => p.erroresDistancia)),
    errorHorasVsReal: media(conHoras.map((p) => Math.abs(p.horasPropuesta - p.horasReal) / p.horasReal)),
    errorHorasVsObjetivo: media(conObjetivo.map((p) => Math.abs(p.horasPropuesta - p.horasObjetivo!) / p.horasObjetivo!)),
    sesgoHoras: media(conHoras.map((p) => p.horasPropuesta / p.horasReal - 1)),
    copiadas: sum((p) => p.copiadas),
    propuestas: sum((p) => p.propuestas),
    deResistencia: sum((p) => p.deResistencia),
    legibles: sum((p) => p.legibles),
    violaciones,
  };
}

/* -------------------------------------------------------------------------- */
/* Barajar (los ciegos)                                                        */
/* -------------------------------------------------------------------------- */

/** PRNG reproducible (mulberry32), el mismo de `swim-pro-bucle.ts`. */
export function prng(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates con semilla. PURA. */
export function barajar<T>(xs: readonly T[], semilla: number): T[] {
  const r = prng(semilla * 7919 + 17);
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
