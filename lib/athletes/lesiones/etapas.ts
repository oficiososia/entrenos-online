/**
 * etapas.ts — LA LESIÓN COMO OBJETO VIVO: su vocabulario (etapas, tejido,
 * inicio, «cómo la llevamos», decisión por carrera), qué etapa rige en una
 * FECHA, el único cálculo del estado grueso (`status`) desde la etapa, «Pasar
 * de etapa» y las plantillas de etapas por tejido. PURO: sin BD, sin reloj (la
 * fecha de hoy entra como argumento), sin LLM.
 *
 * Diseño: docs/specs/gestion-de-lesiones/propuesta.md §3 (aprobado por el
 * entrenador el 22-oct-2026, decisiones 1, 3, 4, 10 y 11).
 *
 * ── LAS DOS REGLAS QUE ESTE MÓDULO GUARDA ───────────────────────────────────
 *  1. Nunca se pasa de etapa sola por llegar la fecha (R1: se pasa por
 *     criterio). Si la fecha prevista de la siguiente ya pasó y él no la ha
 *     pasado, la PREVISIÓN se desplaza: la siguiente empieza, como pronto,
 *     mañana (`etapaEnLaFecha`). Nada se escribe a escondidas.
 *  2. `status` y `resolved_on` de `athlete_injuries` salen SOLO de aquí
 *     (`estadoDesdeEtapas`): un concepto, un sitio. Lo usan el guardado de la
 *     lesión y «Pasar de etapa» (`app/(app)/athletes/[id]/injuries-actions.ts`).
 *
 * Lo leen `lib/athletes/injuries.ts` (las restricciones que rigen en una
 * fecha), `lib/athletes/lesiones/adaptar.ts`, las lecturas de
 * `lib/athletes/injuries-queries.ts` y la ficha
 * (`components/athletes/athlete-injuries-card.tsx`).
 */

import { z } from "zod";

import { shiftIso } from "@/lib/periodization/utils";

/* -------------------------------------------------------------------------- */
/* 1. Vocabulario                                                              */
/* -------------------------------------------------------------------------- */

/** Las etapas (espejo del CHECK de `injury_stages.etapa`). */
export const ETAPAS = ["aguda", "controlada", "vuelta", "alta"] as const;
export type Etapa = (typeof ETAPAS)[number];

export const ETAPA_LABEL: Record<Etapa, string> = {
  aguda: "Aguda",
  controlada: "Controlada",
  vuelta: "Vuelta progresiva",
  alta: "Alta",
};

/** El estado grueso de `athlete_injuries.status` que corresponde a cada etapa. */
export const STATUS_DE_ETAPA = {
  aguda: "activa",
  controlada: "activa",
  vuelta: "recuperandose",
  alta: "historica",
} as const satisfies Record<Etapa, "activa" | "recuperandose" | "historica">;

/** El tejido (espejo del CHECK de `athlete_injuries.tejido`). */
export const TEJIDOS = ["hueso", "tendon", "musculo", "articulacion", "otro"] as const;
export type Tejido = (typeof TEJIDOS)[number];

export const TEJIDO_LABEL: Record<Tejido, string> = {
  hueso: "Hueso",
  tendon: "Tendón",
  musculo: "Músculo",
  articulacion: "Articulación",
  otro: "Otro",
};

/** Cómo empezó (consenso IOC, R8). */
export const INICIOS = ["agudo", "repetitivo", "mixto"] as const;
export type Inicio = (typeof INICIOS)[number];

export const INICIO_LABEL: Record<Inicio, string> = {
  agudo: "Agudo",
  repetitivo: "Repetitivo",
  mixto: "Mixto",
};

/** «Cómo la llevamos» (decisión 3). NULL en BD = sin plan de gestión. */
export const OBJETIVOS_DE_GESTION = ["mantener_forma", "proteger", "llegar_a_carrera", "aprovechar"] as const;
export type ObjetivoDeGestion = (typeof OBJETIVOS_DE_GESTION)[number];

export const OBJETIVO_LABEL: Record<ObjetivoDeGestion, string> = {
  mantener_forma: "Mantener la forma",
  proteger: "Proteger",
  llegar_a_carrera: "Llegar a la carrera",
  aprovechar: "Aprovechar",
};

