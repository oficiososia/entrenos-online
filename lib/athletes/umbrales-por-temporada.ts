/**
 * LOS UMBRALES DE CADA TEMPORADA, sacados del propio histórico — lo puro.
 *
 * Decisión del entrenador (20-oct-2026, `docs/investigacion/competiciones-y-carga-desde-tp.md`
 * §6 F6 y su decisión 4): la carga del histórico importado se calcula con los
 * umbrales DE ESA TEMPORADA, no con los de hoy. Con dos años de progresión, el
 * umbral de hoy infravalora la carga del primero; y un atleta recién importado,
 * sin umbrales, sale con 0 sesiones con TSS (con solo la FC, el CTL a la mitad).
 *
 * Por temporada (`temporadaDe`, el corte de `lib/importacion-tp/temporada.ts`:
 * la temporada es solo la VENTANA sobre la línea continua de actividades):
 *
 *   · FC máx y umbral: el MISMO cálculo de la ficha (`max-hr.ts` +
 *     `threshold-hr.ts`, espejo de la app del atleta) sobre las sesiones de la
 *     temporada, con el fin de la ventana en su última actividad.
 *   · FTP: el de cada salida es `FTP_DE_20_MIN` × el mejor 20 min de los
 *     `VENTANA_FTP_DIAS` días que acaban en ella (streams + MMP de los .FIT de
 *     TrainingPeaks; solo bici: la potencia de carrera no entra), y el de la
 *     temporada, su media por tiempo. No el pico del año (ver `ftpDeLaTemporada`).
 *   · Ritmo umbral de carrera: la mejor carrera sostenida de 25-70 min y ≥ 5 km
 *     × `RITMO_DE_LA_MEJOR_CARRERA` (una 8-10K va algo más rápida que el umbral).
 *   · CSS: la que llevaba TrainingPeaks esa temporada, implícita en el IF de sus
 *     nados (IF = CSS / ritmo, así que CSS = IF × ritmo). Solo si es COHERENTE
 *     (la dispersión entre nados ≤ `DISPERSION_MAXIMA_CSS`): un IF de pulso no
 *     da un ritmo y se descarta. Sin nados con IF, no hay CSS: no se inventa.
 *
 * Cada valor lleva su respaldo en palabras («3:10/km de su mejor carrera…»); el que
 * el histórico no sostiene sale `null` con su porqué. Nunca un número de relleno.
 *
 * Los umbrales de HOY (`athlete_physiology`) no se tocan: esto se guarda aparte
 * (`athlete_physiology_temporadas`, migración 20261020230000) y el TSS de una
 * actividad usa el de la temporada que cubre su día (`getUmbralesPorFecha`,
 * `lib/actividades/metrics-sql.ts`). Lo que el entrenador corrige a mano
 * (`corregidos`) se respeta al volver a calcular (`fundirConLoCorregido`).
 *
 * Puro. Lo llaman `umbrales-por-temporada-queries.ts` y su test.
 */
import type { Actividad } from "@/lib/actividades/fusion";
import { sportToDiscipline } from "@/lib/actividades/discipline";
import { curvaDelRango, toMmpInputs } from "@/lib/actividades/curva-de-potencia";
import { computeMmp } from "@/lib/actividades/mmp";
import type { MmpGuardada } from "@/lib/actividades/mmp-guardada";
import { temporadaDe, CORTE_DE_TEMPORADA, type CorteDeTemporada } from "@/lib/importacion-tp/temporada";
import { estimacionPrincipal, estimarMaxHr } from "./max-hr";
import { estimarUmbralHr, normalizarSexo } from "./threshold-hr";
import type { ColumnaDelTss } from "./umbrales-con-fecha";

/* --------------------------------------------- Parámetros (no verdades) --- */

/** FTP = este factor × la mejor potencia de 20 min (el test de 20 min clásico, Allen y Coggan). */
export const FTP_DE_20_MIN = 0.95;
/**
 * Días de la ventana del FTP: el de cada salida sale del mejor 20 min de los
 * días que acaban en ella (la misma ventana del «Modelo de potencia, 90 días»
 * de la pestaña Carga). El FTP de la temporada es la media de esos, por tiempo.
 */
