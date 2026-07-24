"use client";

/**
 * Launcher del alta de periodización.
 *
 * Punto de entrada por defecto de la página de periodización: el botón
 * "Nueva periodización" NAVEGA a la ruta a pantalla completa
 * `/periodization/nueva` (superficie conversacional: voz + copiloto + lienzo
 * vivo). Debajo, un enlace discreto "Prefiero el formulario" abre el diálogo
 * clásico (NewPeriodizationDialog), que sigue existiendo intacto para los otros
 * puntos de entrada (perfil de atleta, command palette).
 *
 * Ver docs/specs/alta-conversacional-periodizacion/spec.md §9 (convivencia, no
 * sustitución).
 */

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { NewPeriodizationDialog } from "@/components/periodization/new-periodization-dialog";
import type { MethodologyListItem } from "@/lib/methodologies/queries";

interface AthleteLite {
  id: string;
  first_name: string;
  last_name: string;
}

interface TrainingPhaseLite {
  id: number | string;
  code: string;
  name: string;
}

interface NewPeriodizationLauncherProps {
  athletes: AthleteLite[];
  /** Atletas `is_test` a ocultar del selector. Vacío = mostrarlos todos. */
  testAthleteIds?: string[];
  methodologies?: MethodologyListItem[];
  trainingPhases?: TrainingPhaseLite[];
  /** Si viene, el atleta se bloquea a este id en ambas superficies. */
  defaultAthleteId?: string;
}

export function NewPeriodizationLauncher({
  athletes,
  testAthleteIds = [],
  methodologies = [],
  trainingPhases = [],
  defaultAthleteId,
}: NewPeriodizationLauncherProps) {
  // El botón primario navega a la superficie conversacional a pantalla
  // completa. Si hay atleta preseleccionado, lo pasamos por query param para
  // bloquearlo en el lienzo.
  const href = defaultAthleteId
    ? `/periodization/nueva?athlete=${encodeURIComponent(defaultAthleteId)}`
    : "/periodization/nueva";

  // El escape hatch de la superficie conversacional ("Prefiero el formulario")
  // navega a /periodization?form=1; en ese caso abrimos el diálogo clásico.
  const searchParams = useSearchParams();
  const autoOpenForm = searchParams.get("form") === "1";

  return (
    <div className="flex flex-col items-end gap-1">
      <Button render={<Link href={href} />}>
        <Plus aria-hidden="true" />
        Nueva periodización
      </Button>

      {/* Escape hatch discreto hacia el formulario clásico. El diálogo se
          controla por su propio trigger interno. */}
      <NewPeriodizationDialog
        athletes={athletes}
        testAthleteIds={testAthleteIds}
        methodologies={methodologies}
        trainingPhases={trainingPhases}
        defaultAthleteId={defaultAthleteId}
        triggerLabel="Prefiero el formulario"
        triggerVariant="outline"
        triggerSize="sm"
        autoOpen={autoOpenForm}
      />
    </div>
  );
}
