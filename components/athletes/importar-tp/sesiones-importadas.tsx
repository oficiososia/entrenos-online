"use client";

/**
 * LAS SESIONES QUE SE GUARDAN — la barra de progreso mientras se guardan, y por
 * atleta lo que pasó: guardadas · ya estaban · días planificados → corpus y sus
 * temporadas · fundidas con Strava o intervals.icu · con TSS y sin TSS (con su
 * porqué).
 *
 * Lo pinta `resultado-de-crear.tsx` debajo del resultado de crear los atletas.
 * Presentación pura: el estado lo lleva `importar-tp.tsx` con
 * `guardarEnOrden` (lib/importacion-tp/guardar-en-orden.ts).
 *
 * Si una llamada falla, dice CUÁL (atleta y trozo) y por qué, que lo ya
 * guardado queda en la importación (se puede deshacer) y ofrece «Reintentar
 * donde se quedó»: reintentar no duplica, porque el servidor reconoce lo que ya
 * guardó por su huella.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { Parada, Progreso, ResultadoDeAtleta } from "@/lib/importacion-tp/guardar-en-orden";
import { Cartel, Etiqueta } from "./bloques";
import { planificadasAlCorpus, plural } from "./formato";

export interface EstadoDeSesiones {
  fase: "trabajando" | "terminado" | "parado";
  progreso: Progreso | null;
  porAtleta: ResultadoDeAtleta[];
  parada: Parada | null;
  /** Cosas que no se pudieron hacer y no son un fallo del servidor (p. ej. un fichero sin atleta al que asignar). */
  avisos: string[];
}

/** Sesiones nuevas que hay guardadas tras esta importación (para el título y el botón de deshacer). */
export function sesionesGuardadas(e: EstadoDeSesiones | null): number {
  return e ? e.porAtleta.reduce((n, a) => n + a.guardadas, 0) : 0;
}

/** Días planificados nuevos en el corpus tras esta importación. */
export function planificadasGuardadas(e: EstadoDeSesiones | null): number {
  return e ? e.porAtleta.reduce((n, a) => n + a.planificadas, 0) : 0;
}

/** Temporadas del corpus que han recibido días (sumadas entre atletas). */
export function temporadasTocadas(e: EstadoDeSesiones | null): number {
  return e ? e.porAtleta.reduce((n, a) => n + a.temporadas.length, 0) : 0;
}

