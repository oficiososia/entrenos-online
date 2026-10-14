/**
 * Piezas de presentación que comparten los pasos de la pantalla de importación:
 * la tarjeta de un paso y las etiquetas de estado. Sin estado ni lógica.
 */

import * as React from "react";

import { cn } from "@/lib/utils";

/** Un paso de la página: tarjeta con su número y su título (una región con nombre). */
export function Paso({
  id,
  numero,
  titulo,
  ayuda,
  children,
}: {
  id: string;
  numero: number | null;
  titulo: string;
  ayuda?: React.ReactNode;
  children: React.ReactNode;
}) {
  const tituloId = `${id}-titulo`;
  return (
    <section
      id={id}
      aria-labelledby={tituloId}
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id={tituloId} className="text-lg font-semibold tracking-tight">
          {numero !== null ? <span className="mr-2 font-mono tabular-nums text-muted-foreground">{numero} ·</span> : null}
          {titulo}
        </h2>
        {ayuda ? <div className="text-sm text-muted-foreground">{ayuda}</div> : null}
      </div>
      {children}
    </section>
  );
}

export type Tono = "ok" | "aviso" | "error" | "neutro";

const TONOS: Record<Tono, string> = {
  ok: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  aviso: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  error: "bg-destructive/10 text-destructive",
  neutro: "bg-muted text-muted-foreground",
};

/** Una etiqueta de estado («Nueva», «Ya existe», «Error»…). */
export function Etiqueta({ tono, children, className }: { tono: Tono; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 w-fit shrink-0 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap",
        TONOS[tono],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Un cartel de aviso o error, con su rol para que un lector de pantalla lo anuncie. */
export function Cartel({
  tono,
  titulo,
  children,
  role,
  testId,
}: {
  tono: "aviso" | "error" | "info";
  titulo?: string;
  children?: React.ReactNode;
  role?: "alert" | "status";
  testId?: string;
}) {
  const clases = {
    aviso: "border-amber-500/40 bg-amber-500/5",
    error: "border-destructive/40 bg-destructive/5",
    info: "border-border bg-muted/40",
  }[tono];
  return (
    <div role={role} data-testid={testId} className={cn("rounded-lg border px-4 py-3 text-sm", clases)}>
      {titulo ? <p className={cn("font-medium", tono === "error" && "text-destructive")}>{titulo}</p> : null}
      {children ? <div className={cn("text-muted-foreground", titulo && "mt-1")}>{children}</div> : null}
    </div>
  );
}
