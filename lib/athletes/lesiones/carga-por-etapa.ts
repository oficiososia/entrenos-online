/**
 * carga-por-etapa.ts — CUÁNTO DE LO PLANIFICADO SE HACE EN LA DISCIPLINA QUE
 * CARGA LA LESIÓN, según la ETAPA y la zona/tejido, aunque la etapa no traiga
 * restricciones escritas. PURO: sin BD, sin reloj (hoy entra), sin LLM.
 *
 * Por qué existe (26-oct-2026): Iván (gemelo/sóleo) y Alejandro (tobillo)
 * estaban en «vuelta» SIN restricciones y «Aplicar» les pasó la semana del
 * grupo tal cual. La etapa sola tiene que bajar la carga de la disciplina que
 * carga la zona (`disciplinasQueCargan`, etapas.ts) y devolverla semana a
 * semana:
 *
 *   factor(semana) = min(1, inicial + (1 − inicial) × semana / semanasHasta100)
 *
 *   · `semana` = semanas enteras desde el inicio de la etapa hasta la sesión.
 *   · factor 0 → la disciplina no se hace (`sin:<disc>`: la matriz la sustituye).
 *   · mientras factor < 1 rige `topeZonaMientrasSube` (`tope_zona:<disc>:Zn`):
 *     volumen antes que intensidad.
 *
 * Se traduce a lo que ya existe: códigos del vocabulario (los añade
 * `restriccionesQueRigen`, injuries.ts, a los de la etapa, gana el más
 * restrictivo) y un factor de volumen por disciplina
 * (`EngineConstraints.volumeFactorByDiscipline`) que `adaptarPorLesion`
 * convierte en «reducir». Así lo cumplen Aplicar del grupo, «Poner la semana»,
 * Duplicar, el «＋» del día y la carga del mapa (`carga-prevista.ts`) con UNA
 * regla.
 *
 * TODOS LOS NÚMEROS SON DOCTRINA A CALIBRAR POR EL ENTRENADOR. Cada uno lleva
 * su procedencia y su fuente (brief del investigador, 26-oct-2026). Él los
 * cambia en cada etapa (`injury_stages.politica.carga`, `cargaDeLaEtapa`).
 */

import {
  cargaDeLaPoliticaSchema,
  disciplinasQueCargan,
  etapaEnLaFecha,
  inicioDe,
  type CargaDeLaPolitica,
  type Etapa,
  type InjuryStageRow,
  type Tejido,
} from "@/lib/athletes/lesiones/etapas";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                  */
/* -------------------------------------------------------------------------- */

/** El grupo de lesión que fija los números de partida. */
export type GrupoDeCarga = "pantorrilla" | "tobillo" | "tendon" | "hueso" | "otra";

/** De dónde sale un número. */
export type ProcedenciaDeCarga = "RESPALDO" | "EXTRAPOLADO" | "OPINION_EXPERTA" | "SIN_RESPALDO";

export interface CargaDeEtapa {
  /** Fracción del volumen planificado de la disciplina que carga, al empezar la etapa. 0 = no se hace. */
  factorInicial: number;
  /** Semanas hasta volver al 100 % (subida lineal). null = no sube sola. */
  semanasHasta100: number | null;
  /** Zona máxima mientras el factor no llega a 1. null = sin tope. */
  topeZonaMientrasSube: string | null;
  procedencia: ProcedenciaDeCarga;
  fuente: string;
}

const SIN_AJUSTE: CargaDeEtapa = {
  factorInicial: 1,
  semanasHasta100: null,
  topeZonaMientrasSube: null,
  procedencia: "SIN_RESPALDO",
  fuente: "sin número de partida: lo decide el entrenador",
};

/**
 * Los números de partida por grupo y etapa (el alta no ajusta nada). A
 * CALIBRAR TODOS. Fuentes:
 *  · Green et al. 2022, Sports Med Open 8:10 — pantorrilla: no correr hasta
 *    caminar sin dolor y 20 saltos a una pierna; volumen antes que velocidad.
 *  · Vuurberg et al. 2018, BJSM 52:956 — tobillo: tratamiento funcional, sin
 *    plazo numérico para volver a correr.
 *  · Frandsen et al. 2025, BJSM 59:1203 — ninguna sesión >10 % sobre la más
 *    larga de 30 días (corredores sanos: EXTRAPOLADO).
 *  · Silbernagel et al. 2007, AJSM 35:897 — tendón: seguir corriendo con
 *    dolor ≤5/10 no empeora: sin factor fijo.
 *  · Warden, Edwards & Willy 2021, JOSPT 51:322 — hueso: cruzado hasta 5 días
 *    sin dolor; progresión por etapas.
 * Los factores iniciales y las semanas hasta el 100 % NO están en ninguna
 * fuente (SIN_RESPALDO): son el punto de partida prudente que él retoca.
 */
