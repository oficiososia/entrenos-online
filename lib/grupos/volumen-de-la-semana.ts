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
 * Si con la progresión hueco a hueco no se llega:
 *   1. (más allá de `tolerancia`) UNA SESIÓN MÁS de la disciplina que le falta según SU reparto: primero
 *      la que tiene menos sesiones de las que él pone en una semana cargada
 *      (lo que planificó en TP, `frecuenciaHabitual`); si ninguna, la que más
 *      horas pierde frente al reparto del mapa. Una HERMANA del
 *      repertorio de la semana (la de esa disciplina de duración más cercana a
 *      la mediana, ni el largo ni un test; en bici y carrera, solo un rodaje
 *      de UNA pieza, nunca la calidad ni el regenerativo), el día que no tiene esa
 *      disciplina ni un largo, con menos sesiones (y antes). Solo si la
 *      diferencia es al menos `umbralDeSesion` de lo que dura la hermana.
 *   2. Lo que falte (aunque quede DENTRO de la tolerancia: su decisión del
 *      29-oct-2026, «que llegue al objetivo del mapa»), SUBIENDO LOS RODAJES
 *      Z1 CORTOS de bici y carrera (por debajo del largo de su deporte,
 *      `RODAJE_LARGO_DESDE_S`) en el grano de su deporte (bici 15’, carrera
 *      5’), un grano por rodaje y vuelta (repartido, no todo en uno), sin
 *      PASARSE del objetivo, y sin que ninguno crezca sobre su sesión de
 *      origen más que su techo medido por sesión (`TECHO_MEDIDO`,
 *      progresar-por-tendencia.ts: carrera corta +20 %, bici corta +25 %),
 *      medido sobre lo que ESCRIBE (`medidaDelTexto`), no sobre su hueco.
 *      La natación no sube por duración.
 * Si la progresión se pasa del objetivo en una semana que SUBE (factor ≥ 1),
 * no se recorta nada (2-nov-2026).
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
import { medidaDelTexto, techoDe, TECHO_MEDIDO, type TechoDeLaSesion } from "@/lib/periodization/progresar-por-tendencia";
import { cambiarRodaje, esRodaje, esSerieSinZona, RODAJE_LARGO_DESDE_S, SUBIDA_DEL_RODAJE_LARGO } from "@/lib/periodization/progresar-texto";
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
 */
