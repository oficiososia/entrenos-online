/**
 * LA FC DEL HISTÓRICO, COMO PROPUESTA en la ficha del atleta (importador de
 * TrainingPeaks, F3 — `docs/specs/importador-tp-atletas/propuesta.md` §3.3).
 *
 * El cálculo NO es de aquí: es el de la app del atleta, copiado ESPEJO
 * (`max-hr.ts`: la 3.ª más alta de los últimos 12 meses, mínimo 8 sesiones,
 * nado fuera; `threshold-hr.ts`: el umbral por anclas de %FCmáx según sexo).
 * Este módulo solo decide tres cosas que son de la ficha del entrenador:
 *
 * 1. **El «hoy» de la ventana es la ÚLTIMA ACTIVIDAD** (`finDeLaVentana`). Un
 *    histórico importado que acaba hace meses tiene que dar propuesta: con el
 *    reloj de hoy, un export de TrainingPeaks que llega a julio vería solo un
 *    trozo de su año. Para quien entrena a diario es lo mismo que «hoy».
 * 2. **Qué se propone y qué no** (`proponerFc`): un campo VACÍO se propone (con
 *    botón); uno lleno NUNCA se pisa, y si difiere del histórico en
 *    `DIFERENCIA_MINIMA_LPM` o más solo se dice. Misma regla que la app del
 *    atleta (`entrenos-atleta/app/(app)/zonas/max-hr-suggestion.tsx`), y como
 *    allí el umbral sale del máximo ESTIMADO, no del guardado.
 * 3. **El respaldo en palabras** (`textoDelRespaldo`): de qué sale la cifra.
 *
 * Puro: sin BD ni reloj (el «ahora» entra como argumento). Lo llaman la lectura
 * (`fc-del-historico-queries.ts`) y la ficha (`app/(app)/athletes/[id]/fc-del-historico.tsx`).
 */

import {
  estimacionPrincipal,
  estimarMaxHr,
  PARAMETROS_MAX_HR_POR_DEFECTO,
  type ActividadConPulso,
} from "./max-hr";
import { estimarUmbralHr, normalizarSexo, type SexoAtleta } from "./threshold-hr";

/** Por debajo de esto, un valor guardado y el del histórico «son el mismo». Parámetro, no verdad. */
export const DIFERENCIA_MINIMA_LPM = 5;

/**
 * Si la ventana acaba hace más de esto, la pantalla dice hasta cuándo llega
 * («del año hasta jul 2026») en vez de «del último año», que sería mentira.
 */
export const DIAS_VENTANA_RECIENTE = 31;

/** Qué hacer con UN campo de FC de la ficha. */
export type EstadoCampoFc =
  /** Vacío: se propone, con botón. */
  | { estado: "proponer"; lpm: number }
  /** Lleno y a `DIFERENCIA_MINIMA_LPM` o más: se dice, sin botón que pise. */
  | { estado: "difiere"; lpm: number; actual: number }
  /** Lleno y cerca, o no se puede proponer: no se dice nada. */
  | { estado: "nada" };

export interface PropuestaFc {
  /** De qué disciplina sale el máximo (carrera si hay; si no, bici). */
  disciplina: "carrera" | "ciclismo";
  /** Sesiones con pulso válido en la ventana. */
  sesiones: number;
  /** Qué puesto del ranking es la cifra (3 = la 3.ª más alta). */
  ordinal: number;
  /** La FC máx estimada, se proponga o no (el umbral sale de ella). */
  maxEstimada: number;
  /** Fin de la ventana (`AAAA-MM-DD`): la última actividad. */
  hasta: string;
  /** La ventana acaba hace más de `DIAS_VENTANA_RECIENTE` días. */
  antigua: boolean;
  maxHr: EstadoCampoFc;
  umbral: EstadoCampoFc;
  /** Con qué sexo se eligió el ancla del umbral (`desconocido` = punto medio). */
  sexoUsado: SexoAtleta;
}

/**
 * El fin de la ventana de 12 meses: la fecha de la última actividad del atleta
 * (`start_date_local`). `null` si no tiene ninguna o no se entiende la fecha.
 */
