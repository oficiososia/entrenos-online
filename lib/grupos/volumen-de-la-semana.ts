/**
 * volumen-de-la-semana.ts — «PROGRESAR» MIRA LA SEMANA ENTERA, no solo cada
 * hueco (25-oct-2026, encargo: «volumen de la semana como objetivo»). Puro:
 * sin BD.
 *
 * ── EL OBJETIVO NO SE INVENTA ───────────────────────────────────────────────
 * Sale del núcleo de periodización: las HORAS DEL MAPA de temporada del grupo
 * (`mapaDelBorrador`, la misma composición que el mapa y la tabla del equipo:
 * las horas del grupo, la fase del bloque, el tipo de microciclo CARGA /
 * IMPACTO / REC, la rampa del ciclo 3+1 y el reparto por disciplina del modelo
 * de horas). De ellas solo se usa la PROPORCIÓN entre la semana destino y la
 * de origen, sobre lo que él puso de verdad en la de origen:
 *
 *     objetivo = lo puesto en el origen × horas(destino) / horas(origen)
 *
 * Así una CARGA tras otra CARGA sube lo que dice la rampa del plan (+4 % con la suya, `rampa-del-ciclo.ts`),
 * una IMPACTO un poco más, y una descarga baja al factor de su ciclo (×0,70 en
 * un 3+1), siempre desde SU semana y no desde el número absoluto del mapa.
 * Cuenta lo de resistencia (nado + bici + carrera), como la Foto: la fuerza va
 * aparte.
 *
 * ── CERRAR LA DIFERENCIA COMO LO HACE ÉL ────────────────────────────────────
 * Si con la progresión hueco a hueco no se llega (aunque quede DENTRO de la
 * tolerancia: su decisión del 29-oct-2026, «que llegue al objetivo del mapa»),
 * por este ORDEN DE PALANCAS (4-nov-2026, el juez ciego de la ronda 3: el
 * código metía sesiones nuevas mientras la tirada larga de bici se quedaba
 * igual):
 *   1. LA SESIÓN LARGA de cada disciplina, primero la de la que más falta
 *      según el reparto del mapa (su rodaje Z1 desde `RODAJE_LARGO_DESDE_S`,
 *      el más largo si hay varios),
 *      en el grano de su deporte (bici 15’, carrera 5’), hasta la banda de su
 *      subida (`SUBIDA_DEL_RODAJE_LARGO.max`, +17 %) y su techo medido por
 *      sesión (`TECHO_MEDIDO`: carrera larga +10 %, bici larga +20 %), sobre
 *      su sesión de ORIGEN.
 *   1b. EL NADO, si le faltan horas de nado según el mapa: una repetición más
 *      de la serie principal de su nado más largo (`unaRepeticionMasDelNado`),
 *      dentro de su techo (+17 %) sobre su sesión de origen (4-nov-2026, el
 *      juez ciego: «faltan ~45’ de nado» y el nado no crecía nunca).
 *   2. LOS RODAJES Z1 CORTOS de bici y carrera, en el mismo grano, sin que
 *      ninguno crezca sobre su sesión de origen más que su techo medido por
 *      sesión (carrera corta +20 %, bici corta +25 %), medido sobre lo que
 *      ESCRIBE (`medidaDelTexto`), no sobre su hueco.
 *      El largo y los cortos van de grano en grano y por vueltas (primero el
 *      largo en cada vuelta: repartido, no todo en uno), sin PASARSE del
 *      objetivo. La natación no sube por duración (sube por su serie, 1b).
 *   3. Y solo si aun así falta (al menos `umbralDeSesion` de lo que dura la
 *      hermana), UNA SESIÓN MÁS de una disciplina que tiene MENOS sesiones de
 *      las que él pone en una semana cargada (lo que planificó en TP,
 *      `frecuenciaHabitual`; sin ella, ninguna): una HERMANA del repertorio de
 *      la semana (la de esa disciplina de duración más cercana a la mediana,
 *      ni el largo ni un test; en bici y carrera, solo un rodaje de UNA pieza,
 *      nunca la calidad ni el regenerativo), el día que no tiene esa
 *      disciplina ni un largo, con menos sesiones (y antes), sin pasar el
 *      objetivo más que su `tolerancia`.
 * UNA PALANCA POR SESIÓN Y SEMANA (4-nov-2026): una copia que ya cambió (su
 * serie, la regla, otra forma) no la vuelve a subir el volumen.
 * RONDA 4 (7-nov-2026, los jueces ciegos del AJUSTE): CADA DISCIPLINA TIENE SU
 * OBJETIVO (`objetivoPorDisciplina`: lo suyo del origen × la razón de su mapa; en
 * un bloque nuevo, su punto medio) y se mide contra él (ronda 4b: aunque la semana
 * entera se pase, la disciplina que no llega sube; y solo baja, donde se puede
 * bajar, la que se pasa de su tolerancia); UN GRANO por sesión (`granosPorSesion`),
 * contando lo que de verdad escribe (un registro se limpia en su grano); el nado,
 * una repetición en cada nado mientras le falte, sin pasarse de su tolerancia; la
 * sesión de más, solo donde falta al menos `umbralDeSesion` de ella; y en un bloque
 * nuevo, nada (rodaje ni nado) por encima de su sesión del impacto.
 * Si la progresión se pasa del objetivo en una semana que SUBE (factor ≥ 1),
 * no se recorta nada (2-nov-2026). Y la primera semana de un bloque nuevo
 * (`sinSubir`: cero pasos desde su base, doctrina #10) no se sube. Si viene de
 * una descarga y se sabe
 * lo que duraron la base y el impacto del bloque anterior (`bloqueNuevo`, su
 * decisión del 7-nov-2026), su objetivo es su PUNTO MEDIO
 * (`objetivoDelBloqueNuevo`) y, si se pasa, BAJA hacia él: los rodajes que no
 * movió nada en su grano (no los que su serie ya llevó al punto medio), sin
 * quitar ninguna sesión (es una semana de carga, 3-nov-2026).
 * En la DESCARGA, lo contrario: quitar una sesión suave de la disciplina que
 * más se pasa (un rodaje corto o un nado Z1; nunca la calidad, que la descarga
 * conserva), y después bajar los rodajes en su grano hasta `bajadaMaxima`.
 *
 * Todo sale PROPUESTO en la vista previa (`porQue: "volumen"`, la sesión nueva
 * con `nueva`) y el entrenador lo acepta, lo cambia o lo quita
 * (duplicar-huecos.ts, `ediciones`). Los números son PARÁMETROS de doctrina
 * (`PARAMETROS_DEL_VOLUMEN`): los calibra él.
 *
 * Lo llama `planDeDuplicarHuecos` (duplicar-huecos.ts) con lo que lee
 * `duplicar-huecos-escritura.ts`.
 */

