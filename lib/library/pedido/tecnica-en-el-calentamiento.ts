/**
 * tecnica-en-el-calentamiento.ts — LA TÉCNICA VA EN EL CALENTAMIENTO
 * (decisión del entrenador, 18-oct-2026, «muy importante»: «en natación la
 * técnica va casi siempre en el calentamiento, porque en la parte fuerte el
 * nadador no la va a hacer»). Puro: sin BD, sin LLM, sin `Math.random`.
 *
 * ── QUÉ HACE ───────────────────────────────────────────────────────────────
 * Con la técnica que rige en un pedido de natación (foco del grupo +
 * adaptaciones del atleta, `tecnica.ts`), el calentamiento del marco deja de
 * ser «1800 progresivo» y pasa a ser
 *
 *     1400 progresivo + 3x50 TEC PUÑOS + 3x50 PIES TABLA + 2x50 TEC TUBO
 *
 * una sola línea, en SU escritura (la que lee `parseWorkoutDescription`):
 * ejercicios del repertorio (`SWIM_DRILL_REPERTOIRE`, `technique-drills.ts`)
 * dirigidos a sus carencias, elegidos con `pickDrills` y una semilla (el día
 * del hueco y las carencias: mismo hueco, mismos ejercicios; otro día, otros),
 * y escritos con su vocabulario DERIVADO del glosario (`vocabularioDeNatacion`,
 * natacion.ts): el modo (`TEC`, `PIES`, `BR`), el ejercicio bautizado que
 * nombran (`PUÑOS`, `N1BZ`, `PM`), su respiración (`RESP C3`) y su material
 * (`TUBO`, `TABLA`, `ALETAS`, `PALAS`). Un ejercicio cuyo material obligatorio
 * su escritura no nombra (paracaídas, banda, pull-buoy) no entra
 * (`drillIsAvailable`), y uno cuya escritura el lector no lee entera, tampoco.
 * El NOMBRE de cada ejercicio va en la línea «Técnica en el calentamiento: …»
 * de la propuesta (`lineaDeLaTecnica`, tecnica.ts): dentro de la serie no se lee.
 *
 * ── LOS METROS: EL CALENTAMIENTO NO CRECE, SE REPARTE ───────────────────────
 * El calentamiento sigue midiendo lo de su doctrina (`calentamientoDeDoctrina`,
 * marco.ts: la banda absoluta, 1.300-2.100 m). La técnica se saca de él: el
 * progresivo baja lo que suben los ejercicios. Así `Marco.total`, el resto, «no
 * cabe», el prompt («la app pone N m de calentamiento») y la verificación no
 * cambian. El bloque mide `METROS_DE_TECNICA` (400 m) en repeticiones de
 * `REPETICION_DE_TECNICA_M` (50 m: múltiplo de 25 y de 50, vale para las dos
 * piscinas), y el progresivo nunca baja del piso del calentamiento
 * (`WARMUP_VOLUME_FLOOR_M`, 400 m, el que reexporta
 * `lib/ai/swim/session-validity.ts`); el techo (`WARMUP_VOLUME_SHARE_CEILING`)
 * no se toca porque el calentamiento mide lo mismo. Todo sale múltiplo de
 * 50 m.
 *
 * ── «CASI SIEMPRE» ─────────────────────────────────────────────────────────
 * Sin técnica guardada, sin carencias (ni una que se lea en su nota), fuera
 * del agua o si no cabe el bloque, el calentamiento queda como estaba. Un
 * marco que él editó manda siempre: esto solo cambia el CALCULADO.
 *
 * Quién lo llama: `pedir.ts` (`leerElPedido`: la técnica viaja en
 * `pedido.tecnica`, como la piscina, y la pantalla re-mide con el mismo
 * pedido) y `marco.ts` (`marcoDeLaSesion`: el bloque, en `Marco.tecnica`).
 */

import {
  SWIM_DRILL_REPERTOIRE,
  classifySwimCarencia,
  drillAliases,
  normalizeForMatch,
  pickDrills,
  type SwimCarenciaCode,
  type SwimDrill,
} from "@/lib/ai/swim/technique-drills";
import { WARMUP_VOLUME_FLOOR_M } from "@/lib/library/warmup-doctrine";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { SwimEquipment } from "@/lib/workouts/structure";
import { GLOSARIO, SWIM_VOCAB } from "@/lib/workouts/vocabulario-natacion";
import { vocabularioDeNatacion, type GrupoDeVocabulario } from "./natacion";
import type { TecnicaDelPedido } from "./tecnica";

