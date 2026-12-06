/**
 * ORIGINAL desde el motor único (D9: nace en entrenos-online); `entrenos-atleta/
 * lib/preparacion-carrera/plan.ts` es su ESPEJO idéntico (`npm run
 * espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * EL PLAN DEL INFORME: corre todas las reglas (`reglas.ts`, R1–R12 y H1–H2),
 * la de avituallamientos (`estrategia-avituallamientos.ts`) y el reparto en
 * tomas (`tomas.ts`, regla TM, con los productos resueltos que trae la
 * entrada; después, la cafeína de antes de la salida con lo que deja el tope:
 * `cafeinaConLasTomas`) sobre UNA carrera
 * y UNAS respuestas, y arma el calendario de D-28 a D-0. Todo lo que va «a una
 * hora» cuenta desde SU salida (`salidaDelAtleta`: la de su oleada, si la carrera
 * sale por oleadas; juicio de calidad 29-nov, bloqueante 1), y lleva los pasos,
 * el plan B (`estrategia-de-ritmo.ts`) y el calentamiento (`calentamiento.ts`). EL PLAN DE RITMO
 * (`plan-de-ritmo.ts`: la meta de R7 repartida por el desnivel y el viento a SU paso) es
 * UNO y de él salen los pasos, las tomas y los huecos entre puestos. Es lo que se guarda en
 * `informes_carrera.cifras.plan` (cada salida con su regla y su grado) y lo
 * que pinta el informe. Puro: la fecha de hoy entra como dato.
 *
 * Lo llama `informe.ts`.
 */

import {
  aclimatacionAlCalor,
  afinamiento,
  bandaDeBebida,
  bandaDeSodio,
  banderaSanitaria,
  biciYTransicion,
  cafeina,
  climaDeLasReglas,
  despuesDeMeta,
  diasEntre,
  distanciaDelMotor,
  duracionPrevista,
  entrenarElIntestino,
  ES_TRIATLON,
  hayCalorEnCarrera,
  hidratosEnCarrera,
  METROS_DE_CARRERA,
  METROS_DE_LA_MARCA,
  parametrosCon,
  REGLAS_VERSION,
  ritmoDeCarrera,
  sumarDias,
  tiempoEnCarrera,
  tiradaLarga,
  type AclimatacionAlCalor,
  type Afinamiento,
  type BandaConTraza,
  type BanderaSanitaria,
  type BiciYTransicion,
  type Cafeina,
  type ClimaDeLasReglas,
  type DespuesDeMeta,
  type DistanciaDelMotor,
  type Duracion,
  type EntradaDeLasReglas,
  type EntrenarElIntestino,
  type Grado,
  type HidratosEnCarrera,
  type IdDeRegla,
  type RitmoDeCarrera,
  type TiempoEnCarrera,
  type TiradaLarga,
} from "./reglas";
import { calentamientoDelPlan, type Calentamiento } from "./calentamiento";
import { cargaDeHidratos, comidaPrevia, nivelDeCarga, type CargaDeHidratos, type ComidaPrevia } from "./carga-de-hidratos";
import { estrategiaDeAvituallamientos, type EstrategiaDeAvituallamientos } from "./estrategia-avituallamientos";
import { pasosDelRitmo, planBDelRitmo, type PasoDelRitmo, type PlanB } from "./estrategia-de-ritmo";
import { planDeRitmo, type PlanDeRitmo } from "./plan-de-ritmo";
import { oleadaDelTiempo, type Oleada } from "./logistica";
import { cafeinaConLasTomas, tomasDelPlan, type TomasDelPlan } from "./tomas";

export const CLAVES_DE_EVENTO = [
  "intestino_empieza",
  "calor_empieza",
  "calor_termina",
  "afinamiento_empieza",
  "prevision",
  "carga_empieza",
  "carga_ultimo_dia",
  "nada_nuevo",
  "comida_previa",
  "cafeina",
  "carrera",
] as const;
export type ClaveDeEvento = (typeof CLAVES_DE_EVENTO)[number];

