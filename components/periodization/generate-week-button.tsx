"use client";

import * as React from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface GenerateWeekButtonProps {
  microcycleId: string;
  /** True when the parent periodization has no methodology assigned. */
  noMethodology?: boolean;
  /** True when the microcycle already has enough assignments (5+). */
  alreadyFull?: boolean;
}

/**
 * Client component that calls POST /api/ai/generate-week and shows the
 * result via Sonner toasts. After success it does router.refresh() so the
 * AI proposals panel picks up the new pending proposals.
 */
export function GenerateWeekButton({
  microcycleId,
  noMethodology = false,
  alreadyFull = false,
}: GenerateWeekButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);

  const disabled = noMethodology || alreadyFull || loading;

  const tooltipText = noMethodology
    ? "Asigna una metodología primero"
    : alreadyFull
      ? "Esta semana ya está completa"
      : undefined;

  async function handleClick() {
    if (disabled) return;
    setLoading(true);
    try {
      const res = await fetch("/api/ai/generate-week", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ microcycle_id: microcycleId }),
      });

      if (!res.ok) {
        let message = "Error al generar la semana.";
        try {
          const json = await res.json();
          if (json?.message) message = json.message;
          else if (json?.error === "methodology_required") {
            message = "Asigna una metodología a la periodización primero.";
          }
        } catch {
          // ignore parse errors
        }
        toast.error(message);
        return;
      }

      const json = await res.json();
      const count: number = json.count ?? 0;
      toast.success(
        `${count} propuesta${count !== 1 ? "s" : ""} creada${count !== 1 ? "s" : ""}. Revísalas en el panel de sugerencias.`,
      );
      router.refresh();
    } catch (err) {
      console.error("[GenerateWeekButton]", err);
      toast.error("Error de red al generar la semana.");
    } finally {
      setLoading(false);
    }
  }

  const button = (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={handleClick}
      className="h-6 gap-1 px-1.5 text-[10px]"
      aria-label="Generar semana con IA"
    >
      {loading ? (
        <Loader2 className="size-3 animate-spin" aria-hidden />
      ) : (
        <Sparkles className="size-3" aria-hidden />
      )}
      {loading ? "Generando..." : "Generar semana"}
    </Button>
  );

  if (tooltipText) {
    return (
      <TooltipProvider>
        <Tooltip>
          {/* base-ui TooltipTrigger renders its children inline — no asChild needed */}
          <TooltipTrigger render={button} />
          <TooltipContent>
            <p>{tooltipText}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return button;
}
