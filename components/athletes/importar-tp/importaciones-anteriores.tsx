"use client";

/**
 * «IMPORTACIONES ANTERIORES» — lo que se importó otras veces, cada una con su
 * «Deshacer» mientras siga en pie.
 *
 * Pinta lo que lee `leerImportacionesAnteriores` y sus TRES respuestas por
 * separado, para que un fallo de lectura no se vea nunca como «no has
 * importado nada»: la lista (que puede estar vacía de verdad), la migración
 * que falta (con su nombre) o el error.
 */

import * as React from "react";

import type { ImportacionAnterior, LecturaDeAnteriores } from "@/lib/importacion-tp/anteriores";
import { Cartel, Etiqueta, Paso } from "./bloques";
import { DeshacerBoton } from "./deshacer-boton";
import { instante, plural } from "./formato";

export function ImportacionesAnteriores({
  anteriores,
  nombreDeLaMigracion,
}: {
  anteriores: LecturaDeAnteriores;
  nombreDeLaMigracion: string;
}) {
  return (
    <Paso id="importaciones-anteriores" numero={null} titulo="Importaciones anteriores">
      {anteriores.estado === "falta_migracion" ? (
        <Cartel tono="aviso" titulo="Falta aplicar una migración" role="status" testId="falta-migracion">
          Falta aplicar la migración <code className="font-mono">{nombreDeLaMigracion}</code> en la base de datos. Sin
          ella no se puede apuntar una importación (ni, por tanto, deshacerla), así que crear atletas desde aquí está
          desactivado. Esto NO significa que no hayas importado nada: no puedo saberlo hasta que se aplique.
        </Cartel>
      ) : anteriores.estado === "error" ? (
        <Cartel tono="error" titulo="No he podido leer tus importaciones anteriores" role="alert">
          {anteriores.error} Recarga la página para reintentar.
        </Cartel>
      ) : anteriores.importaciones.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no has importado nada.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border" data-testid="lista-de-importaciones">
          {anteriores.importaciones.map((i) => (
            <FilaDeImportacion key={i.id} i={i} />
          ))}
        </ul>
      )}
    </Paso>
  );
}

function FilaDeImportacion({ i }: { i: ImportacionAnterior }) {
  const r = i.resumen;
  return (
    <li data-testid="importacion-anterior" data-deshecha={i.deshechaEn ? "si" : "no"} className="flex flex-col gap-2 px-3 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{instante(i.creadaEn)}</span>
        {i.deshechaEn ? <Etiqueta tono="neutro">Deshecha el {instante(i.deshechaEn)}</Etiqueta> : <Etiqueta tono="ok">En pie</Etiqueta>}
      </div>
      <p className="text-muted-foreground">
        Creó {plural(i.atletasCreados, "atleta", "atletas")} y {plural(i.gruposCreados, "grupo", "grupos")}.
        {r && r.ficheros > 0
          ? ` Los ficheros que enseñaste traían ${plural(r.hechas, "sesión hecha", "sesiones hechas")} y ${plural(
              r.planificadas,
              "día planificado",
              "días planificados",
            )} (sin guardar: las sesiones llegan con la fase de carga).`
          : ""}
      </p>
      {!i.deshechaEn ? <DeshacerBoton importacionId={i.id} /> : null}
    </li>
  );
}
