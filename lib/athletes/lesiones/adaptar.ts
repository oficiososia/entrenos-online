/**
 * adaptar.ts — `adaptarPorLesion`: LA ÚNICA FUNCIÓN que decide qué hace una
 * lesión con UNA sesión propuesta. Pura: sin BD, sin reloj (hoy entra como
 * argumento), sin LLM. Todos los caminos que ponen entrenos la consultan con
 * la misma regla (propuesta gestion-de-lesiones §4, aprobada el 22-oct-2026).
 *
 * HOY la usa «Aplicar» del plan del grupo (`lib/grupos/aplicar-plan.ts`). Está
 * lista para «Poner la semana», el «＋» del día, «Duplicar» y la validación de
 * «Pide un entreno» (fase L3): reciben lo mismo —la sesión, sus lesiones con
 * etapas, el contexto de su semana y su catálogo a su nivel— y enseñan el
 * mismo `porque`.
 *
 * ── LAS REGLAS ──────────────────────────────────────────────────────────────
 *  · SU SESIÓN DE TEXTO NO SE TIRA (su decisión del 29-oct-2026, «que elija yo
 *    cada vez»): una sesión escrita a mano (sin `workoutId`: un Libre o un
 *    hueco de texto del grupo) que la matriz cambia sale `elegir`, con DOS
 *    opciones y ninguna por defecto (`lib/workouts/trasladar-sesion.ts`):
 *      1. `trasladar` — su misma sesión en la disciplina destino de su celda
 *         (la primera opción que la pasa a otra): lo que va en tiempo, igual;
 *         los metros, a segundos con SU ritmo en esa zona (`EntradaAdaptar.
 *         ritmos`; sin dato, el de partida); cada zona se mantiene salvo el
 *         tope del destino.
 *      2. `recortar` — en su disciplina, con el tope de zona y el factor de
 *         volumen de su etapa: lo del medio que pasa del tope se quita; el
 *         calentamiento y la vuelta a la calma se quedan.
 *    La que no cabe (la etapa excluye su disciplina, otra lesión excluye el
 *    destino, ya hay otra dura ese día, sin piscina, su celda no la pasa a
 *    otra disciplina, o no se lee entera) no sale y se dice por qué
 *    (`noCaben`). Si no cabe ninguna, `sin_propuesta`.
 *  · Nunca inventa: para un entreno de SU biblioteca, la sustitución es otro
 *    entreno de su biblioteca a su nivel (`CatalogoParaSustituir.elegir`); si
 *    no lo hay, `sin_propuesta` con la intención en texto («Bici · series Z4 ·
 *    60′»).
 *  · Varias lesiones se componen con `parseRestrictions` (gana la más
 *    restrictiva) EN LA FECHA DE LA SESIÓN: la etapa prevista para esa fecha.
 *  · Una sustitución no rompe otra lesión (disciplina excluida o por encima de
 *    su tope), no mete una segunda sesión dura el mismo día y no cae en un día
 *    sin piscina.
 *  · Cada ajuste lleva su porqué: «por lesión: rodilla derecha · aguda ·
 *    series de carrera → series de bici en la misma zona (mantener la forma,
 *    bloque específico)».
 *  · Sin plan de gestión (`objetivo_gestion` null) se propone igual, con
 *    `sinPlan: true`: quien la llama no lo escribe hasta que él decida.
 *  · Precedencia de lo que afecta a una sesión: sin fuerza (gym) → disciplina
 *    excluida → peldaño de su escalera de vuelta → tope de zona → tope de
 *    duración.
 */

import {
  parseRestrictions,
  zonaYLado,
  type AthleteInjuryRow,
  type EngineConstraints,
} from "@/lib/athletes/injuries";
import { cargaEnLaFecha } from "@/lib/athletes/lesiones/carga-por-etapa";
import {
  ETAPA_LABEL,
  OBJETIVO_LABEL,
  PARAMETROS_DE_LESION,
  etapaEnLaFecha,
  inicioDe,
  leerPolitica,
  type Etapa,
  type InjuryStageRow,
  type ObjetivoDeGestion,
} from "@/lib/athletes/lesiones/etapas";
import {
  FASE_LABEL,
  PARAMETROS_DE_LA_MATRIZ,
  celdaDe,
  faseDeLaMatriz,
  type ClaveDeMatriz,
  type FaseDeLaMatriz,
  type OpcionDeCelda,
} from "@/lib/athletes/lesiones/matriz";
import { zonaDeLaSesion } from "@/lib/athletes/lesiones/tipo-de-sesion";
import type { TipoDeSesion } from "@/lib/periodization/mini-semana";
import { conCabecera } from "@/lib/periodization/disciplina-del-libre";
import { recortarSesion, trasladarSesion, type RitmosDelAtleta } from "@/lib/workouts/trasladar-sesion";
import { zoneNumber } from "@/lib/zones";

/* -------------------------------------------------------------------------- */
/* Entradas                                                                    */
/* -------------------------------------------------------------------------- */

/** La sesión que se iba a poner. */
export interface SesionPropuesta {
  fecha: string;
  /** `natacion` · `ciclismo` · `carrera` · `gimnasio` · … */
  disciplina: string;
  zona: string | null;
  tipo: TipoDeSesion;
  /** El tipo no venía dicho: se dedujo (la pantalla dice «leída como …»). */
  tipoDeducido: boolean;
  duracionS: number | null;
  workoutId: number | null;
  titulo: string | null;
}

