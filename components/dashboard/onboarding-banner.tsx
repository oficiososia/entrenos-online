import * as React from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { RUTA_TEMPORADA_DEL_EQUIPO } from "@/lib/periodization/ruta-del-plan";

interface OnboardingBannerProps {
  athletesCount: number;
  periodizationsCount: number;
  /** Atletas de prueba OCULTOS: con ellos, «crea tu primer atleta» mentía (QA ENT-19). */
  hiddenTestAthletes?: number;
}

/**
 * Subtle onboarding banner shown on the dashboard while the coach is still
 * getting set up. Renders nothing once they have at least one athlete and one
 * periodization.
 */
export function OnboardingBanner({
  athletesCount,
  periodizationsCount,
  hiddenTestAthletes = 0,
}: OnboardingBannerProps) {
  // Con atletas de prueba ocultos no hay que «crear el primero»: el roster de
  // abajo ya lo dice junto a su interruptor.
  if (athletesCount === 0 && hiddenTestAthletes > 0) return null;

  if (athletesCount === 0) {
    return (
      <div className="flex flex-col gap-3 rounded-[10px] border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-base font-semibold text-foreground">
          Empieza creando tu primer atleta
        </p>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <Button render={<Link href="/athletes" />}>Crear atleta</Button>
          <Button variant="outline" render={<Link href="/library" />}>
            Ver biblioteca
          </Button>
        </div>
      </div>
    );
  }

  if (periodizationsCount === 0) {
    return (
      <div className="flex flex-col gap-3 rounded-[10px] border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-base font-semibold text-foreground">
          El siguiente paso es planificar
        </p>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {/* Un plan se crea con «Borrador de un plan nuevo» en el mapa de
              temporada del atleta; la temporada del equipo los lista a
              todos y abre el de cada uno. */}
          <Button render={<Link href={RUTA_TEMPORADA_DEL_EQUIPO} />}>
            Ir a la temporada
          </Button>
        </div>
      </div>
    );
  }

  return null;
}
