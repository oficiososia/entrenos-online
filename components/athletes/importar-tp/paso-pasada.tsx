"use client";

/**
 * PASO 3 · PASADA EN SECO — qué traería cada atleta, con cifras, y el botón de
 * crear detrás de la casilla de consentimiento.
 *
 * ## Honestidad (F1)
 *
 * Aplicar SOLO crea los atletas y sus grupos: las sesiones y los días
 * planificados de los ficheros NO se guardan todavía (llegan con la fase de
 * carga). La pantalla lo dice antes del botón y el botón no lo promete: dice
 * «Crear N atletas». Las cifras de las tarjetas son lo que TRAERÍAN los
 * ficheros, para que el entrenador las revise.
 *
 * Las cifras las calcula `pasadaEnSeco` (lib/importacion-tp); aquí solo se
 * pintan. El texto de la casilla es el de `consentimiento.ts`.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CONSENTIMIENTO_TEXTO } from "@/lib/importacion-tp/consentimiento";
import type { PasadaEnSeco, TarjetaDeAtleta } from "@/lib/importacion-tp/pasada-en-seco";
import { Cartel, Etiqueta, Paso } from "./bloques";
import { fechaCorta, plural, rangoCorto } from "./formato";

export interface NombreDeAtleta {
  nombre: string;
  /** true = es una línea nueva del paso 1 (se creará); false = ya está en tu lista. */
  nueva: boolean;
}

export interface PasoPasadaProps {
  pasada: PasadaEnSeco;
  nombres: ReadonlyMap<string, NombreDeAtleta>;
  /** Atletas nuevos que se crearán. */
  nuevas: number;
  /** Líneas que ya existían (no se tocan). */
  existen: number;
  /** Grupos nuevos que se crearán. */
  gruposNuevos: number;
  consentimiento: boolean;
  onConsentimiento: (declarado: boolean) => void;
  /** Por qué el botón está apagado, o null si se puede pulsar. */
  motivoApagado: string | null;
  creando: boolean;
  onCrear: () => void;
}

export function PasoPasada(p: PasoPasadaProps) {
  return (
    <Paso
      id="paso-pasada"
      numero={3}
      titulo="Pasada en seco"
      ayuda="Nada se escribe hasta que pulses el botón de crear."
    >
      <Cartel tono="info" titulo="Qué hace esto hoy" testId="aviso-honestidad">
        Las sesiones se guardarán cuando esté la fase de carga; ahora solo se crean los atletas y sus grupos. Las cifras
        de abajo son lo que traerían tus ficheros, para que las revises. El cruce con Strava e intervals.icu y el TSS
        también llegan con esa fase.
      </Cartel>

      <div className="flex flex-col gap-3 rounded-lg border border-border p-3" data-testid="panel-de-crear">
        <p className="text-sm" data-testid="resumen-de-crear">
          {p.nuevas > 0 ? (
            <>
              Se crearán <strong className="font-medium">{plural(p.nuevas, "atleta nuevo", "atletas nuevos")}</strong>
              {p.gruposNuevos > 0 ? <> y {plural(p.gruposNuevos, "grupo nuevo", "grupos nuevos")}</> : null}.
            </>
          ) : (
            "No hay atletas nuevos que crear."
          )}
          {p.existen > 0 ? (
            <span className="text-muted-foreground">
              {" "}
              {plural(p.existen, "línea ya está", "líneas ya están")} en tu lista y no se toca.
            </span>
          ) : null}
        </p>

        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0"
            checked={p.consentimiento}
            onChange={(e) => p.onConsentimiento(e.target.checked)}
            data-testid="casilla-consentimiento"
          />
          <span>{CONSENTIMIENTO_TEXTO}</span>
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            className="min-h-11 px-5 text-base"
            disabled={p.motivoApagado !== null || p.creando}
            aria-describedby="motivo-de-crear"
            data-testid="boton-crear"
            onClick={p.onCrear}
          >
            {p.creando ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {p.creando ? "Creando…" : `Crear ${plural(p.nuevas, "atleta", "atletas")}`}
          </Button>
          <p id="motivo-de-crear" className="text-sm text-muted-foreground" data-testid="motivo-de-crear">
            {p.motivoApagado ?? "Se crean tus atletas y sus grupos. Podrás deshacerlo."}
          </p>
        </div>
      </div>

      {p.pasada.atletas.length === 0 && p.pasada.sinAsignar.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Sin ficheros: solo se crearán los atletas del paso 1. Si quieres ver qué traería cada uno, elige sus ZIP en el
          paso 2.
        </p>
      ) : null}

      {p.pasada.sinAsignar.length > 0 ? (
        <Cartel tono="aviso" titulo="Ficheros sin atleta: no entran" role="status" testId="sin-asignar">
          <ul className="mt-1 list-disc pl-5">
            {p.pasada.sinAsignar.map((f, i) => (
              <li key={`${f.nombre}-${i}`} className="break-all">
                {f.nombre} ({plural(f.filas, "fila", "filas")})
              </li>
            ))}
          </ul>
          <p className="mt-1">Elige su atleta en el paso 2.</p>
        </Cartel>
      ) : null}

      {p.pasada.atletas.length > 0 ? (
        <ul className="flex flex-col gap-3" data-testid="tarjetas-de-atletas">
          {p.pasada.atletas.map((t) => (
            <li key={t.atletaRef}>
              <Tarjeta t={t} quien={p.nombres.get(t.atletaRef)} />
            </li>
          ))}
        </ul>
      ) : null}
    </Paso>
  );
}

