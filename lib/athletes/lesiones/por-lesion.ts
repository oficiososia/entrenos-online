/**
 * por-lesion.ts — LO COMÚN A TODOS LOS CAMINOS QUE PONEN ENTRENOS cuando el
 * atleta tiene una lesión: qué decide él en la vista previa, qué viene
 * marcado por defecto, qué se escribe con cada decisión y cómo se enseña.
 * PURO: sin BD, sin reloj (hoy entra), sin LLM.
 *
 * La regla de QUÉ hace la lesión con una sesión es UNA: `adaptarPorLesion`
 * (adaptar.ts). Aquí vive lo de alrededor, para que «Aplicar» del grupo,
 * «Poner la semana», el «＋» del día y «Duplicar» del atleta la consulten
 * igual (propuesta gestion-de-lesiones §4.2-4.3, decisión 2):
 *
 *  · Con plan de gestión, la propuesta viene ACEPTADA; sin plan (o sin entreno
 *    suyo que proponer), es un conflicto que NO se escribe hasta que decida.
 *  · Sus salidas son siempre las mismas: Aceptar · Cambiar (otra opción de su
 *    celda) · Quitar · Sin adaptar («Como el grupo» en el plan del grupo).
 *    Su sesión de texto (`elegir`): sus dos opciones (en otra disciplina ·
 *    recortada) en vez de Aceptar y Cambiar, y ninguna por defecto.
 *  · La lesión se encaja DESPUÉS de elegir el peldaño (el criterio único de
 *    `lib/periodization/siguiente-peldano.ts`): la sesión que llega aquí ya es
 *    la que pondría el camino, con su peldaño; aquí no se elige ninguno.
 *
 * `adaptarLasSesiones` es la pasada de una lista de sesiones (una semana o
 * varias): cuenta el orden de cada disciplina por semana (la escalera de
 * vuelta: las primeras N son peldaño), mira lo que ya hay ese día (no dos
 * duras) y deduce el tipo de las sesiones que no lo traen («leída como …»).
 *
 * Lo usan `lib/grupos/aplicar-plan.ts`, `lib/periodization/poner-la-semana.ts`,
 * `lib/periodization/duplicar-semanas.ts`, `lib/periodization/sugeridor-de-huecos.ts`
 * (el «＋») y la pantalla (`components/athletes/lesiones/fila-por-lesion.tsx`).
 */

import { z } from "zod";

import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import { adaptarPorLesionEnSuSemana, type AjustePorLesion, type CatalogoParaSustituir } from "@/lib/athletes/lesiones/adaptar";
import { catalogoDelIndice, type EntradaDelCatalogo } from "@/lib/athletes/lesiones/catalogo-del-indice";
import { deducirTipoDeSesion } from "@/lib/athletes/lesiones/tipo-de-sesion";
import type { TipoDeSesion } from "@/lib/periodization/mini-semana";
import { shiftIso } from "@/lib/periodization/utils";
import type { RitmosDelAtleta } from "@/lib/workouts/trasladar-sesion";

/* -------------------------------------------------------------------------- */
/* Vocabulario                                                                 */
/* -------------------------------------------------------------------------- */

/** Un ajuste que SÍ cambia algo. */
export type AjusteQueCambia = Exclude<AjustePorLesion, { accion: "mantener" }>;

/** Lo que decide para una sesión «por lesión» en la vista previa. */
export type DecisionPorLesion =
  | { tipo: "aceptar" }
  /** «Cambiar»: otra de las opciones de su celda (`AjustePorLesion.alternativas`). */
  | { tipo: "alternativa"; id: string }
  | { tipo: "quitar" }
  /** Lo que daba sin la lesión («Como el grupo» en el plan del grupo). */
  | { tipo: "sin_adaptar" };

