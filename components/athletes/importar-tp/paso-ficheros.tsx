"use client";

/**
 * PASO 2 · FICHEROS — elegir o soltar los ZIP de «Export Data» (o un CSV
 * suelto), verlos agrupados por atleta y decidir de quién es cada uno. Un ZIP
 * puede traer el CSV de resumen, los ficheros de entreno (.FIT: su potencia
 * alimenta la curva) o los dos; de cada uno se enseña lo que trae.
 *
 * Cada fichero se abre EN EL NAVEGADOR (`leerFicheroDeTp`): no viaja al
 * servidor. Aquí solo se pinta lo leído y el emparejado que propuso
 * `emparejar` — que se ENSEÑA siempre y se cambia desde el desplegable. Un
 * fichero sin atleta (cero o varios candidatos, o un CSV suelto) no entra hasta
 * que el entrenador elija: nunca se empareja en silencio.
 *
 * iPad: botón grande, zona de soltar (vale en pantalla dividida), desplegables
 * nativos de 44 px y nada que dependa del hover.
 */

import * as React from "react";
import { FileUp, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { opcionesDelDesplegable, esRefDeLinea, type Asignacion, type Eleccion } from "@/lib/importacion-tp/asignar-ficheros";
import type { Candidato } from "@/lib/importacion-tp/emparejar";
import { describirSinLeer, type FicheroDeTp } from "@/lib/importacion-tp/leer-fichero";
import { cn } from "@/lib/utils";
import { Cartel, Etiqueta, Paso } from "./bloques";
import { plural, rangoCorto } from "./formato";

export interface FicheroEnPantalla {
  id: string;
  fichero: FicheroDeTp;
  eleccion: Eleccion;
}

export interface FicheroConAsignacion extends FicheroEnPantalla {
  asignacion: Asignacion;
}

export interface PasoFicherosProps {
  ficheros: readonly FicheroConAsignacion[];
  lista: readonly Candidato[];
  onAnadir: (archivos: File[]) => void;
  onQuitar: (id: string) => void;
  onElegir: (id: string, ref: string | null) => void;
  /** Cuántos ficheros van leídos y, dentro del que se lee, cuántos ficheros de entreno. */
  leyendo: { hechos: number; total: number; entrenos?: { hechos: number; total: number } } | null;
  avisos: readonly string[];
}

const nombreDe = (c: Candidato) => `${c.nombre} ${c.apellidos}`.trim();

export function PasoFicheros(p: PasoFicherosProps) {
  const entrada = React.useRef<HTMLInputElement>(null);
  const [soltando, setSoltando] = React.useState(false);

  function recibir(lista: FileList | null) {
    if (lista && lista.length > 0) p.onAnadir([...lista]);
  }

  const porNombre = new Map(p.lista.map((c) => [c.ref, c]));
  const ilegibles = p.ficheros.filter((f) => f.fichero.lectura?.ok === false);
  const legibles = p.ficheros.filter((f) => f.fichero.lectura?.ok !== false);
  const sinAtleta = legibles.filter((f) => f.asignacion.ref === null);
  const conAtleta = new Map<string, FicheroConAsignacion[]>();
  for (const f of legibles) {
    if (f.asignacion.ref === null) continue;
    conAtleta.set(f.asignacion.ref, [...(conAtleta.get(f.asignacion.ref) ?? []), f]);
  }
  const gruposDeAtleta = [...conAtleta.entries()]
    .map(([ref, fs]) => ({ ref, candidato: porNombre.get(ref), ficheros: fs }))
    .sort((a, b) => (a.candidato ? nombreDe(a.candidato) : "").localeCompare(b.candidato ? nombreDe(b.candidato) : "", "es"));

  return (
    <Paso
      id="paso-ficheros"
      numero={2}
      titulo="Ficheros"
      ayuda="Los ZIP de «Export Data» de TrainingPeaks, tal como se bajaron: sin abrir ni renombrar. Se leen aquí, en tu navegador; no se suben."
    >
      <details className="rounded-lg border border-border px-3 py-2 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">
          Cómo exportar desde TrainingPeaks
        </summary>
        <ol className="mt-2 flex list-decimal flex-col gap-1.5 pb-2 pl-5 text-muted-foreground">
          <li>En la cuenta del atleta: Settings › Export Data (atleta por atleta).</li>
          <li>Rango de 1-jul a 1-jul (hasta 12 meses). Dos o tres descargas por atleta si son más años.</li>
          <li>
            Elige el CSV de resumen de entrenos. Para la curva de potencia, marca también los ficheros de actividad (.FIT):
            pesan, pero se leen aquí y no se suben.
          </li>
          <li>
            No renombres ni abras el ZIP: su nombre (apellido, nombre y fechas) es lo que dice de quién es. En el iPad,
            déjalo en Archivos › Descargas sin tocarlo: si lo tocas, Archivos lo descomprime y se pierde el nombre.
          </li>
          <li>Las copias «(1)» no molestan: lo repetido se descarta solo.</li>
        </ol>
      </details>

      <div
        data-testid="zona-de-soltar"
        onDragOver={(e) => {
          e.preventDefault();
          setSoltando(true);
        }}
        onDragLeave={() => setSoltando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSoltando(false);
          recibir(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors",
          soltando ? "border-primary bg-primary/5" : "border-border",
        )}
      >
        <input
          ref={entrada}
          type="file"
          multiple
          accept=".zip,.csv"
          className="sr-only"
          tabIndex={-1}
          aria-label="Ficheros de TrainingPeaks"
          data-testid="entrada-de-ficheros"
          onChange={(e) => {
            recibir(e.target.files);
            e.target.value = ""; // elegir el MISMO fichero otra vez debe volver a disparar
          }}
        />
        <Button
          type="button"
          size="lg"
          className="h-14 w-full max-w-sm gap-2 px-6 text-base"
          onClick={() => entrada.current?.click()}
        >
          <FileUp aria-hidden="true" className="size-5!" />
          Elegir ZIP…
        </Button>
        <p className="text-sm text-muted-foreground">
          o suéltalos aquí. Puedes marcar varios a la vez. También vale un <code className="font-mono">workouts.csv</code>{" "}
          suelto, pero no dice de quién es: tendrás que elegir el atleta a mano.
        </p>
        {p.leyendo ? (
          <p role="status" className="text-sm text-muted-foreground" data-testid="leyendo-ficheros">
            Leyendo {p.leyendo.hechos} de {p.leyendo.total}
            {p.leyendo.entrenos
              ? ` · ficheros de entreno ${p.leyendo.entrenos.hechos.toLocaleString("es-ES")} de ${p.leyendo.entrenos.total.toLocaleString("es-ES")}`
              : ""}
            …
          </p>
        ) : null}
      </div>

      {p.avisos.map((a) => (
        <Cartel key={a} tono="aviso" role="status">
          {a}
        </Cartel>
      ))}

      {p.ficheros.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no has elegido ningún fichero.</p>
      ) : (
        <div className="flex flex-col gap-4" data-testid="lista-de-ficheros">
          <p className="text-sm text-muted-foreground" data-testid="resumen-ficheros">
            {plural(p.ficheros.length, "fichero", "ficheros")}:{" "}
            <span className="text-foreground">{plural(legibles.length - sinAtleta.length, "con atleta", "con atleta")}</span>{" "}
            · <span className={sinAtleta.length > 0 ? "font-medium text-amber-700 dark:text-amber-300" : undefined}>
              {plural(sinAtleta.length, "sin atleta", "sin atleta")}
            </span>{" "}
            ·{" "}
            <span className={ilegibles.length > 0 ? "font-medium text-destructive" : undefined}>
              {plural(ilegibles.length, "no se puede leer", "no se pueden leer")}
            </span>
          </p>

          {ilegibles.length > 0 ? (
            <GrupoDeFicheros titulo="No se pueden leer" tono="error" ficheros={ilegibles} lista={p.lista} onQuitar={p.onQuitar} onElegir={p.onElegir} />
          ) : null}
          {sinAtleta.length > 0 ? (
            <GrupoDeFicheros
              titulo="Sin atleta: no entran hasta que elijas uno"
              tono="aviso"
              ficheros={sinAtleta}
              lista={p.lista}
              onQuitar={p.onQuitar}
              onElegir={p.onElegir}
            />
          ) : null}
          {gruposDeAtleta.map((g) => (
            <GrupoDeFicheros
              key={g.ref}
              titulo={g.candidato ? nombreDe(g.candidato) : g.ref}
              etiqueta={g.candidato && esRefDeLinea(g.ref) ? "Nuevo" : "En tu lista"}
              tono="ok"
              ficheros={g.ficheros}
              lista={p.lista}
              onQuitar={p.onQuitar}
              onElegir={p.onElegir}
            />
          ))}
        </div>
      )}
    </Paso>
  );
}