import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import {
  caeEnSuTecho,
  medidaDelTexto,
  PARAMETROS_DE_TENDENCIA,
  RITMO_CREIBLE_S_POR_M,
  techoDe,
  TECHO_MEDIDO,
  type TechoDeLaSesion,
} from "@/lib/periodization/progresar-por-tendencia";
import {
  cambiarRodaje,
  esRodaje,
  esSerieSinZona,
  esSesionDeTest,
  RODAJE_LARGO_DESDE_S,
  SUBIDA_DEL_RODAJE_LARGO,
  unaRepeticionMasDelNado,
  type BusquedaDeLaSerie,
} from "@/lib/periodization/progresar-texto";
import type { DisciplineCode } from "@/lib/workouts/parser";

import type { HuecoDelGrupo } from "./hueco";

/** Las disciplinas que cuentan para el volumen (las de la Foto). */
export const DISCIPLINAS_DEL_VOLUMEN = ["natacion", "ciclismo", "carrera"] as const;
export type DisciplinaDelVolumen = (typeof DISCIPLINAS_DEL_VOLUMEN)[number];

/** Horas por disciplina de una semana (las del mapa). */
export type HorasPorDisciplina = Readonly<Partial<Record<DisciplinaDelVolumen, number>>>;

export interface ParametrosDelVolumen {
  /** Dentro de ±esto del objetivo no se propone nada. */
  tolerancia: number;
  /** Se añade la sesión si la diferencia es al menos esta parte de lo que dura la hermana. */
  umbralDeSesion: number;
  /** Cuántas sesiones se añaden (o quitan, en la descarga) como mucho por semana. */
  sesionesMaximas: number;
  /** Lo que puede subir un rodaje corto sobre su sesión de ORIGEN: su techo medido por sesión. */
  techo: Readonly<Record<DisciplineCode, TechoDeLaSesion>>;
  /** Lo que puede bajar un rodaje en la descarga, sobre su duración. */
  bajadaMaxima: number;
  /** El grano de cada deporte (s): bici 15’, carrera 5’ (los medidos de su rodaje). */
  granoS: Readonly<Record<DisciplineCode, number>>;
  /** Lo que puede subir el LARGO de la semana sobre su sesión de origen (la banda de su subida), dentro de su techo. */
  subidaDelLargo: number;
  /** Cuántos granos puede subir el volumen una misma sesión en una semana (bici +15’, carrera +5’ cada uno). */
  granosPorSesion: number;
  /** Tras cuántos nados subidos va antes un grano de otra disciplina a la que también le falte. */
  nadosAntesDeOtraDisciplina: number;
}

/**
 * ⚠️ PARÁMETROS DE DOCTRINA — propuesta inicial, A CALIBRAR POR EL ENTRENADOR.
 *   · tolerancia 3 %: por debajo, la diferencia es ruido (un paso de su rampa es +4 %).
 *   · umbralDeSesion 0,6: una sesión de 45’ entra si faltan al menos 27’.
 *   · una sesión por semana: en la prueba ciega del 26-oct él añadió UNA (el
 *     quinto nado del martes).
 *   · el techo de un rodaje corto, SU techo medido por sesión (`TECHO_MEDIDO`,
 *     25-oct-2026: el P75 de sus subidas de una semana de carga a la siguiente;
 *     carrera corta +20 %, bici corta +25 %), sobre la sesión de origen. Hasta
 *     el 29-oct era un +30 % sin medir (lo que hizo él con un corto un día).
 *   · bajadaMaxima −30 %: el factor de un 3+1 (×0,70).
 *   · el grano, el medido de su rodaje (`SUBIDA_DEL_RODAJE_LARGO.granoS`).
 *   · el largo sube como mucho lo alto de la banda de su subida
 *     (`SUBIDA_DEL_RODAJE_LARGO.max`, +17 %, su P75), y nunca más que su techo.
 *   · granosPorSesion 1 (ronda 4, 7-nov-2026; doctrina #8 «en su grano», y los
 *     tres jueces ciegos: `180'`→`210'`, `120'`→`150'`, `50'`→`60'` eran dos
 *     granos de golpe): subiendo, cada sesión sube UN grano como mucho; lo que
 *     falte, en otras sesiones de esa disciplina o en una sesión más.
 *   · nadosAntesDeOtraDisciplina 2 (ronda 4c, los jueces: cinco nados subidos y la
 *     bici corta): tras dos nados, un grano de bici o carrera que falte va antes.
 */
export const PARAMETROS_DEL_VOLUMEN: Readonly<ParametrosDelVolumen> = Object.freeze({
  tolerancia: 0.03,
  umbralDeSesion: 0.6,
  sesionesMaximas: 1,
  techo: TECHO_MEDIDO,
  bajadaMaxima: 0.3,
  granoS: SUBIDA_DEL_RODAJE_LARGO.granoS,
  subidaDelLargo: SUBIDA_DEL_RODAJE_LARGO.max,
  granosPorSesion: 1,
  nadosAntesDeOtraDisciplina: 2,
});

/** SU reparto en sesiones: cuántas de cada disciplina pone en una semana cargada. */
export type FrecuenciaHabitual = Readonly<Partial<Record<DisciplinaDelVolumen, number>>>;

/**
 * Su frecuencia habitual desde sus semanas (una por atleta y semana, lo que
 * planificó en TP): solo las CARGADAS (al menos la mediana de sesiones), y de
 * ellas el P75 de cada disciplina — «lo que pone cuando carga», no lo de una
 * semana suelta. null si no hay semanas. PURA.
 */