/** Lo de alrededor de la sesión. */
export interface ContextoDeLaSesion {
  /** La fase de la casilla de esa disciplina (o del bloque). `null` = sin decir: se lee como base. */
  fase: string | null;
  /** Las otras sesiones de ese mismo día (para no meter dos duras). */
  mismoDia: ReadonlyArray<{ disciplina: string; zona: string | null }>;
  /** Posición 1-based de esta sesión entre las de su disciplina esa semana (para la vuelta). */
  ordenEnLaSemana: number;
  /** Días ISO con piscina (`equipment_profile.pool_days`); null = todos. */
  diasDePiscina: readonly number[] | null;
  /** Su disciplina limitadora (para «aprovechar»); null = no dicha. */
  disciplinaLimitadora?: string | null;
}

/** Su catálogo a su nivel: lo único de donde sale una sustitución. */
export interface CatalogoParaSustituir {
  /** Un entreno SUYO de esa disciplina y zona, a su nivel. null = no hay. */
  elegir(p: { disciplina: string; zona: string; tipo: TipoDeSesion }): { workoutId: number; titulo: string | null } | null;
  /** El peldaño `n` (1-based) de la familia de vuelta, a su nivel; null = no hay. */
  peldanoDeVuelta(familyId: string, n: number): { workoutId: number; titulo: string | null; total: number } | null;
  /** La disciplina de una familia (`workout_families.discipline_id` → código). */
  disciplinaDeFamilia(familyId: string): string | null;
  /** El nombre de la familia, para el porqué. */
  nombreDeFamilia?(familyId: string): string | null;
}

/* -------------------------------------------------------------------------- */
/* Salida                                                                      */
/* -------------------------------------------------------------------------- */

/** La sesión que se pondría en su lugar. */
export interface SesionSustituta {
  disciplina: string;
  zona: string | null;
  tipo: TipoDeSesion;
  duracionS: number | null;
  /** null = la misma sesión de texto libre, recortada (`reducir` por la carga de la etapa): se queda su título. */
  workoutId: number | null;
  titulo: string | null;
}

/** De qué lesión sale el ajuste. */
export interface LesionDelAjuste {
  injuryId: string;
  stageId: string;
  etapa: Etapa;
  /** null = sin plan de gestión. */
  objetivo: ObjetivoDeGestion | null;
  /** «rodilla derecha». */
  zona: string;
}

interface Comun {
  porque: string;
  lesion: LesionDelAjuste;
  /** La lesión no tiene plan de gestión: no se escribe hasta que él decida (decisión 2). */
  sinPlan: boolean;
  procedencia: "RESPALDO" | "DOCTRINA";
  fuente: string;
  /** Lo demás que se le ofrece en «Cambiar» (ya resuelto a entrenos suyos). */
  alternativas: Alternativa[];
  /** Avisos de la matriz (umbrales a calibrar). */
  avisos: string[];
}

export type Alternativa =
  | {
      id: string;
      accion: "sustituir";
      por: SesionSustituta;
      texto: string;
      /** Cómo se registra al escribirla (la carrera recortada es «reducir»). Ausente = sustituir. */
      escribeComo?: "reducir";
    }
  | { id: string; accion: "quitar"; texto: string };

/** Las dos opciones de su sesión de texto. */
export type OpcionDeSuTexto = "trasladar" | "recortar";

/** Una opción de su sesión de texto que no cabe, con su porqué. */
export interface NoCabe {
  id: OpcionDeSuTexto;
  texto: string;
  porque: string;
}

export type AjustePorLesion =
  | { accion: "mantener" }
  | (Comun & { accion: "sustituir"; por: SesionSustituta; opcion: string })
  | (Comun & { accion: "reducir"; por: SesionSustituta; opcion: string })
  | (Comun & { accion: "vuelta"; por: SesionSustituta; peldano: { numero: number; total: number } })
  | (Comun & { accion: "quitar"; opcion: string })
  | (Comun & { accion: "sin_propuesta"; intencion: string; noCaben?: NoCabe[] })
  /** Su sesión de texto: las opciones que caben van en `alternativas`; él elige (ninguna por defecto). */
  | (Comun & { accion: "elegir"; noCaben: NoCabe[] });

export interface EntradaAdaptar {
  sesion: SesionPropuesta;
  /** Sus lesiones con sus etapas (las de alta no hacen nada). */
  lesiones: readonly AthleteInjuryRow[];
  contexto: ContextoDeLaSesion;
  catalogo: CatalogoParaSustituir;
  /** Hoy, `YYYY-MM-DD` (para la etapa prevista: nunca se pasa sola). */
  hoy: string;
  /** Sus ritmos por zona (carrera, natación): pasan sus metros a tiempo al trasladar. Ausente = el de partida. */
  ritmos?: RitmosDelAtleta;
}

/* -------------------------------------------------------------------------- */
/* Utilidades                                                                  */
/* -------------------------------------------------------------------------- */

const DISC_LABEL: Record<string, string> = {
  natacion: "nado",
  ciclismo: "bici",
  carrera: "carrera",
  gimnasio: "gimnasio",
};

const TIPO_LABEL: Record<TipoDeSesion, string> = {
  suave: "rodaje",
  larga: "larga",
  series: "series",
  tecnica: "técnica",
  gym: "fuerza",
};

