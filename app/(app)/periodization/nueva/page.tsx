import * as React from "react";

import { requireUser } from "@/lib/auth";
import { ConversationalPeriodizationSurface } from "@/components/periodization/conversational-periodization";
import {
  fetchCoachAthletes,
  fetchTrainingPhases,
} from "@/lib/periodization/queries";
import { fetchMethodologies } from "@/lib/methodologies/queries";

/**
 * Alta conversacional de periodización a PANTALLA COMPLETA (ruta, no modal).
 *
 * Server component: obtiene los mismos datos que la index de periodización
 * (athletes, methodologies, trainingPhases) y monta la superficie
 * conversacional inline. trainingPhases alimenta la propuesta determinista de
 * mesociclos (la misma que el diálogo clásico).
 *
 * Si llega `?athlete=<id>` (p. ej. desde el perfil del atleta), se bloquea el
 * atleta en el lienzo via `defaultAthleteId`.
 */
export default async function NewConversationalPeriodizationPage({
  searchParams,
}: {
  searchParams: Promise<{ athlete?: string | string[] }>;
}) {
  await requireUser();

  const [{ athlete }, atletas, methodologies, trainingPhases] =
    await Promise.all([
      searchParams,
      fetchCoachAthletes(),
      fetchMethodologies(),
      fetchTrainingPhases(),
    ]);
  const athletes = atletas.rows;

  const defaultAthleteId = Array.isArray(athlete) ? athlete[0] : athlete;

  return (
    <ConversationalPeriodizationSurface
      athletes={athletes}
      methodologies={methodologies}
      trainingPhases={trainingPhases}
      defaultAthleteId={defaultAthleteId || undefined}
    />
  );
}