export function frecuenciaHabitual(semanas: ReadonlyArray<Partial<Record<DisciplinaDelVolumen, number>>>): FrecuenciaHabitual | null {
  const totales = semanas.map((s) => DISCIPLINAS_DEL_VOLUMEN.reduce((n, d) => n + (s[d] ?? 0), 0)).sort((a, b) => a - b);
  if (totales.length === 0) return null;
  const mediana = totales[Math.floor((totales.length - 1) / 2)]!;
  const cargadas = semanas.filter((s) => DISCIPLINAS_DEL_VOLUMEN.reduce((n, d) => n + (s[d] ?? 0), 0) >= mediana);
  const out: Partial<Record<DisciplinaDelVolumen, number>> = {};
  for (const d of DISCIPLINAS_DEL_VOLUMEN) {
    const xs = cargadas.map((s) => s[d] ?? 0).sort((a, b) => a - b);
    if (xs.length > 0) out[d] = xs[Math.min(xs.length - 1, Math.floor(0.75 * (xs.length - 1) + 0.5))]!;
  }
  return out;
}

/** Una sesión de la semana, como la mira el volumen. */
export interface SesionDelVolumen {
  /** Clave estable (el hueco origen de la copia). */
  id: string;
  dia: number;
  disciplina: string;
  /** Lo que dura (s); null = no se sabe (no cuenta). */
  duracionS: number | null;
  distanciaM: number | null;
  /** El texto (los huecos de TP), o null (uno de la biblioteca). */
  titulo: string | null;
  workoutId: number | null;
}

/** Lo que propone el volumen para una semana. */
export type PropuestaDeVolumen =
  | { tipo: "nueva"; hermana: string; dia: number; disciplina: string; duracionS: number }
  | { tipo: "quitar"; id: string; duracionS: number }
  | { tipo: "rodaje"; id: string; titulo: string; duracionS: number | null; distanciaM: number | null; deltaS: number }
  /** Una repetición más de la serie principal de un nado (`unaRepeticionMasDelNado`). */
  | { tipo: "serie"; id: string; titulo: string; duracionS: number | null; distanciaM: number | null; deltaS: number };

/** El resumen del volumen de una semana destino (lo que enseña su cabecera). */
export interface VolumenDeLaSemana {
  /** Lo puesto en la semana de origen (s, resistencia). */
  origenS: number;
  /** El objetivo de esta semana (s). */
  objetivoS: number;
  /** La copia con la progresión hueco a hueco, sin las propuestas de volumen (s). */
  progresadaS: number;
  /** Con las propuestas de volumen (s). */
  propuestaS: number;
  /** El factor del mapa entre las dos semanas (destino / origen); en un bloque nuevo, el de su punto medio sobre el origen. */
  factor: number;
  /** En un bloque nuevo con su bloque anterior conocido: lo que duraron su base y su impacto (s), de donde sale el objetivo. */
  puntoMedio?: { baseS: number; impactoS: number };
  /** El objetivo de cada disciplina (s): lo puesto en el origen por la razón de su mapa o, en un bloque nuevo, su punto medio. */
  objetivoPorDisciplina?: Partial<Record<DisciplinaDelVolumen, number>>;
}

/** Lo que duraron la base y el impacto del bloque anterior (s, resistencia), en total y por disciplina. */
export interface HorasDelBloqueAnterior {
  baseS: number;
  impactoS: number;
  porDisciplina?: Partial<Record<DisciplinaDelVolumen, { baseS: number; impactoS: number }>>;
}

/**
 * EL OBJETIVO DE CADA DISCIPLINA (ronda 4, 7-nov-2026; el juez ciego: el volumen ponía bici cuando faltaban
 * nado y carrera): lo puesto en el origen en esa disciplina × la razón de SU mapa (destino / origen; sin
 * mapa de esa disciplina, la de la semana entera); en un bloque nuevo tras una descarga, el punto medio de
 * esa disciplina entre la base y el impacto. El objetivo de la semana es su suma. La MISMA cuenta que el
 * objetivo del prompt (`objetivoDeLaSemana`, lib/ai/progresion-semana-prompt.ts). Hasta la ronda 3 cada
 * disciplina llevaba su parte del MAPA, no la de su semana: con un mapa estimado (todas a la misma razón)
 * cada una tocaba a un tercio. PURA.
 */
export function objetivoPorDisciplina(args: {
  origenS: Partial<Record<DisciplinaDelVolumen, number>>;
  horasOrigen: HorasPorDisciplina;
  horasDestino: HorasPorDisciplina;
  bloqueNuevo?: HorasDelBloqueAnterior | null;
}): Record<DisciplinaDelVolumen, number> {
  const out = {} as Record<DisciplinaDelVolumen, number>;
  const b = args.bloqueNuevo?.porDisciplina;
  if (b) {
    for (const d of DISCIPLINAS_DEL_VOLUMEN) out[d] = b[d] ? objetivoDelBloqueNuevo(b[d]!) : 0;
    return out;
  }
  const tO = total(args.horasOrigen);
  const tD = total(args.horasDestino);
  const razonTotal = tO > 0 ? tD / tO : 1;
  for (const d of DISCIPLINAS_DEL_VOLUMEN) {
    const o = args.horasOrigen[d] ?? 0;
    const de = args.horasDestino[d] ?? 0;
    // Sin esa disciplina en el mapa de origen, la razón de la semana; con ella, la suya (también si el destino la quita: 0).
    out[d] = (args.origenS[d] ?? 0) * (o > 0 ? de / o : razonTotal);
  }
  return out;
}

function esDelVolumen(d: string): d is DisciplinaDelVolumen {
  return (DISCIPLINAS_DEL_VOLUMEN as readonly string[]).includes(d);
}

function total(h: HorasPorDisciplina): number {
  return DISCIPLINAS_DEL_VOLUMEN.reduce((s, d) => s + (h[d] ?? 0), 0);
}

function suma(xs: readonly SesionDelVolumen[]): number {
  return xs.reduce((s, x) => s + (esDelVolumen(x.disciplina) ? (x.duracionS ?? 0) : 0), 0);
}

function cuerpo(x: Pick<SesionDelVolumen, "titulo">): string | null {
  return x.titulo ? partirLibre(x.titulo).cuerpo.trim() || null : null;
}

/** ¿Es un rodaje de su deporte (todo en Z1)? Los de la biblioteca no se tocan aquí. */
function esRodajeDe(x: SesionDelVolumen): boolean {
  const c = cuerpo(x);
  return c != null && (x.disciplina === "carrera" || x.disciplina === "ciclismo") && esRodaje(c, x.disciplina as DisciplineCode);
}

/** ¿Es el largo de su deporte (desde el umbral medido)? */
function esLargo(x: SesionDelVolumen): boolean {
  const umbral = esDelVolumen(x.disciplina) ? RODAJE_LARGO_DESDE_S[x.disciplina] : null;
  return umbral != null && (x.duracionS ?? 0) >= umbral && esRodajeDe(x);
}

