import * as React from "react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PeriodizationListTable } from "@/components/periodization/periodization-list-table";
import { NewPeriodizationLauncher } from "@/components/periodization/new-periodization-launcher";
import { PlanTemplateSection } from "@/components/periodization/plan-template-section";
import { TestAthletesToggle } from "@/components/athletes/test-athletes-toggle";
import { EmptyPeriodizations } from "@/components/empty-states/empty-periodizations";
import { ReadErrorBanner } from "@/components/errores/read-error-banner";
import {
  fetchCoachAthletes,
  fetchPeriodizationsByCoach,
  fetchTrainingPhases,
} from "@/lib/periodization/queries";
import { fetchCoachAGoalEvents } from "@/lib/periodization/goal-events-queries";
import { buildPlanListGroups } from "@/lib/periodization/plan-list-rows";
import { todayIso } from "@/lib/periodization/utils";
import { fetchTestAthleteIds } from "@/lib/athletes/roster-queries";
import {
  hideTestAthletes,
  parseIncludeTestAthletes,
  type TestVisibilitySearchParams,
} from "@/lib/athletes/test-visibility";
import { fetchMethodologies } from "@/lib/methodologies/queries";
import { listMyPlanTemplates } from "./template-actions";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import { esVisible } from "@/lib/ajustes/funciones-en-reserva";

interface PeriodizationIndexPageProps {
  searchParams: Promise<TestVisibilitySearchParams>;
}

export default async function PeriodizationIndexPage({
  searchParams,
}: PeriodizationIndexPageProps) {
  const user = await requireUser();
  const raw = await searchParams;
  // Mismo criterio que el dashboard: los planes de los atletas de la batería
  // (`athletes.is_test`) están ocultos salvo `?testAthletes=1`. Sin esto, las
  // 14 periodizaciones sintéticas entierran el plan real del entrenador.
  const includeTest = parseIncludeTestAthletes(raw);
  const supabase = await createClient();
  // Las plantillas son una función EN RESERVA (Ajustes › En reserva): con ella
  // oculta ni se leen, y la sección y «Desde plantilla» no se pintan.
  const mostrarPlantillas = esVisible(await leerFuncionesEnReserva(), "plantillas");

  // Las carreras A van en la MISMA tanda (RLS ya las acota al entrenador), así
  // que la columna "Evento A" no cuesta ni un round-trip extra ni abre un N+1:
  // una consulta plana para todos los planes, y el emparejamiento
  // plan↔carrera se resuelve en memoria (`buildPlanListGroups`).
  const [
    planes,
    atletas,
    methodologies,
    trainingPhases,
    testAthleteIds,
    eventosA,
    // L1 plantillas: null = tabla sin desplegar (42P01) o función en reserva
    // oculta → la sección y la vía "Desde plantilla" desaparecen enteras
    // (fail-soft), la página no rompe.
    planTemplates,
  ] = await Promise.all([
    fetchPeriodizationsByCoach(),
    fetchCoachAthletes(),
    fetchMethodologies(),
    fetchTrainingPhases(),
    fetchTestAthleteIds(supabase, user.id),
    fetchCoachAGoalEvents(supabase),
    mostrarPlantillas ? listMyPlanTemplates() : Promise.resolve(null),
  ]);

  const allRows = planes.rows;
  const allAthletes = atletas.rows;
  const aEvents = eventosA.events;

  /* UN SOLO AVISO, CON LA LISTA DENTRO. Cuando la base de datos se cae fallan
     las tres lecturas a la vez; tres avisos apilados no informan de nada y
     encima queman el aviso para la próxima —ya pasó con el de fiabilidad de
     niveles, que hubo que retirar—. Así que se juntan aquí y `ReadErrorBanner`
     las pinta como líneas de uno solo.

     Las otras cuatro lecturas de la tanda se quedan fuera A PROPÓSITO:
     `fetchMethodologies` y `fetchTrainingPhases` son catálogos de referencia
     (9 y 6 filas) que solo rellenan desplegables del lanzador, `planTemplates`
     ya distingue "sin desplegar" de "vacía" por su cuenta, y
     `fetchTestAthleteIds` degrada a «ninguno de prueba» (para avisar de su
     fallo está `fetchTestAthleteIdsResult`, que usa la tabla del equipo). Avisar de las siete sería justo el ruido
     que este aviso necesita no tener. */
  const lecturasCaidas = [
    planes.readError ? "Tus periodizaciones" : null,
    eventosA.readError ? "Las carreras objetivo (columna «Evento A»)" : null,
    atletas.readError ? "Tus atletas (el selector de «Nueva periodización»)" : null,
  ].filter((x): x is string => x !== null);

  // El filtro se aplica aquí (no en `fetchPeriodizationsByCoach`) porque esa
  // query es compartida y no debe conocer la política de visibilidad.
  const rows = includeTest
    ? allRows
    : hideTestAthletes(allRows, (r) => r.athlete.id, testAthleteIds);

  const groups = buildPlanListGroups(rows, aEvents, todayIso());

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Periodizaciones
          </h1>
          {/* Los contadores cuentan lo que se VE (rows/groups ya filtrados).
              Con la lectura caída no se cuenta NADA: un «0 periodizaciones»
              es un número inventado, y un número inventado se cree más que
              una lista vacía. */}
          <p className="text-sm text-muted-foreground">
            {planes.readError ? (
              <span className="text-red-700 dark:text-red-300">
                No se pudo contar tus periodizaciones
              </span>
            ) : (
              <>
                <span className="font-mono tabular-nums text-foreground">
                  {rows.length.toLocaleString("es-ES")}
                </span>{" "}
                periodizaciones · {groups.length} atletas con plan
              </>
            )}
          </p>
          <TestAthletesToggle
            id="periodization-show-test"
            includeTest={includeTest}
            testAthleteCount={testAthleteIds.size}
            className="mt-1 flex items-center gap-2"
          />
        </div>
        <NewPeriodizationLauncher
          athletes={allAthletes}
          testAthleteIds={includeTest ? [] : Array.from(testAthleteIds)}
          methodologies={methodologies}
          trainingPhases={trainingPhases}
          templatesCount={planTemplates?.length ?? 0}
          comparableCount={rows.length}
        />
      </div>

      {lecturasCaidas.length > 0 ? (
        <ReadErrorBanner
          titulo="No se pudo leer esta pantalla entera"
          queNoConcluir={
            <>
              Si la ves vacía o incompleta,{" "}
              <strong>no significa que no tengas planes</strong> — no se pudo
              confirmar. No crees un plan nuevo ni des por perdido el que
              esperabas hasta reintentar.
            </>
          }
          queFallo={lecturasCaidas}
        />
      ) : null}

      {/* El estado vacío SOLO cuando el vacío está confirmado. Ésta era la
          avería: con la lectura caída, esta misma rama pintaba «Sin
          periodizaciones activas — crea la primera» a un entrenador con 26
          planes vivos. */}
      {rows.length === 0 ? (
        planes.readError ? null : (
          <EmptyPeriodizations createHref="/periodization/nueva" />
        )
      ) : (
        <PeriodizationListTable groups={groups} />
      )}

      {/* Plantillas del coach (L1). Solo si las tablas ya existen — con la
          migración sin aplicar, `planTemplates` es null y no hay sección. */}
      {planTemplates !== null ? (
        <PlanTemplateSection
          templates={planTemplates}
          athletes={allAthletes}
          testAthleteIds={includeTest ? [] : Array.from(testAthleteIds)}
          aEvents={aEvents}
          trainingPhases={trainingPhases}
          methodologies={methodologies}
        />
      ) : null}
    </div>
  );
}
