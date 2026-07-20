"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

import { ROUTE_LABELS } from "@/components/layout/nav-items";
import { useBreadcrumbLabelOverrides } from "@/components/layout/breadcrumb-label-provider";

function labelFor(segment: string): string {
  if (ROUTE_LABELS[segment]) return ROUTE_LABELS[segment];
  // Decode dynamic segments and fall back to a humanised version.
  try {
    return decodeURIComponent(segment).replace(/-/g, " ");
  } catch {
    return segment;
  }
}

export function Breadcrumbs() {
  const pathname = usePathname();
  const overrides = useBreadcrumbLabelOverrides();
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length === 0) return null;

  const crumbs = segments.map((segment, idx) => {
    const href = "/" + segments.slice(0, idx + 1).join("/");
    // Un `[id]` dinámico (uuid, id numérico…) se sustituye por el nombre
    // legible que la page haya registrado vía `SetBreadcrumbLabel`, si lo hay
    // — nunca se le muestra al coach un uuid crudo en la cabecera.
    return { href, label: overrides[href] ?? labelFor(segment), isLast: idx === segments.length - 1 };
  });

  return (
    // `min-w-0` deja que este `nav` se encoja dentro del flex del header en
    // vez de forzar su ancho de contenido (que desbordaría en móvil).
    <nav aria-label="Breadcrumbs" className="min-w-0">
      {/* `min-w-0` también aquí: aunque `ol` no es un flex-item (su padre
          `nav` es block), lo dejamos constreñido por si algún día deja de
          serlo — el `<li>` de abajo es el que de verdad lo necesitaba. */}
      <ol className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
        {crumbs.map((crumb, idx) => (
          <li key={crumb.href} className="flex min-w-0 items-center gap-1">
            {idx > 0 ? (
              <ChevronRight
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground/60"
              />
            ) : null}
            {crumb.isLast ? (
              <span
                aria-current="page"
                className="truncate font-medium text-foreground"
              >
                {crumb.label}
              </span>
            ) : (
              <Link
                href={crumb.href}
                className="truncate transition-colors hover:text-foreground"
              >
                {crumb.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
