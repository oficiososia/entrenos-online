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
 * y UNAS respuestas, y arma el calendario de D-28 a D-0. Es lo que se guarda en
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
  cargaDeHidratos,
  climaDeLasReglas,
  comidaPrevia,
  diasEntre,
  distanciaDelMotor,
  duracionPrevista,
  entrenarElIntestino,
  ES_TRIATLON,
  hidratosEnCarrera,
  parametrosCon,
  REGLAS_VERSION,
  ritmoDeCarrera,
  sumarDias,
  type AclimatacionAlCalor,
  type Afinamiento,
  type BandaConTraza,
  type BanderaSanitaria,
  type BiciYTransicion,
  type Cafeina,
  type CargaDeHidratos,
  type ClimaDeLasReglas,
  type ComidaPrevia,
  type DistanciaDelMotor,
  type Duracion,
  type EntradaDeLasReglas,
  type EntrenarElIntestino,
  type Grado,
  type HidratosEnCarrera,
  type IdDeRegla,
  type RitmoDeCarrera,
} from "./reglas";
import { estrategiaDeAvituallamientos, type EstrategiaDeAvituallamientos } from "./estrategia-avituallamientos";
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
}

export const DIAS_DEL_CALENDARIO = 28;

export function planDelInforme(e: EntradaDeLasReglas, productos: Record<string, string | null> | null = null): PlanDelInforme {
  const P = parametrosCon(e.parametros);
  const d = distanciaDelMotor(e.distancia);
  const triatlon = d ? ES_TRIATLON[d] : e.deporte === "triathlon";
  const faltan = e.fecha ? diasEntre(e.hoy, e.fecha) : null;

  const ritmo = ritmoDeCarrera(e, P);
  const duracion = duracionPrevista(e, P, ritmo);
  const T = duracion.min;
  const hidratos = hidratosEnCarrera(T, e, P);
  const intestino = entrenarElIntestino(hidratos, e.respuestas, P, faltan);
  const carga = cargaDeHidratos(T, P);
  const comida = comidaPrevia(e, P);
  const afin = afinamiento(e, P);
  const calor = aclimatacionAlCalor(e, P);
  const bici = biciYTransicion(e, P);
  const clima = climaDeLasReglas(e, P);
  const cafeDeR11 = cafeina(e, P);
  const sanitario = banderaSanitaria(P);
  const bebida = bandaDeBebida(T, e.clima, P);
  const sodio = bandaDeSodio(T, bebida, P);
  const avituallamientos = estrategiaDeAvituallamientos(e, T, hidratos, ritmo, P, productos);
  const tomas = tomasDelPlan(e, T, hidratos, ritmo, cafeDeR11, P);
  const cafe = cafeinaConLasTomas(cafeDeR11, tomas);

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
    poner(-Math.ceil(p.carga.horas.max / 24), "carga_empieza", p.carga);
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
