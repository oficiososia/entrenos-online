"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

import { ROUTE_LABELS, esTramoSinPantalla } from "@/components/layout/nav-items";
import { useBreadcrumbLabelOverrides } from "@/components/layout/breadcrumb-label-provider";
import { OBJECTIVE_LABELS, type ObjectiveCode } from "@/lib/library/types";
import { disciplineLabel } from "@/lib/format";

// Un uuid v4 o un id opaco largo: nunca es una etiqueta legible.
const OPAQUE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function labelFor(segment: string): string {
  if (ROUTE_LABELS[segment]) return ROUTE_LABELS[segment];
  // Un `[id]` sin `SetBreadcrumbLabel` registrado (la page aún no ha hidratado,
  // o directamente no lo registra) caía aquí y el `.replace(/-/g, " ")` pintaba
  // el uuid con espacios: «b57717bc f094 4d43 a835 5ddb5f1811e0» en la cabecera
  // del plan. Eso rompe la promesa de más abajo. Mejor un guion que un uuid.
  if (OPAQUE_ID.test(segment)) return "—";
  // Decode dynamic segments and fall back to a humanised version.
  let humanised: string;
  try {
    humanised = decodeURIComponent(segment).replace(/-/g, " ");
  } catch {
    return segment;
  }
  // `/library/celda/[disc]/[zone]/[obj]` mete códigos internos en la ruta:
  // sin esto la migaja pintaba «natacion > Z4 > desarrollo_progresion».
  // Se reusan las tablas que ya existen (no se duplican aquí).
  const objetivo = OBJECTIVE_LABELS[segment as ObjectiveCode];
  if (objetivo) return objetivo;
  // `disciplineLabel` devuelve el código tal cual si no lo conoce: si cambia,
  // era una disciplina de verdad.
  const disciplina = disciplineLabel(segment);
  if (disciplina !== segment) return disciplina;
  return humanised;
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
    return {
      href,
      label: overrides[href] ?? labelFor(segment),
      isLast: idx === segments.length - 1,
      // Este `href` se fabricaba a ciegas troceando la URL, SIN comprobar que
      // la ruta existiera: «Celda», «Natación», «Z1», «Bloques», «Piezas»,
      // «Admin» y «Sesiones» eran enlaces a «Página no encontrada». Un tramo
      // que no es pantalla se pinta como texto (ver `TRAMOS_SIN_PANTALLA`).
      esEnlace: !esTramoSinPantalla(href),
    };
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
            ) : !crumb.esEnlace ? (
              // Tramo sin pantalla: sitúa, pero no se puede abrir. Sin
              // `aria-current` — no es la página actual, solo contexto.
              <span className="truncate">{crumb.label}</span>
            ) : (
              // `-my-1 py-1` sube el área de pulsación de 20px a 28px (el
              // mínimo de WCAG 2.5.8 es 24px) sin mover nada de sitio: el
              // margen negativo le devuelve al flujo el alto de caja original.
              <Link
                href={crumb.href}
                className="-my-1 truncate py-1 transition-colors hover:text-foreground"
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