/** Qué pasa con una carrera dentro de la lesión (decisión 11). */
export const DECISIONES_DE_CARRERA = ["mantener", "sin_objetivo", "no_va", "pendiente"] as const;
export type DecisionDeCarrera = (typeof DECISIONES_DE_CARRERA)[number];

export const DECISION_DE_CARRERA_LABEL: Record<DecisionDeCarrera, string> = {
  mantener: "Se mantiene",
  sin_objetivo: "Va, sin objetivo",
  no_va: "No va",
  pendiente: "Pendiente",
};

/**
 * Los números de doctrina de la gestión de lesiones que NO ha dado él: todos
 * A CALIBRAR. Variables con nombre, nunca un número suelto en el código.
 */
export const PARAMETROS_DE_LESION = {
  /** Semanas por peldaño de la escalera de vuelta (propuesta §3.4: «1 peldaño por semana»). A calibrar. */
  semanasPorPeldanoDeVuelta: 1,
  /** Cuántas sesiones de la disciplina en vuelta son peldaño en una semana (§5.6: «p. ej. 2-3»). A calibrar. */
  sesionesDeVueltaPorSemana: 2,
  /** Lo que hace «Una semana más». */
  diasDeUnaSemanaMas: 7,
  /** Días tras el alta prevista en los que una carrera aún cuenta como «dentro de la lesión» (afinamiento por defecto). A calibrar. */
  diasDeAfinamientoPorDefecto: 14,
} as const;

/**
 * Umbral de dolor por tejido (decisión 10, R3/R4): hueso 0/10 y tendón ≤5/10
 * con respaldo; el resto lo fija él (null = sin decir).
 */
export const UMBRAL_DE_DOLOR_POR_TEJIDO: Readonly<Record<Tejido, number | null>> = {
  hueso: 0,
  tendon: 5,
  musculo: null,
  articulacion: null,
  otro: null,
};

/** El umbral que rige: el de la etapa si lo puso; si no, el de su tejido. */
export function umbralDeDolor(tejido: Tejido | null, umbralDeLaEtapa: number | null | undefined): number | null {
  if (umbralDeLaEtapa != null) return umbralDeLaEtapa;
  return tejido ? UMBRAL_DE_DOLOR_POR_TEJIDO[tejido] : null;
}

/* -------------------------------------------------------------------------- */
/* 2. La etapa guardada                                                        */
/* -------------------------------------------------------------------------- */

/** Una excepción suya a la matriz de sustitución (`injury_stages.politica`). */
export const excepcionSchema = z.object({
  /** «sin:carrera», «tope_zona:carrera», «sin:natacion», «sin:ciclismo». */
  restriccion: z.string().min(1).max(40),
  tipo: z.enum(["suave", "larga", "series", "tecnica", "gym"]),
  /** null = en cualquier fase. */
  fase: z.enum(["base", "especifico", "pico", "descarga", "transicion", "mantenimiento"]).nullable().default(null),
  /** Una de las opciones de esa celda (`OpcionDeCelda.id` de matriz.ts). */
  opcion: z.string().min(1).max(40),
});
export type ExcepcionALaMatriz = z.infer<typeof excepcionSchema>;

/**
 * Su ajuste de la CARGA en esta etapa (`politica.carga`): lo que ponga manda
 * sobre los números de partida de `carga-por-etapa.ts`. Ausente = la partida.
 */
export const cargaDeLaPoliticaSchema = z.object({
  /** Fracción del volumen planificado al empezar la etapa (0 = no se hace). */
  factorInicial: z.number().min(0).max(1).optional(),
  /** Semanas hasta el 100 %; null = no sube sola. */
  semanasHasta100: z.number().int().min(1).max(52).nullable().optional(),
  /** Zona tope mientras sube; null = sin tope. */
  topeZonaMientrasSube: z.string().regex(/^Z[1-7]$/).nullable().optional(),
});
export type CargaDeLaPolitica = z.infer<typeof cargaDeLaPoliticaSchema>;

export const politicaSchema = z.object({
  excepciones: z.array(excepcionSchema).max(40).default([]),
  carga: cargaDeLaPoliticaSchema.optional(),
});
export type PoliticaDeEtapa = z.infer<typeof politicaSchema>;