export interface EventoDelCalendario {
  clave: ClaveDeEvento;
  regla: IdDeRegla;
  grado: Grado;
}

export interface DiaDelCalendario {
  /** Respecto a la carrera: -28 … 0. */
  dia: number;
  fecha: string;
  eventos: EventoDelCalendario[];
}

/** Los avisos fijos del informe (claves, sin texto libre: `cifras.avisos`). */
export const CLAVES_DE_AVISO = [
  "duracion_generica",
  "objetivo_mas_rapido_que_la_marca",
  "objetivo_mas_lento_que_la_marca",
  "ritmo_sin_marca_ni_objetivo",
  "sin_clima",
  "calor_tipico",
  "calor_previsto",
  "pct_ftp_sin_fijar",
  "carrera_en_menos_de_28_dias",
  "sin_puestos_publicados",
  "llevar_hidratos_propios",
  "fecha_pasada",
  "sin_coordenadas",
  /** pc-reglas-1.5 (R8): su sesión más larga se queda corta para el tiempo previsto. */
  "tirada_larga_corta",
] as const;
export type ClaveDeAviso = (typeof CLAVES_DE_AVISO)[number];

export interface PlanDelInforme {
  reglas_version: string;
  distancia: DistanciaDelMotor | null;
  triatlon: boolean;
  dias_hasta_la_carrera: number | null;
  duracion: Duracion;
  hidratos: HidratosEnCarrera;
  intestino: EntrenarElIntestino;
  carga: CargaDeHidratos;
  comida_previa: ComidaPrevia;
  afinamiento: Afinamiento;
  calor: AclimatacionAlCalor;
  ritmo: RitmoDeCarrera;
  bici: BiciYTransicion;
  clima: ClimaDeLasReglas;
  cafeina: Cafeina;
  sanitario: BanderaSanitaria;
  bebida: BandaConTraza;
  sodio: BandaConTraza;
  avituallamientos: EstrategiaDeAvituallamientos;
  /** El reparto de la banda en tomas (TM). Las versiones de antes del 29-nov no lo traen. */
  tomas: TomasDelPlan;
  calendario: DiaDelCalendario[];
  avisos: ClaveDeAviso[];
  /** SU salida (la de su oleada o la oficial). Desde pc-reglas-1.2: las versiones de antes no lo traen. */
  salida?: SalidaDelAtleta;
  /**
   * EL PLAN DE RITMO (desde pc-reglas-1.3): los tramos por desnivel y viento con su ritmo, que
   * suman la meta. Null sin ritmo (triatlón, sin marca ni objetivo); las versiones de antes no lo traen.
   */
  ritmo_por_tramos?: PlanDeRitmo | null;
  /** Los pasos cada `R8.pasos_cada_km` km, la media y la meta (vacío sin ritmo), del plan de ritmo. */
  pasos?: PasoDelRitmo[];
  plan_b?: PlanB | null;
  calentamiento?: Calentamiento | null;
  /** Después de meta (R13, 3-dic): la línea y dos ideas, solo a adultos. Las versiones de antes no lo traen. */
  despues_de_meta?: DespuesDeMeta;
  /** Su sesión más larga contra el tiempo previsto (R8, pc-reglas-1.5): solo un aviso. Las versiones de antes no lo traen. */
  tirada_larga?: TiradaLarga;
  /** El calor y el frío en la ventana de carrera (pc-reglas-1.6): si se habla de calor y de frío en el ritmo. Las versiones de antes no lo traen. */
  tiempo_en_carrera?: TiempoEnCarrera;
}

/**
 * LA SALIDA DE LA PERSONA: con oleadas oficiales (`logistica.cajones.oleadas`),
 * la de su tiempo; sin oleadas o sin tiempo, la oficial. El tiempo con el que se
 * elige, por orden: su MARCA en esta misma distancia (es la que acredita), su
 * OBJETIVO, o el tiempo PREVISTO desde su marca (R7). Lo que se dice al pintar:
 * «oleada 8 (09:25), la de 3:56:00–4:09:59: si acreditaste otra marca, manda la
 * de tu dorsal».
 */
