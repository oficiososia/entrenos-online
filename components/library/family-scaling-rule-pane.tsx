"use client";

/**
 * Review pane for a workout_family's AI-proposed scaling rule (F6).
 *
 * Mirrors the `BlockDetailProgressionPane` pattern for per-block progression_rules,
 * but targets `workout_families.scaling_rule` via the family-scoped actions.
 *
 * Three states (derived from props):
 *
 *   1. EMPTY    — scaling_rule is NULL. Sin regla calibrada, `propagateFamily`
 *      NO deriva niveles automáticamente (aborta con code: "no_scaling_rule",
 *      contención cca4ad9) salvo que se acepte una propuesta explícita
 *      revisable.
 *      └─ "Pedir regla de escalado a la IA" button.
 *
 *   2. PENDING  — AI proposed a scaling_rule (scalingRule SET, pendingReview=true).
 *      └─ Amber banner + editable table + Accept (propagate) / Edit&Accept / Reject.
 *
 *   3. ACCEPTED — coach approved (scalingRule SET, pendingReview=false).
 *      └─ Green banner + read-only table + "Editar" toggle.
 *
 * IMPORTANT (additive / optional):
 * Si `scalingRule` se queda NULL (estado EMPTY), la propagación de esta
 * familia queda BLOQUEADA hasta que se acepte una regla — ya NO hay fallback
 * silencioso a un default determinista. F6 sigue siendo puramente aditivo.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles, Check, X, Pencil } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ProgressionEditor } from "@/components/library/progression-editor";
import type { ProgressionRules } from "@/lib/library/block-resolver";

import {
  requestAiFamilyScalingRule,
  acceptFamilyScalingRule,
  rejectFamilyScalingRule,
} from "@/app/(app)/library/families/[familyId]/actions";

/* -------------------------------------------------------------------------- */
/* Props                                                                       */
/* -------------------------------------------------------------------------- */

export interface FamilyScalingRulePaneProps {
  familyId: string;
  /** The current scaling_rule stored in workout_families (NULL = sin regla calibrada: propagateFamily no deriva niveles automáticamente). */
  scalingRule: ProgressionRules | null;
  /**
   * Whether this scaling_rule is awaiting review (AI proposed but not yet accepted).
   * Derived from the canonical block's `progression_proposal_source = 'ai'` and
   * `progression_rules_accepted_at IS NULL`.
   */
  pendingReview: boolean;
  /** Optional meso weeks hint passed to the AI endpoint. */
  mesoWeeks?: number;
}

/* -------------------------------------------------------------------------- */
/* Read-only table                                                             */
/* -------------------------------------------------------------------------- */

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

