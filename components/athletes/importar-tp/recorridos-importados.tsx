"use client";

/**
 * LOS RECORRIDOS QUE SE GUARDAN — la traza resumida de cada fichero de bici o
 * carrera al aire libre (`lib/importacion-tp/trazas-core.ts`), después del
 * detalle: mientras se guardan (por llamadas) y, al acabar, cuántos entraron,
 * cuántos ya estaban, cuántos no casaban con la hora guardada de su sesión y
 * cuántos pasos por segmentos han salido de ellos.
 *
 * Lo pinta `resultado-de-crear.tsx` (en su hueco `ademas`), debajo de la
 * potencia. Presentación pura: el estado lo lleva `importar-tp.tsx`. Es un
 * paso accesorio: si una llamada falla, se dice de quién y la importación
 * sigue siendo buena (volver a soltar el ZIP guarda los que falten).
 */

import * as React from "react";
import { Loader2 } from "lucide-react";

import type { CuentaDeTrazas } from "@/lib/importacion-tp/entrenos";
import { Cartel } from "./bloques";
import { plural } from "./formato";

export interface EstadoDeRecorridos {
  fase: "trabajando" | "terminado";
  /** Llamadas hechas y por hacer (todas las de todos los atletas). */
  hechas: number;
  total: number;
  cuenta: CuentaDeTrazas;
  /** La base aún no puede guardarlos (falta la migración 20261119120000): no se ha escrito ninguno. */
  sinColumna: boolean;
  /** «Atleta: motivo» de cada atleta cuyo guardado falló. */
  fallos: string[];
}

/** Recorridos que esta importación ha guardado. */
export const recorridosGuardados = (e: EstadoDeRecorridos | null): number => e?.cuenta.guardadas ?? 0;

export function RecorridosImportados({ estado }: { estado: EstadoDeRecorridos }) {
  const c = estado.cuenta;
  return (
    <div className="flex flex-col gap-2" data-testid="recorridos-importados" data-fase={estado.fase}>
      {estado.fase === "trabajando" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Guardando los recorridos · {estado.hechas.toLocaleString("es-ES")} de {estado.total.toLocaleString("es-ES")} · {plural(c.guardadas, "guardado", "guardados")}
        </p>
      ) : estado.sinColumna ? (
        <Cartel tono="aviso" titulo="Los recorridos no se han guardado" role="status" testId="recorridos-sin-migracion">
          Falta aplicar en la base la migración 23 (el sello de la importación en los recorridos). Lo demás está importado; al aplicarla, vuelve a soltar los ZIP.
        </Cartel>
      ) : (
        <p className="text-sm" data-testid="total-de-recorridos">
          <strong className="font-medium">{plural(c.guardadas, "recorrido (GPS) guardado", "recorridos (GPS) guardados")}</strong>
          {c.yaEstaban > 0 ? <span className="text-muted-foreground"> · {plural(c.yaEstaban, "ya estaba", "ya estaban")}</span> : null}
          {c.sinSuHora > 0 ? <span className="text-muted-foreground"> · {c.sinSuHora.toLocaleString("es-ES")} sin la hora de su fichero en la sesión</span> : null}
          {c.pasos > 0 ? <span> · {plural(c.pasos, "paso por segmentos", "pasos por segmentos")}</span> : null}.
        </p>
      )}
      {estado.fallos.length > 0 ? (
        <Cartel tono="aviso" titulo="Faltan recorridos por guardar" role="status" testId="fallos-de-recorridos">
          <ul className="list-disc pl-5">
            {estado.fallos.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </Cartel>
      ) : null}
    </div>
  );
}
