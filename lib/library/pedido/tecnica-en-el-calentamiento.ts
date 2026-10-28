/**
 * tecnica-en-el-calentamiento.ts — LA TÉCNICA VA EN EL CALENTAMIENTO
 * (decisión del entrenador, 18-oct-2026, «muy importante»: «en natación la
 * técnica va casi siempre en el calentamiento, porque en la parte fuerte el
 * nadador no la va a hacer»). Puro: sin BD, sin LLM, sin `Math.random`.
 *
 * ── QUÉ HACE ───────────────────────────────────────────────────────────────
 * Con la técnica que rige en un pedido de natación (foco del grupo +
 * adaptaciones del atleta, `tecnica.ts`), el calentamiento del marco deja de
 * ser «1800 progresivo» y pasa a ser, en este ORDEN (19-oct, abajo):
 *
 *     1000 Z1 + 4x100 25 TEC PUÑOS-75 Z1 + 3x50 PIES TABLA + 4x50 PROG 1-4
 *     (suave)   (técnica: embebida y suelta)                 (activación)
 *
 * una sola línea, en SU escritura (la que lee `parseWorkoutDescription`):
 * ejercicios del repertorio (`SWIM_DRILL_REPERTOIRE`, `technique-drills.ts`)
 * dirigidos a sus carencias, elegidos con `pickDrills` y una semilla, y
 * escritos con su vocabulario DERIVADO del glosario (`vocabularioDeNatacion`,
 * natacion.ts): el modo (`TEC`, `PIES`, `BR`), el ejercicio bautizado que
 * nombran (`PUÑOS`, `N1BZ`, `PM`), su respiración (`RESP C3`) y su material
 * (`TUBO`, `TABLA`, `ALETAS`, `PALAS`). Un ejercicio cuyo material obligatorio
 * su escritura no nombra (paracaídas, banda, pull-buoy) no entra
 * (`drillIsAvailable`), y uno cuya escritura el lector no lee entera, tampoco.
 * El NOMBRE de cada ejercicio va en la línea «Técnica en el calentamiento: …»
 * de la propuesta (`lineaDeLaTecnica`, tecnica.ts).
 *
 * ── LOS METROS: EL CALENTAMIENTO NO CRECE, SE REPARTE ───────────────────────
 * El calentamiento sigue midiendo lo de su doctrina (`calentamientoDeDoctrina`,
 * marco.ts: la banda absoluta, 1.300-2.100 m). La técnica y la activación se
 * sacan del suave. Así `Marco.total`, el resto, «no cabe», el prompt («la app
 * pone N m de calentamiento») y la verificación no cambian. Lo que no es
 * técnica (suave + activación) nunca baja del piso del calentamiento
 * (`WARMUP_VOLUME_FLOOR_M`, 400 m). Todo sale múltiplo de 50 m (vale para las
 * dos piscinas) y ninguna repetición parte la piscina de 50.
 *
 * ── DECISIONES DEL ENTRENADOR DEL 19-OCT-2026 (tras los dos informes:
 *    docs/investigacion/tecnica-en-el-calentamiento-medida.md —su histórico— y
 *    …-evidencia.md —la literatura—) ──────────────────────────────────────────
 * 1. ORDEN: suave → técnica → activación corta, que cierra justo antes de la
 *    serie (su histórico: «la técnica va primero o intercalada y el `prog`
 *    corto cierra»; ninguna sesión suya con un progresivo largo delante). Hasta
 *    hoy era «progresivo → técnica»: retirado. La activación es SU escritura
 *    literal (`4x50 PROG 1-4`, 23-dic-2025): `ACTIVACION_FINAL`.
 * 2. FORMA: «mezcla de las dos». Cada ejercicio va EMBEBIDO en una repetición
 *    con nado completo detrás (`4x100 25 TEC PUÑOS-75 Z1`, como su
 *    `4x150 50Z1-25 DESC-50Z1-25ESP`) o como serie SUELTA (`3x50 TEC PUÑOS`).
 *    La elige la semilla, con `PESO_DE_LA_FORMA_EMBEBIDA` (la literatura: el
 *    ejercicio seguido de nado completo transfiere mejor; Brackley 2020, 17 de
 *    20 entrenadores de élite). El ejercicio va DELANTE del nado («25 X-75 Z1»),
 *    y delante el lector lo lee igual que suelto (`seLeeIgualEmbebido`); hasta
 *    el 28-oct-2026 detrás («75 Z1-25 TEC PUÑOS») lo perdía, ya no
 *    (`colaDelDesglose` en el lector). Un ejercicio que embebido no se lee
 *    igual va suelto. Embebido solo con 2 repeticiones o más.
 * 3. VOLUMEN «SEGÚN FASE»: la banda de metros del bloque depende de la fase
 *    del mesociclo (`BANDA_DE_METROS_POR_FASE`, `faseDeLaTecnica`): más en
 *    base, menos en específico, mínimo en puesta a punto. Sin fase (sin plan,
 *    o no se pudo leer): la banda media (`FASE_SIN_DATO`). La fase llega en
 *    `pedido.tecnica.fase` (la lee la acción del bloque del hueco,
 *    `bloque-del-hueco-queries.ts`).
 * 4. VARIACIÓN «LAS DOS»: por defecto (`MODO_DE_VARIACION_POR_DEFECTO`,
 *    «foco_fijo») el FOCO se mantiene `SEMANAS_CON_EL_MISMO_FOCO` semanas por
 *    tipo de sesión (la zona de la principal): los `EJERCICIOS_DEL_FOCO`
 *    ejercicios de esas carencias salen de una semilla de la VENTANA (bloque +
 *    semana del bloque, o la semana del año sin bloque) y del tipo, y ROTAN
 *    entre sesiones (el día elige cuáles y cuántos). Así lo hace él (su
 *    histórico: la familia de calentamiento dura 3-6 semanas) y lo respalda la
 *    literatura (foco fijo varias semanas rotando 2-3 drills). La alternativa,
 *    «cada_sesion», es lo de hasta hoy: todo de la semilla del día. Hoy sin
 *    pantalla: el parámetro, o `pedido.tecnica.modo`.
 *
 * ── LOS PARÁMETROS (doctrina configurable, a calibrar por él) ───────────────
 * Las bandas por fase son PROPUESTA nuestra entre las dos fuentes:
 *   · su HISTÓRICO (19 sesiones de calidad con ejercicios con nombre): 100-500 m
 *     de ejercicio, mediana 150 m, p75 300 m; el máximo, 500 m (12-ene-2025);
 *   · la LITERATURA (práctica, no eficacia: McGowan 2016, 46 entrenadores de
 *     élite, 200-600 m; Brackley 2020, 200-800 m), y «más en base, mantenimiento
 *     en la puesta a punto» es OPINIÓN, sin estudio que lo mida.
 * Los metros de la banda son los del BLOQUE (lo que se saca del calentamiento):
 * en la forma embebida incluyen el nado completo que sigue al ejercicio, así
 * que el ejercicio en sí es una parte (25 de cada 50 o de cada 100).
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
import type { PlanPhase } from "@/lib/periodization/discipline-volume";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { SwimEquipment } from "@/lib/workouts/structure";
import { GLOSARIO, SWIM_VOCAB } from "@/lib/workouts/vocabulario-natacion";
import { vocabularioDeNatacion, type GrupoDeVocabulario } from "./natacion";
import type { TecnicaDelPedido } from "./tecnica";

/* ========================================================================== */
/* Parámetros                                                                  */
/* ========================================================================== */

