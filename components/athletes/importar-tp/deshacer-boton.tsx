"use client";

/**
 * «DESHACER» una importación — el botón con su confirmación en línea (no un
 * diálogo: en el iPad un diálogo largo pierde el sitio).
 *
 * Lo usan el resultado de aplicar (en la misma pantalla) y «Importaciones
 * anteriores». Llama a `deshacerImportacionAction`, que devuelve `conservados`:
 * los atletas o grupos que se quedan porque ya tienen algo del entrenador
 * (cuenta, notas, plan…).
 *
 * NO guarda ni pinta el resultado que sale bien: se lo entrega a quien lo
 * monta (`onDeshecho`), que lo guarda y lo pinta con `ResultadoDeDeshacer`.
 * Razón: tras deshacer, el servidor refresca la pantalla, la fila pasa a
 * «Deshecha» y este botón se desmonta; si el resultado viviera aquí, la
 * explicación de lo conservado se iría con él a los pocos segundos. Un fallo
 * (no se pudo deshacer) sí se queda aquí, porque el botón sigue ahí para
 * reintentar.
 */

import * as React from "react";
import { Loader2, Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { deshacerImportacionAction } from "@/app/(app)/athletes/importar/importar-actions";
import { Cartel } from "./bloques";
import type { DeshechoOk } from "./resultado-de-deshacer";

type Fase = "reposo" | "confirmando" | "trabajando";

export function DeshacerBoton({
  importacionId,
  onDeshecho,
  etiqueta = "Deshacer esta importación",
}: {
  importacionId: string;
  /** Recibe el resultado de un deshacer que salió bien; quien lo monta lo guarda y lo pinta. */
  onDeshecho: (resultado: DeshechoOk) => void;
  etiqueta?: string;
}) {
  const [fase, setFase] = React.useState<Fase>("reposo");
  const [fallo, setFallo] = React.useState<string | null>(null);

  async function deshacer() {
    setFase("trabajando");
    setFallo(null);
    try {
      const r = await deshacerImportacionAction(importacionId);
      if (r.ok) {
        onDeshecho(r);
        return;
      }
      setFallo(r.error);
    } catch (err) {
      setFallo(
        `No he podido contactar con el servidor (${err instanceof Error ? err.message : String(err)}). Recarga la página y mira en «Importaciones anteriores» si se deshizo.`,
      );
    }
    setFase("reposo");
  }

  return (
    <div className="flex flex-col gap-2">
      {fallo ? (
        <Cartel tono="error" titulo="No se ha podido deshacer" role="alert">
          {fallo}
        </Cartel>
      ) : null}

      {fase === "confirmando" || fase === "trabajando" ? (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm" data-testid="confirmar-deshacer">
          <p>
            Se borrarán las sesiones de TrainingPeaks que guardó esta importación (también las de atletas que ya tenías)
            y los atletas y grupos que creó, siempre que sigan como los dejó: sin cuenta, sin foto ni notas tuyas, sin
            plan ni datos. Lo que tenga algo tuyo se queda, y te diré por qué.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="destructive"
              className="min-h-11 px-4 text-sm"
              disabled={fase === "trabajando"}
              onClick={deshacer}
            >
              {fase === "trabajando" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Undo2 aria-hidden="true" />}
              {fase === "trabajando" ? "Deshaciendo…" : "Sí, deshacer"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 px-4 text-sm"
              disabled={fase === "trabajando"}
              onClick={() => setFase("reposo")}
            >
              No, dejarlo
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-fit px-4 text-sm"
          onClick={() => {
            setFallo(null);
            setFase("confirmando");
          }}
        >
          <Undo2 aria-hidden="true" />
          {etiqueta}
        </Button>
      )}
    </div>
  );
}