function Tarjeta({ t, quien }: { t: TarjetaDeAtleta; quien: NombreDeAtleta | undefined }) {
  return (
    <article
      aria-label={quien?.nombre ?? t.atletaRef}
      data-testid="tarjeta-de-atleta"
      className="flex flex-col gap-3 rounded-lg border border-border p-3"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-base font-medium">{quien?.nombre ?? "Atleta sin nombre"}</h3>
        {quien ? (
          <Etiqueta tono={quien.nueva ? "ok" : "neutro"}>{quien.nueva ? "Se creará" : "Ya está en tu lista"}</Etiqueta>
        ) : null}
        <span className="text-xs text-muted-foreground">
          {plural(t.ficheros.length, "fichero", "ficheros")}
          {t.rango ? ` · ${rangoCorto(t.rango)}` : ""}
        </span>
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <Cifra titulo="Sesiones hechas" valor={t.hechasQueEntran} nota={t.hechasYaEstaban > 0 ? `${t.hechasYaEstaban} ya estaban` : undefined} />
        <Cifra
          titulo="Días planificados"
          valor={t.planificadasQueEntran}
          nota={t.planificadasYaEstaban > 0 ? `${t.planificadasYaEstaban} ya estaban` : undefined}
        />
        <Cifra titulo="Repetidas entre ZIP" valor={t.repetidasEntreZip} nota="se descartan" />
        <Cifra titulo="Filas distintas" valor={t.filasUnicas} nota={`de ${t.filasLeidas.toLocaleString("es-ES")} leídas`} />
      </dl>

      {t.temporadas.length > 0 ? (
        <ul className="flex flex-col gap-0.5 text-sm" aria-label="Temporadas">
          {t.temporadas.map((s) => (
            <li key={s.inicio} className="flex flex-wrap gap-x-2 text-muted-foreground">
              <span className="font-medium text-foreground">Temporada {s.etiqueta}</span>
              <span>
                ({fechaCorta(s.inicio)} – {fechaCorta(s.fin)}):
              </span>
              <span>
                {plural(s.hechas, "hecha", "hechas")} · {plural(s.planificadas, "planificada", "planificadas")}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
        {t.ficheros.map((f, i) => (
          <li key={`${f.nombre}-${i}`} className="break-all">
            {f.nombre}: {plural(f.filas, "fila", "filas")}
            {f.repetidas > 0 ? `, ${f.repetidas.toLocaleString("es-ES")} repetidas` : ""}
          </li>
        ))}
      </ul>
      {t.dayOff > 0 || t.sinDia > 0 || t.sinContenido > 0 ? (
        <p className="text-xs text-muted-foreground">
          {[
            t.dayOff > 0 ? `${plural(t.dayOff, "día libre", "días libres")} (no son sesiones)` : null,
            t.sinDia > 0 ? `${plural(t.sinDia, "fila sin fecha legible", "filas sin fecha legible")}` : null,
            t.sinContenido > 0 ? `${plural(t.sinContenido, "fila", "filas")} con solo un título` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}
    </article>
  );
}

function Cifra({ titulo, valor, nota }: { titulo: string; valor: number; nota?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{titulo}</dt>
      <dd className="font-mono text-lg tabular-nums">{valor.toLocaleString("es-ES")}</dd>
      {nota ? <dd className="text-xs text-muted-foreground">{nota}</dd> : null}
    </div>
  );
}