/** El borde de las acciones: lo que decide en cada sesión «por lesión» (clave de su camino → decisión). */
export const decisionesPorLesionSchema = z
  .record(
    z.string().max(120),
    z.discriminatedUnion("tipo", [
      z.object({ tipo: z.literal("aceptar") }),
      z.object({ tipo: z.literal("alternativa"), id: z.string().min(1).max(60) }),
      z.object({ tipo: z.literal("quitar") }),
      z.object({ tipo: z.literal("sin_adaptar") }),
    ]),
  )
  .optional();

/** La fase de una semana para la matriz: la de su bloque, la de cada casilla y el limitador del bloque. */
export interface FaseDeLaSemana {
  bloque: string | null;
  porDisciplina: Readonly<Partial<Record<string, string>>>;
  limitadora: string | null;
}

/** Lo que daba el camino sin la lesión (a su nivel, con su peldaño). */
export interface SesionOriginal {
  workoutId: number | null;
  titulo: string | null;
  duracionS: number | null;
  disciplina: string;
  zona: string | null;
}

/** Lo que se escribe de una sesión por lesión. `null` (fuera) = por decidir: no se escribe. */
export type ResultadoPorLesion =
  | {
      tipo: "poner";
      /** `sin_adaptar` = lo de siempre (en el grupo se registra como `como_el_grupo`). */
      accion: "sustituir" | "reducir" | "vuelta" | "sin_adaptar";
      workoutId: number | null;
      titulo: string | null;
      duracionS: number | null;
      disciplina: string;
      zona: string | null;
    }
  | { tipo: "quitar"; accion: "quitar" };

/* -------------------------------------------------------------------------- */
/* Decidir                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Con plan de gestión y algo que proponer, viene aceptada; si no, por decidir
 * (decisión 2). Su sesión de texto (`elegir`) nunca trae una por defecto: la
 * elige él cada vez (29-oct-2026).
 */
export function decisionPorDefecto(ajuste: AjusteQueCambia): DecisionPorLesion | null {
  return !ajuste.sinPlan && ajuste.accion !== "sin_propuesta" && ajuste.accion !== "elegir" ? { tipo: "aceptar" } : null;
}

/** Lo que se escribe con esa decisión. PURA. */
export function resultadoPorLesion(
  decision: DecisionPorLesion | null,
  ajuste: AjusteQueCambia,
  original: SesionOriginal,
): ResultadoPorLesion | null {
  if (!decision) return null;
  if (decision.tipo === "quitar") return { tipo: "quitar", accion: "quitar" };
  if (decision.tipo === "sin_adaptar") return { tipo: "poner", accion: "sin_adaptar", ...original };
  if (decision.tipo === "alternativa") {
    const alt = ajuste.alternativas.find((x) => x.id === decision.id);
    if (!alt) return null;
    if (alt.accion === "quitar") return { tipo: "quitar", accion: "quitar" };
    return {
      tipo: "poner",
      accion: alt.escribeComo ?? "sustituir",
      workoutId: alt.por.workoutId,
      // Su sesión de texto trasladada o recortada: el texto ES la sesión.
      titulo: alt.por.workoutId == null ? alt.por.titulo : null,
      duracionS: alt.por.duracionS,
      disciplina: alt.por.disciplina,
      zona: alt.por.zona,
    };
  }
  if (ajuste.accion === "quitar") return { tipo: "quitar", accion: "quitar" };
  // Sin propuesta, o su sesión de texto sin elegir: «aceptar» no dice cuál.
  if (ajuste.accion === "sin_propuesta" || ajuste.accion === "elegir") return null;
  return {
    tipo: "poner",
    accion: ajuste.accion,
    workoutId: ajuste.por.workoutId,
    // La sesión de texto libre recortada se queda su título (no hay entreno de biblioteca).
    titulo: ajuste.por.workoutId == null ? ajuste.por.titulo : null,
    duracionS: ajuste.por.duracionS ?? (ajuste.accion === "reducir" ? original.duracionS : null),
    disciplina: ajuste.por.disciplina,
    zona: ajuste.por.zona,
  };
}