/** Las tres fases que distinguen la banda de técnica. */
export type FaseDeLaTecnica = "base" | "especifico" | "puesta_a_punto";

/**
 * ⚠️ PARÁMETRO — A CALIBRAR POR EL ENTRENADOR (propuesta del 19-oct-2026): los
 * metros del BLOQUE de técnica según la fase del mesociclo, de
 * `PASO_DE_METROS_DE_TECNICA` en `PASO_DE_METROS_DE_TECNICA`.
 *   · base 300-600: el techo es el de la literatura (McGowan 200-600) y el que
 *     él dijo («hasta ~500-600»); el suelo, su p75 (300);
 *   · específico 200-400: el centro de las dos fuentes (su p75 300 y su máximo
 *     reciente 400 en 25/26);
 *   · puesta a punto 100-200: su mediana (100-150) — «mínimo».
 */
export const BANDA_DE_METROS_POR_FASE: Readonly<Record<FaseDeLaTecnica, { min: number; max: number }>> = {
  base: { min: 300, max: 600 },
  especifico: { min: 200, max: 400 },
  puesta_a_punto: { min: 100, max: 200 },
};

/** ⚠️ PARÁMETRO — sin fase (sin plan, o no se pudo leer): la banda media. */
export const FASE_SIN_DATO: FaseDeLaTecnica = "especifico";