/** ¿Es suave (lo que una descarga puede quitar)? Un rodaje corto, o un nado sin nada por encima de Z1. */
function esSuave(x: SesionDelVolumen): boolean {
  if (esLargo(x)) return false;
  const c = cuerpo(x);
  if (!c) return false;
  if (x.disciplina === "natacion") return !/Z[2-8]/i.test(c);
  return esRodajeDe(x);
}

/**
 * ¿Un rodaje de bici o carrera de UNA pieza de tiempo (`40'Z1`, la que sabe
 * alargar `cambiarRodaje`) que es una sesión por sí sola: lo que escribe llena
 * su hueco (±`huecoLleno`, `PARAMETROS_DE_TENDENCIA`; «25’ continuos tras la fuerza» en un hueco de 50’
 * va pegado a otra cosa)? La hermana de la sesión nueva. PURA.
 */
function rodajeDeUnaPieza(x: SesionDelVolumen): boolean {
  const c = cuerpo(x);
  if (!c || !esRodajeDe(x) || esSerieSinZona(c, x.disciplina as DisciplineCode)) return false;
  if (cambiarRodaje({ texto: c, disciplina: x.disciplina as DisciplineCode, deltaS: 60, duracionS: x.duracionS }) == null) return false;
  const escrito = medidaDelTexto(c, x.disciplina as DisciplineCode);
  return escrito != null && x.duracionS != null && Math.abs(escrito - x.duracionS) <= PARAMETROS_DE_TENDENCIA.huecoLleno * x.duracionS;
}


/** ¿Un test? (lo que nunca se duplica ni se quita por volumen): `esSesionDeTest`, la única definición. */
function esTest(x: SesionDelVolumen): boolean {
  return esSesionDeTest(x.titulo);
}

/**
 * Lo que propone el volumen para la semana destino `copias` (la copia ya
 * progresada hueco a hueco), con `origen` (lo puesto en la semana de origen) y
 * las horas del mapa de las dos semanas. `diasLibres` = los días en los que
 * todavía se puede poner algo (no han pasado). PURA y determinista.
 */