export const PARAMETROS_DE_CARGA_POR_ETAPA: Readonly<Record<GrupoDeCarga, Readonly<Record<Exclude<Etapa, "alta">, CargaDeEtapa>>>> = {
  pantorrilla: {
    aguda: { factorInicial: 0, semanasHasta100: null, topeZonaMientrasSube: null, procedencia: "OPINION_EXPERTA", fuente: "Green 2022 (Sports Med Open 8:10): sin carrera hasta caminar sin dolor" },
    controlada: { factorInicial: 0, semanasHasta100: null, topeZonaMientrasSube: null, procedencia: "OPINION_EXPERTA", fuente: "Green 2022: entra a correr con 20 saltos a una pierna sin síntomas" },
    vuelta: { factorInicial: 0.35, semanasHasta100: 4, topeZonaMientrasSube: "Z3", procedencia: "SIN_RESPALDO", fuente: "30-40 % y 3-4 semanas: sin respaldo; tope Z3 y volumen antes que calidad: Green 2022" },
  },
  tobillo: {
    aguda: { factorInicial: 0, semanasHasta100: null, topeZonaMientrasSube: null, procedencia: "RESPALDO", fuente: "Vuurberg 2018 (BJSM 52:956): tratamiento funcional, sin carrera" },
    controlada: { factorInicial: 0, semanasHasta100: null, topeZonaMientrasSube: null, procedencia: "RESPALDO", fuente: "Vuurberg 2018: ejercicio supervisado antes de correr" },
    vuelta: { factorInicial: 0.45, semanasHasta100: 4, topeZonaMientrasSube: "Z2", procedencia: "SIN_RESPALDO", fuente: "40-50 % y 3-4 semanas, llano y Z2: sin respaldo (Vuurberg 2018 no da plazos)" },
  },
  tendon: {
    aguda: { ...SIN_AJUSTE, procedencia: "RESPALDO", fuente: "Silbernagel 2007 (AJSM 35:897): se sigue con dolor ≤5/10, sin factor fijo" },
    controlada: { ...SIN_AJUSTE, procedencia: "RESPALDO", fuente: "Silbernagel 2007: se sigue con dolor ≤5/10, sin factor fijo" },
    vuelta: { ...SIN_AJUSTE, procedencia: "RESPALDO", fuente: "Silbernagel 2007: se sigue con dolor ≤5/10, sin factor fijo" },
  },
  hueso: {
    aguda: { factorInicial: 0, semanasHasta100: null, topeZonaMientrasSube: null, procedencia: "OPINION_EXPERTA", fuente: "Warden 2021 (JOSPT 51:322): cruzado hasta 5 días sin dolor" },
    controlada: { factorInicial: 0, semanasHasta100: null, topeZonaMientrasSube: null, procedencia: "OPINION_EXPERTA", fuente: "Warden 2021: cruzado hasta 5 días sin dolor" },
    vuelta: { factorInicial: 0.5, semanasHasta100: 6, topeZonaMientrasSube: "Z2", procedencia: "SIN_RESPALDO", fuente: "por etapas (Warden 2021); 50 % y 6 semanas: sin respaldo" },
  },
  otra: { aguda: SIN_AJUSTE, controlada: SIN_AJUSTE, vuelta: SIN_AJUSTE },
};

/** El grupo de una lesión: el tejido manda si es hueso o tendón; si no, la zona. */
export function grupoDeCarga(l: { body_zone: string; tejido?: Tejido | null }): GrupoDeCarga {
  if (l.tejido === "hueso") return "hueso";
  if (l.tejido === "tendon") return "tendon";
  if (l.body_zone === "gemelo_soleo") return "pantorrilla";
  if (l.body_zone === "tobillo") return "tobillo";
  return "otra";
}

/* -------------------------------------------------------------------------- */
/* Lo que él cambia en la etapa (`injury_stages.politica.carga`)               */
/* -------------------------------------------------------------------------- */

function cargaDeLaPolitica(raw: unknown): CargaDeLaPolitica | null {
  if (!raw || typeof raw !== "object") return null;
  const r = cargaDeLaPoliticaSchema.safeParse((raw as { carga?: unknown }).carga);
  return r.success ? r.data : null;
}

/** Los números que rigen en una etapa: la partida de su grupo con lo que él cambió encima. PURA. */
export function cargaDeLaEtapa(
  l: { body_zone: string; tejido?: Tejido | null },
  etapa: Pick<InjuryStageRow, "etapa" | "politica">,
): CargaDeEtapa & { suya: boolean } {
  if (etapa.etapa === "alta") return { ...SIN_AJUSTE, suya: false };
  const base = PARAMETROS_DE_CARGA_POR_ETAPA[grupoDeCarga(l)][etapa.etapa];
  const suya = cargaDeLaPolitica(etapa.politica);
  if (!suya || Object.keys(suya).length === 0) return { ...base, suya: false };
  return {
    factorInicial: suya.factorInicial ?? base.factorInicial,
    semanasHasta100: suya.semanasHasta100 !== undefined ? suya.semanasHasta100 : base.semanasHasta100,
    topeZonaMientrasSube: suya.topeZonaMientrasSube !== undefined ? suya.topeZonaMientrasSube : base.topeZonaMientrasSube,
    procedencia: base.procedencia,
    fuente: "la ha puesto el entrenador en la etapa",
    suya: true,
  };
}

