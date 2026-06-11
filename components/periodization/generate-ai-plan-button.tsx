"use client";

import * as React from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface AiMicroProposal {
  proposal_id: string | null;
  microcycle_id: string;
  quality_score: number;
  quality_breakdown: Record<string, number>;
  rationale: string;
  warnings: string[];
  assignments: Array<{
    id: string;
    scheduled_date: string;
    workout_id: number | null;
    planned_tss: number | null;
    discipline_code: string | null;
    zone_code: string | null;
  }>;
}

interface GenerateAiPlanButtonProps {
  mesocycleId: string;
  microcycleId: string;
  athleteId: string;
  onProposalReady: (proposal: AiMicroProposal) => void;
  onError?: (message: string) => void;
}

export function GenerateAiPlanButton({
  mesocycleId: _mesocycleId,
  microcycleId,
  athleteId,
  onProposalReady,
  onError,
}: GenerateAiPlanButtonProps) {
  const [loading, setLoading] = React.useState(false);

  async function handleClick() {
    setLoading(true);
    try {
      const res = await fetch("/api/ai/orchestrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "micro",
          microcycle_id: microcycleId,
          athlete_id: athleteId,
          auto_apply: false,
          persist: true,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ??
            `Error ${res.status}: ${res.statusText}`,
        );
      }

      const data = (await res.json()) as AiMicroProposal;
      onProposalReady(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error generando plan";
      onError?.(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleClick}
      disabled={loading}
    >
      {loading ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Sparkles className="size-3.5" aria-hidden="true" />
      )}
      {loading ? "Generando..." : "Plan IA"}
    </Button>
  );
}
