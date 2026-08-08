/**
 * citation.ts — la SESIÓN citada por un mensaje: modelo y presentación. PURO.
 *
 * Separado de `assignment-context.ts` (que es `server-only` porque consulta la
 * BD) por la regla 2 de `docs/ESTRUCTURA.md`: la lógica pura no puede vivir en
 * un fichero que el cliente no puede importar. Y aquí el cliente SÍ la
 * necesita — la burbuja del hilo y el selector del compositor pintan la misma
 * etiqueta, y duplicarla garantizaría que un día dicen cosas distintas de la
 * misma sesión.
 */

import {
  formatAthleteFeeling,
  formatAthleteRpe,
} from "@/lib/periodization/utils";

/** Lo que la UI necesita para pintar la tarjeta de una sesión citada. */
export interface CitedAssignment {
  id: string;
  /** ISO `yyyy-mm-dd` (columna `date`, sin hora). */
  scheduledDate: string;
  /** Nombre de la sesión, con caída a la descripción del workout. */
  title: string;
  /** Código de disciplina (`swim`/`bike`/`run`/…). `null` si no se pudo resolver. */
  disciplineCode: string | null;
  status: string | null;
  /** Feedback del atleta sobre ESA sesión — lo que dispara las respuestas rápidas. */
  rpe: number | null;
  feeling: string | null;
  note: string | null;
}

/**
 * Etiqueta corta de una sesión citada: "Series 4x400 · 5 ago · RPE 9/10 😖".
 * Omite lo que no existe en vez de dejar huecos ("· ·") o inventar ceros.
 */
export function describeCitedAssignment(cited: CitedAssignment): string {
  const parts: string[] = [cited.title];

  if (cited.scheduledDate) {
    // `T00:00:00` sin sufijo Z: la fecha de una sesión es un día del calendario
    // del atleta, no un instante. Parsearla como UTC la correría un día hacia
    // atrás para cualquiera al oeste de Greenwich.
    const d = new Date(`${cited.scheduledDate}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      parts.push(d.toLocaleDateString("es-ES", { day: "numeric", month: "short" }));
    }
  }

  const rpe = formatAthleteRpe(cited.rpe);
  const feeling = formatAthleteFeeling(cited.feeling);
  if (rpe || feeling) {
    parts.push(
      [rpe ? `RPE ${rpe}` : null, feeling?.emoji].filter(Boolean).join(" "),
    );
  }

  return parts.join(" · ");
}