function nombreDeLaSesion(s: Pick<SesionPropuesta, "tipo" | "disciplina">): string {
  return `${TIPO_LABEL[s.tipo]} de ${DISC_LABEL[s.disciplina] ?? s.disciplina}`;
}

function zonaNum(z: string | null | undefined): number | null {
  return z ? zoneNumber(z) : null;
}

/** «Bici · series Z4 · 60′»: la intención cuando no hay entreno suyo que valga. */
export function textoDeIntencion(p: { disciplina: string; tipo: TipoDeSesion; zona: string | null; duracionS: number | null }): string {
  const disc = DISC_LABEL[p.disciplina] ?? p.disciplina;
  const partes = [disc.charAt(0).toUpperCase() + disc.slice(1), [TIPO_LABEL[p.tipo], p.zona].filter(Boolean).join(" ")];
  if (p.duracionS != null && p.duracionS > 0) partes.push(`${Math.round(p.duracionS / 60)}′`);
  return partes.join(" · ");
}

function diaIso(fecha: string): number {
  const d = new Date(Date.UTC(+fecha.slice(0, 4), +fecha.slice(5, 7) - 1, +fecha.slice(8, 10)));
  const w = d.getUTCDay();
  return w === 0 ? 7 : w;
}

function semanasEntre(desde: string, hasta: string): number {
  const a = Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10));
  const b = Date.UTC(+hasta.slice(0, 4), +hasta.slice(5, 7) - 1, +hasta.slice(8, 10));
  return Math.max(0, Math.floor((b - a) / (7 * 86_400_000)));
}

/** Una duración a su fracción, en múltiplos de 5′ (y nunca por debajo de 5′). */
function duracionConFactor(duracionS: number | null, factor: number): number | null {
  if (duracionS == null) return null;
  if (factor >= 1) return duracionS;
  return Math.max(300, Math.round((duracionS * factor) / 300) * 300);
}

/** Lo que afecta a la sesión y de qué lesión sale. */
type Regla =
  | { tipo: "sin_fuerza"; injuryId: string }
  | { tipo: "sin_disciplina"; injuryId: string; disciplina: string }
  | { tipo: "vuelta"; injuryId: string; etapa: InjuryStageRow }
  | { tipo: "tope_zona"; injuryId: string; disciplina: string; tope: string }
  | { tipo: "tope_duracion"; injuryId: string; disciplina: string; topeS: number }
  | { tipo: "factor_volumen"; injuryId: string; disciplina: string; factor: number };

function injuryDe(c: EngineConstraints, code: string): string | null {
  return c.provenance.get(code)?.injuryId ?? null;
}

/* -------------------------------------------------------------------------- */
/* La función                                                                  */
/* -------------------------------------------------------------------------- */