export function SesionesImportadas({
  estado,
  onReintentar,
  reintentando,
}: {
  estado: EstadoDeSesiones;
  onReintentar: () => void;
  reintentando: boolean;
}) {
  const total = sesionesGuardadas(estado);
  const yaEstaban = estado.porAtleta.reduce((n, a) => n + a.yaEstaban, 0);
  const planificadas = planificadasGuardadas(estado);
  const temporadas = temporadasTocadas(estado);

  return (
    <div className="flex flex-col gap-3" data-testid="sesiones-importadas" data-fase={estado.fase}>
      {estado.fase === "trabajando" && estado.progreso ? <Barra p={estado.progreso} /> : null}

      {estado.parada ? (
        <Cartel tono="error" titulo="Se ha parado a medias" role="alert" testId="error-de-sesiones">
          <p>{estado.parada.mensaje}</p>
          <p className="mt-1">
            Lo que ya se guardó queda en la importación y puedes deshacerla. Reintentar no duplica nada: lo que ya esté
            guardado cuenta como «ya estaba».
          </p>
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

      {estado.avisos.length > 0 ? (
        <Cartel tono="aviso" titulo="Esto no se ha guardado" role="status" testId="avisos-de-sesiones">
          <ul className="mt-1 list-disc pl-5">
            {estado.avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Cartel>
      ) : null}

      {estado.fase === "terminado" && estado.porAtleta.length > 0 ? (
        <p className="text-sm" data-testid="total-de-sesiones">
          <strong className="font-medium">{plural(total, "sesión guardada", "sesiones guardadas")}</strong>
          {yaEstaban > 0 ? <span className="text-muted-foreground"> · {plural(yaEstaban, "ya estaba", "ya estaban")} y no se tocó</span> : null}
          {planificadas > 0 ? (
            <>
              {" · "}
              <strong className="font-medium" data-testid="total-planificadas">
                {planificadasAlCorpus(planificadas, temporadas)}
              </strong>
            </>
          ) : null}
          .
        </p>
      ) : null}

      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border text-sm" data-testid="sesiones-por-atleta">
        {estado.porAtleta.map((a, i) => (
          <li key={a.atletaId} className="flex flex-col gap-1 px-3 py-2" data-testid="sesiones-de-atleta">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">{a.nombre}</span>
              {a.completo ? (
                <Etiqueta tono="ok">Completo</Etiqueta>
              ) : estado.fase === "trabajando" ? (
                // Por la posición del progreso, no por sus cifras: «ya estaban» llega contado antes de llamar.
                <Etiqueta tono="neutro">{estado.progreso?.atleta === i + 1 ? "En curso" : "Pendiente"}</Etiqueta>
              ) : (
                <Etiqueta tono="aviso">Incompleto</Etiqueta>
              )}
            </div>
            <p className="text-muted-foreground">
              {plural(a.guardadas, "guardada", "guardadas")} · {plural(a.yaEstaban, "ya estaba", "ya estaban")}
              {a.planificadas > 0 ? ` · ${planificadasAlCorpus(a.planificadas, a.temporadas.length)}` : ""}
              {a.planificadasYaEstaban > 0
                ? ` · ${plural(a.planificadasYaEstaban, "día planificado ya estaba", "días planificados ya estaban")}`
                : ""}
              {a.descartadas > 0 ? ` · ${plural(a.descartadas, "fila descartada", "filas descartadas")}` : ""}
            </p>
            {a.carga ? (
              <div className="text-muted-foreground" data-testid="carga-del-atleta">
                <p>
                  {plural(a.carga.fundidas, "fundida", "fundidas")} con Strava o intervals.icu (no cuentan dos veces) ·{" "}
                  {plural(a.carga.solas, "entra sola", "entran solas")}
                  {a.carga.solas > 0
                    ? `: ${a.carga.conTss.toLocaleString("es-ES")} con TSS y ${(a.carga.solas - a.carga.conTss).toLocaleString("es-ES")} sin TSS`
                    : ""}
                  .
                </p>
                {a.carga.sinTss.length > 0 ? (
                  <ul className="list-disc pl-5">
                    {a.carga.sinTss.map((m) => (
                      <li key={m.motivo}>
                        {m.motivo}: {plural(m.n, "sesión", "sesiones")}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
            {a.errorDeCarga ? (
              <p className="text-amber-700 dark:text-amber-300" role="status" data-testid="error-de-carga">
                {a.errorDeCarga}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Barra({ p }: { p: Progreso }) {
  const pct = p.sesionesTotal > 0 ? Math.round((p.sesionesHechas / p.sesionesTotal) * 100) : 0;
  return (
    <div className="flex flex-col gap-1.5" data-testid="progreso-de-sesiones">
      <div
        role="progressbar"
        aria-label="Sesiones guardadas"
        aria-valuemin={0}
        aria-valuemax={p.sesionesTotal}
        aria-valuenow={p.sesionesHechas}
        className="h-3 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
      </div>
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        <span>
          Guardando a <strong className="font-medium text-foreground">{p.nombre}</strong> (atleta {p.atleta} de {p.atletas}, trozo{" "}
          {p.llamada} de {p.llamadas}) · {p.sesionesHechas.toLocaleString("es-ES")} de {p.sesionesTotal.toLocaleString("es-ES")} filas
          · {pct} %
        </span>
      </p>
    </div>
  );
}