/* -------------------------------------------------------------------------- */
/* En una fecha                                                                */
/* -------------------------------------------------------------------------- */

export interface CargaEnLaFecha {
  injuryId: string;
  etapa: InjuryStageRow;
  /** Las disciplinas que carga la zona (las que se ajustan). */
  disciplinas: ("natacion" | "ciclismo" | "carrera")[];
  /** Fracción del volumen planificado (0-1). */
  factor: number;
  /** Zona tope (solo mientras factor < 1). */
  topeZona: string | null;
  /** Semana de la etapa (0 = la primera). */
  semana: number;
  numeros: CargaDeEtapa & { suya: boolean };
}

function semanasEntre(desde: string, hasta: string): number {
  const a = Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10));
  const b = Date.UTC(+hasta.slice(0, 4), +hasta.slice(5, 7) - 1, +hasta.slice(8, 10));
  return Math.max(0, Math.floor((b - a) / (7 * 86_400_000)));
}

/** El factor de una semana de la etapa. PURA. */
export function factorEnLaSemana(n: Pick<CargaDeEtapa, "factorInicial" | "semanasHasta100">, semana: number): number {
  if (n.factorInicial >= 1) return 1;
  if (n.semanasHasta100 == null) return n.factorInicial;
  const f = n.factorInicial + ((1 - n.factorInicial) * semana) / n.semanasHasta100;
  return Math.min(1, Math.round(f * 100) / 100);
}

/**
 * Lo que la etapa de ESTA lesión hace con la carga en `fecha`. `null` = no
 * ajusta nada (de alta, sin etapa, grupo sin números o ya al 100 %). PURA.
 */
export function cargaEnLaFecha(
  l: {
    id: string;
    body_zone: string;
    tejido?: Tejido | null;
    status: string;
    etapas: readonly InjuryStageRow[];
    etapa_actual_id?: string | null;
  },
  fecha: string,
  hoy: string,
): CargaEnLaFecha | null {
  if (l.status === "historica") return null;
  const etapa = etapaEnLaFecha({ etapas: l.etapas ?? [], etapa_actual_id: l.etapa_actual_id ?? null }, fecha, hoy);
  if (!etapa || etapa.etapa === "alta") return null;
  // `solo_rodillo` en la etapa (clavícula con rodillo, su decisión del 24-oct): la bici
  // SE MANTIENE en rodillo; la carga no se la quita (batería del 2-nov: la quitaba en aguda).
  const disciplinas = disciplinasQueCargan(l.body_zone).filter((d) => !(d === "ciclismo" && (etapa.restrictions ?? []).includes("solo_rodillo")));
  if (disciplinas.length === 0) return null;
  const numeros = cargaDeLaEtapa(l, etapa);
  const inicio = inicioDe(etapa) ?? fecha;
  const semana = semanasEntre(inicio, fecha);
  const factor = factorEnLaSemana(numeros, semana);
  if (factor >= 1) return null;
  return {
    injuryId: l.id,
    etapa,
    disciplinas,
    factor,
    topeZona: factor > 0 ? numeros.topeZonaMientrasSube : null,
    semana,
    numeros,
  };
}

/** Los códigos del vocabulario que la carga de la etapa añade en esa fecha. PURA. */
export function codigosDeLaCarga(c: CargaEnLaFecha | null): string[] {
  if (!c) return [];
  if (c.factor <= 0) return c.disciplinas.map((d) => `sin:${d}`);
  return c.topeZona ? c.disciplinas.map((d) => `tope_zona:${d}:${c.topeZona}`) : [];
}

/** Lo que el mapa necesita: el factor por disciplina en un día (gana el más bajo entre lesiones). PURA. */
export function factorDeCargaPorLesion(
  lesiones: ReadonlyArray<Parameters<typeof cargaEnLaFecha>[0]>,
  fecha: string,
  hoy: string,
): Partial<Record<"natacion" | "ciclismo" | "carrera", number>> {
  const out: Partial<Record<"natacion" | "ciclismo" | "carrera", number>> = {};
  for (const l of lesiones) {
    const c = cargaEnLaFecha(l, fecha, hoy);
    if (!c) continue;
    for (const d of c.disciplinas) out[d] = Math.min(out[d] ?? 1, c.factor);
  }
  return out;
}