/** Qué hace la lesión con esta sesión. PURA. */
export function adaptarPorLesion(e: EntradaAdaptar): AjustePorLesion {
  const { sesion: s, lesiones, contexto, catalogo, hoy } = e;
  const cuando = { fecha: s.fecha, hoy };
  const c = parseRestrictions(lesiones, null, cuando);
  const regla = reglaQueAfecta(s, c, lesiones, cuando, catalogo);
  if (!regla) return { accion: "mantener" };

  const injury = lesiones.find((l) => l.id === regla.injuryId);
  const etapa = injury ? etapaEnLaFecha({ etapas: injury.etapas ?? [], etapa_actual_id: injury.etapa_actual_id ?? null }, s.fecha, hoy) : null;
  if (!injury || !etapa) return { accion: "mantener" };

  const lesion: LesionDelAjuste = {
    injuryId: injury.id,
    stageId: etapa.id,
    etapa: etapa.etapa,
    objetivo: injury.objetivo_gestion ?? null,
    zona: zonaYLado(injury),
  };
  const sinPlan = lesion.objetivo == null;
  const objetivo: ObjetivoDeGestion = lesion.objetivo ?? "mantener_forma";
  const fase = faseDeLaMatriz(contexto.fase);
  const leida = s.tipoDeducido ? ` (leída como ${TIPO_LABEL[s.tipo]})` : "";
  const prefijo = `por lesión: ${lesion.zona} · ${ETAPA_LABEL[lesion.etapa].toLowerCase()}`;
  const marco = `${OBJETIVO_LABEL[objetivo].toLowerCase()}${sinPlan ? ", sin plan de gestión" : ""}, ${FASE_LABEL[fase]}`;

  // --- Gimnasio sin fuerza: se quita.
  if (regla.tipo === "sin_fuerza") {
    return {
      accion: "quitar",
      opcion: "quitar",
      porque: `${prefijo} · sin gimnasio → se quita`,
      lesion,
      sinPlan,
      procedencia: "DOCTRINA",
      fuente: "la restricción de la etapa",
      alternativas: [],
      avisos: [],
    };
  }

  // --- La escalera de vuelta: el peldaño que toca.
  if (regla.tipo === "vuelta") {
    const st = regla.etapa;
    const familyId = st.vuelta_family_id!;
    const inicio = inicioDe(st) ?? s.fecha;
    const ritmo = st.vuelta_ritmo ?? PARAMETROS_DE_LESION.semanasPorPeldanoDeVuelta;
    const numero = (st.vuelta_peldano_inicial ?? 1) + Math.floor(semanasEntre(inicio, s.fecha) / ritmo);
    const p = catalogo.peldanoDeVuelta(familyId, numero) ?? catalogo.peldanoDeVuelta(familyId, 1);
    const familia = catalogo.nombreDeFamilia?.(familyId) ?? "su escalera de vuelta";
    const base = { lesion, sinPlan, procedencia: "DOCTRINA" as const, fuente: "su escalera de vuelta", alternativas: [] as Alternativa[], avisos: [] as string[] };
    if (!p) {
      return { ...base, accion: "sin_propuesta", intencion: `${familia} · peldaño ${numero}`, porque: `${prefijo} · ${nombreDeLaSesion(s)}${leida} → peldaño ${numero} de «${familia}» (no lo encuentro a su nivel)` };
    }
    const n = Math.min(numero, p.total);
    return {
      ...base,
      accion: "vuelta",
      por: { disciplina: s.disciplina, zona: null, tipo: s.tipo, duracionS: null, workoutId: p.workoutId, titulo: p.titulo },
      peldano: { numero: n, total: p.total },
      porque: `${prefijo} · ${nombreDeLaSesion(s)}${leida} → peldaño ${n} de ${p.total} de «${familia}»`,
    };
  }

  // --- Tope de duración: la misma sesión, más corta.
  if (regla.tipo === "tope_duracion") {
    if (s.workoutId == null) return { accion: "mantener" };
    return {
      accion: "reducir",
      opcion: "tope_duracion",
      por: { disciplina: s.disciplina, zona: s.zona, tipo: s.tipo, duracionS: regla.topeS, workoutId: s.workoutId, titulo: s.titulo },
      porque: `${prefijo} · ${nombreDeLaSesion(s)}${leida} → ${Math.round(regla.topeS / 60)}′ como máximo`,
      lesion,
      sinPlan,
      procedencia: "DOCTRINA",
      fuente: "la restricción de la etapa",
      alternativas: [{ id: "quitar", accion: "quitar", texto: "se quita" }],
      avisos: [],
    };
  }

  // --- La carga de la etapa: la misma sesión, a su fracción del volumen.
  if (regla.tipo === "factor_volumen") {
    const carga = cargaEnLaFecha(injury, s.fecha, hoy);
    const duracionS = duracionConFactor(s.duracionS, regla.factor)!;
    const pct = Math.round(regla.factor * 100);
    const semana = carga ? ` · semana ${carga.semana + 1}` : "";
    const comunCarga = {
      lesion,
      sinPlan,
      procedencia: carga?.numeros.procedencia === "RESPALDO" ? ("RESPALDO" as const) : ("DOCTRINA" as const),
      fuente: carga?.numeros.fuente ?? "la carga de la etapa",
      avisos: [] as string[],
    };
    const porque = `${prefijo}${semana} · ${nombreDeLaSesion(s)}${leida} → ${pct} % · ${Math.round(duracionS / 60)}′`;
    return {
      ...comunCarga,
      accion: "reducir",
      opcion: "carga_de_la_etapa",
      por: { disciplina: s.disciplina, zona: s.zona, tipo: s.tipo, duracionS, workoutId: s.workoutId, titulo: s.titulo },
      porque,
      alternativas: [{ id: "quitar", accion: "quitar", texto: "se quita" }],
    };
  }

  // --- Disciplina excluida o por encima del tope: la matriz.
  const clave: ClaveDeMatriz =
    regla.tipo === "sin_disciplina"
      ? (`sin:${regla.disciplina}` as ClaveDeMatriz)
      : regla.disciplina === "carrera"
        ? "tope_zona:carrera"
        : "tope_zona:otra";
  const celda = celdaDe(clave, s.tipo, fase);
  if (!celda) return { accion: "mantener" };

  const tope = regla.tipo === "tope_zona" ? regla.tope : null;

  // Su sesión de texto: su misma sesión en el destino, o recortada. Él elige.
  if (esSesionDeTexto(s)) {
    const { alternativas, noCaben } = opcionesDeSuTexto(s, c, contexto, celda.opciones, e.ritmos);
    const comunTexto = { lesion, sinPlan, procedencia: celda.procedencia, fuente: celda.fuente, avisos: avisosDeLaMatriz(s, lesiones, cuando) };
    const quitar: Alternativa = { id: "quitar", accion: "quitar", texto: "se quita" };
    const noCabenTexto = noCaben.map((x) => `${x.texto}: ${x.porque}`).join(" · ");
    if (alternativas.length === 0) {
      return {
        ...comunTexto,
        accion: "sin_propuesta",
        intencion: "ni en otra disciplina ni recortada",
        noCaben,
        porque: `${prefijo} · ${nombreDeLaSesion(s)}${leida} → ${noCabenTexto} (${marco})`,
        alternativas: [quitar],
      };
    }
    const queSale = alternativas.map((x) => x.texto).join(" o ");
    return {
      ...comunTexto,
      accion: "elegir",
      noCaben,
      porque: `${prefijo} · ${nombreDeLaSesion(s)}${leida} → ${queSale}${noCaben.length > 0 ? ` (${noCabenTexto})` : ""} (${marco})`,
      alternativas: [...alternativas, quitar],
    };
  }

  let opciones = [...celda.opciones];
  // Sus excepciones en esta etapa mandan sobre la opción por defecto.
  const excepcion = leerPolitica(etapa.politica).excepciones.find(
    (x) => x.restriccion === clave && x.tipo === s.tipo && (x.fase == null || faseDeLaMatriz(x.fase) === fase),
  );
  if (excepcion) {
    const elegida = opciones.find((o) => o.id === excepcion.opcion);
    if (elegida) opciones = [elegida, ...opciones.filter((o) => o !== elegida)];
  }
  // El objetivo mueve la celda (decisión 3).
  opciones = moverPorObjetivo(opciones, objetivo, fase, contexto.disciplinaLimitadora ?? null);

  const resueltas = opciones.map((o) => resolverOpcion(o, s, c, contexto, catalogo, tope));
  const elegidaIdx = resueltas.findIndex((r) => r.tipo !== "imposible" && r.tipo !== "sin_entreno");
  const avisos = avisosDeLaMatriz(s, lesiones, cuando);
  const comun = {
    lesion,
    sinPlan,
    procedencia: celda.procedencia,
    fuente: celda.fuente,
    avisos,
  };
  const alternativasDe = (excluir: number): Alternativa[] =>
    resueltas.flatMap((r, i): Alternativa[] => {
      if (i === excluir) return [];
      if (r.tipo === "sustituir") return [{ id: r.opcion.id, accion: "sustituir", por: r.por, texto: r.opcion.texto }];
      if (r.tipo === "quitar") return [{ id: "quitar", accion: "quitar", texto: "se quita" }];
      return [];
    });
  const conQuitar = (alts: Alternativa[], yaQuita: boolean): Alternativa[] =>
    yaQuita || alts.some((a) => a.accion === "quitar") ? alts : [...alts, { id: "quitar", accion: "quitar", texto: "se quita" }];

  if (elegidaIdx < 0) {
    // Ninguna opción tiene entreno suyo que valga: la intención de la primera.
    const primera = resueltas.find((r) => r.tipo === "sin_entreno");
    const intencion = primera && primera.tipo === "sin_entreno" ? primera.intencion : textoDeIntencion({ ...s });
    return {
      ...comun,
      accion: "sin_propuesta",
      intencion,
      porque: `${prefijo} · ${nombreDeLaSesion(s)}${leida} → ${intencion}: no hay entreno tuyo a su nivel (${marco})`,
      alternativas: conQuitar(alternativasDe(-1), false),
    };
  }
  const r = resueltas[elegidaIdx]!;
  const extra = r.tipo === "sustituir" && r.nota ? ` · ${r.nota}` : "";
  if (r.tipo === "quitar") {
    return {
      ...comun,
      accion: "quitar",
      opcion: r.opcion.id,
      porque: `${prefijo} · ${nombreDeLaSesion(s)}${leida} → se quita (${marco})`,
      alternativas: alternativasDe(elegidaIdx),
    };
  }
  if (r.tipo === "mantener") return { accion: "mantener" };
  const sust = r as Extract<ResolucionDeOpcion, { tipo: "sustituir" }>;
  return {
    ...comun,
    accion: sust.por.workoutId === s.workoutId && sust.por.disciplina === s.disciplina ? "reducir" : "sustituir",
    opcion: sust.opcion.id,
    por: sust.por,
    porque: `${prefijo} · ${nombreDeLaSesion(s)}${leida} → ${sust.opcion.texto}${extra} (${marco})`,
    alternativas: conQuitar(alternativasDe(elegidaIdx), false),
  };
}

