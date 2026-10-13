"use client";

/**
 * LO QUE LE VA A LLEGAR AL ATLETA, ANTES DE QUE LE LLEGUE.
 *
 * ── EL AGUJERO QUE TAPA ─────────────────────────────────────────────────────
 * Las dos cadenas que se copian a TrainingPeaks —los BLOQUES (lo medible) y la
 * DESCRIPCIÓN (la prosa)— ya existían separadas desde `workoutToTrainingPeaks`,
 * pero **solo se podían copiar, nunca ver**: el botón se las llevaba al
 * portapapeles y él las descubría pegadas en TrainingPeaks. Lo mismo con el
 * texto compuesto de la sesión, que `ExportSection` calculaba y entregaba al
 * botón sin pintarlo. O sea que hasta hoy la única forma de saber qué sale era
 * sacarlo.
 *
 * Esta pieza no compone nada ni deriva nada: recibe las cadenas ya hechas y
 * las ENSEÑA, cada una con su nombre. Los rótulos son A PROPÓSITO los mismos
 * que los de los botones («Bloques», «Descripción»): así se ve de un vistazo
 * cuál se lleva cada botón, que es media pregunta de las que él hacía.
 *
 * ── LO QUE SE QUITÓ, Y POR QUÉ (2026-08-28) ─────────────────────────────────
 * Aquí vivía una tercera caja, en ámbar, que avisaba de que el corte entre
 * «serie» y «contexto» olía mal (`contexto-sospechoso.ts`). Se ha ido con el
 * módulo entero, y no por ruido: **ese corte ya no se hace para el fichero**.
 * Desde que la descripción es SU NOTACIÓN ENTERA (encargo: «la notación tal
 * cual»), el «subiendo puerto» viaja escrito por él, dentro de su propio texto,
 * y no hay nada que cortar sobre lo que avisar. Un aviso sobre una decisión que
 * ya no se toma no es una salvaguarda: es una caja que hay que aprender a
 * ignorar.
 *
 * Cerrado por defecto (`<details>`): la ficha ya es densa y esto es para
 * cuando él quiere mirar, no un cartel permanente.
 */

import * as React from "react";

import { cn } from "@/lib/utils";

interface VistaPreviaEnvioProps {
  /**
   * Lo MEDIBLE ya formateado (los laps). `""` = el entreno no tiene y se dice.
   * `null`/ausente = por esta vía no hay bloques que enseñar y no se pinta el
   * hueco: es el caso de la SESIÓN compuesta, cuya parte medible viaja en el
   * `.zwo` (un fichero, no un texto) y cuyo único texto es el compuesto.
   */
  bloques?: string | null;
  /** La PROSA ya saneada. `""` si el entreno no tiene. */
  descripcion: string;
  /** Rótulo de la parte de prosa, cuando no es «Descripción» a secas. */
  tituloDescripcion?: string;
  /** Qué es esa prosa, dicho para él. */
  ayudaDescripcion?: string;
  /** Rótulo del desplegable. Cambia según lo que se esté mirando. */
  resumen?: string;
  className?: string;
}

export function VistaPreviaEnvio({
  bloques,
  descripcion,
  tituloDescripcion = "Descripción",
  ayudaDescripcion = "Tu prosa: técnica, material y cómo se hace. Es lo que lee tu atleta.",
  resumen = "Mira lo que se copia",
  className,
}: VistaPreviaEnvioProps) {
  const hayBloques = (bloques ?? "").trim().length > 0;
  const hayDescripcion = descripcion.trim().length > 0;

  // Sin ninguna de las dos no hay nada que enseñar, y un desplegable vacío es
  // peor que ninguno: promete algo dentro.
  if (!hayBloques && !hayDescripcion) return null;

  return (
    <details className={cn("group rounded-md border border-border", className)}>
      <summary className="cursor-pointer select-none px-3 py-2 text-xs pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center text-muted-foreground hover:text-foreground">
        {resumen}
      </summary>
      <div className="flex flex-col gap-3 border-t border-border px-3 py-3">
        {bloques != null ? (
          <Parte
            titulo="Bloques"
            ayuda="Lo medible: series, zonas y descansos. Es lo que se ejecuta."
            texto={bloques}
            vacio="Este entreno no tiene bloques que copiar."
          />
        ) : null}
        <Parte
          titulo={tituloDescripcion}
          ayuda={ayudaDescripcion}
          texto={descripcion}
          vacio="Este entreno no tiene descripción."
        />
      </div>
    </details>
  );
}

/** Una de las dos partes: su nombre, qué es, y el texto tal cual saldrá. */
function Parte({
  titulo,
  ayuda,
  texto,
  vacio,
}: {
  titulo: string;
  ayuda: string;
  texto: string;
  vacio: string;
}) {
  const hay = texto.trim().length > 0;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-foreground">{titulo}</span>
      <span className="text-xs text-muted-foreground">{ayuda}</span>
      {hay ? (
        // `pre` y no `p`: los saltos de línea de los laps SON el formato, y
        // colapsarlos enseñaría algo distinto de lo que se copia — que es
        // justo lo que esta pieza existe para evitar.
        <pre className="mt-0.5 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/50 px-2.5 py-2 font-mono text-xs text-foreground">
          {texto.trim()}
        </pre>
      ) : (
        <span className="mt-0.5 text-xs italic text-muted-foreground">{vacio}</span>
      )}
    </div>
  );
}
