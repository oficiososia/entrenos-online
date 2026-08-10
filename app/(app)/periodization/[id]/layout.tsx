import * as React from "react";

import { requireUser } from "@/lib/auth";
import { fetchPeriodizationName } from "@/lib/periodization/queries";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

interface PeriodizationIdLayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

/**
 * Migaja de pan del segmento `[id]` — resuelta AQUÍ, en el layout (Server
 * Component), no en cada page hija.
 *
 * Antes, el nombre del plan solo llegaba a `Breadcrumbs` vía
 * `<SetBreadcrumbLabel>` incrustado al final del JSX de cada page. Eso falla
 * estructuralmente: si la page hace `notFound()`, o falla, o el cliente aún
 * no ha hidratado, el registro nunca ocurre y la migaja cae al fallback de
 * `labelFor()` — el uuid crudo del plan en la cabecera (P1 Review 2.0). Un
 * layout cubre TODA la subruta (`/periodization/[id]`, `/objetivos`, y
 * cualquier ruta hija futura) y se resuelve en el servidor antes que la page,
 * así que sobrevive a que esta última falle.
 *
 * Usa `fetchPeriodizationName` (SELECT de una sola columna), no
 * `fetchPeriodizationById` — esa trae mesociclos/microciclos/asignaciones
 * enteros y ya la paga la page que los necesita; duplicarla aquí sería una
 * query cara solo para un breadcrumb.
 *
 * Si el plan no existe o no es visible para este coach (RLS), no se registra
 * ninguna etiqueta: la migaja cae al fallback `OPAQUE_ID` de
 * `components/layout/breadcrumbs.tsx` ("—"), que sigue siendo la red de
 * seguridad para ese caso.
 */
export default async function PeriodizationIdLayout({
  children,
  params,
}: PeriodizationIdLayoutProps) {
  await requireUser();
  const { id } = await params;
  const periodization = await fetchPeriodizationName(id);

  return (
    <>
      {periodization ? (
        <SetBreadcrumbLabel
          label={periodization.name}
          href={`/periodization/${id}`}
        />
      ) : null}
      {children}
    </>
  );
}
