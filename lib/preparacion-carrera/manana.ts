/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/manana.ts` es su ESPEJO idéntico
 * (`npm run espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * «MAÑANA» (mejoras del día de la carrera, 4-dic, «Si yo fuera corredor» 4): la mañana de
 * la carrera en cinco pasos, arriba del día D, en la ficha del día y en el plan:
 *   despertarse → desayuno → salir del hotel → en el cajón → salida.
 * NINGUNA HORA SE INVENTA:
 *   · despertarse y desayuno son las filas `despertador` y `desayuno` de `cifras.dia_d`
 *     (R4: 3 h antes, nunca antes de las 04:00), tal cual;
 *   · en el cajón: SU salida menos `CA.margen_cajon_min` (parámetro de doctrina,
 *     PROPUESTA, editable por el entrenador: el de la versión, `entradas.parametros`) o,
 *     si los cajones cierran antes (fila oficial `cajones` del día D), su cierre;
 *   · salir del hotel: esa hora menos lo que se tarda ANDANDO por las calles medidas
 *     (`entradas.entorno.hotel`, `hotel/rutas-a-pie.ts` → `minutosAndando`). Si la
 *     consigna cierra antes y hay camino medido hasta ella, manda la consigna. Sin hotel,
 *     o con la salida «en transporte» (lejos), SIN esa fila;
 *   · la salida, la de SU oleada (`dia_d.hora_salida`).
 * Las dos horas calculadas van redondeadas a 5 min HACIA ANTES (nunca se llega tarde por
 * redondear). En la guía por oleadas (sin persona) no hay mañana: null.
 *
 * Se calcula AL PINTAR (no se guarda): vale para las versiones ya entregadas. Puro.
 * Lo llaman `exportar/plan-para-llevar.ts` (la ficha del día y el fondo) y la
 * tarjeta arriba del día D (`manana-del-dia-d.tsx`). Test al lado.
 */
import type { DiaD } from "./dia-d";
import { esHotelDelInforme, metrosDe, minutosAndando, TOPE_A_PIE_M, type HotelDelInforme, type TrayectoDelHotel } from "./hotel/hotel-del-informe";
import { fmtEntre } from "./rango";
import { horaMenos, parametrosCon, PARAMETROS_POR_DEFECTO, type ParametrosDelEntrenador } from "./reglas";

export const CLAVES_DE_LA_MANANA = ["despertarse", "desayuno", "salir_del_hotel", "cajon", "salida"] as const;
export type ClaveDeLaManana = (typeof CLAVES_DE_LA_MANANA)[number];

export interface FilaDeLaManana {
  clave: ClaveDeLaManana;
  /** «a_las» una hora; «antes_de» una hora límite; «entre» `hora` y `hasta`. */
  modo: "a_las" | "antes_de" | "entre";
  hora: string;
  hasta: string | null;
  /** Lo que la explica, corto: «12 min andando», «cierran 08:45», «oleada 8». */
  detalle: string | null;
}

export interface Manana {
  filas: FilaDeLaManana[];
  /** El margen de cajón con el que se hizo (min). */
  margen_cajon_min: number;
  /** En triatlón el cajón es la zona de salida (`textoDelPaso`). */
  triatlon: boolean;
}

/** Los textos de cada paso (pantalla, papel e imagen): cortos, sin explicar. */
export const TEXTO_DE_LA_MANANA: Record<ClaveDeLaManana, string> = {
  despertarse: "Despertarse",
  desayuno: "Desayuno",
  salir_del_hotel: "Salir del hotel",
  cajon: "En el cajón",
  salida: "Salida",
};
/** En triatlón no hay cajón: la zona de salida. */
export const TEXTO_DEL_CAJON_EN_TRIATLON = "En la zona de salida";

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const deMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** Redondeada a 5 min HACIA ANTES. */
const antes5 = (h: string) => deMin(Math.floor(aMin(h) / 5) * 5);

/** El trayecto andando a un destino, o null (sin medir, o lejos: en transporte). */
function minutosA(hotel: HotelDelInforme, destino: TrayectoDelHotel["destinos"][number]): number | null {
  const t = hotel.trayectos.find((x) => x.destinos.includes(destino));
  if (!t || (t.calles_m === null && t.linea_m > TOPE_A_PIE_M)) return null;
  return minutosAndando(metrosDe(t));
}

/** El margen, dentro de su rango editable (un valor raro de la base no rompe las horas). */
function margenValido(min: number | null | undefined): number {
  const P = PARAMETROS_POR_DEFECTO.CA.margen_cajon_min;
  const r = P.rango_editable!;
  return typeof min === "number" && Number.isFinite(min) ? Math.min(r.max, Math.max(r.min, Math.round(min))) : P.valor;
}

