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
 * El «ahora» contra el que se compara una propuesta es SU umbral
 * (`athlete_thresholds`), no el efectivo: sin umbral propio las zonas salen
 * del Z4 del nivel, y eso se nombra como tal. `etiquetaDeFuente` es la palabra
 * única de esa procedencia («propio» / «nivel N8»); la usan la propuesta y la
 * tarjeta de umbrales (`components/athletes/athlete-thresholds-card.tsx`).
 *
 * Este módulo NO toca DB ni importa nada de servidor/cliente — mismo criterio
 * que `threshold-sync.ts`: plano, importable desde Server Components, Client
 * Components y Server Actions por igual.
 */

import { formatCyclingPower, formatPace } from "@/lib/format";
import {
  DISCIPLINE_KIND_BY_ID,
  type DisciplineKind,
  type ThresholdSource,
} from "@/lib/zones";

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

/**
 * El umbral EFECTIVO de una disciplina (cascada `resolveAthleteZones`) y de
 * dónde sale. Solo `source: "athlete"` es el umbral del coach
 * (`athlete_thresholds`); `"level"` es el Z4 de su nivel, un ancla de zonas
 * que él no ha escrito.
 */
export interface CurrentThreshold {
  thresholdPaceSeconds: number | null;
  thresholdCyclingDecimal: number | null;
  source: ThresholdSource;
  /** Nivel del atleta en la disciplina (1..10), para nombrar el del nivel. */
  levelN: number | null;
}

/**
 * La procedencia de un umbral en una palabra o dos, para la tarjeta de
 * umbrales y la propuesta: «propio» (fila en `athlete_thresholds`) o «nivel
 * N8» (el Z4 del nivel). `null` si no hay umbral.
 */
export function etiquetaDeFuente(
  source: ThresholdSource,
  levelN: number | null,
): string | null {
  if (source === "athlete") return "propio";
  if (source === "level") return levelN != null ? `nivel N${levelN}` : "nivel";
  return null;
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
  /** SU umbral actual formateado, o null si el coach no tiene umbral propio. */
  currentLabel: string | null;
  /**
   * Sin umbral propio, el del nivel con el que se calculan hoy las zonas
   * («nivel N8: 3:20 /km»); null si tiene umbral propio o tampoco hay nivel.
   */
  levelLabel: string | null;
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

/** Solo SU umbral: el efectivo cuando sale de `athlete_thresholds`; si no, `null`. */
function umbralPropio(
  current: CurrentThreshold | null | undefined,
): CurrentThreshold | null {
  return current != null && current.source === "athlete" ? current : null;
}

/**
 * Igual que `formatProposedValue` pero para un umbral efectivo (el suyo o el
 * del nivel: quien llama decide cuál le pasa).
 */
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
  // Contra SU umbral: que la propuesta coincida con el Z4 del nivel no la
  // hace redundante, él no ha escrito ese número.
  const propio = umbralPropio(current);
  if (!propio) return false;
  return (
    proposal.proposedPaceSeconds === propio.thresholdPaceSeconds &&
    proposal.proposedCyclingDecimal === propio.thresholdCyclingDecimal
  );
}

/**
 * Dirección del cambio propuesto. `new` si el coach no tenía umbral propio
 * para esa disciplina (nada con lo que comparar; el del nivel no cuenta).
 */
export function resolveDirection(
  proposal: ThresholdProposalRow,
  currentEfectivo: CurrentThreshold | null | undefined,
  code: DisciplineKind,
): ProposalDirection {
  const current = umbralPropio(currentEfectivo);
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
 * El «ahora» es SU umbral. Sin umbral propio no hay «ahora»: hay el del nivel,
 * con el que se calculan hoy las zonas, y se nombra como tal (`levelLabel`).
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
      currentLabel: formatCurrentValue(umbralPropio(current), code),
      levelLabel: nivelDe(current, code),
      direction: resolveDirection(proposal, current, code),
      proposedPaceSeconds: proposal.proposedPaceSeconds,
      proposedCyclingDecimal: proposal.proposedCyclingDecimal,
    });
  }

  return notices.sort((a, b) => a.disciplineId - b.disciplineId);
}

/** «nivel N8: 3:20 /km» cuando el umbral efectivo es el del nivel; si no, null. */
function nivelDe(
  current: CurrentThreshold | null,
  code: DisciplineKind,
): string | null {
  if (current == null || current.source !== "level") return null;
  const valor = formatCurrentValue(current, code);
  const fuente = etiquetaDeFuente(current.source, current.levelN);
  return valor != null && fuente != null ? `${fuente}: ${valor}` : null;
}
