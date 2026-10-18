/**
 * semana-tipo-del-grupo.ts — LA SEMANA TIPO DEL GRUPO, lo puro (decisión del
 * entrenador, 18-oct-2026): qué día va la LARGA y qué días la CALIDAD de cada
 * deporte, en el plan del grupo. Mismo modelo que el plan de un atleta
 * (`lib/periodization/day-preferences.ts`): la larga es única por disciplina
 * (marcar otro día la MUEVE) y la calidad admite hasta
 * `MAX_QUALITY_PINS_PER_DISCIPLINE` días (marcar otro la AÑADE; tocar uno
 * marcado lo QUITA).
 *
 *   · `alternarDia` — el gesto de un chip: el estado siguiente y si se activa
 *     o se quita (lo que la escritura tiene que hacer), o `tope` si ya hay el
 *     máximo de días de calidad.
 *   · `propuestaDelEntrenador` — la semana tipo del entrenador
 *     (`coach_week_pattern`) normalizada a las tres disciplinas con
 *     `mergeDefaultsIntoPlan`: con lo que arranca la tarjeta si el plan del
 *     grupo aún no tiene la suya.
 *
 * Lo usan la tarjeta `components/grupos/semana-tipo-card.tsx` y la lectura
 * `semana-tipo-del-grupo-queries.ts`.
 */

import { mergeDefaultsIntoPlan, type CoachWeekPatternItem } from "@/lib/periodization/coach-week-pattern";
import {
  MAX_QUALITY_PINS_PER_DISCIPLINE,
  type DayPreferenceItem,
  type SlotKind,
} from "@/lib/periodization/day-preferences";

/** Los deportes de la semana tipo, en el orden de la tarjeta. */
export const DEPORTES_DE_LA_SEMANA_TIPO = ["natacion", "ciclismo", "carrera"] as const;

export type GestoDeLaSemanaTipo =
  | { ok: true; prefs: DayPreferenceItem[]; activar: boolean }
  | { ok: false; motivo: "tope" };

/** Días marcados de (disciplina, tipo), ordenados. PURA. */
export function diasMarcados(prefs: readonly DayPreferenceItem[], disciplina: string, tipo: SlotKind): number[] {
  return prefs
    .filter((p) => p.disciplineCode === disciplina && p.slotKind === tipo)
    .map((p) => p.dayOfWeek)
    .sort((a, b) => a - b);
}

/** Orden determinista (disciplina, tipo, día): el mismo de `fetchDayPreferences`. */
function ordenar(prefs: DayPreferenceItem[]): DayPreferenceItem[] {
  return prefs.sort(
    (a, b) =>
      a.disciplineCode.localeCompare(b.disciplineCode) ||
      a.slotKind.localeCompare(b.slotKind) ||
      a.dayOfWeek - b.dayOfWeek,
  );
}

/**
 * Tocar el chip (disciplina, tipo, día). PURA.
 *  · día marcado → se quita (`activar: false`);
 *  · larga sin marcar → se mueve a ese día (la larga es única);
 *  · calidad sin marcar → se añade, salvo que ya haya el máximo (`tope`).
 */
export function alternarDia(
  prefs: readonly DayPreferenceItem[],
  gesto: { disciplina: string; tipo: SlotKind; dia: number },
): GestoDeLaSemanaTipo {
  const { disciplina, tipo, dia } = gesto;
  const marcados = diasMarcados(prefs, disciplina, tipo);
  const esDeEste = (p: DayPreferenceItem) => p.disciplineCode === disciplina && p.slotKind === tipo;

  if (marcados.includes(dia)) {
    return { ok: true, activar: false, prefs: prefs.filter((p) => !(esDeEste(p) && p.dayOfWeek === dia)) };
  }
  if (tipo === "calidad" && marcados.length >= MAX_QUALITY_PINS_PER_DISCIPLINE) {
    return { ok: false, motivo: "tope" };
  }
  const base = tipo === "larga" ? prefs.filter((p) => !esDeEste(p)) : [...prefs];
  return {
    ok: true,
    activar: true,
    prefs: ordenar([...base, { disciplineCode: disciplina, slotKind: tipo, dayOfWeek: dia }]),
  };
}

/**
 * La semana tipo del entrenador como propuesta para el grupo: solo las tres
 * disciplinas, larga única, calidad hasta el máximo y sin días repetidos (las
 * reglas de `mergeDefaultsIntoPlan`, sin preferencias del plan). PURA.
 */
export function propuestaDelEntrenador(items: readonly CoachWeekPatternItem[]): DayPreferenceItem[] {
  return mergeDefaultsIntoPlan({ coachDefaults: items, planDisciplines: DEPORTES_DE_LA_SEMANA_TIPO });
}