export function volumenDeLaSemana(args: {
  copias: readonly SesionDelVolumen[];
  /**
   * Lo que ya está en la semana y se queda (los huecos con cambios
   * individuales, `planDeDuplicarHuecos`): cuenta en lo puesto y ocupa su día,
   * pero ninguna propuesta lo toca. Ausente = nada.
   */
  fijas?: readonly SesionDelVolumen[];
  origen: readonly SesionDelVolumen[];
  horasOrigen: HorasPorDisciplina;
  horasDestino: HorasPorDisciplina;
  diasLibres?: readonly number[];
  /** SU reparto en sesiones (`frecuenciaHabitual`): la sesión nueva va primero a la disciplina que tiene menos de las que él suele poner. */
  frecuencia?: FrecuenciaHabitual | null;
  /**
   * ¿La semana destino es de DESCARGA? Dicho, manda sobre el factor: solo una
   * descarga se baja (3-nov-2026: la CARGA tras un IMPACTO tiene menos horas en
   * el mapa que el IMPACTO, factor < 1, y se le quitaba un nado entero).
   * Ausente = el factor (< 1) hace de descarga.
   */
  descarga?: boolean;
  /** La primera semana de un bloque nuevo (cero pasos desde su base): no se sube (doctrina #10, 4-nov-2026). */
  sinSubir?: boolean;
  /**
   * La primera semana de un bloque nuevo cuyo bloque anterior se conoce: lo que duraron su BASE y su
   * IMPACTO (s, resistencia). Su objetivo es el PUNTO MEDIO (7-nov-2026), no la razón del mapa.
   */
  bloqueNuevo?: HorasDelBloqueAnterior | null;
  /**
   * Con `bloqueNuevo`: por copia, su sesión del IMPACTO del bloque anterior. Contra ella (no contra la N
   * recortada por la descarga) se mide el techo de lo que el volumen sube.
   */
  referencias?: ReadonlyMap<string, SesionDelVolumen>;
  /**
   * Con `bloqueNuevo`: las copias que son de su PICO (las que solo estuvieron en el impacto, sin cadena en el bloque): si
   * su disciplina ya pasa lo suyo, se quedan fuera (ronda 4c), antes que recortar las de la estructura.
   */
  prescindibles?: ReadonlySet<string>;
  /** La semana destino es de IMPACTO: si la natación sigue corta tras sus series principales, otra serie con zona (ronda 4d). */
  impacto?: boolean;
  parametros?: Partial<ParametrosDelVolumen>;
}): { resumen: VolumenDeLaSemana; propuestas: PropuestaDeVolumen[] } | null {
  const p: ParametrosDelVolumen = { ...PARAMETROS_DEL_VOLUMEN, ...(args.parametros ?? {}) };
  const tOrigen = total(args.horasOrigen);
  const tDestino = total(args.horasDestino);
  const origenS = suma(args.origen);
  if (!(tOrigen > 0) || !(tDestino > 0) || !(origenS > 0)) return null;
  const bloque = args.bloqueNuevo && args.bloqueNuevo.baseS > 0 && args.bloqueNuevo.impactoS > 0 ? args.bloqueNuevo : null;
  // Lo que le toca a cada disciplina (`objetivoPorDisciplina`): lo suyo del origen por la razón de su mapa, o su punto medio.
  const porDisciplina = (xs: readonly SesionDelVolumen[]) => {
    const m = new Map<DisciplinaDelVolumen, number>();
    for (const x of xs) if (esDelVolumen(x.disciplina)) m.set(x.disciplina, (m.get(x.disciplina) ?? 0) + (x.duracionS ?? 0));
    return m;
  };
  const objetivoDe = objetivoPorDisciplina({
    origenS: Object.fromEntries(porDisciplina(args.origen)),
    horasOrigen: args.horasOrigen,
    horasDestino: args.horasDestino,
    bloqueNuevo: bloque?.porDisciplina ? bloque : null,
  });
  const objetivoS =
    bloque && !bloque.porDisciplina
      ? objetivoDelBloqueNuevo(bloque)
      : Math.round(DISCIPLINAS_DEL_VOLUMEN.reduce((n, d) => n + objetivoDe[d], 0));
  // Sin el reparto del bloque por disciplina, cada una en proporción a lo suyo del origen.
  if (bloque && !bloque.porDisciplina) {
    const o = porDisciplina(args.origen);
    for (const d of DISCIPLINAS_DEL_VOLUMEN) objetivoDe[d] = ((o.get(d) ?? 0) * objetivoS) / origenS;
  }
  const factor = bloque ? objetivoS / origenS : tDestino / tOrigen;
  // Lo puesto: las copias y lo que se queda (`fijas`); solo las copias se proponen cambiar.
  const enLaSemana = [...args.copias, ...(args.fijas ?? [])];
  const progresadaS = suma(enLaSemana);
  const propuestas: PropuestaDeVolumen[] = [];
  const resumen = (propuestaS: number): VolumenDeLaSemana => ({
    origenS,
    objetivoS,
    progresadaS,
    propuestaS,
    factor,
    ...(bloque ? { puntoMedio: { baseS: bloque.baseS, impactoS: bloque.impactoS } } : {}),
    objetivoPorDisciplina: Object.fromEntries(DISCIPLINAS_DEL_VOLUMEN.map((d) => [d, Math.round(objetivoDe[d])])),
  });
  let actual = progresadaS;
  // CADA DISCIPLINA CONTRA SU OBJETIVO (ronda 4b; el validador del C32: el nado a −25 % de lo suyo no subía porque la
  // bici pasaba la semana entera): sube la que no llega y, donde se puede bajar, baja la que se pasa.
  //   · Se sube salvo en una DESCARGA (la que dice `descarga`; sin decirlo, un factor < 1) y salvo en la primera semana
  //     de un bloque nuevo sin su bloque anterior (`sinSubir`, doctrina #10). Tras una descarga (`bloqueNuevo`), sí.
  //   · Solo se baja en la descarga y hacia el punto medio de un bloque nuevo: en una carga que se pasa por su
  //     progresión no se recorta (2-nov-2026: el largo de 180’ bajaba a 165’ en una CARGA tras otra).
  const esDescarga = args.descarga !== undefined ? args.descarga : factor < 1;
  const puedeSubir = !esDescarga && !(args.sinSubir === true && !bloque);
  const puedeBajar = esDescarga || bloque != null;

  // Lo que falta en cada disciplina, al día con cada propuesta (`mover`), y su tolerancia.
  const puesto = porDisciplina(enLaSemana);
  const falta = (d: DisciplinaDelVolumen) => (objetivoDe[d] ?? 0) - (puesto.get(d) ?? 0);
  const margenDe = (d: DisciplinaDelVolumen) => p.tolerancia * (objetivoDe[d] ?? 0);
  const mover = (d: string, deltaS: number) => {
    if (esDelVolumen(d)) puesto.set(d, (puesto.get(d) ?? 0) + deltaS);
    actual += deltaS;
  };
  /** +1 si la disciplina sube, −1 si baja (fuera de su tolerancia), 0 si se queda. */
  const sentidoDe = (d: DisciplinaDelVolumen): 1 | -1 | 0 =>
    puedeSubir && falta(d) > 0 ? 1 : puedeBajar && falta(d) < -margenDe(d) ? -1 : 0;
  const sentidoInicial = new Map(DISCIPLINAS_DEL_VOLUMEN.map((d) => [d, sentidoDe(d)] as const));
  if (DISCIPLINAS_DEL_VOLUMEN.every((d) => sentidoInicial.get(d) === 0)) return { resumen: resumen(actual), propuestas };
  const dias = new Set(args.diasLibres ?? [1, 2, 3, 4, 5, 6, 7]);

  const cuantas = (d: string) => enLaSemana.filter((x) => x.disciplina === d).length;
  const leFaltaUna = (d: DisciplinaDelVolumen) => (args.frecuencia?.[d] ?? 0) > cuantas(d);
  const enElOrigen = new Map(args.origen.map((x) => [x.id, x] as const));
  // Contra qué se mide el techo de lo que sube: su sesión de ORIGEN o, en un bloque nuevo tras una descarga, la del impacto.
  const deReferencia = (id: string) => (bloque ? args.referencias?.get(id) : undefined) ?? enElOrigen.get(id);
  const medida = (x: SesionDelVolumen | undefined): number | null => {
    const c = x ? cuerpo(x) : null;
    return c && esDelVolumen(x!.disciplina) ? medidaDelTexto(c, x!.disciplina) : null;
  };
  // En un bloque nuevo, nada por encima de su sesión del IMPACTO (doctrina #10: ni sigue al nivel de su impacto).
  const porEncimaDelImpacto = (id: string, ahoraMasPaso: number) => {
    const delImpacto = bloque ? args.referencias?.get(id) : undefined;
    const m = delImpacto ? (medida(delImpacto) ?? delImpacto.duracionS) : null;
    return m != null && ahoraMasPaso > m + 1e-6;
  };
  // Una palanca por sesión y semana: lo que ya cambió (su serie, la regla, otra forma) no se vuelve a subir.
  const yaCambio = (x: SesionDelVolumen) => {
    // (Una sesión que entra del bloque anterior, contra la suya del impacto: si su punto medio la movió, ya cambió.)
    const o = enElOrigen.get(x.id) ?? (bloque ? args.referencias?.get(x.id) : undefined);
    return o != null && (cuerpo(o) !== cuerpo(x) || o.duracionS !== x.duracionS);
  };

  // ── 1 · BAJANDO (la descarga): UNA SESIÓN MENOS, la suave de la que más se pasa de lo suyo ──
  // (En un bloque nuevo no: es una semana de carga, y quitarle una sesión entera no es lo suyo, 3-nov-2026.)
  if (esDescarga && !bloque) {
    let quitadas = 0;
    for (const d of [...DISCIPLINAS_DEL_VOLUMEN].filter((x) => sentidoDe(x) < 0).sort((a, b) => falta(a) - falta(b))) {
      if (quitadas >= p.sesionesMaximas) break;
      const gap = Math.abs(falta(d));
      const suaves = args.copias
        .filter((x) => x.disciplina === d && dias.has(x.dia) && esSuave(x) && !esTest(x) && x.duracionS != null)
        .sort((a, b) => Math.abs(a.duracionS! - gap) - Math.abs(b.duracionS! - gap) || a.dia - b.dia || a.id.localeCompare(b.id));
      const quitada = suaves[0];
      if (!quitada || quitada.duracionS! > gap * (1 + p.tolerancia) + margenDe(d)) continue;
      propuestas.push({ tipo: "quitar", id: quitada.id, duracionS: quitada.duracionS! });
      mover(quitada.disciplina, -quitada.duracionS!);
      quitadas += 1;
    }
  }

  // ── 1b · EN UN BLOQUE NUEVO, LO DE SU PICO no entra si su disciplina ya pasa lo suyo (antes que recortar su estructura) ──
  if (bloque && args.prescindibles && args.prescindibles.size > 0) {
    for (const x of args.copias.filter((c) => args.prescindibles!.has(c.id) && c.duracionS != null).sort((a, b) => b.duracionS! - a.duracionS!)) {
      const d = x.disciplina as DisciplinaDelVolumen;
      if (!esDelVolumen(d) || !(falta(d) < -margenDe(d))) continue;
      propuestas.push({ tipo: "quitar", id: x.id, duracionS: x.duracionS! });
      mover(d, -x.duracionS!);
    }
  }

  // ── 2 · SUBIR DONDE FALTA Y BAJAR DONDE SOBRA, en su grano: el largo y los rodajes de bici y carrera, y la serie principal
  //       de los nados (`unaRepeticionMasDelNado`) ──
  const quitados = new Set(propuestas.flatMap((x) => (x.tipo === "quitar" ? [x.id] : [])));
  const sentido = (x: SesionDelVolumen) => (esDelVolumen(x.disciplina) ? (sentidoInicial.get(x.disciplina) ?? 0) : 0);
  const granoDe = (x: SesionDelVolumen) => p.granoS[x.disciplina as DisciplineCode] ?? 300;
  const delBloqueAnterior = (x: SesionDelVolumen) => {
    const ref = bloque ? args.referencias?.get(x.id) : undefined;
    return ref != null && ref.id !== x.id;
  };
  const cambiable = (x: SesionDelVolumen) =>
    sentido(x) !== 0 &&
    cambiarRodaje({ texto: cuerpo(x)!, disciplina: x.disciplina as DisciplineCode, deltaS: sentido(x) * granoDe(x), duracionS: x.duracionS }) != null;
  // Una palanca por sesión subiendo. Bajando hacia el punto medio de un bloque nuevo, lo que ya llevó su serie ahí NUNCA se
  // vuelve a bajar (7-nov-2026; la ronda 4b lo bajaba si la disciplina pasaba su impacto, y perdió con los jueces: C28, C29, C32).
  const rodajes = args.copias
    .filter((x) => !quitados.has(x.id) && dias.has(x.dia) && esRodajeDe(x) && x.duracionS != null)
    // Ni, tras una descarga, una que viene de su bloque (su referencia es OTRA sesión, la del impacto): ya está en su punto
    // medio, y bajarla la deja por debajo de él (ronda 4c, los jueces del C29: `75'`→`60'`, `30'`→`25'`).
    .filter((x) => (sentido(x) > 0 ? !esLargo(x) && !yaCambio(x) : !bloque || (!yaCambio(x) && !delBloqueAnterior(x))))
    // Solo los que se saben cambiar (una pieza de tiempo: «4x22’ fáciles» no).
    .filter(cambiable)
    .sort((a, b) => a.duracionS! - b.duracionS! || a.dia - b.dia);
  // Subiendo, primero el LARGO de cada disciplina (el más largo, si hay varios), antes que sus rodajes cortos.
  const largoDe = (d: DisciplinaDelVolumen) =>
    args.copias
      .filter((x) => x.disciplina === d && dias.has(x.dia) && esLargo(x) && !yaCambio(x) && x.duracionS != null)
      .filter(cambiable)
      .sort((a, b) => b.duracionS! - a.duracionS! || a.dia - b.dia)[0];
  const largos = DISCIPLINAS_DEL_VOLUMEN.filter((d) => sentidoInicial.get(d) === 1).flatMap((d) => {
    const l = largoDe(d);
    return l ? [l] : [];
  });
  const esElLargo = new Set(largos.map((x) => x.id));
  // Lo pedido (granos) y lo que de verdad escribe (`cambiarRodaje`: un registro `32'31"` se limpia en su grano, +449 s
  // y no +300; ronda 4b): el techo, lo que falta y la propuesta cuentan lo escrito.
  const pedido = new Map<string, number>();
  const escrito = new Map<string, { real: number; c: NonNullable<ReturnType<typeof cambiarRodaje>> }>();
  /** Un grano más (o menos) en un rodaje; true si se da. */
  const unGrano = (r: SesionDelVolumen, dir: 1 | -1): boolean => {
    const d = r.disciplina as DisciplinaDelVolumen;
    const grano = granoDe(r);
    const ya = pedido.get(r.id) ?? 0;
    const realYa = escrito.get(r.id)?.real ?? 0;
    const n = ya + dir * grano;
    const c = cambiarRodaje({ texto: partirLibre(r.titulo!).cuerpo, disciplina: d, deltaS: n, duracionS: r.duracionS, distanciaM: r.distanciaM });
    if (!c || c.duracionS == null) return false;
    const real = c.duracionS - r.duracionS!;
    const paso = real - realYa;
    if (dir > 0) {
      // UN grano por sesión (`granosPorSesion`), sin pasarse de lo suyo, y dentro de su techo medido (el largo, también de su banda).
      if (n > p.granosPorSesion * grano + 1e-6) return false;
      // Solo si con él la disciplina queda MÁS CERCA de lo suyo que sin él (ronda 4d: el grano que pasa su objetivo más de lo
      // que le faltaba no se da; C5, C16, C23).
      if (!(Math.abs(falta(d) - paso) < Math.abs(falta(d)) - 1e-6)) return false;
      // El techo es sobre su sesión de ORIGEN, y sobre lo que ESCRIBE (`medidaDelTexto`), no sobre su hueco:
      // «25’ continuos» tras la fuerza en un hueco de 50’ subía a 35’ (+40 %) dentro del +20 % de los 50’ (2-nov-2026).
      const deOrigen = deReferencia(r.id);
      const mOrigen = medida(deOrigen);
      const mCopia = medida(r);
      const [base, ahora] = mOrigen != null && mCopia != null ? [mOrigen, mCopia] : [deOrigen?.duracionS ?? r.duracionS!, r.duracionS!];
      const techo = techoDe(d, base, p.techo);
      const tope = esElLargo.has(r.id) ? Math.min(techo, p.subidaDelLargo) : techo;
      if (ahora + real > base * (1 + tope) + 1e-6) return false;
      if (porEncimaDelImpacto(r.id, ahora + real)) return false;
    } else {
      if (Math.abs(real) > r.duracionS! * p.bajadaMaxima + 1e-6) return false;
      // No pasarse: un paso que deja más lejos de lo suyo no se da.
      if (Math.abs(falta(d) - paso) > Math.abs(falta(d))) return false;
    }
    pedido.set(r.id, n);
    escrito.set(r.id, { real, c });
    mover(r.disciplina, paso);
    return true;
  };
  /** Una repetición más en la serie principal de un nado; true si se da. */
  const nadosSubidosIds = new Set<string>();
  const unaRepeticion = (nado: SesionDelVolumen, busqueda: BusquedaDeLaSerie = "principal"): boolean => {
    if (nadosSubidosIds.has(nado.id)) return false;
    const deOrigen = deReferencia(nado.id) ?? nado;
    const subido = unaRepeticionMasDelNado({ texto: cuerpo(nado)!, duracionS: nado.duracionS, distanciaM: nado.distanciaM, busqueda });
    const deltaS = subido?.duracionS != null ? subido.duracionS - nado.duracionS! : 0;
    // Solo si con ella el nado queda más cerca de lo suyo (ronda 4d).
    if (!subido || !(deltaS > 0) || !(Math.abs(falta("natacion") - deltaS) < Math.abs(falta("natacion")) - 1e-6)) return false;
    // Su techo (+17 %) sobre su sesión de origen, con la MISMA lectura que lo que declara (`caeEnSuTecho`).
    if (!caeEnSuTecho(cuerpo(deOrigen)!, subido.texto, "natacion", 1, p.techo)) return false;
    const mSubido = medidaDelTexto(subido.texto, "natacion");
    if (mSubido != null && porEncimaDelImpacto(nado.id, mSubido)) return false;
    propuestas.push({ tipo: "serie", id: nado.id, titulo: partirLibre(nado.titulo!).volver(subido.texto), duracionS: subido.duracionS, distanciaM: subido.distanciaM, deltaS });
    mover("natacion", deltaS);
    nadosSubidosIds.add(nado.id);
    return true;
  };

  // SUBIENDO, UN PASO CADA VEZ, a la disciplina con más déficit RELATIVO (ronda 4c, los jueces: el nado subía en cinco
  // sesiones a la vez y la bici se quedaba corta cuando un grano la cuadraba): su largo, sus rodajes, sus nados (del más
  // largo al más corto, uno por paso). Y tras `nadosAntesDeOtraDisciplina` nados, va antes un grano de otra que falte.
  type EnCola = { x: SesionDelVolumen; busqueda?: BusquedaDeLaSerie };
  const cola = new Map<DisciplinaDelVolumen, EnCola[]>();
  for (const d of DISCIPLINAS_DEL_VOLUMEN) {
    if (sentidoInicial.get(d) !== 1) continue;
    if (d === "natacion") {
      const nados = args.copias
        .filter((x) => x.disciplina === "natacion" && dias.has(x.dia) && x.duracionS != null && cuerpo(x) != null && !yaCambio(x))
        .sort((a, b) => b.duracionS! - a.duracionS! || a.dia - b.dia);
      // Primero sus series principales; en IMPACTO, si aún le falta, otra serie con zona de los que no subieron (ronda 4d).
      // (Primero sus series de trabajo, Z2 o más, de todos los nados; después, una Z1 que no sea su calentamiento.)
      cola.set(d, [
        ...nados.map((x) => ({ x })),
        ...(args.impacto ? nados.map((x) => ({ x, busqueda: "trabajo" as const })) : []),
        ...(args.impacto ? nados.map((x) => ({ x, busqueda: "amplia" as const })) : []),
      ]);
    } else {
      cola.set(d, [...largos.filter((x) => x.disciplina === d), ...rodajes.filter((x) => x.disciplina === d && sentido(x) > 0)].map((x) => ({ x })));
    }
  }
  let nadosSubidos = 0;
  const relativa = (d: DisciplinaDelVolumen) => falta(d) / Math.max(1, objetivoDe[d] ?? 0);
  for (let vuelta = 0; vuelta < 100; vuelta++) {
    const vivas = [...cola.entries()].filter(([d, xs]) => xs.length > 0 && falta(d) > 0).map(([d]) => d);
    if (vivas.length === 0) break;
    const otras = vivas.filter((d) => d !== "natacion");
    const candidatas = nadosSubidos >= p.nadosAntesDeOtraDisciplina && otras.length > 0 ? otras : vivas;
    const d = [...candidatas].sort((a, b) => relativa(b) - relativa(a))[0]!;
    const xs = cola.get(d)!;
    let dado = false;
    while (xs.length > 0 && !dado) {
      const e = xs.shift()!;
      dado = d === "natacion" ? unaRepeticion(e.x, e.busqueda ?? "principal") : unGrano(e.x, 1);
      // Con más de un grano por sesión, vuelve a la cola.
      if (dado && d !== "natacion" && (pedido.get(e.x.id) ?? 0) < p.granosPorSesion * granoDe(e.x) - 1e-6) xs.push(e);
    }
    if (dado && d === "natacion") nadosSubidos += 1;
  }

  // BAJANDO (la descarga, el bloque nuevo), en vueltas por sus rodajes.
  const aBajar = rodajes.filter((x) => sentido(x) < 0);
  for (let vuelta = 0; vuelta < 20; vuelta++) {
    let movido = false;
    for (const r of aBajar) if (sentidoDe(r.disciplina as DisciplinaDelVolumen) < 0 && unGrano(r, -1)) movido = true;
    if (!movido) break;
  }
  for (const r of [...largos, ...rodajes]) {
    const e = escrito.get(r.id);
    if (!e || e.real === 0) continue;
    propuestas.push({ tipo: "rodaje", id: r.id, titulo: partirLibre(r.titulo!).volver(e.c.texto), duracionS: e.c.duracionS, distanciaM: e.c.distanciaM, deltaS: e.real });
  }

  // ── 3 · Y SOLO SI AUN ASÍ FALTA: UNA SESIÓN MÁS de una disciplina con menos sesiones de las suyas ──
  if (puedeSubir) {
    let puestas = 0;
    for (const d of DISCIPLINAS_DEL_VOLUMEN.filter(leFaltaUna).sort((a, b) => falta(b) - falta(a))) {
      if (puestas >= p.sesionesMaximas) break;
      if (!(falta(d) > 0)) continue;
      const hermana = hermanaDe(args.origen, d);
      // Lo que dura la nueva: su hermana como entra en la semana (ya progresada por su serie o su regla, antes
      // del volumen), que es la que se copia (`planDeDuplicarHuecos`); hasta el 4-nov contaba la del origen.
      const duracionS = args.copias.find((x) => x.id === hermana?.id)?.duracionS ?? hermana?.duracionS ?? null;
      if (!hermana || duracionS == null) continue;
      // Solo donde falta (el juez ciego: una carrera de más cuando la carrera ya sobraba), y sin pasar lo suyo más que su tolerancia.
      if (falta(d) < p.umbralDeSesion * duracionS) continue;
      if (duracionS > falta(d) + margenDe(d)) continue;
      const dia = diaParaLaNueva(enLaSemana, d, dias);
      if (dia == null) continue;
      propuestas.push({ tipo: "nueva", hermana: hermana.id, dia, disciplina: d, duracionS });
      mover(d, duracionS);
      puestas += 1;
    }
  }
  return { resumen: resumen(actual), propuestas };
}

