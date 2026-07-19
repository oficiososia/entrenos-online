/**
 * plan-temporal-state.ts — Estado temporal de un plan (periodización) respecto
 * a HOY: 'not_started' | 'active' | 'finished'.
 *
 * Hallazgo #6 (Review 2.0, P1, verificado en prod): en un plan YA TERMINADO,
 * el copiloto de planificación (a) ofrecía el starter "¿Cómo va la semana de
 * X?" — condenado a fallar — y (b) al enviarla, get_active_periodization /
 * summarize_microcycle devolvían un vacío ambiguo (ni el plan estaba activo
 * ni había uno próximo) y el LLM, sin forma de distinguir "no hay ningún plan"
 * de "el plan que hay ya terminó", le pedía fechas al coach en vez de decir la
 * verdad. La causa raíz: NINGÚN sitio del código modelaba "estado temporal del
 * plan" como concepto de primera clase — cada call-site (page.tsx, la tool
 * get_active_periodization, el cálculo de activeMicrocycle…) reimplementaba su
 * propia comparación ad-hoc de fechas contra `today`.
 *
 * Este módulo lo centraliza: una función PURA, testeada, importable tanto
 * desde Server Components (app/(app)/periodization/[id]/page.tsx) como desde
 * lib/ai/tools.ts (get_active_periodization, summarize_microcycle) y desde
 * Client Components ("use client") vía `import type` para el enum de estado.
 *
 * Sin "use client" ni "server-only" a propósito — mismo motivo documentado en
 * lib/periodization/validation-queue.ts (P0, commit 6c3e2a8): Next.js trata
 * TODOS los exports de un módulo "use client" como client references, así que
 * un Server Component que llame a una función pura importada de un módulo así
 * crashea SIEMPRE en render de servidor. Este módulo es plano para poder
 * llamarse desde cualquier lado sin ese riesgo.
 *
 * Convención de bordes (consistente con el resto del código: getActivePeriodization
 * en lib/ai/tools.ts usa `.lte(start_date, today).gte(end_date, today)`, y
 * page.tsx usa `todayMs >= startMs && todayMs <= endMs` para "activo"):
 *   - hoy === start_date  → 'active' (el primer día del plan YA es semana activa).
 *   - hoy === end_date    → 'active' (el último día del plan AÚN es semana activa).
 *   - hoy <  start_date   → 'not_started'.
 *   - hoy >  end_date     → 'finished'.
 */

import { parseDate, todayIso } from "./utils";

export type PlanTemporalStatus = "not_started" | "active" | "finished";

export interface PlanLike {
  /** Fecha de inicio del plan, `YYYY-MM-DD`. */
  start_date: string;
  /** Fecha de fin del plan, `YYYY-MM-DD` (inclusive). */
  end_date: string;
}

export interface PlanTemporalState {
  status: PlanTemporalStatus;
  /** Eco de `plan.start_date`, para no obligar al caller a re-pasarlo. */
  startDate: string;
  /** Eco de `plan.end_date`. */
  endDate: string;
  /** Días naturales hasta que empiece (>=1). Solo presente si status='not_started'. */
  daysUntilStart?: number;
  /** Días naturales desde que terminó (>=1). Solo presente si status='finished'. */
  daysSinceEnd?: number;
}

/** Diferencia en días naturales entre dos fechas `YYYY-MM-DD` (b - a). */
function diffDays(a: string, b: string): number {
  const MS_PER_DAY = 86_400_000;
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / MS_PER_DAY);
}

/**
 * Estado temporal de `plan` respecto a `today` (por defecto, hoy real).
 * Comparación lexicográfica de strings `YYYY-MM-DD` (igual que el resto del
 * código, p.ej. queries.ts: `today >= m.start_date && today <= m.end_date`) —
 * evita reparsear a Date salvo para el conteo de días de los bordes.
 */
export function planTemporalState(
  plan: PlanLike,
  today: string = todayIso(),
): PlanTemporalState {
  const { start_date, end_date } = plan;

  if (today < start_date) {
    return {
      status: "not_started",
      startDate: start_date,
      endDate: end_date,
      daysUntilStart: diffDays(today, start_date),
    };
  }

  if (today > end_date) {
    return {
      status: "finished",
      startDate: start_date,
      endDate: end_date,
      daysSinceEnd: diffDays(end_date, today),
    };
  }

  return { status: "active", startDate: start_date, endDate: end_date };
}

/** Cualquier fila con una semana (microciclo) identificable y su fecha de inicio. */
export interface WeekLike {
  id: string;
  week_start: string;
}

/**
 * Primer microciclo (menor `week_start`) de una lista, o `null` si está vacía.
 * Usado por get_active_periodization para poder ofrecer "repasa la primera
 * semana" en un plan 'not_started' sin depender de que el coach ya la tenga
 * seleccionada en el cliente.
 */
export function pickFirstMicrocycle<T extends WeekLike>(weeks: T[]): T | null {
  if (weeks.length === 0) return null;
  return weeks.reduce((earliest, w) =>
    w.week_start < earliest.week_start ? w : earliest,
  );
}

/**
 * Último microciclo (mayor `week_start`) de una lista, o `null` si está vacía.
 * Usado por get_active_periodization para poder resumir "la última semana" de
 * un plan 'finished' encadenando summarize_microcycle(last_microcycle.id) sin
 * pedirle fechas al coach.
 */
export function pickLastMicrocycle<T extends WeekLike>(weeks: T[]): T | null {
  if (weeks.length === 0) return null;
  return weeks.reduce((latest, w) =>
    w.week_start > latest.week_start ? w : latest,
  );
}
