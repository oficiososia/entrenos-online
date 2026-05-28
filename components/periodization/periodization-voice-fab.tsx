"use client";

import * as React from "react";
import { Mic } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PeriodizationVoiceDrawer } from "@/components/periodization/periodization-voice-drawer";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";

interface PeriodizationVoiceFabProps {
  periodizationId: string;
  athleteId: string;
  athleteName: string;
  /** YYYY-MM-DD del microciclo visible / actual. Opcional. */
  currentWeekStart?: string;
  /** Zonas del atleta — para mostrar ritmos reales en las propuestas. */
  athleteZones: AthleteDisciplineZones[];
}

/**
 * FAB flotante que abre un drawer inline en la propia página de
 * periodización. La grabación, la conversación con la IA y el render de
 * propuestas ocurren todo dentro del drawer — ya NO navegamos a /chat.
 */
export function PeriodizationVoiceFab({
  periodizationId,
  athleteId,
  athleteName,
  currentWeekStart,
  athleteZones,
}: PeriodizationVoiceFabProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Button
        type="button"
        size="icon-lg"
        aria-label="Asistente de planificación por voz"
        onClick={() => setOpen(true)}
        className={cn(
          "fixed bottom-6 right-6 z-40 h-14 w-14 rounded-full shadow-lg transition-transform hover:scale-105 focus-visible:scale-105",
        )}
      >
        <Mic className="size-6" aria-hidden />
      </Button>
      <PeriodizationVoiceDrawer
        open={open}
        onOpenChange={setOpen}
        periodizationId={periodizationId}
        athleteId={athleteId}
        athleteName={athleteName}
        currentWeekStart={currentWeekStart}
        athleteZones={athleteZones}
      />
    </>
  );
}
