"use client";

/**
 * EL RESULTADO DE «CREAR» — lo que se creó (o hasta dónde llegó), con «Deshacer»
 * en la misma pantalla.
 *
 * Es honesto con lo que NO se hizo: en F1 las sesiones de los ficheros no se
 * guardan, y lo dice aquí también (no solo antes de pulsar). Si la creación se
 * paró a medias, enseña el error tal cual y deja deshacer lo ya creado, que
 * queda apuntado en la importación.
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
import { Cartel } from "./bloques";
import { DeshacerBoton } from "./deshacer-boton";
import { plural } from "./formato";
import { ResultadoDeDeshacer, type DeshechoOk } from "./resultado-de-deshacer";

export function ResultadoDeCrear({
  resultado,
  grupos,
  onEmpezarDeNuevo,
}: {
  resultado: ResultadoAplicar;
  grupos: readonly GrupoExistente[];
  onEmpezarDeNuevo: () => void;
}) {
  const [deshecho, setDeshecho] = React.useState<DeshechoOk | null>(null);
  const creados = resultado.atletas;
  const hayAlgo = creados.length > 0 || resultado.gruposCreados.length > 0;

  return (
    <section
      aria-labelledby="resultado-titulo"
      data-testid="resultado-de-crear"
      data-ok={resultado.ok}
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      {resultado.ok ? (
        <h2 id="resultado-titulo" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Check aria-hidden="true" className="size-5 text-emerald-600" />
          Hecho: {plural(creados.length, "atleta creado", "atletas creados")}
          {resultado.gruposCreados.length > 0
            ? ` y ${plural(resultado.gruposCreados.length, "grupo nuevo", "grupos nuevos")}`
            : ""}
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

      <Cartel tono="info" testId="aviso-sin-sesiones">
        Las sesiones de los ficheros todavía NO se han guardado: se guardarán cuando esté la fase de carga, y entonces
        volverás a elegir estos ZIP. Ahora solo existen los atletas y sus grupos.
      </Cartel>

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

      <div className="flex flex-wrap items-start gap-3">
        {resultado.importacionId && hayAlgo ? (
          // Una importación nueva en este mismo resultado trae su propio botón (y no el resultado de la anterior).
          deshecho && deshecho.importacionId === resultado.importacionId ? (
            <ResultadoDeDeshacer resultado={deshecho} />
          ) : (
            <DeshacerBoton key={resultado.importacionId} importacionId={resultado.importacionId} onDeshecho={setDeshecho} />
          )
        ) : null}
        {resultado.ok ? (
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
