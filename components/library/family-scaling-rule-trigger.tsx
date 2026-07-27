"use client";

/**
 * FamilyScalingRuleTrigger — punto de entrada real a `FamilyScalingRulePane`
 * (Obj4 / F10 — ver docs/specs/gaps-ui-objetivos.md "Objetivo 4" y
 * docs/specs/review-interactiva-entrenador.md "F10").
 *
 * `FamilyScalingRulePane` (F6) edita `workout_families.scaling_rule` — la
 * fuente CANÓNICA del escalado ENTRE niveles (N1→N10) que usa
 * `propagateFamily` — pero estaba construido 100% huérfano: cero puntos de
 * entrada en la UI. Este componente es el wrapper cliente delgado que posee
 * el estado `open` para que la ficha del bloque (Server Component) pueda
 * montarlo sin volverse "use client" ella misma.
 *
 * Patrón: mirrors `PeriodizationEditTrigger` (trigger delgado + Sheet
 * controlado) y la convención de ancho de `AssignmentDetailSheet`
 * (`sm:max-w-xl` — más ancho que el Sheet por defecto para que quepan las
 * tablas de `ProgressionEditor`).
 */

import * as React from "react";
import { Pencil, Sparkles, CircleCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { FamilyScalingRulePane } from "@/components/library/family-scaling-rule-pane";
import type { ProgressionRules } from "@/lib/library/block-resolver";

export interface FamilyScalingRuleTriggerProps {
  familyId: string;
  /** Nombre de la familia, si tiene. Solo cosmético (subtítulo del Sheet). */
  familyName: string | null;
  scalingRule: ProgressionRules | null;
  pendingReview: boolean;
}

export function FamilyScalingRuleTrigger({
  familyId,
  familyName,
  scalingRule,
  pendingReview,
}: FamilyScalingRuleTriggerProps) {
  const [open, setOpen] = React.useState(false);

  // Mismo derive de estado que FamilyScalingRulePane, solo para el resumen
  // colapsado (la pane recibe los props crudos y deriva su propio estado).
  const scalingState: "empty" | "pending" | "accepted" =
    scalingRule === null ? "empty" : pendingReview ? "pending" : "accepted";

  // "empty" ya NO significa "se usa un default": desde la contención (cca4ad9)
  // la propagación se BLOQUEA sin regla calibrada, y desde hoy el pane ofrece
  // la propuesta medida ("Proponer desde tus datos"). La copy anterior
  // ("Usando el default determinista") mentía al coach.
  const statusLabel =
    scalingState === "empty"
      ? "Sin regla — propagación bloqueada (pide una propuesta)"
      : scalingState === "pending"
        ? "Propuesta de la IA pendiente de revisión"
        : "Regla personalizada activa";

  const StatusIcon =
    scalingState === "empty"
      ? null
      : scalingState === "pending"
        ? Sparkles
        : CircleCheck;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 px-4 py-3">
        <div className="flex items-center gap-2 text-sm text-foreground">
          {StatusIcon ? (
            <StatusIcon
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          ) : null}
          <span>{statusLabel}</span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setOpen(true)}
        >
          <Pencil className="size-4" aria-hidden="true" />
          Editar escalado de la familia
        </Button>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 sm:max-w-xl"
        >
          <SheetHeader className="border-b border-border">
            <SheetTitle>Escalado entre niveles (N1→N10)</SheetTitle>
            <SheetDescription>
              {familyName ? `Familia: ${familyName}. ` : ""}
              Regla que usa la propagación para derivar los niveles N1–N9 a
              partir del bloque canónico (N10) de esta familia.
            </SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
            <FamilyScalingRulePane
              familyId={familyId}
              scalingRule={scalingRule}
              pendingReview={pendingReview}
            />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
