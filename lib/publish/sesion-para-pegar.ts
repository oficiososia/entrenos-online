/**
 * LO QUE SE PEGA EN TRAININGPEAKS: una sesión, un día o una semana en SU
 * notación. PURO (sin red ni BD: lo usa el navegador). El lector solo entra
 * con un marco aceptado que lleva recuperación (`principalConMarco`).
 *
 * ── UN CONCEPTO, UN SITIO ───────────────────────────────────────────────────
 * Las partes de la sesión (el calentamiento escalado, el resto de una sesión
 * pedida, el marco que él editó, la línea de gomas) las compone
 * `componer-sesion-core.ts`. Aquí se juntan con la principal QUE SE SIRVE
 * (`prescripcionServida`, la de la tarjeta) con `unificarEntreno`: la MISMA
 * descripción que viaja a intervals.icu encima de sus bloques
 * (`icu-payload.ts` llama a `piezasDeLaSesionCompuesta`). Lo que él pega en
 * TrainingPeaks y lo que el atleta lee en intervals.icu son la misma cadena.
 *
 * ── EL FORMATO DE UN DÍA O UNA SEMANA (decisión, 21-oct) ────────────────────
 * TrainingPeaks no crea varios workouts de un pegado: cada workout es un
 * título y una descripción, y su descripción no se convierte en pasos. Así que
 * lo práctico es UNA SESIÓN POR BLOQUE, cada bloque con lo que va en cada
 * campo de TP en su sitio:
 *
 *     Lun 20 oct
 *     Carrera · VO2 · 16'Z1 4x40"…       ← el título (el `name` de intervals.icu)
 *     16'Z1 4x40" 3x(1'Z5/1'Z1…) 10'Z1   ← la descripción, tal cual
 *
 *     Natación · Técnica
 *     …
 *
 * La línea del día solo una vez por día; entre bloques, una línea en blanco.
 * Para pegar UNA sesión directa en su descripción está «Copiar» de la sesión,
 * que lleva solo la descripción (sin fecha ni título).
 *
 * ── «EN RODILLO» (25-oct) ───────────────────────────────────────────────────
 * Los días en que una lesión deja la bici solo en rodillo (clavícula con
 * rodillo), la bici lleva la línea «En rodillo» arriba de su descripción, como
 * el evento de intervals.icu (`icu-payload.ts`, `conLineaEnRodillo`). Las
 * fechas llegan hechas (`biciEnRodilloParaCopiar`, que las lee con la misma
 * regla que la publicación): aquí solo se pone la línea.
 */

import { buildExportSessionFromAssignment, sessionToPlainText } from "@/lib/export/trainingpeaks";
import { conLineaEnRodillo } from "@/lib/athletes/lesiones/en-rodillo";
import { unificarEntreno, type PiezaDelEntreno } from "@/lib/publish/entreno-unificado";
import { entrenoDeAsignacion } from "@/lib/publish/piezas-de-asignacion";
import { esPrimeraSesionDeNado, type AsignacionParaGomas } from "@/lib/publish/linea-de-gomas";
import { estructuraServida, prescripcionServida } from "@/lib/workouts/assignment-prescription";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { disciplinaDeUnLibre } from "@/lib/periodization/disciplina-del-libre";
import { lineasLimpias, piezasDelMarco } from "@/lib/workouts/marco-editado";
import { principalConMarco } from "@/lib/workouts/marco-del-entreno";
import { ordenarSesionesDelDia } from "@/lib/periodization/vista-semanas";
import { formatShortDate, parseDate } from "@/lib/periodization/utils";
import type { AssignmentRow } from "@/lib/periodization/queries";
import type { TrainingPeaksDual } from "@/lib/workouts/trainingpeaks-format";
import type { SesionCompletaParaCopiar } from "@/lib/publish/componer-sesion-core";

/** Lo que el compositor devuelve y hace falta aquí (`SesionCompletaParaCopiar`). */
export type PartesCompuestas = Pick<
  SesionCompletaParaCopiar,
  "calentamiento" | "vueltaALaCalma" | "contexto" | "lineaDeGomas"
>;