/** Una decisión que llega del navegador, saneada (lo que no valga se ignora). */
export function decisionDesdeFuera(v: unknown): DecisionPorLesion | null {
  if (!v || typeof v !== "object") return null;
  const d = v as { tipo?: unknown; id?: unknown };
  if (d.tipo === "aceptar" || d.tipo === "quitar" || d.tipo === "sin_adaptar") return { tipo: d.tipo };
  if (d.tipo === "alternativa" && typeof d.id === "string" && d.id.length > 0 && d.id.length <= 80) return { tipo: "alternativa", id: d.id };
  return null;
}

/** Las decisiones del navegador (clave → decisión) en un mapa saneado. */
export function mapaDeDecisionesPorLesion(r: Readonly<Record<string, unknown>> | undefined): Map<string, DecisionPorLesion> {
  const m = new Map<string, DecisionPorLesion>();
  for (const [k, v] of Object.entries(r ?? {})) {
    const d = decisionDesdeFuera(v);
    if (d) m.set(k, d);
  }
  return m;
}

/* -------------------------------------------------------------------------- */
/* La pasada de una lista de sesiones                                          */
/* -------------------------------------------------------------------------- */

/** Una sesión que el camino iba a poner (ya con su entreno y su peldaño). */
export interface SesionParaAdaptar {
  /** Clave estable de la línea en su camino (la de la decisión). */
  clave: string;
  fecha: string;
  disciplina: string;
  zona: string | null;
  /** null = no viene dicho: se deduce («leída como …»). */
  tipo: TipoDeSesion | null;
  duracionS: number | null;
  workoutId: number | null;
  titulo: string | null;
  /** Su peldaño en su escalera (1-based), para elegir el sustituto del mismo puesto. */
  peldano: number | null;
}

export interface EntradaDeAdaptarSesiones {
  sesiones: readonly SesionParaAdaptar[];
  /** Lo que ya hay en el calendario esos días (no se adapta; cuenta para «no dos duras» y el tipo). */
  yaPuesto?: ReadonlyArray<{ fecha: string; disciplina: string | null; zona: string | null; duracionS?: number | null }>;
  lesiones: readonly AthleteInjuryRow[];
  /** La fase de cada semana, por su lunes. Sin ella, la matriz lee «base». */
  fases?: ReadonlyMap<string, FaseDeLaSemana>;
  diasDePiscina: readonly number[] | null;
  /** Su catálogo a su nivel (sin el peldaño de partida: va por sesión). */
  catalogo: Omit<EntradaDelCatalogo, "peldanoDePartida">;
  hoy: string;
  /** Lo que él decidió en esta vista previa, por clave. */
  decisiones?: ReadonlyMap<string, DecisionPorLesion>;
  /** Sus ritmos por zona: pasan sus metros a tiempo al trasladar su sesión de texto. */
  ritmos?: RitmosDelAtleta;
  /** Su carrera más larga de los últimos 30 días (s): tope de la carrera trasladada desde la bici (ver EntradaAdaptar en adaptar.ts). */
  carreraMasLarga30dS?: number | null;
}

/** Lo que un camino necesita para adaptar por lesión, sin sus sesiones (lo arma `entradaDeLesionDelAtleta`). */
export type EntradaDeLesion = Omit<EntradaDeAdaptarSesiones, "sesiones" | "yaPuesto">;

/** Una sesión que la lesión cambia, con lo que rige y lo que se escribiría. */
export interface LineaPorLesion {
  clave: string;
  ajuste: AjusteQueCambia;
  original: SesionOriginal;
  /** La decisión que rige: la suya o, con plan de gestión, «aceptar». null = por decidir. */
  decision: DecisionPorLesion | null;
  /** La tomó él en esta vista previa. */
  elegida: boolean;
  /** null = no se escribe (por decidir). */
  resultado: ResultadoPorLesion | null;
}