/* -------------------------------------------------------------------------- */
/* Qué regla afecta                                                            */
/* -------------------------------------------------------------------------- */

function reglaQueAfecta(
  s: SesionPropuesta,
  c: EngineConstraints,
  lesiones: readonly AthleteInjuryRow[],
  cuando: { fecha: string; hoy: string },
  catalogo: CatalogoParaSustituir,
): Regla | null {
  if (s.disciplina === "gimnasio" || s.tipo === "gym") {
    if (!c.noStrength) return null;
    const id = injuryDe(c, "sin_fuerza");
    return id ? { tipo: "sin_fuerza", injuryId: id } : null;
  }
  const d = s.disciplina as "natacion" | "ciclismo" | "carrera";
  if (c.excludedDisciplines.has(d)) {
    const id = injuryDe(c, `sin:${d}`);
    return id ? { tipo: "sin_disciplina", injuryId: id, disciplina: d } : null;
  }
  // La vuelta: una lesión en etapa vuelta con escalera de ESTA disciplina.
  for (const l of lesiones) {
    if (l.status === "historica") continue;
    const st = etapaEnLaFecha({ etapas: l.etapas ?? [], etapa_actual_id: l.etapa_actual_id ?? null }, cuando.fecha, cuando.hoy);
    if (!st || st.etapa !== "vuelta" || !st.vuelta_family_id) continue;
    if (catalogo.disciplinaDeFamilia(st.vuelta_family_id) !== d) continue;
    // Las primeras N de la semana son peldaño; el resto, como si no pudiera (§5.6).
    return { tipo: "vuelta", injuryId: l.id, etapa: st };
  }
  const tope = c.zoneCapByDiscipline.get(d);
  const zs = zonaNum(zonaDeLaSesion(s));
  const zt = zonaNum(tope);
  if (tope && zs != null && zt != null && zs > zt) {
    const code = [...c.provenance.keys()].find((k) => k === `tope_zona:${d}:${tope}`);
    const id = code ? injuryDe(c, code) : null;
    if (id) return { tipo: "tope_zona", injuryId: id, disciplina: d, tope };
  }
  const topeS = c.durationCapS.get(d);
  if (topeS != null && (s.duracionS == null || s.duracionS > topeS)) {
    const code = [...c.provenance.keys()].find((k) => k === `tope_duracion:${d}:${Math.round(topeS / 60)}`);
    const id = code ? injuryDe(c, code) : null;
    if (id) return { tipo: "tope_duracion", injuryId: id, disciplina: d, topeS };
  }
  // La carga de la etapa (carga-por-etapa.ts): la misma sesión, a su fracción.
  const vf = c.volumeFactorByDiscipline.get(d);
  if (vf && vf.factor < 1 && s.duracionS != null && s.duracionS > 0) {
    return { tipo: "factor_volumen", injuryId: vf.injuryId, disciplina: d, factor: vf.factor };
  }
  return null;
}