/**
 * ⚠️ PARÁMETRO — el paso de la banda y del reparto entre ejercicios, por
 * piscina: 50 m en la de 25; 100 m en la de 50, para que cada ejercicio pueda
 * ir embebido en repeticiones de 100 («50 X-50 Z1») sin partir la piscina.
 */
export const PASO_DE_METROS_DE_TECNICA: Readonly<Record<25 | 50, number>> = { 25: 50, 50: 100 };

/**
 * La fase de la técnica de la fase del plan (`PlanPhase`, la de
 * `planPhaseFromTrainingPhaseCode`): base, mantenimiento y transición →
 * base; específico → específico; pico y descarga (taper) → puesta a punto.
 * `null` sin fase. PURA.
 */
export function faseDeLaTecnica(fase: PlanPhase | null | undefined): FaseDeLaTecnica | null {
  switch (fase) {
    case "base":
    case "maintenance":
    case "transition":
      return "base";
    case "build":
      return "especifico";
    case "peak":
    case "taper":
      return "puesta_a_punto";
    default:
      return null;
  }
}

/** La banda de metros que rige: la de la fase, o la media sin fase. */
export function bandaDeMetros(fase: FaseDeLaTecnica | null | undefined): { min: number; max: number } {
  return BANDA_DE_METROS_POR_FASE[fase ?? FASE_SIN_DATO];
}

/**
 * ⚠️ PARÁMETRO — la probabilidad (con semilla) de que un ejercicio vaya
 * EMBEBIDO con nado completo detrás en vez de en serie suelta. Pesa más que la
 * suelta: su histórico (casi siempre embebida) y la literatura (transfiere
 * mejor). 0 = siempre suelta; 1 = siempre embebida (si se lee igual).
 */
export const PESO_DE_LA_FORMA_EMBEBIDA = 0.65;

/**
 * ⚠️ PARÁMETRO — las repeticiones EMBEBIDAS por piscina: el ejercicio va
 * delante (`ejercicio` m) y el nado completo detrás (`nado` m, en Z1). En 25:
 * «25 X-25 Z1» (la literatura: 25 + 25) y «25 X-75 Z1» (su `75Z1-25DESC`); en
 * 50 el ejercicio ocupa el largo entero («50 X-50 Z1»).
 */
export const FORMAS_EMBEBIDAS: Readonly<Record<25 | 50, ReadonlyArray<{ ejercicio: number; nado: number }>>> = {
  25: [
    { ejercicio: 25, nado: 25 },
    { ejercicio: 25, nado: 75 },
  ],
  50: [{ ejercicio: 50, nado: 50 }],
};

/**
 * ⚠️ PARÁMETRO — largos de repetición de la serie SUELTA (m). En una piscina
 * de 50 m solo valen los múltiplos de 50 (`repeticionesSueltas`).
 */
export const REPETICIONES_SUELTAS_M: readonly number[] = [25, 50];

/** ⚠️ PARÁMETRO — cuántos ejercicios distintos por bloque (1-3; nunca menos que sus carencias, hasta el tope). */
export const BANDA_DE_EJERCICIOS = { min: 1, max: 3 } as const;

/** ⚠️ PARÁMETRO — tope de repeticiones de un mismo ejercicio (400 m no son 16x25 de lo mismo). */
export const REPETICIONES_MAXIMAS_POR_EJERCICIO = 8;

/** ⚠️ PARÁMETRO — tope de metros de un mismo ejercicio (con 600 m de base, al menos dos ejercicios). */
export const METROS_MAXIMOS_POR_EJERCICIO = 400;

