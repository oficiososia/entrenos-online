/**
 * La chapa de una etiqueta de peldaño (Tuyo · De la máquina · En uso ·
 * Bloqueado · Nuevo · No cabe · Este). Las palabras salen de
 * `lib/library/etiquetas-del-peldano.ts`; aquí solo el tono de cada una.
 *
 * La pintan las tarjetas del bloque (`rejilla-derivada.tsx`) y la bajada a
 * otros niveles de la ventana (`ventana-entreno/bajar-a-otros-niveles.tsx`).
 */

import { cn } from "@/lib/utils";
import { TEXTO_DE_ETIQUETA, type EtiquetaDelPeldano } from "@/lib/library/etiquetas-del-peldano";

const TONO: Readonly<Record<EtiquetaDelPeldano, string>> = {
  tuyo: "bg-foreground text-background",
  maquina: "border border-dashed border-muted-foreground text-muted-foreground",
  en_uso: "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300",
  bloqueado: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300",
  nuevo: "bg-sky-100 text-sky-900 dark:bg-sky-500/15 dark:text-sky-300",
  no_cabe: "bg-muted text-muted-foreground",
  este: "border text-foreground",
};

export function EtiquetaDePeldano({ tipo, className }: { tipo: EtiquetaDelPeldano; className?: string }) {
  return (
    <span
      data-etiqueta={tipo}
      className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] leading-4", TONO[tipo], className)}
    >
      {TEXTO_DE_ETIQUETA[tipo]}
    </span>
  );
}