/** El lunes de la semana de una fecha. */
export function lunesDe(fecha: string): string {
  const d = new Date(Date.UTC(+fecha.slice(0, 4), +fecha.slice(5, 7) - 1, +fecha.slice(8, 10)));
  const w = d.getUTCDay();
  return shiftIso(fecha, -(w === 0 ? 6 : w - 1));
}

/** El catálogo para sustituir de una sesión (con su peldaño de partida). */
function catalogoPara(c: EntradaDeAdaptarSesiones["catalogo"], peldano: number | null): CatalogoParaSustituir {
  return catalogoDelIndice({ ...c, peldanoDePartida: peldano });
}

/**
 * Qué hace la lesión con cada sesión de la lista. Solo devuelve las que
 * cambia (clave → línea). PURA y determinista (el orden de la lista no cambia
 * el resultado: se recorre por fecha y clave).
 */
export function adaptarLasSesiones(e: EntradaDeAdaptarSesiones): Map<string, LineaPorLesion> {
  const out = new Map<string, LineaPorLesion>();
  const lesiones = e.lesiones.filter((l) => l.status !== "historica");
  if (lesiones.length === 0 || e.sesiones.length === 0) return out;
  const enOrden = [...e.sesiones].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.clave.localeCompare(b.clave));
  const vistas = new Map<string, number>();
  const ya = e.yaPuesto ?? [];
  for (const s of enOrden) {
    const lunes = lunesDe(s.fecha);
    const claveSemana = `${lunes}:${s.disciplina}`;
    const orden = (vistas.get(claveSemana) ?? 0) + 1;
    vistas.set(claveSemana, orden);
    const finDeSemana = shiftIso(lunes, 6);
    const deLaSemana = [
      ...enOrden.filter((x) => x.fecha >= lunes && x.fecha <= finDeSemana),
      ...ya.filter((x) => x.fecha >= lunes && x.fecha <= finDeSemana),
    ].map((x) => ({ disciplina: x.disciplina ?? "otro", zona: x.zona, titulo: "titulo" in x ? (x.titulo as string | null) : null, duracionS: x.duracionS ?? null }));
    const tipoDeducido = s.tipo == null;
    const tipo = s.tipo ?? deducirTipoDeSesion({ disciplina: s.disciplina, zona: s.zona, titulo: s.titulo, duracionS: s.duracionS }, deLaSemana);
    const mismoDia = [...enOrden.filter((x) => x.fecha === s.fecha && x.clave !== s.clave), ...ya.filter((x) => x.fecha === s.fecha)].map((x) => ({
      disciplina: x.disciplina ?? "otro",
      zona: x.zona,
    }));
    const fase = e.fases?.get(lunes);
    const r = adaptarPorLesionEnSuSemana({
      sesion: { fecha: s.fecha, disciplina: s.disciplina, zona: s.zona, tipo, tipoDeducido, duracionS: s.duracionS, workoutId: s.workoutId, titulo: s.titulo },
      lesiones,
      contexto: {
        fase: fase?.porDisciplina[s.disciplina] ?? fase?.bloque ?? null,
        mismoDia,
        ordenEnLaSemana: orden,
        diasDePiscina: e.diasDePiscina,
        disciplinaLimitadora: fase?.limitadora ?? null,
      },
      catalogo: catalogoPara(e.catalogo, s.peldano),
      hoy: e.hoy,
      ritmos: e.ritmos,
      carreraMasLarga30dS: e.carreraMasLarga30dS ?? null,
    });
    if (r.accion === "mantener") continue;
    const original: SesionOriginal = { workoutId: s.workoutId, titulo: s.titulo, duracionS: s.duracionS, disciplina: s.disciplina, zona: s.zona };
    const suya = e.decisiones?.get(s.clave) ?? null;
    const decision = suya ?? decisionPorDefecto(r);
    out.set(s.clave, { clave: s.clave, ajuste: r, original, decision, elegida: suya != null, resultado: resultadoPorLesion(decision, r, original) });
  }
  return out;
}

