/**
 * Lógica PURA de las propuestas de umbral del atleta.
 *
 * El atleta edita sus umbrales en SU app (`entrenos-atleta`, `/zonas`) y eso
 * antes no llegaba aquí: el coach seguía planificando con umbrales viejos.
 * Ahora el atleta registra una PROPUESTA
 * (`athlete_threshold_proposals`, vía la RPC `athlete_propose_threshold` —
 * ver `supabase/migrations/20260720120000_athlete_threshold_proposals.sql`) y
 * el coach decide.
 *
 * MANDA EL ENTRENADOR: la propuesta NUNCA toca `athlete_thresholds` por su
 * cuenta. Adoptar es una acción explícita del coach que reusa el write-path
 * que ya existe (`upsertAthleteThreshold`), y que a su vez espeja hacia
 * `athlete_physiology` vía `threshold-sync.ts` — sin duplicar esa lógica.
 *
 * Este módulo NO toca DB ni importa nada de servidor/cliente — mismo criterio
 * que `threshold-sync.ts`: plano, importable desde Server Components, Client
 * Components y Server Actions por igual.
 */

import { formatCyclingPower, formatPace } from "@/lib/format";
import { DISCIPLINE_KIND_BY_ID, type DisciplineKind } from "@/lib/zones";

export type ThresholdProposalStatus = "pending" | "adopted" | "discarded";

/** Fila de `athlete_threshold_proposals` tal y como la lee el coach. */
export interface ThresholdProposalRow {
  disciplineId: number;
  /** Natación (seg/100m) o carrera (seg/km). Null en ciclismo. */
  proposedPaceSeconds: number | null;
  /** Ciclismo — FTP en W/kg. Null en natación/carrera. */
  proposedCyclingDecimal: number | null;
  proposedAt: string;
  status: ThresholdProposalStatus;
}

/** Umbral canónico actual del coach para una disciplina (`athlete_thresholds`). */
export interface CurrentThreshold {
  thresholdPaceSeconds: number | null;
  thresholdCyclingDecimal: number | null;
}

/**
 * Hacia dónde va la propuesta respecto a lo que el coach tiene hoy.
 *
 * OJO con el signo en ritmo: MENOS segundos = MÁS rápido. Por eso hay dos
 * pares de nombres — "faster/slower" para ritmo y "up/down" para W/kg — en
 * vez de un genérico "sube/baja" que en natación significaría lo contrario
 * de lo que parece.
 */
export type ProposalDirection =
  | "faster"
  | "slower"
  | "up"
  | "down"
  /** El coach no tenía umbral propio para esa disciplina. */
  | "new";

/** Una propuesta pendiente, ya resuelta a algo que la UI puede pintar tal cual. */
export interface ThresholdProposalNotice {
  disciplineId: number;
  code: DisciplineKind;
  proposedAt: string;
  /** Valor propuesto formateado ("1:28 /100m", "4.15 W/kg"). */
  proposedLabel: string;
  /** Valor canónico actual formateado, o null si el coach no tenía nada. */
  currentLabel: string | null;
  direction: ProposalDirection;
  /** Valores crudos — es lo que se manda a `upsertAthleteThreshold` al adoptar. */
  proposedPaceSeconds: number | null;
  proposedCyclingDecimal: number | null;
}

/** Unidad de ritmo por disciplina: natación va en /100m, carrera en /km. */
function paceUnit(code: DisciplineKind): "100m" | "km" {
  return code === "natacion" ? "100m" : "km";
}

/**
 * Formatea el valor de una propuesta según su disciplina. Devuelve null si la
 * propuesta no trae el valor que su disciplina espera (fila corrupta o de una
 * disciplina desconocida) — el llamante la descarta.
 */
export function formatProposedValue(
  proposal: ThresholdProposalRow,
  code: DisciplineKind,
): string | null {
  if (code === "ciclismo") {
    return proposal.proposedCyclingDecimal != null
      ? formatCyclingPower(proposal.proposedCyclingDecimal)
      : null;
  }
  return proposal.proposedPaceSeconds != null
    ? formatPace(proposal.proposedPaceSeconds, paceUnit(code))
    : null;
}

