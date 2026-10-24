"use client";

/**
 * LA POTENCIA QUE SE GUARDA — de los ficheros de entreno (.FIT), después de las
 * sesiones: mientras se guarda, y por atleta cuánta potencia entró, cuánta ya
 * estaba y cuántos ficheros no casaron con ninguna sesión.
 *
 * Lo pinta `resultado-de-crear.tsx` (en su hueco `ademas`), debajo de las
 * sesiones. Presentación pura: el estado lo lleva `importar-tp.tsx` con
 * `guardarEntrenosEnOrden` (`lib/importacion-tp/entrenos.ts`). Si una llamada
 * falla, dice cuál y ofrece «Reintentar donde se quedó» (no duplica).
 */

import * as React from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { EntrenosDeAtletaGuardados, ParadaDeEntrenos } from "@/lib/importacion-tp/entrenos";
import { Cartel } from "./bloques";
import type { ActualizadasPorAtleta } from "@/lib/importacion-tp/resumen-por-atleta";
import { plural } from "./formato";

export interface EstadoDePotencia {
  fase: "trabajando" | "terminado" | "parado";
  porAtleta: EntrenosDeAtletaGuardados[];
  parada: ParadaDeEntrenos | null;
}

/**
 * La columna «Actualizadas» del resultado por atleta (`resumen-por-atleta.ts`):
 * las sesiones que ya estaban y a las que sus .FIT les completaron algo; «pendiente»
 * mientras ese atleta se guarda. `null` si la importación no lleva .FIT.
 */
export function actualizadasDeLaPotencia(e: EstadoDePotencia | null): ActualizadasPorAtleta | null {
  if (!e) return null;
  return new Map(e.porAtleta.map((a) => [a.atletaId, a.completo || e.fase !== "trabajando" ? a.completadas : "pendiente"] as const));
}

/** Sesiones a las que esta importación ha guardado potencia, o a las que ha completado la que ya tenían. */
export function potenciasGuardadas(e: EstadoDePotencia | null): number {
  return e ? e.porAtleta.reduce((n, a) => n + a.guardadas + a.completadas, 0) : 0;
}

export function PotenciaImportada({
  estado,
  onReintentar,
  reintentando,
}: {
  estado: EstadoDePotencia;
  onReintentar: () => void;
  reintentando: boolean;
}) {
  const suma = (k: "guardadas" | "completadas" | "yaEstaban" | "sinCasar") => estado.porAtleta.reduce((n, a) => n + a[k], 0);
  return (
    <div className="flex flex-col gap-2" data-testid="potencia-importada" data-fase={estado.fase}>
      {estado.fase === "trabajando" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Guardando la potencia de los ficheros de entreno…
        </p>
      ) : null}

      {estado.parada ? (
        <Cartel tono="error" titulo="La potencia se ha parado a medias" role="alert" testId="error-de-potencia">
          <p>{estado.parada.mensaje}</p>
          <Button
            type="button"
            variant="outline"
            className="mt-2 min-h-11 px-4 text-sm"
            disabled={reintentando}
            onClick={onReintentar}
          >
            Reintentar donde se quedó
          </Button>
        </Cartel>
      ) : null}

      {estado.fase === "terminado" ? (
        <p className="text-sm" data-testid="total-de-potencia">
          <strong className="font-medium">Potencia guardada de {plural(suma("guardadas"), "sesión", "sesiones")}</strong>
          {suma("completadas") > 0 ? (
            <span> · {plural(suma("completadas"), "sesión completada", "sesiones completadas")}</span>
          ) : null}
          {suma("yaEstaban") > 0 ? <span className="text-muted-foreground"> · {plural(suma("yaEstaban"), "ya estaba", "ya estaban")}</span> : null}
          {suma("sinCasar") > 0 ? (
            <span className="text-muted-foreground"> · {plural(suma("sinCasar"), "fichero sin sesión", "ficheros sin sesión")}</span>
          ) : null}
          .
        </p>
      ) : null}

      {estado.porAtleta.length > 1 ? (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border text-sm" data-testid="potencia-por-atleta">
          {estado.porAtleta.map((a) => (
            <li key={a.atletaId} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2">
              <span className="font-medium">{a.nombre}</span>
              <span className="text-muted-foreground" data-testid="potencia-de-atleta">
                {a.completo || estado.fase !== "trabajando" ? (
                  <>
                    {plural(a.guardadas, "nueva", "nuevas")} · {plural(a.completadas, "completada", "completadas")} ·{" "}
                    {plural(a.yaEstaban, "ya estaba", "ya estaban")} · {plural(a.sinCasar, "sin sesión", "sin sesión")}
                  </>
                ) : (
                  // Las cifras de un atleta llegan al terminar su última llamada: antes serían un «0» que engaña.
                  "guardando…"
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
