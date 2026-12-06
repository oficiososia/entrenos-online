/**
 * NACE AQUÍ y se copia idéntico a Nexo (`entrenos-atleta/lib/preparacion-carrera/dia-d.ts`,
 * `npm run espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * EL DÍA DE LA CARRERA POR HORAS (bloque C del informe, DISENO-chatbot-y-entorno.md
 * §3): despertador, desayuno, cafeína, cuándo ir hacia la salida, consigna,
 * cajón, calentamiento, salida y llegada a meta, con su HORA REAL. Solo carreras
 * con hora de salida.
 *
 * LA HORA ES LA DE SU SALIDA (`plan.salida`, juicio de calidad 29-nov, bloqueante
 * 1): con oleadas, la de SU oleada (Valencia, 4 h → la 8, a las 09:25), nunca la
 * primera con un «muévelo tú». En la GUÍA (sin persona) de una carrera por
 * oleadas no hay una hora que valga para todos: las filas de las reglas van
 * «según tu oleada» (`relativa`, con sus minutos antes de la salida), la salida
 * es «primera–última oleada» y `oleadas` trae la tabla.
 *
 * NINGUNA HORA SE INVENTA. Cada fila sale de una de dos cosas:
 *   · una REGLA que ya existe (`reglas.ts`): el desayuno es la comida previa de
 *     R4 (2–3 h antes de la salida), el despertador es «antes» del principio de
 *     esa ventana (R4), la cafeína son los minutos de R11 (solo si la quiere
 *     y ya la probó, y si las tomas dejan algo del tope), «nada de comer» antes
 *     de nadar son los minutos de R4 en triatlón, el calentamiento es el de CA
 *     (`calentamiento.ts`) y la llegada a meta, la salida más el tiempo de R7;
 *   · la LOGÍSTICA OFICIAL (`carreras_catalogo.logistica`): el cierre de la
 *     consigna y de los cajones, y su apertura. «Ir hacia la salida» es «para llegar antes» del
 *     primer cierre oficial: el trayecto depende de dónde duerma cada uno, así
 *     que no se da hora de salir de casa.
 * Sin dato, sin fila (una consigna sin hora publicada no sale aquí; sale en la
 * tabla de logística como «sin hora publicada»).
 *
 * Puro. Lo llama `informe.ts` (`cifrasDelInforme`) y lo guarda en `cifras.dia_d`;
 * los textos de cada fila los pone `TEXTO_DEL_DIA_D` al pintar.
 */

import type { Logistica, Oleada } from "./logistica";
import type { PlanDelInforme } from "./plan";
import { fmtEntre } from "./rango";
import { horaMas, horaMenos, type Grado, type IdDeRegla } from "./reglas";

export const CLAVES_DEL_DIA_D = ["despertador", "desayuno", "cafeina", "ir_a_la_salida", "consigna", "cajones_abren", "cajones", "sin_comer", "calentamiento", "salida", "meta"] as const;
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
  /**
   * La GUÍA de una carrera por oleadas: la fila no tiene una hora para todos, va
   * «según tu oleada» (`fmtHoraDelDiaD` lo escribe así con `min_antes`); `hora`
   * es la de la primera oleada, solo para ordenar.
   */
  relativa?: boolean;
  /** Minutos antes de la salida de `hora` (y de `hasta`), en las filas de las reglas. */
  min_antes?: number | null;
  min_antes_hasta?: number | null;
}

export interface DiaD {
  /** SU salida (la de su oleada; en la guía por oleadas, la primera). */
  hora_salida: string;
  filas: FilaDelDiaD[];
  /** La oficial de la carrera, si es otra que la suya (desde pc-reglas-1.2). */
  hora_oficial?: string | null;
  /** SU oleada (null sin oleadas o sin tiempo con el que elegirla). */
  oleada?: Oleada | null;
  /** La tabla de oleadas oficial (vacía sin oleadas). */
  oleadas?: Oleada[];
  /** La guía de una carrera por oleadas: las horas de las reglas, «según tu oleada». */
  segun_oleada?: boolean;
}