export interface SalidaDelAtleta {
  /** «HH:MM»: la de su oleada, o la oficial. null sin hora. */
  hora: string | null;
  /** La oficial de la carrera (la de la primera oleada si va por oleadas). */
  oficial: string | null;
  oleada: Oleada | null;
  /** Con qué tiempo se eligió la oleada (null sin oleada). */
  por: "marca" | "objetivo" | "prevision" | null;
  tiempo_s: number | null;
  /** La tabla oficial entera, por hora (vacía sin oleadas): la guía la enseña «según tu oleada». */
  oleadas: Oleada[];
}

const MARCA_DE_LA_DISTANCIA: Partial<Record<DistanciaDelMotor, keyof typeof METROS_DE_LA_MARCA>> = { "5k": "5k", "10k": "10k", half_marathon: "media", marathon: "maraton" };
const ES_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export function salidaDelAtleta(e: EntradaDeLasReglas, ritmo: RitmoDeCarrera): SalidaDelAtleta {
  const oleadas = [...(e.oleadas ?? [])].sort((a, b) => a.hora.localeCompare(b.hora) || a.n - b.n);
  const h = e.hora_salida?.trim() ?? "";
  const oficial = ES_HORA.test(h) ? h : (oleadas[0]?.hora ?? null);
  const d = distanciaDelMotor(e.distancia);
  const r = e.respuestas;
  let tiempo: number | null = null;
  let por: SalidaDelAtleta["por"] = null;
  if (d && r.marca_distancia && r.marca_s && MARCA_DE_LA_DISTANCIA[d] === r.marca_distancia && METROS_DE_CARRERA[d]) {
    tiempo = r.marca_s;
    por = "marca";
  } else if (r.tiempo_objetivo_min) {
    tiempo = r.tiempo_objetivo_min * 60;
    por = "objetivo";
  } else if (ritmo.tiempo_s) {
    tiempo = (ritmo.tiempo_s.rapido + ritmo.tiempo_s.lento) / 2;
    por = "prevision";
  }
  const oleada = oleadaDelTiempo(oleadas, tiempo);
  return { hora: oleada?.hora ?? oficial, oficial, oleada, por: oleada ? por : null, tiempo_s: oleada ? tiempo : null, oleadas };
}

export const DIAS_DEL_CALENDARIO = 28;

/**
 * El plan de ritmo de la carrera a pie (no en triatlón: R7 no da ritmo): la meta de R7, el
 * perfil y la línea del catálogo (`recorrido_a_pie`), SU salida y, con previsión, sus horas.
 */
export function planDeRitmoDelInforme(e: EntradaDeLasReglas, ritmo: RitmoDeCarrera, salida: string | null, P: ReturnType<typeof parametrosCon>): PlanDeRitmo | null {
  if (!ritmo.aplica || !ritmo.tiempo_s) return null;
  const d = distanciaDelMotor(e.distancia);
  const metros = (d ? METROS_DE_CARRERA[d] : null) ?? e.metros.carrera;
  const r = e.recorrido_a_pie ?? null;
  const objetivo = ritmo.objetivo_s ?? Math.round((ritmo.tiempo_s.rapido + ritmo.tiempo_s.lento) / 2);
  return planDeRitmo(
    {
      perfil: r?.perfil ?? null,
      distancia_km: metros ? metros / 1000 : null,
      objetivo_s: objetivo,
      banda_s: Math.round((ritmo.tiempo_s.lento - ritmo.tiempo_s.rapido) / 2),
      trazado: r?.trazado ?? null,
      vueltas: r?.vueltas ?? 1,
      salida,
      horas: e.clima?.origen === "prevision" ? (e.clima.horas ?? null) : null,
    },
    P,
  );
}

