import * as React from "react";

import { requireUser } from "@/lib/auth";
import { fetchKnowledgeDocumentTitle } from "@/lib/knowledge/queries";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

interface KnowledgeIdLayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

/**
 * Migaja de pan del segmento `[id]` — resuelta AQUÍ, en el layout (Server
 * Component), no en cada page hija (`page.tsx`, `edit/page.tsx`).
 *
 * Mismo patrón que `app/(app)/periodization/[id]/layout.tsx` (la plantilla
 * oficial — léela primero): antes el título del documento solo llegaba a
 * `Breadcrumbs` vía `<SetBreadcrumbLabel>` incrustado al final del JSX de
 * cada page. Eso falla estructuralmente: si la page hace `notFound()`, o
 * falla, o el cliente aún no ha hidratado, el registro nunca ocurre y la
 * migaja cae al fallback de `labelFor()` — el uuid crudo en la cabecera. Un
 * layout cubre TODA la subruta (`/knowledge/[id]`, `/edit`, y cualquier ruta
 * hija futura) y se resuelve en el servidor antes que la page, así que
 * sobrevive a que esta última falle.
 *
 * Usa `fetchKnowledgeDocumentTitle` (SELECT de `title`), no el fetch completo
 * de chunks/markdown que hacen ambas pages vía `getDocumentMarkdownAction`.
 *
 * Si el documento no existe, no se registra ninguna etiqueta: la migaja cae
 * al fallback `OPAQUE_ID` de `components/layout/breadcrumbs.tsx` ("—"). (El
 * guard de rol coach/admin sigue viviendo en las pages — este layout no lo
 * duplica, igual que el de referencia tampoco duplica autorización de
 * negocio más allá de `requireUser()`.)
 */
export default async function KnowledgeIdLayout({
  children,
  params,
}: KnowledgeIdLayoutProps) {
  await requireUser();
  const { id } = await params;
  const doc = await fetchKnowledgeDocumentTitle(id);

  return (
    <>
      {doc ? (
        <SetBreadcrumbLabel label={doc.title} href={`/knowledge/${id}`} />
      ) : null}
      {children}
    </>
  );
}
