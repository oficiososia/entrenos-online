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
 * cambian. El progresivo nunca baja del piso del calentamiento
 * (`WARMUP_VOLUME_FLOOR_M`, 400 m, el que reexporta
 * `lib/ai/swim/session-validity.ts`); el techo (`WARMUP_VOLUME_SHARE_CEILING`)
 * no se toca porque el calentamiento mide lo mismo. Todo sale múltiplo de
 * 50 m (y por tanto de 25 y de 50: vale para las dos piscinas).
 *
 * ── EL BLOQUE VARÍA (decisión del entrenador, 19-oct-2026) ──────────────────
 * Hasta el 18-oct el bloque era FIJO (400 m en 4x50, 2-3 ejercicios). Dijo:
 * «hay que ir variando, la idea es generar calentamientos dinámicos». Se separa
 * lo innegociable de lo que varía.
 *   INNEGOCIABLE: va DETRÁS del progresivo; ejercicios del repertorio dirigidos
 *   a sus carencias; el calentamiento NO crece (se reparte); múltiplos válidos
 *   para piscina de 25 y de 50; determinista con la semilla (mismo hueco →
 *   mismo bloque; otro día → otro; sin `Math.random`).
 *   VARÍA, dentro de una BANDA con parámetros con nombre (doctrina
 *   configurable, no constantes mágicas; la banda es PROPUESTA nuestra y la
 *   calibra él):
 *     · el TOTAL: `BANDA_DE_METROS_DE_TECNICA` (200-500 m, de 50 en 50);
 *     · la REPETICIÓN: `REPETICIONES_DE_TECNICA_M` (25 o 50 m; en piscina de
 *       50 m solo 50: una repetición no parte la piscina);
 *     · el nº de EJERCICIOS: `BANDA_DE_EJERCICIOS` (1-3, y nunca menos que sus
 *       carencias, hasta el tope: cada carencia lleva su ejercicio);
 *     · las repeticiones de CADA ejercicio, distintas entre sí (con un tope,
 *       `REPETICIONES_MAXIMAS_POR_EJERCICIO`, para que 400 m no sean 16x25 de
 *       lo mismo).
 *   Se tira de TRES flujos de semilla independientes (el bloque, los ejercicios
 *   y el reparto) para que cambiar uno no mueva a los demás.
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

/**
 * ⚠️ PARÁMETRO — A CALIBRAR POR EL ENTRENADOR (propuesta del 19-oct-2026): la
 * banda de metros del bloque de técnica. El total sale de aquí, de `paso` en
 * `paso`, y nunca de más de lo que cabe sin bajar el progresivo del piso.
 */
export const BANDA_DE_METROS_DE_TECNICA = { min: 200, max: 500, paso: 50 } as const;

/**
 * ⚠️ PARÁMETRO — largos de repetición permitidos (m). En una piscina de 50 m
 * solo valen los múltiplos de 50 (`repeticionesPosibles`).
 */
export const REPETICIONES_DE_TECNICA_M: readonly number[] = [25, 50];

/** ⚠️ PARÁMETRO — cuántos ejercicios distintos por bloque (1-3; nunca menos que sus carencias, hasta el tope). */
export const BANDA_DE_EJERCICIOS = { min: 1, max: 3 } as const;

/** ⚠️ PARÁMETRO — tope de repeticiones de un mismo ejercicio (400 m no son 16x25 de lo mismo). */
export const REPETICIONES_MAXIMAS_POR_EJERCICIO = 8;

