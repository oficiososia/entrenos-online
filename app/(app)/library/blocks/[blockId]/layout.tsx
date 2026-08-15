import * as React from "react";

import { requireUser } from "@/lib/auth";
import { fetchBlockDisplayName } from "@/lib/library/queries";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

interface BlockIdLayoutProps {
  children: React.ReactNode;
  params: Promise<{ blockId: string }>;
}

/**
 * Migaja de pan del segmento `[blockId]` — resuelta AQUÍ, en el layout
 * (Server Component), no en la page.
 *
 * Mismo patrón que `app/(app)/periodization/[id]/layout.tsx` (la plantilla
 * oficial — léela primero): antes el nombre del bloque solo llegaba a
 * `Breadcrumbs` vía `<SetBreadcrumbLabel>` incrustado al final del JSX de la
 * page. Eso falla estructuralmente: si la page hace `notFound()`, o falla, o
 * el cliente aún no ha hidratado, el registro nunca ocurre y la migaja cae al
 * fallback de `labelFor()` — el id numérico crudo en la cabecera. Un layout
 * corre en el servidor antes que la page, así que sobrevive a que esta
 * última falle.
 *
 * Usa `fetchBlockDisplayName` (SELECT de `notes`), no la query de detalle
 * completa de la page — esa trae workouts + escalera + tags + calentamiento/
 * vuelta a la calma, y ya la paga la page que los necesita.
 *
 * `blockId` llega como string de la URL; si no es un entero positivo válido
 * no se consulta nada (la page es quien decide llamar `notFound()` para ese
 * caso — el layout solo no registra etiqueta).
 *
 * Si el bloque no existe o no es visible para este coach (RLS: propio o
 * canónico), no se registra ninguna etiqueta: la migaja cae al fallback
 * `OPAQUE_ID` de `components/layout/breadcrumbs.tsx` ("—").
 */
export default async function BlockIdLayout({
  children,
  params,
}: BlockIdLayoutProps) {
  await requireUser();
  const { blockId: blockIdRaw } = await params;
  const blockId = Number.parseInt(blockIdRaw, 10);

  const block =
    Number.isFinite(blockId) && blockId > 0
      ? await fetchBlockDisplayName(blockId)
      : null;

  return (
    <>
      {block ? (
        <SetBreadcrumbLabel
          label={block.displayName}
          href={`/library/blocks/${blockIdRaw}`}
        />
      ) : null}
      {children}
    </>
  );
}