/** Los textos de cada fila (pantalla y papel): cortos, sin explicar. */
export const TEXTO_DEL_DIA_D: Record<ClaveDelDiaD, string> = {
  despertador: "Despertador",
  desayuno: "Desayuno (comida previa)",
  cafeina: "Cafeína, si la usas",
  ir_a_la_salida: "Llegar a la zona de salida",
  consigna: "Cierra la consigna",
  cajones_abren: "Abren los cajones",
  cajones: "Cierran los cajones",
  sin_comer: "Última toma antes de nadar",
  calentamiento: "Calentamiento suave",
  salida: "Salida",
  meta: "Llegada prevista a meta",
};

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/*
 * LOS AVISOS DE LA CAFEÍNA (VALIDACION-SALUD-CONSUMO.md §2.3, 29-nov): van con
 * la fila de la cafeína, como claves (sin texto libre en `cifras`):
 *   · `cuenta_el_desayuno`: el tope de la EFSA es de TODAS las fuentes del día
 *     de la carrera, así que el café o la bebida con cafeína del desayuno cuenta
 *     dentro (la víspera es otro día: no entra);
 *   · `geles_al_tope` (en lugar del anterior): las tomas YA suman el tope, así que
 *     el café del desayuno, descafeinado. DECISIÓN (juicio de calidad 29-nov): no
 *     se bajan los geles por un café que no se pregunta; se dice claro que ese
 *     día no hay más cafeína que la de los geles;
 *   · `con_calor`: la EFSA solo la evaluó en condiciones normales; con la
 *     banda ALTA de bebida (WBGT o, sin él, el aire) no se quita: se avisa y el
 *     entrenador la confirma en la revisión;
 *   · `por_la_tarde`: con salida a partir de las 17:00 puede quitar el sueño.
 */
export const AVISOS_DE_CAFEINA = ["cuenta_el_desayuno", "geles_al_tope", "con_calor", "por_la_tarde"] as const;
export type AvisoDeCafeina = (typeof AVISOS_DE_CAFEINA)[number];

/** Desde esta hora de salida, el aviso del sueño. */
export const SALIDA_DE_TARDE = "17:00";

/**
 * Lo que dice cada aviso, con las palabras de §2.3: UN sitio para estas frases
 * (los pintores las piden con `avisosDeLaCafeina` de `pintar-tomas.ts`, que
 * llama aquí). `mg`: el tope de toda la carrera (R11).
 */
export function textoDeAvisoDeCafeina(a: AvisoDeCafeina, mg: number): string {
  if (a === "cuenta_el_desayuno") return `Los ${mg} mg son de todo el día de la carrera: el café o la bebida con cafeína del desayuno cuentan dentro.`;
  if (a === "geles_al_tope") return `Tus geles ya suman ${mg} mg de cafeína: ese día, el café del desayuno, descafeinado.`;
  if (a === "con_calor") return "Con calor, su seguridad no está estudiada: confírmalo con tu entrenador.";
  return "Con la salida por la tarde o por la noche, la cafeína puede quitarte el sueño.";
}

/**
 * Los avisos que tocan (vacío sin cafeína): `calor` = la banda alta de bebida;
 * `hora_salida` en «HH:MM» (la de SU salida); `tomas_mg` y `tope_mg`, la cafeína
 * de las tomas y el tope de R11 (sin ellos, el aviso del desayuno de siempre).
 */
export function clavesDeLosAvisosDeCafeina(o: { aplica: boolean; calor: boolean; hora_salida: string | null; tomas_mg?: number | null; tope_mg?: number | null }): AvisoDeCafeina[] {
  if (!o.aplica) return [];
  const alTope = o.tomas_mg != null && o.tope_mg != null && o.tope_mg > 0 && o.tomas_mg >= o.tope_mg;
  const fuera: AvisoDeCafeina[] = [alTope ? "geles_al_tope" : "cuenta_el_desayuno"];
  if (o.calor) fuera.push("con_calor");
  const h = o.hora_salida?.trim() ?? "";
  if (HORA.test(h) && h >= SALIDA_DE_TARDE) fuera.push("por_la_tarde");
  return fuera;
}

/** Los avisos de la cafeína de este plan (vacío si no hay cafeína). */
export function avisosDeCafeina(plan: Pick<PlanDelInforme, "cafeina" | "bebida"> & Partial<Pick<PlanDelInforme, "tomas">>, horaSalida: string | null): AvisoDeCafeina[] {
  return clavesDeLosAvisosDeCafeina({
    aplica: plan.cafeina.aplica,
    calor: plan.bebida.banda === "alta",
    hora_salida: horaSalida,
    tomas_mg: plan.tomas?.cafeina.total_mg ?? null,
    tope_mg: plan.cafeina.mg_max_toma,
  });
}

