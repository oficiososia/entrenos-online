/**
 * Gate + messaging for the "Cumplimiento" tab of /periodization/[id]
 * (components/periodization/periodization-detail-tabs.tsx via
 * app/(app)/periodization/[id]/page.tsx).
 *
 * Pure function — no I/O, no Next.js/React imports, fully testable.
 *
 * Contexto (Review 2.0, P1): el gate anterior era
 * `periodization.mesocycles.length > 0 && periodization.methodology_id` con un
 * único mensaje fijo ("Disponible cuando la periodización tiene metodología y
 * mesociclos") para CUALQUIER motivo de bloqueo. Eso es más estricto de lo que
 * `computeMicrocycleCompliance` (./compliance.ts) realmente necesita: la única
 * entrada que no puede faltar es la metodología (de ahí salen los
 * `target_pct` por zona — sin ella no hay nada que comparar). Que existan
 * mesociclos/microciclos NO es un prerrequisito duro: si no hay ninguno, el
 * `flatMap` de páneles simplemente no tiene nada que iterar — un estado
 * degenerado-pero-válido, no un error. Además, un coach puede tener
 * mesociclos "reales" (accept macro ya corrido) sin microciclos todavía
 * (paso "Mesociclo" del wizard aún no aceptado) — con el gate viejo eso caía
 * en el MISMO mensaje genérico, sin decir qué acción concreta desbloquea.
 *
 * Este módulo separa el CÁLCULO de qué mostrar de su render en page.tsx:
 * - `hasMethodology` es el único requisito duro → sin él no hay panel alguno.
 * - `hasMicrocycles` distingue "puedo pintar los páneles" de "aún no hay
 *   semanas generadas" (mensaje de ayuda distinto, sin bloquear la sección).
 * - Las propuestas pendientes (macro/meso) permiten señalar la acción EXACTA
 *   que desbloquea ("Acepta la propuesta de macrociclo…") en vez de un
 *   genérico "faltan mesociclos".
 */

export type ComplianceEmptyReason =
  | "no_methodology"
  | "pending_macro_proposal"
  | "pending_meso_proposal"
  | "no_microcycles";

export interface ComplianceGateInput {
  /** `!!periodization.methodology_id` */
  hasMethodology: boolean;
  /** Al menos un microciclo real en cualquier mesociclo de la periodización. */
  hasMicrocycles: boolean;
  /** Propuesta de macrociclo (ai_plan_proposals, mode="macro") con coach_decision="pending". */
  hasPendingMacroProposal: boolean;
  /** Propuesta de mesociclo (ai_plan_proposals, mode="meso") con coach_decision="pending". */
  hasPendingMesoProposal: boolean;
}

export interface ComplianceGateResult {
  /** true → renderiza los MethodologyCompliancePanel reales (siempre habrá ≥1). */
  showPanels: boolean;
  /** Motivo de bloqueo, o null cuando `showPanels` es true. */
  emptyReason: ComplianceEmptyReason | null;
  /** Mensaje accionable en español para el motivo de bloqueo, o null. */
  message: string | null;
}

const MESSAGES: Record<ComplianceEmptyReason, string> = {
  no_methodology:
    "Disponible cuando la periodización tiene una metodología asignada. Añádela con el botón Editar (arriba a la derecha).",
  pending_macro_proposal:
    "Hay una propuesta de macrociclo pendiente de revisar. Acéptala en el wizard Plan IA — fases (pestaña Calendario) para generar los mesociclos.",
  pending_meso_proposal:
    "Hay una propuesta de mesociclo pendiente de revisar. Acéptala en el wizard Plan IA — fases (pestaña Calendario) para generar las semanas.",
  no_microcycles:
    "Esta periodización todavía no tiene mesociclos con semanas generadas. Genera un macrociclo con el wizard Plan IA — fases (pestaña Calendario) o créalos manualmente con Editar.",
};

export function resolveComplianceGate({
  hasMethodology,
  hasMicrocycles,
  hasPendingMacroProposal,
  hasPendingMesoProposal,
}: ComplianceGateInput): ComplianceGateResult {
  let emptyReason: ComplianceEmptyReason | null = null;

  if (!hasMethodology) {
    emptyReason = "no_methodology";
  } else if (!hasMicrocycles) {
    emptyReason = hasPendingMacroProposal
      ? "pending_macro_proposal"
      : hasPendingMesoProposal
        ? "pending_meso_proposal"
        : "no_microcycles";
  }

  return {
    showPanels: emptyReason === null,
    emptyReason,
    message: emptyReason ? MESSAGES[emptyReason] : null,
  };
}
