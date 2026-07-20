"use client";

import { usePathname } from "next/navigation";

import { useSetBreadcrumbLabel } from "@/components/layout/breadcrumb-label-provider";

interface SetBreadcrumbLabelProps {
  /** Nombre humano a mostrar (nombre del plan, del atleta, del bloque…). */
  label?: string | null;
  /**
   * `href` cuya migaja se sobrescribe. Por defecto la página actual
   * (`usePathname()`) — pásalo explícitamente para relabelizar una migaja
   * ANCESTRA desde una ruta anidada (p.ej. desde
   * `/athletes/[id]/analysis` para que el `[id]` intermedio muestre el
   * nombre del atleta en vez del uuid).
   */
  href?: string;
}

/**
 * Componente sin render (`return null`) que una page (Server Component)
 * incrusta para darle a `Breadcrumbs` un nombre legible en vez del segmento
 * crudo de la URL. Ver `breadcrumb-label-provider.tsx` para el porqué del
 * contexto.
 *
 * Uso típico, al final del JSX de la page:
 * ```tsx
 * <SetBreadcrumbLabel label={periodization.name} />
 * ```
 */
export function SetBreadcrumbLabel({ label, href }: SetBreadcrumbLabelProps) {
  const pathname = usePathname();
  useSetBreadcrumbLabel(href ?? pathname, label);
  return null;
}
