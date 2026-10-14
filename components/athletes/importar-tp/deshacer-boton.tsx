"use client";

/**
 * «DESHACER» una importación — el botón con su confirmación en línea (no un
 * diálogo: en el iPad un diálogo largo pierde el sitio) y, cuando termina, lo
 * que se borró y lo que NO se borró con su porqué.
 *
 * Lo usan el resultado de aplicar (en la misma pantalla) y «Importaciones
 * anteriores». Llama a `deshacerImportacionAction`, que devuelve
 * `conservados`: los atletas o grupos que se quedan porque ya tienen algo del
 * entrenador (cuenta, notas, plan…). Se enseñan todos: borrar de menos es un
 * disgusto pequeño; borrar de más, no.
 */

import * as React from "react";
import { Loader2, Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ResultadoDeshacer } from "@/lib/importacion-tp/deshacer-core";
import { deshacerImportacionAction } from "@/app/(app)/athletes/importar/importar-actions";
import { Cartel } from "./bloques";
import { plural } from "./formato";

type Fase = "reposo" | "confirmando" | "trabajando" | "hecho";

export function DeshacerBoton({ importacionId, etiqueta = "Deshacer esta importación" }: { importacionId: string; etiqueta?: string }) {
  const [fase, setFase] = React.useState<Fase>("reposo");
  const [resultado, setResultado] = React.useState<ResultadoDeshacer | null>(null);

  async function deshacer() {
    setFase("trabajando");
    try {
      const r = await deshacerImportacionAction(importacionId);
      setResultado(r);
    } catch (err) {
      setResultado({
        ok: false,
        error: `No he podido contactar con el servidor (${err instanceof Error ? err.message : String(err)}). Recarga la página y mira en «Importaciones anteriores» si se deshizo.`,
      });
    }
    setFase("hecho");
  }

  if (fase === "hecho" && resultado?.ok) {
    return (
      <div className="flex flex-col gap-2" data-testid="deshecho" role="status">
        <p className="text-sm font-medium">
          Deshecho: {plural(resultado.atletasBorrados, "atleta borrado", "atletas borrados")} y{" "}
          {plural(resultado.gruposBorrados, "grupo borrado", "grupos borrados")}. Los grupos de quien se movió han
          vuelto a como estaban.
        </p>
        {resultado.conservados.length > 0 ? (
          <Cartel tono="aviso" titulo="Esto NO se ha borrado, y por qué" testId="conservados">
            <ul className="mt-1 flex flex-col gap-1">
              {resultado.conservados.map((c) => (
                <li key={`${c.tipo}-${c.id}`}>
                  <span className="font-medium text-foreground">
                    {c.tipo === "atleta" ? "Atleta" : "Grupo"} {c.nombre}
                  </span>
                  : {c.motivo}.
                </li>
              ))}
            </ul>
          </Cartel>
        ) : (
          <p className="text-sm text-muted-foreground">No se ha quedado nada: todo lo que creó la importación se ha ido.</p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {fase === "hecho" && resultado && !resultado.ok ? (
        <Cartel tono="error" titulo="No se ha podido deshacer" role="alert">
          {resultado.error}
        </Cartel>
      ) : null}

      {fase === "confirmando" || fase === "trabajando" ? (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm" data-testid="confirmar-deshacer">
          <p>
            Se borrarán los atletas y los grupos que creó esta importación, siempre que sigan como los dejó: sin
            cuenta, sin foto ni notas tuyas, sin plan ni datos. Lo que tenga algo tuyo se queda, y te diré por qué.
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
            setResultado(null);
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
