import * as React from "react";

import { requireUser } from "@/lib/auth";
import { fetchAthleteName } from "@/lib/athletes/queries";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

interface AthleteIdLayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

/**
 * Migaja de pan del segmento `[id]` — resuelta AQUÍ, en el layout (Server
 * Component), no en cada page hija (`page.tsx`, `analysis/page.tsx`).
 *
 * Mismo patrón que `app/(app)/periodization/[id]/layout.tsx` (la plantilla
 * oficial — léela primero): antes el nombre del atleta solo llegaba a
 * `Breadcrumbs` vía `<SetBreadcrumbLabel>` incrustado al final del JSX de
 * cada page. Eso falla estructuralmente: si la page hace `notFound()`, o
 * falla, o el cliente aún no ha hidratado, el registro nunca ocurre y la
 * migaja cae al fallback de `labelFor()` — el uuid crudo en la cabecera. Un
 * layout cubre TODA la subruta (`/athletes/[id]`, `/analysis`, y cualquier
 * ruta hija futura) y se resuelve en el servidor antes que la page, así que
 * sobrevive a que esta última falle.
 *
 * Usa `fetchAthleteName` (SELECT de first_name/last_name), no
 * `fetchAthleteById` — esa trae niveles, umbrales, ficha deportiva (lesiones,
 * material, experiencia) y fisiología enteros, y ya la paga la page que los
 * necesita; duplicarla aquí sería una query cara solo para un breadcrumb.
 *
 * Si el atleta no existe o no es visible para este coach (RLS), no se
 * registra ninguna etiqueta: la migaja cae al fallback `OPAQUE_ID` de
 * `components/layout/breadcrumbs.tsx` ("—"), que sigue siendo la red de
 * seguridad para ese caso.
 */
export default async function AthleteIdLayout({
  children,
  params,
}: AthleteIdLayoutProps) {
  await requireUser();
  const { id } = await params;
  const athlete = await fetchAthleteName(id);

  return (
    <>
      {athlete ? (
        <SetBreadcrumbLabel
          label={`${athlete.first_name} ${athlete.last_name}`.trim()}
          href={`/athletes/${id}`}
        />
      ) : null}
      {children}
    </>
  );
}
