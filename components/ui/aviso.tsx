/**
 * EL AVISO EN LÍNEA (rediseño iPhone, 21-dic-2026): la misma forma que los
 * toasts (`components/ui/sonner.tsx`), pero dentro de la página. Tarjeta
 * blanca con sombra en capas, el icono en un círculo de su tono, título en
 * negrita, una o dos líneas de detalle y, si hace falta, sus acciones.
 *
 *   tono      exito · info · atencion · error (tokens `--tono-*` de
 *             globals.css, AA en claro y en oscuro).
 *   titulo    la frase corta («No se pudo leer tus atletas»).
 *   children  el detalle (texto, listas).
 *   acciones  botones a la derecha (o debajo, si no caben).
 *   rol       `alert` para errores que acaban de pasar; `status` para el resto.
 *
 * Es solo aspecto: cada banner sigue poniendo sus textos y sus acciones.
 */
import * as React from "react";
import { CheckIcon, InfoIcon, TriangleAlertIcon, XIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export type TonoDeAviso = "exito" | "info" | "atencion" | "error";

const ICONO: Record<TonoDeAviso, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  exito: CheckIcon,
  info: InfoIcon,
  atencion: TriangleAlertIcon,
  error: XIcon,
};

const TINTA: Record<TonoDeAviso, string> = {
  exito: "text-[var(--tono-exito)] bg-[var(--tono-exito-tinte)]",
  info: "text-[var(--tono-info)] bg-[var(--tono-info-tinte)]",
  atencion: "text-[var(--tono-atencion)] bg-[var(--tono-atencion-tinte)]",
  error: "text-[var(--tono-error)] bg-[var(--tono-error-tinte)]",
};

/** El filete de color a la izquierda: dice el tono de un vistazo en una lista. */
const FILETE: Record<TonoDeAviso, string> = {
  exito: "before:bg-[var(--tono-exito)]",
  info: "before:bg-[var(--tono-info)]",
  atencion: "before:bg-[var(--tono-atencion)]",
  error: "before:bg-[var(--tono-error)]",
};

export function Aviso({
  tono = "info",
  titulo,
  children,
  acciones,
  rol,
  icono,
  compacto = false,
  className,
  ...resto
}: {
  tono?: TonoDeAviso;
  titulo: React.ReactNode;
  children?: React.ReactNode;
  acciones?: React.ReactNode;
  rol?: "alert" | "status";
  /** Otro icono (lucide) en lugar del del tono. */
  icono?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  /** Menos relleno e icono de 28 px (avisos dentro de una tarjeta). */
  compacto?: boolean;
  className?: string;
} & Omit<React.ComponentProps<"div">, "title" | "role">) {
  const Icono = icono ?? ICONO[tono];
  return (
    <div
      role={rol}
      data-tono={tono}
      className={cn(
        "relative flex w-full items-start gap-3 overflow-hidden rounded-[18px] bg-card text-card-foreground shadow-tarjeta",
        "before:absolute before:inset-y-0 before:left-0 before:w-1",
        FILETE[tono],
        compacto ? "px-3.5 py-3" : "px-4 py-3.5",
        className,
      )}
      {...resto}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full",
          compacto ? "size-7" : "size-8",
          TINTA[tono],
        )}
      >
        <Icono className={compacto ? "size-4" : "size-[18px]"} strokeWidth={2.25} />
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
        <div className={cn("flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5", compacto ? "pt-0.5" : "pt-1")}>
          <p className="m-0 text-[15px] leading-snug font-semibold text-pretty break-words text-foreground">{titulo}</p>
          {children ? <div className="text-[13px] leading-snug break-words text-muted-foreground">{children}</div> : null}
        </div>
        {acciones ? <div className="flex shrink-0 flex-wrap items-center gap-2">{acciones}</div> : null}
      </div>
    </div>
  );
}
