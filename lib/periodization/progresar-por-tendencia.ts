/**
 * progresar-por-tendencia.ts — «Duplicar y PROGRESAR» un entreno de TEXTO
 * mirando cómo lo ha ido progresando ÉL en las semanas anteriores, y dando el
 * paso siguiente de esa serie. PURO: sin BD, sin fechas, sin LLM.
 *
 * SU IDEA (25-oct-2026): «que el sistema vea cómo ha progresado de la anterior
 * semana para ver lo lógico que tendría que progresar». Es lo primero que se
 * prueba con un hueco de texto; si no hay serie que seguir, deciden las reglas
 * fijas de `progresar-texto.ts` (quien llama: `progresionDeTextosDelGrupo`,
 * lib/grupos/duplicar-huecos.ts).
 *
 * ── LA SERIE ─────────────────────────────────────────────────────────────────
 * Dos textos son LA MISMA sesión de una semana a otra si tienen el mismo MOLDE:
 * el texto normalizado (`normalizarTexto`) con cada número que ve el escáner del
 * lector (`escanearNumeros`, sesion-leida.ts: `6x`, `4’`, `3’30`, `45"`, `200`;
 * nunca la zona `Z4` ni el `prog 1-4`) cambiado por `#`. Así «4x15’ fáciles» y
 * «4x17’ fáciles» son la misma sesión con un número movido, y «8x1’Z5/1’Z1» y
 * «4x(1’Z5/1’Z1/1’Z6/1’Z1)» son otra: cambió la FORMA, no hay paso que repetir.
 * Entre dos semanas se empareja cada sesión con la del mismo molde y disciplina
 * más parecida (`emparejarSemanas`: los números más cerca y el día más cerca),
 * una con una; si sus números están a más de ×`maxRatioDeEmparejar` de media,
 * no es la misma (un rodaje de 30’ no es el de 60’ aunque firmen igual).
 *
 * ── EL PASO SIGUIENTE (su decisión del 25-oct-2026: «meseta + techo medido») ──
 * El paso de una semana a la siguiente es el VECTOR de lo que se movió en cada
 * número (la palanca y cuánto). Solo dos casos deciden:
 *   · MESETA: lo dejó igual la semana pasada (mismo molde, mismos números en
 *     N-1 y N) → se copia igual, sin pasar por las reglas. Medido: tras una
 *     semana igual, él lo deja igual el 76 % de las veces. EXCEPCIÓN (su
 *     decisión del 29-oct-2026): hacia una semana de IMPACTO la meseta de una
 *     sesión de CALIDAD no decide (lo resuelve quien llama,
 *     `progresionDeTextosDelGrupo`).
 *   · RACHA: sus dos últimos pasos SUBIERON los mismos números (la misma
 *     palanca, en la misma dirección) → se repite su paso; si fueron de
 *     distinto tamaño, el MENOR (TENDENCIA, su decisión del 7-nov-2026: el
 *     rodillo `4x17'`→`4x20'`→`4x22'` ⇒ `4x24'`, +2'). Medido: el mismo paso
 *     lo repite el 54 %; tras un salto suelto solo el 36 %, y por eso una
 *     subida sola NO decide (`4x15'`→`4x17'` no dice nada todavía).
 *   · BLOQUE NUEVO (su decisión del 7-nov-2026): la primera semana de un
 *     bloque nuevo TRAS UNA DESCARGA (cero pasos; sin descarga entre medias,
 *     progresa como una carga normal desde la N) no vuelve a la base del bloque anterior ni
 *     sigue al nivel de su impacto: va al PUNTO MEDIO, base +
 *     `fraccionDelBloqueNuevo` × (impacto − base), número a número y en su
 *     grano, si su serie llega a esa base (`alPuntoMedio`; la base y el
 *     impacto los busca `bloqueAnteriorDe`, duplicate-week.ts). Las horas de
 *     la semana van al mismo punto medio (volumen-de-la-semana.ts).
 * Lo demás (un salto suelto, una forma nueva, sin semana anterior) lo deciden
 * las reglas de `progresar-texto.ts`. Y un paso de su racha que sube las
 * VUELTAS de un bloque entero más de lo que deja su techo por su propia razón
 * (`subeLasVueltasDeMas`, 4-nov-2026) tampoco: deciden las reglas, que suben
 * una repetición dentro.
 * El paso de la racha se acota con SU techo medido (`TECHO_MEDIDO`, sobre lo que
 * mide el lector de la sesión entera): si su paso lo pasa, el mismo paso más
 * pequeño en su grano (el múltiplo que él usa en esa serie: 15’, 5’, 100 m…),
 * y si ni el más pequeño cabe, en el grano fino (el minuto entero, como el
 * rodaje largo de `progresar-texto.ts`). En DESCARGA no decide la serie, ni con
 * cero pasos desde la base salvo al punto medio del bloque nuevo: deciden las
 * reglas.
 *
 * Todos los números son PARÁMETROS de doctrina (`PARAMETROS_DE_TENDENCIA`): los
 * calibra él. La medición contra sus dos años está en el informe del 25-oct-2026
 * (engram `doctrina/progresion-por-tendencia`).
 */

import { tiempoDeLaEstructura } from "@/lib/library/tiempo-de-la-sesion";
import { metrosDelCambio } from "@/lib/workouts/bloques-en-su-notacion";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { escanearNumeros, escribirTiempo, leerSesion, normalizarTexto } from "@/lib/workouts/sesion-leida";
import type { Step } from "@/lib/workouts/structure";
import { PASO_DE_VOLUMEN } from "./siguiente-peldano";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                  */
/* -------------------------------------------------------------------------- */

/** Lo que puede crecer una sesión por semana de carga: por disciplina, distinto si es corta o larga. */
export interface TechoDeLaSesion {
  /** Desde qué medida es «larga» (s en bici y carrera, m en natación); null = no se distingue. */
  corte: number | null;
  /** Subida máxima (0,20 = +20 %) de una sesión corta (o de todas, sin corte). */
  corta: number;
  larga: number;
}