export const PARAMETROS_DEL_VOLUMEN: Readonly<ParametrosDelVolumen> = Object.freeze({
  tolerancia: 0.03,
  umbralDeSesion: 0.6,
  sesionesMaximas: 1,
  techo: TECHO_MEDIDO,
  bajadaMaxima: 0.3,
  granoS: SUBIDA_DEL_RODAJE_LARGO.granoS,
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
  | { tipo: "rodaje"; id: string; titulo: string; duracionS: number | null; distanciaM: number | null; deltaS: number };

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
  /** El factor del mapa entre las dos semanas (destino / origen). */
  factor: number;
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
 * su hueco (±`HUECO_LLENO`; «25’ continuos tras la fuerza» en un hueco de 50’
 * va pegado a otra cosa)? La hermana de la sesión nueva. PURA.
 */
function rodajeDeUnaPieza(x: SesionDelVolumen): boolean {
  const c = cuerpo(x);
  if (!c || !esRodajeDe(x) || esSerieSinZona(c, x.disciplina as DisciplineCode)) return false;
  if (cambiarRodaje({ texto: c, disciplina: x.disciplina as DisciplineCode, deltaS: 60, duracionS: x.duracionS }) == null) return false;
  const escrito = medidaDelTexto(c, x.disciplina as DisciplineCode);
  return escrito != null && x.duracionS != null && Math.abs(escrito - x.duracionS) <= HUECO_LLENO * x.duracionS;
}

/** ⚠️ PARÁMETRO — cuánto puede diferir lo escrito de su hueco para ser una sesión por sí sola: ±10 %. */
const HUECO_LLENO = 0.1;

/** ¿Un test? (lo que nunca se duplica ni se quita por volumen). */
function esTest(x: SesionDelVolumen): boolean {
  return /\btest\b/i.test(x.titulo ?? "");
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
  parametros?: Partial<ParametrosDelVolumen>;
}): { resumen: VolumenDeLaSemana; propuestas: PropuestaDeVolumen[] } | null {
  const p: ParametrosDelVolumen = { ...PARAMETROS_DEL_VOLUMEN, ...(args.parametros ?? {}) };
  const tOrigen = total(args.horasOrigen);
  const tDestino = total(args.horasDestino);
  const origenS = suma(args.origen);
  if (!(tOrigen > 0) || !(tDestino > 0) || !(origenS > 0)) return null;
  const factor = tDestino / tOrigen;
  const objetivoS = Math.round(origenS * factor);
  // Lo puesto: las copias y lo que se queda (`fijas`); solo las copias se proponen cambiar.
  const enLaSemana = [...args.copias, ...(args.fijas ?? [])];
  const progresadaS = suma(enLaSemana);
  const propuestas: PropuestaDeVolumen[] = [];
  const resumen = (propuestaS: number): VolumenDeLaSemana => ({ origenS, objetivoS, progresadaS, propuestaS, factor });
  let actual = progresadaS;
  const margen = p.tolerancia * objetivoS;
  const sube = objetivoS > actual;
  // Bajando, dentro de la tolerancia no se toca nada; subiendo, los rodajes cortos aún pueden acercarla (paso 2).
  if (!sube && Math.abs(objetivoS - actual) <= margen) return { resumen: resumen(actual), propuestas };
  // Y solo se baja en una semana que BAJA (la descarga, factor < 1): en una carga que se pasa por su
  // progresión no se recorta (2-nov-2026: el largo de 180’ bajaba a 165’ en una CARGA tras otra).
  if (!sube && (args.descarga !== undefined ? !args.descarga : factor >= 1)) return { resumen: resumen(actual), propuestas };

  // Lo que le toca a cada disciplina según el reparto del mapa de esa semana.
  const porDisciplina = (xs: readonly SesionDelVolumen[]) => {
    const m = new Map<DisciplinaDelVolumen, number>();
    for (const x of xs) if (esDelVolumen(x.disciplina)) m.set(x.disciplina, (m.get(x.disciplina) ?? 0) + (x.duracionS ?? 0));
    return m;
  };
  const puesto = porDisciplina(enLaSemana);
  const falta = (d: DisciplinaDelVolumen) => objetivoS * ((args.horasDestino[d] ?? 0) / tDestino) - (puesto.get(d) ?? 0);
  const dias = new Set(args.diasLibres ?? [1, 2, 3, 4, 5, 6, 7]);

  // ── 1 · UNA SESIÓN MÁS (o una menos, en la descarga) ──
  // Subiendo: primero la que tiene MENOS sesiones de las que él suele poner
  // (`frecuencia`, su reparto en sesiones); después, la que más horas pierde
  // frente al reparto del mapa. Bajando: la que más se pasa del mapa.
  const cuantas = (d: string) => enLaSemana.filter((x) => x.disciplina === d).length;
  const leFaltaUna = (d: DisciplinaDelVolumen) => (args.frecuencia?.[d] ?? 0) > cuantas(d);
  const disciplinas = sube
    ? [
        ...DISCIPLINAS_DEL_VOLUMEN.filter(leFaltaUna).sort((a, b) => falta(b) - falta(a)),
        ...DISCIPLINAS_DEL_VOLUMEN.filter((d) => !leFaltaUna(d) && falta(d) > 0).sort((a, b) => falta(b) - falta(a)),
      ]
    : [...DISCIPLINAS_DEL_VOLUMEN].filter((d) => falta(d) < 0).sort((a, b) => falta(a) - falta(b));
  let puestas = 0;
  for (const d of disciplinas) {
    if (puestas >= p.sesionesMaximas) break;
    const gap = Math.abs(objetivoS - actual);
    if (gap <= margen) break;
    if (sube) {
      const hermana = hermanaDe(args.origen, d);
      if (!hermana || hermana.duracionS == null) continue;
      if (gap < p.umbralDeSesion * hermana.duracionS) continue;
      const dia = diaParaLaNueva(enLaSemana, d, dias);
      if (dia == null) continue;
      propuestas.push({ tipo: "nueva", hermana: hermana.id, dia, disciplina: d, duracionS: hermana.duracionS });
      actual += hermana.duracionS;
      puestas += 1;
    } else {
      const suaves = args.copias
        .filter((x) => x.disciplina === d && dias.has(x.dia) && esSuave(x) && !esTest(x) && x.duracionS != null)
        .sort((a, b) => Math.abs(a.duracionS! - gap) - Math.abs(b.duracionS! - gap) || a.dia - b.dia || a.id.localeCompare(b.id));
      const quitada = suaves[0];
      if (!quitada || quitada.duracionS! > gap * (1 + p.tolerancia) + margen) continue;
      propuestas.push({ tipo: "quitar", id: quitada.id, duracionS: quitada.duracionS! });
      actual -= quitada.duracionS!;
      puestas += 1;
    }
  }

  // ── 2 · LOS RODAJES: subir los cortos (bajar todos, en la descarga), en su grano ──
  const quitados = new Set(propuestas.flatMap((x) => (x.tipo === "quitar" ? [x.id] : [])));
  const rodajes = args.copias
    .filter((x) => !quitados.has(x.id) && dias.has(x.dia) && esRodajeDe(x) && x.duracionS != null && (sube ? !esLargo(x) : true))
    // Solo los que se saben cambiar (una pieza de tiempo: «4x22’ fáciles» no).
    .filter((x) => cambiarRodaje({ texto: cuerpo(x)!, disciplina: x.disciplina as DisciplineCode, deltaS: (sube ? 1 : -1) * (p.granoS[x.disciplina as DisciplineCode] ?? 300), duracionS: x.duracionS }) != null)
    .sort((a, b) => (sube ? falta(b.disciplina as DisciplinaDelVolumen) - falta(a.disciplina as DisciplinaDelVolumen) : 0) || a.duracionS! - b.duracionS! || a.dia - b.dia);
  const delta = new Map<string, number>();
  // Subiendo, el techo es sobre su sesión de ORIGEN (lo que ya subió por su serie cuenta), y sobre lo
  // que ESCRIBE (`medidaDelTexto`, la medida de su techo), no sobre su hueco: «25’ continuos» tras la
  // fuerza en un hueco de 50’ subía a 35’ (+40 %) dentro del +20 % de los 50’ (2-nov-2026).
  const enElOrigen = new Map(args.origen.map((x) => [x.id, x] as const));
  const medida = (x: SesionDelVolumen | undefined): number | null => {
    const c = x ? cuerpo(x) : null;
    return c && esDelVolumen(x!.disciplina) ? medidaDelTexto(c, x!.disciplina) : null;
  };
  const seguir = () => (sube ? objetivoS - actual > 0 : Math.abs(objetivoS - actual) > margen);
  for (let vuelta = 0; vuelta < 20 && seguir(); vuelta++) {
    let movido = false;
    for (const r of rodajes) {
      if (!seguir()) break;
      const gap = objetivoS - actual;
      const disciplina = r.disciplina as DisciplineCode;
      const grano = p.granoS[disciplina] ?? 300;
      const paso = sube ? grano : -grano;
      const ya = delta.get(r.id) ?? 0;
      if (sube) {
        // Sin pasarse del objetivo, y dentro de su techo medido.
        if (paso > gap) continue;
        const deOrigen = enElOrigen.get(r.id);
        const mOrigen = medida(deOrigen);
        const mCopia = medida(r);
        const [base, ahora] = mOrigen != null && mCopia != null ? [mOrigen, mCopia] : [deOrigen?.duracionS ?? r.duracionS!, r.duracionS!];
        if (ahora + ya + paso > base * (1 + techoDe(disciplina, base, p.techo)) + 1e-6) continue;
      } else {
        if (Math.abs(ya + paso) > r.duracionS! * p.bajadaMaxima + 1e-6) continue;
        // No pasarse: un paso que deja más lejos del objetivo no se da.
        if (Math.abs(gap - paso) > Math.abs(gap)) continue;
      }
      delta.set(r.id, ya + paso);
      actual += paso;
      movido = true;
    }
    if (!movido) break;
  }
  for (const r of rodajes) {
    const d = delta.get(r.id);
    if (!d) continue;
    const libre = partirLibre(r.titulo!);
    const c = cambiarRodaje({ texto: libre.cuerpo, disciplina: r.disciplina as DisciplineCode, deltaS: d, duracionS: r.duracionS, distanciaM: r.distanciaM });
    if (!c) {
      actual -= d;
      continue;
    }
    propuestas.push({ tipo: "rodaje", id: r.id, titulo: libre.volver(c.texto), duracionS: c.duracionS, distanciaM: c.distanciaM, deltaS: d });
  }
  return { resumen: resumen(actual), propuestas };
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
  const r = huecos
    .filter((h) => h.disciplina === "natacion" && (h.duracionPedidaS ?? 0) > 0 && (h.distanciaPedidaM ?? 0) > 0)
    .map((h) => h.duracionPedidaS! / h.distanciaPedidaM!)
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
