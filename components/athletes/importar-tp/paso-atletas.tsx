"use client";

/**
 * PASO 1 · ATLETAS — el cuadro de texto con una línea por atleta y el estado de
 * cada línea EN VIVO (nueva · ya existe · error con su motivo), antes de crear
 * nada.
 *
 * Todo lo que decide el estado lo calcula `leerAlta` (lib/importacion-tp): aquí
 * solo se pinta. «Crear el grupo X» marcado por defecto; desmarcarlo deja a
 * sus atletas sin grupo. El grupo por defecto (el que llega en `?grupo=`) se da
 * a las líneas que no traen uno.
 *
 * iPad: la fuente del cuadro es de 16 px (Safari hace zoom al enfocar una menor)
 * y los controles miden 44 px de alto.
 */

import * as React from "react";
import { FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { GrupoExistente, LineaAlta } from "@/lib/importacion-tp/alta-en-bloque";
import { Cartel, Etiqueta, Paso } from "./bloques";
import { plural } from "./formato";

export interface GrupoNuevoDelTexto {
  clave: string;
  nombre: string;
  atletas: number;
}

export interface PasoAtletasProps {
  texto: string;
  onTexto: (texto: string) => void;
  lineas: readonly LineaAlta[];
  /** Línea → número de la primera línea con el mismo nombre. */
  repetidas: ReadonlyMap<number, number>;
  gruposNuevos: readonly GrupoNuevoDelTexto[];
  /** Claves de los grupos nuevos que el entrenador ha desmarcado. */
  sinCrear: readonly string[];
  onCrearGrupo: (clave: string, crear: boolean) => void;
  grupos: readonly GrupoExistente[];
  grupoPorDefectoId: string;
  onGrupoPorDefecto: (id: string) => void;
  /** Cuántos ZIP leídos traen nombre de persona (para activar «Rellenar»). */
  zipConNombre: number;
  onRellenar: () => void;
  avisoRelleno: string | null;
  avisoDelEnlace: string | null;
}

const EJEMPLO = "Ana;Muestra;ana@ejemplo.test;Club Norte\nBea;Soto;;Club Norte";

export function PasoAtletas(p: PasoAtletasProps) {
  const nuevas = p.lineas.filter((l) => l.estado === "nueva").length;
  const existen = p.lineas.filter((l) => l.estado === "ya_existe").length;
  const errores = p.lineas.filter((l) => l.estado === "error").length;

  return (
    <Paso
      id="paso-atletas"
      numero={1}
      titulo="Atletas"
      ayuda="Una línea por atleta. Si ya están todos en tu lista, salta al paso 2."
    >
      {p.avisoDelEnlace ? <Cartel tono="aviso" role="status">{p.avisoDelEnlace}</Cartel> : null}

      <div className="flex flex-col gap-2">
        <label htmlFor="importar-texto" className="text-sm font-medium">
          Nombre · Apellidos · Email · Grupo
        </label>
        <p id="importar-texto-ayuda" className="text-sm text-muted-foreground">
          Separa las columnas con un tabulador (lo que sale al copiar celdas de una hoja) o con «;». El email y el
          grupo son opcionales. El peso no se importa: se pone en la ficha.
        </p>
        <Textarea
          id="importar-texto"
          value={p.texto}
          onChange={(e) => p.onTexto(e.target.value)}
          placeholder={EJEMPLO}
          aria-describedby="importar-texto-ayuda"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          rows={7}
          className="min-h-44 font-mono"
        />
      </div>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="flex flex-col gap-1">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 px-4 text-sm"
            onClick={p.onRellenar}
            disabled={p.zipConNombre === 0}
          >
            <FileText aria-hidden="true" />
            Rellenar con los nombres de los ZIP
          </Button>
          {p.zipConNombre === 0 ? (
            <span className="text-xs text-muted-foreground">Primero elige los ZIP en el paso 2.</span>
          ) : null}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="importar-grupo-defecto" className="text-xs font-medium text-muted-foreground">
            Grupo de las líneas que no traen uno
          </label>
          <select
            id="importar-grupo-defecto"
            value={p.grupoPorDefectoId}
            onChange={(e) => p.onGrupoPorDefecto(e.target.value)}
            className="h-11 min-w-56 rounded-lg border border-input bg-background px-3 text-base md:text-sm"
          >
            <option value="">Sin grupo</option>
            {p.grupos.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>

      {p.avisoRelleno ? (
        <p role="status" data-testid="aviso-relleno" className="text-sm text-muted-foreground">
          {p.avisoRelleno}
        </p>
      ) : null}

      {p.gruposNuevos.length > 0 ? (
        <fieldset className="flex flex-col gap-1 rounded-lg border border-border p-3" data-testid="grupos-nuevos">
          <legend className="px-1 text-sm font-medium">Grupos que no existen</legend>
          {p.gruposNuevos.map((g) => {
            const marcado = !p.sinCrear.includes(g.clave);
            return (
              <label key={g.clave} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="size-5 shrink-0"
                  checked={marcado}
                  onChange={(e) => p.onCrearGrupo(g.clave, e.target.checked)}
                />
                <span>
                  Crear el grupo <strong className="font-medium">«{g.nombre}»</strong>{" "}
                  <span className="text-muted-foreground">
                    ({plural(g.atletas, "atleta", "atletas")}
                    {marcado ? "" : " · se crearán sin grupo"})
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
      ) : null}

      {p.lineas.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p data-testid="resumen-lineas" className="text-sm text-muted-foreground">
            {plural(p.lineas.length, "línea", "líneas")}:{" "}
            <span className="text-foreground">{plural(nuevas, "nueva", "nuevas")}</span> ·{" "}
            {plural(existen, "ya existe", "ya existen")} ·{" "}
            <span className={errores > 0 ? "font-medium text-destructive" : undefined}>
              {plural(errores, "con error", "con error")}
            </span>
          </p>
          <ol className="flex flex-col divide-y divide-border rounded-lg border border-border" data-testid="lineas-alta">
            {p.lineas.map((l) => (
              <LineaDeAlta key={l.numero} linea={l} repetidaDe={p.repetidas.get(l.numero)} />
            ))}
          </ol>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Todavía no hay ninguna línea.</p>
      )}
    </Paso>
  );
}

function LineaDeAlta({ linea: l, repetidaDe }: { linea: LineaAlta; repetidaDe: number | undefined }) {
  const tono = l.estado === "nueva" ? "ok" : l.estado === "ya_existe" ? "neutro" : "error";
  const etiqueta = l.estado === "nueva" ? "Nueva" : l.estado === "ya_existe" ? "Ya existe" : "Error";
  return (
    <li
      data-testid="linea-alta"
      data-estado={l.estado}
      className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2.5 text-sm"
    >
      <span className="w-7 shrink-0 pt-0.5 text-right font-mono text-xs tabular-nums text-muted-foreground">
        {l.numero}
      </span>
      <div className="flex min-w-0 flex-1 basis-64 flex-col gap-0.5">
        <span className="font-medium break-words">
          {[l.nombre, l.apellidos].filter(Boolean).join(" ") || <span className="text-muted-foreground">(sin nombre)</span>}
        </span>
        <span className="text-xs break-words text-muted-foreground">
          {l.email ?? "sin email"} · {l.grupo ? `grupo ${l.grupo}` : "sin grupo"}
        </span>
        {l.mensaje ? (
          <span className={l.estado === "error" ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
            {l.mensaje}
          </span>
        ) : null}
        {repetidaDe !== undefined ? (
          <span className="text-xs text-amber-700 dark:text-amber-300">
            Mismo nombre que la línea {repetidaDe}. Si es la misma persona, quita una; si son dos, pon el email de cada
            una.
          </span>
        ) : null}
      </div>
      <Etiqueta tono={tono}>{etiqueta}</Etiqueta>
    </li>
  );
}