/** Una sesión lista para pegar. */
export interface SesionParaPegar {
  /** `YYYY-MM-DD`. */
  fecha: string;
  /** «Carrera», «Bici», «Natación», «Fuerza», «Otro». */
  deporte: string;
  /**
   * La línea del título, la que va al título del workout en TP. En una
   * asignación es el MISMO `name` del evento de intervals.icu («Ciclismo ·
   * Umbral · 4x8’…», que ya empieza por el deporte); en un hueco del grupo,
   * «Bici · <su escalera>».
   */
  titulo: string;
  /** Lo que va en la descripción del workout de TrainingPeaks. */
  descripcion: string;
}

const DEPORTE: Record<string, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
  gimnasio: "Fuerza",
  fuerza: "Fuerza",
};

/** El deporte en sus palabras; lo que no conocemos, «Otro». */
export function deporteDe(codigo: string | null | undefined): string {
  return (codigo && DEPORTE[codigo]) || "Otro";
}

/** Las líneas de una pieza ya compuesta (calentamiento o vuelta), en orden. */
function lineasDe(pieza: TrainingPeaksDual | null | undefined): string[] {
  return pieza ? lineasLimpias(pieza.laps.split(/\r?\n/)) : [];
}

/**
 * Las tres partes de una sesión, listas para `unificarEntreno` — las MISMAS
 * para copiar y para publicar. El calentamiento y la vuelta vienen del
 * compositor (una pieza por línea, para que cada una se mida sola); la línea
 * de gomas va sin medir (es texto, no un paso de diez minutos); el contexto de
 * ejecución («subiendo puerto») se queda pegado a la principal si su notación
 * no lo dice ya.
 */
export function piezasDeLaSesionCompuesta(input: {
  principal: string | null | undefined;
  /** La estructura de la principal (la servida), si la tiene. */
  estructura?: unknown;
  partes: PartesCompuestas | null | undefined;
}): PiezaDelEntreno[] {
  const { partes } = input;
  const gomas = partes?.lineaDeGomas?.trim() ?? null;
  const piezas: PiezaDelEntreno[] = lineasDe(partes?.calentamiento).map((notacion) => ({
    parte: "warmup",
    notacion,
    ...(gomas && notacion === gomas ? { sinMedir: true } : {}),
  }));
  const principal = (input.principal ?? "").trim();
  const contexto = partes?.contexto?.trim() ?? "";
  const conContexto =
    contexto && !principal.toLowerCase().includes(contexto.toLowerCase())
      ? [principal, contexto].filter(Boolean).join("\n")
      : principal;
  piezas.push({ parte: "main", notacion: conContexto, structure: input.estructura });
  for (const notacion of lineasDe(partes?.vueltaALaCalma)) piezas.push({ parte: "cooldown", notacion });
  return piezas;
}

/** La descripción de una sesión (su notación entera, con rótulos si hay más de una parte). */
export function descripcionParaPegar(piezas: readonly PiezaDelEntreno[]): string {
  return unificarEntreno({ piezas }).descripcion;
}

/** ¿Esta asignación se compone con el compositor (entreno de catálogo con disciplina)? */
export function seComponeEntera(a: AssignmentRow): boolean {
  return !a.session && a.workout != null && isDisciplineCode(a.workout.block?.disc_code);
}

/**
 * La entrada del compositor de una asignación (lo mismo que pide la ficha).
 * Con `delDia` (las sesiones de su día ya en memoria) dice si es la primera de
 * nado; sin él, el compositor lo lee de la base.
 */
export function entradaDelCompositor(a: AssignmentRow, delDia: readonly AsignacionParaGomas[] | null) {
  return {
    clave: a.id,
    workout_id: a.workout!.id,
    override_warmup_session_id: a.override_warmup_session_id ?? null,
    override_cooldown_session_id: a.override_cooldown_session_id ?? null,
    duracion_pedida_s: a.planned_duration_s ?? null,
    assignment_id: a.id,
    marco_editado: a.marco_editado ?? null,
    ...(delDia ? { primera_de_nado_del_dia: esPrimeraSesionDeNado(a, delDia) } : {}),
  };
}

/** Las entradas del compositor de unas asignaciones (las que se componen enteras). */
export function entradasDelCompositor(asignaciones: readonly AssignmentRow[]) {
  return asignaciones.filter(seComponeEntera).map((a) => entradaDelCompositor(a, asignaciones));
}

/**
 * Las piezas de una asignación de catálogo: la principal QUE SE SIRVE (la de
 * la tarjeta: con la dosis del plan) y las partes que trajo el compositor.
 */
