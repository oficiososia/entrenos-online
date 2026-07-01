"use client";

import * as React from "react";
import { Mic } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PeriodizationVoiceDrawer } from "@/components/periodization/periodization-voice-drawer";
import { openPlanningCopilot } from "@/lib/periodization/planning-copilot-bus";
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
 * FAB flotante de voz. Fase 4 (D5, diseno.md): la superficie voz+texto se
 * unificó en PlanningCopilotPanel, así que este FAB deja de tener su propio
 * flujo (grabar → transcribir → enviar → parsear tools) y pasa a ser un
 * simple ALIAS que abre ese panel y arranca el dictado ahí (mismo reducer,
 * mismas cards `chat-message.tsx`, sin lógica duplicada).
 *
 * Fallback: en pantallas < lg el panel del copiloto está oculto
 * (`hidden lg:flex` en PlanningPageShell; la superficie unificada asume
 * escritorio, como el resto de /periodization). Ahí seguimos abriendo el
 * PeriodizationVoiceDrawer standalone para no dejar el móvil sin voz.
 */
export function PeriodizationVoiceFab({
  periodizationId,
  athleteId,
  athleteName,
  currentWeekStart,
  athleteZones,
}: PeriodizationVoiceFabProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = React.useState(false);

  const handleClick = React.useCallback(() => {
    // >= lg: el panel unificado está montado (aunque colapsado). Abrirlo y
    // arrancar el dictado ahí es la ruta canónica (D5).
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
      openPlanningCopilot({ startDictation: true });
      return;
    }
    // < lg: no hay panel montado, mantenemos el drawer standalone.
    setMobileDrawerOpen(true);
  }, []);

  return (
    <>
      <Button
        type="button"
        size="icon-lg"
        aria-label="Asistente de planificación por voz"
        onClick={handleClick}
        className={cn(
          "fixed bottom-6 right-6 z-40 h-14 w-14 rounded-full shadow-lg transition-transform hover:scale-105 focus-visible:scale-105",
        )}
      >
        <Mic className="size-6" aria-hidden />
      </Button>
      {/* >= lg: el click de arriba delega en el panel unificado
          (openPlanningCopilot) y este drawer nunca llega a abrirse; solo
          sirve de fallback en < lg, donde el panel no está montado. */}
      <PeriodizationVoiceDrawer
        open={mobileDrawerOpen}
        onOpenChange={setMobileDrawerOpen}
        periodizationId={periodizationId}
        athleteId={athleteId}
        athleteName={athleteName}
        currentWeekStart={currentWeekStart}
        athleteZones={athleteZones}
      />
    </>
  );
}
