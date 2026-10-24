"use client";

import * as React from "react";

import { Card, CardContent } from "@/components/ui/card";
import { TestAthletesToggle } from "@/components/athletes/test-athletes-toggle";
import type { AthleteRosterRow } from "@/lib/athletes/roster-queries";
import { AthleteRosterTable } from "./athlete-roster-table";
import { RiskRibbon, type RiskCondition } from "./risk-ribbon";

interface RosterSectionClientProps {
  rows: AthleteRosterRow[];
  /** Current value of the `?testAthletes=1` toggle (server-parsed, F1 review-interactiva-entrenador.md). */
  includeTest: boolean;
  /** How many of the coach's athletes are flagged `is_test` — gates whether the toggle renders at all. */
  testAthleteCount: number;
  /**
   * Mensajes del atleta SIN LEER, por id de atleta (F0 de
   * docs/specs/comunicacion-coach-atleta/spec.md). Mapa aparte y no un campo de
   * `AthleteRosterRow`: es aditivo sobre `fetchCoachRoster` y, con la migración
   * sin aplicar, llega vacío y todo se pinta como antes.
   */
  unreadByAthlete?: Record<string, number>;
}

/** Default estable: un `{}` literal en la firma cambiaría de referencia en cada
 *  render y tiraría las memoizaciones de los hijos. */
const EMPTY_UNREAD: Record<string, number> = {};

/**
 * Client wrapper around RiskRibbon + AthleteRosterTable.
 *
 * RosterSection (the parent, a Server Component) has no client state to
 * share between its two children, so the risk chips ("N atletas con fatiga
 * elevada", "sin sync Strava", "con sesiones perdidas") called `onFilter?.()`
 * as a silent no-op and never actually filtered the roster table below.
 * This wrapper owns the shared `condition` state instead.
 *
 * El interruptor "Mostrar atletas de prueba" es el componente compartido
 * `TestAthletesToggle` (`components/athletes/test-athletes-toggle.tsx`), el
 * mismo que usan /athletes y /periodization: empuja `?testAthletes=1` para que
 * el server component vuelva a consultar con `includeTest` — el filtrado ocurre
 * en `fetchCoachRoster`/`countCoachAthletes`, no en cliente.
 */
export function RosterSectionClient({
  rows,
  includeTest,
  testAthleteCount,
  unreadByAthlete = EMPTY_UNREAD,
}: RosterSectionClientProps) {
  const [condition, setCondition] = React.useState<RiskCondition | null>(null);

  function handleFilter(next: RiskCondition) {
    // Toggle behavior: clicking the already-active chip clears the filter.
    setCondition((prev) => (prev === next ? null : next));
  }

  return (
    <>
      {rows.length > 0 && (
        <RiskRibbon
          rows={rows}
          onFilter={handleFilter}
          unreadByAthlete={unreadByAthlete}
        />
      )}
      <Card>
        <CardContent className="py-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Mis atletas
            </h2>
            <TestAthletesToggle
              id="roster-show-test-athletes"
              includeTest={includeTest}
              testAthleteCount={testAthleteCount}
            />
          </div>
          <AthleteRosterTable
            rows={rows}
            filterCondition={condition}
            unreadByAthlete={unreadByAthlete}
          />
          {/* PROCEDENCIA DE LAS DOS COLUMNAS DE CARGA. Hasta hoy no la decían, y
              el mismo atleta salía con CTL 7 aquí y 15,8 en su pestaña PMC — sin
              que nada en pantalla dijera por qué. Ahora los dos recálculos EN
              VIVO comparten ventana (`CTL_WARMUP_DAYS`) y dan lo mismo; lo que
              puede diferir es el PMC GUARDADO de la pestaña, que además suma las
              correcciones a mano. Que cada sitio diga qué contesta es la mitad
              del arreglo. */}
          {rows.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              TSB y CTL se recalculan en vivo desde sus actividades (intervals.icu y lo importado de TrainingPeaks).
              El PMC guardado de cada atleta —el que suma las correcciones a
              mano del entrenador— vive en su pestaña «Análisis y carga».
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
