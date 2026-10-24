/**
 * LA SESIÓN DE TRAININGPEAKS SIN TEXTO — un rodaje en Z1 por su duración.
 *
 * Dictado del entrenador, 2026-10-22: las sesiones planificadas que en
 * TrainingPeaks NO llevan descripción (`Road Cycling` ~2 h, `Running` ~45',
 * con el título por defecto de TP o vacío) son RODAJE EN Z1 de su duración.
 * En sep-oct-2026 son 70 de las 108 sesiones de bici y carrera de sus tres
 * atletas: hasta hoy salían «sin texto» y no medían nada.
 *
 * Qué hace: `rodajeDeSesionSinTexto` devuelve UN paso continuo en Z1 con la
 * DURACIÓN planificada (`PlannedDuration`, en horas, redondeada al segundo).
 * Nunca la distancia: TrainingPeaks rellena `PlannedDistanceInMeters` en las
 * de carrera a partir del ritmo, y eso no lo ha escrito él (la regla dictada
 * es «por su duración»; no se inventa distancia).
 *
 * Cuándo NO: con texto (manda el lector, `parseWorkoutDescription`), fuera de
 * bici y carrera (un nado sin texto no está dictado), y sin duración
 * planificada (sin dosis no hay rodaje que medir): en todos esos casos null.
 *
 * Quién lo llama: el pegado del CSV de TrainingPeaks
 * (`lib/workouts/import-trainingpeaks.ts`, que antes descartaba la fila con
 * «la fila no trae descripción»). Lo planificado del corpus
 * (`corpus_sesiones`) se guarda CRUDO y hoy nadie lo convierte en entreno
 * estructurado; quien lo haga debe pasar por aquí y no reescribir la regla.
 *
 * EL NADO SIN MÁS TEXTO QUE SU NOMBRE (dictado del entrenador, 2026-10-24):
 * *«`0W`, `open water` y `variiaados` sin más texto = nado libre de su
 * duración: 0W y open water = aguas abiertas suave (Z1) de la duración
 * planificada; "variiaados" = contenido libre (el "variado" de siempre)»*.
 * `nadoLibreDeSuDuracion` es su regla hermana: la misma dosis (la duración
 * planificada), pero en el agua y con su palabra diciendo QUÉ. Las palabras
 * viven en el glosario único (`SWIM_AGUAS_ABIERTAS_RE`, `SWIM_VARIADO_RE`,
 * `vocabulario-natacion.ts`); aquí solo se exige que no haya NADA más.
 * `sesionPorSuDuracion` es la que llaman quienes convierten una fila de TP:
 * la primera de las dos que aplique.
 *
 * PURO: sin IO.
 */

import type { DisciplineCode } from "./parser";
import type { WorkoutStructure } from "./structure";
import {
  SWIM_AGUAS_ABIERTAS_NOTA,
  SWIM_AGUAS_ABIERTAS_RE,
  SWIM_VARIADO_NOTA,
  SWIM_VARIADO_RE,
} from "./vocabulario-natacion";

/** La nota que deja: de dónde sale el rodaje, que él no lo escribió así. */
export const NOTA_SESION_SIN_TEXTO =
  "Sin texto en TrainingPeaks: rodaje en Z1 por su duración (regla del entrenador, 22-oct-2026)";

/** La notación suya del mismo rodaje (`45'Z1`, `2h`→`120'Z1`), para quien necesite texto. */
export function notacionDeRodaje(duracionS: number): string {
  const min = Math.floor(duracionS / 60);
  const seg = duracionS % 60;
  return seg === 0 ? `${min}'Z1` : `${min}'${String(seg).padStart(2, "0")}"Z1`;
}

export function rodajeDeSesionSinTexto(input: {
  discipline: DisciplineCode | null;
  descripcion: string | null | undefined;
  duracionPlanificadaH: number | null | undefined;
}): { structure: WorkoutStructure; duracionS: number; notacion: string; nota: string } | null {
  if ((input.descripcion ?? "").trim() !== "") return null;
  if (input.discipline !== "ciclismo" && input.discipline !== "carrera") return null;
  const h = input.duracionPlanificadaH;
  if (h == null || !Number.isFinite(h) || h <= 0) return null;
  const duracionS = Math.round(h * 3600);
  if (duracionS <= 0) return null;
  return {
    structure: {
      version: 1,
      steps: [{ type: "interval", duration_s: duracionS, target: { zone: "Z1" } }],
    },
    duracionS,
    notacion: notacionDeRodaje(duracionS),
    nota: NOTA_SESION_SIN_TEXTO,
  };
}

/** La nota del nado libre: de dónde sale, que él no lo escribió con dosis. */
export const NOTA_NADO_LIBRE =
  "Nado sin más texto: nado libre de su duración planificada (regla del entrenador, 24-oct-2026)";

/** El texto es SOLO la palabra (con la `en` final de `variados en` fuera: aquí no hay zona detrás). */
const soloLaPalabra = (re: RegExp): RegExp => new RegExp(String.raw`^\s*(?:${re.source})\s*$`, "i");
const SOLO_AGUAS_ABIERTAS = soloLaPalabra(SWIM_AGUAS_ABIERTAS_RE);
const SOLO_VARIADO = soloLaPalabra(SWIM_VARIADO_RE);

/**
 * `0W` / `open water` → aguas abiertas en Z1 de su duración; `variiaados` →
 * contenido libre de su duración (sin zona: hereda la de la celda, como
 * cualquier `variado`). Fuera del agua, con más texto o sin duración: null.
 */
export function nadoLibreDeSuDuracion(input: {
  discipline: DisciplineCode | null;
  descripcion: string | null | undefined;
  duracionPlanificadaH: number | null | undefined;
}): { structure: WorkoutStructure; duracionS: number; notacion: string; nota: string } | null {
  if (input.discipline !== "natacion") return null;
  const texto = input.descripcion ?? "";
  const aguasAbiertas = SOLO_AGUAS_ABIERTAS.test(texto);
  if (!aguasAbiertas && !SOLO_VARIADO.test(texto)) return null;
  const h = input.duracionPlanificadaH;
  if (h == null || !Number.isFinite(h) || h <= 0) return null;
  const duracionS = Math.round(h * 3600);
  if (duracionS <= 0) return null;
  const min = Math.floor(duracionS / 60);
  const seg = duracionS % 60;
  const tiempo = seg === 0 ? `${min}'` : `${min}'${String(seg).padStart(2, "0")}"`;
  return {
    structure: {
      version: 1,
      steps: [
        aguasAbiertas
          ? { type: "interval", duration_s: duracionS, target: { zone: "Z1" }, note: SWIM_AGUAS_ABIERTAS_NOTA }
          : { type: "interval", duration_s: duracionS, note: SWIM_VARIADO_NOTA },
      ],
    },
    duracionS,
    notacion: aguasAbiertas ? `${tiempo}Z1 OW` : `${tiempo} variado`,
    nota: NOTA_NADO_LIBRE,
  };
}

/** La primera regla «por su duración» que aplique: rodaje sin texto o nado libre. */
export function sesionPorSuDuracion(input: {
  discipline: DisciplineCode | null;
  descripcion: string | null | undefined;
  duracionPlanificadaH: number | null | undefined;
}): ReturnType<typeof rodajeDeSesionSinTexto> {
  return rodajeDeSesionSinTexto(input) ?? nadoLibreDeSuDuracion(input);
}