/** Cuántas cambia y cuántas están por decidir. PURA. */
export function contarPorLesion(lineas: Iterable<LineaPorLesion>): { porLesion: number; porDecidir: number } {
  let porLesion = 0;
  let porDecidir = 0;
  for (const l of lineas) {
    porLesion += 1;
    if (!l.resultado) porDecidir += 1;
  }
  return { porLesion, porDecidir };
}

/** Lo que se enseña de una línea (la cadena que viaja en la firma de la vista previa). */
export function firmaPorLesion(l: LineaPorLesion | undefined): string {
  if (!l) return "";
  const r = l.resultado;
  if (!r) return "?";
  return r.tipo === "quitar" ? "x" : `${r.accion}:${r.workoutId ?? ""}:${r.duracionS ?? ""}`;
}

/* -------------------------------------------------------------------------- */
/* Lo que se enseña                                                            */
/* -------------------------------------------------------------------------- */

/** Una sesión por lesión, en palabras (lo que pinta `FilaPorLesion`). */
export interface VistaPorLesion {
  porque: string;
  accion: AjusteQueCambia["accion"];
  /** Lo adaptado: el título del entreno propuesto, «Se quita» o la intención (sin propuesta). */
  propuesta: string;
  sinPlan: boolean;
  procedencia: "RESPALDO" | "DOCTRINA";
  avisos: string[];
  /** «Cambiar»: las otras opciones de su celda, ya con su entreno. En `elegir`, las de su sesión de texto (`titulo` = el texto). */
  /** `disciplina`: el deporte de la opción (de donde se construye: `por.disciplina`); null en «quitar». `vistaPorLesion` la rellena siempre; opcional en el tipo solo para no romper las vistas de prueba de la pantalla. */
  alternativas: Array<{ id: string; texto: string; titulo: string | null; disciplina?: string | null }>;
  /** `elegir` (o sin propuesta por eso): la opción de su sesión de texto que no cabe, con su porqué. */
  noCaben?: Array<{ id: string; texto: string; porque: string }>;
  /** La que rige (la suya o, con plan de gestión, «aceptar»). null = por decidir: no se escribe. */
  decision: DecisionPorLesion | null;
  elegida: boolean;
  /** Lo que se escribiría con esa decisión. */
  seEscribe: string | null;
}

/** El nombre de un entreno (id → título) que da quien llama; `null` = no lo sabe. */
export type NombreDeEntreno = (workoutId: number | null, titulo: string | null) => string | null;

/** Los entrenos que nombra una lista de líneas (lo de siempre, lo propuesto y sus alternativas): para leer sus títulos. */
export function idsDeEntrenosPorLesion(lineas: Iterable<LineaPorLesion>): number[] {
  const ids = new Set<number>();
  for (const l of lineas) {
    if (l.original.workoutId != null) ids.add(l.original.workoutId);
    const a = l.ajuste;
    if ("por" in a && a.por.workoutId != null) ids.add(a.por.workoutId);
    for (const x of a.alternativas) if (x.accion === "sustituir" && x.por.workoutId != null) ids.add(x.por.workoutId);
  }
  return [...ids];
}

/** La vista de un ajuste con su decisión y su resultado. PURA. */
export function vistaPorLesion(
  ajuste: AjusteQueCambia,
  decision: DecisionPorLesion | null,
  elegida: boolean,
  resultado: { tipo: "quitar" } | { tipo: "poner"; workoutId: number | null; titulo: string | null } | null,
  nombre: NombreDeEntreno,
): VistaPorLesion {
  const propuesta =
    ajuste.accion === "quitar"
      ? "Se quita"
      : ajuste.accion === "sin_propuesta"
        ? ajuste.intencion
        : ajuste.accion === "elegir"
          ? "Elige una"
          : (nombre(ajuste.por.workoutId, ajuste.por.workoutId == null ? ajuste.por.titulo : null) ?? "—");
  const seEscribe = !resultado ? null : resultado.tipo === "quitar" ? "Se quita" : (nombre(resultado.workoutId, resultado.titulo) ?? "—");
  return {
    porque: ajuste.porque,
    accion: ajuste.accion,
    propuesta,
    sinPlan: ajuste.sinPlan,
    procedencia: ajuste.procedencia,
    avisos: ajuste.avisos,
    alternativas: ajuste.alternativas.map((x) => ({
      id: x.id,
      texto: x.texto,
      titulo: x.accion === "sustituir" ? nombre(x.por.workoutId, x.por.workoutId == null ? x.por.titulo : null) : null,
      disciplina: x.accion === "sustituir" ? x.por.disciplina : null,
    })),
    noCaben: ajuste.accion === "elegir" || ajuste.accion === "sin_propuesta" ? (ajuste.noCaben ?? []) : [],
    decision,
    elegida,
    seEscribe,
  };
}