const ORDEN: Record<ClaveDelDiaD, number> = Object.fromEntries(CLAVES_DEL_DIA_D.map((k, i) => [k, i])) as Record<ClaveDelDiaD, number>;

export interface CarreraDelDiaD {
  hora_salida: string | null;
  logistica: Logistica | null;
  fuentes: Record<string, string>;
  web_oficial?: string | null;
}

const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

export function diaD(plan: PlanDelInforme, carrera: CarreraDelDiaD): DiaD | null {
  // La oficial es la de la carrera (o, sin ella, la primera oleada); SU salida, la de su oleada si la tiene.
  const oleadas = [...(plan.salida?.oleadas ?? carrera.logistica?.cajones?.oleadas ?? [])].sort((x, y) => x.hora.localeCompare(y.hora) || x.n - y.n);
  const crudo = carrera.hora_salida?.trim() ?? "";
  const oficial = HORA.test(crudo) ? crudo : (oleadas[0]?.hora ?? null);
  const oleada = plan.salida?.oleada ?? null;
  const salida = oleada?.hora ?? oficial ?? "";
  if (!HORA.test(salida)) return null;
  // La guía (o un informe sin tiempo) de una carrera por oleadas: no hay una hora para todos.
  const segunOleada = oleadas.length > 1 && !oleada;
  const filas: FilaDelDiaD[] = [];
  const regla = (t: { regla: IdDeRegla; grado: Grado }): OrigenDeLaHora => ({ tipo: "regla", regla: t.regla, grado: t.grado });
  const antes = (h: string | null) => (h && HORA.test(h) ? aMin(salida) - aMin(h) : null);
  /** Una fila de las reglas: con sus minutos antes de la salida y, por oleadas sin la suya, «según tu oleada». */
  const deRegla = (f: FilaDelDiaD): FilaDelDiaD => ({ ...f, min_antes: antes(f.hora), min_antes_hasta: f.hasta ? antes(f.hasta) : null, ...(segunOleada ? { relativa: true } : {}) });

  const c = plan.comida_previa;
  if (c.desde && c.hasta) {
    filas.push(deRegla({ clave: "despertador", modo: "antes_de", hora: c.desde, hasta: null, origen: regla(c) }));
    filas.push(deRegla({ clave: "desayuno", modo: "entre", hora: c.desde, hasta: c.hasta, origen: regla(c) }));
  }
  // R11 con las dos respuestas en «sí» (NUTRICION-TOMAS §12 P3), y solo si el tope de la carrera deja algo tras las tomas
  // y ese algo llega al menos a su producto con cafeína más pequeño (D5, 6-dic: `cafeinaConLasTomas` lo deja en 0).
  if (plan.cafeina.aplica && (plan.cafeina.antes_mg_max ?? plan.cafeina.mg_max_toma) > 0) {
    const h = horaMenos(salida, plan.cafeina.minutos_antes / 60);
    if (h) filas.push(deRegla({ clave: "cafeina", modo: "a_las", hora: h, hasta: null, origen: regla(plan.cafeina), avisos: avisosDeCafeina(plan, salida) }));
  }
  if (c.sin_comer_antes_de_nadar_min) {
    const h = horaMenos(salida, c.sin_comer_antes_de_nadar_min / 60);
    if (h) filas.push(deRegla({ clave: "sin_comer", modo: "antes_de", hora: h, hasta: null, origen: regla(c) }));
  }
  // El calentamiento (CA): de «fin + minutos suaves» a «fin» antes de la salida.
  const ca = plan.calentamiento;
  if (ca) {
    const desde = horaMenos(salida, (ca.fin_min.max + ca.suave_min.max) / 60);
    const hasta = horaMenos(salida, ca.fin_min.min / 60);
    if (desde && hasta) filas.push(deRegla({ clave: "calentamiento", modo: "entre", hora: desde, hasta, origen: regla(ca) }));
  }

  const l = carrera.logistica;
  const consigna = l?.consigna?.cierre && HORA.test(l.consigna.cierre) && l.consigna.cierre <= salida ? l.consigna : null;
  const cajones = l?.cajones?.cierre && HORA.test(l.cajones.cierre) && l.cajones.cierre <= salida ? l.cajones : null;
  const abren = l?.cajones?.abre && HORA.test(l.cajones.abre) && l.cajones.abre <= salida ? l.cajones : null;
  if (consigna) filas.push({ clave: "consigna", modo: "a_las", hora: consigna.cierre!, hasta: null, origen: { tipo: "oficial", url: consigna.url } });
  if (abren) filas.push({ clave: "cajones_abren", modo: "a_las", hora: abren.abre!, hasta: null, origen: { tipo: "oficial", url: abren.url } });
  if (cajones) filas.push({ clave: "cajones", modo: "a_las", hora: cajones.cierre!, hasta: null, origen: { tipo: "oficial", url: cajones.url } });
  const primero = [consigna, cajones].filter((x): x is { cierre: string | null; url: string | null } => !!x).sort((a, b) => a.cierre!.localeCompare(b.cierre!))[0];
  if (primero) filas.push({ clave: "ir_a_la_salida", modo: "antes_de", hora: primero.cierre!, hasta: null, origen: { tipo: "oficial", url: primero.url } });

  const fuenteSalida = carrera.fuentes["salida_hora"] ?? carrera.fuentes["hora_salida"] ?? carrera.web_oficial ?? null;
  const ultima = oleadas.at(-1)?.hora ?? null;
  filas.push(
    segunOleada && ultima && ultima !== salida
      ? { clave: "salida", modo: "entre", hora: salida, hasta: ultima, origen: { tipo: "oficial", url: l?.cajones?.url ?? fuenteSalida } }
      : { clave: "salida", modo: "a_las", hora: salida, hasta: null, origen: { tipo: "oficial", url: oleada ? (l?.cajones?.url ?? fuenteSalida) : fuenteSalida } },
  );
  // La llegada a meta: SU salida más el tiempo de R7 (solo con ritmo, y el mismo día).
  const t = plan.ritmo.tiempo_s;
  if (t && !segunOleada) {
    const desde = horaMas(salida, t.rapido);
    const hasta = horaMas(salida, t.lento);
    if (desde && hasta) filas.push({ clave: "meta", modo: "entre", hora: desde, hasta, origen: regla(plan.ritmo) });
  }

  filas.sort((a, b) => a.hora.localeCompare(b.hora) || ORDEN[a.clave] - ORDEN[b.clave]);
  return {
    hora_salida: salida,
    filas,
    hora_oficial: oficial && oficial !== salida ? oficial : null,
    oleada,
    oleadas,
    segun_oleada: segunOleada,
  };
}