export function piezasDeAsignacion(a: AssignmentRow, partes: PartesCompuestas | null | undefined): PiezaDelEntreno[] {
  const w = a.workout;
  const principal = prescripcionServida(a).texto ?? w?.description ?? null;
  const disciplina = w?.block?.disc_code;
  // Con la recuperación entre series que él aceptó en el editor, la principal
  // la lleva escrita y su árbol guardado ya no es el de la notación: se mide.
  const conRec =
    principal && a.marco_editado && isDisciplineCode(disciplina) ? principalConMarco(principal, a.marco_editado, disciplina) : principal;
  return piezasDeLaSesionCompuesta({
    principal: conRec,
    estructura: conRec === principal ? (estructuraServida(a, w?.structure) ?? w?.structure) : undefined,
    partes,
  });
}

/**
 * La disciplina de una asignación: la del entreno o, en un Libre, la suya
 * propia o la de su cabecera («Ciclismo · …», `disciplinaDeUnLibre`: lo que
 * entra de TrainingPeaks). `"gimnasio"` para la fuerza. La MISMA para la marca
 * de rodillo de «Copiar» y para el tipo del evento de intervals.icu
 * (`icu-payload.ts`).
 */
export function disciplinaDeAsignacion(a: AssignmentRow): string | null {
  return (
    buildExportSessionFromAssignment(a, null, null)?.disciplineCode ||
    disciplinaDeUnLibre(a) ||
    a.workout?.block?.disc_code ||
    null
  );
}

/** ¿La bici de esta asignación va «En rodillo» (es bici y ese día rige)? */
export function vaEnRodillo(a: AssignmentRow, biciEnRodillo: ReadonlySet<string> | null | undefined): boolean {
  return !!biciEnRodillo?.has(a.scheduled_date) && disciplinaDeAsignacion(a) === "ciclismo";
}

/** La descripción con «En rodillo» si a esta asignación le toca (ver la cabecera). */
export function conRodilloSiToca(
  descripcion: string,
  a: AssignmentRow,
  biciEnRodillo: ReadonlySet<string> | null | undefined,
): string {
  return vaEnRodillo(a, biciEnRodillo) ? conLineaEnRodillo(descripcion) : descripcion;
}

/**
 * Una asignación → sesión para pegar. Con disciplina y compositor, sus partes;
 * una sesión compuesta, sus segmentos; fuerza o libre, el texto que ya se
 * publica (`sessionToPlainText`). `null` si no hay nada que pegar.
 */
export function sesionDeAsignacionParaPegar(
  a: AssignmentRow,
  partes: PartesCompuestas | null | undefined,
  biciEnRodillo?: ReadonlySet<string> | null,
): SesionParaPegar | null {
  const meta = buildExportSessionFromAssignment(a, null, partes?.lineaDeGomas ?? null);
  const deporte = deporteDe(meta?.disciplineCode ?? a.workout?.block?.disc_code);
  const titulo = meta?.name?.trim() || deporte;

  let descripcion = "";
  if (seComponeEntera(a)) {
    descripcion = descripcionParaPegar(piezasDeAsignacion(a, partes));
  } else {
    const entreno = entrenoDeAsignacion({ assignment: a });
    descripcion = entreno ? descripcionParaPegar(entreno.piezas) : "";
    if (!descripcion && meta) descripcion = sessionToPlainText({ session: meta, mode: "library" }).trim();
    if (!descripcion) descripcion = a.custom_description?.trim() ?? "";
  }
  if (!descripcion && !meta) return null;
  descripcion = conRodilloSiToca(descripcion, a, biciEnRodillo);
  return { fecha: a.scheduled_date, deporte, titulo, descripcion };
}

/** Las sesiones de unas asignaciones, en el orden en que se hacen cada día. */
export function sesionesParaPegar(
  asignaciones: readonly AssignmentRow[],
  partesPorAsignacion: ReadonlyMap<string, PartesCompuestas | null>,
  biciEnRodillo?: ReadonlySet<string> | null,
): SesionParaPegar[] {
  const fechas = [...new Set(asignaciones.map((a) => a.scheduled_date))].sort();
  return fechas.flatMap((f) =>
    ordenarSesionesDelDia(asignaciones.filter((a) => a.scheduled_date === f))
      .map((a) => sesionDeAsignacionParaPegar(a, partesPorAsignacion.get(a.id) ?? null, biciEnRodillo))
      .filter((s): s is SesionParaPegar => s !== null),
  );
}