/** Igual que `formatProposedValue` pero para el valor canónico actual del coach. */
export function formatCurrentValue(
  current: CurrentThreshold | null | undefined,
  code: DisciplineKind,
): string | null {
  if (!current) return null;
  if (code === "ciclismo") {
    return current.thresholdCyclingDecimal != null
      ? formatCyclingPower(current.thresholdCyclingDecimal)
      : null;
  }
  return current.thresholdPaceSeconds != null
    ? formatPace(current.thresholdPaceSeconds, paceUnit(code))
    : null;
}

/**
 * ¿La propuesta dice EXACTAMENTE lo mismo que ya tiene el coach?
 *
 * La RPC del atleta ya filtra este caso al registrar, pero puede volverse
 * cierto DESPUÉS: la propuesta se queda pendiente y mientras tanto el coach
 * teclea el mismo número a mano en su panel. Sin este filtro le quedaría un
 * aviso pidiéndole que adopte algo que ya tiene.
 */
export function isProposalRedundant(
  proposal: ThresholdProposalRow,
  current: CurrentThreshold | null | undefined,
): boolean {
  if (!current) return false;
  return (
    proposal.proposedPaceSeconds === current.thresholdPaceSeconds &&
    proposal.proposedCyclingDecimal === current.thresholdCyclingDecimal
  );
}

/**
 * Dirección del cambio propuesto. `new` si el coach no tenía umbral propio
 * para esa disciplina (nada con lo que comparar).
 */
export function resolveDirection(
  proposal: ThresholdProposalRow,
  current: CurrentThreshold | null | undefined,
  code: DisciplineKind,
): ProposalDirection {
  if (code === "ciclismo") {
    const now = current?.thresholdCyclingDecimal ?? null;
    if (now == null || proposal.proposedCyclingDecimal == null) return "new";
    return proposal.proposedCyclingDecimal >= now ? "up" : "down";
  }
  const now = current?.thresholdPaceSeconds ?? null;
  if (now == null || proposal.proposedPaceSeconds == null) return "new";
  // Ritmo: menos segundos = más rápido.
  return proposal.proposedPaceSeconds <= now ? "faster" : "slower";
}

/**
 * Convierte las filas crudas en avisos pintables, descartando lo que no debe
 * llegar a la UI:
 *   - propuestas ya resueltas (`adopted` / `discarded`),
 *   - propuestas de una disciplina desconocida,
 *   - propuestas sin el valor que su disciplina espera,
 *   - propuestas redundantes (ver `isProposalRedundant`).
 *
 * Orden estable por `disciplineId` para que el panel no baile entre
 * renders (natación → ciclismo → carrera, mismo orden que el resto de la
 * ficha del atleta).
 */
export function buildProposalNotices(
  proposals: ThresholdProposalRow[],
  currentByDisciplineId: Map<number, CurrentThreshold>,
): ThresholdProposalNotice[] {
  const notices: ThresholdProposalNotice[] = [];

  for (const proposal of proposals) {
    if (proposal.status !== "pending") continue;

    const code = DISCIPLINE_KIND_BY_ID[proposal.disciplineId];
    if (!code) continue;

    const current = currentByDisciplineId.get(proposal.disciplineId) ?? null;
    if (isProposalRedundant(proposal, current)) continue;

    const proposedLabel = formatProposedValue(proposal, code);
    if (proposedLabel == null) continue;

    notices.push({
      disciplineId: proposal.disciplineId,
      code,
      proposedAt: proposal.proposedAt,
      proposedLabel,
      currentLabel: formatCurrentValue(current, code),
      direction: resolveDirection(proposal, current, code),
      proposedPaceSeconds: proposal.proposedPaceSeconds,
      proposedCyclingDecimal: proposal.proposedCyclingDecimal,
    });
  }

  return notices.sort((a, b) => a.disciplineId - b.disciplineId);
}