/**
 * La vuelta, con la cuenta de la semana: las primeras
 * `sesionesDeVueltaPorSemana` de esa disciplina son peldaño; el resto se trata
 * como si la disciplina estuviera excluida (calidad → se sustituye como en
 * aguda; suave → se quita o pasa a bici). Envuelve a `adaptarPorLesion`.
 */
export function adaptarPorLesionEnSuSemana(e: EntradaAdaptar): AjustePorLesion {
  const r = adaptarPorLesion(e);
  if (r.accion !== "vuelta") return r;
  if (e.contexto.ordenEnLaSemana <= PARAMETROS_DE_LESION.sesionesDeVueltaPorSemana) return r;
  // Las de más: la misma lesión, leída como `sin:<disciplina>` en esa etapa.
  const injury = e.lesiones.find((l) => l.id === r.lesion.injuryId);
  if (!injury) return r;
  const sinLaDisciplina: AthleteInjuryRow = {
    ...injury,
    etapas: injury.etapas.map((st) =>
      st.id === r.lesion.stageId
        ? { ...st, vuelta_family_id: null, restrictions: [...new Set([...st.restrictions, `sin:${e.sesion.disciplina}`])], solo_aviso: st.solo_aviso.filter((x) => x !== `sin:${e.sesion.disciplina}`) }
        : st,
    ),
  };
  const otra = adaptarPorLesion({ ...e, lesiones: e.lesiones.map((l) => (l.id === injury.id ? sinLaDisciplina : l)) });
  if (otra.accion === "mantener") return otra;
  return { ...otra, porque: `${otra.porque} · ya lleva ${PARAMETROS_DE_LESION.sesionesDeVueltaPorSemana} de vuelta esta semana` };
}

/* -------------------------------------------------------------------------- */
/* El objetivo mueve la celda                                                  */
/* -------------------------------------------------------------------------- */

/** Un paso hacia «reducir/quitar»: la misma zona pasa a suave; lo suave, a quitar. */
function unPasoMasConservador(o: OpcionDeCelda): OpcionDeCelda {
  if (o.accion === "sustituir" && o.zona === "misma") {
    const disc = o.a ? (DISC_LABEL[o.a] ?? o.a) : "la misma disciplina";
    return { ...o, id: `${o.id}_suave`, zona: "suave", texto: `${disc} suave` };
  }
  if (o.accion === "sustituir" || o.accion === "reducir") return { id: "quitar", accion: "quitar", texto: "se quita" };
  return o;
}

function moverPorObjetivo(
  opciones: OpcionDeCelda[],
  objetivo: ObjetivoDeGestion,
  fase: FaseDeLaMatriz,
  limitadora: string | null,
): OpcionDeCelda[] {
  const [primera, ...resto] = opciones;
  if (!primera) return opciones;
  const conservar = (o: OpcionDeCelda): OpcionDeCelda[] => {
    const m = unPasoMasConservador(o);
    return m.id === o.id ? opciones : [m, ...opciones.filter((x) => x.id !== m.id)];
  };
  if (objetivo === "proteger") return conservar(primera);
  if (objetivo === "llegar_a_carrera" && (fase === "pico" || fase === "descarga")) return conservar(primera);
  if (objetivo === "aprovechar" && limitadora && primera.accion === "sustituir" && primera.a && primera.a !== limitadora) {
    const a = limitadora as OpcionDeCelda["a"];
    const como = primera.zona === "suave" ? "suave" : "en la misma zona";
    const texto = `${DISC_LABEL[limitadora] ?? limitadora} ${como} (su limitador)`;
    return [{ ...primera, id: `${primera.id}_limitadora`, a, texto }, primera, ...resto];
  }
  return opciones;
}

/* -------------------------------------------------------------------------- */
/* Una opción, a un entreno suyo                                               */
/* -------------------------------------------------------------------------- */

type ResolucionDeOpcion =
  | { tipo: "sustituir"; opcion: OpcionDeCelda; por: SesionSustituta; nota: string | null }
  | { tipo: "quitar"; opcion: OpcionDeCelda }
  | { tipo: "mantener"; opcion: OpcionDeCelda }
  | { tipo: "sin_entreno"; opcion: OpcionDeCelda; intencion: string }
  | { tipo: "imposible"; opcion: OpcionDeCelda; porque: string };

