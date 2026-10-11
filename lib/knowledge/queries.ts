/**
 * Lectura mínima del título de un documento de conocimiento (`fetchKnowledgeDocumentTitle`, cacheada por petición)
 * para la migaja de pan, sin traer chunks ni markdown.
 * Lo llama app/(app)/knowledge/[id]/layout.tsx.
 */
import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Título de un documento de la base de conocimiento (un SELECT de una sola
 * columna) — para la migaja de pan del segmento `[id]` desde
 * `app/(app)/knowledge/[id]/layout.tsx` (y su hija `/edit`) SIN pagar el
 * fetch completo de chunks/markdown que hacen ambas pages
 * (`getDocumentMarkdownAction`). Mismo patrón que `fetchPeriodizationName`
 * en `lib/periodization/queries.ts`.
 *
 * Sin guard de rol (coach/admin) a propósito: ese gate es de la UI de gestión
 * (las pages redirigen a `/knowledge` si el perfil no es coach/admin), no de
 * la visibilidad del dato — igual de profundo que `requireUser()` en el
 * layout de referencia (`app/(app)/periodization/[id]/layout.tsx`), que
 * tampoco duplica autorización de negocio.
 *
 * Si el documento no existe, devuelve `null` — el layout no registra ninguna
 * etiqueta y la migaja cae al fallback `OPAQUE_ID` de
 * `components/layout/breadcrumbs.tsx`.
 */
export const fetchKnowledgeDocumentTitle = cache(
  async function fetchKnowledgeDocumentTitle(
    id: string,
  ): Promise<{ id: string; title: string } | null> {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("knowledge_documents")
      .select("id, title")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      console.error("[fetchKnowledgeDocumentTitle]", error);
      return null;
    }
    return data;
  },
);
