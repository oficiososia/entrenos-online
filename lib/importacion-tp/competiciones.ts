/**
 * EL DETECTOR DE COMPETICIONES — de una importación de TrainingPeaks (las filas
 * del `workouts.csv` y los ficheros de actividad .FIT de UN atleta), los días
 * en que probablemente compitió, con su tipo, su duración, las señales que lo
 * dicen y una confianza.
 *
 * El export de TP no trae ni carreras, ni eventos del calendario, ni
 * prioridades (medido: `docs/investigacion/competiciones-y-carga-desde-tp.md`
 * §1). Lo llama `pasada-en-seco.ts` (la tarjeta de cada atleta las enseña y de
 * ahí salen las que se guardan, `competiciones-core.ts`). Puro: sin BD, sin
 * reloj, sin red.
 *
 * ## Las dos señales (las que acertaron, §3 del análisis)
 *
 * 1. **Cadena multideporte** (`cadena_multideporte`): ficheros del mismo día
 *    seguidos, cada uno empieza a 0-`transicionMaxMin` del final del anterior,
 *    el primero es de nado o de carrera y hay bici. Sale de las HORAS de
 *    inicio y fin de los .FIT (el CSV no las tiene). Empieza por nado →
 *    triatlón; por carrera → duatlón. Con la carrera detrás de la bici
 *    (N-B-C, C-B-C) la confianza es ALTA; sin ella (N-B, C-B: un tramo que el
 *    reloj no grabó, o un entreno) es MEDIA. Los «brick» de entreno empiezan
 *    por bici o tienen huecos de 10-15 min, y se quedan fuera.
 * 2. **Carrera a pie rápida sin planificar** (`carrera_rapida_sin_plan`): una
 *    fila hecha de carrera a pie, sin nada planificado, con su velocidad media
 *    en el percentil `percentilVelocidad` o más de SUS carreras de al menos
 *    `carreraMinimaMin` (lo que el atleta corre más rápido en todo lo
 *    importado). Por su duración: ≥ `carreraSostenidaMin` → ALTA (sostener ese
 *    ritmo media hora sin plan es una prueba: los tres 10K del análisis);
 *    entre `carreraCortaMin` y eso → MEDIA (5K, carreras cortas, a veces un
 *    test); por debajo → BAJA (3 km: puede ser un test).
 *
 * Una competición por día: si ese día hay cadena, manda la cadena (tipo y
 * duración) y la carrera rápida se suma como señal; la confianza es la más
 * alta de las dos.
 *
 * ## Lo que NO se usa (descartado al medir, §3)
 *
 * Las palabras del título («carrera» es *correr*, «sprints» son series), el
 * `IF ≥ 0,9` de TP (su IF de carrera está desplazado), el RPE (marca entrenos
 * duros) y el taper (en las sprint la semana previa no baja). Ninguna entra
 * aquí, ni para decidir ni para subir la confianza.
 *
 * ## Los parámetros
 *
 * Todos en `PARAMETROS_DE_COMPETICIONES`, con nombre y **a calibrar**: salen
 * de dos temporadas de UN triatleta. Se pueden pasar otros sin tocar el código.
 *
 * Límite conocido: un reloj en modo triatlón que grabe la prueba en UN solo
 * fichero multideporte llega sin deporte (`deporteDeFit` → null) y no forma
 * cadena; la carrera rápida, si la hay, sí sale.
 */

import type { FilaTp } from "./filas";

export type TipoDeCompeticion = "triatlon" | "duatlon" | "carrera_a_pie";
export type Confianza = "alta" | "media" | "baja";
export type SenalDeCompeticion = "cadena_multideporte" | "carrera_rapida_sin_plan";

export interface Competicion {
  /** `AAAA-MM-DD`, el día local. */
  dia: string;
  tipo: TipoDeCompeticion;
  /** Del primer inicio al último final (cadena) o la duración de la fila (carrera). */
  duracionMin: number;
  /** Los tramos en orden: N nado, B bici, C carrera («N-B-C»). */
  tramos: string;
  senales: SenalDeCompeticion[];
  confianza: Confianza;
}