/* -------------------------------------------------------------------------- */
/* El plan del GRUPO: sus huecos, con lo que se ve en la semana               */
/* -------------------------------------------------------------------------- */

/**
 * Un hueco del grupo tal y como se ve en la semana (el del grupo, o lo que
 * recibe un atleta con «Ver como»): ya en su orden del día.
 */
export interface HuecoParaPegar {
  clave: string;
  fecha: string;
  disciplina: string;
  /** El nombre de la escalera, si la tiene: el título del workout en TP. */
  titulo: string | null;
  /** Su notación (la del entreno que se ve). */
  principal: string;
  workoutId: number | null;
  duracionPedidaS?: number | null;
  marcoEditado?: { antes: readonly string[]; despues: readonly string[]; recuperacion?: string } | null;
}

/** Las entradas del compositor de unos huecos (los que tienen entreno de catálogo). */
export function entradasDeHuecos(huecos: readonly HuecoParaPegar[]) {
  // La línea de gomas: la primera sesión de nado de cada fecha, en el orden recibido.
  const primeraDeNado = new Map<string, string>();
  for (const h of huecos) if (h.disciplina === "natacion" && !primeraDeNado.has(h.fecha)) primeraDeNado.set(h.fecha, h.clave);
  return huecos
    .filter((h) => h.workoutId != null && isDisciplineCode(h.disciplina))
    .map((h) => ({
      clave: h.clave,
      workout_id: h.workoutId!,
      duracion_pedida_s: h.duracionPedidaS ?? null,
      marco_editado: h.marcoEditado
        ? {
            antes: [...h.marcoEditado.antes],
            despues: [...h.marcoEditado.despues],
            ...(h.marcoEditado.recuperacion ? { recuperacion: h.marcoEditado.recuperacion } : {}),
          }
        : null,
      primera_de_nado_del_dia: primeraDeNado.get(h.fecha) === h.clave,
    }));
}

/** Unos huecos → sesiones para pegar, en el orden recibido. */
export function sesionesDeHuecos(
  huecos: readonly HuecoParaPegar[],
  partesPorHueco: ReadonlyMap<string, PartesCompuestas | null>,
): SesionParaPegar[] {
  return huecos.map((h) => ({
    fecha: h.fecha,
    deporte: deporteDe(h.disciplina),
    titulo: h.titulo?.trim() ? `${deporteDe(h.disciplina)} · ${h.titulo.trim()}` : deporteDe(h.disciplina),
    descripcion: descripcionParaPegar(
      piezasDeLaSesionCompuesta({
        principal: h.marcoEditado && isDisciplineCode(h.disciplina) ? principalConMarco(h.principal, h.marcoEditado, h.disciplina) : h.principal,
        // Un hueco de texto no pasa por el compositor: su marco aceptado, tal cual.
        partes: partesPorHueco.get(h.clave) ?? (h.workoutId == null && h.marcoEditado ? partesDelMarco(h.marcoEditado) : null),
      }),
    ),
  }));
}

/** El marco de un hueco de texto como las partes que trae el compositor. */
function partesDelMarco(m: { antes: readonly string[]; despues: readonly string[] }): PartesCompuestas {
  const p = piezasDelMarco({ antes: [...m.antes], despues: [...m.despues] });
  return {
    calentamiento: p.antes ? { laps: p.antes, description: "" } : null,
    vueltaALaCalma: p.despues ? { laps: p.despues, description: "" } : null,
    contexto: null,
    lineaDeGomas: null,
  };
}

const DIA_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;

/** «Lun 20 oct». */
export function rotuloDelDia(fecha: string): string {
  return `${DIA_CORTO[parseDate(fecha).getUTCDay()]} ${formatShortDate(fecha)}`;
}

/** Un bloque: el título y la descripción debajo. */
function bloque(s: SesionParaPegar): string {
  return s.descripcion ? `${s.titulo}\n${s.descripcion}` : s.titulo;
}

/**
 * Un día o una semana → el texto para pegar. Los días en orden y una vez cada
 * uno; las sesiones en el orden recibido (`sesionesParaPegar` ya las ordena).
 */
export function textoParaPegar(sesiones: readonly SesionParaPegar[]): string {
  const fechas = [...new Set(sesiones.map((s) => s.fecha))].sort();
  return fechas
    .map((f) => `${rotuloDelDia(f)}\n${sesiones.filter((s) => s.fecha === f).map(bloque).join("\n\n")}`)
    .join("\n\n");
}