export const VENTANA_FTP_DIAS = 90;
/** Salidas con potencia mínimas en la temporada para dar FTP. */
export const MINIMO_SALIDAS_CON_POTENCIA = 3;
/** Umbral = ritmo de la mejor carrera sostenida × esto (s/km: más grande = más lento). */
export const RITMO_DE_LA_MEJOR_CARRERA = 1.03;
/** La carrera sostenida que cuenta: duración y distancia mínimas. */
export const CARRERA_SOSTENIDA = { minS: 25 * 60, maxS: 70 * 60, minM: 5000 } as const;
/** Por encima de esto (m/s, 2:41/km) es GPS roto, no una carrera. */
export const VELOCIDAD_IMPOSIBLE_CARRERA = 6.2;
/** Carreras mínimas en la temporada para dar ritmo umbral. */
export const MINIMO_CARRERAS = 5;
/** Nados con IF de TrainingPeaks mínimos para dar CSS. */
export const MINIMO_NADOS_CON_IF = 5;
/** Nados más cortos no entran en la CSS (el ritmo de 100 m sale ruidoso). */
export const NADO_MINIMO_M = 300;
/** Recorrido intercuartílico / mediana de la CSS implícita: por encima, el IF no era de ritmo. */
export const DISPERSION_MAXIMA_CSS = 0.05;

/* ------------------------------------------------------------- Tipos --- */

/** Los cinco valores del TSS, con los nombres de las columnas de la base. */
export type ValoresDeUmbral = Record<ColumnaDelTss, number | null>;

export const COLUMNAS_DEL_TSS: readonly ColumnaDelTss[] = [
  "ftp_watts",
  "threshold_pace_s_per_km",
  "css_swim_s_per_100m",
  "threshold_hr",
  "max_hr",
];

/** Los umbrales calculados de UNA temporada. */
export interface UmbralesDeTemporada {
  /** «24/25». */
  etiqueta: string;
  /** Primer día que cubre (el de la temporada). */
  desde: string;
  /** Último día que cubre: la última actividad de la temporada (no más allá: lo de después va con los de hoy). */
  hasta: string;
  valores: ValoresDeUmbral;
  /** De qué sale cada valor, o por qué no hay. */
  respaldo: Record<ColumnaDelTss, string>;
}

export interface EntradaUmbralesPorTemporada {
  /** Las actividades del atleta, ya fundidas, CON el detalle `streams` (para la curva). */
  actividades: readonly Actividad[];
  /** La MMP guardada de las salidas de TrainingPeaks, por `trainingpeaks_id`. */
  mmpTp?: ReadonlyMap<string, MmpGuardada>;
  /** El IF de TrainingPeaks de cada nado importado, por `trainingpeaks_id`. */
  ifTp?: ReadonlyMap<string, number>;
  /** `athletes.gender`, texto libre. */
  sexo: unknown;
  corte?: CorteDeTemporada;
}

/* -------------------------------------------------------------- Ayudas --- */

const dia = (a: Pick<Actividad, "start_date_local">) => a.start_date_local.slice(0, 10);

const MES = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
function fechaCorta(d: string): string {
  return MES.format(new Date(`${d}T00:00:00Z`)).replace(/\./g, "");
}

