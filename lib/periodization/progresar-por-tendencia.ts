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
 *   · RACHA: sus dos últimos pasos fueron el MISMO (misma palanca, mismo
 *     tamaño) → se repite ese paso. Medido: lo repite el 54 %; tras un salto
 *     suelto solo el 36 %, y por eso un salto suelto NO decide.
 * Lo demás (un salto suelto, una forma nueva, sin semana anterior) lo deciden
 * las reglas de `progresar-texto.ts`.
 * El paso de la racha se acota con SU techo medido (`TECHO_MEDIDO`, sobre lo que
 * mide el lector de la sesión entera): si su paso lo pasa, el mismo paso más
 * pequeño en su grano (el múltiplo que él usa en esa serie: 15’, 5’, 100 m…),
 * y si ni el más pequeño cabe, en el grano fino (el minuto entero, como el
 * rodaje largo de `progresar-texto.ts`). En DESCARGA, o con cero pasos desde
 * la base, no decide la serie: deciden las reglas.
 *
 * Todos los números son PARÁMETROS de doctrina (`PARAMETROS_DE_TENDENCIA`): los
 * calibra él. La medición contra sus dos años está en el informe del 25-oct-2026
 * (engram `doctrina/progresion-por-tendencia`).
 */

import { tiempoDeLaEstructura } from "@/lib/library/tiempo-de-la-sesion";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { escanearNumeros, escribirTiempo, normalizarTexto } from "@/lib/workouts/sesion-leida";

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
  /** Cuántas veces seguidas tiene que haber dado el MISMO paso para repetirlo. */
  rachaParaSubir: number;
  /** Cuántas semanas anteriores se miran como mucho. */
  maxAntecesores: number;
  /** Su techo por sesión (`TECHO_MEDIDO`). */
  techo: Readonly<Record<DisciplineCode, TechoDeLaSesion>>;
  /** Más allá de esta razón media entre sus números, dos textos del mismo molde NO son la misma sesión. */
  maxRatioDeEmparejar: number;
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

/** ⚠️ PARÁMETROS DE DOCTRINA — propuesta del 25-oct-2026 (medida; ver la cabecera). */
export const PARAMETROS_DE_TENDENCIA: Readonly<ParametrosDeTendencia> = Object.freeze({
  rachaParaSubir: 2,
  maxAntecesores: 3,
  techo: TECHO_MEDIDO,
  maxRatioDeEmparejar: 1.4,
});

/** El techo de una sesión que mide `medida` (s o m, la de `medidaDelTexto`). */
export function techoDe(disciplina: DisciplineCode, medida: number, techo: ParametrosDeTendencia["techo"] = TECHO_MEDIDO): number {
  const t = techo[disciplina];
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
  /** Sus dos últimos pasos fueron el mismo: lo repite, dentro de su techo. */
  | "racha"
  /** La semana pasada lo dejó igual: se copia igual. */
  | "meseta";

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
 * su serie no decide: el último fue cero → cero (MESETA); el último se repite
 * `racha` veces seguidas → otra vez el último (RACHA); si no, null.
 */
export function pasoQueToca(pasos: readonly (readonly number[])[], racha: number): number[] | null {
  const n = pasos.length;
  if (n === 0) return null;
  const ultimo = pasos[n - 1]!;
  if (esCero(ultimo)) return [...ultimo];
  let seguidos = 1;
  while (seguidos < n && iguales(pasos[n - 1 - seguidos]!, ultimo)) seguidos++;
  return seguidos >= racha ? [...ultimo] : null;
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

/**
 * ¿`despues` cabe en su techo medido frente a `antes`? EL TECHO ES DE LA SESIÓN
 * FINAL (2-nov-2026): se mide lo que sale de componer todo (su serie, la
 * palanca, otra forma, el volumen de la semana) contra la sesión de ORIGEN,
 * con lo que mide el lector (`medidaDelTexto`), compuesto en `pasos` semanas de
 * carga (×(1 + techo)^pasos). Antes cada etapa miraba su trozo y se apilaban:
 * en el banco del 2-nov, 15 sesiones del motor pasaban su techo. Si el lector
 * no mide `antes` no hay contra qué medir (cabe); si mide `antes` y no
 * `despues`, no se puede asegurar (no cabe). PURA.
 */
export function caeEnSuTecho(
  antes: string,
  despues: string,
  disciplina: DisciplineCode,
  pasos = 1,
  techos: ParametrosDeTendencia["techo"] = TECHO_MEDIDO,
): boolean {
  const a = medidaDelTexto(antes, disciplina);
  if (a == null) return true;
  const b = medidaDelTexto(despues, disciplina);
  if (b == null) return false;
  const k = Math.max(1, Math.floor(pasos));
  return b <= a * (1 + techoDe(disciplina, a, techos)) ** k + 1e-6;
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
  parametros?: Partial<ParametrosDeTendencia>;
}): TextoPorTendencia | null {
  const p: ParametrosDeTendencia = { ...PARAMETROS_DE_TENDENCIA, ...(args.parametros ?? {}) };
  const serie = args.serie.slice(-(p.maxAntecesores + 1));
  const pasos = Number.isFinite(args.pasos) ? Math.max(0, Math.floor(args.pasos)) : 0;
  if (args.descarga || pasos === 0) return null;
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
  let factor = 1;
  for (let k = 0; k < pasos; k++) {
    const r = darUnPaso(actual, args.disciplina, siguiente, granos, p.techo);
    if (!r) break;
    actual = r.texto;
    factor *= r.despues / r.antes;
  }
  if (actual === texto) return null;
  return {
    texto: actual,
    cambia: true,
    motivo: "racha",
    duracionS: duracionS != null ? Math.round(duracionS * factor) : null,
    distanciaM: escalarDistancia(distanciaM, factor),
  };
}