/** La política guardada, leída sin romper: lo que no valga se ignora. */
export function leerPolitica(raw: unknown): PoliticaDeEtapa {
  const r = politicaSchema.safeParse(raw ?? {});
  return r.success ? r.data : { excepciones: [] };
}

/** Fila de `injury_stages` tal como la devuelve PostgREST. */
export interface InjuryStageRow {
  id: string;
  injury_id: string;
  orden: number;
  etapa: Etapa;
  inicio_previsto: string | null;
  fin_previsto: string | null;
  inicio_real: string | null;
  fin_real: string | null;
  restrictions: string[];
  solo_aviso: string[];
  politica?: unknown;
  vuelta_family_id: string | null;
  vuelta_peldano_inicial: number | null;
  vuelta_ritmo: number | null;
  umbral_dolor: number | null;
  criterio_paso: string | null;
}

/** Columnas de `injury_stages` que leen la app y el motor. */
export const COLUMNAS_DE_ETAPA =
  "id, injury_id, orden, etapa, inicio_previsto, fin_previsto, inicio_real, fin_real, restrictions, solo_aviso, politica, vuelta_family_id, vuelta_peldano_inicial, vuelta_ritmo, umbral_dolor, criterio_paso";

/** Lo mínimo de una lesión para saber qué etapa rige. */
export interface LesionConEtapas {
  etapas: readonly InjuryStageRow[];
  etapa_actual_id: string | null;
}

/** Inicio que cuenta de una etapa: el real si lo hay; si no, el previsto. */
export function inicioDe(s: Pick<InjuryStageRow, "inicio_real" | "inicio_previsto">): string | null {
  return s.inicio_real ?? s.inicio_previsto;
}

/** Fin que cuenta de una etapa: el real si lo hay; si no, el previsto. */
export function finDe(s: Pick<InjuryStageRow, "fin_real" | "fin_previsto">): string | null {
  return s.fin_real ?? s.fin_previsto;
}

export function ordenadas<T extends { orden: number }>(etapas: readonly T[]): T[] {
  return [...etapas].sort((a, b) => a.orden - b.orden);
}

/** La etapa actual: la marcada; si no hay marca, la última con inicio real (o la primera). */
export function etapaActual(l: LesionConEtapas): InjuryStageRow | null {
  const es = ordenadas(l.etapas);
  if (es.length === 0) return null;
  const marcada = l.etapa_actual_id ? es.find((s) => s.id === l.etapa_actual_id) : undefined;
  if (marcada) return marcada;
  const empezadas = es.filter((s) => s.inicio_real != null);
  return empezadas[empezadas.length - 1] ?? es[0]!;
}

function diasEntre(a: string, b: string): number {
  const da = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const db = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((db - da) / 86_400_000);
}

/**
 * La etapa que rige en `fecha` (prevista si es futura). PURA.
 *
 *  · Las etapas ya pasadas y la actual, por sus fechas reales/previstas.
 *  · Las siguientes a la actual, por su previsión — pero si la siguiente ya
 *    debía haber empezado y él no la ha pasado, la previsión entera se
 *    desplaza para que empiece mañana (`hoy + 1`): nunca se pasa sola.
 *  · Antes de que empiece la primera: `null` (la lesión aún no rige).
 *
 * Lo que rige es la etapa con el inicio más tardío que no pasa de `fecha`
 * (una etapa sin inicio cuenta como empezada desde siempre).
 */
export function etapaEnLaFecha(l: LesionConEtapas, fecha: string, hoy: string): InjuryStageRow | null {
  const es = ordenadas(l.etapas);
  if (es.length === 0) return null;
  const actual = etapaActual(l);
  const iActual = actual ? es.findIndex((s) => s.id === actual.id) : -1;
  // El retraso de la previsión: la siguiente a la actual no empieza antes de mañana.
  const siguiente = iActual >= 0 ? es[iActual + 1] : undefined;
  const manana = shiftIso(hoy, 1);
  const inicioSiguiente = siguiente ? inicioDe(siguiente) : null;
  const retraso = siguiente && !siguiente.inicio_real && inicioSiguiente && inicioSiguiente < manana ? diasEntre(inicioSiguiente, manana) : 0;

  let rige: InjuryStageRow | null = null;
  for (let i = 0; i < es.length; i++) {
    const s = es[i]!;
    let inicio = inicioDe(s);
    if (i > iActual && iActual >= 0 && inicio && !s.inicio_real && retraso > 0) inicio = shiftIso(inicio, retraso);
    // La actual rige desde su inicio aunque una anterior tenga fechas raras.
    if (inicio == null || inicio <= fecha) rige = s;
    else if (i <= iActual) continue;
    else break;
  }
  // Antes de la actual nada puede regir después de ella en el tiempo: si la
  // fecha es posterior al inicio de la actual, la actual (o una posterior) manda.
  if (rige && actual && rige.orden < actual.orden) {
    const ia = inicioDe(actual);
    if (ia == null || ia <= fecha) rige = actual;
  }
  return rige;
}