/**
 * «oleada 8 · salida oficial 08:15»: va con SU salida cuando no es la oficial (la
 * pintan el A4, Nexo y la revisión junto a la fila «Salida»). null si sale con la oficial.
 */
export function textoDeLaOleada(d: Pick<DiaD, "oleada" | "hora_oficial"> | null | undefined): string | null {
  if (!d?.hora_oficial) return null;
  return d.oleada ? `oleada ${d.oleada.n} · salida oficial ${d.hora_oficial}` : `salida oficial ${d.hora_oficial}`;
}

/** 190 → «3 h 10 min»; 45 → «45 min»; 120 → «2 h». */
export function fmtMinutosAntes(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * «antes de las 05:30», «05:30–06:30», «07:45» (un «entre» con las dos horas
 * iguales, una: `fmtEntre`). La fila «según tu oleada» de la guía: «3 h antes de
 * tu oleada», «de 3 h a 2 h antes de tu oleada».
 */
export function fmtHoraDelDiaD(f: FilaDelDiaD): string {
  if (f.relativa && f.min_antes != null) {
    const a = fmtMinutosAntes(f.min_antes);
    if (f.modo === "entre" && f.min_antes_hasta != null && f.min_antes_hasta !== f.min_antes) {
      return f.min_antes_hasta <= 0 ? `desde ${a} antes de tu oleada hasta la salida` : `de ${a} a ${fmtMinutosAntes(f.min_antes_hasta)} antes de tu oleada`;
    }
    return f.modo === "antes_de" ? `más de ${a} antes de tu oleada` : `${a} antes de tu oleada`;
  }
  if (f.modo === "entre") return fmtEntre(f.hora, f.hasta);
  if (f.modo === "antes_de") return `antes de las ${f.hora}`;
  return f.hora;
}
