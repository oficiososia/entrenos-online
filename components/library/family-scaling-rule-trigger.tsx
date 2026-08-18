"use client";

/**
 * EL ESCALADO DE LA FAMILIA — Y ADAPTAR: **UN SOLO CONTROL** (2026-08-18).
 *
 * Hasta hoy la cabecera de la ficha del bloque tenía tres cosas en fila:
 *
 *     [Adaptar a todos los niveles]  Sin regla — propagación bloqueada  [Editar escalado de la familia]
 *
 * Son el paso 2, el estado del paso 1, y el paso 1 — en ese orden, y sin decir
 * en ninguna parte que uno depende del otro. «Editar escalado de la familia»
 * DEFINE cuánto cambia el entreno de un nivel al siguiente; «Adaptar a todos los
 * niveles» APLICA esa regla para generar los diez. Sin la regla, `propagateFamily`
 * aborta sin escribir nada — y aun así se ofrecía el botón de adaptar, que al
 * pulsarlo contestaba «calíbralo primero en Editar escalado de la familia»: una
 * espera entera para mandarle al botón que tenía justo al lado.
 *
 * Ahora es UN control que enseña el estado y ofrece **la acción que toca ahora**:
 *
 *     sin regla        → «Calibrar el escalado»       (abre la hoja de la regla)
 *     regla propuesta  → «Revisar el escalado»        (abre la hoja de la regla)
 *     regla lista      → «Adaptar a todos los niveles» (abre el diálogo)
 *
 * Y la vuelta al paso 1 cuando ya está calibrado no vuelve a la cabecera: vive
 * dentro del propio diálogo de adaptar, que es donde la regla es el tema.
 *
 * NUNCA un botón que ya se sabe que no puede funcionar: cuando consta que no hay
 * regla y además la familia no es suya (seed, `owner_user_id IS NULL`), no hay
 * acción posible y se dice con una frase, no con un botón apagado.
 *
 * `FamilyScalingRulePane` (F6) sigue siendo quien edita
 * `workout_families.scaling_rule` — la fuente CANÓNICA del escalado ENTRE
 * niveles (N1→N10) que usa `propagateFamily`. Este módulo solo decide cuándo se
 * abre y con qué palabra.
 */

