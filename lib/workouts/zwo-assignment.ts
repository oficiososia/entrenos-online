/**
 * Puente PURO entre un `AssignmentRow` del dominio y el generador `.zwo`.
 *
 * Vive aparte de `zwo.ts` (que no conoce el dominio de periodización) y de
 * `lib/export/zwo-export.ts` (que es `server-only` porque lee de la BD). Este
 * módulo es plano y client-safe: lo usan TANTO el servidor (para generar el
 * fichero) COMO la UI del coach (para predecir si una sesión saldrá como `.zwo`
 * o como texto, y avisar en consecuencia SIN un round-trip).
 *
 * Cuidado (gotcha del proyecto): NO lleva `"use client"`/`"use server"`. Solo
 * importa código puro; de `@/lib/periodization/queries` (que es server-only)
 * toma SOLO tipos con `import type`, que el compilador borra — así no arrastra
 * nada de servidor al bundle del cliente.
 */

import { buildZwo, type ZwoResult } from "@/lib/workouts/zwo";
import { workoutDisplayTitle } from "@/lib/workouts/workout-title";
import {
  isValidStructure,
  type Step,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import { effectiveSegments } from "@/lib/workouts/effective-segments";
import {
  estructuraServida,
  prescripcionServida,
} from "@/lib/workouts/assignment-prescription";
import type { AssignmentRow } from "@/lib/periodization/queries";

/** Entrada de `buildZwo` derivada de un assignment. */
export interface AssignmentZwoInput {
  name: string;
  description: string;
  discipline: DisciplineCode;
  /** Pasos de `structure` EN ORDEN (aplanados a través de los segmentos). */
  steps: Step[];
  poolLengthM?: number;
}

function isDisciplineCode(
  code: string | null | undefined,
): code is DisciplineCode {
  return code === "natacion" || code === "ciclismo" || code === "carrera";
}

/**
 * Aplana un assignment (sesión / workout suelto / libre) a la entrada de
 * `buildZwo`. Para una sesión concatena los pasos de los segmentos en orden
 * (calentamiento → principal → vuelta a la calma) para que el primer/último
 * paso GLOBAL decida `<Warmup>`/`<Cooldown>`. Devuelve `null` si no hay
 * disciplina válida (p.ej. entrenamiento libre): solo cabe texto.
 */
export function assignmentToZwoInput(
  assignment: AssignmentRow,
): AssignmentZwoInput | null {
  if (assignment.session) {
    const session = assignment.session;
    if (!isDisciplineCode(session.discipline.code)) return null;

    const steps: Step[] = [];
    let poolLengthM: number | undefined;
    const descParts: string[] = [];
    if (session.notes?.trim()) descParts.push(session.notes.trim());

    // Fuente ÚNICA: el `.zwo` se arma con los segmentos EFECTIVOS, así el
    // primer/último paso GLOBAL (el que decide `<Warmup>`/`<Cooldown>`) sale
    // del override del coach cuando lo hay. Ya vienen ordenados.
    const ordered = effectiveSegments({
      base: session.segments,
      overrideWarmup: assignment.override_warmup_session?.segments ?? null,
      overrideCooldown: assignment.override_cooldown_session?.segments ?? null,
    });
    for (const seg of ordered) {
      const struct = seg.workout?.structure;
      if (isValidStructure(struct)) {
        const s = struct as WorkoutStructure;
        steps.push(...s.steps);
        if (poolLengthM === undefined && s.pool_length_m) {
          poolLengthM = s.pool_length_m;
        }
      }
      const segDesc = seg.workout?.description ?? seg.custom_description;
      if (segDesc?.trim()) descParts.push(segDesc.trim());
    }

    return {
      name: session.name,
      description: descParts.join("\n\n"),
      discipline: session.discipline.code,
      steps,
      poolLengthM,
    };
  }

  if (assignment.workout) {
    const w = assignment.workout;
    const disc = w.block?.disc_code;
    if (!isDisciplineCode(disc)) return null;

    const objName = w.block?.obj_name ?? null;
    // El texto Y lo medible, ya conciliados con la duración que el PLAN fija
    // (`lib/workouts/assignment-prescription.ts`). Sin esto el fichero que
    // llega al reloj pedía los 208 minutos del catálogo mientras la cabecera
    // del mismo entreno anunciaba 3h: la duración del plan ya se exportaba
    // bien y el `.zwo` seguía armándose con los pasos del catálogo.
    const servida = prescripcionServida(assignment);
    // El título lleva la descripción: sin ella, media biblioteca de TP se
    // llamaría "Ciclismo · Desarrollo" (ver lib/workouts/workout-title.ts).
    const name =
      workoutDisplayTitle({
        disciplineCode: disc,
        objectiveName: objName,
        description: servida.texto,
      }) ?? `Entrenamiento #${w.id}`;

    const estructura =
      estructuraServida(assignment, w.structure) ??
      (isValidStructure(w.structure) ? (w.structure as WorkoutStructure) : null);
    const steps = estructura?.steps ?? [];
    const poolLengthM = estructura?.pool_length_m;

    return {
      name,
      description: servida.texto ?? "",
      discipline: disc,
      steps,
      poolLengthM,
    };
  }

  return null;
}

/**
 * `ZwoResult` de un assignment, o `null` si no tiene disciplina válida (libre).
 * Puro: seguro de llamar en cliente (predecir la etiqueta del botón) o en
 * servidor (generar el fichero de verdad).
 */
export function assignmentZwo(assignment: AssignmentRow): ZwoResult | null {
  const input = assignmentToZwoInput(assignment);
  if (!input) return null;
  return buildZwo(input);
}
