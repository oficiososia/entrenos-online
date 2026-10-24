"use client";

/**
 * EL RESULTADO DE «IMPORTAR» — lo que se creó y lo que se guardó (o hasta dónde
 * llegó), con «Deshacer» en la misma pantalla.
 *
 * Arriba, lo que hizo `aplicarImportacionAction` (atletas y grupos creados);
 * debajo, las sesiones de TrainingPeaks y los días planificados que se van
 * guardando atleta a atleta (`sesiones-importadas.tsx`: barra de progreso y,
 * por atleta, guardadas, ya estaban, días → corpus con sus temporadas,
 * fundidas y con/sin TSS). Si la creación o el guardado se pararon a
 * medias, enseña el error tal cual y deja deshacer lo ya hecho, que queda
 * apuntado en la importación.
 *
 * El resultado de «Deshacer» lo guarda ESTE componente (no el botón): el botón
 * se sustituye por él y el refresco del servidor no lo deshace.
 */

import * as React from "react";
import Link from "next/link";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { claveDeGrupo, type GrupoExistente } from "@/lib/importacion-tp/alta-en-bloque";
import type { ResultadoAplicar } from "@/lib/importacion-tp/aplicar-core";
import type { ActualizadasPorAtleta } from "@/lib/importacion-tp/resumen-por-atleta";
import { Cartel } from "./bloques";
import { DeshacerBoton } from "./deshacer-boton";
import { planificadasAlCorpus, plural } from "./formato";
import { ResultadoDeDeshacer, type DeshechoOk } from "./resultado-de-deshacer";
import {
  SesionesImportadas,
  planificadasGuardadas,
  sesionesGuardadas,
  temporadasTocadas,
  type EstadoDeSesiones,
} from "./sesiones-importadas";

/** «a, b y c» */
function enumerar(partes: string[]): string {
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;
}

