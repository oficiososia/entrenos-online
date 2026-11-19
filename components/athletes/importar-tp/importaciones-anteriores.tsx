"use client";

/**
 * «IMPORTACIONES ANTERIORES» — lo que se importó otras veces, cada una con su
 * «Deshacer» mientras siga en pie.
 *
 * Pinta lo que lee `leerImportacionesAnteriores` y sus DOS respuestas por
 * separado, para que un fallo de lectura no se vea nunca como «no has
 * importado nada»: la lista (que puede estar vacía de verdad) o el error.
 *
 * ## Qué cuenta una tarjeta
 *
 * Lo que creó, lo que tiene guardado AHORA (sesiones, días planificados y
 * sesiones con potencia de sus .FIT, contados en la base), lo que borró al
 * deshacerla y lo que traían los ficheros (su `resumen`). Solo las cifras que
 * no son 0: una importación solo de .FIT dice «N sesiones con potencia», no
 * «0 sesiones». Un recuento que falló lo dice; nunca lo pinta como 0.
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
import type { ResumenGuardado } from "@/lib/importacion-tp/resumen";
import { Cartel, Etiqueta, Paso } from "./bloques";
import { DeshacerBoton } from "./deshacer-boton";
import { instante, plural } from "./formato";
import { ResultadoDeDeshacer, type DeshechoOk } from "./resultado-de-deshacer";

/** Enlace con diana de 44 px (iPad táctil) y sin depender del hover. */
const ENLACE = "inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4";

export function ImportacionesAnteriores({
  anteriores,
}: {
  anteriores: LecturaDeAnteriores;
}) {
  const [deshechos, setDeshechos] = React.useState<Record<string, DeshechoOk>>({});

  return (
    <Paso id="importaciones-anteriores" numero={null} titulo="Importaciones anteriores">
      {anteriores.estado === "error" ? (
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
  const frases = [
    i.atletasCreados > 0 || i.gruposCreados > 0
      ? `Creó ${plural(i.atletasCreados, "atleta", "atletas")} y ${plural(i.gruposCreados, "grupo", "grupos")}.`
      : null,
    loQueTieneGuardado(i),
    i.deshechaEn && r ? loQueBorro(r) : null,
    r ? loQueTraian(r) : null,
  ].filter((f): f is string => f !== null);
  return (
    <li data-testid="importacion-anterior" data-deshecha={i.deshechaEn ? "si" : "no"} className="flex flex-col gap-2 px-3 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{instante(i.creadaEn)}</span>
        {i.deshechaEn ? <Etiqueta tono="neutro">Deshecha el {instante(i.deshechaEn)}</Etiqueta> : <Etiqueta tono="ok">En pie</Etiqueta>}
      </div>
      {frases.length > 0 ? <p className="text-muted-foreground">{frases.join(" ")}</p> : null}
      {deshecho ? (
        <ResultadoDeDeshacer resultado={deshecho} />
      ) : !i.deshechaEn ? (
        <DeshacerBoton importacionId={i.id} onDeshecho={onDeshecho} />
      ) : null}
      {i.deshechaEn && i.siguen ? <LoQueSigueEnLaLista siguen={i.siguen} deshecho={deshecho} /> : null}
    </li>
  );
}

/** «13 sesiones, 12 días planificados y 5 sesiones con potencia». */
function enumerar(partes: readonly string[]): string {
  return partes.length <= 1 ? (partes[0] ?? "") : `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;
}

/**
 * Lo que una importación EN PIE tiene guardado ahora, contado en la base; null
 * si no aplica (deshecha). Solo lo que no es 0; un recuento fallido, dicho.
 */
function loQueTieneGuardado(i: ImportacionAnterior): string | null {
  const cuentas = [i.sesiones, i.planificadas, i.potencias, i.recorridos];
  if (cuentas.includes("no_comprobado")) return "No he podido contar lo que guardó: recarga la página para reintentar.";
  if (cuentas.every((c) => c === null)) return null;
  const n = (c: number | "no_comprobado" | null) => (typeof c === "number" ? c : 0);
  const partes = [
    { n: n(i.sesiones), texto: plural(n(i.sesiones), "sesión de TrainingPeaks", "sesiones de TrainingPeaks"), femenina: true },
    { n: n(i.planificadas), texto: plural(n(i.planificadas), "día planificado en el corpus", "días planificados en el corpus"), femenina: false },
    { n: n(i.potencias), texto: plural(n(i.potencias), "sesión con potencia", "sesiones con potencia"), femenina: true },
    { n: n(i.recorridos), texto: plural(n(i.recorridos), "recorrido (GPS)", "recorridos (GPS)"), femenina: false },
  ].filter((p) => p.n > 0);
  if (partes.length === 0) return "No tiene nada guardado.";
  // El participio concuerda con lo que va justo detrás: «guardadas 12 sesiones», «guardados 3 días».
  const primera = partes[0];
  return `Tiene guardad${primera.femenina ? "a" : "o"}${primera.n === 1 ? "" : "s"} ${enumerar(partes.map((p) => p.texto))}.`;
}

/** Lo que borró «Deshacer», apuntado en su resumen; null si no borró nada (o la fila no lo sabe). */
function loQueBorro(r: ResumenGuardado): string | null {
  const partes = [
    { n: r.sesionesBorradas, texto: plural(r.sesionesBorradas, "sesión", "sesiones"), singular: r.sesionesBorradas === 1 },
    { n: r.planificadasBorradas, texto: plural(r.planificadasBorradas, "día planificado", "días planificados"), singular: r.planificadasBorradas === 1 },
    // «se borró LA POTENCIA de 12 sesiones»: singular, sean cuantas sean.
    { n: r.potenciasBorradas, texto: `la potencia de ${plural(r.potenciasBorradas, "sesión", "sesiones")}`, singular: true },
    { n: r.recorridosBorrados, texto: plural(r.recorridosBorrados, "recorrido (GPS)", "recorridos (GPS)"), singular: r.recorridosBorrados === 1 },
  ].filter((p) => p.n > 0);
  if (partes.length === 0) return null;
  const singular = partes.length === 1 && partes[0].singular;
  return `Al deshacerla se ${singular ? "borró" : "borraron"} ${enumerar(partes.map((p) => p.texto))}.`;
}

/** Lo que traían los ficheros que enseñó (la pasada en seco); null si no apuntó nada. */
function loQueTraian(r: ResumenGuardado): string | null {
  const partes =
    r.ficheros > 0
      ? [plural(r.hechas, "sesión hecha", "sesiones hechas"), plural(r.planificadas, "día planificado", "días planificados")]
      : [];
  if (r.potencias > 0) partes.push(plural(r.potencias, "sesión con potencia", "sesiones con potencia"));
  if (r.recorridos > 0) partes.push(plural(r.recorridos, "recorrido (GPS)", "recorridos (GPS)"));
  return partes.length > 0 ? `Los ficheros que enseñaste traían ${enumerar(partes)}.` : null;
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
