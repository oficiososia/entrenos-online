/**
 * NACE AQUÍ y se copia idéntico a Nexo (`entrenos-atleta/lib/preparacion-carrera/dia-d.ts`,
 * `npm run espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * EL DÍA DE LA CARRERA POR HORAS (bloque C del informe, DISENO-chatbot-y-entorno.md
 * §3): despertador, desayuno, cafeína, cuándo ir hacia la salida, consigna,
 * cajón y salida, con su HORA REAL. Solo carreras con hora de salida.
 *
 * NINGUNA HORA SE INVENTA. Cada fila sale de una de dos cosas:
 *   · una REGLA que ya existe (`reglas.ts`): el desayuno es la comida previa de
 *     R4 (2–3 h antes de la salida), el despertador es «antes» del principio de
 *     esa ventana (R4), la cafeína son los minutos de R11 (solo si la quiere
 *     y ya la probó, y si las tomas dejan algo del tope), «nada de comer» antes
 *     de nadar son los minutos de R4 en triatlón;
 *   · la LOGÍSTICA OFICIAL (`carreras_catalogo.logistica`): el cierre de la
 *     consigna y de los cajones. «Ir hacia la salida» es «para llegar antes» del
 *     primer cierre oficial: el trayecto depende de dónde duerma cada uno, así
 *     que no se da hora de salir de casa.
 * Sin dato, sin fila (una consigna sin hora publicada no sale aquí; sale en la
 * tabla de logística como «sin hora publicada»).
 *
 * Puro. Lo llama `informe.ts` (`cifrasDelInforme`) y lo guarda en `cifras.dia_d`;
 * los textos de cada fila los pone `TEXTO_DEL_DIA_D` al pintar.
 */

import type { Logistica } from "./logistica";
import type { PlanDelInforme } from "./plan";
import { fmtEntre } from "./rango";
import { horaMenos, type Grado, type IdDeRegla } from "./reglas";

export const CLAVES_DEL_DIA_D = ["despertador", "desayuno", "cafeina", "ir_a_la_salida", "consigna", "cajones", "sin_comer", "salida"] as const;
export type ClaveDelDiaD = (typeof CLAVES_DEL_DIA_D)[number];

/** De dónde sale la hora: una regla (con su grado) o la organización (con su URL). */
export type OrigenDeLaHora = { tipo: "regla"; regla: IdDeRegla; grado: Grado } | { tipo: "oficial"; url: string | null };

export interface FilaDelDiaD {
  clave: ClaveDelDiaD;
  /** Solo en la fila de `cafeina`: los avisos que la acompañan (`avisosDeCafeina`). Las filas de antes del 29-nov no los traen. */
  avisos?: AvisoDeCafeina[];
  /** «a_las» una hora; «antes_de» una hora límite; «entre» `hora` y `hasta`. */
  modo: "a_las" | "antes_de" | "entre";
  hora: string;
  hasta: string | null;
  origen: OrigenDeLaHora;
}

export interface DiaD {
  hora_salida: string;
  filas: FilaDelDiaD[];
}

/** Los textos de cada fila (pantalla y papel): cortos, sin explicar. */
export const TEXTO_DEL_DIA_D: Record<ClaveDelDiaD, string> = {
  despertador: "Despertador",
  desayuno: "Desayuno (comida previa)",
  cafeina: "Cafeína, si la usas",
  ir_a_la_salida: "Llegar a la zona de salida",
  consigna: "Cierra la consigna",
  cajones: "Cierran los cajones",
  sin_comer: "Última toma antes de nadar",
  salida: "Salida",
};

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/*
 * LOS AVISOS DE LA CAFEÍNA (VALIDACION-SALUD-CONSUMO.md §2.3, 29-nov): van con
 * la fila de la cafeína, como claves (sin texto libre en `cifras`):
 *   · `cuenta_el_desayuno`: el tope de la EFSA es de TODAS las fuentes, así
 *     que el café o la bebida con cafeína del desayuno cuenta dentro (siempre);
 *   · `con_calor`: la EFSA solo la evaluó en condiciones normales; con la
 *     banda ALTA de bebida (WBGT o, sin él, el aire) no se quita: se avisa y el
 *     entrenador la confirma en la revisión;
 *   · `por_la_tarde`: con salida a partir de las 17:00 puede quitar el sueño.
 */
export const AVISOS_DE_CAFEINA = ["cuenta_el_desayuno", "con_calor", "por_la_tarde"] as const;
export type AvisoDeCafeina = (typeof AVISOS_DE_CAFEINA)[number];

/** Desde esta hora de salida, el aviso del sueño. */
export const SALIDA_DE_TARDE = "17:00";

/**
 * Lo que dice cada aviso, con las palabras de §2.3: UN sitio para estas frases
 * (los pintores las piden con `avisosDeLaCafeina` de `pintar-tomas.ts`, que
 * llama aquí). `mg`: el tope de toda la carrera (R11).
 */
export function textoDeAvisoDeCafeina(a: AvisoDeCafeina, mg: number): string {
  if (a === "cuenta_el_desayuno") return `Los ${mg} mg incluyen el café o la bebida con cafeína del desayuno y de la víspera.`;
  if (a === "con_calor") return "Con calor, su seguridad no está estudiada: confírmalo con tu entrenador.";
  return "Con la salida por la tarde o por la noche, la cafeína puede quitarte el sueño.";
}

