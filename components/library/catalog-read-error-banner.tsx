"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * catalog-read-error-banner.tsx — aviso cuando la lectura de la hoja del
 * catálogo (`getCatalogSheet`, lib/library/queries.ts) falló por un motivo
 * REAL (57014, conexión…), distinto de "columna `progression_semantics`
 * ausente" (que sigue degradando en silencio, sin aviso — eso no es un
 * fallo).
 *
 * MISMO PATRÓN que `PeriodizationDataIssuesBanner`
 * (components/periodization/periodization-data-issues-banner.tsx):
 * deliberadamente no reinventado. Sin ese aviso, una hoja/celda vacía por un
 * timeout es indistinguible de "esta disciplina/celda no tiene contenido
 * todavía" — ver audit/errores-tragados-como-vacio (engram, proyecto
 * entrenos-online).
 */
export function CatalogReadErrorBanner({
  titulo,
  queFallo,
}: {
  /** Encabezado. Por defecto, el de la hoja del catálogo. */
  titulo?: string;
  /**
   * QUÉ lecturas fallaron, una por línea. Sin esto el aviso dice que algo
   * falló pero no qué parte de la pantalla está mintiendo, que es
   * precisamente el dato que hace falta para no leer un hueco como un vacío.
   */
  queFallo?: readonly string[];
} = {}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  return (
    <div className="mb-4 w-full rounded-xl border border-red-300/60 bg-red-50 p-3 dark:border-red-700/50 dark:bg-red-950/30">
      <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-red-800 dark:text-red-300">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        {titulo ?? "No se pudo leer el catálogo"}
      </div>
      <p className="text-[13px] leading-snug text-red-800/90 dark:text-red-200/90">
        Ha fallado la lectura (suele ser un timeout transitorio por carga
        alta). Si lo ves vacío, <strong>no significa que no tenga
        contenido</strong> — no se pudo confirmar. No lo interpretes como
        &ldquo;sin bloques&rdquo; hasta reintentar.
      </p>
      {queFallo && queFallo.length > 0 ? (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[12px] leading-snug text-red-800/90 dark:text-red-200/90">
          {queFallo.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => startTransition(() => router.refresh())}
          disabled={isPending}
        >
          {isPending ? "Reintentando…" : "Reintentar"}
        </Button>
      </div>
    </div>
  );
}