export function ResultadoDeCrear({
  resultado,
  grupos,
  onEmpezarDeNuevo,
  sesiones = null,
  onReintentarSesiones = () => {},
  reintentando = false,
  ademas = null,
  actualizadas = null,
}: {
  resultado: ResultadoAplicar;
  grupos: readonly GrupoExistente[];
  onEmpezarDeNuevo: () => void;
  /** Las sesiones que se guardan tras crear (null = esta importación no lleva ficheros). */
  sesiones?: EstadoDeSesiones | null;
  onReintentarSesiones?: () => void;
  reintentando?: boolean;
  /**
   * Lo que la importación guarda además, debajo de las sesiones (F5: la potencia
   * de los ficheros de entreno, `potencia-importada.tsx`): cuenta para
   * «Deshacer» y, mientras trabaja, el resultado sigue «guardando».
   */
  ademas?: { nodo: React.ReactNode; guardado: number; trabajando: boolean } | null;
  /** La columna «Actualizadas» de la tabla por atleta (`actualizadasDeLaPotencia`). */
  actualizadas?: ActualizadasPorAtleta | null;
}) {
  const [deshecho, setDeshecho] = React.useState<DeshechoOk | null>(null);
  const creados = resultado.atletas;
  const guardadas = sesionesGuardadas(sesiones);
  const planificadas = planificadasGuardadas(sesiones);
  const hayAlgo =
    creados.length > 0 || resultado.gruposCreados.length > 0 || guardadas > 0 || planificadas > 0 || (ademas?.guardado ?? 0) > 0;
  const trabajando = sesiones?.fase === "trabajando" || ademas?.trabajando === true;
  const parado = sesiones?.fase === "parado";
  const hecho = enumerar([
    ...(creados.length > 0 ? [plural(creados.length, "atleta creado", "atletas creados")] : []),
    ...(resultado.gruposCreados.length > 0 ? [plural(resultado.gruposCreados.length, "grupo nuevo", "grupos nuevos")] : []),
    ...(sesiones?.fase === "terminado" && (guardadas > 0 || planificadas === 0)
      ? [plural(guardadas, "sesión guardada", "sesiones guardadas")]
      : []),
    ...(sesiones?.fase === "terminado" && planificadas > 0
      ? [planificadasAlCorpus(planificadas, temporadasTocadas(sesiones))]
      : []),
  ]);

  return (
    <section
      aria-labelledby="resultado-titulo"
      data-testid="resultado-de-crear"
      data-ok={resultado.ok}
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      {resultado.ok && trabajando ? (
        <h2 id="resultado-titulo" className="text-lg font-semibold tracking-tight">
          Guardando las sesiones…
        </h2>
      ) : resultado.ok && parado ? (
        <h2 id="resultado-titulo" className="text-lg font-semibold tracking-tight text-destructive">
          Se ha parado a medias
        </h2>
      ) : resultado.ok ? (
        <h2 id="resultado-titulo" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Check aria-hidden="true" className="size-5 text-emerald-600" />
          Hecho{hecho ? `: ${hecho}` : ""}
        </h2>
      ) : (
        <h2 id="resultado-titulo" className="text-lg font-semibold tracking-tight text-destructive">
          No se ha podido terminar
        </h2>
      )}

      {!resultado.ok ? (
        <Cartel tono="error" role="alert" testId="error-de-crear">
          <p>{resultado.error}</p>
          {resultado.lineasConError && resultado.lineasConError.length > 0 ? (
            <ul className="mt-2 list-disc pl-5">
              {resultado.lineasConError.map((l) => (
                <li key={l.numero}>
                  Línea {l.numero} ({[l.nombre, l.apellidos].filter(Boolean).join(" ") || "sin nombre"}):{" "}
                  {l.mensaje ?? "tiene un error"}
                </li>
              ))}
            </ul>
          ) : null}
        </Cartel>
      ) : null}

      {resultado.ok && resultado.yaExistian.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          {plural(resultado.yaExistian.length, "línea ya estaba", "líneas ya estaban")} en tu lista y no se ha tocado
          (tampoco su grupo).
        </p>
      ) : null}

      {hayAlgo ? (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border text-sm" data-testid="atletas-creados">
          {creados.map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2">
              <span className="font-medium">{a.nombre}</span>
              <span className="text-xs text-muted-foreground">{a.grupo ? `grupo ${a.grupo}` : "sin grupo"}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {resultado.ok
        ? resultado.planesDeGrupo.map((p) => {
            const grupo = grupos.find((g) => g.id === p.grupoId);
            const ids = grupo
              ? creados.filter((a) => a.grupo && claveDeGrupo(a.grupo) === claveDeGrupo(grupo.nombre)).map((a) => a.id)
              : [];
            return (
              <Cartel key={p.grupoId} tono="aviso" role="status">
                <p>
                  El grupo <strong className="font-medium text-foreground">«{grupo?.nombre ?? "sin nombre"}»</strong> ya
                  tiene un plan: los atletas nuevos no lo reciben solos.
                </p>
                <Button
                  variant="outline"
                  className="mt-2 min-h-11 px-4 text-sm"
                  render={<Link href={`/athletes/grupos/${p.grupoId}${ids.length > 0 ? `?alta=${ids.join(",")}` : ""}`} />}
                >
                  Ver su plan y darles el alta
                </Button>
              </Cartel>
            );
          })
        : null}

      {sesiones ? (
        <SesionesImportadas
          estado={sesiones}
          onReintentar={onReintentarSesiones}
          reintentando={reintentando}
          actualizadas={actualizadas}
        />
      ) : null}
      {ademas?.nodo ?? null}

      <div className="flex flex-wrap items-start gap-3">
        {resultado.importacionId && hayAlgo && !trabajando ? (
          // Una importación nueva en este mismo resultado trae su propio botón (y no el resultado de la anterior).
          deshecho && deshecho.importacionId === resultado.importacionId ? (
            <ResultadoDeDeshacer resultado={deshecho} />
          ) : (
            <DeshacerBoton key={resultado.importacionId} importacionId={resultado.importacionId} onDeshecho={setDeshecho} />
          )
        ) : null}
        {resultado.ok && !trabajando ? (
          <>
            <Button variant="outline" className="min-h-11 px-4 text-sm" render={<Link href="/athletes" />}>
              Ver mis atletas
            </Button>
            <Button type="button" variant="ghost" className="min-h-11 px-4 text-sm" onClick={onEmpezarDeNuevo}>
              Empezar otra importación
            </Button>
          </>
        ) : null}
      </div>
    </section>
  );
}