function GrupoDeFicheros({
  titulo,
  etiqueta,
  tono,
  ficheros,
  lista,
  onQuitar,
  onElegir,
}: {
  titulo: string;
  etiqueta?: string;
  tono: "ok" | "aviso" | "error";
  ficheros: readonly FicheroConAsignacion[];
} & Pick<PasoFicherosProps, "lista" | "onQuitar" | "onElegir">) {
  return (
    <section
      aria-label={titulo}
      data-testid="grupo-de-ficheros"
      data-tono={tono}
      className="flex flex-col gap-2 rounded-lg border border-border"
    >
      <h3 className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 text-sm font-medium">
        {titulo}
        {etiqueta ? <Etiqueta tono={etiqueta === "Nuevo" ? "ok" : "neutro"}>{etiqueta}</Etiqueta> : null}
        <span className="text-xs font-normal text-muted-foreground">{plural(ficheros.length, "fichero", "ficheros")}</span>
      </h3>
      <ul className="flex flex-col divide-y divide-border">
        {ficheros.map((f) => (
          <FilaDeFichero key={f.id} f={f} lista={lista} onQuitar={onQuitar} onElegir={onElegir} />
        ))}
      </ul>
    </section>
  );
}

function FilaDeFichero({
  f,
  lista,
  onQuitar,
  onElegir,
}: { f: FicheroConAsignacion } & Pick<PasoFicherosProps, "lista" | "onQuitar" | "onElegir">) {
  const { fichero, asignacion } = f;
  const lectura = fichero.lectura;
  const selectId = `atleta-de-${f.id}`;
  const opciones = opcionesDelDesplegable(asignacion.emparejado, lista);

  return (
    <li data-testid="fichero" data-estado={lectura?.ok === false ? "error" : "leido"} className="flex flex-col gap-2 px-3 py-3 text-sm">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium break-all">{fichero.nombre}</span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {fichero.eraZip ? "ZIP" : "CSV suelto"}
            {fichero.nombreDelZip?.copia ? <Etiqueta tono="neutro">Copia de otra descarga: sus filas repetidas se descartan</Etiqueta> : null}
            {lectura?.ok ? (
              <>
                <span>{plural(lectura.filas.length, "fila", "filas")}</span>
                <span>{plural(lectura.hechas, "hecha", "hechas")}</span>
                <span>{plural(lectura.planificadas, "planificada", "planificadas")}</span>
                {lectura.rango ? <span>{rangoCorto(lectura.rango)}</span> : <span>sin filas</span>}
              </>
            ) : null}
            {lectura?.ok !== false && fichero.entrenos ? (
              <span data-testid="entrenos-del-fichero">
                {plural(fichero.entrenos.leidos.length, "fichero de entreno", "ficheros de entreno")} ·{" "}
                {plural(fichero.entrenos.conPotencia, "con potencia", "con potencia")}
                {lectura === null && fichero.entrenos.rango ? ` · ${rangoCorto(fichero.entrenos.rango)}` : ""}
              </span>
            ) : null}
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0"
          aria-label={`Quitar ${fichero.nombre}`}
          onClick={() => onQuitar(f.id)}
        >
          <X aria-hidden="true" />
        </Button>
      </div>

      {lectura?.ok === false ? (
        <p role="alert" className="text-sm text-destructive">
          {lectura.error}
        </p>
      ) : (
        <>
          {fichero.entrenos && Object.keys(fichero.entrenos.sinLeer).length > 0 ? (
            <p className="text-xs text-amber-700 dark:text-amber-300" data-testid="entrenos-sin-leer">
              No se leen: {describirSinLeer(fichero.entrenos.sinLeer)}.
            </p>
          ) : null}
          {lectura && lectura.sinDia > 0 ? (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              {plural(lectura.sinDia, "fila", "filas")} sin fecha legible: se descartan.
            </p>
          ) : null}
          {lectura && lectura.ignoradas.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              Columnas que no se leen ni se guardan: {lectura.ignoradas.join(", ")}.
            </p>
          ) : null}
          <div className="flex flex-col gap-1">
            <label htmlFor={selectId} className="text-xs font-medium text-muted-foreground">
              Atleta de este fichero
            </label>
            <select
              id={selectId}
              value={asignacion.ref ?? ""}
              onChange={(e) => onElegir(f.id, e.target.value === "" ? null : e.target.value)}
              className="h-11 w-full max-w-md rounded-lg border border-input bg-background px-3 text-base md:text-sm"
            >
              <option value="">Elige un atleta…</option>
              {opciones.sugeridos.length > 0 ? (
                <optgroup label="Posibles según el nombre del fichero">
                  {opciones.sugeridos.map((c) => (
                    <option key={c.ref} value={c.ref}>
                      {nombreDe(c)}
                      {esRefDeLinea(c.ref) ? " (nuevo)" : ""}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              <optgroup label={opciones.sugeridos.length > 0 ? "Todos los demás" : "Todos"}>
                {opciones.otros.map((c) => (
                  <option key={c.ref} value={c.ref}>
                    {nombreDe(c)}
                    {esRefDeLinea(c.ref) ? " (nuevo)" : ""}
                  </option>
                ))}
              </optgroup>
            </select>
            <p className="text-xs text-muted-foreground" data-testid="porque-del-emparejado">
              {porQueDelEmparejado(f, lista)}
            </p>
          </div>
        </>
      )}
    </li>
  );
}

/** Por qué este fichero tiene (o no) atleta, en palabras del entrenador. */
function porQueDelEmparejado(f: FicheroConAsignacion, lista: readonly Candidato[]): string {
  const { asignacion: a, fichero } = f;
  const quien = a.ref ? lista.find((c) => c.ref === a.ref) : undefined;
  if (a.como === "mano") return quien ? `Lo has elegido tú: ${nombreDe(quien)}.` : "Lo has elegido tú.";
  const libre = !fichero.nombreDelZip && fichero.nombreLibre && fichero.nombreLibre.length > 0 ? fichero.nombreLibre.join(" ") : null;
  if (a.como === "propuesta" && quien && libre) {
    return `Propuesto por el nombre del fichero («${libre}», no es el de TrainingPeaks): ${nombreDe(quien)}. Compruébalo.`;
  }
  if (a.como === "sin_atleta" && libre && a.emparejado?.propuesto) {
    return `El nombre del fichero («${libre}») se parece a ${nombreDe(a.emparejado.propuesto)}: elígelo para confirmarlo.`;
  }
  if (a.como === "propuesta" && quien) {
    return a.emparejado?.coincidencia === "exacta"
      ? `Propuesto por el nombre del fichero: coincide con ${nombreDe(quien)}.`
      : `Propuesto por el nombre del fichero: encaja con ${nombreDe(quien)}, pero el fichero no trae todas sus palabras. Compruébalo.`;
  }
  // Sin atleta.
  if (libre) {
    return a.emparejado?.motivo === "varios"
      ? `El nombre del fichero («${libre}») encaja con varios atletas: elige el que es.`
      : `El nombre del fichero («${libre}») no coincide con nadie de tu lista ni del paso 1: elige el atleta o añádelo en el paso 1.`;
  }
  if (!fichero.nombreDelZip || fichero.nombreDelZip.palabras.length === 0) {
    return fichero.eraZip
      ? "El nombre de este ZIP no dice de quién es: elige el atleta."
      : "Un CSV suelto no dice de quién es: elige el atleta a mano. (En el iPad, si tocas el ZIP en Archivos se descomprime y se pierde el nombre: déjalo sin abrir.)";
  }
  const palabras = fichero.nombreDelZip.palabras.join(" ");
  if (a.emparejado?.motivo === "varios") {
    return `El nombre del fichero («${palabras}») encaja con varios atletas: elige el que es.`;
  }
  return `El nombre del fichero («${palabras}») no coincide con nadie de tu lista ni del paso 1: elige el atleta o añádelo en el paso 1.`;
}