/** Los largos de repetición posibles en esa piscina: los de la banda que son múltiplo de su largo. */
export function repeticionesPosibles(piscina: 25 | 50): number[] {
  const validas = REPETICIONES_DE_TECNICA_M.filter((r) => r % piscina === 0);
  return validas.length > 0 ? [...validas] : [Math.ceil(Math.min(...REPETICIONES_DE_TECNICA_M) / piscina) * piscina];
}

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
  /** Largo de cada repetición del bloque (m). */
  repeticionM: number;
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
  const alias = drillAliases(d);
  // El más largo gana: «punto muerto doble» (`PMD`) contiene «punto muerto» (`PM`).
  const bautizado = e.ejercicios
    .filter((x) => {
      const n = normalizeForMatch(x.etiqueta);
      const palabra = new RegExp(`(^|\\s)${n}(\\s|$)`);
      return n && alias.some((a) => a === n || palabra.test(a));
    })
    .sort((a, b) => b.etiqueta.length - a.etiqueta.length)[0];
  const partes: string[] = [];
  if (d.mode === "patada" || d.mode === "brazada") {
    const m = entradaDe(e, (x) => x.mode === d.mode);
    if (m) partes.push(siglaDe(m));
  } else if (e.tecnica && !(d.mode === "nado" && bautizado)) {
    // Un ejercicio que se NADA y tiene nombre propio (`VML`) se escribe sin `TEC`, como en su corpus.
    partes.push(e.tecnica);
  }
  // El estilo, si no es crol (lo que nada si no dice nada).
  if (d.stroke && d.stroke !== "crol") {
    const s = entradaDe(e, (x) => x.stroke === d.stroke);
    if (s) partes.push(siglaDe(s));
  }
  if (bautizado) partes.push(siglaDe(bautizado));
  const resp = marcaDeRespiracion(d);
  if (resp) partes.push(resp);
  for (const eq of d.equipment) {
    const m = entradaDe(e, (x) => x.equipment === eq);
    if (m && !partes.includes(siglaDe(m))) partes.push(siglaDe(m));
  }
  const escritura = partes.join(" ");
  return escritura && seLeeEntero(`4x50 ${escritura}`) ? escritura : null;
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
  const semilla = `${t.semilla}|${t.carencias.join(",")}`;
  const dado = generadorConSemilla(`${semilla}|bloque`);
  const { min, max, paso } = BANDA_DE_METROS_DE_TECNICA;
  // Lo que cabe sin bajar el progresivo del piso, en pasos de la banda (todos múltiplos de 25 y de 50).
  const cabe = Math.floor(Math.max(0, args.calentamiento - WARMUP_VOLUME_FLOOR_M) / paso) * paso;
  const techo = Math.min(max, cabe);
  // El total dentro de la banda; si ni el mínimo cabe, lo que quepa (como siempre: con dos pasos al menos).
  const totales: number[] = [];
  for (let m = min; m <= techo; m += paso) totales.push(m);
  if (totales.length === 0 && cabe >= 2 * paso) totales.push(cabe);
  if (totales.length === 0) return null;
  const metros = totales[Math.floor(dado() * totales.length)]!;
  // La repetición: 25 o 50 (en 50 m, solo 50) y que parta el total en un nº entero.
  const reps = repeticionesPosibles(largo).filter((r) => metros % r === 0);
  const rep = reps[Math.floor(dado() * reps.length)] ?? paso;
  const repeticiones = metros / rep;
  // Cuántos ejercicios: 1-3, uno por carencia como mínimo, y los que hagan falta para no pasar del tope por ejercicio.
  const minimo = Math.max(
    BANDA_DE_EJERCICIOS.min,
    Math.min(t.carencias.length, BANDA_DE_EJERCICIOS.max),
    Math.ceil(repeticiones / REPETICIONES_MAXIMAS_POR_EJERCICIO),
  );
  const maximo = Math.max(minimo, Math.min(BANDA_DE_EJERCICIOS.max, repeticiones));
  const cuantos = Math.min(maximo, minimo + Math.floor(dado() * (maximo - minimo + 1)));
  const elegidos = ejerciciosParaLasCarencias(t.carencias, semilla, cuantos);
  if (elegidos.length === 0) return null;
  // Las repeticiones de cada ejercicio: un reparto parejo (los que sobran, a ejercicios elegidos con semilla) y
  // luego un traspaso de una repetición con semilla, para que no salgan siempre iguales. Dentro del tope.
  const reparte = generadorConSemilla(`${semilla}|reparto`);
  const reparto = elegidos.map(() => Math.min(REPETICIONES_MAXIMAS_POR_EJERCICIO, Math.floor(repeticiones / elegidos.length)));
  for (let sobran = repeticiones - reparto.reduce((a, b) => a + b, 0); sobran > 0; sobran -= 1) {
    const libres = reparto.flatMap((n, i) => (n < REPETICIONES_MAXIMAS_POR_EJERCICIO ? [i] : []));
    if (libres.length === 0) break;
    reparto[libres[Math.floor(reparte() * libres.length)]!]! += 1;
  }
  const desde = reparto.flatMap((n, i) => (n >= 2 ? [i] : []));
  const hacia = reparto.flatMap((n, i) => (n < REPETICIONES_MAXIMAS_POR_EJERCICIO ? [i] : []));
  if (reparte() < 0.5 && desde.length > 0 && hacia.length > 0) {
    const d = desde[Math.floor(reparte() * desde.length)]!;
    const h = hacia.filter((i) => i !== d)[Math.floor(reparte() * Math.max(1, hacia.filter((i) => i !== d).length))];
    if (h !== undefined) {
      reparto[d]! -= 1;
      reparto[h]! += 1;
    }
  }
  const ejercicios: EjercicioDelCalentamiento[] = elegidos.map((x, i) => ({
    id: x.drill.id,
    nombre: x.drill.name,
    escritura: x.escritura,
    repeticiones: reparto[i]!,
  }));
  // Si el tope dejó repeticiones sin colocar (menos ejercicios de los pedidos), el bloque mide lo que colocó.
  const metrosReales = reparto.reduce((a, b) => a + b, 0) * rep;
  const progresivo = args.calentamiento - metrosReales;
  const texto = [`${progresivo} progresivo`, ...ejercicios.map((x) => `${x.repeticiones}x${rep} ${x.escritura}`)].join(" + ");
  return { progresivo, metros: metrosReales, repeticionM: rep, ejercicios, texto, carencias: [...t.carencias] };
}