function ritmo(s: number): string {
  const r = Math.round(s);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`;
}

function cuantil(ordenados: readonly number[], q: number): number {
  const i = (ordenados.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return ordenados[lo] + (ordenados[hi] - ordenados[lo]) * (i - lo);
}

/* ------------------------------------------------------- Por disciplina --- */

/** El mejor 20 min de UNA salida en bici con potencia: de su stream, o de la MMP de su .FIT. */
interface VeinteMinutos {
  dia: string;
  vatios: number;
  /** Tiempo en movimiento: el peso de la salida en la media. */
  pesoS: number;
}

const VEINTE_MIN_S = 1200;

/** Los mejores 20 min de cada salida en bici que los tiene (todas las temporadas: la ventana cruza el corte). */
function veintesDeLasSalidas(e: EntradaUmbralesPorTemporada): VeinteMinutos[] {
  const mmpTp = e.mmpTp ?? new Map();
  const out: VeinteMinutos[] = [];
  for (const a of e.actividades) {
    if (sportToDiscipline(a.sport_type) !== "ciclismo") continue;
    const stream = toMmpInputs([a]);
    let w: number | null = null;
    if (stream.length > 0) {
      const p = computeMmp(stream, [VEINTE_MIN_S])[0];
      // Sin 20 min de serie, `computeMmp` da 0. NO se cuentan muestras: con la
      // «grabación inteligente» una hora son ~900 (26-oct-2026).
      if (p && !p.degraded && p.max_watts > 0) w = p.max_watts;
    } else if (a.trainingpeaks_id) {
      const v = mmpTp.get(a.trainingpeaks_id)?.[String(VEINTE_MIN_S)];
      if (typeof v === "number" && v > 0) w = v;
    }
    if (w != null) out.push({ dia: dia(a), vatios: w, pesoS: Math.max(1, a.moving_time_s ?? 0) });
  }
  return out.sort((x, y) => x.dia.localeCompare(y.dia));
}

function restarDias(d: string, n: number): string {
  const f = new Date(`${d}T00:00:00Z`);
  f.setUTCDate(f.getUTCDate() - n);
  return f.toISOString().slice(0, 10);
}

/**
 * El FTP de la temporada: el de CADA salida (`FTP_DE_20_MIN` × el mejor 20 min
 * de los `VENTANA_FTP_DIAS` días que acaban en ella, la misma ventana que el
 * «Modelo de potencia, 90 días» de la pestaña Carga), promediado por tiempo sobre las
 * salidas de la temporada. NO el 95 % del mejor 20 min de los doce meses: el
 * máximo de un año es el pico de forma, y aplicado a toda la temporada mide los
 * meses lejos del pico con un FTP que el atleta no tenía (medido 20-oct-2026:
 * 367 W con el máximo frente a 351 W así, con su mejor 20 min de los últimos
 * 90 días en 344 W).
 */
function ftpDeLaTemporada(
  e: EntradaUmbralesPorTemporada,
  veintes: readonly VeinteMinutos[],
  desde: string,
  hasta: string,
): { valor: number | null; respaldo: string } {
  const curva = curvaDelRango(e.actividades, desde, hasta, e.mmpTp ?? new Map());
  if (curva.salidas === 0) return { valor: null, respaldo: "sin salidas en bici" };
  if (curva.conPotencia < MINIMO_SALIDAS_CON_POTENCIA) {
    return { valor: null, respaldo: `${curva.conPotencia} salidas con potencia (faltan ${MINIMO_SALIDAS_CON_POTENCIA})` };
  }
  const deLaTemporada = veintes.filter((v) => v.dia >= desde && v.dia <= hasta);
  if (deLaTemporada.length === 0) return { valor: null, respaldo: "ninguna salida con 20 min de potencia" };

  let suma = 0;
  let peso = 0;
  let minimo = Infinity;
  let maximo = -Infinity;
  for (const s of deLaTemporada) {
    const inicio = restarDias(s.dia, VENTANA_FTP_DIAS);
    let mejor = 0;
    for (const v of veintes) {
      if (v.dia > s.dia) break;
      if (v.dia >= inicio && v.vatios > mejor) mejor = v.vatios;
    }
    const ftp = FTP_DE_20_MIN * mejor;
    suma += ftp * s.pesoS;
    peso += s.pesoS;
    minimo = Math.min(minimo, ftp);
    maximo = Math.max(maximo, ftp);
  }
  const pico = deLaTemporada.reduce((m, v) => (v.vatios > m.vatios ? v : m));
  const valor = Math.round(suma / peso);
  const tramo = Math.round(minimo) === Math.round(maximo) ? "" : ` (de ${Math.round(minimo)} a ${Math.round(maximo)} W)`;
  return {
    valor,
    respaldo:
      `${Math.round(FTP_DE_20_MIN * 100)} % del mejor 20 min de los ${VENTANA_FTP_DIAS} días previos, ` +
      `media de ${deLaTemporada.length} salidas${tramo}; pico ${Math.round(pico.vatios)} W, ${fechaCorta(pico.dia)}`,
  };
}

function ritmoDeLaTemporada(
  carreras: readonly Actividad[],
): { valor: number | null; respaldo: string } {
  if (carreras.length < MINIMO_CARRERAS) {
    return { valor: null, respaldo: `${carreras.length} carreras (faltan ${MINIMO_CARRERAS})` };
  }
  let mejor: { sPorKm: number; a: Actividad } | null = null;
  for (const a of carreras) {
    const t = a.moving_time_s ?? 0;
    const d = a.distance_m ?? 0;
    if (t < CARRERA_SOSTENIDA.minS || t > CARRERA_SOSTENIDA.maxS || d < CARRERA_SOSTENIDA.minM) continue;
    if (d / t >= VELOCIDAD_IMPOSIBLE_CARRERA) continue;
    const sPorKm = t / (d / 1000);
    if (!mejor || sPorKm < mejor.sPorKm) mejor = { sPorKm, a };
  }
  if (!mejor) return { valor: null, respaldo: "ninguna carrera de 25-70 min y 5 km" };
  const km = ((mejor.a.distance_m ?? 0) / 1000).toFixed(1).replace(".", ",");
  return {
    valor: Math.round(mejor.sPorKm * RITMO_DE_LA_MEJOR_CARRERA),
    respaldo: `${ritmo(mejor.sPorKm)}/km de su mejor carrera (${km} km, ${fechaCorta(dia(mejor.a))}) + ${Math.round((RITMO_DE_LA_MEJOR_CARRERA - 1) * 100)} %`,
  };
}

function cssDeLaTemporada(
  nados: readonly Actividad[],
  ifTp: ReadonlyMap<string, number>,
): { valor: number | null; respaldo: string } {
  const implicitas: number[] = [];
  for (const a of nados) {
    const ifn = a.trainingpeaks_id ? ifTp.get(a.trainingpeaks_id) : undefined;
    const t = a.moving_time_s ?? 0;
    const d = a.distance_m ?? 0;
    if (ifn == null || !(ifn > 0.3) || t <= 0 || d < NADO_MINIMO_M) continue;
    implicitas.push(ifn * (t / (d / 100)));
  }
  if (implicitas.length < MINIMO_NADOS_CON_IF) {
    return {
      valor: null,
      respaldo: nados.length === 0 ? "sin nados" : `${implicitas.length} nados con IF de TrainingPeaks (faltan ${MINIMO_NADOS_CON_IF})`,
    };
  }
  implicitas.sort((x, y) => x - y);
  const mediana = cuantil(implicitas, 0.5);
  const dispersion = (cuantil(implicitas, 0.75) - cuantil(implicitas, 0.25)) / mediana;
  if (dispersion > DISPERSION_MAXIMA_CSS) {
    return { valor: null, respaldo: "el IF de sus nados no es de ritmo" };
  }
  return {
    valor: Math.round(mediana),
    respaldo: `la de TrainingPeaks (IF de ${implicitas.length} nados)`,
  };
}

function fcDeLaTemporada(
  actividades: readonly Actividad[],
  hasta: string,
  sexo: unknown,
): { max: number | null; umbral: number | null; respaldoMax: string; respaldoUmbral: string } {
  const conPulso = actividades
    .filter((a) => a.max_heartrate != null)
    .map((a) => ({
      sportType: a.sport_type,
      maxHeartrate: a.max_heartrate,
      startDateLocal: a.start_date_local,
      movingTimeS: a.moving_time_s,
    }));
  const est = estimacionPrincipal(estimarMaxHr(conPulso, new Date(`${hasta}T23:59:59`)));
  if (!est || (est.disciplina !== "carrera" && est.disciplina !== "ciclismo")) {
    const r = "pocas sesiones con pulso";
    return { max: null, umbral: null, respaldoMax: r, respaldoUmbral: r };
  }
  const de = est.disciplina === "carrera" ? "carrera" : "bici";
  const puesto = est.respaldo.length === 1 ? "la más alta" : `${est.respaldo.length}.ª más alta`;
  const respaldoMax = `${puesto} de ${est.actividadesConsideradas} sesiones de ${de}`;
  const u = estimarUmbralHr(est.lpm, normalizarSexo(sexo));
  return {
    max: est.lpm,
    umbral: u && u.lpm < est.lpm ? u.lpm : null,
    respaldoMax,
    respaldoUmbral: u ? `${Math.round(u.porcentajeLt2 * 100)} % de la FC máx ${est.lpm}` : "sin FC máx",
  };
}

/* ------------------------------------------------------------ El cálculo --- */

/**
 * Los umbrales de cada temporada con actividades, de la más vieja a la más
 * nueva. Una temporada sin nada que sostenga ningún valor sale igual (con sus
 * porqués): la ficha la enseña para que el entrenador la rellene.
 */
export function umbralesPorTemporada(e: EntradaUmbralesPorTemporada): UmbralesDeTemporada[] {
  const corte = e.corte ?? CORTE_DE_TEMPORADA;
  const porTemporada = new Map<string, { etiqueta: string; inicio: string; fin: string; acts: Actividad[] }>();
  for (const a of e.actividades) {
    const t = temporadaDe(dia(a), corte);
    const g = porTemporada.get(t.inicio) ?? { etiqueta: t.etiqueta, inicio: t.inicio, fin: t.fin, acts: [] };
    g.acts.push(a);
    porTemporada.set(t.inicio, g);
  }

  const veintes = veintesDeLasSalidas(e);
  const out: UmbralesDeTemporada[] = [];
  for (const g of [...porTemporada.values()].sort((x, y) => x.inicio.localeCompare(y.inicio))) {
    const hasta = g.acts.reduce((m, a) => (dia(a) > m ? dia(a) : m), g.inicio);
    const carreras = g.acts.filter((a) => sportToDiscipline(a.sport_type) === "carrera");
    const nados = g.acts.filter((a) => sportToDiscipline(a.sport_type) === "natacion");
    const ftp = ftpDeLaTemporada(e, veintes, g.inicio, hasta);
    const pace = ritmoDeLaTemporada(carreras);
    const css = cssDeLaTemporada(nados, e.ifTp ?? new Map());
    const fc = fcDeLaTemporada(g.acts, hasta, e.sexo);
    out.push({
      etiqueta: g.etiqueta,
      desde: g.inicio,
      hasta,
      valores: {
        ftp_watts: ftp.valor,
        threshold_pace_s_per_km: pace.valor,
        css_swim_s_per_100m: css.valor,
        threshold_hr: fc.umbral,
        max_hr: fc.max,
      },
      respaldo: {
        ftp_watts: ftp.respaldo,
        threshold_pace_s_per_km: pace.respaldo,
        css_swim_s_per_100m: css.respaldo,
        threshold_hr: fc.respaldoUmbral,
        max_hr: fc.respaldoMax,
      },
    });
  }
  return out;
}

/* --------------------------------------------------- Con lo ya guardado --- */

/** Una fila guardada de `athlete_physiology_temporadas` (lo que la fusión necesita). */
export interface TemporadaGuardada {
  desde: string;
  valores: ValoresDeUmbral;
  /** Las columnas que el entrenador corrigió a mano: no se recalculan. */
  corregidos: readonly ColumnaDelTss[];
}

/**
 * Lo calculado de nuevo, sin pisar lo que el entrenador corrigió en la misma
 * temporada (casan por `desde`). Devuelve las filas a escribir.
 */
export function fundirConLoCorregido(
  calculadas: readonly UmbralesDeTemporada[],
  guardadas: readonly TemporadaGuardada[],
): Array<UmbralesDeTemporada & { corregidos: ColumnaDelTss[] }> {
  const porDesde = new Map(guardadas.map((g) => [g.desde, g]));
  return calculadas.map((c) => {
    const g = porDesde.get(c.desde);
    if (!g || g.corregidos.length === 0) return { ...c, corregidos: [] };
    const valores = { ...c.valores };
    const respaldo = { ...c.respaldo };
    for (const col of g.corregidos) {
      valores[col] = g.valores[col];
      respaldo[col] = "a mano";
    }
    return { ...c, valores, respaldo, corregidos: [...g.corregidos] };
  });
}

/** ¿Vale un valor tecleado para esa columna? `null` si vale; si no, el error. */
export function comprobarValor(col: ColumnaDelTss, v: number | null): string | null {
  if (v == null) return null;
  if (!Number.isInteger(v)) return "Tiene que ser un número entero.";
  const rango: Record<ColumnaDelTss, [number, number, string]> = {
    ftp_watts: [50, 600, "FTP entre 50 y 600 W"],
    threshold_pace_s_per_km: [150, 600, "ritmo entre 2:30 y 10:00 /km"],
    css_swim_s_per_100m: [55, 240, "CSS entre 0:55 y 4:00 /100 m"],
    threshold_hr: [80, 230, "FC umbral entre 80 y 230"],
    max_hr: [100, 240, "FC máx entre 100 y 240"],
  };
  const [lo, hi, txt] = rango[col];
  return v < lo || v > hi ? `Fuera de rango: ${txt}.` : null;
}