import * as React from "react";
import { Pencil, Sparkles, SlidersHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { FamilyScalingRulePane } from "@/components/library/family-scaling-rule-pane";
import { AdaptToLevelsDialog } from "@/components/library/adapt-to-levels-dialog";
import type { ProgressionRules } from "@/lib/library/block-resolver";

/* -------------------------------------------------------------------------- */
/* El estado de la regla, y qué acción toca                                    */
/* -------------------------------------------------------------------------- */

export type EstadoDelEscalado = "sin_regla" | "pendiente" | "calibrada";

export function estadoDelEscalado(
  scalingRule: ProgressionRules | null,
  pendingReview: boolean,
): EstadoDelEscalado {
  if (scalingRule === null) return "sin_regla";
  return pendingReview ? "pendiente" : "calibrada";
}

/**
 * LA ACCIÓN QUE TOCA AHORA — una, y nunca una que no pueda funcionar.
 *
 * - `calibrar`  — falta decir cuánto cambia el entreno de un nivel al siguiente.
 * - `revisar`   — hay una propuesta de la IA sin aceptar; se mira antes de aplicar.
 * - `adaptar`   — la regla está lista: se pueden generar los diez niveles.
 * - `sin_salida`— consta que no hay regla y la familia no es suya: no hay botón.
 *
 * Sin fila de familia (`estado === null`) la propagación aún puede resolverla o
 * crearla, así que el estado es DESCONOCIDO y se ofrece adaptar: es lo que hacía
 * antes y es lo único honesto cuando todavía no se sabe.
 */
export function accionQueToca(
  estado: EstadoDelEscalado | null,
  familiaEsEditable: boolean,
): "calibrar" | "revisar" | "adaptar" | "sin_salida" {
  if (estado === null) return "adaptar";
  if (estado === "calibrada") return "adaptar";
  if (!familiaEsEditable) return "sin_salida";
  return estado === "pendiente" ? "revisar" : "calibrar";
}

/* -------------------------------------------------------------------------- */
/* La hoja de la regla (controlada desde fuera)                                */
/* -------------------------------------------------------------------------- */

export interface FamilyScalingRuleSheetProps {
  familyId: string;
  /** Nombre de la familia, si tiene. Solo cosmético (subtítulo del Sheet). */
  familyName: string | null;
  scalingRule: ProgressionRules | null;
  pendingReview: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Solo la hoja. El disparador ya no vive aquí: lo decide `EscaladoDeLaFamilia`,
 * que es quien sabe si lo que toca ahora es calibrar, revisar o adaptar.
 *
 * Patrón de ancho: la convención de `AssignmentDetailSheet` (`sm:max-w-xl`, más
 * ancho que el Sheet por defecto para que quepan las tablas de
 * `ProgressionEditor`).
 */
export function FamilyScalingRuleSheet({
  familyId,
  familyName,
  scalingRule,
  pendingReview,
  open,
  onOpenChange,
}: FamilyScalingRuleSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border">
          <SheetTitle>Escalado entre niveles (N1→N10)</SheetTitle>
          <SheetDescription>
            {familyName ? `Familia: ${familyName}. ` : ""}
            Cuánto cambia el entreno de un nivel al siguiente. Es la regla con la
            que se derivan los niveles N1–N9 a partir del canónico (N10), y sin
            ella adaptar a todos los niveles no escribe nada.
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
  );
}

/* -------------------------------------------------------------------------- */
/* El control fundido                                                          */
/* -------------------------------------------------------------------------- */

export interface EscaladoDeLaFamiliaProps {
  blockId: number;
  /** `null` = este bloque todavía no cuelga de ninguna familia. */
  familyId: string | null;
  familyName: string | null;
  scalingRule: ProgressionRules | null;
  pendingReview: boolean;
  /** Las familias seed (`owner_user_id IS NULL`) son de solo lectura. */
  familyIsEditable: boolean;
}

export function EscaladoDeLaFamilia({
  blockId,
  familyId,
  familyName,
  scalingRule,
  pendingReview,
  familyIsEditable,
}: EscaladoDeLaFamiliaProps) {
  const [hojaAbierta, setHojaAbierta] = React.useState(false);

  const estado = familyId ? estadoDelEscalado(scalingRule, pendingReview) : null;
  const accion = accionQueToca(estado, familyIsEditable);

  const hoja =
    familyId && familyIsEditable ? (
      <FamilyScalingRuleSheet
        familyId={familyId}
        familyName={familyName}
        scalingRule={scalingRule}
        pendingReview={pendingReview}
        open={hojaAbierta}
        onOpenChange={setHojaAbierta}
      />
    ) : null;

  if (accion === "sin_salida") {
    // Ni se puede adaptar (no hay regla) ni calibrar (la familia no es suya).
    // Un botón apagado obligaría a pulsarlo para enterarse.
    return (
      <p className="text-xs text-muted-foreground">
        Los diez niveles de esta familia no se pueden generar todavía: falta
        decir cuánto cambia el entreno de un nivel al siguiente, y esta familia
        es del catálogo compartido.
      </p>
    );
  }

  if (accion === "adaptar") {
    return (
      <>
        <AdaptToLevelsDialog
          blockId={blockId}
          /* Cuando la regla ya está calibrada, el camino de vuelta a ella no
             ocupa sitio en la cabecera: vive dentro del diálogo, que es donde
             la regla es el tema. */
          onEditarEscalado={hoja ? () => setHojaAbierta(true) : undefined}
        />
        {hoja}
      </>
    );
  }

  const esRevisar = accion === "revisar";
  const Icono = esRevisar ? Sparkles : SlidersHorizontal;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={() => setHojaAbierta(true)}
        title={
          esRevisar
            ? "Hay una propuesta de escalado sin aceptar. Se revisa antes de generar los diez niveles."
            : "Sin esta regla, generar los diez niveles no escribiría nada."
        }
      >
        <Icono className="size-4" aria-hidden="true" />
        {esRevisar ? "Revisar el escalado" : "Calibrar el escalado"}
      </Button>
      {hoja}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Compatibilidad                                                              */
/* -------------------------------------------------------------------------- */

export interface FamilyScalingRuleTriggerProps {
  familyId: string;
  familyName: string | null;
  scalingRule: ProgressionRules | null;
  pendingReview: boolean;
}

/**
 * El disparador suelto de antes, por si algún otro sitio lo monta. La ficha del
 * bloque ya NO lo usa: usa `EscaladoDeLaFamilia`, que funde los tres controles.
 */
export function FamilyScalingRuleTrigger({
  familyId,
  familyName,
  scalingRule,
  pendingReview,
}: FamilyScalingRuleTriggerProps) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Pencil className="size-4" aria-hidden="true" />
        Editar escalado de la familia
      </Button>
      <FamilyScalingRuleSheet
        familyId={familyId}
        familyName={familyName}
        scalingRule={scalingRule}
        pendingReview={pendingReview}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