function resolverOpcion(
  o: OpcionDeCelda,
  s: SesionPropuesta,
  c: EngineConstraints,
  ctx: ContextoDeLaSesion,
  catalogo: CatalogoParaSustituir,
  tope: string | null,
): ResolucionDeOpcion {
  if (o.accion === "quitar") return { tipo: "quitar", opcion: o };
  if (o.accion === "mantener") return { tipo: "mantener", opcion: o };
  const destino = (o.a ?? s.disciplina) as "natacion" | "ciclismo" | "carrera";
  // No rompe otra lesión.
  if (destino !== s.disciplina && c.excludedDisciplines.has(destino)) return { tipo: "imposible", opcion: o, porque: `sin ${DISC_LABEL[destino]}` };
  if (destino === "natacion" && ctx.diasDePiscina && !ctx.diasDePiscina.includes(diaIso(s.fecha))) {
    return { tipo: "imposible", opcion: o, porque: "ese día no tiene piscina" };
  }
  let zona: string | null =
    o.zona === "suave" ? PARAMETROS_DE_LA_MATRIZ.zonaSuave : o.zona === "tope" ? (tope ?? zonaDeLaSesion(s)) : zonaDeLaSesion(s);
  let nota: string | null = null;
  const topeDestino = c.zoneCapByDiscipline.get(destino);
  if (zona && topeDestino && (zonaNum(zona) ?? 0) > (zonaNum(topeDestino) ?? 99)) {
    zona = topeDestino;
    nota = `al tope de ${topeDestino} en ${DISC_LABEL[destino]}`;
  }
  // No dos duras el mismo día.
  const dura = (zonaNum(zona) ?? 0) >= 3;
  if (dura && ctx.mismoDia.some((x) => (zonaNum(x.zona) ?? 0) >= 3)) {
    zona = PARAMETROS_DE_LA_MATRIZ.zonaSuave;
    nota = "suave: ese día ya hay otra sesión dura";
  }
  const zonaFinal = zona ?? PARAMETROS_DE_LA_MATRIZ.zonaSuave;
  const tipo: TipoDeSesion = (zonaNum(zonaFinal) ?? 0) >= 3 ? "series" : s.tipo === "larga" ? "larga" : "suave";
  const base = s.duracionS != null ? Math.round((s.duracionS * (o.factorDuracion ?? 1)) / 60) * 60 : null;
  // La carga de la etapa también recorta lo que se pone en su disciplina.
  const duracionS = duracionConFactor(base, c.volumeFactorByDiscipline.get(destino)?.factor ?? 1);
  const elegido = catalogo.elegir({ disciplina: destino, zona: zonaFinal, tipo });
  if (!elegido) {
    return { tipo: "sin_entreno", opcion: o, intencion: textoDeIntencion({ disciplina: destino, tipo, zona: zonaFinal, duracionS }) };
  }
  return {
    tipo: "sustituir",
    opcion: o,
    nota,
    por: { disciplina: destino, zona: zonaFinal, tipo, duracionS, workoutId: elegido.workoutId, titulo: elegido.titulo },
  };
}

/* -------------------------------------------------------------------------- */
/* Su sesión de texto: trasladar o recortar                                    */
/* -------------------------------------------------------------------------- */

type DeResistencia = "natacion" | "ciclismo" | "carrera";

const DE_RESISTENCIA: readonly string[] = ["natacion", "ciclismo", "carrera"];

/** Una sesión escrita a mano (Libre, hueco de texto): la que no se tira (cabecera). */
export function esSesionDeTexto(s: Pick<SesionPropuesta, "workoutId" | "titulo" | "disciplina">): boolean {
  return s.workoutId == null && !!s.titulo?.trim() && DE_RESISTENCIA.includes(s.disciplina);
}

/**
 * Las dos opciones de su sesión de texto, con las que no caben y su porqué.
 * El destino del traslado es el de la primera opción de su celda que la pasa a
 * otra disciplina (sin ella, su regla no la traslada: la larga de bici no va a
 * carrera, R11). Las mismas guardas que una sustitución: no rompe otra lesión,
 * no dos duras el mismo día, no nado sin piscina.
 */