/* -------------------------------------------------------------------------- */
/* El registro (injury_adjustments)                                            */
/* -------------------------------------------------------------------------- */

/** Lo que guarda `injury_adjustments.antes`/`despues` de una sesión (para «Devolver»). */
export interface FotoDeSesion {
  fecha: string;
  workoutId: number | null;
  titulo: string | null;
  duracionS: number | null;
  disciplina: string | null;
  zona: string | null;
  /** La semana (microciclo) donde iba: con ella, «Devolver» puede volver a ponerla si se quitó. */
  microcycleId?: string | null;
}

/** La fila de `injury_adjustments` de un ajuste aceptado en un camino del ATLETA. */
export interface RegistroDeAjuste {
  injury_id: string;
  athlete_id: string;
  stage_id: string;
  assignment_id: string | null;
  /** El hueco del grupo del que venía la fila (para «Volver a lo del grupo» al devolver). */
  slot_id?: string | null;
  /** `como_el_grupo` = «Dejar como está» al revisar lo ya puesto: no hay nada que devolver. */
  accion: "sustituir" | "reducir" | "vuelta" | "quitar" | "como_el_grupo";
  antes: FotoDeSesion;
  despues: FotoDeSesion | null;
  porque: string;
}

const fotoSchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workoutId: z.number().int().positive().nullable(),
  titulo: z.string().max(300).nullable(),
  duracionS: z.number().int().positive().max(86_400).nullable(),
  disciplina: z.string().max(20).nullable(),
  zona: z.string().max(4).nullable(),
  microcycleId: z.string().uuid().nullable().optional(),
});

/** El borde: el ajuste que viaja con una sugerencia del «＋» propuesta por la lesión. */
export const registroDelHuecoSchema = z.object({
  injuryId: z.string().uuid(),
  stageId: z.string().uuid(),
  accion: z.enum(["sustituir", "reducir", "vuelta"]),
  porque: z.string().min(1).max(500),
  antes: fotoSchema,
});

/** El registro de una línea con resultado (las de «sin adaptar» no se registran: no hay nada que devolver). PURA. */
export function registroDeLinea(
  l: LineaPorLesion,
  a: { athleteId: string; fecha: string; assignmentId: string | null; microcycleId: string | null },
): RegistroDeAjuste | null {
  const r = l.resultado;
  if (!r || (r.tipo === "poner" && r.accion === "sin_adaptar")) return null;
  const antes: FotoDeSesion = { fecha: a.fecha, ...l.original, microcycleId: a.microcycleId };
  return {
    injury_id: l.ajuste.lesion.injuryId,
    athlete_id: a.athleteId,
    stage_id: l.ajuste.lesion.stageId,
    assignment_id: r.tipo === "quitar" ? null : a.assignmentId,
    accion: r.accion as RegistroDeAjuste["accion"],
    antes,
    despues:
      r.tipo === "quitar"
        ? null
        : { fecha: a.fecha, workoutId: r.workoutId, titulo: r.titulo, duracionS: r.duracionS, disciplina: r.disciplina, zona: r.zona, microcycleId: a.microcycleId },
    porque: l.ajuste.porque.slice(0, 500),
  };
}
