import * as React from "react";
import Link from "next/link";
import { Sparkles, CalendarPlus } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RUTA_TEMPORADA_DEL_EQUIPO } from "@/lib/periodization/ruta-del-plan";

interface OnboardingBannerProps {
  athletesCount: number;
  periodizationsCount: number;
}

/**
 * Subtle onboarding banner shown on the dashboard while the coach is still
 * getting set up. Renders nothing once they have at least one athlete and one
 * periodization.
 */
export function OnboardingBanner({
  athletesCount,
  periodizationsCount,
}: OnboardingBannerProps) {
  if (athletesCount === 0) {
    return (
      <Card className="border-l-4 border-l-accent">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Sparkles
              className="mt-0.5 size-5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-semibold text-foreground">
                Bienvenido a Entrenos Online
              </p>
              <p className="text-sm text-muted-foreground">
                Empieza creando tu primer atleta, luego planifica su temporada
                y arrastra entrenos de la biblioteca.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <Button render={<Link href="/athletes" />}>Crear atleta</Button>
            <Button variant="outline" render={<Link href="/library" />}>
              Ver biblioteca
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (periodizationsCount === 0) {
    return (
      <Card className="border-l-4 border-l-accent">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <CalendarPlus
              className="mt-0.5 size-5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-semibold text-foreground">
                Ya tienes atletas — el siguiente paso es planificar
              </p>
              <p className="text-sm text-muted-foreground">
                Crea el primer plan en la temporada de un atleta.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            {/* Un plan se crea con «Borrador de un plan nuevo» en el mapa de
                temporada del atleta; la temporada del equipo los lista a
                todos y abre el de cada uno. */}
            <Button render={<Link href={RUTA_TEMPORADA_DEL_EQUIPO} />}>
              Ir a la temporada
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return null;
}