/** Los avisos que tocan (vacío sin cafeína): `calor` = la banda alta de bebida; `hora_salida` en «HH:MM». */
export function clavesDeLosAvisosDeCafeina(o: { aplica: boolean; calor: boolean; hora_salida: string | null }): AvisoDeCafeina[] {
  if (!o.aplica) return [];
  const fuera: AvisoDeCafeina[] = ["cuenta_el_desayuno"];
  if (o.calor) fuera.push("con_calor");
  const h = o.hora_salida?.trim() ?? "";
  if (HORA.test(h) && h >= SALIDA_DE_TARDE) fuera.push("por_la_tarde");
  return fuera;
}

/** Los avisos de la cafeína de este plan (vacío si no hay cafeína). */
export function avisosDeCafeina(plan: Pick<PlanDelInforme, "cafeina" | "bebida">, horaSalida: string | null): AvisoDeCafeina[] {
  return clavesDeLosAvisosDeCafeina({ aplica: plan.cafeina.aplica, calor: plan.bebida.banda === "alta", hora_salida: horaSalida });
}

const ORDEN: Record<ClaveDelDiaD, number> = Object.fromEntries(CLAVES_DEL_DIA_D.map((k, i) => [k, i])) as Record<ClaveDelDiaD, number>;

export interface CarreraDelDiaD {
  hora_salida: string | null;
  logistica: Logistica | null;
  fuentes: Record<string, string>;
  web_oficial?: string | null;
}

export function diaD(plan: PlanDelInforme, carrera: CarreraDelDiaD): DiaD | null {
  const salida = carrera.hora_salida?.trim() ?? "";
  if (!HORA.test(salida)) return null;
  const filas: FilaDelDiaD[] = [];
  const regla = (t: { regla: IdDeRegla; grado: Grado }): OrigenDeLaHora => ({ tipo: "regla", regla: t.regla, grado: t.grado });

  const c = plan.comida_previa;
  if (c.desde && c.hasta) {
    filas.push({ clave: "despertador", modo: "antes_de", hora: c.desde, hasta: null, origen: regla(c) });
    filas.push({ clave: "desayuno", modo: "entre", hora: c.desde, hasta: c.hasta, origen: regla(c) });
  }
  // R11 con las dos respuestas en «sí» (NUTRICION-TOMAS §12 P3), y solo si el tope de la carrera deja algo tras las tomas.
  if (plan.cafeina.aplica && (plan.cafeina.antes_mg_max ?? plan.cafeina.mg_max_toma) > 0) {
    const h = horaMenos(salida, plan.cafeina.minutos_antes / 60);
    if (h) filas.push({ clave: "cafeina", modo: "a_las", hora: h, hasta: null, origen: regla(plan.cafeina), avisos: avisosDeCafeina(plan, salida) });
  }
  if (c.sin_comer_antes_de_nadar_min) {
    const h = horaMenos(salida, c.sin_comer_antes_de_nadar_min / 60);
    if (h) filas.push({ clave: "sin_comer", modo: "antes_de", hora: h, hasta: null, origen: regla(c) });
  }

  const l = carrera.logistica;
  const consigna = l?.consigna?.cierre && HORA.test(l.consigna.cierre) && l.consigna.cierre <= salida ? l.consigna : null;
  const cajones = l?.cajones?.cierre && HORA.test(l.cajones.cierre) && l.cajones.cierre <= salida ? l.cajones : null;
  if (consigna) filas.push({ clave: "consigna", modo: "a_las", hora: consigna.cierre!, hasta: null, origen: { tipo: "oficial", url: consigna.url } });
  if (cajones) filas.push({ clave: "cajones", modo: "a_las", hora: cajones.cierre!, hasta: null, origen: { tipo: "oficial", url: cajones.url } });
  const primero = [consigna, cajones].filter((x): x is { cierre: string | null; url: string | null } => !!x).sort((a, b) => a.cierre!.localeCompare(b.cierre!))[0];
  if (primero) filas.push({ clave: "ir_a_la_salida", modo: "antes_de", hora: primero.cierre!, hasta: null, origen: { tipo: "oficial", url: primero.url } });

  const fuenteSalida = carrera.fuentes["salida_hora"] ?? carrera.fuentes["hora_salida"] ?? carrera.web_oficial ?? null;
  filas.push({ clave: "salida", modo: "a_las", hora: salida, hasta: null, origen: { tipo: "oficial", url: fuenteSalida } });

  filas.sort((a, b) => a.hora.localeCompare(b.hora) || ORDEN[a.clave] - ORDEN[b.clave]);
  return { hora_salida: salida, filas };
}

/** «antes de las 05:30», «05:30–06:30», «07:45» (un «entre» con las dos horas iguales, una: `fmtEntre`). */
export function fmtHoraDelDiaD(f: FilaDelDiaD): string {
  if (f.modo === "entre") return fmtEntre(f.hora, f.hasta);
  if (f.modo === "antes_de") return `antes de las ${f.hora}`;
  return f.hora;
}
