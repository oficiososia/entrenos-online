/**
 * lib/temporada/nueva.ts — «NUEVA TEMPORADA» (decisiones 10 y 19; mockup
 * «Nueva temporada»), lo puro: *¿Para qué carrera?* → *¿Empezar desde?*
 * (vacía, su grupo, otro atleta, plantilla) → vista previa → Crear.
 *
 *   · `inicioParaLaCarrera` — el lunes en que empieza una temporada de N
 *     semanas para que su última sea la de la carrera (sin carrera: el lunes
 *     de esta semana);
 *   · `origenesDeLaNueva` — qué orígenes se ofrecen y por qué no los otros;
 *   · `bloquesDesplazados` — la vista previa: los bloques del origen movidos
 *     a la fecha nueva, con sus semanas;
 *   · `anclaDeLaPlantilla` — con qué ancla se CREA desde una plantilla: el
 *     mismo lunes de la vista previa (no «acaba el día de la carrera», que con
 *     una carrera en sábado lo corría todo un día).
 *
 * Escriben las piezas de siempre (borrador del mapa, aplicar el plan del
 * grupo, clonar, aplicar plantilla). Lo llama `components/temporada/nueva-temporada.tsx`;
 * lo prueba `nueva.test.ts`.
 */

import { isTrainingPhaseCode, type TrainingPhaseCode } from "@/lib/periodization/phase-map";
import { lunesDe } from "@/lib/periodization/mapa-temporada/temporada";
import { sumarDias } from "./semana";

export type OrigenDeLaNueva = "vacia" | "grupo" | "atleta" | "plantilla";

export interface OpcionDeOrigen {
  origen: OrigenDeLaNueva;
  titulo: string;
  /** Por qué no se puede, o vacío si se puede. */
  noDisponible: string;
}

const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Semanas enteras de una temporada (de lunes a domingo). */
export function semanasDeLaTemporada(inicio: string, fin: string): number {
  return Math.max(1, Math.ceil((dias(lunesDe(inicio), fin) + 1) / 7));
}

/** El lunes de inicio para que la semana `semanas` sea la de la carrera. Sin carrera, el de hoy. PURA. */
export function inicioParaLaCarrera(args: { carrera: string | null; semanas: number; hoy: string }): string {
  if (!args.carrera) return lunesDe(args.hoy);
  return sumarDias(lunesDe(args.carrera), -7 * (Math.max(1, args.semanas) - 1));
}

/** Los cuatro orígenes y, si alguno no vale, por qué. PURA. */
export function origenesDeLaNueva(args: {
  dueno: "atleta" | "grupo";
  /** El atleta está en un grupo con temporada. */
  grupoConTemporada: boolean;
  /** Otros atletas con temporada que copiar. */
  otrosConTemporada: number;
  /** Plantillas: null = no están (la tabla falta), [] = ninguna. */
  plantillas: number | null;
}): OpcionDeOrigen[] {
  const esAtleta = args.dueno === "atleta";
  return [
    { origen: "vacia", titulo: "Vacía", noDisponible: "" },
    {
      origen: "grupo",
      titulo: "Su grupo",
      noDisponible: !esAtleta ? "Es un grupo" : args.grupoConTemporada ? "" : "No está en un grupo con temporada",
    },
    {
      origen: "atleta",
      titulo: "Otro atleta",
      noDisponible: !esAtleta ? "Solo para un atleta" : args.otrosConTemporada > 0 ? "" : "Ningún otro atleta tiene temporada",
    },
    {
      origen: "plantilla",
      titulo: "Plantilla",
      noDisponible: !esAtleta
        ? "Solo para un atleta"
        : args.plantillas == null
          ? "Las plantillas aún no están disponibles"
          : args.plantillas === 0
            ? "No tienes plantillas"
            : "",
    },
  ];
}

export interface BloqueDeLaVista {
  nombre: string;
  fase: TrainingPhaseCode | null;
  inicio: string;
  fin: string;
  semanas: number;
}

/** Bloques de una temporada guardada, movidos para empezar en `nuevoInicio`. PURA. */
export function bloquesDesplazados(
  bloques: ReadonlyArray<{ inicio: string; fin: string; phase_code: string | null; objetivo: string | null }>,
  nuevoInicio: string,
): BloqueDeLaVista[] {
  const orden = [...bloques].sort((a, b) => a.inicio.localeCompare(b.inicio));
  if (orden.length === 0) return [];
  const delta = dias(lunesDe(orden[0].inicio), lunesDe(nuevoInicio));
  return orden.map((b, i) => ({
    nombre: b.objetivo?.trim() || `Bloque ${i + 1}`,
    fase: isTrainingPhaseCode(b.phase_code) ? b.phase_code : null,
    inicio: sumarDias(b.inicio, delta),
    fin: sumarDias(b.fin, delta),
    semanas: semanasDeLaTemporada(b.inicio, b.fin),
  }));
}

/** Bloques de una plantilla (semanas por bloque) puestos desde `inicio`. PURA. */
export function bloquesDeLaPlantilla(
  bloques: ReadonlyArray<{ position: number; phase_code: string; weeks: number; coach_block_objective: string | null }>,
  inicio: string,
): BloqueDeLaVista[] {
  let cursor = lunesDe(inicio);
  return [...bloques]
    .sort((a, b) => a.position - b.position)
    .map((b, i) => {
      const semanas = Math.max(1, b.weeks);
      const desde = cursor;
      cursor = sumarDias(cursor, 7 * semanas);
      return {
        nombre: b.coach_block_objective?.trim() || `Bloque ${i + 1}`,
        fase: isTrainingPhaseCode(b.phase_code) ? b.phase_code : null,
        inicio: desde,
        fin: sumarDias(cursor, -1),
        semanas,
      };
    });
}

/**
 * El ancla con la que se crea la temporada desde una plantilla: arranca el
 * MISMO lunes que enseña la vista previa (`inicioParaLaCarrera` +
 * `bloquesDeLaPlantilla`). Con `event_end` el último bloque acababa el día de
 * la carrera y, si no era domingo, todo empezaba en otro día que el de la
 * vista previa. PURA.
 */
export function anclaDeLaPlantilla(inicio: string): { kind: "start"; date: string } {
  return { kind: "start", date: lunesDe(inicio) };
}