/**
 * ⚠️ PARÁMETRO — metros mínimos de un ejercicio mientras el bloque dé para
 * ello, por piscina: dos repeticiones de su forma embebida más corta (en 25,
 * 2x50 = 100 m, lo de su histórico: 4-6 de 25 de cada ejercicio; en 50, 2x100).
 * Un bloque muy corto con varias carencias (puesta a punto) baja de aquí antes
 * que dejar una carencia sin ejercicio.
 */
export const METROS_MINIMOS_POR_EJERCICIO: Readonly<Record<25 | 50, number>> = { 25: 100, 50: 200 };

/**
 * ⚠️ PARÁMETRO — la activación corta que CIERRA el calentamiento, justo antes
 * de la serie: SU escritura literal (`4x50 PROG 1-4`, 23-dic-2025, repetida el
 * 30-dic y el 8-ene). 4x50 vale en las dos piscinas.
 */
export const ACTIVACION_FINAL = { repeticiones: 4, largoM: 50, marca: "PROG 1-4" } as const;

/** ⚠️ PARÁMETRO — la zona del suave con el que abre (y la del nado completo de la forma embebida). */
export const ZONA_DEL_SUAVE = "Z1";

/** Cómo varía el bloque entre sesiones. */
export type ModoDeVariacion = "foco_fijo" | "cada_sesion";

/** ⚠️ PARÁMETRO — el modo por defecto (19-oct: «las dos», y por defecto el foco fijo). */
export const MODO_DE_VARIACION_POR_DEFECTO: ModoDeVariacion = "foco_fijo";

/** ⚠️ PARÁMETRO — semanas que se mantiene el foco (su histórico: 3-6). */
export const SEMANAS_CON_EL_MISMO_FOCO = 4;

/** ⚠️ PARÁMETRO — cuántos ejercicios del foco rotan entre sesiones (la literatura: 2-3). */
export const EJERCICIOS_DEL_FOCO = 3;

/** Los largos de la serie suelta en esa piscina: los de la lista que son múltiplo de su largo. */
export function repeticionesSueltas(piscina: 25 | 50): number[] {
  const validas = REPETICIONES_SUELTAS_M.filter((r) => r % piscina === 0);
  return validas.length > 0 ? [...validas] : [piscina];
}

/* ========================================================================== */
/* Lo que viaja en el pedido                                                   */
/* ========================================================================== */

/** Lo que viaja en el pedido (serializable: va y vuelve de la pantalla). */
export interface TecnicaEnElPedido {
  /** Las carencias a trabajar: el foco del grupo primero, luego las adaptaciones del atleta. */
  carencias: SwimCarenciaCode[];
  /** La semilla de la SESIÓN (el día del hueco, o el texto del pedido). */
  semilla: string;
  /** La fase del mesociclo del hueco (la banda de metros); ausente o `null` = la banda media. */
  fase?: FaseDeLaTecnica | null;
  /** La VENTANA del foco (bloque + tramo de semanas): la semilla de los ejercicios que rotan. */
  ventana?: string | null;
  /** El modo de variación, si no es el de por defecto. */
  modo?: ModoDeVariacion | null;
}

/** El bloque del plan en el que cae el hueco (lo lee `bloque-del-hueco-queries.ts`). */
export interface BloqueDeLaTecnica {
  fase: PlanPhase | null;
  /** El mesociclo (`mesocycles.id`). */
  bloqueId: string | null;
  /** Semana del bloque, 1-based. */
  semana: number | null;
}

/** Días desde el lunes 5-ene-1970 de una fecha YYYY-MM-DD; `null` si no lo es. */
function diaDe(fecha: string | null | undefined): number | null {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  const t = Date.parse(`${fecha}T00:00:00Z`);
  return Number.isFinite(t) ? Math.floor((t - Date.UTC(1970, 0, 5)) / 86_400_000) : null;
}

/**
 * La VENTANA del foco: con bloque, el bloque y el tramo de
 * `SEMANAS_CON_EL_MISMO_FOCO` semanas en él (semanas 1-4, 5-8…); sin bloque,
 * el tramo de semanas del año de la fecha; sin nada, `null`. PURA.
 */
