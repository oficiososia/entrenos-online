"use client";

/**
 * Review pane for a workout_block's progression_rules.
 *
 * Three states (derived from server-fetched props):
 *
 *   1. EMPTY    — no rules, no source
 *      └─ "Pedir propuesta a la IA" button.
 *
 *   2. PENDING  — AI proposed (rules SET, source='ai', accepted_at=NULL)
 *      └─ Yellow banner + editable table + Accept / Edit&Accept / Reject.
 *
 *   3. ACCEPTED — coach approved (accepted_at SET)
 *      └─ Green banner + read-only table + "Editar" toggle.
 *
 * Editing reuses `ProgressionEditor` (the same control used in new-piece form).
 * On "Accept as-is" we call the action WITHOUT rules; on "Edit & accept" we
 * pass the current edited rules so the action persists them as source='coach'.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles, Check, X, Pencil } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ProgressionEditor } from "@/components/library/progression-editor";
import type { ProgressionRules } from "@/lib/library/block-resolver";

import {
  acceptProgressionRules,
  rejectProgressionRules,
  requestAiProgressionProposal,
} from "@/app/(app)/library/blocks/[blockId]/actions";

/* -------------------------------------------------------------------------- */
/* Props                                                                       */
/* -------------------------------------------------------------------------- */

export interface BlockDetailProgressionPaneProps {
  blockId: number;
  initialRules: ProgressionRules | null;
  source: "coach" | "ai" | "imported" | null;
  acceptedAt: string | null;
}

/* -------------------------------------------------------------------------- */
/* Read-only table — for ACCEPTED state when not editing                       */
/* -------------------------------------------------------------------------- */

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

function ReadOnlyRulesTable({ rules }: { rules: ProgressionRules }) {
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
            const lr = rules.by_level[key];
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
        Mesociclo: {rules.weeks} semanas · descarga en S{rules.deload_week}{" "}
        ({Math.round(rules.deload_pct * 100)}%) · dimensión:{" "}
        <span className="font-mono">{rules.dimension}</span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main                                                                        */
/* -------------------------------------------------------------------------- */

function formatAcceptedAt(iso: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("es-ES", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function sourceLabel(source: "coach" | "ai" | "imported" | null): string {
  if (source === "ai") return "IA";
  if (source === "coach") return "coach";
  if (source === "imported") return "importado";
  return "desconocido";
}

export function BlockDetailProgressionPane({
  blockId,
  initialRules,
  source,
  acceptedAt,
}: BlockDetailProgressionPaneProps) {
  const router = useRouter();

  // Local mutable copy used during editing. Reset whenever the underlying
  // server state changes (e.g. after revalidatePath).
  const [editedRules, setEditedRules] = React.useState<ProgressionRules | null>(
    initialRules,
  );
  const [isEditing, setIsEditing] = React.useState<boolean>(false);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    setEditedRules(initialRules);
    setIsEditing(false);
  }, [initialRules]);

  // Derive state. `accepted_at` is the strongest signal — if it's set we're in
  // ACCEPTED regardless of source, otherwise the presence of rules indicates
  // PENDING (AI proposed but not approved).
  const state: "empty" | "pending" | "accepted" =
    acceptedAt !== null
      ? "accepted"
      : initialRules !== null
        ? "pending"
        : "empty";

  /* ----- actions ----- */

  function handleRequestAi() {
    startTransition(async () => {
      const res = await requestAiProgressionProposal({ blockId });
      if (res.ok) {
        toast.success("Propuesta de la IA generada. Revísala abajo.");
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  function handleAcceptAsIs() {
    startTransition(async () => {
      const res = await acceptProgressionRules({ blockId });
      if (res.ok) {
        toast.success(
          `Progresión aceptada · ${res.variations_generated} variaciones cacheadas.`,
        );
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  function handleEditAndAccept() {
    if (!editedRules) {
      toast.error("No hay reglas editadas.");
      return;
    }
    startTransition(async () => {
      const res = await acceptProgressionRules({ blockId, rules: editedRules });
      if (res.ok) {
        toast.success(
          `Reglas editadas guardadas · ${res.variations_generated} variaciones cacheadas.`,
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
        "¿Borrar las reglas de progresión y las variaciones cacheadas?",
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await rejectProgressionRules({ blockId });
      if (res.ok) {
        toast.success("Progresión eliminada.");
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
          Sin reglas de progresión.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          La IA puede proponer una curva N1..N10 basada en bloques similares.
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
          Pedir propuesta a la IA
        </Button>
      </div>
    );
  }

  if (state === "pending") {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
          <span aria-hidden="true">🤖 </span>
          La IA propuso esta progresión. Revísala antes de aceptarla.
        </div>

        <ProgressionEditor value={editedRules} onChange={setEditedRules} />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={handleAcceptAsIs}
            disabled={isPending || !initialRules}
          >
            {isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
            Aceptar tal cual
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleEditAndAccept}
            disabled={isPending || !editedRules}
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
            Rechazar y borrar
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
        Progresión aceptada el {formatAcceptedAt(acceptedAt)}. Fuente:{" "}
        <span className="font-mono">{sourceLabel(source)}</span>.
      </div>

      {isEditing ? (
        <>
          <ProgressionEditor value={editedRules} onChange={setEditedRules} />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              onClick={handleEditAndAccept}
              disabled={isPending || !editedRules}
            >
              {isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="size-4" aria-hidden="true" />
              )}
              Guardar cambios
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditedRules(initialRules);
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
          {initialRules ? <ReadOnlyRulesTable rules={initialRules} /> : null}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsEditing(true)}
            >
              <Pencil className="size-4" aria-hidden="true" />
              Editar
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={handleReject}
              disabled={isPending}
              className="text-destructive"
            >
              <X className="size-4" aria-hidden="true" />
              Eliminar progresión
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