/** Los umbrales del detector: TODOS a calibrar (salen de dos temporadas de un triatleta). */
export interface ParametrosDeCompeticiones {
  /** Hueco máximo entre el final de un fichero y el inicio del siguiente para que sean una cadena (min). */
  transicionMaxMin: number;
  /** Solape máximo tolerado (relojes que cierran tarde): un hueco de hasta −esto sigue siendo cadena (min). */
  solapeMaxMin: number;
  /** Percentil de velocidad de sus carreras a partir del cual una carrera es «rápida». */
  percentilVelocidad: number;
  /** Carreras que entran en el percentil: al menos estos minutos… */
  carreraMinimaMin: number;
  /** …y estos metros. */
  carreraMinimaM: number;
  /** Más rápido que esto (m/s) no es una carrera a pie creíble (GPS, bici mal etiquetada). */
  velocidadMaximaCreible: number;
  /** Con menos carreras que estas el percentil no dice nada y la señal no dispara. */
  carrerasMinimasParaPercentil: number;
  /** Carrera rápida sin plan de al menos estos minutos → confianza alta. */
  carreraSostenidaMin: number;
  /** Carrera rápida sin plan de menos de estos minutos → confianza baja. */
  carreraCortaMin: number;
}

export const PARAMETROS_DE_COMPETICIONES: Readonly<ParametrosDeCompeticiones> = {
  transicionMaxMin: 5,
  solapeMaxMin: 20,
  percentilVelocidad: 0.95,
  carreraMinimaMin: 8,
  carreraMinimaM: 1000,
  velocidadMaximaCreible: 6.2,
  carrerasMinimasParaPercentil: 20,
  carreraSostenidaMin: 25,
  carreraCortaMin: 12,
};

/** Lo que el detector mira de un fichero .FIT (`EntrenoLeido`). */
export interface FicheroParaDetectar {
  dia: string;
  inicioMs: number;
  /** Vocabulario de Strava (`Ride`, `Run`, `Swim`…); null = multideporte o genérico. */
  deporte: string | null;
  duracionS: number | null;
}

/** Lo que mira de una fila del CSV. */
export type FilaParaDetectar = Pick<FilaTp, "dia" | "tipo" | "planificado" | "hecho">;

type Tramo = "N" | "B" | "C";

const TRAMO_DEL_FIT: Readonly<Record<string, Tramo>> = {
  Swim: "N",
  Ride: "B",
  MountainBikeRide: "B",
  GravelRide: "B",
  Run: "C",
  TrailRun: "C",
};

const ORDEN_DE_CONFIANZA: Readonly<Record<Confianza, number>> = { baja: 0, media: 1, alta: 2 };

export function confianzaMayor(a: Confianza, b: Confianza): Confianza {
  return ORDEN_DE_CONFIANZA[a] >= ORDEN_DE_CONFIANZA[b] ? a : b;
}

const finMs = (f: FicheroParaDetectar) => f.inicioMs + (f.duracionS ?? 0) * 1000;

