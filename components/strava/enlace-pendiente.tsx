"use client";

import * as React from "react";
import { useLinkStatus } from "next/link";

/**
 * El texto de un enlace que late mientras la página que abre se está pintando.
 * Sin esto, al tocar un periodo largo («todo») en el iPad no pasa nada visible
 * hasta que llega la curva, y el dedo vuelve a tocar. Va DENTRO del `<Link>`
 * (lo usa `selector-periodo-curva.tsx`).
 */
export function TextoDeEnlacePendiente({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return <span className={pending ? "animate-pulse" : undefined}>{children}</span>;
}