/**
 * El objetivo (s) de la primera semana de un bloque nuevo: el PUNTO MEDIO
 * entre lo que duraron la base y el impacto del bloque anterior, base +
 * `fraccionDelBloqueNuevo` × (impacto − base) (su decisión del 7-nov-2026; la
 * fracción es la de las sesiones, `PARAMETROS_DE_TENDENCIA`). PURA.
 */
export function objetivoDelBloqueNuevo(b: { baseS: number; impactoS: number }, fraccion = PARAMETROS_DE_TENDENCIA.fraccionDelBloqueNuevo): number {
  return Math.round(b.baseS + Math.min(1, Math.max(0, fraccion)) * (b.impactoS - b.baseS));
}

/**
 * La hermana de la disciplina `d` en la semana de origen: de las suyas (ni
 * el largo ni un test, con duración), la de duración más cercana a la
 * mediana; a igualdad, la de antes. null si no hay. En bici y carrera, solo
 * un RODAJE DE UNA PIEZA de tiempo (`40'Z1`, `rodajeDeUnaPieza`): el juez
 * ciego del 2-nov-2026 cazó copias de la calidad (una tercera carrera de
 * series), del regenerativo «muy suave» y del rodaje con progresivos como
 * sesión de relleno.
 */
export function hermanaDe(origen: readonly SesionDelVolumen[], d: string): SesionDelVolumen | null {
  const suyas = origen.filter(
    (x) => x.disciplina === d && x.duracionS != null && !esLargo(x) && !esTest(x) && (d === "natacion" || rodajeDeUnaPieza(x)),
  );
  if (suyas.length === 0) return null;
  const ds = suyas.map((x) => x.duracionS!).sort((a, b) => a - b);
  const mediana = ds[Math.floor((ds.length - 1) / 2)]!;
  return [...suyas].sort((a, b) => Math.abs(a.duracionS! - mediana) - Math.abs(b.duracionS! - mediana) || a.dia - b.dia || a.id.localeCompare(b.id))[0]!;
}