/** ⚠️ PARÁMETRO — A CALIBRAR POR EL ENTRENADOR: los metros de técnica dentro del calentamiento. */
export const METROS_DE_TECNICA = 400;

/** ⚠️ PARÁMETRO — cada repetición de técnica: 50 m (múltiplo de 25 y de 50). */
export const REPETICION_DE_TECNICA_M = 50;

/** ⚠️ PARÁMETRO — cuántos ejercicios como mucho (y como poco, si hay de dónde). */
export const EJERCICIOS_MAXIMOS = 3;
export const EJERCICIOS_MINIMOS = 2;

/** Lo que viaja en el pedido (serializable: va y vuelve de la pantalla). */
export interface TecnicaEnElPedido {
  /** Las carencias a trabajar: el foco del grupo primero, luego las adaptaciones del atleta. */
  carencias: SwimCarenciaCode[];
  /** La semilla de la elección (el día del hueco, o el texto del pedido). */
  semilla: string;
}

/** Un ejercicio del bloque: el del repertorio, cómo se escribe y cuántas repeticiones. */
export interface EjercicioDelCalentamiento {
  id: string;
  nombre: string;
  /** En su escritura: `TEC PUÑOS`, `PIES TABLA`. */
  escritura: string;
  repeticiones: number;
}

/** El calentamiento con técnica. */
export interface CalentamientoConTecnica {
  /** Metros del progresivo (el calentamiento menos la técnica). */
  progresivo: number;
  /** Metros de la técnica. */
  metros: number;
  ejercicios: EjercicioDelCalentamiento[];
  /** La línea entera: «1400 progresivo + 4x50 TEC PUÑOS + 4x50 PIES TABLA». */
  texto: string;
  /** Las carencias a las que va dirigida. */
  carencias: SwimCarenciaCode[];
}

/**
 * Lo que viaja en el pedido con la técnica que rige: sus carencias (foco del
 * grupo + adaptaciones; si solo hay nota, las que se leen en ella con
 * `classifySwimCarencia`) y la semilla. `null` sin ninguna carencia. PURA.
 */
export function tecnicaParaElPedido(t: TecnicaDelPedido | null | undefined, semilla: string): TecnicaEnElPedido | null {
  if (!t) return null;
  const carencias: SwimCarenciaCode[] = [];
  const meter = (c: SwimCarenciaCode) => {
    if (!carencias.includes(c)) carencias.push(c);
  };
  for (const parte of [t.grupo?.tecnica, t.atleta?.tecnica]) {
    if (!parte) continue;
    const propias = parte.carencias.length > 0 ? parte.carencias : classifySwimCarencia(parte.nota).all;
    propias.forEach(meter);
  }
  return carencias.length > 0 ? { carencias, semilla } : null;
}

/* ========================================================================== */
/* La semilla: determinista, sin Math.random                                   */
/* ========================================================================== */

