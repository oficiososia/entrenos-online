/**
 * EL RESULTADO DE «DESHACER» — lo que se borró y lo que NO, cada cosa con su porqué.
 *
 * Presentación pura: lo pintan quienes tienen el botón (`resultado-de-crear.tsx`
 * y «Importaciones anteriores») y guardan ELLOS el resultado, no el botón. Así
 * no se pierde cuando el refresco del servidor cambia la fila a «Deshecha» y el
 * botón desaparece (lo que se vio en vivo el 14-oct: la explicación de lo
 * conservado duraba 2-6 s). Se enseña todo lo que se conservó: borrar de menos
 * es un disgusto pequeño; borrar de más, no.
 */

import * as React from "react";

import type { ResultadoDeshacer } from "@/lib/importacion-tp/deshacer-core";
import { Cartel } from "./bloques";
import { plural } from "./formato";

/** El resultado de un deshacer que salió bien (el que se guarda y se pinta). */
export type DeshechoOk = Extract<ResultadoDeshacer, { ok: true }>;

export function ResultadoDeDeshacer({ resultado }: { resultado: DeshechoOk }) {
  return (
    <div className="flex flex-col gap-2" data-testid="deshecho" role="status">
      <p className="text-sm font-medium">
        Deshecho: {plural(resultado.sesionesBorradas, "sesión borrada", "sesiones borradas")},{" "}
        {resultado.potenciasBorradas > 0 ? (
          <span data-testid="potencias-borradas">
            la potencia de {plural(resultado.potenciasBorradas, "sesión", "sesiones")},{" "}
          </span>
        ) : null}
        {resultado.recorridosBorrados > 0 ? (
          <span data-testid="recorridos-borrados">{plural(resultado.recorridosBorrados, "recorrido (GPS)", "recorridos (GPS)")}, </span>
        ) : null}
        <span data-testid="planificadas-borradas">
          {plural(resultado.planificadasBorradas, "día planificado borrado", "días planificados borrados")}
        </span>
        {resultado.temporadasBorradas > 0
          ? ` (${plural(resultado.temporadasBorradas, "temporada", "temporadas")} del corpus)`
          : ""}
        {resultado.competicionesBorradas > 0 ? (
          <span data-testid="competiciones-borradas">
            , {plural(resultado.competicionesBorradas, "competición borrada", "competiciones borradas")}
          </span>
        ) : null}
        , {plural(resultado.atletasBorrados, "atleta borrado", "atletas borrados")} y{" "}
        {plural(resultado.gruposBorrados, "grupo borrado", "grupos borrados")}. Los grupos de quien se movió han
        vuelto a como estaban.
      </p>
      {resultado.conservados.length > 0 ? (
        <Cartel tono="aviso" titulo="Esto NO se ha borrado, y por qué" testId="conservados">
          <ul className="mt-1 flex flex-col gap-1">
            {resultado.conservados.map((c) => (
              <li key={`${c.tipo}-${c.id}`}>
                <span className="font-medium text-foreground">
                  {c.tipo === "atleta" ? "Atleta" : c.tipo === "carrera" ? "Carrera" : "Grupo"} {c.nombre}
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