/**
 * La ÚNICA etapa de una lesión que llega con un estado y una lista de
 * restricciones (el alta por cuestionario; la fila que había antes): la MISMA
 * regla que migra lo viejo (20261022120000 §7). activa → aguda; recuperandose
 * → vuelta con todo solo como aviso (lo que hacía la degradación); historica
 * → alta. PURA.
 */
export function etapaDesdeEstado(a: {
  id?: string;
  injuryId?: string;
  status: "activa" | "recuperandose" | "historica";
  started_on: string | null;
  resolved_on: string | null;
  restrictions?: readonly string[];
}): InjuryStageRow {
  const codes = [...(a.restrictions ?? [])];
  const etapa: Etapa = a.status === "activa" ? "aguda" : a.status === "recuperandose" ? "vuelta" : "alta";
  return {
    id: a.id ?? "",
    injury_id: a.injuryId ?? "",
    orden: 1,
    etapa,
    inicio_previsto: a.started_on,
    inicio_real: a.started_on,
    fin_previsto: a.status === "historica" ? a.resolved_on : null,
    fin_real: a.status === "historica" ? a.resolved_on : null,
    restrictions: codes,
    solo_aviso: a.status === "recuperandose" ? codes : [],
    politica: {},
    vuelta_family_id: null,
    vuelta_peldano_inicial: null,
    vuelta_ritmo: null,
    umbral_dolor: null,
    criterio_paso: null,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. El estado grueso, desde la etapa (el ÚNICO sitio que lo calcula)        */
/* -------------------------------------------------------------------------- */

export interface EstadoDeLaLesion {
  status: "activa" | "recuperandose" | "historica";
  /** Fecha de alta: solo si la etapa actual es `alta` (CHECK historica ⇔ resolved_on). */
  resolved_on: string | null;
  /** Inicio previsto del alta, o el fin previsto de la última etapa. */
  alta_prevista: string | null;
}

/** `status`, `resolved_on` y `alta_prevista` de una lesión con estas etapas y esta actual. PURA. */
export function estadoDesdeEtapas(
  etapas: ReadonlyArray<Pick<InjuryStageRow, "orden" | "etapa" | "inicio_previsto" | "fin_previsto" | "inicio_real" | "fin_real">>,
  ordenActual: number,
  hoy: string,
): EstadoDeLaLesion {
  const es = ordenadas(etapas);
  const actual = es.find((s) => s.orden === ordenActual) ?? es[0];
  const etapa: Etapa = actual?.etapa ?? "aguda";
  const alta = es.find((s) => s.etapa === "alta");
  const ultimaNoAlta = [...es].reverse().find((s) => s.etapa !== "alta");
  const altaPrevista = (alta ? inicioDe(alta) : null) ?? (ultimaNoAlta ? finDe(ultimaNoAlta) : null);
  return {
    status: STATUS_DE_ETAPA[etapa],
    resolved_on: etapa === "alta" ? (actual ? (inicioDe(actual) ?? hoy) : hoy) : null,
    alta_prevista: altaPrevista,
  };
}

/* -------------------------------------------------------------------------- */
/* 4. «Pasar de etapa» (§3.2): Pasa · Una semana más · Atrás una etapa         */
/* -------------------------------------------------------------------------- */

export const GESTOS_DE_ETAPA = ["pasa", "una_semana_mas", "atras"] as const;
export type GestoDeEtapa = (typeof GESTOS_DE_ETAPA)[number];

export const GESTO_LABEL: Record<GestoDeEtapa, string> = {
  pasa: "Pasa",
  una_semana_mas: "Una semana más",
  atras: "Atrás una etapa",
};

/** Lo que se reescribe de una etapa al pasar (solo fechas). */
export type FechasDeEtapa = Pick<InjuryStageRow, "orden" | "etapa" | "inicio_previsto" | "fin_previsto" | "inicio_real" | "fin_real">;

export type ResultadoDePasar =
  | { ok: true; etapas: FechasDeEtapa[]; ordenActual: number }
  | { ok: false; error: string };

function desplazar(s: FechasDeEtapa, dias: number): FechasDeEtapa {
  if (dias === 0) return s;
  return {
    ...s,
    inicio_previsto: s.inicio_previsto ? shiftIso(s.inicio_previsto, dias) : null,
    fin_previsto: s.fin_previsto ? shiftIso(s.fin_previsto, dias) : null,
  };
}

/**
 * Las fechas de las etapas tras un gesto suyo. PURA. Si él aguanta o adelanta
 * una etapa, las PREVISTAS de las siguientes se mueven lo mismo (§3.2); las
 * reales de lo ya vivido no se tocan.
 */
export function pasarDeEtapa(
  etapas: readonly FechasDeEtapa[],
  ordenActual: number,
  gesto: GestoDeEtapa,
  hoy: string,
): ResultadoDePasar {
  const es = ordenadas(etapas).map((s) => ({ ...s }));
  const i = es.findIndex((s) => s.orden === ordenActual);
  if (i < 0) return { ok: false, error: "No encuentro la etapa en la que está." };
  const actual = es[i]!;

  if (gesto === "una_semana_mas") {
    const dias = PARAMETROS_DE_LESION.diasDeUnaSemanaMas;
    actual.fin_previsto = actual.fin_previsto ? shiftIso(actual.fin_previsto, dias) : shiftIso(hoy, dias);
    for (let k = i + 1; k < es.length; k++) es[k] = desplazar(es[k]!, dias);
    return { ok: true, etapas: es, ordenActual };
  }

  if (gesto === "pasa") {
    const sig = es[i + 1];
    if (!sig) return { ok: false, error: "No hay una etapa siguiente: añádela en la lesión." };
    const delta = sig.inicio_previsto ? diasEntre(sig.inicio_previsto, hoy) : 0;
    actual.fin_real = actual.inicio_real && actual.inicio_real > shiftIso(hoy, -1) ? actual.inicio_real : shiftIso(hoy, -1);
    if (!actual.inicio_real) actual.inicio_real = actual.inicio_previsto && actual.inicio_previsto <= actual.fin_real ? actual.inicio_previsto : actual.fin_real;
    const movida = desplazar(sig, delta);
    movida.inicio_previsto = hoy;
    movida.inicio_real = hoy;
    movida.fin_real = null;
    if (movida.fin_previsto && movida.fin_previsto < hoy) movida.fin_previsto = hoy;
    es[i + 1] = movida;
    for (let k = i + 2; k < es.length; k++) es[k] = desplazar(es[k]!, delta);
    return { ok: true, etapas: es, ordenActual: movida.orden };
  }

  // Atrás una etapa: la anterior vuelve a regir desde hoy; la actual y las
  // siguientes se aplazan lo que dure la anterior (como mínimo, una semana).
  const ant = es[i - 1];
  if (!ant) return { ok: false, error: "Ya está en la primera etapa." };
  const duracionAnterior =
    ant.inicio_previsto && ant.fin_previsto ? Math.max(diasEntre(ant.inicio_previsto, ant.fin_previsto), PARAMETROS_DE_LESION.diasDeUnaSemanaMas) : PARAMETROS_DE_LESION.diasDeUnaSemanaMas;
  ant.fin_real = null;
  ant.fin_previsto = shiftIso(hoy, duracionAnterior);
  const nuevoInicio = shiftIso(ant.fin_previsto, 1);
  const delta = actual.inicio_previsto ? diasEntre(actual.inicio_previsto, nuevoInicio) : 0;
  es[i] = { ...desplazar(actual, delta), inicio_previsto: nuevoInicio, inicio_real: null, fin_real: null };
  for (let k = i + 1; k < es.length; k++) es[k] = desplazar(es[k]!, delta);
  return { ok: true, etapas: es, ordenActual: ant.orden };
}

/**
 * «Dar el alta» en `fecha`: la etapa actual (y las anteriores sin cerrar) se
 * cierran la víspera y la de alta empieza ese día; si la lesión no tenía etapa
 * de alta, se añade al final. PURA.
 */
export function darElAlta(
  etapas: readonly FechasDeEtapa[],
  ordenActual: number,
  fecha: string,
): { etapas: FechasDeEtapa[]; ordenActual: number; nueva: boolean } {
  const es = ordenadas(etapas).map((s) => ({ ...s }));
  const victima = shiftIso(fecha, -1);
  let alta = es.find((s) => s.etapa === "alta" && s.orden > ordenActual) ?? es.find((s) => s.etapa === "alta");
  let nueva = false;
  if (!alta) {
    const orden = (es[es.length - 1]?.orden ?? 0) + 1;
    alta = { orden, etapa: "alta", inicio_previsto: fecha, fin_previsto: null, inicio_real: fecha, fin_real: null };
    es.push(alta);
    nueva = true;
  }
  for (const s of es) {
    if (s.orden >= alta.orden) continue;
    if (s.orden <= ordenActual && s.fin_real == null) {
      const inicio = inicioDe(s);
      s.fin_real = inicio && inicio > victima ? inicio : victima;
      if (!s.inicio_real) s.inicio_real = inicio && inicio <= s.fin_real ? inicio : s.fin_real;
    }
  }
  alta.inicio_previsto = fecha;
  alta.inicio_real = fecha;
  return { etapas: es, ordenActual: alta.orden, nueva };
}

/**
 * ¿Toca preguntar «¿Pasa?»? La fecha prevista de fin de la etapa actual ya
 * llegó y hay una siguiente (§3.2: solo avisa). PURA.
 */
export function tocaPreguntarSiPasa(l: LesionConEtapas, hoy: string): boolean {
  const actual = etapaActual(l);
  if (!actual || actual.etapa === "alta") return false;
  const es = ordenadas(l.etapas);
  const sig = es[es.findIndex((s) => s.id === actual.id) + 1];
  if (!sig) return false;
  const fin = actual.fin_previsto ?? (sig.inicio_previsto ? shiftIso(sig.inicio_previsto, -1) : null);
  return fin != null && fin <= hoy;
}

/* -------------------------------------------------------------------------- */
/* 5. Plantillas de etapas por tejido (§3.4, decisión 4: punto de partida)    */
/* -------------------------------------------------------------------------- */

/** Zonas del tren superior: la disciplina que más las carga es el agua. */
const ZONAS_DE_AGUA = new Set(["hombro", "codo", "muneca", "cuello", "costillas"]);
/** Zonas sin una disciplina clara de impacto: la plantilla no restringe nada. */
const ZONAS_SIN_DISCIPLINA = new Set(["espalda_lumbar", "otra"]);

/**
 * Zonas que cargan VARIAS disciplinas a la vez: la clavícula (típicamente
 * fractura por caída de bici) se carga en el agua Y en la bici de carretera
 * (manillar, caídas), no en la carrera. Carrera «según dolor»: no se restringe
 * en la plantilla; la pone él en la etapa si hace falta. Es una variable, no un
 * número suelto: se retoca aquí.
 */
export const DISCIPLINAS_QUE_CARGAN_POR_ZONA: Readonly<Record<string, readonly ("carrera" | "natacion" | "ciclismo")[]>> = {
  clavicula: ["natacion", "ciclismo"],
};

/**
 * Zonas en las que la bici EN RODILLO sí se puede hacer en aguda y controlada
 * (lo que se veta es la carretera). VALIDADO POR EL ENTRENADOR 24-oct-2026:
 * «clavícula: depende de si tiene rodillo». La plantilla lee el material del
 * atleta al montarse (`equipment_profile.rodillo`, el que rellena el alta):
 *  · tiene rodillo → `solo_rodillo` (DURA: la bici se mantiene y sale «En
 *    rodillo» en el reloj, `lib/athletes/lesiones/en-rodillo.ts`);
 *  · no tiene (o no consta) → `sin:ciclismo`.
 * La vuelta no cambia (tope Z2). Es el punto de partida del formulario: él lo
 * cambia en cada etapa como cualquier restricción. Parámetro de doctrina: se
 * retoca aquí.
 */
export const ZONAS_CON_BICI_EN_RODILLO: ReadonlySet<string> = new Set(["clavicula"]);

/** Las disciplinas que la plantilla restringe para una zona: [] = ninguna. */
export function disciplinasQueCargan(bodyZone: string): ("carrera" | "natacion" | "ciclismo")[] {
  const propias = DISCIPLINAS_QUE_CARGAN_POR_ZONA[bodyZone];
  if (propias) return [...propias];
  if (ZONAS_DE_AGUA.has(bodyZone)) return ["natacion"];
  if (ZONAS_SIN_DISCIPLINA.has(bodyZone)) return [];
  return ["carrera"];
}

/** Lo que la plantilla lee del material del atleta (`equipment_profile`). */
export interface MaterialParaPlantilla {
  /** Tiene rodillo. Ausente o null = no consta: como si no. */
  rodillo?: boolean | null;
}

/**
 * Las restricciones de aguda/controlada para una zona: `sin:<disc>` de cada
 * disciplina que carga, salvo la bici de las `ZONAS_CON_BICI_EN_RODILLO`
 * cuando tiene rodillo, que pasa a `solo_rodillo`. PURA.
 */
export function restriccionesSinCarga(bodyZone: string, material: MaterialParaPlantilla | null = null): string[] {
  const enRodillo = ZONAS_CON_BICI_EN_RODILLO.has(bodyZone) && material?.rodillo === true;
  return disciplinasQueCargan(bodyZone).map((d) => (d === "ciclismo" && enRodillo ? "solo_rodillo" : `sin:${d}`));
}

export interface EtapaDePlantilla {
  etapa: Etapa;
  /** Duración orientativa en semanas. A CALIBRAR (null = el alta, sin duración). */
  semanas: number | null;
  /** Restricciones de partida (códigos del vocabulario v1). */
  restrictions: string[];
  criterio_paso: string | null;
  /** De dónde sale: RESPALDO (la literatura del brief) o DOCTRINA (suya, a decidir). */
  procedencia: "RESPALDO" | "DOCTRINA";
}

/**
 * Las etapas de partida de una lesión de ese tejido en esa zona. TODO A
 * CALIBRAR: es el punto de partida del formulario, que él retoca. PURA.
 *  · hueso (R1, R2 — opinión experta FASTR): aguda sin impacto → controlada
 *    (caminar 30′ + 10 saltos a una pierna sin dolor) → vuelta → alta.
 *  · tendón (R3 — Silbernagel 2007): controlada (se sigue haciendo dentro del
 *    umbral, sin calidad) → vuelta → alta.
 *  · músculo, articulación, otro: sin respaldo específico en el brief; por su
 *    decisión del 2-nov-2026 restringen por etapa como los otros, con
 *    `RESTRICCION_POR_TEJIDO` (espejo de hueso y tendón, DOCTRINA a calibrar).
 *  · `material`: el del atleta; decide la bici de las `ZONAS_CON_BICI_EN_RODILLO`
 *    (con rodillo, `solo_rodillo`; sin él, `sin:ciclismo`).
 */
export function plantillaDeEtapas(tejido: Tejido, bodyZone: string, material: MaterialParaPlantilla | null = null): EtapaDePlantilla[] {
  const ds = disciplinasQueCargan(bodyZone);
  const sin = restriccionesSinCarga(bodyZone, material);
  const suave = ds.map((d) => `tope_zona:${d}:Z2`);
  if (tejido === "hueso") {
    return [
      { etapa: "aguda", semanas: 3, restrictions: sin, criterio_paso: null, procedencia: "RESPALDO" },
      {
        etapa: "controlada",
        semanas: 3,
        restrictions: sin,
        criterio_paso: "Caminar 30′ sin dolor y 10 saltos a una pierna sin dolor",
        procedencia: "RESPALDO",
      },
      { etapa: "vuelta", semanas: 6, restrictions: suave, criterio_paso: "Sin dolor durante y a la mañana siguiente", procedencia: "RESPALDO" },
      { etapa: "alta", semanas: null, restrictions: [], criterio_paso: null, procedencia: "RESPALDO" },
    ];
  }
  if (tejido === "tendon") {
    return [
      {
        etapa: "controlada",
        semanas: 4,
        restrictions: suave,
        criterio_paso: "Dolor ≤5/10 durante y a la mañana siguiente como siempre",
        procedencia: "RESPALDO",
      },
      { etapa: "vuelta", semanas: 6, restrictions: suave, criterio_paso: "Dolor ≤5/10 y que no suba de semana en semana", procedencia: "RESPALDO" },
      { etapa: "alta", semanas: null, restrictions: [], criterio_paso: null, procedencia: "RESPALDO" },
    ];
  }
  // Músculo, articulación, otro (su decisión del 2-nov-2026: «que restrinjan por etapa
  // como los otros»): la forma de hueso y tendón, con lo que dice `RESTRICCION_POR_TEJIDO`.
  const porEtapa = RESTRICCION_POR_TEJIDO[tejido];
  const de = (r: RestriccionDeEtapa): string[] => (r === "sin" ? sin : r === "suave" ? suave : []);
  return [
    { etapa: "aguda", semanas: 1, restrictions: de(porEtapa.aguda), criterio_paso: null, procedencia: "DOCTRINA" },
    { etapa: "controlada", semanas: 2, restrictions: de(porEtapa.controlada), criterio_paso: null, procedencia: "DOCTRINA" },
    { etapa: "vuelta", semanas: 3, restrictions: de(porEtapa.vuelta), criterio_paso: null, procedencia: "DOCTRINA" },
    { etapa: "alta", semanas: null, restrictions: [], criterio_paso: null, procedencia: "DOCTRINA" },
  ];
}

/** Lo que restringe una etapa de la plantilla: la disciplina que carga fuera, al tope suave (Z2), o nada. */
export type RestriccionDeEtapa = "sin" | "suave" | "nada";

/**
 * Qué restringe cada etapa de la plantilla de músculo, articulación y otro. A
 * CALIBRAR por el entrenador (su decisión del 2-nov-2026 fue «que restrinjan
 * por etapa»; los valores son el ESPEJO de las que ya tienen respaldo, no
 * números nuevos): músculo y otro como el TENDÓN en controlada y vuelta (al
 * tope suave) con la aguda del HUESO (sin la disciplina que carga);
 * articulación como el HUESO (fuera en aguda y controlada, suave en la vuelta).
 * Las semanas (1 · 2 · 3) son las de partida que ya había.
 */
export const RESTRICCION_POR_TEJIDO: Readonly<Record<"musculo" | "articulacion" | "otro", Readonly<Record<"aguda" | "controlada" | "vuelta", RestriccionDeEtapa>>>> = {
  musculo: { aguda: "sin", controlada: "suave", vuelta: "suave" },
  articulacion: { aguda: "sin", controlada: "sin", vuelta: "suave" },
  otro: { aguda: "sin", controlada: "suave", vuelta: "suave" },
};

/** Una etapa de plantilla puesta en el calendario, empezando en `desde`. */
export interface EtapaConFechas extends EtapaDePlantilla {
  inicio_previsto: string;
  fin_previsto: string | null;
}

/** La plantilla con fechas previstas encadenadas desde `desde`. PURA. */
export function plantillaConFechas(plantilla: readonly EtapaDePlantilla[], desde: string): EtapaConFechas[] {
  let inicio = desde;
  return plantilla.map((p) => {
    const fin = p.semanas != null ? shiftIso(inicio, p.semanas * 7 - 1) : null;
    const out = { ...p, inicio_previsto: inicio, fin_previsto: fin };
    if (fin) inicio = shiftIso(fin, 1);
    return out;
  });
}

/* -------------------------------------------------------------------------- */
/* 6. Carreras dentro de la lesión (§3.5)                                      */
/* -------------------------------------------------------------------------- */

/**
 * ¿Cae esta carrera dentro de la lesión? Entre hoy y el alta prevista + su
 * afinamiento (sin alta prevista: cualquier carrera futura). PURA.
 */
export function carreraDentroDeLaLesion(
  fechaCarrera: string,
  hoy: string,
  altaPrevista: string | null,
  diasAfinamiento: number = PARAMETROS_DE_LESION.diasDeAfinamientoPorDefecto,
): boolean {
  if (fechaCarrera < hoy) return false;
  if (!altaPrevista) return true;
  return fechaCarrera <= shiftIso(altaPrevista, diasAfinamiento);
}