/**
 * El día para la sesión nueva de `d`: uno sin esa disciplina y sin largo; de
 * ellos, el de menos sesiones y, a igualdad, el primero. null si no hay.
 */
export function diaParaLaNueva(copias: readonly SesionDelVolumen[], d: string, libres: ReadonlySet<number>): number | null {
  const candidatos: Array<{ dia: number; n: number }> = [];
  for (let dia = 1; dia <= 7; dia++) {
    if (!libres.has(dia)) continue;
    const delDia = copias.filter((x) => x.dia === dia);
    if (delDia.some((x) => x.disciplina === d || esLargo(x))) continue;
    candidatos.push({ dia, n: delDia.length });
  }
  candidatos.sort((a, b) => a.n - b.n || a.dia - b.dia);
  return candidatos[0]?.dia ?? null;
}

/**
 * ⚠️ PARÁMETRO — el ritmo de nado (s/m) cuando la semana no deja medirlo:
 * 1:30/100 m, el de un nado suave de grupo de edad.
 */
export const RITMO_DE_NADO_POR_DEFECTO_S_POR_M = 0.9;

/**
 * El ritmo de nado de la semana (s/m): la mediana de sus nados de texto con
 * duración y distancia planificadas (lo de TP). Con él dura lo que dura un
 * nado de la biblioteca, que se mide en metros. PURA.
 */