export function finDeLaVentana(ultimaActividad: string | null | undefined): Date | null {
  if (!ultimaActividad) return null;
  const d = new Date(ultimaActividad);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** El primer día de la ventana que acaba en `hasta` (para pedir solo esas actividades). */
export function inicioDeLaVentana(hasta: Date): string {
  const d = new Date(hasta.getTime());
  d.setMonth(d.getMonth() - PARAMETROS_MAX_HR_POR_DEFECTO.ventanaMeses);
  return d.toISOString().slice(0, 10);
}

const vacio = (v: number | null | undefined): boolean => v == null || !Number.isFinite(v) || v <= 0;

function estadoDelCampo(actual: number | null, lpm: number): EstadoCampoFc {
  if (vacio(actual)) return { estado: "proponer", lpm };
  if (Math.abs(lpm - (actual as number)) >= DIFERENCIA_MINIMA_LPM) {
    return { estado: "difiere", lpm, actual: actual as number };
  }
  return { estado: "nada" };
}

/**
 * La propuesta de FC del histórico para la ficha, o `null` si el histórico no
 * sostiene ninguna cifra (pocas sesiones, sin pulso, solo nado): entonces la
 * ficha calla, nunca se rellena un número de relleno.
 */
export function proponerFc(input: {
  actividades: readonly ActividadConPulso[];
  /** `start_date_local` de la última actividad del atleta (de cualquier tipo). */
  ultimaActividad: string | null;
  /** El «ahora» del llamante (solo para decir si la ventana es antigua). */
  ahora: Date;
  /** `athletes.gender`, texto libre. */
  sexo: unknown;
  /** Lo que la ficha tiene guardado (`athlete_physiology`). */
  actual: { maxHr: number | null; thresholdHr: number | null };
}): PropuestaFc | null {
  const hasta = finDeLaVentana(input.ultimaActividad);
  if (!hasta) return null;

  const estimacion = estimacionPrincipal(estimarMaxHr([...input.actividades], hasta));
  if (!estimacion || (estimacion.disciplina !== "carrera" && estimacion.disciplina !== "ciclismo")) {
    return null;
  }
  const umbral = estimarUmbralHr(estimacion.lpm, normalizarSexo(input.sexo));
  if (!umbral) return null;

  const maxHr = estadoDelCampo(input.actual.maxHr, estimacion.lpm);
  let campoUmbral = estadoDelCampo(input.actual.thresholdHr, umbral.lpm);
  // Un umbral por encima del máximo que de verdad quedará guardado es
  // imposible por definición: no se propone (el máximo de la ficha manda).
  const maxQueQueda = vacio(input.actual.maxHr) ? estimacion.lpm : (input.actual.maxHr as number);
  if (campoUmbral.estado === "proponer" && umbral.lpm >= maxQueQueda) campoUmbral = { estado: "nada" };

  return {
    disciplina: estimacion.disciplina,
    sesiones: estimacion.actividadesConsideradas,
    ordinal: estimacion.respaldo.length,
    maxEstimada: estimacion.lpm,
    hasta: hasta.toISOString().slice(0, 10),
    antigua: (input.ahora.getTime() - hasta.getTime()) / 86_400_000 > DIAS_VENTANA_RECIENTE,
    maxHr,
    umbral: campoUmbral,
    sexoUsado: umbral.sexoUsado,
  };
}

/** Lo que el botón «Usar» guarda: solo los campos vacíos. `null` = nada que usar. */
export function valoresAUsar(p: PropuestaFc): { maxHr: number | null; thresholdHr: number | null } | null {
  const maxHr = p.maxHr.estado === "proponer" ? p.maxHr.lpm : null;
  const thresholdHr = p.umbral.estado === "proponer" ? p.umbral.lpm : null;
  return maxHr == null && thresholdHr == null ? null : { maxHr, thresholdHr };
}

const MES = new Intl.DateTimeFormat("es-ES", { month: "short", year: "numeric", timeZone: "UTC" });

/**
 * De qué sale la cifra, en una línea: «3.ª más alta de 44 sesiones de carrera
 * del último año» (o «… del año hasta jul 2026» si la ventana es antigua).
 */
export function textoDelRespaldo(p: Pick<PropuestaFc, "ordinal" | "sesiones" | "disciplina" | "antigua" | "hasta">): string {
  const de = p.disciplina === "carrera" ? "carrera" : "bici";
  const cuando = p.antigua
    ? `del año hasta ${MES.format(new Date(`${p.hasta}T00:00:00Z`)).replace(".", "")}`
    : "del último año";
  const puesto = p.ordinal === 1 ? "la más alta" : `${p.ordinal}.ª más alta`;
  return `${puesto} de ${p.sesiones} sesiones de ${de} ${cuando}`;
}
