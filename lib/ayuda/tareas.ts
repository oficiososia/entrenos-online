/**
 * tareas.ts — TODAS las tareas de ayuda, por sección. Cada sección vive en su
 * fichero (`tareas-<seccion>.ts`) y aquí solo se juntan. Lo leen el panel
 * «¿Qué quieres hacer?» (`components/ayuda/`) y `selectores.test.ts`.
 */

import { TAREAS_DE_ATLETAS } from "@/lib/ayuda/tareas-atletas";
import { TAREAS_DE_PERIODIZACION } from "@/lib/ayuda/tareas-periodizacion";
import { TAREAS_DEL_RELOJ } from "@/lib/ayuda/tareas-reloj";
import type { TareaDeAyuda } from "@/lib/ayuda/tipos";

export const TAREAS_DE_AYUDA: readonly TareaDeAyuda[] = [
  ...TAREAS_DE_ATLETAS,
  ...TAREAS_DE_PERIODIZACION,
  ...TAREAS_DEL_RELOJ,
];

export function tareaPorId(id: string): TareaDeAyuda | null {
  return TAREAS_DE_AYUDA.find((t) => t.id === id) ?? null;
}