export function ritmoDelNado(huecos: ReadonlyArray<Pick<HuecoDelGrupo, "disciplina"> & { duracionPedidaS?: number | null; distanciaPedidaM?: number | null }>): number {
  const banda = RITMO_CREIBLE_S_POR_M.natacion;
  const r = huecos
    .filter((h) => h.disciplina === "natacion" && (h.duracionPedidaS ?? 0) > 0 && (h.distanciaPedidaM ?? 0) > 0)
    .map((h) => h.duracionPedidaS! / h.distanciaPedidaM!)
    // Solo los que se creen (`RITMO_CREIBLE_S_POR_M`): un nado con su duración o sus metros mal puestos en TP no cuenta.
    .filter((x) => x >= banda.min && x <= banda.max)
    .sort((a, b) => a - b);
  return r.length > 0 ? r[Math.floor((r.length - 1) / 2)]! : RITMO_DE_NADO_POR_DEFECTO_S_POR_M;
}

/** Un hueco (o una copia) como sesión del volumen. `duracionDe` da la de un entreno de la biblioteca. PURA. */
export function sesionDelVolumen(
  x: Pick<HuecoDelGrupo, "id" | "dia" | "disciplina" | "titulo" | "workoutId"> & { duracionPedidaS?: number | null; distanciaPedidaM?: number | null },
  duracionDe?: (workoutId: number) => number | null,
): SesionDelVolumen {
  return {
    id: x.id,
    dia: x.dia,
    disciplina: x.disciplina,
    duracionS: x.duracionPedidaS ?? (x.workoutId != null ? (duracionDe?.(x.workoutId) ?? null) : null),
    distanciaM: x.distanciaPedidaM ?? null,
    titulo: x.workoutId == null ? x.titulo : null,
    workoutId: x.workoutId,
  };
}