/** Las cadenas multideporte de los ficheros (ver la cabecera, señal 1). */
export function cadenasMultideporte(
  ficheros: readonly FicheroParaDetectar[],
  p: ParametrosDeCompeticiones = PARAMETROS_DE_COMPETICIONES,
): Competicion[] {
  // El mismo fichero en dos ZIP (rangos solapados) es uno.
  const vistos = new Set<string>();
  const porDia = new Map<string, FicheroParaDetectar[]>();
  for (const f of ficheros) {
    const k = `${f.inicioMs}|${f.duracionS ?? ""}|${f.deporte ?? ""}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    porDia.set(f.dia, [...(porDia.get(f.dia) ?? []), f]);
  }

  const out: Competicion[] = [];
  for (const [dia, delDia] of porDia) {
    const xs = [...delDia].sort((a, b) => a.inicioMs - b.inicioMs);
    const cadenas: FicheroParaDetectar[][] = [];
    let actual: FicheroParaDetectar[] = [xs[0]];
    for (const f of xs.slice(1)) {
      const huecoMin = (f.inicioMs - finMs(actual[actual.length - 1])) / 60_000;
      if (huecoMin <= p.transicionMaxMin && huecoMin >= -p.solapeMaxMin) actual.push(f);
      else {
        cadenas.push(actual);
        actual = [f];
      }
    }
    cadenas.push(actual);

    for (const c of cadenas) {
      const tramos = c.flatMap((f) => (f.deporte && TRAMO_DEL_FIT[f.deporte] ? [TRAMO_DEL_FIT[f.deporte]] : []));
      if (new Set(tramos).size < 2) continue;
      if (tramos[0] !== "N" && tramos[0] !== "C") continue;
      const bici = tramos.indexOf("B");
      if (bici < 0) continue;
      const completa = tramos.indexOf("C", bici + 1) > bici;
      out.push({
        dia,
        tipo: tramos[0] === "N" ? "triatlon" : "duatlon",
        duracionMin: Math.round((finMs(c[c.length - 1]) - c[0].inicioMs) / 60_000),
        tramos: tramos.join("-"),
        senales: ["cadena_multideporte"],
        confianza: completa ? "alta" : "media",
      });
    }
  }
  return out;
}

const esCarreraAPie = (tipo: string) => tipo.trim().toLowerCase() === "run";

/** Velocidad media de una fila hecha (m/s), de su distancia y su duración. */
function velocidad(f: FilaParaDetectar): number | null {
  const h = f.hecho;
  if (!h || !h.distanciaM || h.duracionH <= 0) return null;
  return h.distanciaM / (h.duracionH * 3600);
}

/** El percentil `q` (0-1) de unos valores: el de la posición ⌊q·n⌋ ordenados. */
export function percentil(valores: readonly number[], q: number): number | null {
  if (valores.length === 0) return null;
  const s = [...valores].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

/** Las carreras a pie rápidas sin planificar (ver la cabecera, señal 2). */
export function carrerasRapidasSinPlan(
  filas: readonly FilaParaDetectar[],
  p: ParametrosDeCompeticiones = PARAMETROS_DE_COMPETICIONES,
): Competicion[] {
  const carreras = filas.filter((f) => {
    if (!esCarreraAPie(f.tipo) || !f.hecho) return false;
    const v = velocidad(f);
    return (
      v !== null &&
      v <= p.velocidadMaximaCreible &&
      f.hecho.duracionH * 60 >= p.carreraMinimaMin &&
      (f.hecho.distanciaM ?? 0) >= p.carreraMinimaM
    );
  });
  if (carreras.length < p.carrerasMinimasParaPercentil) return [];
  const umbral = percentil(
    carreras.map((f) => velocidad(f)!),
    p.percentilVelocidad,
  );
  if (umbral === null) return [];

  return carreras
    .filter((f) => f.planificado === null && velocidad(f)! >= umbral)
    .map((f) => {
      const minutos = f.hecho!.duracionH * 60;
      const confianza: Confianza =
        minutos >= p.carreraSostenidaMin ? "alta" : minutos < p.carreraCortaMin ? "baja" : "media";
      return {
        dia: f.dia,
        tipo: "carrera_a_pie" as const,
        duracionMin: Math.round(minutos),
        tramos: "C",
        senales: ["carrera_rapida_sin_plan" as const],
        confianza,
      };
    });
}

/**
 * Las competiciones probables de UN atleta, una por día y en orden de fecha.
 * `filas` son sus filas del CSV (todas: también la copia de una sesión
 * duplicada, que es la que va sin plan); `ficheros`, sus .FIT.
 */
export function detectarCompeticiones(
  filas: readonly FilaParaDetectar[],
  ficheros: readonly FicheroParaDetectar[],
  p: ParametrosDeCompeticiones = PARAMETROS_DE_COMPETICIONES,
): Competicion[] {
  const porDia = new Map<string, Competicion>();
  // La cadena primero: si un día tiene cadena, manda ella. Dos el mismo día: la más larga.
  for (const c of cadenasMultideporte(ficheros, p)) {
    const ya = porDia.get(c.dia);
    if (!ya || c.duracionMin > ya.duracionMin) porDia.set(c.dia, c);
  }
  for (const r of carrerasRapidasSinPlan(filas, p)) {
    const ya = porDia.get(r.dia);
    if (!ya) porDia.set(r.dia, r);
    else if (ya.tipo !== "carrera_a_pie") {
      porDia.set(r.dia, {
        ...ya,
        senales: ya.senales.includes(r.senales[0]) ? ya.senales : [...ya.senales, ...r.senales],
        confianza: confianzaMayor(ya.confianza, r.confianza),
      });
    } else if (r.duracionMin > ya.duracionMin) porDia.set(r.dia, r);
  }
  return [...porDia.values()].sort((a, b) => a.dia.localeCompare(b.dia));
}