export function planDelInforme(e: EntradaDeLasReglas, productos: Record<string, string | null> | null = null): PlanDelInforme {
  const P = parametrosCon(e.parametros);
  const d = distanciaDelMotor(e.distancia);
  const triatlon = d ? ES_TRIATLON[d] : e.deporte === "triathlon";
  const faltan = e.fecha ? diasEntre(e.hoy, e.fecha) : null;

  const ritmo = ritmoDeCarrera(e, P);
  // SU salida: todo lo que va a una hora (la comida previa, el día D, los pasos) cuenta desde aquí.
  const salida = salidaDelAtleta(e, ritmo);
  const deSuSalida: EntradaDeLasReglas = { ...e, hora_salida: salida.hora };
  const ritmo_por_tramos = planDeRitmoDelInforme(e, ritmo, salida.hora, P);
  const duracion = duracionPrevista(e, P, ritmo);
  const T = duracion.min;
  const hidratos = hidratosEnCarrera(T, e, P);
  const intestino = entrenarElIntestino(hidratos, e.respuestas, P, faltan);
  const tirada_larga = tiradaLarga(e, T, ritmo, P);
  // R4 antes que R3: la carga acaba 2 h antes de la comida previa (carga-de-hidratos.ts).
  const comida = comidaPrevia(T, deSuSalida, P, nivelDeCarga(e.respuestas, P).nivel);
  const carga = cargaDeHidratos(T, deSuSalida, P, comida);
  const afin = afinamiento(e, P);
  const calor = aclimatacionAlCalor(e, P);
  const bici = biciYTransicion(e, P);
  const clima = climaDeLasReglas(e, P);
  const cafeDeR11 = cafeina(e, P);
  const sanitario = banderaSanitaria(P);
  const despues_de_meta = despuesDeMeta(e, P);
  const bebida = bandaDeBebida(T, e.clima, P);
  const sodio = bandaDeSodio(T, bebida, P);
  const avituallamientos = estrategiaDeAvituallamientos(e, T, hidratos, ritmo, P, productos, ritmo_por_tramos);
  const tomas = tomasDelPlan(e, T, hidratos, ritmo, cafeDeR11, P, ritmo_por_tramos);
  const cafe = cafeinaConLasTomas(cafeDeR11, tomas, e.productos ?? []);
  const pasos = pasosDelRitmo(ritmo, ritmo_por_tramos, salida.hora, P);
  const tiempo_en_carrera = tiempoEnCarrera(e.clima, P);
  const plan_b = planBDelRitmo(ritmo, pasos, P, { maraton: d === "marathon", tomas: tomas.estado === "plan", calor: hayCalorEnCarrera(tiempo_en_carrera) });
  const calentamiento = calentamientoDelPlan(e, P, { calor: bebida.banda === "alta", espera_larga: salida.oleadas.length > 1 });

  const plan: PlanDelInforme = {
    reglas_version: REGLAS_VERSION,
    distancia: d,
    triatlon,
    dias_hasta_la_carrera: faltan,
    duracion,
    hidratos,
    intestino,
    carga,
    comida_previa: comida,
    afinamiento: afin,
    calor,
    ritmo,
    bici,
    clima,
    cafeina: cafe,
    sanitario,
    bebida,
    sodio,
    avituallamientos,
    tomas,
    calendario: [],
    avisos: [],
    salida,
    ritmo_por_tramos,
    pasos,
    plan_b,
    calentamiento,
    despues_de_meta,
    tirada_larga,
    tiempo_en_carrera,
  };
  plan.calendario = calendarioDelPlan(plan, e.fecha);
  plan.avisos = avisosDelPlan(plan, e);
  return plan;
}

