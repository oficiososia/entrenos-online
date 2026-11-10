import * as React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { fetchPeriodizationsByCoach } from "@/lib/periodization/queries";
import { fetchCompareTable } from "@/lib/periodization/fetch-compare";
import { fetchTestAthleteIds } from "@/lib/athletes/roster-queries";
import { hideTestAthletes } from "@/lib/athletes/test-visibility";
import { leerIncluirAtletasDePrueba } from "@/lib/athletes/test-visibility-server";
import { PeriodizationCompareTable } from "@/components/periodization/periodization-compare-table";
import { PeriodizationComparePicker } from "@/components/periodization/periodization-compare-picker";
import { TestAthletesToggle } from "@/components/athletes/test-athletes-toggle";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import { esVisible } from "@/lib/ajustes/funciones-en-reserva";
import { RUTA_TEMPORADA_DEL_EQUIPO } from "@/lib/periodization/ruta-del-plan";

/**
 * `/periodization/comparar?ids=a,b,c`: vista de varianza multi-atleta
 * (Fase 7, cierre: `diseno.md` §4.4). Fila = atleta, columnas = metricas de
 * enfasis clave, color diverging por desviacion, tooltip con rationale.
 *
 * Sin `ids` en la query: muestra un picker con todas las periodizaciones del
 * coach para que elija cuales comparar (checkbox + submit por GET, sin JS
 * de formulario complejo: coherente con el resto de la app).
 *
 * Es una función EN RESERVA desde el 15-oct-2026 («Comparar atletas», Ajustes
 * › En reserva): se llega por «Más» en la temporada de un atleta, con su plan
 * ya elegido. Apagada, esta ruta lleva a la temporada del equipo. Es lo único
 * que sigue pintando algo bajo `/periodization`.
 */

interface ComparePageProps {
  searchParams: Promise<{ ids?: string; testAthletes?: string }>;
}

export default async function PeriodizationComparePage({
  searchParams,
}: ComparePageProps) {
  const user = await requireCoachPage();
  if (!esVisible(await leerFuncionesEnReserva(), "comparar_atletas")) redirect(RUTA_TEMPORADA_DEL_EQUIPO);
  const raw = await searchParams;
  const ids = (raw.ids ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const includeTest = await leerIncluirAtletasDePrueba(raw);
  const supabase = await createClient();

  const [planes, testAthleteIds] = await Promise.all([
    fetchPeriodizationsByCoach(),
    fetchTestAthleteIds(supabase, user.id),
  ]);
  const allPeriodizations = planes.rows;

  // Los planes de la batería no ensucian el picker, pero un plan YA elegido en
  // `?ids=` se sigue viendo (si no, desaparecería de la comparación abierta).
  const pickable = includeTest
    ? allPeriodizations
    : hideTestAthletes(
        allPeriodizations,
        (p) => p.athlete.id,
        testAthleteIds,
        (p) => ids.includes(p.id),
      );

  const compareData = ids.length > 0 ? await fetchCompareTable(ids) : null;

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      <div>
        <Button
          variant="ghost"
          size="sm"
          render={<Link href={RUTA_TEMPORADA_DEL_EQUIPO} />}
          className="-ml-2 min-h-11"
        >
          <ArrowLeft aria-hidden="true" />
          Temporada del equipo
        </Button>
      </div>

      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Comparar atletas
        </h1>
      </div>

      <TestAthletesToggle
        id="comparar-show-test"
        includeTest={includeTest}
        testAthleteCount={testAthleteIds.size}
      />

      <PeriodizationComparePicker
        periodizations={pickable.map((p) => ({
          id: p.id,
          name: p.name,
          athleteName: `${p.athlete.first_name} ${p.athlete.last_name}`,
        }))}
        selectedIds={ids}
      />

      {compareData ? (
        <PeriodizationCompareTable data={compareData} />
      ) : pickable.length === 0 ? (
        // Sin NADA que elegir, la pista del estado lleno («selecciona 2 y pulsa
        // Comparar») se contradecía con el «No hay periodizaciones todavía» que
        // pinta el picker justo encima, y mandaba a pulsar un botón que en esta
        // pantalla no existe: solo aparece cuando hay filas que marcar.
        <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Sin planes
        </div>
      ) : (
        <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Elige 2 o más planes
        </div>
      )}
    </div>
  );
}