export interface ParametrosDeTendencia {
  /** Cuántos pasos seguidos tiene que haber subido los MISMOS números (del mismo tamaño o no) para repetir su paso (el menor). */
  rachaParaSubir: number;
  /** Cuántas semanas anteriores se miran como mucho. */
  maxAntecesores: number;
  /** Su techo por sesión (`TECHO_MEDIDO`). */
  techo: Readonly<Record<DisciplineCode, TechoDeLaSesion>>;
  /** Más allá de esta razón media entre sus números, dos textos del mismo molde NO son la misma sesión. */
  maxRatioDeEmparejar: number;
  /** A CERO pasos de su base (la primera semana de un bloque nuevo, o de ENTRADA): lo que puede crecer, «igual». */
  holguraSinPasos: number;
  /**
   * La primera semana de un bloque nuevo va a base + esto × (impacto − base) del bloque anterior:
   * sus horas (volumen-de-la-semana.ts) y cada sesión cuya serie llegue a su base (`alPuntoMedio`).
   */
  fraccionDelBloqueNuevo: number;
  /**
   * Tras una DESCARGA, las disciplinas cuya semana vuelve a la ESTRUCTURA de su bloque (las sesiones y los días
   * de su impacto, cada una a su punto medio): la descarga las recortó o las cambió por otras de recuperar. Las
   * demás (el nado) siguen desde la descarga, que ya trae las formas del bloque nuevo.
   */
  disciplinasDelBloque: readonly DisciplineCode[];
  /** La resolución (s) en la que se escribe el punto medio de un RODAJE de una pieza: sus rodajes van de 5’ en 5’. */
  resolucionDelRodajeS: number;
  /** Y la fina (s): el minuto entero, lo más corto de un rodaje y su redondeo cuando la resolución no cabe. */
  minutoS: number;
  /** Lo escrito «llena» su hueco si mide al menos lo que dura menos esto (±10 %): si no, va pegado a otra cosa. */
  huecoLleno: number;
  /** Un registro (`36'24"Z1`) desde esto (s) se limpia en la resolución del rodaje; más corto, en el minuto (`3'30"` → `4'`). */
  limpiarEnLaResolucionDesdeS: number;
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — su techo, MEDIDO el 25-oct-2026 (sustituye al +10 %
 * fijo, que sus propios pasos rebasan). En `corpus_sesiones` (lo planificado,
 * 2024-08-05 → 2026-10-12, sin los nados del atleta y con el plan de grupo
 * contado una vez): cada vez que él SUBE una sesión de una semana de carga a la
 * siguiente con el mismo molde y sin bajar ningún número, cuánto crece la
 * sesión entera según el lector. El techo es el P75 de esas subidas:
 *   bici    cortas (<130’) n=32  P50 +20 %  P75 +25 %
 *           largas (≥130’) n=24  P50 +8 %   P75 +20 %
 *   carrera cortas (<60’)  n=37  P50 +14 %  P75 +20 %
 *           largas (≥60’)  n=12  P50 +7 %   P75 +10 %
 *   nado    todas          n=15  P50 +11 %  P75 +17 % (cortas/largas, n=3/12: sin partir)
 * Los cortes son los del rodaje largo (`RODAJE_LARGO_DESDE_S`, progresar-texto.ts).
 * Las sesiones cortas suben más en proporción: el mismo +5’ es +14 % en 35’ y
 * +7 % en 70’.
 */
export const TECHO_MEDIDO: Readonly<Record<DisciplineCode, TechoDeLaSesion>> = Object.freeze({
  ciclismo: Object.freeze({ corte: 7800, corta: 0.25, larga: 0.2 }),
  carrera: Object.freeze({ corte: 3600, corta: 0.2, larga: 0.1 }),
  natacion: Object.freeze({ corte: null, corta: 0.17, larga: 0.17 }),
});

/**
 * ⚠️ PARÁMETROS DE DOCTRINA — propuesta del 25-oct-2026 (medida; ver la cabecera).
 * `holguraSinPasos` (4-nov-2026, doctrina #10 «bloque nuevo: no se sigue
 * subiendo»): a cero pasos de su base una sesión no crece;
 * cabe lo que su clasificación de pasos llama «igual» (±5 %,
 * `PASO_DE_VOLUMEN.igual`, siguiente-peldano.ts), para que otra forma pueda
 * cambiarla sin subirla.
 * `rachaParaSubir` (7-nov-2026, su decisión): dos subidas seguidas de los
 * mismos números son tendencia aunque no sean del mismo tamaño, y se repite el
 * paso menor (hasta entonces tenía que ser el MISMO paso; tras un salto suelto
 * solo lo repite el 36 % de las veces, y por eso una subida sola no decide).
 * `fraccionDelBloqueNuevo` (7-nov-2026, su decisión: «bloque nuevo → punto
 * medio»): 0,5, la mitad del camino entre la base del bloque anterior y su
 * impacto. Sustituye a «se arranca desde la base» cuando la base se conoce.
 * `disciplinasDelBloque` (ronda 4, 7-nov-2026; lo leído en sus semanas D→C del
 * banco y lo que pidieron los tres jueces ciegos): tras una descarga, bici y
 * carrera vuelven a las sesiones de su bloque (el largo, la calidad); sus nados,
 * en cambio, los sigue desde la descarga (en cinco de sus siete D→C los nados de
 * su primera carga son los de la descarga, o variantes suyas).
 * `resolucionDelRodajeS` (ronda 4): el punto medio de un rodaje se escribe en
 * múltiplos de 5’ (sus rodajes: 30’, 45’, 90’, 135’), nunca con los segundos de
 * un registro (`57'31"Z1`) ni a minuto suelto (`44'Z1`, el juez ciego del C30).
 */
export const PARAMETROS_DE_TENDENCIA: Readonly<ParametrosDeTendencia> = Object.freeze({
  rachaParaSubir: 2,
  maxAntecesores: 3,
  techo: TECHO_MEDIDO,
  maxRatioDeEmparejar: 1.4,
  holguraSinPasos: PASO_DE_VOLUMEN.igual,
  fraccionDelBloqueNuevo: 0.5,
  disciplinasDelBloque: Object.freeze(["ciclismo", "carrera"] as DisciplineCode[]),
  resolucionDelRodajeS: 300,
  minutoS: 60,
  huecoLleno: 0.1,
  limpiarEnLaResolucionDesdeS: 1800,
});

/**
 * Un valor de rodaje escrito como un REGISTRO (con sus segundos) en su grano: desde
 * `limpiarEnLaResolucionDesdeS`, la resolución del rodaje (5’); por debajo, el minuto. Hacia ARRIBA si sube o
 * se limpia (`36'24"` → `40'`, nunca a `35'`: limpiar no recorta), hacia abajo si baja. PURA.
 */
export function rodajeEnSuGrano(valorS: number, sentido: 1 | -1, p: ParametrosDeTendencia = PARAMETROS_DE_TENDENCIA): number {
  const g = valorS >= p.limpiarEnLaResolucionDesdeS ? p.resolucionDelRodajeS : p.minutoS;
  const v = sentido > 0 ? Math.ceil(valorS / g - 1e-9) * g : Math.floor(valorS / g + 1e-9) * g;
  return Math.max(p.minutoS, v);
}

/** Un ritmo (s/m) que se cree: entre `min` y `max`. */
export interface BandaDeRitmo {
  min: number;
  max: number;
}

/**
 * ⚠️ PARÁMETRO — PROPUESTA del 4-nov-2026, A CALIBRAR POR ÉL. Los ritmos (s/m,
 * con sus descansos) que se creen al sacarlos de lo que planificó en TP: carrera
 * de 2:30 a 10:00 el km, bici de 90 a 18 km/h, nado de 1:00 a 3:20 los 100 m.
 * Cuando el lector no mide una carrera o una bici entera (metros sin ritmo:
 * `2x(8x200Z6 …)`) y su paso mueve metros, su duración nueva sale del ritmo
 * que dice SU hueco (lo que no declara en segundos, entre sus metros), llevado
 * a esta banda si se sale (su duración de TP no cubre lo que escribe): así
 * sube y baja igual, y nunca sin cota. El ritmo de nado de la semana
 * (`ritmoDelNado`, volumen-de-la-semana.ts) solo cuenta los nados que caen en
 * ella. Y (ronda 4) el techo de una sesión que el lector no mide entera, con su
 * duración (`caeEnSuTecho`): sus metros de más, al ritmo más LENTO de su banda.
 */
export const RITMO_CREIBLE_S_POR_M: Readonly<Record<DisciplineCode, BandaDeRitmo>> = Object.freeze({
  carrera: Object.freeze({ min: 0.15, max: 0.6 }),
  ciclismo: Object.freeze({ min: 0.04, max: 0.2 }),
  natacion: Object.freeze({ min: 0.6, max: 2 }),
});

/**
 * El techo de una sesión que mide `medida` (s o m, la de `medidaDelTexto`).
 * Sin medida (`null`: el lector no la mide entera y no se sabe su duración),
 * el más estricto de su deporte: no se sabe si es corta o larga.
 */
export function techoDe(disciplina: DisciplineCode, medida: number | null, techo: ParametrosDeTendencia["techo"] = TECHO_MEDIDO): number {
  const t = techo[disciplina];
  if (medida == null) return Math.min(t.corta, t.larga);
  return t.corte != null && medida >= t.corte ? t.larga : t.corta;
}

/* -------------------------------------------------------------------------- */
/* El molde                                                                    */
/* -------------------------------------------------------------------------- */

type Escritura = "veces" | "tiempo" | "desnudo";

interface Numero {
  inicio: number;
  fin: number;
  texto: string;
  /** Veces, segundos (tiempo) o el número tal cual. */
  valor: number;
  escritura: Escritura;
}

export interface Molde {
  /** El texto normalizado con cada número cambiado por `#`. */
  clave: string;
  numeros: Numero[];
}

/** El molde de un texto: lo que queda igual cuando él solo mueve números. */
export function moldeDe(texto: string): Molde {
  const numeros: Numero[] = escanearNumeros(texto).map((c) => ({
    inicio: c.inicio,
    fin: c.fin,
    texto: c.texto,
    valor: c.valor,
    escritura: c.escritura,
  }));
  let clave = "";
  let i = 0;
  for (const n of numeros) {
    clave += texto.slice(i, n.inicio) + "#";
    i = n.fin;
  }
  clave += texto.slice(i);
  return { clave: normalizarTexto(clave), numeros };
}

/* -------------------------------------------------------------------------- */
/* Emparejar dos semanas                                                       */
/* -------------------------------------------------------------------------- */

/** Una sesión de texto de una semana, para emparejarla. */
export interface SesionDeTexto {
  id: string;
  disciplina: string;
  /** Día de la semana, 1 = lunes. */
  dia: number;
  /** El CUERPO (sin la cabecera del Libre). */
  texto: string;
}

/** Lo lejos que están dos textos del mismo molde: la media de |log(razón)| de sus números. */
function distanciaDeNumeros(a: Molde, b: Molde): number {
  if (a.numeros.length === 0) return 0;
  let s = 0;
  for (let k = 0; k < a.numeros.length; k++) s += Math.abs(Math.log(a.numeros[k]!.valor / b.numeros[k]!.valor));
  return s / a.numeros.length;
}

/**
 * Empareja cada sesión de `actual` con la MISMA de `anterior` (mismo molde y
 * disciplina; ver la cabecera), una con una, de la más parecida a la menos
 * (números y día; empate, el orden de llegada). Devuelve id actual → id anterior.
 */
export function emparejarSemanas(
  actual: readonly SesionDeTexto[],
  anterior: readonly SesionDeTexto[],
  p: Pick<ParametrosDeTendencia, "maxRatioDeEmparejar"> = PARAMETROS_DE_TENDENCIA,
): Map<string, string> {
  const maxDist = Math.log(p.maxRatioDeEmparejar);
  const moldes = new Map<string, Molde>();
  const molde = (s: SesionDeTexto) => {
    let m = moldes.get(s.id);
    if (!m) moldes.set(s.id, (m = moldeDe(s.texto)));
    return m;
  };
  const pares: Array<{ a: string; b: string; coste: number; orden: number }> = [];
  let orden = 0;
  for (const a of actual) {
    for (const b of anterior) {
      if (a.disciplina !== b.disciplina) continue;
      const ma = molde(a);
      const mb = molde(b);
      if (ma.clave !== mb.clave || ma.numeros.length !== mb.numeros.length) continue;
      if (ma.numeros.some((n) => !(n.valor > 0)) || mb.numeros.some((n) => !(n.valor > 0))) continue;
      const d = distanciaDeNumeros(ma, mb);
      if (d > maxDist + 1e-9) continue;
      pares.push({ a: a.id, b: b.id, coste: d + 0.05 * Math.abs(a.dia - b.dia), orden: orden++ });
    }
  }
  pares.sort((x, y) => x.coste - y.coste || x.orden - y.orden);
  const out = new Map<string, string>();
  const usados = new Set<string>();
  for (const x of pares) {
    if (out.has(x.a) || usados.has(x.b)) continue;
    out.set(x.a, x.b);
    usados.add(x.b);
  }
  return out;
}

/**
 * La SERIE de una sesión de la semana más reciente hacia atrás: sus textos,
 * del más antiguo al más reciente (el último es el suyo). `semanas` va de la
 * más reciente (la de la sesión) a la más antigua; se para en la primera
 * semana en la que no tiene pareja.
 */
export function serieDeLaSesion(
  id: string,
  semanas: readonly (readonly SesionDeTexto[])[],
  p: Pick<ParametrosDeTendencia, "maxRatioDeEmparejar" | "maxAntecesores"> = PARAMETROS_DE_TENDENCIA,
): string[] {
  const [primera] = semanas;
  const yo = primera?.find((s) => s.id === id);
  if (!yo) return [];
  const textos = [yo.texto];
  let actual = id;
  for (let k = 1; k < semanas.length && textos.length <= p.maxAntecesores; k++) {
    const pareja = emparejarSemanas(semanas[k - 1]!, semanas[k]!, p).get(actual);
    if (!pareja) break;
    const s = semanas[k]!.find((x) => x.id === pareja)!;
    textos.unshift(s.texto);
    actual = pareja;
  }
  return textos;
}

/* -------------------------------------------------------------------------- */
/* El paso siguiente                                                           */
/* -------------------------------------------------------------------------- */

/** Por qué el texto acaba como acaba, cuando decide su serie. */
export type MotivoDeTendencia =
  /** Sus dos últimos pasos subieron lo mismo (el mismo paso, o de distinto tamaño): repite el menor, dentro de su techo. */
  | "racha"
  /** La semana pasada lo dejó igual: se copia igual. */
  | "meseta"
  /** Primera semana de un bloque nuevo: al punto medio entre su base del bloque anterior y su impacto. */
  | "punto_medio";

export interface TextoPorTendencia {
  texto: string;
  cambia: boolean;
  motivo: MotivoDeTendencia;
  /** La duración destino (s), escalada con lo que mide el lector; la de origen si no cambia. */
  duracionS: number | null;
  distanciaM: number | null;
}

/** Los pasos de su serie: lo que movió cada número de una semana a la siguiente. */
function pasosDeLaSerie(moldes: readonly Molde[]): number[][] {
  const out: number[][] = [];
  for (let k = 1; k < moldes.length; k++) {
    out.push(moldes[k]!.numeros.map((n, i) => n.valor - moldes[k - 1]!.numeros[i]!.valor));
  }
  return out;
}

const iguales = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const esCero = (a: readonly number[]) => a.every((x) => x === 0);

/**
 * El paso que toca después de `pasos` (del más antiguo al último), o `null` si
 * su serie no decide: el último fue cero → cero (MESETA); sus `racha` últimos
 * pasos fueron el mismo → otra vez ese (RACHA); sus `racha` últimos pasos
 * SUBIERON los mismos números, aunque de distinto tamaño → el MENOR de cada
 * número (TENDENCIA, su decisión del 7-nov-2026: `4x17'`→`4x20'`→`4x22'` ⇒
 * +2'); si no, null. Una subida suelta, otro número o una bajada no deciden.
 */
export function pasoQueToca(pasos: readonly (readonly number[])[], racha: number): number[] | null {
  const n = pasos.length;
  if (n === 0) return null;
  const ultimo = pasos[n - 1]!;
  if (esCero(ultimo)) return [...ultimo];
  const k = Math.max(1, Math.floor(racha));
  if (n < k) return null;
  const ultimos = pasos.slice(n - k);
  if (ultimos.every((p) => iguales(p, ultimo))) return [...ultimo];
  // TENDENCIA: todos suben, y en los mismos números que el último.
  const subenLosMismos = ultimos.every((p) => p.length === ultimo.length && p.every((d, i) => (d === 0) === (ultimo[i] === 0) && d >= 0));
  return subenLosMismos ? ultimo.map((_, i) => Math.min(...ultimos.map((p) => p[i]!))) : null;
}

/** El grano de un número en su serie: el mayor que divide todos sus valores. */
function granoDe(escritura: Escritura, valores: readonly number[]): { grueso: number; fino: number } {
  const candidatos =
    escritura === "veces" ? [1] : escritura === "tiempo" ? [900, 300, 60, 15, 5, 1] : [100, 50, 25, 5, 1];
  const grueso = candidatos.find((g) => valores.every((v) => v % g === 0)) ?? 1;
  const i = candidatos.indexOf(grueso);
  const fino = escritura === "tiempo" && grueso > 60 ? 60 : (candidatos[i + 1] ?? grueso);
  return { grueso, fino };
}

function escribir(n: Numero, valor: number, texto: string): string | null {
  if (!(valor > 0) || !Number.isFinite(valor)) return null;
  if (n.escritura === "tiempo") return escribirTiempo(valor, n.texto, texto);
  return Number.isInteger(valor) ? String(valor) : null;
}

/** El texto con los valores nuevos en sus números (null si alguno no se escribe). */
function conValores(texto: string, molde: Molde, valores: readonly number[]): string | null {
  let out = "";
  let i = 0;
  for (let k = 0; k < molde.numeros.length; k++) {
    const n = molde.numeros[k]!;
    const nuevo = valores[k] === n.valor ? n.texto : escribir(n, valores[k]!, texto);
    if (nuevo == null) return null;
    out += texto.slice(i, n.inicio) + nuevo;
    i = n.fin;
  }
  return out + texto.slice(i);
}

/**
 * Lo que mide la sesión entera según el lector, o null si no la lee: los
 * METROS en natación (sus nados no llevan ritmo y el tiempo no se puede dar) y
 * los SEGUNDOS en bici y carrera. Para el techo solo cuenta la razón.
 */
export function medidaDelTexto(texto: string, disciplina: DisciplineCode): number | null {
  const p = parseWorkoutDescription(texto, disciplina);
  if (!p.structure || p.status === "unparsed") return null;
  if (disciplina === "natacion") {
    const m = summarizeWorkload(p.structure).total_distance_m;
    return m > 0 ? m : null;
  }
  const s = tiempoDeLaEstructura(p.structure, disciplina, null).segundos;
  return s != null && s > 0 ? s : null;
}

/** Lo que escribe una sesión, por PARTES: los segundos y los metros de TRABAJO, y los segundos de descanso. */
export interface MedidaPorPartes {
  /** Segundos de trabajo (sus piezas en tiempo, también las suaves). */
  s: number;
  /** Metros de trabajo. */
  m: number;
  /** Segundos de descanso (`r=`, `R=`, `/30"`): cuentan para lo que dura, no para lo que carga. */
  descanso: number;
}

/**
 * Lo que escribe una sesión que el lector lee, por partes (`MedidaPorPartes`),
 * aunque no la pueda medir ENTERA (`medidaDelTexto` null): una carrera en
 * metros sin ritmo (`2x(8x200Z6 r=30"Z1)R=5'Z1`), o que mezcla metros y
 * minutos (`20'Z1 … 2x 1000/1' Z6 800/1' Z6 …`). null si no se lee. PURA.
 */
export function medidaPorPartes(texto: string, disciplina: DisciplineCode): MedidaPorPartes | null {
  const p = parseWorkoutDescription(texto, disciplina);
  if (!p.structure || p.status === "unparsed") return null;
  const out: MedidaPorPartes = { s: 0, m: 0, descanso: 0 };
  const recorrer = (pasos: readonly Step[], k: number) => {
    for (const x of pasos) {
      if (x.type === "repeat") recorrer(x.children ?? [], k * Math.max(1, x.reps ?? 1));
      else if (x.type === "rest") out.descanso += (x.duration_s ?? 0) * k;
      else if (x.duration_s !== undefined) out.s += x.duration_s * k;
      else if (x.distance_m !== undefined) out.m += x.distance_m * k;
    }
  };
  recorrer(p.structure.steps ?? [], 1);
  return out.s > 0 || out.m > 0 ? out : null;
}

/**
 * Cuánto crece, COMO MUCHO, la CARGA de una sesión que el lector no mide
 * entera: la mayor de las razones de su trabajo (segundos con segundos, metros
 * con metros). Sea cual sea el ritmo, (s'+m'·r)/(s+m·r) nunca pasa de la
 * mayor de s'/s y m'/m: es la cota del paso por SU PROPIA razón (`2x(…)` →
 * `3x(…)` es ×1,5). El DESCANSO no carga y no cuenta (4-nov-2026: `8x400Z5`
 * → `8x400Z5 r=1'` era «crecer sin cota»). Un trabajo que no estaba y aparece
 * sí es crecer sin cota (Infinity). PURA.
 */
export function razonPorPartes(antes: Pick<MedidaPorPartes, "s" | "m">, despues: Pick<MedidaPorPartes, "s" | "m">): number {
  let r = 0;
  for (const k of ["s", "m"] as const) {
    if (antes[k] > 0) r = Math.max(r, despues[k] / antes[k]);
    else if (despues[k] > 0) return Number.POSITIVE_INFINITY;
  }
  return r;
}

/**
 * ¿`despues` cabe en su techo medido frente a `antes`? EL TECHO ES DE LA SESIÓN
 * FINAL (2-nov-2026): se mide lo que sale de componer todo (su serie, la
 * palanca, otra forma, el volumen de la semana) contra la sesión de ORIGEN,
 * con lo que mide el lector (`medidaDelTexto`), compuesto en `pasos` semanas de
 * carga (×(1 + techo)^pasos). Antes cada etapa miraba su trozo y se apilaban:
 * en el banco del 2-nov, 15 sesiones del motor pasaban su techo.
 * A CERO pasos (la primera semana de un bloque nuevo, 4-nov-2026) no crece:
 * cabe lo «igual» (`holguraSinPasos`).
 * Si el lector no la mide ENTERA (4-nov-2026; hasta entonces «cabía» siempre, y
 * `2x(8x200Z6 r=30"Z1)R=5’Z1` pasaba a 3x, +50 %): el paso se acota por SU
 * PROPIA razón (`razonPorPartes`) contra el techo de su deporte, el de su
 * tamaño si se sabe su `duracionS` y, si no, el más estricto. Si `antes` no se
 * lee no hay contra qué medir (cabe); si se lee `antes` y no `despues`, no se
 * puede asegurar (no cabe). PURA.
 */
export function caeEnSuTecho(
  antes: string,
  despues: string,
  disciplina: DisciplineCode,
  pasos = 1,
  techos: ParametrosDeTendencia["techo"] = TECHO_MEDIDO,
  duracionS: number | null = null,
  holguraSinPasos: number = PARAMETROS_DE_TENDENCIA.holguraSinPasos,
): boolean {
  const k = Math.max(0, Math.floor(Number.isFinite(pasos) ? pasos : 0));
  const tope = (techo: number) => (k === 0 ? 1 + holguraSinPasos : (1 + techo) ** k);
  const a = medidaDelTexto(antes, disciplina);
  // Un nado, con la MISMA lectura que lo que declara (`metrosDelCambio`, ronda 4c): sus metros más los de su notación.
  const enSuNotacion = disciplina === "natacion" && a != null ? metrosDelCambio(antes, despues) : null;
  if (enSuNotacion != null) return a! + enSuNotacion <= a! * tope(techoDe(disciplina, a, techos)) + 1e-6;
  const b = a != null ? medidaDelTexto(despues, disciplina) : null;
  if (a != null && b != null) return b <= a * tope(techoDe(disciplina, a, techos)) + 1e-6;
  // No la mide entera: por sus partes.
  const pa = medidaPorPartes(antes, disciplina);
  if (pa == null) return a == null;
  const pb = medidaPorPartes(despues, disciplina);
  if (pb == null) return false;
  const tamano = disciplina === "natacion" ? (a ?? (pa.m > 0 ? pa.m : null)) : duracionS != null && duracionS > 0 ? duracionS : null;
  const limite = tope(techoDe(disciplina, tamano, techos)) + 1e-6;
  if (razonPorPartes(pa, pb) <= limite) return true;
  // Con lo que dura la sesión entera (bici y carrera; ronda 4, el C3 del AJUSTE: `2x(8x200Z6 …)` en un hueco de 62’ no
  // podía pasar a `2x(9x200Z6 …)` porque lo escrito crecía +12,5 % aunque la sesión crezca un 4 %): lo que crece su
  // trabajo, sus metros al ritmo más LENTO que se cree (`RITMO_CREIBLE_S_POR_M`: la cota de arriba), sobre lo que dura.
  if (disciplina === "natacion" || tamano == null) return false;
  // (El descanso de más no cuenta: no carga, la decisión de la ronda 3; contarlo dejaba sin subir `3x(5x200Z6 r=30"Z1)`, el C2.)
  const crece = pb.s - pa.s + (pb.m - pa.m) * RITMO_CREIBLE_S_POR_M[disciplina].max;
  return pb.s >= pa.s && pb.m >= pa.m ? 1 + crece / tamano <= limite : false;
}

/**
 * ¿`despues` sube las VUELTAS de un bloque entero (`3x(…)` → `4x(…)`, el `Nx`
 * que envuelve la serie, `SesionLeida.vueltas`) más de lo que deja el techo de
 * su deporte, contando SU PROPIA razón (3→4 es +33 %)? (4-nov-2026, el juez
 * ciego: la serie Z5/Z6/Z7 de 3 a 4 vueltas cabía en el techo de la sesión
 * entera y era el mando más grande de la semana.) Entonces, una repetición
 * dentro (`unaRepeticionDentro`, progresar-texto.ts). PURA.
 */
export function subeLasVueltasDeMas(
  antes: string,
  despues: string,
  disciplina: DisciplineCode,
  duracionS: number | null = null,
  techos: ParametrosDeTendencia["techo"] = TECHO_MEDIDO,
): boolean {
  const a = leerSesion(antes.trim(), disciplina, { zonaDeCelda: null });
  const b = leerSesion(despues.trim(), disciplina, { zonaDeCelda: null });
  if (!a?.vueltas || !b?.vueltas || !(b.vueltas.valor > a.vueltas.valor)) return false;
  const tamano = disciplina === "natacion" ? medidaDelTexto(antes, disciplina) : duracionS ?? medidaDelTexto(antes, disciplina);
  return b.vueltas.valor / a.vueltas.valor - 1 > techoDe(disciplina, tamano, techos) + 1e-9;
}

/**
 * UN paso de su serie sobre `texto`, acotado por el techo: el paso entero si
 * cabe; si no, el mismo paso en proporción más pequeño (en su grano y, si ni
 * así, en el fino), el más grande que quepa. null = no cabe ninguno, o el texto
 * nuevo no se lee.
 */
function darUnPaso(
  texto: string,
  disciplina: DisciplineCode,
  paso: readonly number[],
  granos: readonly { grueso: number; fino: number }[],
  techos: ParametrosDeTendencia["techo"],
  duracionS: number | null,
): { texto: string; antes: number; despues: number } | null {
  const molde = moldeDe(texto);
  const antes = medidaDelTexto(texto, disciplina);
  if (antes == null) return null;
  const techo = techoDe(disciplina, antes, techos);
  const valores = molde.numeros.map((n) => n.valor);
  const probados = new Set<string>();
  for (const nivel of ["grueso", "fino"] as const) {
    for (let f = 100; f >= 5; f -= 5) {
      const nuevos = valores.map((v, i) => {
        const d = paso[i]!;
        if (d === 0) return v;
        const g = granos[i]![nivel];
        const mag = Math.max(g, Math.round((Math.abs(d) * f) / 100 / g) * g);
        return v + Math.sign(d) * Math.min(mag, Math.abs(d));
      });
      const clave = nuevos.join(",");
      if (probados.has(clave)) continue;
      probados.add(clave);
      if (nuevos.some((v) => !(v > 0))) continue;
      const nuevo = conValores(texto, molde, nuevos);
      if (nuevo == null || nuevo === texto) continue;
      const despues = medidaDelTexto(nuevo, disciplina);
      if (despues == null) continue;
      if (despues > antes * (1 + techo) + 1e-6) continue;
      if (despues < antes) continue; // una racha que acorta la sesión es de descarga, no de carga
      // Las vueltas de un bloque entero, solo si su propia razón cabe (si no, deciden las reglas: una repetición dentro).
      if (subeLasVueltasDeMas(texto, nuevo, disciplina, duracionS, techos)) continue;
      return { texto: nuevo, antes, despues };
    }
  }
  return null;
}

function escalarDistancia(distanciaM: number | null, factor: number): number | null {
  if (distanciaM == null || !(factor > 0)) return distanciaM;
  return Math.round((distanciaM * factor) / 10) * 10;
}

/**
 * El texto de la semana destino según SU serie (ver la cabecera). `serie` son
 * los cuerpos, del más antiguo al más reciente (el último es el de la semana
 * que se duplica: `serieDeLaSesion`). `pasos`, los de su política
 * (`pasosRelativosDesdeLaBase`). `null` = la serie no decide (sin semana
 * anterior, un salto suelto, descarga, cero pasos, una racha que solo baja, el
 * lector no la mide o el techo no deja): entonces deciden las reglas de
 * `progresar-texto.ts`.
 */
export function progresarPorTendencia(args: {
  serie: readonly string[];
  disciplina: DisciplineCode;
  pasos: number;
  descarga: boolean;
  duracionS?: number | null;
  distanciaM?: number | null;
  /**
   * La N+1 es la primera semana de un BLOQUE NUEVO tras una descarga (cero pasos) y su sesión llega a la
   * base del bloque anterior (`bloqueAnteriorDe`, duplicate-week.ts): sus textos en esa base y en su
   * impacto (el último de `serie`, sobre el que se escribe), y `desde`, el de la N si no es el impacto (la
   * descarga, que la recortó): el punto medio sale de la base y el impacto, nunca de ella.
   * `siempre`: devuelve el punto medio aunque sea el texto de `desde` (con `cambia` false), para quien
   * construye la semana desde el bloque. `rodaje`: es un RODAJE de una pieza de tiempo, y su punto medio
   * se escribe limpio, en su resolución (`resolucionDelRodajeS`: `44'` → `45'`, nunca `58'46"`).
   */
  bloqueNuevo?: { base: string; impacto: string; desde?: string; siempre?: boolean; rodaje?: boolean } | null;
  parametros?: Partial<ParametrosDeTendencia>;
}): TextoPorTendencia | null {
  const p: ParametrosDeTendencia = { ...PARAMETROS_DE_TENDENCIA, ...(args.parametros ?? {}) };
  const serie = args.serie.slice(-(p.maxAntecesores + 1));
  const pasos = Number.isFinite(args.pasos) ? Math.max(0, Math.floor(args.pasos)) : 0;
  if (args.descarga) return null;
  if (pasos === 0) return args.bloqueNuevo ? alPuntoMedio({ ...args, serie, bloqueNuevo: args.bloqueNuevo }, p) : null;
  if (serie.length < 2) return null;
  const moldes = serie.map(moldeDe);
  if (moldes.some((m) => m.clave !== moldes[0]!.clave || m.numeros.length !== moldes[0]!.numeros.length)) return null;

  const texto = serie[serie.length - 1]!;
  const duracionS = args.duracionS ?? null;
  const distanciaM = args.distanciaM ?? null;
  const historia = pasosDeLaSerie(moldes);
  const siguiente = pasoQueToca(historia, p.rachaParaSubir);
  if (!siguiente) return null;
  if (esCero(siguiente)) return { texto, cambia: false, motivo: "meseta", duracionS, distanciaM };
  // Un paso que solo baja es de descarga, no de carga: no se extrapola.
  if (!siguiente.some((d) => d > 0)) return null;

  const granos = moldes[0]!.numeros.map((n, i) => granoDe(n.escritura, moldes.map((m) => m.numeros[i]!.valor)));
  let actual = texto;
  for (let k = 0; k < pasos; k++) {
    const r = darUnPaso(actual, args.disciplina, siguiente, granos, p.techo, duracionS);
    if (!r) break;
    actual = r.texto;
  }
  if (actual === texto) return null;
  return { texto: actual, cambia: true, motivo: "racha", ...duracionTrasElCambio({ antes: texto, despues: actual, disciplina: args.disciplina, duracionS, distanciaM }) };
}

/**
 * BLOQUE NUEVO (su decisión del 7-nov-2026): cada número de la sesión va al
 * PUNTO MEDIO entre su valor en la BASE del bloque anterior y en su IMPACTO,
 * base + `fraccionDelBloqueNuevo` × (impacto − base), en el grano de su serie
 * (el empate, hacia la base), siempre entre los dos: lo que no se movió en el
 * bloque se queda igual, y lo que BAJÓ hacia el impacto (un bloque que acaba
 * por debajo de su base) vuelve hacia la base en la misma fracción. Se escribe sobre el último texto de `serie`: su sesión
 * del impacto (si la N es la descarga, no la descarga, que la recortó; su
 * respuesta del 7-nov-2026). null si su base no es la misma sesión (otro
 * molde), si no cambia nada sobre la N (`desde`), o si el lector no mide alguno
 * de los dos textos: entonces, como antes, deciden las reglas.
 */
function alPuntoMedio(
  args: {
    serie: readonly string[];
    disciplina: DisciplineCode;
    duracionS?: number | null;
    distanciaM?: number | null;
    bloqueNuevo: { base: string; impacto: string; desde?: string; siempre?: boolean; rodaje?: boolean };
  },
  p: ParametrosDeTendencia,
): TextoPorTendencia | null {
  const texto = args.serie[args.serie.length - 1];
  if (texto == null) return null;
  const molde = moldeDe(texto);
  const base = moldeDe(args.bloqueNuevo.base);
  const impacto = moldeDe(args.bloqueNuevo.impacto);
  const mismo = (m: Molde) => m.clave === molde.clave && m.numeros.length === molde.numeros.length;
  if (!mismo(base) || !mismo(impacto) || molde.numeros.length === 0) return null;
  const f = Math.min(1, Math.max(0, p.fraccionDelBloqueNuevo));
  const todos = [...args.serie.map(moldeDe), base, impacto];
  // Un rodaje de una pieza de tiempo, al menos en su resolución (sus registros traen segundos: `57'31"Z1`).
  const rodaje = args.bloqueNuevo.rodaje === true && molde.numeros.length === 1 && molde.numeros[0]!.escritura === "tiempo";
  const valores = molde.numeros.map((n, i) => {
    const b = base.numeros[i]!.valor;
    const im = impacto.numeros[i]!.valor;
    const suyo = granoDe(n.escritura, todos.map((m) => m.numeros[i]!.valor)).grueso;
    if (rodaje && suyo < p.resolucionDelRodajeS) {
      const x = b + f * (im - b);
      // En su resolución; el empate, hacia la base. Si no cabe entre las dos, en el minuto (sin segundos).
      const r = p.resolucionDelRodajeS;
      const abajo = Math.floor(x / r + 1e-9) * r;
      const arriba = Math.ceil(x / r - 1e-9) * r;
      const g = Math.abs(x - abajo - (arriba - x)) < 1e-9 ? (b < im ? abajo : arriba) : x - abajo < arriba - x ? abajo : arriba;
      const enGrano = g >= Math.min(b, im) - 1e-9 && g <= Math.max(b, im) + 1e-9 ? g : Math.round(x / p.minutoS) * p.minutoS;
      return Math.max(p.minutoS, enGrano);
    }
    if (im === b) return im;
    const g = suyo;
    const x = b + f * (im - b);
    const abajo = Math.floor(x / g + 1e-9) * g;
    const arriba = Math.ceil(x / g - 1e-9) * g;
    // En su grano; el empate, hacia la base.
    const haciaLaBase = b < im ? abajo : arriba;
    const v = Math.abs(x - abajo - (arriba - x)) < 1e-9 ? haciaLaBase : x - abajo < arriba - x ? abajo : arriba;
    return Math.min(Math.max(b, im), Math.max(Math.min(b, im), v));
  });
  const nuevo = conValores(texto, molde, valores);
  // Nada que cambiar sobre la N: deciden las reglas, como antes (desde la descarga, su sesión del impacto ya es un cambio).
  const desde = args.bloqueNuevo.desde ?? texto;
  if (nuevo == null || (nuevo === desde && args.bloqueNuevo.siempre !== true)) return null;
  const duracionS = args.duracionS ?? null;
  if (!seLee(texto, args.disciplina) || !seLee(nuevo, args.disciplina)) return null;
  return {
    texto: nuevo,
    cambia: nuevo !== desde,
    motivo: "punto_medio",
    ...duracionTrasElCambio({ antes: texto, despues: nuevo, disciplina: args.disciplina, duracionS, distanciaM: args.distanciaM ?? null }),
  };
}

/**
 * LA DURACIÓN Y LA DISTANCIA tras cambiar `antes` por `despues` (la sesión entera o una parte suya, y entonces
 * `entera` es la sesión entera de antes; el resto no se mueve): la ÚNICA cuenta, la de la racha, el punto medio,
 * la palanca, el volumen y los retoques, y con la MISMA lectura que el techo (`medidaDelTexto`: segundos en bici
 * y carrera, METROS en natación).
 *   · Natación: los metros de más sobre su distancia, y la duración a su ritmo. Una repetición de más de una
 *     pieza, en SU notación (`metrosDelCambio`, lib/workouts/bloques-en-su-notacion.ts); lo demás, el lector.
 *   · Bici y carrera: los segundos que añade lo escrito, sumados a lo que dura (el C18: `10x1'Z6/2'` →
 *     `12x1'Z6/2'` en un hueco de 120’ son +6’). Salvo si lo escrito no llena su hueco y dice «cada»
 *     (`18' tras cada bloque`, el C11: el lector no sabe cuántos bloques): entonces el hueco crece en su
 *     proporción, como antes de la ronda 4.
 *   · Lo que no mide entero (metros sin ritmo: `2x(8x200Z6 r=30"Z1)R=5'Z1`): por sus partes, lo que declara
 *     en segundos tal cual y los metros al ritmo de su hueco llevado a su banda creíble (`ritmoCreible`).
 * PURA.
 */
export function duracionTrasElCambio(args: {
  antes: string;
  despues: string;
  disciplina: DisciplineCode;
  duracionS: number | null;
  distanciaM: number | null;
  entera?: string;
  ritmoCreible?: Readonly<Record<DisciplineCode, BandaDeRitmo>>;
  parametros?: Partial<ParametrosDeTendencia>;
}): { duracionS: number | null; distanciaM: number | null } {
  const { antes, despues, disciplina, duracionS, distanciaM } = args;
  const p: ParametrosDeTendencia = { ...PARAMETROS_DE_TENDENCIA, ...(args.parametros ?? {}) };
  const igual = { duracionS, distanciaM };
  if (antes === despues) return igual;
  const a = medidaDelTexto(antes, disciplina);
  const b = medidaDelTexto(despues, disciplina);
  // Natación: una repetición de más de una pieza, en SU notación (`metrosDelCambio`, ronda 4c: el lector no mide bien sus
  // vueltas de una línea aunque crea medirlas enteras: C3, C4, C5, C6, C13, C15, C17, C18); lo demás, el lector.
  const enSuNotacion = disciplina === "natacion" ? metrosDelCambio(antes, despues) : null;
  if (enSuNotacion != null) {
    const base = distanciaM != null && distanciaM > 0 ? distanciaM : (medidaDelTexto(args.entera ?? antes, disciplina) ?? a);
    const dur = duracionS != null && base != null && base > 0 ? Math.round((duracionS * (base + enSuNotacion)) / base) : duracionS;
    return { duracionS: dur, distanciaM: distanciaM != null ? distanciaM + enSuNotacion : null };
  }
  if (a != null && b != null) {
    const delta = b - a;
    if (disciplina === "natacion") {
      const base = distanciaM != null && distanciaM > 0 ? distanciaM : medidaDelTexto(args.entera ?? antes, disciplina);
      const dur = duracionS != null && base != null && base > 0 ? Math.round((duracionS * (base + delta)) / base) : duracionS;
      return { duracionS: dur, distanciaM: distanciaM != null ? distanciaM + delta : null };
    }
    if (duracionS == null || !(duracionS > 0)) return igual;
    const toda = medidaDelTexto(args.entera ?? antes, disciplina) ?? a;
    const llena = toda >= duracionS * (1 - p.huecoLleno);
    const nueva = !llena && /\bcada\b/i.test(args.entera ?? antes) && toda > 0 ? Math.round((duracionS * (toda + delta)) / toda) : Math.round(duracionS + delta);
    if (!(nueva > 0)) return igual;
    return { duracionS: nueva, distanciaM: escalarDistancia(distanciaM, nueva / duracionS) };
  }
  // No lo mide entero: por sus partes (bici y carrera; un nado que no se mide en metros, igual).
  if (disciplina === "natacion" || duracionS == null || !(duracionS > 0)) return igual;
  const pa = medidaPorPartes(antes, disciplina);
  const pb = medidaPorPartes(despues, disciplina);
  const toda = args.entera ? medidaPorPartes(args.entera, disciplina) : pa;
  if (!pa || !pb || !toda) return igual;
  const ds = pb.s + pb.descanso - (pa.s + pa.descanso);
  const dm = pb.m - pa.m;
  let nueva = duracionS + ds;
  if (dm !== 0) {
    const declarados = toda.s + toda.descanso;
    const banda = (args.ritmoCreible ?? RITMO_CREIBLE_S_POR_M)[disciplina];
    const suyo = toda.m > 0 ? (duracionS - declarados) / toda.m : banda.min;
    nueva = duracionS + ds + dm * Math.min(banda.max, Math.max(banda.min, suyo));
  }
  nueva = Math.round(nueva);
  if (!Number.isFinite(nueva) || !(nueva > 0) || nueva === duracionS) return igual;
  return { duracionS: nueva, distanciaM: escalarDistancia(distanciaM, nueva / duracionS) };
}

/** ¿El lector lee la sesión, entera o por sus partes? (Lo que no lee no tiene duración que dar.) PURA. */
function seLee(texto: string, disciplina: DisciplineCode): boolean {
  return medidaDelTexto(texto, disciplina) != null || medidaPorPartes(texto, disciplina) != null;
}