function avisosDelPlan(p: PlanDelInforme, e: EntradaDeLasReglas): ClaveDeAviso[] {
  const a: ClaveDeAviso[] = [];
  if (p.duracion.origen === "tipica") a.push("duracion_generica");
  if (p.ritmo.objetivo_mas_rapido_que_la_marca) a.push("objetivo_mas_rapido_que_la_marca");
  if (p.ritmo.objetivo_mas_lento_que_la_marca) a.push("objetivo_mas_lento_que_la_marca");
  if (p.ritmo.motivo === "sin_marca_ni_objetivo") a.push("ritmo_sin_marca_ni_objetivo");
  if (!e.clima) a.push("sin_clima");
  if (p.calor.aplica && p.calor.motivo === "calor_tipico") a.push("calor_tipico");
  if (p.calor.aplica && p.calor.motivo === "calor_previsto_tarde") a.push("calor_previsto");
  if (p.bici.aplica && !p.bici.pct_ftp) a.push("pct_ftp_sin_fijar");
  if (p.dias_hasta_la_carrera !== null && p.dias_hasta_la_carrera >= 0 && p.dias_hasta_la_carrera < DIAS_DEL_CALENDARIO) a.push("carrera_en_menos_de_28_dias");
  if (!p.avituallamientos.publicados) a.push("sin_puestos_publicados");
  if (p.avituallamientos.llevar_propio) a.push("llevar_hidratos_propios");
  if (p.dias_hasta_la_carrera !== null && p.dias_hasta_la_carrera < 0) a.push("fecha_pasada");
  if (p.tirada_larga?.corta) a.push("tirada_larga_corta");
  return a;
}

/** Los días con algo que hacer, de D-28 (o de hoy, si queda menos) a D-0. */
export function calendarioDelPlan(p: PlanDelInforme, fecha: string | null): DiaDelCalendario[] {
  if (!fecha || p.dias_hasta_la_carrera === null || p.dias_hasta_la_carrera < 0) return [];
  // Siempre de D-28 a D-0, aunque el informe se haga más tarde (o se rehaga a
  // D-7): lo ya pasado se ve como pasado (lo marca la página), no se amontona hoy.
  const inicio = -DIAS_DEL_CALENDARIO;
  const eventos: Array<{ dia: number } & EventoDelCalendario> = [];
  const poner = (dia: number | null, clave: ClaveDeEvento, t: { regla: IdDeRegla; grado: Grado }) => {
    if (dia === null || dia > 0) return;
    eventos.push({ dia: Math.max(dia, inicio), clave, regla: t.regla, grado: t.grado });
  };
  if (p.intestino.aplica) poner(p.intestino.desde_dia, "intestino_empieza", p.intestino);
  if (p.calor.aplica && p.calor.motivo === "calor_tipico") {
    poner(p.calor.desde_dia, "calor_empieza", p.calor);
    if (p.calor.hasta_dia !== null && p.calor.hasta_dia >= inicio) poner(p.calor.hasta_dia, "calor_termina", p.calor);
  }
  if (p.afinamiento.aplica && p.afinamiento.dias) poner(-p.afinamiento.dias.max, "afinamiento_empieza", p.afinamiento);
  if (p.clima.origen !== "prevision" && p.dias_hasta_la_carrera >= 7) poner(-7, "prevision", p.clima);
  if (p.carga.aplica) {
    // Desde pc-reglas-1.4, el día de su primera comida; las de antes, las horas máximas en días.
    poner(p.carga.inicio?.dia ?? -Math.ceil((p.carga.horas_de_carga ?? p.carga.horas.max) / 24), "carga_empieza", p.carga);
    poner(-1, "carga_ultimo_dia", p.carga);
  }
  poner(-1, "nada_nuevo", { regla: "R2", grado: "alta" });
  poner(0, "comida_previa", p.comida_previa);
  if (p.cafeina.aplica && p.cafeina.antes_mg_max > 0) poner(0, "cafeina", p.cafeina);
  poner(0, "carrera", { regla: "R10", grado: p.clima.grado });

  const porDia = new Map<number, EventoDelCalendario[]>();
  for (const x of eventos) {
    const lista = porDia.get(x.dia) ?? [];
    if (!lista.some((y) => y.clave === x.clave)) lista.push({ clave: x.clave, regla: x.regla, grado: x.grado });
    porDia.set(x.dia, lista);
  }
  return [...porDia.entries()]
    .sort(([a], [b]) => a - b)
    .map(([dia, ev]) => ({ dia, fecha: sumarDias(fecha, dia), eventos: ev }));
}
