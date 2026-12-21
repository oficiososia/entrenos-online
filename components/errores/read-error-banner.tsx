"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";

/**
 * read-error-banner.tsx — aviso cuando una lectura falló por un motivo REAL
 * (57014, conexión, RLS…) y la pantalla, de no decirlo, se leería como
 * «aquí no hay nada».
 *
 * ── Por qué ya no se llama `CatalogReadErrorBanner` ───────────────────────
 *
 * Nació en agosto para la hoja del catálogo y vivía en `components/library/`,
 * pero el patrón no es de la biblioteca: es de CUALQUIER pantalla cuyo vacío
 * se confunda con un vacío legítimo. Al llevarlo a la lista de
 * periodizaciones (2026-09-22) había que elegir entre importar un
 * «CatalogReadErrorBanner» en una pantalla que no tiene catálogo, o darle el
 * nombre y el sitio que le corresponden. Lo segundo: `components/errores/`
 * espeja `lib/errores.ts` igual que el resto de `components/` espeja `lib/`
 * (docs/ESTRUCTURA.md). Las llamadas de biblioteca se han movido en el mismo
 * paso — no queda ninguna con el nombre viejo.
 *
 * MISMO PATRÓN que `PeriodizationDataIssuesBanner`
 * (components/periodization/periodization-data-issues-banner.tsx):
 * deliberadamente no reinventado. Ver audit/errores-tragados-como-vacio
 * (engram, proyecto entrenos-online).
 *
 * ── UN AVISO POR PANTALLA, NO UNO POR LECTURA ─────────────────────────────
 *
 * `queFallo` existe justo para eso. Una pantalla como `/periodization` hace
 * siete lecturas; cuando la base de datos se cae, fallan las siete. Siete
 * avisos apilados no informan de nada y además queman el aviso: ya pasó con
 * el de fiabilidad de niveles, que hubo que RETIRAR porque él lo leyó como
 * «nueve de mis diez niveles no son de fiar». Así que el llamante junta lo
 * que falló y pinta UNO solo con la lista dentro.
 */
export function ReadErrorBanner({
  titulo,
  queNoConcluir,
  queFallo,
}: {
  /** Encabezado. Por defecto, el de la hoja del catálogo. */
  titulo?: string;
  /**
   * QUÉ NO hay que concluir del hueco, en las palabras de ESA pantalla («no
   * significa que no tengas planes»). Es la frase que hace el trabajo: sin
   * ella el aviso dice que algo falló, pero no desactiva la lectura falsa que
   * el entrenador ya ha hecho al ver la pantalla vacía.
   */
  queNoConcluir?: React.ReactNode;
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
    <Aviso
      tono="error"
      rol="alert"
      className="mb-4"
      titulo={titulo ?? "No se pudo leer el catálogo"}
      acciones={
        <Button
          size="sm"
          variant="outline"
          className="pointer-coarse:min-h-11"
          onClick={() => startTransition(() => router.refresh())}
          disabled={isPending}
        >
          {isPending ? "Reintentando…" : "Reintentar"}
        </Button>
      }
    >
      <p className="m-0">
        Ha fallado la lectura (suele ser un timeout transitorio por carga
        alta).{" "}
        {queNoConcluir ?? (
          <>
            Si lo ves vacío, <strong>no significa que no tenga
            contenido</strong> — no se pudo confirmar. No lo interpretes como
            &ldquo;sin bloques&rdquo; hasta reintentar.
          </>
        )}
      </p>
      {queFallo && queFallo.length > 0 ? (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
          {queFallo.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      ) : null}
    </Aviso>
  );
}