function ReadOnlyScalingTable({ rule }: { rule: ProgressionRules }) {
  return (
    <div className="overflow-x-auto rounded-md border bg-muted/20">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th className="px-3 py-1.5 text-left font-medium">Nivel</th>
            <th className="px-3 py-1.5 text-left font-medium">Base (sem 1)</th>
            <th className="px-3 py-1.5 text-left font-medium">+/semana</th>
          </tr>
        </thead>
        <tbody>
          {LEVELS.map((n) => {
            const key = `N${n}`;
            const lr = rule.by_level[key];
            return (
              <tr key={n} className="border-b last:border-0">
                <td className="px-3 py-1.5 font-mono text-xs font-semibold">
                  N{n}
                </td>
                <td className="px-3 py-1.5 font-mono tabular-nums">
                  {lr?.base ?? "—"}
                </td>
                <td className="px-3 py-1.5 font-mono tabular-nums">
                  {lr?.increment ?? "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="border-t bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
        Mesociclo: {rule.weeks} sem · descarga S{rule.deload_week} (
        {Math.round(rule.deload_pct * 100)}%) · dimensión:{" "}
        <span className="font-mono">{rule.dimension}</span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main component                                                              */
/* -------------------------------------------------------------------------- */

export function FamilyScalingRulePane({
  familyId,
  scalingRule,
  pendingReview,
  mesoWeeks,
}: FamilyScalingRulePaneProps) {
  const router = useRouter();

  const [editedRule, setEditedRule] = React.useState<ProgressionRules | null>(
    scalingRule,
  );
  const [isEditing, setIsEditing] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  // Reset local state when server-side props change (after revalidatePath).
  React.useEffect(() => {
    setEditedRule(scalingRule);
    setIsEditing(false);
  }, [scalingRule]);

  // Derive display state.
  const state: "empty" | "pending" | "accepted" =
    scalingRule === null
      ? "empty"
      : pendingReview
        ? "pending"
        : "accepted";

  /* ----- handlers ----- */

  function handleRequestAi() {
    startTransition(async () => {
      const res = await requestAiFamilyScalingRule({
        familyId,
        mesoWeeks: mesoWeeks ?? 4,
      });
      if (res.ok) {
        toast.success(
          "La IA propuso una regla de escalado. Revísala abajo.",
        );
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  function handleAcceptAsIs() {
    startTransition(async () => {
      const res = await acceptFamilyScalingRule({ familyId });
      if (res.ok) {
        toast.success(
          `Regla de escalado aceptada · ${res.levelsWritten} niveles re-derivados.`,
        );
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  function handleEditAndAccept() {
    if (!editedRule) {
      toast.error("No hay regla editada.");
      return;
    }
    startTransition(async () => {
      const res = await acceptFamilyScalingRule({
        familyId,
        rules: editedRule,
      });
      if (res.ok) {
        toast.success(
          `Regla editada guardada · ${res.levelsWritten} niveles re-derivados.`,
        );
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  function handleReject() {
    if (
      !window.confirm(
        "¿Eliminar la regla de escalado? Sin una regla calibrada la propagación de esta familia quedará bloqueada, y los niveles ya derivados NO se re-generan ni se borran automáticamente.",
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await rejectFamilyScalingRule({ familyId });
      if (res.ok) {
        toast.success(
          "Regla de escalado eliminada. Sin una regla calibrada, la próxima propagación de esta familia quedará bloqueada hasta que definas una nueva.",
        );
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  /* ----- render ----- */

  if (state === "empty") {
    return (
      <div className="rounded-lg border border-dashed bg-muted/20 p-6 text-center">
        <p className="text-sm text-muted-foreground">
          Sin regla de escalado calibrada: la propagación de esta familia no
          derivará niveles automáticamente.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          La IA puede proponer una curva N1..N10 personalizada basada en el bloque
          canónico (N10) y bloques similares — revisa la propuesta antes de
          aceptarla para poder propagar.
        </p>
        <Button
          type="button"
          className="mt-3"
          onClick={handleRequestAi}
          disabled={isPending}
        >
          {isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="size-4" aria-hidden="true" />
          )}
          Pedir regla de escalado a la IA
        </Button>
      </div>
    );
  }

  if (state === "pending") {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
          <span aria-hidden="true">🤖 </span>
          La IA propuso esta regla de escalado. Al aceptarla se re-derivarán todos
          los niveles N1–N9 de la familia.
        </div>

        <ProgressionEditor value={editedRule} onChange={setEditedRule} />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={handleAcceptAsIs}
            disabled={isPending || !scalingRule}
          >
            {isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
            Aceptar y re-derivar familia
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleEditAndAccept}
            disabled={isPending || !editedRule}
          >
            <Pencil className="size-4" aria-hidden="true" />
            Editar y aceptar
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={handleReject}
            disabled={isPending}
            className="text-destructive"
          >
            <X className="size-4" aria-hidden="true" />
            Rechazar (volver al default)
          </Button>
        </div>
      </div>
    );
  }

  // ACCEPTED
  return (
    <div className="space-y-4">
      <div className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100">
        <span aria-hidden="true">✓ </span>
        Regla de escalado personalizada activa. La propagación de esta familia
        usa esta regla calibrada.
      </div>

      {isEditing ? (
        <>
          <ProgressionEditor value={editedRule} onChange={setEditedRule} />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              onClick={handleEditAndAccept}
              disabled={isPending || !editedRule}
            >
              {isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="size-4" aria-hidden="true" />
              )}
              Guardar y re-derivar familia
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditedRule(scalingRule);
                setIsEditing(false);
              }}
              disabled={isPending}
            >
              Cancelar
            </Button>
          </div>
        </>
      ) : (
        <>
          {scalingRule ? (
            <ReadOnlyScalingTable rule={scalingRule} />
          ) : null}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsEditing(true)}
            >
              <Pencil className="size-4" aria-hidden="true" />
              Editar regla
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={handleReject}
              disabled={isPending}
              className="text-destructive"
            >
              <X className="size-4" aria-hidden="true" />
              Eliminar (volver al default)
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
