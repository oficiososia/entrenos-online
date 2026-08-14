import * as React from "react";

import { requireUser } from "@/lib/auth";
import { fetchPieceName } from "@/lib/library/piece-queries";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

/**
 * Migaja de pan del segmento `[sessionId]` — resuelta AQUÍ, en el layout.
 *
 * Mismo patrón (y mismo porqué) que
 * `app/(app)/library/blocks/[blockId]/layout.tsx`: un layout corre en servidor
 * ANTES que la page, así que la migaja sobrevive a que la page haga
 * `notFound()` o falle. Sin esto, la cabecera enseñaría el uuid crudo — o el
 * "—" del fallback `OPAQUE_ID` de `components/layout/breadcrumbs.tsx`.
 *
 * SELECT mínimo (`name`), no la lectura de detalle: esa ya la paga la page.
 */
export default async function PieceIdLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ sessionId: string }>;
}) {
  await requireUser();
  const { sessionId } = await params;

  const name = await fetchPieceName(sessionId);

  return (
    <>
      {name ? (
        <SetBreadcrumbLabel
          label={name}
          href={`/library/piezas/${sessionId}`}
        />
      ) : null}
      {children}
    </>
  );
}