function opcionesDeSuTexto(
  s: SesionPropuesta,
  c: EngineConstraints,
  ctx: ContextoDeLaSesion,
  opcionesDeLaCelda: readonly OpcionDeCelda[],
  ritmos: RitmosDelAtleta | undefined,
): { alternativas: Alternativa[]; noCaben: NoCabe[] } {
  const alternativas: Alternativa[] = [];
  const noCaben: NoCabe[] = [];
  const desde = s.disciplina as DeResistencia;
  const texto = s.titulo!;
  const yaHayDura = ctx.mismoDia.some((x) => (zonaNum(x.zona) ?? 0) >= 3);
  const esDura = (zona: string | null) => (zonaNum(zona) ?? 0) >= 3;
  const ritmo = desde === "carrera" || desde === "natacion" ? (ritmos?.[desde] ?? null) : null;

  // 1 · Su misma sesión en la disciplina destino de su celda.
  const destino = opcionesDeLaCelda.find((o) => o.accion === "sustituir" && o.a && o.a !== desde)?.a ?? null;
  const textoTraslado = destino ? `tu sesión en ${DISC_LABEL[destino]}` : "tu sesión en otra disciplina";
  const noCabeTraslado = (porque: string) => noCaben.push({ id: "trasladar", texto: textoTraslado, porque });
  if (!destino) noCabeTraslado("su regla no la pasa a otra disciplina");
  else if (c.excludedDisciplines.has(destino)) noCabeTraslado(`sin ${DISC_LABEL[destino]}`);
  else if (destino === "natacion" && ctx.diasDePiscina && !ctx.diasDePiscina.includes(diaIso(s.fecha))) noCabeTraslado("ese día no tiene piscina");
  else {
    const topeDestino = c.zoneCapByDiscipline.get(destino) ?? null;
    const t = trasladarSesion(texto, { desde, a: destino, ritmo, topeEnDestino: topeDestino });
    if (!t) noCabeTraslado("no la leo entera para pasarla");
    else if (esDura(t.zona) && yaHayDura) noCabeTraslado("ese día ya hay otra sesión dura");
    else {
      const notas = [
        t.alTope && topeDestino ? `al tope de ${topeDestino} en ${DISC_LABEL[destino]}` : null,
        t.ritmo === "suyo" ? "los metros a su ritmo" : t.ritmo === "por_defecto" ? "los metros a un ritmo de partida (sin sus zonas)" : null,
      ].filter((x): x is string => !!x);
      alternativas.push({
        id: "trasladar",
        accion: "sustituir",
        texto: [textoTraslado, ...notas].join(" · "),
        por: {
          disciplina: destino,
          zona: t.zona,
          tipo: esDura(t.zona) ? "series" : s.tipo === "larga" ? "larga" : s.tipo === "tecnica" ? "tecnica" : "suave",
          duracionS: t.duracionS,
          workoutId: null,
          titulo: t.texto,
        },
      });
    }
  }

  // 2 · La misma disciplina, recortada con el tope y la carga de su etapa.
  const textoRecorte = `tu ${DISC_LABEL[desde] ?? desde} recortada`;
  const noCabeRecorte = (porque: string) => noCaben.push({ id: "recortar", texto: textoRecorte, porque });
  const tope = c.zoneCapByDiscipline.get(desde) ?? null;
  const factor = c.volumeFactorByDiscipline.get(desde)?.factor ?? 1;
  if (c.excludedDisciplines.has(desde)) noCabeRecorte(`la etapa no permite ${DISC_LABEL[desde]}`);
  else if (!tope && factor >= 1) noCabeRecorte("su etapa no la limita");
  else {
    const r = recortarSesion(texto, { disciplina: desde, tope, factor, duracionS: s.duracionS, ritmo });
    if (!r) noCabeRecorte(tope ? `no queda nada por debajo de ${tope}` : "no la leo entera para recortarla");
    else if (esDura(r.zona) && yaHayDura) noCabeRecorte("ese día ya hay otra sesión dura");
    else {
      const topeS = c.durationCapS.get(desde);
      const duracionS = r.duracionS != null && topeS != null ? Math.min(r.duracionS, topeS) : (r.duracionS ?? topeS ?? null);
      const notas = [
        r.quitados.length > 0 && tope ? `sin lo que pasa de ${tope}` : null,
        r.enProporcion ? `al ${Math.round(factor * 100)} %` : null,
      ].filter((x): x is string => !!x);
      alternativas.push({
        id: "recortar",
        accion: "sustituir",
        escribeComo: "reducir",
        texto: [textoRecorte, ...notas].join(" · "),
        // Con la cabecera de su deporte (el deporte lo da la sesión: no se adivina).
        por: { disciplina: desde, zona: r.zona, tipo: esDura(r.zona) ? "series" : s.tipo === "series" ? "suave" : s.tipo, duracionS, workoutId: null, titulo: conCabecera(r.texto, desde) },
      });
    }
  }
  return { alternativas, noCaben };
}

/* -------------------------------------------------------------------------- */
/* Avisos                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * «Lleva N semanas sin estímulo de carrera; la literatura que mide el cruzado
 * no pasa de 6» (R5): cuando la etapa que excluye la disciplina empezó hace
 * más de `semanasDeCruzadoParaAvisar`.
 */
function avisosDeLaMatriz(s: SesionPropuesta, lesiones: readonly AthleteInjuryRow[], cuando: { fecha: string; hoy: string }): string[] {
  const avisos: string[] = [];
  for (const l of lesiones) {
    const st = etapaEnLaFecha({ etapas: l.etapas ?? [], etapa_actual_id: l.etapa_actual_id ?? null }, cuando.fecha, cuando.hoy);
    if (!st || !st.restrictions.includes(`sin:${s.disciplina}`)) continue;
    // Desde la primera etapa que ya la excluía.
    const desde = (l.etapas ?? [])
      .filter((x) => x.orden <= st.orden && x.restrictions.includes(`sin:${s.disciplina}`))
      .map((x) => inicioDe(x))
      .filter((x): x is string => !!x)
      .sort()[0];
    if (!desde) continue;
    const semanas = semanasEntre(desde, s.fecha);
    if (semanas >= PARAMETROS_DE_LA_MATRIZ.semanasDeCruzadoParaAvisar) {
      avisos.push(
        `Lleva ${semanas} semanas sin ${DISC_LABEL[s.disciplina] ?? s.disciplina}: la literatura que mide el cruzado no pasa de ${PARAMETROS_DE_LA_MATRIZ.semanasDeCruzadoParaAvisar}.`,
      );
    }
  }
  return avisos;
}
