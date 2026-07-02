import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { fetchPeriodizationsByCoach } from "@/lib/periodization/queries";
import { fetchCompareTable } from "@/lib/periodization/fetch-compare";
import { PeriodizationCompareTable } from "@/components/periodization/periodization-compare-table";
import { PeriodizationComparePicker } from "@/components/periodization/periodization-compare-picker";

/**
 * `/periodization/comparar?ids=a,b,c`: vista de varianza multi-atleta
 * (Fase 7, cierre: `diseno.md` §4.4). Fila = atleta, columnas = metricas de
 * enfasis clave, color diverging por desviacion, tooltip con rationale.
 *
 * Sin `ids` en la query: muestra un picker con todas las periodizaciones del
 * coach para que elija cuales comparar (checkbox + submit por GET, sin JS
 * de formulario complejo: coherente con el resto de la app).
 */

interface ComparePageProps {
  searchParams: Promise<{ ids?: string }>;
}

export default async function PeriodizationComparePage({
  searchParams,
}: ComparePageProps) {
  await requireUser();
  const { ids: idsRaw } = await searchParams;
  const ids = (idsRaw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const allPeriodizations = await fetchPeriodizationsByCoach();

  const compareData = ids.length > 0 ? await fetchCompareTable(ids) : null;

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      <div>
        <Button
          variant="ghost"
          size="sm"
          render={<Link href="/periodization" />}
          className="-ml-2"
        >
          <ArrowLeft aria-hidden="true" />
          Volver a periodizaciones
        </Button>
      </div>

      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Comparar atletas
        </h1>
        <p className="text-sm text-muted-foreground">
          Vista de varianza: por qué dos atletas llevan un énfasis distinto,
          lado a lado, con el razonamiento expuesto.
        </p>
      </div>

      <PeriodizationComparePicker
        periodizations={allPeriodizations.map((p) => ({
          id: p.id,
          name: p.name,
          athleteName: `${p.athlete.first_name} ${p.athlete.last_name}`,
        }))}
        selectedIds={ids}
      />

      {compareData ? (
        <PeriodizationCompareTable data={compareData} />
      ) : (
        <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Selecciona 2 o más periodizaciones arriba y pulsa «Comparar».
        </div>
      )}
    </div>
  );
}
