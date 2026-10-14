"use client";

/**
 * «IMPORTACIONES ANTERIORES» — lo que se importó otras veces, cada una con su
 * «Deshacer» mientras siga en pie.
 *
 * Pinta lo que lee `leerImportacionesAnteriores` y sus TRES respuestas por
 * separado, para que un fallo de lectura no se vea nunca como «no has
 * importado nada»: la lista (que puede estar vacía de verdad), la migración
 * que falta (con su nombre) o el error.
 *
 * ## Qué dice una tarjeta deshecha
 *
 *   · Recién deshecha, en esta pantalla: el resultado en vivo (lo borrado y lo
 *     conservado con su motivo). Lo guarda ESTA lista por id de importación,
 *     porque tras deshacer el servidor refresca, la tarjeta pasa a «Deshecha»
 *     y el botón se desmonta; la lista no, así que el resultado sobrevive al
 *     refresco hasta que se recargue la página.
 *   · Tras recargar: lo que SIGUE en tu lista, calculado del servidor
 *     (`siguen`, ver `lib/importacion-tp/anteriores.ts`), con enlace a cada
 *     ficha. Si hay resultado en vivo, solo se añade de `siguen` lo que el
 *     resultado no haya dicho ya (no se pinta lo mismo dos veces).
 */

import * as React from "react";
import Link from "next/link";

import type { ImportacionAnterior, LecturaDeAnteriores, LoQueSigue } from "@/lib/importacion-tp/anteriores";
import { Cartel, Etiqueta, Paso } from "./bloques";
import { DeshacerBoton } from "./deshacer-boton";
import { instante, plural } from "./formato";
import { ResultadoDeDeshacer, type DeshechoOk } from "./resultado-de-deshacer";

/** Enlace con diana de 44 px (iPad táctil) y sin depender del hover. */
const ENLACE = "inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4";

export function ImportacionesAnteriores({
  anteriores,
  nombreDeLaMigracion,
}: {
  anteriores: LecturaDeAnteriores;
  nombreDeLaMigracion: string;
}) {
  const [deshechos, setDeshechos] = React.useState<Record<string, DeshechoOk>>({});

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
            <FilaDeImportacion
              key={i.id}
              i={i}
              deshecho={deshechos[i.id] ?? null}
              onDeshecho={(r) => setDeshechos((antes) => ({ ...antes, [i.id]: r }))}
            />
          ))}
        </ul>
      )}
    </Paso>
  );
}

function FilaDeImportacion({
  i,
  deshecho,
  onDeshecho,
}: {
  i: ImportacionAnterior;
  /** El resultado de deshacerla en esta pantalla, si se acaba de hacer. */
  deshecho: DeshechoOk | null;
  onDeshecho: (resultado: DeshechoOk) => void;
}) {
  const r = i.resumen;
  return (
    <li data-testid="importacion-anterior" data-deshecha={i.deshechaEn ? "si" : "no"} className="flex flex-col gap-2 px-3 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{instante(i.creadaEn)}</span>
        {i.deshechaEn ? <Etiqueta tono="neutro">Deshecha el {instante(i.deshechaEn)}</Etiqueta> : <Etiqueta tono="ok">En pie</Etiqueta>}
      </div>
      <p className="text-muted-foreground">
        Creó {plural(i.atletasCreados, "atleta", "atletas")} y {plural(i.gruposCreados, "grupo", "grupos")}.
        {i.sesiones === "no_comprobado"
          ? " No he podido contar las sesiones que guardó: recarga la página para reintentar."
          : typeof i.sesiones === "number"
            ? ` Tiene guardadas ${plural(i.sesiones, "sesión", "sesiones")} de TrainingPeaks.`
            : ""}
        {i.deshechaEn && r && r.sesionesBorradas > 0
          ? ` Al deshacerla se borraron ${plural(r.sesionesBorradas, "sesión", "sesiones")}.`
          : ""}
        {r && r.ficheros > 0
          ? ` Los ficheros que enseñaste traían ${plural(r.hechas, "sesión hecha", "sesiones hechas")} y ${plural(
              r.planificadas,
              "día planificado",
              "días planificados",
            )} (los días planificados todavía no se guardan).`
          : ""}
      </p>
      {deshecho ? (
        <ResultadoDeDeshacer resultado={deshecho} />
      ) : !i.deshechaEn ? (
        <DeshacerBoton importacionId={i.id} onDeshecho={onDeshecho} />
      ) : null}
      {i.deshechaEn && i.siguen ? <LoQueSigueEnLaLista siguen={i.siguen} deshecho={deshecho} /> : null}
    </li>
  );
}

/**
 * Lo que una importación DESHECHA creó y sigue en la lista, con enlace a cada
 * ficha; o que no se ha podido comprobar. Nada si no queda nada.
 */
function LoQueSigueEnLaLista({ siguen, deshecho }: { siguen: LoQueSigue; deshecho: DeshechoOk | null }) {
  if (siguen.estado === "no_comprobado") {
    // Con el resultado en vivo delante ya se sabe qué se quedó: no se alarma con una lectura que falló aparte.
    if (deshecho) return null;
    return (
      <Cartel tono="error" titulo="No he podido comprobar qué se quedó en tu lista al deshacer" role="alert" testId="siguen-no-comprobado">
        {siguen.error} Recarga la página para reintentar.
      </Cartel>
    );
  }

  // Lo que el resultado en vivo ya ha explicado (con su motivo) no se repite.
  const yaDicho = new Set((deshecho?.conservados ?? []).map((c) => c.id));
  const atletas = siguen.atletas.filter((a) => !yaDicho.has(a.id));
  const grupos = siguen.grupos.filter((g) => !yaDicho.has(g.id));
  if (atletas.length === 0 && grupos.length === 0) return null;

  return (
    <Cartel tono="aviso" titulo="Esto se quedó en tu lista al deshacer" testId="siguen-en-la-lista">
      <p>Al deshacer, esto se quedó en tu lista porque ya tenía datos o cuenta:</p>
      <ul className="mt-1 flex flex-col">
        {atletas.map((a) => (
          <li key={`atleta-${a.id}`}>
            <Link href={`/athletes/${a.id}`} className={ENLACE}>
              Atleta {a.nombre}
            </Link>
          </li>
        ))}
        {grupos.map((g) => (
          <li key={`grupo-${g.id}`}>
            <Link href={`/athletes/grupos/${g.id}`} className={ENLACE}>
              Grupo {g.nombre}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-1">
        Si quieres quitarlo, elimínalo desde tu lista de atletas: el menú de cada atleta tiene «Eliminar» y el de cada
        grupo, «Borrar grupo».
      </p>
      <Link href="/athletes" className={ENLACE}>
        Ir a tu lista de atletas
      </Link>
    </Cartel>
  );
}