/** FNV-1a de 32 bits. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32: un generador con semilla (mismo texto, misma secuencia). */
export function generadorConSemilla(semilla: string): () => number {
  let a = hash(semilla);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ========================================================================== */
/* Su escritura de cada ejercicio (derivada del glosario)                      */
/* ========================================================================== */

type Entrada = GrupoDeVocabulario["entradas"][number];

/** ¿El lector lee entera una serie con esto dentro? */
function seLeeEntero(texto: string): boolean {
  return parseWorkoutDescription(texto, "natacion").status === "parsed";
}

/** La sigla con la que se escribe una entrada: la que ES la palabra, la que la empieza, o la más corta. */
function siglaDe(e: Entrada): string {
  const n = normalizeForMatch(e.etiqueta);
  return (
    e.siglas.find((s) => normalizeForMatch(s) === n) ??
    e.siglas.find((s) => n.startsWith(normalizeForMatch(s))) ??
    e.siglas[0]!
  );
}

interface Escritura {
  porSigla: Map<string, Entrada>;
  ejercicios: Entrada[];
  /** Material que su escritura nombra (el resto no se puede escribir: el ejercicio no entra). */
  material: SwimEquipment[];
  tecnica: string | null;
}

let memo: Escritura | null = null;

function escrituraDeNatacion(): Escritura {
  if (memo) return memo;
  const v = vocabularioDeNatacion();
  const porSigla = new Map<string, Entrada>();
  for (const g of v.grupos) for (const e of g.entradas) for (const s of e.siglas) porSigla.set(s, e);
  const material = [
    ...new Set(Object.entries(SWIM_VOCAB).flatMap(([s, x]) => (x.equipment && porSigla.has(s) ? [x.equipment] : []))),
  ];
  // La técnica no entra en los grupos del prompt; su sigla, la del glosario que el lector lee.
  const siglasDeTecnica = Object.entries(SWIM_VOCAB)
    .filter(([s, x]) => x.mode === "tecnica" && seLeeEntero(`8x50 ${s}`))
    .map(([s]) => s);
  const tecnica = siglasDeTecnica.find((s) => "tecnica".startsWith(normalizeForMatch(s))) ?? siglasDeTecnica[0] ?? null;
  // Los ejercicios que él ha bautizado (`PUÑOS`, `N1BZ`, `PM`…), los que el lector lee en una serie de técnica.
  const porEtiqueta = new Map<string, string[]>();
  for (const g of GLOSARIO) {
    if (g.clase !== "ejercicio" || !seLeeEntero(`8x50 ${tecnica ?? ""} ${g.sigla}`)) continue;
    porEtiqueta.set(g.etiqueta, [...(porEtiqueta.get(g.etiqueta) ?? []), g.sigla]);
  }
  const ejercicios = [...porEtiqueta.entries()].map(([etiqueta, siglas]) => ({ etiqueta, siglas }));
  memo = { porSigla, ejercicios, material, tecnica };
  return memo;
}

function entradaDe(e: Escritura, f: (x: (typeof SWIM_VOCAB)[string]) => boolean): Entrada | null {
  for (const [sigla, x] of Object.entries(SWIM_VOCAB)) if (f(x) && e.porSigla.has(sigla)) return e.porSigla.get(sigla)!;
  return null;
}

/** La marca de respiración que dice su nombre («bilateral cada 3» → `RESP C3`), si es de respiración. */
function marcaDeRespiracion(d: SwimDrill): string | null {
  if (!d.carencias.includes("respiracion")) return null;
  const nombre = normalizeForMatch(d.name);
  if (!/respiracion|cada/.test(nombre)) return null;
  const cifras = nombre.match(/\d+/g);
  return cifras ? `RESP ${cifras.map((c) => `C${c}`).join("-")}` : null;
}

/**
 * Cómo se escribe un ejercicio del repertorio en SU notación: el modo, el
 * ejercicio bautizado que lo nombra, su respiración y su material. `null` si
 * lleva un material que su escritura no nombra o si el lector no lo lee
 * entero dentro de una serie. PURA.
 */
export function escrituraDelEjercicio(d: SwimDrill): string | null {
  const e = escrituraDeNatacion();
  if (!d.equipmentOptional && d.equipment.some((x) => !e.material.includes(x))) return null;
  const partes: string[] = [];
  if (d.mode === "patada" || d.mode === "brazada") {
    const m = entradaDe(e, (x) => x.mode === d.mode);
    if (m) partes.push(siglaDe(m));
  } else if (e.tecnica) {
    partes.push(e.tecnica);
  }
  // El estilo, si no es crol (lo que nada si no dice nada).
  if (d.stroke && d.stroke !== "crol") {
    const s = entradaDe(e, (x) => x.stroke === d.stroke);
    if (s) partes.push(siglaDe(s));
  }
  const alias = drillAliases(d);
  const bautizado = e.ejercicios.find((x) => {
    const n = normalizeForMatch(x.etiqueta);
    const palabra = new RegExp(`(^|\\s)${n}(\\s|$)`);
    return n && alias.some((a) => a === n || palabra.test(a));
  });
  if (bautizado) partes.push(siglaDe(bautizado));
  const resp = marcaDeRespiracion(d);
  if (resp) partes.push(resp);
  for (const eq of d.equipment) {
    const m = entradaDe(e, (x) => x.equipment === eq);
    if (m && !partes.includes(siglaDe(m))) partes.push(siglaDe(m));
  }
  const escritura = partes.join(" ");
  return escritura && seLeeEntero(`4x${REPETICION_DE_TECNICA_M} ${escritura}`) ? escritura : null;
}

/* ========================================================================== */
/* El calentamiento con técnica                                                */
/* ========================================================================== */

/**
 * Los ejercicios del bloque: `pickDrills` con la semilla, solo los que su
 * escritura nombra y el lector lee, sin dos escritos igual. PURA.
 */
export function ejerciciosParaLasCarencias(
  carencias: readonly SwimCarenciaCode[],
  semilla: string,
  cuantos: number,
): Array<{ drill: SwimDrill; escritura: string }> {
  const e = escrituraDeNatacion();
  const elegidos = pickDrills(carencias, { count: 5, rng: generadorConSemilla(semilla), equipmentAvailable: e.material });
  // Si `pickDrills` se queda corto (todo de material que no se escribe), el resto del repertorio de esas carencias.
  const resto = SWIM_DRILL_REPERTOIRE.filter((d) => d.carencias.some((c) => carencias.includes(c)) && !elegidos.includes(d));
  const candidatos = [...elegidos, ...resto].flatMap((d) => {
    const escritura = escrituraDelEjercicio(d);
    return escritura ? [{ drill: d, escritura }] : [];
  });
  // Primero los que su escritura distingue (`TEC PUÑOS`, `PIES TABLA`); un `TEC` a secas, solo si no hay más.
  const concreto = (x: { escritura: string }) => x.escritura !== e.tecnica;
  const out: Array<{ drill: SwimDrill; escritura: string }> = [];
  for (const x of [...candidatos.filter(concreto), ...candidatos.filter((c) => !concreto(c))]) {
    if (out.length >= cuantos) break;
    if (!out.some((y) => y.escritura === x.escritura)) out.push(x);
  }
  // En el orden de la elección (la carencia dominante delante).
  return out.sort((a, b) => candidatos.indexOf(a) - candidatos.indexOf(b));
}

/**
 * El calentamiento de `calentamiento` metros con la técnica dentro: el
 * progresivo + el bloque. `null` (el calentamiento de siempre) sin técnica o
 * si no cabe el bloque sin bajar el progresivo del piso. PURA.
 */
export function calentamientoConTecnica(args: {
  calentamiento: number;
  tecnica: TecnicaEnElPedido | null | undefined;
  piscina?: 25 | 50 | null;
}): CalentamientoConTecnica | null {
  const t = args.tecnica;
  if (!t || t.carencias.length === 0) return null;
  const largo = args.piscina ?? 25;
  // La repetición, múltiplo del largo de su piscina (50 lo es de 25 y de 50).
  const rep = Math.ceil(REPETICION_DE_TECNICA_M / largo) * largo;
  const cabe = Math.floor(Math.max(0, args.calentamiento - WARMUP_VOLUME_FLOOR_M) / rep) * rep;
  const metros = Math.min(Math.floor(METROS_DE_TECNICA / rep) * rep, cabe);
  const reps = metros / rep;
  if (reps < EJERCICIOS_MINIMOS) return null;
  const cuantos = Math.min(EJERCICIOS_MAXIMOS, Math.max(EJERCICIOS_MINIMOS, t.carencias.length), Math.floor(reps / 2));
  const elegidos = ejerciciosParaLasCarencias(t.carencias, `${t.semilla}|${t.carencias.join(",")}`, cuantos);
  if (elegidos.length === 0) return null;
  // Las repeticiones, repartidas: las de más primero (la carencia dominante manda).
  const base = Math.floor(reps / elegidos.length);
  const sobran = reps - base * elegidos.length;
  const ejercicios: EjercicioDelCalentamiento[] = elegidos.map((x, i) => ({
    id: x.drill.id,
    nombre: x.drill.name,
    escritura: x.escritura,
    repeticiones: base + (i < sobran ? 1 : 0),
  }));
  const progresivo = args.calentamiento - metros;
  const texto = [`${progresivo} progresivo`, ...ejercicios.map((x) => `${x.repeticiones}x${rep} ${x.escritura}`)].join(" + ");
  return { progresivo, metros, ejercicios, texto, carencias: [...t.carencias] };
}
