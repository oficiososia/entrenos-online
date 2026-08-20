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
 * mesociclos "reales" sin microciclos todavía — con el gate viejo eso caía
 * en el MISMO mensaje genérico, sin decir qué acción concreta desbloquea.
 *
 * Este módulo separa el CÁLCULO de qué mostrar de su render en page.tsx:
 * - `hasMethodology` es el único requisito duro → sin él no hay panel alguno.
 * - `hasMicrocycles` distingue "puedo pintar los páneles" de "aún no hay
 *   semanas generadas" (mensaje de ayuda distinto, sin bloquear la sección).
 *
 * Retirada del wizard D4.3 (2026-08-20): los motivos `pending_macro_proposal`
 * y `pending_meso_proposal` se han eliminado. Existían para mandar al coach a
 * "acepta la propuesta en el wizard Plan IA — fases", una pantalla que ya no
 * existe, y su fuente (`ai_plan_proposals`) se ha quedado sin escritores. El
 * camino vivo para llegar a tener semanas es `/periodization/[id]/objetivos`
 * seguido de "Rellenar foto".
 */

export type ComplianceEmptyReason = "no_methodology" | "no_microcycles";

export interface ComplianceGateInput {
  /** `!!periodization.methodology_id` */
  hasMethodology: boolean;
  /** Al menos un microciclo real en cualquier mesociclo de la periodización. */
  hasMicrocycles: boolean;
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
  no_microcycles:
    "Esta periodización todavía no tiene mesociclos con semanas generadas. Abre Objetivos de los bloques y usa Rellenar foto, o créalos manualmente con el botón Editar.",
};

export function resolveComplianceGate({
  hasMethodology,
  hasMicrocycles,
}: ComplianceGateInput): ComplianceGateResult {
  let emptyReason: ComplianceEmptyReason | null = null;

  if (!hasMethodology) {
    emptyReason = "no_methodology";
  } else if (!hasMicrocycles) {
    emptyReason = "no_microcycles";
  }

  return {
    showPanels: emptyReason === null,
    emptyReason,
    message: emptyReason ? MESSAGES[emptyReason] : null,
  };
}
