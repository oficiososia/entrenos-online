"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  GenerateAiPlanButton,
  type AiMicroProposal,
} from "./generate-ai-plan-button";
import { AiProposalReviewSheet } from "./ai-proposal-review-sheet";

interface AiPlanTriggerProps {
  mesocycleId: string;
  microcycleId: string;
  athleteId: string;
  periodizationId: string;
}

export function AiPlanTrigger({
  mesocycleId,
  microcycleId,
  athleteId,
  periodizationId,
}: AiPlanTriggerProps) {
  const [proposal, setProposal] = React.useState<AiMicroProposal | null>(null);
  const [open, setOpen] = React.useState(false);

  function handleProposalReady(p: AiMicroProposal) {
    setProposal(p);
    setOpen(true);
  }

  function handleError(message: string) {
    toast.error(message);
  }

  return (
    <>
      <GenerateAiPlanButton
        mesocycleId={mesocycleId}
        microcycleId={microcycleId}
        athleteId={athleteId}
        onProposalReady={handleProposalReady}
        onError={handleError}
      />
      <AiProposalReviewSheet
        open={open}
        onOpenChange={setOpen}
        proposal={proposal}
        periodizationId={periodizationId}
      />
    </>
  );
}