export function ventanaDelFoco(bloque: BloqueDeLaTecnica | null | undefined, fecha: string | null | undefined): string | null {
  if (bloque?.bloqueId && bloque.semana != null && bloque.semana >= 1) {
    return `${bloque.bloqueId}:${Math.floor((bloque.semana - 1) / SEMANAS_CON_EL_MISMO_FOCO)}`;
  }
  const dia = diaDe(fecha);
  return dia == null ? null : `s${Math.floor(Math.floor(dia / 7) / SEMANAS_CON_EL_MISMO_FOCO)}`;
}

/**
 * Lo que viaja en el pedido con la técnica que rige: sus carencias (foco del
 * grupo + adaptaciones; si solo hay nota, las que se leen en ella con
 * `classifySwimCarencia`), la semilla de la sesión, la fase del bloque y la
 * ventana del foco. `null` sin ninguna carencia. PURA.
 */
export function tecnicaParaElPedido(
  t: TecnicaDelPedido | null | undefined,
  semilla: string,
  bloque?: BloqueDeLaTecnica | null,
  fecha?: string | null,
): TecnicaEnElPedido | null {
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
  if (carencias.length === 0) return null;
  const fase = faseDeLaTecnica(bloque?.fase ?? null);
  const ventana = ventanaDelFoco(bloque, fecha ?? null);
  return { carencias, semilla, ...(fase ? { fase } : {}), ...(ventana ? { ventana } : {}) };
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

type Elegido = { drill: SwimDrill; escritura: string };

/**
 * Los ejercicios del bloque: `pickDrills` con la semilla, solo los que su
 * escritura nombra y el lector lee, sin dos escritos igual. PURA.
 */
export function ejerciciosParaLasCarencias(carencias: readonly SwimCarenciaCode[], semilla: string, cuantos: number): Elegido[] {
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
  const out: Elegido[] = [];
  for (const x of [...candidatos.filter(concreto), ...candidatos.filter((c) => !concreto(c))]) {
    if (out.length >= cuantos) break;
    if (!out.some((y) => y.escritura === x.escritura)) out.push(x);
  }
  // En el orden de la elección (la carencia dominante delante).
  return out.sort((a, b) => candidatos.indexOf(a) - candidatos.indexOf(b));
}

/**
 * Los ejercicios de ESTA sesión. «cada_sesion»: de la semilla del día. «foco_fijo»:
 * los `EJERCICIOS_DEL_FOCO` del foco salen de la semilla de la VENTANA (fijos
 * durante esas semanas) y el día elige `cuantos` de ellos, rotando (el día del
 * hueco desplaza el orden: una sesión semanal del mismo tipo avanza uno), sin
 * dejar ninguna carencia sin su ejercicio mientras quepa. PURA.
 */
export function ejerciciosDeLaSesion(args: {
  carencias: readonly SwimCarenciaCode[];
  cuantos: number;
  modo: ModoDeVariacion;
  semillaDeLaSesion: string;
  semillaDelFoco: string;
  /** El día del hueco (YYYY-MM-DD), para rotar; sin él, la semilla de la sesión. */
  dia?: string | null;
}): Elegido[] {
  if (args.modo === "cada_sesion") return ejerciciosParaLasCarencias(args.carencias, args.semillaDeLaSesion, args.cuantos);
  const foco = ejerciciosParaLasCarencias(args.carencias, args.semillaDelFoco, Math.max(EJERCICIOS_DEL_FOCO, args.cuantos));
  if (foco.length <= args.cuantos) return foco;
  const giro = (((diaDe(args.dia) ?? hash(args.semillaDeLaSesion)) % foco.length) + foco.length) % foco.length;
  const orden = [...foco.slice(giro), ...foco.slice(0, giro)];
  const out: Elegido[] = [];
  for (const c of args.carencias) {
    if (out.length >= args.cuantos) break;
    const x = orden.find((y) => !out.includes(y) && y.drill.carencias.includes(c));
    if (x) out.push(x);
  }
  for (const x of orden) {
    if (out.length >= args.cuantos) break;
    if (!out.includes(x)) out.push(x);
  }
  return orden.filter((x) => out.includes(x));
}

/** Las partes de una repetición leída, sin la distancia (lo que «reconoce» el lector). */
function sinDistancia(paso: unknown): Record<string, unknown> | null {
  if (!paso || typeof paso !== "object") return null;
  const resto: Record<string, unknown> = { ...(paso as Record<string, unknown>) };
  delete resto.distance_m;
  return resto;
}

const memoEmbebido = new Map<string, boolean>();

/**
 * ¿El lector lee el ejercicio EMBEBIDO («2x100 25 TEC PUÑOS-75 Z1») igual que
 * suelto («4x50 TEC PUÑOS»): el mismo modo, ejercicio, estilo y material, y
 * detrás el nado completo en su zona? Si no, ese ejercicio va suelto.
 */
export function seLeeIgualEmbebido(escritura: string, forma: { ejercicio: number; nado: number }): boolean {
  const clave = `${escritura}|${forma.ejercicio}|${forma.nado}`;
  const ya = memoEmbebido.get(clave);
  if (ya != null) return ya;
  const suelto = parseWorkoutDescription(`4x50 ${escritura}`, "natacion");
  const embebido = parseWorkoutDescription(`2x${forma.ejercicio + forma.nado} ${forma.ejercicio} ${escritura}-${forma.nado} ${ZONA_DEL_SUAVE}`, "natacion");
  const hijos = (r: typeof suelto) => {
    const p = r.status === "parsed" ? r.structure?.steps?.[0] : null;
    return p && p.type === "repeat" ? p.children : null;
  };
  const s = hijos(suelto);
  const e = hijos(embebido);
  const igual =
    !!s &&
    !!e &&
    s.length === 1 &&
    e.length === 2 &&
    JSON.stringify(sinDistancia(s[0])) === JSON.stringify(sinDistancia(e[0])) &&
    (e[0] as { distance_m?: number }).distance_m === forma.ejercicio &&
    (e[1] as { distance_m?: number }).distance_m === forma.nado &&
    (e[1] as { target?: { zone?: string } }).target?.zone === ZONA_DEL_SUAVE;
  memoEmbebido.set(clave, igual);
  return igual;
}

/** Un ejercicio del bloque: el del repertorio, cómo se escribe, en qué forma y cuánto. */
export interface EjercicioDelCalentamiento {
  id: string;
  nombre: string;
  /** En su escritura: `TEC PUÑOS`, `PIES TABLA`. */
  escritura: string;
  /** Embebido con nado completo detrás («4x100 25 TEC PUÑOS-75 Z1») o suelto («3x50 TEC PUÑOS»). */
  forma: "embebida" | "suelta";
  repeticiones: number;
  /** Largo de cada repetición (m). */
  largoM: number;
  /** Metros de ejercicio en cada repetición (en la suelta, la repetición entera). */
  ejercicioM: number;
  /** Metros de la serie (repeticiones × largo). */
  metros: number;
  /** La serie en su escritura. */
  texto: string;
}

/** El calentamiento con técnica: suave → técnica → activación. */
export interface CalentamientoConTecnica {
  /** Metros del suave con el que abre. */
  suave: number;
  /** Metros del bloque de técnica (la suma de sus series). */
  metros: number;
  /** Metros de la activación que cierra (`ACTIVACION_FINAL`). */
  activacion: number;
  ejercicios: EjercicioDelCalentamiento[];
  /** La línea entera: «1000 Z1 + 4x100 25 TEC PUÑOS-75 Z1 + 3x50 PIES TABLA + 4x50 PROG 1-4». */
  texto: string;
  /** Las carencias a las que va dirigida. */
  carencias: SwimCarenciaCode[];
  /** La fase que dio la banda (`null` = sin fase: la banda media). */
  fase: FaseDeLaTecnica | null;
  modo: ModoDeVariacion;
}

/** Un elemento de `xs` con el dado. */
function uno<T>(xs: readonly T[], dado: () => number): T | undefined {
  return xs.length > 0 ? xs[Math.floor(dado() * xs.length)] : undefined;
}

/**
 * La serie de un ejercicio de `metros` metros: embebida si la semilla de la
 * forma lo pide y se lee igual (con 2 repeticiones o más); si no, suelta.
 * Dentro del tope de repeticiones. PURA.
 */
function serieDelEjercicio(
  x: Elegido,
  metros: number,
  piscina: 25 | 50,
  dadoDeLaForma: () => number,
  dadoDeLaRepeticion: () => number,
): Omit<EjercicioDelCalentamiento, "id" | "nombre" | "escritura"> {
  const cabeEn = (largo: number) => metros % largo === 0 && metros / largo <= REPETICIONES_MAXIMAS_POR_EJERCICIO;
  if (dadoDeLaForma() < PESO_DE_LA_FORMA_EMBEBIDA) {
    const formas = FORMAS_EMBEBIDAS[piscina].filter((f) => {
      const largo = f.ejercicio + f.nado;
      return cabeEn(largo) && metros / largo >= 2 && seLeeIgualEmbebido(x.escritura, f);
    });
    const f = uno(formas, dadoDeLaRepeticion);
    if (f) {
      const largoM = f.ejercicio + f.nado;
      const repeticiones = metros / largoM;
      return {
        forma: "embebida",
        repeticiones,
        largoM,
        ejercicioM: f.ejercicio,
        metros,
        texto: `${repeticiones}x${largoM} ${f.ejercicio} ${x.escritura}-${f.nado} ${ZONA_DEL_SUAVE}`,
      };
    }
  }
  const largos = repeticionesSueltas(piscina).filter(cabeEn);
  const conDos = largos.filter((r) => metros / r >= 2);
  const largoM = uno(conDos.length > 0 ? conDos : largos, dadoDeLaRepeticion) ?? piscina;
  const repeticiones = Math.max(1, Math.round(metros / largoM));
  return { forma: "suelta", repeticiones, largoM, ejercicioM: largoM, metros: repeticiones * largoM, texto: `${repeticiones}x${largoM} ${x.escritura}` };
}

/**
 * El calentamiento de `calentamiento` metros con la técnica dentro, en su
 * orden: suave → técnica → activación. `null` (el calentamiento de siempre)
 * sin técnica o si no cabe el bloque sin bajar lo que no es técnica del piso.
 * `zona` es el TIPO de sesión (la zona de la principal): con el foco fijo,
 * cada tipo tiene el suyo. PURA.
 */
export function calentamientoConTecnica(args: {
  calentamiento: number;
  tecnica: TecnicaEnElPedido | null | undefined;
  piscina?: 25 | 50 | null;
  zona?: string | null;
  modo?: ModoDeVariacion | null;
}): CalentamientoConTecnica | null {
  const t = args.tecnica;
  if (!t || t.carencias.length === 0) return null;
  const largo = args.piscina ?? 25;
  const modo = args.modo ?? t.modo ?? MODO_DE_VARIACION_POR_DEFECTO;
  const fase = t.fase ?? null;
  const tipo = args.zona ?? "";
  const deLaSesion = `${t.semilla}|${t.carencias.join(",")}|${tipo}`;
  const delFoco = `${t.ventana ?? "-"}|${t.carencias.join(",")}|${tipo}`;
  const dado = generadorConSemilla(`${deLaSesion}|bloque`);
  const activacion = ACTIVACION_FINAL.repeticiones * ACTIVACION_FINAL.largoM;
  const paso = PASO_DE_METROS_DE_TECNICA[largo];
  const { min, max } = bandaDeMetros(fase);
  // Lo que cabe sin bajar el suave + la activación del piso, en pasos de la banda (múltiplos de la piscina).
  const cabe = Math.floor(Math.max(0, args.calentamiento - Math.max(WARMUP_VOLUME_FLOOR_M, activacion + paso)) / paso) * paso;
  const techo = Math.min(max, cabe);
  // El total dentro de la banda; si ni el mínimo cabe, lo que quepa (si llega al mínimo de un ejercicio).
  const totales: number[] = [];
  for (let m = Math.ceil(min / paso) * paso; m <= techo; m += paso) totales.push(m);
  if (totales.length === 0 && cabe >= Math.max(paso, METROS_MINIMOS_POR_EJERCICIO[25])) totales.push(cabe);
  if (totales.length === 0) return null;
  const metros = uno(totales, dado)!;
  // En pasos: cuántos ejercicios (1-3, uno por carencia como mínimo, los que hagan falta para el tope por
  // ejercicio y, si se puede, no tantos que alguno baje de `METROS_MINIMOS_POR_EJERCICIO`).
  const pasos = metros / paso;
  const topePasos = Math.floor(METROS_MAXIMOS_POR_EJERCICIO / paso);
  const minimo = Math.min(
    pasos,
    Math.max(BANDA_DE_EJERCICIOS.min, Math.min(t.carencias.length, BANDA_DE_EJERCICIOS.max), Math.ceil(pasos / topePasos)),
  );
  const pasosMinimos = Math.max(1, Math.floor(METROS_MINIMOS_POR_EJERCICIO[largo] / paso));
  const maximo = Math.max(minimo, Math.min(BANDA_DE_EJERCICIOS.max, Math.floor(pasos / pasosMinimos)));
  const cuantos = Math.min(maximo, minimo + Math.floor(dado() * (maximo - minimo + 1)));
  const elegidos = ejerciciosDeLaSesion({
    carencias: t.carencias,
    cuantos,
    modo,
    semillaDeLaSesion: deLaSesion,
    semillaDelFoco: delFoco,
    dia: t.semilla,
  });
  if (elegidos.length === 0) return null;
  // Los pasos de cada ejercicio: un reparto parejo (los que sobran, a ejercicios elegidos con semilla) y luego
  // un traspaso de un paso con semilla, para que no salgan siempre iguales. Dentro del tope.
  const reparte = generadorConSemilla(`${deLaSesion}|reparto`);
  const reparto = elegidos.map(() => Math.min(topePasos, Math.floor(pasos / elegidos.length)));
  for (let sobran = pasos - reparto.reduce((a, b) => a + b, 0); sobran > 0; sobran -= 1) {
    const libres = reparto.flatMap((n, i) => (n < topePasos ? [i] : []));
    if (libres.length === 0) break;
    reparto[uno(libres, reparte)!]! += 1;
  }
  const desde = reparto.flatMap((n, i) => (n > pasosMinimos ? [i] : []));
  if (reparte() < 0.5 && desde.length > 0) {
    const d = uno(desde, reparte)!;
    const h = uno(
      reparto.flatMap((n, i) => (i !== d && n < topePasos ? [i] : [])),
      reparte,
    );
    if (h !== undefined) {
      reparto[d]! -= 1;
      reparto[h]! += 1;
    }
  }
  // La forma, de la semilla del día en los dos modos («unas veces embebido, otras suelto»): con la del foco, un
  // ejercicio la conservaría semanas y un foco de tres sueltos (0,35³) duraría toda la ventana.
  const dadoDeLaRepeticion = generadorConSemilla(`${deLaSesion}|repeticion`);
  const ejercicios: EjercicioDelCalentamiento[] = elegidos
    .map((x, i) => ({ x, m: reparto[i]! * paso }))
    .filter(({ m }) => m > 0)
    .map(({ x, m }) => ({
      id: x.drill.id,
      nombre: x.drill.name,
      escritura: x.escritura,
      ...serieDelEjercicio(x, m, largo, generadorConSemilla(`${deLaSesion}|forma|${x.drill.id}`), dadoDeLaRepeticion),
    }));
  // Si el tope dejó pasos sin colocar (menos ejercicios de los pedidos), el bloque mide lo que colocó.
  const metrosReales = ejercicios.reduce((a, e) => a + e.metros, 0);
  const suave = args.calentamiento - metrosReales - activacion;
  const texto = [
    `${suave} ${ZONA_DEL_SUAVE}`,
    ...ejercicios.map((e) => e.texto),
    `${ACTIVACION_FINAL.repeticiones}x${ACTIVACION_FINAL.largoM} ${ACTIVACION_FINAL.marca}`,
  ].join(" + ");
  return { suave, metros: metrosReales, activacion, ejercicios, texto, carencias: [...t.carencias], fase, modo };
}
