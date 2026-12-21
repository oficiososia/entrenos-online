"use client";

/**
 * escribir-otro-peldano.tsx — «Escribir otro» del selector de la tabla de
 * peldaños (`TablaDePeldanos`), UNA vez para los dos «Duplicar semana»: el del
 * plan de un atleta (`DuplicateWeekDialog`) y el del plan del grupo
 * (`DuplicarSemanaDelGrupo`).
 *
 * Abre la única puerta de escribir de la biblioteca: la ventana «Meter un
 * entreno», centrada y a dos columnas (`VentanaDeEntreno`, la misma de la
 * rejilla; antes llegaba por el nombre viejo `EscribirEntrenoPanel`), en la
 * celda y el nivel de la escalera de esa casilla (`CasillaAEscribir`,
 * que sale de `EscaleraParaElegir.coordenada`): el nivel del atleta en su plan;
 * en el grupo, el de referencia del hueco (`nivel_ref`, el de su entreno de
 * referencia: su escalera, `escaleraDelHueco`). Se guarda SOLO ahí (el tope de
 * diez y «nivel lleno» los lleva el panel); el peldaño nuevo queda ELEGIDO para
 * esa semana × fila (`elegir`, el de `useEleccionesDePeldano`) y se ofrece
 * llevarlo a los otros nueve niveles con su vista previa
 * (`DiezNivelesDelPeldano`): en el grupo, así cada atleta lo recibe en su
 * nivel al «Aplicar». Nada más se escribe sin pulsar.
 *
 * Quien lo monta pone `panel` dentro de su diálogo, `diezNiveles` donde quiera
 * enseñarlo, y relee su vista previa en `alCambiar` (la biblioteca cambió:
 * peldaño nuevo, deshecho o llevado a otros niveles).
 */

import * as React from "react";

import { VentanaDeEntreno } from "@/components/library/ventana-entreno/ventana-de-entreno";
import type { PeldanoEscritoEnElPanel } from "@/components/library/ventana-entreno/tipos";
import { DiezNivelesDelPeldano } from "./diez-niveles-del-peldano";
import type { CasillaAEscribir } from "./tabla-de-peldanos";

export function useEscribirOtroPeldano({
  elegir,
  alCambiar,
}: {
  /** El de `useEleccionesDePeldano`: el peldaño nuevo queda elegido en su casilla. */
  elegir: (semana: string, origen: string, workoutId: number) => void;
  /** La biblioteca ha cambiado: quien lo monta vuelve a calcular su vista previa. */
  alCambiar: () => void;
}) {
  /** La casilla para la que está escribiendo un peldaño nuevo. */
  const [escribiendo, setEscribiendo] = React.useState<CasillaAEscribir | null>(null);
  /** El peldaño nuevo que se ofrece llevar a los otros niveles. */
  const [paraLosDiez, setParaLosDiez] = React.useState<number | null>(null);

  const limpiar = React.useCallback(() => {
    setEscribiendo(null);
    setParaLosDiez(null);
  }, []);

  function alEscribir(casilla: CasillaAEscribir, escrito: PeldanoEscritoEnElPanel) {
    elegir(casilla.semana, casilla.origen, escrito.workoutId);
    alCambiar();
    setParaLosDiez(escrito.workoutId);
  }

  const panel = escribiendo ? (
    <VentanaDeEntreno
      peticion={{
        coordenada: escribiendo.coordenada,
        onGuardado: alCambiar,
        onEscrito: (escrito) => alEscribir(escribiendo, escrito),
      }}
      onCerrar={() => setEscribiendo(null)}
    />
  ) : null;

  const diezNiveles =
    paraLosDiez != null ? (
      <DiezNivelesDelPeldano
        key={paraLosDiez}
        workoutId={paraLosDiez}
        onCerrar={() => setParaLosDiez(null)}
        onCambio={alCambiar}
      />
    ) : null;

  return {
    /** Para `TablaDePeldanos`: con él, su selector ofrece «Escribir otro». */
    onEscribirOtro: setEscribiendo,
    panel,
    diezNiveles,
    limpiar,
  };
}