export function mananaDelDiaD(diaD: DiaD | null | undefined, o: { hotel?: unknown; margen_cajon_min?: number | null; triatlon?: boolean } = {}): Manana | null {
  if (!diaD || diaD.segun_oleada || !HORA.test(diaD.hora_salida ?? "")) return null;
  const salida = diaD.hora_salida;
  const margen = margenValido(o.margen_cajon_min);
  const triatlon = o.triatlon === true;
  const fila = (clave: string) => diaD.filas.find((f) => f.clave === clave && !f.relativa && HORA.test(f.hora)) ?? null;
  const filas: FilaDeLaManana[] = [];

  const despertador = fila("despertador");
  const desayuno = fila("desayuno");
  if (despertador) filas.push({ clave: "despertarse", modo: "antes_de", hora: despertador.hora, hasta: null, detalle: null });
  if (desayuno) filas.push({ clave: "desayuno", modo: desayuno.hasta ? "entre" : "a_las", hora: desayuno.hora, hasta: desayuno.hasta, detalle: null });

  // En el cajón: el margen antes de SU salida, o el cierre oficial si es antes.
  const conMargen = horaMenos(salida, margen / 60);
  if (!conMargen) return filas.length ? { filas, margen_cajon_min: margen, triatlon } : null;
  const cierre = fila("cajones");
  const porCierre = !!cierre && cierre.hora < antes5(conMargen);
  const cajon = porCierre ? cierre!.hora : antes5(conMargen);
  const detalleCajon = porCierre ? `cierran ${cierre!.hora}` : `${margen} min antes de tu salida`;

  // Salir del hotel: lo que se tarda andando, medido por las calles (sin hotel o lejos, sin fila).
  const hotel = esHotelDelInforme(o.hotel) ? o.hotel : null;
  if (hotel) {
    const aSalida = minutosA(hotel, "salida");
    if (aSalida !== null) {
      let hora = horaMenos(cajon, aSalida / 60);
      let detalle = `${aSalida} min andando`;
      const consigna = fila("consigna");
      const aConsigna = consigna ? minutosA(hotel, "consigna") : null;
      const porConsigna = consigna && aConsigna !== null ? horaMenos(consigna.hora, aConsigna / 60) : null;
      if (hora && porConsigna && porConsigna < hora) {
        hora = porConsigna;
        detalle = `${aConsigna} min andando a la consigna, que cierra ${consigna!.hora}`;
      }
      if (hora) filas.push({ clave: "salir_del_hotel", modo: "a_las", hora: antes5(hora), hasta: null, detalle });
    }
  }
  filas.push({ clave: "cajon", modo: "antes_de", hora: cajon, hasta: null, detalle: detalleCajon });
  filas.push({ clave: "salida", modo: "a_las", hora: salida, hasta: null, detalle: diaD.oleada ? `oleada ${diaD.oleada.n}` : null });
  return { filas, margen_cajon_min: margen, triatlon };
}

/** Lo que hace falta de una versión (la fila de Nexo o la del expediente). */
export interface InformeParaLaManana {
  entradas?: { entorno?: { hotel?: unknown } | null; parametros?: ParametrosDelEntrenador | null } | null;
  cifras?: { dia_d?: DiaD | null; plan?: { triatlon?: boolean } | null } | null;
}

/** La mañana de una versión: con SU margen (los parámetros con los que se hizo). */
export function mananaDelInforme(i: InformeParaLaManana | null | undefined): Manana | null {
  if (!i?.cifras?.dia_d) return null;
  const P = parametrosCon(i.entradas?.parametros ?? null);
  return mananaDelDiaD(i.cifras.dia_d, { hotel: i.entradas?.entorno?.hotel, margen_cajon_min: P.CA.margen_cajon_min.valor, triatlon: i.cifras.plan?.triatlon === true });
}

/** El nombre del paso (en triatlón, «En la zona de salida»). */
export const textoDelPaso = (f: Pick<FilaDeLaManana, "clave">, triatlon: boolean): string => (f.clave === "cajon" && triatlon ? TEXTO_DEL_CAJON_EN_TRIATLON : TEXTO_DE_LA_MANANA[f.clave]);

/** «antes de las 05:30», «05:30–06:00», «07:40». */
export function fmtHoraDeLaManana(f: Pick<FilaDeLaManana, "modo" | "hora" | "hasta">): string {
  if (f.modo === "entre") return fmtEntre(f.hora, f.hasta);
  if (f.modo === "antes_de") return `antes de las ${f.hora}`;
  return f.hora;
}
